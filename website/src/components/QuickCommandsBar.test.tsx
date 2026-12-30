/**
 * The terminal panel's quick-command buttons (components/QuickCommandsBar.tsx):
 * nothing without a registered command, Run opens a tab in the project and types
 * the line, the same button reads Stop while the command holds the terminal and
 * sends it Ctrl-C, and a command that ends frees the button on its own.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, renderHook, act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

const cfg = vi.hoisted(() => ({ commands: [] as unknown }))
const term = vi.hoisted(() => ({
  ready: undefined as undefined | (() => void),
  failed: undefined as undefined | (() => void),
  atLimit: false,
  sent: [] as Array<[string, string]>,
  raw: [] as Array<[string, string]>,
  sessions: [] as Array<Record<string, unknown>>,
}))

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return {
    ...actual,
    api: { ...actual.api, kirocrewConfig: () => Promise.resolve({ dashboard: { terminal: { quick_commands: cfg.commands } } }) },
  }
})
vi.mock('../api/apiTransport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/apiTransport')>()
  return {
    ...actual,
    apiTransport: {
      ...actual.apiTransport,
      request: () => Promise.resolve(new Response(JSON.stringify({ enabled: true, sessions: term.sessions }))),
    },
  }
})
vi.mock('../utils/terminalRegistry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/terminalRegistry')>()),
  onTerminalReady: (_id: string, ready: () => void, failed?: () => void) => {
    term.ready = ready
    term.failed = failed
    return () => {}
  },
  isTerminalAtLimit: () => term.atLimit,
  sendToTerminalSession: (id: string, text: string) => { term.sent.push([id, text]); return true },
  sendRawToTerminalSession: (id: string, data: string) => { term.raw.push([id, data]); return true },
}))

import QuickCommandsBar from './QuickCommandsBar'
import { __resetBottomTerminal, useBottomTerminal } from '../hooks/useBottomTerminal'
import { __resetQuickRunsForTests } from '../utils/quickCommandRuns'

describe('QuickCommandsBar', () => {
  let qc: QueryClient
  const wrap = (node: ReactNode) => <QueryClientProvider client={qc}>{node}</QueryClientProvider>
  const poll = () => act(async () => { await qc.refetchQueries({ queryKey: ['terminal-sessions'] }) })
  const onlySession = () => renderHook(() => useBottomTerminal()).result.current.tabs[0]

  beforeEach(() => {
    __resetBottomTerminal()
    __resetQuickRunsForTests()
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    cfg.commands = [{ command: 'npm run dev' }]
    term.ready = undefined
    term.failed = undefined
    term.atLimit = false
    term.sent = []
    term.raw = []
    term.sessions = []
  })
  afterEach(() => {
    act(() => { __resetBottomTerminal() })
  })

  it('draws nothing while no command is registered', async () => {
    cfg.commands = []
    render(wrap(<QuickCommandsBar cwd="/proj" />))
    await act(async () => { await qc.refetchQueries({ queryKey: ['kirocrewConfig'] }) })
    expect(screen.queryByTestId('quick-commands')).toBeNull()
  })

  it('draws a Run button per command, dropping lines the gateway would refuse', async () => {
    cfg.commands = [{ command: 'npm run dev' }, { command: 'npm run dev' }, { command: '' }, { command: 'a\nb' }, 7, 'bare', { command: 'godot --path .' }]
    render(wrap(<QuickCommandsBar cwd="/proj" />))
    expect(await screen.findByRole('button', { name: 'Run npm run dev' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Run godot --path .' })).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(2)
  })

  it('keeps the row at two buttons: with more commands the first stays and the rest go in a menu', async () => {
    cfg.commands = [{ command: 'one' }, { command: 'two' }, { command: 'three', label: 'Third' }]
    const user = userEvent.setup()
    render(wrap(<QuickCommandsBar cwd="/proj" />))
    expect(await screen.findByRole('button', { name: 'Run one' })).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Run two' })).toBeNull()

    await user.click(screen.getByTestId('quick-commands-more'))
    await user.click(await screen.findByRole('menuitem', { name: 'Run Third' }))
    const tab = onlySession()
    expect(tab).toEqual(expect.objectContaining({ cwd: '/proj', name: 'Third' }))
    act(() => term.ready?.())
    expect(term.sent).toEqual([[tab.id, 'three']])
  })

  it('names a running command in the menu as Stop and sends it Ctrl-C', async () => {
    cfg.commands = [{ command: 'one' }, { command: 'two' }, { command: 'three' }]
    const user = userEvent.setup()
    render(wrap(<QuickCommandsBar cwd="/proj" />))
    await user.click(await screen.findByTestId('quick-commands-more'))
    await user.click(await screen.findByRole('menuitem', { name: 'Run two' }))
    const tab = onlySession()
    act(() => term.ready?.())
    term.sessions = [{ session_id: tab.id, alive: true, busy: true }]
    await poll()

    await user.click(screen.getByTestId('quick-commands-more'))
    await user.click(await screen.findByRole('menuitem', { name: 'Stop two' }))
    expect(term.raw).toEqual([[tab.id, '\x03']])
  })

  it('shows a label in place of the line, and still runs the line', async () => {
    cfg.commands = [{ command: 'godot --path .', label: 'Play game' }]
    const user = userEvent.setup()
    render(wrap(<QuickCommandsBar cwd="/proj" />))
    const button = await screen.findByRole('button', { name: 'Run Play game' })
    // The label alone does not say what runs: keyboard focus shows the line.
    await user.tab()
    expect(await screen.findByRole('tooltip')).toHaveProperty('textContent', 'godot --path .')
    await user.click(button)

    const tab = onlySession()
    expect(tab).toEqual(expect.objectContaining({ name: 'Play game' }))
    act(() => term.ready?.())
    expect(term.sent).toEqual([[tab.id, 'godot --path .']])
    expect(screen.getByRole('button', { name: 'Stop Play game' })).toBeTruthy()
  })

  it('opens a named tab in the project and types the line once the shell is ready', async () => {
    const user = userEvent.setup()
    render(wrap(<QuickCommandsBar cwd="/proj" />))
    await user.click(await screen.findByRole('button', { name: 'Run npm run dev' }))

    const tab = onlySession()
    expect(tab).toEqual(expect.objectContaining({ cwd: '/proj', name: 'npm run dev' }))
    expect(term.sent).toEqual([])
    act(() => term.ready?.())
    expect(term.sent).toEqual([[tab.id, 'npm run dev']])
    expect(screen.getByRole('button', { name: 'Stop npm run dev' })).toBeTruthy()
  })

  it('sends Ctrl-C to the running tab and frees the button when the command ends', async () => {
    const user = userEvent.setup()
    render(wrap(<QuickCommandsBar cwd="/proj" />))
    await user.click(await screen.findByRole('button', { name: 'Run npm run dev' }))
    const tab = onlySession()
    act(() => term.ready?.())

    term.sessions = [{ session_id: tab.id, alive: true, busy: true }]
    await poll()
    await user.click(screen.getByRole('button', { name: 'Stop npm run dev' }))
    expect(term.raw).toEqual([[tab.id, '\x03']])

    term.sessions = [{ session_id: tab.id, alive: true, busy: false }]
    await poll()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Run npm run dev' })).toBeTruthy())
  })

  it('drops the line instead of sending Ctrl-C when Stop is pressed before it was typed', async () => {
    const user = userEvent.setup()
    render(wrap(<QuickCommandsBar cwd="/proj" />))
    await user.click(await screen.findByRole('button', { name: 'Run npm run dev' }))
    await user.click(screen.getByRole('button', { name: 'Stop npm run dev' }))

    expect(term.raw).toEqual([])
    expect(screen.getByRole('button', { name: 'Run npm run dev' })).toBeTruthy()
    act(() => term.ready?.())
    expect(term.sent).toEqual([])
  })

  it('keeps Stop while the shell cannot say whether a command runs', async () => {
    const user = userEvent.setup()
    render(wrap(<QuickCommandsBar cwd="/proj" />))
    await user.click(await screen.findByRole('button', { name: 'Run npm run dev' }))
    const tab = onlySession()
    act(() => term.ready?.())

    term.sessions = [{ session_id: tab.id, alive: true, busy: null }]
    await poll()
    expect(screen.getByRole('button', { name: 'Stop npm run dev' })).toBeTruthy()
  })

  it('says why nothing ran when the gateway refuses a new terminal', async () => {
    const user = userEvent.setup()
    render(wrap(<QuickCommandsBar cwd="/proj" />))
    await user.click(await screen.findByRole('button', { name: 'Run npm run dev' }))

    term.atLimit = true
    act(() => term.failed?.())
    expect(term.sent).toEqual([])
    expect(screen.getByText(/too many terminals are open/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Run npm run dev' })).toBeTruthy()
  })
})
