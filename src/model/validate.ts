import { ART_LIMITS, parseArtwork, serializeArtwork } from '../art/parse'
import type { Artwork } from '../art/parse'
import { CLASSIC_THEME, packArtwork, themeArtId } from '../art/registry'
import { NAME } from '../name.mjs'
import { sideOnRotatedShape, tiedToStage } from '../geometry/stageSides'
import { readParts } from '../solid/parts'
import type { ShapeParts } from '../solid/parts'
import { baseOf, boxOfModel, solidOf } from '../solid/solid'
import { readFileRef, readShapeFile } from '../files/refs'
import { entryOf, readFiles, type FileTable } from '../files/table'
import { GLOW_BOUNDS } from '../look/glow'
import { INKS_DRAWN } from '../look/labelInks'
import {
  ARROW_HEADS,
  COMPARISONS,
  DASHES,
  DOERS,
  DRAWING_LOOKS,
  FATES,
  GRID_STYLES,
  HOLD_REASONS,
  ICON_MODES,
  LABEL_MODES,
  LINK_ROLES,
  LOADS,
  MARK_FORMS,
  MARK_KINDS,
  MEASURE_IDS,
  NODE_ROLES,
  NODE_ROUTINGS,
  PROJECTIONS,
  RECORDED_AS,
  RECORDED_DRAWN,
  RECORDED_FROM,
  RECORDED_UNKNOWN,
  RECORDED_WHAT,
  ROUTINGS,
  RUN_ENDINGS,
  RUN_OUTGREW,
  RUN_PARTS,
  RUN_SOURCES,
  SENDS,
  SHAPE_FONTS,
  SIDES,
  SPAN_KINDS,
  STATION_ROLES,
  WHAT_IF_MAKERS,
  WORKING_HOURS,
} from './choices'
import { earlierTextPlate, isHexColor } from './colors'
import { conceptById, conceptLook, createLayer, DEFAULT_EDGE_STYLE, DEFAULT_NODE_STYLE, DEFAULT_SETTINGS, isAwsIdAway, KINDS } from './defaults'
import type { ConceptSpec } from './defaults'
import { CONNECTOR_DRAWN, drawnOf, NO_MARK_COLOUR, SHAPE_DRAWN, withoutDrawn } from './drawn'
import type { DrawnNames } from './drawn'
import { flattenToRoot } from './diagrams'
import { DIM_AUTO, DIM_LEVEL } from './dimSetting'
import { readCover } from './cover'
import { readFactoryFolder } from './factoryFolder'
import { readDecisions } from './decisionsRead'
import { readToday, type Today } from './today'
import { orderedExplanation, withoutUnshown } from './explanation'
import { pictureAllowance, readExplanation } from './explanationRead'
import { DEFAULT_FACTORY_DOC, WORK_KINDS } from './factory'
import { CANVAS_RUN_WORDS, FILL_DIRECTION_USUAL, FILL_DIRECTIONS, FILL_RUN_WORDS } from './fillRun'
import { isMark, marksPattern, markWritten } from './formatMarks'
import { END_RISE_BOUNDS } from './geometry'
import { dropLooseWords } from './group'
import { HOME_LOOP_BEND_BY_MOST, HOME_LOOP_BENDS, HOME_LOOP_TRIPS, HOME_LOOP_WIDE, homeLoopBends, homeLoopBendsKey, homeLoopsOf, isHomeLoopWide, tallyHomeLoops, trueHomeLoop, trueHomeLoopBends } from './homeLoop'
import type { HomeLoopTrip, LostMember, NoHomeLoop } from './homeLoop'
import { newId } from './ids'
import { keepSheet, keepSheetBox, keepSheetGlow, keepSheetShape, keepSheetTint, SHEET_BOX_NAMES, SHEET_SHAPES, SHEET_TINT_BOUNDS, sheetBoxKept, sheetGlowTooFaint } from './layerSheet'
import type { SheetBox } from './layerSheet'
import { keepBeside } from './storey'
import { CLEANED_SAYS, cleanText, cutTo, insidePlainMarks } from './line'
import { isLinkText, LINK_MAX_LENGTH } from './linkedDiagram'
import { HEADS_SAID } from './headsSaid'
import { LINE_MEANINGS } from './lineMeaning'
import { isLoop, LOOP_LOGIC_KINDS } from './loopLogic'
import { MARK_THENS, MARK_WAYS, MOVIE_LIMITS, MOVIE_MODES, MOVIE_SHAPES, MOVIE_SPEEDS, MOVIE_VIEWPOINTS, movieNameAmong } from './movie'
import type { CameraMark, MarkAt, MarkFrame, MarkOrbit, MarkView, Movie, MovieAngle, PlaysRun, PlaysStory } from './movie'
import { saysNoStyleWord } from './noStyleWord'
import { canBeLater, cleanPhases, readItemPhases, readPhases } from './phases'
import type { FieldReader } from './phases'
import { PICTURE_TILE, PICTURE_WORDS } from './pictureFill'
import { isPrompt, PROMPT_IS } from './prompt'
import { RADIUS_BOUNDS } from './radiusWord'
import { ZONE_STRENGTH_BOUNDS, ZONE_STRENGTH_WORDS } from './zoneStrengths'
import { BRACKETS, TAB } from './zoneWords'
import { framesNamed, isAmount, isBandBow, isSankeyUnit, isSankeyWord, readSankeys, SANKEY_LIMITS, sankeyHandOf, sankeysMadeTrue, shapesNamed } from './sankey'
import type { SankeyRepair } from './sankey'
import { emptyName, isZone, LATER_KEYS, laterEntry, laterLetsIn, laterWritten, LOOK_LETS_IN, lookWritten, readDiffers, unknownInPlace, unknownInSize } from './shapeDiffers'
import type { DifferFields, DifferThing } from './shapeDiffers'
import { isStickyNote, readsAsMarkdown } from './noteDoc'
import { readNotePictures } from './noteDocPictures'
import type { PictureRoom } from './noteDocPictures'
import { isState, STATE_MAX_LENGTH, stateOf } from './shapeState'
import { wasSort } from './shapeWas'
import { ACCOUNT_ID_MAX_LENGTH, accountIdOf, isAccountId } from './accountId'
import { isCopiedShapeId } from '../packs/id'
import { keepFirstStartView, startViewOf } from './startView'
import { STEP_REF_LISTS, type StepRefList } from './stepFields'
import { asTextSizeField, TEXT_SIZE_BOUNDS, TEXT_SIZE_FIELD } from './textSize'
import type { AnchorSide, ArchDocument, AutoColor, CameraPose, Color, DiagramContent, DiagramFrame, DocSettings, EdgeEnd, EdgeFactory, EdgeFlow, EdgeItem, EdgeRef, EdgeStyle, Explanation, FactoryDoc, FactoryRun, HomeLoop, HomeLoopBendPoint, ID, InsidePlace, KindChoice, LaterShape, Layer, NodeFactory, NodeItem, NodeRef, NodeSim, NodeStyle, Phase, RecordedFacts, RunItem, RunMark, RunSpan, RunSummary, RunTotals, Sankey, SankeyHand, SavedView, Scenario, ScenarioChange, ScenarioCheck, ScenarioClock, ScenarioStart, ScenarioStep, ShapeKind, ShapeWas, SimSettings, Size3, StationTotals, StepHop, StepLight, StepLook, SubDiagram, TimeSplit, Vec2, WasSort, WhatIf, WorkKind, WorkMark } from './types'
import { laidOutByLetters, laidOutCounts, type WrittenCounts } from './writtenLength'

/**
 * Reading and writing documents safely.
 *
 * `parseDocument` is the single gate through which outside data (a file, the autosave, pasted text) becomes an
 * `ArchDocument`. Everything behind it may assume the document is well formed: every field present and of the
 * right type, numbers finite and in range, colours valid, ids unique, every reference pointing at something.
 *
 * It refuses (throws `DocumentError`) only when the input is not a Superglass document at all. Anything else it
 * repairs, and says so: one short warning per repair.
 *
 * A document is its main diagram plus the diagrams its shapes explode into (`diagrams`). Each of those is read
 * exactly as the main one is. A file always holds the main diagram on top: `serializeDocument` writes it that way
 * whichever diagram is open on the stage, and `parseDocument` never returns a document with another one open.
 *
 * The AI factory parts (what a shape and a connector do in a run, and the document's scenarios, kinds of work,
 * office hours and kept runs) are read the same way, to the limits in `FACTORY_LIMITS`, and refuse a document
 * only for holding too many hops, starts or shapes brought onto the stage in all: see "AI factory" below. A run
 * in a file of its own goes through `parseRun` and `serializeRun`, at the end of this file, and the summary of
 * one through `readSummary`: a record of what happened, which is opened as it was written or not at all.
 *
 * Nothing here trusts the input. Values are read as own properties of the objects in the file, one known field at
 * a time, and copied into fresh objects, so a hostile file can neither smuggle properties in nor reach
 * `Object.prototype`; a property that this build does not know stays only where `keptAsWritten` keeps it, a short
 * plain value under a plain name. The one value that is markup, the artwork a shape may carry as text, is never kept as it
 * was written: it is read by the artwork parser and written out again from what that understood (see
 * `ArtworkTexts`).
 */

export const DOCUMENT_FORMAT = markWritten('drawing')
/** The format version this build writes, and the newest it can read. */
export const DOCUMENT_VERSION = 1

/** Sanity limits. A document beyond the collection limits is refused; over-long text is shortened. */
export const LIMITS = {
  /** Shapes in the whole document: the main diagram's and those of every diagram inside a shape, together. */
  nodes: 20_000,
  /** Connectors in the whole document, counted the same way. */
  edges: 40_000,
  /** Diagrams inside shapes. Far more than a document can use: each needs a shape to open it. */
  diagrams: 1_000,
  /** Loops of any one diagram (model/homeLoop.ts). Of too many, the first are kept. */
  loops: 2_000,
  /** Loops in the whole document, counted as its shapes are. Of too many, the first are kept. */
  loopsInAll: 20_000,
  /** Shapes that one loop passes between its home and its end, both trips together. Of too many, the first are kept. */
  loopMembers: 6,
  /** Points that bend one side of a loop. Of too many, the first are kept. */
  loopBends: 6,
  /** Explanations in the whole document: a tenth of the shapes it may hold. Of too many, the first are kept. */
  explanations: 2_000,
  /**
   * Characters of the pictures of all explanations together, as embedded, and of the pictures of sticky notes
   * with them (./noteDocPictures.ts). A picture past it is left out: never a refusal.
   */
  explanationPictures: 20_000_000,
  /** Layers of any one diagram. */
  layers: 200,
  /** Saved views of any one diagram. */
  views: 200,
  /** Bend points per connector. */
  waypoints: 200,
  /** Characters in a shape or connector label. */
  label: 10_000,
  /** Characters in a diagram, layer or saved-view name. */
  name: 200,
  /**
   * Characters in the artwork text of one shape (`artSvg`), as written and as kept: the artwork parser's own
   * limit, so whatever the app accepts as artwork anywhere, a document keeps.
   */
  artwork: ART_LIMITS.text,
  /**
   * Characters of JSON text. The artwork text of all shapes together is held to it as well, however the
   * document arrives: more than this could not be written to a file and read back.
   */
  text: 100 * 1024 * 1024,
  /** Phases of a drawing (model/phases.ts). Of too many, the first are kept. */
  phases: 12,
  /** Characters in a phase's name. */
  phaseName: 40,
  /** Characters in what a phase is about. */
  phaseAbout: 200,
  /** Changes of one phase: as many as a what-if may hold. */
  phaseChanges: 40,
  /**
   * Properties that this build does not know and one object keeps as written (`keptAsWritten`): of too many, the
   * first are kept. Then the characters in the name of one, and in its value when that is text.
   */
  keptProperties: 24,
  keptName: 40,
  keptText: 200,
  /** Warnings kept as text; `repairs` keeps counting past this. */
  warnings: 200,
} as const

/**
 * The most bytes of a file whose text is held to so many characters (`LIMITS.text`, `RUN_LIMITS.text`). A
 * character is three bytes of a file at the most, so every text within the characters is a file within these
 * bytes, and a file of more bytes holds no text that is taken: it is refused by its size, before it is read.
 */
export const mostFileBytes = (characters: number): number => 3 * characters

/**
 * Furthest a coordinate (or a rotation, in degrees) may be from zero: far beyond any real diagram, small enough to
 * stay exact in 3D. Exported, like `EXTENT` and `LIMITS`, so that an editor can refuse what a file may not hold.
 */
export const WORLD = 1_000_000
/** Largest footprint side, height or lift. */
export const EXTENT = 100_000
/** Furthest a saved camera may sit from the origin. */
export const CAMERA = 10_000_000
/** The least zoom of a saved camera. */
export const CAMERA_LEAST_ZOOM = 0.0001

/**
 * The limits of the AI factory parts of a document (docs/design/ai-factory-core.md, 2.5, and the first revision,
 * docs/design/ai-factory-spec.md, 3.3). Exported, like `LIMITS`, so that an editor or an operation can refuse
 * what a file may not hold. Past a limit a number is clamped, a text is shortened and a list keeps its first
 * entries (the kept runs: the latest), each with a warning. Five of them refuse a document, as the totals of
 * shapes and connectors do: `hopsInAll`, `startsInAll`, `showsInAll`, `looksInAll` and `lightsInAll`.
 */
export const FACTORY_LIMITS = {
  /**
   * The longest time, in seconds: a year, as a run counts one. It is the longest the engine lets a run last
   * (`ENGINE_LIMITS.seconds`, 366 days), so that no time a run can reach is beyond what a document can say.
   */
  seconds: 366 * 86_400,
  /** How many a shape handles at once. */
  workers: 100_000,
  /** Pieces of work a shape may hold or gather, or a scenario may send at one moment. */
  work: 100_000,
  /** Times a visit makes a call (`times`), or a piece of work may come back to a shape (`laps`). */
  times: 1_000,
  /** Dollars: what a visit or an hour costs, a budget. */
  money: 1_000_000_000,
  /** Tokens one visit uses. */
  tokens: 1_000_000_000,
  /** The ways a visit to one shape can end. */
  outcomes: 8,
  /** Characters in the name of an outcome: letters, digits or spaces, the first a letter. */
  outcomeName: 24,
  /** Things said about one shape, the characters in the name of one, and in what is said. */
  facts: 24,
  factName: 40,
  factValue: 200,
  scenarios: 100,
  /** In one scenario. */
  steps: 400,
  changes: 100,
  starts: 10_000,
  expects: 100,
  /** Connectors travelled in one step. */
  hops: 100,
  /**
   * Hops and starts in the whole document, over all its scenarios, counted before any of the AI factory part is
   * read (as shapes and connectors are counted): a document that holds more is refused as too large. A document
   * at every limit of one scenario would otherwise be longer than a file may be (`LIMITS.text`).
   */
  hopsInAll: 200_000,
  startsInAll: 200_000,
  /** Characters in what a start calls its piece of work ("Acme, March close"): one line. */
  startLabel: 80,
  /** Shapes one step brings onto the stage (`ScenarioStep.shows`). */
  shows: 200,
  /**
   * Shapes the steps of all scenarios bring onto the stage, in the whole document: counted before any of the AI
   * factory part is read and refused past it, as hops and starts are (`hopsInAll`) and for the same reason. A
   * hundred scenarios of 400 steps of 200 would be eight million references, and what is written of them is
   * longer than a file may be (`LIMITS.text`).
   */
  showsInAll: 200_000,
  /** Looks of shapes that one step holds (`ScenarioStep.looks`). */
  looks: 200,
  /** Looks of shapes that the steps of all scenarios hold, in the whole document: counted and refused as `showsInAll` is, and for the same reason. */
  looksInAll: 200_000,
  /** Shapes and connectors that one step names as taking part beside the work (`ScenarioStep.lights`). */
  lights: 200,
  /** Those of the steps of all scenarios, in the whole document: counted and refused as `showsInAll` is, and for the same reason. */
  lightsInAll: 200_000,
  /**
   * The most a hand-off's `share` may be. It is a weight among the hand-offs that leave a shape, as a connector's
   * weight is in Basic; only a call's `share` (the share of visits that make the call) is held to 0 to 1.
   */
  weight: 100,
  /** Changes to try on one scenario (its what-ifs), the changes in one of them, and the characters in its name. */
  whatIfs: 24,
  whatIfChanges: 40,
  whatIfName: 60,
  /** The document's own kinds of work. */
  kinds: 60,
  /** Runs kept to compare with. */
  kept: 20,
  /** Characters in what a scenario is about, a caption, the reason for a change, an expectation in words. */
  text: 2_000,
  /** The largest number a record of a run may hold: a count, a time added up, money, tokens. */
  record: 1e15,
} as const

/**
 * Why a document was refused. For callers that word the refusal themselves (the app's toasts say what the file
 * is and what to do instead); the `message` names the exact reason and is what a terminal or a log shows.
 */
export type DocumentErrorKind =
  /** There is nothing in it. */
  | 'empty'
  /** Text that is not JSON, and does not begin as a saved diagram does: some other kind of file. */
  | 'not-json'
  /** Text that begins as a saved diagram does and is not valid JSON: a diagram cut short, or edited badly. */
  | 'damaged'
  /** JSON that is not a Superglass document: not an object, or without a diagram's `"format"` marker. */
  | 'not-a-diagram'
  /** Written by a newer version of Superglass than this one. */
  | 'newer'
  /** A format version that can no longer be upgraded. */
  | 'outdated'
  /** More text, shapes, connectors, layers, views or artwork than Superglass opens, or more hops, starts or shapes brought onto the stage in its scenarios. */
  | 'too-large'
  /** Reading it failed for a reason of its own (only with input that never was JSON). */
  | 'unreadable'

/** Thrown when the input cannot be opened as a diagram. The message is written for the person opening the file. */
export class DocumentError extends Error {
  readonly kind: DocumentErrorKind

  constructor(message: string, kind: DocumentErrorKind) {
    super(message)
    this.name = 'DocumentError'
    this.kind = kind
  }
}

export interface ParsedDocument {
  doc: ArchDocument
  /** One short sentence per repair, in the order they were made (at most `LIMITS.warnings` of them). */
  warnings: string[]
  /** How many repairs were made. Equals `warnings.length` unless the file was so broken that the list was cut. */
  repairs: number
  /**
   * The names of the properties that this build does not know and kept as written (`keptAsWritten`), anywhere in
   * the document: each name once, in the order of the names, and never a value. Keeping one is no repair and no
   * warning; a door that prints the sentences of a reading names them in one line. Every name is here, however
   * many: a door says them through `keptNamed`.
   */
  kept: string[]
  /**
   * True where the factory part of the file held `picture`, the key of an older copy of the app, as true. The key
   * is looked at once and nothing of it is kept. Absent everywhere else.
   */
  oldQuietKey?: true
  /** The connectors of the main diagram whose bend the reading left out (`readBand`), by their ids: `BENDS_CLEARED_AT_MOST` and one more at the most, absent where none. */
  bendsLeftOut?: ID[]
  /**
   * How many things the file says that a write of the drawing as it was read would not say to the letter, beside
   * the bends left out (`saidAndNotLaid`). Counted only where the bends left out are few enough to be cleared and
   * nothing else was repaired: only then is it asked. Absent everywhere else, and where the count is nought.
   */
  notLaidAsSaid?: number
}

/** How many bends that a reading left out one batch clears from the file; a reading names one more, so that more is known as more. */
export const BENDS_CLEARED_AT_MOST = 12

/** How many of the names that a reading kept a door says, in a line or in the list of an answer: the first ones in their order. The rest are counted. */
export const KEPT_NAMED = 50

/** The names that a reading kept as a door says them: the first `KEPT_NAMED` in their order, and how many there are in all. */
export interface KeptNamed {
  keptProperties: string[]
  keptPropertiesCount: number
}

/** `ParsedDocument.kept` as a door says it: what is said stays short, however many names a file holds. */
export function keptNamed(kept: readonly string[]): KeptNamed {
  return { keptProperties: kept.slice(0, KEPT_NAMED), keptPropertiesCount: kept.length }
}

/* ------------------------------------------------------------------ helpers */

type Raw = Record<string, unknown>

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** An own property, with JSON `null` read as "not there". Never follows the prototype chain. */
function own(raw: Raw, key: string): unknown {
  const value = Object.hasOwn(raw, key) ? raw[key] : undefined
  return value === null ? undefined : value
}

/**
 * What no sentence carries, and no text that is kept without being known: controls of both kinds, the separators
 * that break a line, and every mark that no eye sees. Those are the format marks (a zero-width space or joiner, a
 * byte-order mark, a mark that turns the direction of text, a tag character), the marks that a reader of text
 * passes over (a soft hyphen, a filler, a variation selector) and the marks of private use. They are asked for
 * by property, so that every mark of these kinds is among them. A sentence goes to a terminal and to an agent
 * as it is. A label is not held to this: it keeps the text that a person wrote.
 */
const NEVER_SAID = /[\p{Cc}\p{Cf}\p{Co}\p{Default_Ignorable_Code_Point}\u2028\u2029]/gu

/** A string quoted for a warning: short, on one line and between marks that it cannot close, whatever the file contained. */
function quote(text: string): string {
  const short = text.length > 40 ? `${cutTo(text, 40)}…` : text
  return `"${insidePlainMarks(short.replace(NEVER_SAID, ' '))}"`
}

/** A value named for a warning. */
function describe(value: unknown): string {
  if (typeof value === 'string') return quote(value)
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  if (value === null || value === undefined) return 'empty'
  if (Array.isArray(value)) return 'a list'
  return typeof value === 'object' ? 'an object' : `a ${typeof value}`
}

/** A count as a sentence writes it, with its comma: 20,000. The one place of that figure for the model and its doors. */
export function count(n: number): string {
  return n.toLocaleString('en-US')
}

/** So many characters, in words: `1 character`, `24 characters`. */
function characters(n: number): string {
  return `${count(n)} ${n === 1 ? 'character' : 'characters'}`
}

/** `"a"`, `"a" and "b"`, `"a", "b" and "c"`; long lists end in "and 4 more". */
function listOf(names: readonly string[]): string {
  const shown = names.slice(0, 6).map((n) => `"${n}"`)
  if (names.length > shown.length) return `${shown.join(', ')} and ${names.length - shown.length} more`
  if (shown.length <= 1) return shown.join('')
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`
}

/** Collects the warnings of one parse. */
class Report {
  readonly warnings: string[] = []
  repairs = 0
  /** How many of the repairs were no more than a property nobody knows being left out. */
  unknown = 0
  /** The names of the properties nobody knows that were kept as written, each once. */
  readonly kept = new Set<string>()
  /** Whether the factory part held the key of an older copy of the app as true (`ParsedDocument.oldQuietKey`). */
  oldQuietKey = false
  /** How many values kept from before a drawing look could not be read, and the first of them (`readDrawn`). */
  wrongDrawn = 0
  firstWrongDrawn = ''
  /**
   * Which diagram is being read, in the words that follow the name of one of its items: nothing for the main
   * diagram, ` in diagram "g_orders"` for a diagram inside a shape. Ids are unique within one diagram only, so
   * `Shape "n_a"` alone would not say which shape is meant.
   */
  within = ''
  /** The connectors of the main diagram whose bend was left out (`ParsedDocument.bendsLeftOut`). */
  readonly bendsLeftOut: ID[] = []
  private readonly seen = new Set<string>()

  add(message: string): void {
    this.repairs++
    if (this.warnings.length < LIMITS.warnings) this.warnings.push(message)
  }

  /** A bend of this connector was left out: named where the main diagram is being read and the list has room. */
  bendLeftOut(connector: ID): void {
    if (this.within === '' && this.bendsLeftOut.length <= BENDS_CLEARED_AT_MOST) this.bendsLeftOut.push(connector)
  }

  /** For a problem that would otherwise be reported on every item (the same unknown property on 500 shapes). */
  once(key: string, message: string): void {
    if (this.seen.has(key)) return
    this.seen.add(key)
    this.add(message)
  }

  /** A property of `noun` that the model does not define: left out, and said once for each kind of object. */
  unknownProperty(noun: string, key: string): void {
    if (this.seen.has(`${noun}\n${key}`)) return
    this.unknown++
    this.once(`${noun}\n${key}`, `Ignored the unknown property ${quote(key)} on ${noun}.`)
  }
}

/* ----------------------------------------------------------------- coercers */

/**
 * The verdict on one value: usable as it is, usable after a fix (`note` says which), or unusable (`note` says why).
 * Notes are sentence fragments that follow the field name: `was 5, limited to 1`.
 */
type Outcome<T> = { ok: true; value: T; note?: string } | { ok: false; note: string }
type Coerce<T> = (value: unknown) => Outcome<T>

/** A finite number, clamped into [min, max]. Numbers written as text ("12") are accepted. */
function number(min: number, max: number): Coerce<number> {
  return (value) => {
    let n: number
    let note: string | undefined
    if (typeof value === 'number') n = value
    else if (typeof value === 'string' && value.trim() !== '') {
      n = Number(value)
      note = `was the text ${quote(value)}, read as a number`
    } else return { ok: false, note: `was ${describe(value)}, not a number` }
    if (!Number.isFinite(n)) return { ok: false, note: `was ${describe(value)}, not a usable number` }
    // Negative zero is written as "0" (JSON has no other way), so it is read as zero: what is kept in memory is
    // then exactly what a file gives back.
    if (n === 0) n = 0
    // A text is said as it was written: the number that it reads as (16 for "0x10") is not what the file says.
    const was = typeof value === 'string' ? `the text ${quote(value)}` : String(n)
    if (n < min) return { ok: true, value: min, note: `was ${was}, raised to ${min}` }
    if (n > max) return { ok: true, value: max, note: `was ${was}, limited to ${max}` }
    return { ok: true, value: n, note }
  }
}

/** A number that is taken only between those bounds: one outside them is refused, not brought to the nearer bound. */
function numberWithin(min: number, max: number): Coerce<number> {
  const any = number(Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY)
  return (value) => {
    const read = any(value)
    if (!read.ok || (read.value >= min && read.value <= max)) return read
    return { ok: false, note: `was ${describe(value)}, not a number from ${min} to ${max}` }
  }
}

/**
 * A number that is read without `number` (a bend point, a camera's position, the number an item of a run goes
 * by), as a file gives it back: negative zero is zero here too, for the reason `number` gives.
 */
function asWritten(n: number): number {
  return n === 0 ? 0 : n
}

/**
 * A whole number in [min, max] (both whole): read as `number` reads one, and a fraction rounded to the nearest
 * whole number. What was more than nothing never becomes 0, which says "no limit" where workers, a line, a batch
 * and laps are counted.
 */
function whole(min: number, max: number): Coerce<number> {
  const read = number(min, max)
  return (value) => {
    const outcome = read(value)
    if (!outcome.ok || Number.isInteger(outcome.value)) return outcome
    const nearest = Math.round(outcome.value)
    const rounded = nearest === 0 ? (outcome.value > 0 ? 1 : 0) : nearest
    return { ok: true, value: rounded, note: `was ${outcome.value}, rounded to ${rounded}` }
  }
}

/** A drawing's own level of the step back: a share within its bounds; the word "auto" is itself, and is kept as nothing said. */
const dimSetting: Coerce<number | typeof DIM_AUTO> = (value) => (value === DIM_AUTO ? { ok: true, value } : number(DIM_LEVEL.least, DIM_LEVEL.most)(value))
/** The size of a text: of the name of a shape, of the text on a connector, of the text on the connectors of a drawing. */
const textSize = number(TEXT_SIZE_BOUNDS.least, TEXT_SIZE_BOUNDS.most)
/**
 * The size that a drawing says for the text on its shapes: a number that the field of that size could have
 * written. One with more decimals than the field shows is rounded to them, and one that the field does not take
 * is left out: the drawing then stands at the usual size, and the next number typed resizes every text by a
 * share that the field can take back.
 */
const asTheFieldWrites: Coerce<number> = (value) => {
  const read = number(-Infinity, Infinity)(value)
  if (!read.ok) return read
  const written = asTextSizeField(read.value)
  if (written === undefined) return { ok: false, note: `was ${describe(value)}, not a number from ${TEXT_SIZE_FIELD.least} to ${TEXT_SIZE_FIELD.most}` }
  return written === read.value ? read : { ok: true, value: written, note: `was ${read.value}, rounded to ${written}` }
}

const boolean: Coerce<boolean> = (value) => {
  if (typeof value === 'boolean') return { ok: true, value }
  if (value === 1 || value === 'true') return { ok: true, value: true, note: `was ${describe(value)}, read as true` }
  if (value === 0 || value === 'false') return { ok: true, value: false, note: `was ${describe(value)}, read as false` }
  return { ok: false, note: `was ${describe(value)}, not true or false` }
}

// How a text is cleaned lives in a leaf of its own (line.ts); it is handed on here for the many that read it from the validator.
export { cleanText }

/** What a file wrote where it means text, as it stands: a number or a boolean is read as its text. */
const writtenText: Coerce<string> = (value) => {
  if (typeof value === 'string') return { ok: true, value }
  if (typeof value === 'number' || typeof value === 'boolean') return { ok: true, value: String(value), note: `was ${String(value)}, read as text` }
  return { ok: false, note: `was ${describe(value)}, not text` }
}

/**
 * Plain text. `label` keeps line breaks and may be empty; `name` is a single non-empty line; `line` is a single
 * line that may be empty. Numbers and booleans are read as their text.
 */
function text(maxLength: number, mode: 'label' | 'name' | 'line'): Coerce<string> {
  return (value) => {
    const written = writtenText(value)
    if (!written.ok) return written
    const raw = written.value
    let note = written.note

    let out = cleanText(raw, mode)
    if (out !== raw) note = CLEANED_SAYS
    if (out.length > maxLength) {
      out = cutTo(out, maxLength)
      note = `was too long, shortened to ${characters(maxLength)}`
    }
    if (mode === 'name' && out.trim() === '') return { ok: false, note: 'was empty' }
    return { ok: true, value: out, note }
  }
}

/**
 * A short text of a shape on one line, as `kept` keeps it (undefined where it says nothing). What `kept` takes
 * off its two ends is taken off before it is measured, and a text that says nothing is left out as an empty one.
 * Only a text that is over `most` characters is cut, as a label is. `written` reads what the file wrote before `kept`
 * does: as a line of a file, unless `kept` alone is to read it.
 */
function keptShort(kept: (written: string) => string | undefined, most: number, written: Coerce<string> = text(Number.MAX_SAFE_INTEGER, 'line')): Coerce<string> {
  return (value) => {
    const read = written(value)
    if (!read.ok) return read
    const whole = kept(read.value)
    if (whole === undefined) return { ok: false, note: 'was empty' }
    if (whole.length <= most) return { ok: true, value: whole, note: read.note ?? (whole === read.value.trim() ? undefined : CLEANED_SAYS) }
    const first = cutTo(whole, most)
    const cut = kept(first)
    if (cut === undefined) return { ok: false, note: `was too long, and its first ${characters(first.length)} show nothing` }
    return { ok: true, value: cut, note: `was too long, shortened to ${characters(cut.length)}` }
  }
}

/** The state of a shape: a word of 24 characters at the most. */
const stateText = keptShort(stateOf, STATE_MAX_LENGTH)

/**
 * The account id of a shape: 40 characters at the most. `accountIdOf` alone reads what was written, as an
 * operation does, so a text is kept as the same id whichever of the two brings it.
 */
const accountIdText = keptShort(accountIdOf, ACCOUNT_ID_MAX_LENGTH, writtenText)

/**
 * The state that a shape of a file names, read as a file's is and with no word: for whoever reads a shape that
 * is not in a file (a copied text). Undefined where the value gives no state.
 */
export function readState(value: unknown): string | undefined {
  const read = stateText(value)
  return read.ok && isState(read.value) ? read.value : undefined
}

/** The account id that a shape of a file names, read as `readState` reads a state. */
export function readAccountId(value: unknown): string | undefined {
  const read = accountIdText(value)
  return read.ok && isAccountId(read.value) ? read.value : undefined
}

/** For a property that a file can only turn on: true, and nothing else is read as it. */
const onlyTrue: Coerce<true> = (value) => (value === true ? { ok: true, value } : { ok: false, note: `was ${describe(value)}, not true` })

function choice<T extends string>(allowed: readonly T[]): Coerce<T> {
  return (value) =>
    typeof value === 'string' && (allowed as readonly string[]).includes(value)
      ? { ok: true, value: value as T }
      : { ok: false, note: `was ${describe(value)}, which is not allowed` }
}

const color: Coerce<Color> = (value) => {
  if (typeof value !== 'string' || !isHexColor(value)) {
    return { ok: false, note: `was ${describe(value)}, not a colour like "#3d6dff"` }
  }
  const trimmed = value.trim()
  return trimmed === value ? { ok: true, value } : { ok: true, value: trimmed, note: 'had spaces around it, which were removed' }
}

const autoColor: Coerce<AutoColor> = (value) => (value === 'auto' ? { ok: true, value: 'auto' } : color(value))

// A shape of a copied pack keeps its id while its pack is away: the id says the pack it comes back with. So
// does a shape of the pack of AWS in a copy of the app that does not hold that pack.
const concept: Coerce<string> = (value) =>
  typeof value === 'string' && (conceptById(value) || isCopiedShapeId(value) || isAwsIdAway(value))
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, which is not a known concept` }

/** The outlines that a shape can have been made as with no ready-made shape: each but a picture. */
const WAS_KINDS: readonly string[] = Object.keys(KINDS).filter((kind) => kind !== 'art' && kind !== 'image')

/** What a shape was before a turn of notation: a ready-made shape, by the rule of `concept`, or a basic outline. */
const wasSortRead: Coerce<WasSort> = (value) => {
  if (!isRecord(value)) return concept(value)
  const [id, kind] = [own(value, 'concept'), own(value, 'kind')]
  if (id !== undefined && kind === undefined) return concept(id)
  return id === undefined && typeof kind === 'string' && WAS_KINDS.includes(kind)
    ? { ok: true, value: { kind: kind as ShapeKind } }
    : { ok: false, note: 'named no outline that a shape can be made as' }
}

/** `wasSortRead` with the names of what somebody had set (a measure, a word of the style), each once. Names that nobody knows are passed over. */
const shapeWas: Coerce<ShapeWas> = (value) => {
  const sort = wasSortRead(value)
  const said = isRecord(value) ? own(value, 'set') : undefined
  if (!sort.ok || !Array.isArray(said)) return sort
  const set = [...SIZE_KEYS, ...NODE_STYLE_KEYS].filter((name) => said.includes(name))
  if (set.length === 0) return sort
  return { ok: true, value: typeof sort.value === 'string' ? { concept: sort.value, set } : { ...sort.value, set } }
}

const IMAGE_HEADER = /^data:image\/[a-z0-9][a-z0-9.+-]{0,40}(?:;[a-z0-9.+=_-]{1,60}){0,4};base64,/i

/**
 * True for a picture embedded as a base64 `data:` URL of an image type, and nothing else.
 * Remote URLs are refused because opening a file must not make the browser fetch anything (it would also taint
 * the canvas and break image export); `javascript:` and friends for the obvious reason. The payload is checked
 * too, so the value contains no quote, bracket or space and is inert wherever an exporter writes it.
 */
export function isEmbeddedImage(value: string): boolean {
  const header = IMAGE_HEADER.exec(value.slice(0, 400))
  if (!header) return false
  // Sticky, so the megabytes of payload are scanned in place rather than copied out first.
  const payload = /[A-Za-z0-9+/]*={0,2}/y
  payload.lastIndex = header[0].length
  return payload.test(value) && payload.lastIndex === value.length && value.length > header[0].length
}

const imageSource: Coerce<string> = (value) =>
  typeof value === 'string' && isEmbeddedImage(value)
    ? { ok: true, value }
    : { ok: false, note: 'was not an embedded picture (a base64 "data:image/…" URL)' }

const KIND_NAMES = Object.keys(KINDS) as ShapeKind[]
/** The sides that have places along them, for a connector end's `offset`. */
const COMPASS_SIDES: ReadonlySet<AnchorSide> = new Set<AnchorSide>(['n', 's', 'e', 'w'])
const INSIDE_SIDES: ReadonlyArray<InsidePlace['side']> = ['n', 's', 'e', 'w']

/* ------------------------------------------------- properties nobody knows */

/** The name of a property that is kept without being known: a letter, then letters and digits of the plain alphabet. */
const KEPT_NAME = new RegExp(`^[A-Za-z][A-Za-z0-9]{0,${LIMITS.keptName - 1}}$`)

const NO_NAMES: readonly string[] = []

/**
 * The names that a diagram inside a shape never keeps a property under: the two under which a frame of the trail
 * says which diagram it is and which shape was opened. A diagram inside is not a frame and says neither; one that
 * a file writes is left out and reported as any property that is not kept.
 */
const FRAME_NAMES: readonly (keyof DiagramFrame)[] = ['diagramId', 'viaNodeId']

/**
 * What stays of a property that this build does not know, where one is kept at all (the style of a shape, the
 * style of a connector, a connector, a loop, a layer, a saved view, a diagram inside a shape and the settings of a
 * drawing, in every diagram): its value as
 * written, or undefined when it is left out. A newer build may write a look that this one cannot draw, and a drawing that passes through this one must not lose it. Kept are a plain name
 * that no object already has, with true or false, a finite number, or a short text of one line that a sentence
 * could carry as it is. A text is never shortened or cleaned into being kept: half a value is a wrong value. The
 * reader and the writer both ask here, so a file gives back exactly what is in memory. `never` lists the names
 * that the object asked about keeps under no value (`FRAME_NAMES`).
 */
function keptAsWritten(name: string, value: unknown, never: readonly string[] = NO_NAMES): string | number | boolean | undefined {
  if (!KEPT_NAME.test(name) || isTakenName(name) || never.includes(name)) return undefined
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return Number.isFinite(value) ? asWritten(value) : undefined
  if (typeof value !== 'string' || value.length > LIMITS.keptText) return undefined
  return cleanText(value, 'line') === value && value.search(NEVER_SAID) < 0 ? value : undefined
}

/** What a drawing look keeps of a value, by the name that it is kept under: read by the reader of that value. */
const DRAWN_READERS: Readonly<Record<string, Coerce<unknown>>> = {
  fillDrawn: color,
  strokeDrawn: autoColor,
  textColorDrawn: autoColor,
  markColorDrawn: (value) => (value === NO_MARK_COLOUR ? { ok: true, value } : autoColor(value)),
  opacityDrawn: number(0, 1),
  colorDrawn: autoColor,
}

/* ------------------------------------------------------------------- reader */

