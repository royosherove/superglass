import { anotherSort, canBeLater, drawnBefore, phaseOfNew, phasesOf, ranksOf, shapeAsOf, sortLater, thatChange, withShapesAsOf } from './phases'
import { differing, isZone, LATER_LETS_IN, laterWritten, laterWrittenOf, placesMoved, readDiffers, withDiffers } from './shapeDiffers'
import type { DifferFields, DifferThing } from './shapeDiffers'
import { shapeThemeOf } from './themes'
import type { ArchDocument, EdgeItem, ID, KindChoice, LaterShape, NodeItem } from './types'
import { WORLD } from './validate'

/**
 * AN EDIT MADE WHILE A LATER PHASE IS IN HAND, written so that it counts from that phase on. The edit runs on
 * the drawing as that phase draws it (`withShapesAsOf`), and what it leaves is written to the file in three ways:
 *
 * - Of a shape that an earlier phase draws, or that says something of the phase in hand or of one before it
 *   (`saysBy`), a zone too, each thing that an entry of `later` may say of it
 *   (`laterLetsIn`) and that the edit changed goes into the shape's entry of the phase in hand. The shape's own value stays, so
 *   every earlier phase is drawn as it was, and an entry of a later phase is left as it is. So does a change of
 *   its sort into what a shape can be from a later phase on (`canBeLater`): the entry says the change alone, and
 *   nothing that the change works out (a size, a colour, a name) is written anywhere.
 * - The hand-made bends of a connector that an earlier phase draws are not written: they stay as the file has
 *   them. So do those of a connector that the phase draws without them because an end stands elsewhere
 *   (`withShapesAsOf`), whatever the edit changed of it.
 * - Everything else is written as the edit left it and so is of every phase: whatever else the edit changed of
 *   such a shape (its colours, its turn, the name of a zone), a shape that the edit makes a zone or a picture,
 *   a zone that the edit makes another shape, a connector that no earlier phase draws and a shape that none draws
 *   and that says nothing up to the phase in hand, what the edit made or deleted, and all that is neither a
 *   shape nor a bend.
 *
 * Nothing that only the phase laid is written: of a shape that the phase draws otherwise than the file has it,
 * only what the edit changed, and a shape that the edit did not touch is the same object of the file.
 */

/** A shape of which an edit was kept to the phase in hand: each thing that went into its entry of that phase, and whether its change of sort did. */
export interface CaughtShape {
  id: ID
  things: DifferThing[]
  sort: boolean
}

/** What an edit was not written of for every phase: the shapes that keep it to the phase in hand, and the connectors whose bends were not written. */
export interface Caught {
  shapes: CaughtShape[]
  bends: ID[]
}

/** The file after an edit, and what was caught of the edit. */
export interface PhaseEdit {
  doc: ArchDocument
  caught: Caught
}

type Held = Record<string, unknown>

const isHeld = (value: unknown): value is Held => typeof value === 'object' && value !== null && !Array.isArray(value)

/** True for two values that are written as the same text. */
const same = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b)

/** True for two objects that hold the same values under the same keys. */
function sameValues(a: object, b: object): boolean {
  const [mine, theirs] = [a as Held, b as Held]
  const keys = Object.keys(mine)
  return keys.length === Object.keys(theirs).length && keys.every((key) => Object.hasOwn(theirs, key) && mine[key] === theirs[key])
}

/**
 * `file` with only what `now` holds otherwise than `was`, key by key, and inside each object that all three
 * hold (a size, a style) too: `now` itself where the file is what `was` is.
 */
function withChanges<Value>(file: Value, was: Value, now: Value): Value {
  if (file === was || !isHeld(file) || !isHeld(was) || !isHeld(now)) return now
  const out: Held = { ...file }
  for (const key of new Set([...Object.keys(was), ...Object.keys(now)])) {
    if (same(was[key], now[key])) continue
    if (Object.hasOwn(now, key)) out[key] = withChanges(file[key], was[key], now[key])
    else delete out[key]
  }
  return out as Value
}

/**
 * The items of the edit, each as `write` answers it for one that the edit changed; one that the edit did not
 * touch is the file's own. The file's record itself where every item is the file's, and the edit's where every
 * item is as the edit left it.
 */
