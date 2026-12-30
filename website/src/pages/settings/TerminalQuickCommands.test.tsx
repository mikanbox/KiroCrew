import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { TerminalQuickCommands } from './TerminalQuickCommands'
import { QUICK_COMMANDS_MAX } from '../../utils/quickCommands'

import type { QuickCommand } from '../../utils/quickCommands'

const entry = (command: string, label = ''): QuickCommand => ({ command, label })

function setup(commands: QuickCommand[], disabled = false) {
  const onChange = vi.fn()
  render(<TerminalQuickCommands commands={commands} disabled={disabled} onChange={onChange} />)
  const label = screen.getByRole('textbox', { name: 'Label (optional)' })
  const command = screen.getByPlaceholderText('Command')
  return { onChange, user: userEvent.setup(), label, command }
}

describe('TerminalQuickCommands', () => {
  it('adds the trimmed command and label to the end of the list as one value', async () => {
    const { onChange, user, label, command } = setup([entry('npm test')])
    await user.type(label, ' Dev server ')
    await user.type(command, '  npm run dev  ')
    await user.click(screen.getByTestId('quick-command-add'))
    expect(onChange).toHaveBeenCalledWith([entry('npm test'), entry('npm run dev', 'Dev server')])
  })

  it('adds a command with no label', async () => {
    const { onChange, user, command } = setup([])
    await user.type(command, 'make run{Enter}')
    expect(onChange).toHaveBeenCalledWith([entry('make run')])
    expect((command as HTMLInputElement).value).toBe('')
  })

  it('changes the label of a command it already has, instead of listing it twice', async () => {
    const { onChange, user, label, command } = setup([entry('npm test'), entry('make run')])
    await user.type(label, 'Run')
    await user.type(command, 'make run{Enter}')
    expect(onChange).toHaveBeenCalledWith([entry('npm test'), entry('make run', 'Run')])
  })

  it('refuses a command the gateway would refuse, and says so beside the field', async () => {
    const { onChange, user, command } = setup([])
    // The field strips a pasted line break itself, but keeps other control characters.
    await user.click(command)
    await user.paste('sleep 1\x03')
    await user.click(screen.getByTestId('quick-command-add'))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByTestId('quick-command-invalid')).toBeTruthy()
  })

  it('stops the label at its cap as it is typed', async () => {
    const { user, label } = setup([])
    await user.type(label, 'x'.repeat(50))
    expect((label as HTMLInputElement).value).toHaveLength(40)
  })

  it('names a chip by its label and removes only that entry', async () => {
    const { onChange, user } = setup([entry('a'), entry('b', 'Bee'), entry('c')])
    await user.click(screen.getByRole('button', { name: 'Remove Bee' }))
    expect(onChange).toHaveBeenCalledWith([entry('a'), entry('c')])
  })

  it('stops accepting entries at the cap', () => {
    const { command } = setup(Array.from({ length: QUICK_COMMANDS_MAX }, (_, i) => entry(`cmd ${i}`)))
    expect((command as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByTestId('quick-command-add').hasAttribute('disabled')).toBe(true)
  })

  it('turns every control off while a save runs', () => {
    const { command } = setup([entry('a')], true)
    expect((command as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Remove a' }).hasAttribute('disabled')).toBe(true)
  })
})