/**
 * Reads the fields of one object from the file.
 *
 * It remembers which keys were asked for, so `finish()` can report the ones nobody asked for (unknown properties
 * are dropped, but for those that `finish` is handed an object to keep on), and it gathers the names of absent fields so an item with five of them missing produces one
 * warning rather than five. A reader made with `raw === null` stands in for an object that was absent or not an
 * object at all: every field quietly takes its default, because the absence itself was already reported.
 */
class Reader {
  private readonly report: Report
  /** Who the warnings are about: `Shape "n_a"`. */
  readonly where: string
  /** What this object is, for the unknown-property warning: `the style of a shape`. */
  private readonly noun: string
  private readonly raw: Raw | null
  /** Path of this object inside its item: `style.` */
  private readonly prefix: string
  private readonly known: string[] = []
  /** Shared with the readers of nested objects, so the item gets a single summary. */
  private readonly absent: string[]

  constructor(report: Report, where: string, noun: string, raw: Raw | null, prefix = '', absent: string[] = []) {
    this.report = report
    this.where = where
    this.noun = noun
    this.raw = raw
    this.prefix = prefix
    this.absent = absent
  }

  /** The value of a field (undefined when absent), marking the field as known. */
  peek(key: string): unknown {
    this.known.push(key)
    return this.raw ? own(this.raw, key) : undefined
  }

  /** Whether the field is written as JSON `null`, which `peek` reads as "not there". */
  empty(key: string): boolean {
    return this.raw !== null && Object.hasOwn(this.raw, key) && this.raw[key] === null
  }

  /** Like `peek`, and notes the field as missing when it is absent. */
  need(key: string): unknown {
    const value = this.peek(key)
    if (value === undefined) this.missing(key)
    return value
  }

  missing(key: string): void {
    if (this.raw) this.absent.push(this.prefix + key)
  }

  warn(message: string): void {
    this.report.add(`${this.where}: ${message}`)
  }

  /** The name a field of this object goes by in a warning: its path inside the item, `target.offset`. */
  path(key: string): string {
    return this.prefix + key
  }

  /** A field that must be there: absent or unusable values become `fallback`. */
  required<T>(key: string, coerce: Coerce<T>, fallback: T): T {
    const value = this.need(key)
    if (value === undefined) return fallback
    const outcome = coerce(value)
    if (!outcome.ok) {
      this.warn(`"${this.prefix}${key}" ${outcome.note}; used ${describe(fallback)}.`)
      return fallback
    }
    if (outcome.note) this.warn(`"${this.prefix}${key}" ${outcome.note}.`)
    return outcome.value
  }

  /** A field that may be left out: unusable values are dropped. */
  optional<T>(key: string, coerce: Coerce<T>): T | undefined {
    const value = this.peek(key)
    if (value === undefined) return undefined
    const outcome = coerce(value)
    if (!outcome.ok) {
      this.warn(`"${this.prefix}${key}" ${outcome.note}; ignored.`)
      return undefined
    }
    if (outcome.note) this.warn(`"${this.prefix}${key}" ${outcome.note}.`)
    return outcome.value
  }

  /**
   * A reader for the object under `key`, or null when there is no object there. Says nothing either way: for
   * callers with their own idea of what a missing object means.
   */
  nested(key: string, noun: string): Reader | null {
    return this.descend(key, noun, this.peek(key))
  }

  /** A nested object that must be there. When it is not, the returned reader hands out defaults. */
  child(key: string, noun: string): Reader {
    const value = this.need(key)
    if (value !== undefined && !isRecord(value)) {
      this.warn(`"${this.prefix}${key}" was ${describe(value)}, not an object; used the defaults.`)
    }
    return this.descend(key, noun, value) ?? new Reader(this.report, this.where, noun, null)
  }

  /** A nested object that may be left out. */
  optionalChild(key: string, noun: string): Reader | null {
    const value = this.peek(key)
    if (value !== undefined && !isRecord(value)) {
      this.warn(`"${this.prefix}${key}" was ${describe(value)}, not an object; ignored.`)
    }
    return this.descend(key, noun, value)
  }

  private descend(key: string, noun: string, value: unknown): Reader | null {
    if (!isRecord(value)) return null
    return new Reader(this.report, this.where, noun, value, `${this.prefix}${key}.`, this.absent)
  }

  /**
   * Call when every field has been read: reports unknown properties and, for a whole item, its missing fields.
   * Handed the object that was built from this one (`keeper`), it lays on it, under its own name, each property
   * nobody asked for that `keptAsWritten` keeps, the first `LIMITS.keptProperties` of them: that is no repair
   * and no warning, and its name is noted (`ParsedDocument.kept`). Every other one is reported as ever, and so is
   * one under a name of `never`.
   */
  finish(keeper?: object, never?: readonly string[]): void {
    if (!this.raw) return
    let room = keeper === undefined ? 0 : LIMITS.keptProperties
    for (const key of Object.keys(this.raw)) {
      if (this.known.includes(key)) continue
      const kept = room > 0 ? keptAsWritten(key, this.raw[key], never) : undefined
      if (kept === undefined) {
        this.report.unknownProperty(this.noun, key)
        continue
      }
      // The types of the model stay closed: a property that has no name here is laid past them, in this one place.
      ;(keeper as Raw)[key] = kept
      this.report.kept.add(key)
      room--
    }
    if (this.prefix === '' && this.absent.length > 0) this.warn(`filled in the missing ${listOf(this.absent)}.`)
  }
}

/* -------------------------------------------------------------- collections */

/** Keys that could reach a prototype if they were ever used as a property name. Entries under them are ignored. */
const POLLUTING_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/** Ids become object keys, React keys and names in exported files, so they stay within a plain, inert alphabet. */
const USABLE_ID = /^[A-Za-z0-9_.:-]{1,80}$/

export function isUsableId(id: string): boolean {
  // Beyond the alphabet: no name that every object already has ("constructor", "toString", "__proto__"…). As a
  // key of the node or edge record it would make a lookup of a missing id find something.
  return USABLE_ID.test(id) && !(id in Object.prototype) && !POLLUTING_KEYS.has(id)
}

/** An id as written in the file: text, or a number read as text. */
function idText(value: unknown): string | null {
  if (typeof value === 'string') return value
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : null
}

type Resolve = (reference: unknown) => ID | undefined

/** Why a reference to a layer found nothing: there is no such layer, or what was written is not an id at all. */
function noSuchLayer(what: 'layer' | 'ground layer', field: string, reference: unknown): string {
  return idText(reference) === null
    ? `"${field}" was ${describe(reference)}, not the id of a layer`
    : `the ${what} ${describe(reference)} does not exist`
}

interface CollectionSpec {
  /** Property of the document that holds the collection. */
  key: string
  one: string
  many: string
  /** Prefix of the ids made up for items that have none. */
  prefix: string
  limit: number
  /** True when the format stores the collection as an object keyed by id rather than as a list. */
  keyed: boolean
  /** What a count of them is called in a refusal, where `many` alone would mislead. */
  counted?: string
  /**
   * What becomes of more than `limit` of them. Absent: the document is refused. Otherwise the first or the last
   * `limit` are kept and the rest left out, with a warning: the AI factory parts never refuse a document.
   */
  cut?: 'first' | 'last'
  /** An id that is usable everywhere else and not here. */
  reserved?: (id: string) => boolean
  /** What `limit` is the limit of, where the document may hold several times as many: "diagram" for a diagram's loops. */
  per?: string
}

const LAYERS: CollectionSpec = { key: 'layers', one: 'layer', many: 'layers', prefix: 'l', limit: LIMITS.layers, keyed: false }
const NODES: CollectionSpec = { key: 'nodes', one: 'shape', many: 'shapes', prefix: 'n', limit: LIMITS.nodes, keyed: true }
const EDGES: CollectionSpec = { key: 'edges', one: 'connector', many: 'connectors', prefix: 'e', limit: LIMITS.edges, keyed: true }
// What people call loops (model/homeLoop.ts), never the connectors from a shape to itself. Too many never refuse a drawing.
const HOME_LOOPS: CollectionSpec = { key: 'loops', one: 'loop', many: 'loops', prefix: 'h', limit: LIMITS.loops, keyed: true, cut: 'first', per: 'diagram' }
// The records of Sankeys (model/sankey.ts). Too many never refuse a drawing.
const SANKEYS: CollectionSpec = { key: 'sankeys', one: 'Sankey', many: 'Sankeys', prefix: 'sk', limit: SANKEY_LIMITS.sankeys, keyed: true, cut: 'first', per: 'diagram' }
const VIEWS: CollectionSpec = { key: 'views', one: 'saved view', many: 'saved views', prefix: 'v', limit: LIMITS.views, keyed: false }
// The AI factory parts (docs/design/ai-factory-core.md, 2.5). A built-in scenario is never in a document, so its
// id is not one a scenario of the document may have.
const SCENARIOS: CollectionSpec = {
  key: 'scenarios',
  one: 'scenario',
  many: 'scenarios',
  prefix: 's',
  limit: FACTORY_LIMITS.scenarios,
  keyed: false,
  cut: 'first',
  reserved: (id) => id.startsWith('builtin:'),
}
const STEPS: CollectionSpec = { key: 'steps', one: 'step', many: 'steps', prefix: 'st', limit: FACTORY_LIMITS.steps, keyed: false, cut: 'first' }
const WHAT_IFS: CollectionSpec = { key: 'whatIfs', one: 'what-if', many: 'what-ifs', prefix: 'w', limit: FACTORY_LIMITS.whatIfs, keyed: false, cut: 'first' }
const WORK_KIND_LIST: CollectionSpec = { key: 'kinds', one: 'kind of work', many: 'kinds of work', prefix: 'kind', limit: FACTORY_LIMITS.kinds, keyed: false, cut: 'first' }
// Oldest first, and the store lets go of the oldest: of too many, the latest are the ones to keep.
const KEPT_RUNS: CollectionSpec = { key: 'kept', one: 'kept run', many: 'kept runs', prefix: 'k', limit: FACTORY_LIMITS.kept, keyed: false, cut: 'last' }
// The movies of a document and the camera marks of one (model/movie.ts): of too many, the first are kept.
const MOVIES: CollectionSpec = { key: 'movies', one: 'movie', many: 'movies', prefix: 'mv', limit: MOVIE_LIMITS.movies, keyed: false, cut: 'first' }
const MARKS: CollectionSpec = { key: 'marks', one: 'camera mark', many: 'camera marks', prefix: 'mk', limit: MOVIE_LIMITS.marks, keyed: false, cut: 'first' }
// The diagrams that shapes explode into. In warnings the main diagram is "the diagram"; these go by their ids.
// "root" is the main diagram wherever an operation or an address names one (src/api/ops.ts, src/api/view.ts), so no diagram inside a shape has that id.
const DIAGRAMS: CollectionSpec = {
  key: 'diagrams',
  one: 'diagram',
  many: 'diagrams',
  prefix: 'g',
  limit: LIMITS.diagrams,
  keyed: true,
  counted: 'diagrams inside shapes',
  reserved: (id) => id === 'root',
}
// A person's own words on shapes and connectors (model/explanation.ts). Too many never refuse a drawing.
const EXPLANATIONS: CollectionSpec = { key: 'explanations', one: 'explanation', many: 'explanations', prefix: 'x', limit: LIMITS.explanations, keyed: true, cut: 'first' }
// The phases of a drawing, in order (model/phases.ts). Too many never refuse a drawing.
const PHASES: CollectionSpec = { key: 'phases', one: 'phase', many: 'phases', prefix: 'p', limit: LIMITS.phases, keyed: false, cut: 'first' }

function capitalised(word: string): string {
  return word[0].toUpperCase() + word.slice(1)
}

interface Collected {
  items: Array<{ id: ID; raw: Raw }>
  /** Turns an id as written in the file into the id that item ended up with (undefined when there is none). */
  resolve: Resolve
}

/**
 * Lists the object entries of a collection and settles their ids: every item ends up with a usable id that no
 * other item has. An item keeps the id it was written with whenever possible; otherwise it gets a new one, and
 * references written against the old id still find it.
 *
 * Accepts either shape (a list, or an object keyed by id) whichever the format calls for, since both are easy to
 * write by hand.
 */
function collect(report: Report, value: unknown, spec: CollectionSpec): Collected {
  const { within } = report
  /** Which of `found` entries are read: all of them, or the first or the last `limit` of too many. */
  const kept = (found: number): { from: number; length: number } => {
    if (found <= spec.limit) return { from: 0, length: found }
    if (!spec.cut) throw tooMany(found, spec, within)
    report.add(
      `There were ${count(found)} ${spec.many}${within}, more than the ${count(spec.limit)} ${NAME.display} keeps${spec.per ? ` in one ${spec.per}` : ''}; kept the ${spec.cut} ${count(spec.limit)}.`,
    )
    return { from: spec.cut === 'first' ? 0 : found - spec.limit, length: spec.limit }
  }
  let entries: Array<[key: string | null, item: unknown]> = []
  if (Array.isArray(value)) {
    const { from, length } = kept(value.length)
    // Array.from, not map: a sparse list must yield its holes too. (And never more of it than is kept.)
    entries = Array.from({ length }, (_, index) => [null, value[from + index]])
    if (spec.keyed && value.length > 0) report.add(`${capitalised(spec.many)}${within} were stored as a list instead of by id; converted.`)
  } else if (isRecord(value)) {
    const all = Object.keys(value)
    const { from, length } = kept(all.length)
    const keys = all.slice(from, from + length)
    entries = keys.map((key) => [key, value[key]])
    if (!spec.keyed && keys.length > 0) report.add(`${capitalised(spec.many)}${within} were stored by id instead of as a list; converted.`)
  } else if (value !== undefined) {
    report.add(`"${spec.key}"${within} was ${describe(value)}, not a collection of ${spec.many}; ignored.`)
  }

  // First every item that can keep its id claims it, so that ids made up afterwards cannot collide with one
  // that appears later in the file.
  const written = new Set<string>()
  const pending: Array<{ raw: Raw; wrote: string | null; id: ID | null }> = []
  for (const [key, item] of entries) {
    if (key !== null && POLLUTING_KEYS.has(key)) {
      report.add(`Ignored the unsafe key ${quote(key)} in "${spec.key}"${within}.`)
      continue
    }
    if (!isRecord(item)) {
      report.add(`Ignored a ${spec.one}${within} that was ${describe(item)}, not an object.`)
      continue
    }
    const inner = own(item, 'id')
    const innerText = idText(inner)
    const wrote = key ?? innerText
    if (key !== null && innerText !== null && innerText !== key) {
      report.add(`${capitalised(spec.one)} ${quote(key)}${within}: its "id" said ${quote(innerText)}; kept ${quote(key)}.`)
    } else if (key === null && typeof inner === 'number' && innerText !== null) {
      report.add(`${capitalised(spec.one)} ${quote(innerText)}${within}: its id was a number; read as text.`)
    }
    const keeps = wrote !== null && isUsableId(wrote) && !spec.reserved?.(wrote) && !written.has(wrote)
    if (keeps) written.add(wrote)
    pending.push({ raw: item, wrote, id: keeps ? wrote : null })
  }

  const taken = new Set(written)
  const aliases = new Map<string, ID>()
  let serial = 0
  const items: Collected['items'] = []
  for (const entry of pending) {
    let id = entry.id
    if (id === null) {
      do id = `${spec.prefix}_${++serial}`
      while (taken.has(id))
      taken.add(id)
      if (entry.wrote === null) report.add(`A ${spec.one}${within} had no id; named it ${quote(id)}.`)
      else if (written.has(entry.wrote)) {
        report.add(`Two ${spec.many}${within} shared the id ${quote(entry.wrote)}; renamed the second one ${quote(id)}.`)
      } else {
        report.add(`The ${spec.one} id ${quote(entry.wrote)}${within} cannot be used; renamed it ${quote(id)}.`)
        if (!aliases.has(entry.wrote)) aliases.set(entry.wrote, id)
      }
    }
    items.push({ id, raw: entry.raw })
  }

  return {
    items,
    // Only ids that were written in the file resolve: a reference to "n_1" must not find an item that was
    // merely given the name n_1 here.
    resolve: (reference) => {
      const wrote = idText(reference)
      if (wrote === null) return undefined
      return written.has(wrote) ? wrote : aliases.get(wrote)
    },
  }
}

function tooMany(found: number, spec: CollectionSpec, within = ''): DocumentError {
  return new DocumentError(
    `This diagram has ${count(found)} ${spec.counted ?? spec.many}${within}, more than the ${count(spec.limit)} ${NAME.display} can open.`,
    'too-large',
  )
}

/** How many entries a collection holds as it was written (a list, or an object keyed by id). Nothing is walked. */
function sizeOf(value: unknown): number {
  if (Array.isArray(value)) return value.length
  return isRecord(value) ? Object.keys(value).length : 0
}

/** Shapes or connectors of which a document holds more, in its main diagram and the diagrams inside its shapes together, than a file may. */
export interface TooManyInAll {
  of: 'shapes' | 'connectors'
  found: number
  /** The most of them that the reader of a file takes. */
  limit: number
}

/**
 * Whether so many shapes and connectors in all are more than a document may hold: the first of the two that is;
 * nothing where both fit. The one place of that bound: the reader of a file asks it of what was written, and a
 * door that changes a drawing asks it of what it would leave, before anything is written.
 */
export function tooManyInAll(shapes: number, connectors: number): TooManyInAll | undefined {
  if (shapes > NODES.limit) return { of: 'shapes', found: shapes, limit: NODES.limit }
  if (connectors > EDGES.limit) return { of: 'connectors', found: connectors, limit: EDGES.limit }
  return undefined
}

/**
 * Refuses a document that holds too much in all. Shapes and connectors are counted across the main diagram and
 * every diagram inside a shape, before any of them is read: an absurd file must cost nothing to turn down, however
 * it spreads its contents over its diagrams.
 */
function checkTotals(main: Raw, inside: Collected['items']): void {
  const inAll = (spec: CollectionSpec): number => inside.reduce((total, item) => total + sizeOf(own(item.raw, spec.key)), sizeOf(own(main, spec.key)))
  const past = tooManyInAll(inAll(NODES), inAll(EDGES))
  if (!past) return
  const inMain = sizeOf(own(main, (past.of === 'shapes' ? NODES : EDGES).key))
  const counting = past.found > inMain ? ', counting the diagrams inside its shapes' : ''
  throw new DocumentError(`This diagram has ${count(past.found)} ${past.of}${counting}, more than the ${count(past.limit)} ${NAME.display} can open.`, 'too-large')
}

/** What a whole document keeps of a collection that every diagram has one of. */
interface Share {
  /** The part of one diagram's collection that is read. */
  read: (written: unknown) => unknown
  /** How many more of them the document keeps. */
  room: number
}

/**
 * How much of each diagram's loops, or of its Sankeys, is read, so that a whole document keeps no more of them
 * than `inAll`. They are counted as written across the main diagram and every diagram inside a shape before any
 * is read, as shapes and connectors are (`checkTotals`); but too many of them never refuse a drawing: the first
 * are kept, in the order the diagrams are read, each diagram to its own limit. `sizeIn` says how many of a
 * diagram's collection count, where not all that is written does.
 */
function sharedOut(report: Report, main: Raw, inside: Collected['items'], spec: CollectionSpec, inAll: number, sizeIn: (diagram: Raw, written: unknown) => number = (_, written) => sizeOf(written)): Share {
  // Each diagram's collection is listed once here: of a record of millions of entries the listing is the whole cost.
  const sizes = new Map<unknown, number>()
  const mostOf = (written: unknown) => Math.min(sizes.get(written) ?? sizeOf(written), spec.limit)
  let found = 0
  let wanted = 0
  for (const raw of [main, ...inside.map((item) => item.raw)]) {
    const written = own(raw, spec.key)
    const size = sizeIn(raw, written)
    sizes.set(written, size)
    found += size
    wanted += mostOf(written)
  }
  if (wanted > inAll) {
    report.add(
      `There were ${count(found)} ${spec.many} in this diagram, counting the diagrams inside its shapes, more than the ${count(inAll)} ${NAME.display} keeps in all; kept the first ${count(inAll)}.`,
    )
  }
  const share: Share = {
    room: inAll,
    read: (written) => {
      const most = mostOf(written)
      const read = Math.min(most, share.room)
      share.room -= read
      if (read === most) return written
      // Past the room nothing of it is read, and nothing of it is listed again.
      if (read === 0) return undefined
      if (Array.isArray(written)) return written.slice(0, read)
      const record = written as Raw
      return Object.fromEntries(Object.keys(record).slice(0, read).map((key) => [key, record[key]]))
    },
  }
  return share
}

/**
 * The first `limit` entries of a collection as it was written (a list, or an object keyed by id): the ones that
 * are read when there are too many (`cut: 'first'`).
 */
function firstWritten(value: unknown, limit: number): unknown[] {
  if (Array.isArray(value)) return value.length > limit ? value.slice(0, limit) : value
  return isRecord(value) ? Object.keys(value).slice(0, limit).map((key) => value[key]) : []
}

/**
 * Refuses a document whose scenarios hold too much in all: the hops of every step, the shapes every step brings
 * onto the stage, the looks of shapes of every step, the shapes and connectors that take part beside the work of
 * every step and the starts of every scenario, counted before any of the
 * AI factory part is read, as shapes and connectors are (`checkTotals`). Counted is what would be read: the
 * scenarios, steps, hops, shapes brought, looks, lights and starts within the limit of each list (what is past one of those is cut with a warning, as it always was).
 * Without this a document at every limit of a scenario would be too long to be written to a file and read back.
 */
function checkFactoryTotals(factory: Raw): void {
  let hops = 0
  let starts = 0
  let shows = 0
  let looks = 0
  let lights = 0
  for (const scenario of firstWritten(own(factory, 'scenarios'), FACTORY_LIMITS.scenarios)) {
    if (!isRecord(scenario)) continue
    const listed = own(scenario, 'starts')
    if (Array.isArray(listed)) starts += Math.min(listed.length, FACTORY_LIMITS.starts)
    for (const step of firstWritten(own(scenario, 'steps'), FACTORY_LIMITS.steps)) {
      if (!isRecord(step)) continue
      const travelled = own(step, 'hops')
      if (Array.isArray(travelled)) hops += Math.min(travelled.length, FACTORY_LIMITS.hops)
      const brought = own(step, 'shows')
      if (Array.isArray(brought)) shows += Math.min(brought.length, FACTORY_LIMITS.shows)
      const worn = own(step, 'looks')
      if (Array.isArray(worn)) looks += Math.min(worn.length, FACTORY_LIMITS.looks)
      const beside = own(step, 'lights')
      if (Array.isArray(beside)) lights += Math.min(beside.length, FACTORY_LIMITS.lights)
    }
  }
  const totals: ReadonlyArray<[found: number, limit: number, what: string]> = [
    [hops, FACTORY_LIMITS.hopsInAll, 'hops in the steps of its scenarios'],
    [starts, FACTORY_LIMITS.startsInAll, 'starts in its scenarios'],
    [shows, FACTORY_LIMITS.showsInAll, 'shapes to bring onto the stage in the steps of its scenarios'],
    [looks, FACTORY_LIMITS.looksInAll, 'looks of shapes in the steps of its scenarios'],
    [lights, FACTORY_LIMITS.lightsInAll, 'shapes and connectors named under "lights" in the steps of its scenarios'],
  ]
  for (const [found, limit, what] of totals) {
    if (found > limit) throw new DocumentError(`This diagram has ${count(found)} ${what}, more than the ${count(limit)} ${NAME.display} can open.`, 'too-large')
  }
}

/* ------------------------------------------------------------------ artwork */

/**
 * A name that artwork goes by: an id like any other that also starts with a letter or a digit. A theme is a
 * folder of artwork files and an artwork id reads like a path, so nothing that is all dots gets through.
 */
function isArtworkName(id: string, maxLength: number): boolean {
  return id.length <= maxLength && /^[A-Za-z0-9]/.test(id) && isUsableId(id)
}

/** The id of a shape theme: short and plain. Whether this build has such a theme is not asked. */
function isThemeId(id: string): boolean {
  return isArtworkName(id, 40)
}

/** Words as a sentence offers them, each in quotes: the last after "or". */
const offered = (words: readonly string[]): string => `"${words.slice(0, -1).join('", "')}" or "${words[words.length - 1]}"`

const GRID_STYLES_SAID = offered(GRID_STYLES)

/** The style of a grid: a short plain word, as the id of a shape theme is. Whether this build draws such a style is not asked. */
const gridStyle: Coerce<string> = (value) =>
  typeof value === 'string' && isThemeId(value)
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not a style of grid like ${GRID_STYLES_SAID}` }

/** How the line of a connector moves: a short plain word, as the style of a grid is. Whether this build draws such a word is not asked. */
export const animateWord: Coerce<string> = (value) =>
  typeof value === 'string' && isThemeId(value)
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not a word for a moving line like "march"` }

/** Whether a plate is drawn under the text of a connector: a short plain word, as the word for a moving line is. Whether this build draws such a word is not asked. */
export const textPlateWord: Coerce<string> = (value) =>
  typeof value === 'string' && isThemeId(value)
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not a word for the plate under a text like "none"` }

/** Whether the corners of a shape are cut: a short plain word, as the word for a plate is. Whether this build draws such a word is not asked. */
export const cornerWord: Coerce<string> = (value) =>
  typeof value === 'string' && isThemeId(value)
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not a word for the corners of a shape like "cut"` }

/**
 * The word for the inks of the label of a shape: short and plain, kept as written. Whether this build draws such
 * inks is not asked. A word that says no word of a style (./noStyleWord) is none: the style then says no inks, and nothing is said of it.
 */
export const inksWord: Coerce<string | undefined> = (value) =>
  typeof value === 'string' && isThemeId(value)
    ? { ok: true, value: saysNoStyleWord(value) ? undefined : value }
    : { ok: false, note: `was ${describe(value)}, not a word for the inks of a label like ${INKS_DRAWN.map((word) => `"${word}"`).join(' or ')}` }

/** The prompt of a shape (./prompt.ts), as written or not at all: nothing is cut or cleaned into one, since half a sign is another sign. */
const promptWord: Coerce<string> = (value) => (isPrompt(value) ? { ok: true, value } : { ok: false, note: `was ${describe(value)}, not a prompt of ${PROMPT_IS}, like "$"` })

/** The frame of a zone: a short plain word, as the word for the corners of a shape is. Whether this build draws such a word is not asked. */
export const zoneFrameWord: Coerce<string> = (value) =>
  typeof value === 'string' && isThemeId(value)
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not a word for the frame of a zone like "${BRACKETS}"` }

/** A strength of a zone as a file says it: a number held to the bounds, a text that says a number read as that number. A paste reads the words by it too. */
export const zoneStrengthWord: Coerce<number> = number(ZONE_STRENGTH_BOUNDS.least, ZONE_STRENGTH_BOUNDS.most)

/** How a zone lays its title: a short plain word, as the word for its frame is. Whether this build draws such a word is not asked. */
export const zoneTitleWord: Coerce<string> = (value) =>
  typeof value === 'string' && isThemeId(value)
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not a word for the title of a zone like "${TAB}"` }

/** The directions of a fill that a word says: the usual one is said by no word. */
const FILL_DIRECTIONS_SAID = offered(FILL_DIRECTIONS.filter((direction) => direction !== FILL_DIRECTION_USUAL))

/** The direction of a fill that runs: a short plain word, as the style of a grid is. Whether this build draws such a direction is not asked. */
const fillDirection: Coerce<string> = (value) =>
  typeof value === 'string' && isThemeId(value)
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not a direction of a fill like ${FILL_DIRECTIONS_SAID}` }

const shapeThemeId: Coerce<string> = (value) =>
  typeof value === 'string' && isThemeId(value)
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not the id of a shape theme` }

/** The id of a built-in artwork, `<theme>/<concept>`: two plain ids, so it is inert wherever it ends up. */
function isArtworkId(id: string): boolean {
  const slash = id.indexOf('/')
  return slash > 0 && isThemeId(id.slice(0, slash)) && isArtworkName(id.slice(slash + 1), 80)
}

/**
 * The built-in artwork with this id, or null when this build has none. The registry is asked whether it has the
 * id before it is asked for the artwork: it remembers every id it is asked to draw, and ids from files are not
 * for remembering.
 */
function builtInArtwork(id: string): Artwork | null {
  const slash = id.indexOf('/')
  return themeArtId(id.slice(0, slash), id.slice(slash + 1)) === null ? null : packArtwork(id)
}

/** A sentence of the artwork parser, for use inside one of ours. */
function clause(sentence: string | undefined): string {
  return (sentence ?? 'it could not be read').replace(/\.$/, '')
}

/** What became of the artwork text of a shape: the text to keep and the artwork it holds, or why there is none. */
type ArtworkText = { ok: true; text: string; artwork: Artwork; note?: string } | { ok: false; note: string }

function tooLargeForArtwork(length: number): ArtworkText {
  return { ok: false, note: `was too large to be artwork (${count(length)} characters; the most is ${count(LIMITS.artwork)})` }
}

/**
 * Artwork text as it is kept in a document: read by the artwork parser (src/art/parse.ts), which understands a
 * small, strict subset of SVG and nothing else, and written out again from what the parser understood. Nothing
 * of the text as it came in survives except numbers, path letters and hex colours, so no script, event handler,
 * style or reference can. The parser is safe to hand any text: it takes no longer over hostile text than over
 * artwork, and what it writes is canonical.
 *
 * The text that is kept reads back as exactly itself, which is what makes an opened document a fixed point of
 * saving and opening. That is the parser's promise; it is checked here rather than assumed, since a document
 * that changed every time it was opened would never stop asking to be saved.
 */
function canonicalArtwork(source: string): ArtworkText {
  const first = parseArtwork(source)
  if (!first.artwork) return { ok: false, note: `could not be used as artwork (${clause(first.problems.at(-1))})` }
  const text = serializeArtwork(first.artwork)
  if (text.length > LIMITS.artwork) return tooLargeForArtwork(text.length)
  const artwork = parseArtwork(text).artwork
  if (!artwork || serializeArtwork(artwork) !== text) {
    return { ok: false, note: 'could not be used as artwork (it does not read back the way it is written)' }
  }

  const dropped = first.problems.length
  if (dropped === 0) return { ok: true, text, artwork }
  const more = dropped > 1 ? ` (and ${count(dropped - 1)} more)` : ''
  return { ok: true, text, artwork, note: `was rewritten as plain artwork: ${clause(first.problems[0])}${more}` }
}

/**
 * Artwork texts lately found to be in the form they are kept in, with the artwork each holds. The same document
 * is read again and again (restored at startup, reopened, read back after a save), and its artwork with it:
 * text that is known to read back as itself needs no second look. Oldest out first, and small: it is a
 * convenience, not a store.
 */
const SETTLED = new Map<string, Artwork>()
const SETTLED_ROOM = { texts: 200, characters: 1_000_000 }
let settledCharacters = 0

function rememberSettled(text: string, artwork: Artwork): void {
  if (SETTLED.has(text) || text.length > SETTLED_ROOM.characters) return
  SETTLED.set(text, artwork)
  settledCharacters += text.length
  for (const oldest of SETTLED.keys()) {
    if (SETTLED.size <= SETTLED_ROOM.texts && settledCharacters <= SETTLED_ROOM.characters) break
    SETTLED.delete(oldest)
    settledCharacters -= oldest.length
  }
}

/**
 * Reads the artwork that shapes carry as text, for one parse.
 *
 * It keeps count: each text is held to `LIMITS.artwork`, and all of them together to `LIMITS.text`, so that a
 * document handed over as an object can hold no more artwork than a file could. And it reads each distinct text
 * once: a diagram that uses one picture for fifty shapes costs one reading, and the shapes share one string.
 */
class ArtworkTexts {
  private readonly read = new Map<string, ArtworkText>()
  private characters = 0

  of(value: unknown): ArtworkText {
    if (typeof value !== 'string') return { ok: false, note: `was ${describe(value)}, not artwork` }
    if (value.length > LIMITS.artwork) return tooLargeForArtwork(value.length)
    this.characters += value.length
    if (this.characters > LIMITS.text) {
      throw new DocumentError(`This diagram has more artwork in its shapes than ${NAME.display} can open.`, 'too-large')
    }
    let outcome = this.read.get(value)
    if (!outcome) {
      const settled = SETTLED.get(value)
      outcome = settled ? { ok: true, text: value, artwork: settled } : canonicalArtwork(value)
      if (outcome.ok) rememberSettled(outcome.text, outcome.artwork)
      this.read.set(value, outcome)
    }
    return outcome
  }
}

/** How a shape is drawn, as far as its kind and its artwork settle it. */
interface Look {
  kind: ShapeKind
  art?: string
  artSvg?: string
  parts?: ShapeParts
  /** Its size and style where the file does not say. */
  size: Size3
  style: NodeStyle
  /** True when its size and style are these whatever the file says: an artwork shape drawn as its basic shape. */
  settled: boolean
}

/**
 * The look of a shape of an ordinary kind. Defaults follow the same recipe as `createNode`: the kind's,
 * overridden by the concept preset's.
 */
function plainLook(kind: ShapeKind, preset?: ConceptSpec): Look {
  const spec = KINDS[kind]
  return {
    kind,
    size: { ...spec.size, ...preset?.size },
    style: { ...DEFAULT_NODE_STYLE, ...spec.style, ...preset?.style },
    settled: false,
  }
}

/** Artwork belongs to artwork shapes only: a box that carries some is still a box, and the artwork is dropped. */
function dropArtwork(r: Reader): void {
  for (const key of ['art', 'artSvg', 'parts']) {
    if (r.peek(key) !== undefined) r.warn(`"${key}" is for artwork shapes, and this is not one; ignored.`)
  }
}

/**
 * The look of a shape of parts: the parts, read again and written the one way the app writes them, on their base
 * where the file says no size. Parts win over artwork: what the shape carries beside readable parts is not drawn,
 * and is dropped. Null where the shape has no parts, or none that can be used: said once, with the first thing
 * that is wrong, and the shape is then whatever its artwork makes it.
 */
function partsLook(r: Reader): Look | null {
  const value = r.peek('parts')
  if (value === undefined) return null
  const read = readParts(value)
  const built = read.ok ? solidOf(read.parts) : null
  if (!read.ok || !built?.ok) {
    r.warn(`"parts" cannot be used: ${read.ok ? (built && !built.ok ? built.problem : '') : read.problems[0]} Ignored.`)
    return null
  }
  for (const key of ['art', 'artSvg']) {
    if (r.peek(key) !== undefined) r.warn(`"${key}" is not drawn beside "parts"; ignored.`)
  }
  return { kind: 'art', parts: read.parts, size: baseOf(built.solid), style: { ...DEFAULT_NODE_STYLE, ...KINDS.art.style }, settled: false }
}

/**
 * The look of an artwork shape that stands by a stored 3D model: its `file` names an entry of the table that says
 * it is one. Where the file says no size, the shape is its model's base, as a figure of parts is its solid's.
 */
function modelLook(r: Reader, files: FileTable | undefined): Look | null {
  const named = r.peek('file')
  const solid = typeof named === 'string' ? entryOf({ files }, named)?.solid : undefined
  if (!solid) return null
  for (const key of ['art', 'artSvg']) {
    if (r.peek(key) !== undefined) r.warn(`"${key}" is not drawn beside a 3D model; ignored.`)
  }
  return { kind: 'art', size: baseOf(boxOfModel(solid)), style: { ...DEFAULT_NODE_STYLE, ...KINDS.art.style }, settled: false }
}

/**
 * The look of an artwork shape: its parts where it has them, else the stored 3D model its file names, else its
 * own artwork (`artSvg`) if it carries any that can be used, else the built-in
 * artwork it names (`art`). Its defaults are the artwork's, as in `createNode`.
 *
 * An id is kept when this build has that artwork, and also next to artwork of the shape's own, which is what is
 * drawn either way: a newer build, or a theme added at run time, may know the id. With neither kind of artwork
 * there is nothing to draw, and the shape becomes what it is in the classic theme: its concept's basic shape,
 * in that shape's own size and colours (the ones it had were the artwork's), or a rounded box if it has no concept.
 */
function artworkLook(r: Reader, preset: ConceptSpec | undefined, texts: ArtworkTexts, files: FileTable | undefined): Look {
  const solid = partsLook(r) ?? modelLook(r, files)
  if (solid) return solid
  const ownValue = r.peek('artSvg')
  const own = ownValue === undefined ? null : texts.of(ownValue)
  const idValue = r.peek('art')
  const id = typeof idValue === 'string' && isArtworkId(idValue) ? idValue : undefined
  const named = id === undefined ? null : builtInArtwork(id)
  const idTrouble = idValue !== undefined && id === undefined ? `"art" was ${describe(idValue)}, not the id of an artwork` : null

  const artwork = own?.ok ? own.artwork : named
  if (artwork) {
    const look: Look = {
      kind: 'art',
      size: { width: artwork.width, depth: artwork.depth, height: artwork.height ?? KINDS.art.size.height },
      style: { ...DEFAULT_NODE_STYLE, ...KINDS.art.style, fill: artwork.bodyFill },
      settled: false,
    }
    if (id !== undefined) look.art = id
    if (own?.ok) {
      look.artSvg = own.text
      if (own.note) r.warn(`"artSvg" ${own.note}.`)
    } else if (own) r.warn(`"artSvg" ${own.note}; ignored.`)
    if (idTrouble) r.warn(`${idTrouble}; ignored.`)
    return look
  }

  const why: string[] = []
  if (own && !own.ok) why.push(`"artSvg" ${own.note}`)
  if (idTrouble) why.push(idTrouble)
  else if (id !== undefined) why.push(`the artwork ${quote(id)} is not part of this version of ${NAME.display}`)
  if (why.length === 0) why.push('it is an artwork shape with no artwork')
  const basic = preset ? conceptLook(preset, CLASSIC_THEME) : null
  if (basic && basic.kind !== 'art') {
    r.warn(`${why.join(', and ')}; drew it as its concept's basic shape instead.`)
    return { kind: basic.kind, size: basic.size, style: basic.style, settled: true }
  }
  r.warn(`${why.join(', and ')}; drew it as a rounded box instead.`)
  return plainLook('roundedBox')
}

/* ----------------------------------------------------------------- builders */

