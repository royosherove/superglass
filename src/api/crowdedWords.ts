import { labelBox } from '../geometry/connectorText'
import { measurePath, pointAtDistance } from '../geometry/path'
import { exactRoutes } from '../geometry/routing'
import type { RoutedEdge } from '../geometry/routeTypes'
import { rectsOverlap } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { visibleEdges } from '../model/layers'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument, EdgeItem, ID } from '../model/types'
import { STEPS_OF_A_PAIR } from './checkBound'
import type { CheckSteps } from './checkBound'
import type { Eye } from './hiddenIn3d'
import { labelLineWidth } from './pictureNames'
import { burdenOf, drawnLines, linesUnder } from './wordsOnLines'

/**
 * Two labels of connectors that stand so close that a reader takes them for one, in the flat view and in 3D, and
 * the place along a line that takes them apart. Such a place is tried on the drawing before it is said.
 */

/** Two labels read as one when less than this lies between them, in the height of the smaller letters: side by side a blank and a half would part two words… */
const BESIDE = 1
/** …and one over the other, the room between two lines of one text. */
const OVER = 0.2
const LINE = 1.2

/** A diagram as one view of it shows it: from above, or in 3D by the eye of its picture. */
export interface Sight {
  view: ArchDocument
  routes: ReadonlyMap<ID, RoutedEdge>
  eye: Eye | null
}

/** The words of a connector as they are seen, in units of the drawing from above and in pixels in 3D. */
interface Words {
  edge: EdgeItem
  box: Rect2
  size: number
}

export interface CrowdedWords {
  one: EdgeItem
  other: EdgeItem
  /** True where they read as one in 3D alone. */
  in3d: boolean
  /** What takes them apart: tried, with those before it in the list. Null where no place along either line does. */
  cure: { connector: ID; labelAlong: number } | null
}

export function wordsSeen({ view, routes, eye }: Sight): Words[] {
  return visibleEdges(view).flatMap((edge): Words[] => {
    const route = routes.get(edge.id)
    const lines = edge.label.trim().split('\n')
    if (!route || lines[0] === '') return []
    const size = connectorTextSize(edge, view.settings)
    const at = eye ? eye.seen(route.labelAt) : { x: route.labelAt.x, y: route.labelAt.z, scale: 1 }
    if (!at) return []
    const wide = (Math.max(...lines.map((line) => labelLineWidth(line, size))) / 2) * at.scale
    const high = ((lines.length * LINE * size) / 2) * at.scale
    return [{ edge, box: { minX: at.x - wide, maxX: at.x + wide, minZ: at.y - high, maxZ: at.y + high }, size: size * at.scale }]
  })
}

/** Two connectors that say the same and share a shape are one word said twice, wherever the two stand. */
export function sayTheSame(a: EdgeItem, b: EdgeItem): boolean {
  const ends = [a.source.nodeId, a.target.nodeId]
  return a.label.trim() === b.label.trim() && (ends.includes(b.source.nodeId) || ends.includes(b.target.nodeId))
}

export function readAsOne(a: Words, b: Words): boolean {
  const letter = Math.min(a.size, b.size)
  const beside = Math.max(a.box.minX - b.box.maxX, b.box.minX - a.box.maxX)
  const over = Math.max(a.box.minZ - b.box.maxZ, b.box.minZ - a.box.maxZ)
  return beside < BESIDE * letter && over < OVER * letter && !sayTheSame(a.edge, b.edge)
}

/** The room over the letters of a line, and the same under them, in their height. */
const AIR = 0.2

/** The rectangle of the letters of a label, without the room over and under them. */
const lettersOf = ({ box, size }: Words): Rect2 => ({ ...box, minZ: box.minZ + AIR * size, maxZ: box.maxZ - AIR * size })

/** Whether the letters of two labels meet: one is then written over the other, and neither can be read. */
const onEachOther = (a: Words, b: Words): boolean => readAsOne(a, b) && rectsOverlap(lettersOf(a), lettersOf(b))

