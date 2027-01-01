import type { Browser, BrowserContext } from 'playwright-core'
import { describeFactory, FACTORY_LENS_IDS, FactoryRequestError, readFollow, scenarioNamed, whatWasTriedAsking, workAsked, workedOutInSlices, workToFollow } from '../src/api'
import type { RunWanted, UiAction, UiFactoryLens, UiFactoryView, UiFollow } from '../src/api'
import { withUnreached } from '../src/api/factoryText'
import { clearestStep } from '../src/api/clearestStep'
import { CLEAREST, LOW_VIEW, NOT_JUDGED } from '../src/api/clearestView'
import { titlesBehind, titlesBehindSaid } from '../src/api/titlesBehind'
import { placeInLine, REQUEST_SECONDS } from '../src/api/inTurn'
import { PICTURE_MOST, READ_FROM } from '../src/api/pictureNames'
import { poseOfCamera } from '../src/api/fittedScale'
import { flatNamesSaid, layerNamesDrawnHigh, namesDrawn, namesDrawnSmallSaid, smallNamesSaid, withoutPlated, withTitles } from '../src/api/smallNames'
import type { LayerNameDrawn, NameDrawnHigh, NamesPictured, WordsPictured } from '../src/api/smallNames'
import { wordsPictured } from '../src/api/smallWords'
import { definitionFileOf, saidWithFile } from '../src/api/definitionFile'
import { AskedError, insideAsked, insideNamed, MAIN_DIAGRAM } from '../src/api/asked'
import { asPlainBlock } from '../src/api/plainBlock'
import { NOTHING_ASKED, readDown, readOf, recordOf } from '../src/api/readDown'
import type { AskedOfRecord, ReadDown, RunWorked } from '../src/api/readDown'
import { cutBeforeAnyArrived, cutShort, whyApart, whyCut, whyUnchecked } from '../src/api/runCut'
import type { Place } from '../src/api/inTurn'
import { readScript, SCRIPT_TICKS_A_SECOND } from '../src/api/takeScript'
import type { TakeScript } from '../src/api/takeScript'
import { fileTooLong } from '../src/api/tooLongSaid'
import { drawingBrowserFlags } from '../src/api/drawingBrowserFlags.mjs'
import { variableValue } from '../src/api/variables.mjs'
import { loadMap } from '../src/definition/map'
import type { DefinitionMap } from '../src/definition/map'
import { DEFINITION_FILE_END } from '../src/definition/write'
import { noLoadInPicture, partWhileMarked } from '../src/factory/whileQuiet'
import { OFFICIAL_ART_FAILED, officialArtOf } from '../src/art'
import { documentFileName, exportFileName, nameAsOf } from '../src/export/download'
import { lookAtPackSets } from '../src/extend/icons/packSetsHere'
import { bottleneckDocument, inLineAt } from '../src/factory/bottleneck'
import { readFactory, readRun } from '../src/factory/engine'
import type { CaseSummary, FactoryGraph, RunReader, SimulateOptions } from '../src/factory/engine'
import { traceText } from '../src/factory/observe'
import { resultsText, verdict } from '../src/factory/simulate'
import { buildStoryboard, storyScript } from '../src/factory/story'
import { constraintOf } from '../src/factory/waits'
import { formatCount, nameNow } from '../src/factory/words'
import { FONT_NAME_HOLDS, fontName } from '../src/model/deckFont'
import { diagramAsDocument, flattenToRoot } from '../src/model/diagrams'
import { fileEndWritten } from '../src/model/fileEnds'
import { hasLoad, isTour } from '../src/model/factory'
import { pictureSize } from '../src/files/pictureSize'
import { visibleNodes } from '../src/model/layers'
import { laidApart } from '../src/model/layersApart'
import type { LaidCopy } from '../src/model/layersApart'
import { cutTo } from '../src/model/line'
import { documentAsDrawn } from '../src/model/linkedDiagram'
import { docAsOf, thereIn } from '../src/model/phases'
import type { ArchDocument, CameraPose, FactoryRun, Phase, Projection, SavedView, Scenario, WhatIf } from '../src/model/types'
import { serializeDocument, writtenTooLong } from '../src/model/validate'
import { NAME } from '../src/name.mjs'
import { withStoredPictures } from './files'
import { withoutKeys } from './agent/harnesses'
import { brandFontOut } from './brandFontOut'
import { fontByHash } from './brands'
import { logWithinSpan } from './logSpan'
import { PageLine, pagesIn, roomOfProcess } from './pagesAtOnce'
import { byLastName, wholeForLog } from './pathFromWorkspace'
import { isTakeName, listTakes } from './recordings'
import { folderListed, recordingsListed, recordingToFilm } from './recordingsOfDrawing'
import type { KeptBy } from './recordingsOfDrawing'
import { cameraTaken, tooLargeUnasked } from './clearestCamera'
import { cameraRead, inTheWordsSent } from './cameraRead'
import type { CameraTaken } from './clearestCamera'
import { optionsUnused, pictureOptionsUnused } from './optionsUnused'
import { cameraDrawsFile, drawnFlat, isFlatView, isLabelsAsked, isProjection, layerNamesDrawn, layerNamesForPage, LAYERS_APART_IS_FLAT, namesForPage, PROJECTION_NEEDS_A_CAMERA, projectionForPage, withLabelsAsked, withLayersApart } from './pictureNames'
import type { LabelsAsked } from './pictureNames'
import { DOCUMENT_VISITS_AT_MOST, documentRefused, OUTGREW } from '../src/api/document/asks'
import { designDocument } from '../src/api/document/build'
import { documentMarkdown } from '../src/api/document/markdown'
import { DocumentOutgrown } from '../src/api/document/runs'
import { show, showSome } from '../src/api/fields'
import { textSaid } from '../src/api/labelSaid'
import { MAKE_A_MOVIE } from '../src/api/movieTold'
import { phaseMeant } from '../src/api/phases'
import { asOfSaid } from '../src/api/roadmapText'
import { innerDiagram } from '../src/api/view'
import { filmOf, filmRefusal, filmTimesOf } from '../src/export/movie'
import type { Film } from '../src/export/movie'
import { addPictures, installedAs, mayLoadStarter } from '../cli/host/installed'

/**
 * Turning a diagram into a file.
 *
 * - JSON, SVG and PowerPoint are produced right here in Node by the app's own pure exporters, and so is
 *   Markdown: the story, the results, the trace, the factory as text (docs/design/ai-factory-spec.md, 13) and
 *   the bottleneck (ai-factory-toc.md, T8.2), each by the one function that writes it for the app as well.
 *   The list of the kept recordings of a drawing is text of the server's own, read from its folder of recordings.
 * - Everything that needs the 3D scene or a real browser (PNG, JPEG, WebP, MP4, WebM, GIF, GLB, PDF, and a
 *   PowerPoint that opens with a picture of the 3D view) is produced by the app itself: the server opens the
 *   built web app in headless Chromium, hands it the document and calls its exporter
 *   (`window.__app.exportApi.exportDiagram`), so an agent gets exactly what a person would get from the
 *   export dialog. The film of a kept recording is made there too, by the function of the page that plays the
 *   recording and draws it (`filmOfKeptRecording`): the page reads the recording from the server itself. The
 *   film of a script of timed view steps is made there as well (`filmOfScript`): the server reads the script
 *   whole first and hands the page what it read. Pictures asked at the same time are made side by side,
 *   each in a browser of its own (./pagesAtOnce.ts); one browser is kept for the requests to come and closed with the server.
 */

export type ExportFormat = 'json' | 'svg' | 'pptx' | 'pdf' | 'png' | 'jpeg' | 'webp' | 'mp4' | 'webm' | 'gif' | 'glb' | 'md' | 'yaml'

interface FormatInfo {
  extension: string
  mime: string
}