function written<Item>(edited: Record<ID, Item>, drawn: Record<ID, Item>, file: Record<ID, Item>, write: (id: ID, now: Item, was: Item, own: Item) => Item): Record<ID, Item> {
  if (edited === drawn) return file
  const out: Record<ID, Item> = {}
  let [asEdited, asFile] = [true, true]
  for (const id of Object.keys(edited)) {
    const now = edited[id]
    const was = Object.hasOwn(drawn, id) ? drawn[id] : undefined
    const own = was === undefined ? undefined : file[id]
    const item = was === undefined || own === undefined ? now : now === was ? own : write(id, now, was, own)
    out[id] = item
    asEdited &&= item === now
    asFile &&= item === own
  }
  if (asEdited) return edited
  return asFile && Object.keys(file).join() === Object.keys(out).join() ? file : out
}

/**
 * The shape of the file with only what the edit changed of the shape as the phase drew it: field by field
 * (`withChanges`), and each thing that may differ as one thing, so that a place is written whole.
 */
function shapeWritten(own: NodeItem, was: NodeItem, now: NodeItem): NodeItem {
  return withDiffers(withChanges(own, was, now), differing(was, now).differs)
}

/**
 * The entry of a phase that says this change of sort and each thing in which `now` differs from `was` and that
 * `later` lets in for the shape of the file (`own`). Undefined where it would say nothing.
 */
function saidFrom(phase: ID, own: NodeItem, was: NodeItem, now: NodeItem, sort?: KindChoice): LaterShape | undefined {
  return laterWrittenOf(own, { from: phase, ...sort, ...differing(was, now).differs })
}

const sameSort = (a: NodeItem, b: NodeItem): boolean => !anotherSort(a, b)

/**
 * The sort that an edit gave a shape, as an entry says it: a ready-made shape, or an outline where the shape is
 * then made as none. Undefined where the sort is what it was, and for an outline given to a ready-made shape
 * that stays one: no entry says that.
 */
function sortGiven(was: NodeItem, now: NodeItem): KindChoice | undefined {
  if (now.concept !== was.concept) return now.concept === undefined ? { kind: now.kind } : { concept: now.concept }
  return now.concept === undefined && now.kind !== was.kind ? { kind: now.kind } : undefined
}

/** Takes a value as it was read already. */
const asRead = <Value>(value: unknown): Value | undefined => value as Value
const AS_READ: DifferFields = { place: asRead, label: asRead, size: { width: asRead, depth: asRead, height: asRead }, colour: asRead }

/** The things that an entry says, by their words. */
const thingsOf = (said: LaterShape): DifferThing[] => LATER_LETS_IN.filter((thing) => Object.keys(readDiffers(said, [thing], AS_READ).differs).length > 0)

/** What a shape says of later phases, as a file can hold it: whatever else memory holds there is passed over. */
const entriesOf = (shape: NodeItem): LaterShape[] => (Array.isArray(shape.later) ? shape.later.filter((entry) => laterWritten(entry) !== undefined) : [])

/**
 * True for a shape that says something of the phase of rank `at`, or of one before it and after the one that it
 * comes in with. That is drawn over the shape itself as of the phase, whether an earlier phase draws the shape or
 * its diagram comes in too late for that: what an edit gives the shape is then drawn from an entry alone.
 */
const saysBy = (shape: NodeItem, at: number, ranks: ReadonlyMap<ID, number>): boolean =>
  sortLater(entriesOf(shape), shape, ranks).standing.some((entry) => (ranks.get(entry.from) ?? 0) <= at)

/**
 * A shape with `said` laid over its entry of that phase, key by key. The entries up to that phase are held to
 * what a file is held to (`sortLater`, `thatChange`): one for a phase, in the order of the phases, none that
 * says what the shape is already just before, so an edit that puts the shape back takes the entry away. An
 * entry of a later phase is handed on as the same object, whatever it says. A place is kept within the room
 * that a drawing has. `theme` is the shape theme of the drawing.
 */
function withEntry(theme: string, shape: NodeItem, said: LaterShape, ranks: ReadonlyMap<ID, number>): NodeItem {
  const { standing } = sortLater([...placesMoved([said], { x: 0, z: 0 }, WORLD), ...entriesOf(shape)], shape, ranks)
  const at = ranks.get(said.from) ?? 0
  const upTo = standing.filter((entry) => (ranks.get(entry.from) ?? 0) <= at)
  const out: NodeItem = { ...shape, later: [...thatChange(theme, shape, upTo).kept, ...standing.slice(upTo.length)] }
  if (out.later?.length === 0) delete out.later
  return out
}

