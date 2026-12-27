import { isHexColor } from './colors'
import { subDiagramsOf, trailOf } from './diagrams'
import { liveDiagrams } from './insideEnds'
import type { ArchDocument, Color, DiagramContent, HomeLoop, HomeLoopBendPoint, HomeLoopPatch, ID, NodeItem } from './types'
import { LIMITS } from './validate'

/**
 * Loops as people mean them: a thing that runs from its home shape out to its end shape and back (`HomeLoop`).
 * This file is the one way to a diagram's loops: nothing outside src/model reads the key `loops` itself.
 */

/** The colours a loop takes when none is given, in the order they are handed out at one shape. */
export const HOME_LOOP_COLORS: readonly Color[] = ['#41e0ff', '#3ddc97', '#c4a7ff', '#ff8fb1', '#ff9d5c', '#8fb4ff']

type Loops = Pick<DiagramContent, 'nodes' | 'loops'>

/**
 * The loops of a diagram in the order they were made: those whose home and end are both shapes of it. A loop
 * that lost a shape is not handed on, so no reader has to ask. Nor is what memory holds in a loop's place and is
 * none (nothing at all, a home that is no text): the writer asks here and must not throw. Of the shapes that a
 * loop passes between the two, only those that it may pass are handed on (`trueHomeLoop`).
 */
export function homeLoopsOf(content: Loops): HomeLoop[] {
  const stands = standsIn(content)
  const loops: HomeLoop[] = []
  // Each loop with only the shapes that it may pass (`trueHomeLoop`): the very loop where all of them stand.
  for (const loop of Object.values(content.loops ?? {})) if (stands(loop)) loops.push(trueHomeLoop(content.nodes, loop))
  return loops
}

/**
 * Whether what a diagram holds as a loop stands in it: its home and its end are both shapes of the diagram. In a
 * diagram that memory holds without a record of shapes no loop stands.
 */
function standsIn(content: Loops): (loop: HomeLoop | null) => loop is HomeLoop {
  const isShape = (id: unknown) => typeof id === 'string' && !!content.nodes && Object.hasOwn(content.nodes, id)
  return (loop): loop is HomeLoop => isShape(loop?.home) && isShape(loop?.end)
}

/** One of the two trips of a loop: from its home out to its end, or from its end back to its home. */
export type HomeLoopTrip = 'out' | 'back'

export const HOME_LOOP_TRIPS: readonly HomeLoopTrip[] = ['out', 'back']

/** The trip of a loop that is not this one. */
const otherTrip = (trip: HomeLoopTrip): HomeLoopTrip => (trip === 'out' ? 'back' : 'out')

/**
 * Whether this trip of the loop is drawn. The one place that reads which trip a loop hides: whatever draws,
 * travels, picks or exports a trip asks here. What memory holds there and is no trip hides nothing.
 */
export function homeLoopTripShown(loop: HomeLoop, trip: HomeLoopTrip): boolean {
  return loop.hidden !== trip
}

/** The trip of the loop that is not drawn; none where both are. */
export function hiddenHomeLoopTrip(loop: HomeLoop): HomeLoopTrip | undefined {
  return HOME_LOOP_TRIPS.find((trip) => !homeLoopTripShown(loop, trip))
}

/** The texts that a loop may say, one on each trip. */
type HomeLoopLabels = Pick<HomeLoop, 'outLabel' | 'backLabel'>

/** The key of the text that a loop says on each trip. */
const LABEL_OF = { out: 'outLabel', back: 'backLabel' } as const satisfies Record<HomeLoopTrip, keyof HomeLoopLabels>

/** What the loop says on this trip; undefined where it says nothing. The one place that reads the two texts of a loop. */
export function homeLoopLabel(loop: HomeLoop, trip: HomeLoopTrip): string | undefined {
  const said = loop[LABEL_OF[trip]]
  return typeof said === 'string' && said.trim() !== '' ? said : undefined
}

/** The patch that lays this text on this trip of a loop; a text that is null takes it away. */
export function homeLoopLabelPatch(trip: HomeLoopTrip, text: string | null): HomeLoopPatch {
  return { [LABEL_OF[trip]]: text }
}

/** The two texts as a loop keeps them: a trip that says nothing, or blanks alone, has no key. */
function labelsKept(out: string | null | undefined, back: string | null | undefined): HomeLoopLabels {
  return { ...(out?.trim() ? { outLabel: out } : {}), ...(back?.trim() ? { backLabel: back } : {}) }
}

/** The bounds of the width that a loop may say: above the one, at most the other, which is a full circle. */
export const HOME_LOOP_WIDE = { above: 0, most: 1 } as const

