import { flattenToRoot, subDiagramsOf, trailOf } from '../model/diagrams'
import { isMark, markWritten } from '../model/formatMarks'
import type { ArchDocument, CameraPose, ID, Projection } from '../model/types'
import { CAMERA, CAMERA_LEAST_ZOOM, count, DocumentError, EXTENT, isUsableId, LIMITS, parseDocument, serializeDocument, WORLD } from '../model/validate'
import { NAME } from '../name.mjs'
import { sameContent } from '../persistence/wholeDocument'
import { openAlong } from '../remote/glide'
import { TAKE_MOST_MS, timeSaid } from './take'
import type { At, Take, TakeLook } from './take'
import type { LookRest, TakeHead } from './takeLooking'

/**
 * A take as one JSON text, and the reader of such a text.
 *
 * THE TEXT. A format mark and version 1; the head (the name of the drawing, when the take was made, its length,
 * the way of looking at the press, the size of the stage where one is handed in, the theme and whether names
 * were readable where the take noted them); the start (the drawing at the press, the way into the diagram that
 * was on the stage, the camera); and the events in the order of their times, each with its milliseconds:
 * - `state`: a whole drawing with the way into the diagram on the stage;
 * - `moved`: shapes of the stage with their place, lift and size, where a state differs from the one before it
 *   by those alone;
 * - `diagram`: the way into another diagram of the same drawing;
 * - `pose`: the camera; `look`: the way of looking.
 * A whole drawing is the text that the writer of a drawing file writes (`serializeDocument`), laid in as it is.
 * A file never says which diagram is open, so the way stands beside it: the shapes gone through, the main
 * diagram's first. Nothing but these is written, whatever else the take in memory carries.
 *
 * THE READER takes a text from anybody. What is no text is refused first, and a text past `TAKE_MOST_BYTES`
 * before it is parsed. Every
 * whole drawing is an object, as the writer lays it, and goes through the reader of a drawing file
 * (`parseDocument`): what that mends is mended, and what it refuses refuses the take. Each kind of work is
 * counted against a bound before it is done; times and numbers are bounded; an event of a kind that this
 * version does not know is passed over; a newer version is refused. The answer is a take of plain data or one
 * sentence, never a throw.
 *
 * THE WRITER holds the same counts, and asks the reader of a drawing file for each whole drawing that it lays:
 * what is written is read.
 *
 * THE SAME FILM. A take that is written and read back shows at every time what it showed: each drawing as the
 * file that the app writes of it with its way in, each pose and each way of looking.
 *
 * Pure: no store, no stage and no page.
 */

/** The most bytes of a written take, as a file holds it: the bound of one take wherever takes are kept. */
export const TAKE_MOST_BYTES = 50 * 1024 * 1024
/**
 * The most events of a take. A take of ten minutes holds 18,000 states, as many poses and as many ways of
 * looking at the most (`TAKE_RATE`).
 */
export const TAKE_MOST_EVENTS = 60_000
/**
 * The most places that the moves and the changes of diagram of a take copy, in work and in memory. A move makes
 * the table of shapes on the stage anew, so it costs as many places as the stage has shapes, however few it
 * moves: 18,000 moves of a drawing of 277 shapes; a third of a minute of dragging on the largest drawing. A
 * change of diagram makes the table of the diagrams inside the drawing anew, walks the levels that it leaves
 * and copies the trail at each level that it goes into: about thirty places three levels deep in a drawing of
 * twenty diagrams.
 */
export const TAKE_MOST_PLACES = 5_000_000
/**
 * The most parts in the whole drawings of a take together: the shapes, connectors, layers and saved views of
 * each diagram of a drawing, and each diagram inside a shape. The reader of a drawing file makes a whole part of
 * two letters, so a whole drawing costs what it holds and not what its text is long. A shape as the app writes
 * it is about 300 bytes: a take of whole drawings of shapes meets the bound of bytes first.
 */
export const TAKE_MOST_PARTS = 200_000

