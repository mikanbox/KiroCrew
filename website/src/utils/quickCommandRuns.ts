/**
 * Which quick command each terminal tab is running. A run is the terminal tab a
 * button opened for a command; the button reads Stop for as long as that tab's
 * command is alive, and Run again once it has ended. The terminal tab owns the
 * shell, so this module keeps only the pairing and what has been seen of it.
 */
import { useSyncExternalStore } from 'react'

export interface QuickRun {
  /** The terminal tab the command was typed into. */
  sessionId: string
  /** When the command line was sent; absent while the new shell is still opening. */
  sentAt?: number
  /** Whether the gateway has reported a command holding the terminal's foreground. */
  seenBusy: boolean
}

/** What the gateway reports about one terminal session (`GET /api/terminal/sessions`). */
export interface QuickSession {
  alive: boolean
  /** True while a command holds the foreground, False at the prompt, null when unreadable. */
  busy: boolean | null
}

export type QuickRunStatus = 'idle' | 'running'

/**
 * How long after the line is sent a prompt still counts as "the command has not
 * started yet". A command that ends before the first read is gone by then.
 */
export const QUICK_RUN_START_GRACE_MS = 3_000

/**
 * Whether *run* is still running. Pure, so the whole decision is one table.
 *
 * A shell that is still opening, or a session the gateway lists as running a
 * command, is running. A prompt means the command has ended, unless it has not
 * started yet. Where the gateway cannot read the foreground (`busy` null), the
 * tab is the only signal, so the run lasts as long as the tab: Stop still works,
 * and closing the tab frees the button.
 */
export function quickRunStatus(
  run: QuickRun | undefined,
  hasTab: boolean,
  session: QuickSession | undefined,
  now: number,
): QuickRunStatus {
  if (!run || !hasTab) return 'idle'
  if (run.sentAt === undefined) return 'running'
  const starting = now - run.sentAt < QUICK_RUN_START_GRACE_MS
  if (!session) return starting ? 'running' : 'idle'
  if (!session.alive) return 'idle'
  if (session.busy === null || session.busy) return 'running'
  return !run.seenBusy && starting ? 'running' : 'idle'
}

let runs: ReadonlyMap<string, QuickRun> = new Map()
const listeners = new Set<() => void>()

function commit(next: Map<string, QuickRun>): void {
  runs = next
  for (const listener of listeners) listener()
}

function update(command: string, change: Partial<QuickRun>): void {
  const run = runs.get(command)
  if (!run) return
  commit(new Map(runs).set(command, { ...run, ...change }))
}

export function startQuickRun(command: string, sessionId: string): void {
  commit(new Map(runs).set(command, { sessionId, seenBusy: false }))
}

export function markQuickRunSent(command: string, sessionId: string): void {
  if (runs.get(command)?.sessionId === sessionId) update(command, { sentAt: Date.now() })
}

export function markQuickRunBusy(command: string): void {
  if (runs.get(command)?.seenBusy === false) update(command, { seenBusy: true })
}

/** Drops the pairing, but only the one for *sessionId*: a newer run of the same command stays. */
export function forgetQuickRun(command: string, sessionId: string): void {
  if (runs.get(command)?.sessionId !== sessionId) return
  const next = new Map(runs)
  next.delete(command)
  commit(next)
}

export function getQuickRuns(): ReadonlyMap<string, QuickRun> {
  return runs
}

export function useQuickRuns(): ReadonlyMap<string, QuickRun> {
  return useSyncExternalStore(
    listener => { listeners.add(listener); return () => { listeners.delete(listener) } },
    getQuickRuns,
  )
}

export function __resetQuickRunsForTests(): void {
  runs = new Map()
  listeners.clear()
}