export const EXPORT_FORMATS: Record<ExportFormat, FormatInfo> = {
  // A drawing's ending as it is written, without its dot.
  json: { extension: fileEndWritten('drawing').slice(1), mime: 'application/json' },
  svg: { extension: 'svg', mime: 'image/svg+xml' },
  pptx: { extension: 'pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  pdf: { extension: 'pdf', mime: 'application/pdf' },
  png: { extension: 'png', mime: 'image/png' },
  jpeg: { extension: 'jpg', mime: 'image/jpeg' },
  webp: { extension: 'webp', mime: 'image/webp' },
  mp4: { extension: 'mp4', mime: 'video/mp4' },
  webm: { extension: 'webm', mime: 'video/webm' },
  gif: { extension: 'gif', mime: 'image/gif' },
  glb: { extension: 'glb', mime: 'model/gltf-binary' },
  md: { extension: 'md', mime: 'text/markdown' },
  // A definition file's ending as it is written, without its first dot.
  yaml: { extension: DEFINITION_FILE_END.slice(1), mime: 'application/yaml' },
}

export function isExportFormat(value: unknown): value is ExportFormat {
  return typeof value === 'string' && Object.hasOwn(EXPORT_FORMATS, value)
}

/** What an export is of: the diagram, one of the things an AI factory is taken away as, the design document, a kept recording (the list of them as text, one of them as a film), or the definition file. */
export type ExportWhat = 'diagram' | 'story' | 'results' | 'trace' | 'factory' | 'bottleneck' | 'movie' | 'document' | 'recording' | 'definition'

/**
 * What can be exported, with the formats each has (docs/design/ai-factory-spec.md, 13, the table): the same
 * entries, by the same names, as the switch at the top of the app's export dialog, and the sixth of the chapter
 * "What work waits for, and the view Bottleneck" (ai-factory-toc.md, T8.2). Markdown is not a format of the
 * diagram. The design document, the kept recordings and the definition are entries of the doors alone: the dialog has none of them.
 */
export const EXPORT_WHATS: Record<ExportWhat, { name: string; formats: readonly ExportFormat[] }> = {
  diagram: { name: 'The diagram', formats: ['json', 'svg', 'pptx', 'pdf', 'png', 'jpeg', 'webp', 'mp4', 'webm', 'gif', 'glb'] },
  story: { name: 'The story', formats: ['mp4', 'webm', 'gif', 'pptx', 'pdf', 'md'] },
  results: { name: 'The results', formats: ['png', 'mp4', 'md'] },
  trace: { name: 'The trace', formats: ['md'] },
  factory: { name: 'The factory as text', formats: ['md'] },
  bottleneck: { name: 'The bottleneck', formats: ['md'] },
  // A movie's film (the Movie view's), and as a png ONE picture of it at `second`: for an agent, to see what it authored.
  movie: { name: 'The movie', formats: ['mp4', 'webm', 'gif', 'png'] },
  // The design document's text (docs/design-document.md): the file with its pictures inside is the app's own to save.
  document: { name: 'The design document', formats: ['md'] },
  // The kept recordings of the drawing: as md the list of them, a line each (./recordingsOfDrawing.ts: the server's own text, of its folder of recordings); as a film ONE of them, played and drawn again by the page.
  recording: { name: 'A kept recording', formats: ['md', 'mp4', 'gif', 'webm'] },
  // The definition file of the drawing, the same file that the app saves (../src/api/definitionFile.ts): yaml is its format alone.
  definition: { name: 'The definition', formats: ['yaml'] },
}

/**
 * Which exports are of a run: what they show is worked out from a scenario. Of every other kind the drawing, or
 * what is kept beside it, is the whole source. A kind that is new does not compile until it is said here.
 */
const OF_A_RUN: Readonly<Record<ExportWhat, boolean>> = {
  diagram: false,
  story: true,
  results: true,
  trace: true,
  factory: false,
  bottleneck: true,
  movie: true,
  document: false,
  recording: false,
  definition: false,
}

/** The list of the kept recordings, as its own refusals name it. */
const THE_LIST_OF_RECORDINGS = 'The list of kept recordings'

export function isExportWhat(value: unknown): value is ExportWhat {
  return typeof value === 'string' && Object.hasOwn(EXPORT_WHATS, value)
}

function orList(names: readonly string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`
}

/** Whether an export of this kind is of a run. The diagram can be drawn of a run too: then its options say so. */
export function isOfARun(what: ExportWhat): boolean {
  return OF_A_RUN[what]
}

/** Why something is not exported in a format it does not have: a sentence that lists the formats it has. */
export function notExportedAs(what: ExportWhat, format: ExportFormat): string {
  const has = orList(EXPORT_WHATS[what].formats)
  if (what === 'diagram' && format === 'md') {
    // The texts that tell the drawing: the list of recordings is as text too, and tells nothing of the drawing.
    const others = (Object.keys(EXPORT_WHATS) as ExportWhat[]).filter((one) => one !== 'diagram' && one !== 'recording' && EXPORT_WHATS[one].formats.includes('md'))
    return `Markdown (md) is text of an AI factory, not of the diagram: say what to export, one of ${orList(others)}. The diagram itself is exported as ${has}.`
  }
  if (what === 'diagram' && format === 'yaml') {
    return `YAML (yaml) is the definition file of a drawing, not the diagram: say what to export, definition. The diagram itself is exported as ${has}.`
  }
  return `${isOrAre(what)} exported as ${has}, not as ${format}.`
}

/** An entry by its name with its verb: "The story is", "The results are". */
function isOrAre(what: ExportWhat): string {
  return `${EXPORT_WHATS[what].name} ${what === 'results' ? 'are' : 'is'}`
}

/**
 * Options of an export. Beyond the ones listed, everything is passed on to the app's exporter untouched
 * (`ExportOptions` in src/export/index.ts): width, height, scale, quality, background, framing, fps, duration,
 * motion, perLayer, pageSize, embedFont, sheets, labels, base. Three are not passed on where they ask for
 * something: `pointer`, `canvasTools` and `labels` go with the film of a kept recording, `labels` with a 3D model
 * of the diagram as well, and beside any other export each is refused by its name unless it is false
 * (`noTickBeside`).
 */
export interface ExportRequestOptions {
  /** Export the diagram inside a shape instead of the root: a sub-diagram id. */
  diagram?: string
  /** Browser exports: the 2D or the 3D view (default 3d). */
  mode?: '2d' | '3d'
  /** Browser exports: a camera preset (`iso`, `top`, `front`, `side`) or the name or id of a saved view. */
  view?: string
  /** Another name for `view` (`cameraRead`). An export reads it as that: past the reading no options hold it. */
  camera?: string
  /** Browser exports: the size of the stage in CSS pixels (`STAGE_SIZE` says the size where none is asked, and what a side is held to). */
  viewport?: { width?: number; height?: number }
  /** Browser exports: UI theme of the app, which only shows in transparent pictures' label inks. */
  theme?: 'dark' | 'light'
  /** PowerPoint: open with a picture of the 3D view (needs the browser; default false over the API). */
  includeView?: boolean
  /** Show only this layer, or these layers (names or ids): the others are hidden for the export. Pictures close in on what is left. */
  layer?: string | string[]
  /** Pictures: close in on these shapes (ids or labels) instead of showing the whole diagram. */
  shapes?: string | string[]
  /**
   * Pictures of the diagram itself: these shapes alone (ids or labels) with the connectors between them, in the
   * frame of the picture of the whole diagram. The page that draws the picture takes the others out of sight; the
   * diagram is not changed.
   */
  only?: string | string[]
  /**
   * Pictures: how shape names and zone titles are drawn: lying `flat` as the diagram has them, as a `billboard`
   * facing the camera, or as the `document` is set. Where it says that they lie, the page's readable names
   * are off (server/pictureNames.ts); with no word here the picture is as the page draws it.
   */
  labelMode?: LabelsAsked
  /**
   * 3D pictures, clips and models, and flat files with the layers laid apart: `false` leaves the names of the layers
   * out, and a picture closes in on what is left. It is of this one file: nothing of the diagram changes. Default true.
   */
  layerNames?: boolean
  /**
   * A picture, a film, slides or the text of a story: `false` leaves out the times, the waits and the costs that
   * the app worked out, how it went and the usual name of the work, and keeps what the drawing says. Default
   * true. Not for a load, whose picture is what the run counted.
   */
  runNumbers?: boolean
  /**
   * A flat picture or clip, an SVG, a PDF or a deck of the diagram itself: `true` draws each layer below the one
   * above it and `false` each where its shapes stand, whatever the diagram is set to (`DocSettings.layersApart`). It
   * is of this one file: nothing of the diagram changes.
   */
  layersApart?: boolean
  /**
   * 3D pictures and clips of the diagram: `"orthographic"` draws the view without perspective and `"perspective"`
   * with it, whatever the camera or the saved view says. It is of this one picture: nothing of the diagram
   * changes. Default: a preset camera has perspective, a saved view its own.
   */
  projection?: Projection
  /**
   * Pictures and video: show a scenario's work on the stage (its id or name). The picture is then taken in the
   * AI factory interface, at `beat` (a step, 0 the first; the default) or at `time` (seconds into the run).
   */
  scenario?: string
  beat?: number
  time?: number
  /** With a scenario: the part of it on the stage, its lead or its load. Default: the lead at a step, the load at a moment. */
  part?: 'lead' | 'load'
  /** With a scenario: one of its what-ifs to put on the stage (its name or id). */
  whatIf?: string
  /** With a scenario: the lens (what the shapes show and what is lit); its legend is in the picture. */
  lens?: UiFactoryLens
  /** With a scenario: the piece of work to follow: `lead`, its number, `slowest`, `costliest` or `failed`. As Markdown, the piece of work a trace is of. */
  work?: 'lead' | 'slowest' | 'costliest' | 'failed' | number
  /**
   * What to export (13): the `diagram` (the default), or of an AI factory the `story` of a scenario, the
   * `results` of its run, the `trace` of a piece of work, the `factory` as text, or the `bottleneck` of its load
   * (ai-factory-toc.md, T8.2). `scenario`, `part` and `whatIf` say which run. The five as Markdown (`md`) are
   * written here, with no browser.
   */
  what?: ExportWhat
  /** With `what: "movie"`: the movie, by its name or its id. Default: the document's first movie. */
  movie?: string
  /** With `what: "movie"` as a picture (png): the second of the film that the picture is of. */
  second?: number
  /** A deck (pptx): the font of all its text, by its name (`fontName`, src/model/deckFont.ts). Default Arial Narrow. */
  fontFace?: string
  /** A deck (pptx) of a diagram: `false` leaves out the title slide and the title on each slide, so a slide holds the drawing alone; not together with `includeView`. Default true. */
  slideTitles?: boolean
  /**
   * Every format of the diagram but json: the drawing as of one of its phases, by the id or the name of the
   * phase: what is there in that phase, each shape as it is and where it stands then. Nothing of the diagram
   * changes. Default: all phases at once.
   */
  phase?: string
  [option: string]: unknown
}

export interface ExportedFile {
  bytes: Uint8Array
  mime: string
  filename: string
  /** Where it was produced. */
  renderer: 'node' | 'browser'
  /** What whoever asked is told with the file: the stored pictures that are not here (server/files.ts). */
  said?: string
  /** A picture that was asked with `options.only`: how many shapes it shows alone. Whoever asked reads by it that the option was taken. */
  only?: number
  /** A file that was asked with `options.phase`: the name of the phase that it is of. Whoever asked reads by it that the option was taken. */
  phase?: string
  /** Where the camera of a picture stands, or could: a picture that asked for the clearest view, or one from the usual view that hides more than that would. */
  camera?: string
  /** With the camera "clearest": from where it looks, in a few words. */
  seenFrom?: string
}

/** Thrown when an export cannot be done. `status` is the HTTP status it maps to. */
export class ExportError extends Error {
  readonly status: number
  /** For a picture of a step that is not there: how many steps the stage has (the run's, or those of the piece of work that is followed). */
  readonly steps?: number
  /** With `steps`, when they are the hops of a piece of work that is followed: its name. */
  readonly following?: string

  constructor(message: string, status = 400, details: { steps?: number; following?: string } = {}) {
    super(message)
    this.name = 'ExportError'
    this.status = status
    this.steps = details.steps
    this.following = details.following
  }
}

/** The longest an export may take, in milliseconds: what a film has where its request names no bound, and the most that a request may name. */
const EXPORT_TAKES_AT_MOST_MS = 15 * 60_000

/**
 * After how many milliseconds an export gives up: the bound that its request names, `EXPORT_TAKES_AT_MOST_MS` at
 * the most; where it names none, that for what is `slow` to make (a film, the slides of a story) and two minutes
 * for a picture. Pure. (Exported for its tests.)
 */
export function givesUpAfter(timeout: unknown, slow: boolean): number {
  if (typeof timeout === 'number' && timeout > 0) return Math.min(timeout, EXPORT_TAKES_AT_MOST_MS)
  return slow ? EXPORT_TAKES_AT_MOST_MS : 2 * 60_000
}

/** The longest that the page of a picture is waited for until its stage has arrived, in milliseconds: then the picture is taken as the stage stands, and the server's log says so. */
export const PAGE_ARRIVES_WITHIN_MS = 8_000

/** How often a page is asked at the least before its picture is taken as the stage stands: on a busy computer one drawing can take a second, and the time alone would be over after a few looks. */
export const PAGE_LOOKS_AT_LEAST = 40

/** The example that the page of a picture opens on before the drawing of the picture is laid (src/samples): three shapes. */
const SMALLEST_EXAMPLE = 'tiny'

/** What a page of an older build, which cannot say whether its stage has arrived, waits by the clock, in milliseconds. */
const OLDER_PAGE_SETTLES_MS = 700

/** How a page waits before its picture is taken: so many milliseconds by the clock, or until its stage has arrived, `atMost` milliseconds at the most and `looks` looks at the least (`older`: by the clock, where its build cannot say so). */
export type PageSettle = number | { atMost: number; looks: number; older: number }

/**
 * How the page of this request waits before its picture is taken. A request that names `settle` is given that
 * many milliseconds by the clock, ten seconds at the most. Any other is waited for until its stage has arrived
 * (`bringStageToRest` of src/export/arrived.ts): what the clock gave was too short on a busy machine, where a
 * picture then lacked a layer's name tab and had names elsewhere than the next picture of the same drawing.
 * Pure. (Exported for its tests.)
 */
export function settleOfJob(settle: unknown): PageSettle {
  if (typeof settle === 'number' && settle >= 0) return Math.min(settle, 10_000)
  return { atMost: PAGE_ARRIVES_WITHIN_MS, looks: PAGE_LOOKS_AT_LEAST, older: OLDER_PAGE_SETTLES_MS }
}

/** What the server's log says of a picture whose page had not arrived within the bound. The answer says nothing of it: the picture is made as before. */
export function waitedOutSaid(format: string): string {
  return `Export: the page had not come to rest after ${PAGE_ARRIVES_WITHIN_MS / 1000} seconds, so the ${format} was made of the drawing as it stood.`
}

/**
 * Says in the server's own log why the browser of an export did not start: the failure whole, with where on the
 * disk it was looked for, which the answer does not say. Once a span, however many exports are asked for.
 */
function logNotStarted(log: (line: string) => void, what: string, failure: unknown): void {
  log(`Export: ${what}: ${wholeForLog(failure)}`)
}

/** How often an export that is being made asks whether its asker has gone, in milliseconds. */
const ASKER_ASKED_EVERY_MS = 250

/** What whoever asked is told of a file that could not be made: its format, then why in one sentence of the app. */
const exportFailed = (format: ExportFormat, reason: string): ExportError => new ExportError(`The ${format} export failed: ${reason}`, 500)

/** What Playwright answers whatever was asked of a browser, a context or a page that is no longer there. A fault of the page's own is written after the word "Error". */
const CLOSED = /^\w+\.\w+: (Target (page, context or browser has been closed|crashed)|Page crashed)/

/** Whether something failed because the browser or the page that it was asked of had closed. */
const isClosed = (error: unknown): boolean => CLOSED.test(firstLine(error))

/** What whoever asked is told where the browser or its page closed while a file was made. A command writes nothing then, so a file of an earlier run stands as it was. */
const browserClosed = (format: ExportFormat, name: string): ExportError =>
  new ExportError(`The browser closed while the ${format} of ${show(name)} was being made, so nothing was written; a file already there is an older one. Ask again, with fewer at once.`, 500)

/** What an export ends with once nobody waits for it: said to a connection that is closed, so nobody reads it. */
const askerGone = (): ExportError => new ExportError('The export was stopped: nobody is waiting for it any more.', 499)

/**
 * The work of an export for an asker who may go away: `gone` is asked every `ASKER_ASKED_EVERY_MS` while the work
 * goes on, and once it answers yes the work is left where it stands and this ends with `askerGone`. Whoever calls
 * then closes what the work holds, which ends it. With no `gone` the work is awaited and nothing is asked.
 */
async function unlessGone<Made>(gone: (() => boolean) | undefined, work: Promise<Made>): Promise<Made> {
  if (gone === undefined) return work
  let asking: ReturnType<typeof setInterval> | undefined
  const left = new Promise<never>((_, reject) => {
    asking = setInterval(() => {
      if (gone()) reject(askerGone())
    }, ASKER_ASKED_EVERY_MS)
  })
  try {
    return await Promise.race([work, left])
  } finally {
    clearInterval(asking)
  }
}

/**
 * The most that the server draws into one SVG file or one PowerPoint deck, in the count of
 * src/export/flat/drawn.ts: shapes, connectors with their bends and the stretches of loops, each once for every
 * page that it is on. A deck at the bound is about 50 MB and takes about 4 seconds and 0.6 GB of memory on one
 * core; ten times that ends a process of Node. Nothing moves the bound: no variable, option or flag. The app's
 * own export is drawn by a person's browser and is not counted.
 */
export const EXPORT_DRAWS_AT_MOST = 50_000

/**
 * The most that the server works on laying out the pages of one SVG file or one PowerPoint deck, in milliseconds
 * of this process's own work: its processor time, which a busy machine stretches far less than the time on the
 * wall. It is counted from the first time the laying out asks until its pages are counted. Nothing else is
 * under it: not the pictures of shapes of parts, which an SVG draws before its laying out and a deck after it
 * (`EXPORT_PAINTS_AT_MOST` bounds those by their count and `EXPORT_PAINTS_AT_MOST_MS` by the work of drawing them),
 * and not the writing of the file, of which `EXPORT_DRAWS_AT_MOST` bounds the count of shapes and lines but not
 * the artwork of a shape nor those pictures. Measured on a busy machine: a deck just under the count's bound is laid
 * out in 2.5 seconds of work and an SVG just under it (17,000 connectors among 400 shapes) in 7.5 to 9.5, so
 * the bound leaves it a third of room; a plain drawing of 3,800 shapes and as many connectors on one layer is
 * laid out in 12.5 and one of 4,600 is refused, because the router's work grows with the square of the shapes
 * of a layer. The longest ask is refused within a tenth of a second of work after the bound. Nothing moves
 * the bound: no variable, option or flag. The app's own export is laid out by a person's browser and is not
 * timed.
 */
export const EXPORT_LAYS_OUT_AT_MOST_MS = 15_000

/**
 * The most that the pictures of the shapes made of parts of one SVG file or one PowerPoint deck may count, in
 * the count of `picturesCounted` (src/export/flat/solid.ts): each different picture once, and a picture on a
 * long base for as many usual pictures as its sheet holds. Each such picture is a PNG that the server paints
 * itself, before an SVG is laid out and after a deck is counted, and `EXPORT_PAINTS_AT_MOST_MS` bounds the work
 * of painting them. Measured on a
 * busy machine: 500 different figures of three parts are painted in 5 to 6 seconds of work (an SVG of 0.6 MB, a
 * deck of 1.5 MB), a third of the time that the laying out has, and 2,000 in 13 to 14; one picture on a base a
 * thousand times as wide as deep took 1.3 seconds and 300 MB of memory, and a file may say a base a hundred
 * times as long as that. Nothing moves the bound: no variable, option or flag. The app's own export is painted
 * by a person's browser and is not counted.
 */
export const EXPORT_PAINTS_AT_MOST = 500

/**
 * The most that the server works on painting the pictures of the shapes made of parts of one SVG file or one
 * PowerPoint deck, in milliseconds of this process's own work, as `EXPORT_LAYS_OUT_AT_MOST_MS` counts it. Under
 * it is the painting alone, added up over its stretches: building the solid of a picture, painting its front and
 * laying it on its sheet. Not under it: the writing of each PNG, for which the painting waits and whose sheet
 * `EXPORT_PAINTS_AT_MOST` bounds, the count of the pictures, and the opening of the file. It is a time of its
 * own beside the time of the laying out: the painter and the router cost apart, and a drawing that each makes
 * within its own time is made. Measured on a busy machine: 500 different figures of three parts are painted in
 * 5 to 6.5 seconds of work, so the bound leaves them more than half of room; one figure of 200 boxes that each
 * fill the picture takes 6 to 9 seconds, and twenty such figures are refused 0.12 seconds of work after the
 * bound. Nothing moves the bound: no variable, option or flag. The app's own export is painted by a person's
 * browser and is not timed.
 */
export const EXPORT_PAINTS_AT_MOST_MS = 15_000

/** The two kinds of file that the server draws in Node: how each is named and what its pages are called. */
const DRAWN_IN_NODE = { svg: { name: 'SVG', pages: 'picture' }, pptx: { name: 'PowerPoint', pages: 'slides' } } as const

/** How the refusal of such a file begins and what it tells a person to try instead (one layer may still be too much: the router routes the whole diagram): the two bounds say both alike. */
const tooLargeAs = (kind: keyof typeof DRAWN_IN_NODE): string => `This drawing is too large for the server to export as ${DRAWN_IN_NODE[kind].name}`
const EXPORT_LESS = 'Try one layer or one diagram inside it, or export it in the app.'

/**
 * Refuses an SVG or a deck that is past `EXPORT_DRAWS_AT_MOST`: the one place that decides, and the one sentence.
 * `counted` says what the count is of: what the drawing `holds` (asked before anything is built) or what its
 * pages would `draw`. The sentence names nothing of the drawing itself.
 * @throws ExportError
 */
export function drawnWithinBound(kind: keyof typeof DRAWN_IN_NODE, count: number, counted: 'holds' | 'draws'): void {
  if (count <= EXPORT_DRAWS_AT_MOST) return
  // What a drawing holds counts each bend point of a connector; what its pages draw counts a bend as part of its line.
  const things = counted === 'holds' ? `it holds ${formatCount(count)} shapes, lines and bend points` : `its ${DRAWN_IN_NODE[kind].pages} would draw ${formatCount(count)} shapes and lines`
  throw new ExportError(`${tooLargeAs(kind)}: ${things}, and the server draws ${formatCount(EXPORT_DRAWS_AT_MOST)} at the most. ${EXPORT_LESS}`)
}

/**
 * Refuses an SVG or a deck when one part of its making (`doing`) has worked more than `atMost` milliseconds: the
 * one form of the sentences of the two times. Work that is no number is refused. `aloneTry`: what the sentence
 * tells a person to try where a command makes the file by itself; it then names no server.
 * @throws ExportError
 */
function workedWithinBound(kind: keyof typeof DRAWN_IN_NODE, doing: string, worked: number, atMost: number, aloneTry: string | null): void {
  if (worked <= atMost) return
  const took = `${doing} took more than ${formatCount(atMost / 1000)} seconds of work`
  throw new ExportError(aloneTry === null ? `${tooLargeAs(kind)}: ${took}, and the server stops there. ${EXPORT_LESS}` : `This drawing is too large to export as ${DRAWN_IN_NODE[kind].name} here: ${took}. ${aloneTry}`)
}

/**
 * Refuses an SVG or a deck whose pages took more work to lay out than `EXPORT_LAYS_OUT_AT_MOST_MS`: the one place
 * that decides, and the one sentence. `worked` is the work since the laying out first asked, in milliseconds. The
 * sentence names nothing of the drawing and does not say how far the laying out came. `alone`: a command lays
 * out a file by itself, and the sentence names no server and no layer.
 * @throws ExportError
 */
export function laidOutWithinBound(kind: keyof typeof DRAWN_IN_NODE, worked: number, alone = false): void {
  workedWithinBound(kind, `laying out its ${DRAWN_IN_NODE[kind].pages}`, worked, EXPORT_LAYS_OUT_AT_MOST_MS, alone ? 'Try one diagram inside it, or export it in the app.' : null)
}

/**
 * Refuses an SVG or a deck whose pictures of shapes made of parts took more work to paint than
 * `EXPORT_PAINTS_AT_MOST_MS`: the one place that decides, and the one sentence. `worked` is the work of the
 * painting so far, in milliseconds. The sentence names nothing of the drawing and does not say how far the
 * painting came. `alone`: a command paints for a file by itself, and the sentence names no server. One layer is
 * true advice either way: a picture is painted only for a shape that is drawn.
 * @throws ExportError
 */
export function paintedWithinBound(kind: keyof typeof DRAWN_IN_NODE, worked: number, alone = false): void {
  workedWithinBound(kind, 'drawing the pictures of its shapes made of parts', worked, EXPORT_PAINTS_AT_MOST_MS, alone ? EXPORT_LESS : null)
}

/**
 * Refuses an SVG or a deck whose pictures of shapes made of parts count more than `EXPORT_PAINTS_AT_MOST`: the
 * one place that decides, and the one sentence. It is asked before one picture is painted. A count that is no
 * number (a picture whose sheet has no size), or too large to be written as a whole number, is refused too, as
 * more than can be counted. The sentence names nothing of the drawing itself.
 * @throws ExportError
 */
export function picturesWithinBound(kind: keyof typeof DRAWN_IN_NODE, count: number): void {
  if (count <= EXPORT_PAINTS_AT_MOST) return
  const counted = Number.isSafeInteger(count) ? formatCount(count) : 'more than can be counted'
  throw new ExportError(`${tooLargeAs(kind)}: the pictures of its shapes made of parts count ${counted}, and the server draws ${formatCount(EXPORT_PAINTS_AT_MOST)} at the most. ${EXPORT_LESS}`)
}

/** The work that this process has done so far, in milliseconds: the processor time of all its threads, which stands still while the process waits. */
function workOfProcess(): number {
  const { user, system } = process.cpuUsage()
  return (user + system) / 1000
}

const PRESET_VIEWS = ['iso', 'top', 'front', 'side', CLEAREST]
/** Said where a file without the numbers of its run is asked of a run whose file is those numbers. */
const NUMBERS_ARE_THE_RUN = '"options.runNumbers" is of a story: a file of a load, of results, of a trace or of a bottleneck is the numbers of its run. Leave it out, or ask for a step ("options.beat") or for "what": "story".'
/** The options that put a run on the stage of a picture or a video. */
const RUN_OPTIONS = ['scenario', 'beat', 'time', 'part', 'whatIf', 'lens', 'work'] as const

const plain = (written: string): string => written.replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * The film of the movie an option names (its id or its name; nothing: the document's first), checked before a
 * browser is asked. A movie that is not there and one whose story or scenario was removed are refused in the
 * sentence the app's own export says (`filmOf`); a run's option has no place beside a movie, whose film is of
 * its own story or, for a movie of a run, of its own scenario; a film that cannot be made in its format is
 * refused in the sentence the export dialog says of it (`filmRefusal`; a picture is made as a clip of MP4); and
 * a picture (png) is of ONE second of the film, which the film must have: its length is the one the export
 * dialog says (`filmTimesOf`).
 * @throws ExportError
 */
function filmAsked(doc: ArchDocument, format: ExportFormat, options: ExportRequestOptions): Film {
  if (options.movie !== undefined && typeof options.movie !== 'string') throw new ExportError('"options.movie" must be the id or the name of a movie.')
  const film = filmOf(doc, options.movie)
  // The dialog's sentence says how a person makes a movie: who asks here is an agent, and is told its own way as well.
  if ('refused' in film) throw new ExportError((doc.factory?.movies ?? []).length === 0 ? `${film.refused} ${MAKE_A_MOVIE}` : film.refused)
  const given = RUN_OPTIONS.find((key) => options[key] !== undefined)
  if (given !== undefined) throw new ExportError(`A movie's film is of its own ${film.run ? 'scenario, played whole' : 'story, told whole'}: leave "options.${given}" out.`)
  const times = filmTimesOf(doc, film)
  const unmade = filmRefusal(film, times, format === 'webm' || format === 'gif' ? format : 'mp4')
  if (unmade !== null) throw new ExportError(unmade)
  const { second } = options
  if (format !== 'png') {
    if (second !== undefined) throw new ExportError(`"options.second" goes with a picture of the film (png): ${format === 'mp4' ? 'an' : 'a'} ${format} is the whole film.`)
    return film
  }
  const seconds = Math.floor(times.seconds * 10) / 10
  if (typeof second !== 'number' || !Number.isFinite(second) || second < 0 || second > seconds) {
    const films = orList(EXPORT_WHATS.movie.formats.filter((one) => one !== 'png'))
    throw new ExportError(`A picture of a movie is of one second of its film: say "options.second", from 0 to ${seconds} (the film of ${show(film.movie.name)} is ${seconds} s long). The film itself is exported as ${films}.`)
  }
  return film
}

/** The scenario an option names, or the diagram's first. @throws ExportError with the scenarios there are */
function scenarioOf(doc: ArchDocument, written: unknown): Scenario {
  if (written !== undefined && typeof written !== 'string') throw new ExportError('"options.scenario" must be the id or the name of a scenario.')
  try {
    return scenarioNamed(doc, written)
  } catch (error) {
    if (error instanceof FactoryRequestError) throw new ExportError(error.message.replace('"scenario"', '"options.scenario"'))
    throw error
  }
}

/** The part asked for, or null where none was. Where nothing in the drawing says how work runs no load is worked out unasked (src/factory/whileQuiet.ts): with none asked the lead is taken. */
function partOf(doc: ArchDocument, written: unknown): 'lead' | 'load' | null {
  if (written === undefined) return partWhileMarked(doc, written)?.part ?? null
  if (written !== 'lead' && written !== 'load') throw new ExportError(`"options.part" must be "lead" (the scenario's first piece of work alone) or "load" (everything it sends), not ${show(written)}.`)
  return written
}

/** The what-if of a scenario an option names (by id, by name or by a name the app gave it before; "none" is none). @throws ExportError with the names there are */
function whatIfOf(scenario: Scenario, written: unknown): WhatIf | null {
  if (written === undefined || written === null) return null
  const all = scenario.whatIfs ?? []
  if (typeof written === 'string' && plain(written) === 'none') return null
  const found = typeof written === 'string' ? (all.find((one) => one.id === written) ?? all.find((one) => plain(one.name) === plain(written)) ?? all.find((one) => plain(one.name) === plain(nameNow(written)))) : undefined
  if (found) return found
  const there = all.length > 0 ? `Its what-ifs: ${showSome(all.map((one) => one.name))}.` : 'It has none: add one with the operation setScenario ("addWhatIf").'
  throw new ExportError(`"options.whatIf" ${show(written)} is not a what-if of ${show(scenario.name)}. ${there}`)
}

function lensOf(written: unknown): UiFactoryLens | null {
  if (written === undefined) return null
  const lens = FACTORY_LENS_IDS.find((id) => id === written)
  if (!lens) throw new ExportError(`"options.lens" must be one of ${FACTORY_LENS_IDS.join(', ')}, not ${show(written)}.`)
  return lens
}

function workOf(written: unknown): NonNullable<ReturnType<typeof readFollow>> | null {
  if (written === undefined) return null
  const work = readFollow(written)
  if (work === undefined) throw new ExportError(`"options.work" must be "lead", "slowest", "costliest", "failed" or the number of a piece of work (1 is the first to enter), not ${show(written)}.`)
  return work
}

/**
 * The run an export puts on the page's stage, and the scenario it is of: neither where a diagram is exported and no
 * option names a run. @throws ExportError for an option that is not one, and for a step or a piece of work the run does not have
 */
async function runAsked(doc: ArchDocument, what: ExportWhat, format: ExportFormat, options: ExportRequestOptions, given: (typeof RUN_OPTIONS)[number] | undefined, filmed: Film | null, asker: PictureAsker): Promise<{ run: PageJob['run']; told: Scenario | null; notHeld?: string }> {
  // A film of a kept recording is of the recording and of no run: a drawing with no scenario films.
  if (what === 'recording' || (given === undefined && what === 'diagram')) return { run: null, told: null }
  if (options.diagram !== undefined) throw new ExportError(`"options.${given}" shows a run on the main diagram: leave "options.diagram" out.`)
  if (what === 'diagram' && !['png', 'jpeg', 'webp', 'mp4', 'webm', 'gif'].includes(format)) throw new ExportError(`A scenario's work is drawn by the app on the stage, so it can be shown in a picture or a video (png, jpeg, webp, gif, mp4, webm), not in ${format}.`)
  const whole = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0
  if (options.beat !== undefined && !(whole(options.beat) && Number.isInteger(options.beat))) throw new ExportError('"options.beat" must be the number of a step, 0 for the first.')
  if (options.time !== undefined && !whole(options.time)) throw new ExportError('"options.time" must be a moment of the run, in seconds from its start.')
  if (options.beat !== undefined && options.time !== undefined) throw new ExportError('Give either "options.beat" (a step) or "options.time" (a moment), not both.')
  // A movie's film is of the movie's own story, whichever scenario is the diagram's first.
  const scenario = scenarioOf(doc, filmed ? filmed.scenario : options.scenario)
  // All of it is checked here, before a browser is asked: a part, a what-if, a lens or a piece of work that is not one.
  const part = partOf(doc, options.part)
  // No picture shows a load where nothing in the drawing says how work runs (src/factory/whileQuiet.ts): refused here, before a browser is asked.
  if (part === 'load' && partWhileMarked(doc, part)) throw new ExportError(noLoadInPicture(doc))
  const whatIf = whatIfOf(scenario, options.whatIf)
  const lens = lensOf(options.lens)
  const work = workOf(options.work)
  // The part the page will have on its stage: the one asked for; else a story is of the lead and the results
  // of the load; else a step is Story's (the lead) and a moment Simulate's (the load, when there is one).
  const entry = what === 'story' || what === 'movie' ? 'lead' : what === 'results' || what === 'bottleneck' ? 'load' : null
  const plays = part ?? entry ?? (options.time === undefined || !hasLoad(scenario) ? 'lead' : 'load')
  // The view the page opens in: the lead told step by step in Story, the load at a moment in Simulate.
  const view = (part ?? entry ?? (options.time === undefined ? 'lead' : 'load')) === 'lead' ? 'story' : 'simulate'
  const beat = options.beat ?? 0
  // The same run, worked out here first: what is not in it is refused before a browser is asked. Where the
  // working time of the request does not reach it, nothing of it is counted: the picture is of the stage as the
  // app draws it, and whoever asked is told that the step and the piece of work were not checked. So it is
  // where the run ended too big at a bound of its size.
  const staged = beat > 0 || work !== null ? await stagedRunOfPicture(asker, doc, scenario, plays, whatIf) : undefined
  const notHeld = staged === null ? RUN_NOT_HELD : staged && cutShort(staged.run) ? runEndedEarly(staged.run) : undefined
  if (staged && notHeld === undefined) heldAgainstRun(staged, scenario, view, work, beat, options.work)
  const run: PageJob['run'] = {
    scenario: scenario.id,
    beat: options.beat ?? null,
    time: options.time ?? null,
    // A story's clip and slides and the results' picture and clip put the run where they need it themselves.
    still: what !== 'diagram',
    view,
    part: part ?? entry,
    whatIf: whatIf?.id ?? null,
    lens,
    follow: work === null ? null : { type: 'playback', do: 'pause', follow: work },
  }
  if (options.runNumbers === false && view !== 'story') throw new ExportError(NUMBERS_ARE_THE_RUN)
  return { run, told: scenario, ...(notHeld === undefined ? {} : { notHeld }) }
}

/**
 * Refuses what a picture asks of a run that the run does not have.
 * @throws ExportError for a piece of work that cannot be followed and for a step that is not there
 */
function heldAgainstRun(staged: StagedRun, scenario: Scenario, view: UiFactoryView, work: UiFollow | null, beat: number, workWritten: unknown): void {
  // A piece of work the run does not have (a number past the last, the lead of a tour) cannot be followed:
  // the picture would be of the stage with nothing followed, and nobody would be told.
  if (work !== null && workToFollow(staged.reader.cases(), work, staged.run.ended) === undefined) {
    const asked = workAsked(staged.run, staged.reader, work)
    throw new ExportError(`"options.work" ${show(workWritten)} names no piece of work of this run to follow.${'none' in asked ? ` ${asked.none}` : ''}`)
  }
  // A step that is not there has no picture: the app would stop at the last one and nobody would be told.
  // While a piece of work is followed the steps are its own hops, as on the stage. The first step is
  // always let through (a run in which nothing travels is still a stage to look at), and so is any step
  // of a run too large to count here (the app works it out in less detail).
  const followed = work === null ? undefined : followedOn(staged, scenario, view, work)
  const steps = stepsOn(staged, followed)
  if (beat > 0 && !staged.light && beat >= steps) {
    throw new ExportError(noStepThere('"options.beat"', beat, scenario, steps, followed, '. Leave "options.beat" out for a picture of the stage'), 400, { steps, following: followed?.name })
  }
}

/** What the file of an entry of an AI factory is named after, as the app names it (13: "after the scenario"). */
function entryName(what: Exclude<ExportWhat, 'diagram' | 'document' | 'recording'>, doc: ArchDocument, scenario: Scenario | null): string {
  if (what === 'factory' || scenario === null) return doc.name
  const name = scenario.name.trim()
  const named = name === '' || name.toLowerCase() === doc.name.trim().toLowerCase() ? doc.name : `${doc.name} - ${name}`
  return what === 'story' ? named : `${named} - ${what}`
}

/** The format and the options that an export asks, read before anything else. @throws ExportError for a format or options that are none */
function requestRead(format: unknown, options: ExportRequestOptions): { format: ExportFormat; options: ExportRequestOptions } {
  if (!isExportFormat(format)) {
    throw new ExportError(`"format" must be one of ${Object.keys(EXPORT_FORMATS).join(', ')}; got ${show(format)}.`)
  }
  if (typeof options !== 'object' || options === null || Array.isArray(options)) throw new ExportError('"options" must be an object.')
  const read = cameraRead(options)
  if ('refused' in read) throw new ExportError(read.refused)
  return { format, options: read.options }
}

/** The drawing of an export made ready, with what its options ask of it. */
interface Readied<What extends ExportWhat = ExportWhat> {
  doc: ArchDocument
  phase: Phase | null
  /** The work that laying the layers apart took, in milliseconds: the laying out of the file has done that much when it begins. */
  apartTook: number
  inHand: Awaited<ReturnType<typeof withStoredPictures>>
  /** The shapes that the picture is framed on; none: the whole drawing. */
  focus: Set<string>
  what: What
  /** The option of a run that the request gives, where it gives one. */
  given: (typeof RUN_OPTIONS)[number] | undefined
  only: ReturnType<typeof onlyAsked>
  filmed: Film | null
  /** The map that the definition file is written by: asked where the definition is, null for every other export. */
  definitionMap: DefinitionMap | null
}

/** A drawing made ready for an export that is drawn. */
interface ToDraw extends Readied<Exclude<ExportWhat, 'document'>> {
  /** What a film of a recording is of, as it was chosen or read here, with the sentence that says so. Absent: the export is of no recording. */
  recording?: RecordingFilmed
}

/** The writer of a text of a run: it hands out the runs that it needs and comes to the file. */
type TextOfRun = () => Generator<RunWanted, ExportedFile, RunWorked>

/** @throws ExportError for a "runNumbers" that is no yes or no, and for a no beside a file that is the numbers of its run or that has no run */
function runNumbersChecked({ runNumbers }: ExportRequestOptions, what: ExportWhat): void {
  if (runNumbers !== undefined && typeof runNumbers !== 'boolean') throw new ExportError('"options.runNumbers" must be true or false.')
  if (runNumbers === false && !['diagram', 'story', 'movie'].includes(what)) throw new ExportError(NUMBERS_ARE_THE_RUN)
}

/**
 * What an export comes to before any run is worked out: the file itself of a text that needs no run (the design
 * document, the factory as text, the list of the recordings that `kept` holds), the writer of a text of a run, or
 * the drawing as it was made ready, to be drawn: for a film of a kept recording with the recording that was chosen.
 * @throws ExportError for an option that a text does not take
 */
function textOrDrawing(ready: Readied, format: ExportFormat, options: ExportRequestOptions, kept: KeptBy): ExportedFile | TextOfRun | ToDraw {
  const { doc, what, given, definitionMap } = ready
  // Every text of the table is written here, with no browser.
  const asText = (words: string, filename: string): ExportedFile => {
    const said = pictureOptionsUnused(options, format)
    return { bytes: new TextEncoder().encode(words), mime: EXPORT_FORMATS.md.mime, filename, renderer: 'node', ...(said.length > 0 ? { said: said.join(' ') } : {}) }
  }
  // Named as the app names the file that it saves. Its own sentence refuses a diagram inside, with every other option.
  if (what === 'document') return asText(documentText(doc, besideDocument(options, given)), documentFileName(doc.name, 'md'))
  // The file that the app saves, to the byte and by its name. Its own sentence refuses every option.
  if (definitionMap !== null) return definitionFile(doc, besideDefinition(options, given), definitionMap)
  runNumbersChecked(options, what)
  // The file is named after the drawing, as every export names its file; the text itself holds no letter of that name.
  if (what === 'recording' && format === 'md') return asText(recordingsText(doc.name, besideRecordings(options, given), kept), exportFileName(`${doc.name} - recordings`, 'md'))
  if (what === 'recording') return { ...ready, what, recording: recordingFilmed(doc, format, options, given, kept) }
  if (what !== 'diagram' && options.diagram !== undefined) throw new ExportError(`${isOrAre(what)} of the main diagram and the run on it: leave "options.diagram" out.`)
  if (what === 'diagram' || format !== 'md') return { ...ready, what }
  const scenario = what === 'factory' ? null : scenarioOf(doc, options.scenario)
  projectionChecked(options, what, format, doc.views)
  const filename = exportFileName(entryName(what, doc, scenario), 'md')
  // The factory as text is of the drawing alone and is written at once; a text of a run waits its turn in the line of runs.
  if (what === 'factory' || scenario === null) return asText(asPlainBlock(describeFactory(doc)), filename)
  return function* () {
    const words = yield* factoryText(doc, what, scenario, options)
    // The story is a list in Markdown and is its own file. The results, the trace and the bottleneck say the names
    // of the drawing as they were typed: the file of each is that text in one fenced block of plain text.
    return asText(what === 'story' ? words : asPlainBlock(words), filename)
  }
}

/** What an export has in hand once the runs of its text are worked out: the file of a text, else the drawing made ready, to be drawn. */
function* afterRuns(made: ExportedFile | TextOfRun | ToDraw): Generator<RunWanted, ExportedFile | ToDraw, RunWorked> {
  return typeof made === 'function' ? yield* made() : made
}

/**
 * What a text of a run comes to, whose writer hands out the runs it needs: worked out as a request for a run is
 * (a place in the line of runs, its turn, slices against the one working time of a request), so that the server
 * answers others meanwhile.
 *
 * In the place that the asker holds in that line where they hold one; else in one taken and given back here.
 *
 * @throws LineFullError at once where the line of runs is full and the asker holds no place
 */
async function workedOutFor<Made>(gone: (() => boolean) | undefined, place: Place | undefined, begin: () => Generator<RunWanted, Made, RunWorked> | Promise<Generator<RunWanted, Made, RunWorked>>): Promise<Made> {
  const made = await workedOutInSlices(begin, { ...(gone ? { gone } : {}), ...(place ? { place } : {}) })
  if (made === null) throw askerGone()
  return made
}

/**
 * What an asker is told where the working time of its request ran out before the run that it asked a step or a
 * piece of work of was whole: nothing was held against that run.
 */
export const RUN_NOT_HELD = `The run takes more than ${REQUEST_SECONDS} seconds to work out here, so the step and the piece of work that were asked for were not checked against it.`

/** `RUN_NOT_HELD` of a run that ended too big at a bound of its size: it names the bound, and nothing was held against that run either. */
export function runEndedEarly(run: FactoryRun): string {
  return `${whyCut(run.outgrew, 'this').slice(0, -1)}, so the step and the piece of work that were asked for were not checked against it.`
}

/**
 * The staged run of a request of the server, in the place that the request holds in the line of runs: worked out
 * in its turn, a slice at a time, against the working time of the request. Null where that time ran out before
 * the run was whole: nothing is counted of such a run.
 */
export async function stagedRunInTurn(place: Place, document: ArchDocument, scenario: Scenario, part: 'lead' | 'load', whatIf: WhatIf | null = null): Promise<StagedRun | null> {
  const staged = await workedOutFor(undefined, place, () => stagedRunAsking(document, scenario, part, whatIf))
  const { most, spent } = place.worked.time
  return staged.run.stopped === 'tooBig' && spent() > most ? null : staged
}

/** Who asks for a picture: `gone` answers yes once they went away; `place` is the place that they hold in the line of runs already. */
interface PictureAsker {
  gone?: () => boolean
  place?: Place
}

/**
 * The run that a picture is held against, in the asker's place in the line of runs, else in one taken here.
 * The place is given back with the run: the browser that draws the picture has a line of its own.
 */
async function stagedRunOfPicture(asker: PictureAsker, document: ArchDocument, scenario: Scenario, part: 'lead' | 'load', whatIf: WhatIf | null): Promise<StagedRun | null> {
  const place = asker.place ?? placeInLine(asker.gone)
  try {
    return await stagedRunInTurn(place, document, scenario, part, whatIf)
  } finally {
    place.leave()
  }
}

/** A run of a scenario worked out here, with the graph it ran on and its reader. `light`: it outgrew the engine's limits and was worked out in less detail. */
export interface StagedRun {
  graph: FactoryGraph
  run: FactoryRun
  reader: RunReader
  light: boolean
}

/**
 * The run a tab has on its stage for a scenario (2.3): one part of it, and one of its what-ifs laid in for the
 * whole run, as the app asks for a run of one. Worked out here with the engine alone, so that what is asked of
 * a picture or of a tab (a step, a piece of work) can be held against the same record before a browser is
 * asked. A run that ended too big at a bound of its size is worked out again in less detail, as the stage does,
 * and that record stands: the first is handed in read down to what it came to, so that one record is in hand at a time. A run that
 * the working time of the request cut stands as it is: no run comes further in that time.
 * Each run it needs is handed out to whoever works them out, a slice at a time against the working time of a
 * request.
 */
function* stagedRunAsking(document: ArchDocument, scenario: Scenario, part: 'lead' | 'load', whatIf: WhatIf | null = null): Generator<RunWanted, StagedRun, RunWorked> {
  const graph = readFactory(flattenToRoot(document))
  const wanted = onStage(graph, scenario, part, whatIf)
  const first = yield { ...wanted, down: { outgrown: (record) => readDown(record, graph, NOTHING_ASKED) } }
  const light = !('spans' in first)
  const run = light ? recordOf(yield inLessDetail(wanted)) : first
  return { graph, run, reader: readRun(run, graph), light }
}

/** The run of one part of a scenario as a stage has it, with one of its what-ifs laid in for the whole run: what is asked of whoever works it out. */
function onStage(graph: FactoryGraph, scenario: Scenario, part: 'lead' | 'load', whatIf: WhatIf | null): RunWanted {
  const options: SimulateOptions = whatIf ? { part, whatIf: whatIf.id, extra: { changes: whatIf.changes.map(({ from: _from, until: _until, ...change }) => change) } } : { part }
  return { graph, scenario, options }
}

/** The same run, wanted in less detail. */
function inLessDetail(wanted: RunWanted): RunWanted {
  return { ...wanted, options: { ...wanted.options, detail: 'light' } }
}

/**
 * The run with no what-if that a text sets beside its own, as a stage has it, read down to what the text says of
 * it. Where it ended too big it is worked out again in less detail: of the two the one that came further, the
 * first where the second came less far.
 */
function* besideAsking(graph: FactoryGraph, scenario: Scenario, part: 'lead' | 'load', down: AskedOfRecord): Generator<RunWanted, ReadDown, RunWorked> {
  const wanted: RunWanted = { graph, scenario, options: { part }, down }
  const full = readOf(yield wanted)
  const less = cutShort(full) ? readOf(yield inLessDetail(wanted)) : null
  return less !== null && less.ended >= full.ended ? less : full
}

/**
 * What a text of `run` made with a what-if sets beside it: the run with no what-if read down to `down`, or why
 * the two are not compared. A run that ended too big is no figure to set beside another, and beside such a run
 * nothing is worked out: the text says so instead.
 */
function* besideNoWhatIf(run: FactoryRun, graph: FactoryGraph, { scenario, part, whatIf }: Pick<TextAsked, 'scenario' | 'part' | 'whatIf'>, down: AskedOfRecord): Generator<RunWanted, { was: ReadDown | null; apart: string | null }, RunWorked> {
  const beside = whatIf && !cutShort(run) ? yield* besideAsking(graph, scenario, part, down) : null
  const apart = whatIf ? whyApart(run, beside) : null
  return { was: apart === null ? beside : null, apart }
}

/**
 * The piece of work a stage follows once it is asked to follow one (12.3, `work`), found in the run by the rule
 * a tab finds it by (`workToFollow`); undefined when nothing is followed then: the run has no such piece of
 * work, or the stage is Story's. A told story is its own follow: Story puts back any piece of work of a
 * scenario with steps, and of one without steps the lead, which it follows anyway, and goes on telling.
 */
export function followedOn(staged: StagedRun, scenario: Scenario, view: UiFactoryView | undefined, follow: UiFollow): CaseSummary | undefined {
  const work = workToFollow(staged.reader.cases(), follow, staged.run.ended)
  return work !== undefined && view === 'story' && (scenario.steps.length > 0 || work.lead) ? undefined : work
}

/**
 * How many steps a stage has for a run, as the app's store counts them: the hops of the piece of work that is
 * followed; with nothing followed the run's own (the steps of a told scenario, else the hops of its first piece
 * of work).
 */
export function stepsOn(staged: StagedRun, followed?: CaseSummary): number {
  return (followed === undefined ? staged.reader.beats() : staged.reader.beats({ case: followed.case })).length
}

/**
 * Why a step is not there, for whoever counts steps from 0 (`field` is the field as its caller writes it):
 * how many the run has, or, while a piece of work is followed, how many hops that piece of work has.
 */
export function noStepThere(field: string, beat: number, scenario: Scenario, steps: number, followed?: CaseSummary, instead = ''): string {
  const counted = `and ${field} counts them from 0: ${steps === 1 ? 'the only one is 0' : `0 to ${steps - 1}`}`
  const there =
    followed !== undefined
      ? `${show(followed.name)} is followed, and the steps are then its own hops: ${steps === 0 ? 'it has none' : `${steps} of them, ${counted}`}`
      : steps === 0
        ? `no work travels in its run, so it has no steps${instead}`
        : `its run has ${steps} ${steps === 1 ? 'step' : 'steps'}${scenario.steps.length > 0 ? '' : ' (the hops of its first piece of work)'}, ${counted}`
  return `${field} ${beat} is not a step of ${show(scenario.name)}: ${there}.`
}

/**
 * The story, the results, the trace (13) or the bottleneck (ai-factory-toc.md, T8.2): Markdown, each by the one
 * function that writes it for the app too, on a run of the engine that is handed out to whoever asks. The
 * story is of the lead; the results of the load; the bottleneck and the trace of the load when the scenario has
 * one, else of its one piece of work (of which the bottleneck's text says what holds it, as the card and a run's
 * text do), unless `part` says otherwise. With a what-if the results and the bottleneck stand beside the same run
 * without it. A trace is of the piece of work `work` names, else one line for each. The bottleneck lists what
 * was tried: every what-if of the scenario, each a run handed out too (`whatWasTriedAsking`). A run that ended too
 * big, whatever it outgrew, is set beside no other and is no row of what was tried: the text says in its place
 * that the two were not compared, or what was not tried, and why (src/api/runCut).
 *
 * A run that ended too big at a bound of its size is worked out again in less detail, as the stage does, and the
 * text is of the one that came further, the first where the second came less far. One record is in hand at a
 * time: the door hands the first in read down with its finished text, which is what is kept of it meanwhile.
 */
export function* factoryText(doc: ArchDocument, what: TextOfARun, scenario: Scenario, options: ExportRequestOptions): Generator<RunWanted, string, RunWorked> {
  const whatIf = whatIfOf(scenario, options.whatIf)
  // The bottleneck is of the part the Bottleneck view plays, as the browser's export takes it: the load where the
  // scenario has one, else its one piece of work, of which the export says what the card and the run's text
  // say. A tour has no lead: nothing arrives in it, and its text stays the verdict's own sentence (T4.1, row 2).
  const part = partOf(doc, options.part) ?? (what === 'story' ? 'lead' : what === 'results' || hasLoad(scenario) || (what === 'bottleneck' && isTour(scenario)) ? 'load' : 'lead')
  const graph = readFactory(flattenToRoot(doc))
  const wanted = onStage(graph, scenario, part, whatIf)
  const write: Writer = (run) => textOf(run, graph, { doc, what, scenario, options, part, whatIf })
  const first = yield { ...wanted, down: { outgrown: (record) => keptWithText(record, graph, write) } }
  if ('spans' in first) return yield* write(first)
  const less = recordOf(yield inLessDetail(wanted))
  if (less.ended >= first.ended) return yield* write(less)
  if (!hasText(first)) throw new TypeError('The first run of a text was handed in read down without its text.')
  if (typeof first.said === 'string') return first.said
  throw first.said
}

/** The texts that are written of a run. */
type TextOfARun = Exclude<ExportWhat, 'diagram' | 'document' | 'factory' | 'recording'>

/** Writes the text of a run, handing out the runs that it sets beside it. */
type Writer = (run: FactoryRun) => Generator<RunWanted, string, RunWorked>

/**
 * What a text keeps of a run that ended too big at a bound of its size while that run is worked out again in less
 * detail: what the run came to, and its whole text or the refusal that it gave in place of one.
 */
interface KeptWithText extends ReadDown {
  said: string | ExportError
}

const hasText = (kept: ReadDown): kept is KeptWithText => 'said' in kept

/** `run` read down with its text. Beside a run that ended too big the writer asks for no other, so the text is whole at once. */
function keptWithText(run: FactoryRun, graph: FactoryGraph, write: Writer): KeptWithText {
  const came = readDown(run, graph, NOTHING_ASKED)
  try {
    const written = write(run).next()
    if (!written.done) throw new TypeError('The text of a run that ended too big asked for another run.')
    return { ...came, said: written.value }
  } catch (refused) {
    if (!(refused instanceof ExportError)) throw refused
    return { ...came, said: refused }
  }
}

/** What a text of a run is asked with: the drawing, which text, and the run that it is of. */
interface TextAsked {
  doc: ArchDocument
  what: TextOfARun
  scenario: Scenario
  options: ExportRequestOptions
  part: 'lead' | 'load'
  whatIf: WhatIf | null
}

/** The text of `run`, by the one function that writes each for the app too. @throws ExportError where the run gives no such text */
function* textOf(run: FactoryRun, graph: FactoryGraph, { doc, what, scenario, options, part, whatIf }: TextAsked): Generator<RunWanted, string, RunWorked> {
  // Of a run that the working time cut before anything arrived there is nothing to tell but that.
  if (cutBeforeAnyArrived(run)) return `${whyCut(run.outgrew, 'this')}\n`
  const reader = readRun(run, graph)
  if (what === 'story') return storyScript(buildStoryboard(doc, graph, run, reader, reader.beats(), options.runNumbers !== false))
  if (what === 'results') {
    // What is worth a look is one list wherever it is shown whole (ai-factory-toc.md, T6.2):
    // the bottleneck of the load written of is handed to the results, as the browser's export hands it
    // (the one rule, with the verdict of the run alone), so that the results, the trace, a run's text and the
    // bottleneck's document list the same findings. Never of one piece of work: no bottleneck is read from it (T4.3).
    const constraint = hasLoad(scenario) && run.part === 'load' && run.totals.started > 0 ? constraintOf(run, graph, reader, verdict(run, graph, reader)) : null
    const { was, apart } = yield* besideNoWhatIf(run, graph, { scenario, part, whatIf }, NOTHING_ASKED)
    const results = resultsText(run, graph, reader, { was, whatIf, doc, ...(constraint ? { constraint } : {}) })
    return withUnreached(results, { compared: apart, checked: whyUnchecked(run) })
  }
  if (what === 'bottleneck') {
    // The one writer of the export (T8.2), for a person: the verdict as the results say it, beside the run with no what-if.
    // Of a load made with a what-if, set beside the same load with no what-if: how many stood in line at the end
    // of each, at the shape work waited at for longest in this one, so that a line that moved is said with both
    // counts, as the card and a run's text say it (the browser's export hands the same). The other run is read
    // down to that count and its bottleneck, and its record is let go before what was tried is worked out.
    const longest = run.totals.bottleneck
    const load = run.part === 'load'
    const { was, apart } = yield* besideNoWhatIf(run, graph, { scenario, part, whatIf }, { constraint: load, lineAt: load && run.whatIf ? longest : null })
    const lines = was && was.inLine !== null && longest !== null ? { now: inLineAt(run, graph, reader, longest, run.ended), was: was.inLine } : null
    const { rows: trials, why } = yield* whatWasTriedAsking(doc, scenario, run, { whatIf, was })
    const words = bottleneckDocument(run, graph, reader, verdict(run, graph, reader, was), { doc, scenario, trials, ...(lines ? { lines } : {}) })
    // A run of which its writer says nothing has no file: an empty one would say so to nobody.
    if (words.trim() === '') throw new ExportError(`There is nothing to say about the bottleneck of ${show(scenario.name)} in this run, so there is no file to make.`)
    return withUnreached(words, { compared: apart, tried: why })
  }
  const work = workOf(options.work)
  // The bottleneck of a load's record is handed in, as the app's own trace has it (the
  // chapter "What work waits for"): the findings about it follow the others under "Worth a look".
  const held = run.part === 'load' && run.totals.started > 0 ? { constraint: constraintOf(run, graph, reader, verdict(run, graph, reader)) } : {}
  if (work === null) return traceText(run, graph, reader, null, held)
  // The piece of work a trace is asked of, by the rule the run's own text follows; where there is none, its sentence.
  const asked = workAsked(run, reader, work)
  if ('none' in asked) throw new ExportError(`"options.work" ${show(options.work)} names no piece of work of this run. ${asked.none}`)
  return traceText(run, graph, reader, asked.work.case, held)
}

/**
 * Why an option has no place beside the design document, in one sentence; null where none was given. The document
 * tells every scenario, every layer and every diagram inside, so it takes none: an option of a run is refused in
 * the words of a run, any other key that holds a value in the words of the whole drawing.
 */
function besideDocument(options: ExportRequestOptions, ofARun: (typeof RUN_OPTIONS)[number] | undefined): string | null {
  if (ofARun !== undefined) return `The design document tells every scenario of the drawing, each as the document runs it: leave "options.${ofARun}" out.`
  const other = optionBesideWhat(options)
  return other === undefined ? null : `The design document tells the whole drawing as text, every layer and every diagram inside it, and takes no option: leave ${other} out.`
}

/**
 * Why an option has no place beside the definition, in one sentence; null where none was given. The file is of the
 * main diagram and of the whole drawing whichever is asked. A tick is not answered here: one that is false asks
 * nothing, and one that is true is refused in its own sentence (`noTickBeside`), after an option that is read
 * against the drawing and before any other.
 */
function besideDefinition(options: ExportRequestOptions, ofARun: (typeof RUN_OPTIONS)[number] | undefined): string | null {
  if (ofARun !== undefined) return `The definition is of the drawing and of no run: leave "options.${ofARun}" out.`
  const other = optionBesideWhat(options, FILM_TICK_NAMES)
  return other === undefined ? null : `The definition is written from the main diagram of the whole drawing and takes no option: leave ${other} out.`
}

/** What this door says where the writer fails on a drawing: nothing of the fault and nothing of the drawing. */
const DEFINITION_NOT_WRITTEN = 'The definition of this drawing could not be written.'

/**
 * The definition file of the drawing as the app saves it: the same bytes under the same name, and with it how
 * much it holds and what of the drawing is not in it.
 * @throws ExportError for an option beside it, and in the sentence of the writer where it writes no file
 */
function definitionFile(doc: ArchDocument, beside: string | null, map: DefinitionMap): ExportedFile {
  if (beside !== null) throw new ExportError(beside)
  let written: ReturnType<typeof definitionFileOf>
  try {
    written = definitionFileOf(doc, map)
  } catch {
    throw new ExportError(DEFINITION_NOT_WRITTEN)
  }
  if ('refused' in written) throw new ExportError(written.refused)
  const { extension, mime } = EXPORT_FORMATS.yaml
  return { bytes: new TextEncoder().encode(written.text), mime, filename: exportFileName(written.factory, extension), renderer: 'node', said: saidWithFile(written).join('\n') }
}

/** The first key beside `what` and those that are `taken` that holds a value, as a refusal says an option; undefined where there is none. */
function optionBesideWhat(options: ExportRequestOptions, taken: readonly string[] = []): string | undefined {
  const other = Object.entries(options).find(([key, value]) => key !== 'what' && !taken.includes(key) && value !== undefined)?.[0]
  return other === undefined ? undefined : show(`options.${other}`)
}

/**
 * Why an option has no place beside the list of kept recordings, in one sentence; null where none was given. The
 * list is of every recording that the folder keeps of the drawing, so it takes none, as the design document
 * takes none: an option of a run is refused in the words of a run, any other key that holds a value by its name.
 */
function besideRecordings(options: ExportRequestOptions, ofARun: (typeof RUN_OPTIONS)[number] | undefined): string | null {
  if (ofARun !== undefined) return `${THE_LIST_OF_RECORDINGS} is of the drawing, not of a run: leave "options.${ofARun}" out.`
  const other = optionBesideWhat(options)
  return other === undefined ? null : `${THE_LIST_OF_RECORDINGS} takes no option: leave ${other} out.`
}

/**
 * The kept recordings of a drawing of this name as text (./recordingsOfDrawing.ts). Refused, each in one sentence
 * and before the folder is looked at: an exporter that keeps none, a server that answers other computers, and an
 * option beside the list (`beside`).
 * @throws ExportError
 */
function recordingsText(drawing: string, beside: string | null, kept: KeptBy): string {
  const folder = folderListed(kept)
  if ('refused' in folder) throw new ExportError(folder.refused, folder.status)
  if (beside !== null) throw new ExportError(beside)
  return recordingsListed(folder.dir, drawing)
}

/**
 * The ticks of "The recording" in the Export window that a film of a kept recording takes, by the names that the
 * window hands the film (`FILM_TICKS` of ../src/export/keptRecordingFilm.ts, which a row holds this list equal
 * to), each with what was not recorded where a film cannot show it, in the words of the window.
 */
const FILM_TICKS = { hover: ['hover'], pointer: ['pointer movement'], canvasTools: ['grid', 'selection', '3D view'], labels: ['phase', 'command'] } as const
type FilmTick = keyof typeof FILM_TICKS
const FILM_TICK_NAMES = Object.keys(FILM_TICKS) as FilmTick[]

/** What a film of a kept recording takes beside `what`: the name of the recording, the bound of time of every export that a browser makes, and the ticks. */
const FILM_OF_RECORDING_TAKES: readonly string[] = ['take', 'timeout', ...FILM_TICK_NAMES]

/** The one tick that is on where it is left out, as in the window: every other is off. */
const ON_LEFT_OUT: FilmTick = 'hover'

/** What a film of a kept recording was asked to show, each list in the order of the ticks. */
interface TicksAsked {
  /** Every tick that is on: the film shows these and no other. */
  readonly on: readonly FilmTick[]
  /** The ticks that whoever asked named to change the film: a page whose build does not know one of them makes no film. */
  readonly named: readonly FilmTick[]
}

/**
 * The ticks that a film of a kept recording was asked with; null where nothing was asked, and the page then films
 * as it does for a server without ticks. Each is true or false. One that is false is one left out, but for the
 * hover, which false turns off.
 * @throws ExportError where a tick holds anything else, by its name: nothing of what was sent is said back.
 */
function ticksAsked(options: ExportRequestOptions): TicksAsked | null {
  const wrong = FILM_TICK_NAMES.find((tick) => options[tick] !== undefined && typeof options[tick] !== 'boolean')
  if (wrong !== undefined) throw new ExportError(tickIsTrueOrFalse(wrong))
  const named = FILM_TICK_NAMES.filter((tick) => options[tick] === true || (tick === ON_LEFT_OUT && options[tick] === false))
  if (named.length === 0) return null
  return { on: FILM_TICK_NAMES.filter((tick) => options[tick] ?? tick === ON_LEFT_OUT), named }
}

/** What a tick that holds neither true nor false is refused with, by its name: nothing of what was sent is said back. */
const tickIsTrueOrFalse = (tick: FilmTick): string => `${show(`options.${tick}`)} must be true or false.`

/** The option that says how the labels of a picture are drawn, by the name that a drawing keeps it under. */
const LABELS_OF_A_PICTURE = 'labelMode' satisfies keyof ArchDocument['settings']

/**
 * The ticks beside an export that is no film of a kept recording, which has nothing to show for them. One that is
 * false asks nothing, as one left out. The first of the list that holds anything else is refused by its name: one
 * that is true in a sentence that says what it goes with, any other value as the film refuses it. `labels` is also
 * the text of a 3D model of the diagram: true is left to the model there; a picture that the page draws (of the
 * diagram, of the results or of a movie) is told the option that it takes for its labels (a picture as svg is
 * written the same however they are asked).
 * @throws ExportError: nothing of what was sent is said back.
 */
function noTickBeside(what: ExportWhat, format: ExportFormat, options: ExportRequestOptions): void {
  const model = what === 'diagram' && format === 'glb'
  const stray = FILM_TICK_NAMES.find((tick) => options[tick] !== undefined && options[tick] !== false && !(model && tick === 'labels' && options[tick] === true))
  if (stray === undefined) return
  if (options[stray] !== true) throw new ExportError(tickIsTrueOrFalse(stray))
  const alsoWith = stray === 'labels' ? ' and with a 3D model of the diagram' : ''
  const instead = stray === 'labels' && PICTURES.includes(format) ? `, or say how the labels of a picture are drawn with ${show(`options.${LABELS_OF_A_PICTURE}`)}` : ''
  throw new ExportError(`${show(`options.${stray}`)} goes with the film of a kept recording${alsoWith} alone: leave it out${instead}.`)
}

/** Words as a list in a sentence: "a", "a or b", "a, b or c". */
const inWords = (words: readonly string[], last: 'and' | 'or'): string => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} ${last} ${words[words.length - 1]}`)

/**
 * Of what the page said back beside the film, the ticks asked true by name that the recording does not hold: of
 * one that is on because it was left out nothing is said. The page says it of a recording that anyone may have
 * laid in the folder: each such name of this server's own list is looked for in it, and nothing else of it is read.
 */
function ticksNotRecorded({ on, named }: TicksAsked, saidBack: unknown): FilmTick[] {
  return Array.isArray(saidBack) ? named.filter((tick) => on.includes(tick) && saidBack.includes(tick)) : []
}

/**
 * The sentence behind the one that names the recording, where the film shows not every tick that was asked:
 * which options are not in the video, and why, in the reasons of the Export window. Nothing where none is missing.
 */
function notInVideo(missing: readonly FilmTick[]): string[] {
  if (missing.length === 0) return []
  const options = inWords(missing.map((tick) => show(`options.${tick}`)), 'and')
  const reasons = inWords(missing.flatMap((tick) => FILM_TICKS[tick]), 'or')
  return [`${options} ${missing.length === 1 ? 'is' : 'are'} not in the video: no ${reasons} was recorded.`]
}

/** What a film of a script takes beside `what`: the script, the length of the film in seconds, the size of the page that films it, and the bound of time of every export that a browser makes. */
const FILM_OF_SCRIPT_TAKES = ['script', 'duration', 'viewport', 'timeout']

/** What `viewport` holds beside a script, in the one sentence that answers every other form of it. */
const VIEWPORT_OF_SCRIPT_HOLDS = '"options.viewport" beside a script holds "width" and "height", each a number of pixels, and nothing else.'

/** The size of a picture or of a clip, which a film of a script does not take: who sends one is told where the size of the video goes. */
const SIZE_OF_A_PICTURE = [show('options.width'), show('options.height')]

/**
 * Whether a viewport beside a script has the form that is taken: `width` and `height` alone, each a number where
 * it stands. `stageSize` then holds each side to its bounds.
 */
function viewportOfScriptFormed(viewport: unknown): boolean {
  if (typeof viewport !== 'object' || viewport === null || Array.isArray(viewport)) return false
  return Object.entries(viewport).every(([key, side]) => (key === 'width' || key === 'height') && (side === undefined || (typeof side === 'number' && Number.isFinite(side))))
}

/**
 * What a film of a recording is of: a kept recording by the name that the server gave it, with the ticks that it
 * was asked with (null: none), or a script as it was read; with the sentence that says which. `notRecorded`: of
 * the ticks asked true, those that the recording does not hold. It is empty until the page has filmed the recording, which writes it.
 */
type RecordingFilmed = ({ take: string; ticks: TicksAsked | null; notRecorded: FilmTick[] } | { script: TakeScript }) & { said: string }

/**
 * The longest recording that is filmed as a gif, in seconds: what the app's own films say (`storyLimit` of
 * src/export/filmLimits.ts, which a row holds this one equal to). The page that films refuses a longer one again,
 * by the recording itself, and its refusal bears 400: whoever asked is answered that sentence alone.
 */
const GIF_SECONDS = 60

/**
 * The kept recording of a drawing of this name that a film is of, chosen before a browser is asked, with the
 * sentence that names it (./recordingsOfDrawing.ts). Refused, each in one sentence of the server's own. Before
 * the folder is looked at: an exporter that keeps none and a server that answers other computers; an option
 * beside the film, which shows the recording as it was recorded; a tick that is not true or false; a take that
 * is no name of a recording. Then
 * the folder is looked at once: a name of nothing kept, no recording of the drawing where none is named, and a
 * gif of a recording whose head says more than `GIF_SECONDS`. With a script, never together with a take, the film
 * is of the script (`scriptFilmed`) and the folder is not looked at; a viewport beside it that has not the form
 * that is taken is refused before the script is read.
 * @throws ExportError
 */
function recordingFilmed(doc: ArchDocument, format: ExportFormat, options: ExportRequestOptions, ofARun: (typeof RUN_OPTIONS)[number] | undefined, kept: KeptBy): RecordingFilmed {
  const folder = folderListed(kept)
  if ('refused' in folder) throw new ExportError(folder.refused, folder.status)
  const { take, script } = options
  if (take !== undefined && script !== undefined) throw new ExportError('A film is of a kept recording ("options.take") or of a script ("options.script"): leave one of the two out.')
  const shows = script === undefined ? 'A film of a kept recording shows the recording as it was recorded' : 'A film of a script shows what its steps do'
  if (ofARun !== undefined) throw new ExportError(`${shows}, not a run: leave "options.${ofARun}" out.`)
  const other = optionBesideWhat(options, script === undefined ? FILM_OF_RECORDING_TAKES : FILM_OF_SCRIPT_TAKES)
  if (other !== undefined) throw new ExportError(`${shows}: leave ${other} out${script !== undefined && SIZE_OF_A_PICTURE.includes(other) ? ', and send the size of the video as "options.viewport" with "width" and "height"' : ''}.`)
  if (script !== undefined) {
    if (options.viewport !== undefined && !viewportOfScriptFormed(options.viewport)) throw new ExportError(VIEWPORT_OF_SCRIPT_HOLDS)
    return scriptFilmed(doc, format, script, options.duration)
  }
  const drawing = doc.name
  const ticks = ticksAsked(options)
  if (take !== undefined && !(typeof take === 'string' && isTakeName(take))) throw new ExportError('"options.take" must be the name that the list of kept recordings gives a recording.')
  const chosen = recordingToFilm(listTakes(folder.dir), drawing, take)
  if ('refused' in chosen) throw new ExportError(chosen.refused, chosen.status)
  if (format === 'gif' && chosen.take.ms > GIF_SECONDS * 1000) throw new ExportError(`A recording of more than ${GIF_SECONDS} seconds is not filmed as a gif: ask for mp4 or webm.`)
  return { take: chosen.take.take, ticks, notRecorded: [], said: chosen.said }
}

/**
 * The script that a film is made of, read whole against the drawing before a browser is asked, with the sentence
 * of the answer: how long the film is and how many steps it has. The folder of recordings is not looked at:
 * nothing of a script is kept. Refused in the one sentence of the reader (../src/api/takeScript.ts).
 * @throws ExportError
 */
function scriptFilmed(doc: ArchDocument, format: ExportFormat, sent: unknown, duration: unknown): RecordingFilmed {
  const script = readScript(doc, sent, { duration, gif: format === 'gif' })
  if ('refused' in script) throw new ExportError(script.refused)
  const steps = script.steps.length
  return { script, said: `The film is of a recording that this script made: ${(script.ticks / SCRIPT_TICKS_A_SECOND).toFixed(1)} s, ${steps} ${steps === 1 ? 'step' : 'steps'}. It is not kept.` }
}

/**
 * Refuses a projection that is no word of the two, or that this file cannot take: asked before anything is made,
 * a text too. Nothing of what was sent is said back.
 */
function projectionChecked(options: ExportRequestOptions, what: ExportWhat, format: ExportFormat, views: readonly SavedView[]): void {
  if (options.projection === undefined) return
  if (!isProjection(options.projection)) throw new ExportError('"options.projection" must be "perspective" or "orthographic".')
  // No field is named: the view is "mode" over the API, --view on the command line and "view" in the MCP tools.
  if (options.projection === 'perspective' && isFlatView({ mode: options.mode, camera: options.view, views })) throw new ExportError('The flat view has no perspective: leave the projection out, or ask for the 3D view.')
  // A story and a movie bring cameras of their own, and a text, a flat drawing and a 3D model have none.
  if (!cameraDrawsFile(what, format, options.includeView)) throw new ExportError(PROJECTION_NEEDS_A_CAMERA)
}

/**
 * The design document of a drawing as text, made now (src/api/document: the one maker and its writer of
 * Markdown). It tells the whole drawing, every scenario (eight at the most) as the document runs it, so no option
 * has a place beside it: one that was given is refused. The document is made in this process, in one turn: a
 * drawing whose document would take more work than one request works out is refused before the maker is asked,
 * and the maker's runs are held to the same bound in the engine's own count (src/api/document/asks.ts). The
 * writer says a name as the drawing has it; an agent reads this text, so a mark of it that is not seen is
 * written out, as in every text of the doors.
 * @throws ExportError
 */
function documentText(doc: ArchDocument, beside: string | null): string {
  if (beside !== null) throw new ExportError(beside)
  const refused = documentRefused(doc)
  if (refused !== null) throw new ExportError(refused)
  try {
    return textSaid(documentMarkdown(designDocument(doc, { made: new Date().toISOString(), visitsAtMost: DOCUMENT_VISITS_AT_MOST })))
  } catch (error) {
    if (error instanceof DocumentOutgrown) throw new ExportError(OUTGREW)
    throw error
  }
}

/**
 * The size of the page that draws an export of a browser, in CSS pixels: its sides where none is asked, and the
 * least and the most that a side asked for is held to.
 */
export const STAGE_SIZE = { width: 1600, height: 1000, least: 200, most: PICTURE_MOST } as const

/**
 * The size that `options.viewport` asks, for a picture and for a film of a script alike: a side that is a number
 * is rounded and held to the bounds of `STAGE_SIZE`; any other side, and the side that is left out, is the side
 * where none is asked.
 */
function stageSize(viewport: ExportRequestOptions['viewport']): { width: number; height: number } {
  const side = (asked: unknown, usual: number): number =>
    typeof asked === 'number' && Number.isFinite(asked) ? Math.max(STAGE_SIZE.least, Math.min(STAGE_SIZE.most, Math.round(asked))) : usual
  return { width: side(viewport?.width, STAGE_SIZE.width), height: side(viewport?.height, STAGE_SIZE.height) }
}

/**
 * Chromium flags that give headless runs hardware WebGL where the platform has it, then the flags that a person
 * set, then those for the app's own address: of two switches of one name the browser keeps the last.
 */
function chromiumArgs(forApp: string[]): string[] {
  const extra = variableValue(process.env, 'CHROMIUM_ARGS')?.split(/\s+/).filter(Boolean) ?? []
  const gpu = process.platform === 'darwin' ? ['--use-angle=metal'] : []
  return [...gpu, '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', ...extra, ...forApp]
}

/**
 * The layers `options.layer` asked a picture for, as the flat exports take them: they draw layers asked for by
 * name alone, where a drawing with a hidden layer keeps its lines that fade toward it. By the time a picture is
 * drawn the others are hidden in the copy, so the visible layers are the ones asked for. Undefined: none was.
 */
function layersAsked(doc: ArchDocument, options: ExportRequestOptions): string[] | undefined {
  return options.layer === undefined ? undefined : doc.layers.filter((l) => l.visible).map((l) => l.id)
}

/**
 * The drawing with its layers laid apart, where the drawing asks for it and the file is made here, without a page: an
 * SVG and slides. Asked of the whole drawing, before a phase or a diagram inside is read out of it. One layer
 * asked for alone stays where it stands. The page lays the layers apart itself (src/store/apartOnStage.ts), so it is
 * handed the drawing as it stands. A flat picture of a phase is the exception: the page gets the shapes of that phase
 * alone, and the layers of every phase stand at the same places.
 */
function placedForTheFile(root: ArchDocument, format: ExportFormat, options: ExportRequestOptions): ArchDocument {
  const { what = 'diagram', layer } = options
  if (what !== 'diagram' || (layer !== undefined && [layer].flat().length === 1)) return root
  if (!Exporter.needsBrowser(format, options)) return format === 'json' ? root : laidApart(root)
  if (options.phase === undefined || !cameraDrawsFile(what, format, options.includeView)) return root
  return isFlatView(viewAsked(root, options)) ? laidApart(root) : root
}

/** The copy that `placedForTheFile` laid apart without its word that a page may name its layers, where the names were asked out of the file. A page that lays the layers apart itself is told by its job. */
function withLayerNames(placed: ArchDocument, asked: unknown): ArchDocument {
  if (asked !== false || placed.settings.layersApart) return placed
  const { laidApart: _named, ...bare }: ArchDocument & LaidCopy = placed
  return bare
}

/** The view and the camera that an export asks for, with the saved views of the diagram that it is of. */
function viewAsked(root: ArchDocument, options: ExportRequestOptions): Parameters<typeof isFlatView>[0] {
  const views = (typeof options.diagram === 'string' ? innerDiagram(root, options.diagram) : root)?.views ?? []
  return { mode: options.mode, camera: options.view, views }
}

/** The options of an export that take a picture in parts, as the API takes them: every door turns them into its own words. */
export const PARTS_OF_A_PICTURE = '"options.shapes" or "options.layer"'

/** The same for a picture that shows one layer alone: that layer is no smaller part of it. */
export const SHAPES_OF_A_PICTURE = '"options.shapes", some at a time'

/** The options that take a picture of this drawing in parts. A layer with nothing on it takes room in a 3D picture, and none in a flat one. */
function partsOf(doc: ArchDocument, flat: boolean): string {
  const layers = flat ? new Set(visibleNodes(doc).map(({ layerId }) => layerId)).size : doc.layers.filter(({ visible }) => visible).length
  return layers > 1 ? PARTS_OF_A_PICTURE : SHAPES_OF_A_PICTURE
}

/** The size of a picture that is fitted to what it shows, and the stage that it is taken of; null for any other file. */
const sizeOfFitted = (doc: ArchDocument, format: ExportFormat, options: ExportRequestOptions, bytes: Uint8Array): NamesPictured | null => ((options.framing ?? 'fit') === 'fit' ? sizeOfPicture(doc, format, options, bytes) : null)

/** The same of a picture in any frame. */
function sizeOfPicture(doc: ArchDocument, format: ExportFormat, options: ExportRequestOptions, bytes: Uint8Array): NamesPictured | null {
  const size = PICTURES.includes(format) ? pictureSize(bytes) : null
  return size && { ...size, most: STAGE_SIZE.most, stage: stageSize(options.viewport), layerNames: options.layerNames !== false, parts: partsOf(doc, drawnFlat('diagram', format, viewAsked(doc, options))) }
}

/**
 * The words of connectors that a picture of a diagram draws too small to read, or null: from the
 * camera that was asked, or from the usual view. A picture that closes in on some shapes is not reckoned: only the
 * page knows how near it looks. `only`: the shapes that the picture shows alone.
 */
function smallWordsIn(doc: ArchDocument, format: ExportFormat, options: ExportRequestOptions, bytes: Uint8Array, only: readonly string[] | undefined): WordsPictured | null {
  if (options.shapes !== undefined) return null
  const size = sizeOfFitted(doc, format, options, bytes)
  if (!size) return null
  const flat = drawnFlat('diagram', format, viewAsked(doc, options))
  const asked = !flat && (options.view !== undefined || options.projection !== undefined)
  const pose = asked ? poseOfCamera(doc, options.view ?? 'iso', options.projection, size.stage) : undefined
  if (pose === null) return null
  const shown = new Set(only)
  const view = only ? { ...doc, edges: Object.fromEntries(Object.entries(doc.edges).filter(([, { source, target }]) => shown.has(source.nodeId) && shown.has(target.nodeId))) } : doc
  return wordsPictured(view, { ...size, flat, ...(pose ? { pose } : {}) })
}

/**
 * What is said of the names of shapes and the words of connectors that a picture draws too small to read, or null. The names by how high the page drew them
 * (`drawn`), how many they are: of the shapes that it closes in on (`focus`), and in a frame that may leave shapes out
 * only where no name at all can be read. Else in the flat view of the whole diagram or of a layer those that stay small beside
 * others, and in 3D those that were found from where its camera stands, less those that
 * the page has on a plate: it lays the names out in the frame of the file, and what was reckoned has the frame of its stage.
 * `words`: those that are too small, told in one sentence with the names where one step cures both, else behind them. In a
 * 3D picture of the whole diagram or of a layer the titles of zones and the names of layers that cannot be read are told with them.
 */
function smallLettersSaid(doc: ArchDocument, format: ExportFormat, options: ExportRequestOptions, bytes: Uint8Array, { names, low }: CameraTaken, { names: drawn, layerNames }: PageSaid, focus: ReadonlySet<string>, only: readonly string[] | undefined, words: WordsPictured | null): string | null {
  const picture = sizeOfPicture(doc, format, options, bytes)
  if (!picture) return null
  const shown = drawn && (focus.size > 0 ? drawn.filter(({ id }) => focus.has(id)) : drawn)
  const size = sizeOfFitted(doc, format, options, bytes)
  const flat = size !== null && options.shapes === undefined && options.only === undefined && drawnFlat('diagram', format, viewAsked(doc, options))
  const whole = size !== null && !flat && options.shapes === undefined && options.only === undefined
  /** The words, with the names of layers and the titles of zones. Where the names of shapes are counted as they were drawn, the titles are among those. */
  const beside = (titles: boolean): WordsPictured | null => (whole ? withTitles(doc, { names: titles ? (shown ?? []) : [], layers: layerNames }, words, picture) : words)
  const told = shown && (size || shown.every(({ high }) => high < READ_FROM)) ? shown : []
  if (low) {
    const seen = only ? told.filter(({ id }) => only.includes(id)) : told
    const others = beside(false)
    if (!others && !seen.some(({ high }) => high < READ_FROM)) return null
    // Where nothing is hidden a larger picture from the same camera is the nearest step.
    const step = low.hides() ? clearestStep(doc, { ...picture, flat: false }, low.clearest(), options.shapes !== undefined) : undefined
    return namesDrawnSmallSaid(seen, { ...picture, words: others }, { step }) ?? others?.said(step) ?? null
  }
  const alone = beside(true)?.said() ?? null
  const counted = namesDrawnSmallSaid(told, { ...picture, words: beside(false) })
  if (counted || !size) return counted ?? alone
  if (flat) return (shown && flatNamesSaid(shown, { ...picture, words }, (id) => doc.nodes[id]?.label ?? id)) ?? alone
  if (!names) return alone
  return smallNamesSaid(doc, drawn ? withoutPlated(names, drawn) : names, { ...size, words: beside(true) })?.message ?? alone
}

/** What is said of the titles of zones that a 3D picture of some shapes hides, as the camera of the page saw them; null where it hides none. A title that the page drew on a plate is seen. */
function hiddenTitlesSaid(doc: ArchDocument, format: ExportFormat, options: ExportRequestOptions, bytes: Uint8Array, { names, pose }: PageSaid, focus: ReadonlySet<string>): string | null {
  if (!pose || options.shapes === undefined || tooLargeUnasked(doc) || drawnFlat('diagram', format, viewAsked(doc, options))) return null
  const picture = sizeOfPicture(doc, format, options, bytes)
  if (!picture) return null
  const plated = new Set((names ?? []).filter(({ onPlate }) => onPlate).map(({ id }) => id))
  const times = Math.min(picture.width / picture.stage.width, picture.height / picture.stage.height)
  return titlesBehindSaid(titlesBehind(doc, focus, pose, picture.stage, times).filter(({ zone }) => !plated.has(zone.id)))
}

/** The drawing with its layers apart in this file, or not, as `options.layersApart` asks; as it says itself where nothing is asked. @throws ExportError where that is no word of the two, or the file is not flat */
function apartAsAsked(root: ArchDocument, format: ExportFormat, options: ExportRequestOptions): ArchDocument {
  const { layersApart: asked, what = 'diagram' } = options
  if (asked === undefined) return root
  if (typeof asked !== 'boolean') throw new ExportError('"options.layersApart" must be true or false.')
  if (!drawnFlat(what, format, viewAsked(root, options))) throw new ExportError(LAYERS_APART_IS_FLAT)
  return withLayersApart(root, asked)
}

/** A label as a name finds it: without its case and its runs of blanks. */
const asNamed = (label: string): string => label.replace(/\s+/g, ' ').trim().toLowerCase()

/** The names of a text with commas between them; the text itself where it holds none. */
function listed(text: string): string[] {
  const names = text.split(',').map((name) => name.trim()).filter((name) => name !== '')
  return names.length > 1 ? names : [text]
}

/**
 * The ids of the shapes that a field of a request names, each once, in the order in which the names find them: an
 * id before a label, and a label that several shapes wear names them all. Each shape is looked at once, however
 * many names there are, and the ids are never more than the shapes of the diagram. One text that is not the id or the
 * label of a shape is read as a list with commas. `field` is the option that is
 * said back where a name finds no shape, and `asOf` the phase that the diagram is drawn as of, where it is of one.
 */
export function shapesNamed(doc: ArchDocument, written: unknown, field: 'shapes' | 'only', asOf: Phase | null = null): string[] {
  const ids = new Set<string>()
  const byLabel = new Map<string, string[]>()
  for (const node of Object.values(doc.nodes)) {
    ids.add(node.id)
    const label = asNamed(node.label)
    const wearers = byLabel.get(label)
    if (wearers) wearers.push(node.id)
    else byLabel.set(label, [node.id])
  }
  const isNamed = (text: string): boolean => ids.has(text) || byLabel.has(asNamed(text))
  const names: readonly unknown[] = Array.isArray(written) ? written : typeof written === 'string' && !isNamed(written) ? listed(written) : [written]
  const named = new Set<string>()
  for (const name of names) {
    if (typeof name === 'string' && ids.has(name)) {
      named.add(name)
      continue
    }
    const text = typeof name === 'string' ? asNamed(name) : ''
    const hits = text === '' ? undefined : byLabel.get(text)
    if (!hits) throw new ExportError(`"options.${field}" ${show(name)} is not the id or the label of a shape in this diagram${asOf ? ` ${asOfSaid(asOf.name)}` : ''}.`)
    for (const id of hits) named.add(id)
    // A label brings its wearers once: named again, it has none left to bring.
    byLabel.set(text, [])
  }
  return [...named]
}

/** The formats that are a picture: what "only" is for. */
const PICTURES: readonly ExportFormat[] = ['png', 'jpeg', 'webp']

/** Whether the browser takes minutes for this export. */
function isSlow(format: ExportFormat, { what }: ExportRequestOptions): boolean {
  // A video is a frame at a time, and a story's slides are a picture of the stage for every step.
  const slides = what !== undefined && what !== 'diagram' && (format === 'pptx' || format === 'pdf')
  // A picture of a movie's film is told to its second as the film is, frame by frame.
  return format === 'mp4' || format === 'webm' || format === 'gif' || slides || what === 'movie'
}

/**
 * The shapes that `options.only` shows alone, by id, and how many of them are on a layer that is shown: the
 * shapes of the picture. Null where it was not asked. Refuses, before a browser is asked, what is no list of
 * names, what closes in (the frame is that of the whole diagram), what is no picture of the diagram as it is
 * drawn, and a set of which nothing would be in the picture.
 */
function onlyAsked(doc: ArchDocument, format: ExportFormat, options: ExportRequestOptions, what: ExportWhat, ofARun: (typeof RUN_OPTIONS)[number] | undefined, asOf: Phase | null): { ids: string[]; shown: number } | null {
  const { only } = options
  if (only === undefined) return null
  const written: readonly unknown[] = Array.isArray(only) ? only : [only]
  if (written.length === 0 || written.some((name) => typeof name !== 'string' || name.trim() === '')) {
    throw new ExportError('"options.only" must be the id or the label of a shape, or a list of them.')
  }
  const closesIn = options.shapes !== undefined ? 'shapes' : options.layer !== undefined ? 'layer' : undefined
  if (closesIn) throw new ExportError(`"options.only" keeps the frame of the whole diagram and "options.${closesIn}" closes in: send one of the two.`)
  const notAsDrawn = ofARun ?? (options.movie !== undefined ? 'movie' : options.second !== undefined ? 'second' : what !== 'diagram' ? 'what' : undefined)
  if (notAsDrawn) throw new ExportError(`"options.only" is for a picture of the diagram as it is drawn: leave "options.${notAsDrawn}" out.`)
  if (!PICTURES.includes(format)) throw new ExportError(`"options.only" is for a picture (${PICTURES.join(', ')}), not for ${format}.`)
  const shapes = Object.keys(doc.nodes).length
  if (written.length > shapes) {
    throw new ExportError(`"options.only" names ${written.length.toLocaleString('en-US')} shapes and this diagram has ${shapes.toLocaleString('en-US')}.`)
  }
  const named = shapesNamed(doc, only, 'only', asOf)
  const shownLayers = new Set(doc.layers.filter((layer) => layer.visible).map((layer) => layer.id))
  const shown = named.filter((id) => shownLayers.has(doc.nodes[id].layerId)).length
  if (shown === 0) throw new ExportError('No shape of "options.only" is on a layer that is shown, so the picture would be empty.')
  return { ids: named, shown }
}

/**
 * The phase that `options.phase` names: the export is of the drawing as of it. Null where none was asked, and
 * where the request keeps a sentence of its own: the design document and the list of recordings refuse every option, and a `what` that is
 * none or that has not the format is refused where it is read. Refuses, before anything is made, what is no word,
 * the JSON file, a run, a movie and every `what` but the diagram, and a word that names no phase as an operation
 * refuses it.
 */
function phaseAsked(doc: ArchDocument, format: ExportFormat, options: ExportRequestOptions): Phase | null {
  const { phase } = options
  const what = options.what ?? 'diagram'
  if (phase === undefined || what === 'document' || what === 'recording' || what === 'definition' || !isExportWhat(what) || !EXPORT_WHATS[what].formats.includes(format)) return null
  if (typeof phase !== 'string' || phase.trim() === '') throw new ExportError('"options.phase" must be the id or the name of a phase.')
  if (format === 'json') throw new ExportError('The JSON file is the drawing itself, with every phase: leave "options.phase" out.')
  const notAsDrawn = RUN_OPTIONS.find((key) => options[key] !== undefined) ?? (options.movie !== undefined ? 'movie' : options.second !== undefined ? 'second' : what !== 'diagram' ? 'what' : undefined)
  if (notAsDrawn) throw new ExportError(`"options.phase" is for the diagram as it is drawn in one phase: leave "options.${notAsDrawn}" out.`)
  return phaseMeant(doc, phase, (why) => {
    throw new ExportError(`"options.phase": ${why}`)
  })
}

function firstLine(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).split('\n', 1)[0].trim()
}

/** The most letters of the page's own words in an answer of the server. */
const PAGE_SAYS_MOST = 400

/** What the page says, as an answer holds it: a longer text is cut at `PAGE_SAYS_MOST`, after a whole word where one ends in the second half, with the mark of the cut. */
function wordsOfPage(said: string): string {
  if (said.length <= PAGE_SAYS_MOST) return said
  const head = cutTo(said, PAGE_SAYS_MOST - 1)
  const end = head.lastIndexOf(' ')
  return `${end > PAGE_SAYS_MOST / 2 ? head.slice(0, end) : head}…`
}

/** What the page that films a kept recording hands back in place of a film: its sentence and the kind that it bears. */
interface PageRefusal {
  says: unknown
  status: number
}

/**
 * The statuses by which a refusal of the page that films a kept recording is answered. The page plays the bytes
 * of a recording, which anyone may have laid in the folder: a number of the page is taken only where this list
 * has it.
 */
const PAGE_REFUSES_AS = [400, 404, 409, 504]

/**
 * A refusal of the page as the server answers it: the sentence alone with its status, where the status is one
 * of `PAGE_REFUSES_AS` and the sentence one line of text; else as every other fault of the page. Its words are
 * bounded either way (`wordsOfPage`).
 */
function refusedByPage(format: ExportFormat, { says, status }: PageRefusal): ExportError {
  const byItsKind = typeof says === 'string' && says === firstLine(says) && PAGE_REFUSES_AS.includes(status)
  return byItsKind ? new ExportError(wordsOfPage(says), status) : exportFailed(format, wordsOfPage(firstLine(says)))
}

/** The slice of `window.__app` the export page uses. */
interface PageApp {
  useDoc: { getState: () => { setDocument: (doc: unknown) => void; doc: { views: Array<{ id: string; name: string; pose: CameraPose }> } } }
  useUI?: { getState: () => { setScenario?: (id: string | null) => void; setLens?: (lens: string) => void; setNames?: (on: boolean) => void; showOnly?: (shapes: string[]) => void } }
  /** The one writer of whether the layers have their names on the stage: there in a build that knows `options.layerNames`. */
  chooseLayerNames?: (shown: 'never') => void
  /** The one writer of whether a story says the numbers of its run: there in a build that knows `options.runNumbers`. */
  showRunNumbers?: (on: boolean) => void
  /** The AI factory side: there once the app has loaded it. */
  factory?: {
    useRun: {
      getState: () => {
        status: string
        beats: number
        setMotion: (motion: 'beats' | 'time') => void
        seek: (time: number) => void
        seekBeat: (index: number) => void
        pause: () => void
        setPart?: (part: 'lead' | 'load') => void
        setWhatIf?: (id: string | null) => void
        ensure?: () => void
      }
    }
  }
  /** What a tab does with a view action the server sent it (src/remote). */
  remote?: { applyUiAction?: (action: unknown) => Promise<boolean> }
  bridge: {
    root: unknown
    camera: {
      setView: (preset: string, options?: { animate?: boolean }) => void
      getPose: () => CameraPose
      setPose: (pose: CameraPose, options?: { animate?: boolean }) => Promise<void>
      fit: (what?: 'all' | string[], options?: { animate?: boolean }) => void
    } | null
  }
  exportApi: {
    exportDiagram: (format: string, options?: Record<string, unknown>) => Promise<{ blob: Blob; filename: string }>
    /** The app's table of what can be exported: there in a build that knows `options.what`. */
    EXPORT_WHAT?: unknown
    /** The frames a picture can be asked with: `whole` is among them in a build that knows `options.only`. */
    FRAMINGS?: readonly string[]
    /** Whether nothing of the stage is still arriving: there in a build that can say so. */
    stageHasArrived?: () => boolean
    /** The same, asked by a page that is there for one picture: it ends what waits for a clock alone. There in a build that can. */
    bringStageToRest?: () => boolean
    /** The film of a kept recording, by the name that the server gave the recording: there in a build that films one. With ticks, every one that is on, the film and those that the recording does not hold. */
    filmOfKeptRecording?: { (take: string, kind: string): Promise<Blob>; (take: string, kind: string, ticks: readonly string[]): Promise<{ film: Blob; notRecorded: unknown }> }
    /** The ticks that the film of a kept recording takes: there in a build that takes ticks. */
    FILM_TICKS?: unknown
    /** How high the names of the picture that was taken last are, each with whether a plate shows it: there in a build that says it. */
    namesInPicture?: () => unknown
    /** The same of the names of its layers. */
    layerNamesInPicture?: () => unknown
    /** The film of a script that the page acts itself, step by step: there in a build that films one. */
    filmOfScript?: (script: TakeScript, kind: string) => Promise<Blob>
  }
}

/** What the page says of a file besides its bytes. */
interface PageSaid {
  /** The names of a picture; null where the file is none, or a build from before it did not say. */
  names: NameDrawnHigh[] | null
  /** The names of its layers; none where a build from before it did not say. */
  layerNames: LayerNameDrawn[]
  /** Where the camera stood that closed in on some shapes. */
  pose?: CameraPose
}

interface PageJob {
  doc: ArchDocument
  format: string
  options: Record<string, unknown>
  view: string | null
  /** Shapes to close in on, by id; null to show everything. */
  focus: string[] | null
  /**
   * The run to put on the stage; null for the plain diagram. Its scenario and what-if by id; `beat` or `time`
   * the moment to show (both null: wherever the run stands, for an export that plays it itself); `follow` the
   * playback action that follows a piece of work, as the server resolved it.
   */
  run: { scenario: string; beat: number | null; time: number | null; still: boolean; view: 'story' | 'simulate'; part: 'lead' | 'load' | null; whatIf: string | null; lens: string | null; follow: UiAction | null } | null
  /** The shapes to show alone, by id, in the frame of the whole diagram. Absent: every shape is shown. */
  only?: string[]
  settle: PageSettle
  /** `document`: every shape name and zone title is drawn once, as the document has it. Absent: the page's own switch for the readable names stands. */
  names?: 'document'
  /** `false`: the names of the layers are left out. Absent: they stay. */
  layerNames?: false
  /** `false`: a story says none of the numbers of its run. Absent: it says them. */
  runNumbers?: false
  /** The projection of this picture, whatever the camera says. Absent: a preset camera has perspective, a saved view its own. */
  projection?: Projection
  /** The kept recording that the file is the film of, by the name that the server gave it. Absent: the file is of no recording. */
  take?: string
  /** Every tick that is on for the film of the kept recording. Absent: nothing was asked, and the page is asked the film as a build without ticks is asked it. */
  ticks?: readonly string[]
  /** Beside `ticks`, those that were named by whoever asked: the build must know each. One that is on and was not named is left out by a build that does not know it. */
  named?: readonly string[]
  /** The script that the file is the film of, as the server read it. Absent: the file is of no script. */
  script?: TakeScript
}

/**
 * Runs inside the page. Self-contained on purpose: Playwright sends this function to the browser as text, so
 * it can use nothing from this module.
 */
async function exportInPage(job: PageJob): Promise<{ base64: string; waitedOut: boolean; notRecorded?: unknown; names?: unknown; layerNames?: unknown; pose?: CameraPose } | { refused: PageRefusal }> {
  // The app's handle: a page of an older build has it under its earlier name only.
  const held = window as unknown as Record<string, PageApp | undefined>
  const app = (held.__app ?? held.__arch3d)!
  const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
  const old = (what: string): Error => new Error(`This build of the web app cannot ${what}. Build the app again ("npm run build").`)
  // Before the document is laid: the readable names are on in every new browser, and no name may be drawn with them first.
  if (job.names === 'document') app.useUI?.getState().setNames?.(false)
  // Before the document is laid too: the fit of its first frame asks whether the names of the layers are on the stage. The choice is kept by this page's browser alone, which ends with the picture.
  if (job.layerNames === false) app.chooseLayerNames?.('never')
  if (job.runNumbers === false) {
    // A build from before the option would hand back the picture with the numbers, and nobody would be told.
    if (!app.showRunNumbers) throw old('leave the numbers of a run out')
    app.showRunNumbers(false)
  }
  app.useDoc.getState().setDocument(job.doc)
  // Let React commit the new diagram before the camera is asked to look at it.
  await pause(100)
  const camera = app.bridge.camera
  let saved: { pose: CameraPose } | undefined
  if (camera && job.view) {
    const wanted = job.view.trim().toLowerCase()
    saved = app.useDoc.getState().doc.views.find((v) => v.id === job.view || v.name.trim().toLowerCase() === wanted)
    // The name was checked before the browser was asked: it is a saved view or one of the presets.
    if (saved) await camera.setPose(saved.pose, { animate: false })
    else {
      camera.setView(wanted, { animate: false })
      camera.fit('all', { animate: false })
    }
  }
  if (camera && job.projection) {
    // The camera takes a pose at once, with the projection the pose says: the page's own switch would turn the camera in a motion. A pose that says no zoom keeps the size the camera shows.
    await camera.setPose({ ...camera.getPose(), projection: job.projection, zoom: 0 }, { animate: false })
    // The whole drawing is fitted for the projection the picture has. A saved view keeps its own frame.
    if (!saved) camera.fit('all', { animate: false })
  }
  /** Where the camera stands that closes in on some shapes. */
  let pose: CameraPose | undefined
  if (camera && job.focus) {
    await pause(50)
    camera.fit(job.focus, { animate: false })
    pose = camera.getPose()
  }
  if (job.only) {
    // A build from before the frame of the whole diagram would read it as the view and hand back another picture, and nobody would be told.
    const showOnly = app.useUI?.getState().showOnly
    if (!showOnly || !app.exportApi.FRAMINGS?.includes('whole')) throw old('show some shapes alone')
    // The camera stands as for the picture of the whole diagram: the others go out of sight by the page's own "Show only", which ends with this page.
    showOnly(job.only)
  }
  if (job.run) {
    // The work of a run at one moment: the scenario is taken in hand, the run is worked out, the playhead put there.
    for (let waited = 0; !app.factory && waited < 10_000; waited += 50) await pause(50)
    const setScenario = app.useUI?.getState().setScenario
    if (!app.factory || !setScenario) throw new Error('This build of the web app has no AI factory interface, so it cannot show a scenario. Build the app again ("npm run build").')
    setScenario(job.run.scenario)
    await pause(50)
    const playback = (): ReturnType<NonNullable<PageApp['factory']>['useRun']['getState']> => app.factory!.useRun.getState()
    // A build from before "what" would hand back the diagram's own export, and nobody would be told.
    if (job.options.what !== undefined && job.options.what !== 'diagram' && !app.exportApi.EXPORT_WHAT) throw old('export the story or the results of a scenario')
    // The part, the what-if and the lens, through the app's own stores, as a person's choice would go.
    const dress = (): void => {
      if (job.run!.part !== null) {
        const setPart = playback().setPart
        if (!setPart) throw old('show one part of a scenario')
        setPart(job.run!.part)
      }
      if (job.run!.whatIf !== null) {
        const setWhatIf = playback().setWhatIf
        if (!setWhatIf) throw old('put a what-if on the stage')
        setWhatIf(job.run!.whatIf)
      }
      if (job.run!.lens !== null) {
        const setLens = app.useUI?.getState().setLens
        if (!setLens) throw old('show a lens')
        setLens(job.run!.lens)
      }
    }
    const go = (): void => {
      if (job.run!.still) return
      playback().pause()
      playback().setMotion(job.run!.time === null ? 'beats' : 'time')
      if (job.run!.time !== null) playback().seek(job.run!.time)
      else playback().seekBeat(job.run!.beat ?? 0)
    }
    dress()
    playback().ensure?.()
    go()
    for (let waited = 0; playback().status !== 'ready' && waited < 60_000; waited += 50) await pause(50)
    if (playback().status !== 'ready') throw new Error('The run of the scenario was not worked out in time.')
    // Once more, now that the whole record is there: a moment past what had been worked out is reached this time.
    go()
    if (job.run.follow !== null) {
      // The piece of work to follow, by the tab's own way of following one.
      const apply = app.remote?.applyUiAction
      if (!apply) throw old('follow a piece of work in a picture')
      await apply(job.run.follow)
      // Following puts the playhead where it was asked to be once more: the action pauses, it does not move.
      go()
    }
    await pause(250)
  }
  // Labels are laid out off the main thread, the label font is read from a file and the names of a drawing that opens take their places: all of it lands before the picture is taken.
  const arrived = app.exportApi.bringStageToRest ?? app.exportApi.stageHasArrived
  let waitedOut = false
  if (typeof job.settle === 'number') await pause(job.settle)
  else if (!arrived) await pause(job.settle.older)
  else {
    const until = Date.now() + job.settle.atMost
    // Two readings in a row: what the last line above asked of the stage has reached it by the second.
    for (let quiet = 0, looks = 1; quiet < 2 && !waitedOut; looks++) {
      await pause(50)
      quiet = arrived() ? quiet + 1 : 0
      waitedOut = quiet < 2 && looks >= job.settle.looks && Date.now() >= until
    }
  }
  let blob: Blob
  const { exportApi } = app
  const { take, script, ticks, named } = job
  // Asked once, and taken only as a list of words: a page that says anything else takes no tick, as one of a build from before them.
  const ticksTaken = (): string[] => {
    try {
      const said: unknown = exportApi.FILM_TICKS
      const list: unknown[] = Array.isArray(said) ? [...said] : []
      return list.every((tick) => typeof tick === 'string') ? list : []
    } catch {
      return []
    }
  }
  const taken = ticks === undefined ? [] : ticksTaken()
  const takesTick = (tick: string): boolean => taken.includes(tick)
  let notRecorded: unknown
  let names: unknown
  let layerNames: unknown
  if (take === undefined && script === undefined) {
    blob = (await exportApi.exportDiagram(job.format, job.options)).blob
    names = exportApi.namesInPicture?.()
    layerNames = exportApi.layerNamesInPicture?.()
  }
  else {
    // A build from before the film that is asked would hand back the clip of the diagram, and nobody would be told.
    if (script !== undefined && !exportApi.filmOfScript) throw old('film a script')
    if (script === undefined && !exportApi.filmOfKeptRecording) throw old('film a kept recording')
    // A build from before a tick would hand back a film that does not show what was asked: it is told by the names of those that it lacks alone.
    const lacks = named?.filter((tick) => !takesTick(tick)) ?? []
    if (lacks.length > 0) throw old(`take the option${lacks.length > 1 ? 's' : ''} ${lacks.map((tick) => `"${tick}"`).join(', ')} for the film of a kept recording`)
    try {
      // The page acts a script on the drawing that was laid; a kept recording it reads from the server itself and plays on that drawing.
      if (script !== undefined) blob = await exportApi.filmOfScript!(script, job.format)
      else if (ticks === undefined) blob = await exportApi.filmOfKeptRecording!(take!, job.format)
      else ({ film: blob, notRecorded } = await exportApi.filmOfKeptRecording!(take!, job.format, ticks.filter(takesTick)))
    } catch (refusal) {
      // A throw crosses the browser as words alone: a refusal that bears a number goes back as a value.
      const { message: says, status } = refusal as { message?: unknown; status?: unknown }
      if (typeof status !== 'number') throw refusal
      return { refused: { says, status } }
    }
  }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { base64: btoa(binary), waitedOut, notRecorded, names, layerNames, pose }
}

export interface ExporterOptions {
  /** Where the built web app is being served, e.g. `http://127.0.0.1:4317`; null when it is not available. */
  appUrl: () => string | null
  /** The workspace's folder, whose store holds the pictures a diagram names (./files); absent where an export is made with no workspace. */
  files?: string
  /** The folder whose brands have the fonts of a file. Default: `files`. */
  fontsOf?: () => string | undefined
  /** The clock of `EXPORT_LAYS_OUT_AT_MOST_MS` and of `EXPORT_PAINTS_AT_MOST_MS`: the work done so far, in milliseconds. Default: the processor time of this process; a test hands a clock of its own. */
  worked?: () => number
  /** True where a command exports a file by itself, with no server: the refusals of `EXPORT_LAYS_OUT_AT_MOST_MS` and of `EXPORT_PAINTS_AT_MOST_MS` then name none. */
  alone?: boolean
  /** True where the server of this exporter answers this computer alone: only then are the kept recordings of the workspace listed. Default false. */
  thisComputerOnly?: boolean
  /** True where whoever makes this exporter hears the stops of the process (SIGINT and its like) and ends it itself: the browsers then stand until they are closed. Default: a stop closes them and ends the process at once. */
  stopsHeard?: boolean
  /** How many pictures are made at a time, asked each time one could begin. Default: as many as this process has room for (./pagesAtOnce.ts). */
  pagesAtOnce?: () => number
}