function buildLayer(report: Report, raw: Raw, id: ID, index: number): Layer {
  const r = new Reader(report, `Layer ${quote(id)}${report.within}`, 'a layer', raw)
  r.peek('id')
  const fallback = createLayer(`Layer ${index + 1}`, index, id)
  const layer: Layer = {
    id,
    name: r.required('name', text(LIMITS.name, 'name'), fallback.name),
    visible: r.required('visible', boolean, fallback.visible),
    locked: r.required('locked', boolean, fallback.locked),
    color: r.required('color', color, fallback.color),
  }
  // Its sheet: how solid it is, 0 to 1, or that it is outline only (the sheet with no surface). A layer with no
  // number, or with 0, has the see-through sheet and keeps no number; "outline only" is kept only when true, and
  // never beside a number: a file that says both is read as its number (`sheetKept`), which is what every build
  // from before that field draws from the same file, so one file reads one way everywhere.
  keepSheet(layer, { solid: r.optional('solid', number(0, 1)), outlineOnly: r.optional('outlineOnly', boolean) || undefined })
  keepSheetBox(layer, readSheetBox(r))
  keepSheetShape(layer, r.optional('sheetShape', sheetShape))
  // That it stands beside the layer before it, on one storey: kept only when true, and never on the lowest layer.
  const beside = r.optional('beside', boolean)
  if (beside && index === 0) r.warn('"beside" is for a layer that has a layer under it; ignored.')
  keepBeside(layer, beside && index > 0)
  // The glowing edge of its sheet: a glow as a style says one. A layer with no number, or with 0, keeps none, and
  // neither does one whose number is too faint to show: that one is told.
  const sheetGlow = r.optional('sheetGlow', number(GLOW_BOUNDS.least, GLOW_BOUNDS.most))
  if (sheetGlow !== undefined && sheetGlowTooFaint(sheetGlow)) r.warn(`"sheetGlow" was ${sheetGlow}, too faint to show; ignored.`)
  keepSheetGlow(layer, sheetGlow)
  // How much more of its colour its solid sheet wears: a number outside the bounds is told and left out, for it says
  // no colour that anybody chose.
  keepSheetTint(layer, r.optional('sheetTint', numberWithin(SHEET_TINT_BOUNDS.least, SHEET_TINT_BOUNDS.most)))
  r.finish(layer)
  return layer
}

/** The outline of a layer's sheet: a short plain word, as the style of a grid is. Whether this build draws such an outline is not asked. */
const sheetShape: Coerce<string> = (value) =>
  typeof value === 'string' && isThemeId(value)
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not an outline of a sheet like "${SHEET_SHAPES.join('" or "')}"` }

/** How each number of the box that a layer keeps of its sheet is read: the middle as a place, the size as a side of a shape. */
const SHEET_BOX_READERS: Readonly<Record<(typeof SHEET_BOX_NAMES)[number], Coerce<number>>> = {
  sheetDepth: number(1, EXTENT),
  sheetWidth: number(1, EXTENT),
  sheetX: number(-WORLD, WORLD),
  sheetZ: number(-WORLD, WORLD),
}

/**
 * The box that a layer keeps of its sheet: four numbers, each brought into its bounds as any number of a file
 * is, or none. A layer that says some of them, or one that is no number, keeps no box, and one sentence names
 * each that could not be read, as the reader says it of any number: a box made up from part of what was written
 * would lay a sheet where nobody put it.
 */
function readSheetBox(r: Reader): SheetBox | null {
  const said = SHEET_BOX_NAMES.map((name) => [name, r.peek(name)] as const)
  if (said.every(([, value]) => value === undefined)) return null
  const read = said.map(([name, value]) => [name, value !== undefined || r.empty(name) ? SHEET_BOX_READERS[name](value ?? null) : ({ ok: false, note: 'was missing' } as const)] as const)
  const kept: Partial<Record<(typeof SHEET_BOX_NAMES)[number], number>> = {}
  const unread: string[] = []
  for (const [name, outcome] of read) {
    if (outcome.ok) kept[name] = outcome.value
    else unread.push(`"${name}" ${outcome.note}`)
  }
  if (unread.length > 0) {
    r.warn(`the box of its sheet is ${listOf(SHEET_BOX_NAMES)} together, and ${unread.join(' and ')}; left the box out.`)
    return null
  }
  for (const [name, outcome] of read) if (outcome.ok && outcome.note) r.warn(`"${name}" ${outcome.note}.`)
  return sheetBoxKept(kept)
}

function buildNodeSim(r: Reader): Partial<NodeSim> | undefined {
  const s = r.optionalChild('sim', 'the data flow settings of a shape')
  if (!s) return undefined
  const sim: Partial<NodeSim> = {}
  const role = s.optional('role', choice(NODE_ROLES))
  if (role !== undefined) sim.role = role
  const rate = s.optional('rate', number(0, 1000))
  if (rate !== undefined) sim.rate = rate
  const delay = s.optional('delay', number(0, 3600))
  if (delay !== undefined) sim.delay = delay
  const routing = s.optional('routing', choice(NODE_ROUTINGS))
  if (routing !== undefined) sim.routing = routing
  s.finish()
  return sim
}

/**
 * The mark of what leaves a shape: kept only where it says a colour, since a mark is never stored empty. Its
 * glyph and its form go with the colour and are left out where the file does not say them.
 */
function buildMark(r: Reader): WorkMark | undefined {
  const mark = r.optionalChild('mark', 'the mark of what leaves a shape')
  if (!mark) return undefined
  const said = mark.optional('color', color)
  const glyph = mark.optional('glyph', glyphId)
  const form = mark.optional('form', choice(MARK_FORMS))
  if (mark.peek('color') === undefined) r.warn(`"${r.path('mark')}" says no colour; ignored.`)
  mark.finish()
  if (said === undefined) return undefined
  const built: WorkMark = { color: said }
  if (glyph !== undefined) built.glyph = glyph
  if (form !== undefined) built.form = form
  return built
}

/**
 * The pictures that lines of a sticky note name (./noteDocPictures.ts): the list of a note that reads as
 * Markdown alone, read by the one rule of the list from the room that the drawing has left. Undefined where
 * the shape keeps none.
 */
function readPicturesOfNote(r: Reader, node: NodeItem, room: PictureRoom): string[] | undefined {
  const written = r.peek('pictures')
  // A null under the key is said as every other value that is no list.
  if (written === undefined && !r.empty('pictures')) return undefined
  if (!readsAsMarkdown(node)) r.warn('"pictures" is the list of a sticky note that reads as Markdown, which this shape is not; ignored.')
  else if (!Array.isArray(written)) r.warn(`"pictures" was ${typeof written === 'string' ? 'a text' : describe(written)}, not a list; ignored.`)
  else {
    const read = readNotePictures(written, room)
    for (const note of read.notes) r.warn(`"pictures": ${note}`)
    if (read.pictures.length > 0) return read.pictures
  }
  return undefined
}

function buildNode(
  report: Report,
  raw: Raw,
  id: ID,
  resolveLayer: Resolve,
  groundLayerId: ID,
  resolveDiagram: Resolve,
  artworks: ArtworkTexts,
  files: FileTable | undefined,
  kinds: Resolve,
  explanations: FoundExplanations,
): NodeItem {
  const r = new Reader(report, `Shape ${quote(id)}${report.within}`, 'a shape', raw)
  r.peek('id')

  // A shape that names no kind is what it carries: an artwork shape if it has artwork, else its concept's basic
  // shape. A kind this build does not know is drawn as a rounded box.
  const conceptId = r.optional('concept', concept)
  const preset = conceptById(conceptId)
  const carriesArtwork = r.peek('art') !== undefined || r.peek('artSvg') !== undefined || r.peek('parts') !== undefined
  const kindIfAbsent = carriesArtwork ? 'art' : (preset?.kind ?? 'roundedBox')
  const kindIfUnusable = r.peek('kind') === undefined ? kindIfAbsent : 'roundedBox'
  const kind = r.required('kind', choice(KIND_NAMES), kindIfUnusable)
  const look = kind === 'art' ? artworkLook(r, preset, artworks, files) : plainLook(kind, preset)
  if (kind !== 'art') dropArtwork(r)

  const layerReference = r.need('layerId')
  let layerId = groundLayerId
  if (layerReference !== undefined) {
    const found = resolveLayer(layerReference)
    if (found !== undefined) layerId = found
    else r.warn(`${noSuchLayer('layer', 'layerId', layerReference)}; moved it to the ground layer.`)
  }

  const label = r.required('label', OWN_FIELD.label, '')
  const position = r.child('position', 'the position of a shape')
  const lift = r.required('lift', number(-EXTENT, EXTENT), 0)
  // A size and a style that are settled already are not read at all: what the file says of them described the
  // artwork that is gone, and faults in it are nothing to report.
  const size = look.settled ? null : r.child('size', 'the size of a shape')
  const rotation = r.required('rotation', number(-WORLD, WORLD), 0)
  const style = look.settled ? null : r.child('style', 'the style of a shape')
  if (look.settled) {
    r.peek('size')
    r.peek('style')
  }

  const node: NodeItem = {
    id,
    layerId,
    kind: look.kind,
    label,
    position: {
      x: position.required('x', OWN_FIELD.place, 0),
      z: position.required('z', OWN_FIELD.place, 0),
    },
    lift,
    size: size
      ? {
          width: size.required('width', OWN_FIELD.width, look.size.width),
          depth: size.required('depth', OWN_FIELD.depth, look.size.depth),
          height: size.required('height', OWN_FIELD.height, look.size.height),
        }
      : { ...look.size },
    rotation,
    style: style
      ? {
          fill: style.required('fill', color, look.style.fill),
          stroke: style.required('stroke', autoColor, look.style.stroke),
          strokeWidth: style.required('strokeWidth', number(0, 100), look.style.strokeWidth),
          textColor: style.required('textColor', autoColor, look.style.textColor),
          fontSize: style.required('fontSize', textSize, look.style.fontSize),
          bold: style.required('bold', boolean, look.style.bold),
          italic: style.required('italic', boolean, look.style.italic),
          opacity: style.required('opacity', number(0, 1), look.style.opacity),
        }
      : { ...look.style },
  }
  const markColor = style?.optional('markColor', autoColor)
  if (markColor !== undefined) node.style.markColor = markColor
  const font = style?.optional('font', choice(SHAPE_FONTS))
  if (font !== undefined) node.style.font = font
  const iconMode = style?.optional('iconMode', choice(ICON_MODES))
  if (iconMode !== undefined) node.style.iconMode = iconMode
  // A glow of 0 is no glow: the style then has no such property.
  const glow = style?.optional('glow', number(GLOW_BOUNDS.least, GLOW_BOUNDS.most))
  if (glow) node.style.glow = glow
  // A radius of 0 is no radius: the style then has no such property.
  const radius = style?.optional('radius', number(RADIUS_BOUNDS.least, RADIUS_BOUNDS.most))
  if (radius) node.style.radius = radius
  const corner = style?.optional('corner', cornerWord)
  if (corner !== undefined) node.style.corner = corner
  const frame = style?.optional('frame', zoneFrameWord)
  if (frame !== undefined) node.style.frame = frame
  const titleAs = style?.optional('titleAs', zoneTitleWord)
  if (titleAs !== undefined) node.style.titleAs = titleAs
  // A strength of 0 is a word, no floor or no frame: the style keeps it.
  for (const word of ZONE_STRENGTH_WORDS) {
    const strength = style?.optional(word, zoneStrengthWord)
    if (strength !== undefined) node.style[word] = strength
  }
  // A solid outline is no dash: the style then has no such property.
  const dash = style?.optional('dash', choice(DASHES))
  if (dash !== undefined && dash !== 'solid') node.style.dash = dash
  if (style) readDrawn(report, style, node.style, SHAPE_DRAWN)
  // The picture that a shape wears is of the table of files, not of the artwork that is gone: a settled style keeps it.
  const wears = style ?? r.nested('style', 'the style of a shape')
  const worn = wears ? readPictureFill(wears, PICTURE_WORDS.shape, files) : {}
  put(node.style, 'picture', worn.picture)
  put(node.style, 'pictureTile', worn.tile)
  // How the name of a shape is shown is the word of the shape, not of the artwork that is gone: a settled style keeps it too.
  put(node.style, 'labelMode', wears?.optional('labelMode', choice(LABEL_MODES)))
  // The prompt is the word of the shape as well. The label is read as the file has it: no sign is laid here.
  put(node.style, 'prompt', wears?.optional('prompt', promptWord))
  // So is the word for the inks of its label: the words of the label are of that shape.
  put(node.style, 'inks', wears?.optional('inks', inksWord))
  // A fill that runs is of the style as it was drawn: a settled style reads none of its words, as it reads no fill.
  if (style) Object.assign(node.style, readFillRun(style))
  if (conceptId !== undefined) node.concept = conceptId
  const was = r.optional('was', shapeWas)
  if (was !== undefined) {
    if (conceptId === undefined) r.warn('"was" is a word of a ready-made shape, which this shape is not; ignored.')
    else if (wasSort(was) === conceptId) r.warn('"was" names the ready-made shape that this shape is; ignored.')
    else node.was = was
  }
  // How the label reads is the word of a sticky note alone (./noteDoc.ts), and it has one value.
  const labelAs = r.optional('labelAs', choice(['markdown'] as const))
  if (labelAs !== undefined) {
    if (isStickyNote(node)) node.labelAs = labelAs
    else r.warn('"labelAs" is the word of a sticky note, which this shape is not; ignored.')
  }
  const pictures = readPicturesOfNote(r, node, explanations.room)
  if (pictures !== undefined) node.pictures = pictures
  const sim = buildNodeSim(r)
  if (sim) node.sim = sim
  const run = r.optionalChild('factory', 'the run properties of a shape')
  if (run) node.factory = readNodeFactory(run, kinds)
  const imageSrc = r.optional('imageSrc', imageSource)
  if (imageSrc !== undefined) node.imageSrc = imageSrc
  const file = readShapeFile(r.peek('file'), files, kind, (note) => r.warn(note))
  if (file !== undefined) node.file = file
  if (look.art !== undefined) node.art = look.art
  if (look.artSvg !== undefined) node.artSvg = look.artSvg
  if (look.parts !== undefined) node.parts = look.parts
  const locked = r.optional('locked', boolean)
  if (locked !== undefined) node.locked = locked
  const state = r.optional('state', stateText)
  if (isState(state)) node.state = state
  const accountId = r.optional('accountId', accountIdText)
  if (isAccountId(accountId)) node.accountId = accountId
  const groupId = r.optional('groupId', anId)
  if (groupId !== undefined) node.groupId = groupId
  // A shape may explode into any diagram of the document, its own included. One that is not there is no diagram.
  const link = r.peek('explodesTo')
  if (link !== undefined) {
    const diagramId = resolveDiagram(link)
    if (diagramId !== undefined) node.explodesTo = diagramId
    else if (idText(link) === null) r.warn(`"explodesTo" was ${describe(link)}, not the id of a diagram; ignored.`)
    else r.warn(`the diagram ${describe(link)} it explodes into does not exist; removed the link.`)
  }
  // Its form alone is held here. Where it leads is judged when it is followed (`placeOfLink`): nothing is read by it.
  const linked = r.peek('linkedDiagram')
  if (isLinkText(linked)) node.linkedDiagram = linked
  else if (linked !== undefined) r.warn(`"linkedDiagram" was ${describe(linked)}, not a path of at most ${LINK_MAX_LENGTH} characters on one line; ignored.`)
  const shows = explanations.namedBy(r)
  if (shows !== undefined) node.explainedBy = shows
  const mark = buildMark(r)
  if (mark) node.mark = mark
  // A person's word on where a run starts and ends (src/startEnd): true or false is kept, anything else dropped.
  const startPoint = r.optional('startPoint', boolean)
  if (startPoint !== undefined) node.startPoint = startPoint
  const endPoint = r.optional('endPoint', boolean)
  if (endPoint !== undefined) node.endPoint = endPoint
  readItemPhases(r, node)
  readLater(r, node, (noun, key) => report.unknownProperty(noun, key))

  position.finish()
  size?.finish()
  style?.finish(node.style)
  r.finish()
  return node
}

/**
 * How a shape's own place, name and size are read from a file. Each bound stands here once: for the shape
 * itself, which is mended, and for what the shape says of a later phase, which is not.
 */
const OWN_FIELD = {
  place: number(-WORLD, WORLD),
  label: text(LIMITS.label, 'label'),
  width: number(1, EXTENT),
  depth: number(1, EXTENT),
  // Free text is flat: a height of 0 is legitimate.
  height: number(0, EXTENT),
}

/** The value that the reader of a shape's own field takes as it is written, with nothing to say. Undefined for one that it would mend or refuse. */
function unmended<T>(read: Coerce<T>): (value: unknown) => T | undefined {
  return (value) => {
    const got = read(value)
    return got.ok && got.note === undefined ? got.value : undefined
  }
}

/** What may differ on a shape, from a later phase on or from a step of a story on: each value as the shape's own reader takes it, and never mended. */
const UNMENDED_FIELDS: DifferFields = {
  place: unmended(OWN_FIELD.place),
  label: unmended(OWN_FIELD.label),
  size: { width: unmended(OWN_FIELD.width), depth: unmended(OWN_FIELD.depth), height: unmended(OWN_FIELD.height) },
  colour: unmended(color),
}

/** What a shape says under `later`, one of them, and the place and the size inside one, in the words of a repair. */
const LATER_NOUN = 'a change of a shape from a phase on'
const LATER_PLACE_NOUN = 'the position of a shape from a phase on'
const LATER_SIZE_NOUN = 'the size of a shape from a phase on'

/** Hears each key that nobody knows, with what it is on. */
type UnknownKey = (noun: string, key: string) => void

/** Why something that a shape says of a later phase cannot stand as it is written: said once for a shape, for one and for several. */
const LATER_FAULTS = {
  object: ['1 change from a phase on was not written as an object; removed it', (n: number) => `${n} changes from a phase on were not written as objects; removed them`],
  phase: ['1 change from a phase on did not name its phase; removed it', (n: number) => `${n} changes from a phase on did not name their phase; removed them`],
  nothing: ['1 change from a phase on said nothing that changes; removed it', (n: number) => `${n} changes from a phase on said nothing that changes; removed them`],
  both: ['1 change from a phase on named both a ready-made shape and an outline; kept neither', (n: number) => `${n} changes from a phase on named both a ready-made shape and an outline; kept neither`],
  concept: ['1 change of shape named a ready-made shape that is not known; removed it', (n: number) => `${n} changes of shape named ready-made shapes that are not known; removed them`],
  kind: ['1 change of shape named no outline that a shape can change into; removed it', (n: number) => `${n} changes of shape named no outline that a shape can change into; removed them`],
  was: ['1 change of shape said by nothing that is known what the shape was before; removed that word', (n: number) => `${n} changes of shape said by nothing that is known what the shapes were before; removed those words`],
  zone: ['1 change of shape was into a zone, which is one shape in every phase; removed it', (n: number) => `${n} changes of shape were into a zone, which is one shape in every phase; removed them`],
  place: ['1 place from a phase on was not written as two numbers, x and z, within the bounds of a drawing; removed it', (n: number) => `${n} places from a phase on were not written as two numbers, x and z, within the bounds of a drawing; removed them`],
  name: [`1 name from a phase on was not written as a text of ${count(LIMITS.label)} characters at the most, free of control characters; removed it`, (n: number) => `${n} names from a phase on were not written as texts of ${count(LIMITS.label)} characters at the most, free of control characters; removed them`],
  note: ['1 name from a phase on was on a sticky note, which has one text in every phase; removed it', (n: number) => `${n} names from a phase on were on a sticky note, which has one text in every phase; removed them`],
  onZone: ['1 change of shape was on a zone, which is one shape in every phase; removed it', (n: number) => `${n} changes of shape were on a zone, which is one shape in every phase; removed them`],
  zoneName: ['1 name from a phase on was on a zone, which has one name in every phase; removed it', (n: number) => `${n} names from a phase on were on a zone, which has one name in every phase; removed them`],
  size: ['1 size from a phase on was not written as numbers, a width, a depth or a height, within the bounds of a shape; removed what was not', (n: number) => `${n} sizes from a phase on were not written as numbers, a width, a depth or a height, within the bounds of a shape; removed what was not`],
} as const

type LaterFault = keyof typeof LATER_FAULTS

/** The fault that a thing of an entry falls with where it is no such value. */
const fellAs = (thing: DifferThing): LaterFault => (thing === 'size' ? 'size' : thing === 'label' ? 'name' : 'place')

/** What the reader of an entry is told of its shape: what an entry may say of it (`laterLetsIn`), and whether it is a zone. */
interface LaterOf {
  lets: readonly DifferThing[]
  zone: boolean
}

/** The change of shape that an entry writes: the change, why it cannot stand, or undefined where it writes none. A zone changes into nothing, whatever the entry names. */
function laterChoice(written: Raw, onZone: boolean): KindChoice | LaterFault | undefined {
  const conceptId = own(written, 'concept')
  const kind = own(written, 'kind')
  if (onZone) return conceptId === undefined && kind === undefined ? undefined : 'onZone'
  if (conceptId !== undefined && kind !== undefined) return 'both'
  if (kind !== undefined) return typeof kind === 'string' && canBeLater({ kind: kind as ShapeKind }) ? { kind: kind as ShapeKind } : 'kind'
  if (conceptId === undefined) return undefined
  const read = concept(conceptId)
  if (!read.ok) return 'concept'
  return canBeLater({ concept: read.value }) ? { concept: read.value } : 'zone'
}

/** The change of shape with what the shape was before a turn of notation, where the entry says that beside a ready-made shape; `fell` where what it says cannot stand. */
function withWas(written: Raw, choice: KindChoice | LaterFault | undefined): { choice: KindChoice | LaterFault | undefined; fell: boolean } {
  const said = own(written, 'was')
  if (said === undefined) return { choice, fell: false }
  if (typeof choice !== 'object' || !('concept' in choice)) return { choice, fell: true }
  const was = wasSortRead(said)
  return was.ok && was.value !== choice.concept ? { choice: { ...choice, was: was.value }, fell: false } : { choice, fell: true }
}

/**
 * One entry as written, checked key by key: what stands of it, and why each thing that does not stand cannot.
 * What falls leaves standing what is written beside it: a change of shape, a place, a name, a size, and of a
 * size each measure beside one that fell. A size that names none of its three measures has fallen too, and so
 * has a name where `lets` takes none (`laterLetsIn`), with the sentence of a zone or of a sticky note.
 * `unknownKey` hears each key of the entry that nobody knows, and each inside its place and inside its size.
 */
function laterRead(written: unknown, { lets, zone }: LaterOf, unknownKey: UnknownKey): { entry?: LaterShape; faults: LaterFault[] } {
  if (!isRecord(written)) return { faults: ['object'] }
  for (const key of Object.keys(written)) if (!LATER_KEYS.includes(key)) unknownKey(LATER_NOUN, key)
  for (const key of unknownInPlace(written)) unknownKey(LATER_PLACE_NOUN, key)
  for (const key of unknownInSize(written)) unknownKey(LATER_SIZE_NOUN, key)
  const from = own(written, 'from')
  if (typeof from !== 'string') return { faults: ['phase'] }
  const { choice, fell: noWas } = withWas(written, laterChoice(written, zone))
  const { differs, fell } = readDiffers(written, lets, UNMENDED_FIELDS)
  const noMeasure = own(written, 'size') !== undefined && differs.size === undefined && !fell.includes('size')
  const oneName = !lets.includes('label') && own(written, 'label') !== undefined
  const faults: LaterFault[] = [...(typeof choice === 'string' ? [choice] : []), ...(noWas ? ['was' as const] : []), ...fell.map(fellAs), ...(noMeasure ? ['size' as const] : []), ...(oneName ? [zone ? ('zoneName' as const) : ('note' as const)] : [])]
  const entry = laterEntry(from, typeof choice === 'string' ? undefined : choice, differs)
  return entry ? { entry, faults } : { faults: faults.length > 0 ? faults : ['nothing'] }
}

/**
 * THE ONE READER of what is written under `later` of a shape, for a file and for whoever else hands a shape as
 * written: the first `LIMITS.phases` of a list are read and no more; an entry stays that is an object, names a
 * phase by a text and says at least one thing that stands: one of a ready-made shape that a shape may name and
 * an outline that a shape can change into, a place that is two numbers within the bounds of a shape's own
 * place, a name that the reader of a shape's own name takes as it is written (an empty one too), or a size of
 * which at least one measure is a number within the bounds of that measure of a shape's own size. A place, a
 * name and a measure are never mended. A zone keeps a place and a size and neither a name nor a change of shape,
 * and a sticky note keeps no name. Each kind of repair is said once for the shape, with its count; whether the
 * phase exists is `cleanPhases`' to say. The shape is always kept.
 */
export function readLater(r: Pick<FieldReader, 'peek' | 'warn'>, node: NodeItem, unknownKey: UnknownKey = () => undefined): void {
  const written = r.peek('later')
  if (written === undefined) return
  if (!Array.isArray(written)) {
    r.warn('its changes from a phase on were not written as a list; ignored them.')
    return
  }
  if (written.length > LIMITS.phases) r.warn(`it had more than ${LIMITS.phases} changes from a phase on; read the first ${LIMITS.phases}.`)
  // Never more of it than is read: a list may only claim to be long.
  const of: LaterOf = { lets: laterLetsIn(node), zone: isZone(node) }
  const read = Array.from({ length: Math.min(written.length, LIMITS.phases) }, (_, index) => laterRead(written[index], of, unknownKey))
  const faults = read.flatMap((one) => one.faults)
  for (const [fault, [one, several]] of Object.entries(LATER_FAULTS)) {
    const fell = faults.filter((why) => why === fault).length
    if (fell > 0) r.warn(`${fell === 1 ? one : several(fell)}.`)
  }
  const later = read.flatMap((one) => one.entry ?? [])
  if (later.length > 0) node.later = later
}

/** The shape an end of a connector points at, as written. A bare id is accepted in place of `{ nodeId, side }`. */
function endReference(r: Reader, key: 'source' | 'target'): { reference: unknown; reader: Reader | null } {
  const reader = r.nested(key, 'an end of a connector')
  return reader ? { reference: reader.peek('nodeId'), reader } : { reference: r.peek(key), reader: null }
}

/**
 * Where on the shape inside an end stands (`EdgeEnd.insideAt`): one of the four sides and a place along it, as an
 * end's own `side` and `offset` are read. Undefined where the file has none or what it has is no such place.
 */
function insidePlace(end: Reader): InsidePlace | undefined {
  const written = end.optionalChild('insideAt', 'the place of an end on the shape inside')
  if (!written) return undefined
  const side = written.optional('side', choice(INSIDE_SIDES))
  const offset = written.optional('offset', number(-1, 1))
  written.finish()
  if (side !== undefined && offset !== undefined) return { side, offset }
  end.warn(`"${end.path('insideAt')}" needs a "side" (n, s, e or w) and an "offset" from -1 to 1; ignored.`)
  return undefined
}

function buildEnd(r: Reader, key: 'source' | 'target', nodeId: ID, reader: Reader | null): EdgeEnd {
  if (!reader) {
    r.warn(`"${key}" was only a shape id; read as { "nodeId", "side": "auto" }.`)
    return { nodeId, side: 'auto' }
  }
  const end: EdgeEnd = { nodeId, side: reader.required('side', choice(SIDES), 'auto') }
  // Where along the side the end attaches (ARCHITECTURE 4.14): -1 … 1, and only a compass side has places along
  // it. Zero is kept: it pins the end to the middle, where an end without an offset may be moved to a lane of its
  // own. The side is judged as it was settled above, so an offset next to a missing or unknown side goes too.
  const offset = reader.optional('offset', number(-1, 1))
  if (offset !== undefined) {
    if (COMPASS_SIDES.has(end.side)) end.offset = offset
    else reader.warn(`"${reader.path('offset')}" only applies to the sides n, s, e and w, not to "${end.side}"; ignored.`)
  }
  // How high on its shape the end meets it (`EdgeEnd.rise`), kept beside every side. Zero is no rise: no key.
  const rise = reader.optional('rise', number(END_RISE_BOUNDS.least, END_RISE_BOUNDS.most))
  if (rise) end.rise = rise
  // The shape inside that the connector goes in at or comes out of (`EdgeEnd.inside`): an id, kept as written.
  // Whether the diagram this end's shape opens holds such a shape is asked where the whole document is read.
  const inside = reader.peek('inside')
  if (inside !== undefined) {
    const written = idText(inside)
    if (written !== null && isUsableId(written)) end.inside = written
    else reader.warn(`"${reader.path('inside')}" was ${describe(inside)}, not the id of a shape; ignored.`)
  }
  const place = insidePlace(reader)
  if (place) {
    if (end.inside !== undefined) end.insideAt = place
    else reader.warn(`"${reader.path('insideAt')}" is a place on the shape "inside" names, and this end names none; ignored.`)
  }
  reader.finish()
  return end
}

function buildWaypoints(report: Report, r: Reader): Vec2[] | undefined {
  const value = r.peek('waypoints')
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    r.warn(`"waypoints" was ${describe(value)}, not a list; ignored.`)
    return undefined
  }
  const points: Vec2[] = []
  const considered = Math.min(value.length, LIMITS.waypoints)
  for (let i = 0; i < considered; i++) {
    const point: unknown = value[i]
    if (!isRecord(point)) continue
    const x = own(point, 'x')
    const z = own(point, 'z')
    const usable = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= WORLD
    if (!usable(x) || !usable(z)) continue
    points.push({ x: asWritten(x), z: asWritten(z) })
    if (Object.keys(point).length > 2) report.once('bend point', 'Ignored unknown properties on a bend point.')
  }
  if (value.length > considered) {
    r.warn(`had ${count(value.length)} bend points; kept the first ${count(LIMITS.waypoints)}.`)
  }
  const malformed = considered - points.length
  if (malformed > 0) r.warn(`removed ${count(malformed)} malformed bend ${malformed === 1 ? 'point' : 'points'}.`)
  return points
}

function buildEdgeFlow(r: Reader): Partial<EdgeFlow> | undefined {
  const f = r.optionalChild('flow', 'the data flow settings of a connector')
  if (!f) return undefined
  const flow: Partial<EdgeFlow> = {}
  const enabled = f.optional('enabled', boolean)
  if (enabled !== undefined) flow.enabled = enabled
  // A packet on a connector with no speed would never arrive.
  const speed = f.optional('speed', number(1, EXTENT))
  if (speed !== undefined) flow.speed = speed
  const weight = f.optional('weight', number(0, WORLD))
  if (weight !== undefined) flow.weight = weight
  const packetColor = f.optional('color', autoColor)
  if (packetColor !== undefined) flow.color = packetColor
  const size = f.optional('size', number(0.1, 1000))
  if (size !== undefined) flow.size = size
  f.finish()
  return flow
}

/**
 * The sides of a connector's end are sides of the stage: north is the top of the page, however the shape is
 * rotated. A drawing saved before that was so holds them as sides of the shape itself, which turned with it.
 * The two differ only for an end with a side on a rotated shape, so a connector with such an end is SAVED with
 * this mark, and one that is read from a saved text without it is of before: its end is tied once to the side
 * of the stage where it stood (`tiedToStage`).
 *
 * The mark is of a saved text alone. Nothing in memory holds it, a turn changes no connector, and a drawing that
 * is handed over as an object (the app's own, a server's answer, what an operation built) says sides of the
 * stage and is read as it is: only a text is a file that an earlier copy may have written. A whole drawing that
 * a door hands out as an object carries the mark too (`documentAnswered`): whoever writes it down has a file.
 */
const SIDES_KEY = 'sides'
const SIDES_OF_STAGE = 'stage'

/**
 * True for a connector that carries the mark: one with an end that has a side on a rotated shape of its diagram.
 * The writer of a file and the answer of a door both ask here, so a drawing says the same in both.
 */
function carriesSidesMark(nodes: Readonly<Record<ID, NodeItem>>, edge: EdgeItem): boolean {
  if (!isRecord(nodes) || !isRecord(edge)) return false
  return [edge.source, edge.target].some((end) => {
    const node = isRecord(end) ? nodes[end.nodeId] : undefined
    return isRecord(node) && sideOnRotatedShape(node, end)
  })
}

/** One diagram with the mark on the connectors that carry it: the diagram itself where none does, or all do already. */
function sidesSaid<T extends Pick<DiagramContent, 'nodes' | 'edges'>>(content: T): T {
  if (!isRecord(content) || !isRecord(content.edges)) return content
  const held: Raw = content.edges
  const saying = Object.keys(held).filter((id) => carriesSidesMark(content.nodes, content.edges[id]) && own(held[id] as Raw, SIDES_KEY) !== SIDES_OF_STAGE)
  if (saying.length === 0) return content
  const edges: Raw = { ...held }
  for (const id of saying) edges[id] = { ...(held[id] as Raw), [SIDES_KEY]: SIDES_OF_STAGE }
  return { ...content, edges }
}

/**
 * A drawing as a door hands it out whole as an object: the answer of the server, `--json` of the command line,
 * the MCP server's document. It is the drawing with the mark of `SIDES_KEY` on every connector that a file
 * carries it on, in every diagram, and nothing else is changed: so an answer that is written down as it came is
 * a file of now, and its connectors open where they are. The reader takes the mark from an object as from a
 * text and keeps it on nothing. A drawing in which no connector says the mark is handed out as it is.
 */
export function documentAnswered(doc: ArchDocument): ArchDocument {
  if (!isRecord(doc)) return doc
  const out = sidesSaid(doc)
  const diagrams = isRecord(doc.diagrams) ? Object.entries(doc.diagrams).map(([id, diagram]) => [id, sidesSaid(diagram)] as const) : []
  const trail = Array.isArray(doc.trail) ? doc.trail.map(sidesSaid) : []
  const inside = diagrams.some(([id, diagram]) => diagram !== doc.diagrams?.[id])
  const under = trail.some((frame, i) => frame !== doc.trail?.[i])
  return inside || under ? { ...out, ...(inside ? { diagrams: Object.fromEntries(diagrams) } : {}), ...(under ? { trail } : {}) } : out
}

/**
 * What a connector says as a band of a Sankey (`EdgeItem.value`, `sankey`, `back`, `bow`; ./sankey.ts): each as
 * it is written or not at all, for half a value is a wrong value. An amount is a number within its bound, never a
 * text read as one and never a number below nought without its sign; the Sankey is named by an id as every id of
 * a file is (`isUsableId`); that the band goes back is said by true alone, and false says what no word says.
 * Of a connector that names a Sankey and says no amount that can be used, the Sankeys' reader says the one
 * sentence (`buildSankeys`). A bend is a number within its bound and never a nearer one, on a connector that
 * names a Sankey; where a rule of the Sankeys then makes that connector a plain one, the bend goes with the name
 * (`asPlainConnector`).
 */
function readBand(report: Report, r: Reader, edge: EdgeItem): void {
  const sankey = r.peek('sankey')
  if (typeof sankey === 'string' && isUsableId(sankey)) edge.sankey = sankey
  else if (sankey !== undefined) r.warn(`"sankey" was ${describe(sankey)}, not the id of a Sankey; ignored.`)
  const amount = r.peek('value')
  if (isAmount(amount)) edge.value = asWritten(amount)
  else if (amount !== undefined && edge.sankey === undefined) r.warn(`"value" was ${describe(amount)}, not a number from 0 to ${SANKEY_LIMITS.amount}; ignored.`)
  const back = r.peek('back')
  if (back === true) edge.back = true
  else if (back !== undefined && back !== false) r.warn(`"back" was ${describe(back)}, not true; ignored.`)
  const bow = r.peek('bow')
  if (bow === undefined) return
  if (!isBandBow(bow)) r.warn(`"bow" was ${describe(bow)}, not a number from ${SANKEY_LIMITS.bowLeast} to ${SANKEY_LIMITS.frameMost} either way; ignored.`)
  else if (edge.sankey === undefined) r.warn('"bow" was said by a connector that names no Sankey; ignored.')
  else edge.bow = bow
  if (edge.bow === undefined) report.bendLeftOut(edge.id)
}

/** Null when the connector cannot be kept: an end is missing. Both ends may be the same shape: a loop. */
function buildEdge(
  report: Report,
  raw: Raw,
  id: ID,
  nodes: Readonly<Record<ID, NodeItem>>,
  saved: boolean,
  resolveNode: Resolve,
  kinds: Resolve,
  explanations: FoundExplanations,
): EdgeItem | null {
  const r = new Reader(report, `Connector ${quote(id)}${report.within}`, 'a connector', raw)
  r.peek('id')

  // Ends first: nothing else about a connector is worth a warning when it is about to be removed.
  const from = endReference(r, 'source')
  const to = endReference(r, 'target')
  const sourceId = resolveNode(from.reference)
  const targetId = resolveNode(to.reference)
  let problem: string | null = null
  if (sourceId === undefined) problem = whyNoEnd('source', from.reference)
  else if (targetId === undefined) problem = whyNoEnd('target', to.reference)
  if (sourceId === undefined || targetId === undefined || problem !== null) {
    report.add(`Connector ${quote(id)}${report.within} was removed: ${problem}.`)
    return null
  }

  const source = buildEnd(r, 'source', sourceId, from.reader)
  const target = buildEnd(r, 'target', targetId, to.reader)
  const routing = r.required('routing', choice(ROUTINGS), 'orthogonal')
  const label = r.required('label', text(LIMITS.label, 'label'), '')
  const style = r.child('style', 'the style of a connector')
  const edge: EdgeItem = {
    id,
    source,
    target,
    routing,
    label,
    style: {
      color: style.required('color', autoColor, DEFAULT_EDGE_STYLE.color),
      width: style.required('width', number(0.1, 100), DEFAULT_EDGE_STYLE.width),
      dash: style.required('dash', choice(DASHES), DEFAULT_EDGE_STYLE.dash),
      arrowStart: style.required('arrowStart', choice(ARROW_HEADS), DEFAULT_EDGE_STYLE.arrowStart),
      arrowEnd: style.required('arrowEnd', choice(ARROW_HEADS), DEFAULT_EDGE_STYLE.arrowEnd),
      opacity: style.required('opacity', number(0, 1), DEFAULT_EDGE_STYLE.opacity),
    },
  }
  // Optional: a connector that says no size for its text follows its drawing, and has no such property.
  put(edge.style, 'fontSize', style.optional('fontSize', textSize))
  // Optional too: a connector that says no colour for its text or for the plate under it has no such property.
  put(edge.style, 'textColor', style.optional('textColor', color))
  // A file of an earlier form says the word for no plate where the colour stands: it is read as the word, with no note.
  const earlierPlate = earlierTextPlate(style.peek('textBackground'))
  if (!earlierPlate) put(edge.style, 'textBackground', style.optional('textBackground', color))
  put(edge.style, 'font', style.optional('font', choice(SHAPE_FONTS)))
  // A glow of 0 is no glow: the connector then has no such property.
  put(edge.style, 'glow', style.optional('glow', number(GLOW_BOUNDS.least, GLOW_BOUNDS.most)) || undefined)
  put(edge.style, 'animate', style.optional('animate', animateWord))
  put(edge.style, 'textPlate', style.optional('textPlate', textPlateWord) ?? earlierPlate)
  readDrawn(report, style, edge.style, CONNECTOR_DRAWN)
  const flow = buildEdgeFlow(r)
  if (flow) edge.flow = flow
  const run = r.optionalChild('factory', 'the run properties of a connector')
  if (run) edge.factory = readEdgeFactory(run, kinds)
  const waypoints = buildWaypoints(report, r)
  if (waypoints) edge.waypoints = waypoints
  // Where a person put the label along the line (`EdgeItem.labelAlong`): a share of the line's length, kept as
  // written. Anything else is no place: the label then stands where the router puts it.
  const along = r.peek('labelAlong')
  if (along !== undefined) {
    if (typeof along === 'number' && along >= 0 && along <= 1) edge.labelAlong = asWritten(along)
    else r.warn(`"labelAlong" was ${describe(along)}, not a number from 0 to 1; ignored.`)
  }
  // What a loop says of itself (`EdgeItem.logic`): a word of the one table, on a connector from a shape to itself.
  const logic = r.optional('logic', choice(LOOP_LOGIC_KINDS))
  if (logic !== undefined) {
    if (isLoop(edge)) edge.logic = logic
    else r.warn(`"logic" was ${describe(logic)}, which only a connector from a shape to itself can say; ignored.`)
  }
  // What the connector says of its two shapes (`EdgeItem.means`): a word of the one table, to the letter.
  put(edge, 'means', r.optional('means', choice(LINE_MEANINGS)))
  // Which of its arrowheads somebody said (`EdgeItem.headsSaid`): one of the three words, to the letter.
  put(edge, 'headsSaid', r.optional('headsSaid', choice(HEADS_SAID)))
  const shows = explanations.namedBy(r)
  if (shows !== undefined) edge.explainedBy = shows
  readItemPhases(r, edge)
  readBand(report, r, edge)
  if (r.optional(SIDES_KEY, choice([SIDES_OF_STAGE])) === undefined && saved) {
    edge.source = tiedToStage(nodes[edge.source.nodeId], edge.source)
    edge.target = tiedToStage(nodes[edge.target.nodeId], edge.target)
  }

  style.finish(edge.style)
  r.finish(edge)
  return edge
}

/** Why a loop of a file is removed, as its sentence ends. */
function homeLoopFault(no: NoHomeLoop): string {
  switch (no.why) {
    case 'noHome':
      return 'its home is not a shape in the same diagram'
    case 'noEnd':
      return 'its end is not a shape in the same diagram'
    case 'same':
      return 'its home and its end are the same shape; a connector from a shape to itself belongs under "edges"'
    case 'taken':
      return `there is already a loop from this home to this end (${quote(no.by)})`
  }
}

/** Why a shape is left out of the shapes that a loop of a file passes, as its sentence ends. */
function lostMemberFault(why: Exclude<LostMember, 'full'>): string {
  switch (why) {
    case 'noShape':
      return 'it is not a shape in the same diagram'
    case 'zone':
      return 'it is a zone'
    case 'isHome':
      return "it is the loop's home"
    case 'isEnd':
      return "it is the loop's end"
    case 'twice':
      return 'the loop passes it already'
  }
}

/**
 * One of the two lists of a loop as it was written (`out`, `back`): at most as many entries as a loop may pass,
 * each read as a reference to a shape. An entry that names no shape keeps its place as nothing, so that the rule
 * of the model counts the entries as the file wrote them. Undefined where the loop says no such list. Asked
 * without `need`: a loop that says no list says nothing of one, and none is filled in.
 */
function tripOf(r: Reader, trip: HomeLoopTrip, resolveNode: Resolve): Array<ID | undefined> | undefined {
  const value = r.peek(trip)
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    r.warn(`"${r.path(trip)}" was ${describe(value)}, not a list of shapes; ignored.`)
    return undefined
  }
  const most = LIMITS.loopMembers
  if (value.length > most) r.warn(`"${r.path(trip)}" had ${count(value.length)} shapes; kept the first ${count(most)}.`)
  // Never more of it than is kept: a list may only claim to be huge.
  return Array.from({ length: Math.min(value.length, most) }, (_, index) => resolveNode(value[index]))
}

/**
 * A loop of a file with the shapes that it passes on its two trips as they were written, held to the one rule of
 * the model (`trueHomeLoop`): an entry that may not stand is left out with one sentence that names its list and
 * its number, and where both lists together hold too many, one sentence says so.
 */
function withTrips(r: Reader, nodes: Record<ID, NodeItem>, loop: HomeLoop, out: Array<ID | undefined> | undefined, back: Array<ID | undefined> | undefined): HomeLoop {
  // What named no shape is held as nothing: the rule leaves it out and says so.
  const written = { ...loop, ...(out === undefined ? {} : { out: out as ID[] }), ...(back === undefined ? {} : { back: back as ID[] }) }
  let tooMany = false
  return trueHomeLoop(nodes, written, (trip, at, why) => {
    if (why !== 'full') r.warn(`shape ${at + 1} of "${r.path(trip)}" was removed: ${lostMemberFault(why)}.`)
    else if (!tooMany) r.warn(`"out" and "back" held more than ${count(LIMITS.loopMembers)} shapes together; kept the first ${count(LIMITS.loopMembers)}.`)
    tooMany ||= why === 'full'
  })
}

/**
 * How wide a loop is, as a file says it. A number above the most is limited to it. What is not above the least is
 * no width: it is left out, and the loop is drawn as one that says none, never as a thin loop that nobody wrote.
 */
const loopWide: Coerce<number> = (value) => {
  const read = number(Number.NEGATIVE_INFINITY, HOME_LOOP_WIDE.most)(value)
  return read.ok && !isHomeLoopWide(read.value) ? { ok: false, note: `was ${read.value}, not above ${HOME_LOOP_WIDE.above}` } : read
}

/** A number of a point as a file says it: any finite number, and one written as a text is read as the number. */
const bendNumber = number(Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY)

/** How far out a point lies, as a file says it: a number above the most is limited to it, and the point stays. */
const bendBy: Coerce<number> = (value) => number(Number.NEGATIVE_INFINITY, HOME_LOOP_BEND_BY_MOST)(value)

/** A bound of `at` as a sentence says it: to four places, which is the bound to the letter of what a file may say. */
const atSaid = (bound: number): string => bound.toFixed(4)

/**
 * The points that bend one side of a loop, as a file says them (`outBends`, `backBends`), held to the one rule of
 * the model (`trueHomeLoopBends`): new points with their two numbers alone, in the order of `at`. Never more of a
 * list is read than a side may hold: a list may only claim to be huge. What is no list is ignored with one
 * sentence, and each entry that is no point is left out with one sentence that names its list and its number.
 * Undefined where the loop says no such list or no point of it stands: the loop then has no such key.
 */
function bendsOf(r: Reader, trip: HomeLoopTrip): HomeLoopBendPoint[] | undefined {
  const key = homeLoopBendsKey(trip)
  const value = r.peek(key)
  if (value === undefined) return undefined
  const list = `"${r.path(key)}"`
  if (!Array.isArray(value)) {
    r.warn(`${list} was ${describe(value)}, not a list of points; ignored.`)
    return undefined
  }
  const most = LIMITS.loopBends
  if (value.length > most) r.warn(`${list} had ${count(value.length)} points; kept the first ${count(most)}.`)
  const gone = (index: number, why: string) => r.warn(`point ${index + 1} of ${list} was removed: ${why}.`)
  // What is no pair of two numbers keeps its place as nothing, so that the rule counts the entries as the file wrote them.
  const written = Array.from({ length: Math.min(value.length, most) }, (_, index) => {
    const entry: unknown = value[index]
    if (!isRecord(entry)) return gone(index, `it was ${describe(entry)}, not a point`)
    const [at, by] = [bendNumber(own(entry, 'at')), bendBy(own(entry, 'by'))]
    // Of an entry with two faults the first is said: one sentence for each point that is left out.
    if (!at.ok) return gone(index, `its "at" ${at.note}`)
    if (!by.ok) return gone(index, `its "by" ${by.note}`)
    for (const [name, read] of [['at', at], ['by', by]] as const) if (read.note) r.warn(`"${name}" of point ${index + 1} of ${list} ${read.note}.`)
    return { at: at.value, by: by.value }
  })
  const points = trueHomeLoopBends(written, (index, lost) => {
    const point = written[index]
    if (lost.why === 'near') gone(index, `it stands too near point ${lost.near + 1} of the list`)
    else if (lost.why === 'at' && point) gone(index, `its "at" was ${point.at}, not from ${atSaid(HOME_LOOP_BENDS.least)} to ${atSaid(HOME_LOOP_BENDS.last)}`)
    else if (lost.why === 'by' && point) gone(index, `its "by" was ${point.by}, not above 0`)
  })
  // Each point is a new object either way: the rule hands back the list that was made here or one of its own making.
  return points.length > 0 ? (points as HomeLoopBendPoint[]) : undefined
}

/**
 * The loops of one diagram, held to the rules of a loop (model/homeLoop.ts) against the shapes that were read and
 * the loops kept before it: one that breaks a rule is removed with one sentence. A colour that is none takes the
 * next free one at its home. Of the shapes that a loop passes between its home and its end, one that it may not
 * pass is left out with one sentence, and the loop is kept. Each loop is read once: the tally answers for the
 * loops kept so far. A loop keeps a property that this build does not know (`keptAsWritten`).
 */
function buildHomeLoops(report: Report, value: unknown, nodes: Record<ID, NodeItem>, resolveNode: Resolve): Record<ID, HomeLoop> {
  const loops: Record<ID, HomeLoop> = {}
  const kept = tallyHomeLoops({ nodes })
  for (const item of collect(report, value, HOME_LOOPS).items) {
    const r = new Reader(report, `Loop ${quote(item.id)}${report.within}`, 'a loop', item.raw)
    r.peek('id')
    // No shape has an empty id: a reference that finds nothing is no shape of the diagram.
    const home = resolveNode(r.peek('home')) ?? ''
    const end = resolveNode(r.peek('end')) ?? ''
    const no = kept.whyNot(home, end)
    if (no !== null) {
      report.add(`Loop ${quote(item.id)}${report.within} was removed: ${homeLoopFault(no)}.`)
      continue
    }
    const shade = r.required('color', color, kept.nextColor(home))
    // The trip that is not drawn: one of the two words, else the loop is kept and drawn whole.
    const hidden = r.optional('hidden', choice(HOME_LOOP_TRIPS))
    // What the loop says on each trip, read as the text of a connector; a text of blanks alone is no text.
    const outLabel = r.optional('outLabel', text(LIMITS.label, 'label'))
    const backLabel = r.optional('backLabel', text(LIMITS.label, 'label'))
    const wide = r.optional('wide', loopWide)
    const outBends = bendsOf(r, 'out')
    const backBends = bendsOf(r, 'back')
    const written: HomeLoop = { id: item.id, home, end, color: shade, ...(wide === undefined ? {} : { wide }), ...(outBends ? { outBends } : {}), ...(backBends ? { backBends } : {}), ...(outLabel?.trim() ? { outLabel } : {}), ...(backLabel?.trim() ? { backLabel } : {}), ...(hidden === undefined ? {} : { hidden }) }
    const out = tripOf(r, 'out', resolveNode)
    const back = tripOf(r, 'back', resolveNode)
    // A loop that says no list is kept as it was read: nothing more is made for it.
    const loop = out === undefined && back === undefined ? written : withTrips(r, nodes, written, out, back)
    loops[item.id] = loop
    kept.add(loop)
    r.finish(loop)
  }
  return loops
}

function whyNoEnd(end: 'source' | 'target', reference: unknown): string {
  if (reference === undefined) return `it has no ${end} shape`
  return idText(reference) === null
    ? `its ${end} was ${describe(reference)}, not the id of a shape`
    : `its ${end} shape ${describe(reference)} does not exist`
}

function buildSettings(report: Report, top: Reader, files: FileTable | undefined): DocSettings {
  const value = top.need('settings')
  if (value !== undefined && !isRecord(value)) {
    top.warn(`"settings" was ${describe(value)}, not an object; used the defaults.`)
  }
  const r = new Reader(report, 'Settings', 'the settings', isRecord(value) ? value : null)
  const d = DEFAULT_SETTINGS
  const background = r.required('background', color, d.background)
  const layerSpacing = r.required('layerSpacing', number(0, 2000), d.layerSpacing)
  const showLayerPlanes = r.required('showLayerPlanes', boolean, d.showLayerPlanes)
  const showGrid = r.required('showGrid', boolean, d.showGrid)
  // Optional: documents saved before shadows became a setting simply do not have it.
  const showShadows = r.optional('showShadows', boolean) ?? d.showShadows
  const gridSize = r.required('gridSize', number(1, 200), d.gridSize)
  const snapToGrid = r.required('snapToGrid', boolean, d.snapToGrid)
  const gridColor = r.optional('gridColor', color)
  const gridStyleWord = r.optional('gridStyle', gridStyle)
  const labelMode = r.required('labelMode', choice(LABEL_MODES), d.labelMode)
  // Optional: documents saved before there were shape themes are drawn with the basic shapes. A theme this
  // build does not have is kept all the same: it may come from a newer build or be added at run time, and until
  // then the diagram is drawn as the classic theme draws it (`shapeThemeOf`).
  const shapeTheme = r.optional('shapeTheme', shapeThemeId) ?? d.shapeTheme
  const dimLevel = r.optional('dimLevel', dimSetting)
  const connectorFontSize = r.optional('connectorFontSize', textSize)
  // Read and kept, and nothing more: no shape is resized by what a file says for its drawing.
  const shapeFontSize = r.optional('shapeFontSize', asTheFieldWrites)
  // The look of the drawing and the canvas colour that it replaced: a record for the way back. The colour means
  // nothing without the look, and a drawing that says neither is as drawn.
  const palette = r.optional('palette', choice(DRAWING_LOOKS))
  const paletteOver = r.optional('paletteOver', color)
  if (paletteOver !== undefined && palette === undefined) r.warn('"paletteOver" is kept only beside "palette"; ignored.')
  // A file can only turn these two on: whatever else stands there is ignored and not written back.
  const bundles = r.optional('bundles', onlyTrue)
  const layersApart = r.optional('layersApart', onlyTrue)
  const canvas = readPictureFill(r, PICTURE_WORDS.canvas, files)
  const canvasRun = readFillRun(r, CANVAS_RUN_WORDS)
  const s = r.child('sim', 'the data flow settings')
  const sim: SimSettings = {
    speed: s.required('speed', number(0.01, 100), d.sim.speed),
    maxPackets: s.required('maxPackets', number(0, 100_000), d.sim.maxPackets),
    seed: s.required('seed', number(-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER), d.sim.seed),
    showCounters: s.required('showCounters', boolean, d.sim.showCounters),
  }
  s.finish()
  const settings: DocSettings = { background, layerSpacing, showLayerPlanes, showGrid, showShadows, gridSize, snapToGrid, labelMode, shapeTheme, sim }
  put(settings, 'gridColor', gridColor)
  put(settings, 'gridStyle', gridStyleWord)
  if (typeof dimLevel === 'number') settings.dimLevel = dimLevel
  put(settings, 'connectorFontSize', connectorFontSize)
  put(settings, 'shapeFontSize', shapeFontSize)
  put(settings, 'palette', palette)
  if (palette !== undefined) put(settings, 'paletteOver', paletteOver)
  put(settings, 'bundles', bundles)
  put(settings, 'layersApart', layersApart)
  put(settings, 'backgroundPicture', canvas.picture)
  put(settings, 'backgroundPictureTile', canvas.tile)
  Object.assign(settings, canvasRun)
  r.finish(settings)
  return settings
}

function triple(value: unknown): [number, number, number] | null {
  if (!Array.isArray(value) || value.length !== 3) return null
  const [x, y, z]: unknown[] = value
  const usable = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= CAMERA
  return usable(x) && usable(y) && usable(z) ? [asWritten(x), asWritten(y), asWritten(z)] : null
}

/**
 * The pose of a camera under `key` of `r`: a saved view's `pose`, the `shot` of a scenario's step. The one reader
 * of a pose, so the two are held to the same. Null when there is no pose to keep: a camera needs a usable
 * position and something else to look at. `reader` is the caller's to finish, once it has said what it has to.
 */
function readPose(r: Reader, key: string, noun: string): { pose: CameraPose; reader: Reader } | null {
  const p = r.nested(key, noun)
  const position = triple(p?.peek('position'))
  const target = triple(p?.peek('target'))
  if (!p || !position || !target || position.every((n, i) => n === target[i])) return null
  const pose: CameraPose = {
    position,
    target,
    projection: p.required('projection', choice(PROJECTIONS), 'perspective'),
    zoom: p.required('zoom', number(CAMERA_LEAST_ZOOM, WORLD), 1),
  }
  return { pose, reader: p }
}

/** Null when the view cannot be kept: a camera needs a usable position and something else to look at. */
function buildView(report: Report, raw: Raw, id: ID, index: number): SavedView | null {
  const r = new Reader(report, `Saved view ${quote(id)}${report.within}`, 'a saved view', raw)
  r.peek('id')
  const camera = readPose(r, 'pose', 'the camera of a saved view')
  if (!camera) {
    report.add(`Saved view ${quote(id)}${report.within} was removed: its camera position is not usable.`)
    return null
  }
  const name = r.required('name', text(LIMITS.name, 'name'), `View ${index + 1}`)
  // The mark is kept only as `true`: a view that is not the start view carries nothing.
  const start = r.optional('start', boolean)
  // So is the word of a slow turn, and only on the view that carries the mark (model/startView.ts).
  const slowTurn = r.optional('slowTurn', boolean)
  camera.reader.finish()
  const view: SavedView = start ? { id, name, pose: camera.pose, start, ...(slowTurn ? { slowTurn } : {}) } : { id, name, pose: camera.pose }
  r.finish(view)
  if (slowTurn && !start) {
    report.once(`slowTurn off the start view\n${report.within}`, `"slowTurn" is kept on the start view alone; left it out${report.within}, first on the saved view ${quote(name)}.`)
  }
  return view
}

/* --------------------------------------------------------------- AI factory */

// What a shape, a connector and the document know for a run (docs/design/ai-factory-core.md, 2.2), read the way
// everything else is: one known field at a time, a number clamped, a text cleaned, a list cut to its limit, and
// what cannot be repaired left out, each with a warning. Nothing here refuses a document (its totals were
// counted before any of this is read: `checkFactoryTotals`).

/**
 * When a shape works. 'closed' was written 'never' for a few hours of 23 November 2026: a file from then opens,
 * read as 'closed', with nothing said and no repair counted (docs/design/ai-factory-spec.md, 3.4).
 */
const workingHours: Coerce<NodeFactory['hours']> = (value) => choice(WORKING_HOURS)(value === 'never' ? 'closed' : value)

const seconds = number(0, FACTORY_LIMITS.seconds)
const share = number(0, 1)
const weight = number(0, FACTORY_LIMITS.weight)
const money = number(0, FACTORY_LIMITS.money)
// Counts are whole numbers, as the operations hold them (`src/api/ops.ts`): how many work at once, wait, gather,
// come back or arrive, how often a call is made, the day of the week and the seed. A fraction is rounded, and said.
const workCount = whole(0, FACTORY_LIMITS.work)
const repeats = whole(0, FACTORY_LIMITS.times)
const seed = whole(-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)
const words = text(FACTORY_LIMITS.text, 'label')
const shortLine = text(LIMITS.name, 'line')
const OUTCOME_NAME = new RegExp(`^\\p{L}[\\p{L}\\p{M}\\p{Nd} ]{0,${FACTORY_LIMITS.outcomeName - 1}}$`, 'u')

/**
 * Whether a text can be the name of an outcome: 1 to 24 letters, digits or spaces, the first a letter (of any
 * script), and not a name every object already has ("constructor"): outcomes are keys of a map.
 */
export function isOutcomeName(name: string): boolean {
  return OUTCOME_NAME.test(name) && !(name in Object.prototype)
}

/** The outcome a hand-off waits for: the name of one, or '' for any that is not bad. */
const outcomeAsked: Coerce<string> = (value) =>
  value === '' || (typeof value === 'string' && isOutcomeName(value))
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not the name of an outcome` }

