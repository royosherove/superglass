import { isAlready } from '../model/become'
import { contentOf } from '../model/diagrams'
import { isStickyNote } from '../model/noteDoc'
import { editFromPhase } from '../model/phaseEdit'
import { anotherSort, canBeLater, drawnBefore, phasesOf, shapeAsOf, thereIn } from '../model/phases'
import { choiceOf, isZone, laterLetsIn, laterWritten } from '../model/shapeDiffers'
import { shapesBecome } from '../model/shapesBecome'
import { shapesSettled } from '../model/shapesSettled'
import type { ArchDocument, DiagramContent, DiagramFrame, ID, KindChoice, LaterShape, NodeItem, Phase, Size3, Vec2 } from '../model/types'
import { kindsSettled, phaseGaveNoMore } from '../model/wentWithKind'
import { lettersWork } from './batchKindsTell'
import { show } from './fields'
import type { Fields } from './fields'
import { named, phaseOfField } from './phases'
import type { PhaseDoor } from './phases'
import { standOnBase } from './sentParts'

/**
 * AN EDIT OF A SHAPE THAT COUNTS FROM A LATER PHASE ON: "fromPhase" of the operation "updateShape". The name,
 * the place, the size and the kind that such an operation sends are written by the one writer of an edit made
 * with a later phase in hand (`editFromPhase` of src/model/phaseEdit.ts), which the edit of a person goes
 * through: every earlier phase draws the shape as before. This file reads the word, says which fields go with
 * it and which shapes cannot take them, hands the writer a document of its own, holds what it answers against
 * what was asked, and says in words what counts from which phase on.
 */

/** The word itself. */
const FROM_PHASE = 'fromPhase'

/** What counts from a phase on, by the fields of the operation. */
const TAKEN = ['label', 'position', 'size', 'concept', 'kind'] as const

/** The fields that say which shapes are meant. */
const WHICH = ['op', 'diagram', 'shape', 'shapes', FROM_PHASE] as const

/** Every other field of the operation: each counts in every phase and is refused beside the word. A field that is in no list here is refused as an unknown one. */
const OF_EVERY_PHASE = [
  ...['labelAs', 'addPictures', 'artSvg', 'parts', 'style', 'lift', 'rotation', 'flow', 'factory', 'mark', 'locked', 'state', 'accountId', 'linkedDiagram'],
  ...['startPoint', 'endPoint', 'explanation', 'layer', 'in', 'phase', 'until'],
]

/** The phase that an operation counts from, and whether it is the first one: its edit is then of every phase. */
export interface CountsFrom {
  phase: Phase
  first: boolean
}

