import { resolveEdgeFactory } from './factory'
import type { AnchorSide, ArchDocument, DiagramContent, EdgeEnd, EdgeItem, ID, LinkRole, Vec2, Vec3 } from './types'

/**
 * A connector turned round: the one rule of it. The app's act, the inspector's fallback and a script's
 * operation lay what it answers and write no line of it themselves.
 */

/** What a turn writes of a connector: its two ends and, where it has them, its bend points and its text's place. */
export type ReversedEdge = Pick<EdgeItem, 'source' | 'target'> & Partial<Pick<EdgeItem, 'waypoints' | 'waypointsApart' | 'labelAlong'>>

/** A side that a connector's end is drawn on: an end that leaves the choice to the app is drawn on one all the same. */
type DrawnSide = Exclude<AnchorSide, 'auto'>

/**
 * A connector as it is drawn: the corner points of its line from its start to its end, the path drawn through
 * them (its corners rounded), where its text stands and, where the router says them, the sides its ends are on.
 */
export interface DrawnLine {
  readonly points: readonly Vec3[]
  readonly samples: readonly Vec3[]
  readonly labelAt: Vec3
  readonly sourceSide?: DrawnSide
  readonly targetSide?: DrawnSide
}

/** How a document's connectors are drawn. It is the router's answer (`getRoutes` of geometry/routing.ts), handed in: the model keeps no router. */
export type DrawnLines = (doc: ArchDocument) => ReadonlyMap<ID, DrawnLine>

/** A place along a line measured from its other end, at the five decimals a place is stored with. */
function mirroredAlong(along: number): number {
  return Math.round((1 - along) * 1e5) / 1e5
}

/**
 * A connector pointing the other way: its ends swap whole (each keeps its shape, its side, its spot along the
 * side and the shape inside it names, so a way in becomes a way out), and hand-placed bend points are visited in
 * reverse. The arrowheads are left as they are, on purpose: the head at the end now sits at the other shape, so
 * the picture flips together with the direction data flows in. Nothing set for a run is touched.
 */
export function reversedEdge(edge: EdgeItem): ReversedEdge {
  const out: ReversedEdge = {
    source: { ...edge.target },
    target: { ...edge.source },
  }
  if (edge.waypoints?.length) out.waypoints = edge.waypoints.map((p) => ({ ...p })).reverse()
  if (edge.waypointsApart?.length) out.waypointsApart = edge.waypointsApart.map((bend) => ({ ...bend, end: bend.end === 'source' ? ('target' as const) : ('source' as const) })).reverse()
  // A label a person put somewhere along the line stands where it stood: its place is a share of the line
  // measured from the start, and the start is now the other end.
  if (edge.labelAlong !== undefined) out.labelAlong = mirroredAlong(edge.labelAlong)
  return out
}

/** Corner points nearer than this, in the drawing's units, are one point: far under a pixel at any zoom. */
const SAME_POINT = 0.01

function sameLine(a: readonly Vec3[], b: readonly Vec3[]): boolean {
  const near = (p: number, q: number) => Math.abs(p - q) < SAME_POINT
  return a.length === b.length && a.every((p, at) => near(p.x, b[at].x) && near(p.y, b[at].y) && near(p.z, b[at].z))
}

/** The places a line is drawn through, its two ends among them, each once (where a line climbs to another layer two of its points stand over one place). */
function placesOf(line: readonly Vec3[]): Vec2[] {
  const places: Vec2[] = []
  for (const { x, z } of line) {
    const last = places.at(-1)
    if (!last || last.x !== x || last.z !== z) places.push({ x, z })
  }
  return places
}

const apart = (p: Vec2, q: Vec2): number => Math.hypot(q.x - p.x, q.z - p.z)

/** How far along the stretch from `from` to `to` a point on it lies, its far end among them; null for a point that is not on it. */
function alongStretch(from: Vec2, to: Vec2, p: Vec2): number | null {
  const length = apart(from, to)
  const along = ((p.x - from.x) * (to.x - from.x) + (p.z - from.z) * (to.z - from.z)) / length
  const aside = Math.abs((p.x - from.x) * (to.z - from.z) - (p.z - from.z) * (to.x - from.x)) / length
  return aside < SAME_POINT && along > SAME_POINT && along < length + SAME_POINT ? along : null
}

/** How far along a line, from its start, each of its places lies. */
function reaches(places: readonly Vec2[]): number[] {
  let reach = 0
  return places.map((p, at) => (reach += at === 0 ? 0 : apart(places[at - 1], p)))
}