/**
 * Whether a text can be the name of something said about a shape (`facts`): a short line, safe as a key. Exported,
 * as `isOutcomeName` is, so that an operation takes exactly the names a file keeps.
 */
export function isFactName(name: string): boolean {
  if (name.length > FACTORY_LIMITS.factName || name.trim() === '' || isTakenName(name)) return false
  const read = text(FACTORY_LIMITS.factName, 'name')(name)
  return read.ok && read.value === name
}

/** The id of a glyph: a plain lower-case name. Whether this build draws such a glyph is not asked, as with a shape theme. */
const glyphId: Coerce<string> = (value) =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(value)
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not the id of a glyph` }

const BUILT_IN_KINDS: ReadonlyMap<string, WorkKind> = new Map(WORK_KINDS.map((kind) => [kind.id, kind]))
/** What a kind of work looks like when the file does not say: as a task does, which is what an unknown kind reads as. */
const PLAIN_KIND = { color: '#2684ff', glyph: 'square-check' }

/**
 * A kind of work by the id it was written with: one of the document's own (by the id that one ended up with),
 * else a built-in one, else any usable id, kept as it was written. A kind the document does not have is not a
 * repair: it reads as a task wherever a kind is read (`workKind`), and a file from a build with one more
 * built-in kind must not lose it here. Only what is no id at all is left out. `none`: whether '' may stand
 * there, which says "as it came" on a shape, "the usual kind" where a connector carries and "any kind" where it
 * takes only one.
 */
function kindNamed(kinds: Resolve, none: boolean): Coerce<string> {
  return (value) => {
    if (value === '' && none) return { ok: true, value }
    const id = kinds(value) ?? plainId(value)
    if (id === undefined) return { ok: false, note: `was ${describe(value)}, not the id of a kind of work` }
    return typeof value === 'string' ? { ok: true, value: id } : { ok: true, value: id, note: `was ${describe(value)}, read as text` }
  }
}

/** The document's own kinds of work, read before anything that may name one. */
function buildKinds(report: Report, f: Reader): { kinds: WorkKind[]; resolve: Resolve } {
  const found = collect(report, f.need('kinds'), WORK_KIND_LIST)
  const kinds = found.items.map((item) => {
    const r = new Reader(report, `Kind of work ${quote(item.id)}`, 'a kind of work', item.raw)
    r.peek('id')
    // One of the document's with the id of a built-in kind stands in for it: what it leaves out is the built-in's.
    const like = BUILT_IN_KINDS.get(item.id) ?? PLAIN_KIND
    const kind: WorkKind = {
      id: item.id,
      name: r.required('name', text(LIMITS.name, 'name'), BUILT_IN_KINDS.get(item.id)?.name ?? item.id),
      color: r.required('color', color, like.color),
      glyph: r.required('glyph', glyphId, like.glyph),
    }
    r.finish()
    return kind
  })
  return { kinds, resolve: found.resolve }
}

/** A map from names to values, read entry by entry: at most `limit` entries, each name and each value checked. */
function readMap<T>(
  f: Reader,
  key: string,
  spec: { one: string; many: string; limit: number; named: (name: string) => boolean; rule: (name: string) => string; value: Coerce<T> },
): Record<string, T> | undefined {
  const written = f.peek(key)
  if (written === undefined) return undefined
  if (!isRecord(written)) {
    f.warn(`"${f.path(key)}" was ${describe(written)}, not ${spec.many} by name; ignored.`)
    return undefined
  }
  const out: Record<string, T> = {}
  let kept = 0
  const names = Object.keys(written)
  for (const name of names) {
    const value = own(written, name)
    if (value === undefined) continue
    if (kept === spec.limit) {
      f.warn(`"${f.path(key)}" had ${count(names.length)} ${spec.many}; kept the first ${count(spec.limit)}.`)
      break
    }
    if (!spec.named(name)) {
      f.warn(`"${f.path(key)}": ignored the ${spec.one} ${quote(name)}, ${spec.rule(name)}.`)
      continue
    }
    const outcome = spec.value(value)
    if (!outcome.ok) {
      f.warn(`"${f.path(key)}": the ${spec.one} ${quote(name)} ${outcome.note}; ignored.`)
      continue
    }
    if (outcome.note) f.warn(`"${f.path(key)}": the ${spec.one} ${quote(name)} ${outcome.note}.`)
    out[name] = outcome.value
    kept++
  }
  return out
}

const OUTCOME_RULE = `whose name is not 1 to ${FACTORY_LIMITS.outcomeName} letters, digits or spaces that start with a letter`
const FACT_RULE = `whose name is not a line of 1 to ${FACTORY_LIMITS.factName} characters`
/** Why a well-formed name is still refused as a key of a map: "constructor", "toString". */
const TAKEN_NAME = 'which is a name every object already has'

/**
 * What a drawing look kept beside the values of a style, laid onto the style that was read. Each is taken only as
 * it is written: one that its reader would refuse or mend is dropped and counted (`settleDrawn` says them).
 */
function readDrawn(report: Report, style: Reader, onto: object, drawn: DrawnNames): void {
  for (const name of Object.values(drawn)) {
    const value = style.peek(name)
    if (value === undefined) continue
    const outcome = DRAWN_READERS[name](value)
    if (outcome.ok && !outcome.note) (onto as Raw)[name] = outcome.value
    else if (report.wrongDrawn++ === 0) report.firstWrongDrawn = `"${name}": ${describe(value)}`
  }
}

/**
 * What a drawing look kept stands only in a drawing that says its look, and there only under the names that its
 * kind of shape can hold (`drawnOf`): one under another name is counted with those that could not be read.
 * However many could not be read, and however many stand in a drawing that is in no look, the drawing gets one
 * line for each.
 */
function settleDrawn(report: Report, doc: ArchDocument): void {
  const values = (n: number): string => `${count(n)} ${n === 1 ? 'value' : 'values'}`
  const inLook = doc.settings.palette !== undefined
  let dropped = 0
  const settle = (item: { style: object }, drawn: DrawnNames, held: DrawnNames): void => {
    const style = withoutDrawn(item.style, drawn, (field) => inLook && field in held)
    if (style === item.style) return
    const gone = Object.entries(item.style).filter(([name]) => !(name in style))
    if (!inLook) dropped += gone.length
    else {
      if (report.wrongDrawn === 0) report.firstWrongDrawn = `"${gone[0][0]}": ${describe(gone[0][1])}`
      report.wrongDrawn += gone.length
    }
    item.style = style
  }
  for (const diagram of [doc, ...Object.values(doc.diagrams ?? {})]) {
    for (const node of Object.values(diagram.nodes)) settle(node, SHAPE_DRAWN, drawnOf(node))
    for (const edge of Object.values(diagram.edges)) settle(edge, CONNECTOR_DRAWN, CONNECTOR_DRAWN)
  }
  if (report.wrongDrawn > 0) report.add(`Dropped ${values(report.wrongDrawn)} kept from before a drawing look that could not be read (the first: ${report.firstWrongDrawn}).`)
  if (dropped > 0) report.add(`Dropped ${values(dropped)} kept from before a drawing look: this drawing is in no look.`)
}

/** The width of one tile of a picture, as it stands: nothing is clamped and no text is read as a number. */
const pictureTile = exactly(PICTURE_TILE.least, PICTURE_TILE.most)

/**
 * The two words of a picture fill (./pictureFill.ts) of a style or of the settings: the id where it names a
 * picture of the table of files, and the width of a tile where it stands within its bounds beside that picture.
 * Whatever else is written is left out and said.
 */
function readPictureFill(r: Reader, words: { picture: string; tile: string }, files: FileTable | undefined): { picture?: ID; tile?: number } {
  const id = r.optional(words.picture, anId)
  const picture = id === undefined ? undefined : readFileRef(id, files, 'picture', (note) => r.warn(note), r.path(words.picture))
  const tile = r.optional(words.tile, pictureTile)
  if (tile !== undefined && picture === undefined) r.warn(`"${r.path(words.tile)}" is kept only beside "${r.path(words.picture)}"; ignored.`)
  return picture === undefined ? {} : { picture, tile }
}

/** The names of the three words of a run, as a style writes them or as the settings do for the canvas. */
type RunWords = typeof FILL_RUN_WORDS | typeof CANVAS_RUN_WORDS

/** What a reading keeps of a run, under the names of its seat. */
type RunRead<Words extends RunWords> = { [Word in Words['from' | 'to']]?: Color } & { [Word in Words['direction']]?: string }

/**
 * The three words of a run (./fillRun.ts) on a style, or on the settings under the names of the canvas: both
 * ends as colours and, beside them, the direction as it is written, but for the usual one, which no word says.
 * One end alone, and a direction without both ends, are left out and said. Whether the one colour of the seat
 * still is the middle of the two ends is not asked: the words are kept either way.
 */
function readFillRun<Words extends RunWords = typeof FILL_RUN_WORDS>(r: Reader, names?: Words): RunRead<Words> {
  const words: RunWords = names ?? FILL_RUN_WORDS
  const from = r.optional(words.from, color)
  const to = r.optional(words.to, color)
  const direction = r.optional(words.direction, fillDirection)
  const kept: Record<string, string> = {}
  if (from !== undefined && to !== undefined) {
    kept[words.from] = from
    kept[words.to] = to
    if (direction !== undefined && direction !== FILL_DIRECTION_USUAL) kept[words.direction] = direction
    return kept as RunRead<Words>
  }
  const named = (word: string): string => `"${r.path(word)}"`
  const alone = (word: string, beside: string): void => r.warn(`${named(word)} is kept only beside ${beside}; ignored.`)
  if (from !== undefined) alone(words.from, named(words.to))
  if (to !== undefined) alone(words.to, named(words.from))
  if (direction !== undefined) alone(words.direction, `${named(words.from)} and ${named(words.to)}`)
  return kept as RunRead<Words>
}

function isTakenName(name: string): boolean {
  return POLLUTING_KEYS.has(name) || name in Object.prototype
}

/** Copies a value that was read onto the partial being built, when there is one. */
function put<T, K extends keyof T>(onto: Partial<T>, key: K, value: T[K] | undefined): void {
  if (value !== undefined) onto[key] = value
}

/** The run properties of a shape: only the fields that were set, each within its limits. */
function readNodeFactory(f: Reader, kinds: Resolve): Partial<NodeFactory> {
  const out: Partial<NodeFactory> = {}
  put(out, 'role', f.optional('role', choice(STATION_ROLES)))
  put(out, 'by', f.optional('by', choice(DOERS)))
  put(out, 'workers', f.optional('workers', whole(0, FACTORY_LIMITS.workers)))
  put(out, 'takes', f.optional('takes', seconds))
  put(out, 'varies', f.optional('varies', share))
  put(out, 'hours', f.optional('hours', workingHours))
  put(out, 'holds', f.optional('holds', workCount))
  put(out, 'patience', f.optional('patience', seconds))
  put(out, 'gathers', f.optional('gathers', workCount))
  put(out, 'joins', f.optional('joins', boolean))
  put(
    out,
    'outcomes',
    readMap(f, 'outcomes', {
      one: 'outcome',
      many: 'outcomes',
      limit: FACTORY_LIMITS.outcomes,
      named: isOutcomeName,
      // Letters, digits and spaces as the rule asks, and still refused: only a name every object has is.
      rule: (name) => (OUTCOME_NAME.test(name) ? TAKEN_NAME : OUTCOME_RULE),
      value: share,
    }),
  )
  put(out, 'sends', f.optional('sends', choice(SENDS)))
  put(out, 'laps', f.optional('laps', repeats))
  put(out, 'makes', f.optional('makes', kindNamed(kinds, true)))
  put(out, 'every', f.optional('every', seconds))
  put(out, 'cost', f.optional('cost', money))
  put(out, 'costPerHour', f.optional('costPerHour', money))
  put(out, 'tokens', f.optional('tokens', number(0, FACTORY_LIMITS.tokens)))
  put(out, 'fails', f.optional('fails', share))
  put(out, 'resumes', f.optional('resumes', boolean))
  put(out, 'flaws', f.optional('flaws', share))
  put(out, 'catches', f.optional('catches', share))
  put(out, 'budget', f.optional('budget', money))
  put(
    out,
    'facts',
    readMap(f, 'facts', {
      one: 'fact',
      many: 'facts',
      limit: FACTORY_LIMITS.facts,
      named: isFactName,
      rule: (name) => (isTakenName(name) ? TAKEN_NAME : FACT_RULE),
      value: text(FACTORY_LIMITS.factValue, 'label'),
    }),
  )
  f.finish()
  return out
}

/**
 * The run properties of a connector: only the fields that were set, each within its limits. Its `share` is the
 * share of visits that make the call (0 to 1) where the role stored beside it is a call, and otherwise a weight
 * among the hand-offs that leave a shape (0 to `FACTORY_LIMITS.weight`), as a connector's weight is in Basic.
 * What is read is one set of properties: a change that sets a share and no role is read as setting a weight.
 */
function readEdgeFactory(f: Reader, kinds: Resolve): Partial<EdgeFactory> {
  const out: Partial<EdgeFactory> = {}
  put(out, 'role', f.optional('role', choice(LINK_ROLES)))
  put(out, 'carries', f.optional('carries', kindNamed(kinds, true)))
  put(out, 'on', f.optional('on', outcomeAsked))
  put(out, 'share', f.optional('share', out.role === 'call' ? share : weight))
  put(out, 'times', f.optional('times', repeats))
  put(out, 'parks', f.optional('parks', boolean))
  put(out, 'only', f.optional('only', kindNamed(kinds, true)))
  f.finish()
  return out
}

/** The shapes and connectors of one diagram that was read, by the id each was written with. */
interface Drawn {
  node: Resolve
  edge: Resolve
}

/**
 * What a scenario may point at. With a document: the shapes and connectors of each of its diagrams (null: the
 * main one), found by the id they were written with, so a reference follows a shape that had to be renamed.
 * Without one (`drawn` null: the scenario of a run in a file of its own, which is laid over a drawing later),
 * a reference only has to be an id.
 */
interface Pointing {
  drawn: ReadonlyMap<ID | null, Drawn> | null
  diagram: Resolve
  kinds: Resolve
}

function plainId(value: unknown): ID | undefined {
  const id = idText(value)
  return id !== null && isUsableId(id) ? id : undefined
}

type Pointed<T> = { ok: true; ref: T } | { ok: false; why: string }

/**
 * A reference to a shape or a connector, `{ node | edge, diagram? }`: the reference as it is kept, or why it
 * points at nothing. Reads the two fields from `r`, which stays the caller's to finish.
 */
function pointed<K extends 'node' | 'edge'>(r: Reader, key: K, to: Pointing): Pointed<{ diagram?: ID } & Record<K, ID>> {
  const what = key === 'node' ? 'shape' : 'connector'
  const written = r.peek(key)
  const inDiagram = r.peek('diagram')
  let diagram: ID | null = null
  if (inDiagram !== undefined) {
    const found = to.drawn ? to.diagram(inDiagram) : plainId(inDiagram)
    if (found === undefined || (to.drawn && !to.drawn.has(found))) {
      return idText(inDiagram) === null || !to.drawn
        ? { ok: false, why: `its diagram was ${describe(inDiagram)}, not the id of a diagram` }
        : { ok: false, why: `the diagram ${describe(inDiagram)} does not exist` }
    }
    diagram = found
  }
  const id = to.drawn ? to.drawn.get(diagram)?.[key](written) : plainId(written)
  if (id === undefined) {
    if (written === undefined) return { ok: false, why: `it names no ${what}` }
    return idText(written) === null || !to.drawn
      ? { ok: false, why: `its ${what} was ${describe(written)}, not the id of a ${what}` }
      : { ok: false, why: `the ${what} ${describe(written)}${diagram === null ? '' : ` in diagram ${quote(diagram)}`} does not exist` }
  }
  const ref = { [key]: id } as unknown as { diagram?: ID } & Record<K, ID>
  if (diagram !== null) ref.diagram = diagram
  return { ok: true, ref }
}

/** A reference to a shape under `key` of `r`: undefined when there is none, else the reference or why it points at nothing. */
function shapeUnder(report: Report, r: Reader, key: string, to: Pointing): Pointed<NodeRef> | undefined {
  const value = r.peek(key)
  if (value === undefined) return undefined
  if (!isRecord(value)) return { ok: false, why: `"${r.path(key)}" was ${describe(value)}, not a reference to a shape` }
  const at = new Reader(report, r.where, 'a reference to a shape', value)
  const found = pointed(at, 'node', to)
  at.finish()
  return found
}

/** The entries of a list under `key` of `r`, at most `limit` of them. What is not a list reads as an empty one. */
function entriesOf(r: Reader, key: string, many: string, limit: number): unknown[] {
  const value = r.need(key)
  if (value === undefined) return []
  if (!Array.isArray(value)) {
    r.warn(`"${r.path(key)}" was ${describe(value)}, not a list of ${many}; ignored.`)
    return []
  }
  if (value.length > limit) r.warn(`had ${count(value.length)} ${many}; kept the first ${count(limit)}.`)
  // Never more of it than is kept: a list may only claim to be huge.
  return Array.from({ length: Math.min(value.length, limit) }, (_, index): unknown => value[index])
}

function buildStart(report: Report, where: string, raw: Raw, to: Pointing): ScenarioStart | string {
  const r = new Reader(report, where, 'a start of a scenario', raw)
  const at = shapeUnder(report, r, 'at', to)
  if (!at?.ok) return at ? at.why : 'it does not say at which shape'
  const start: ScenarioStart = { at: at.ref, when: r.required('when', seconds, 0) }
  put(start, 'count', r.optional('count', whole(1, FACTORY_LIMITS.work)))
  put(start, 'kind', r.optional('kind', kindNamed(to.kinds, false)))
  put(start, 'label', r.optional('label', text(FACTORY_LIMITS.startLabel, 'line')))
  r.finish()
  return start
}

/** An entry of the lights of a step, in the words of a repair. */
const LIGHT_NOUN = 'an entry of the lights of a step'

/** A look of a step and the style inside one, in the words of a repair. */
const LOOK_NOUN = 'a look of a step'
const LOOK_STYLE_NOUN = 'the style of a look of a step'

/** Several looks of one step, by their count and their numbers in the list, six at the most and then how many more: `3 looks (2, 5 and 9)`. */
function severalLooks(fell: readonly number[]): string {
  const named = fell.slice(0, 6).map(String)
  const more = fell.length - named.length
  const last = more > 0 ? `${count(more)} more` : named.pop()
  return `${count(fell.length)} looks (${named.join(', ')} and ${last})`
}

/** What a look holds, for whoever wrote one that says nothing. */
const LOOK_HOLDS = 'a look says a name ("label"), a state ("state"), a fill colour ("style" with "fill") or several of them, or "asDrawn": true alone'

/** Why something that a look of a step says cannot stand as it is written: said once for a step, of one look by its number in the list and of several by their count and their numbers. */
const LOOK_FAULTS = {
  object: [(at: number) => `look ${at} of "looks" was not written as an object; removed it`, (fell: readonly number[]) => `${severalLooks(fell)} were not written as objects; removed them`],
  asDrawn: [(at: number) => `look ${at} of "looks" wrote "asDrawn" as something other than true; ignored that`, (fell: readonly number[]) => `${severalLooks(fell)} wrote "asDrawn" as something other than true; ignored that`],
  forThisStep: [
    (at: number) => `look ${at} of "looks" wrote "forThisStep" where it is not true beside a name, a state or a colour; ignored that`,
    (fell: readonly number[]) => `${severalLooks(fell)} wrote "forThisStep" where it is not true beside a name, a state or a colour; ignored that`,
  ],
  both: [
    (at: number) => `look ${at} of "looks" said "asDrawn" and a name, a state or a colour beside it, where "asDrawn" stands alone; removed it`,
    (fell: readonly number[]) => `${severalLooks(fell)} said "asDrawn" and a name, a state or a colour beside it, where "asDrawn" stands alone; removed them`,
  ],
  label: [
    (at: number) => `look ${at} of "looks" had a name ("label") that was empty or was not a text of ${count(LIMITS.label)} characters at the most, free of control characters; removed the name`,
    (fell: readonly number[]) => `${severalLooks(fell)} had a name ("label") that was empty or was not a text of ${count(LIMITS.label)} characters at the most, free of control characters; removed the names`,
  ],
  fill: [(at: number) => `look ${at} of "looks" had a fill colour that was not written like "style": { "fill": "#3d6dff" }; removed the colour`, (fell: readonly number[]) => `${severalLooks(fell)} had a fill colour that was not written like "style": { "fill": "#3d6dff" }; removed the colours`],
  nothing: [
    (at: number) => `look ${at} of "looks" was left saying nothing and was removed: ${LOOK_HOLDS}`,
    (fell: readonly number[]) => `${severalLooks(fell)} were left saying nothing and were removed: ${LOOK_HOLDS}`,
  ],
} as const

type LookFault = keyof typeof LOOK_FAULTS

/** How what a look says is read: as a shape's own fields are, unmended, but an empty name is no name. */
const LOOK_FIELDS: DifferFields = {
  ...UNMENDED_FIELDS,
  label: (value) => {
    const name = UNMENDED_FIELDS.label(value)
    return name === undefined || emptyName(name) ? undefined : name
  },
}

/** What a look says that stands only as it is written: its name and its fill colour. */
const LOOK_UNMENDED = LOOK_LETS_IN.filter((thing) => thing !== 'state')

/**
 * One look as written, checked key by key: the look that stands, why each thing of it that does not stand
 * cannot, or why it points at no shape. Only true says `asDrawn`, and it stands alone; a name, a state or a
 * colour that falls leaves the others standing. The name and the colour stand only as they are written; the
 * state is read as the state of a shape is, cleaned and cut, and `stateSaid` is what its reader says of it.
 * Only true says `forThisStep`, beside a name, a state or a colour: in another value, and beside `asDrawn`, it
 * is left out, and the look stands as one that stays. A look is never held against its shape. Each key that
 * nobody knows is said.
 */
function lookRead(report: Report, where: string, written: unknown, to: Pointing): { look?: StepLook; faults: LookFault[]; stateSaid?: string; pointsNowhere?: string } {
  if (!isRecord(written)) return { faults: ['object'] }
  // As it is written: null is a value here, and it is no name, no colour and not true.
  const wrote = (key: string): unknown => (Object.hasOwn(written, key) ? written[key] : undefined)
  const r = new Reader(report, where, LOOK_NOUN, written)
  const found = pointed(r, 'node', to)
  for (const key of ['label', 'state', 'style', 'asDrawn', 'forThisStep']) r.peek(key)
  r.finish()
  const style = wrote('style')
  if (isRecord(style)) {
    const inStyle = new Reader(report, where, LOOK_STYLE_NOUN, style)
    inStyle.peek('fill')
    inStyle.finish()
  }
  if (!found.ok) return { faults: [], pointsNowhere: found.why }
  const drawn = wrote('asDrawn')
  const once = wrote('forThisStep')
  if (drawn === true) return wrote('label') === undefined && wrote('state') === undefined && style === undefined ? { look: { ...found.ref, asDrawn: true }, faults: once === undefined ? [] : ['forThisStep'] } : { faults: ['both'] }
  const { differs, fell } = readDiffers(written, LOOK_UNMENDED, LOOK_FIELDS)
  const state = wrote('state') === undefined ? undefined : stateText(wrote('state'))
  const faults: LookFault[] = drawn === undefined ? [] : ['asDrawn']
  if (once !== undefined && once !== true) faults.push('forThisStep')
  for (const thing of fell) if (thing === 'label' || thing === 'fill') faults.push(thing)
  // A style that is no object holds no colour: the reader passes over it, so it is said here.
  if (style !== undefined && !isRecord(style)) faults.push('fill')
  const look = lookWritten({ ...found.ref, ...differs, ...(state?.ok ? { state: state.value } : {}), ...(once === true ? { forThisStep: true } : {}) })
  const stateSaid = state === undefined || state.ok ? state?.note : `${state.note}; ignored`
  return look ? { look, faults, stateSaid } : { faults: [...faults, 'nothing'], stateSaid }
}

function buildStep(report: Report, scenario: string, raw: Raw, id: ID, to: Pointing): ScenarioStep {
  const where = `${scenario}, step ${quote(id)}`
  const r = new Reader(report, where, 'a step of a scenario', raw)
  r.peek('id')
  const hops: StepHop[] = []
  entriesOf(r, 'hops', 'hops', FACTORY_LIMITS.hops).forEach((entry, index) => {
    if (!isRecord(entry)) {
      r.warn(`hop ${index + 1} was removed: it was ${describe(entry)}, not an object.`)
      return
    }
    const h = new Reader(report, `${where}, hop ${index + 1}`, 'a hop of a step', entry)
    const found = pointed(h, 'edge', to)
    if (!found.ok) {
      r.warn(`hop ${index + 1} was removed: ${found.why}.`)
      return
    }
    const hop: StepHop = found.ref
    put(hop, 'back', h.optional('back', boolean))
    put(hop, 'label', h.optional('label', shortLine))
    h.finish()
    hops.push(hop)
  })
  const step: ScenarioStep = { id, hops, say: r.required('say', words, '') }
  put(step, 'title', r.optional('title', shortLine))
  // What the caption points at. A step keeps its words whatever becomes of what they pointed at.
  const at = shapeUnder(report, r, 'at', to)
  if (at?.ok) step.at = at.ref
  else if (at) r.warn(`"at" was ignored: ${at.why}.`)
  put(step, 'notes', r.optional('notes', words))
  // The work starts again at the shape the step leaves: `true` alone says so, and only a step of one hop in the main diagram.
  const again = r.peek('startsAgain')
  if (again === true && hops.length === 0) r.warn('"startsAgain" was ignored: the step travels no connector. Put it on the step that leaves the shape.')
  else if (again === true && hops.length > 1) r.warn(`"startsAgain" was ignored: the step travels ${hops.length} connectors, and the work starts again on a step that travels one. Make it a step of its own.`)
  else if (again === true && hops.some((hop) => hop.diagram !== undefined)) r.warn('"startsAgain" was ignored: the step is inside the diagram of a shape, and the work starts again only at a shape of the main diagram.')
  else if (again === true) step.startsAgain = true
  else if (again !== undefined && again !== false) r.warn(`"startsAgain" was ${describe(again)}, not true; ignored.`)
  // What reads each list of shapes or connectors of a step: the list to keep, or nothing where what is written is no list.
  const listReaders: { [K in StepRefList]: (written: unknown) => ScenarioStep[K] | undefined } = {
    // The shapes that come onto the stage with the step: one that is not there is dropped, the list stays (an
    // empty one too: it says "this step brings nothing", which is not the same as saying nothing).
    shows: (written) => {
      if (!Array.isArray(written)) {
        r.warn(`"shows" was ${describe(written)}, not a list of shapes; ignored.`)
        return undefined
      }
      const most = FACTORY_LIMITS.shows
      if (written.length > most) r.warn(`had ${count(written.length)} shapes to bring onto the stage; kept the first ${count(most)}.`)
      const shows: NodeRef[] = []
      // Never more of it than is kept: a list may only claim to be huge.
      for (let index = 0; index < Math.min(written.length, most); index++) {
        const entry: unknown = written[index]
        if (!isRecord(entry)) {
          r.warn(`shape ${index + 1} of "shows" was removed: it was ${describe(entry)}, not a reference to a shape.`)
          continue
        }
        const ref = new Reader(report, where, 'a reference to a shape', entry)
        const found = pointed(ref, 'node', to)
        ref.finish()
        if (found.ok) shows.push(found.ref)
        else r.warn(`shape ${index + 1} of "shows" was removed: ${found.why}.`)
      }
      return shows
    },
    // How shapes look from the step on. What cannot stand of a look is left out and said, of one look by its
    // number and of several that fall alike by their count and their numbers, never with a value that the file wrote in one; a
    // look that points at no shape goes with why; a look that then says nothing goes, and so does a list that
    // keeps none.
    looks: (written) => {
      if (!Array.isArray(written)) {
        r.warn('"looks" was not written as a list; ignored it.')
        return undefined
      }
      const most = FACTORY_LIMITS.looks
      if (written.length > most) r.warn(`had ${count(written.length)} looks of shapes; read the first ${count(most)}.`)
      // Never more of it than is read: a list may only claim to be huge.
      const read = Array.from({ length: Math.min(written.length, most) }, (_, index) => lookRead(report, where, written[index], to))
      read.forEach((one, index) => {
        if (one.pointsNowhere !== undefined) r.warn(`look ${index + 1} of "looks" was removed: ${one.pointsNowhere}.`)
      })
      // What the reader of a state says of a look's state, in the words it says of a shape's, once for the looks that it says alike.
      const saidOfState = new Map<string, number[]>()
      read.forEach(({ stateSaid }, index) => {
        if (stateSaid !== undefined) saidOfState.set(stateSaid, [...(saidOfState.get(stateSaid) ?? []), index + 1])
      })
      for (const [said, at] of saidOfState) r.warn(`${at.length === 1 ? `look ${at[0]} of "looks"` : severalLooks(at)}: "state" ${said}.`)
      for (const [fault, [one, several]] of Object.entries(LOOK_FAULTS)) {
        const fell = read.flatMap((look, index) => (look.faults.some((why) => why === fault) ? [index + 1] : []))
        if (fell.length > 0) r.warn(`${fell.length === 1 ? one(fell[0]) : several(fell)}.`)
      }
      const looks = read.flatMap((one) => one.look ?? [])
      return looks.length > 0 ? looks : undefined
    },
    // The shapes and connectors that take part in the step beside the work. An entry that names both, neither or
    // nothing that is there is left out and said by its number, never with a value that the file wrote in it but
    // the id that points nowhere; a list that keeps none is not kept.
    lights: (written) => {
      if (!Array.isArray(written)) {
        r.warn('"lights" was not written as a list; ignored it.')
        return undefined
      }
      const most = FACTORY_LIMITS.lights
      if (written.length > most) r.warn(`had ${count(written.length)} entries of "lights"; read the first ${count(most)}.`)
      const lights: StepLight[] = []
      // Never more of it than is read: a list may only claim to be huge.
      for (let index = 0; index < Math.min(written.length, most); index++) {
        const entry: unknown = written[index]
        const was = `entry ${index + 1} of "lights" was removed`
        if (!isRecord(entry)) {
          r.warn(`${was}: it was not written as an object.`)
          continue
        }
        const names = (['node', 'edge'] as const).filter((key) => own(entry, key) !== undefined)
        const ref = new Reader(report, where, LIGHT_NOUN, entry)
        for (const key of ['node', 'edge', 'diagram']) ref.peek(key)
        ref.finish()
        if (names.length !== 1) {
          r.warn(`${was}: it named ${names.length === 2 ? 'a shape ("node") and a connector ("edge") at once' : 'neither a shape ("node") nor a connector ("edge")'}, where an entry names one of the two.`)
          continue
        }
        const found = pointed(ref, names[0], to)
        if (found.ok) lights.push(found.ref)
        else r.warn(`${was}: ${found.why}.`)
      }
      return lights.length > 0 ? lights : undefined
    },
  }
  const readList = <K extends StepRefList>(key: K): void => {
    const written = r.peek(key)
    const list = written === undefined ? undefined : listReaders[key](written)
    if (list !== undefined) step[key] = list
  }
  STEP_REF_LISTS.forEach((key) => readList(key))
  // The camera of the step: the whole diagram, or a pose, read by the reader of a saved view's (`readPose`).
  const shot = r.peek('shot')
  if (shot === 'whole') step.shot = 'whole'
  else if (shot !== undefined && !isRecord(shot)) r.warn(`"shot" was ${describe(shot)}, not "whole" or the pose of a camera; ignored.`)
  else if (shot !== undefined) {
    const camera = readPose(r, 'shot', 'the camera of a step')
    if (!camera) r.warn('"shot" was ignored: its camera position is not usable.')
    else {
      step.shot = camera.pose
      camera.reader.finish()
    }
  }
  r.finish()
  return step
}

function buildChange(report: Report, where: string, raw: Raw, to: Pointing): ScenarioChange | string {
  const r = new Reader(report, where, 'a change of a scenario', raw)
  const written = r.peek('target')
  if (!isRecord(written)) return written === undefined ? 'it does not say what it changes' : `its target was ${describe(written)}, not an object`
  const t = new Reader(report, where, 'the target of a change', written)
  // One shape, one connector, or every shape of a concept: whichever the target names first, in that order.
  let target: ScenarioChange['target']
  let of: 'shape' | 'connector' = 'shape'
  if (t.peek('node') !== undefined) {
    const found = pointed(t, 'node', to)
    if (!found.ok) return found.why
    target = found.ref
  } else if (t.peek('edge') !== undefined) {
    const found: Pointed<EdgeRef> = pointed(t, 'edge', to)
    if (!found.ok) return found.why
    target = found.ref
    of = 'connector'
  } else {
    const named = t.peek('concept')
    if (named === undefined) return 'its target names no shape, connector or concept'
    const known = concept(named)
    if (!known.ok) return `its concept ${known.note}`
    target = { concept: known.value }
  }
  t.finish()
  // What is different: fields of a shape or of a connector, by what the target is. A field of the other sort is
  // an easy mistake to make by hand, so it is named for what it is rather than as a property nobody knows.
  const set = r.child('set', of === 'shape' ? 'what a change sets on a shape' : 'what a change sets on a connector')
  const [mine, theirs]: ReadonlyArray<readonly string[]> = of === 'shape' ? [NODE_FACTORY_KEYS, EDGE_FACTORY_KEYS] : [EDGE_FACTORY_KEYS, NODE_FACTORY_KEYS]
  for (const key of theirs) {
    if (mine.includes(key) || set.peek(key) === undefined) continue
    r.warn(`"${set.path(key)}" is a property of a ${of === 'shape' ? 'connector' : 'shape'}, and what this change names is a ${of}; ignored.`)
  }
  const change: ScenarioChange = { target, set: of === 'shape' ? readNodeFactory(set, to.kinds) : readEdgeFactory(set, to.kinds) }
  put(change, 'from', r.optional('from', seconds))
  put(change, 'until', r.optional('until', seconds))
  put(change, 'say', r.optional('say', words))
  r.finish()
  return change
}

/** An expectation says exactly what should be true, so one that cannot be read as it stands is not guessed at. */
function buildCheck(report: Report, where: string, raw: Raw, to: Pointing): ScenarioCheck | string {
  const r = new Reader(report, where, 'an expectation of a scenario', raw)
  const measure = choice(MEASURE_IDS)(r.peek('measure'))
  if (!measure.ok) return `its measure ${measure.note}`
  const is = choice(COMPARISONS)(r.peek('is'))
  if (!is.ok) return `its "is" ${is.note}`
  const value = number(0, FACTORY_LIMITS.record)(r.peek('value'))
  if (!value.ok) return `its value ${value.note}`
  if (value.note) r.warn(`"value" ${value.note}.`)
  const at = shapeUnder(report, r, 'at', to)
  if (at && !at.ok) return at.why
  const check: ScenarioCheck = { measure: measure.value, is: is.value, value: value.value }
  if (at) check.at = at.ref
  put(check, 'say', r.optional('say', words))
  r.finish()
  return check
}

function buildClock(r: Reader): ScenarioClock {
  const c = r.child('clock', 'the clock of a scenario')
  const clock: ScenarioClock = {
    day: c.required('day', whole(0, 6), 0),
    hour: c.required('hour', number(0, 24), 9),
    lasts: c.required('lasts', seconds, 0),
    seed: c.required('seed', seed, 1),
  }
  c.finish()
  return clock
}

/** Reads the entries of one of a scenario's lists, each built or left out with the reason `build` gives. */
function buildEach<T>(r: Reader, key: string, one: string, many: string, limit: number, build: (where: string, raw: Raw) => T | string): T[] {
  const out: T[] = []
  entriesOf(r, key, many, limit).forEach((entry, index) => {
    if (!isRecord(entry)) {
      r.warn(`${one} ${index + 1} was removed: it was ${describe(entry)}, not an object.`)
      return
    }
    const built = build(`${r.where}, ${one} ${index + 1}`, entry)
    if (typeof built === 'string') r.warn(`${one} ${index + 1} was removed: ${built}.`)
    else out.push(built)
  })
  return out
}

function buildScenario(report: Report, raw: Raw, id: ID, index: number, to: Pointing): Scenario {
  const where = `Scenario ${quote(id)}`
  const r = new Reader(report, where, 'a scenario', raw)
  r.peek('id')
  const name = r.required('name', text(LIMITS.name, 'name'), `Scenario ${index + 1}`)
  const about = r.required('about', words, '')
  const load = r.required('load', choice(LOADS), 'one')
  const starts = buildEach(r, 'starts', 'start', 'starts', FACTORY_LIMITS.starts, (at, entry) => buildStart(report, at, entry, to))
  const outer = report.within
  report.within = ` in scenario ${quote(id)}`
  const steps = collect(report, r.need('steps'), STEPS).items.map((item) => buildStep(report, where, item.raw, item.id, to))
  report.within = outer
  const changes = buildEach(r, 'changes', 'change', 'changes', FACTORY_LIMITS.changes, (at, entry) => buildChange(report, at, entry, to))
  const expects = buildEach(r, 'expects', 'expectation', 'expectations', FACTORY_LIMITS.expects, (at, entry) => buildCheck(report, at, entry, to))
  const clock = buildClock(r)
  // What-ifs are optional, and listed like steps: each ends up with an id no other what-if of the scenario has.
  report.within = ` in scenario ${quote(id)}`
  const whatIfs = collect(report, r.peek('whatIfs'), WHAT_IFS).items.map((item, at) => buildWhatIf(report, where, item.raw, item.id, at, to))
  report.within = outer
  r.finish()
  const scenario: Scenario = { id, name, about, load, starts, steps, changes, expects, clock }
  // A scenario that has none has no such list (`Scenario.whatIfs`).
  if (whatIfs.length > 0) scenario.whatIfs = whatIfs
  return scenario
}

/**
 * A what-if of a scenario: a name, and the changes to try, each read as a scenario's change is. A change that
 * names what is not there is dropped; a what-if left with none stays, as a step with no hops does.
 */
function buildWhatIf(report: Report, scenario: string, raw: Raw, id: ID, index: number, to: Pointing): WhatIf {
  const r = new Reader(report, `${scenario}, what-if ${quote(id)}`, 'a what-if', raw)
  r.peek('id')
  const name = r.required('name', text(FACTORY_LIMITS.whatIfName, 'name'), `What-if ${index + 1}`)
  const about = r.optional('about', words)
  // The thing to try that made it is kept as written when it is a usable id, also one this build does not know
  // (a file from a build with one more); who made it is "agent" or is not said.
  const play = r.optional('play', anId)
  const by = r.optional('by', choice(WHAT_IF_MAKERS))
  const changes = buildEach(r, 'changes', 'change', 'changes', FACTORY_LIMITS.whatIfChanges, (at, entry) => buildChange(report, at, entry, to))
  r.finish()
  const whatIf: WhatIf = { id, name, changes }
  if (about !== undefined) whatIf.about = about
  if (play !== undefined) whatIf.play = play
  if (by !== undefined) whatIf.by = by
  return whatIf
}

/* ------------------------------------------------- records of what was seen */

/**
 * Reads a record of what a run came to (a kept run, a run in a file of its own). A record is not repaired the
 * way a drawing is: a number made up in place of one that cannot be read would be a lie about what happened. So
 * every value is taken exactly as it stands or not at all, the first thing wrong is remembered (`flaw`), and
 * whoever reads the record keeps it whole or leaves it out. Only its words are cleaned, as text is everywhere.
 */
class Strict {
  /** The first thing found wrong, as the end of a sentence: `"totals.cost" was NaN, not a number from 0 to …`. */
  flaw: string | null = null
  /** What was cleaned in its words. */
  readonly notes: string[] = []
  /** Properties nobody knows: `[what they were on, their name]`. */
  readonly unknown: Array<[noun: string, key: string]> = []

  fail(message: string): void {
    this.flaw ??= message
  }

  /** A value that must be there, exactly as `coerce` takes it. */
  take<T>(raw: Raw, key: string, path: string, coerce: Coerce<T>, fallback: T): T {
    const value = own(raw, key)
    if (value === undefined) {
      this.fail(`"${path}${key}" is missing`)
      return fallback
    }
    const outcome = coerce(value)
    if (!outcome.ok || outcome.note) {
      this.fail(`"${path}${key}" ${outcome.note}`)
      return fallback
    }
    return outcome.value
  }

  /** Words: cleaned as text is everywhere, and `fallback` when there are none that can be used. Never a flaw. */
  wording(raw: Raw, key: string, path: string, coerce: Coerce<string>, fallback: string): string {
    const value = own(raw, key)
    if (value === undefined) {
      this.notes.push(`filled in the missing "${path}${key}"`)
      return fallback
    }
    const outcome = coerce(value)
    if (!outcome.ok) {
      this.notes.push(`"${path}${key}" ${outcome.note}; used ${describe(fallback)}`)
      return fallback
    }
    if (outcome.note) this.notes.push(`"${path}${key}" ${outcome.note}`)
    return outcome.value
  }

  /** A value that may be null (or left out, which is read as null). */
  orNull<T>(raw: Raw, key: string, path: string, coerce: Coerce<T>): T | null {
    return own(raw, key) === undefined ? null : this.take<T | null>(raw, key, path, coerce, null)
  }

  /** A value that may be left out. */
  orNothing<T>(raw: Raw, key: string, path: string, coerce: Coerce<T>): T | undefined {
    return own(raw, key) === undefined ? undefined : this.take<T | undefined>(raw, key, path, coerce, undefined)
  }

  /** The object under `key`: an empty one, with the flaw noted, when there is none. */
  object(raw: Raw, key: string, path: string): Raw {
    const value = own(raw, key)
    if (isRecord(value)) return value
    this.fail(value === undefined ? `"${path}${key}" is missing` : `"${path}${key}" was ${describe(value)}, not an object`)
    return {}
  }

  /** The list under `key`: an empty one, with the flaw noted, when there is none. */
  list(raw: Raw, key: string, path: string): unknown[] {
    const value = own(raw, key)
    if (Array.isArray(value)) return value
    this.fail(value === undefined ? `"${path}${key}" is missing` : `"${path}${key}" was ${describe(value)}, not a list`)
    return []
  }

  /** Notes the properties of `raw` that are none of `keys`. */
  only(raw: Raw, noun: string, keys: readonly string[]): void {
    for (const key of Object.keys(raw)) if (!keys.includes(key)) this.unknown.push([noun, key])
  }
}

/** A number of a record: finite and within [min, max] as it stands. Nothing is clamped, nothing read from text. */
function exactly(min: number, max: number): Coerce<number> {
  return (value) =>
    typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
      ? { ok: true, value: value === 0 ? 0 : value }
      : { ok: false, note: `was ${describe(value)}, not a number from ${min} to ${max}` }
}

const flag: Coerce<boolean> = (value) => (typeof value === 'boolean' ? { ok: true, value } : { ok: false, note: `was ${describe(value)}, not true or false` })
const amount = exactly(0, FACTORY_LIMITS.record)
const fraction = exactly(0, 1)
const exactSeed = exactly(-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)

const anId: Coerce<ID> = (value) =>
  typeof value === 'string' && isUsableId(value) ? { ok: true, value } : { ok: false, note: `was ${describe(value)}, not an id` }

/** A shape or a connector as a run names it: its id, after the ids of the shapes that were opened to reach it ("n12/n3"). */
function isRunPath(value: string): boolean {
  return value.length <= 800 && value.split('/').every(isUsableId)
}

const runPath: Coerce<string> = (value) =>
  typeof value === 'string' && isRunPath(value)
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not the id of a shape or a connector of a run` }

