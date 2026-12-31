import { nameInMarksWhole } from '../api/labelSaid'
import { officialArtVersion, shapeThemesVersion } from '../art/registry'
import { become, isAlready } from './become'
import { conceptById, KINDS } from './defaults'
import type { ConceptSpec } from './defaults'
import { adoptChanges, everyContent, withoutRefs } from './factory'
import { newId } from './ids'
import { cutTo, insideCurlyMarks, insidePlainMarks } from './line'
import { asOne, choiceOf, differing, isZone, laterEntry, laterWritten, laysOn, lostToFirst, madeAs, saysPlace, withDiffers } from './shapeDiffers'
import { nameKey } from './shapeFilter'
import { shapeThemeOf } from './themes'
import type { ArchDocument, DiagramFrame, EdgeItem, ID, KindChoice, LaterShape, NodeItem, Phase, ScenarioChange, ShapeKind, SubDiagram } from './types'
import { cleanText, LIMITS } from './validate'
import { kindSettled } from './wentWithKind'

/**
 * Phases: a drawing's plan in order ("Today", "Pilot", "Scale"; `ArchDocument.phases`, the first being today's).
 * A shape and a connector, in any diagram, say with which phase they come in (`phase`; absent: they are there
 * from the first) and from which they are gone (`until`; absent: they stay). A document with no phases is
 * exactly what it was.
 *
 * ONE rule says what is there as of a phase, in three readings of it: `thereAsOf` for one item's own two fields,
 * `thereIn` for a diagram (it holds the clauses that need the document) and `docAsOf` for the whole document.
 * Nothing else answers that question. The engine knows no phase: a run as of a phase is the engine on `docAsOf`.
 *
 * A shape may say that it is another shape, or stands in another place, from a later phase on (`later`). What
 * it is as of a phase is `shapeAsOf`'s to say, and `docAsOf` hands every shape on as that; who is there does not
 * depend on it.
 *
 * A phase is the plan; the marks built, planned and someone else's say what is true in the world today. Nothing
 * here sets one from the other.
 */

const NO_PHASES: readonly Phase[] = Object.freeze([])

/** The document's phases in order (never undefined). None: the drawing has no phases and everything is as it was. */
export function phasesOf(doc: Pick<ArchDocument, 'phases'>): readonly Phase[] {
  return Array.isArray(doc.phases) ? doc.phases : NO_PHASES
}

/** Every phase's place in the order, by its id: the first is 0. */
export function ranksOf(phases: readonly Phase[]): ReadonlyMap<ID, number> {
  return new Map(phases.map((phase, rank) => [phase.id, rank]))
}

/** The two fields a shape and a connector say their phases with. */
export type Phased = Pick<NodeItem, 'phase' | 'until'>

/** The rank an item comes in at (no `phase`, or one that names nothing: the first) and the rank it is gone from (no `until`: never). */
function comesAt(item: Phased, ranks: ReadonlyMap<ID, number>): number {
  return (item.phase === undefined ? undefined : ranks.get(item.phase)) ?? 0
}

function goesAt(item: Phased, ranks: ReadonlyMap<ID, number>): number {
  return (item.until === undefined ? undefined : ranks.get(item.until)) ?? Infinity
}

/**
 * THE RULE, for what an item's own two fields say: it is there as of the phase of rank `at` when it has come in
 * by then and is not gone yet. `thereIn` adds what the document says (a connector's ends, a diagram inside).
 */
export function thereAsOf(item: Phased, at: number, ranks: ReadonlyMap<ID, number>): boolean {
  return comesAt(item, ranks) <= at && at < goesAt(item, ranks)
}

type Content = Pick<ArchDocument, 'nodes' | 'edges'>

/**
 * Every diagram of the document by its id (null: the main one), whichever is open: `everyContent`'s walk, each with its id.
 * A frame of the trail is told by where it stands, never by a property that it bears: a diagram inside may bear any.
 */
export function diagramsById(doc: ArchDocument): Map<ID | null, Content> {
  const [open, ...others] = everyContent(doc)
  const byId = new Map<ID | null, Content>([[doc.openDiagramId ?? null, open]])
  const frames = new Set<Content>(Array.isArray(doc.trail) ? doc.trail : [])
  for (const content of others) byId.set(frames.has(content) ? (content as DiagramFrame).diagramId : (content as SubDiagram).id, content)
  return byId
}

/** What of one diagram is there as of a phase. */
export interface ThereIn {
  shapes: ID[]
  /** The connectors that are there: by their own fields, and both their ends are there. */
  connectors: ID[]
  /** The connectors that are NOT there though both their ends are: what a stage shows as gone between two shapes that stay. */
  gone: ID[]
}

function nothingThere(): ThereIn {
  return { shapes: [], connectors: [], gone: [] }
}

/** One diagram that is there, read by the rule: a connector is there only when it is and both its ends are. */
function readContent(content: Content, at: number, ranks: ReadonlyMap<ID, number>): ThereIn {
  const read = nothingThere()
  for (const node of Object.values(content.nodes)) if (thereAsOf(node, at, ranks)) read.shapes.push(node.id)
  const there = new Set(read.shapes)
  for (const edge of Object.values(content.edges)) {
    if (!there.has(edge.source.nodeId) || !there.has(edge.target.nodeId)) continue
    if (thereAsOf(edge, at, ranks)) read.connectors.push(edge.id)
    else read.gone.push(edge.id)
  }
  return read
}

/**
 * Every diagram of the document as of the phase of rank `at`. The main diagram is always there; a diagram inside
 * is there when any shape that leads to it is there (a shape leads to it only when its own diagram is there),
 * and of a diagram that is not there nothing is.
 */
function readAsOf(doc: ArchDocument, at: number): Map<ID | null, ThereIn> {
  const ranks = ranksOf(phasesOf(doc))
  const diagrams = diagramsById(doc)
  const read = new Map<ID | null, ThereIn>()
  const unread: Array<ID | null> = [null]
  for (let id = unread.pop(); id !== undefined; id = unread.pop()) {
    const content = diagrams.get(id)
    if (!content || read.has(id)) continue
    const there = readContent(content, at, ranks)
    read.set(id, there)
    for (const shape of there.shapes) {
      const inside = content.nodes[shape].explodesTo
      if (inside !== undefined) unread.push(inside)
    }
  }
  for (const id of diagrams.keys()) if (!read.has(id)) read.set(id, nothingThere())
  return read
}

/**
 * THE ONE READING FOR A DIAGRAM (`diagramId` null: the main one): its shapes and connectors that are there as of
 * the phase, whichever diagram is open. A word that is no phase's id answers the whole diagram, as `docAsOf`
 * answers the document itself: a door reads its word with `phaseNamed` first.
 */
export function thereIn(doc: ArchDocument, phaseId: ID, diagramId: ID | null): ThereIn {
  const at = ranksOf(phasesOf(doc)).get(phaseId)
  if (at !== undefined) return readAsOf(doc, at).get(diagramId) ?? nothingThere()
  const content = diagramsById(doc).get(diagramId)
  return content ? { shapes: Object.keys(content.nodes), connectors: Object.keys(content.edges), gone: [] } : nothingThere()
}

/** `items` without those that are not among `ids`, each as `as` hands it on; each a copy of its own when a change may be written into it. */
function kept<Item extends { id: ID }>(items: Record<ID, Item>, ids: readonly ID[], copied: boolean, as: (item: Item) => Item = (item) => item): Record<ID, Item> {
  const out: Record<ID, Item> = {}
  for (const id of ids) out[id] = copied ? { ...as(items[id]) } : as(items[id])
  return out
}

/* ------------------------------------------------------- a shape as of a phase */

/**
 * What a shape says up to and including the phase of rank `at`, in the order of the phases: each entry read as a
 * file holds it (`laterWritten`), with the object of memory that it was read from. Whatever memory holds under
 * `later`: what is no entry is passed over.
 */
function heldUpTo(shape: NodeItem, at: number, ranks: ReadonlyMap<ID, number>): Array<{ rank: number; entry: LaterShape; held: object }> {
  const later: unknown = shape.later
  if (!Array.isArray(later)) return []
  const found: Array<{ rank: number; entry: LaterShape; held: object }> = []
  for (const held of later) {
    const entry = laterWritten(held)
    const rank = entry === undefined ? undefined : ranks.get(entry.from)
    if (entry !== undefined && rank !== undefined && rank > 0 && rank <= at) found.push({ rank, entry, held })
  }
  return found.sort((a, b) => a.rank - b.rank)
}

/** `heldUpTo`: the entries alone. */
const entriesUpTo = (shape: NodeItem, at: number, ranks: ReadonlyMap<ID, number>): LaterShape[] => heldUpTo(shape, at, ranks).map(({ entry }) => entry)

/**
 * `shape` with these changes laid in order, each from the one before, by the rule every door has (`become`).
 * The shape handed is never written: each change is laid on a copy, and one that lays nothing or cannot be laid
 * leaves the shape as it was just before.
 */
function laid(theme: string, shape: NodeItem, choices: readonly KindChoice[]): NodeItem {
  let now = shape
  for (const choice of choices) {
    const next: NodeItem = { ...now, size: { ...now.size }, style: { ...now.style } }
    try {
      if (become(theme, next, choice)) now = next
    } catch {
      // Whatever memory holds, the answer is a whole shape: this change is passed over.
    }
  }
  return now
}

/**
 * `shape` as one change of shape ALONE makes it (`laid`): what an entry says beside its change of shape is held
 * against this, by whoever lays it, settles it or says it. The same object for no change and for one that no
 * shape can be from a later phase on.
 */
export function withSortAlone(theme: string, shape: NodeItem, choice: KindChoice | undefined): NodeItem {
  return choice && canBeLater(choice) ? laid(theme, shape, [choice]) : shape
}

/**
 * The shape of the phase before (`drew`) as the sort of the phase's own (`drawn`) alone makes it: `drew` itself
 * where the two are one sort. What `drawn` then has otherwise is what an entry of the phase says beside its sort.
 */
export function asItsSortMakes(theme: string, drew: NodeItem, drawn: NodeItem): NodeItem {
  return anotherSort(drawn, drew) ? withSortAlone(theme, drew, madeAs(drawn)) : drew
}

/**
 * THE ONE ORDER in which entries are laid, for a shape as of a phase and for the settler of memory: `shape` with
 * these entries laid whole, each from the one before, of each first its change of shape (`withSortAlone`), then
 * what else it says of that shape (`laysOn`, `withDiffers`). A zone changes into nothing: a change of shape that
 * memory holds on one is passed over. The shape handed is never written, and the same object is answered where
 * no entry lays anything.
 */
function laidWhole(theme: string, shape: NodeItem, entries: readonly LaterShape[]): NodeItem {
  return entries.reduce((now, entry) => laidOn(theme, shape, now, entry), shape)
}