/** The place this far along a line. */
function placeAlong(places: readonly Vec2[], along: number): Vec2 {
  const reach = reaches(places)
  const to = Math.max(1, reach.findIndex((r) => r >= along - SAME_POINT))
  const share = (along - reach[to - 1]) / (reach[to] - reach[to - 1])
  return { x: places[to - 1].x + (places[to].x - places[to - 1].x) * share, z: places[to - 1].z + (places[to].z - places[to - 1].z) * share }
}

/** How far a walk from a line's start runs with the line before it leaves it: the line's whole length where it never does. */
function runsWith(line: readonly Vec2[], walk: readonly Vec2[]): number {
  if (walk.length === 0 || apart(line[0], walk[0]) >= SAME_POINT) return 0
  let along = 0
  let here = line[0]
  let mine = 1
  let theirs = 1
  while (mine < line.length && theirs < walk.length) {
    const [near, far] = apart(here, line[mine]) <= apart(here, walk[theirs]) ? [line[mine], walk[theirs]] : [walk[theirs], line[mine]]
    if (alongStretch(here, far, near) === null) break
    along += apart(here, near)
    here = near
    if (apart(here, line[mine]) < SAME_POINT) mine++
    if (apart(here, walk[theirs]) < SAME_POINT) theirs++
  }
  return along
}

/** A bend point that holds a line: its place, and how far along the line it lies. */
interface Stop {
  readonly reach: number
  readonly place: Vec2
}

/** A line held where it is drawn: its places from its new start, and the bend points that hold it, the nearest to its start first. */
interface Hold {
  readonly places: readonly Vec2[]
  readonly stops: readonly Stop[]
}

/** How many bend points more than its corners a line is given before it is left to the plain turn: a bound, so that the asks of the router end. */
const MOST_MORE = 16

/**
 * The one bend point more that a held line needs where a walk leaves it; null where no bend point more can
 * hold it.
 *
 * The router walks a line leg by leg, from bend point to bend point, and leads each leg round every room it
 * would pass through (the room a shape keeps round itself, the name under it) unless the leg begins or ends in
 * that room; and its last leg arrives square to a side. So the bend point goes between the place where the walk
 * leaves the line and the next bend point: one the connector has there, else the point halfway, which lies in
 * the room within a few goes. On the stretch that arrives it is the line's own end: a line that leaves its shape
 * along its outline is arrived at by no walk.
 */
function oneMore(hold: Hold, walk: readonly Vec2[], bends: readonly Vec2[]): Stop | null {
  const length = reaches(hold.places).at(-1)!
  const left = runsWith(hold.places, walk)
  const next = hold.stops.find((stop) => stop.reach > left + SAME_POINT)
  if (!next) return left < length - SAME_POINT ? { reach: length, place: hold.places.at(-1)! } : null
  const room = next.reach - left
  if (room < 2 * SAME_POINT) return null
  const from = placeAlong(hold.places, left)
  const own = bends
    .map((place) => ({ place, along: alongStretch(from, next.place, place) ?? room }))
    .filter(({ along }) => along < room - SAME_POINT)
    .toSorted((p, q) => p.along - q.along)
    .at(0)
  return own ? { reach: left + own.along, place: { ...own.place } } : { reach: left + room / 2, place: placeAlong(hold.places, left + room / 2) }
}

/** The hold of a line that a walk from its new start leaves: its corners first (no corner is then left to the walk), then one bend point more each time; null when no more can hold it. */
function heldFurther(hold: Hold | undefined, line: readonly Vec3[], walk: readonly Vec3[], bends: readonly Vec2[]): Hold | null {
  if (!hold) {
    const places = placesOf(line)
    const reach = reaches(places)
    return { places, stops: places.slice(1, -1).map((place, at) => ({ reach: reach[at + 1], place })) }
  }
  const more = hold.stops.length - (hold.places.length - 2) < MOST_MORE ? oneMore(hold, placesOf(walk), bends) : null
  return more && { places: hold.places, stops: [...hold.stops, more].toSorted((p, q) => p.reach - q.reach) }
}

/**
 * A connector with each end that leaves its side to the app written on the side it is drawn on; the connector
 * itself where no end does, or where the router does not say the sides. The app chooses such an end's side one
 * way where a line starts and another where it arrives, so a turn can move a line that its corners do not hold.
 */