/**
 * What `"options.diagram"` names, as the id of a diagram inside a shape: by its id, or by its name as the check
 * takes one. Undefined for "main", where no diagram inside has that id. What names none stays as it was written.
 */
function levelAsked(doc: ArchDocument, written: string): string | undefined {
  try {
    const id = typeof written === 'string' ? insideAsked(flattenToRoot(doc), written, '"options.diagram"') : undefined
    return id ?? (written === MAIN_DIAGRAM ? undefined : written)
  } catch (error) {
    throw error instanceof AskedError ? new ExportError(error.message) : error
  }
}

export class Exporter {
  private readonly appUrl: () => string | null
  private readonly files: string | undefined
  private readonly fontsOf: () => string | undefined
  private readonly worked: () => number
  private readonly alone: boolean
  private readonly stopsHeard: boolean
  /** Where the recordings that this exporter lists are kept. */
  private readonly kept: KeptBy
  /** Every browser that stands, and those of them that no export is made in. */
  private readonly browsers = new Set<Promise<Browser>>()
  private readonly free: Array<Promise<Browser>> = []
  private readonly log = logWithinSpan()
  /** Pictures are made several at a time, each in a browser of its own; a film, and a file of many pictures, is made alone. */
  private readonly line: PageLine

  constructor(options: ExporterOptions) {
    this.appUrl = options.appUrl
    this.files = options.files
    this.fontsOf = options.fontsOf ?? (() => options.files)
    this.worked = options.worked ?? workOfProcess
    this.alone = options.alone === true
    this.stopsHeard = options.stopsHeard === true
    this.kept = { dir: options.files, thisComputerOnly: options.thisComputerOnly === true }
    this.line = new PageLine(options.pagesAtOnce ?? (() => pagesIn(roomOfProcess())))
  }