/** One entry of `shape` laid whole on what the entries before it made of the shape (`laidWhole`). */
function laidOn(theme: string, shape: NodeItem, now: NodeItem, entry: LaterShape): NodeItem {
  return withDiffers(withSortAlone(theme, now, isZone(shape) ? undefined : choiceOf(entry)), laysOn(shape, entry))
}

/**
 * Everything that a shape is in some phase: the shape itself, then what `shapeAsOf` answers for each phase that
 * it says something of, in the order of the phases. Its entries are laid once each, in one walk, however many
 * phases there are.
 */
export function shapeInEveryPhase(doc: ArchDocument, shape: NodeItem): NodeItem[] {
  if (shape.later === undefined) return [shape]
  const theme = shapeThemeOf(doc)
  const held = heldUpTo(shape, Infinity, ranksOf(phasesOf(doc)))
  const all = [shape]
  let now = shape
  held.forEach(({ rank, entry }, at) => {
    now = laidOn(theme, shape, now, entry)
    // Two entries of one phase are one state of the shape: what stands between them is in no phase.
    if (held[at + 1]?.rank !== rank) all.push(now)
  })
  return all
}

/**
 * What `shapeInEveryPhase` is worked out from beside the shape: the phases, the shape theme, the pictures there
 * are, and each ready-made shape that it becomes, as the catalogue hands it now. While all of these are the
 * same and the shape is, so is the answer.
 */
export function phasesReadFrom(doc: ArchDocument, shape: NodeItem): readonly unknown[] {
  const later: readonly LaterShape[] = Array.isArray(shape.later) ? shape.later : []
  return [doc.phases, shapeThemeOf(doc), shapeThemesVersion(), officialArtVersion(), ...later.map((entry) => conceptOf(choiceOf(entry)))]
}

/** An answer of `laterAsOf` and what it was worked out from: the pictures there were, and each ready-made shape as the catalogue handed it. */
interface Remembered {
  shape: NodeItem
  themes: number
  official: number
  concepts: ReadonlyArray<ConceptSpec | undefined>
}

/** The answers by the shape they are of (they go when the document goes), each under its shape theme and the entries laid: the objects of memory, by their numbers. */
const remembered = new WeakMap<NodeItem, Map<string, Remembered>>()

/** A number for each object of memory that an entry was read from: a key names an entry by it and writes out nothing that the entry says. */
const numbered = new WeakMap<object, number>()
let numbers = 0

function numberOf(held: object): number {
  const had = numbered.get(held)
  if (had !== undefined) return had
  numbers += 1
  numbered.set(held, numbers)
  return numbers
}

/** The ready-made shape that a change of shape names, as the catalogue hands it now. */
const conceptOf = (choice: KindChoice | undefined): ConceptSpec | undefined => (choice !== undefined && 'concept' in choice ? conceptById(choice.concept) : undefined)

/**
 * `shapeAsOf` for the phase of rank `at`, the ranks and the shape theme read once by the caller. A shape that
 * says no `later` costs one look. An answer is given again while the pictures and the ready-made shapes are
 * what they were: what a concept looks like is asked at that moment, and a set of pictures or a pack may come.
 */
function laterAsOf(theme: string, shape: NodeItem, at: number, ranks: ReadonlyMap<ID, number>): NodeItem {
  if (shape.later === undefined) return shape
  const held = heldUpTo(shape, at, ranks)
  if (held.length === 0) return shape
  const entries = held.map(({ entry }) => entry)
  const key = [theme, ...held.map((one) => numberOf(one.held))].join('\n')
  const now = { themes: shapeThemesVersion(), official: officialArtVersion(), concepts: entries.map((entry) => conceptOf(choiceOf(entry))) }
  const answers = remembered.get(shape) ?? new Map<string, Remembered>()
  const had = answers.get(key)
  if (had && had.themes === now.themes && had.official === now.official && had.concepts.every((concept, index) => concept === now.concepts[index])) return had.shape
  const made = laidWhole(theme, shape, entries)
  remembered.set(shape, answers.set(key, { shape: made, ...now }))
  return made
}

/**
 * A shape AS OF a phase: the shape itself, the same object, where it says no `later`, for a null, a word that
 * is no phase, the first phase, a phase before its first entry and where no entry up to the phase says anything
 * that the shape is not already; else a copy on which every entry up to and including that phase is laid whole
 * in the order of the phases, each from the one before (`laidWhole`): its change of shape by the rule that
 * "Change shape" has (`become`), then where it stands. The copy keeps `later` and the two fields. Pure and
 * total: it never writes the shape it is handed and never throws, whatever memory holds under `later`; asked
 * again it answers the same object, and so do two phases between which no entry says anything.
 */
export function shapeAsOf(doc: ArchDocument, shape: NodeItem, phaseId: ID | null): NodeItem {
  if (shape.later === undefined || phaseId === null) return shape
  const ranks = ranksOf(phasesOf(doc))
  const at = ranks.get(phaseId)
  return at === undefined ? shape : laterAsOf(shapeThemeOf(doc), shape, at, ranks)
}

/* ------------------------------------------------------- a connector as of a phase */

/**
 * THE ONE QUESTION of a connector's bend points as of a phase: true where the shape at one of its two ends
 * stands, as `drawn` answers it, at another place than the same shape of the diagram handed. The place alone
 * counts: a shape that is another sort at the place of the file, and one that a later entry brings back to
 * that very place, stand where the file has them.
 */
function endElsewhere(connector: EdgeItem, shapes: Record<ID, NodeItem>, drawn: (shape: NodeItem) => NodeItem): boolean {
  return [connector.source, connector.target].some((end) => {
    const shape = shapes[end.nodeId]
    const there = shape === undefined ? undefined : drawn(shape)
    return there !== undefined && there !== shape && (there.position.x !== shape.position.x || there.position.z !== shape.position.z)
  })
}

/** The copies without bend points, by the connector that each is of: one copy for as long as the connector is the same object. */
const withoutBends = new WeakMap<EdgeItem, EdgeItem>()

/**
 * A connector AS OF a phase, THE ONE PLACE that sets bend points aside. Bend points are made for the places of
 * the file: where an end stands elsewhere (`endElsewhere`) a connector that has some is answered as a copy
 * without its `waypoints`, which differs in that one key, so the route is worked out between the two shapes as
 * they are drawn. The copy is the same object for as long as the connector is. Every other connector is
 * answered itself, and none is ever written, whatever memory holds under `waypoints`.
 */
function connectorAsOf(connector: EdgeItem, shapes: Record<ID, NodeItem>, drawn: (shape: NodeItem) => NodeItem): EdgeItem {
  const bends: unknown = connector.waypoints
  if (!Array.isArray(bends) || bends.length === 0 || !endElsewhere(connector, shapes, drawn)) return connector
  let copy = withoutBends.get(connector)
  if (copy === undefined) {
    copy = { ...connector }
    delete copy.waypoints
    withoutBends.set(connector, copy)
  }
  return copy
}

/**
 * The phase from which on, up to the one named, an end of a connector stands elsewhere than the file has it
 * (`endElsewhere`): the first of the phases, one after the other up to and including the one named, in each of
 * which it does. Undefined where both ends stand, as of the phase named, where the file has them: for a null,
 * for the first phase and where a later entry has brought the shape back to the very place of the file.
 */
export function endElsewhereFrom(doc: ArchDocument, connector: EdgeItem, phaseId: ID | null): Phase | undefined {
  let from: Phase | undefined
  for (const phase of phasesUpTo(doc, phaseId)) {
    from = endElsewhere(connector, doc.nodes, (shape) => shapeAsOf(doc, shape, phase.id)) ? (from ?? phase) : undefined
  }
  return from
}

/**
 * The first of the phases, in their order, as of which an end of a connector stands elsewhere than the diagram
 * handed has it (`endElsewhere`): from that phase on its bend points are set aside. Undefined where both ends
 * stand, as of every phase, where that diagram has them.
 */
export function endElsewhereFirst(doc: ArchDocument, shapes: Record<ID, NodeItem>, connector: EdgeItem): Phase | undefined {
  return phasesOf(doc).find((phase) => endElsewhere(connector, shapes, (shape) => shapeAsOf(doc, shape, phase.id)))
}

/**
 * The document with every shape of the open diagram AS OF a phase (`shapeAsOf`): the document itself, the same
 * object, where no shape differs (a null, a word that is no phase, the first phase); else a copy in which those
 * shapes differ, and with them the connectors whose bend points are set aside because an end stands elsewhere
 * (`connectorAsOf`): the record of the connectors is the one handed where there is no such connector. Unlike
 * `docAsOf` it leaves nothing out, cleans no story and lays no number of a phase.
 */
export function withShapesAsOf(doc: ArchDocument, phaseId: ID | null): ArchDocument {
  const ranks = ranksOf(phasesOf(doc))
  const at = phaseId === null ? undefined : ranks.get(phaseId)
  if (at === undefined) return doc
  const theme = shapeThemeOf(doc)
  const drawn = (shape: NodeItem): NodeItem => laterAsOf(theme, shape, at, ranks)
  let nodes: Record<ID, NodeItem> | undefined
  for (const id of Object.keys(doc.nodes)) {
    const asOf = drawn(doc.nodes[id])
    if (asOf !== doc.nodes[id]) (nodes ??= { ...doc.nodes })[id] = asOf
  }
  if (!nodes) return doc
  let edges: Record<ID, EdgeItem> | undefined
  for (const id of Object.keys(doc.edges)) {
    const asOf = connectorAsOf(doc.edges[id], doc.nodes, drawn)
    if (asOf !== doc.edges[id]) (edges ??= { ...doc.edges })[id] = asOf
  }
  return edges ? { ...doc, nodes, edges } : { ...doc, nodes }
}

/** The phases up to and including this one, in their order. None for a null and for a word that is no phase. */
function phasesUpTo(doc: ArchDocument, phaseId: ID | null): readonly Phase[] {
  const phases = phasesOf(doc)
  return phases.slice(0, phases.findIndex((phase) => phase.id === phaseId) + 1)
}

/** THE ONE QUESTION of the sort of a shape: true where two shapes have another outline or are another ready-made shape. */
export function anotherSort(a: Pick<NodeItem, 'kind' | 'concept'>, b: Pick<NodeItem, 'kind' | 'concept'>): boolean {
  return a.kind !== b.kind || a.concept !== b.concept
}

/**
 * The phase from which on, up to the one named, a shape is another sort than the file's: the first, in their
 * order, as of which it has another outline or is another ready-made shape. Undefined where it is the file's sort.
 */
export function anotherSortFrom(doc: ArchDocument, shape: NodeItem, phaseId: ID | null): Phase | undefined {
  if (shape.later === undefined) return undefined
  return phasesUpTo(doc, phaseId).find((phase) => anotherSort(shapeAsOf(doc, shape, phase.id), shape))
}

/**
 * The phase from which on, up to the one named, a shape is drawn at a place that an entry says: the first, in
 * their order, whose entry says a place, whichever place that is. Undefined for a null, for the first phase and
 * as of a phase before the first entry that says one: the shape then stands where the file has it.
 */
