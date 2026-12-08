import type { MakeGroup, Stage } from '../lenses/read'
import type { LensReading } from '../lenses/types'
import { betweenOf, pairsOf, withinTeam } from './between'
import { BETWEEN_COLOUR, MORE_TEAMS_COLOUR, NO_TEAM_COLOUR, TEAM_COLOURS } from './colours'
import { betweenInRun } from './run'
import { teamsOf } from './team'
import type { Team } from './team'
import { crossedSays, morePairs, namesOf, pairLines } from './run/runWords'
import { BETWEEN_TEAMS, elsewhereSays, legendSays, moreTeams, NO_TEAM_YET, pairLine, withCounts } from './words'

/**
 * What the lens "Teams" reads from a drawing: one group a team (its shapes, and the hand-offs and calls inside
 * it), "Between teams" (the connectors between two teams, in one colour that is no team's), and "No team yet"
 * (the shapes of a run that have none). It needs no run. The imports from the lenses are types only: the one
 * helper that makes a group is handed in, so the two folders make no ring of modules.
 */

/** The legend has a row of its own for this many teams; the teams after them are one row. */
export const TEAM_ROWS = TEAM_COLOURS.length

/** "Worth a look" names this many pairs of teams at the most, then how many more there are. */
const MOST_PAIRS = 5

/** The groups' ids: a team's by its key, so that a team named "between" is no other group. */
const teamGroup = (team: Team): string => `team:${team.key}`

export function teamsLens(stage: Stage, group: MakeGroup): Omit<LensReading, 'lens'> {
  const { doc, graph } = stage
  const teams = teamsOf(doc, graph)
  const drawn = (list: readonly Team[]) => list.filter((team) => team.count > 0)
  const rows = drawn(teams.list.slice(0, TEAM_ROWS))
  const rest = drawn(teams.list.slice(TEAM_ROWS))
  const crossings = betweenOf(graph)
  const pairs = pairsOf(crossings)
  const handOffs = pairs.reduce((sum, pair) => sum + pair.handOffs, 0)
  const calls = pairs.reduce((sum, pair) => sum + pair.calls, 0)
  const noTeam = new Set(teams.none)
  const none = group(stage, 'none', NO_TEAM_YET, NO_TEAM_COLOUR, (s) => noTeam.has(s))
  const named = rows.length + rest.length

  const groups = rows.map((team) => group(stage, teamGroup(team), team.name, team.color, (s) => teams.of(s) === team, withinTeam(graph, team.key)))
  if (rest.length > 0) {
    const others = new Set<Team | null>(rest)
    groups.push(group(stage, 'more', moreTeams(rest.length), MORE_TEAMS_COLOUR, (s) => others.has(teams.of(s)), rest.flatMap((team) => withinTeam(graph, team.key))))
  }
  // The crossings' count is of connectors: the group holds no shape.
  if (crossings.length > 0) groups.push({ ...group(stage, 'between', BETWEEN_TEAMS, BETWEEN_COLOUR, () => false, crossings.map((crossing) => crossing.link)), count: handOffs + calls })
  // With no team anywhere nothing is ringed: the sentence says where to begin.
  if (named > 0 && none.count > 0) groups.push(none)

  const name = (key: string): string => teams.list.find((team) => team.key === key)?.name ?? key
  // With a run the lines are of the whole run (a reading has no playhead); with none, of the drawing.
  const inRun = betweenInRun(stage.run, graph)
  const found = inRun ? pairLines(inRun, { ...namesOf(graph), team: name }) : pairs.map((pair) => pairLine(name(pair.from), name(pair.to), pair.handOffs, pair.calls))
  const ofDrawing = legendSays(named, handOffs, calls, none.count)
  // With a run the first sentence is the run's: how often work crossed and how long it waited in all.
  const said = inRun && named > 0 ? [crossedSays(inRun), ...ofDrawing.slice(1)] : ofDrawing
  // A count holds the shapes of the diagrams inside too: where that is more than a person sees, the words say it.
  const elsewhere = groups.filter((one) => one.id !== 'between').map((one) => ({ name: one.name, elsewhere: one.count - one.nodes.length })).filter((one) => one.elsewhere > 0)
  const says = elsewhere.length > 0 ? withCounts(said, elsewhereSays(elsewhere)) : said
  const listed = found.slice(0, MOST_PAIRS)
  if (found.length > listed.length) listed.push(morePairs(found.length - listed.length))
  return { groups, focus: false, says, found: listed.map((say) => ({ say })) }
}