  /** True when this format is (or, with these options, has to be) rendered in the browser. */
  static needsBrowser(format: ExportFormat, options: ExportRequestOptions = {}): boolean {
    if (format === 'json' || format === 'svg' || format === 'md' || format === 'yaml') return false
    // A story's slides are pictures of the stage under words: the app makes them, as it makes a deck that opens with one.
    if (format === 'pptx') return options.includeView === true || (options.what !== undefined && options.what !== 'diagram')
    return true
  }

  /**
   * True where an export of this form works a run out here: a text of a run, or a picture that is held against a
   * run (a step past the first, a piece of work to follow). Read from the request alone, before any drawing: who
   * takes a place in the line of runs for an export asks by it.
   */
  static worksRun(format: unknown, options: unknown): boolean {
    if (typeof options !== 'object' || options === null) return false
    const { what = 'diagram', beat, work } = options as ExportRequestOptions
    if (isExportWhat(what) && what !== 'diagram' && !isOfARun(what)) return false
    return (format === 'md' && what !== 'diagram') || (typeof beat === 'number' && beat > 0) || work !== undefined
  }

  /**
   * `gone` is for an asker who may go away while the browser makes the file (a client of the server that hangs
   * up): once it answers yes, an export that waits its turn is not started and one that runs is stopped, so that
   * the export asked next begins. Leave it out where the caller waits for the file whatever it takes. `place` is
   * the place that the asker holds in the line of runs for an export that works a run out (`worksRun`); one is
   * taken here when not given.
   */
  async export(source: ArchDocument, format: unknown, sent: ExportRequestOptions = {}, gone?: () => boolean, place?: Place): Promise<ExportedFile> {
    const { format: asked, options } = requestRead(format, sent)
    return inTheWordsSent(sent, async () => {
      const made = textOrDrawing(await this.readied(source, asked, options), asked, options, this.kept)
      if (typeof made === 'function') return workedOutFor(gone, place, made)
      return 'bytes' in made ? made : this.drawn(made, asked, options, gone, place)
    })
  }