const VERSION = 1
/** A take ends by itself at `TAKE_MOST_MS`; a second more is taken for the frame that ended it. */
const MOST_MS = TAKE_MOST_MS + 1000

/** The size of the stage, in pixels. */
export interface StageSize {
  readonly width: number
  readonly height: number
}

/** What the head of a written take holds beside the take. */
export interface TakeBeside {
  /** When the take was made, in milliseconds as a date counts them. */
  readonly made: number
  /** No take holds the size of its stage yet: the text has room for it, and it is read and handed back. */
  readonly stage?: StageSize
}

interface Refused {
  readonly ok: false
  /** One sentence for a person. */
  readonly why: string
}

export type TakeWritten = { readonly ok: true; readonly text: string } | Refused
export type TakeRead = ({ readonly ok: true; readonly take: Take } & TakeBeside) | Refused

/** What the reader does that costs: an event looked at, a whole drawing read, a place copied by a move or by a change of diagram, a part of a whole drawing. */
export type TakeWork = 'event' | 'drawing' | 'place' | 'part'
type Counted = (work: TakeWork, many: number) => void

/* ------------------------------------------------------------------ the sentences */

type Does = 'reads' | 'keeps'

const SAYS = {
  tooLarge: (does: Does) => `This recording is larger than ${TAKE_MOST_BYTES / (1024 * 1024)} MB, the most that ${NAME.display} ${does}.`,
  tooManyEvents: (found: number, does: Does) => `This recording holds ${count(found)} events, more than the ${count(TAKE_MOST_EVENTS)} that ${NAME.display} ${does}.`,
  tooManyMoves: (does: Does) => `This recording moves the shapes of a large drawing more often than ${NAME.display} ${does}.`,
  tooManyDiagrams: (does: Does) => `This recording goes in and out of the diagrams of a large drawing more often than ${NAME.display} ${does}.`,
  tooManyParts: (does: Does) => `This recording changes a large drawing more often than ${NAME.display} ${does}.`,
  tooLong: `This recording is longer than ${TAKE_MOST_MS / 60_000} minutes.`,
  notJson: 'This is not a recording: it is not valid JSON.',
  noMark: `This is not a recording: it does not carry a recording's "format" marker.`,
  newer: (version: number) => `This recording was written by a newer version of ${NAME.display} (format version ${version}); this one reads version ${VERSION}.`,
  damaged: (part: string) => `This recording is damaged: ${part} is not as a recording is written.`,
  goesBack: (event: string) => `This recording is damaged: ${event} is earlier than the one before it.`,
  drawing: (ms: number) => `The drawing of this recording at ${timeSaid(ms)} is one that ${NAME.display} cannot open.`,
  notRead: 'This recording could not be read.',
  notKept: 'This recording could not be kept.',
}

const HEAD = 'its head'
const START = 'its start'
const eventSaid = (at: number): string => `its event ${count(at + 1)}`

/** A take, or a text, that is refused: thrown inside this file and answered as a sentence at its two doors. */
class Refusal extends Error {}

function answered<Answer>(make: () => Answer, otherwise: string): Answer | Refused {
  try {
    return make()
  } catch (error) {
    return { ok: false, why: error instanceof Refusal ? error.message : otherwise }
  }
}

/* ------------------------------------------------------------------ what each part may be */

/** The answer of a reader for what is not as a take is written. No text can hold it. */
const NOT = Symbol('not as a take is written')
type Read<Value> = (value: unknown) => Value | typeof NOT
type Raw = Record<string, unknown>

const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
/** What an object holds under a key of its own: never what every object has. */
const own = (raw: Raw, key: string): unknown => (Object.hasOwn(raw, key) ? raw[key] : undefined)

/** What a reader took, or the take refused for the part that is not as it is written: a part by its words, an event by its place in the list. */
function need<Value>(got: Value | typeof NOT, part: string | number): Value {
  if (got === NOT) throw new Refusal(SAYS.damaged(typeof part === 'number' ? eventSaid(part) : part))
  return got
}