/** The labels whose letters have the line of another connector under them in the flat view, each with the first such. A line that runs along that of the label is one with it there, and two connectors that say the same of one shape are one word. */
export function onLines(sight: Sight, steps?: CheckSteps): Array<{ one: EdgeItem; line: EdgeItem }> {
  const drawn = drawnLines(visibleEdges(sight.view), sight.routes)
  return wordsSeen(sight).flatMap((words) => {
    steps?.take(drawn.length)
    const own = sight.routes.get(words.edge.id)!.samples
    const line = linesUnder(lettersOf(words), words.edge.id, drawn, own).map((id) => sight.view.edges[id]).find((other) => !sayTheSame(words.edge, other))
    return line ? [{ one: words.edge, line }] : []
  })
}

/** Every two labels that lie on each other, by their ids: a finding of the check in the flat view, where `crowdedIn` has notes alone. */
export const overIn = (sight: Sight, steps?: CheckSteps): Map<string, [EdgeItem, EdgeItem]> => crowdedIn(sight, steps, onEachOther)

/** Every two that read as one, by their ids. In the order of their left edges, so that each is held against those near it alone. `steps` count each that it is held against, and each pair. `meet`: a narrower rule than that. */
export function crowdedIn(sight: Sight, steps?: CheckSteps, meet: (a: Words, b: Words) => boolean = readAsOne): Map<string, [EdgeItem, EdgeItem]> {
  const words = wordsSeen(sight)
  const order = new Map(words.map((one, at) => [one, at]))
  const pairs: Array<[Words, Words]> = []
  const open: Words[] = []
  for (const next of [...words].sort((a, b) => a.box.minX - b.box.minX)) {
    steps?.take(open.length)
    for (let i = open.length - 1; i >= 0; i--) {
      if (open[i].box.maxX + BESIDE * Math.min(open[i].size, next.size) <= next.box.minX) open.splice(i, 1)
      else if (meet(open[i], next)) {
        steps?.take(STEPS_OF_A_PAIR)
        pairs.push(order.get(open[i])! < order.get(next)! ? [open[i], next] : [next, open[i]])
      }
    }
    open.push(next)
  }
  pairs.sort((a, b) => order.get(a[0])! - order.get(b[0])! || order.get(a[1])! - order.get(b[1])!)
  return new Map(pairs.map(([a, b]) => [`${a.edge.id} ${b.edge.id}`, [a.edge, b.edge]]))
}

/** The connectors whose label lies on a shape in the flat view, by the measure that the finding of it takes. */
export function onShapes({ view, routes }: Sight, bodies: readonly Rect2[]): Set<ID> {
  const lie = visibleEdges(view).filter((edge) => {
    const route = routes.get(edge.id)
    const box = route && labelBox(edge.label, route.labelAt, connectorTextSize(edge, view.settings))
    return box && bodies.some((body) => rectsOverlap(box, body))
  })
  return new Set(lie.map((edge) => edge.id))
}

/** The places along a line that are tried, the nearest to its middle first. */
const PLACES = [0.35, 0.65, 0.25, 0.75, 0.15, 0.85]

/** Those places for one label, the ones first where it lies on no line of another connector and on no arrowhead. `noWorse`: without those where it lies on more of them than now. */
function leastBurdened({ view, routes }: Sight, edge: EdgeItem, noWorse: boolean): number[] {
  const route = routes.get(edge.id)
  if (!route) return PLACES
  const path = measurePath(route.samples)
  const drawn = drawnLines(visibleEdges(view), routes)
  const costAt = (at: RoutedEdge['labelAt']): number => {
    const box = labelBox(edge.label, at, connectorTextSize(edge, view.settings))
    return box ? burdenOf(box, edge.id, drawn) : 0
  }
  const now = costAt(route.labelAt)
  return PLACES.map((share) => ({ share, cost: costAt(pointAtDistance(path, share * path.length)) }))
    .filter(({ cost }) => !noWorse || cost <= now)
    .sort((a, b) => a.cost - b.cost)
    .map(({ share }) => share)
}
/** A drawing of more connectors is told of its crowded labels and tried with no other place: every try lays all its lines. */
export const TRIED_AT_MOST = 400
/** So many lines are laid at the most for all the tries of one diagram. */
const LINES_LAID = 12_000