export function placeSaidFrom(doc: ArchDocument, shape: NodeItem, phaseId: ID | null): Phase | undefined {
  const at = phaseId === null ? undefined : ranksOf(phasesOf(doc)).get(phaseId)
  const first = at === undefined ? undefined : entriesUpTo(shape, at, ranksOf(phasesOf(doc))).find(saysPlace)
  return first && phasesOf(doc).find((phase) => phase.id === first.from)
}

/** True for a shape that says where it stands from some later phase on: its place is not one in every phase. */
export function saysLaterPlace(shape: NodeItem): boolean {
  return Array.isArray(shape.later) && shape.later.some((entry) => saysPlace(entry))
}

/**
 * The document AS OF a phase: a new document that is the drawing of that phase. In the main diagram and in every
 * diagram inside, the shapes and connectors that are not there are left out; what the scenarios say of them is
 * cleaned as a deletion cleans it; then the changes of every phase up to and including this one are laid in
 * order (a later phase's change of the same property wins; a change of something that is not there is passed
 * over). Every shape is what it is and stands where it stands as of the phase (`shapeAsOf`), before the changes
 * are laid: a change that names a concept meets the shape as it is then. A connector of which an end stands
 * elsewhere than its diagram has it is there without its bend points (`connectorAsOf`). It keeps `phases` and every item's other fields, so it can be asked again.
 *
 * A document with no phases, a null and an id that is no phase's: the document itself, the same object.
 */
export function docAsOf(doc: ArchDocument, phaseId: ID | null): ArchDocument {
  if (phaseId === null) return doc
  const phases = phasesOf(doc)
  const ranks = ranksOf(phases)
  const at = ranks.get(phaseId)
  if (at === undefined) return doc
  const theme = shapeThemeOf(doc)
  const read = readAsOf(doc, at)
  const changes = phases.slice(0, at + 1).flatMap((phase) => phase.changes ?? [])
  let factory = doc.factory
  const asOf = <Diagram extends Content>(content: Diagram, diagram: ID | null): Diagram => {
    const there = read.get(diagram) ?? nothingThere()
    const still = { nodes: new Set(there.shapes), edges: new Set(there.connectors) }
    const gone = {
      nodes: new Set(Object.keys(content.nodes).filter((id) => !still.nodes.has(id))),
      edges: new Set(Object.keys(content.edges).filter((id) => !still.edges.has(id))),
    }
    if (factory && gone.nodes.size + gone.edges.size > 0) factory = withoutRefs(factory, { ...gone, diagram })
    const copied = changes.length > 0
    const drawn = (shape: NodeItem): NodeItem => laterAsOf(theme, shape, at, ranks)
    return { ...content, nodes: kept(content.nodes, there.shapes, copied, drawn), edges: kept(content.edges, there.connectors, copied, (connector) => connectorAsOf(connector, content.nodes, drawn)) }
  }
  const out: ArchDocument = asOf(doc, doc.openDiagramId ?? null)
  if (Array.isArray(doc.trail)) out.trail = doc.trail.map((frame) => asOf(frame, frame.diagramId))
  if (doc.diagrams) {
    // The entries of the open diagram and of those under it are out of date and stay as they are (`everyContent`).
    const live = new Set<ID | null>([doc.openDiagramId ?? null, ...(out.trail ?? []).map((frame) => frame.diagramId)])
    out.diagrams = Object.fromEntries(Object.entries(doc.diagrams).map(([id, diagram]) => [id, live.has(id) ? diagram : asOf(diagram, id)]))
  }
  if (factory !== doc.factory) out.factory = factory
  adoptChanges(out, changes)
  return out
}

/**
 * True when the drawing AS THE FILE HAS IT is the factory of no phase: something is gone from a phase (the old
 * way and the new way are both drawn), a phase changes a number (no phase's changed numbers are in it) or a
 * shape is another shape from a later phase on (it is drawn as it starts). The one reader of that: whoever shows
 * or runs the whole drawing asks it and then says so in words.
 */
export function isNoMoment(doc: ArchDocument): boolean {
  const phases = phasesOf(doc)
  if (phases.length === 0) return false
  if (phases.some((phase) => (phase.changes?.length ?? 0) > 0)) return true
  const ranks = ranksOf(phases)
  const goes = (item: Phased): boolean => Number.isFinite(goesAt(item, ranks))
  const goesOrChanges = (shape: NodeItem): boolean => goes(shape) || (Array.isArray(shape.later) && shape.later.length > 0)
  return everyContent(doc).some((content) => Object.values(content.nodes).some(goesOrChanges) || Object.values(content.edges).some(goes))
}

/* ------------------------------------------------------------------- news */

/** A shape or a connector as a person reads it in a list. */
export interface PhaseNewsItem {
  id: ID
  /** The diagram it is in: null for the main one. */
  diagram: ID | null
  /** A shape's text, else its kind's name; a connector as "{from} to {to}". */
  name: string
}

export interface PhaseNewsList {
  shapes: PhaseNewsItem[]
  connectors: PhaseNewsItem[]
}

/** A shape that changes shape in a phase. */
export interface PhaseReshaped extends PhaseNewsItem {
  /** The shape as the phase draws it. */
  drawn: NodeItem
  /** It has a size there that its new sort does not make by itself. */
  resized?: true
  /** It bears a name there that its new sort does not make by itself. */
  renamed?: true
}

/** A shape that stays the sort it was and has another size in a phase. */
export interface PhaseResized extends PhaseNewsItem {
  /** It bears another name there too. */
  renamed?: true
}

/** What a phase brings: "added, changed, taken away". */
export interface PhaseNews {
  comes: PhaseNewsList
  leaves: PhaseNewsList
  /** The phase's own changes, each with the name of what it changes. */
  changes: Array<{ change: ScenarioChange; name: string }>
  /** The shapes that change shape in the phase, in the order in which shapes are listed. */
  reshaped: PhaseReshaped[]
  /** The shapes that stay the sort they were and have another size in the phase, in the same order. */
  resized: PhaseResized[]
  /** The shapes that stay the sort and the size they were and bear another name in the phase, in the same order. */
  renamed: PhaseNewsItem[]
}

function shapeName(node: NodeItem): string {
  return node.label.replace(/\s+/g, ' ').trim() || KINDS[node.kind].label
}

function connectorName(edge: EdgeItem, content: Content): string {
  const end = (id: ID): string => (Object.hasOwn(content.nodes, id) ? shapeName(content.nodes[id]) : id)
  return `${end(edge.source.nodeId)} to ${end(edge.target.nodeId)}`
}

/** What a change changes, by name: a shape, a connector, or every shape of a concept. What is not in the drawing goes by its id. */
function targetName(diagrams: ReadonlyMap<ID | null, Content>, target: ScenarioChange['target']): string {
  if ('concept' in target) return conceptById(target.concept)?.label ?? target.concept
  const content = diagrams.get(target.diagram ?? null)
  if ('node' in target) return content && Object.hasOwn(content.nodes, target.node) ? shapeName(content.nodes[target.node]) : target.node
  return content && Object.hasOwn(content.edges, target.edge) ? connectorName(content.edges[target.edge], content) : target.edge
}

/** The shapes and connectors of `now` that are not in `before` (none: all of `now`), as a person reads them. */
function newIn(content: Content, diagram: ID | null, now: ThereIn, before: ThereIn | undefined): PhaseNewsList {
  const was = { shapes: new Set(before?.shapes), connectors: new Set(before?.connectors) }
  return {
    shapes: now.shapes.filter((id) => !was.shapes.has(id)).map((id) => ({ id, diagram, name: shapeName(content.nodes[id]) })),
    connectors: now.connectors.filter((id) => !was.connectors.has(id)).map((id) => ({ id, diagram, name: connectorName(content.edges[id], content) })),
  }
}

/**
 * THE ONE READING of what a phase brings, by the rule and not by a comparison of two documents: `comes` is what
 * is there as of this phase and was not as of the one before (of the first phase: what is there from the first),
 * `leaves` what was there as of the one before and is not as of this one (the first phase has none), in every
 * diagram. So a connector whose end comes or goes is listed with it, and so is what is inside a shape that comes.
 * `reshaped` is every shape that is there as of this phase and as of the one before and is another sort of shape
 * in the two (`anotherSort`, as `changesFrom` asks it): what comes is new and not changed, and a shape that only
 * stands elsewhere is not listed. A shape that has another size in the two, which its sort does not make by
 * itself (`asItsSortMakes`), is `resized`, or says so in `reshaped` where its sort changes too. A shape that
 * bears another name in the two is `renamed`, or says so in the first of the other two lists that has it: a shape
 * is in one list. Each is named as the phase before draws it. A shape that says nothing of later phases costs one
 * look.
 * An id that is no phase's: nothing.
 */
export function newsOf(doc: ArchDocument, phaseId: ID): PhaseNews {
  const news: PhaseNews = { comes: { shapes: [], connectors: [] }, leaves: { shapes: [], connectors: [] }, changes: [], reshaped: [], resized: [], renamed: [] }
  const phases = phasesOf(doc)
  const ranks = ranksOf(phases)
  const at = ranks.get(phaseId)
  if (at === undefined) return news
  const theme = shapeThemeOf(doc)
  const diagrams = diagramsById(doc)
  const now = readAsOf(doc, at)
  const before = at > 0 ? readAsOf(doc, at - 1) : undefined
  for (const [diagram, content] of diagrams) {
    const there = now.get(diagram) ?? nothingThere()
    const was = before?.get(diagram)
    const comes = newIn(content, diagram, there, was)
    news.comes.shapes.push(...comes.shapes)
    news.comes.connectors.push(...comes.connectors)
    if (!was) continue
    const leaves = newIn(content, diagram, was, there)
    news.leaves.shapes.push(...leaves.shapes)
    news.leaves.connectors.push(...leaves.connectors)
    for (const id of there.shapes) {
      const shape = content.nodes[id]
      if (shape.later === undefined || !was.shapes.includes(id)) continue
      const [drawn, drew] = [laterAsOf(theme, shape, at, ranks), laterAsOf(theme, shape, at - 1, ranks)]
      const of: PhaseNewsItem = { id, diagram, name: shapeName(drew) }
      const { size, label } = differing(asItsSortMakes(theme, drew, drawn), drawn).differs
      const [resized, renamed] = [size !== undefined, label !== undefined]
      const also = renamed ? { ...of, renamed } : of
      if (anotherSort(drawn, drew)) news.reshaped.push({ ...also, drawn, ...(resized && { resized }) })
      else if (resized) news.resized.push(also)
      else if (renamed) news.renamed.push(of)
    }
  }
  news.changes = (phases[at].changes ?? []).map((change) => ({ change, name: targetName(diagrams, change.target) }))
  return news
}

/* ------------------------------------------------------------------ words */

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/**
 * The phase a word names: an id first, then a name, letter case aside; then a name as the outline says it, where
 * every run of blanks is one plain blank (`nameKey`), so that a name read there finds its phase. Every door reads
 * the word it is given with this.
 */
