/**
 * Every sentence of the lanes, in one place. The planner knows nothing of teams; these words are of the one
 * key the lanes have today, the team.
 */

export const LANES_TITLE = 'Arrange in lanes by team'
/**
 * The words each is found by beside its title. The everyday ones among them led to other rows of the list of
 * commands before these two came: there the two stand behind (their group of src/commands/palette/stepsAside.ts).
 */
export const LANES_KEYWORDS = 'swimlane swimlanes lanes team teams rows ownership'
/** Each is as long as its row of the list of commands has room for beside its title (src/commands/defs/rowsAndPlacing.test.ts). */
export const LANES_HINT = 'One lane a team, each with its name. One press puts the shapes back.'
export const BACK_TITLE = 'Put the shapes back as before the lanes'
export const BACK_KEYWORDS = 'undo lanes back restore my drawing'
export const BACK_HINT = 'Every shape goes back to where it stood before.'

export const NO_SHAPES = 'The diagram has no shapes yet'
export const NOTHING_MOVES = 'Every shape that has a team is hidden, locked or dimmed: nothing can move into a lane.'
export const IN_LANES_ALREADY = 'The shapes stand in their lanes already.'

/** Why "Put the shapes back…" is greyed. */
export const BACK_NOTHING = 'Nothing was arranged in lanes here.'
/**
 * The drawing stands in lanes and this browser keeps no places of a press: it was laid in lanes on another
 * computer, or its teams only happen to stand in rows. Nothing in a file tells the two apart: the sentence is
 * true of both.
 */
export const BACK_NOT_HERE = 'The shapes were not laid in lanes here: this computer keeps no places from before.'
export const BACK_GONE = 'The shapes no longer stand in the lanes: there is nothing to put back.'

const many = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`

/** All that may move is of one team. */
export function oneLane(team: string): string {
  return `Every shape is of ${team}: there is one lane.`
}

export interface Arranged {
  shapes: number
  lanes: number
  /** The hand-offs between two teams, counted from the two ends' teams. */
  handOffs: number
  /** What the shapes show from this press on, as the legend's title says it; null where the view showed it already. */
  shows: string | null
  /** The key of Undo, as this computer names it. */
  undo: string
  /** Where the places from before are kept: in the browser, or only by the page when the browser refused. */
  kept: 'computer' | 'page'
  /** The drawing has a saved view, or a film's camera mark, that was set by a pose: it does not follow the shapes. */
  views: boolean
}

export const VIEWS_STAY = 'Saved views keep looking where they looked.'

/** What one press did, and the two ways back. */
export function arrangedSays(a: Arranged): string {
  const crosses = a.handOffs === 0 ? 'No hand-off goes from one team to another.' : `${many(a.handOffs, 'hand-off between teams crosses', 'hand-offs between teams cross')} a lane.`
  const kept = a.kept === 'computer' ? 'the places from before are kept on this computer.' : 'the places from before are kept until this page is closed.'
  return [`Arranged ${many(a.shapes, 'shape', 'shapes')} in ${many(a.lanes, 'lane', 'lanes')} by team.`, crosses, ...(a.shows === null ? [] : [`${a.shows}.`]), ...(a.views ? [VIEWS_STAY] : []), `${a.undo} puts everything back; ${kept}`].join(' ')
}

/** Zones that hold shapes of more than one team stand whole in one lane, and are said. */
export function mixedSays(zones: number): string {
  return zones === 1
    ? '1 zone holds shapes of more than one team: it stands in the lane of most of its shapes.'
    : `${zones} zones hold shapes of more than one team: each stands in the lane of most of its shapes.`
}

/** The words that lead the list of commands to the way back (their row of src/commands/palette/firstRows.ts). */
export const BACK_TYPED = 'lanes back'

/** Said as a drawing opens in the lanes a press of this browser left it in; `palette` is the key of the list of commands. */
export function standsInLanes(palette: string): string {
  return `This drawing stands in lanes by team. ${palette}, ${BACK_TYPED}, puts the shapes back.`
}

/** What the press back did. */
export function putBackSays(shapes: number, undo: string): string {
  return `Put ${many(shapes, 'shape', 'shapes')} back where ${shapes === 1 ? 'it' : 'they'} stood before the lanes. ${undo} brings the lanes back.`
}

/** The second, smaller line of a lane's title: the shapes of other teams that stand in its zones, most first. */
export function alsoHolds(others: ReadonlyArray<{ shapes: number; team: string }>): string {
  return `with ${others.map((other) => `${many(other.shapes, 'shape', 'shapes')} of ${other.team}`).join(' and ')} in its zones`
}