  /**
   * `export` for an asker that holds a place in the line of runs: the diagram is read with `read` and made ready
   * in the turn of the request, and a text of a run is written in that same turn, as the answer of a run is.
   * Until that turn nothing of the diagram is read: what waits holds its request alone.
   */
  async exportInTurn(read: () => Promise<ArchDocument>, format: unknown, sent: ExportRequestOptions, place: Place): Promise<ExportedFile> {
    const { format: asked, options } = requestRead(format, sent)
    return inTheWordsSent(sent, async () => {
      const made = await workedOutFor(undefined, place, async () => afterRuns(textOrDrawing(await this.readied(await read(), asked, options), asked, options, this.kept)))
      return 'bytes' in made ? made : this.drawn(made, asked, options, place.gone, place)
    })
  }

  /** The drawing of an export made ready: what the options ask of it, each read against it. @throws ExportError for an option that is not one */
  private async readied(source: ArchDocument, format: ExportFormat, asked: ExportRequestOptions): Promise<Readied> {
    const options = asked.diagram === undefined ? asked : { ...asked, diagram: levelAsked(source, asked.diagram) }
    // Five options are read below before the kind is, each in a sentence of its own. The definition takes no option: beside it, its sentence answers first.
    const readFirst = options.what === 'definition' && format === 'yaml' && (['diagram', 'layer', 'shapes', 'only', 'script'] as const).some((key) => options[key] !== undefined)
    const besideIt = readFirst ? besideDefinition(options, RUN_OPTIONS.find((key) => options[key] !== undefined)) : null
    if (besideIt !== null) throw new ExportError(besideIt)
    // An exporter reads a picture where it builds, without waiting: a stored picture is put in its hand here.
    const asDrawn = apartAsAsked(flattenToRoot(source), format, options)
    const began = asDrawn.settings.layersApart ? this.worked() : 0
    const root = withLayerNames(placedForTheFile(asDrawn, format, options), options.layerNames)
    const apartTook = asDrawn.settings.layersApart ? this.worked() - began : 0
    const phase = phaseAsked(root, format, options)
    const inHand = await withStoredPictures(root, this.files, format)
    // The drawing as of a phase is made once, here: the diagram inside, the layers and the shapes are read in it.
    let doc = phase ? docAsOf(inHand.doc, phase.id) : inHand.doc
    if (options.diagram !== undefined) {
      // The shape that leads to it comes in later or has left, or nothing of it has come in yet: no empty picture is handed.
      if (phase && typeof options.diagram === 'string' && innerDiagram(root, options.diagram) && thereIn(root, phase.id, options.diagram).shapes.length === 0) {
        throw new ExportError(`"options.diagram" ${show(options.diagram)} has nothing in it ${asOfSaid(phase.name)}.`)
      }
      const inner = typeof options.diagram === 'string' && innerDiagram(doc, options.diagram) ? diagramAsDocument(doc, options.diagram) : null
      if (!inner) {
        const known = Object.values(doc.diagrams ?? {})
        throw new ExportError(`"options.diagram" ${show(options.diagram)} is not a sub-diagram of this document${known.length ? ` (it has ${showSome(known, insideNamed)})` : ' (it has none)'}.`)
      }
      doc = inner
    }
    const focus = new Set<string>()
    if (options.layer !== undefined) {
      const wanted = (Array.isArray(options.layer) ? options.layer : [options.layer]).map((written) => {
        const text = typeof written === 'string' ? written.trim().toLowerCase() : ''
        const layer = doc.layers.find((l) => l.id === written) ?? doc.layers.find((l) => l.name.trim().toLowerCase() === text)
        if (!layer) {
          throw new ExportError(`"options.layer" ${show(written)} is not a layer of this diagram. Its layers, top first: ${showSome([...doc.layers].reverse(), (l) => `${show(l.name)} (${l.id})`)}.`)
        }
        return layer.id
      })
      // The other layers are hidden in a copy: the diagram itself is not touched.
      doc = { ...doc, layers: doc.layers.map((l) => ({ ...l, visible: wanted.includes(l.id) })) }
      for (const node of Object.values(doc.nodes)) if (wanted.includes(node.layerId)) focus.add(node.id)
    }
    if (options.shapes !== undefined) {
      const named = shapesNamed(doc, options.shapes, 'shapes', phase)
      focus.clear()
      for (const id of named) focus.add(id)
    }
    // What is exported (13): the diagram, or of an AI factory its story, its results, a trace or the factory as text.
    const what = options.what ?? 'diagram'
    if (!isExportWhat(what)) throw new ExportError(`"options.what" must be one of ${Object.keys(EXPORT_WHATS).join(', ')}; got ${show(what)}.`)
    // A script is read for the film of a recording alone: beside anything else the file would be of something that the script did not make.
    if (what !== 'recording' && options.script !== undefined) throw new ExportError('A script ("options.script") goes with the export of a recording: send "what": "recording" in "options" with it, or leave the script out.')
    if (!EXPORT_WHATS[what].formats.includes(format)) throw new ExportError(notExportedAs(what, format))
    // The design document and a kept recording say what goes with them in their own sentences.
    if (what !== 'document' && what !== 'recording') noTickBeside(what, format, options)
    const given = RUN_OPTIONS.find((key) => options[key] !== undefined)
    const only = onlyAsked(doc, format, options, what, given, phase)
    const filmed = what === 'movie' ? filmAsked(doc, format, options) : null
    // The map's file is large: it comes when a definition is first asked.
    const definitionMap = what === 'definition' ? await loadMap() : null
    return { doc, phase, apartTook, inHand, focus, what, given, only, filmed, definitionMap }
  }