/**
 * The name of an outcome as a record holds it. A record says what happened, so any short line is taken, as long
 * as it is safe as a key: what a shape may be given as an outcome is `isOutcomeName`'s to say.
 */
function isRecordedName(name: string): boolean {
  if (name.length === 0 || name.length > 80 || POLLUTING_KEYS.has(name) || name in Object.prototype) return false
  const read = text(80, 'name')(name)
  return read.ok && read.value === name
}

const recordedOutcome: Coerce<string> = (value) =>
  typeof value === 'string' && (value === '' || isRecordedName(value))
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not the name of an outcome` }

/** The fingerprint of what a run ran on: a short line the engine wrote, compared and never read. */
const fingerprint: Coerce<string> = (value) =>
  typeof value === 'string' && value.length <= 200 && text(200, 'line')(value).note === undefined
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not the fingerprint of a factory` }

/** An ISO date and time, as `Date.toISOString` writes it. */
const moment: Coerce<string> = (value) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value) && Number.isFinite(Date.parse(value))
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not a date and time like "2026-11-23T09:00:00.000Z"` }

/**
 * What a run came to, in all. `old`: the record is of before the first revision of the model (a kept run with no
 * `version`, a run file with no `engine`: docs/design/ai-factory-spec.md, 3.4). Such a record is held to what a
 * record was then and told as one is told now, and this is the one place that does it, for a kept run and for a
 * run file alike:
 *
 * - Its `time` has the four parts it had then (`OLD_TIME_KEYS`). `working` was the sum of `onPeople` and
 *   `onMachines`, so what agents, code and systems worked (`onMachines`) is read as `working`, what people worked
 *   (`onPeople`) as `withPeople`, `inLine` as it was, and the four parts nothing told apart then as 0: the seven
 *   add up to what `working + inLine` was, the time the work was in the factory (the lead's ruling 9a, which
 *   rules over the sentence of 3.4).
 * - Each of those parts was then added up over the pieces of work that were done, and `RunTotals.time` is now
 *   their average for one piece of work done (3.1). So each is divided by how many were done: a kept run of 113
 *   done would otherwise say 113 times the time beside a run of today. With nothing done there is nothing to
 *   divide (the parts are 0), and where the count is no count of pieces of work (under 1) they stand as written.
 * - No flawed work escaped: there was none.
 *
 * What a record of then does not have (`escaped`, the seven names) is a property it does not know.
 */
function readTotals(s: Strict, raw: Raw, path: string, of: string, old: boolean): RunTotals {
  const n = (key: string): number => s.take(raw, key, path, amount, 0)
  let leadTime: RunTotals['leadTime'] = null
  if (own(raw, 'leadTime') !== undefined) {
    const lead = s.object(raw, 'leadTime', path)
    leadTime = { typical: s.take(lead, 'typical', `${path}leadTime.`, amount, 0), slow: s.take(lead, 'slow', `${path}leadTime.`, amount, 0) }
    s.only(lead, `the lead time of ${of}`, LEAD_TIME_KEYS)
  }
  const time = s.object(raw, 'time', path)
  const t = (key: string): number => s.take(time, key, `${path}time.`, amount, 0)
  s.only(time, `where the time of ${of} went`, old ? OLD_TIME_KEYS : TIME_SPENT_KEYS)
  s.only(raw, `the totals of ${of}`, old ? OLD_TOTALS_KEYS : TOTALS_KEYS)
  // The old sum is held to be a number, as it always was, and then left: its two parts say the same.
  if (old) t('working')
  // A sum over the work that was done, as an average for one piece of it. Never more than the sum was, so it is
  // a number a record may hold whatever the file says. (How many were done is held to be a number in its turn,
  // below: here it is only looked at.)
  const counted = amount(own(raw, 'done'))
  const done = counted.ok ? counted.value : 0
  const each = (key: string): number => (done >= 1 ? t(key) / done : t(key))
  const split: TimeSplit = old
    ? { working: each('onMachines'), withPeople: each('onPeople'), forPeople: 0, closed: 0, inLine: each('inLine'), forMachines: 0, held: 0 }
    : { working: t('working'), withPeople: t('withPeople'), forPeople: t('forPeople'), closed: t('closed'), inLine: t('inLine'), forMachines: t('forMachines'), held: t('held') }
  return {
    started: n('started'),
    done: n('done'),
    failed: n('failed'),
    dropped: n('dropped'),
    open: n('open'),
    leadTime,
    time: split,
    escaped: old ? 0 : n('escaped'),
    cost: n('cost'),
    tokens: n('tokens'),
    costPerDone: s.orNull(raw, 'costPerDone', path, amount),
    peopleTime: n('peopleTime'),
    touches: n('touches'),
    laps: n('laps'),
    bottleneck: s.orNull(raw, 'bottleneck', path, runPath),
  }
}

/**
 * What a run came to at each shape, by the shape's id in the run. `old` as for `readTotals`: a record of before
 * the first revision told no wait outside the hours, no hold and no catch apart, so each of the three is 0.
 */
function readStations(s: Strict, raw: Raw, path: string, of: string, old: boolean): Record<string, StationTotals> {
  const out: Record<string, StationTotals> = {}
  for (const id of Object.keys(raw)) {
    const here = `${path}${id}.`
    const row = own(raw, id)
    if (!isRunPath(id) || !isRecord(row)) {
      s.fail(isRunPath(id) ? `"${path}${id}" was ${describe(row)}, not an object` : `"${path.slice(0, -1)}" names ${quote(id)}, which is not the id of a shape of a run`)
      continue
    }
    const n = (key: string): number => s.take(row, key, here, amount, 0)
    const tally = s.object(row, 'outcomes', here)
    const outcomes: Record<string, number> = {}
    for (const name of Object.keys(tally)) {
      if (!isRecordedName(name)) s.fail(`"${here}outcomes" names ${quote(name)}, which is not the name of an outcome`)
      else outcomes[name] = s.take(tally, name, `${here}outcomes.`, amount, 0)
    }
    s.only(row, `the totals of a shape in ${of}`, old ? OLD_STATION_TOTALS_KEYS : STATION_TOTALS_KEYS)
    out[id] = {
      arrived: n('arrived'),
      finished: n('finished'),
      outcomes,
      waited: n('waited'),
      longestWait: n('longestWait'),
      longestLine: n('longestLine'),
      worked: n('worked'),
      busy: s.orNull(row, 'busy', here, fraction),
      cost: n('cost'),
      tokens: n('tokens'),
      waitedClosed: old ? 0 : n('waitedClosed'),
      held: old ? 0 : n('held'),
      caught: old ? 0 : n('caught'),
    }
  }
  return out
}

/**
 * What a record may say of work sent by hand: `sent`, how many of the starts of the
 * scenario it ran, the last ones, a person sent while watching. A whole number from 0 up; a record that does not
 * say it had none, and nothing is said of that. A run has the field in the model (`FactoryRun.sent`). The summary
 * of one (`RunSummary`, a kept run) does not, and is to carry it all the same, so it is declared here for that.
 */
interface Sent {
  sent?: number
}

/** The what-if a record (`of`: "a kept run", "a run") was made with, `{ id, name }`, when it says one. */
function triedIn(s: Strict, raw: Raw, of: string): { id: ID; name: string } | undefined {
  const written = own(raw, 'whatIf')
  if (written === undefined) return undefined
  if (!isRecord(written)) {
    s.fail(`"whatIf" was ${describe(written)}, not an object`)
    return undefined
  }
  s.only(written, `the what-if of ${of}`, TRIED_KEYS)
  return { id: s.take(written, 'id', 'whatIf.', anId, ''), name: s.wording(written, 'name', 'whatIf.', text(FACTORY_LIMITS.whatIfName, 'name'), 'What-if') }
}

/** The id of a scenario a record ran: one of the document's by the id that one ended up with, else any id. */
function ranScenario(s: Strict, raw: Raw, scenarios: Resolve | null): ID {
  const written = own(raw, 'scenarioId')
  // A built-in scenario is never one of the document's, whatever a file calls its own.
  const builtIn = typeof written === 'string' && SCENARIOS.reserved?.(written)
  return (builtIn ? undefined : scenarios?.(written)) ?? s.take(raw, 'scenarioId', '', anId, '')
}

/**
 * Reads the summary of a run (`RunSummary`) into `s`, which says afterwards whether it could be taken as it
 * stands (`flaw`), what was cleaned in its words and which properties nobody knows. The one reader of a summary:
 * a document's kept runs (`buildKeptRun`) and `readSummary` both go through it.
 *
 * A summary says which version it is. With `version: 2` it is read as it is, every part of it there. Without
 * `version` it is version 1, of before the first revision (docs/design/ai-factory-spec.md, 3.4), and is made
 * version 2: its totals and its shapes as `readTotals` and `readStations` read an old record, the part it ran
 * the whole load (there was no other), and its `basis` emptied: the factory's rules have changed since, so its
 * numbers stand and it cannot be worked out again. Nothing is said of that: reading an old record is no repair.
 *
 * `given`: the id it goes by and the name it gets when it has none; `scenarios` finds one of the document's
 * scenarios by the id it was written with (null: there is no document, any id is taken).
 */
function summaryOf(s: Strict, raw: Raw, given: { id: ID; name: string; scenarios: Resolve | null }): RunSummary {
  const written = own(raw, 'version')
  if (written !== undefined && written !== 2) s.fail(`"version" was ${describe(written)}, not 2`)
  const old = written === undefined
  const noun = old ? 'a kept run of version 1' : 'a kept run'
  // An old record's fingerprint is held to be one, as it always was, and then left: it matches nothing any more.
  const basis = s.take(raw, 'basis', '', fingerprint, '')
  const summary: RunSummary & Sent = {
    id: given.id,
    name: s.wording(raw, 'name', '', text(LIMITS.name, 'name'), given.name),
    scenarioId: ranScenario(s, raw, given.scenarios),
    scenarioName: s.wording(raw, 'scenarioName', '', text(LIMITS.name, 'name'), 'Scenario'),
    keptAt: s.take(raw, 'keptAt', '', moment, ''),
    seed: s.take(raw, 'seed', '', exactSeed, 0),
    asDrawn: s.take(raw, 'asDrawn', '', flag, false),
    basis: old ? '' : basis,
    totals: readTotals(s, s.object(raw, 'totals', ''), 'totals.', noun, old),
    stations: readStations(s, s.object(raw, 'stations', ''), 'stations.', noun, old),
    checks: s.list(raw, 'checks', '').map((entry, at) => {
      const path = `checks.${at}.`
      if (!isRecord(entry)) {
        s.fail(`"checks.${at}" was ${describe(entry)}, not an object`)
        return { say: '', value: null, passed: null }
      }
      s.only(entry, `a check of ${noun}`, KEPT_CHECK_KEYS)
      return {
        say: s.wording(entry, 'say', path, words, ''),
        value: s.orNull(entry, 'value', path, amount),
        passed: s.orNull(entry, 'passed', path, flag),
      }
    }),
    version: 2,
    part: old ? 'load' : s.take(raw, 'part', '', choice(RUN_PARTS), 'load'),
  }
  // The what-if a run was made with came with version 2, as `part` did, and what was sent by hand came after it.
  if (!old) {
    put(summary, 'whatIf', triedIn(s, raw, noun))
    put(summary, 'sent', s.orNothing(raw, 'sent', '', serial))
    // What the run had outgrown when it was kept: one of its words is kept as it was written; anything else is left out.
    put(summary, 'outgrew', RUN_OUTGREW.find((word) => word === own(raw, 'outgrew')))
  }
  s.only(raw, noun, old ? OLD_SUMMARY_KEYS : RUN_SUMMARY_KEYS)
  return summary
}

/**
 * The summary of a run (`RunSummary`: a kept run of a document, `factory.kept`) from a parsed JSON value, safe to
 * use: read one known field at a time into a fresh object, in version 2 whichever version it was written in
 * (see `summaryOf`: one written before the first revision has no `version`, and comes back with its time in
 * seven parts, nothing escaped, the part it ran the load and its `basis` empty). Like a run in a file of its own
 * it is a record of what happened, so it is never repaired: it is returned as it was written or refused. Only
 * its words are cleaned, as text is everywhere, and a property nobody knows is left out.
 *
 * It lives here, beside `parseRun`, because this file reads a document's kept runs and runs on the server too.
 *
 * @throws RunError when the input is not the summary of a run (`kind` is 'not-a-run'), or does not hold together
 *   as one ('unsound'), with a sentence that says what and where.
 */
export function readSummary(input: unknown): RunSummary {
  try {
    if (!isRecord(input)) throw new RunError(`This is not a kept run of ${NAME.withArticle} diagram: expected the summary of a run, found ${describe(input)}.`, 'not-a-run')
    const s = new Strict()
    const summary = summaryOf(s, input, { id: s.take(input, 'id', '', anId, ''), name: 'Run', scenarios: null })
    if (s.flaw !== null) throw new RunError(`This kept run cannot be read: ${s.flaw}. A record of a run is kept as it was or not at all.`, 'unsound')
    return summary
  } catch (error) {
    if (error instanceof RunError) throw error
    // Only reachable with input that never was JSON (a getter that throws, a revoked proxy).
    const detail = error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200)
    throw new RunError(`This kept run could not be read (${detail}).`, 'unreadable')
  }
}

/**
 * A kept run of a document, or null, with the reason said, when it cannot be kept as it was. Read by the reader
 * `readSummary` has (`summaryOf`), with what a document knows beside: the id the run ended up with, the scenario
 * it ran by the id that one ended up with, and somewhere to say what was cleaned and what was left out.
 */
function buildKeptRun(report: Report, raw: Raw, id: ID, index: number, scenarios: Resolve): RunSummary | null {
  const where = `Kept run ${quote(id)}`
  const s = new Strict()
  const kept = summaryOf(s, raw, { id, name: `Run ${index + 1}`, scenarios })
  if (s.flaw !== null) {
    report.add(`${where} was removed: ${s.flaw}. A record of a run is kept as it was or not at all.`)
    return null
  }
  for (const note of s.notes) report.add(`${where}: ${note}.`)
  for (const [on, key] of s.unknown) report.unknownProperty(on, key)
  return kept
}

/* ------------------------------------------------------------------- movies */

/** The stops of a story that a movie plays: a first and a last, counted from 1. */
const stops: Coerce<[number, number]> = (value) => {
  const stop = whole(1, FACTORY_LIMITS.steps)
  const first = Array.isArray(value) && value.length === 2 ? stop(value[0]) : undefined
  const last = Array.isArray(value) && value.length === 2 ? stop(value[1]) : undefined
  if (!first?.ok || !last?.ok || first.value > last.value) return { ok: false, note: `was ${describe(value)}, not a first and a last step` }
  return { ok: true, value: [first.value, last.value] }
}

/** The speed a movie's run plays at: one of the speeds a run has. */
const runSpeed: Coerce<number> = (value) => {
  const speed = MOVIE_SPEEDS.find((one) => one === value)
  return speed === undefined ? { ok: false, note: `was ${describe(value)}, which is no speed a run plays at` } : { ok: true, value: speed }
}

/**
 * What a movie plays, or null when it names neither a story nor a run. The scenario is one of the document's by
 * the id that one ended up with, else any id: a movie whose story is gone is kept, and is not played.
 */
function readPlays(r: Reader, scenarios: Resolve): PlaysStory | PlaysRun | null {
  const p = r.nested('plays', 'what a movie plays')
  if (!p) return null
  const scenario = (key: 'story' | 'run'): ID | undefined => {
    const written = p.peek(key)
    // A built-in scenario is never one of the document's, whatever a file calls its own (as `ranScenario` has it).
    const builtIn = typeof written === 'string' && SCENARIOS.reserved?.(written)
    return (builtIn ? undefined : scenarios(written)) ?? plainId(written)
  }
  const story = scenario('story')
  const run = story === undefined ? scenario('run') : undefined
  let plays: PlaysStory | PlaysRun | null = null
  if (story !== undefined) {
    const told: PlaysStory = { story }
    put(told, 'steps', p.optional('steps', stops))
    plays = told
  } else if (run !== undefined) {
    const ran: PlaysRun = { run }
    put(ran, 'whatIf', p.optional('whatIf', anId))
    put(ran, 'luck', p.optional('luck', seed))
    put(ran, 'speed', p.optional('speed', runSpeed))
    plays = ran
  }
  p.finish()
  return plays
}

/** The angle a movie is seen from: a heading and a tilt, or nothing. */
function readAngle(r: Reader): MovieAngle | undefined {
  const a = r.optionalChild('angle', 'the angle of a movie')
  if (!a) return undefined
  const heading = a.optional('heading', number(-MOVIE_LIMITS.heading, MOVIE_LIMITS.heading))
  const tilt = a.optional('tilt', number(0, MOVIE_LIMITS.tilt))
  a.finish()
  if (heading !== undefined && tilt !== undefined) return { heading, tilt }
  r.warn('"angle" was ignored: it needs a heading and a tilt, in degrees.')
  return undefined
}

/**
 * The moment of a camera mark, or null when it says none. A step is named by its id as it is written: a mark
 * whose step is not there is no bad mark (undo of the step's removal brings it home), so nothing is looked up.
 */
function readMarkAt(r: Reader): MarkAt | null {
  const written = r.peek('at')
  if (written === 'start' || written === 'end') return written
  const a = r.nested('at', 'the moment of a camera mark')
  if (!a) return null
  const step = plainId(a.peek('step'))
  let at: MarkAt | null = null
  if (step !== undefined) {
    const onStep: { step: ID; part?: number } = { step }
    put(onStep, 'part', a.optional('part', number(0, 1)))
    at = onStep
  } else {
    const time = a.optional('time', seconds)
    if (time !== undefined) at = { time }
  }
  a.finish()
  return at
}

/** The shapes a camera mark frames, by their ids as written, or null when it names none. */
function readMarkFrame(r: Reader): MarkFrame | null {
  const v = r.nested('view', 'the shapes a camera mark frames')
  if (!v) return null
  const frame: ID[] = []
  entriesOf(v, 'frame', 'shapes', MOVIE_LIMITS.frame).forEach((entry, index) => {
    const id = plainId(entry)
    if (id === undefined) r.warn(`shape ${index + 1} of "view.frame" was removed: it was ${describe(entry)}, not the id of a shape.`)
    else frame.push(id)
  })
  const view: MarkFrame = { frame }
  put(view, 'viewpoint', v.optional('viewpoint', choice(MOVIE_VIEWPOINTS)))
  v.finish()
  return frame.length > 0 ? view : null
}

/**
 * What a camera mark shows, or why it shows nothing. A pose is read by the one reader of a pose (`readPose`), as
 * a saved view's and a step's `shot` are.
 */
function readMarkView(r: Reader): { view: MarkView } | string {
  const written = r.peek('view')
  if (written === 'whole' || written === 'step') return { view: written }
  if (!isRecord(written)) return `its view was ${describe(written)}, not "whole", "step", shapes to frame or the pose of a camera`
  if (own(written, 'frame') !== undefined) {
    const frame = readMarkFrame(r)
    return frame ? { view: frame } : 'it frames no shape'
  }
  const camera = readPose(r, 'view', 'the camera of a camera mark')
  if (!camera) return 'its camera position is not usable'
  camera.reader.finish()
  return { view: camera.pose }
}

/** What an orbit turns round and how fast. The shape is kept as written: an orbit whose shape is gone turns round the whole diagram. */
function readOrbit(r: Reader): MarkOrbit | undefined {
  const o = r.optionalChild('orbit', 'the orbit of a camera mark')
  if (!o) return undefined
  const orbit: MarkOrbit = {}
  const a = o.optionalChild('about', 'a reference to a shape')
  if (a) {
    const node = plainId(a.peek('node'))
    const inDiagram = a.peek('diagram')
    const diagram = plainId(inDiagram)
    a.finish()
    if (node === undefined || (inDiagram !== undefined && diagram === undefined)) r.warn('"orbit.about" was ignored: it does not name a shape by its id.')
    else orbit.about = diagram === undefined ? { node } : { node, diagram }
  }
  put(orbit, 'degreesPerSecond', o.optional('degreesPerSecond', number(-MOVIE_LIMITS.turn, MOVIE_LIMITS.turn)))
  o.finish()
  return orbit
}

/** A camera mark of a movie, or why it cannot be kept. */
function buildCameraMark(report: Report, movie: string, raw: Raw, id: ID): CameraMark | string {
  const r = new Reader(report, `${movie}, camera mark ${quote(id)}`, 'a camera mark', raw)
  r.peek('id')
  const at = readMarkAt(r)
  const shown = readMarkView(r)
  if (!at) return 'it does not say at which moment of the film it is'
  if (typeof shown === 'string') return shown
  const mark: CameraMark = { id, at, view: shown.view }
  put(mark, 'way', r.optional('way', choice(MARK_WAYS)))
  put(mark, 'seconds', r.optional('seconds', number(MOVIE_LIMITS.way.least, MOVIE_LIMITS.way.most)))
  put(mark, 'then', r.optional('then', choice(MARK_THENS)))
  put(mark, 'orbit', readOrbit(r))
  r.finish()
  return mark
}

/** A movie of the document, or null, with the reason said, when it plays nothing that can be named. */
function buildMovie(report: Report, raw: Raw, id: ID, index: number, scenarios: Resolve): Movie | null {
  const where = `Movie ${quote(id)}`
  const r = new Reader(report, where, 'a movie', raw)
  r.peek('id')
  const plays = readPlays(r, scenarios)
  if (!plays) {
    report.add(`${where} was removed: it does not say which story or which run it plays.`)
    return null
  }
  const movie: Movie = { id, name: r.required('name', text(MOVIE_LIMITS.name, 'name'), `Movie ${index + 1}`), plays, marks: [] }
  put(movie, 'mode', r.optional('mode', choice(MOVIE_MODES)))
  put(movie, 'angle', readAngle(r))
  put(movie, 'shape', r.optional('shape', choice(MOVIE_SHAPES)))
  put(movie, 'opening', r.optional('opening', number(0, MOVIE_LIMITS.pause)))
  put(movie, 'ending', r.optional('ending', number(0, MOVIE_LIMITS.pause)))
  // Kept only as `false`: a movie that shows its captions says nothing of them.
  if (r.optional('captions', boolean) === false) movie.captions = false
  const outer = report.within
  report.within = ` in movie ${quote(id)}`
  for (const item of collect(report, r.need('marks'), MARKS).items) {
    const mark = buildCameraMark(report, where, item.raw, item.id)
    if (typeof mark === 'string') report.add(`${where}, camera mark ${quote(item.id)} was removed: ${mark}.`)
    else movie.marks.push(mark)
  }
  report.within = outer
  r.finish()
  return movie
}

/** The movies of a document, read after its scenarios, which they point at. */
function buildMovies(report: Report, f: Reader, scenarios: Resolve): Movie[] {
  const movies: Movie[] = []
  for (const item of collect(report, f.peek('movies'), MOVIES).items) {
    const movie = buildMovie(report, item.raw, item.id, movies.length, scenarios)
    if (!movie) continue
    const name = movieNameAmong(movies.map((one) => one.name), movie.name)
    if (name !== movie.name) report.add(`Two movies shared the name ${quote(movie.name)}; renamed the second one ${quote(name)}.`)
    movies.push({ ...movie, name })
  }
  return movies
}

/**
 * The AI factory part of the document: its scenarios, office hours and kept runs, read after every diagram has
 * been, so that what a scenario points at can be looked up. `kinds` are the document's own kinds of work, which
 * were read first (`buildKinds`).
 */
function buildFactory(report: Report, f: Reader, kinds: WorkKind[], to: Pointing): FactoryDoc {
  const found = collect(report, f.need('scenarios'), SCENARIOS)
  const scenarios = found.items.map((item, index) => buildScenario(report, item.raw, item.id, index, to))

  const o = f.child('office', 'the office hours')
  const hours = DEFAULT_FACTORY_DOC.office
  const office: FactoryDoc['office'] = {
    from: o.required('from', number(0, 24), hours.from),
    to: o.required('to', number(0, 24), hours.to),
    weekends: o.required('weekends', boolean, hours.weekends),
  }
  o.finish()

  const kept: RunSummary[] = []
  const runs = collect(report, f.need('kept'), KEPT_RUNS)
  for (const item of runs.items) {
    const run = buildKeptRun(report, item.raw, item.id, kept.length, found.resolve)
    if (run) kept.push(run)
  }
  const movies = buildMovies(report, f, found.resolve)
  // The key of an older copy of the app is looked at once, so that the finish says nothing of an unknown property.
  // Nothing of it is kept, whatever stands under it.
  if (f.peek('picture') === true) report.oldQuietKey = true
  const today = readToday(f.peek('today'), kept, (note) => report.add(note))
  f.finish()
  // A document that has no movie says nothing of movies.
  return movies.length > 0 ? { scenarios, movies, kinds, office, kept, ...today } : { scenarios, kinds, office, kept, ...today }
}

/* ----------------------------------------------------------------- diagrams */

/** What one diagram draws: everything it holds but its saved views. */
type Drawing = Omit<DiagramContent, 'views'>

/** What every diagram of a document is read with: what its shapes and connectors may name, and where what was read is noted. */
/** The document's explanations as they were read, and the reader of the name a shape or a connector says. */
interface FoundExplanations {
  /** Those that can be shown, by id. */
  read: Record<ID, Explanation>
  /** The explanation an item names (`explainedBy`), or undefined. A name that finds nothing is dropped, as `explodesTo` is. */
  namedBy: (r: Reader) => ID | undefined
  /** What is left of the drawing's allowance for pictures once its explanations took theirs: the room of the pictures of its sticky notes. */
  room: PictureRoom
}

/**
 * Reads the explanations of a document (`explanations`), each through the one reader (model/explanationRead.ts).
 * One with nothing that can be shown is no explanation: it is left out with one sentence, and so is every name of it.
 */
function findExplanations(report: Report, value: unknown): FoundExplanations {
  const found = collect(report, value, EXPLANATIONS)
  const read: Record<ID, Explanation> = {}
  const empty = new Set<ID>()
  const pictures = pictureAllowance(LIMITS.explanationPictures)
  for (const item of found.items) {
    const { blocks: written, notes, unknown } = readExplanation(item.raw)
    const blocks = pictures.within(written)
    for (const { on, key } of unknown) report.unknownProperty(on, key)
    for (const note of notes) report.add(`Explanation ${quote(item.id)}: ${note}`)
    if (blocks.length > 0) read[item.id] = { id: item.id, blocks }
    else {
      empty.add(item.id)
      report.add(`Explanation ${quote(item.id)} had nothing in it that can be shown; left it out, with every name of it.`)
    }
  }
  const past = pictures.leftOut()
  if (past > 0) report.add(`Left out ${past === 1 ? '1 picture' : `${count(past)} pictures`} of explanations: the pictures of all explanations of a drawing together may take ${count(LIMITS.explanationPictures)} characters.`)
  return {
    read,
    room: { characters: LIMITS.explanationPictures, fits: (picture) => pictures.within([{ block: 'picture', src: picture, alt: '' }]).length === 1 },
    namedBy: (r) => {
      const name = r.peek('explainedBy')
      if (name === undefined) return undefined
      const id = found.resolve(name)
      if (id !== undefined && Object.hasOwn(read, id)) return id
      if (idText(name) === null) r.warn(`"explainedBy" was ${describe(name)}, not the id of an explanation; ignored.`)
      else if (id === undefined || !empty.has(id)) r.warn(`the explanation ${describe(name)} it shows does not exist; removed the link.`)
      return undefined
    },
  }
}

/**
 * The document with the explanations its shapes and connectors show. An explanation lives as long as an item
 * shows it (`withoutUnshown`): what nothing names is left out, with one warning for all of them.
 */
function withShownExplanations(report: Report, doc: ArchDocument, read: Record<ID, Explanation>): ArchDocument {
  const all = Object.keys(read).length
  if (all === 0) return doc
  const shown = withoutUnshown({ ...doc, explanations: read })
  const left = all - Object.keys(shown.explanations ?? {}).length
  if (left > 0) report.add(`Left out ${left === 1 ? '1 explanation' : `${count(left)} explanations`} that no shape or connector shows.`)
  return shown
}

interface Whole {
  /** Finds the diagram a shape explodes into, among all those of the document. */
  resolveDiagram: Resolve
  artworks: ArtworkTexts
  /** The document's table of files, read before any shape: a shape of any diagram may name one of its entries. */
  files: FileTable | undefined
  /** Finds a kind of work: one of the document's own, or a built-in one. */
  kinds: Resolve
  /** The document's explanations, for the shapes and connectors that name one. */
  explanations: FoundExplanations
  /** The shapes and connectors of each diagram read so far (null: the main one), for what the scenarios point at. */
  drawn: Map<ID | null, Drawn>
  /** What the document keeps of its diagrams' loops and of their Sankeys (`sharedOut`). */
  loops: Share
  sankeys: Share
  /** How many more entries of the "columns" of Sankeys the document lists (`sankeyColumns`), and of their "hand" (`sankeyHand`). */
  sankeyColumns: { room: number }
  sankeyHands: { room: number }
  /** True for a document that came as a text, which is a saved file; false for one handed over as an object (`SIDES_KEY`). */
  saved: boolean
}

/**
 * Reads the layers, shapes and connectors of one diagram, the main one (`diagramId` null) or one inside a shape,
 * from the object that `r` reads.
 */
function buildDrawing(report: Report, r: Reader, diagramId: ID | null, whole: Whole): Drawing {
  const layerValue = r.need('layers')
  const foundLayers = collect(report, layerValue, LAYERS)
  const layers = foundLayers.items.map((item, index) => buildLayer(report, item.raw, item.id, index))
  if (layers.length === 0) {
    // A diagram needs a layer to draw on. (When "layers" was absent altogether, the summary line says so.)
    if (layerValue !== undefined) report.add(`${report.within ? r.where : 'The diagram'} had no usable layers; added one.`)
    layers.push(createLayer('Layer 1', 0, 'l_1'))
  }

  const groundReference = r.need('groundLayerId')
  let groundLayerId = layers[0].id
  if (groundReference !== undefined) {
    const found = foundLayers.resolve(groundReference)
    if (found !== undefined) groundLayerId = found
    else r.warn(`${noSuchLayer('ground layer', 'groundLayerId', groundReference)}; used the bottom layer.`)
  }

  const foundNodes = collect(report, r.need('nodes'), NODES)
  const nodes: Record<ID, NodeItem> = {}
  for (const item of foundNodes.items) {
    nodes[item.id] = buildNode(report, item.raw, item.id, foundLayers.resolve, groundLayerId, whole.resolveDiagram, whole.artworks, whole.files, whole.kinds, whole.explanations)
  }

  const foundEdges = collect(report, r.need('edges'), EDGES)
  const edges: Record<ID, EdgeItem> = {}
  for (const item of foundEdges.items) {
    const edge = buildEdge(report, item.raw, item.id, nodes, whole.saved, foundNodes.resolve, whole.kinds, whole.explanations)
    if (edge) edges[item.id] = edge
  }
  whole.drawn.set(diagramId, {
    node: foundNodes.resolve,
    // A connector that was removed for want of an end is not there to be pointed at.
    edge: (reference) => {
      const id = foundEdges.resolve(reference)
      return id !== undefined && Object.hasOwn(edges, id) ? id : undefined
    },
  })
  // Asked without `need`: a drawing with no loops says nothing of them, and none is filled in.
  const loops = buildHomeLoops(report, whole.loops.read(r.peek('loops')), nodes, foundNodes.resolve)
  // Nor of Sankeys: the bands are connectors, and the rules of a Sankey may turn some of them.
  const made = buildSankeys(report, whole, r.peek('sankeys'), nodes, edges)
  return { layers, groundLayerId, nodes, edges: made.edges, ...(Object.keys(loops).length > 0 ? { loops } : {}), ...(made.sankeys ? { sankeys: made.sankeys } : {}) }
}

/** What a Sankey counts, as written or not at all: a unit cut short is another unit. */
const sankeyUnit: Coerce<string> = (value) => (isSankeyUnit(value) ? { ok: true, value } : { ok: false, note: `was ${describe(value)}, not one line of 1 to ${SANKEY_LIMITS.unit} characters` })

/** The word of a style or of colours, as written: one that this build does not know is kept, and what is no word is none. */
const sankeyWord: Coerce<string> = (value) => (isSankeyWord(value) ? { ok: true, value } : { ok: false, note: `was ${describe(value)}, not a word of letters and digits` })

/** What a Sankey says by the ids of shapes, as written: the shapes to ask it of, and how many entries named no shape that its connectors join (null: not counted). */
interface ByShapes {
  written: Raw
  asked: ID[]
  ofNoBar: number | null
}

/**
 * What a Sankey says under `key` by the ids of shapes: undefined where it says nothing, or what is no record
 * (said as "not `what` by the ids of shapes"). A Sankey has no bar but the shapes that its connectors join
 * (`joined`), so no more entries are asked than there are such shapes, however many are written. The rest is
 * counted from a list of the keys, the one walk of all that is written: a document lists no more entries than
 * it may hold shapes (`listed`), which a drawing made by the app never reaches, and past them the rest is left
 * out without a count. Whether a joined shape is a bar is asked later.
 */
function sankeyByShapes(r: Reader, key: 'columns' | 'hand', what: string, joined: ReadonlyMap<ID, unknown>, listed: { room: number }): ByShapes | undefined {
  const written = r.peek(key)
  if (written === undefined) return undefined
  if (!isRecord(written)) {
    r.warn(`"${key}" was ${describe(written)}, not ${what} by the ids of shapes; ignored.`)
    return undefined
  }
  const shapes = listed.room > 0 ? Object.keys(written) : null
  if (shapes) listed.room -= shapes.length
  // In the order written where that is no more work than asking each joined shape.
  const asked = shapes && shapes.length <= joined.size ? shapes.filter((shape) => joined.has(shape)) : [...joined.keys()].filter((shape) => Object.hasOwn(written, shape))
  return { written, asked, ofNoBar: shapes ? shapes.length - asked.length : null }
}

const entries = (n: number) => `${count(n)} ${n === 1 ? 'entry' : 'entries'}`

/** What a Sankey says of columns: those that can be used, and how many entries named no shape that its connectors join (null: not counted). */
interface SankeyColumns {
  columns?: Record<ID, number>
  ofNoBar: number | null
}

/**
 * The columns that somebody set for the bars of a Sankey, by the ids of their shapes (`sankeyByShapes`): whole
 * numbers from 0, one past the last column standing in the last. What is no column is left out: one sentence
 * for each kind, however many entries it is said of.
 */
function sankeyColumns(r: Reader, joined: ReadonlyMap<ID, unknown>, listed: { room: number }): SankeyColumns {
  const said = sankeyByShapes(r, 'columns', 'columns', joined, listed)
  if (!said) return { ofNoBar: 0 }
  const columns = new Map<ID, number>()
  let wrong = 0
  let past = 0
  for (const shape of said.asked) {
    const column = said.written[shape]
    if (typeof column !== 'number' || !Number.isInteger(column) || column < 0) {
      wrong++
      continue
    }
    if (column >= SANKEY_LIMITS.columns) past++
    columns.set(shape, asWritten(Math.min(column, SANKEY_LIMITS.columns - 1)))
  }
  if (wrong > 0) r.warn(`${entries(wrong)} of "columns" did not give the id of a shape a whole number from 0; left out.`)
  if (past > 0) r.warn(`${entries(past)} of "columns" said a column past the last, ${SANKEY_LIMITS.columns - 1}; used the last.`)
  return { ...(columns.size > 0 ? { columns: Object.fromEntries(columns) } : {}), ofNoBar: said.ofNoBar }
}

/** What a Sankey says of bars by hand: those that can be followed, and how many entries named no shape that its connectors join (null: not counted). */
interface SankeyHands {
  hand?: Record<ID, SankeyHand>
  ofNoBar: number | null
}

/**
 * Where the bars of a Sankey stand by hand, by the ids of their shapes (`sankeyByShapes`). An entry is read
 * whole or not at all, and never held to a bound: half an entry, or a nearer one, is a place that nobody set.
 * Nought along or across says nothing and is left out without a word, and so is an entry that says nothing
 * else. One sentence, however many entries are left out. Whether a place is followed is kept beside a place
 * where it is a true or a false; anything else there is left out alone, with one sentence of its own.
 */
function sankeyHand(report: Report, r: Reader, joined: ReadonlyMap<ID, unknown>, listed: { room: number }): SankeyHands {
  const said = sankeyByShapes(r, 'hand', 'places', joined, listed)
  if (!said) return { ofNoBar: 0 }
  const hands = new Map<ID, SankeyHand>()
  let wrong = 0
  let notSaid = 0
  for (const shape of said.asked) {
    const entry = said.written[shape]
    const one = isRecord(entry) ? new Reader(report, r.where, 'a bar of a Sankey by hand', entry) : null
    const followed = one?.peek('followed')
    const hand = one ? sankeyHandOf({ x: one.peek('x'), z: one.peek('z'), height: one.peek('height'), ...(typeof followed === 'boolean' && { followed }) }) : null
    if (hand === null) {
      wrong++
      continue
    }
    one?.finish()
    if (!hand) continue
    hands.set(shape, hand)
    if (followed !== undefined && typeof followed !== 'boolean' && (hand.x !== undefined || hand.z !== undefined)) notSaid++
  }
  if (notSaid > 0) r.warn(`${entries(notSaid)} of "hand" said something other than true or false for "followed"; left that out and kept the rest.`)
  if (wrong > 0)
    r.warn(
      `${entries(wrong)} of "hand" did not say how far a shape stands from its place ("x", "z": within ${SANKEY_LIMITS.hand} either way) or how high it is ("height": ${SANKEY_LIMITS.handHeightLeast} to ${SANKEY_LIMITS.handHeightMost}); left out.`,
    )
  return { ...(hands.size > 0 ? { hand: Object.fromEntries(hands) } : {}), ofNoBar: said.ofNoBar }
}

const connectors = (n: number) => `${count(n)} ${n === 1 ? 'connector' : 'connectors'}`

/** What is said of each repair of the Sankeys' rules (`SankeyRepair`): `within` names the diagram, as `Report.within` does. */
const SANKEY_REPAIRS: { [R in SankeyRepair['repair']]: (repair: Extract<SankeyRepair, { repair: R }>, within: string) => string } = {
  'no two shapes': ({ connector }, within) => `Connector ${quote(connector)}${within} named a Sankey, and a band joins two different shapes; made it a plain connector.`,
  'no amount': ({ connector }, within) => `Connector ${quote(connector)}${within} is a band of a Sankey and said no amount from 0 to ${SANKEY_LIMITS.amount}; its amount is 0.`,
  'made anew': () => `A Sankey of this drawing was saved without its settings, as an older ${NAME.display} saves it. It kept every amount; its unit, style, colours, fall, columns and frame are the usual ones again.`,
  'no Sankey': ({ connectors: n }, within) => `${capitalised(connectors(n))}${within} named a Sankey that this drawing does not keep; made ${n === 1 ? 'it a plain connector' : 'them plain connectors'}.`,
  'bar of another': ({ sankey, connectors: n }, within) => `Sankey ${quote(sankey)}${within}: ${connectors(n)} of it reached a bar of a Sankey made before it; made ${n === 1 ? 'it a plain connector' : 'them plain connectors'}.`,
  'too many bands': ({ sankey, connectors: n }, within) =>
    `Sankey ${quote(sankey)}${within} had more than the ${count(SANKEY_LIMITS.bands)} bands that a Sankey keeps; the first stay bands, and ${connectors(n)} became ${n === 1 ? 'a plain connector' : 'plain connectors'}.`,
  'no bar': ({ sankey, columns }, within) => `Sankey ${quote(sankey)}${within}: ${count(columns)} of its "columns" named a shape that is no bar of it; left out.`,
  'no bar by hand': ({ sankey, entries: n }, within) => `Sankey ${quote(sankey)}${within}: ${count(n)} of its "hand" named a shape that is no bar of it; left out.`,
  'no ring': ({ connector }, within) => `Connector ${quote(connector)}${within} said that it goes back and closes no ring of its Sankey; left "back" out.`,
  'no band': ({ sankey }, within) => `Sankey ${quote(sankey)}${within} had no band; removed it.`,
}

/** The sentence of one repair. That a Sankey was made anew is said once for a whole document, however many were. */
function saySankeyRepair<R extends SankeyRepair>(report: Report, repair: R): void {
  const said = (SANKEY_REPAIRS[repair.repair] as (repair: R, within: string) => string)(repair, report.within)
  if (repair.repair === 'made anew') report.once('a Sankey made anew', said)
  else report.add(said)
}

/**
 * The Sankeys of a diagram as written that have a band to hope for: a record that no connector names (`named`)
 * is left out here, so that it takes no room of the Sankeys that a diagram and a document keep. What is no
 * record, and a key that is no id, goes on and is said as in every collection. The very collection where none
 * is left out; `left` is told the id of each that is, where it has one.
 */
function sankeysWithABand(written: unknown, named: (id: string) => boolean, left: (id: string | null) => void = () => {}): unknown {
  const stays = (id: string | null, item: unknown): boolean => {
    if (!isRecord(item) || (id !== null && (POLLUTING_KEYS.has(id) || named(id)))) return true
    left(id)
    return false
  }
  if (Array.isArray(written)) {
    const kept = written.filter((item) => stays(isRecord(item) ? idText(own(item, 'id')) : null, item))
    return kept.length === written.length ? written : kept
  }
  if (!isRecord(written)) return written
  const keys = Object.keys(written)
  const kept = keys.filter((key) => stays(key, written[key]))
  return kept.length === keys.length ? written : Object.fromEntries(kept.map((key) => [key, written[key]]))
}

/** How many Sankeys of a diagram as written count toward what a document keeps: those that a connector as written names. */
function sankeysNamedIn(diagram: Raw, written: unknown): number {
  if (sizeOf(written) === 0) return 0
  const named = new Set<unknown>()
  const edges = own(diagram, 'edges')
  for (const edge of typeof edges === 'object' && edges !== null ? Object.values(edges) : []) if (isRecord(edge)) named.add(own(edge, 'sankey'))
  return sizeOf(sankeysWithABand(written, (id) => named.has(id)))
}

/**
 * The Sankeys of one diagram and its connectors as the rules of a Sankey leave them (model/sankey.ts). A record
 * that no connector names is removed before any is counted, with one sentence for all of them. A record
 * is read one known field at a time, each within its bound: a number of its frame that cannot be used is taken
 * from the box round the shapes that its connectors join, and a unit, a word, a fall, a column or a place by
 * hand that cannot be used is left out, so that the record stays. Then the rules: `sankeysMadeTrue` says what it put right, and
 * each repair is one sentence here. Nothing of it refuses a drawing.
 */
function buildSankeys(report: Report, whole: Pick<Whole, 'sankeys' | 'sankeyColumns' | 'sankeyHands'>, value: unknown, nodes: Record<ID, NodeItem>, edges: Record<ID, EdgeItem>): Pick<DiagramContent, 'edges' | 'sankeys'> {
  const share = whole.sankeys
  const joined = shapesNamed({ nodes, edges })
  const frameOf = framesNamed({ nodes, edges }, joined)
  const idle: Array<string | null> = []
  const written = sankeysWithABand(value, (id) => joined(id).size > 0, (id) => idle.push(id))
  if (idle.length === 1 && idle[0] !== null) saySankeyRepair(report, { repair: 'no band', sankey: idle[0] })
  else if (idle.length > 0) report.add(`${count(idle.length)} Sankeys${report.within} had no band; removed them.`)
  const records = new Map<ID, Sankey>()
  /** By the Sankey, how many of its "columns" and of its "hand" are left out for a shape that is no bar of it: each said once for each. */
  const ofNoBar = { columns: new Map<ID, number>(), hand: new Map<ID, number>() }
  const leftOut = (key: keyof typeof ofNoBar, sankey: ID, entries: number | null): void => {
    if (entries === null) report.once(`${key} of Sankeys not counted`, `The Sankeys of this drawing had more entries of "${key}" than a drawing has shapes; past the first ${count(LIMITS.nodes)}, those of shapes that are no bars were left out without a count.`)
    else if (entries > 0) ofNoBar[key].set(sankey, entries + (ofNoBar[key].get(sankey) ?? 0))
  }
  for (const item of collect(report, share.read(written), SANKEYS).items) {
    const r = new Reader(report, `Sankey ${quote(item.id)}${report.within}`, 'a Sankey', item.raw)
    r.peek('id')
    const frame = frameOf(item.id)
    const corner = r.child('at', 'the corner of a Sankey')
    const at = { x: corner.required('x', number(-SANKEY_LIMITS.at, SANKEY_LIMITS.at), frame.at.x), z: corner.required('z', number(-SANKEY_LIMITS.at, SANKEY_LIMITS.at), frame.at.z) }
    corner.finish()
    const along = r.required('along', number(SANKEY_LIMITS.frameLeast, SANKEY_LIMITS.frameMost), frame.along)
    const across = r.required('across', number(SANKEY_LIMITS.frameLeast, SANKEY_LIMITS.frameMost), frame.across)
    const unit = r.optional('unit', sankeyUnit)
    const style = r.optional('style', sankeyWord)
    const theme = r.optional('theme', sankeyWord)
    const fall = r.optional('fall', number(0, SANKEY_LIMITS.fall))
    const columns = sankeyColumns(r, joined(item.id), whole.sankeyColumns)
    leftOut('columns', item.id, columns.ofNoBar)
    const hand = sankeyHand(report, r, joined(item.id), whole.sankeyHands)
    leftOut('hand', item.id, hand.ofNoBar)
    records.set(item.id, {
      id: item.id,
      at,
      along,
      across,
      ...(unit === undefined ? {} : { unit }),
      ...(style === undefined ? {} : { style }),
      ...(theme === undefined ? {} : { theme }),
      ...(fall === undefined ? {} : { fall }),
      ...(columns.columns ? { columns: columns.columns } : {}),
      ...(hand.hand ? { hand: hand.hand } : {}),
    })
    r.finish()
  }
  const made = sankeysMadeTrue({ nodes, edges, ...(records.size > 0 ? { sankeys: Object.fromEntries(records) } : {}) }, share.room)
  for (const repair of made.repairs) {
    if (repair.repair === 'made anew') share.room--
    if (repair.repair === 'no bar') leftOut('columns', repair.sankey, repair.columns)
    else if (repair.repair === 'no bar by hand') leftOut('hand', repair.sankey, repair.entries)
    else saySankeyRepair(report, repair)
  }
  const stays = (sankey: ID): boolean => Object.hasOwn(made.sankeys ?? {}, sankey)
  for (const [sankey, columns] of ofNoBar.columns) if (stays(sankey)) saySankeyRepair(report, { repair: 'no bar', sankey, columns })
  for (const [sankey, entries] of ofNoBar.hand) if (stays(sankey)) saySankeyRepair(report, { repair: 'no bar by hand', sankey, entries })
  return { edges: made.edges, ...(made.sankeys ? { sankeys: made.sankeys } : {}) }
}

function buildViews(report: Report, r: Reader): SavedView[] {
  const views: SavedView[] = []
  for (const item of collect(report, r.need('views'), VIEWS).items) {
    const view = buildView(report, item.raw, item.id, views.length)
    if (view) views.push(view)
  }
  // A diagram opens with one view (model/startView.ts): of several that are marked, the first stays.
  const dropped = keepFirstStartView(views)
  if (dropped > 0) {
    report.add(`${dropped + 1} saved views${report.within} were marked as the start view; kept the first, ${quote(startViewOf(views)?.name ?? '')}.`)
  }
  return views
}

/**
 * Reads the diagrams that shapes explode into: each one a diagram in full, held to everything the main diagram
 * is held to. `found` lists them with their ids already settled.
 */
function buildDiagrams(report: Report, found: Collected, whole: Whole): Record<ID, SubDiagram> {
  const diagrams: Record<ID, SubDiagram> = {}
  for (const item of found.items) {
    report.within = ` in diagram ${quote(item.id)}`
    const r = new Reader(report, `Diagram ${quote(item.id)}`, 'a diagram inside a shape', item.raw)
    r.peek('id')
    const name = r.required('name', text(LIMITS.name, 'name'), 'Diagram')
    const background = r.optional('background', color)
    const drawing = buildDrawing(report, r, item.id, whole)
    const views = buildViews(report, r)
    const diagram: SubDiagram = { id: item.id, name, ...drawing, views }
    put(diagram, 'background', background)
    r.finish(diagram, FRAME_NAMES)
    diagrams[item.id] = diagram
  }
  report.within = ''
  return diagrams
}

/**
 * The shape inside that an end of a connector says (`EdgeEnd.inside`) can be asked only when every diagram is
 * read: the main diagram is read before the diagrams inside its shapes. It stays where the end's shape opens a
 * diagram that is there after its own repair and the id is a shape of that diagram, found as that diagram was
 * read (so it follows a shape that had to be given another id). Else it is left out, with one sentence that
 * names the connector and its diagram, and the connector stays. A shape that is there and takes no part in a
 * run is kept: that is for a run to say, not a repair.
 */
function settleInsides(report: Report, doc: Pick<ArchDocument, 'nodes' | 'edges' | 'diagrams'>, whole: Whole): void {
  const diagrams = doc.diagrams ?? {}
  const each: Array<[ID | null, Pick<ArchDocument, 'nodes' | 'edges'>]> = [[null, doc], ...Object.entries(diagrams)]
  for (const [diagramId, content] of each) {
    for (const edge of Object.values(content.edges)) {
      for (const key of ['source', 'target'] as const) {
        const end = edge[key]
        if (end.inside === undefined) continue
        const opens = content.nodes[end.nodeId]?.explodesTo
        const inner = opens !== undefined && Object.hasOwn(diagrams, opens) ? diagrams[opens] : undefined
        const found = inner ? whole.drawn.get(inner.id)?.node(end.inside) : undefined
        if (inner && found !== undefined && Object.hasOwn(inner.nodes, found)) {
          end.inside = found
          continue
        }
        const where = `Connector ${quote(edge.id)}${diagramId === null ? '' : ` in diagram ${quote(diagramId)}`}`
        const why = inner ? `names ${quote(end.inside)}, which is no shape of the diagram ${quote(inner.id)} inside shape ${quote(end.nodeId)}` : `names ${quote(end.inside)}, but shape ${quote(end.nodeId)} has no diagram inside`
        report.add(`${where}: "${key}.inside" ${why}; ignored.`)
        delete end.inside
        delete end.insideAt
      }
    }
  }
}

/**
 * Which diagram is open on the stage is not part of a file: a file holds the main diagram on top, and
 * `serializeDocument` writes nothing else. A file that says otherwise was made some other way, and what it claims
 * about where its contents belong is not taken on trust: the claim is dropped, and said to have been.
 */
function ignoreNavigation(report: Report, top: Reader): void {
  const stated: string[] = []
  if (top.peek('openDiagramId') !== undefined) stated.push('openDiagramId')
  const trail = top.peek('trail')
  // An empty trail says "at the main diagram", which is where a file is anyway.
  if (trail !== undefined && !(Array.isArray(trail) && trail.length === 0)) stated.push('trail')
  if (stated.length === 0) return
  report.add(
    `Ignored ${listOf(stated)}: a file always holds the main diagram on top, so its top-level layers and shapes ` +
      'were read as the main diagram.',
  )
}

/* ---------------------------------------------------------------- migration */

type Migration = (raw: Raw) => Raw

/**
 * Upgrades between format versions: the function under N turns a version-N document into version N + 1.
 * Empty while version 1 is the only format there has ever been. A step works on the raw file contents, before
 * validation, so it can rename and restructure freely and leave the checking to `parseDocument`.
 */
const MIGRATIONS: Readonly<Record<number, Migration>> = {}

/**
 * Brings the raw contents of an older file up to the current format version, one version at a time.
 * `steps` and `target` are parameters so the stepping can be tested before a second version exists.
 */
export function migrateDocument(
  raw: Record<string, unknown>,
  fromVersion: number,
  steps: Readonly<Record<number, Migration>> = MIGRATIONS,
  target: number = DOCUMENT_VERSION,
): Record<string, unknown> {
  let current = raw
  for (let version = fromVersion; version < target; version++) {
    const step = Object.hasOwn(steps, version) ? steps[version] : undefined
    if (!step) {
      throw new DocumentError(`This diagram uses format version ${version}, which ${NAME.display} can no longer upgrade.`, 'outdated')
    }
    current = step(current)
  }
  return current
}

function readVersion(report: Report, value: unknown): number {
  const outcome = value === undefined ? null : number(-WORLD, Number.MAX_VALUE)(value)
  const version = outcome?.ok ? Math.floor(outcome.value) : NaN
  if (version > DOCUMENT_VERSION) {
    throw new DocumentError(
      `This diagram was saved by a newer version of ${NAME.display} (format version ${version}; this one reads up to ` +
        `version ${DOCUMENT_VERSION}). Update ${NAME.display} to open it.`,
      'newer',
    )
  }
  if (!(version >= 1)) {
    report.add(
      value === undefined
        ? `The format version was missing; read as version ${DOCUMENT_VERSION}.`
        : `The format version was ${describe(value)}; read as version ${DOCUMENT_VERSION}.`,
    )
    return DOCUMENT_VERSION
  }
  if (typeof value !== 'number' || value !== version) {
    report.add(`The format version was ${describe(value)}; read as version ${version}.`)
  }
  return version
}

/* ------------------------------------------------------------------ parsing */

/** How far into text that is not JSON the marker of a diagram is looked for. */
const MARKER_WITHIN = 4096
const MARKER = new RegExp(`"format"\\s*:\\s*"${marksPattern('drawing')}"`)

/**
 * Whether text begins as a saved diagram does: an object that says a diagram's `"format"` near its top (the
 * serialiser writes it first). When such text is not JSON it is a diagram that was cut short or edited badly,
 * which is not the same news as "this is some other file".
 */
function beginsAsDiagram(body: string): boolean {
  const head = body.slice(0, MARKER_WITHIN)
  return head.trimStart().startsWith('{') && MARKER.test(head)
}

function fromText(source: string): unknown {
  if (source.length > LIMITS.text) throw new DocumentError(`This is too large to be ${NAME.withArticle} diagram.`, 'too-large')
  // Editors on Windows like to start a file with a byte-order mark, which JSON.parse refuses.
  const body = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source
  if (body.trim() === '') throw new DocumentError(`This is not ${NAME.withArticle} diagram: it is empty.`, 'empty')
  try {
    return JSON.parse(body)
  } catch (error) {
    const detail = error instanceof Error ? error.message.slice(0, 200) : 'it could not be read'
    throw new DocumentError(
      `This is not ${NAME.withArticle} diagram: it is not valid JSON (${detail}).`,
      beginsAsDiagram(body) ? 'damaged' : 'not-json',
    )
  }
}

function parse(input: unknown): ParsedDocument {
  const value = typeof input === 'string' ? fromText(input) : input
  if (!isRecord(value)) {
    throw new DocumentError(`This is not ${NAME.withArticle} diagram: expected a diagram object, found ${describe(value)}.`, 'not-a-diagram')
  }
  if (!isMark('drawing', own(value, 'format'))) {
    throw new DocumentError(
      `This is not ${NAME.withArticle} diagram: it does not carry a diagram's "format" marker.`,
      'not-a-diagram',
    )
  }
  const report = new Report()
  const raw = migrateDocument(value, readVersion(report, own(value, 'version')))

  const top = new Reader(report, 'Diagram', 'the diagram', raw)
  top.peek('format')
  top.peek('version')
  ignoreNavigation(report, top)

  const writtenId = top.need('id')
  let id = idText(writtenId)
  if (id === null || !isUsableId(id)) {
    if (writtenId !== undefined) top.warn(`the id ${describe(writtenId)} cannot be used; gave the diagram a new one.`)
    id = newId('d')
  }
  const name = top.required('name', text(LIMITS.name, 'name'), 'Untitled diagram')

  // The diagrams inside shapes are listed before anything is read: a shape anywhere may point at any of them,
  // and the size of the whole document has to be known before any of it is built.
  const diagramValue = top.peek('diagrams')
  const foundDiagrams = collect(report, diagramValue, DIAGRAMS)
  checkTotals(raw, foundDiagrams.items)
  // The explanations too, before any diagram is read: a shape or a connector of any of them may name one.
  const explanations = findExplanations(report, top.peek('explanations'))

  // The AI factory part, in two goes. The document's own kinds of work first: shapes and connectors name them.
  // Its scenarios last, when every diagram has been read: they point at shapes and connectors of any of them.
  const factoryValue = top.peek('factory')
  if (factoryValue !== undefined && !isRecord(factoryValue)) top.warn(`"factory" was ${describe(factoryValue)}, not an object; ignored.`)
  // Its totals are counted before any of it is read, as those of the diagrams were above.
  if (isRecord(factoryValue)) checkFactoryTotals(factoryValue)
  const factory = isRecord(factoryValue) ? new Reader(report, 'AI factory', 'the AI factory part of the diagram', factoryValue) : null
  const ownKinds = factory ? buildKinds(report, factory) : null
  const kinds: Resolve = (reference) => {
    const written = idText(reference)
    return ownKinds?.resolve(reference) ?? (written !== null && BUILT_IN_KINDS.has(written) ? written : undefined)
  }

  // One reader of artwork text for the whole document: the main diagram and the diagrams inside its shapes
  // share the allowance, and a picture used in several of them is read once.
  const files = readFiles(top.peek('files'), (note) => top.warn(note))
  const phases = readPhases(collect(report, top.peek('phases'), PHASES).items, (id, entry) => new Reader(report, `Phase ${quote(id)}`, 'a phase', entry))
  const decisions = readDecisions(top.peek('decisions'), (note) => top.warn(note))
  const cover = readCover(top.peek('cover'), (note) => top.warn(note))
  const factoryFolder = readFactoryFolder(top.peek('factoryFolder'), (note) => top.warn(note))
  const loops = sharedOut(report, raw, foundDiagrams.items, HOME_LOOPS, LIMITS.loopsInAll)
  const sankeys = sharedOut(report, raw, foundDiagrams.items, SANKEYS, SANKEY_LIMITS.sankeysOfDocument, sankeysNamedIn)
  const whole: Whole = { resolveDiagram: foundDiagrams.resolve, artworks: new ArtworkTexts(), files, kinds, explanations, drawn: new Map(), loops, sankeys, sankeyColumns: { room: LIMITS.nodes }, sankeyHands: { room: LIMITS.nodes }, saved: typeof input === 'string' }
  const drawing = buildDrawing(report, top, null, whole)
  const settings = buildSettings(report, top, files)
  const views = buildViews(report, top)
  top.finish()

  const doc: ArchDocument = { format: DOCUMENT_FORMAT, version: DOCUMENT_VERSION, id, name, ...drawing, settings, views }
  // Like every optional part, an empty collection stays as it was written. What was no collection at all is left out.
  if (Array.isArray(diagramValue) || isRecord(diagramValue)) doc.diagrams = buildDiagrams(report, foundDiagrams, whole)
  if (files !== undefined) doc.files = files
  if (decisions !== undefined) doc.decisions = decisions
  if (cover !== undefined) doc.cover = cover
  if (factoryFolder !== undefined) doc.factoryFolder = factoryFolder
  settleInsides(report, doc, whole)
  sayUngrouped(report, dropLooseWords(doc))
  const pointing: Pointing = { drawn: whole.drawn, diagram: foundDiagrams.resolve, kinds }
  if (factory && ownKinds) doc.factory = buildFactory(report, factory, ownKinds.kinds, pointing)
  cleanPhases(doc, phases, (note) => report.add(note), (where, entry) => buildChange(report, where, entry, pointing))
  settleDrawn(report, doc)
  const shown = withShownExplanations(report, doc, explanations.read)
  const read: ParsedDocument = { doc: shown, warnings: report.warnings, repairs: report.repairs, kept: [...report.kept].sort() }
  if (report.oldQuietKey) read.oldQuietKey = true
  if (report.bendsLeftOut.length > 0) {
    read.bendsLeftOut = report.bendsLeftOut
    if (report.bendsLeftOut.length <= BENDS_CLEARED_AT_MOST && report.repairs === report.bendsLeftOut.length) {
      const notLaid = saidAndNotLaid(value, shown, new Set(report.bendsLeftOut))
      if (notLaid > 0) read.notLaidAsSaid = notLaid
    }
  }
  return read
}