/** Whether this is a width that a loop may say. */
export function isHomeLoopWide(value: unknown): value is number {
  return typeof value === 'number' && value > HOME_LOOP_WIDE.above && value <= HOME_LOOP_WIDE.most
}

/**
 * How wide the loop asks to be: half its width over half its length. Undefined where it asks for none, or memory
 * holds there what is no such width. The one place that reads the width of a loop.
 */
export function homeLoopWide(loop: HomeLoop): number | undefined {
  return isHomeLoopWide(loop.wide) ? loop.wide : undefined
}

/** The key of the points that bend each trip of a loop. */
const BENDS_OF = { out: 'outBends', back: 'backBends' } as const satisfies Record<HomeLoopTrip, keyof HomeLoop>

/** The name that the points of a trip go by in a file. */
export const homeLoopBendsKey = (trip: HomeLoopTrip): (typeof BENDS_OF)[HomeLoopTrip] => BENDS_OF[trip]

/**
 * The bounds of the points that bend a side of a loop, of which a side holds `LIMITS.loopBends` at the most. A
 * point stands no nearer to a tip than `ease`, in the angle that the line turns through from the tip where its
 * trip begins (half a turn for the whole side), and no two points of a side stand nearer to each other than
 * `apart`. So `at` goes from `least` to `last`, 1 less that: the first and the last seventh of the way take no point.
 */
export const HOME_LOOP_BENDS = (() => {
  const ease = Math.PI / 4
  const least = (1 - Math.cos(ease)) / 2
  return { ease, apart: Math.PI / 12, least, last: 1 - least } as const
})()

/** The most that `by` of such a point is where an operation sends it or a file says it: as far out as a coordinate goes. */
export const HOME_LOOP_BEND_BY_MOST = 1_000_000

/** The angle that the line of a loop has turned through, from the tip where a trip begins, where a point of that trip stands. */
export const homeLoopBendAngle = (at: number): number => Math.acos(1 - 2 * at)

/** Why what a list holds is no point of a loop: it is no pair of two numbers, its `at` is off the side, its `by` is not above 0, it stands too near an earlier point (`near`: that point's place in the list), or the side is full. */
export type LostBend = { why: 'noPoint' | 'at' | 'by' | 'full' } | { why: 'near'; near: number }

/** Whether this is a point that may bend a side of a loop, wherever the other points of its side stand: two finite numbers, `at` within its bounds and `by` above 0. */
export function isHomeLoopBend(value: unknown): value is HomeLoopBendPoint {
  return whyNoBend(value) === null
}

function whyNoBend(value: unknown): 'noPoint' | 'at' | 'by' | null {
  if (typeof value !== 'object' || value === null || !Object.hasOwn(value, 'at') || !Object.hasOwn(value, 'by')) return 'noPoint'
  const { at, by } = value as { at: unknown; by: unknown }
  if (typeof at !== 'number' || typeof by !== 'number' || !Number.isFinite(at) || !Number.isFinite(by)) return 'noPoint'
  if (!(at >= HOME_LOOP_BENDS.least && at <= HOME_LOOP_BENDS.last)) return 'at'
  return by > 0 ? null : 'by'
}

const NO_BENDS: readonly HomeLoopBendPoint[] = Object.freeze([])

/**
 * The one rule of the points that bend a side of a loop: of what a list holds, its first `LIMITS.loopBends`
 * entries; of those, each that is a point (`isHomeLoopBend`) and stands no nearer than `HOME_LOOP_BENDS.apart` to
 * a point before it in the list; in the order of `at`. The very list where it stands so already, else a new one of
 * new points with the two numbers alone. `left` is told of each entry that does not stand: its place in the list
 * (from 0) and why; of a list that is longer, `full` once, at the first entry that is not read. What is no list
 * gives no point, never more of a list is read than a side may hold, and nothing throws.
 */
export function trueHomeLoopBends(list: unknown, left?: (at: number, lost: LostBend) => void): readonly HomeLoopBendPoint[] {
  if (!Array.isArray(list)) return NO_BENDS
  const most = LIMITS.loopBends
  const { apart } = HOME_LOOP_BENDS
  const kept: { point: HomeLoopBendPoint; a: number; place: number }[] = []
  let same = list.length <= most
  for (let place = 0; place < Math.min(list.length, most); place++) {
    const entry: unknown = list[place]
    const why = whyNoBend(entry)
    const point = entry as HomeLoopBendPoint
    const a = why === null ? homeLoopBendAngle(point.at) : 0
    const near = why === null ? kept.find((before) => Math.abs(before.a - a) < apart) : undefined
    if (why === null && !near) {
      // In its place as written only where it stands after every point before it and holds its two numbers alone, `at` first.
      const keys = Object.keys(point)
      if ((kept.length > 0 && kept[kept.length - 1].point.at > point.at) || keys.length !== 2 || keys[0] !== 'at') same = false
      kept.push({ point, a, place })
    } else {
      same = false
      left?.(place, near ? { why: 'near', near: near.place } : { why: why ?? 'noPoint' })
    }
  }
  if (list.length > most) left?.(most, { why: 'full' })
  if (same) return list as HomeLoopBendPoint[]
  return kept.sort((one, other) => one.point.at - other.point.at).map(({ point }) => ({ at: point.at, by: point.by }))
}