function onItsSides(edge: EdgeItem, line: DrawnLine | undefined): EdgeItem {
  const { sourceSide, targetSide } = line ?? {}
  if (!sourceSide || !targetSide || (edge.source.side !== 'auto' && edge.target.side !== 'auto')) return edge
  const on = (end: EdgeEnd, side: DrawnSide): EdgeEnd => {
    if (end.side !== 'auto') return end
    // A spot along a side is not read while the end chooses its side: one that a file kept must stay unread.
    const { offset: _unread, ...chosen } = end
    return { ...chosen, side }
  }
  return { ...edge, source: on(edge.source, sourceSide), target: on(edge.target, targetSide) }
}

/** A right-angled connector is walked from its start through its bend points; no other kind is, and none without them. */
const isWalked = (edge: EdgeItem): boolean => edge.routing === 'orthogonal' && Boolean(edge.waypoints?.length)

/** A connector whose text stands where the app puts it: on the longest leg of its line, and of two equally long ones on the one nearer its start. */
const textPlacedByApp = (edge: EdgeItem): boolean => edge.label.trim() !== '' && edge.labelAlong === undefined

/** Where a drawn path comes nearest to a point: how far off it stays, and the share of its length, from its start, at which it does. */
function nearestOn(path: readonly Vec3[], p: Vec3): { off: number; share: number } {
  let length = 0
  let nearest = Infinity
  let reach = 0
  for (let at = 1; at < path.length; at++) {
    const from = path[at - 1]
    const leg = { x: path[at].x - from.x, y: path[at].y - from.y, z: path[at].z - from.z }
    const legLength = Math.hypot(leg.x, leg.y, leg.z)
    const share = legLength === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - from.x) * leg.x + (p.y - from.y) * leg.y + (p.z - from.z) * leg.z) / legLength ** 2))
    const off = Math.hypot(from.x + leg.x * share - p.x, from.y + leg.y * share - p.y, from.z + leg.z * share - p.z)
    if (off < nearest) {
      nearest = off
      reach = length + legLength * share
    }
    length += legLength
  }
  return { off: nearest, share: length === 0 ? 0.5 : reach / length }
}

/** Whether two lines are drawn through the same places: a corner more on a straight stretch is no other line to a person. */
function sameDrawn(a: readonly Vec3[], b: readonly Vec3[]): boolean {
  const onto = (line: readonly Vec3[], other: readonly Vec3[]) => line.every((p) => nearestOn(other, p).off < SAME_POINT)
  return onto(a, b) && onto(b, a)
}

/** How a document is drawn with these turns laid. */
function drawnWith(doc: ArchDocument, turns: ReadonlyMap<ID, ReversedEdge>, drawn: DrawnLines): ReadonlyMap<ID, DrawnLine> {
  const edges = { ...doc.edges }
  for (const [id, turn] of turns) edges[id] = { ...doc.edges[id], ...turn }
  return drawn({ ...doc, edges })
}

/** Whether a turned connector is drawn along the line it stood on, walked from its new start. */
function stands(stood: ReadonlyMap<ID, DrawnLine>, turned: ReadonlyMap<ID, DrawnLine>, id: ID): boolean {
  return sameLine(turned.get(id)?.points ?? [], (stood.get(id)?.points ?? []).toReversed())
}

/**
 * The turn of each of these connectors of a document, such that every one stands where it stood, and its text
 * with it: a person who turns a line means its direction, not its path.
 *
 * `reversedEdge` is the turn. But a right-angled connector is walked from its start, and where a bend point lies
 * off the line between its neighbours (one dragged by its dot) the walk from the other end goes round the other
 * corner: the line would jump. Such a connector gets bend points that hold the line as it is drawn: its corners,
 * and one more wherever the walk still leaves it (`oneMore`), each asked of the router before it is written.
 * Only where no bend points hold the line and an end left its side to the app is that end written on the side
 * it is drawn on (`onItsSides`; `sidesWritten` answers which those are), and the line held anew: by the plain
 * turn, then by bend points. And a text that the app places would go to the other of two equally long legs:
 * such a text gets its place.
 *
 * Where the turned connector is drawn along the same line with its text in the same place, and that is every
 * connector whose bend points lie on its legs, the answer is `reversedEdge`'s to the byte; and so it is for a
 * line that no bend points hold: `leftTheirLine` answers which those are.
 */
