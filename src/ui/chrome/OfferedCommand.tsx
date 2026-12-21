import { runCommand } from '../../commands/registry'
import { Button, Tooltip } from '../kit'
import type { IconButtonProps } from '../kit'
import { useAimedAt } from '../linked/restingPointer'
import { useCommand } from './useCommand'

/** After the press the keyboard is on the drawing, as after the command's key. */
const backToTheDrawing = (): void => (document.activeElement as HTMLElement | null)?.blur()

interface OfferedProps {
  command: string
  tooltipSide: IconButtonProps['tooltipSide']
  className?: string
}

/**
 * The button while it stands. A message comes by itself, so its button may come up under a pointer that rests on
 * what stood there: a press of that pointer is taken only once it was aimed at the button
 * (../linked/restingPointer.ts), and one that was not does nothing. A key on the button is taken at once. The
 * button waits anew each time it comes, so this stands only while the button does. It is the button alone, with
 * no box round it: the sheet of the page that shows it places it as that page's own child.
 */
function Offered({ command, title, chord, tooltipSide, className }: OfferedProps & { title: string; chord: string | undefined }) {
  const aimedAt = useAimedAt(command)
  return (
    <Tooltip content={title} shortcut={chord} side={tooltipSide}>
      <Button
        size="sm"
        className={className}
        data-command={command}
        onClick={(press) => {
          if (!aimedAt(press)) return
          runCommand(command)
          backToTheDrawing()
        }}
      >
        {title}
      </Button>
    </Tooltip>
  )
}

/**
 * The one command that a message offers, as a button that says the command's title and shows its key. It stands
 * while the command can run and is gone when it cannot. The page that shows it hears the pointer from before
 * the button comes (useHearsPointer).
 */
export function OfferedCommand({ command, tooltipSide, className }: OfferedProps) {
  const offered = useCommand(command)
  if (!offered.enabled || offered.title === undefined) return null
  return <Offered command={command} title={offered.title} chord={offered.chord} tooltipSide={tooltipSide} className={className} />
}