/**
 * The points that bend this trip of the loop, in the order of `at`; none where the side is plain or memory holds
 * there what is no such list. The one place that reads the points of a loop: whoever lays, draws or changes a
 * bent side asks here.
 */
export function homeLoopBends(loop: HomeLoop, trip: HomeLoopTrip): readonly HomeLoopBendPoint[] {
  const key = BENDS_OF[trip]
  return Object.hasOwn(loop, key) && loop[key] !== undefined ? trueHomeLoopBends(loop[key]) : NO_BENDS
}

/** Whether two lists say the same points in the same order. */
export const sameBendPoints = (one: readonly HomeLoopBendPoint[], other: readonly HomeLoopBendPoint[]): boolean => one.length === other.length && one.every((point, place) => point.at === other[place].at && point.by === other[place].by)

/** The points of the two sides as a loop keeps them: each list held to the one rule, and a side of which no point stands has no key. */
function bendsKept(out: unknown, back: unknown): Pick<HomeLoop, 'outBends' | 'backBends'> {
  const [outBends, backBends] = [trueHomeLoopBends(out), trueHomeLoopBends(back)] as HomeLoopBendPoint[][]
  return { ...(outBends.length > 0 ? { outBends } : {}), ...(backBends.length > 0 ? { backBends } : {}) }
}

/** Why a shape cannot be put among the shapes that a loop passes between its home and its end. */
export type NoMember = { why: 'noShape' | 'zone' | 'isHome' | 'isEnd' | 'full' }

/** Why an entry of a loop's list does not stand: a reason of `NoMember`, or the loop passes that shape already at an earlier place. */
export type LostMember = NoMember['why'] | 'twice'

/**
 * The loop with these shapes on its two trips. A trip that passes none has no list. The trip that it hides stays
 * hidden, it says what it said, is as wide as it was and keeps the points of its two sides, each held to their one
 * rule (`trueHomeLoopBends`). The one place that carries what a loop holds beside its own keys: a property that
 * this build does not know stays on every loop that is made from a loop.
 */
function withMembers(loop: HomeLoop, out: ID[], back: ID[]): HomeLoop {
  const { id, home, end, color, out: _out, back: _back, wide, outBends, backBends, outLabel, backLabel, hidden, ...unknown } = loop
  return {
    id,
    home,
    end,
    color,
    ...(out.length > 0 ? { out } : {}),
    ...(back.length > 0 ? { back } : {}),
    ...(wide === undefined ? {} : { wide }),
    ...bendsKept(outBends, backBends),
    ...labelsKept(outLabel, backLabel),
    ...(hidden === undefined ? {} : { hidden }),
    ...unknown,
  }
}

/**
 * The one rule of the shapes that a loop passes between its home and its end (`out`, `back`): each is a shape of
 * the same diagram, on whichever of its layers, no zone, neither the home nor the end, and passed once (its
 * first place in the ring's order is its place); `LIMITS.loopMembers` at the most, the first in the ring's order.
 * Hands back the very loop where every entry stands and no list is empty, else a copy with the entries that
 * stand. `left` is told of each entry that does not stand: on which trip, where in its list (from 0) and why; of
 * a list that is longer than a loop may pass, only that many entries are read and `left` is told `full` once, at
 * the first that is not read. What memory holds in the place of a list or of a shape and is none (a list that is
 * no list, an entry that is no text, a shape that is nothing or has no layer) makes no entry, a home that is
 * nothing or has no layer leaves none, and nothing throws. `nodes` are the shapes of the loop's diagram, of which
 * the loop's home and its end are two.
 */
