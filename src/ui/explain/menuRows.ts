import { explainLabel } from '../../model/explanation'
import { command, ofRegistry, present, submenu } from '../../scene/overlay/menuRows'
import type { Point } from '../../scene/overlay/menuTarget'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { MenuItem } from '../kit'
import { EXPLAIN_SHOW_PICTURE, EXPLAIN_WRITE, explainSame } from './commands'
import { rowLabel, rowWarning, sameOfSelection } from './same'
import { USE_FOR } from './words'

/**
 * An explanation's rows of the stage's right-click menu, for a shape's menu and a connector's alike: the door
 * to the dialog, in the words that say what it will do for this selection; where what is selected shows an
 * explanation with a picture, the row that shows it large; and, for ONE shape that shows an explanation, "Use
 * this explanation for" with the four ways of being the same, each with how many shapes it would change and,
 * under its name, whether other shapes' own words would be replaced. Every row is its command: greyed when the
 * command is, left out when it is not registered.
 */
export function explainRows(at: Point): MenuItem[] {
  const { doc } = useDoc.getState()
  const { nodeIds, edgeIds } = useUI.getState().selection
  const write = present([ofRegistry(EXPLAIN_WRITE, at, { label: explainLabel(doc, nodeIds, edgeIds) })])
  // A menu is short: the row is there where there is a picture to show, and not greyed on every other item.
  const large = present([ofRegistry(EXPLAIN_SHOW_PICTURE, at)]).filter((row) => !row.disabled)
  const { same } = sameOfSelection(doc, nodeIds, edgeIds)
  if (!same || write.length === 0) return [...write, ...large]
  return [...write, ...large, submenu('explainSame', USE_FOR, same.rows.map((row) => command(explainSame(row.by), rowLabel(row), at, { description: rowWarning(row) })))]
}