const flag: Read<boolean> = (value) => (typeof value === 'boolean' ? value : NOT)
const within =
  (least: number, most: number): Read<number> =>
  (value) =>
    typeof value === 'number' && Number.isFinite(value) && value >= least && value <= most ? value : NOT
const notBelowZero = within(0, Number.MAX_VALUE)
const id: Read<ID> = (value) => (typeof value === 'string' && isUsableId(value) ? value : NOT)
const orNull =
  <Value>(read: Read<Value>): Read<Value | null> =>
  (value) =>
    value === null ? null : read(value)
const orNone =
  <Value>(read: Read<Value>): Read<Value | undefined> =>
  (value) =>
    value === undefined ? undefined : read(value)

/** One of the words of a closed list. The list is a record of the type's words, so a word that the type gains must be laid here. */
function oneOf<Word extends string>(words: Record<Word, true>): Read<Word> {
  return (value) => (typeof value === 'string' && Object.hasOwn(words, value) ? (value as Word) : NOT)
}

function listOf<Value>(read: Read<Value>, most: number): Read<Value[]> {
  return (value) => {
    if (!Array.isArray(value) || value.length > most) return NOT
    const all: Value[] = []
    for (const item of value) {
      const got = read(item)
      if (got === NOT) return NOT
      all.push(got)
    }
    return all
  }
}

/** A list of exactly these, in their order. */
function rowOf<Row extends readonly unknown[]>(reads: { readonly [At in keyof Row]: Read<Row[At]> }): Read<Row> {
  const each = listOf((value) => value, reads.length)
  return (value) => {
    const items = each(value)
    if (items === NOT || items.length !== reads.length) return NOT
    const all = items.map((item, at) => reads[at](item))
    return all.includes(NOT) ? NOT : (all as unknown as Row)
  }
}

/** An object of exactly these fields, each from a key of its own. A field that is read as nothing is left out. */
function recordOf<Value>(fields: { readonly [Field in keyof Value]-?: Read<Value[Field]> }): Read<Value> {
  return (value) => {
    if (!isRaw(value)) return NOT
    const all: Raw = {}
    for (const field of Object.keys(fields) as Array<keyof Value & string>) {
      const got = fields[field](own(value, field))
      if (got === NOT) return NOT
      if (got !== undefined) all[field] = got
    }
    return all as Value
  }
}

const PROJECTIONS: Record<Projection, true> = { perspective: true, orthographic: true }
/** A camera, held to what the reader of a drawing file takes of the camera of a saved view: each number of where it stands and of where it looks, and its zoom. */
const afar = within(-CAMERA, CAMERA)
const three = rowOf<[number, number, number]>([afar, afar, afar])
const pose = recordOf<CameraPose>({ position: three, target: three, projection: oneOf(PROJECTIONS), zoom: within(CAMERA_LEAST_ZOOM, WORLD) })

type PhaseHeld = NonNullable<LookRest['phaseHolds']>
const SHOWN_BY: Record<NonNullable<LookRest['shownBy']>, true> = { person: true, story: true, phase: true }
/** The rest of looking, field by field: a field that the closed list of ./takeLooking.ts gains has no reader here until one is laid. */
const REST: { readonly [Field in keyof LookRest]-?: Read<LookRest[Field]> } = {
  phaseAt: orNull(id),
  phaseHolds: orNull(recordOf<PhaseHeld>({ phase: id, shapes: listOf(id, LIMITS.nodes), gone: listOf(id, LIMITS.edges) })),
  shownNodeIds: orNull(listOf(id, LIMITS.nodes)),
  shownBy: orNull(oneOf(SHOWN_BY)),
  focusLayerIds: listOf(id, LIMITS.layers),
}
const look = recordOf<{ flat: boolean; projection: Projection; rest: LookRest | undefined }>({ flat: flag, projection: oneOf(PROJECTIONS), rest: orNone(recordOf<LookRest>(REST)) }) as Read<TakeLook>

const THEMES: Record<TakeHead['theme'], true> = { dark: true, light: true }
/** What a take notes once, at the press: as `REST`, held to the closed list. */
const NOTED: { readonly [Field in keyof TakeHead]-?: Read<TakeHead[Field]> } = { theme: oneOf(THEMES), names: flag }
const noted = recordOf<TakeHead>(NOTED)