export function reversedInPlace(doc: ArchDocument, ids: readonly ID[], drawn: DrawnLines): Map<ID, ReversedEdge> {
  const turned = new Map(ids.map((id) => [id, reversedEdge(doc.edges[id])]))
  const walked = ids.filter((id) => isWalked(doc.edges[id]))
  const withText = ids.filter((id) => textPlacedByApp(doc.edges[id]))
  if (walked.length === 0 && withText.length === 0) return turned

  const stood = drawn(doc)
  /** The line a connector is drawn along today, from the end it will start at. */
  const fromNewStart = (id: ID): Vec3[] => (stood.get(id)?.points ?? []).toReversed()

  const holds = new Map<ID, Hold | null>()
  /** The connectors that are turned on the sides they are drawn on, as they stand with those sides written. */
  const onSides = new Map<ID, EdgeItem>()
  let lines = drawnWith(doc, turned, drawn)
  for (;;) {
    const left = walked.filter((id) => holds.get(id) !== null && !stands(stood, lines, id))
    if (left.length === 0) break
    for (const id of left) {
      const edge = onSides.get(id) ?? doc.edges[id]
      const hold = heldFurther(holds.get(id) ?? undefined, fromNewStart(id), lines.get(id)?.points ?? [], doc.edges[id].waypoints ?? [])
      // No bend points hold it with its ends as they are: the sides it is drawn on, once, and the holds anew.
      const sided = hold === null && !onSides.has(id) ? onItsSides(edge, stood.get(id)) : edge
      if (sided !== edge) {
        onSides.set(id, sided)
        holds.delete(id)
        turned.set(id, reversedEdge(sided))
        continue
      }
      holds.set(id, hold)
      turned.set(id, hold ? { ...reversedEdge(edge), waypoints: hold.stops.map((stop) => stop.place) } : reversedEdge(doc.edges[id]))
    }
    lines = drawnWith(doc, turned, drawn)
  }

  for (const id of withText) {
    const was = stood.get(id)
    const is = lines.get(id)
    if (!was || !is || !stands(stood, lines, id) || sameLine([was.labelAt], [is.labelAt])) continue
    turned.set(id, { ...turned.get(id)!, labelAlong: mirroredAlong(nearestOn(was.samples, was.labelAt).share) })
  }
  return turned
}

/**
 * The connectors that these turns do not leave on the line they stood on, in the order the turns hold them. A
 * line that the router leads otherwise from its other end and that no bend points hold is such a one (a line
 * to another layer climbs where the router chooses, and that is another place from its other end). The app
 * says so of them, since a person who turns a line does not expect it to move.
 */
export function leftTheirLine(doc: ArchDocument, turns: ReadonlyMap<ID, ReversedEdge>, drawn: DrawnLines): ID[] {
  const stood = drawn(doc)
  const turned = drawnWith(doc, turns, drawn)
  return [...turns.keys()].filter((id) => !sameDrawn(turned.get(id)?.points ?? [], stood.get(id)?.points ?? []))
}

/**
 * The ends of a turned connector, as its turn names them, that left their side to the app before the turn and
 * are written on a side by it: such an end no longer chooses its side when a shape is moved. The app says so of
 * them, with the way back.
 */
export function sidesWritten(was: EdgeItem, turn: ReversedEdge): Array<'source' | 'target'> {
  // A turn swaps the ends whole: the end a connector now starts at is the one it ended at.
  const before = { source: was.target, target: was.source }
  return (['source', 'target'] as const).filter((end) => before[end].side === 'auto' && turn[end].side !== 'auto')
}

/** A connector that is another kind in a run in one diagram than in another: what it was, and what it is. */
export interface ReadOtherwise {
  id: ID
  was: LinkRole
  is: LinkRole
}

/**
 * The connectors of `after` that were in `before` and are read as another kind there, in the order the drawing
 * holds them: the turned ones whose kind is read from the drawing, and every other that reads otherwise because
 * of them (a call into a shape that now hands work on is a hand-off). A kind a person set is not read, and
 * stays. Nothing is stored: `relookDefaults` names the looks that follow.
 */
export function readOtherwise(before: DiagramContent, after: DiagramContent): ReadOtherwise[] {
  const out: ReadOtherwise[] = []
  for (const edge of Object.values(after.edges)) {
    if (!Object.hasOwn(before.edges, edge.id)) continue
    const was = resolveEdgeFactory(before, before.edges[edge.id]).role
    const is = resolveEdgeFactory(after, edge).role
    if (was !== is) out.push({ id: edge.id, was, is })
  }
  return out
}
