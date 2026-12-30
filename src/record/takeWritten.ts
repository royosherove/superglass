import { isHexColor } from '../model/colors'
import { flattenToRoot, subDiagramsOf, trailOf } from '../model/diagrams'
import { isMark, markWritten } from '../model/formatMarks'
import type { ArchDocument, CameraPose, Color, ID, Projection, Selection } from '../model/types'
import { CAMERA, CAMERA_LEAST_ZOOM, count, DocumentError, EXTENT, isUsableId, LIMITS, parseDocument, serializeDocument, WORLD } from '../model/validate'
import { NAME } from '../name.mjs'
import { sameContent } from '../persistence/wholeDocument'
import { openAlong } from '../remote/glide'
import type { LayerStrength } from '../scene/layerDive'
import type { FlowSnapshot } from '../sim/engine'
import { buildTopology, FLOW_LIMITS } from '../sim/topology'
import type { Hover } from '../store/canvasToolsHidden'
import { TAKE_CONTROLS_MOST, TAKE_MOST_MS, TAKE_POINTER_MOST, timeSaid } from './take'
import type { At, FlowControl, PointerPlace, Take, TakeCommand, TakeFlow, TakeLook } from './take'
import type { CardNoted, CardStands } from './takeCard'
import { TAKE_COMMANDS_MOST } from './takeCommands'
import type { LookRest, TakeHead } from './takeLooking'
import { holdsHover, TAKE_HOVER_MOST } from './takeHover'
import { TAKE_LAYER_MOST } from './takeLayer'
import type { ModelNoted } from './takeModel'
import { idsIn, TAKE_SELECTED_IDS_MOST, TAKE_SELECTED_MOST } from './takeSelected'
import { TAKE_STANDING_MOST } from './takeStanding'
import { TAKE_STRENGTH_LAYERS_MOST, TAKE_STRENGTHS_MOST } from './takeStrength'

/**
 * A take as one JSON text, and the reader of such a text.
 *
 * THE TEXT. A format mark and version 1; the head (the name of the drawing, when the take was made, its length,
 * the way of looking at the press, the size of the stage where one is handed in, the theme and whether names
 * were readable where the take noted them); the start (the drawing at the press, the way into the diagram that
 * was on the stage, the camera, and the data flow where it did not stand still: whether it played and the run
 * as the simulation handed it out); and the events in the order of their times, each with its milliseconds:
 * - `state`: a whole drawing with the way into the diagram on the stage;
 * - `moved`: shapes of the stage with their place, lift and size, where a state differs from the one before it
 *   by those alone;
 * - `diagram`: the way into another diagram of the same drawing;
 * - `pose`: the camera; `look`: the way of looking;
 * - `flow`: what was asked of the data flow: Play, Pause, Stop, or a burst with its shapes.
 * A run is plain data: its packets, its waits and the shapes that send, each with the fields of a closed list;
 * every table that the simulation keeps by keys as a list of pairs; its numbers. The topology of a run is never
 * written: the reader makes one of the settings of the drawing at the press, and the stage reads the shapes
 * and connectors anew when the run is put back (../sim/runtime.ts). A take whose flow stood still, or that
 * holds none, is written without any of this and is read as a take with no flow.
 * A whole drawing is the text that the writer of a drawing file writes (`serializeDocument`), laid in as it is.
 * A file never says which diagram is open, so the way stands beside it: the shapes gone through, the main
 * diagram's first.
 * Where a hand moved the pointer over the canvas, its track stands after the events as `pointer`, a list of its
 * own with a count of its own: a row `[ms, x, y, down]` for a place (two shares of the box of the stage from 0
 * to 1, and 1 where a button was down, else 0) and `[ms]` where the pointer left the canvas. A take with no
 * track is written without the key, as before there was one.
 * Where something was selected while the take was made, the track of the selection stands after that as
 * `selection`, a list of its own: a row `[ms, shapes, connectors]` with the ids of the shapes and of the
 * connectors that are selected from that time on, and `[ms]` where nothing is selected. A take with no such
 * track is written without the key, as before there was one; so is a take whose track is not as the reader
 * takes it, or would bring the text past `TAKE_MOST_BYTES`: a take is never refused for this track.
 * Where a command was chosen while the take was made, the track of the commands stands after that as `commands`, a
 * list of its own: a row `[ms, id, key]` with a whole millisecond, the id of the command, and 1 where a key ran
 * it, else 0. No title, no key and no text of a command is written. A take with no such track is written
 * without the key, as before there was one, and so is a take whose track the reader does not take or the text
 * has no room for: a take is never refused for this track either.
 * Where something came under the pointer or a loop was picked while the take was made, the track of the hover
 * stands after that as `hover`, a list of its own: a row `[ms, shape, connector, loop]` with a whole millisecond and
 * the ids of the shape and of the connector under the pointer and of the picked loop, the empty text where
 * there is none, and `[ms]` where there is nothing. Where a loop lit up under the resting pointer its id is the
 * fifth of the row, and a row with no lit loop has no fifth. Where the band of a Sankey was under the pointer the
 * id of its connector is the sixth, after an empty fifth where no loop is lit. A take with no such track is written without the key, as
 * before there was one, and so is a take whose track the reader does not take or the text has no room for: a
 * take is never refused for this track either.
 * The track of the layer in hand stands after that as `layer`, a list of its own: a row `[ms, layer]` with a whole
 * millisecond and the id of the layer that was in hand from that time on, the first of them at the press. A
 * take with no such track is written without the key, as before there was one, and so is a take whose track the
 * reader does not take or the text has no room for.
 * The track of the card that stood is `card`, a list of its own, under the same rules: a row `[ms, kind, id, stands,
 * neighbour]` with a whole millisecond, 0 for the card of a shape and 1 for that of a connector, the id of that
 * item, the word `corner` or `beside`, and the id of the neighbour that was pointed at in the card, the empty text
 * where there is none; and `[ms]` where no card stands. Nothing that a card says is written.
 * The track of the small 3D model is `model`, a list of its own, under the same rules: a row `[ms, shape, hand]` with
 * a whole millisecond, the id of the shape that the model stands over, and 1 where it is in hand, else 0; and
 * `[ms]` where none stands.
 * The track of how strong each layer was drawn is `strengths`, a list of its own, under the same rules and the last
 * to be given room: a row is a whole millisecond and then a list for each layer that was not simply whole,
 * `[layer, fade, fadeTo, shown, shownTo]`, the id and four numbers from 0 to 1, the last two only where they are not
 * both 1; `[ms]` where every layer is whole.
 * Nothing but these is written, whatever else the take in memory carries.
 *
 * THE READER takes a text from anybody. What is no text is refused first, and a text past `TAKE_MOST_BYTES`
 * before it is parsed. Every
 * whole drawing is an object, as the writer lays it, and goes through the reader of a drawing file
 * (`parseDocument`): what that mends is mended, and what it refuses refuses the take. Each kind of work is
 * counted against a bound before it is done; times and numbers are bounded; an event of a kind that this
 * version does not know is passed over, and so is what a row of the pointer holds after its four numbers; the
 * rows of the pointer are in the order of their times and inside the take; so are the rows of the selection, of
 * which a take holds no more than `TAKE_SELECTED_MOST`: the ids of a row are counted against
 * `TAKE_SELECTED_IDS_MOST` before one of them is read, each is held to what an id may be and to nothing else
 * (one that the drawing does not hold is kept), and what a row holds after its three is passed over; so are the
 * rows of the commands, of which a take holds no more than `TAKE_COMMANDS_MOST`, a count that is asked before a
 * row is read: the id of a row is held to what an id may be (one that no command of this app bears is kept), its
 * third is 0 or 1, and what it holds after its three is passed over; so are the rows of the hover, of which a
 * take holds no more than `TAKE_HOVER_MOST`, a count that is asked before a row is read: each id of a row is
 * held to what an id may be (one that the drawing does not hold is kept), but a sixth place that is no id is read
 * as no band, and what it holds after its six is passed over. A track of the layer in hand that is not as it is written, or that holds more than
 * `TAKE_LAYER_MOST` rows, is dropped whole, and the take is read as one without it: a film can do without it. So is
 * a track of the card and a track of the small model, of which a take holds no more than `TAKE_STANDING_MOST` rows
 * each; and so is a track of the strengths, of which a take holds no more than `TAKE_STRENGTHS_MOST` rows, a row no
 * more layers than a drawing may have, and all of them no more than `TAKE_STRENGTH_LAYERS_MOST`, each asked before a
 * layer is read, and no layer twice in a row. A
 * key of the text that this version does not know is passed over; a newer version is refused. The answer is a take of plain data or one sentence, never a throw.
 *
 * THE IDS OF A FLOW. What a run places is held to the drawing at the press: a packet on a connector, a wait in
 * a shape or on a connector, a shape that sends, a count or a pulse of a shape that the drawing does not have
 * is dropped, as the simulation drops it when a run is put back; so are the shapes of a burst that the drawing
 * on the stage at that time does not have. The shapes that a packet came from and has been through and the
 * connector of a reply are only compared by the simulation, and an honest run can name one that was removed
 * before the press: they are held to what an id may be. A key twice in a list of pairs refuses the take.
 *
 * THE WRITER holds the same counts, and asks the reader of a drawing file for each whole drawing that it lays:
 * what is written is read.
 *
 * THE SAME FILM. A take that is written and read back shows at every time what it showed: each drawing as the
 * file that the app writes of it with its way in, each pose, each way of looking, and the packets of its flow.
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
/**
 * The most entries of the data flow of a take together: the packets and the waits of the run at the press, each
 * with the shapes that it has been through; the shapes that send; the counts and the pulses by shape; and the
 * shapes that the bursts name. The simulation lets 20,000 packets flow at the most (`FLOW_LIMITS`), and a
 * packet has been through a few shapes that it cannot leave.
 */
