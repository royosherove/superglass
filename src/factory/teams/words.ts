import { nameInMarksWhole } from '../../api/labelSaid'
import { formatCount } from '../words'
import { TEAM_NAME_MOST } from './team'
import type { TeamFrom } from './team'

/**
 * EVERY SENTENCE about teams, in one place: the lens, the legend, the menu, the row of the Design panel and the
 * messages. In this product every connector that carries work is "a hand-off", so the new thing is never
 * called that alone: it is "a hand-off between teams", under the heading "Between teams". Pure.
 */

export const LENS_NAME = 'Teams'
export const LENS_ABOUT = 'Which team each shape is of, and where work goes from one team to another.'

export const BETWEEN_TEAMS = 'Between teams'
export const NO_TEAM_YET = 'No team yet'

export const SET_TEAM = 'Set the team…'
export const SET_TEAM_KEYWORDS = 'team owner owns ownership assign swimlane lane'
export const SET_TEAM_HINT = 'Say which team runs the selected shapes, or rename a team'
export const SELECT_FIRST = 'Select a shape first'
/** The menu's name for who cannot see it, and the words in its empty field. */
export const MENU_LABEL = 'Set the team'
export const FIELD_HINT = 'Type a team’s name'
/** The keys of the menu, said on the menu itself. */
export const MENU_KEYS = '↑ ↓ choose · Enter set · → rename · Esc close'
export const RENAME_KEYS = 'Enter rename everywhere · Esc back'
/** Said in place of the keys while a field of the menu is full: what was typed past the bound is not in it. */
export const NAME_AT_MOST = `A team’s name is one line of ${TEAM_NAME_MOST} characters at the most.`
/** The menu's last row, and what the row of the Design panel says of a shape with none. */
export const NO_TEAM = 'No team'
/** The tick at a team's row of the menu, said to who cannot see it. */
export const TICKED = 'Every selected shape is of this team'
export const ROW_LABEL = 'Team'

/** What every reading of a drawing with no team says: where to begin. */
export const NO_TEAM_ANYWHERE = `No shape has a team yet. Select shapes, then ${SET_TEAM}`

const counted = (n: number, one: string, many: string): string => `${formatCount(n)} ${n === 1 ? one : many}`
const handOffs = (n: number): string => counted(n, 'hand-off', 'hand-offs')
const calls = (n: number): string => counted(n, 'call', 'calls')

/** "2 more teams": the legend's one row for the teams after the tenth. */
export function moreTeams(n: number): string {
  return counted(n, 'more team', 'more teams')
}

/** "3 teams": the row of the Design panel, of shapes of several. */
export function severalTeams(n: number): string {
  return counted(n, 'team', 'teams')
}

/** "New team “Platform”": the menu's one row for a name the drawing has not. */
export function newTeam(name: string): string {
  return `New team ${nameInMarksWhole(name)}`
}

/** "Rename Platfrom": the pencil at a team's row. */
export function renameTeamLabel(name: string): string {
  return `Rename ${name}`
}

/** How work crosses between the teams of a drawing, from its connectors alone. */
function crossesSentence(handOffCount: number, callCount: number): string {
  if (handOffCount === 0 && callCount === 0) return 'No work crosses between teams.'
  const on = [handOffCount > 0 ? handOffs(handOffCount) : '', callCount > 0 ? calls(callCount) : ''].filter((part) => part !== '')
  return `Work crosses between teams on ${on.join(' and ')}.`
}

/**
 * What the legend says under the lens, two sentences at the most: how many teams and how work crosses between
 * them, then how many shapes of a run have no team yet. With no team anywhere: where to begin.
 */
export function legendSays(teams: number, handOffCount: number, callCount: number, none: number): string[] {
  if (teams === 0) return [NO_TEAM_ANYWHERE]
  const says = [`${severalTeams(teams)}. ${crossesSentence(handOffCount, callCount)}`]
  if (none > 0) says.push(`${counted(none, 'shape has', 'shapes have')} no team yet.`)
  return says
}

