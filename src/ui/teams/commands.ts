import { onlyIn } from '../../commands/interface'
import type { CommandDef } from '../../commands/meta'
import { SELECT_FIRST, SET_TEAM, SET_TEAM_HINT, SET_TEAM_KEYWORDS } from '../../factory/teams/words'
import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { BESIDE } from '../suggest/place'
import { shapeOnScreen } from '../whatIs/onStage'
import { SET_TEAM_ID } from './ids'
import { openTeamMenu } from './store'
import type { TeamMenuAt } from './store'

/**
 * The one command of teams in this sitting: "Set the team…" opens, beside what is selected, the menu of the
 * drawing's teams (./TeamMenu.tsx). It has no key of its own: it is found in the list of commands by "team",
 * in Factory > Shapes show, and by the row "Team" of the Design panel. Of AI factory alone: in Basic it is
 * greyed and says so.
 */

const selectedShapes = (): ID[] => useUI.getState().selection.nodeIds

/**
 * Where the menu opens: beside the upper right-hand corner of what is selected, so that the shapes are seen
 * beside its rows; in the window's upper middle where the stage shows none of them.
 */
function besideSelection(): TeamMenuAt {
  const boxes = selectedShapes().flatMap((id) => shapeOnScreen(id) ?? [])
  if (boxes.length === 0) return { x: window.innerWidth / 2, y: window.innerHeight / 3 }
  return { x: Math.max(...boxes.map((box) => box.left + box.width)) + BESIDE, y: Math.min(...boxes.map((box) => box.top)) }
}

export function teamCommands(): CommandDef[] {
  return onlyIn('factory', [
    {
      id: SET_TEAM_ID,
      title: SET_TEAM,
      group: 'Factory',
      keywords: SET_TEAM_KEYWORDS,
      enabled: () => selectedShapes().length > 0,
      run: () => openTeamMenu(besideSelection()),
      meta: { hint: SET_TEAM_HINT, unavailable: () => (selectedShapes().length > 0 ? undefined : SELECT_FIRST) },
    },
  ])
}
