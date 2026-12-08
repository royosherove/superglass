import { ofRegistry, present } from '../../scene/overlay/menuRows'
import type { Point } from '../../scene/overlay/menuTarget'
import type { MenuItem } from '../kit'
import { POINT_COMMANDS } from './ids'

/**
 * The two rows of a shape's right click, in both interfaces: the start point's over the end point's. Each row
 * is its command: its words are the command's title as it stands ("Set start point", "Remove end point", "Set
 * start point on 3 shapes"), greyed when the command is, left out when it is not registered.
 */
export function startEndRows(at: Point): MenuItem[] {
  return present(POINT_COMMANDS.map(([id]) => ofRegistry(id, at)))
}