  /** The file of an export that is drawn, of a drawing made ready: by the app in a browser, or here where the format needs none. */
  private async drawn(ready: ToDraw, format: ExportFormat, asked: ExportRequestOptions, gone: (() => boolean) | undefined, place: Place | undefined): Promise<ExportedFile> {
    const { phase, inHand, focus, what, given, only, filmed, recording } = ready
    let doc = ready.doc
    let options = asked
    // A deck is written with the name of its font as it is given: a value that is no font name is refused before anything is made.
    if (format === 'pptx' && options.fontFace !== undefined && fontName(options.fontFace) === null) {
      throw new ExportError(`"options.fontFace" must be the name of a font, such as "Calibri" or "Segoe UI": ${FONT_NAME_HOLDS}; got ${show(options.fontFace)}.`)
    }
    if (options.slideTitles !== undefined && typeof options.slideTitles !== 'boolean') throw new ExportError('"options.slideTitles" must be true or false.')
    // The picture of the view stands on the title slide: a deck of a diagram without one is never asked of the app.
    if (format === 'pptx' && what === 'diagram' && options.slideTitles === false && options.includeView === true) {
      throw new ExportError('A deck without its title slide has no place for the picture of the view: leave "options.includeView" out, or "options.slideTitles".')
    }
    const { run, told, notHeld } = await runAsked(doc, what, format, options, given, filmed, { ...(gone ? { gone } : {}), ...(place ? { place } : {}) })
    if (options.labelMode !== undefined) {
      if (!isLabelsAsked(options.labelMode)) throw new ExportError('"options.labelMode" must be "flat", "billboard" or "document".')
      doc = withLabelsAsked(doc, options.labelMode, format !== 'json')
    }
    if (options.layerNames !== undefined && typeof options.layerNames !== 'boolean') throw new ExportError('"options.layerNames" must be true or false.')
    projectionChecked(options, what, format, doc.views)
    const camera = cameraTaken(doc, what, format, options, focus.size > 0 || only !== null || run !== null, stageSize(options.viewport))
    doc = camera.doc
    options = camera.options
    const { extension, mime } = EXPORT_FORMATS[format]
    // The film of a kept recording is named after the drawing, as the app names the file that it saves of one.
    const filename = exportFileName(what === 'diagram' ? (phase ? nameAsOf(doc.name, phase) : doc.name) : what === 'recording' ? doc.name : filmed ? filmed.movie.name : entryName(what, doc, told), extension)
    const toldWith = [inHand.told.said, notHeld, recording?.said, what === 'diagram' ? await brandFontOut(doc, format, this.fontsOf(), options.embedFont !== false) : undefined, ...optionsUnused(options, what, format, doc)].filter((one) => one !== undefined)
    const saying = (sentences: readonly string[]): { said?: string; phase?: string } => ({ ...(sentences.length > 0 ? { said: sentences.join(' ') } : {}), ...(phase ? { phase: phase.name } : {}) })

    if (!Exporter.needsBrowser(format, options)) {
      const bytes = await this.inNode(doc, format, options, ready.apartTook)
      return { bytes, mime, filename, renderer: 'node', ...saying(toldWith) }
    }
    const page: PageSaid = { names: null, layerNames: [] }
    const rendered = await this.inBrowser(doc, format, options, focus.size > 0 ? [...focus] : null, run, only?.ids ?? null, recording ?? null, page, gone)
    // What the film does not show of what was asked is known only once the page has read the recording: its sentence stands last.
    const notShown = recording && 'take' in recording ? notInVideo(recording.notRecorded) : []
    const words = what === 'diagram' && given === undefined ? smallWordsIn(doc, format, options, rendered, only?.ids) : null
    const small = what === 'diagram' && given === undefined ? smallLettersSaid(doc, format, options, rendered, camera, page, focus, only?.ids, words) : null
    const titles = what === 'diagram' && given === undefined ? hiddenTitlesSaid(doc, format, options, rendered, page, focus) : null
    return { bytes: rendered, mime, filename, renderer: 'browser', ...saying([...toldWith, ...notShown, ...(titles === null ? [] : [titles]), ...(small === null ? [] : [small])]), ...(only ? { only: only.shown } : {}), ...(camera.said === undefined ? {} : { camera: small !== null && camera.said === LOW_VIEW ? NOT_JUDGED : camera.said }), ...(camera.seenFrom === undefined ? {} : { seenFrom: camera.seenFrom }) }
  }

