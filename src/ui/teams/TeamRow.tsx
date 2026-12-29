import { runCommand } from '../../commands/registry'
import { ROW_LABEL, selectionSays, SET_TEAM, teamFromWords } from '../../factory/teams/words'
import type { Color, ID } from '../../model/types'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { Button, Field } from '../kit'
import { nameOfStation, teamOfShape, teamsNow } from './actions'
import { SET_TEAM_ID } from './ids'
import './teams.css'

/**
 * What the row says of the selected shapes and zones (null where none of them has a team: the label and the
 * button say it), and the colour of the one team they are of (null: none, or several).
 */
function rowSays(ids: readonly ID[]): { words: string | null; color: Color | null } {
  const found = ids.map(teamOfShape)
  const keys = [...new Set(found.flatMap((team) => (team ? [team.key] : [])))]
  if (keys.length === 0) return { words: null, color: null }
  const teams = teamsNow().list
  const named = keys.map((key) => teams.find((team) => team.key === key))
  const names = named.map((team, index) => team?.name ?? keys[index])
  const one = found.length === 1 ? found[0] : null
  // One shape says from where its team comes when it is not its own.
  const words = one ? teamFromWords(names[0], one.from, nameOfStation(one.by)) : selectionSays(names, found.includes(null))
  return { words, color: keys.length === 1 ? (named[0]?.color ?? null) : null }
}

/**
 * The row "Team" of the Design panel, for one shape, several, or a zone: the team's colour and name (and from
 * where it comes, when it is not the shape's own), and the button that opens the menu "Set the team…"; where no
 * selected shape has a team, the label and the button alone. ONE line:
 * the panel's foot never stands between two lines of it; what the line cuts is whole in the words' tooltip.
 */
export function TeamRow({ nodeIds }: { nodeIds: readonly ID[] }) {
  // Read with the document as the stage draws it: the row follows every change of a team, and of the name of the shape or zone that gives one.
  useDocWithShapesOnStage()
  const { words, color } = rowSays(nodeIds)
  return (
    <Field label={ROW_LABEL} className="team-row">
      <div className="team-row__value">
        {color !== null && <span className="team-swatch" style={{ background: color }} aria-hidden="true" />}
        {words !== null && (
          <span className="team-row__words" title={words}>
            {words}
          </span>
        )}
        <Button size="sm" onClick={() => runCommand(SET_TEAM_ID)}>
          {SET_TEAM}
        </Button>
      </div>
    </Field>
  )
}