const atLeastOne = within(Number.MIN_VALUE, Number.MAX_VALUE)
interface HeadTimes {
  made: number
  length: number
  full: boolean
  look: TakeLook
  stage: StageSize | undefined
}
/** The most milliseconds that a date counts. */
const LAST_DAY = 8.64e15
const headTimes = recordOf<HeadTimes>({ made: within(0, LAST_DAY), length: notBelowZero, full: flag, look, stage: orNone(recordOf<StageSize>({ width: atLeastOne, height: atLeastOne })) })

/** The head of a take as it is written, but for the name of the drawing: that is the drawing's own. */
function headOf(raw: unknown): HeadTimes & { noted: TakeHead | undefined } {
  const times = need(headTimes(raw), HEAD)
  if (times.length > MOST_MS) throw new Refusal(SAYS.tooLong)
  const says = Object.keys(NOTED).some((field) => Object.hasOwn(raw as Raw, field))
  return { ...times, noted: says ? need(noted(raw), HEAD) : undefined }
}

const way = listOf(id, LIMITS.diagrams)

/**
 * One moved shape: its id, where it is (x, z), its lift and its size (width, depth, height), each within what the
 * reader of a drawing file takes of a shape as it is written.
 */
type Move = readonly [shape: ID, x: number, z: number, lift: number, width: number, depth: number, height: number]
const place = within(-WORLD, WORLD)
const side = within(1, EXTENT)
const move = rowOf<Move>([id, place, place, within(-EXTENT, EXTENT), side, side, within(0, EXTENT)])
const moves = listOf(move, LIMITS.nodes)

/** The time of an event: a number that is not before the event before it and not past the longest take. */
function timeOf(value: unknown, last: number, at: number): number {
  const ms = need(notBelowZero(value), at)
  if (ms > MOST_MS) throw new Refusal(SAYS.tooLong)
  if (ms < last) throw new Refusal(SAYS.goesBack(eventSaid(at)))
  return ms
}

/** The places that a move copies: the table of the shapes on the stage. */
const placesOfMove = (onStage: ArchDocument): number => Object.keys(onStage.nodes).length

/**
 * The places that a change of diagram copies, from the drawing on the stage along a way: the table of the
 * diagrams inside the drawing, the levels left, and the trail at each level of the way, one longer each time.
 */
const placesOfDiagram = (onStage: ArchDocument, wayIn: readonly ID[]): number =>
  Object.keys(subDiagramsOf(onStage)).length + trailOf(onStage).length + (wayIn.length * (wayIn.length + 1)) / 2

/** How many entries a table holds as it is written: a list, or an object by ids. */
const sizeOf = (table: unknown): number => (Array.isArray(table) ? table.length : isRaw(table) ? Object.keys(table).length : 0)

const TABLES = ['nodes', 'edges', 'layers', 'views']
/** The parts of one diagram as a file holds it: what its tables hold. */
const partsOfDiagram = (diagram: unknown): number => (isRaw(diagram) ? TABLES.reduce((all, table) => all + sizeOf(own(diagram, table)), 0) : 0)

/** The parts of a whole drawing as a file holds it: those of its main diagram, and each diagram inside a shape with its own. Only sizes are asked. */
function partsOf(drawing: object): number {
  const inside = own(drawing as Raw, 'diagrams')
  const diagrams: unknown[] = Array.isArray(inside) ? inside : isRaw(inside) ? Object.values(inside) : []
  return diagrams.reduce<number>((all, diagram) => all + 1 + partsOfDiagram(diagram), partsOfDiagram(drawing))
}

/** A count of one kind of work, held to its bound before more of it is done: `past` is the sentence of the work that would pass it. */
type Held = (more: number, past: (does: Does) => string) => void
function heldTo(most: number, work: TakeWork, does: Does, counted?: Counted): Held {
  let held = 0
  return (more, past) => {
    if (held + more > most) throw new Refusal(past(does))
    held += more
    counted?.(work, more)
  }
}