export function phaseNamed(doc: Pick<ArchDocument, 'phases'>, word: string): Phase | undefined {
  const phases = phasesOf(doc)
  const said = nameKey(word)
  return phases.find((phase) => phase.id === word) ?? phases.find((phase) => sameName(phase.name, word)) ?? phases.find((phase) => nameKey(phase.name) === said)
}

/** A phase's name, or a word that was to be one, as a sentence says it: between curly marks that it cannot close, each blank as it stands, so that whoever reads it can hand it back. */
const nameSaid = (name: string): string => `“${insideCurlyMarks(name)}”`

/** THE ONE SENTENCE for a word that names no phase: it says the phases that are there, each name between curly marks that it cannot close. */
export function noSuchPhase(doc: Pick<ArchDocument, 'phases'>, word: string): string {
  const names = phasesOf(doc).map((phase) => nameSaid(phase.name))
  return `No phase ${nameSaid(word)}. ${names.length === 0 ? 'This drawing has no phases.' : `The phases are ${names.join(', ')}.`}`
}

/** "3 shapes", "1 connector", "3 shapes and 1 connector". */
function thingsSaid(shapes: number, connectors: number): string {
  const said = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`
  const parts = [shapes > 0 ? said(shapes, 'shape') : '', connectors > 0 ? said(connectors, 'connector') : ''].filter(Boolean)
  return parts.join(' and ')
}

/* ------------------------------------------------ when things are removed and made */

/**
 * The document without the changes of its phases that name a shape or a connector it no longer has: what an
 * edit removes from the drawing goes out of the phases in the same edit, and comes back with the same Undo. (A
 * file would lose such a change as a repair when it is opened.) The same document when there is none.
 */
export function withoutStrayChanges(doc: ArchDocument): ArchDocument {
  const phases = phasesOf(doc)
  if (!phases.some((phase) => phase.changes)) return doc
  const diagrams = diagramsById(doc)
  const isThere = ({ target }: ScenarioChange): boolean => {
    if ('concept' in target) return true
    const content = diagrams.get(target.diagram ?? null)
    return !!content && ('node' in target ? Object.hasOwn(content.nodes, target.node) : Object.hasOwn(content.edges, target.edge))
  }
  const cleaned = phases.map((phase) => (!phase.changes || phase.changes.every(isThere) ? phase : phaseWith(phase.id, phase.name, phase.about, phase.changes.filter(isThere))))
  return cleaned.every((phase, at) => phase === phases[at]) ? doc : { ...doc, phases: cleaned }
}

/**
 * The phase a new shape or connector comes in with: what its maker asks (null: from the first), else the phase
 * a person has in hand. Never the first phase and never an id this drawing has no phase for: both are "absent".
 */
export function phaseOfNew(doc: Pick<ArchDocument, 'phases'>, asked: ID | null | undefined, inHand: ID | null): ID | undefined {
  const id = asked !== undefined ? asked : inHand
  return id !== null && (ranksOf(phasesOf(doc)).get(id) ?? 0) > 0 ? id : undefined
}

/**
 * The earliest phase any of these shapes of the open diagram comes in with: what a shape made to hold them comes
 * in with, so that none of them leaves a phase it was in. Undefined when one of them is there from the first.
 */
export function earliestOf(doc: ArchDocument, ids: readonly ID[]): ID | undefined {
  const phases = phasesOf(doc)
  const ranks = ranksOf(phases)
  const held = ids.filter((id) => Object.hasOwn(doc.nodes, id)).map((id) => comesAt(doc.nodes[id], ranks))
  const earliest = held.length > 0 ? Math.min(...held) : 0
  return earliest > 0 ? phases[earliest].id : undefined
}

/**
 * What comes out of the shape that held it says from then on what the two said together, so that it is there in
 * the phases it was there in and in no other: it comes in with the LATER of its own phase and the holder's and
 * is gone from the EARLIER of the two `until`s. One that was there in no phase keeps no `until`: nothing is
 * hidden for ever. A shape that changes shape is then settled against its new two fields (`settleShape`).
 */
export function boundByHolder(doc: ArchDocument, holder: Phased, came: ReadonlyArray<NodeItem | EdgeItem | undefined>): void {
  const phases = phasesOf(doc)
  const ranks = ranksOf(phases)
  for (const item of phases.length > 0 ? came : []) {
    if (!item) continue
    const comes = Math.max(comesAt(item, ranks), comesAt(holder, ranks))
    const goes = Math.min(goesAt(item, ranks), goesAt(holder, ranks))
    setMarks(item, comes > 0 ? phases[comes].id : undefined, goes > comes && goes < phases.length ? phases[goes].id : undefined)
    if ('later' in item) settleShape(shapeThemeOf(doc), item, ranks)
  }
}

/** What Delete does with a later phase in hand: `stay` is kept, gone from that phase on; `go` is deleted. */
export interface SortedForDelete {
  stay: { nodes: ID[]; edges: ID[] }
  go: { nodes: ID[]; edges: ID[] }
}

/**
 * What is drawn of the open diagram as of each phase before this one, first to last: what a change made with
 * this phase in hand may not take from the phases before. Nothing for the first phase and for a word that is no
 * phase's id.
 */
export function drawnBefore(doc: ArchDocument, phaseId: ID): ThereIn[] {
  const phases = phasesOf(doc)
  return phases.slice(0, ranksOf(phases).get(phaseId) ?? 0).map((phase) => thereIn(doc, phase.id, doc.openDiagramId ?? null))
}

/**
 * DELETE WHILE A LATER PHASE IS IN HAND. Each phase is the whole drawing at its time, so a thing of the open
 * diagram that was there as of a phase before the one in hand is not deleted: it stays (`stay`: its deed makes
 * it gone from the phase in hand), and only what was in no earlier phase goes (`go`). "There" is THE RULE's
 * (`thereIn`): a connector whose end comes in with the phase in hand was in no phase before it, whatever it says
 * itself, and neither was anything of a diagram that was not there. A thing that is gone already as of the
 * phase in hand is in neither list: nothing of it is left to take away. With the first phase in hand, and with
 * a word that is no phase's id, everything goes.
 */
export function sortedForDelete(doc: ArchDocument, items: { nodes: readonly ID[]; edges: readonly ID[] }, phaseId: ID): SortedForDelete {
  const ranks = ranksOf(phasesOf(doc))
  const at = ranks.get(phaseId) ?? 0
  const before = drawnBefore(doc, phaseId)
  const sorted: SortedForDelete = { stay: { nodes: [], edges: [] }, go: { nodes: [], edges: [] } }
  const sort = (kind: 'nodes' | 'edges', thereOf: (there: ThereIn) => readonly ID[]): void => {
    for (const id of items[kind]) {
      if (!before.some((there) => thereOf(there).includes(id))) sorted.go[kind].push(id)
      else if (goesAt(doc[kind][id], ranks) > at) sorted.stay[kind].push(id)
    }
  }
  sort('nodes', (there) => there.shapes)
  sort('edges', (there) => there.connectors)
  return sorted
}

/**
 * Whether any of these things of the open diagram is drawn as of more than one phase: where every phase is
 * drawn, a deletion takes such a thing out of several pictures at once, and Delete says so.
 */
export function inSeveralPhases(doc: ArchDocument, items: { nodes: readonly ID[]; edges: readonly ID[] }): boolean {
  const drawn = phasesOf(doc).map((phase) => thereIn(doc, phase.id, doc.openDiagramId ?? null))
  const several = (kind: 'shapes' | 'connectors', id: ID): boolean => drawn.filter((there) => there[kind].includes(id)).length > 1
  return items.nodes.some((id) => several('shapes', id)) || items.edges.some((id) => several('connectors', id))
}

/* ---------------------------------------------------------------- reading a file */

/** What the validator's reader gives of one object: a field's value, marked as read; a repair, said; the end of the reading. */
export interface FieldReader {
  peek(key: string): unknown
  warn(message: string): void
  finish(): void
}

type Raw = Record<string, unknown>

/** A phase as a file has it, its changes still as written: they name shapes, which are read after the phases. */
export interface WrittenPhase {
  phase: Phase
  changes: unknown
}

/** A phase with its fields in the one order a file has them; an empty `about` and an empty list of changes are not kept. */
function phaseWith(id: ID, name: string, about: string | undefined, changes: readonly ScenarioChange[] | undefined): Phase {
  const phase: Phase = { id, name }
  if (about) phase.about = about
  if (changes && changes.length > 0) phase.changes = [...changes]
  return phase
}

/** A name as a file keeps it: one line, no space at either end. */
function nameRead(written: string): string {
  return cleanText(written, 'name').trim()
}

function aboutRead(written: string): string {
  return cleanText(written, 'label').trim()
}

/** `name`, or `name` with the first number from 2 that makes it a name no phase of `taken` has. */
function nameAmong(name: string, taken: readonly string[]): string {
  let free = name
  for (let n = 2; taken.some((other) => sameName(other, free)); n++) free = `${name} ${n}`
  return free
}

/**
 * Reads the document's phases as the validator found them (their ids settled), each through the validator's own
 * reader. A file is never refused for its phases: a name is cleaned and cut, one that is missing is made up, a
 * second name alike gets a number. The changes stay as written until `cleanPhases`.
 */
export function readPhases(found: ReadonlyArray<{ id: ID; raw: Raw }>, readerOf: (id: ID, raw: Raw) => FieldReader): WrittenPhase[] {
  const names: string[] = []
  return found.map(({ id, raw }, index) => {
    const r = readerOf(id, raw)
    r.peek('id')
    const written = r.peek('name')
    const own = typeof written === 'string' ? cutTo(nameRead(written), LIMITS.phaseName).trim() : ''
    const name = nameAmong(own || `Phase ${index + 1}`, names)
    // What was written is not said again: it may be anything. The name it got is one clean line.
    if (name !== written) r.warn(`"name" was not a name of 1 to ${LIMITS.phaseName} characters that no earlier phase has; named it "${insidePlainMarks(name)}".`)
    names.push(name)
    const said = r.peek('about')
    const about = typeof said === 'string' ? aboutRead(said).slice(0, LIMITS.phaseAbout) : undefined
    if (said !== undefined && about !== said) r.warn(typeof said === 'string' ? `"about" was cleaned and kept to ${LIMITS.phaseAbout} characters.` : '"about" was no text; ignored.')
    const changes = r.peek('changes')
    r.finish()
    return { phase: phaseWith(id, name, about, undefined), changes }
  })
}

/**
 * Reads the two fields of a shape or a connector as written: an id, or nothing. Whether the id names a phase is
 * `cleanPhases`' to say, when the phases and every diagram are read.
 */
export function readItemPhases(r: Pick<FieldReader, 'peek' | 'warn'>, item: Phased): void {
  for (const key of ['phase', 'until'] as const) {
    const written = r.peek(key)
    if (typeof written === 'string') item[key] = written
    else if (written !== undefined) r.warn(`"${key}" was not the id of a phase; ignored.`)
  }
}

/**
 * The two fields as a copied shape or connector says them on the clipboard. What is no id is passed over with no
 * word, as the clipboard's reader passes over all it cannot read; a phase the drawing it lands in has not goes
 * when the copy is placed (`copyMarks`).
 */
export function readCopiedMarks(copied: Readonly<Raw>, item: Phased): void {
  readItemPhases({ peek: (key) => copied[key], warn: () => undefined }, item)
}

/** The outlines that no shape changes into from a phase on: a picture is made from a file, and a zone is one shape in every phase. */
const NEVER_LATER: readonly ShapeKind[] = ['art', 'image', 'zone']

/** True for what a shape can be from a later phase on: an outline but those three, and a ready-made shape that is not drawn as a zone. */
export function canBeLater(choice: KindChoice): boolean {
  if ('concept' in choice) return conceptById(choice.concept)?.kind !== 'zone'
  return Object.hasOwn(KINDS, choice.kind) && !NEVER_LATER.includes(choice.kind)
}

/** A repair of what a shape says of later phases, said once for the shape: for one, and for several with their count. */
type LaterRepair = readonly [one: string, several: (changes: number) => string]

const LATER_REPAIRS = {
  none: ['it changes from a phase that does not exist; removed that change', (n) => `it changes from phases that do not exist; removed those ${n} changes`],
  early: ['it changes from the phase it starts in or an earlier one; removed that change', (n) => `it changes ${n} times from the phase it starts in or an earlier one; removed those changes`],
  gone: ['it changes from a phase that it is gone by; removed that change', (n) => `it changes ${n} times from a phase that it is gone by; removed those changes`],
  twice: ['it changes twice from the same phase; kept the first change', (n) => `it changes more than once from the same phase; kept the first change of each phase and removed ${n} others`],
  same: ['it changes into the shape that it already is; removed that change', (n) => `it changes ${n} times into the shape that it already is; removed those changes`],
  place: ['it moves from a phase on to the place where it stands already; removed that move', (n) => `it moves ${n} times from a phase on to the place where it stands already; removed those moves`],
  name: ['it is renamed from a phase on to the name that it has already; removed that name', (n) => `it is renamed ${n} times from a phase on to the name that it has already; removed those names`],
  size: ['it is resized from a phase on to a width, a depth or a height that it has already; removed that value', (n) => `it is resized from a phase on to ${n} widths, depths or heights that it has already; removed those values`],
} as const satisfies Record<string, LaterRepair>

/** A shape's changes of shape, held against its own two fields and the phases that are there. */
interface LaterSorted {
  /** Those from the phase the shape comes in with or an earlier one, in the order of the phases. */
  early: LaterShape[]
  /** Those from a phase after the one the shape comes in with and before the one it is gone from, one for a phase, in the order of the phases. */
  standing: LaterShape[]
  /** Those from a phase that is not there, from a phase the shape is gone by, and what a later entry of a phase says that an earlier one of that phase says already. */
  fell: { none: LaterShape[]; gone: LaterShape[]; twice: LaterShape[] }
}

/**
 * WHERE A CHANGE OF SHAPE STANDS, said once for the reader of a file (`settleLater`) and for a shape in memory
 * (`settleShape`): its phase is there, is after the phase the shape comes in with and before the phase it is
 * gone from. Two entries of one phase are one, key by key (`asOne`): what both say is as the first written says
 * it, and only what a later one loses so has fallen.
 */
export function sortLater(later: readonly LaterShape[], shape: Phased, ranks: ReadonlyMap<ID, number>): LaterSorted {
  const [came, goes] = [comesAt(shape, ranks), goesAt(shape, ranks)]
  const fell: LaterSorted['fell'] = { none: [], gone: [], twice: [] }
  const early: Array<[rank: number, change: LaterShape]> = []
  const standing = new Map<number, LaterShape>()
  for (const change of later) {
    const rank = ranks.get(change.from)
    if (rank === undefined) fell.none.push(change)
    else if (rank <= came) early.push([rank, change])
    else if (rank >= goes) fell.gone.push(change)
    else {
      const first = standing.get(rank)
      const lost = first && lostToFirst(first, change)
      standing.set(rank, first ? asOne(first, change) : change)
      if (lost) fell.twice.push(lost)
    }
  }
  const inOrder = (held: Iterable<[rank: number, change: LaterShape]>): LaterShape[] => [...held].sort(([a], [b]) => a - b).map(([, change]) => change)
  return { early: inOrder(early), standing: inOrder(standing), fell }
}

/** How many of these entries say a change of shape. */
const changesOfShape = (entries: readonly LaterShape[]): number => entries.filter((entry) => choiceOf(entry) !== undefined).length

/** How many of these entries say where the shape stands. */
const placesSaid = (entries: readonly LaterShape[]): number => entries.filter(saysPlace).length

/** How many widths, depths and heights these entries say. */
const measuresSaid = (entries: readonly LaterShape[]): number => entries.reduce((said, entry) => said + Object.keys(entry.size ?? {}).length, 0)

/** What went from a shape's entries and is not in the shape either: so many changes of shape, so many places, and so many widths, depths and heights. */
interface LaterWent {
  changes: number
  places: number
  measures: number
}

/**
 * Of entries in the order of the phases, what of each makes the shape something that it is not already just
 * before: a change of shape into what the shape is goes; what else the entry says is held against the shape as
 * the change of shape that stays makes it by itself (`withSortAlone`, as `laidWhole` lays it), so a place where
 * it stands goes, and so do a name that it then has and a measure of a size that it then has. An entry that is
 * left saying nothing goes whole, and one of which everything stays is the same object. With how many changes of
 * shape went (`same`), how many names (`named`), how many measures of a size (`sized`), and how many values of
 * what else differs (`there`).
 */
export function thatChange(theme: string, shape: NodeItem, entries: readonly LaterShape[]): { kept: LaterShape[]; same: number; there: number; named: number; sized: number } {
  const kept: LaterShape[] = []
  let [sort, drawn]: [Pick<NodeItem, 'concept' | 'was' | 'kind'>, NodeItem] = [shape, shape]
  let [same, there, named, sized] = [0, 0, 0, 0]
  for (const entry of entries) {
    const choice = choiceOf(entry)
    const changes = choice !== undefined && !isAlready(sort, choice) ? choice : undefined
    const made = withSortAlone(theme, drawn, changes)
    const { differs, went } = differing(made, entry)
    const measures = differing(made, { size: entry.size }).went
    const names = differing(made, { label: entry.label }).went
    if (choice !== changes) same++
    there += went - measures - names
    named += names
    sized += measures
    const left = laterEntry(entry.from, changes, differs)
    if (left === undefined) continue
    kept.push(choice === changes && went === 0 ? entry : left)
    if (changes) sort = 'concept' in changes ? { concept: changes.concept, was: changes.was, kind: sort.kind } : { kind: changes.kind }
    drawn = withDiffers(made, differs)
  }
  return { kept, same, there, named, sized }
}

/** Writes the changes of shape that stay: a list that is left empty goes, and a list that says what it said is left as it is. */
function writeLater(shape: NodeItem, kept: LaterShape[]): void {
  if (kept.length === 0) delete shape.later
  else if (kept.length !== shape.later?.length || kept.some((change, at) => change !== shape.later?.[at])) shape.later = kept
}

/**
 * Holds a shape's changes of shape against the phases that are there, once its own two fields stand: a change
 * stays that stands (`sortLater`) and that makes the shape something it is not already just before. What stays
 * is in the order of the phases; a list that is left empty goes. Each kind of repair is said once, with its count.
 */
function settleLater(theme: string, node: NodeItem, ranks: ReadonlyMap<ID, number>, say: (why: string) => void): void {
  if (node.later === undefined) return
  const { early, standing, fell } = sortLater(node.later, node, ranks)
  const { kept, same, there, named, sized } = thatChange(theme, node, standing)
  const counts: Record<keyof typeof LATER_REPAIRS, number> = { none: fell.none.length, gone: fell.gone.length, twice: fell.twice.length, early: early.length, same, place: there, name: named, size: sized }
  for (const [repair, [one, several]] of Object.entries(LATER_REPAIRS) as Array<[keyof typeof LATER_REPAIRS, LaterRepair]>) {
    if (counts[repair] > 0) say(counts[repair] === 1 ? one : several(counts[repair]))
  }
  writeLater(node, kept)
}

/** Makes a shape in place what `as` is: every field of it, and none that `as` has not. */
function takeOn(shape: NodeItem, as: NodeItem): void {
  const [mine, theirs] = [shape as unknown as Raw, as as unknown as Raw]
  for (const key of Object.keys(mine)) if (!Object.hasOwn(theirs, key)) delete mine[key]
  Object.assign(mine, theirs)
}

/**
 * THE ONE SETTLER of a shape in memory, asked whenever its two fields or the list of phases are written. It
 * holds the shape's entries to what a file is held to (`sortLater`, `thatChange`), and where a file's reader
 * drops an entry that comes too early, it lays it: an entry from the phase the shape now comes in with, or from
 * an earlier one, is laid whole into the shape itself, in the order of the phases, each from the one before
 * (`laidWhole`), and what only the kind it was has goes from it (`kindSettled`). So the shape is from its start
 * what was drawn there. An entry from a phase that is not there or
 * that the shape is gone by goes. Answers what went and is not in the shape either: a place that is laid into
 * the shape is not gone, and one where the shape then stands already is.
 */
export function settleShape(theme: string, shape: NodeItem, ranks: ReadonlyMap<ID, number>): LaterWent {
  if (shape.later === undefined) return { changes: 0, places: 0, measures: 0 }
  const { early, standing, fell } = sortLater(shape.later, shape, ranks)
  const made = laidWhole(theme, shape, early)
  if (made !== shape) {
    takeOn(shape, made)
    kindSettled(shape)
  }
  const { kept, same } = thatChange(theme, shape, standing)
  writeLater(shape, kept)
  const gone = [...fell.none, ...fell.gone, ...fell.twice]
  return { changes: changesOfShape(gone) + same, places: placesSaid(gone) + placesSaid(standing) - placesSaid(kept), measures: measuresSaid(gone) + measuresSaid(standing) - measuresSaid(kept) }
}

/** A phase that is removed, the phase that what named it then names, and which of the two stands where a shape changes from both. */
export interface LaterFollows {
  removed: ID
  heir: ID
  removedStands: boolean
}

/**
 * A shape's entries once a removed phase's entry names the heir, as what came in with that phase does. Where
 * both phases hold an entry, the two are one, key by key (`asOne`): what both say is as the one says that stands.
 */
function followed(later: LaterShape[], { removed, heir, removedStands }: LaterFollows): LaterShape[] {
  const moves = later.find((entry) => entry.from === removed)
  if (moves === undefined) return later
  const there = later.find((entry) => entry.from === heir)
  if (there === undefined) return later.map((entry) => (entry.from === removed ? { ...entry, from: heir } : entry))
  const [wins, loses] = removedStands ? [moves, there] : [there, moves]
  const one = { ...asOne(wins, loses), from: heir }
  return later.filter((entry) => entry === wins || entry.from !== loses.from).map((entry) => (entry === wins ? one : entry.from === removed ? { ...entry, from: heir } : entry))
}

/** Every shape of every diagram that changes shape, settled against the phases as the document has them now. */
function settleShapes(doc: ArchDocument, follows: LaterFollows | undefined): void {
  const [theme, ranks] = [shapeThemeOf(doc), ranksOf(phasesOf(doc))]
  for (const content of diagramsById(doc).values()) {
    for (const shape of Object.values(content.nodes)) {
      if (shape.later === undefined) continue
      const later = follows ? followed(shape.later, follows) : shape.later
      if (later !== shape.later) shape.later = later
      settleShape(theme, shape, ranks)
    }
  }
}

/** True for a change that says when it holds: a phase's change holds for the whole run. */
function holdsForAWhile(change: ScenarioChange): boolean {
  return change.from !== undefined || change.until !== undefined
}

/** The changes of one phase as a file has them, each read by the scenario's own reader; none says when it holds. */
function changesRead(id: ID, written: unknown, say: (repair: string) => void, readChange: (where: string, raw: Raw) => ScenarioChange | string): ScenarioChange[] {
  const where = `Phase "${id}"`
  if (written === undefined) return []
  if (!Array.isArray(written)) {
    say(`${where}: "changes" was not a list of changes; ignored.`)
    return []
  }
  if (written.length > LIMITS.phaseChanges) say(`${where}: had ${written.length} changes; kept the first ${LIMITS.phaseChanges}.`)
  const changes: ScenarioChange[] = []
  written.slice(0, LIMITS.phaseChanges).forEach((entry: unknown, index) => {
    const isObject = typeof entry === 'object' && entry !== null && !Array.isArray(entry)
    const built = isObject ? readChange(`${where}, change ${index + 1}`, entry as Raw) : 'it was not an object'
    if (typeof built === 'string') {
      say(`${where}: change ${index + 1} was removed: ${built}.`)
      return
    }
    if (holdsForAWhile(built)) say(`${where}: change ${index + 1} holds for the whole run, as every change of a phase does; dropped its "from" and "until".`)
    const { from: _from, until: _until, ...whole } = built
    changes.push(whole)
  })
  return changes
}

/** The repair of one item's two fields against the phases that are there, or nothing when both stand. */
function marksRepaired(item: Phased, ranks: ReadonlyMap<ID, number>): { phase?: ID; until?: ID; why: string } | null {
  const came = item.phase === undefined ? undefined : ranks.get(item.phase)
  if (item.phase !== undefined && came === undefined) return { until: item.until, why: 'it comes in with a phase that does not exist; removed "phase"' }
  if (came === 0) return { until: item.until, why: 'it comes in with the first phase, which is said by no "phase" at all; removed it' }
  const goes = item.until === undefined ? undefined : ranks.get(item.until)
  if (item.until !== undefined && goes === undefined) return { phase: item.phase, why: 'it is gone from a phase that does not exist; removed "until"' }
  if (goes !== undefined && goes <= (came ?? 0)) return { phase: item.phase, why: 'it would be gone before it comes in; removed "until"' }
  return null
}

function setMarks(item: Phased, phase: ID | undefined, until: ID | undefined): void {
  if (phase === undefined) delete item.phase
  else item.phase = phase
  if (until === undefined) delete item.until
  else item.until = until
}

/** Repairs an item's two fields against the phases that are there, saying why for each repair. */
function settleMarks(item: Phased, ranks: ReadonlyMap<ID, number>, say: (why: string) => void): void {
  // One repair may uncover the next (a `phase` that goes leaves an `until` to be held against the first phase).
  for (let repair = marksRepaired(item, ranks); repair; repair = marksRepaired(item, ranks)) {
    say(repair.why)
    setMarks(item, repair.phase, repair.until)
  }
}

/**
 * What a copy says of phases where it is laid. A copy is a way of adding a thing, so with a phase of this drawing
 * in hand it comes in with that phase, as a thing drawn then does; with none in hand it keeps what its original
 * says. Its two fields are then repaired as a file's are: the first phase is said by no field, a "gone from"
 * that is no longer after the phase it comes in with goes, and so does a phase this drawing has not (a thing
 * pasted from another drawing may name one).
 */
export function copyMarks(doc: Pick<ArchDocument, 'phases'>, item: Phased, inHand: ID | null): void {
  const ranks = ranksOf(phasesOf(doc))
  if (inHand !== null && ranks.has(inHand)) item.phase = inHand
  settleMarks(item, ranks, () => undefined)
}

/**
 * What a copy of a shape is where it is laid: its two fields are a copy's (`copyMarks`), and it is then the
 * shape that is drawn as of the phase it comes in with (`settleShape`). So a copy made with a later phase in
 * hand is what its original is as of that phase and keeps the changes of the phases after it; with the first
 * phase in hand, or none, it keeps what its original says. A change from a phase this drawing has not goes.
 */
export function copyShape(doc: ArchDocument, copy: NodeItem, inHand: ID | null): void {
  copyMarks(doc, copy, inHand)
  settleShape(shapeThemeOf(doc), copy, ranksOf(phasesOf(doc)))
}

/**
 * Of these connectors of the open diagram, those that a copy made now takes along: with a phase of this drawing
 * in hand the ones drawn as of it, so that a person who sees no line between two shapes gets none between their
 * copies; with none in hand every one of them.
 */
export function drawnInHand(doc: ArchDocument, connectors: readonly EdgeItem[], inHand: ID | null): EdgeItem[] {
  if (inHand === null || !ranksOf(phasesOf(doc)).has(inHand)) return [...connectors]
  const drawn = new Set(thereIn(doc, inHand, doc.openDiagramId ?? null).connectors)
  return connectors.filter((connector) => drawn.has(connector.id))
}

/**
 * Settles what a file says of phases once every diagram is read, and writes the phases into the document. Each
 * repair is said: a phase's changes are read by the scenario's own reader and none keeps a "from" or an
 * "until"; on a shape and a connector of any diagram a `phase` or `until` that names no phase goes, a `phase`
 * that names the first goes, an `until` that is not after its `phase` goes; then a shape's changes of shape are
 * held against the phases (`settleLater`).
 */
export function cleanPhases(doc: ArchDocument, written: readonly WrittenPhase[], say: (repair: string) => void, readChange: (where: string, raw: Raw) => ScenarioChange | string): void {
  const phases = written.map(({ phase, changes }) => phaseWith(phase.id, phase.name, phase.about, changesRead(phase.id, changes, say, readChange)))
  if (phases.length > 0) doc.phases = phases
  const ranks = ranksOf(phases)
  const theme = shapeThemeOf(doc)
  for (const [diagram, content] of diagramsById(doc)) {
    const within = diagram === null ? '' : ` in diagram "${diagram}"`
    const each: Array<[noun: string, items: Phased & { id: ID }]> = [
      ...Object.values(content.nodes).map((node): [string, NodeItem] => ['Shape', node]),
      ...Object.values(content.edges).map((edge): [string, EdgeItem] => ['Connector', edge]),
    ]
    for (const [noun, item] of each) settleMarks(item, ranks, (why) => say(`${noun} "${item.id}"${within}: ${why}.`))
    for (const node of Object.values(content.nodes)) settleLater(theme, node, ranks, (why) => say(`Shape "${node.id}"${within}: ${why}.`))
  }
}

/* ------------------------------------------------------------ changing the list */

/** A plan that is refused, in words a person can act on. */
export interface Refused {
  ok: false
  why: string
}

function refused(why: string): Refused {
  return { ok: false, why }
}

/** Where a shape or a connector is. */
interface Place {
  /** The diagram it is in: null for the main one. */
  diagram: ID | null
  kind: 'shape' | 'connector'
  id: ID
}

/** A shape or a connector that a plan looks at. */
type Found = (Place & { kind: 'shape'; item: NodeItem }) | (Place & { kind: 'connector'; item: EdgeItem })

/** The two fields of one shape or connector as a plan will have them (absent: no field). */
export interface MarkWrite extends Place {
  phase?: ID
  until?: ID
}

/** What a plan lays: the list as it will be (empty: the drawing has no phases any more) and every mark that changes. */
export interface PhasePlan {
  phases: Phase[]
  marks: MarkWrite[]
  /** Of a removal: where the changes of shape from the removed phase go. Absent: none follows, and one from a phase that is not there any more goes. */
  follows?: LaterFollows
}

/** A phase to make or to change. */
export interface PhaseInput {
  /** The phase to change, by its id. Without it `name` finds the phase to change, or names a new one. */
  id?: ID
  name?: string
  /** One sentence on what the phase is. Empty: none. */
  about?: string
  /** Where it goes in the order (0: first). Absent: a new phase goes last, a phase that is there stays where it is. */
  index?: number
  /** What is different in the numbers from this phase on, each for the whole run. Empty: none. */
  changes?: ScenarioChange[]
}

/** THE SENTENCE for a phase's change that says when it holds. */
const WHOLE_RUN_ONLY = 'A phase\'s change holds for the whole run: take out "from" and "until".'

/** The list with one input laid: the phase it names changed in the fields it gives, or a new phase made. */
function withInput(doc: Pick<ArchDocument, 'phases'>, phases: readonly Phase[], input: PhaseInput, makeId: () => ID): { phases: Phase[]; id: ID } | string {
  if (input.id !== undefined && !phases.some((phase) => phase.id === input.id)) return noSuchPhase(doc, input.id)
  const name = input.name === undefined ? undefined : nameRead(input.name)
  const at = phases.findIndex((phase) => (input.id !== undefined ? phase.id === input.id : name !== undefined && sameName(phase.name, name)))
  const was = at < 0 ? undefined : phases[at]
  if (name === '' || (!was && name === undefined)) return 'A phase needs a name.'
  if (name !== undefined && name.length > LIMITS.phaseName) return `A phase's name has at most ${LIMITS.phaseName} characters.`
  if (name !== undefined && phases.some((phase) => phase !== was && sameName(phase.name, name))) return `There is a phase ${nameSaid(name)} already: no two phases have the same name.`
  if (!was && phases.length >= LIMITS.phases) return `A drawing has at most ${LIMITS.phases} phases.`
  const about = input.about === undefined ? was?.about : aboutRead(input.about)
  if (about !== undefined && about.length > LIMITS.phaseAbout) return `What a phase is about has at most ${LIMITS.phaseAbout} characters.`
  const changes = input.changes ?? was?.changes
  if (changes && changes.length > LIMITS.phaseChanges) return `A phase has at most ${LIMITS.phaseChanges} changes.`
  if (input.changes?.some(holdsForAWhile)) return WHOLE_RUN_ONLY
  // A name that only found the phase does not rename it: "pilot" finds "Pilot" and leaves its letters as they are.
  const called = was && input.id === undefined ? was.name : (name ?? was?.name ?? '')
  const phase = phaseWith(was?.id ?? makeId(), called, about, changes)
  const rest = phases.filter((other) => other !== was)
  const index = input.index === undefined || !Number.isFinite(input.index) ? (was ? at : rest.length) : Math.max(0, Math.min(rest.length, Math.round(input.index)))
  return { phases: [...rest.slice(0, index), phase, ...rest.slice(index)], id: phase.id }
}