/** The marks of a file's form: a write lays those of today, whatever the file said. */
const FORM_MARKS: readonly string[] = ['format', 'version']

/** Where a walk of a file stands: at its top, at the connectors of its main diagram, in one of them whose bend was left out, or anywhere else. */
type FilePlace = 'file' | 'connectors' | 'bent' | 'else'

const entryOfWritten = (holder: unknown, key: string): unknown =>
  Array.isArray(holder) ? holder[Number(key)] : isRecord(holder) && Object.hasOwn(holder, key) ? holder[key] : undefined

/**
 * How many things `file` says that the file of `doc`, as `serializeDocument` writes it, would not say to the
 * letter; the bends of the connectors `bent` of the main diagram and the marks of the form apart. A thing is a
 * value that is no list and no record, or a list or a record where the written file holds none. What the written
 * file says more is not counted, and neither is the order of keys. Walked without recursion: a file may be as
 * deep as its length allows. A drawing too deep to be written out is one thing that a write would not say.
 */
function saidAndNotLaid(file: Raw, doc: ArchDocument, bent: ReadonlySet<ID>): number {
  let written: unknown
  try {
    written = JSON.parse(serializeDocument(doc, { compact: true }))
  } catch {
    return 1
  }
  let count = 0
  const open: Array<[said: unknown, laid: unknown, place: FilePlace]> = [[file, written, 'file']]
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    const [said, laid, place] = next
    const list = Array.isArray(said)
    if (!list && !isRecord(said)) {
      if (!Object.is(said, laid)) count++
    } else if (list ? !Array.isArray(laid) : !isRecord(laid)) {
      count++
    } else {
      for (const [key, value] of Object.entries(said)) {
        if ((place === 'file' && FORM_MARKS.includes(key)) || (place === 'bent' && key === 'bow')) continue
        const inside: FilePlace = place === 'file' && key === 'edges' ? 'connectors' : place === 'connectors' && bent.has(key) ? 'bent' : 'else'
        open.push([value, entryOfWritten(laid, key), inside])
      }
    }
  }
  return count
}

