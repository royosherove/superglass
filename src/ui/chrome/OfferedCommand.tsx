import type { IconButtonProps } from '../kit'
import { CommandButton } from './CommandButton'
import { useCommand } from './useCommand'

/** After the press the keyboard is on the drawing, as after the command's key. */
const backToTheDrawing = (): void => (document.activeElement as HTMLElement | null)?.blur()

/**
 * The one command that a message offers, as a button that says the command's title and shows its key. It stands
 * while the command can run and is gone when it cannot.
 */
export function OfferedCommand({ command, tooltipSide, className }: { command: string; tooltipSide: IconButtonProps['tooltipSide']; className?: string }) {
  const offered = useCommand(command)
  if (!offered.enabled || offered.title === undefined) return null
  return (
    <CommandButton command={command} label={offered.title} size="sm" tooltipSide={tooltipSide} className={className} afterRun={backToTheDrawing}>
      {offered.title}
    </CommandButton>
  )
}