/** What whoever carries the places out asks beside: which labels may move, and whether so many more lines may be laid. */
export interface CrowdedAsked {
  mayMove?: (edge: EdgeItem) => boolean
  laid?: (lines: number) => boolean
  /** Leaves out the places where a label would lie on more lines of other connectors and arrowheads than now. */
  noWorse?: boolean
  /** The pairs that are told of elsewhere, by the keys of `crowdedIn`: they are not in the list. */
  told?: { has(pair: string): boolean }
  /** Counts what the labels are held against, and in each place that is tried. */
  steps?: CheckSteps
}

/**
 * The labels that read as one, those of the flat view first and at most `most` of them. `solid`: the same diagram
 * by the eye of its 3D picture; a place that takes two labels apart crowds none in either view and lays no label on
 * one of `bodies` in the flat view. A label that somebody placed is moved last.
 */
export function crowdedWords(flat: Sight, solid: Sight | null, bodies: readonly Rect2[], most: number, { mayMove = () => true, laid = () => true, noWorse = false, told, steps }: CrowdedAsked = {}): CrowdedWords[] {
  let sights = solid ? [flat, solid] : [flat]
  const found = sights.map((sight) => crowdedIn(sight, steps))
  const pairs = found.flatMap((pairsOf, i) => [...pairsOf].filter(([pair]) => !told?.has(pair) && (i === 0 || !found[0].has(pair))).map(([pair, [one, other]]) => ({ pair, one, other, in3d: i > 0 }))).slice(0, most)
  if (pairs.length === 0) return []
  let crowds = found.map((pairsOf) => new Set(pairsOf.keys()))
  let lie = onShapes(flat, bodies)
  const lines = visibleEdges(flat.view).length
  let left = lines > TRIED_AT_MOST ? 0 : LINES_LAID
  const moved = (id: ID, labelAlong: number): Sight[] => {
    const views = new Map<ArchDocument, Omit<Sight, 'eye'>>()
    return sights.map(({ view, eye }) => {
      const known = views.get(view)
      if (known) return { ...known, eye }
      const next = { ...view, edges: { ...view.edges, [id]: { ...view.edges[id], labelAlong } } }
      const now = { view: next, routes: exactRoutes(next) }
      views.set(view, now)
      return { ...now, eye }
    })
  }
  const cureOf = (pair: string, edge: EdgeItem): CrowdedWords['cure'] => {
    if (!mayMove(edge)) return null
    const { id } = edge
    for (const labelAlong of leastBurdened(sights[0], edge, noWorse)) {
      if (left < lines || !laid(lines * new Set(sights.map(({ view }) => view)).size)) return null
      left -= lines
      const next = moved(id, labelAlong)
      const then = next.map((sight) => new Set(crowdedIn(sight, steps).keys()))
      if (then.some((now, i) => now.has(pair) || [...now].some((one) => !crowds[i].has(one)))) continue
      const lies = onShapes(next[0], bodies)
      if ([...lies].some((one) => !lie.has(one))) continue
      sights = next
      crowds = then
      lie = lies
      return { connector: id, labelAlong }
    }
    return null
  }
  return pairs.map(({ pair, one, other, in3d }): CrowdedWords => {
    // What took a pair before this one apart may have done the same for this one: it is said again.
    const by = crowds.some((now) => now.has(pair)) ? undefined : [one, other].find(({ id }) => sights[0].view.edges[id].labelAlong !== flat.view.edges[id].labelAlong)
    const known = by && sights[0].view.edges[by.id].labelAlong
    if (by && known !== undefined) return { one, other, in3d, cure: { connector: by.id, labelAlong: known } }
    const [first, second] = one.labelAlong !== undefined && other.labelAlong === undefined ? [other, one] : [one, other]
    return { one, other, in3d, cure: cureOf(pair, first) ?? cureOf(pair, second) }
  })
}