/**
 * The one sentence for the shapes whose word made no group and was taken off (`dropLooseWords`): how many, and
 * never a word of the file.
 */
function sayUngrouped(report: Report, shapes: number): void {
  if (shapes === 1) report.add('Ungrouped 1 shape: it was the only shape of its group on its layer.')
  else if (shapes > 1) report.add(`Ungrouped ${count(shapes)} shapes: each was the only shape of its group on its layer.`)
}

/**
 * Turns a parsed JSON value, or JSON text, into a document that is safe to use.
 *
 * @throws DocumentError when the input is not a Superglass document at all: not JSON, not an object, no
 *   diagram's `"format"` marker, a newer format version than this build understands, or absurdly large.
 */
export function parseDocument(input: unknown): ParsedDocument {
  try {
    return parse(input)
  } catch (error) {
    if (error instanceof DocumentError) throw error
    // Only reachable with input that never was JSON (a getter that throws, a revoked proxy). The promise to
    // callers stands regardless: a document, or a refusal they can show.
    const detail = error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200)
    throw new DocumentError(`This diagram could not be read (${detail}).`, 'unreadable')
  }
}

/* ----------------------------------------------------- a run as a file of its own */

/** The marker and the format version of a run written to a file of its own (`.superglass-run.json`). */
export const RUN_FORMAT = markWritten('run')
export const RUN_VERSION = 1

/**
 * Sanity limits of a run in a file of its own. A run is far longer than a diagram: the engine lets one grow to
 * 1,500,000 stretches of time and 400,000 pieces of work and calls (`ENGINE_LIMITS`), which `serializeRun` writes
 * as about 350 million characters, so a run file may be longer than a diagram's (`LIMITS.text`). Every run the
 * engine works out can then be saved and opened again; a longer text is refused before any of it is read.
 */
export const RUN_LIMITS = {
  /** Characters of JSON text. */
  text: 500 * 1024 * 1024,
} as const

/**
 * The limits of what a recorded run says of itself (`FactoryRun.recorded`). A record that holds more is refused,
 * as any record that is not as it was written: whoever writes one (the reader of trace files, src/factory/traces)
 * leaves out what is over a limit and counts it.
 */
export const RECORDED_LIMITS = {
  /** Names of the trace in its table. */
  names: 2_000,
  /** Pairs of shapes the trace went between with no connector to carry it. */
  pairs: 500,
  /** Characters in a name of the trace, and in the name of its file: one line. */
  name: 200,
  /** Characters in the reason a name has no shape: one line. */
  why: 400,
} as const

/** Why a run was refused: as a `DocumentErrorKind`, with `unsound` for a record that does not hold together. */
export type RunErrorKind = 'empty' | 'not-json' | 'not-a-run' | 'newer' | 'too-large' | 'unsound' | 'unreadable'

/** Thrown when the input cannot be opened as a run. The message is a sentence for the person opening the file. */
export class RunError extends Error {
  readonly kind: RunErrorKind

  constructor(message: string, kind: RunErrorKind) {
    super(message)
    this.name = 'RunError'
    this.kind = kind
  }
}

/** How a name of a trace came to its shape: the rule that placed it (src/factory/traces/place.ts). 'none': it has no shape. */
const RECORDED_HOW = ['you', 'kept', 'trace', 'name', 'service', 'aws', 'provider', 'kind', 'none'] as const

/** The number an item or a span goes by: a whole number from 0 up. */
const serial: Coerce<number> = (value) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? { ok: true, value: asWritten(value) }
    : { ok: false, note: `was ${describe(value)}, not a whole number from 0 up` }

/** The version of the rules a run was worked out under (`ENGINE_VERSION`): a whole number from 1 up. */
const engineVersion: Coerce<number> = (value) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not the version of the engine's rules (a whole number from 1 up)` }

/** How many, or which one: a whole number from 1 up (the pieces of work an item stands for, which visit a span is). */
const ordinal: Coerce<number> = (value) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= FACTORY_LIMITS.record
    ? { ok: true, value }
    : { ok: false, note: `was ${describe(value)}, not a whole number from 1 up` }

/**
 * A moment of a run, in seconds from its start: 0 to the longest a run may last (`FACTORY_LIMITS.seconds`, which
 * is the engine's own limit). What reads a record walks its time day by day, so a moment no run can reach is
 * not one a record may claim.
 */
const aMoment: Coerce<number> = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= FACTORY_LIMITS.seconds
    ? { ok: true, value: value === 0 ? 0 : value }
    : { ok: false, note: `was ${describe(value)}, not a time from 0 to ${FACTORY_LIMITS.seconds} seconds (a run lasts a year at most)` }

function readRunItem(s: Strict, raw: Raw, path: string): RunItem {
  const kinds: RunItem['kinds'] = []
  s.list(raw, 'kinds', path).forEach((entry, at) => {
    const pair: unknown[] = Array.isArray(entry) ? entry : []
    const from = aMoment(pair[0])
    const kind = anId(pair[1])
    if (pair.length !== 2 || !from.ok || !kind.ok) s.fail(`"${path}kinds.${at}" was ${describe(entry)}, not a time and a kind of work`)
    else kinds.push([from.value, kind.value])
  })
  const item: RunItem = {
    id: s.take(raw, 'id', path, serial, 0),
    case: s.take(raw, 'case', path, serial, 0),
    parent: s.orNull(raw, 'parent', path, serial),
    call: s.take(raw, 'call', path, flag, false),
    kinds,
    born: s.take(raw, 'born', path, aMoment, 0),
    ended: s.orNull(raw, 'ended', path, aMoment),
    fate: s.take(raw, 'fate', path, choice(FATES), 'open'),
    into: s.orNull(raw, 'into', path, serial),
    outcome: s.take(raw, 'outcome', path, recordedOutcome, ''),
    count: s.take(raw, 'count', path, ordinal, 1),
    cost: s.take(raw, 'cost', path, amount, 0),
    tokens: s.take(raw, 'tokens', path, amount, 0),
  }
  if (own(raw, 'label') !== undefined) item.label = s.wording(raw, 'label', path, shortLine, '')
  put(item, 'flawed', s.orNothing(raw, 'flawed', path, flag))
  return item
}

function readRunSpan(s: Strict, raw: Raw, path: string): RunSpan {
  const span: RunSpan = {
    id: s.take(raw, 'id', path, serial, 0),
    item: s.take(raw, 'item', path, serial, 0),
    case: s.take(raw, 'case', path, serial, 0),
    kind: s.take(raw, 'kind', path, choice(SPAN_KINDS), 'work'),
    at: s.take(raw, 'at', path, runPath, ''),
    start: s.take(raw, 'start', path, aMoment, 0),
    end: s.take(raw, 'end', path, aMoment, 0),
  }
  if (span.end < span.start) s.fail(`"${path}end" was ${span.end}, before its start (${span.start})`)
  put(span, 'back', s.orNothing(raw, 'back', path, flag))
  put(span, 'outcome', s.orNothing(raw, 'outcome', path, recordedOutcome))
  put(span, 'lap', s.orNothing(raw, 'lap', path, ordinal))
  put(span, 'reason', s.orNothing(raw, 'reason', path, choice(HOLD_REASONS)))
  put(span, 'by', s.orNothing(raw, 'by', path, choice(DOERS)))
  put(span, 'cost', s.orNothing(raw, 'cost', path, amount))
  put(span, 'tokens', s.orNothing(raw, 'tokens', path, amount))
  put(span, 'step', s.orNothing(raw, 'step', path, anId))
  put(span, 'via', s.orNothing(raw, 'via', path, runPath))
  return span
}

function readRunMark(s: Strict, raw: Raw, path: string): RunMark {
  const mark: RunMark = {
    time: s.take(raw, 'time', path, aMoment, 0),
    kind: s.take(raw, 'kind', path, choice(MARK_KINDS), 'problem'),
    say: s.wording(raw, 'say', path, words, ''),
  }
  put(mark, 'at', s.orNothing(raw, 'at', path, runPath))
  put(mark, 'item', s.orNothing(raw, 'item', path, serial))
  return mark
}

/** The entries of a list of a record, each an object: anything else is a flaw, and is left out. */
function recordsOf<T>(s: Strict, raw: Raw, key: string, read: (s: Strict, entry: Raw, path: string) => T): T[] {
  const out: T[] = []
  const list = s.list(raw, key, '')
  for (let at = 0; at < list.length; at++) {
    const entry: unknown = list[at]
    if (isRecord(entry)) out.push(read(s, entry, `${key}.${at}.`))
    else s.fail(`"${key}.${at}" was ${describe(entry)}, not an object`)
    // One flaw is enough to refuse the record: the rest of a long list is not worth reading.
    if (s.flaw !== null) break
  }
  return out
}

function unsound(why: string): RunError {
  return new RunError(`This run cannot be opened: ${why}. A record of a run is opened as it was written or not at all.`, 'unsound')
}

/**
 * Refuses a record whose parts do not agree with each other, each of them sound by itself: what reads a run
 * (playback, the timeline, the scorecard) finds its way by these rules and does not check them again.
 *
 * Items are in the order they came to be and spans in the order they began; nothing names an item that is not
 * there; no two spans go by one id; an item came from one that was there before it, ends no earlier than it was
 * born, says when it ended unless it is still open, and became part of another item exactly when it was merged,
 * never of itself, however many items lie between; nothing happens after the run ended; and the totals count
 * the pieces of work the items are.
 */
function holdsTogether(run: FactoryRun): void {
  const items = new Map<number, RunItem>()
  let last = -1
  for (const item of run.items) {
    if (item.id <= last) throw unsound(`its items are not in order of id (item ${item.id} comes after item ${last})`)
    last = item.id
    items.set(item.id, item)
  }
  const missing = (id: number | null | undefined): boolean => id !== null && id !== undefined && !items.has(id)
  const after = (what: string, time: number): RunError => unsound(`${what} at ${time}, after the run ended (${run.ended})`)
  const pieces = (n: number): string => `${count(n)} ${n === 1 ? 'piece' : 'pieces'} of work`
  let entered = 0
  for (const item of run.items) {
    const it = `its item ${item.id}`
    const named = missing(item.case) ? item.case : missing(item.parent) ? item.parent : missing(item.into) ? item.into : null
    if (named !== null) throw unsound(`${it} names item ${named}, which is not in it`)
    if (item.parent === null) entered++
    else if (item.parent >= item.id) throw unsound(`${it} says it came from item ${item.parent}, which was not there before it`)
    if (item.kinds.length === 0) throw unsound(`${it} does not say what kind of work it was`)
    for (let at = 0; at < item.kinds.length; at++) {
      const [from] = item.kinds[at]
      if (at > 0 && from < item.kinds[at - 1][0]) throw unsound(`${it} lists what it was out of order of time`)
      if (from > run.ended) throw after(`${it} became ${quote(item.kinds[at][1])}`, from)
    }
    if (item.born > run.ended) throw after(`${it} was born`, item.born)
    if (item.ended === null) {
      if (item.fate !== 'open') throw unsound(`${it} ended as ${quote(item.fate)} and does not say when`)
    } else {
      if (item.fate === 'open') throw unsound(`${it} is still open and says it ended at ${item.ended}`)
      if (item.ended < item.born) throw unsound(`${it} ended at ${item.ended}, before it was born (${item.born})`)
      if (item.ended > run.ended) throw after(`${it} ended`, item.ended)
    }
    if (item.into === item.id) throw unsound(`${it} became part of itself`)
    if (item.fate === 'merged' && item.into === null) throw unsound(`${it} was merged and does not say into which item`)
    if (item.fate !== 'merged' && item.into !== null) throw unsound(`${it} names item ${item.into} as what it became part of, and ended as ${quote(item.fate)}, not merged`)
  }
  // Nothing becomes part of itself by way of others: following "into" from any item comes to an end.
  const settled = new Set<number>()
  for (const item of run.items) {
    const walked = new Set<number>()
    let at: RunItem | undefined = item
    while (at && at.into !== null && !settled.has(at.id)) {
      if (walked.has(at.id)) throw unsound(`its item ${at.id} became part of itself, by way of the items it was merged into`)
      walked.add(at.id)
      at = items.get(at.into)
    }
    for (const id of walked) settled.add(id)
  }

  const spans = new Set<number>()
  let latest = 0
  for (const span of run.spans) {
    const named = missing(span.item) ? span.item : missing(span.case) ? span.case : null
    if (named !== null) throw unsound(`its span ${span.id} names item ${named}, which is not in it`)
    if (spans.has(span.id)) throw unsound(`two of its spans have the id ${span.id}`)
    spans.add(span.id)
    // Spans come in order of start: whatever reads the record finds a moment in it by that order.
    if (span.start < latest) throw unsound(`its spans are not in order of start (span ${span.id} starts at ${span.start}, before the one in front of it)`)
    latest = span.start
    if (span.end > run.ended) throw after(`its span ${span.id} ends`, span.end)
    const belongs = items.get(span.item)?.case
    if (span.case !== belongs) throw unsound(`its span ${span.id} says it is of the piece of work ${span.case}, and its item ${span.item} is of ${belongs}`)
  }
  for (const mark of run.marks) {
    if (missing(mark.item)) throw unsound(`one of its marks names item ${mark.item}, which is not in it`)
    if (mark.time > run.ended) throw after('one of its marks is', mark.time)
  }

  // The totals count the items: every piece of work that entered is one item that came from no other, and it
  // was done, failed, was dropped or is still open.
  const { started, done, failed, dropped, open } = run.totals
  if (started !== entered) {
    // The one way the engine itself makes such a record: a run it has not finished working out has no totals yet.
    const growing = started === 0 ? ' (a run that is still being worked out has no totals yet)' : ''
    throw unsound(`its totals say ${pieces(started)} started, and ${count(entered)} of its items entered${growing}`)
  }
  if (done + failed + dropped + open !== started) {
    throw unsound(`its totals do not add up: of ${pieces(started)}, ${count(done)} done, ${count(failed)} failed, ${count(dropped)} dropped and ${count(open)} open`)
  }
  // Flawed work that escaped is work that was done: there cannot be more of it.
  const { escaped } = run.totals
  if (escaped > done) throw unsound(`its totals say ${pieces(escaped)} escaped flawed, and only ${count(done)} ${done === 1 ? 'was' : 'were'} done`)
}

/**
 * What a shape or a connector was called: text, kept as one line of at most a label's length, which is what the
 * engine writes (a shape's label on one line). It is words, so it is cleaned and never refused for what it says;
 * what is not text at all is no name.
 */
const recordedLabel: Coerce<string> = (value) => {
  if (typeof value !== 'string') return { ok: false, note: `was ${describe(value)}, not text` }
  const read = text(LIMITS.label, 'line')(value)
  return read.ok ? { ok: true, value: read.value } : read
}

/**
 * What each shape and connector was called when the run was made, by its id in the run (`n12/n3`), so that a run
 * can be read on a drawing that has changed, and on the server.
 */
function namesIn(s: Strict, raw: Raw): Record<string, string> {
  const out: Record<string, string> = {}
  const written = s.object(raw, 'names', '')
  for (const id of Object.keys(written)) {
    if (!isRunPath(id)) s.fail(`"names" names ${quote(id)}, which is not the id of a shape or a connector of a run`)
    // JSON null is no name either: a record does not say "not there" of something it lists.
    else if (written[id] === null) s.fail(`"names.${id}" was empty, not text`)
    else out[id] = s.take(written, id, 'names.', recordedLabel, '')
  }
  return out
}

/** One line of a record, taken exactly as it stands: text of at most `max` characters that the cleaning of a line leaves as it is. It may be empty. */
function exactLine(max: number): Coerce<string> {
  const read = text(max, 'line')
  return (value) => {
    const outcome = typeof value === 'string' ? read(value) : null
    return outcome !== null && outcome.ok && outcome.note === undefined
      ? { ok: true, value: outcome.value }
      : { ok: false, note: `was ${describe(value)}, not one line of at most ${count(max)} characters` }
  }
}

/**
 * What a recorded run says of itself (`FactoryRun.recorded`), read as every part of a record is: each value
 * exactly as it stands, into fresh objects, or the record is refused. A list longer than `RECORDED_LIMITS` allows
 * is a flaw, and so is a count of placed spans above the count of spans: the sentences said of a recorded run
 * lean on both.
 */
function readRecorded(s: Strict, raw: Raw): RecordedFacts {
  const path = 'recorded.'
  const tokens = s.object(raw, 'tokens', path)
  const cut = s.object(raw, 'cut', path)
  const facts: RecordedFacts = {
    startedAt: s.orNull(raw, 'startedAt', path, moment),
    from: s.take(raw, 'from', path, choice(RECORDED_FROM), 'otlp'),
    file: s.take(raw, 'file', path, exactLine(RECORDED_LIMITS.name), ''),
    traces: s.take(raw, 'traces', path, serial, 0),
    spans: s.take(raw, 'spans', path, serial, 0),
    placed: s.take(raw, 'placed', path, serial, 0),
    shapes: s.take(raw, 'shapes', path, serial, 0),
    tokens: {
      in: s.take(tokens, 'in', `${path}tokens.`, amount, 0),
      out: s.take(tokens, 'out', `${path}tokens.`, amount, 0),
      other: s.take(tokens, 'other', `${path}tokens.`, amount, 0),
    },
    names: [],
    noConnector: [],
    unknown: [],
    cut: {
      spans: s.take(cut, 'spans', `${path}cut.`, serial, 0),
      names: s.take(cut, 'names', `${path}cut.`, serial, 0),
      deep: s.take(cut, 'deep', `${path}cut.`, serial, 0),
    },
  }
  // The one word a file says of itself: there, or not there. Any other value is not a word of the record.
  const madeUp = own(raw, 'madeUp')
  if (madeUp === true) facts.madeUp = true
  else if (madeUp !== undefined) s.fail(`"${path}madeUp" was ${describe(madeUp)}, not true`)
  if (facts.placed > facts.spans) s.fail(`"${path}placed" was ${facts.placed}, more than its spans (${facts.spans})`)

  const names = s.list(raw, 'names', path)
  if (names.length > RECORDED_LIMITS.names) s.fail(`"${path}names" lists ${count(names.length)} names, and a recorded run lists ${count(RECORDED_LIMITS.names)} at the most`)
  for (let at = 0; at < names.length && s.flaw === null; at++) {
    const entry: unknown = names[at]
    const here = `${path}names.${at}.`
    if (!isRecord(entry)) {
      s.fail(`"${path}names.${at}" was ${describe(entry)}, not an object`)
      break
    }
    const row: RecordedFacts['names'][number] = {
      what: s.take(entry, 'what', here, choice(RECORDED_WHAT), 'step'),
      name: s.take(entry, 'name', here, exactLine(RECORDED_LIMITS.name), ''),
      spans: s.take(entry, 'spans', here, serial, 0),
      shape: s.orNull(entry, 'shape', here, runPath),
      how: s.take(entry, 'how', here, choice(RECORDED_HOW), 'none'),
    }
    put(row, 'why', s.orNothing(entry, 'why', here, exactLine(RECORDED_LIMITS.why)))
    facts.names.push(row)
  }

  const pairs = s.list(raw, 'noConnector', path)
  if (pairs.length > RECORDED_LIMITS.pairs) s.fail(`"${path}noConnector" lists ${count(pairs.length)} pairs of shapes, and a recorded run lists ${count(RECORDED_LIMITS.pairs)} at the most`)
  for (let at = 0; at < pairs.length && s.flaw === null; at++) {
    const entry: unknown = pairs[at]
    const here = `${path}noConnector.${at}.`
    if (!isRecord(entry)) {
      s.fail(`"${path}noConnector.${at}" was ${describe(entry)}, not an object`)
      break
    }
    facts.noConnector.push({
      from: s.take(entry, 'from', here, runPath, ''),
      to: s.take(entry, 'to', here, runPath, ''),
      times: s.take(entry, 'times', here, ordinal, 1),
      as: s.take(entry, 'as', here, choice(RECORDED_AS), 'call'),
      drawn: s.take(entry, 'drawn', here, choice(RECORDED_DRAWN), 'none'),
    })
  }

  // What no span of the file says: each word once at the most.
  const unknown = s.list(raw, 'unknown', path)
  for (let at = 0; at < unknown.length && s.flaw === null; at++) {
    const word = choice(RECORDED_UNKNOWN)(unknown[at])
    if (!word.ok) s.fail(`"${path}unknown.${at}" ${word.note}`)
    else if (facts.unknown.includes(word.value)) s.fail(`"${path}unknown" says ${quote(word.value)} twice`)
    else facts.unknown.push(word.value)
  }
  return facts
}

function readRun(input: unknown): FactoryRun {
  const value = typeof input === 'string' ? runFromText(input) : input
  if (!isRecord(value)) throw new RunError(`This is not a run of ${NAME.withArticle} diagram: expected a run, found ${describe(value)}.`, 'not-a-run')
  const format = own(value, 'format')
  if (isMark('drawing', format)) {
    throw new RunError(`This is ${NAME.withArticle} diagram, not a run of one. Open it with File, Open.`, 'not-a-run')
  }
  if (!isMark('run', format)) {
    throw new RunError(`This is not a run of ${NAME.withArticle} diagram: it does not carry a run's "format" marker.`, 'not-a-run')
  }
  const version = own(value, 'version')
  if (typeof version === 'number' && version > RUN_VERSION) {
    throw new RunError(
      `This run was saved by a newer version of ${NAME.display} (format version ${version}; this one reads up to version ${RUN_VERSION}). Update ${NAME.display} to open it.`,
      'newer',
    )
  }
  if (version !== RUN_VERSION) throw unsound(`its format version was ${describe(version)}, not ${RUN_VERSION}`)

  const s = new Strict()
  // The scenario as it was run. It points at a drawing this file does not hold, so what it names only has to be
  // an id; everything else about it is held to what a document's scenario is, and nothing in it is repaired.
  const written = s.object(value, 'scenario', '')
  const report = new Report()
  const anyId: Resolve = (reference) => plainId(reference)
  const scenarioId = s.take(written, 'id', 'scenario.', anId, '')
  const to: Pointing = { drawn: null, diagram: anyId, kinds: anyId }
  const scenario = buildScenario(report, written, scenarioId, 0, to)
  const checks: FactoryRun['checks'] = recordsOf(s, value, 'checks', (strict, entry, path) => {
    const check = buildCheck(report, 'Expectation', strict.object(entry, 'check', path), to)
    if (typeof check === 'string') strict.fail(`"${path}check" cannot be used: ${check}`)
    return {
      check: typeof check === 'string' ? { measure: 'done', is: 'over', value: 0 } : check,
      value: strict.orNull(entry, 'value', path, amount),
      passed: strict.orNull(entry, 'passed', path, flag),
    }
  })
  if (report.repairs > report.unknown) {
    const first = report.warnings.find((warning) => !warning.startsWith('Ignored the unknown property')) ?? 'it needed repairs'
    s.fail(`its scenario is not as a scenario is written (${first.replace(/\.$/, '')})`)
  }

  // The rules a run was worked out under came with the first revision of the model (`FactoryRun.engine`): a file
  // that does not say them was written before it (docs/design/ai-factory-spec.md, 3.4).
  const old = own(value, 'engine') === undefined
  const run: FactoryRun = {
    format: RUN_FORMAT,
    version: RUN_VERSION,
    id: s.take(value, 'id', '', anId, ''),
    source: s.take(value, 'source', '', choice(RUN_SOURCES), 'simulated'),
    scenario,
    seed: s.take(value, 'seed', '', exactSeed, 0),
    asDrawn: s.take(value, 'asDrawn', '', flag, false),
    basis: s.take(value, 'basis', '', fingerprint, ''),
    // A run file written before the first revision says none of these three: it is read as worked out under the
    // first rules, of the whole load, with no names, and its totals as an old record's are (`readTotals`). So it
    // can be read and compared, and `engine: 1` says that it cannot be worked out again.
    engine: old ? 1 : s.take(value, 'engine', '', engineVersion, 1),
    part: old ? 'load' : s.take(value, 'part', '', choice(RUN_PARTS), 'load'),
    names: old ? {} : namesIn(s, value),
    ended: s.take(value, 'ended', '', aMoment, 0),
    stopped: s.take(value, 'stopped', '', choice(RUN_ENDINGS), 'finished'),
    items: recordsOf(s, value, 'items', readRunItem),
    spans: recordsOf(s, value, 'spans', readRunSpan),
    marks: recordsOf(s, value, 'marks', readRunMark),
    totals: readTotals(s, s.object(value, 'totals', ''), 'totals.', 'a run', old),
    stations: readStations(s, s.object(value, 'stations', ''), 'stations.', 'a run', old),
    checks,
  }
  // How much of the run is in the record. One of its two words is kept as it was written; anything else is left
  // out, and the record then reads as one written before the word existed does: 'full'.
  const detail = own(value, 'detail')
  if (detail === 'light' || detail === 'full') run.detail = detail
  // What a run that stopped as too big outgrew: one of its words is kept as it was written, on such a run alone;
  // anything else is left out, and the record then reads as one written before the word existed does.
  const outgrew = RUN_OUTGREW.find((word) => word === own(value, 'outgrew'))
  if (run.stopped === 'tooBig' && outgrew !== undefined) run.outgrew = outgrew
  // What a recorded run says of itself. A simulated run has no such part: one that carries the key is read without
  // it, as with any property the model does not define.
  const recorded = own(value, 'recorded')
  if (run.source === 'recorded' && recorded !== undefined) {
    if (isRecord(recorded)) run.recorded = readRecorded(s, recorded)
    else s.fail(`"recorded" was ${describe(recorded)}, not an object`)
  }
  if (!old) {
    put(run, 'whatIf', triedIn(s, value, 'a run'))
    // How many of the scenario's starts, the last ones, a person sent while watching (`FactoryRun.sent`).
    put(run, 'sent', s.orNothing(value, 'sent', '', serial))
  }
  if (s.flaw !== null) throw unsound(s.flaw.startsWith('its ') ? s.flaw : `its ${s.flaw}`)

  holdsTogether(run)
  return run
}

function runFromText(source: string): unknown {
  if (source.length > RUN_LIMITS.text) throw new RunError(`This is too large to be a run of ${NAME.withArticle} diagram.`, 'too-large')
  const body = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source
  if (body.trim() === '') throw new RunError(`This is not a run of ${NAME.withArticle} diagram: it is empty.`, 'empty')
  try {
    return JSON.parse(body)
  } catch (error) {
    const detail = error instanceof Error ? error.message.slice(0, 200) : 'it could not be read'
    throw new RunError(`This is not a run of ${NAME.withArticle} diagram: it is not valid JSON (${detail}).`, 'not-json')
  }
}

/**
 * Turns a parsed JSON value, or JSON text, into the record of a run (`FactoryRun`) that is safe to use: read one
 * known field at a time into fresh objects, as a document is. Unlike a document, a run is never repaired: it is
 * a record of what happened, so it is returned exactly as it was written or refused.
 *
 * @throws RunError when the input is not a run (`kind` says in which way), with a sentence that says why.
 */
export function parseRun(input: unknown): FactoryRun {
  try {
    return readRun(input)
  } catch (error) {
    if (error instanceof RunError) throw error
    const detail = error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200)
    throw new RunError(`This run could not be read (${detail}).`, 'unreadable')
  }
}

/* -------------------------------------------------------------- serialising */

/**
 * A key order for T. The compiler rejects a list that leaves out a key of T, so a field added to the model
 * cannot be forgotten by the serialiser (the error names the missing key).
 */
function keysOf<T>() {
  return <const K extends readonly (keyof T)[]>(
    keys: K & ([Exclude<keyof T, K[number]>] extends [never] ? unknown : { missing: Exclude<keyof T, K[number]> }),
  ): K => keys
}

/** A document as a file holds it: the main diagram on top, and nothing about which diagram is open on the stage. */
type SavedDocument = Omit<ArchDocument, 'openDiagramId' | 'trail'>