export const TAKE_MOST_FLOW = 1_000_000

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

/** What the reader does that costs: an event looked at, a whole drawing read, a place copied by a move or by a change of diagram, a part of a whole drawing, an entry of the data flow, a row of the pointer, a row of the selection and each id of one, a row of the commands, a row of the hover, a row of the layer in hand, a row of the card, a row of the small model, a row of the strengths and each layer of one. */
export type TakeWork = 'event' | 'drawing' | 'place' | 'part' | 'flow' | TrackKey
type Counted = (work: TakeWork, many: number) => void

/* ------------------------------------------------------------------ the sentences */

type Does = 'reads' | 'keeps'

const SAYS = {
  tooLarge: (does: Does) => `This recording is larger than ${TAKE_MOST_BYTES / (1024 * 1024)} MB, the most that ${NAME.display} ${does}.`,
  tooManyEvents: (found: number, does: Does) => `This recording holds ${count(found)} events, more than the ${count(TAKE_MOST_EVENTS)} that ${NAME.display} ${does}.`,
  tooManyMoves: (does: Does) => `This recording moves the shapes of a large drawing more often than ${NAME.display} ${does}.`,
  tooManyDiagrams: (does: Does) => `This recording goes in and out of the diagrams of a large drawing more often than ${NAME.display} ${does}.`,
  tooManyParts: (does: Does) => `This recording changes a large drawing more often than ${NAME.display} ${does}.`,
  tooManyControls: (does: Does) => `This recording plays, pauses, stops and bursts its data flow more often than ${NAME.display} ${does}.`,
  tooManyPointerPlaces: (does: Does) => `This recording holds more places of the pointer than ${NAME.display} ${does}.`,
  tooManySelections: `This recording holds more changes of the selection than ${NAME.display} reads.`,
  tooManySelected: `This recording selects more shapes and connectors than ${NAME.display} reads.`,
  tooManyCommands: `This recording holds more commands than ${NAME.display} reads.`,
  tooManyHovers: `This recording holds more changes of what the pointer was on than ${NAME.display} reads.`,
  tooMuchFlow: (does: Does) => `This recording holds more of a data flow than ${NAME.display} ${does}.`,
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
const POINTER = 'its track of the pointer'
const placeSaid = (at: number): string => `the place ${count(at + 1)} of its pointer`
const SELECTION = 'its track of the selection'
const selectedSaid = (at: number): string => `the entry ${count(at + 1)} of its selection`
const COMMANDS = 'its track of the commands'
const commandSaid = (at: number): string => `the entry ${count(at + 1)} of its commands`
const HOVER = 'its track of the hover'
const hoverSaid = (at: number): string => `the entry ${count(at + 1)} of its hover`
const LAYER = 'its track of the layer in hand'
const CARD = 'its track of the card'
const MODEL = 'its track of the small model'
const STRENGTHS = 'its track of the strength of the layers'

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

/** A list of at the most so many. `before` is told how many it holds before one of them is read: it refuses what is too many in a sentence of its own. */
function listOf<Value>(read: Read<Value>, most: number, before?: (many: number) => void): Read<Value[]> {
  return (value) => {
    if (!Array.isArray(value)) return NOT
    before?.(value.length)
    if (value.length > most) return NOT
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

/* ------------------------------------------------------------------ what the data flow may be */

/**
 * A run as it is written: what the simulation hands out (`FlowSnapshot`, ../sim/engine.ts) but for its topology,
 * each table by keys as a list of pairs. The simulation keeps the shapes of a packet, of a wait and of a shape
 * that sends to itself, so their fields are listed here a second time; a row holds the lists to a run of the
 * simulation.
 */
interface Carried {
  free: boolean
  tint: Color | null
  fixedSize: number | null
  mark: Color | null
  auto: Color | null
}
interface FlightWritten extends Carried {
  id: number
  edgeId: ID
  t: number
  color: Color
  size: number
  reverse: boolean
  progress: number
  hops: number
  origin: ID
  seen: ID[]
  terminal: boolean
}
interface WaitWritten extends Carried {
  kind: number
  remaining: number
  nodeId: ID
  edgeId: ID
  packetId: number
  hops: number
  origin: ID
  seen: ID[]
  via: ID
  reverse: boolean
  terminal: boolean
}
interface EmitterWritten {
  nodeId: ID
  rate: number
  untilNext: number
}
type RunNumbers = Record<'rng' | 'first' | 'second' | 'nextId' | 'time' | 'emitted' | 'delivered' | 'dropped' | 'looped' | 'refused', number>
type Pairs<Key, Value> = Array<[Key, Value]>
interface RunWritten {
  flights: FlightWritten[]
  waits: WaitWritten[]
  emitters: EmitterWritten[]
  turns: Pairs<ID, number>
  colourTurns: Pairs<ID, number>
  handled: Pairs<ID, number>
  pulses: Pairs<ID, Pairs<Color | null, number>>
  numbers: RunNumbers
}
interface FlowAtPress {
  playing: boolean
  run: RunWritten | null
}

const finite = within(-Number.MAX_VALUE, Number.MAX_VALUE)
const share = within(0, 1)
const wholeFrom =
  (least: number, most = Number.MAX_SAFE_INTEGER): Read<number> =>
  (value) =>
    Number.isSafeInteger(value) ? within(least, most)(value) : NOT
/** The kinds of wait, as the simulation numbers them: a packet at rest in a shape, one due to leave a shape, one due on a connector. */
const WAITS_ON_CONNECTOR = 2
const waitKind = wholeFrom(0, WAITS_ON_CONNECTOR)
/** A whole number that counts. */
const counting = wholeFrom(0)
/** The packet of a wait: one below nought where it holds none yet, as a packet that is due to be sent. */
const packetOfWait = wholeFrom(-1)
const colour: Read<Color> = (value) => (isHexColor(value) ? value : NOT)
/** The radius of a packet. */
const radius = within(Number.MIN_VALUE, WORLD)
/** An id, or the empty text that the simulation holds where a wait or a packet has none. */
const idOrNone: Read<ID> = (value) => (value === '' ? '' : id(value))

/** A list of pairs with no key twice: a table by keys as it is written. */
function pairsOf<Key, Value>(key: Read<Key>, value: Read<Value>, before: (many: number) => void): Read<Pairs<Key, Value>> {
  const all = listOf(rowOf<[Key, Value]>([key, value]), LIMITS.nodes, before)
  return (written) => {
    const pairs = all(written)
    return pairs !== NOT && new Set(pairs.map(([one]) => one)).size === pairs.length ? pairs : NOT
  }
}

const SIMPLE_CONTROLS: Record<Exclude<FlowControl['kind'], 'burst'>, true> = { play: true, pause: true, stop: true }

/**
 * The readers of the data flow of one take. Every list is counted before it is walked: against the bound of
 * the flow of a take, and the packets and the waits of a run together against the most packets of the simulation.
 */
function flowReaders(does: Does, counted?: Counted): { atPress: Read<FlowAtPress>; control: Read<FlowControl> } {
  const held = heldTo(TAKE_MOST_FLOW, 'flow', does, counted)
  const entries = (many: number): void => held(many, SAYS.tooMuchFlow)
  const packetsHeld = heldTo(FLOW_LIMITS.maxPackets, 'flow', does)
  const packets = (many: number): void => {
    packetsHeld(many, SAYS.tooMuchFlow)
    entries(many)
  }
  const shapes = listOf(id, LIMITS.nodes, entries)
  const carried = { free: flag, tint: orNull(colour), fixedSize: orNull(radius), mark: orNull(colour), auto: orNull(colour) }
  const flight = recordOf<FlightWritten>({ id: counting, edgeId: id, t: share, color: colour, size: radius, reverse: flag, progress: share, hops: counting, origin: idOrNone, seen: shapes, terminal: flag, ...carried })
  const wait = recordOf<WaitWritten>({ kind: waitKind, remaining: notBelowZero, nodeId: idOrNone, edgeId: idOrNone, packetId: packetOfWait, hops: counting, origin: idOrNone, seen: shapes, via: idOrNone, reverse: flag, terminal: flag, ...carried })
  const emitter = recordOf<EmitterWritten>({ nodeId: id, rate: within(Number.MIN_VALUE, FLOW_LIMITS.maxRate), untilNext: notBelowZero })
  const byShape = pairsOf(id, counting, entries)
  const run = recordOf<RunWritten>({
    flights: listOf(flight, FLOW_LIMITS.maxPackets, packets),
    waits: listOf(wait, FLOW_LIMITS.maxPackets, packets),
    emitters: listOf(emitter, LIMITS.nodes, entries),
    turns: byShape,
    colourTurns: byShape,
    handled: byShape,
    pulses: pairsOf(id, pairsOf(orNull(colour), share, entries), entries),
    numbers: recordOf<RunNumbers>({ rng: finite, first: finite, second: finite, nextId: counting, time: notBelowZero, emitted: counting, delivered: counting, dropped: counting, looped: counting, refused: counting }),
  })
  const simple = recordOf<Extract<FlowControl, { kind: 'play' | 'pause' | 'stop' }>>({ kind: oneOf(SIMPLE_CONTROLS) })
  const burst = recordOf<{ kind: 'burst'; from: ID[]; alone: boolean }>({ kind: oneOf<'burst'>({ burst: true }), from: shapes, alone: flag })
  return {
    atPress: recordOf<FlowAtPress>({ playing: flag, run: orNull(run) }),
    control: (value) => (isRaw(value) && own(value, 'kind') === 'burst' ? burst(value) : simple(value)),
  }
}

/** Whether nothing flows in a take with this flow: no run at the press, not playing, and nothing asked. */
const standsStill = (flow: TakeFlow): boolean => flow.run === null && !flow.playing && flow.controls.length === 0

/** The flow at the press as it is laid before the reader of the writer: each table by keys as a list of pairs, and no topology. */
function atPressOf({ playing, run }: TakeFlow): unknown {
  if (run === null) return { playing, run }
  const { flights, waits, emitters, numbers } = run
  const pulses = [...run.pulses].map(([shape, levels]) => [shape, [...levels]])
  return { playing, run: { flights, waits, emitters, turns: [...run.turns], colourTurns: [...run.colourTurns], handled: [...run.handled], pulses, numbers } }
}

/**
 * A run on the drawing at the press: what is placed where the drawing has no shape or connector for it is
 * dropped. The writer and the reader both lay a run through it, so a text holds of a run what is read of it.
 */
function onDrawing(run: RunWritten, drawing: ArchDocument): RunWritten {
  const shape = (one: ID): boolean => Object.hasOwn(drawing.nodes, one)
  const connector = (one: ID): boolean => Object.hasOwn(drawing.edges, one)
  const ofShapes = <Value>(pairs: Pairs<ID, Value>): Pairs<ID, Value> => pairs.filter(([one]) => shape(one))
  return {
    flights: run.flights.filter((flight) => connector(flight.edgeId)),
    waits: run.waits.filter((wait) => (wait.kind === WAITS_ON_CONNECTOR ? connector(wait.edgeId) : shape(wait.nodeId))),
    emitters: run.emitters.filter((emitter) => shape(emitter.nodeId)),
    turns: ofShapes(run.turns),
    colourTurns: ofShapes(run.colourTurns),
    handled: ofShapes(run.handled),
    pulses: ofShapes(run.pulses),
    numbers: run.numbers,
  }
}

/** The flow at the press as a text holds it: its run on the drawing at the press. */
const pressedOn = ({ playing, run }: FlowAtPress, drawing: ArchDocument): FlowAtPress => ({ playing, run: run && onDrawing(run, drawing) })

const NO_ROUTES = new Map<ID, never>()

/**
 * The run of a written take as the simulation takes one back, on the drawing at the press: the topology holds
 * the settings of the drawing and nothing that carries.
 */
function runOn(run: RunWritten, drawing: ArchDocument): FlowSnapshot {
  const { flights, waits, emitters, turns, colourTurns, handled, pulses, numbers } = onDrawing(run, drawing)
  return {
    topology: buildTopology(drawing, NO_ROUTES, () => false),
    flights: flights.map((flight) => ({ ...flight, gone: false })),
    waits: waits.map((wait) => ({ ...wait, gone: false })),
    emitters,
    turns: new Map(turns),
    colourTurns: new Map(colourTurns),
    handled: new Map(handled),
    pulses: new Map(pulses.map(([one, levels]) => [one, new Map(levels)])),
    numbers,
  }
}

/** A control as the drawing on the stage takes it: a burst without the shapes that the stage does not hold. */
function controlOn(control: FlowControl, onStage: ArchDocument): FlowControl {
  return control.kind === 'burst' ? { ...control, from: control.from.filter((shape) => Object.hasOwn(onStage.nodes, shape)) } : control
}

/* ------------------------------------------------------------------ the pointer */

/** The time of a row of a track, as `read` takes one: not after the end of the take and not before the row before it. */
function rowTime(time: unknown, last: number, length: number, part: string, read: (least: number, most: number) => Read<number> = within): number {
  const ms = need(read(0, length)(time), part)
  if (ms < last) throw new Refusal(SAYS.goesBack(part))
  return ms
}

/** What a row says by 1 or 0: a button of the pointer that was down, a command that a key ran. */
const bit = wholeFrom(0, 1)

/** The numbers of a row of the pointer over the canvas: its time, two shares of the box of the stage, and whether a button was down. */
const PLACE_ROW = 4

/** An entry of the pointer as its row: its time alone where the pointer left the canvas. */
function placeWritten({ ms, is }: At<PointerPlace | null>): number[] {
  return is === null ? [ms] : [ms, is.x, is.y, is.down ? 1 : 0]
}

/**
 * The entry of a row of the pointer. Its time is not before the row before it and not after the end of the
 * take; its shares are from 0 to 1. What a row holds after its four numbers is passed over.
 */
function placeRead(row: unknown, last: number, length: number, at: number): At<PointerPlace | null> {
  const part = placeSaid(at)
  if (!Array.isArray(row) || (row.length !== 1 && row.length < PLACE_ROW)) throw new Refusal(SAYS.damaged(part))
  const [time, x, y, down] = row as unknown[]
  const ms = rowTime(time, last, length, part)
  if (row.length === 1) return { ms, is: null }
  return { ms, is: { x: need(share(x), part), y: need(share(y), part), down: need(bit(down), part) === 1 } }
}

/** The track of the pointer of a text: a list of no more rows than a take of ten minutes holds, each read as `placeRead` reads it. */
function pointerRead(value: unknown, length: number, counted?: Counted): Array<At<PointerPlace | null>> {
  if (!Array.isArray(value)) throw new Refusal(SAYS.damaged(POINTER))
  if (value.length > TAKE_POINTER_MOST) throw new Refusal(SAYS.tooManyPointerPlaces('reads'))
  let last = 0
  return value.map((row: unknown, at) => {
    counted?.('pointer', 1)
    const entry = placeRead(row, last, length, at)
    last = entry.ms
    return entry
  })
}

/**
 * The rows of a track of a text in their order: one is counted a row before the row is read, and `rowRead` is
 * handed the time of the row before it.
 */
function rowsInOrder<Entry extends { readonly ms: number }>(rows: readonly unknown[], work: TakeWork, counted: Counted | undefined, rowRead: (row: unknown, last: number, at: number) => Entry): Entry[] {
  const track: Entry[] = []
  let last = 0
  for (let at = 0; at < rows.length; at += 1) {
    counted?.(work, 1)
    const entry = rowRead(rows[at], last, at)
    last = entry.ms
    track.push(entry)
  }
  return track
}

/* ------------------------------------------------------------------ the selection */

/** What a row of a selection holds: its time, the ids of the shapes and the ids of the connectors. */
const SELECTED_ROW = 3

/** A list as it stands in a row of the selection, no longer than this. Nothing of it is read. */
const noLongerThan =
  (most: number): Read<unknown[]> =>
  (value) =>
    Array.isArray(value) && value.length <= most ? value : NOT
const shapesOfRow = noLongerThan(LIMITS.nodes)
const connectorsOfRow = noLongerThan(LIMITS.edges)

/** An entry of the selection as its row: its time alone where nothing is selected. */
function selectedWritten({ ms, is }: At<Selection>): unknown[] {
  return idsIn(is) === 0 ? [ms] : [ms, is.nodeIds, is.edgeIds]
}

/**
 * The entry of a row of the selection. Its time is not before the row before it and not after the end of the
 * take. Its two lists are no longer than a drawing holds shapes and connectors, and their lengths are held to
 * the ids of a take before one id is read. Each id is held to what an id may be and to nothing else: one that
 * the drawing does not hold is kept, and so is one that stands twice. The entry and its two lists are made
 * here, so nothing of the text is kept as it came. What a row holds after its three is passed over.
 */
function selectedRead(row: unknown, last: number, length: number, at: number, idsHeld: Held): At<Selection> {
  const part = selectedSaid(at)
  if (!Array.isArray(row) || (row.length !== 1 && row.length < SELECTED_ROW)) throw new Refusal(SAYS.damaged(part))
  const [time, shapes, connectors] = row as unknown[]
  const ms = rowTime(time, last, length, part)
  if (row.length === 1) return { ms, is: { nodeIds: [], edgeIds: [] } }
  const [nodes, edges] = [need(shapesOfRow(shapes), part), need(connectorsOfRow(connectors), part)]
  idsHeld(nodes.length + edges.length, () => SAYS.tooManySelected)
  const ids = (list: unknown[]): ID[] => Array.from(list, (one) => need(id(one), part))
  return { ms, is: { nodeIds: ids(nodes), edgeIds: ids(edges) } }
}

/** The track of the selection of a text: a list of no more rows than a take holds entries, which is asked before a row is read; each row read as `selectedRead` reads it. */
function selectionRead(value: unknown, length: number, counted?: Counted): Array<At<Selection>> {
  if (!Array.isArray(value)) throw new Refusal(SAYS.damaged(SELECTION))
  if (value.length > TAKE_SELECTED_MOST) throw new Refusal(SAYS.tooManySelections)
  const idsHeld = heldTo(TAKE_SELECTED_IDS_MOST, 'selection', 'reads', counted)
  return rowsInOrder(value, 'selection', counted, (row, last, at) => selectedRead(row, last, length, at, idsHeld))
}

/* ------------------------------------------------------------------ the commands */

/** What a row of a command holds: its time, its id, and 1 where a key ran it, else 0. */
const COMMAND_ROW = 3

/** An entry of the commands as its row: nothing of what else the entry carries. */
function commandWritten({ ms, is }: At<TakeCommand>): [ms: number, id: string, key: number] {
  return [ms, is.id, is.byKey ? 1 : 0]
}

/**
 * The entry of a row of the commands. Its time is a whole millisecond, not before the row before it and not
 * after the end of the take. Its id is held to what an id may be and to nothing else: one that no command of
 * this app bears is kept. The entry is made here, so nothing of the text is kept as it came. What a row holds
 * after its three is passed over.
 */
function commandRead(row: unknown, last: number, length: number, at: number): At<TakeCommand> {
  const part = commandSaid(at)
  if (!Array.isArray(row) || row.length < COMMAND_ROW) throw new Refusal(SAYS.damaged(part))
  const [time, command, key] = row as unknown[]
  const ms = rowTime(time, last, length, part, wholeFrom)
  return { ms, is: { id: need(id(command), part), byKey: need(bit(key), part) === 1 } }
}

/** The track of the commands of a text: a list of no more rows than a take holds commands, which is asked before a row is read; each row read as `commandRead` reads it. */
function commandsRead(value: unknown, length: number, counted?: Counted): Array<At<TakeCommand>> {
  if (!Array.isArray(value)) throw new Refusal(SAYS.damaged(COMMANDS))
  if (value.length > TAKE_COMMANDS_MOST) throw new Refusal(SAYS.tooManyCommands)
  return rowsInOrder(value, 'commands', counted, (row, last, at) => commandRead(row, last, length, at))
}

/* ------------------------------------------------------------------ the hover */

/** What a row of the hover holds: its time and the ids of the shape, of the connector and of the picked loop. The id of a lit loop and that of a band stand after them. */
const HOVER_ROW = 4

/** An id of a row of the hover: the empty text where there is none. */
const idOrEmpty: Read<ID | null> = (value) => (value === '' ? null : id(value))

/** An entry of the hover as its row: its time alone where it names nothing, a fifth place for its lit loop only where one is lit or a sixth follows, and a sixth for its band only where there is one. */
function hoverWritten({ ms, is }: At<Hover>): unknown[] {
  if (!holdsHover(is)) return [ms]
  const row = [ms, is.nodeId ?? '', is.edgeId ?? '', is.loopId ?? '']
  if (is.bandId !== undefined) return [...row, is.litLoopId ?? '', is.bandId]
  return is.litLoopId === undefined ? row : [...row, is.litLoopId]
}

/**
 * The entry of a row of the hover. Its time is a whole millisecond, not before the row before it and not after
 * the end of the take. Each of its ids is held to what an id may be and to nothing else: one that the drawing
 * does not hold is kept. A row of five names a lit loop in its fifth place, read as the three before it, and one of
 * six the band under the pointer in its sixth: what is no id there is read as no band. The entry of a row that
 * names none has no key of it. The entry is made here, so nothing of the text is kept as it came. What a row holds
 * after its six is passed over.
 */
function hoverEntryRead(row: unknown, last: number, length: number, at: number): At<Hover> {
  const part = hoverSaid(at)
  if (!Array.isArray(row) || (row.length !== 1 && row.length < HOVER_ROW)) throw new Refusal(SAYS.damaged(part))
  const [time, shape, connector, loop, lit, under] = row as unknown[]
  // A text may write nought with a minus sign: it is the nought of a take.
  const ms = rowTime(time, last, length, part, wholeFrom) + 0
  if (row.length === 1) return { ms, is: { nodeId: null, edgeId: null, loopId: null } }
  const litLoopId = row.length > HOVER_ROW ? need(idOrEmpty(lit), part) : null
  const band = idOrEmpty(under)
  return { ms, is: { nodeId: need(idOrEmpty(shape), part), edgeId: need(idOrEmpty(connector), part), loopId: need(idOrEmpty(loop), part), ...(litLoopId !== null && { litLoopId }), ...(band !== NOT && band !== null && { bandId: band }) } }
}

/** The track of the hover of a text: a list of no more rows than a take holds entries, which is asked before a row is read; each row read as `hoverEntryRead` reads it. */
function hoverRead(value: unknown, length: number, counted?: Counted): Array<At<Hover>> {
  if (!Array.isArray(value)) throw new Refusal(SAYS.damaged(HOVER))
  if (value.length > TAKE_HOVER_MOST) throw new Refusal(SAYS.tooManyHovers)
  return rowsInOrder(value, 'hover', counted, (row, last, at) => hoverEntryRead(row, last, length, at))
}

/* ------------------------------------------------------------------ the layer in hand */

/** What a row of the layer in hand holds: its time and the id of the layer. */
const LAYER_ROW = 2

/** An entry of the layer in hand as its row: nothing of what else the entry carries. */
const layerWritten = ({ ms, is }: At<ID>): unknown[] => [ms, is]

/**
 * The track of the layer in hand of a text: a list of no more rows than a take holds entries, which is asked
 * before a row is read. The time of a row is a whole millisecond, not before the row before it and not after the
 * end of the take; its id is held to what an id may be and to nothing else: one that the drawing does not hold
 * is kept. What a row holds after its two is passed over.
 */
function layerRead(value: unknown, length: number, counted?: Counted): Array<At<ID>> {
  if (!Array.isArray(value) || value.length > TAKE_LAYER_MOST) throw new Refusal(SAYS.damaged(LAYER))
  return rowsInOrder(value, 'layer', counted, (row, last) => {
    if (!Array.isArray(row) || row.length < LAYER_ROW) throw new Refusal(SAYS.damaged(LAYER))
    // A text may write nought with a minus sign: it is the nought of a take.
    return { ms: rowTime(row[0], last, length, LAYER, wholeFrom) + 0, is: need(id(row[1]), LAYER) }
  })
}

/* ------------------------------------------------------------------ what came to stand and went */

/**
 * The track of what stood of a text, a list of no more rows than a take holds entries, which is asked before a row
 * is read. The time of a row is a whole millisecond, not before the row before it and not after the end of the
 * take; a row of its time alone says that nothing stands; `is` reads what every other row names.
 */
function standingRead<T>(value: unknown, length: number, work: TakeWork, part: string, counted: Counted | undefined, is: (row: readonly unknown[]) => T): Array<At<T | null>> {
  if (!Array.isArray(value) || value.length > TAKE_STANDING_MOST) throw new Refusal(SAYS.damaged(part))
  return rowsInOrder(value, work, counted, (row, last) => {
    if (!Array.isArray(row)) throw new Refusal(SAYS.damaged(part))
    // A text may write nought with a minus sign: it is the nought of a take.
    return { ms: rowTime(row[0], last, length, part, wholeFrom) + 0, is: row.length === 1 ? null : is(row) }
  })
}

/** The kinds of item that a card is for, each by its place: a row says the number. */
const CARD_KINDS = ['shape', 'connector'] as const
const cardStands = oneOf<CardStands>({ corner: true, beside: true })

/** An entry of the card as its row: its time alone where no card stands. */
const cardWritten = ({ ms, is }: At<CardNoted | null>): unknown[] => (is ? [ms, CARD_KINDS.indexOf(is.kind), is.id, is.stands, is.neighbour ?? ''] : [ms])

/** The track of the card of a text. Its ids are held to what an id may be and to nothing else: one that the drawing does not hold is kept. What a row holds after its five is passed over. */
const cardRead = (value: unknown, length: number, counted?: Counted): Array<At<CardNoted | null>> =>
  standingRead(value, length, 'card', CARD, counted, ([, kind, item, stands, neighbour]) => ({
    kind: CARD_KINDS[need(bit(kind), CARD)],
    id: need(id(item), CARD),
    stands: need(cardStands(stands), CARD),
    neighbour: need(idOrEmpty(neighbour), CARD),
  }))

/** An entry of the small model as its row: its time alone where none stands. */
const modelWritten = ({ ms, is }: At<ModelNoted | null>): unknown[] => (is ? [ms, is.shape, is.inHand ? 1 : 0] : [ms])

/** The track of the small model of a text. Its ids are held as those of the card. What a row holds after its three is passed over. */
const modelRead = (value: unknown, length: number, counted?: Counted): Array<At<ModelNoted | null>> =>
  standingRead(value, length, 'model', MODEL, counted, ([, shape, inHand]) => ({ shape: need(id(shape), MODEL), inHand: need(bit(inHand), MODEL) === 1 }))

/* ------------------------------------------------------------------ how strong each layer was */

/** What a layer of a row of the strengths holds: its id and its fade, and where one is not whole how far it is revealed. */
const STRENGTH_SHORT = 3
const STRENGTH_LONG = 5

/** An entry of the strengths as its row: its time, and a list for each layer that it names. */
const strengthsWritten = ({ ms, is }: At<readonly LayerStrength[]>): unknown[] => [
  ms,
  ...is.map(({ layer, fade, fadeTo, shown, shownTo }) => (shown === 1 && shownTo === 1 ? [layer, fade, fadeTo] : [layer, fade, fadeTo, shown, shownTo])),
]

/** One layer of a row, its id held to what an id may be and to nothing else: one that the drawing does not hold is kept. */
function strengthRead(value: unknown): LayerStrength {
  if (!Array.isArray(value) || (value.length !== STRENGTH_SHORT && value.length !== STRENGTH_LONG)) throw new Refusal(SAYS.damaged(STRENGTHS))
  const [layer, fade, fadeTo, shown = 1, shownTo = 1] = value as unknown[]
  const strength = (one: unknown): number => need(share(one), STRENGTHS) + 0
  return { layer: need(id(layer), STRENGTHS), fade: strength(fade), fadeTo: strength(fadeTo), shown: strength(shown), shownTo: strength(shownTo) }
}

/** The track of the strengths of a text: its rows, the layers of a row and all the layers together are counted before a layer is read. */
function strengthsRead(value: unknown, length: number, counted?: Counted): Array<At<readonly LayerStrength[]>> {
  if (!Array.isArray(value) || value.length > TAKE_STRENGTHS_MOST) throw new Refusal(SAYS.damaged(STRENGTHS))
  const layersHeld = heldTo(TAKE_STRENGTH_LAYERS_MOST, 'strengths', 'reads', counted)
  return rowsInOrder(value, 'strengths', counted, (row, last) => {
    if (!Array.isArray(row) || row.length - 1 > LIMITS.layers) throw new Refusal(SAYS.damaged(STRENGTHS))
    // A text may write nought with a minus sign: it is the nought of a take.
    const ms = rowTime(row[0], last, length, STRENGTHS, wholeFrom) + 0
    layersHeld(row.length - 1, () => SAYS.damaged(STRENGTHS))
    const is = Array.from(row.slice(1), strengthRead)
    if (new Set(is.map(({ layer }) => layer)).size < is.length) throw new Refusal(SAYS.damaged(STRENGTHS))
    return { ms, is }
  })
}

/* ------------------------------------------------------------------ a track that a take can do without */

/** The reader of a track that answers none where the track is not as it is written: the take is never refused for it. */
const orNoTrack =
  <Entry>(rowsRead: (value: unknown, length: number, counted?: Counted) => Entry[]) =>
  (value: unknown, length: number, counted?: Counted): Entry[] => {
    try {
      return rowsRead(value, length, counted)
    } catch (error) {
      if (error instanceof Refusal) return []
      throw error
    }
  }

/* ------------------------------------------------------------------ a track under a key of its own */

/** The parts of a take that stand in its text under a key of their own: all but what its head, its start and its events hold. */
type TrackKey = Exclude<keyof Take, 'head' | 'drawing' | 'pose' | 'look' | 'states' | 'poses' | 'looks' | 'flow' | 'length' | 'full'>
type LaterKey = Exclude<TrackKey, 'pointer'>
type EntryOf<Key extends TrackKey> = NonNullable<Take[Key]>[number]
type TrackReader<Entry> = (rows: unknown, length: number, counted?: Counted) => Entry[]

interface LaterTrack<Entry> {
  readonly row: (entry: Entry) => unknown
  /** The reader that refuses what is not as it is written: the writer asks it too, before it lays a row. */
  readonly read: TrackReader<Entry>
  /** What a track that is not as it is written does to the take of a text. */
  readonly whenWrong: 'refuses the take' | 'is left out'
}

/**
 * The tracks after the pointer, each by its key. Their order here is their order in the text, and the order in
 * which they are given what room the text has left.
 */
const LATER: { readonly [Key in LaterKey]: LaterTrack<EntryOf<Key>> } = {
  selection: { row: selectedWritten, read: selectionRead, whenWrong: 'refuses the take' },
  commands: { row: commandWritten, read: commandsRead, whenWrong: 'refuses the take' },
  hover: { row: hoverWritten, read: hoverRead, whenWrong: 'refuses the take' },
  layer: { row: layerWritten, read: layerRead, whenWrong: 'is left out' },
  card: { row: cardWritten, read: cardRead, whenWrong: 'is left out' },
  model: { row: modelWritten, read: modelRead, whenWrong: 'is left out' },
  strengths: { row: strengthsWritten, read: strengthsRead, whenWrong: 'is left out' },
}
const LATER_KEYS = Object.keys(LATER) as LaterKey[]

/**
 * A track as it is laid after the pointer: its rows under a key of their own, read as the reader reads them
 * before they are a text. Nothing for a take that holds no entry, and nothing for a track that the reader does
 * not take: a take is never refused for such a track, it is written without it.
 */
function trackWritten<Key extends LaterKey>(key: Key, take: Take, length: number): string {
  const { row, read } = LATER[key]
  try {
    const rows = Array.from((take[key] ?? []) as ReadonlyArray<EntryOf<Key>>, row)
    read(rows, length)
    return rows.length > 0 ? `,${text(key)}:${text(rows)}` : ''
  } catch {
    return ''
  }
}

/** The tracks of a text, each under its key: no key where the text does not hold it, or where its track holds no entry. */
function tracksRead(raw: Raw, length: number, counted?: Counted): Pick<Take, TrackKey> {
  const under = <Entry>(key: TrackKey, read: TrackReader<Entry>): { [key: string]: Entry[] } => {
    const rows = own(raw, key)
    const track = rows === undefined ? [] : read(rows, length, counted)
    return track.length > 0 ? { [key]: track } : {}
  }
  const later = <Key extends LaterKey>(key: Key) => {
    const { read, whenWrong } = LATER[key]
    return under(key, whenWrong === 'is left out' ? orNoTrack(read) : read)
  }
  return Object.assign(under('pointer', pointerRead), ...LATER_KEYS.map(later)) as Pick<Take, TrackKey>
}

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
function laidOut(): { lay: (part: string) => void; fits: (part: string) => boolean; text: () => string } {
  const parts: string[] = []
  let bytes = 0
  return {
    lay(part) {
      bytes += bytesOf(part)
      if (bytes > TAKE_MOST_BYTES) throw new Refusal(SAYS.tooLarge('keeps'))
      parts.push(part)
    },
    fits: (part) => bytes + bytesOf(part) <= TAKE_MOST_BYTES,
    text: () => parts.join(''),
  }
}

/** The entries of the tracks of a take in the order of their times: at one time a state first, then a pose, then a way of looking, then what was asked of the flow. */
function* inOrder(take: Take, controls: ReadonlyArray<At<FlowControl>>): Generator<{ track: number; at: number; ms: number }> {
  const tracks: ReadonlyArray<ReadonlyArray<At<unknown>>> = [take.states, take.poses, take.looks, controls]
  const next = tracks.map(() => 0)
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
    const flow = take.flow && !standsStill(take.flow) ? take.flow : undefined
    const controls = flow?.controls ?? []
    if (controls.length > TAKE_CONTROLS_MOST) throw new Refusal(SAYS.tooManyControls('keeps'))
    const events = take.states.length + take.poses.length + take.looks.length + controls.length
    if (events > TAKE_MOST_EVENTS) throw new Refusal(SAYS.tooManyEvents(events, 'keeps'))
    const pointer = take.pointer ?? []
    if (pointer.length > TAKE_POINTER_MOST) throw new Refusal(SAYS.tooManyPointerPlaces('keeps'))
    const flowOf = flowReaders('keeps')
    const { noted: notedAtPress, ...head } = headOf({ made: beside.made, length: take.length, full: take.full, look: take.look, stage: beside.stage, ...take.head })
    const out = laidOut()
    const placesOf = heldTo(TAKE_MOST_PLACES, 'place', 'keeps')
    const partsHeld = heldTo(TAKE_MOST_PARTS, 'part', 'keeps')
    out.lay(`{"format":${text(markWritten('recording'))},"version":${VERSION},"head":${text({ name: take.drawing.name, ...head, ...notedAtPress })}`)
    out.lay(`,"start":{${whole(take.drawing, 0, partsHeld)},"pose":${text(need(orNull(pose)(take.pose), START))}`)
    if (flow) out.lay(`,"flow":${text(pressedOn(need(flowOf.atPress(atPressOf(flow)), START), take.drawing))}`)
    out.lay('},"events":[')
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
      (at: number): string => `"kind":"flow","control":${text(need(flowOf.control(controls[at].is), written))}`,
    ]
    for (const { track, at, ms } of inOrder(take, controls)) {
      last = timeOf(ms, last, written)
      out.lay(`${written === 0 ? '' : ','}{"ms":${text(last)},${bodies[track](at, last)}}`)
      written += 1
    }
    out.lay(']')
    let pointed = 0
    pointer.forEach((entry, at) => {
      const row = placeWritten(entry)
      pointed = placeRead(row, pointed, head.length, at).ms
      out.lay(`${at === 0 ? ',"pointer":[' : ','}${text(row)}`)
    })
    if (pointer.length > 0) out.lay(']')
    // The rows of a track after the pointer are laid in one piece where the text has room for them, and else not at all.
    for (const key of LATER_KEYS) {
      const rows = trackWritten(key, take, head.length)
      if (out.fits(`${rows}}`)) out.lay(rows)
    }
    out.lay('}')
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
  const flowOf = flowReaders('reads', counted)
  const flowAtPress = own(start, 'flow') === undefined ? undefined : need(flowOf.atPress(own(start, 'flow')), START)

  const states: Array<At<ArchDocument>> = []
  const poses: Array<At<CameraPose>> = []
  const looks: Array<At<TakeLook>> = []
  const controls: Array<At<FlowControl>> = []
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
    else if (kind === 'flow') {
      if (controls.length >= TAKE_CONTROLS_MOST) throw new Refusal(SAYS.tooManyControls('reads'))
      controls.push({ ms, is: controlOn(need(flowOf.control(own(event, 'control')), at), onStage) })
    } else {
      const next = turned(kind, event, ms, at)
      if (next === undefined) return
      onStage = next
      states.push({ ms, is: next })
    }
  })
  const tracks = tracksRead(raw, length, counted)
  const run = flowAtPress?.run ? runOn(flowAtPress.run, drawing) : null
  const flow: TakeFlow | undefined = flowAtPress || controls.length > 0 ? { run, playing: flowAtPress?.playing ?? false, controls } : undefined
  const take: Take = { ...(head && { head }), drawing, pose: poseAtPress, look: lookAtPress, states, poses, looks, ...(flow && { flow }), ...tracks, length, full }
  return { ok: true, take, made, ...(stage && { stage }) }
}

/**
 * The take of a text that `writeTake` wrote, or the sentence why it is not read. The text may come from
 * anybody: it is refused or read, and nothing else happens. `counted` is told of the work as it is done.
 */
export function readTake(written: string, counted?: Counted): TakeRead {
  return answered(() => read(written, counted), SAYS.notRead)
}
