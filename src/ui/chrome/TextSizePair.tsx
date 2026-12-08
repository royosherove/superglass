import { runCommand } from '../../commands/registry'
import { asSentence } from '../../model/shapeWords'
import { useUI } from '../../store/uiStore'
import { useShellCommand } from '../factory/useShellCommand'
import { Button, Tooltip } from '../kit'
import { useTextSize } from '../settings/textSizeChoices'
import { TEXT_LARGER, TEXT_SMALLER } from '../settings/textSizeCommands'
import { TEXT_SIZE_TITLE } from '../settings/TextSizePart'
import { PAIR } from './pairFit'
import './textSizePair.css'

/** The pair, smaller first, as a person reads it: a letter and the way its size goes. */
const STEPS = [
  { command: TEXT_SMALLER, said: 'A−' },
  { command: TEXT_LARGER, said: 'A+' },
] as const

/**
 * One of the pair. Its name, its tooltip and what a press does are its command's. At the end of the steps it is
 * greyed for a person and not disabled for the browser, so that a resting pointer still reaches it: its
 * name then says why, and a press says the reason once and does nothing else. No button while no command is
 * registered.
 */
function Step({ command, said }: (typeof STEPS)[number]) {
  // The size can change with no store changing (Settings' own row, another window): the button follows the size.
  useTextSize()
  const { registered, title, enabled, unavailable } = useShellCommand(command)
  if (!registered || !title) return null
  const name = !enabled && unavailable ? `${title}. ${asSentence(unavailable)}` : title
  return (
    <Tooltip content={name}>
      <Button
        variant="ghost"
        size="sm"
        className="chrome-status__text-step"
        aria-label={name}
        aria-disabled={!enabled || undefined}
        data-command={command}
        onClick={() => {
          if (!runCommand(command) && unavailable) useUI.getState().toast(asSentence(unavailable))
        }}
      >
        {said}
      </Button>
    </Tooltip>
  )
}

/**
 * "A−" and "A+" in the status bar: the one way to change the size of the interface text in one press, with no
 * key and no dialog. The bar shows the pair only where it
 * costs the corner beside it no word (./pairFit.ts).
 */
export function TextSizePair() {
  return (
    <span className={PAIR} role="group" aria-label={TEXT_SIZE_TITLE}>
      {STEPS.map((step) => (
        <Step key={step.command} {...step} />
      ))}
    </span>
  )
}
