import { getCommand, runCommand } from '../../commands/registry'
import { EXTEND_GUIDE } from '../extendGuide/guideCommand'
import { Button, cx } from '../kit'
import './ownShapesDoor.css'

/** What a person reads where a search for a shape found none, before the button. */
export const OWN_SHAPES = 'You can add your own shapes.'

/**
 * The line under the sentence of a search that found no shape: that a person can add shapes of their own, and
 * one button to the dialog that says how. The button bears the title of the dialog's command and runs it by
 * the registry. `leave` closes the list that asks first: a dialog opens over the page, not over a list.
 * `className`: where the list that shows the line gives it room by a class of its own.
 */
export function OwnShapesDoor({ leave, className }: { leave: () => void; className?: string }) {
  const title = getCommand(EXTEND_GUIDE)?.title
  if (title === undefined) return null
  const open = (): void => {
    leave()
    runCommand(EXTEND_GUIDE)
  }
  return (
    <p className={cx('own-shapes-door', className)} data-own-shapes-door="">
      <span>{OWN_SHAPES}</span>
      <Button size="sm" onClick={open}>
        {title}
      </Button>
    </p>
  )
}