export function trueHomeLoop(nodes: Loops['nodes'], loop: HomeLoop, left?: (trip: HomeLoopTrip, at: number, why: LostMember) => void): HomeLoop {
  if (loop.out === undefined && loop.back === undefined) return loop
  const most = LIMITS.loopMembers
  const homeStands = typeof nodes[loop.home]?.layerId === 'string'
  const kept: Record<HomeLoopTrip, ID[]> = { out: [], back: [] }
  const whyLost = (shape: unknown): LostMember | null => {
    if (typeof shape !== 'string' || !Object.hasOwn(nodes, shape) || !nodes[shape]) return 'noShape'
    const node = nodes[shape]
    if (node.kind === 'zone') return 'zone'
    if (shape === loop.home) return 'isHome'
    if (shape === loop.end) return 'isEnd'
    if (!homeStands || typeof node.layerId !== 'string') return 'noShape'
    if (kept.out.includes(shape) || kept.back.includes(shape)) return 'twice'
    return kept.out.length + kept.back.length >= most ? 'full' : null
  }
  let same = true
  for (const trip of HOME_LOOP_TRIPS) {
    const held: unknown = loop[trip]
    if (held === undefined) continue
    const list: unknown[] = Array.isArray(held) ? held : []
    if (list.length === 0 || list.length > most) same = false
    for (let at = 0; at < Math.min(list.length, most); at++) {
      const why = whyLost(list[at])
      if (why === null) kept[trip].push(list[at] as ID)
      else {
        same = false
        left?.(trip, at, why)
      }
    }
    if (list.length > most) left?.(trip, most, 'full')
  }
  return same ? loop : withMembers(loop, kept.out, kept.back)
}

/** The shapes of a loop in the order its line passes them: its home, the shapes of its trip out, its end, the shapes of its trip back. */
export function ringOf(loop: HomeLoop): ID[] {
  return [loop.home, ...(loop.out ?? []), loop.end, ...(loop.back ?? [])]
}

/**
 * Why this shape cannot be put among the shapes that this loop passes, or null when it can: by the one rule
 * (`trueHomeLoop`). A shape that the loop passes already can be put at another place: null, also where the loop
 * is full. The loop is one that `homeLoopsOf` handed on for this diagram.
 */
export function whyNoMember(content: Loops, loop: HomeLoop, shape: ID): NoMember | null {
  if (loop.out?.includes(shape) || loop.back?.includes(shape)) return null
  const found: Array<NoMember['why']> = []
  // Tried as the first shape that the loop passes: the rule says why that entry does not stand, or that one is too many.
  trueHomeLoop(content.nodes, withMembers(loop, [shape, ...(loop.out ?? [])], loop.back ?? []), (trip, at, why) => {
    if (why !== 'twice' && ((trip === 'out' && at === 0) || why === 'full')) found.push(why)
  })
  return found.length > 0 ? { why: found[0] } : null
}

/**
 * The loop with the shape right after `after` in its ring: after its home it is the first of the trip out, after
 * its end the first of the trip back, after a shape of a list the next of that list. A shape that the loop passes
 * already is moved there, never held twice. The very loop where nothing changes: `after` is no shape of the
 * loop, the shape is the home, the end or `after` itself, it stands there already, or the loop is full. The
 * caller asked `whyNoMember` first: no diagram is seen here. Changes nothing in place.
 */
export function withMember(loop: HomeLoop, shape: ID, after: ID): HomeLoop {
  if (shape === after || shape === loop.home || shape === loop.end) return loop
  const was = ringOf(loop)
  const ring = was.filter((id) => id !== shape)
  const at = ring.indexOf(after)
  if (at < 0 || ring.length >= LIMITS.loopMembers + 2) return loop
  ring.splice(at + 1, 0, shape)
  if (ring.length === was.length && ring.every((id, place) => id === was[place])) return loop
  const turn = ring.indexOf(loop.end)
  return withMembers(loop, ring.slice(1, turn), ring.slice(turn + 1))
}

/**
 * The loop without this shape among the shapes that it passes; the very loop where it passes no such shape. Its
 * home and its end are never taken out. The loop is one that `homeLoopsOf` handed on. Changes nothing in place.
 */
export function withoutMember(loop: HomeLoop, shape: ID): HomeLoop {
  if (!loop.out?.includes(shape) && !loop.back?.includes(shape)) return loop
  const but = (list: ID[] = []) => list.filter((id) => id !== shape)
  return withMembers(loop, but(loop.out), but(loop.back))
}

/**
 * Whether a loop is there for the pointer, by the rule of a connector: both its shapes are on the stage
 * (`onStage`) and on layers that are shown, neither layer is out of hand (`inert`: out of focus, a ghost), and
 * not both are locked. A loop that is drawn faint, or not drawn, is not there.
 */
