import { isHexColor } from './colors'
import { subDiagramsOf, trailOf } from './diagrams'
import { liveDiagrams } from './insideEnds'
import type { ArchDocument, Color, DiagramContent, HomeLoop, HomeLoopPatch, ID } from './types'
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
 * none (nothing at all, a home that is no text): the writer asks here and must not throw.
 */
export function homeLoopsOf(content: Loops): HomeLoop[] {
  return Object.values(content.loops ?? {}).filter(standsIn(content))
}

/**
 * Whether what a diagram holds as a loop stands in it: its home and its end are both shapes of the diagram. In a
 * diagram that memory holds without a record of shapes no loop stands.
 */
function standsIn(content: Loops): (loop: HomeLoop | null) => boolean {
  const isShape = (id: unknown) => typeof id === 'string' && !!content.nodes && Object.hasOwn(content.nodes, id)
  return (loop) => isShape(loop?.home) && isShape(loop?.end)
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

/** How many loops every diagram of a document holds together. */
function homeLoopsInAll(doc: ArchDocument): number {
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
 * given as a colour is none. A loop that is given no colour takes the next one at its home. With the `counts`
 * of the document no loop is counted again.
 */
export function createHomeLoop(content: Loops, loop: Pick<HomeLoop, 'id' | 'home' | 'end'> & { color?: Color }, doc?: ArchDocument, counts?: HomeLoopCounts): HomeLoop | null {
  if (whyNoHomeLoop(content, loop.home, loop.end, undefined, doc, counts) !== null) return null
  const color = loop.color === undefined ? tallyOf(content, counts).nextColor(loop.home) : colorKept(loop.color)
  return color === null ? null : { id: loop.id, home: loop.home, end: loop.end, color }
}

/**
 * A loop of the diagram as a patch leaves it: null where the diagram has no such loop, where the patched loop
 * breaks a rule of a loop or where its new colour is none; the loop itself where the patch changes nothing.
 */
export function patchedHomeLoop(content: Loops, id: ID, patch: HomeLoopPatch): HomeLoop | null {
  const was = homeLoopsOf(content).find((loop) => loop.id === id)
  if (!was) return null
  const home = patch.home ?? was.home
  const end = patch.end ?? was.end
  const color = patch.color === undefined ? was.color : colorKept(patch.color)
  if (color === null || whyNoHomeLoop(content, home, end, id) !== null) return null
  return home === was.home && end === was.end && color === was.color ? was : { id, home, end, color }
}

/** The colour of a new loop at this home among the loops of this diagram. */
export function nextHomeLoopColor(content: Loops, home: ID): Color {
  return tallyHomeLoops(content).nextColor(home)
}

/** The document with these loops taken out of one of its diagrams: the open one, one above it or a closed one. Changes nothing in place. */
function withoutHomeLoops(doc: ArchDocument, diagram: ID | null, ids: readonly ID[]): ArchDocument {
  const without = <T extends Pick<DiagramContent, 'loops'>>(content: T): T => {
    const copy = { ...content }
    dropHomeLoops(copy, ids)
    return copy
  }
  if ((doc.openDiagramId ?? null) === diagram) return without(doc)
  const above = trailOf(doc).map((frame) => (frame.diagramId === diagram ? without(frame) : frame))
  if (above.some((frame, at) => frame !== trailOf(doc)[at])) return { ...doc, trail: above }
  const closed = subDiagramsOf(doc)
  return diagram !== null && Object.hasOwn(closed, diagram) ? { ...doc, diagrams: { ...closed, [diagram]: without(closed[diagram]) } } : doc
}

/**
 * The document after an edit, without the loops that lost a shape: a loop goes with its home or its end, in
 * every diagram (the open one, the ones above it, the closed ones), so that no later shape with that id wears
 * it. What goes is what `homeLoopsOf` does not hand on. `next` itself when nothing had to go. A diagram without
 * loops is passed over, and the loops of a diagram are read only where its shapes or its loops are not the very
 * ones of `prev`: a shape may have left, or a loop may have come whose shape is not there. Changes nothing in place.
 */
export function withoutLostHomeLoops(prev: ArchDocument, next: ArchDocument): ArchDocument {
  if (next === prev) return next
  let before: Map<ID | null, Loops> | undefined
  let out = next
  for (const { id, content } of liveDiagrams(next)) {
    if (!content.loops) continue
    before ??= new Map(liveDiagrams(prev).map((was) => [was.id, was.content]))
    const was = before.get(id)
    if (was && was.nodes === content.nodes && was.loops === content.loops) continue
    const stands = standsIn(content)
    const lost = Object.keys(content.loops).filter((loop) => !stands(content.loops?.[loop] ?? null))
    if (lost.length > 0) out = withoutHomeLoops(out, id, lost)
  }
  return out
}