/** What the reader of a drawing file makes of a whole drawing; the take is refused for a drawing that it refuses. */
function ofDrawing<Made>(make: () => Made, ms: number): Made {
  try {
    return make()
  } catch (error) {
    if (error instanceof DocumentError) throw new Refusal(SAYS.drawing(ms))
    throw error
  }
}

/** The bytes of a text as a file holds it: a lone half of a pair is written as the three bytes of the mark that stands for it. */
function bytesOf(text: string): number {
  let bytes = text.length
  for (let at = 0; at < text.length; at += 1) {
    const unit = text.charCodeAt(at)
    if (unit < 0x80) continue
    const next = text.charCodeAt(at + 1)
    if (unit < 0x800) bytes += 1
    else if (unit >= 0xd800 && unit <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
      // A pair is two units and four bytes.
      bytes += 2
      at += 1
    } else bytes += 2
  }
  return bytes
}

/* ------------------------------------------------------------------ writing */

/** The shapes gone through to the diagram on the stage, the main diagram's first. */
const wayInto = (doc: ArchDocument): ID[] => trailOf(doc).map((frame) => frame.viaNodeId)

/** Whether two objects hold the very same value under every key but these. */
function sameBut(a: object, b: object, but: readonly string[]): boolean {
  const [mine, theirs] = [a as Raw, b as Raw]
  for (const key of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    if (!but.includes(key) && mine[key] !== theirs[key]) return false
  }
  return true
}

/**
 * The moves that make `after` of `before`; null where more than the place, the lift and the size of shapes
 * differ, or where a number is past what a move may hold. Nothing is read but what changed: a step of the
 * store leaves every other object the one it was.
 */
function movesBetween(before: ArchDocument, after: ArchDocument): Move[] | null {
  if (!sameBut(before, after, ['nodes'])) return null
  const shapes = Object.keys(after.nodes)
  const were = Object.keys(before.nodes)
  if (shapes.length !== were.length) return null
  const all: Move[] = []
  for (let at = 0; at < shapes.length; at += 1) {
    const shape = shapes[at]
    if (were[at] !== shape) return null
    const [was, is] = [before.nodes[shape], after.nodes[shape]]
    if (was === is) continue
    if (!sameBut(was, is, ['position', 'lift', 'size']) || !sameBut(was.position, is.position, ['x', 'z']) || !sameBut(was.size, is.size, ['width', 'depth', 'height'])) return null
    const moved = move([shape, is.position.x, is.position.z, is.lift, is.size.width, is.size.depth, is.size.height])
    if (moved === NOT) return null
    all.push(moved)
  }
  return all
}

const text = (value: unknown): string => JSON.stringify(value)

/** A whole drawing as it is laid in the text: its parts counted, then written as its file, which the reader of a drawing file must take. */
function whole(doc: ArchDocument, ms: number, partsHeld: Held): string {
  partsHeld(partsOf(flattenToRoot(doc)), SAYS.tooManyParts)
  const drawing = serializeDocument(doc, { compact: true })
  ofDrawing(() => parseDocument(drawing), ms)
  return `"drawing":${drawing},"way":${text(wayInto(doc))}`
}

/** A text that is laid part by part and held to the bound of bytes as it grows. */
function laidOut(): { lay: (part: string) => void; text: () => string } {
  const parts: string[] = []
  let bytes = 0
  return {
    lay(part) {
      bytes += bytesOf(part)
      if (bytes > TAKE_MOST_BYTES) throw new Refusal(SAYS.tooLarge('keeps'))
      parts.push(part)
    },
    text: () => parts.join(''),
  }
}

/** The entries of the three tracks of a take in the order of their times: at one time a state first, then a pose, then a way of looking. */
function* inOrder(take: Take): Generator<{ track: number; at: number; ms: number }> {
  const tracks: ReadonlyArray<ReadonlyArray<At<unknown>>> = [take.states, take.poses, take.looks]
  const next = [0, 0, 0]
  for (;;) {
    let first = -1
    for (let track = 0; track < tracks.length; track += 1) {
      if (next[track] < tracks[track].length && (first < 0 || tracks[track][next[track]].ms < tracks[first][next[first]].ms)) first = track
    }
    if (first < 0) return
    yield { track: first, at: next[first], ms: tracks[first][next[first]].ms }
    next[first] += 1
  }
}

