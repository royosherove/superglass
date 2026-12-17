import { ofRegistry, present } from '../../scene/overlay/menuRows'
import type { Point } from '../../scene/overlay/menuTarget'
import type { MenuActionItem } from '../kit'

/** The two commands of the selected shapes that change in a later phase, in the order of their rows. */
const LATER_COMMANDS = ['phase.takeBack', 'phase.same'] as const

/**
 * The rows of a shape's right click for shapes that change in a later phase, in both interfaces. Each row is its
 * command, by the command's title, and stands only where the command can run: elsewhere it is left out, not
 * greyed, so the menu of every other selection is what it was.
 */
export function laterRows(at: Point): MenuActionItem[] {
  return present(LATER_COMMANDS.map((id) => ofRegistry(id, at))).filter((row) => !row.disabled)
}