export function homeLoopResponds(doc: Pick<ArchDocument, 'nodes' | 'layers'>, loop: HomeLoop, inert: (layerId: ID) => boolean, onStage: (shape: ID) => boolean): boolean {
  const layerOf = (shape: ID) => doc.layers.find((layer) => layer.id === doc.nodes[shape]?.layerId)
  const home = layerOf(loop.home)
  const end = layerOf(loop.end)
  if (!home?.visible || !end?.visible || !onStage(loop.home) || !onStage(loop.end)) return false
  return !inert(home.id) && !inert(end.id) && (!home.locked || !end.locked)
}

/** True where two records hold the very same value under every key but one. */
function sameBut(one: Readonly<Record<string, unknown>>, other: Readonly<Record<string, unknown>>, but: string): boolean {
  return [...new Set([...Object.keys(one), ...Object.keys(other)])].every((key) => key === but || one[key] === other[key])
}

/**
 * True where a drawing differs from another in nothing but one loop: every other part of it, and every other
 * loop, is the very object it was. A hand that lets a loop go as it took it asks this before it puts the
 * drawing of its press back: what another hand wrote meanwhile must stay.
 */
export function differsByHomeLoopAlone(doc: ArchDocument, from: ArchDocument, loopId: ID): boolean {
  return sameBut(doc as unknown as Record<string, unknown>, from as unknown as Record<string, unknown>, 'loops') && sameBut(doc.loops ?? {}, from.loops ?? {}, loopId)
}

/**
 * Adds the loop to the diagram it is handed, after the loops that are there. The diagram itself is changed.
 * `counts` is told of a new loop; a put under the id of a loop that is there changes that loop, and is not told.
 */
export function putHomeLoop(content: Pick<DiagramContent, 'loops'>, loop: HomeLoop, counts?: HomeLoopCounts): void {
  if (counts && !Object.hasOwn(content.loops ?? {}, loop.id)) counts.add(content, loop)
  content.loops = { ...content.loops, [loop.id]: loop }
}

/**
 * Takes the loops with these ids out of the diagram it is handed, and the key with the last of them: a diagram
 * has loops or no key, never an empty record. The diagram itself is changed; one that has none of them is not.
 */
export function dropHomeLoops(content: Pick<DiagramContent, 'loops'>, ids: readonly ID[]): void {
  const gone = new Set(ids)
  const all = Object.entries(content.loops ?? {})
  const kept = all.filter(([id]) => !gone.has(id))
  if (kept.length === all.length) return
  if (kept.length === 0) delete content.loops
  else content.loops = Object.fromEntries(kept)
}

/** Why there can be no loop from this home to this end, or null when there can. */
export type NoHomeLoop = { why: 'noHome' } | { why: 'noEnd' } | { why: 'same' } | { why: 'taken'; by: ID }

/** What the rules of a loop ask of the loops that are there. */
export interface HomeLoopTally {
  /**
   * The rules of a loop, in one place: its home and its end are shapes of the diagram, they are two shapes, and
   * no other loop runs from this home to this end. A loop from B to A beside one from A to B is allowed. `but`
   * is the loop that is being changed: it does not stand in its own way.
   */
  whyNot(home: ID, end: ID, but?: ID): NoHomeLoop | null
  /** The colour of a new loop at this home: the first that no loop at the shape wears, and round again after the last. */
  nextColor(home: ID): Color
  /** Counts a loop that was added to the diagram since. */
  add(loop: HomeLoop): void
  /** How many loops the diagram holds. */
  held(): number
}

/**
 * The loops of a diagram counted once, so that a question costs the same however many loops there are: which
 * pairs of home and end are taken, how many loops there are, and at each shape how many loops it has and which
 * colours they wear. Whoever adds many loops to one diagram one after another (the reader of a file) asks one
 * tally and tells it of each loop it keeps; whoever adds them to the diagrams of a document asks `countHomeLoops`.
 */
export function tallyHomeLoops(content: Loops): HomeLoopTally {
  const taken = new Map<ID, Map<ID, ID>>()
  const worn = new Map<ID, { loops: number; colors: Set<string> }>()
  let held = 0
  const wears = (shape: ID, color: Color) => {
    const at = worn.get(shape) ?? { loops: 0, colors: new Set() }
    at.loops++
    // What memory holds as a colour may be no text: such a loop is counted and wears none.
    if (typeof color === 'string') at.colors.add(color.toLowerCase())
    worn.set(shape, at)
  }
  const add = (loop: HomeLoop) => {
    const ends = taken.get(loop.home) ?? new Map<ID, ID>()
    // Of two loops of one pair, the first is the one that took it.
    if (!ends.has(loop.end)) ends.set(loop.end, loop.id)
    taken.set(loop.home, ends)
    wears(loop.home, loop.color)
    if (loop.end !== loop.home) wears(loop.end, loop.color)
    held++
  }
  for (const loop of homeLoopsOf(content)) add(loop)
  return {
    whyNot(home, end, but) {
      // A list of one id would be read as that id: only a text names a shape.
      if (typeof home !== 'string' || !Object.hasOwn(content.nodes, home)) return { why: 'noHome' }
      if (typeof end !== 'string' || !Object.hasOwn(content.nodes, end)) return { why: 'noEnd' }
      if (home === end) return { why: 'same' }
      const by = taken.get(home)?.get(end)
      return by === undefined || by === but ? null : { why: 'taken', by }
    },
    nextColor(home) {
      const at = worn.get(home)
      const free = HOME_LOOP_COLORS.find((color) => !at?.colors.has(color))
      return free ?? HOME_LOOP_COLORS[(at?.loops ?? 0) % HOME_LOOP_COLORS.length]
    },
    add,
    held: () => held,
  }
}

