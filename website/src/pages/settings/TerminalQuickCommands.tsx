/**
 * Settings -> Display -> Terminal -> the `dashboard.terminal.quick_commands`
 * editor: the commands the terminal panel draws Run / Stop buttons for, each with
 * an optional label. Chips with a remove button, plus an add row of a label field,
 * a command field and Add.
 *
 * The list is written as ONE value (the whole array), the shape the PATCH route
 * stores. An entry the gateway would refuse (empty command, over the length caps,
 * a control character) is refused here first, with the same rule
 * (`normalizeQuickCommand`).
 */
import { Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

import { SettingsField } from '../../components/settings'
import { Btn, Input } from '../../components/ui'
import { i18nT } from '../../i18n/t'
import {
  normalizeQuickCommand, quickCommandName, QUICK_COMMANDS_MAX, QUICK_COMMAND_LABEL_MAX_LENGTH, QUICK_COMMAND_MAX_LENGTH, type QuickCommand,
} from '../../utils/quickCommands'

export function TerminalQuickCommands({ commands, disabled, onChange }: {
  commands: QuickCommand[]
  disabled: boolean
  onChange: (next: QuickCommand[]) => void
}) {
  const [labelDraft, setLabelDraft] = useState('')
  const [commandDraft, setCommandDraft] = useState('')
  const [invalid, setInvalid] = useState(false)
  const commandId = useId()
  const invalidId = useId()
  // The removed chip takes its focused remove button with it, so focus moves to
  // the command field once the save a remove starts has let it be enabled again.
  const commandRef = useRef<HTMLInputElement>(null)
  const focusAddAfterRemove = useRef(false)
  const full = commands.length >= QUICK_COMMANDS_MAX

  const add = () => {
    const entry = normalizeQuickCommand(commandDraft, labelDraft)
    if (!entry) { setInvalid(true); return }
    setInvalid(false)
    setLabelDraft('')
    setCommandDraft('')
    // A command already listed is one button: adding it again changes its label.
    onChange(commands.some(c => c.command === entry.command)
      ? commands.map(c => (c.command === entry.command ? entry : c))
      : [...commands, entry])
  }
  const remove = (entry: QuickCommand) => {
    onChange(commands.filter(c => c.command !== entry.command))
    focusAddAfterRemove.current = true
  }
  useEffect(() => {
    if (disabled || full || !focusAddAfterRemove.current) return
    focusAddAfterRemove.current = false
    // Only take back focus the remove lost: a user who moved to another
    // control while the save ran keeps it.
    const active = document.activeElement
    if (active && active !== document.body) return
    commandRef.current?.focus()
  }, [commands, disabled, full])

  const clearInvalid = () => { if (invalid) setInvalid(false) }
  return (
    <SettingsField
      label={i18nT('pages.settings.terminalQuickCommands.label')}
      hint={i18nT('pages.settings.terminalQuickCommands.hint')}
      configKey="dashboard.terminal.quick_commands"
      controlId={commandId}
    >
      {commands.length > 0 && (
        <ul className="list-none m-0 p-0 flex flex-wrap items-center gap-1.5" aria-label={i18nT('pages.settings.terminalQuickCommands.label')}>
          {commands.map(c => (
            <li key={c.command} className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-bg-elevated pl-2 pr-1 py-0.5 text-[12px] text-text">
              {c.label && <span className="min-w-0 break-all font-medium">{c.label}</span>}
              <span className={c.label ? 'min-w-0 break-all font-mono text-muted' : 'min-w-0 break-all font-mono'}>{c.command}</span>
              <Btn
                onClick={() => remove(c)}
                disabled={disabled}
                aria-label={i18nT('pages.settings.terminalQuickCommands.remove', { command: quickCommandName(c) })}
                className="!px-1 !py-0.5"
              >
                <X size={12} className="lucide-inline" aria-hidden />
              </Btn>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap items-center gap-2 pt-1"
        onSubmit={e => { e.preventDefault(); add() }}
      >
        <Input
          value={labelDraft}
          onChange={e => { setLabelDraft(e.target.value); clearInvalid() }}
          placeholder={i18nT('pages.settings.terminalQuickCommands.label_placeholder')}
          aria-label={i18nT('pages.settings.terminalQuickCommands.label_placeholder')}
          disabled={disabled || full}
          maxLength={QUICK_COMMAND_LABEL_MAX_LENGTH}
          className="text-[12px] w-[160px] max-w-full flex-none"
        />
        <Input
          ref={commandRef}
          id={commandId}
          value={commandDraft}
          onChange={e => { setCommandDraft(e.target.value); clearInvalid() }}
          placeholder={i18nT('pages.settings.terminalQuickCommands.command_placeholder')}
          disabled={disabled || full}
          maxLength={QUICK_COMMAND_MAX_LENGTH}
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? invalidId : undefined}
          className="font-mono text-[12px] w-[260px] max-w-full flex-none"
        />
        <Btn type="submit" disabled={disabled || full || !commandDraft.trim()} data-testid="quick-command-add">
          <Plus size={13} className="lucide-inline" aria-hidden />
          {i18nT('pages.settings.terminalQuickCommands.add')}
        </Btn>
      </form>
      {/* A validation hint, not an error: nothing was sent. Plain text, no alert role. */}
      {invalid && (
        <p id={invalidId} className="text-[12px] text-warn-text m-0" data-testid="quick-command-invalid">
          {i18nT('pages.settings.terminalQuickCommands.invalid')}
        </p>
      )}
      {full && (
        <p className="text-[12px] text-muted m-0">
          {i18nT('pages.settings.terminalQuickCommands.full', { max: QUICK_COMMANDS_MAX })}
        </p>
      )}
    </SettingsField>
  )
}
