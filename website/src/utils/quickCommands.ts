/**
 * The terminal panel's quick commands (`dashboard.terminal.quick_commands`): a
 * command line per entry, run by a button in a fresh terminal tab and stopped
 * with Ctrl-C. An entry may carry a label, which the button shows in place of the
 * line.
 */

export interface QuickCommand {
  /** The line typed into the terminal. */
  command: string
  /** What the button shows instead of the line; empty = the line itself. */
  label: string
}

/** Mirrors the gateway's `MAX_QUICK_COMMANDS`. */
export const QUICK_COMMANDS_MAX = 16
/** Mirrors the gateway's `MAX_QUICK_COMMAND_LENGTH`. */
export const QUICK_COMMAND_MAX_LENGTH = 1024
/** Mirrors the gateway's `MAX_QUICK_COMMAND_LABEL_LENGTH`. */
export const QUICK_COMMAND_LABEL_MAX_LENGTH = 40

/**
 * What the gateway refuses in a command or label: C0 and C1 controls (a line break
 * types a second command, Ctrl-C ends one), the Unicode line and paragraph
 * separators, and the bidirectional marks, embeddings and isolates (the line would
 * read differently from how it runs). Mirrors `_CONTROL_CHARS` on the gateway.
 */
const REFUSED_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]/

/** Characters, as the gateway counts them (code points, not UTF-16 units). */
const charCount = (text: string): number => Array.from(text).length

/**
 * The command line *rawCommand* stands for and the label *rawLabel* stands for, or
 * null when the gateway would refuse either: a refused character in the text as
 * given, an empty command, or a command or label over its cap.
 */
export function normalizeQuickCommand(rawCommand: string, rawLabel = ''): QuickCommand | null {
  if (REFUSED_CHARS.test(rawCommand) || REFUSED_CHARS.test(rawLabel)) return null
  const command = rawCommand.trim()
  const label = rawLabel.trim()
  if (!command || charCount(command) > QUICK_COMMAND_MAX_LENGTH) return null
  if (charCount(label) > QUICK_COMMAND_LABEL_MAX_LENGTH) return null
  return { command, label }
}

/** What a button for *entry* shows and is announced as. */
export function quickCommandName(entry: QuickCommand): string {
  return entry.label || entry.command
}

/**
 * The list a config read holds, as the buttons draw it. Anything that is not a
 * usable entry is dropped and a repeated command shows once, so a hand-edited file
 * cannot draw an empty or doubled button.
 */
export function quickCommandsFromConfig(raw: unknown): QuickCommand[] {
  if (!Array.isArray(raw)) return []
  const seen = new Map<string, QuickCommand>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const { command, label } = entry as Record<string, unknown>
    const normalized = typeof command === 'string'
      ? normalizeQuickCommand(command, typeof label === 'string' ? label : '')
      : null
    if (normalized && !seen.has(normalized.command)) seen.set(normalized.command, normalized)
    if (seen.size >= QUICK_COMMANDS_MAX) break
  }
  return [...seen.values()]
}