/** Every shape and connector of every diagram, each with where it is: what a plan walks to see which marks change. */
function everyItem(doc: ArchDocument): Found[] {
  const all: Found[] = []
  for (const [diagram, content] of diagramsById(doc)) {
    for (const node of Object.values(content.nodes)) all.push({ diagram, kind: 'shape', id: node.id, item: node })
    for (const edge of Object.values(content.edges)) all.push({ diagram, kind: 'connector', id: edge.id, item: edge })
  }
  return all
}

/** The write that gives an item these two marks, or nothing when it has them. */
function writeOf(at: Found, phase: ID | undefined, until: ID | undefined): MarkWrite[] {
  if (at.item.phase === phase && at.item.until === until) return []
  const write: MarkWrite = { diagram: at.diagram, kind: at.kind, id: at.id }
  if (phase !== undefined) write.phase = phase
  if (until !== undefined) write.until = until
  return [write]
}

export type PhasesPlanned = ({ ok: true; ids: ID[] } & PhasePlan) | Refused

/**
 * MAKE, CHANGE AND MOVE, as one plan for any number of inputs (rule 7): each input changes the phase it names by
 * id or by name, in the fields it gives, or makes a new phase (last unless `index` says where). Refused in words
 * when a name is taken or a limit is passed, and when a thing would then be gone before it comes in. A phase
 * that becomes the first is no longer written on what comes in with it. Nothing is ever deleted. `makeId` gives a
 * new phase its id: whoever hands out ids of its own (an operation: p1, p2 …) passes its maker.
 */