/** The loops of a document as whoever adds many loops to it one after another keeps them: every diagram counted once. */
export interface HomeLoopCounts {
  /** The tally of a diagram of the document, known by the very object that holds its loops. None for any other object. */
  of(content: Pick<DiagramContent, 'loops'>): HomeLoopTally | undefined
  /** How many loops all the diagrams hold together. */
  inAll(): number
  /** Counts a new loop that was put into a diagram of the document. */
  add(content: Pick<DiagramContent, 'loops'>, loop: HomeLoop): void
}

/**
 * The loops of every diagram of a document counted once, for whoever adds many loops one after another: handed
 * to `whyNoHomeLoop`, `createHomeLoop` and `putHomeLoop` with each loop, it answers what they would count, so
 * that a loop costs the same however many loops the document holds. Nothing here is kept by the model: the
 * caller holds it, and which loops count hangs on which shapes are there at the moment of the question.
 *
 * It answers as the diagrams do for as long as nothing changed which loops stand but a put that was handed it.
 * A shape that came or went, a loop that was taken out, changed or put without it, a loop that was put and that
 * `createHomeLoop` did not make for that diagram, and a diagram that came or went make it untrue: the caller
 * lets go of it and asks a new one. A diagram is known by its object, so a copy of a diagram is none of its
 * diagrams: a question about one is answered by counting it, as with nothing handed.
 */
export function countHomeLoops(doc: ArchDocument): HomeLoopCounts {
  const tallies = new Map<Pick<DiagramContent, 'loops'>, HomeLoopTally>(liveDiagrams(doc).map(({ content }) => [content, tallyHomeLoops(content)]))
  let inAll = 0
  for (const tally of tallies.values()) inAll += tally.held()
  return {
    of: (content) => tallies.get(content),
    inAll: () => inAll,
    add(content, loop) {
      const tally = tallies.get(content)
      if (!tally) return
      tally.add(loop)
      inAll++
    },
  }
}

/** How many loops every diagram of a document holds together: each diagram walked once, none tallied. */
export function homeLoopsInAll(doc: ArchDocument): number {
  return liveDiagrams(doc).reduce((sum, diagram) => sum + homeLoopsOf(diagram.content).length, 0)
}

/** The tally of a diagram: the one that was counted with its document, else a new one. */
function tallyOf(content: Loops, counts?: HomeLoopCounts): HomeLoopTally {
  return counts?.of(content) ?? tallyHomeLoops(content)
}

/**
 * Why there can be no loop from this home to this end among the loops of this diagram, or null when there can.
 * `but` is a loop of the diagram that is being changed: it does not stand in its own way and takes no new room.
 * A new loop is also answered `full` where the diagram holds as many loops as a file keeps of one diagram, or
 * where the document it is of (`doc`) holds as many as a file keeps in all: the next reading would cut it.
 * With the `counts` of the document no loop is counted again.
 */
export function whyNoHomeLoop(content: Loops, home: ID, end: ID, but?: ID, doc?: ArchDocument, counts?: HomeLoopCounts): NoHomeLoop | { why: 'full' } | null {
  const tally = tallyOf(content, counts)
  const no = tally.whyNot(home, end, but)
  if (no !== null || but !== undefined) return no
  const full = tally.held() >= LIMITS.loops || (doc !== undefined && (counts?.inAll() ?? homeLoopsInAll(doc)) >= LIMITS.loopsInAll)
  return full ? { why: 'full' } : null
}

/** The colour a loop keeps of the one it is given, as the reader of a file keeps it: as written, without blanks round it. Null: it is no colour. */
function colorKept(color: Color): Color | null {
  return isHexColor(color) ? color.trim() : null
}