/** Words in a row, as a sentence lists them. */
const inWords = (words: readonly string[]): string => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`)

const fieldsSaid = (fields: readonly string[]): string => inWords(fields.map((field) => `"${field}"`))

/** How the operation is sent that says these fields for every phase. */
const sendApart = (fields: readonly string[]): string => `send ${fieldsSaid(fields)} in an operation without "${FROM_PHASE}"`

/**
 * Reads "fromPhase" with the fields that are sent beside it; undefined where the operation does not say it (null
 * says nothing). A field that counts in every phase is refused by its name, and so is one whose null takes
 * something off (`nullTakesOff`, by the names of the operation's fields).
 */
export function readFromPhase(f: Fields, door: PhaseDoor, nullTakesOff: readonly string[]): CountsFrom | undefined {
  // The fields that name the shapes are known first: the refusal of an unknown field lists the fields in the order they are read.
  for (const field of ['shapes', 'shape']) f.peek(field)
  const word = f.text(FROM_PHASE, { empty: false })
  if (word === undefined) return undefined
  const sent = f.source()
  const says = (field: string): boolean => Object.hasOwn(sent, field) && sent[field] !== undefined && sent[field] !== null
  const takesOff = (field: string): boolean => Object.hasOwn(sent, field) && sent[field] === null && (field === 'explanation' || nullTakesOff.includes(field))
  const phase = phaseOfField(door, FROM_PHASE, word)
  const refused = OF_EVERY_PHASE.filter((field) => says(field) || takesOff(field))
  if (refused.length > 0) door.fail(`${fieldsSaid(refused)} ${refused.length === 1 ? 'counts' : 'count'} in every phase: ${sendApart(refused)}.`)
  const cleared = TAKEN.filter(takesOff)
  if (cleared.length > 0) door.fail(`null for ${fieldsSaid(cleared)} counts in every phase: ${sendApart(cleared)}.`)
  if (!TAKEN.some(says)) door.fail(`"${FROM_PHASE}" says from which phase on a change counts: send with it "label", "position", "size", and "concept" or "kind".`)
  // Known by their names from here on, so that a word that is no field of the operation is refused as one.
  for (const field of [...WHICH, ...TAKEN, ...OF_EVERY_PHASE]) f.peek(field)
  f.finish()
  return { phase, first: phasesOf(door.doc)[0] === phase }
}

/** What an operation that counts from the first phase says after its answer. */
export const firstPhaseSaid = (phase: Phase): string => `${named(phase)} is the first phase, so this counts in every phase.`

/** What the operation sent, each read and bounded by the reader that the operation has for it. */
export interface SentFromPhase extends Partial<Vec2> {
  label?: string
  size?: Partial<Size3>
  concept?: ID
  kind?: NodeItem['kind']
}

/** What this file is handed by the one that carries operations out: it imports nothing of it. */
export interface ShapeDoor extends PhaseDoor {
  /** A shape as a sentence names it. */
  nameShape: (shape: NodeItem) => string
  /** A label that is sent, as this shape keeps it: refused where it is too long. */
  labelKept: (shape: NodeItem, label: string) => string
  /** Refuses a change of kind whose sign makes the label of the shape too long. `was`: the shape before the change. */
  signFits: (shape: NodeItem, was: NodeItem) => void
  /** Refuses a change that would take the pictures of a sticky note away. */
  keepPictures: (shape: NodeItem) => void
  /** Takes off what only the old kind of a shape has, and says so. */
  kindWent: (shape: NodeItem) => void
  /** Says that the shape's own picture, or its parts, went with its change of kind (`was`: the shape before it). */
  ownBodyWent: (shape: NodeItem, was: NodeItem) => void
  /** Says of a shape whose words are wider than it is. */
  sayColumns: (shape: NodeItem) => void
  /** Those of these shapes of the diagram that are bars of a Sankey. */
  barsAmong: (shapes: readonly NodeItem[]) => ReadonlySet<ID>
  /** Tells the batch so much work, and refuses the operation where the batch may do no more. */
  tellWork: (units: number) => void
}

/** The diagram that the operation works on. */
interface At {
  content: DiagramContent
  diagramId: ID | null
}

/** What was done: the sentence of the answer, and the shapes as the phase draws them now. */
export interface EditedFromPhase {
  say: string
  drawn: NodeItem[]
}

const sameValue = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b)

/** Whether two shapes say the same in every field, but for the one left out. Field by field, so that a picture of a shape is held as it is and not written out. */
function sameShape(a: NodeItem, b: NodeItem, leftOut?: keyof NodeItem): boolean {
  const fields = new Set([...Object.keys(a), ...Object.keys(b)] as Array<keyof NodeItem>)
  return [...fields].every((field) => field === leftOut || sameValue(a[field], b[field]))
}

/**
 * A shape that the operation names counts as so many units of the work that a batch may do: it is copied, changed,
 * settled and held against what was asked. A change of kind counts twice: the shape becomes the other kind as well.
 */
export const NAMED_SHAPE_WORK = 800

/** So many letters of the name of such a shape are one unit. */
export const NAME_LETTERS_A_UNIT = 25

/** So many letters of a picture are one unit more where the shape becomes another kind, now or by what it says of a phase: what it started as is read from the picture. */
export const PICTURE_LETTERS_A_UNIT = 20

/** The units of the pictures of these shapes that the edit reads. */
const picturesRead = (shapes: readonly NodeItem[], turns: boolean): number =>
  shapes.reduce((all, { artSvg, later }) => all + (artSvg !== undefined && (turns || (Array.isArray(later) && later.some(choiceOf))) ? Math.ceil(artSvg.length / PICTURE_LETTERS_A_UNIT) : 0), 0)

/** A copy that shares nothing with what it was made from but its texts, so that the picture of a shape is not written out again. */
function copyOf<Value>(value: Value): Value {
  if (typeof value !== 'object' || value === null) return value
  if (Array.isArray(value)) return value.map(copyOf) as Value
  return Object.fromEntries(Object.entries(value).map(([key, held]) => [key, copyOf(held as unknown)])) as Value
}

/**
 * The document that the writer is handed: this diagram open with the shapes that are named and no other, over the
 * main one where it is a diagram inside. The writer reads every shape that it is handed as of the phase, and what
 * is not named stays as it is. Each is a copy: a batch changes its shapes in place, the edit writes in them, and
 * what a shape is as of a phase is remembered by the object. No connector is handed on: none is changed here, and
 * which shapes are there asks for none.
 */
function openedApart(doc: ArchDocument, { content, diagramId }: At, ids: readonly ID[]): ArchDocument {
  const nodes = Object.fromEntries(ids.map((id) => [id, copyOf(asAFileHolds(content.nodes[id]))]))
  const diagrams = doc.diagrams && Object.fromEntries(Object.entries(doc.diagrams).map(([id, inside]) => [id, { ...inside, edges: {} }]))
  const through = Object.values(doc.nodes).find((shape) => shape.explodesTo === diagramId)
  const main: DiagramFrame = { ...contentOf(doc), edges: {}, diagramId: null, viaNodeId: through?.id ?? '' }
  return { ...doc, ...contentOf(content), nodes, edges: {}, diagrams, openDiagramId: diagramId, trail: diagramId === null ? [] : [main] }
}

/** A copy of a shape that says of later phases only what a file can hold there, whatever memory does. */
function asAFileHolds(shape: NodeItem): NodeItem {
  if (shape.later === undefined) return shape
  const later: unknown = shape.later
  const held = Array.isArray(later) ? later.filter((entry) => laterWritten(entry) !== undefined) : []
  const { later: _later, ...rest } = shape
  return held.length === 0 ? rest : { ...shape, later: held }
}

/** How many shapes the diagrams of a document hold between them. */
const shapesInAll = (doc: ArchDocument): number => [doc, ...Object.values(doc.diagrams ?? {})].reduce((all, { nodes }) => all + Object.keys(nodes).length, 0)

/**
 * Makes the edit from this phase on, and lays it on the shapes of the diagram. The first of the shapes that
 * cannot take it is named and the whole operation is refused, with nothing changed. `phase` is not the first.
 */
export function editShapesFromPhase(door: ShapeDoor, at: At, shapes: readonly NodeItem[], phase: Phase, sent: SentFromPhase): EditedFromPhase {
  const ids = shapes.map((shape) => shape.id)
  const phases = phasesOf(door.doc)
  const choice: KindChoice | undefined = sent.concept !== undefined ? { concept: sent.concept } : sent.kind !== undefined ? { kind: sent.kind } : undefined
  // Which shapes are there is read once for this phase, and for each one before it here and by the writer.
  door.tellWork((2 * phases.indexOf(phase) + 3) * shapesInAll(door.doc) + (choice ? 2 : 1) * NAMED_SHAPE_WORK * ids.length + lettersWork(shapes, NAME_LETTERS_A_UNIT) + picturesRead(shapes, choice !== undefined))
  const file = openedApart(door.doc, at, ids)
  const drawnBy = (doc: ArchDocument, id: ID): NodeItem => shapeAsOf(doc, doc.nodes[id], phase.id)
  const was = new Map(ids.map((id) => [id, drawnBy(file, id)]))
  const stood = new Map(ids.map((id) => [id, copyOf(file.nodes[id])]))
  refuseFirst(door, file, at, shapes, phase, sent, was, choice)

  const asked = new Map<ID, NodeItem>()
  const phaseBefore = phases[phases.indexOf(phase) - 1].id
  const edit = (drawn: ArchDocument): ArchDocument => {
    const nodes = { ...drawn.nodes }
    const draft = { ...drawn, nodes }
    for (const id of ids) nodes[id] = copyOf(drawn.nodes[id])
    if (choice) shapesBecome(file, phase.id, ids, choice)(draft)
    for (const id of ids) {
      const node = nodes[id]
      if (choice && sent.label === undefined) {
        // A shape that this phase itself makes another kind starts from what the phase before draws (`shapesBecome`).
        const before = shapeAsOf(file, file.nodes[id], phaseBefore)
        door.signFits(node, anotherSort(before, drawn.nodes[id]) ? before : drawn.nodes[id])
      }
      if (sent.size) {
        Object.assign(node.size, sent.size)
        standOnBase(node)
      }
      if (sent.label !== undefined) node.label = door.labelKept(node, sent.label)
      if (sent.x !== undefined) node.position.x = sent.x
      if (sent.z !== undefined) node.position.z = sent.z
      asked.set(id, node)
      if (sameShape(node, drawn.nodes[id])) nodes[id] = drawn.nodes[id]
    }
    return ids.some((id) => nodes[id] !== drawn.nodes[id]) ? draft : drawn
  }

  const earlier = new Set(drawnBefore(file, phase.id).flatMap((there) => there.shapes))
  const written = editFromPhase(file, phase.id, edit).doc
  const changed = ids.filter((id) => !sameShape(written.nodes[id], stood.get(id)!))

  if (choice) for (const id of changed) door.keepPictures(written.nodes[id])
  shapesSettled(changed)(written)
  if (choice) {
    const turned = changed.filter((id) => anotherSort(stood.get(id)!, written.nodes[id]))
    for (const id of turned) {
      const [before, after] = [stood.get(id)!, written.nodes[id]]
      if (sent.concept !== undefined) door.ownBodyWent(after, before)
      door.kindWent(after)
    }
    kindsSettled(turned)(written)
  }

  // THE NET: of a shape that an earlier phase draws nothing is written but what it says of later phases, and this phase draws what was asked.
  const now = new Map(ids.map((id) => [id, drawnBy(written, id)]))
  for (const id of ids) {
    const [before, after, drawn, wanted] = [stood.get(id)!, written.nodes[id], now.get(id)!, asked.get(id)!]
    const ofEveryPhase = earlier.has(id) && !sameShape(before, after, 'later')
    const drawnSo = !anotherSort(drawn, wanted) && drawn.label === wanted.label && sameValue(asKept(drawn), asKept(wanted))
    const renamed = laterNameWithNoRoom(phases.slice(phases.indexOf(phase) + 1), before, after)
    if (renamed) {
      door.fail(`${door.nameShape(before)} has another name from ${named(renamed)} on, and ${oneNameSaid(after)} in every phase: ${sendApart(fieldsSent(sent))}. ${before.concept === undefined ? 'It is then a sticky note all the same, and the later name goes' : 'It then has that outline and keeps its concept and its names'}.`)
    }
    if (ofEveryPhase || !drawnSo) {
      // A shape that bears the concept already with another outline is what no entry says: it is made that sort for every phase first.
      const way = choice ? `${sendApart(Object.keys(choice))}, and then this one again` : sendApart(fieldsSent(sent))
      door.fail(`${door.nameShape(before)} cannot be kept so from ${named(phase)} on, and nothing was changed: ${way}.`)
    }
  }

  const drawn = ids.map((id) => now.get(id)!)
  const otherSize = otherSizeSaid(door, phase, sent, drawn)
  if (changed.length === 0) return { say: otherSize ? `${otherSize} Nothing was to change.` : `${named(phase)} draws ${manySaid(door, drawn)} so already: nothing was to change.`, drawn }

  const say = [saidOf(door, file, phase, sent, changed, { was, now, earlier, stood, written }), otherSize].filter(Boolean).join(' ')
  for (const id of changed) layOn(at.content.nodes[id], written.nodes[id])
  if (sent.label !== undefined || sent.size !== undefined || choice) for (const id of changed) door.sayColumns(now.get(id)!)
  return { say, drawn }
}

/** The place and the size of a shape, by their numbers in one order. */
const asKept = ({ position, size }: NodeItem): number[] => [position.x, position.z, size.width, size.depth, size.height]

/** Whether the operation sent this field with something in it. */
const sentField = (sent: SentFromPhase, field: (typeof TAKEN)[number]): boolean => (field === 'position' ? sent.x !== undefined || sent.z !== undefined : sent[field] !== undefined)

/** The fields of what counts from a phase on that the operation sent with something in them. */
const fieldsSent = (sent: SentFromPhase): string[] => TAKEN.filter((field) => sentField(sent, field))

/** Makes a shape of the drawing in place what the writer left of it: every field in its order, and none beside them. */
function layOn(shape: NodeItem, written: NodeItem): void {
  const own = shape as unknown as Record<string, unknown>
  for (const key of Object.keys(own)) delete own[key]
  Object.assign(own, written)
}

/* ------------------------------------------------------------- what is refused */

/** What a shape that no phase can name has one of: said of a sticky note and of a zone. */
const oneNameSaid = (shape: NodeItem): string => (isStickyNote(shape) ? 'a sticky note has one text' : 'a zone has one name')

/** The first of these later phases that gives the shape a name of its own, where the shape as it is written lets no phase name it. */
function laterNameWithNoRoom(laterPhases: readonly Phase[], before: NodeItem, after: NodeItem): Phase | undefined {
  if (laterLetsIn(after).includes('label') || !laterLetsIn(before).includes('label')) return undefined
  return laterPhases.find(({ id }) => before.later?.some((entry) => entry.from === id && entry.label !== undefined))
}

/** Refuses the operation at the first of its shapes that cannot take what is sent. What the phase draws so already is refused of none. */
function refuseFirst(door: ShapeDoor, file: ArchDocument, { content, diagramId }: At, shapes: readonly NodeItem[], phase: Phase, sent: SentFromPhase, was: ReadonlyMap<ID, NodeItem>, choice: KindChoice | undefined): void {
  if (sent.concept !== undefined && sent.kind !== undefined) door.fail(`"concept" and "kind" each say what the shape becomes: with "${FROM_PHASE}" send one of the two.`)
  const there = new Set(thereIn(file, phase.id, diagramId).shapes)
  const moves = (drawn: NodeItem): boolean => (sent.x ?? drawn.position.x) !== drawn.position.x || (sent.z ?? drawn.position.z) !== drawn.position.z
  const sizes = (drawn: NodeItem): boolean => !sameValue({ ...drawn.size, ...sent.size }, drawn.size)
  const placed = shapes.filter((shape) => moves(was.get(shape.id)!) || sizes(was.get(shape.id)!))
  const bars = placed.length === 0 ? new Set<ID>() : door.barsAmong(placed)
  for (const shape of shapes) {
    const [own, drawn, name] = [content.nodes[shape.id], was.get(shape.id)!, door.nameShape(shape)]
    if (!there.has(shape.id)) door.fail(notDrawnSays(door, own, phase, name))
    if (sent.label !== undefined && !laterLetsIn(own).includes('label') && door.labelKept(drawn, sent.label) !== drawn.label) {
      door.fail(`${oneNameSaid(own)} in every phase, and ${name} is one: ${sendApart(['label'])}.`)
    }
    if (choice && !isAlready(drawn, choice)) {
      const field = 'concept' in choice ? 'concept' : 'kind'
      if (isZone(own)) door.fail(`a zone is a zone in every phase, and ${name} is one: ${sendApart([field])}.`)
    }
    // Artwork that bears the concept of a zone is that concept already, and becomes the zone all the same.
    if (choice && !canBeLater(choice) && (!isAlready(drawn, choice) || ('concept' in choice && !isZone(drawn)))) {
      const field = 'concept' in choice ? 'concept' : 'kind'
      door.fail(`no shape becomes a zone or a picture from a later phase on, and "${field}" ${show(sent[field])} would make ${name} one: ${sendApart([field])}.`)
    }
    if (bars.has(shape.id)) {
      const fields = [...(moves(drawn) ? ['position'] : []), ...(sizes(drawn) ? ['size'] : [])]
      door.fail(`${name} is a bar of a Sankey, which has one place and one size in every phase: ${sendApart(fields)}.`)
    }
  }
}

/** Why a phase does not draw a shape, and what to name instead. */
function notDrawnSays(door: ShapeDoor, shape: NodeItem, phase: Phase, name: string): string {
  const phases = phasesOf(door.doc)
  const [here, comes, goes] = [phase.id, shape.phase, shape.until].map((id) => phases.findIndex((one) => one.id === id))
  const why = comes > here ? `it comes in with ${named(phases[comes])}` : goes >= 0 && goes <= here ? `it is gone from ${named(phases[goes])} on` : 'the diagram that it stands in is not there'
  return `${named(phase)} does not draw ${name}: ${why}. Name a phase in "${FROM_PHASE}" that draws it.`
}

/* ------------------------------------------------------------- what is said */

/** The shapes of an operation in a sentence: the one by its name, several by their count. */
const manySaid = (door: ShapeDoor, shapes: readonly NodeItem[]): string => (shapes.length === 1 ? door.nameShape(shapes[0]) : `these ${shapes.length} shapes`)

/** What is said behind a sentence of one shape where it is so of others. */
const moreSaid = (others: number): string => (others === 0 ? '' : ` So it is for ${others} more ${others === 1 ? 'shape' : 'shapes'}.`)

/** The size of a shape in a sentence. */
function measuresSaid({ size }: NodeItem): string {
  const [width, depth, height] = [size.width, size.depth, size.height].map((n) => Math.round(n * 10) / 10)
  return `${width} wide, ${depth} deep and ${height} high`
}

/** From which phase on something is so, where `phases` begins with that phase: to the last phase, or to the one before the first of which it is not so. */
function asLongAs(phases: readonly Phase[], isSo: (phase: Phase) => boolean): string {
  const ends = phases.findIndex((phase) => !isSo(phase))
  if (ends < 0) return `from ${named(phases[0])} on`
  return ends === 1 ? `in ${named(phases[0])}` : `from ${named(phases[0])} to ${named(phases[ends - 1])}`
}

/** What is said of a figure of parts that has another size than the one that was sent, since it keeps its proportions. Undefined where every shape has what was sent. */
function otherSizeSaid(door: ShapeDoor, phase: Phase, { size = {} }: SentFromPhase, drawn: readonly NodeItem[]): string | undefined {
  const measures = Object.keys(size) as Array<keyof Size3>
  const [first, ...others] = drawn.filter((shape) => measures.some((measure) => shape.size[measure] !== size[measure]))
  if (first === undefined) return undefined
  return `${door.nameShape(first)} keeps its proportions: it is ${measuresSaid(first)} from ${named(phase)} on, not the size that was sent.${moreSaid(others.length)}`
}

/** One thing that counts from a phase on: how a sentence says it, whether two shapes differ in it, and whether an entry of `later` says it. */
interface Thing {
  word: string
  sent: (sent: SentFromPhase) => boolean
  differs: (a: NodeItem, b: NodeItem) => boolean
  saidBy: (entry: LaterShape) => boolean
}

const THINGS: readonly Thing[] = [
  { word: 'kind', sent: (sent) => sent.concept !== undefined || sent.kind !== undefined, differs: anotherSort, saidBy: (entry) => choiceOf(entry) !== undefined },
  { word: 'size', sent: (sent) => sentField(sent, 'size'), differs: (a, b) => !sameValue(a.size, b.size), saidBy: (entry) => entry.size !== undefined },
  { word: 'name', sent: (sent) => sentField(sent, 'label'), differs: (a, b) => a.label !== b.label, saidBy: (entry) => entry.label !== undefined },
  { word: 'place', sent: (sent) => sentField(sent, 'position'), differs: (a, b) => !sameValue(a.position, b.position), saidBy: (entry) => entry.position !== undefined },
]

/** The shapes as the phase drew them and as it draws them now, those that an earlier phase draws, the shapes as they stood, and the document as it was written. */
interface Came {
  was: ReadonlyMap<ID, NodeItem>
  now: ReadonlyMap<ID, NodeItem>
  earlier: ReadonlySet<ID>
  stood: ReadonlyMap<ID, NodeItem>
  written: ArchDocument
}

/** What the operation says of an edit that changed something: what counts from which phase on, what earlier phases keep, what a later phase still says of its own and what size its own kind then has, and what one no longer says since it is the same now. */
function saidOf(door: ShapeDoor, file: ArchDocument, phase: Phase, sent: SentFromPhase, changed: readonly ID[], { was, now, earlier, stood, written }: Came): string {
  const shapes = changed.map((id) => now.get(id)!)
  const things = THINGS.filter((thing) => thing.sent(sent) && changed.some((id) => thing.differs(was.get(id)!, now.get(id)!)))
  const one = shapes.length === 1
  const of = one ? door.nameShape(shapes[0]) : `${shapes.length} shapes`
  const says = [things.length === 0 ? `This counts for ${of} from ${named(phase)} on.` : `The ${inWords(things.map(({ word }) => word))} of ${of} ${things.length === 1 ? 'counts' : 'count'} from ${named(phase)} on.`]
  const stays = changed.filter((id) => earlier.has(id)).length
  if (stays > 0) says.push(`Earlier phases keep ${one ? 'the shape as it was' : stays === shapes.length ? 'the shapes as they were' : `${stays} of them as they were, and draw none of the others`}.`)
  else says.push(`No earlier phase draws ${one ? 'it' : 'them'}.`)

  const phases = phasesOf(file)
  const laterPhases = phases.slice(phases.indexOf(phase) + 1)
  /** The changed shapes of which some later phase has words by `wordsOf`, each with those phases and the words. */
  const byPhase = (wordsOf: (id: ID, from: ID) => string[]): Array<{ id: ID; from: string; phases: number }> =>
    changed.flatMap((id) => {
      const found = laterPhases.map((each) => ({ each, words: wordsOf(id, each.id) })).filter(({ words }) => words.length > 0)
      return found.length === 0 ? [] : [{ id, from: inWords(found.map(({ each, words }) => `${named(each)} (${inWords(words)})`)), phases: found.length }]
    })
  const entryOf = (shape: NodeItem, from: ID): LaterShape | undefined => shape.later?.find((entry) => entry.from === from)
  const who = (id: ID): string => (one ? 'It' : door.nameShape(now.get(id)!))

  const own = byPhase((id, from) => things.filter((thing) => thing.saidBy(entryOf(written.nodes[id], from) ?? { from })).map(({ word }) => word))
  if (own.length > 0) {
    const [{ id, from }] = own
    says.push(`${who(id)} still has its own from ${from}${own.length > 1 ? `, and so ${own.length === 2 ? 'has 1 more shape' : `have ${own.length - 1} more shapes`}` : ''}.`)
  }
  // The kind that a later phase says makes a shape of what the phase before it draws, and may give it another size than it made before.
  const remade = changed.flatMap((id) => {
    const sizes = laterPhases.flatMap((each) => {
      if (choiceOf(entryOf(written.nodes[id], each.id) ?? { from: each.id }) === undefined) return []
      const [before, after] = [shapeAsOf(file, stood.get(id)!, each.id), shapeAsOf(written, written.nodes[id], each.id)]
      const other = (Object.keys(after.size) as Array<keyof Size3>).some((measure) => after.size[measure] !== before.size[measure] && sent.size?.[measure] === undefined)
      return other ? [`${measuresSaid(after)} ${asLongAs(laterPhases.slice(laterPhases.indexOf(each)), (next) => sameValue(shapeAsOf(written, written.nodes[id], next.id).size, after.size))}`] : []
    })
    return sizes.length === 0 ? [] : [{ id, sizes }]
  })
  if (remade.length > 0) says.push(`${who(remade[0].id)} is now ${remade[0].sizes.join(', and ')}.${moreSaid(remade.length - 1)}`)
  const took = sent.concept === undefined && sent.kind === undefined ? [] : changed.flatMap((id) => {
    const went = phaseGaveNoMore(phase.id, { own: stood.get(id)!, drawn: was.get(id)! }, { own: written.nodes[id], drawn: now.get(id)! }, sent)
    return went === null ? [] : [{ id, ...went }]
  })
  if (took.length > 0) {
    const [{ id, name, size }] = took
    const [drawn, whose, it] = [now.get(id)!, one ? 'it' : door.nameShape(now.get(id)!), `${named(phase)} gave`]
    const nameWent = name === undefined ? [] : [`The name ${show(name)} that ${it} ${whose} went with its old kind: it is called ${show(drawn.label)} there now.`]
    const sizeWent = size ? [`The size that ${it} ${whose} went ${name === undefined ? 'with its old kind' : 'too'}: it is ${measuresSaid(drawn)} there now.`] : []
    const back = fieldsSaid([...(name === undefined ? [] : ['label']), ...(size ? ['size'] : [])])
    says.push(`${[...nameWent, ...sizeWent].join(' ')}${moreSaid(took.length - 1)} To have it back, send ${back} with "${FROM_PHASE}".`)
  }
  const gone = byPhase((id, from) => wordsGone(entryOf(stood.get(id)!, from), entryOf(written.nodes[id], from)))
  if (gone.length > 0) {
    const [{ id, from, phases: count }] = gone
    says.push(`${who(id)} no longer has its own from ${from}, since it said the same: from now on ${count === 1 ? 'that phase follows the one before it' : 'those phases follow the ones before them'} in this.${moreSaid(gone.length - 1)}`)
  }
  return says.join(' ')
}

/** What an entry of a later phase said and says no more, by the words of a sentence: of a size of which a measure stays, the measures that went. */
function wordsGone(said: LaterShape | undefined, says: LaterShape | undefined): string[] {
  if (said === undefined) return []
  return THINGS.filter((thing) => thing.saidBy(said)).flatMap((thing) => {
    if (says === undefined || !thing.saidBy(says)) return [thing.word]
    return thing.word === 'size' ? Object.keys(said.size ?? {}).filter((measure) => !Object.hasOwn(says.size ?? {}, measure)) : []
  })
}
