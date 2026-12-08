import type { Seconds, StationId } from '../../../model/types'
import type { FactoryGraph } from '../../engine'
import { THRESHOLDS } from '../../findings/thresholds'
import { formatCount, formatMoney, formatSpan, kindName } from '../../words/format'
import { teamOf } from '../team'
import type { TeamTotals } from './byTeam'
import type { BetweenInRun, PairInRun } from './types'

/**
 * Every sentence about the hand-offs between teams of a run: the legend's, the badge's, the look's and the
 * texts'. THE NUMBER SAID AS "waits" IS THE TYPICAL WAIT (half the pieces wait less); the slow one and the sum
 * stand in the table and in the long line. A wait too short to be news (`THRESHOLDS.standsStill`) is told in no
 * sentence. Pure.
 */

export const LOOK_NAME = 'Hand-offs between teams'
export const LOOK_EMPTY = {
  title: 'No work crossed from one team to another in this run.',
  hint: 'Give the shapes their teams (Set the team…): a hand-off from a shape of one team to a shape of another shows here, with how long the work waited.',
}
/** The row's own name is the shape the work arrives at. */
export const LOOK_COLUMNS = ['From', 'To', 'Work', 'Times', 'Typical wait', 'Slow wait', 'Waited in all'] as const
export const WAITING_NOW = 'Waiting for another team now'
export const CALLS_BETWEEN = 'Calls between teams'
export const NO_CALLS_KEPT = 'This run keeps no calls, so calls between teams are not counted.'
export const WAITED_MOST_BETWEEN = 'Waited most between teams:'
export const BY_TEAM = 'By team:'
/** The texts list this many pairs, the look's table this many rows. */
export const TEXT_PAIRS = 5
export const TABLE_ROWS = 40

/** How a team and a shape are called in a sentence. */
export interface Names {
  team: (key: string) => string
  shape: (id: StationId) => string
}

/**
 * The names of a graph: a team by the spelling of the first shape that is of it, a shape by what is written on
 * it (the rule of `shapeName`, src/factory/findings/sentences.ts).
 */
export function namesOf(graph: FactoryGraph): Names {
  const teams = new Map<string, string>()
  for (const station of graph.stations.values()) {
    const team = teamOf(station, graph)
    if (team && !teams.has(team.key)) teams.set(team.key, team.name)
  }
  return {
    team: (key) => teams.get(key) ?? key,
    shape: (id) => {
      const station = graph.stations.get(id)
      return station ? station.label.trim() || station.concept || station.nodeId : 'a shape that is no longer in the drawing'
    },
  }
}

const counted = (count: number, one: string, many: string): string => `${formatCount(count)} ${count === 1 ? one : many}`
const times = (count: number): string => counted(count, 'time', 'times')
const tells = (wait: Seconds): boolean => wait >= THRESHOLDS.standsStill
const more = (count: number, one: string, many: string): string => (count > 0 ? ` and ${counted(count, `more ${one}`, `more ${many}`)}` : '')

/** "12 calls went between teams", or nothing where none did. */
function callsSay(between: BetweenInRun): string {
  const asked = between.pairs.reduce((sum, pair) => sum + (pair.asks ?? 0), 0)
  return asked > 0 ? `${counted(asked, 'call', 'calls')} went between teams` : ''
}

/** What a count is of: the run up to a playhead before its end (`soFar`), the one piece of work in hand (`piece`). */
export interface CountOf {
  soFar: boolean
  piece: boolean
}

const WHOLE_RUN: CountOf = { soFar: false, piece: false }

/** "No work crossed between teams in this run.", said of what was counted. */
function noneCrossedSays(of: CountOf): string {
  if (of.piece) return of.soFar ? 'This piece of work has not crossed between teams yet.' : 'This piece of work did not cross between teams.'
  return of.soFar ? 'No work has crossed between teams yet in this run.' : 'No work crossed between teams in this run.'
}

/**
 * "Work crossed between teams 31 times in this run and waited 6.2 days in all.", and where teams also asked each
 * other, ", and 12 calls went between teams." The sentence says what it counts: "so far in this run" at a
 * playhead before the end, "This piece of work crossed between teams 5 times…" with one piece in hand.
 */
export function crossedSays(between: BetweenInRun, of: CountOf = WHOLE_RUN): string {
  const calls = callsSay(between)
  const where = `${of.soFar ? ' so far' : ''}${of.piece ? '' : ' in this run'}`
  if (between.crossed === 0) return calls === '' ? noneCrossedSays(of) : `${of.piece ? 'This piece of work was not' : 'No work was'} handed from one team to another${where}; ${calls}.`
  const waited = tells(between.waited) ? ` and waited ${formatSpan(between.waited)} in all` : ''
  return `${of.piece ? 'This piece of work' : 'Work'} crossed between teams ${times(between.crossed)}${where}${waited}${calls === '' ? '' : `, and ${calls}`}.`
}

/** "31 times, waited 6.2 days": what the look counts so far, for the card on the stage. */
export function countSays(between: BetweenInRun): string {
  return `${times(between.crossed)}${tells(between.waited) ? `, waited ${formatSpan(between.waited)}` : ''}`
}

/** The pairs that work crossed between by a hand-off: a pair of calls alone is said apart. */
export function handedPairs(between: BetweenInRun): PairInRun[] {
  return between.pairs.filter((pair) => pair.times > 0)
}