/**
 * A new loop as its diagram keeps it, or null where the rules of a loop say no (`whyNoHomeLoop`) or what it was
 * given as a colour or as a width is none. A loop that is given no colour takes the next one at its home, and one
 * that is told no trip to hide shows both, one that is given no text says nothing, and one that is given no width
 * has the usual one. With the `counts` of the document no loop is counted again.
 */
export function createHomeLoop(content: Loops, loop: Pick<HomeLoop, 'id' | 'home' | 'end' | 'wide'> & Pick<HomeLoopPatch, 'hidden' | 'outLabel' | 'backLabel'> & { color?: Color }, doc?: ArchDocument, counts?: HomeLoopCounts): HomeLoop | null {
  if (whyNoHomeLoop(content, loop.home, loop.end, undefined, doc, counts) !== null) return null
  const color = loop.color === undefined ? tallyOf(content, counts).nextColor(loop.home) : colorKept(loop.color)
  if (color === null || (loop.wide !== undefined && !isHomeLoopWide(loop.wide))) return null
  const hidden = loop.hidden === 'none' ? undefined : loop.hidden
  return withMembers({ id: loop.id, home: loop.home, end: loop.end, color, wide: loop.wide, ...labelsKept(loop.outLabel, loop.backLabel), hidden }, [], [])
}

/**
 * A loop of the diagram as a patch leaves it: null where the diagram has no such loop, where the patched loop
 * breaks a rule of a loop or where its new colour or its new width is none; the loop itself where the patch changes nothing.
 * The shapes that it passes stay, on whichever layers its new home and end stand, less one that became its new
 * home or end (`trueHomeLoop`). A patch that names its end as the new home and its home as the new end turns it
 * round: the two lists change places, each in its order, so that the ring passes the same shapes at the same places,
 * and the half of the ring that was hidden stays hidden. A patch that says which trip is hidden names it as the
 * patched loop has it. The two texts change places with the lists, so that each stays on its stretch of the ring;
 * a text that the patch gives is laid on the trip of the patched loop. Its one width stays, but for a patch that
 * gives another or, with null, takes it away. The points that bend its two sides stay, and change places with
 * the lists where it is turned round, so that each stays on its side; they go where its home or its end becomes
 * another shape, and where the patch takes them away, with null, from the trip as the patched loop has it. A list
 * that the patch gives is of the trip as the patched loop has it too, and stands in the place of the points of
 * that side, held to their one rule; one that says the points that stand there changes nothing.
 */
export function patchedHomeLoop(content: Loops, id: ID, patch: HomeLoopPatch): HomeLoop | null {
  const was = homeLoopsOf(content).find((loop) => loop.id === id)
  if (!was) return null
  const home = patch.home ?? was.home
  const end = patch.end ?? was.end
  const color = patch.color === undefined ? was.color : colorKept(patch.color)
  const wide = patch.wide === undefined ? was.wide : (patch.wide ?? undefined)
  if (color === null || (wide !== was.wide && wide !== undefined && !isHomeLoopWide(wide)) || whyNoHomeLoop(content, home, end, id) !== null) return null
  const turned = home === was.end && end === was.home
  const hidden = hiddenAfter(was, patch.hidden, turned)
  const { outLabel, backLabel } = labelsKept(patch.outLabel === undefined ? (turned ? was.backLabel : was.outLabel) : patch.outLabel, patch.backLabel === undefined ? (turned ? was.outLabel : was.backLabel) : patch.backLabel)
  // The points lie on the straight way between the two shapes of before: with another shape at an end they would bend a line that nobody drew.
  const sameEnds = turned || (home === was.home && end === was.end)
  const bendsOf = (trip: HomeLoopTrip): HomeLoopBendPoint[] | undefined => {
    const [given, stood] = [patch[BENDS_OF[trip]], was[BENDS_OF[turned ? otherTrip(trip) : trip]]]
    if (given === null || !sameEnds) return undefined
    return given === undefined || sameBendPoints(trueHomeLoopBends(given), trueHomeLoopBends(stood)) ? stood : (given as HomeLoopBendPoint[])
  }
  const [outBends, backBends] = [bendsOf('out'), bendsOf('back')]
  if (home === was.home && end === was.end && color === was.color && wide === was.wide && hidden === was.hidden && outLabel === was.outLabel && backLabel === was.backLabel && outBends === was.outBends && backBends === was.backBends) return was
  return trueHomeLoop(content.nodes, withMembers({ ...was, home, end, color, wide, outBends, backBends, outLabel, backLabel, hidden }, (turned ? was.back : was.out) ?? [], (turned ? was.out : was.back) ?? []))
}