export function planSetPhases(doc: ArchDocument, inputs: readonly PhaseInput[], makeId: () => ID = () => newId('p')): PhasesPlanned {
  let phases: readonly Phase[] = phasesOf(doc)
  const ids: ID[] = []
  for (const input of inputs) {
    const laid = withInput(doc, phases, input, makeId)
    if (typeof laid === 'string') return refused(laid)
    phases = laid.phases
    ids.push(laid.id)
  }
  const ranks = ranksOf(phases)
  const nameOf = (id: ID | undefined): string => phases.find((phase) => phase.id === id)?.name ?? phases[0].name
  const marks: MarkWrite[] = []
  const stuck = { shapes: 0, connectors: 0, comes: '', goes: '', first: false }
  for (const at of everyItem(doc)) {
    const { item } = at
    if (goesAt(item, ranks) > comesAt(item, ranks)) {
      marks.push(...writeOf(at, comesAt(item, ranks) > 0 ? item.phase : undefined, item.until))
      continue
    }
    // Counted with the first thing that is stuck: the things that come in and go with the same two phases.
    if (stuck.shapes + stuck.connectors === 0) Object.assign(stuck, { comes: nameOf(item.phase), goes: nameOf(item.until), first: comesAt(item, ranks) === 0 && ranks.get(item.until ?? '') === 0 })
    if (nameOf(item.phase) !== stuck.comes || nameOf(item.until) !== stuck.goes) continue
    if (at.kind === 'shape') stuck.shapes++
    else stuck.connectors++
  }
  const count = stuck.shapes + stuck.connectors
  if (count === 0) return { ok: true, phases: [...phases], marks, ids }
  const things = thingsSaid(stuck.shapes, stuck.connectors)
  // The two names are compared as they are kept (two that differ by one mark are two phases) and said between marks.
  const [comes, goes] = [nameSaid(stuck.comes), nameSaid(stuck.goes)]
  if (stuck.first) return refused(`${things} ${count === 1 ? 'is' : 'are'} gone from ${goes}: ${goes} cannot be the first phase.`)
  return refused(`${things} ${count === 1 ? 'comes' : 'come'} in with ${comes} and ${count === 1 ? 'is' : 'are'} gone from ${goes}: ${goes} cannot go before ${comes}.`)
}

