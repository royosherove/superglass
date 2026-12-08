import { Ellipsis } from 'lucide-react'
import { buildContextMenu } from '../../scene/overlay/contextMenu'
import { targetByKey } from '../../scene/overlay/menuTarget'
import { MenuButton } from '../kit'
import type { MenuItem, Side } from '../kit'
import './foldedTools.css'

/** What the one button is named: its accessible name and its tooltip. */
export const FOLDED_TOOLS = 'Tools for this selection'

/** The selection's own menu, the one a right click on it opens: for the selection as it is. */
function selectionMenu(): MenuItem[] {
  const asked = targetByKey()
  return asked ? buildContextMenu(asked.target, asked.at) : []
}

/**
 * THE TOOLS OF A SELECTION FOLDED TO ONE BUTTON: where the stage has no place for the
 * bar at any of its sizes, the room gives it the place of one button (scene/stageRoom/fold.ts) and the bar
 * wears `data-folded="true"`. This button is then all of it: the tools' own sign of "More actions", and under
 * it the selection's own menu, opened at the button. In a bar that is not folded it is not on the page
 * (foldedTools.css).
 */
export function FoldedTools({ away }: { away: Side }) {
  return (
    <span className="seltool__folded">
      <MenuButton label={FOLDED_TOOLS} icon={<Ellipsis />} align="end" items={selectionMenu} tooltipSide={away} name="selection-tools" />
    </span>
  )
}
