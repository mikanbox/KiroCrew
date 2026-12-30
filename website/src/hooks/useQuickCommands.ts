import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { apiTransport } from '../api/apiTransport'
import { api } from '../api/client'
import { i18nT } from '../i18n/t'
import { RUN_IN_TERMINAL_READY_DEADLINE_MS } from '../utils/fenceShell'
import {
  forgetQuickRun, getQuickRuns, markQuickRunBusy, markQuickRunSent, quickRunStatus, startQuickRun, useQuickRuns,
  type QuickRunStatus, type QuickSession,
} from '../utils/quickCommandRuns'
import { quickCommandName, quickCommandsFromConfig, type QuickCommand } from '../utils/quickCommands'
import { isTerminalAtLimit, onTerminalReady, sendRawToTerminalSession, sendToTerminalSession } from '../utils/terminalRegistry'
import { addTab, renameTab, useBottomTerminal } from './useBottomTerminal'

/** How often the gateway is asked whether a quick command is still running. */
const SESSIONS_POLL_MS = 1_500

/** Ctrl-C, the interrupt a terminal sends the foreground command. */
const INTERRUPT = '\x03'

/** For each tab whose command line has not been typed yet, what drops it. */
const unsent = new Map<string, () => void>()

/** The registered quick commands, in the order they were saved. Empty while the config is unread. */
export function useQuickCommands(): QuickCommand[] {
  const { data } = useQuery<{ dashboard?: { terminal?: { quick_commands?: unknown } } }>({
    queryKey: ['kirocrewConfig'],
    queryFn: () => api.kirocrewConfig(),
  })
  const raw = data?.dashboard?.terminal?.quick_commands
  return useMemo(() => quickCommandsFromConfig(raw), [raw])
}

/** The session list as a map by id, or null when the answer is not the shape the route sends. */
function sessionsById(payload: unknown): ReadonlyMap<string, QuickSession> | null {
  if (!payload || typeof payload !== 'object' || !('sessions' in payload) || !Array.isArray(payload.sessions)) return null
  const byId = new Map<string, QuickSession>()
  for (const entry of payload.sessions as unknown[]) {
    if (!entry || typeof entry !== 'object') continue
    const { session_id: id, alive, busy } = entry as Record<string, unknown>
    if (typeof id !== 'string' || typeof alive !== 'boolean') continue
    byId.set(id, { alive, busy: typeof busy === 'boolean' ? busy : null })
  }
  return byId
}

async function fetchTerminalSessions(): Promise<unknown> {
  const response = await apiTransport.request('/api/terminal/sessions')
  if (!response.ok) throw new Error(`Failed to list terminal sessions (${response.status})`)
  return response.json()
}

export interface QuickCommandRuns {
  status: (command: string) => QuickRunStatus
  /** Opens a terminal tab in *cwd* and types the entry's command into it. */
  run: (entry: QuickCommand, cwd: string | undefined) => void
  /** Sends Ctrl-C to the tab the entry's command runs in. */
  stop: (entry: QuickCommand) => void
  /** Why the last Run or Stop did nothing, or null. */
  error: string | null
  dismissError: () => void
}

/**
 * Run and Stop for the quick commands, and whether each is running. The gateway
 * is asked only while a run exists: a terminal session's `busy` says whether a
 * command holds the foreground, so a command that ends on its own frees its
 * button without anyone closing the tab.
 */
export function useQuickCommandRuns(): QuickCommandRuns {
  const runs = useQuickRuns()
  const { tabs } = useBottomTerminal()
  const [error, setError] = useState<string | null>(null)
  const { data: sessions, dataUpdatedAt } = useQuery({
    queryKey: ['terminal-sessions'],
    queryFn: fetchTerminalSessions,
    select: sessionsById,
    enabled: runs.size > 0,
    refetchInterval: SESSIONS_POLL_MS,
    staleTime: 0,
  })

  const statuses = useMemo(() => {
    const tabIds = new Set(tabs.map(t => t.id))
    // The clock is the poll's own: a run is judged as of the answer it is judged by.
    const now = dataUpdatedAt || Date.now()
    const byCommand = new Map<string, QuickRunStatus>()
    for (const [command, run] of runs) {
      byCommand.set(command, quickRunStatus(run, tabIds.has(run.sessionId), sessions?.get(run.sessionId), now))
    }
    return byCommand
  }, [runs, tabs, sessions, dataUpdatedAt])

  useEffect(() => {
    for (const [command, run] of runs) {
      if (sessions?.get(run.sessionId)?.busy === true) markQuickRunBusy(command)
      if (statuses.get(command) === 'idle') forgetQuickRun(command, run.sessionId)
    }
  }, [runs, sessions, statuses])

  const run = useCallback((entry: QuickCommand, cwd: string | undefined) => {
    const { command } = entry
    const name = quickCommandName(entry)
    const sessionId = addTab(cwd)
    renameTab(sessionId, name)
    startQuickRun(command, sessionId)
    let settled = false
    const fail = (message: string) => {
      if (settled) return
      settled = true
      forgetQuickRun(command, sessionId)
      setError(message)
    }
    const notSent = () => i18nT('components.quickCommands.not_sent_error', { command: name })
    const unsubscribe = onTerminalReady(sessionId, () => {
      if (settled) return
      settled = true
      unsent.delete(sessionId)
      if (sendToTerminalSession(sessionId, command)) markQuickRunSent(command, sessionId)
      else { forgetQuickRun(command, sessionId); setError(notSent()) }
    }, () => {
      unsent.delete(sessionId)
      fail(isTerminalAtLimit(sessionId) ? i18nT('components.quickCommands.no_tab_error', { command: name }) : notSent())
    })
    // A shell that never reports ready would leave the tab empty and the button
    // on Stop, so give it the same deadline Run in terminal gives its shell.
    const deadline = setTimeout(() => {
      if (settled) return
      unsubscribe()
      unsent.delete(sessionId)
      fail(notSent())
    }, RUN_IN_TERMINAL_READY_DEADLINE_MS)
    // Stop before the line was typed: Ctrl-C would reach a shell that is still
    // starting, and the line would be typed after it, so the line is dropped.
    unsent.set(sessionId, () => {
      settled = true
      unsubscribe()
      clearTimeout(deadline)
      unsent.delete(sessionId)
      forgetQuickRun(command, sessionId)
    })
  }, [])

  const stop = useCallback((entry: QuickCommand) => {
    const current = getQuickRuns().get(entry.command)
    if (current && current.sentAt === undefined) { unsent.get(current.sessionId)?.(); return }
    if (!current || !sendRawToTerminalSession(current.sessionId, INTERRUPT)) {
      setError(i18nT('components.quickCommands.stop_failed_error', { command: quickCommandName(entry) }))
    }
  }, [])

  const status = useCallback((command: string): QuickRunStatus => statuses.get(command) ?? 'idle', [statuses])
  const dismissError = useCallback(() => setError(null), [])
  return { status, run, stop, error, dismissError }
}