/**
 * The take as one JSON text, or the sentence why it cannot be kept: it is past `TAKE_MOST_BYTES` (said when the
 * bound is reached: the text is never made), or it is not as a take is.
 */
export function writeTake(take: Take, beside: TakeBeside): TakeWritten {
  return answered(() => {
    const events = take.states.length + take.poses.length + take.looks.length
    if (events > TAKE_MOST_EVENTS) throw new Refusal(SAYS.tooManyEvents(events, 'keeps'))
    const { noted: notedAtPress, ...head } = headOf({ made: beside.made, length: take.length, full: take.full, look: take.look, stage: beside.stage, ...take.head })
    const out = laidOut()
    const placesOf = heldTo(TAKE_MOST_PLACES, 'place', 'keeps')
    const partsHeld = heldTo(TAKE_MOST_PARTS, 'part', 'keeps')
    out.lay(`{"format":${text(markWritten('recording'))},"version":${VERSION},"head":${text({ name: take.drawing.name, ...head, ...notedAtPress })}`)
    out.lay(`,"start":{${whole(take.drawing, 0, partsHeld)},"pose":${text(need(orNull(pose)(take.pose), START))}},"events":[`)
    let last = 0
    let written = 0
    const bodies = [
      (at: number, ms: number): string => {
        const [before, after] = [at === 0 ? take.drawing : take.states[at - 1].is, take.states[at].is]
        const moved = movesBetween(before, after)
        if (moved !== null) {
          placesOf(placesOfMove(after), SAYS.tooManyMoves)
          return `"kind":"moved","shapes":${text(moved)}`
        }
        if (!sameContent(before, after)) return `"kind":"state",${whole(after, ms, partsHeld)}`
        const wayIn = wayInto(after)
        placesOf(placesOfDiagram(before, wayIn), SAYS.tooManyDiagrams)
        return `"kind":"diagram","way":${text(wayIn)}`
      },
      (at: number): string => `"kind":"pose","pose":${text(need(pose(take.poses[at].is), written))}`,
      (at: number): string => `"kind":"look","look":${text(need(look(take.looks[at].is), written))}`,
    ]
    for (const { track, at, ms } of inOrder(take)) {
      last = timeOf(ms, last, written)
      out.lay(`${written === 0 ? '' : ','}{"ms":${text(last)},${bodies[track](at, last)}}`)
      written += 1
    }
    out.lay(']}')
    return { ok: true, text: out.text() }
  }, SAYS.notKept)
}

/* ------------------------------------------------------------------ reading */

/**
 * A whole drawing of a text, through the reader of a drawing file, with the diagram on the stage that the way
 * leads to. It is an object, and its parts are counted before it is read.
 */
function drawingRead(value: unknown, wayIn: readonly ID[], ms: number, partsHeld: Held, counted?: Counted): ArchDocument {
  if (!isRaw(value)) throw new Refusal(SAYS.drawing(ms))
  partsHeld(partsOf(value), SAYS.tooManyParts)
  counted?.('drawing', 1)
  return ofDrawing(() => openAlong(parseDocument(value).doc, wayIn), ms)
}

/** The drawing with these shapes moved. A shape that the stage does not hold cannot be moved. */
function movedBy(doc: ArchDocument, moved: readonly Move[]): ArchDocument | typeof NOT {
  const nodes = { ...doc.nodes }
  for (const [shape, x, z, lift, width, depth, height] of moved) {
    if (!Object.hasOwn(nodes, shape)) return NOT
    const was = nodes[shape]
    nodes[shape] = { ...was, position: { ...was.position, x, z }, lift, size: { ...was.size, width, depth, height } }
  }
  return { ...doc, nodes }
}