/** The trip that a patched loop hides: the one that the patch names, else the half of the ring that was hidden, which is the other trip of a loop turned round. */
function hiddenAfter(was: HomeLoop, asked: HomeLoopPatch['hidden'], turned: boolean): HomeLoopTrip | undefined {
  if (asked !== undefined) return asked === 'none' ? undefined : asked
  const trip = hiddenHomeLoopTrip(was)
  return trip && turned ? otherTrip(trip) : trip
}

/** The colour of a new loop at this home among the loops of this diagram. */
export function nextHomeLoopColor(content: Loops, home: ID): Color {
  return tallyHomeLoops(content).nextColor(home)
}

/**
 * The document with the loops of one of its diagrams (the open one, one above it or a closed one) as `change`
 * leaves them: it is handed a copy of that diagram and changes the copy. Changes nothing else in place.
 */
function withHomeLoopsChanged(doc: ArchDocument, diagram: ID | null, change: (content: Loops) => void): ArchDocument {
  const changed = <T extends Loops>(content: T): T => {
    const copy = { ...content }
    change(copy)
    return copy
  }
  if ((doc.openDiagramId ?? null) === diagram) return changed(doc)
  const above = trailOf(doc).map((frame) => (frame.diagramId === diagram ? changed(frame) : frame))
  if (above.some((frame, at) => frame !== trailOf(doc)[at])) return { ...doc, trail: above }
  const closed = subDiagramsOf(doc)
  return diagram !== null && Object.hasOwn(closed, diagram) ? { ...doc, diagrams: { ...closed, [diagram]: changed(closed[diagram]) } } : doc
}

/** Tells of an entry that left a list, where it names a shape by its id: with the shape as it stood before the edit, where it stood then. */
function tellLeft(left: (entry: LeftMember) => void, loop: HomeLoop, shape: unknown, why: LostMember, nodes: Loops['nodes'], before: Loops['nodes'] | undefined): void {
  if (typeof shape !== 'string') return
  const was = before && Object.hasOwn(before, shape) ? before[shape] : undefined
  left({ loop, shape, why, nodes, ...(was ? { was } : {}) })
}

/**
 * A shape that an edit took out of a list of a loop that stays: the loop as it was held, the shape, why it may
 * no longer be passed, the shapes of the loop's diagram after the edit, and the shape as it stood before the
 * edit, where it stood then.
 */
export interface LeftMember {
  loop: HomeLoop
  shape: ID
  why: LostMember
  nodes: Loops['nodes']
  was?: NodeItem
}

/**
 * The document after an edit, without the loops that lost a shape: a loop goes with its home or its end, in
 * every diagram (the open one, the ones above it, the closed ones), so that no later shape with that id wears
 * it. A loop that stays keeps, of the shapes that it passes between the two, those that it may still pass
 * (`trueHomeLoop`): one that was deleted, left the diagram or became a zone leaves its list, and the loop stays;
 * one that went to another layer stays in its list. What goes is what `homeLoopsOf` does not hand on. `next` itself when
 * nothing had to go. A diagram without loops is passed over, and the loops of a diagram are read only where its
 * shapes or its loops are not the very ones of `prev`: a shape may have left, or a loop may have come whose shape
 * is not there. `left` is told of each shape that left a list of a loop that stays. Changes nothing in place.
 */
export function withoutLostHomeLoops(prev: ArchDocument, next: ArchDocument, left?: (entry: LeftMember) => void): ArchDocument {
  if (next === prev) return next
  let before: Map<ID | null, Loops> | undefined
  let out = next
  for (const { id, content } of liveDiagrams(next)) {
    if (!content.loops) continue
    before ??= new Map(liveDiagrams(prev).map((was) => [was.id, was.content]))
    const was = before.get(id)
    if (was && was.nodes === content.nodes && was.loops === content.loops) continue
    const { nodes, loops } = content
    const stands = standsIn(content)
    const lost: ID[] = []
    const cut: ID[] = []
    for (const key of Object.keys(loops)) {
      const loop = loops[key] ?? null
      if (!stands(loop)) lost.push(key)
      else if (trueHomeLoop(nodes, loop, left && ((trip, at, why) => tellLeft(left, loop, loop[trip]?.[at], why, nodes, was?.nodes))) !== loop) cut.push(key)
    }
    if (lost.length === 0 && cut.length === 0) continue
    out = withHomeLoopsChanged(out, id, (copy) => {
      dropHomeLoops(copy, lost)
      if (cut.length === 0) return
      // Each under the key it was held by, so the loops keep their order.
      const kept = { ...copy.loops }
      for (const key of cut) kept[key] = trueHomeLoop(nodes, loops[key])
      copy.loops = kept
    })
  }
  return out
}