/**
 * "Platform to Security: 14 times, of them 3 came back, waits 2.1 days": one line of the legend. Where the same
 * two teams hand over at more than one shape, each line says at which. After them, the pairs that only ask
 * each other ("Platform asks Security at Gate: 12 calls, answered in 2 min").
 */
export function pairLines(between: BetweenInRun, names: Names): string[] {
  const pairs = handedPairs(between)
  const several = (pair: PairInRun): boolean => pairs.some((other) => other !== pair && other.from === pair.from && other.to === pair.to)
  const handed = pairs.map((pair) => {
    const where = several(pair) ? ` at ${names.shape(pair.at)}` : ''
    const back = pair.cameBack > 0 ? `, of them ${formatCount(pair.cameBack)} came back` : ''
    const waits = tells(pair.typical) ? `, waits ${formatSpan(pair.typical)}` : ''
    return `${names.team(pair.from)} to ${names.team(pair.to)}${where}: ${times(pair.times)}${back}${waits}`
  })
  const asked = between.pairs.filter((pair) => pair.times === 0 && (pair.asks ?? 0) > 0).map((pair) => asksSays(pair, names))
  return [...handed, ...asked]
}

/** "from Platform: 14 · waits 2.1 days and 2 more teams": what stands at a receiving shape, of the pair that waits longest there. */
export function badgeSays(pair: PairInRun, others: number, names: Names): string {
  return `from ${names.team(pair.from)}: ${formatCount(pair.times)}${tells(pair.typical) ? ` · waits ${formatSpan(pair.typical)}` : ''}${more(others, 'team', 'teams')}`
}

/** A callout of the look at a receiving shape: its title and its lines. */
export function calloutSays(pair: PairInRun, names: Names): { title: string; lines: string[] } {
  return { title: `From ${names.team(pair.from)}`, lines: tells(pair.typical) ? [times(pair.times), `waits ${formatSpan(pair.typical)}`] : [times(pair.times)] }
}

/** What was handed: the kinds of work by their names, two at the most, then "and {n} more". */
export function workSays(pair: PairInRun, graph: FactoryGraph): string {
  const named = pair.kinds.slice(0, 2).map((kind) => kindName(graph, kind))
  const rest = pair.kinds.length - named.length
  return `${named.join(', ')}${rest > 0 ? ` and ${formatCount(rest)} more` : ''}`
}

/** One row of the look's table, in the order of `LOOK_COLUMNS`. */
export function tableCells(pair: PairInRun, graph: FactoryGraph, names: Names): string[] {
  return [names.team(pair.from), names.team(pair.to), workSays(pair, graph), formatCount(pair.times), formatSpan(pair.typical), formatSpan(pair.slow), formatSpan(pair.waitedInAll)]
}

/** "and 3 more pairs of teams", under a table that is cut. */
export function morePairs(count: number): string {
  return `and ${counted(count, 'more pair of teams', 'more pairs of teams')}`
}

/** "and 2 more pieces of work", under the list of waiting work where it is cut. */
export function moreWaiting(count: number): string {
  return `and ${counted(count, 'more piece of work', 'more pieces of work')}`
}

/** "Platform asks Security at Gate: 12 calls, answered in 2 min": the calls from one team to another. */
export function asksSays(pair: PairInRun, names: Names): string {
  const answered = pair.answeredIn === undefined ? 'none answered yet' : `answered in ${formatSpan(pair.answeredIn)}`
  return `${names.team(pair.from)} asks ${names.team(pair.to)} at ${names.shape(pair.at)}: ${counted(pair.asks ?? 0, 'call', 'calls')}, ${answered}`
}

/** "Pull request 27 at Inbox, for Security: 3 h so far": a piece of work that waits for another team at the playhead. */
export function waitingSays(work: string, at: StationId, to: string, waited: Seconds, names: Names): string {
  return `${work} at ${names.shape(at)}, for ${names.team(to)}${tells(waited) ? `: ${formatSpan(waited)} so far` : ''}`
}

/**
 * "- Platform to Security at Security review: 14 times (pull request, change and 1 more), typical wait 2.1
 * days, slow 4 days, 29 days in all": the long line of the texts. `pace`: the bottleneck's own sentence where
 * the receiving shape is the run's bottleneck; this line writes no verdict of its own.
 */
export function longLine(pair: PairInRun, graph: FactoryGraph, names: Names, pace: string | null): string {
  const waits = tells(pair.slow) ? `, typical wait ${formatSpan(pair.typical)}, slow ${formatSpan(pair.slow)}, ${formatSpan(pair.waitedInAll)} in all` : ''
  const back = pair.cameBack > 0 ? `, of them ${formatCount(pair.cameBack)} came back` : ''
  return `- ${names.team(pair.from)} to ${names.team(pair.to)} at ${names.shape(pair.at)}: ${times(pair.times)} (${workSays(pair, graph)})${back}${waits}${pace === null ? '' : `. ${pace}`}`
}

/** "- Platform: $41, worked 3.2 days, waited 12 days": what a team's shapes add up to in a run. */
export function teamLine(team: TeamTotals): string {
  return `- ${team.name}: ${formatMoney(team.cost)}, worked ${formatSpan(team.worked)}, waited ${formatSpan(team.waited)}`
}