function read(written: string, counted?: Counted): TakeRead {
  // A caller may hand on what nothing has shown to be a text: its length would say nothing of its bytes.
  if (typeof written !== 'string') throw new Refusal(SAYS.notRead)
  if (written.length > TAKE_MOST_BYTES || (written.length * 3 > TAKE_MOST_BYTES && bytesOf(written) > TAKE_MOST_BYTES)) throw new Refusal(SAYS.tooLarge('reads'))
  let raw: unknown
  try {
    raw = JSON.parse(written)
  } catch {
    throw new Refusal(SAYS.notJson)
  }
  if (!isRaw(raw) || !isMark('recording', own(raw, 'format'))) throw new Refusal(SAYS.noMark)
  const version = need(within(1, Number.MAX_SAFE_INTEGER)(own(raw, 'version')), 'its format version')
  if (!Number.isInteger(version)) throw new Refusal(SAYS.damaged('its format version'))
  if (version > VERSION) throw new Refusal(SAYS.newer(version))

  const { noted: head, made, stage, length, full, look: lookAtPress } = headOf(own(raw, 'head'))
  const events = own(raw, 'events')
  if (!Array.isArray(events)) throw new Refusal(SAYS.damaged('its list of events'))
  if (events.length > TAKE_MOST_EVENTS) throw new Refusal(SAYS.tooManyEvents(events.length, 'reads'))
  const start = own(raw, 'start')
  if (!isRaw(start)) throw new Refusal(SAYS.damaged(START))
  const poseAtPress = need(orNull(pose)(own(start, 'pose')), START)
  const partsHeld = heldTo(TAKE_MOST_PARTS, 'part', 'reads', counted)
  const drawing = drawingRead(own(start, 'drawing'), need(way(own(start, 'way')), START), 0, partsHeld, counted)

  const states: Array<At<ArchDocument>> = []
  const poses: Array<At<CameraPose>> = []
  const looks: Array<At<TakeLook>> = []
  const placesOf = heldTo(TAKE_MOST_PLACES, 'place', 'reads', counted)
  let onStage = drawing
  let last = 0
  /** The drawing on the stage after an event that turns it; nothing after an event of a kind that this version does not know. */
  const turned = (kind: unknown, event: Raw, ms: number, part: number): ArchDocument | undefined => {
    if (kind === 'state') return drawingRead(own(event, 'drawing'), need(way(own(event, 'way')), part), ms, partsHeld, counted)
    if (kind === 'diagram') {
      const wayIn = need(way(own(event, 'way')), part)
      placesOf(placesOfDiagram(onStage, wayIn), SAYS.tooManyDiagrams)
      return openAlong(flattenToRoot(onStage), wayIn)
    }
    if (kind !== 'moved') return undefined
    const moved = need(moves(own(event, 'shapes')), part)
    placesOf(placesOfMove(onStage), SAYS.tooManyMoves)
    return need(movedBy(onStage, moved), part)
  }
  events.forEach((event: unknown, at) => {
    counted?.('event', 1)
    if (!isRaw(event)) throw new Refusal(SAYS.damaged(eventSaid(at)))
    const ms = (last = timeOf(own(event, 'ms'), last, at))
    const kind = own(event, 'kind')
    if (kind === 'pose') poses.push({ ms, is: need(pose(own(event, 'pose')), at) })
    else if (kind === 'look') looks.push({ ms, is: need(look(own(event, 'look')), at) })
    else {
      const next = turned(kind, event, ms, at)
      if (next === undefined) return
      onStage = next
      states.push({ ms, is: next })
    }
  })
  const take: Take = { ...(head && { head }), drawing, pose: poseAtPress, look: lookAtPress, states, poses, looks, length, full }
  return { ok: true, take, made, ...(stage && { stage }) }
}

/**
 * The take of a text that `writeTake` wrote, or the sentence why it is not read. The text may come from
 * anybody: it is refused or read, and nothing else happens. `counted` is told of the work as it is done.
 */
export function readTake(written: string, counted?: Counted): TakeRead {
  return answered(() => read(written, counted), SAYS.notRead)
}