/**
 * A group's count is of the whole drawing, the diagrams inside shapes too (the lenses' rule): where it holds
 * more than the shapes on the stage, how many of each group stand elsewhere, so that a person can check each
 * count by the shapes they see. `groups`: each such group's name, and how many of its shapes are not on the stage.
 */
export function elsewhereSays(groups: readonly { name: string; elsewhere: number }[]): string {
  return `The counts are of the whole drawing. Not in this diagram: ${groups.map((group) => `${group.name} ${formatCount(group.elsewhere)}`).join(', ')}.`
}

/** The legend holds two sentences of a lens (the specification's 2.7): what is said of the counts goes with the second. */
export function withCounts(says: readonly string[], counts: string): string[] {
  return says.length < 2 ? [...says, counts] : [...says.slice(0, -1), `${says[says.length - 1]} ${counts}`]
}

/** "Platform to Security: 3 hand-offs, 1 call": one pair of teams, from the drawing. */
export function pairLine(from: string, to: string, handOffCount: number, callCount: number): string {
  const on = [handOffCount > 0 ? handOffs(handOffCount) : '', callCount > 0 ? calls(callCount) : ''].filter((part) => part !== '')
  return `${from} to ${to}: ${on.join(', ')}`
}

/** "Platform to Security: 14 times": one pair of teams, of a whole run. */
export function pairInRunLine(from: string, to: string, times: number): string {
  return `${from} to ${to}: ${counted(times, 'time', 'times')}`
}

/**
 * A shape's team as the row of the Design panel says it: the name alone when it is the shape's own, else from
 * where it comes, by the name of the zone, the person or the shape that carries it.
 */
export function teamFromWords(team: string, from: TeamFrom, by: string): string {
  if (from === 'zone') return `${team}, from the zone ${by}`
  if (from === 'serves') return `${team}, from ${by}, whom it keeps work for`
  if (from === 'holder') return `${team}, from ${by}, which holds it`
  return team
}

/** What was given a team: so many shapes, or one zone with the shapes in it that take its team. */
export type Given = { shapes: number } | { zone: string; inside: number }

/** "6 shapes are of Platform now.", "The zone Review and the 4 shapes in it are of Security now.", "6 shapes have no team now." */
export function givenSays(given: Given, team: string | null): string {
  const many = 'zone' in given ? given.inside > 0 : given.shapes !== 1
  const who = 'zone' in given ? `The zone ${given.zone}${given.inside > 0 ? ` and the ${counted(given.inside, 'shape', 'shapes')} in it` : ''}` : counted(given.shapes, 'shape', 'shapes')
  if (team === null) return `${who} ${many ? 'have' : 'has'} no team now.`
  return `${who} ${many ? 'are' : 'is'} of ${team} now.`
}

/** "Ctrl+Z takes it back.": after every change of a team, with the key as this computer writes it. */
export function takesBack(undo: string): string {
  return `${undo} takes it back.`
}

/** "Platfrom is called Platform now: 6 shapes." and, where the new name is another team's, "Platfrom is joined to Platform: 6 shapes." */
export function renamedSays(from: string, to: string, shapes: number, joined: boolean): string {
  return `${from} is ${joined ? 'joined to' : 'called'} ${to}${joined ? '' : ' now'}: ${counted(shapes, 'shape', 'shapes')}.`
}

/**
 * The team of what is selected, as the row of the Design panel says it of several shapes: the one name they
 * share, else how many teams they are of, and whether some have none.
 */
export function selectionSays(names: readonly string[], someHaveNone: boolean): string {
  if (names.length === 0) return NO_TEAM
  if (!someHaveNone) return names.length === 1 ? names[0] : severalTeams(names.length)
  return `${names.length === 1 ? names[0] : severalTeams(names.length)}, and some with no team`
}
