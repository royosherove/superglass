import { cutsBetween } from './connectorCrossings'
import type { PlanLeg } from './connectorCrossings'
import { CORNERS_TOGETHER, joinsBetween, shareAShape } from './arrowsJoined'
import type { DrawnArrow, Join } from './arrowsJoined'
import { SHARED_MIN, sharedLength } from './check'
import type { Leg } from './check'
import type { Rect2 } from '../model/geometry'
import type { EdgeItem } from '../model/types'

/**
 * The connectors of a drawing held against each other, each two of them: what a tidy reads after every connector that
 * it turns (./connectorTidy.ts). Where few of them lie otherwise than in the reading before, those alone are held
 * against the others, and what any two others say to each other is taken from that reading.
 */

/** One connector as it is drawn, for holding it against another. The same object is the same line. */
export interface DrawnLine {
  edge: EdgeItem
  legs: Leg[]
  plan: PlanLeg[]
  arrow: DrawnArrow
  bounds: Rect2
}

/** What two connectors say to each other: kept only where that is something. */
interface Pair {
  /** Their places in the list, the first before the second, as one number. */
  at: number
  crossings: number
  /** Whether they run along one line and share no shape. */
  shared: boolean
  joins: readonly Join[]
}

/** A list of connectors and what each two of them say, in the order of their places. */
export interface LinesHeld<Line extends DrawnLine = DrawnLine> {
  lines: readonly Line[]
  pairs: readonly Pair[]
}

/** Whether two routes come near each other at all: no further apart than two whose corners lie together, and that is wider than "the same line" of the check. */
export function near(a: Rect2, b: Rect2): boolean {
  return a.minX <= b.maxX + CORNERS_TOGETHER && a.maxX + CORNERS_TOGETHER >= b.minX && a.minZ <= b.maxZ + CORNERS_TOGETHER && a.maxZ + CORNERS_TOGETHER >= b.minZ
}

/** Where more than this part of the connectors lie otherwise, all of them are held anew. */
const FEW = 1 / 4

/** The places of the connectors that lie otherwise than in `last`: null where those are not the same connectors in the same order, and where they are many. */
function turnedSince(last: LinesHeld, lines: readonly DrawnLine[]): number[] | null {
  if (last.lines.length !== lines.length) return null
  const turned: number[] = []
  for (const [at, line] of lines.entries()) {
    const was = last.lines[at]
    if (was === line) continue
    if (was.edge.id !== line.edge.id || turned.length + 1 > lines.length * FEW) return null
    turned.push(at)
  }
  return turned
}

/** Holds each two of these connectors against each other. `joined`: whether their meetings are looked for. `last`: the reading before, by the same answer to that. */
export function holdLines<Line extends DrawnLine>(lines: readonly Line[], joined: boolean, last: LinesHeld | null): LinesHeld<Line> {
  const size = lines.length
  const pairs: Pair[] = []
  const hold = (i: number, j: number): void => {
    const [a, b] = [lines[i], lines[j]]
    if (!near(a.bounds, b.bounds)) return
    const crossings = cutsBetween(a.plan, b.plan)
    // Connectors that share a shape may share a line on their way to it: a bracket.
    const shared = !shareAShape(a.edge, b.edge) && sharedLength(a.legs, b.legs) >= SHARED_MIN
    const joins = joined ? joinsBetween(a.arrow, b.arrow) : []
    if (crossings > 0 || shared || joins.length > 0) pairs.push({ at: i * size + j, crossings, shared, joins })
  }
  const turned = last && turnedSince(last, lines)
  if (!last || !turned) {
    for (let i = 0; i < size; i++) for (let j = i + 1; j < size; j++) hold(i, j)
    return { lines, pairs }
  }
  const anew = new Set(turned)
  for (const pair of last.pairs) if (!anew.has(Math.floor(pair.at / size)) && !anew.has(pair.at % size)) pairs.push(pair)
  for (const at of turned) {
    for (let other = 0; other < size; other++) {
      // Two that both lie otherwise are held once.
      if (other === at || (other < at && anew.has(other))) continue
      hold(Math.min(at, other), Math.max(at, other))
    }
  }
  return { lines, pairs: pairs.sort((one, other) => one.at - other.at) }
}