/** What removing a phase does to the things that named it, in counts of shapes and connectors together, and what it deletes. */
export interface PhaseRemoval {
  /** What came in with the removed phase and now comes in with the phase after it. */
  comeLater: number
  /** What came in with the removed phase and now comes in with the phase before it. */
  comeSooner: number
  /** What was gone from the removed phase and is now gone from the phase after it. */
  leaveLater: number
  /** What was gone from the removed phase and is now gone from the phase before it. */
  leaveSooner: number
  /** Where no way is given: what would be in no phase, or was gone from the removed last phase, and is not gone from any phase any more. */
  noLongerLeave: number
  /** The changes of the removed phase that no phase keeps (the last phase's, where no way is given; those past the limit of the phase that takes them). */
  changesGone: number
  /** The changes of shape that no phase keeps, in every diagram, and the shapes they are of, each once. A shape that the way deletes is not among them. */
  shapeChangesGone: { changes: number; shapes: PhaseNewsItem[] }
  /** The places of a later phase that no phase keeps, counted as the changes of shape are, and the shapes they are of, each once. */
  placesGone: { places: number; shapes: PhaseNewsItem[] }
  /** The shapes of which a width, a depth or a height of a later phase is kept by no phase. */
  sizesGone: PhaseNewsItem[]
  /** The shapes that say a size from the removed phase on and lose none: it counts from the phase that takes the removed phase's changes. */
  sizesFollow: PhaseNewsItem[]
  /** What a way deletes, in every diagram: the shapes and connectors that are then in no phase at all. Where no way is given, nothing. */
  deleted: PhaseNewsList
}

const NO_REMOVAL: Omit<PhaseRemoval, 'deleted' | keyof LaterGone> = { comeLater: 0, comeSooner: 0, leaveLater: 0, leaveSooner: 0, noLongerLeave: 0, changesGone: 0 }

/** Where the changes of a removed phase go: into the phase before it, or into the phase after it. */
export type MergeInto = 'before' | 'after'

export type RemovalPlanned = ({ ok: true } & PhasePlan & PhaseRemoval) | Refused

/** What a removal takes of what shapes say of later phases. */
type LaterGone = Pick<PhaseRemoval, 'shapeChangesGone' | 'placesGone' | 'sizesGone' | 'sizesFollow'>

/**
 * Counts the changes of shape, the places and the sizes that a removal takes, before anything is done: each
 * shape is settled on a copy with the two fields and the phases that the plan gives it, as `layPhases` then
 * settles the shape itself. One counting for both: what two entries that become one lose, and what the settler
 * lets go. A shape that loses no measure and says a size from the removed phase on keeps it from the heir on.
 */
function laterCounted(doc: ArchDocument, rest: readonly Phase[], follows: LaterFollows | undefined): { gone: LaterGone; count: (here: Found, phase: ID | undefined, until: ID | undefined) => void } {
  const [theme, ranks] = [shapeThemeOf(doc), ranksOf(rest)]
  const gone: LaterGone = { shapeChangesGone: { changes: 0, shapes: [] }, placesGone: { places: 0, shapes: [] }, sizesGone: [], sizesFollow: [] }
  const count = (here: Found, phase: ID | undefined, until: ID | undefined): void => {
    if (here.kind !== 'shape' || here.item.later === undefined) return
    const later = follows ? followed(here.item.later, follows) : here.item.later
    const copy: NodeItem = { ...here.item, later }
    setMarks(copy, phase, until)
    const settled = settleShape(theme, copy, ranks)
    const of: PhaseNewsItem = { id: here.id, diagram: here.diagram, name: shapeName(here.item) }
    const changes = changesOfShape(here.item.later) - changesOfShape(later) + settled.changes
    const places = placesSaid(here.item.later) - placesSaid(later) + settled.places
    if (changes > 0) {
      gone.shapeChangesGone.changes += changes
      gone.shapeChangesGone.shapes.push(of)
    }
    if (places > 0) {
      gone.placesGone.places += places
      gone.placesGone.shapes.push(of)
    }
    if (measuresSaid(here.item.later) - measuresSaid(later) + settled.measures > 0) gone.sizesGone.push(of)
    else if (follows && here.item.later.some((entry) => entry.from === follows.removed && entry.size !== undefined)) gone.sizesFollow.push(of)
  }
  return { gone, count }
}

/** One shape or connector among all the diagrams, as a set holds it. */
function placeKey({ diagram, id }: { diagram: ID | null; id: ID }): string {
  return JSON.stringify([diagram, id])
}

/**
 * WHAT A WAY OF REMOVING DELETES. Each phase is the whole drawing at its time, and a way loses the picture of
 * ONE phase (rank `lost`): what is drawn as of that phase and as of no other is then in no phase at all, and
 * goes. "Drawn" is THE RULE's (`readAsOf`): a connector whose two ends were there together in that phase alone
 * goes, whatever it says itself. With it go a thing whose own two marks name that phase alone (they could then
 * say no phase) and every connector at a shape that goes. What was drawn in no phase before is left as it is.
 */
function leftInNoPhase(doc: ArchDocument, lost: number): PhaseNewsList {
  const ranks = ranksOf(phasesOf(doc))
  const readings = phasesOf(doc).map((_, rank) => readAsOf(doc, rank))
  const markedAlone = (item: Phased): boolean => comesAt(item, ranks) >= lost && goesAt(item, ranks) <= lost + 1
  const deleted: PhaseNewsList = { shapes: [], connectors: [] }
  for (const [diagram, content] of diagramsById(doc)) {
    const drawnAlone = (kind: 'shapes' | 'connectors'): Set<ID> => {
      const elsewhere = new Set(readings.flatMap((read, rank) => (rank === lost ? [] : (read.get(diagram)?.[kind] ?? []))))
      return new Set((readings[lost].get(diagram)?.[kind] ?? []).filter((id) => !elsewhere.has(id)))
    }
    const [shapes, connectors] = [drawnAlone('shapes'), drawnAlone('connectors')]
    for (const node of Object.values(content.nodes)) if (markedAlone(node)) shapes.add(node.id)
    for (const id of shapes) deleted.shapes.push({ id, diagram, name: shapeName(content.nodes[id]) })
    for (const edge of Object.values(content.edges)) {
      const goes = connectors.has(edge.id) || markedAlone(edge) || shapes.has(edge.source.nodeId) || shapes.has(edge.target.nodeId)
      if (goes) deleted.connectors.push({ id: edge.id, diagram, name: connectorName(edge, content) })
    }
  }
  return deleted
}

/**
 * REMOVE, MERGED INTO THE PHASE BEFORE OR THE PHASE AFTER (the heir). Each phase is the whole drawing at its
 * time, so every phase that stays is drawn as it was, but for one: merged into the phase BEFORE, that phase
 * becomes what the removed one was. One picture is lost either way: the phase before's own, or, merged into the
 * phase AFTER, the removed phase's. What named the removed phase names the heir (it comes in with it, it is gone
 * from it); the changes go after the phase before's own, or in front of the phase after's; and what was in the
 * lost picture alone is deleted (`leftInNoPhase`). Refused while a shape that would be deleted is the way into
 * the open diagram: a person is inside it.
 */