  /** @param worked the work that the laying out of the file has done already, in milliseconds */
  private async inNode(doc: ArchDocument, format: ExportFormat, options: ExportRequestOptions, worked: number): Promise<Uint8Array> {
    const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)
    const number = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)
    if (format === 'json') {
      // Asked before the text is made: a file longer than this is not opened again.
      const tooLong = writtenTooLong(doc)
      if (tooLong) throw new ExportError(fileTooLong(tooLong, 'exported'))
      return new TextEncoder().encode(serializeDocument(doc))
    }
    // A drawing past the bound is refused twice over: by what it holds, before anything is built, and by what its pages would draw, before a letter is written.
    // Between the two the laying out is bounded by the work it takes, that of laying the layers apart and then from its first asking until the pages are counted:
    // nothing is awaited in between, so the work that is counted is this export's own and not that of another ask.
    let began: number | undefined
    const whileWorking = (kind: 'svg' | 'pptx') => (): void => {
      began ??= this.worked() - worked
      laidOutWithinBound(kind, this.worked() - began, this.alone)
    }
    // The painting of the pictures of shapes made of parts is bounded by its own work too, added up over its stretches. It waits for
    // each PNG, and another ask may work in such a wait: so the clock is read at the painter's askings alone, and only the work
    // between two askings of one stretch is added. The painter asks first and last thing in each stretch; the microtask runs when
    // it gives the thread away, before it can ask again, and says that the stretch is over.
    let painted = 0
    let lastAsked: number | undefined
    const whilePainting = (kind: 'svg' | 'pptx') => (): void => {
      const now = this.worked()
      if (lastAsked === undefined) {
        queueMicrotask(() => {
          lastAsked = undefined
        })
      } else painted += now - lastAsked
      lastAsked = now
      paintedWithinBound(kind, painted, this.alone)
    }
    const layerIds = layersAsked(doc, options)
    // A file names a shape as the stage draws it: a Diagram shape with what it links to, an account zone with its id.
    // No list of the workspace's diagrams is at hand here, so a link to one of them is said by its file.
    const named = documentAsDrawn(doc, null)
    // A drawing that wears the icon set of a pack of the workspace is drawn in it for as long as the pack stands.
    lookAtPackSets()
    // Nothing is drawn with an official picture's square that lacks its sign: here the pictures are a file beside this one.
    // The sets that a shape or the sign of a zone of this drawing is drawn with, and no other: a set that does not load
    // fails this file alone, and a drawing that needs none of it is made.
    await officialArtOf(doc).catch(() => {
      throw exportFailed(format, OFFICIAL_ART_FAILED)
    })
    if (format === 'svg') {
      const { heldBySvg, loadSvgFonts, picturesCounted, renderSvg, shapesOfSvg, solidPictures } = await import('../src/export/svg')
      drawnWithinBound('svg', heldBySvg(named, { layerIds }), 'holds')
      // The pictures of the shapes that are drawn, and of no other: counted before one is painted.
      const drawn = shapesOfSvg(named, { layerIds })
      picturesWithinBound('svg', picturesCounted(drawn, EXPORT_PAINTS_AT_MOST))
      const beforeDrawing = (drawn: number): void => drawnWithinBound('svg', drawn, 'draws')
      const embedFont = options.embedFont !== false
      if (embedFont) await loadSvgFonts()
      const wanted = text(options.background)
      const background = wanted === 'transparent' ? null : wanted === 'document' ? undefined : wanted
      const { brandFilesOf } = await import('../src/look/brandFiles')
      const fonts = this.fontsOf()
      const brandFiles = embedFont && fonts !== undefined ? await brandFilesOf(named, (hash) => fontByHash(fonts, hash)) : null
      const { svg } = renderSvg(named, { layerIds, background, embedFont, brandFiles, solidPictures: await solidPictures(named, drawn, whilePainting('svg')), padding: number(options.padding), scale: number(options.scale), beforeDrawing, whileWorking: whileWorking('svg') })
      return new TextEncoder().encode(svg)
    }
    const { buildPptx, heldByDeck, picturesCounted, shapesOfDeck } = await import('../src/export/pptx')
    // The same option the browser path passes on, so a deck is the same wherever it is rendered.
    const includeSubDiagrams = typeof options.includeSubDiagrams === 'boolean' ? options.includeSubDiagrams : undefined
    drawnWithinBound('pptx', heldByDeck(named, { layerIds, includeSubDiagrams }), 'holds')
    picturesWithinBound('pptx', picturesCounted(shapesOfDeck(named, { layerIds, includeSubDiagrams }), EXPORT_PAINTS_AT_MOST))
    const blob = await buildPptx(named, {
      layerIds,
      perLayer: typeof options.perLayer === 'boolean' ? options.perLayer : undefined,
      includeSubDiagrams,
      background: text(options.background),
      title: text(options.title),
      fontFace: text(options.fontFace),
      slideTitles: options.slideTitles,
      beforeDrawing: (drawn) => drawnWithinBound('pptx', drawn, 'draws'),
      whileWorking: whileWorking('pptx'),
      whilePainting: whilePainting('pptx'),
    })
    return new Uint8Array(await blob.arrayBuffer())
  }

  private newBrowser(): Promise<Browser> {
    const started = (async () => {
      let chromium
      try {
        if (!mayLoadStarter()) throw new Error('playwright-core is not in the folder of this installation')
        chromium = (await import('playwright-core')).chromium
      } catch (error) {
        logNotStarted(this.log, 'Playwright could not be loaded', error)
        throw new ExportError(`This export needs headless Chromium, and the package that starts it is not here. ${addPictures(installedAs(), null)}`, 503)
      }
      // The browser is started for the host that the app is served on, which the address of this server names.
      const forApp = drawingBrowserFlags(this.appUrl() ?? '')
      if ('refused' in forApp) {
        logNotStarted(this.log, 'the browser was not started', forApp.refused)
        throw new ExportError(forApp.refused, 503)
      }
      try {
        // The browser draws the app's own page and needs no key: it is handed the server's environment without them.
        const byLibrary = !this.stopsHeard
        return await chromium.launch({ headless: true, args: chromiumArgs(forApp.flags), env: withoutKeys(process.env), handleSIGINT: byLibrary, handleSIGTERM: byLibrary, handleSIGHUP: byLibrary })
      } catch (error) {
        logNotStarted(this.log, 'the browser could not be started', error)
        throw new ExportError(
          `This export needs headless Chromium, which could not be started (${byLastName(firstLine(error))}). ` +
            // The line that adds Chromium names where this copy stands on the disk, which an answer of the server never says: doctor prints it.
            `"${NAME.command} doctor" gives the line that adds it. SVG, PowerPoint and JSON exports work without it.`,
          503,
        )
      }
    })()
    this.browsers.add(started)
    // A failed start is not remembered: the next export tries again (Chromium may have been installed since).
    started.catch(() => this.browsers.delete(started))
    return started
  }

  /** What `work` makes in a context of its own, in a browser that no other export uses. The browser stays for the next export: for each that waits, and one where none does. */
  private async inContext<Made>(viewport: { width: number; height: number }, work: (context: BrowserContext) => Promise<Made>): Promise<Made> {
    const open = async (started: Promise<Browser>): Promise<BrowserContext> => (await started).newContext({ viewport, deviceScaleFactor: 1 })
    let browser = this.free.pop() ?? this.newBrowser()
    let context: BrowserContext
    try {
      context = await open(browser)
    } catch (error) {
      if (!isClosed(error)) throw error
      // It closed while it stood free: it is let go, and another is started in its place.
      this.browsers.delete(browser)
      browser = this.newBrowser()
      context = await open(browser)
    }
    try {
      return await work(context)
    } finally {
      // The one place that closes a context: a page that still loads or still records a film ends with it.
      await context.close().catch(() => undefined)
      if (this.free.length < Math.max(1, this.line.waits)) this.free.push(browser)
      else await this.closed(browser)
    }
  }

  /**
   * What `work` makes of `job` in a blank page, in its turn among the pictures: a page with no app, no script and
   * no address of its own, for what is put together out of pictures that are made. `work` is handed over as its
   * source. `gone` as in `export`.
   */
  async inBlankPage<Job, Made>(work: (job: Job) => Promise<Made>, job: Job, gone?: () => boolean): Promise<Made> {
    const limit = givesUpAfter(undefined, false)
    return this.line.run(true, async () => {
      if (gone?.()) throw askerGone()
      let timer: ReturnType<typeof setTimeout> | undefined
      const expired = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ExportError(`Putting the pictures together took longer than ${limit / 1000} seconds and was stopped.`, 504)), limit)
      })
      try {
        return await this.inContext({ width: STAGE_SIZE.width, height: STAGE_SIZE.height }, (context) => {
          const made = (async () => {
            const page = await context.newPage()
            return (await page.evaluate(work as (job: unknown) => Promise<unknown>, job)) as Made
          })()
          return Promise.race([unlessGone(gone, made), expired])
        })
      } catch (error) {
        if (error instanceof ExportError) throw error
        if (isClosed(error)) throw new ExportError('The browser closed while the pictures were put together, so nothing was made. Ask again, with fewer at once.', 500)
        throw new ExportError(`The pictures could not be put together: ${wordsOfPage(firstLine(error).replace(/^page\.evaluate:\s*/, '').replace(/^Error:\s*/, ''))}`, 500)
      } finally {
        clearTimeout(timer)
      }
    })
  }

  private async closed(started: Promise<Browser>): Promise<void> {
    this.browsers.delete(started)
    await started.then((browser) => browser.close()).catch(() => undefined)
  }

  private inBrowser(doc: ArchDocument, format: ExportFormat, options: ExportRequestOptions, focus: string[] | null, run: PageJob['run'], only: string[] | null, recording: RecordingFilmed | null, said: PageSaid, gone?: () => boolean): Promise<Uint8Array> {
    return this.line.run(PICTURES.includes(format) && !isSlow(format, options), () =>
      this.render(doc, format, options, focus, run, only, recording, said, gone).catch((error: unknown) => {
        throw isClosed(error) ? browserClosed(format, doc.name) : error
      }),
    )
  }

  private async render(doc: ArchDocument, format: ExportFormat, options: ExportRequestOptions, focus: string[] | null, run: PageJob['run'], only: string[] | null, recording: RecordingFilmed | null, said: PageSaid, gone?: () => boolean): Promise<Uint8Array> {
    const appUrl = this.appUrl()
    if (!appUrl) {
      throw new ExportError(`A ${format} export is rendered by the web app, which has not been built yet. Run "npm run build" and try again.`, 503)
    }
    const { diagram: _diagram, layer: _layer, shapes: _shapes, only: _only, phase: _phase, labelMode: _labelMode, layerNames: _layerNames, runNumbers: _runNumbers, layersApart: _layersApart, projection: _projection, scenario: _scenario, beat: _beat, time: _time, part: _part, whatIf: _whatIf, lens: _lens, work: _work, mode, view, viewport, theme, settle, timeout, ...passed } = options
    if (mode !== undefined && mode !== '2d' && mode !== '3d') throw new ExportError('"options.mode" must be "2d" or "3d".')
    if (view !== undefined) {
      const wanted = typeof view === 'string' ? view.trim().toLowerCase() : ''
      const known = PRESET_VIEWS.includes(wanted) || doc.views.some((v) => v.id === view || v.name.trim().toLowerCase() === wanted)
      if (!known) {
        const saved = showSome(doc.views.map((v) => v.name))
        // No field is named: this option is "view" over the API, --camera on the command line and "camera" in the MCP tools.
        throw new ExportError(`There is no camera or saved view called ${show(view)} in this diagram. Use iso, top, front, side, ${CLEAREST}${saved ? ` or a saved view: ${saved}` : ' (the diagram has no saved views)'}.`)
      }
    }
    const size = stageSize(viewport)
    const limit = givesUpAfter(timeout, isSlow(format, options))
    // A picture of the whole diagram is what someone asking over an API wants, wherever the camera happens to be;
    // one that closes in on a layer or on some shapes shows what the camera was pointed at.
    // Shapes shown alone stand where the picture of the whole diagram has them, unless the view as the camera has it was asked.
    const frame = only && passed.framing !== 'view' ? { framing: 'whole' } : {}
    // A script goes to the page in the job, as it was read: what was sent as the script and as its length stays here.
    const { script: _script, duration: _duration, ...besideScript } = passed
    // The ticks of the film of a kept recording go to the page in the job as well.
    const besideTicks = Object.fromEntries(Object.entries(passed).filter(([key]) => !FILM_TICK_NAMES.some((tick) => tick === key)))
    const kept = recording && 'take' in recording ? recording : null
    // One of a layer is fitted to all that it has where the name of the layer is drawn: the name stands beside the shapes, and the camera looks at those alone.
    const named = options.layer !== undefined && options.shapes === undefined && [...PICTURES, 'pdf', 'pptx'].includes(format) && layerNamesDrawn(options.layerNames, { mode, camera: view, views: doc.views }, doc)
    const exportOptions: Record<string, unknown> = { framing: focus && !named ? 'view' : 'fit', ...(recording === null ? passed : 'script' in recording ? besideScript : besideTicks), ...frame, layerIds: layersAsked(doc, options) }

    // Its asker went while it waited its turn: no browser, no context and no page for it.
    if (gone?.()) throw askerGone()
    const made = async (context: BrowserContext): Promise<Uint8Array> => {
      const page = await context.newPage()
      const problems: string[] = []
      page.on('pageerror', (error) => problems.push(error.message))
      // The plain diagram is pictured in the Basic interface, as it always was; a scenario's work in AI factory:
      // the lead told step by step in Story (with its caption), the load at a moment in Simulate. The part, when
      // one was asked for, decides; else a step is Story's and a moment Simulate's.
      // The page opens on the smallest example: with no drawing named it would first draw the large one of a first run.
      const query = new URLSearchParams({ sample: SMALLEST_EXAMPLE, ui: '0', mode: mode ?? '3d', app: run ? 'factory' : 'basic' })
      if (run) query.set('view', run.view)
      if (theme === 'dark' || theme === 'light') query.set('theme', theme)
      await page.goto(`${appUrl}/?${query.toString()}`, { waitUntil: 'load', timeout: 60_000 })
      try {
        await page.waitForFunction(
          () => {
            const held = window as unknown as Record<string, PageApp | undefined>
            const app = held.__app ?? held.__arch3d
            return !!app?.bridge.root && !!app.bridge.camera
          },
          null,
          { timeout: 45_000 },
        )
      } catch (error) {
        if (isClosed(error)) throw error
        throw new ExportError(`The web app did not start in headless Chromium${problems.length ? `: ${wordsOfPage(problems[0])}` : '.'}`, 500)
      }
      await page.evaluate(() => document.fonts.ready.then(() => undefined))

      const pageJob: PageJob = {
        doc,
        format,
        options: exportOptions,
        view: view ?? null,
        focus,
        run,
        ...(only ? { only } : {}),
        ...(recording === null ? {} : 'script' in recording ? { script: recording.script } : { take: recording.take }),
        ...(kept?.ticks ? { ticks: kept.ticks.on, named: kept.ticks.named } : {}),
        settle: settleOfJob(settle),
        ...namesForPage(options.labelMode, { mode, camera: view, views: doc.views }, doc),
        ...(run && options.runNumbers === false ? { runNumbers: false } : {}),
        ...layerNamesForPage(options.layerNames, { mode, camera: view, views: doc.views }, doc),
        ...projectionForPage(options.projection, { mode, camera: view, views: doc.views }),
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      const expired = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ExportError(`The ${format} export took longer than ${Math.round(limit / 1000)} seconds and was stopped.`, 504)), limit)
      })
      try {
        const result = await Promise.race([page.evaluate(exportInPage, pageJob), expired])
        if ('refused' in result) throw refusedByPage(format, result.refused)
        if (result.waitedOut) console.error(waitedOutSaid(format))
        if (kept?.ticks) kept.notRecorded = ticksNotRecorded(kept.ticks, result.notRecorded)
        said.names = namesDrawn(result.names)
        said.layerNames = layerNamesDrawnHigh(result.layerNames)
        said.pose = result.pose
        return new Uint8Array(Buffer.from(result.base64, 'base64'))
      } catch (error) {
        if (error instanceof ExportError || isClosed(error)) throw error
        // Playwright prefixes page errors with the call that failed; the app's own sentence is what matters.
        const reason = firstLine(error).replace(/^page\.evaluate:\s*/, '').replace(/^Error:\s*/, '')
        throw exportFailed(format, wordsOfPage(reason))
      } finally {
        clearTimeout(timer)
      }
    }
    return this.inContext(size, (context) => unlessGone(gone, made(context)))
  }

  /** Closes every browser that was started. */
  async close(): Promise<void> {
    this.free.length = 0
    await Promise.all([...this.browsers].map((browser) => this.closed(browser)))
  }
}
