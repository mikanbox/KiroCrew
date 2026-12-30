import { describe, it, expect } from 'vitest'

import {
  QUICK_COMMANDS_MAX, QUICK_COMMAND_LABEL_MAX_LENGTH, QUICK_COMMAND_MAX_LENGTH,
  normalizeQuickCommand, quickCommandName, quickCommandsFromConfig,
} from './quickCommands'
import { QUICK_RUN_START_GRACE_MS, quickRunStatus, type QuickRun } from './quickCommandRuns'

describe('normalizeQuickCommand', () => {
  it('trims the line and the label and otherwise keeps them as typed', () => {
    expect(normalizeQuickCommand('  npm run dev -- --port 3000  ', ' Dev server ')).toEqual({
      command: 'npm run dev -- --port 3000', label: 'Dev server',
    })
  })

  it('takes no label to be an empty one', () => {
    expect(normalizeQuickCommand('make run')).toEqual({ command: 'make run', label: '' })
  })

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['a line break', 'npm run dev\nrm -rf build'],
    ['a carriage return', 'a\rb'],
    ['Ctrl-C', 'sleep 1\x03'],
    ['an escape', '\x1b[A'],
    ['a C1 control', 'a\x85b'],
    ['a line separator', 'a\u2028b'],
    ['a paragraph separator', 'a\u2029b'],
    ['a direction override', 'a\u202eb'],
    ['a control before the trim', '\x1cmake run'],
    ['over the length cap', 'x'.repeat(QUICK_COMMAND_MAX_LENGTH + 1)],
  ])('refuses a command that is %s', (_name, raw) => {
    expect(normalizeQuickCommand(raw)).toBeNull()
  })

  it('refuses a label with a control character or over its cap', () => {
    expect(normalizeQuickCommand('make run', 'a\nb')).toBeNull()
    expect(normalizeQuickCommand('make run', 'x'.repeat(QUICK_COMMAND_LABEL_MAX_LENGTH + 1))).toBeNull()
  })

  it('counts characters, not UTF-16 units, as the gateway does', () => {
    expect(normalizeQuickCommand('\u{1F600}'.repeat(QUICK_COMMAND_MAX_LENGTH))).not.toBeNull()
    expect(normalizeQuickCommand('\u{1F600}'.repeat(QUICK_COMMAND_MAX_LENGTH + 1))).toBeNull()
    expect(normalizeQuickCommand('make run', '\u{1F600}'.repeat(QUICK_COMMAND_LABEL_MAX_LENGTH))).not.toBeNull()
  })

  it('accepts a line and a label exactly at their caps', () => {
    expect(normalizeQuickCommand('x'.repeat(QUICK_COMMAND_MAX_LENGTH), 'y'.repeat(QUICK_COMMAND_LABEL_MAX_LENGTH))).not.toBeNull()
  })
})

describe('quickCommandName', () => {
  it('is the label when there is one, else the line', () => {
    expect(quickCommandName({ command: 'make run', label: 'Run game' })).toBe('Run game')
    expect(quickCommandName({ command: 'make run', label: '' })).toBe('make run')
  })
})

describe('quickCommandsFromConfig', () => {
  it('reads anything but a list as no commands', () => {
    for (const raw of [undefined, null, 'npm run dev', { 0: { command: 'npm run dev' } }, 3]) {
      expect(quickCommandsFromConfig(raw)).toEqual([])
    }
  })

  it('drops entries that are not usable and shows a repeated command once', () => {
    expect(quickCommandsFromConfig([
      { command: 'b' }, { command: ' a ', label: ' A ' }, { command: 'a', label: 'again' },
      { command: '' }, { command: 4 }, { label: 'no command' }, null, 'bare string', { command: 'c\nd' },
    ])).toEqual([{ command: 'b', label: '' }, { command: 'a', label: 'A' }])
  })

  it('keeps at most the first QUICK_COMMANDS_MAX entries', () => {
    const raw = Array.from({ length: QUICK_COMMANDS_MAX + 5 }, (_, i) => ({ command: `cmd ${i}` }))
    expect(quickCommandsFromConfig(raw)).toHaveLength(QUICK_COMMANDS_MAX)
  })
})

describe('quickRunStatus', () => {
  const sent: QuickRun = { sessionId: 's1', sentAt: 1_000, seenBusy: false }
  const soon = 1_000 + QUICK_RUN_START_GRACE_MS - 1
  const later = 1_000 + QUICK_RUN_START_GRACE_MS

  it('is idle with no run or no tab', () => {
    expect(quickRunStatus(undefined, true, undefined, soon)).toBe('idle')
    expect(quickRunStatus(sent, false, { alive: true, busy: true }, soon)).toBe('idle')
  })

  it('is running while the new shell has not been sent the line', () => {
    expect(quickRunStatus({ sessionId: 's1', seenBusy: false }, true, undefined, later * 10)).toBe('running')
  })

  it('is running while a command holds the terminal', () => {
    expect(quickRunStatus(sent, true, { alive: true, busy: true }, later * 10)).toBe('running')
  })

  it('is running for as long as the tab lives where the foreground cannot be read', () => {
    expect(quickRunStatus(sent, true, { alive: true, busy: null }, later * 10)).toBe('running')
  })

  it('is idle at a prompt once the command has been seen, or the grace is over', () => {
    expect(quickRunStatus({ ...sent, seenBusy: true }, true, { alive: true, busy: false }, soon)).toBe('idle')
    expect(quickRunStatus(sent, true, { alive: true, busy: false }, later)).toBe('idle')
  })

  it('is running at a prompt only inside the grace and before the command was seen', () => {
    expect(quickRunStatus(sent, true, { alive: true, busy: false }, soon)).toBe('running')
  })

  it('is idle when the shell has died or the gateway no longer lists it', () => {
    expect(quickRunStatus(sent, true, { alive: false, busy: true }, soon)).toBe('idle')
    expect(quickRunStatus(sent, true, undefined, later)).toBe('idle')
    expect(quickRunStatus(sent, true, undefined, soon)).toBe('running')
  })
})