/** The connector as the edit left it but with the bends that the file has, by the keys of the file in their order. */
function withBendsOf(own: EdgeItem, now: EdgeItem): EdgeItem {
  const [mine, theirs] = [own as unknown as Held, now as unknown as Held]
  const out: Held = {}
  const bends: keyof EdgeItem = 'waypoints'
  for (const key of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const from = key === bends ? mine : theirs
    if (Object.hasOwn(from, key)) out[key] = from[key]
  }
  return sameValues(out, own) || same(out, own) ? own : (out as unknown as EdgeItem)
}

/** The shapes and the connectors of the open diagram that some phase before this one draws. */
function drawnEarlier(doc: ArchDocument, phase: ID): { shapes: ReadonlySet<ID>; connectors: ReadonlySet<ID> } {
  const there = drawnBefore(doc, phase)
  return { shapes: new Set(there.flatMap(({ shapes }) => shapes)), connectors: new Set(there.flatMap(({ connectors }) => connectors)) }
}

/**
 * THE ONE WRITER of an edit made while a later phase is in hand: it runs `edit` on the drawing as that phase
 * draws it and answers the file after the edit, with what it caught. With a null, the first phase or a word
 * that is no phase it answers what the edit alone answers, on the file itself. Pure and total: the document
 * handed is never written, an edit that changes nothing answers that very document, and nothing is thrown
 * whatever memory holds under `later`.
 */
export function editFromPhase(doc: ArchDocument, phaseId: ID | null, edit: (drawn: ArchDocument) => ArchDocument): PhaseEdit {
  const caught: Caught = { shapes: [], bends: [] }
  const phase = phaseOfNew(doc, phaseId, null)
  if (phase === undefined) return { doc: edit(doc), caught }
  const drawn = withShapesAsOf(doc, phase)
  const edited = edit(drawn)
  if (edited === drawn) return { doc, caught }

  let before: ReturnType<typeof drawnEarlier> | undefined
  const earlier = (): ReturnType<typeof drawnEarlier> => (before ??= drawnEarlier(doc, phase))
  const ranks = ranksOf(phasesOf(edited))
  const at = ranks.get(phase) ?? 0
  const theme = shapeThemeOf(edited)

  const nodes = written(edited.nodes, drawn.nodes, doc.nodes, (id, now, was, own) => {
    const sort = sortGiven(was, now)
    // A zone changes into nothing by phase, and no shape changes into what no shape can be from a later phase on.
    const ofEveryPhase = !sameSort(was, now) && (isZone(own) || !(sort && canBeLater(sort)))
    // No entry says the name of a sticky note: it goes into the shape of the file with all else that no entry says.
    const mayCatch = !ofEveryPhase && (sort !== undefined || saidFrom(phase, own, was, now) !== undefined)
    if (!mayCatch || (!saysBy(own, at, ranks) && !earlier().shapes.has(id))) return shapeWritten(own, was, now)
    // What the edit left is held against the shape as the phase draws it with that change of sort alone.
    const that = sort ? shapeAsOf(edited, withEntry(theme, own, { from: phase, ...sort }, ranks), phase) : was
    const said = saidFrom(phase, own, that, now, sort)
    if (said === undefined) return shapeWritten(own, was, now)
    caught.shapes.push({ id, things: thingsOf(said), sort: sort !== undefined })
    return withEntry(theme, shapeWritten(own, that, withDiffers(now, saidFrom(phase, own, now, that) ?? {})), said, ranks)
  })
  const edges = written(edited.edges, drawn.edges, doc.edges, (id, now, was, own) => {
    const bent = !same(now.waypoints, was.waypoints)
    // A connector that the phase draws without its bends was handed over as a copy: the file keeps its bends whatever the edit did.
    if (was === own && !(bent && earlier().connectors.has(id))) return now
    if (bent) caught.bends.push(id)
    return withBendsOf(own, now)
  })

  const out = nodes === edited.nodes && edges === edited.edges ? edited : { ...edited, nodes, edges }
  return { doc: sameValues(out, doc) ? doc : out, caught }
}
