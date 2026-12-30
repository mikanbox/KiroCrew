import { MoreHorizontal, Play, Square } from 'lucide-react'

import { useQuickCommandRuns, useQuickCommands } from '../hooks/useQuickCommands'
import { i18nT } from '../i18n/t'
import { quickCommandName, type QuickCommand } from '../utils/quickCommands'
import ErrorNotice from './ErrorNotice'
import { InstantTip, useInstantTip } from './InstantTip'
import { Btn } from './ui'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu'

/** Buttons the row shows beside the overflow menu once there are more commands than fit. */
const INLINE_WITH_MENU = 1
/** A row holds at most two buttons; the menu trigger counts as one. */
const INLINE_MAX = 2

/** The text of a command's Run or Stop action, as a button or a menu row names it. */
function actionLabel(entry: QuickCommand, running: boolean): string {
  const command = quickCommandName(entry)
  return running
    ? i18nT('components.quickCommands.stop', { command })
    : i18nT('components.quickCommands.run', { command })
}

function QuickCommandButton({ entry, running, onPress }: { entry: QuickCommand; running: boolean; onPress: () => void }) {
  const { tip, tipHandlers, tipId } = useInstantTip()
  return (
    <>
      <Btn
        danger={running}
        onClick={onPress}
        aria-label={actionLabel(entry, running)}
        className="max-w-[18rem] py-0.5 text-[12px]"
        {...tipHandlers}
      >
        {running
          ? <Square size={12} className="lucide-inline shrink-0" aria-hidden />
          : <Play size={12} className="lucide-inline shrink-0" aria-hidden />}
        {/* Stored text: the owner's label, or the line itself. */}
        <span className={entry.label ? 'truncate' : 'truncate font-mono'}>{quickCommandName(entry)}</span>
      </Btn>
      {/* The line a button runs: a label alone does not say, and a long line is cut. */}
      <InstantTip tip={tip} tipId={tipId} arrow className="w-max max-w-[min(26rem,calc(100vw-1rem))] whitespace-normal break-words font-mono">
        {entry.command}
      </InstantTip>
    </>
  )
}

/**
 * Run / Stop for the quick commands (`dashboard.terminal.quick_commands`), under
 * the terminal panel's tab strip. Nothing renders until a command is registered,
 * so the panel is unchanged for everyone who has none. Run opens a terminal tab in
 * `cwd` and types the line into it; the same button reads Stop while that command
 * runs and sends it Ctrl-C.
 *
 * A row of buttons holds at most two (`max-two-buttons-per-row`): up to two
 * commands are buttons, and beyond that the first stays a button and the rest move
 * into one overflow menu, whose rows do the same Run and Stop.
 */
export default function QuickCommandsBar({ cwd }: { cwd: string | undefined }) {
  const commands = useQuickCommands()
  const { status, run, stop, error, dismissError } = useQuickCommandRuns()
  if (commands.length === 0) return null
  const inline = commands.length <= INLINE_MAX ? commands : commands.slice(0, INLINE_WITH_MENU)
  const overflow = commands.slice(inline.length)
  const press = (entry: QuickCommand) => (status(entry.command) === 'running' ? stop(entry) : run(entry, cwd))
  return (
    <div className="shrink-0" data-testid="quick-commands">
      <div className="flex items-center gap-1.5 px-2 pb-1.5" role="group" aria-label={i18nT('components.quickCommands.label')}>
        {inline.map(entry => (
          <QuickCommandButton key={entry.command} entry={entry} running={status(entry.command) === 'running'} onPress={() => press(entry)} />
        ))}
        {overflow.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Btn
                className="!px-1.5 py-0.5"
                aria-label={i18nT('components.quickCommands.more')}
                title={i18nT('components.quickCommands.more')}
                data-testid="quick-commands-more"
              >
                <MoreHorizontal size={14} aria-hidden />
              </Btn>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-[190px] max-w-[min(26rem,calc(100vw-1rem))]">
              {overflow.map(entry => {
                const running = status(entry.command) === 'running'
                return (
                  <DropdownMenuItem key={entry.command} onSelect={() => press(entry)}>
                    {running
                      ? <Square size={13} className="shrink-0 text-danger" aria-hidden />
                      : <Play size={13} className="shrink-0 text-accent" aria-hidden />}
                    <span className="truncate">{actionLabel(entry, running)}</span>
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <ErrorNotice
        message={error}
        title={i18nT('components.quickCommands.error_title')}
        onDismiss={dismissError}
        variant="inline"
        askAgent
        className="mx-2 mb-1.5"
      />
    </div>
  )
}