function mergedInto(doc: ArchDocument, phases: readonly Phase[], at: number, into: MergeInto): RemovalPlanned {
  const before = into === 'before'
  const [removed, heir] = [phases[at], phases[before ? at - 1 : at + 1]]
  const changes = before ? [...(heir.changes ?? []), ...(removed.changes ?? [])] : [...(removed.changes ?? []), ...(heir.changes ?? [])]
  const counts = { ...NO_REMOVAL, changesGone: Math.max(0, changes.length - LIMITS.phaseChanges) }
  // Past the limit the heir's own changes are the ones kept.
  const kept = before ? changes.slice(0, LIMITS.phaseChanges) : changes.slice(counts.changesGone)
  const rest = phases.filter((phase) => phase !== removed).map((phase) => (phase === heir ? phaseWith(heir.id, heir.name, heir.about, kept) : phase))
  const deleted = leftInNoPhase(doc, before ? at - 1 : at)
  const wayIn = new Set((doc.trail ?? []).map((frame) => placeKey({ diagram: frame.diagramId, id: frame.viaNodeId })))
  const open = deleted.shapes.find((shape) => wayIn.has(placeKey(shape)))
  if (open) return refused(`${nameInMarksWhole(open.name)} is in no other phase and would be deleted, and its diagram is open. Go back out of it first.`)
  const goes = { shape: new Set(deleted.shapes.map(placeKey)), connector: new Set(deleted.connectors.map(placeKey)) }
  const marks: MarkWrite[] = []
  const follows: LaterFollows = { removed: removed.id, heir: heir.id, removedStands: before }
  const later = laterCounted(doc, rest, follows)
  for (const here of everyItem(doc)) {
    if (goes[here.kind].has(placeKey(here))) continue
    const { phase, until } = here.item
    if (phase === removed.id) counts[before ? 'comeSooner' : 'comeLater']++
    if (until === removed.id) counts[before ? 'leaveSooner' : 'leaveLater']++
    const comes = phase === removed.id ? heir.id : phase
    // The first phase is never written.
    const [comesWith, goneFrom] = [comes === rest[0].id ? undefined : comes, until === removed.id ? heir.id : until]
    marks.push(...writeOf(here, comesWith, goneFrom))
    later.count(here, comesWith, goneFrom)
  }
  return { ok: true, phases: rest, marks, follows, ...counts, ...later.gone, deleted }
}

/**
 * REMOVE (rule 7). `into` says where the phase's changes are merged, the phase before or the phase after
 * (`mergedInto`): every phase that stays is then drawn as it was, and what is left in no phase is deleted.
 * WHERE NO WAY IS GIVEN, and where the way names a phase that is not there, nothing is ever deleted: what came
 * in with the phase comes in with the one after it, what was gone from it is gone from the one after it, and
 * its changes go in front of that phase's; of the LAST phase: what came in with it comes in with the one
 * before, what was gone from it stays, its changes go; and a thing that would then be in no phase is not gone
 * from any phase any more. Removing the only phase takes every mark with it. The counts, and what will be
 * deleted, are answered before anything is done.
 */
export function planRemovePhase(doc: ArchDocument, id: ID, into?: MergeInto): RemovalPlanned {
  const phases = phasesOf(doc)
  const at = phases.findIndex((phase) => phase.id === id)
  if (at < 0) return refused(noSuchPhase(doc, id))
  if (into !== undefined && phases[at + (into === 'before' ? -1 : 1)]) return mergedInto(doc, phases, at, into)
  const removed = phases[at]
  const last = at === phases.length - 1
  const heir = last ? phases[at - 1] : phases[at + 1]
  const rest = phases.filter((phase) => phase !== removed)
  const counts = { ...NO_REMOVAL, changesGone: removed.changes?.length ?? 0 }
  if (heir && !last) {
    const all = [...(removed.changes ?? []), ...(heir.changes ?? [])]
    counts.changesGone = Math.max(0, all.length - LIMITS.phaseChanges)
    rest[at] = phaseWith(heir.id, heir.name, heir.about, all.slice(counts.changesGone))
  }
  const ranks = ranksOf(rest)
  const marks: MarkWrite[] = []
  // A change of shape goes where what came in with the phase goes; that of the last phase goes, as its changed numbers do.
  const follows: LaterFollows | undefined = heir && !last ? { removed: id, heir: heir.id, removedStands: false } : undefined
  const later = laterCounted(doc, rest, follows)
  for (const here of everyItem(doc)) {
    let { phase, until } = here.item
    if (phase === id) {
      phase = heir?.id
      if (heir) counts[last ? 'comeSooner' : 'comeLater']++
    }
    if (until === id) {
      until = last ? undefined : heir?.id
      if (heir) counts[last ? 'noLongerLeave' : 'leaveLater']++
    }
    // The first phase is never written, and a thing is gone from a phase after the one it comes in with.
    if (phase !== undefined && (ranks.get(phase) ?? 0) === 0) phase = undefined
    const goes = until === undefined ? undefined : ranks.get(until)
    if (until !== undefined && (goes === undefined || goes <= comesAt({ phase }, ranks))) {
      until = undefined
      if (goes !== undefined) counts.noLongerLeave++
    }
    marks.push(...writeOf(here, phase, until))
    later.count(here, phase, until)
  }
  return { ok: true, phases: rest, marks, ...(follows ? { follows } : {}), ...counts, ...later.gone, deleted: { shapes: [], connectors: [] } }
}

export type MarksPlanned = ({ ok: true; changed: number } & PhasePlan) | Refused

/** Who asks for marks in a diagram that it names itself, with its own names for the two marks (an operation: its two fields). */
export interface MarksAsked {
  /** The diagram the shapes and connectors are in: null for the main one. */
  diagram: ID | null
  /** How a refusal names the phase a thing comes in with and the phase it is gone from. */
  says: { comes: string; goes: string }
}

/** The names of the two marks on the page. */
const ON_THE_PAGE: MarksAsked['says'] = { comes: '“Comes in with”', goes: '“Gone from”' }

/**
 * Gives shapes and connectors of the OPEN diagram a phase to come in with (`phase`; null and the first phase:
 * from the first) and one to be gone from (`until`; null: they stay); a field that is not given stays as it is.
 * Refused, with nothing changed, when a word is no phase's id and when a thing would be gone from a phase that
 * is not after the one it comes in with. With `asked` the shapes and connectors are those of the diagram it
 * names, and the refusal names the two marks in its words.
 */
export function planSetPhaseOf(doc: ArchDocument, items: { nodes: readonly ID[]; edges: readonly ID[] }, set: { phase?: ID | null; until?: ID | null }, asked?: MarksAsked): MarksPlanned {
  const phases = phasesOf(doc)
  const ranks = ranksOf(phases)
  for (const word of [set.phase, set.until]) if (typeof word === 'string' && !ranks.has(word)) return refused(noSuchPhase(doc, word))
  const diagram = asked ? asked.diagram : (doc.openDiagramId ?? null)
  const content: Content = (asked ? diagramsById(doc).get(diagram) : doc) ?? { nodes: {}, edges: {} }
  const chosen: Found[] = [
    ...items.nodes.filter((id) => Object.hasOwn(content.nodes, id)).map((id) => ({ diagram, kind: 'shape' as const, id, item: content.nodes[id] })),
    ...items.edges.filter((id) => Object.hasOwn(content.edges, id)).map((id) => ({ diagram, kind: 'connector' as const, id, item: content.edges[id] })),
  ]
  const marks: MarkWrite[] = []
  const stuck = { shapes: 0, connectors: 0, comes: '', goes: '' }
  for (const at of chosen) {
    const asked = set.phase === undefined ? at.item.phase : (set.phase ?? undefined)
    const phase = asked !== undefined && (ranks.get(asked) ?? 0) > 0 ? asked : undefined
    const until = set.until === undefined ? at.item.until : (set.until ?? undefined)
    if (goesAt({ until }, ranks) > comesAt({ phase }, ranks)) {
      marks.push(...writeOf(at, phase, until))
      continue
    }
    if (stuck.shapes + stuck.connectors === 0) Object.assign(stuck, { comes: phases[comesAt({ phase }, ranks)].name, goes: phases[goesAt({ until }, ranks)].name })
    if (at.kind === 'shape') stuck.shapes++
    else stuck.connectors++
  }
  const count = stuck.shapes + stuck.connectors
  if (count === 0) return { ok: true, phases: [...phases], marks, changed: marks.length }
  const says = asked?.says ?? ON_THE_PAGE
  return refused(
    `Nothing changed: ${thingsSaid(stuck.shapes, stuck.connectors)} ${count === 1 ? 'comes' : 'come'} in with ${nameSaid(stuck.comes)} and cannot be gone from ${nameSaid(stuck.goes)}. ${says.goes} takes a later phase than ${says.comes}.`,
  )
}

/**
 * Lays a plan into a document that may be written in (the store's draft, an operation's): the list (none: no
 * field) and each mark that changes, in whichever diagram it is; then every shape that changes shape is settled
 * against them (`settleShape`), so that it is drawn in every phase it is still in as it was. The one writer of
 * `phases` and of the two fields after a file is read.
 */
export function layPhases(draft: ArchDocument, plan: PhasePlan): void {
  if (JSON.stringify(phasesOf(draft)) !== JSON.stringify(plan.phases)) {
    if (plan.phases.length > 0) draft.phases = plan.phases
    else delete draft.phases
  }
  const diagrams = diagramsById(draft)
  for (const mark of plan.marks) {
    const content = diagrams.get(mark.diagram)
    const items: Record<ID, Phased> | undefined = mark.kind === 'shape' ? content?.nodes : content?.edges
    if (items && Object.hasOwn(items, mark.id)) setMarks(items[mark.id], mark.phase, mark.until)
  }
  settleShapes(draft, plan.follows)
}

/**
 * Lays a removal: the plan's list and marks (`layPhases`), and what the plan deletes goes out of its diagram
 * with what the scenarios said of it, as a deletion by hand takes it.
 */
export function layRemoval(draft: ArchDocument, plan: PhasePlan & Pick<PhaseRemoval, 'deleted'>): void {
  layPhases(draft, plan)
  for (const [diagram, content] of diagramsById(draft)) {
    const here = <Item extends { diagram: ID | null; id: ID }>(items: readonly Item[]): Set<ID> => new Set(items.filter((item) => item.diagram === diagram).map((item) => item.id))
    const gone = { nodes: here(plan.deleted.shapes), edges: here(plan.deleted.connectors) }
    if (gone.nodes.size + gone.edges.size === 0) continue
    for (const id of gone.nodes) delete content.nodes[id]
    for (const id of gone.edges) delete content.edges[id]
    if (draft.factory) draft.factory = withoutRefs(draft.factory, { ...gone, diagram })
  }
}