// Small, document-level things first, so they are in view when the file is opened in an editor; then the content
// of the main diagram; then the diagrams inside its shapes, each in the same order.
const DOCUMENT_KEYS = keysOf<SavedDocument>()(['format', 'version', 'id', 'name', 'settings', 'factory', 'explanations', 'decisions', 'cover', 'phases', 'layers', 'groundLayerId', 'views', 'nodes', 'edges', 'loops', 'sankeys', 'diagrams', 'files', 'factoryFolder'])
const DIAGRAM_KEYS = keysOf<SubDiagram>()(['id', 'name', 'background', 'layers', 'groundLayerId', 'views', 'nodes', 'edges', 'loops', 'sankeys'])
const SETTINGS_KEYS = keysOf<DocSettings>()(['background', 'layerSpacing', 'showLayerPlanes', 'showGrid', 'showShadows', 'gridSize', 'snapToGrid', 'gridColor', 'gridStyle', 'labelMode', 'shapeTheme', 'dimLevel', 'connectorFontSize', 'shapeFontSize', 'palette', 'paletteOver', 'bundles', 'layersApart', 'sim', 'backgroundPicture', 'backgroundPictureTile', 'backgroundDirection', 'backgroundFrom', 'backgroundTo'])
const SIM_SETTINGS_KEYS = keysOf<SimSettings>()(['speed', 'maxPackets', 'seed', 'showCounters'])
// The box of its sheet, in the order in which a build that does not know the four writes them back (by name), then
// the outline of the sheet, where a build that knows the box and not the outline writes it back, then that it
// stands beside the layer before it, where a build that knows the outline and not this writes it back, then the
// glowing edge of its sheet, where a build that knows of standing beside and not of this writes it back, then the
// colour that its sheet wears: last, where a build that knows the glowing edge and not this writes it back.
const LAYER_KEYS = keysOf<Layer>()(['id', 'name', 'visible', 'locked', 'color', 'solid', 'outlineOnly', ...SHEET_BOX_NAMES, 'sheetShape', 'beside', 'sheetGlow', 'sheetTint'])
const VIEW_KEYS = keysOf<SavedView>()(['id', 'name', 'pose', 'start', 'slowTurn'])
const POSE_KEYS = keysOf<CameraPose>()(['position', 'target', 'projection', 'zoom'])
const NODE_KEYS = keysOf<NodeItem>()(['id', 'layerId', 'groupId', 'kind', 'label', 'labelAs', 'pictures', 'position', 'lift', 'size', 'rotation', 'style', 'concept', 'was', 'sim', 'factory', 'imageSrc', 'file', 'art', 'artSvg', 'parts', 'locked', 'state', 'accountId', 'explodesTo', 'linkedDiagram', 'explainedBy', 'mark', 'startPoint', 'endPoint', 'phase', 'until', 'later'])
const VEC2_KEYS = keysOf<Vec2>()(['x', 'z'])
const SIZE_KEYS = keysOf<Size3>()(['width', 'depth', 'height'])
export const NODE_STYLE_KEYS = keysOf<NodeStyle>()(['fill', 'stroke', 'strokeWidth', 'dash', 'textColor', 'markColor', 'fontSize', 'bold', 'italic', 'opacity', 'font', 'iconMode', 'glow', 'fillDrawn', 'markColorDrawn', 'opacityDrawn', 'strokeDrawn', 'textColorDrawn', 'picture', 'pictureTile', 'fillDirection', 'fillFrom', 'fillTo', 'labelMode', 'radius', 'corner', 'frame', 'titleAs', 'prompt', 'inks', 'fillOpacity', 'labelOpacity', 'strokeOpacity'])
const NODE_SIM_KEYS = keysOf<NodeSim>()(['role', 'rate', 'delay', 'routing'])
const WORK_MARK_KEYS = keysOf<WorkMark>()(['color', 'glyph', 'form'])
const EDGE_KEYS = keysOf<EdgeItem>()(['id', 'source', 'target', 'routing', 'label', 'labelAlong', 'logic', 'means', 'style', 'headsSaid', 'flow', 'factory', 'waypoints', 'explainedBy', 'phase', 'until', 'value', 'sankey', 'back', 'bow'])
const SANKEY_KEYS = keysOf<Sankey>()(['id', 'at', 'along', 'across', 'unit', 'style', 'theme', 'fall', 'columns', 'hand'])
const SANKEY_HAND_KEYS = keysOf<SankeyHand>()(['x', 'z', 'height', 'followed'])
const HOME_LOOP_KEYS = keysOf<HomeLoop>()(['id', 'home', 'end', 'color', 'out', 'back', 'wide', 'outBends', 'backBends', 'outLabel', 'backLabel', 'hidden'])
const EDGE_END_KEYS = keysOf<EdgeEnd>()(['nodeId', 'side', 'offset', 'rise', 'inside', 'insideAt'])
const INSIDE_PLACE_KEYS = keysOf<InsidePlace>()(['side', 'offset'])
const EDGE_STYLE_KEYS = keysOf<EdgeStyle>()(['color', 'width', 'dash', 'arrowStart', 'arrowEnd', 'opacity', 'fontSize', 'textColor', 'textBackground', 'glow', 'colorDrawn', 'font', 'animate', 'textPlate'])
const EDGE_FLOW_KEYS = keysOf<EdgeFlow>()(['enabled', 'speed', 'weight', 'color', 'size'])

// The AI factory parts: the run properties of a shape and of a connector, and the document's scenarios, kinds of
// work, office hours and kept runs. Only the fields that were set are written, each list in the order below.
const NODE_FACTORY_KEYS = keysOf<NodeFactory>()(['role', 'by', 'workers', 'takes', 'varies', 'hours', 'holds', 'patience', 'gathers', 'joins', 'outcomes', 'sends', 'laps', 'makes', 'every', 'cost', 'costPerHour', 'tokens', 'fails', 'resumes', 'flaws', 'catches', 'budget', 'facts'])
const EDGE_FACTORY_KEYS = keysOf<EdgeFactory>()(['role', 'carries', 'on', 'only', 'share', 'times', 'parks'])
export const FACTORY_DOC_KEYS = keysOf<FactoryDoc>()(['office', 'kinds', 'scenarios', 'movies', 'kept', 'today'])
const TODAY_KEYS = keysOf<Today>()(['leadTime', 'perDay', 'costPerDone', 'peopleTime', 'personHour', 'workingDays', 'from', 'kept'])
const OFFICE_KEYS = keysOf<FactoryDoc['office']>()(['from', 'to', 'weekends'])
const WORK_KIND_KEYS = keysOf<WorkKind>()(['id', 'name', 'color', 'glyph'])
const SCENARIO_KEYS = keysOf<Scenario>()(['id', 'name', 'about', 'load', 'clock', 'starts', 'steps', 'changes', 'expects', 'whatIfs'])
const WHAT_IF_KEYS = keysOf<WhatIf>()(['id', 'name', 'about', 'play', 'by', 'changes'])
const CLOCK_KEYS = keysOf<ScenarioClock>()(['day', 'hour', 'lasts', 'seed'])
const NODE_REF_KEYS = keysOf<NodeRef>()(['node', 'diagram'])
const START_KEYS = keysOf<ScenarioStart>()(['at', 'when', 'count', 'kind', 'label'])
const STEP_KEYS = keysOf<ScenarioStep>()(['id', 'title', 'say', 'notes', 'at', 'hops', 'startsAgain', 'shows', 'looks', 'lights', 'shot'])
const HOP_KEYS = keysOf<StepHop>()(['edge', 'diagram', 'back', 'label'])
export const MOVIE_KEYS = keysOf<Movie>()(['id', 'name', 'plays', 'mode', 'angle', 'shape', 'opening', 'ending', 'captions', 'marks'])
export const PLAYS_STORY_KEYS = keysOf<PlaysStory>()(['story', 'steps'])
export const PLAYS_RUN_KEYS = keysOf<PlaysRun>()(['run', 'whatIf', 'luck', 'speed'])
const MOVIE_ANGLE_KEYS = keysOf<MovieAngle>()(['heading', 'tilt'])
const MARK_KEYS = keysOf<CameraMark>()(['id', 'at', 'view', 'way', 'seconds', 'then', 'orbit'])
const MARK_STEP_KEYS = keysOf<{ step: ID; part?: number }>()(['step', 'part'])
const MARK_FRAME_KEYS = keysOf<MarkFrame>()(['frame', 'viewpoint'])
const MARK_ORBIT_KEYS = keysOf<MarkOrbit>()(['about', 'degreesPerSecond'])
const CHANGE_KEYS = keysOf<ScenarioChange>()(['target', 'set', 'from', 'until', 'say'])
const PHASE_KEYS = keysOf<Phase>()(['id', 'name', 'about', 'changes'])
/** What a change may name: one shape, one connector, or every shape of a concept. */
type ChangeTarget = Partial<NodeRef & EdgeRef & { concept: string }>
const CHANGE_TARGET_KEYS = keysOf<ChangeTarget>()(['node', 'edge', 'concept', 'diagram'])
const CHECK_KEYS = keysOf<ScenarioCheck>()(['measure', 'at', 'is', 'value', 'say'])
const RUN_SUMMARY_KEYS = keysOf<RunSummary & Sent>()(['id', 'name', 'version', 'scenarioId', 'scenarioName', 'part', 'whatIf', 'sent', 'keptAt', 'seed', 'asDrawn', 'basis', 'totals', 'stations', 'checks', 'outgrew'])
const KEPT_CHECK_KEYS = keysOf<RunSummary['checks'][number]>()(['say', 'value', 'passed'])
/** The what-if a kept run or a run was made with. */
const TRIED_KEYS = keysOf<NonNullable<RunSummary['whatIf']>>()(['id', 'name'])
const TOTALS_KEYS = keysOf<RunTotals>()(['started', 'done', 'failed', 'dropped', 'open', 'escaped', 'leadTime', 'time', 'cost', 'tokens', 'costPerDone', 'peopleTime', 'touches', 'laps', 'bottleneck'])
const LEAD_TIME_KEYS = keysOf<NonNullable<RunTotals['leadTime']>>()(['typical', 'slow'])
const TIME_SPENT_KEYS = keysOf<TimeSplit>()(['working', 'withPeople', 'forPeople', 'closed', 'inLine', 'forMachines', 'held'])
/** Where the time went as a record of before `TimeSplit` has it: read (`readTotals`), never written. */
const OLD_TIME_KEYS: readonly string[] = ['working', 'inLine', 'onPeople', 'onMachines']
const STATION_TOTALS_KEYS = keysOf<StationTotals>()(['arrived', 'finished', 'outcomes', 'waited', 'waitedClosed', 'held', 'longestWait', 'longestLine', 'worked', 'busy', 'cost', 'tokens', 'caught'])
// A run in a file of its own: what it was first, then what it came to, then how it went.
const RUN_KEYS = keysOf<FactoryRun>()(['format', 'version', 'id', 'source', 'engine', 'part', 'whatIf', 'sent', 'seed', 'asDrawn', 'basis', 'ended', 'stopped', 'outgrew', 'detail', 'scenario', 'totals', 'stations', 'checks', 'recorded', 'marks', 'names', 'items', 'spans'])
const RECORDED_KEYS = keysOf<RecordedFacts>()(['startedAt', 'from', 'file', 'madeUp', 'traces', 'spans', 'placed', 'shapes', 'tokens', 'unknown', 'cut', 'names', 'noConnector'])
const RECORDED_TOKENS_KEYS = keysOf<RecordedFacts['tokens']>()(['in', 'out', 'other'])
const RECORDED_CUT_KEYS = keysOf<RecordedFacts['cut']>()(['spans', 'names', 'deep'])
const RECORDED_NAME_KEYS = keysOf<RecordedFacts['names'][number]>()(['what', 'name', 'spans', 'shape', 'how', 'why'])
const NO_CONNECTOR_KEYS = keysOf<RecordedFacts['noConnector'][number]>()(['from', 'to', 'times', 'as', 'drawn'])
const RUN_CHECK_KEYS = keysOf<FactoryRun['checks'][number]>()(['check', 'value', 'passed'])
const RUN_ITEM_KEYS = keysOf<RunItem>()(['id', 'case', 'parent', 'call', 'kinds', 'born', 'ended', 'fate', 'into', 'outcome', 'count', 'label', 'flawed', 'cost', 'tokens'])
const RUN_SPAN_KEYS = keysOf<RunSpan>()(['id', 'item', 'case', 'kind', 'at', 'start', 'end', 'back', 'outcome', 'lap', 'reason', 'by', 'cost', 'tokens', 'step', 'via'])
const RUN_MARK_KEYS = keysOf<RunMark>()(['time', 'kind', 'at', 'item', 'say'])
// What a record had before the first revision of the model (a kept run with no `version`, a run file with no
// `engine`): everything it has now but what that revision added, and what came after it (`sent`). Read
// (`summaryOf`, `readRun`), never written.
const OLD_SUMMARY_KEYS: readonly string[] = RUN_SUMMARY_KEYS.filter((key) => key !== 'version' && key !== 'part' && key !== 'whatIf' && key !== 'sent')
const OLD_TOTALS_KEYS: readonly string[] = TOTALS_KEYS.filter((key) => key !== 'escaped')
const OLD_STATION_TOTALS_KEYS: readonly string[] = STATION_TOTALS_KEYS.filter((key) => key !== 'waitedClosed' && key !== 'held' && key !== 'caught')

/**
 * A copy of `source` holding the listed keys in the listed order (keys that are undefined are left out).
 * Anything that is not an object is returned as it is: saving must never fail because some other part of the app
 * left the document in a bad state. The file then holds what was there, and `parseDocument` repairs it on the way
 * back in.
 */
function ordered<T>(source: T, keys: readonly (keyof NonNullable<T>)[]): T {
  if (typeof source !== 'object' || source === null) return source
  const out = {} as NonNullable<T>
  for (const key of keys) {
    const value = (source as NonNullable<T>)[key]
    if (value !== undefined) out[key] = value
  }
  return out
}

/**
 * `ordered`, for an object that keeps properties this build does not know (see `keptAsWritten`): after the listed
 * keys come those that are kept, by name, so that one document gives one text whatever order its properties were
 * set in, and no more of them than a file keeps. Whatever else is on the object is not written, nor a property
 * under a name of `never`.
 */
function orderedKeeping<T>(source: T, keys: readonly (keyof NonNullable<T>)[], never?: readonly string[]): T {
  const out = ordered(source, keys)
  if (typeof source !== 'object' || source === null) return out
  const known: readonly PropertyKey[] = keys
  let kept: [name: string, value: unknown][] | undefined
  // Walked in place, with no list made: nearly every object holds the listed keys and nothing else.
  for (const name in source) {
    if (known.includes(name) || !Object.hasOwn(source, name)) continue
    const value = keptAsWritten(name, (source as Raw)[name], never)
    if (value !== undefined) (kept ??= []).push([name, value])
  }
  if (kept === undefined) return out
  kept.sort(([a], [b]) => (a < b ? -1 : 1))
  return Object.assign(out as object, Object.fromEntries(kept.slice(0, LIMITS.keptProperties))) as T
}

/** The words of a shape's style that are of the shape and of no look: the two of a picture, how its own name is shown, the prompt that its label keeps and the inks of that label. */
const STAYS_WITH_SHAPE: readonly (keyof NodeStyle)[] = [PICTURE_WORDS.shape.picture, PICTURE_WORDS.shape.tile, 'labelMode', 'prompt', 'inks']

/** What of a shape's style travels with a look: every property that this build knows but those. */
const NODE_LOOK_KEYS = NODE_STYLE_KEYS.filter((name) => !STAYS_WITH_SHAPE.includes(name))

/**
 * The look of a shape as another shape takes it (a copied style, a new shape made like its source): every
 * property of `from` that this build knows, and no other. A property that is kept without being known stays on
 * the object that the file gave it to: none travels with a look, and those of `own`, the style that the look
 * is laid over, stay. So do the two words of a picture: the id names a file of one drawing's table, so the
 * colour travels and the shape that takes the look keeps the picture it wears, or none. And so does the word
 * for its own name (`labelMode`): how a name is shown is said of one shape, not of a look. And so does its
 * `prompt`: the label that keeps the sign is of that shape, and a look brings no label. Nor does a look bring
 * `inks`: they colour the words of that label.
 */
export function knownNodeStyle(from: NodeStyle, own?: NodeStyle): NodeStyle {
  return knownLook(from, own, NODE_LOOK_KEYS)
}

/** `knownNodeStyle`, for the style of a connector. */
export function knownEdgeStyle(from: EdgeStyle, own?: EdgeStyle): EdgeStyle {
  return knownLook(from, own, EDGE_STYLE_KEYS)
}

function knownLook<T extends object>(from: T, own: T | undefined, keys: readonly (keyof T)[]): T {
  const known: readonly PropertyKey[] = keys
  return Object.assign(ordered(from, keys), Object.fromEntries(Object.entries(own ?? {}).filter(([name]) => !known.includes(name))))
}

function each<T>(list: T[], order: (item: T) => T): T[] {
  return Array.isArray(list) ? list.map(order) : list
}

function eachValue<T>(record: Record<ID, T>, order: (item: T) => T): Record<ID, T> {
  if (typeof record !== 'object' || record === null) return record
  const out: Record<ID, T> = {}
  for (const key of Object.keys(record)) out[key] = order(record[key])
  return out
}

function orderedNode(node: NodeItem): NodeItem {
  const out = ordered(node, NODE_KEYS)
  if (typeof out !== 'object' || out === null) return out
  // Only a sticky note says how its label reads: a note that became another shape, as a change of shape can leave one, writes no word.
  if (!readsAsMarkdown(out)) delete out.labelAs
  // And only a note that says so has pictures that its lines name: any other shape writes no list, and nobody writes a list of nothing.
  if (!readsAsMarkdown(out) || out.pictures?.length === 0) delete out.pictures
  out.position = ordered(out.position, VEC2_KEYS)
  out.size = ordered(out.size, SIZE_KEYS)
  out.style = orderedKeeping(out.style, NODE_STYLE_KEYS)
  if (out.sim !== undefined) out.sim = ordered(out.sim, NODE_SIM_KEYS)
  if (out.factory !== undefined) out.factory = ordered(out.factory, NODE_FACTORY_KEYS)
  if (out.mark !== undefined) out.mark = ordered(out.mark, WORK_MARK_KEYS)
  if (out.later !== undefined) {
    const later = writtenLater(out.later)
    if (later) out.later = later
    else delete out.later
  }
  return out
}

/**
 * What a shape says of later phases as a file holds it: as many entries as a file keeps, each as `laterWritten`
 * writes it. No list and an empty one are not written.
 */
function writtenLater(later: unknown): LaterShape[] | undefined {
  if (!Array.isArray(later)) return undefined
  const written = later.slice(0, LIMITS.phases).flatMap((entry) => laterWritten(entry) ?? [])
  return written.length > 0 ? written : undefined
}

/**
 * The looks of a step as a file holds them: as many as a file keeps, each as `lookWritten` writes it. No list
 * and an empty one are not written.
 */
function writtenLooks(looks: unknown): StepLook[] | undefined {
  if (!Array.isArray(looks)) return undefined
  const written = looks.slice(0, FACTORY_LIMITS.looks).flatMap((look) => lookWritten(look) ?? [])
  return written.length > 0 ? written : undefined
}

/**
 * The lights of a step as a file holds them: as many as a file keeps, each by the keys of the one shape or the
 * one connector that it names, in one order, each only as a value that a file can hold, and by nothing else that
 * is held there. An entry that names neither or both, no list and an empty one are not written.
 */
function writtenLights(lights: unknown): StepLight[] | undefined {
  if (!Array.isArray(lights)) return undefined
  const written = lights.slice(0, FACTORY_LIMITS.lights).flatMap((light: unknown): StepLight[] => {
    if (!isRecord(light)) return []
    const [node, edge, diagram] = [own(light, 'node'), own(light, 'edge'), own(light, 'diagram')]
    if ((node === undefined) === (edge === undefined) || (diagram !== undefined && typeof diagram !== 'string')) return []
    const inDiagram = diagram === undefined ? {} : { diagram }
    if (typeof node === 'string') return [{ node, ...inDiagram }]
    return typeof edge === 'string' ? [{ edge, ...inDiagram }] : []
  })
  return written.length > 0 ? written : undefined
}

function orderedEnd(end: EdgeEnd): EdgeEnd {
  const out = ordered(end, EDGE_END_KEYS)
  if (typeof out !== 'object' || out === null) return out
  if (out.insideAt !== undefined) out.insideAt = ordered(out.insideAt, INSIDE_PLACE_KEYS)
  return out
}

function orderedEdge(edge: EdgeItem): EdgeItem {
  const out = orderedKeeping(edge, EDGE_KEYS)
  if (typeof out !== 'object' || out === null) return out
  out.source = orderedEnd(out.source)
  out.target = orderedEnd(out.target)
  out.style = orderedKeeping(out.style, EDGE_STYLE_KEYS)
  if (out.flow !== undefined) out.flow = ordered(out.flow, EDGE_FLOW_KEYS)
  if (out.factory !== undefined) out.factory = ordered(out.factory, EDGE_FACTORY_KEYS)
  if (out.waypoints !== undefined) out.waypoints = each(out.waypoints, (point) => ordered(point, VEC2_KEYS))
  // Only a loop says a logic: a connector that came to join two shapes, as a merge can leave one, writes none.
  if (out.logic !== undefined && !isLoop(out)) delete out.logic
  // Only what the reader takes is written: an amount within its bound, that a band goes back by true alone, and
  // a bend within its bound on a connector that names a Sankey.
  if (out.value !== undefined && !isAmount(out.value)) delete out.value
  if (out.back !== undefined && out.back !== true) delete out.back
  if (out.bow !== undefined && !(isBandBow(out.bow) && out.sankey !== undefined)) delete out.bow
  return out
}

function orderedView(view: SavedView): SavedView {
  const out = orderedKeeping(view, VIEW_KEYS)
  if (typeof out !== 'object' || out === null) return out
  out.pose = ordered(out.pose, POSE_KEYS)
  // Only what the reader takes is written: a slow turn by true alone, on the view that carries the mark.
  if (out.slowTurn !== undefined && !(out.slowTurn === true && out.start === true)) delete out.slowTurn
  return out
}

/**
 * Lays the mark of `SIDES_KEY` on every connector of a diagram that needs it, in place (`out` holds copies that
 * `ordered` has just made): after the keys this build knows and before those it only keeps.
 */
function saySidesOfStage(out: DiagramContent): void {
  if (!isRecord(out.nodes) || !isRecord(out.edges)) return
  const known: readonly string[] = EDGE_KEYS
  for (const [id, edge] of Object.entries(out.edges)) {
    if (!isRecord(edge)) continue
    const needs = carriesSidesMark(out.nodes, edge)
    // A connector in memory holds no mark; one that was laid on it past the types is not written as a kept property.
    if (!needs && !Object.hasOwn(edge, SIDES_KEY)) continue
    const names = Object.keys(edge).filter((name) => name !== SIDES_KEY)
    const said: Raw = {}
    for (const name of names.filter((one) => known.includes(one))) said[name] = edge[name]
    if (needs) said[SIDES_KEY] = SIDES_OF_STAGE
    for (const name of names.filter((one) => !known.includes(one))) said[name] = edge[name]
    ;(out.edges as Raw)[id] = said
  }
}

/** Puts the content of a diagram in order, in place: `out` is a copy that `ordered` has just made. */
function orderContent(out: DiagramContent): void {
  out.layers = each(out.layers, (layer) => orderedKeeping(layer, LAYER_KEYS))
  out.views = each(out.views, orderedView)
  out.nodes = eachValue(out.nodes, orderedNode)
  out.edges = eachValue(out.edges, orderedEdge)
  saySidesOfStage(out)
  // Written only where a loop exists, and only the loops whose two shapes are there, each with only the shapes it
  // may pass: a drawing without loops is the file it always was, and nothing is handed to the reader to remove.
  const loops = isRecord(out.nodes) && isRecord(out.loops) ? homeLoopsOf(out) : []
  if (loops.length > 0) out.loops = Object.fromEntries(loops.map((loop) => [loop.id, orderedKeeping(withPointsOfTheRule(loop), HOME_LOOP_KEYS)]))
  else delete out.loops
  // And a Sankey only where one has a band: a record without one is what the reader removes.
  const read = readSankeys(out)
  const sankeys = read.sankeys.filter((sankey) => read.bandsOf(sankey.id).length > 0)
  if (sankeys.length > 0) out.sankeys = Object.fromEntries(sankeys.map((sankey) => [sankey.id, orderedSankey(sankey)]))
  else delete out.sankeys
}

/** A Sankey as a file says it: its keys, those of its corner and those of each bar by hand in one order. */
function orderedSankey(sankey: Sankey): Sankey {
  const hand = sankey.hand && Object.fromEntries(Object.entries(sankey.hand).map(([bar, one]) => [bar, ordered(one, SANKEY_HAND_KEYS)]))
  return { ...ordered(sankey, SANKEY_KEYS), at: ordered(sankey.at, VEC2_KEYS), ...(hand && { hand }) }
}

/** A loop as a file says it: on each side the points that the one rule of the points keeps, and no key for a side of which none stands. */
function withPointsOfTheRule(loop: HomeLoop): HomeLoop {
  const { outBends: _out, backBends: _back, ...rest } = loop
  const sides = HOME_LOOP_TRIPS.map((trip) => [homeLoopBendsKey(trip), homeLoopBends(loop, trip)] as const).filter(([, points]) => points.length > 0)
  return { ...rest, ...Object.fromEntries(sides) }
}

function orderedDiagram(diagram: SubDiagram): SubDiagram {
  const out = orderedKeeping(diagram, DIAGRAM_KEYS, FRAME_NAMES)
  if (typeof out === 'object' && out !== null) orderContent(out)
  return out
}

/** Whether `ordered` gave back something whose parts can be put in order too: saving never fails on what is damaged. */
function isObject<T>(value: T): value is T & object {
  return typeof value === 'object' && value !== null
}

function orderedCheck(check: ScenarioCheck): ScenarioCheck {
  const out = ordered(check, CHECK_KEYS)
  if (isObject(out) && out.at !== undefined) out.at = ordered(out.at, NODE_REF_KEYS)
  return out
}

function orderedChange(change: ScenarioChange): ScenarioChange {
  const out = ordered(change, CHANGE_KEYS)
  if (!isObject(out)) return out
  const target: ChangeTarget = out.target
  out.target = ordered(target, CHANGE_TARGET_KEYS) as ScenarioChange['target']
  // What is different is fields of a connector when the change names one, of a shape otherwise.
  if (isObject(target) && target.edge !== undefined) out.set = ordered(out.set as Partial<EdgeFactory>, EDGE_FACTORY_KEYS)
  else out.set = ordered(out.set as Partial<NodeFactory>, NODE_FACTORY_KEYS)
  return out
}

function orderedStep(step: ScenarioStep): ScenarioStep {
  const out = ordered(step, STEP_KEYS)
  if (!isObject(out)) return out
  if (out.at !== undefined) out.at = ordered(out.at, NODE_REF_KEYS)
  out.hops = each(out.hops, (hop) => ordered(hop, HOP_KEYS))
  if (out.shows !== undefined) out.shows = each(out.shows, (ref) => ordered(ref, NODE_REF_KEYS))
  if (out.looks !== undefined) {
    const looks = writtenLooks(out.looks)
    if (looks) out.looks = looks
    else delete out.looks
  }
  if (out.lights !== undefined) {
    const lights = writtenLights(out.lights)
    if (lights) out.lights = lights
    else delete out.lights
  }
  if (isObject(out.shot)) out.shot = ordered(out.shot, POSE_KEYS)
  return out
}

function orderedScenario(scenario: Scenario): Scenario {
  const out = ordered(scenario, SCENARIO_KEYS)
  if (!isObject(out)) return out
  out.clock = ordered(out.clock, CLOCK_KEYS)
  out.starts = each(out.starts, (start) => {
    const copy = ordered(start, START_KEYS)
    if (isObject(copy)) copy.at = ordered(copy.at, NODE_REF_KEYS)
    return copy
  })
  out.steps = each(out.steps, orderedStep)
  out.changes = each(out.changes, orderedChange)
  out.expects = each(out.expects, orderedCheck)
  if (out.whatIfs !== undefined) {
    out.whatIfs = each(out.whatIfs, (whatIf) => {
      const copy = ordered(whatIf, WHAT_IF_KEYS)
      if (isObject(copy)) copy.changes = each(copy.changes, orderedChange)
      return copy
    })
  }
  return out
}

function orderedTotals(totals: RunTotals): RunTotals {
  const out = ordered(totals, TOTALS_KEYS)
  if (!isObject(out)) return out
  out.leadTime = ordered(out.leadTime, LEAD_TIME_KEYS)
  out.time = ordered(out.time, TIME_SPENT_KEYS)
  return out
}

function orderedStations(stations: Record<string, StationTotals>): Record<string, StationTotals> {
  return eachValue(stations, (row) => ordered(row, STATION_TOTALS_KEYS))
}

function orderedRecorded(facts: RecordedFacts): RecordedFacts {
  const out = ordered(facts, RECORDED_KEYS)
  if (!isObject(out)) return out
  out.tokens = ordered(out.tokens, RECORDED_TOKENS_KEYS)
  out.cut = ordered(out.cut, RECORDED_CUT_KEYS)
  out.names = each(out.names, (row) => ordered(row, RECORDED_NAME_KEYS))
  out.noConnector = each(out.noConnector, (pair) => ordered(pair, NO_CONNECTOR_KEYS))
  return out
}

function orderedKeptRun(run: RunSummary): RunSummary {
  const out = ordered<RunSummary & Sent>(run, RUN_SUMMARY_KEYS)
  if (!isObject(out)) return out
  out.totals = orderedTotals(out.totals)
  out.stations = orderedStations(out.stations)
  out.checks = each(out.checks, (check) => ordered(check, KEPT_CHECK_KEYS))
  if (out.whatIf !== undefined) out.whatIf = ordered(out.whatIf, TRIED_KEYS)
  return out
}

function orderedMark(mark: CameraMark): CameraMark {
  const out = ordered(mark, MARK_KEYS)
  if (!isObject(out)) return out
  if (isObject(out.at) && 'step' in out.at) out.at = ordered(out.at, MARK_STEP_KEYS)
  if (isObject(out.view)) out.view = 'frame' in out.view ? ordered(out.view, MARK_FRAME_KEYS) : ordered(out.view, POSE_KEYS)
  if (isObject(out.orbit)) {
    out.orbit = ordered(out.orbit, MARK_ORBIT_KEYS)
    if (out.orbit.about !== undefined) out.orbit.about = ordered(out.orbit.about, NODE_REF_KEYS)
  }
  return out
}

function orderedMovie(movie: Movie): Movie {
  const out = ordered(movie, MOVIE_KEYS)
  if (!isObject(out)) return out
  if (isObject(out.plays)) out.plays = 'story' in out.plays ? ordered(out.plays, PLAYS_STORY_KEYS) : ordered(out.plays, PLAYS_RUN_KEYS)
  if (out.angle !== undefined) out.angle = ordered(out.angle, MOVIE_ANGLE_KEYS)
  out.marks = each(out.marks, orderedMark)
  return out
}

function orderedFactory(factory: FactoryDoc): FactoryDoc {
  const out = ordered(factory, FACTORY_DOC_KEYS)
  if (!isObject(out)) return out
  out.office = ordered(out.office, OFFICE_KEYS)
  out.kinds = each(out.kinds, (kind) => ordered(kind, WORK_KIND_KEYS))
  out.scenarios = each(out.scenarios, orderedScenario)
  if (out.movies !== undefined) out.movies = each(out.movies, orderedMovie)
  out.kept = each(out.kept, orderedKeptRun)
  if (out.today !== undefined) out.today = ordered(out.today, TODAY_KEYS)
  return out
}

function orderedPhase(phase: Phase): Phase {
  const out = ordered(phase, PHASE_KEYS)
  if (isObject(out) && out.changes !== undefined) out.changes = each(out.changes, orderedChange)
  return out
}

function orderedDocument(doc: SavedDocument): SavedDocument {
  const out = ordered(doc, DOCUMENT_KEYS)
  out.settings = orderedKeeping(out.settings, SETTINGS_KEYS)
  if (typeof out.settings === 'object' && out.settings !== null) out.settings.sim = ordered(out.settings.sim, SIM_SETTINGS_KEYS)
  if (out.factory !== undefined) out.factory = orderedFactory(out.factory)
  if (out.explanations !== undefined) out.explanations = eachValue(out.explanations, orderedExplanation)
  if (out.phases !== undefined) out.phases = each(out.phases, orderedPhase)
  orderContent(out)
  // In the order they were made, as shapes and connectors are: a new diagram is a new entry at the end of the file.
  if (out.diagrams !== undefined) out.diagrams = eachValue(out.diagrams, orderedDiagram)
  return out
}

/**
 * The document with its main diagram on top, which is the only form a file has. While the diagram inside a shape
 * is open on the stage, the document in memory is arranged around that one (see `ArchDocument`).
 */
function mainDiagramOnTop(doc: ArchDocument): ArchDocument {
  try {
    return flattenToRoot(doc)
  } catch {
    // The way back to the main diagram is damaged. As with any other damage, what is there gets written.
    return doc
  }
}

/** An object or list this small, holding only plain values, is written on one line: `{ "x": 120, "z": 40 }`. */
const INLINE_ENTRIES = 5

/**
 * JSON laid out for people: two-space indentation, with small leaf objects (a position, a size, a connector end,
 * a layer) on a single line. A diagram then reads like a table of shapes, and moving a shape changes one line of
 * the file, which matters to anyone who keeps diagrams under version control.
 *
 * Whether something goes on one line depends only on its structure, never on how long its values are, so editing
 * a value cannot reflow the lines around it.
 */
function layOut(value: unknown, indent: string): string {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value) ?? 'null'
  const isList = Array.isArray(value)
  const entries: Array<[key: string | null, item: unknown]> = isList
    ? Array.from(value as unknown[], (item) => [null, item])
    : Object.entries(value).filter(([, item]) => item !== undefined)
  if (entries.length === 0) return isList ? '[]' : '{}'

  const inline = entries.length <= INLINE_ENTRIES && entries.every(([, item]) => typeof item !== 'object' || item === null)
  const inner = inline ? '' : `${indent}  `
  const parts = entries.map(([key, item]) => (key === null ? '' : `${JSON.stringify(key)}: `) + layOut(item, inner))
  if (inline) return isList ? `[${parts.join(', ')}]` : `{ ${parts.join(', ')} }`
  return `${isList ? '[' : '{'}\n${inner}${parts.join(`,\n${inner}`)}\n${indent}${isList ? ']' : '}'}`
}

export interface SerializeOptions {
  /** One line, no whitespace: for storage where size matters more than reading it. */
  compact?: boolean
}

/**
 * The document as JSON text with a fixed key order: the same document always gives the same text, whatever order
 * its properties were set in.
 *
 * The whole document is written, with its main diagram on top, whichever diagram is open on the stage: saving,
 * autosaving and exporting from inside a shape's diagram lose nothing, and a file never says which diagram was
 * open. Everything else the model defines is written, so `parseDocument(serializeDocument(doc)).doc` equals
 * `flattenToRoot(doc)` (which is `doc` itself when the main diagram is open) and needs no repairs.
 */
export function serializeDocument(doc: ArchDocument, options: SerializeOptions = {}): string {
  const canonical = orderedDocument(mainDiagramOnTop(doc))
  return options.compact ? JSON.stringify(canonical) : `${layOut(canonical, '')}\n`
}

/** Two counts of the file that `serializeDocument` writes of this drawing, made by one walk and with no text made (`laidOutCounts`). */
export function writtenCounts(doc: ArchDocument): WrittenCounts {
  return countsOfFile(orderedDocument(mainDiagramOnTop(doc)))
}

/** A file ends with a line feed. */
const LAST_LINE_FEED = 1

/** `writtenCounts`, of the ordered copy that the file of a drawing is laid out from. */
function countsOfFile(canonical: unknown): WrittenCounts {
  const { least, most } = laidOutCounts(canonical, INLINE_ENTRIES)
  return { least: least + LAST_LINE_FEED, most: most + LAST_LINE_FEED }
}

/** A drawing whose file would be longer than the reader of a drawing file takes (`LIMITS.text`). */
export interface WrittenTooLong {
  /** The characters of its file; where `moreThan`, a count that its file is longer than. */
  characters: number
  /** The drawing was not written out to be measured: whatever its texts hold, its file is longer than `characters`. */
  moreThan: boolean
}

/**
 * How long the file of this drawing would be, where that is longer than `fromText` reads; nothing where it fits.
 * The two counts answer for a drawing that is far from the bound, which is nearly every drawing. A drawing between
 * the two is counted by its letters, on the same ordered copy and with no text made (`laidOutByLetters`): where
 * that count is within the bound it fits. Only a drawing that it leaves past the bound is written out, once, to be
 * measured.
 */
export function writtenTooLong(doc: ArchDocument): WrittenTooLong | undefined {
  const canonical = orderedDocument(mainDiagramOnTop(doc))
  const { least, most } = countsOfFile(canonical)
  if (most <= LIMITS.text) return undefined
  if (least > LIMITS.text) return { characters: least - 1, moreThan: true }
  if (laidOutByLetters(canonical, INLINE_ENTRIES) + LAST_LINE_FEED <= LIMITS.text) return undefined
  const characters = serializeDocument(doc).length
  return characters > LIMITS.text ? { characters, moreThan: false } : undefined
}

/**
 * A run as JSON text, for a file of its own (`.superglass-run.json`), with a fixed key order: what the run was and
 * what it came to first, laid out like a diagram, then its marks, items and spans, one to a line, so that a run
 * of a hundred thousand spans is a file a person can still scroll and compare. `parseRun` reads it back as it was.
 */
export function serializeRun(run: FactoryRun): string {
  const out = ordered(run, RUN_KEYS)
  if (!isObject(out)) return `${JSON.stringify(out) ?? 'null'}\n`
  out.scenario = orderedScenario(out.scenario)
  out.totals = orderedTotals(out.totals)
  out.stations = orderedStations(out.stations)
  out.checks = each(out.checks, (entry) => {
    const copy = ordered(entry, RUN_CHECK_KEYS)
    if (isObject(copy)) copy.check = orderedCheck(copy.check)
    return copy
  })
  out.marks = each(out.marks, (mark) => ordered(mark, RUN_MARK_KEYS))
  out.items = each(out.items, (item) => ordered(item, RUN_ITEM_KEYS))
  out.spans = each(out.spans, (span) => ordered(span, RUN_SPAN_KEYS))
  if (out.whatIf !== undefined) out.whatIf = ordered(out.whatIf, TRIED_KEYS)
  // What a recorded run says of itself is written for a recorded run alone, after what it came to: the file of a
  // simulated run has no such part, whatever the object in memory carries.
  if (out.source !== 'recorded') delete out.recorded
  else if (out.recorded !== undefined) out.recorded = orderedRecorded(out.recorded)

  /** A list or a record with each entry on a line of its own. */
  const rows = (value: unknown): string => {
    if (Array.isArray(value)) return value.length === 0 ? '[]' : `[\n    ${value.map((entry) => JSON.stringify(entry) ?? 'null').join(',\n    ')}\n  ]`
    if (!isRecord(value)) return layOut(value, '  ')
    const entries = Object.entries(value).filter(([, entry]) => entry !== undefined)
    return entries.length === 0 ? '{}' : `{\n    ${entries.map(([key, entry]) => `${JSON.stringify(key)}: ${JSON.stringify(entry)}`).join(',\n    ')}\n  }`
  }
  const byRow: ReadonlySet<string> = new Set<keyof FactoryRun>(['stations', 'marks', 'names', 'items', 'spans'])
  const parts = Object.entries(out)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${JSON.stringify(key)}: ${byRow.has(key) ? rows(value) : layOut(value, '  ')}`)
  return `{\n  ${parts.join(',\n  ')}\n}\n`
}
