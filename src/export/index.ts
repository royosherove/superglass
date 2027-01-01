import { describeFactory } from '../api/factoryText'
import { asPlainBlock } from '../api/plainBlock'
import { fileTooLong, notWritten, readerRefuses } from '../api/tooLongSaid'
import { officialArtOf, officialArtReady } from '../art'
import { hearingWhatIsLeftOut } from '../art/drawn'
import type { Hears } from '../art/drawn'
import { engine, factoryGraph, groundOf, openScenario, runReader, useRun } from '../factory'
import type { TriedRun } from '../factory'
import { bottleneckDocument, inLineAt, triedRows } from '../factory/bottleneck'
import type { FactoryGraph, RunReader, SimulateOptions } from '../factory/engine'
import { traceText } from '../factory/observe'
import { runNumbersShown } from '../factory/runNumbers'
import { resultsText, verdict } from '../factory/simulate'
import { buildStoryboard, storyScript } from '../factory/story'
import type { Storyboard } from '../factory/story'
import { changedShape, constraintOf } from '../factory/waits'
import type { Constraint } from '../factory/waits'
import { backgroundOf } from '../model/backgroundOf'
import { flattenToRoot, openDiagramName } from '../model/diagrams'
import { hasLoad, isTour } from '../model/factory'
import { fileEndWritten } from '../model/fileEnds'
import { laidApart } from '../model/layersApart'
import { documentAsDrawn } from '../model/linkedDiagram'
import { phasesOf } from '../model/phases'
import { asDrawn } from '../model/stageGaps'
import { serializeDocument, writtenTooLong } from '../model/validate'
import type { ArchDocument, FactoryRun, ID, Scenario, WhatIf } from '../model/types'
import { NAME } from '../name.mjs'
import { withoutCut } from '../scene/layerDive'
import { withPicturesInHand } from '../remote/files'
import { docOnStage } from '../store/docOnStage'
import { useDoc } from '../store/docStore'
import { brandCalled } from '../look/brandCalled'
import { brandTypeOf, fontInFileSays, fontNotInFileSays, modelWordsSay } from '../look/brandType'
import { useUI } from '../store/uiStore'
import { picturesNotInFile } from '../ui/explain/words'
import { useWorkspaceNames } from '../ui/linkedDiagram/workspaceNames'
import { count } from '../ui/wrap/words'
import { framingAsked, hearingPicturesLeftBare, whenDiagramIsSteady, withCaptureLock } from './capture'
import type { CaptureBackground, CaptureFraming } from './capture'
import { useExportRun } from './dialog/run'
import { downloadBlob, exportFileName, nameAsOf, safeFileName } from './download'
import { captureImage, DEFAULT_IMAGE_SCALE } from './image'
import type { CapturedImage, ImageFormat } from './image'
import { stageHoldsModels } from './modelsInHand'
import { captureStory, stageFor } from './story/capture'
import { filmName, filmOf, filmSize } from './movie'
import { runEndSaid } from './runEnd'
import type { FormatEnd } from './runEnd'
import { aTurnOfThePage } from './turn'
import { recordVideo } from './video'
import type { VideoFormat, VideoMotion, VideoQuality } from './video'

// These are the page's exports: they show the 3D models that the page's stage has in hand (./modelsInHand.ts).
stageHoldsModels(() => import('../scene/nodes/modelsHeld').then((hold) => hold.modelShown))

/**
 * Export entry points: one function for every format, plus the two shortcuts the rest of the app calls
 * (quick export and copy to clipboard).
 *
 * Pictures and video are rendered here (capture.ts, image.ts, video.ts). The vector formats, the 3D model and
 * their libraries are loaded the first time someone asks for them, so they cost nothing at startup.
 *
 * Every format shows the diagram that is open on the stage (the root, or the diagram inside a shape), and is
 * named after it. The one exception is JSON, which is always the whole document: every diagram inside every
 * shape, written with the root diagram open, whichever one happens to be on the stage.
 *
 * Every format but JSON also shows what the stage shows: while "show only" is on (§4.17) the shapes that are
 * out of sight, and the connectors that lead to them, are left out of the file.
 *
 * In the AI factory interface what is drawn from the stage has the run in it (docs/design/ai-factory-core.md,
 * 5.2 and 5.3): a picture, and the picture that opens a PDF or a deck, show the work, what the shapes show, the
 * callouts and the caption as they stand; a video or a GIF records the playback, the scenario step by step or
 * the run in time, and leaves it as it was found. `run: false` leaves the run out of all of them. The formats
 * drawn from the document (SVG, the pages of a PDF or a deck, the 3D model) show nothing of a run.
 *
 * `options.what` says what is exported (docs/design/ai-factory-spec.md, 13). With nothing said it is the
 * diagram, and everything above holds. The others are of the scenario in hand: its story (a clip, slides as
 * PowerPoint or PDF, or a numbered list as text), its results (a picture or a clip of the run of the load, or
 * the results as text), the trace of the piece of work that is followed (text), the factory as text, and the
 * bottleneck of its load with what to try (text; ai-factory-toc.md, T8.2). Text is Markdown, which goes with
 * these five only: the diagram has no Markdown.
 */

export type ExportFormat = 'png' | 'jpeg' | 'webp' | 'svg' | 'pdf' | 'pptx' | 'mp4' | 'webm' | 'gif' | 'glb' | 'json' | 'md'

/**
 * What an export is of (13): the diagram, or one of the five things an AI factory can be taken away as. The
 * sixth, the bottleneck, is the Bottleneck view's (ai-factory-toc.md, T8.2): the dialog lists it from the moment
 * that view has its tab (`entriesListed` of dialog/formats.ts), and it is made for whoever asks for it by name.
 */
export type ExportWhat = 'diagram' | 'story' | 'results' | 'trace' | 'factory' | 'bottleneck' | 'movie'

export interface ExportResult {
  blob: Blob
  filename: string
}

export type ExportProgress = (fraction: number, message?: string) => void

/** Options for `exportDiagram`. Every one is optional; each format reads the ones that apply to it. */
export interface ExportOptions {
  /**
   * What to export. Absent: `'diagram'`, and everything is as it always was. `'story'`: the story of the
   * scenario in hand, as MP4, WebM, GIF, PowerPoint, PDF or Markdown. `'results'`: the run of its load, as PNG,
   * MP4 or Markdown. `'trace'`: the piece of work that is followed, or all work, as Markdown. `'factory'`: the
   * drawing read back in sentences, as Markdown. `'bottleneck'`: what holds the factory back in the run of the
   * load, what to try and what was tried, as Markdown. A format the entry does not have is refused.
   */
  what?: ExportWhat
  /**
   * A story: the stops to export, counted from 1, both included. Default: all of them. A clip then starts at
   * rest on the stop before the first, with no title; slides and text keep the title and the end. The file
   * says the range after the scenario ("… - Month-end close, steps 9 to 12"), so that the ranges of one story
   * are files of their own.
   */
  steps?: [number, number]
  /** The movie to export (`what: 'movie'`): its id or its name. Default: the document's first movie. */
  movie?: string
  /**
   * With `what: 'movie'` and the format `png`: the second of the film to make ONE picture of, the frame the
   * film's file has there. No entry of the dialog: the server asks it, so that an agent sees what it authored.
   */
  second?: number
  /** Pixels (pictures and video). Pictures default to the stage's size times `scale`; video to 1920 × 1080. */
  width?: number
  height?: number
  /** Pictures: multiple of the stage's size when no width / height is given (default 2). */
  scale?: number
  /** Pictures: 0..1 for JPEG and WebP. Video: 'medium' | 'high' | 'very-high'. */
  quality?: number | VideoQuality
  /**
   * `'document'` (default: the diagram's own background), `'transparent'` or a `#rrggbb` colour.
   * Formats without transparency (JPEG, MP4, slides, pages) use the diagram's background or white instead.
   */
  background?: CaptureBackground
  /**
   * Pictures: `'view'` shows what the stage shows; `'fit'` keeps the angle but zooms and centres on the whole
   * diagram. Default `'view'`; the picture that opens a PDF or a deck is fitted unless this says otherwise.
   */
  framing?: CaptureFraming
  /** Video: frames per second and length in seconds. */
  fps?: number
  duration?: number
  /**
   * Video: what moves during the clip: the camera, and in Basic the data flow, in AI factory the playback
   * (`motion.playback`, `motion.from`, `motion.speed`). A clip that records the playback is as long as the
   * playback takes, whatever `duration` says.
   */
  motion?: VideoMotion
  /**
   * AI factory, pictures and video: `false` leaves the run out (the work, what the shapes show, the callouts
   * and the caption), and a clip then records nothing of it. Default true. Not read in Basic.
   */
  run?: boolean
  /**
   * AI factory, pictures and video: put the name of the scenario in hand in the file's name, after the
   * diagram's. Default: in a clip that records the playback; not in anything else. Never when the run is left
   * out, and not read in Basic.
   */
  scenarioName?: boolean
  /**
   * PDF and PowerPoint: open with a picture of the current view. Default: in the 3D view only. The 2D view is the
   * picture the next page draws anyway, as artwork that stays sharp, so there it is left out unless asked for.
   */
  includeView?: boolean
  /** PDF and PowerPoint: one page per layer after the page with the whole diagram (default true). */
  perLayer?: boolean
  /** PDF and PowerPoint: a section for each diagram inside a shape, after the pages of the open diagram (default true). */
  includeSubDiagrams?: boolean
  /** PowerPoint: the font of all text, by its name (default Arial Narrow). */
  fontFace?: string
  /** PDF: `'slide'` (16:9, default), `'a4'` or `'letter'`; always landscape. */
  pageSize?: 'slide' | 'a4' | 'letter'
  /** SVG: carry the label font inside the file, so the text looks the same on any machine (default true). */
  embedFont?: boolean
  /** 3D model: include the translucent layer sheets (default: as shown on the stage). */
  sheets?: boolean
  /** 3D model: include text labels (default true). */
  labels?: boolean
  /** 3D model: include a base plate in the diagram's background colour (default true). */
  base?: boolean
  /**
   * The layers a picture was asked for by name: its DRAWN forms (the pages of a PDF, the slides, the SVG) hold
   * them alone, with no line that fades toward the others. The stage's own picture (a PNG, the picture that
   * opens a PDF or a deck) is taken as ever: in 3D the lines that leave a layer say where its work goes. No
   * entry of the dialog: the server asks it for its `options.layer`, with the other layers hidden in its copy
   * of the drawing. Absent: the drawing as it stands, a hidden layer with its ghost lines.
   */
  layerIds?: readonly ID[]
  /** Aborting it cancels the export, which then rejects with an `AbortError`. */
  signal?: AbortSignal
}

interface FormatInfo {
  /** Short name as people say it: "PNG", "PowerPoint". */
  name: string
  /** Without the leading dot; may be compound. */
  extension: string
  mime: string
}

export const EXPORT_FORMATS: Record<ExportFormat, FormatInfo> = {
  png: { name: 'PNG', extension: 'png', mime: 'image/png' },
  jpeg: { name: 'JPEG', extension: 'jpg', mime: 'image/jpeg' },
  webp: { name: 'WebP', extension: 'webp', mime: 'image/webp' },
  svg: { name: 'SVG', extension: 'svg', mime: 'image/svg+xml' },
  pdf: { name: 'PDF', extension: 'pdf', mime: 'application/pdf' },
  pptx: {
    name: 'PowerPoint',
    extension: 'pptx',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  },
  mp4: { name: 'MP4', extension: 'mp4', mime: 'video/mp4' },
  webm: { name: 'WebM', extension: 'webm', mime: 'video/webm' },
  gif: { name: 'GIF', extension: 'gif', mime: 'image/gif' },
  glb: { name: 'GLB', extension: 'glb', mime: 'model/gltf-binary' },
  // A drawing's ending as it is written, without its dot.
  json: { name: 'JSON', extension: fileEndWritten('drawing').slice(1), mime: 'application/json' },
  md: { name: 'Markdown', extension: 'md', mime: 'text/markdown' },
}

export function isExportFormat(value: unknown): value is ExportFormat {
  return typeof value === 'string' && Object.hasOwn(EXPORT_FORMATS, value)
}

/**
 * What can be exported, by the name the dialog's switch gives it, with the formats each has in the order they
 * are offered (13, the table). The diagram's are the eleven it always had: Markdown is not one of them.
 */
export const EXPORT_WHAT: Record<ExportWhat, { name: string; formats: readonly ExportFormat[] }> = {
  diagram: { name: 'The diagram', formats: ['png', 'jpeg', 'webp', 'svg', 'pdf', 'pptx', 'mp4', 'webm', 'gif', 'glb', 'json'] },
  story: { name: 'The story', formats: ['mp4', 'webm', 'gif', 'pptx', 'pdf', 'md'] },
  results: { name: 'The results', formats: ['png', 'mp4', 'md'] },
  trace: { name: 'The trace', formats: ['md'] },
  factory: { name: 'The factory as text', formats: ['md'] },
  bottleneck: { name: 'The bottleneck', formats: ['md'] },
  movie: { name: 'The movie', formats: ['mp4', 'webm', 'gif'] },
}

export function isExportWhat(value: unknown): value is ExportWhat {
  return typeof value === 'string' && Object.hasOwn(EXPORT_WHAT, value)
}

/** Whether that entry can be exported in that format. */
export function exportsAs(what: ExportWhat, format: ExportFormat): boolean {
  return EXPORT_WHAT[what].formats.includes(format)
}

/** Whether one picture of a movie's film is asked: the movie, as a PNG, at a second of the film (`ExportOptions.second`). */
function isFilmFrame(what: ExportWhat, format: ExportFormat, options: ExportOptions): boolean {
  return what === 'movie' && format === 'png' && number(options.second) !== undefined
}

function orList(names: readonly string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`
}

/** Why an entry is not exported in a format it does not have: a sentence that names the ones it has. */
export function notExportedAs(what: ExportWhat, format: ExportFormat): string {
  const has = orList(EXPORT_WHAT[what].formats.map((one) => EXPORT_FORMATS[one].name))
  const text = format === 'md' ? ' Markdown is for the story, the results, the trace, the factory as text and the bottleneck.' : ''
  return `${EXPORT_WHAT[what].name} can be exported as ${has}, not as ${EXPORT_FORMATS[format].name}.${text}`
}

/** Formats that take seconds rather than a moment, and so get a progress bar and a Cancel button. */
export function isSlowFormat(format: ExportFormat): format is VideoFormat {
  return format === 'mp4' || format === 'webm' || format === 'gif'
}

/** The picture that opens a PDF or a deck: 16:9, sharp on a projector, small enough to mail. */
const HERO_SIZE = { width: 2560, height: 1440 }

/* Options arrive from menus, scripts and tests as well as from the dialog, so nothing about them is taken on trust. */

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function flag(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

/** The layers a picture was asked for by name (`ExportOptions.layerIds`); undefined where none was. */
function layersAsked(options: ExportOptions): readonly ID[] | undefined {
  return Array.isArray(options.layerIds) ? options.layerIds : undefined
}

/** Leaves out the options nobody set, so each exporter's own defaults apply. */
function defined<T extends object>(options: T): Partial<T> {
  return Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) as Partial<T>
}

function typed(blob: Blob, mime: string): Blob {
  return blob.type ? blob : new Blob([blob], { type: mime })
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('The export was cancelled.', 'AbortError')
}

/**
 * "Show only" (docs/ARCHITECTURE.md §4.17): the shapes the stage is showing right now, for the exporters that
 * draw from the document rather than from the stage (SVG, PDF, PowerPoint, the 3D model). Null: every shape.
 * Pictures and video need nothing: they are the stage.
 */
export function shownShapes(): { shownNodeIds: readonly ID[] | null } {
  return { shownNodeIds: useUI.getState().shownNodeIds }
}

function picture(format: ImageFormat, options: ExportOptions): Promise<CapturedImage> {
  return captureImage({
    format,
    width: number(options.width),
    height: number(options.height),
    scale: number(options.scale),
    quality: number(options.quality),
    background: text(options.background),
    framing: framingAsked(options.framing),
    run: flag(options.run),
  })
}

/** Options the PDF and PowerPoint builders share, including the picture of the view that opens the file. */
async function pageOptions(options: ExportOptions, onProgress?: ExportProgress) {
  let heroImage: { dataUrl: string; width: number; height: number; view: '2d' | '3d' } | undefined
  if (flag(options.includeView) ?? useUI.getState().viewMode === '3d') {
    onProgress?.(0.1, 'Taking a picture of the view')
    // On a page the diagram should fill the picture, however far the stage happens to be zoomed out.
    const framing = options.framing === 'view' ? 'view' : 'fit'
    const { dataUrl, width, height } = await picture('png', { ...HERO_SIZE, background: options.background, framing, run: options.run })
    // Which view it is a picture of: a deck names the picture after it ("3D view" only when it is one).
    heroImage = { dataUrl, width, height, view: useUI.getState().viewMode === '2d' ? '2d' : '3d' }
  }
  return defined({
    heroImage,
    perLayer: flag(options.perLayer),
    layerIds: layersAsked(options),
    includeSubDiagrams: flag(options.includeSubDiagrams),
    background: text(options.background),
    ...shownShapes(),
  })
}

/** The formats that draw the diagram flat from the document itself, not from the stage. */
const DRAWN_FLAT: ReadonlySet<ExportFormat> = new Set<ExportFormat>(['svg', 'pdf', 'pptx'])

/** The diagram, in each of the formats it has. `tell`: the export's own hearer, which a PDF tells each picture that it leaves out. */
async function produceDiagram(
  format: ExportFormat,
  doc: ArchDocument,
  options: ExportOptions,
  onProgress: ExportProgress | undefined,
  signal: AbortSignal | undefined,
  tell: Hears,
): Promise<Blob> {
  const { mime } = EXPORT_FORMATS[format]
  // The formats drawn from the document leave out the layers a cut has taken off the stage, as the stage does
  // (scene/layerDive.ts). JSON is the whole document: a cut is a way of looking and is never written.
  // With a phase on the stage they draw the document AS OF it, as the stage does: a set of shapes cannot leave out a connector between two shapes that both stay.
  // Room under a layer on the stage is a way of looking too: they draw every layer where the drawing puts it.
  // The layers are laid apart in the whole drawing, before a phase takes shapes out of it: a layer has one place in every phase.
  if (DRAWN_FLAT.has(format) && layersAsked(options)?.length !== 1) doc = laidApart(doc)
  if (format !== 'json') doc = withoutCut(asDrawn(docOnStage(doc)))
  switch (format) {
    case 'png':
    case 'jpeg':
    case 'webp': {
      onProgress?.(0.2, 'Rendering the picture')
      return (await picture(format, options)).blob
    }
    case 'svg': {
      onProgress?.(0.3, 'Drawing the diagram')
      const { loadSvgFonts, renderSvg, solidPictures } = await import('./svg')
      const embedFont = options.embedFont !== false
      if (embedFont) await loadSvgFonts()
      const { brandFilesOf } = await import('../look/brandFiles')
      const brandFiles = embedFont ? await brandFilesOf(doc) : null
      const background = text(options.background)
      const page = background === 'transparent' ? null : background === 'document' ? undefined : background
      const { svg } = renderSvg(doc, defined({ layerIds: layersAsked(options), background: page, embedFont, brandFiles, solidPictures: await solidPictures(doc), ...shownShapes() }))
      return new Blob([svg], { type: `${mime};charset=utf-8` })
    }
    case 'pdf': {
      const pages = await pageOptions(options, onProgress)
      throwIfAborted(signal)
      onProgress?.(0.5, 'Laying out the pages')
      const { buildPdf } = await import('./pdf')
      const pageSize = options.pageSize === 'a4' || options.pageSize === 'letter' ? options.pageSize : undefined
      return typed(await buildPdf(doc, defined({ ...pages, pageSize, signal, tell })), mime)
    }
    case 'pptx': {
      const pages = await pageOptions(options, onProgress)
      throwIfAborted(signal)
      onProgress?.(0.5, 'Building the slides')
      const { buildPptx } = await import('./pptx')
      return typed(await buildPptx(doc, defined({ ...pages, fontFace: text(options.fontFace) })), mime)
    }
    case 'mp4':
    case 'webm':
    case 'gif':
      return recordVideo(
        {
          format,
          width: number(options.width),
          height: number(options.height),
          fps: number(options.fps),
          duration: number(options.duration),
          motion: options.motion && typeof options.motion === 'object' ? options.motion : undefined,
          background: text(options.background),
          quality: typeof options.quality === 'string' ? options.quality : undefined,
          run: flag(options.run),
        },
        onProgress,
        signal,
      )
    case 'glb': {
      onProgress?.(0.2, 'Building the 3D model')
      const { buildGlb } = await import('./glb')
      return buildGlb(doc, {
        sheets: flag(options.sheets),
        labels: flag(options.labels),
        base: flag(options.base),
        ...shownShapes(),
      })
    }
    case 'json': {
      // Asked before the text is made: a file longer than a drawing file may be is not opened again.
      const tooLong = writtenTooLong(doc)
      if (tooLong) throw new Error(fileTooLong(tooLong, 'exported'))
      // The whole document in the form files are written in: the root diagram open, every sub-diagram stored.
      const text = serializeDocument(flattenToRoot(doc))
      // And read as its file will be: a file that the reader refuses is not opened again.
      const refused = readerRefuses(text)
      if (refused) throw new Error(notWritten(refused, 'exported'))
      return new Blob([text], { type: mime })
    }
    case 'md':
      // Refused before it gets here; said again so that no path writes a diagram as text.
      throw new Error(notExportedAs('diagram', format))
  }
}

/* ------------------------------------------------------------------ the scenario in hand, worked out with no stage */

/** A run with what reads it: what a board and the texts are written from. */
interface Worked {
  run: FactoryRun
  graph: FactoryGraph
  reader: RunReader
}

/** The what-if on the stage, when the scenario in hand has it. */
function stagedWhatIf(scenario: Scenario): WhatIf | null {
  const id = useRun.getState().whatIf
  return id === null ? null : (scenario.whatIfs?.find((one) => one.id === id) ?? null)
}

/**
 * Works a part of the scenario in hand out with the engine, with no stage: the same inputs give the same record
 * as the run the stage shows (4.8), down to its id. The what-if on the stage is in it unless `plain`: said by
 * its id alone, as the run store asks for a run (5.3), and the engine lays its changes in itself (R16).
 */
function workOut(part: 'lead' | 'load', plain = false): Worked {
  const graph = factoryGraph()
  const scenario = openScenario()
  const tried = plain ? null : stagedWhatIf(scenario)
  const options: SimulateOptions = { part }
  if (tried) options.whatIf = tried.id
  try {
    let run = engine.simulate(graph, scenario, options)
    // A record that outgrew the engine's limits is worked out again in less detail, as the stage does.
    if (run.stopped === 'tooBig') run = engine.simulate(graph, scenario, { ...options, detail: 'light' })
    return { run, graph, reader: engine.readRun(run, graph) }
  } catch {
    throw new Error(`"${scenario.name}" could not be worked out, so there is nothing of it to export.`)
  }
}

/**
 * The bottleneck of a load as the runtime reads one (`registerConstraint`): the one rule, with Simulate's verdict
 * of the run alone. Null where the rule cannot read the record: no bottleneck is named for it, as on the stage.
 */
function bottleneckOf({ run, graph, reader }: Worked): Constraint | null {
  try {
    return constraintOf(run, graph, reader, verdict(run, graph, reader))
  } catch {
    return null
  }
}

/**
 * The runtime's trail of what was tried (`useRun.tried`) with a row for each of these records of the load that
 * it has none for with its bottleneck read: the row the runtime itself writes once such a record has stood whole
 * on the stage (`noteWhole` in src/factory/runStore.ts: what the run came to, its bottleneck, the one shape its
 * what-if changes). The trail holds what was PLAYED in this session, and a bottleneck is read in idle time. So,
 * asked from a view that plays the lead, or the moment a what-if went on the stage, it has no row for the record
 * the text is of or for the run with no what-if beside it, and the writer, which reads both from these rows,
 * would say neither where the line moved nor what the what-if came to: another text than the same export made
 * in the Bottleneck view (ai-factory-toc.md, T8.2: one text). A row the trail has whole is left as it is, and
 * the trail itself is not written: what a person tried is the runtime's to keep.
 */
function trailWith(scenario: Scenario, trail: readonly TriedRun[], records: readonly Worked[]): readonly TriedRun[] {
  const ground = groundOf(scenario)
  let next = trail
  for (const record of records) {
    const { run, graph } = record
    if (run.part !== 'load' || run.asDrawn) continue
    const whatIf = run.whatIf ? run.whatIf.id : null
    const tried = whatIf === null ? null : (scenario.whatIfs?.find((one) => one.id === whatIf) ?? null)
    // A what-if the scenario does not have (a trial of "Prove it", which is in no file) is the runtime's alone.
    if (whatIf !== null && tried === null) continue
    const has = next.find((row) => row.whatIf === whatIf && row.ground === ground)
    if (has && has.constraint !== null) continue
    const constraint = bottleneckOf(record)
    if (constraint === null) continue
    if (has) {
      // Its bottleneck is not read yet: the row keeps its place and everything else the runtime wrote of it.
      next = next.map((row) => (row === has ? { ...has, constraint } : row))
      continue
    }
    // Not there: made as the runtime makes it. The run with no what-if is called what the rows' own writer
    // calls it (its first row, always there), so its words are written in one place.
    const name = tried ? tried.name : (triedRows(scenario, [])[0]?.name ?? '')
    const at = changedShape(tried, graph)
    next = [...next, { whatIf, name, ground, summary: engine.summarize(run, name, new Date().toISOString()), constraint, ...(at === undefined ? {} : { at }) }]
  }
  return next
}

/**
 * The run on the stage with what reads it, when it is whole and of the scenario in hand. Null otherwise: there
 * is none, it is still being worked out, or the factory or the scenario changed since.
 */
function runOnStage(): Worked | null {
  const { run, status, alone } = useRun.getState()
  const reader = runReader()
  if (!run || !reader || status !== 'ready' || run.scenario.id !== openScenario().id) return null
  const { doc } = useDoc.getState()
  // A run of the open inner diagram alone was worked out on that diagram's own graph (I7).
  const graph = alone && doc.openDiagramId ? engine.readFactory(doc, { root: doc.openDiagramId }) : factoryGraph()
  return { run, graph, reader }
}

/**
 * The run of a part that a text is written of, with the run it is set beside. It is the run on the stage when
 * that is of this part, else one from the engine, with the what-if that is on the stage. Beside it stands the
 * record the stage keeps beside its run, where the run on the stage is the one written of; else, with a what-if
 * on the stage, the same part worked out with no what-if; else nothing.
 */
function workedBeside(part: 'lead' | 'load', scenario: Scenario): Worked & { was: FactoryRun | null } {
  const staged = runOnStage()
  const onStage = staged !== null && staged.run.part === part
  const { run, graph, reader } = onStage ? staged : workOut(part)
  const beside = onStage ? (useRun.getState().comparing?.run ?? null) : null
  const was = beside ?? (stagedWhatIf(scenario) ? workOut(part, true).run : null)
  return { run, graph, reader, was }
}

/** A range of a story's stops as it is taken: two whole numbers from 1, the second not below the first. Else none. */
function stepRange(steps: unknown): [number, number] | undefined {
  if (!Array.isArray(steps) || steps.length !== 2) return undefined
  const from = number(steps[0])
  const to = number(steps[1])
  if (from === undefined || to === undefined) return undefined
  const first = Math.max(1, Math.floor(from))
  return [first, Math.max(first, Math.floor(to))]
}

/**
 * The story of the scenario in hand as the one list of frames for slides and text (9.9). It is made from the
 * lead's run as the engine works it out, not from the stage: text needs no canvas, and the frames are the beats
 * `captureStory` seeks. A tour has a board too: its captions, no lead and no end frame. With `steps`, the stops
 * of that range between the title and the end.
 */
export function storyBoard(steps?: [number, number]): Storyboard {
  const { run, graph, reader } = workOut('lead')
  const board = buildStoryboard(useDoc.getState().doc, graph, run, reader, reader.beats(), runNumbersShown())
  const range = stepRange(steps)
  if (!range) return board
  const within = (stop: number | null): boolean => stop !== null && stop >= range[0] && stop <= range[1]
  return { ...board, frames: board.frames.filter((frame) => frame.kind !== 'step' || within(frame.number)) }
}

/**
 * An entry as text, each by its one writer (12.2): the story as a numbered list (`storyScript`), the results
 * (`resultsText`), the trace of the piece of work that is followed or the list of all work (`traceText`), the
 * factory read back in sentences (`describeFactory`), and the bottleneck with what to try and what was tried
 * (`bottleneckDocument`). The same text the commands that copy it give. The story is a list in Markdown and is
 * its own file; the results, the trace, the factory and the bottleneck say the names of the drawing as they were
 * typed, and each stands in the file in one fenced block of plain text around that text (`asPlainBlock`).
 *
 * The results are of the load: its run and the run it is set beside are `workedBeside`'s. Their writer is handed the bottleneck of that load, so that "Worth a look" lists the findings about it
 * as the trace, a run's text and the bottleneck's own text do. The trace reads the run on the stage, whichever part it is of, and with no run makes that part's. It
 * is of the piece of work in hand as Observe has it (11.3): the one that is followed, or the only one when the
 * run has one piece of work (the lead's run, which Build and Story play); with none in hand, the list of all work.
 *
 * The bottleneck is of the part the Bottleneck view plays: the load where the scenario has one, else its lead,
 * of which the text says what held that one piece of work and names no bottleneck (ai-factory-toc.md, T3.3 "No
 * load"). Its run and the run it is set beside are `workedBeside`'s. Its verdict is the one Simulate's card says of that run (compared with what the card compares
 * it with), and what was tried is the runtime's trail of this load (`useRun.tried`) as the dock "Tried" lists it
 * (`triedRows`); of a run made with a what-if, that run and the run with no what-if beside it stand in the list
 * also where this session has not played them (`trailWith`), so the file is one text from whichever view it is asked.
 */
export function exportText(what: Exclude<ExportWhat, 'diagram'>, steps?: [number, number]): string {
  switch (what) {
    case 'story':
      return storyScript(storyBoard(steps))
    case 'movie':
      // A movie is a film and never a text: said as every format an entry does not have is said.
      throw new Error(notExportedAs(what, 'md'))
    case 'results': {
      const scenario = openScenario()
      const { run, graph, reader, was } = workedBeside('load', scenario)
      const whatIf = stagedWhatIf(scenario)
      // The findings about the bottleneck stand in this list too, after the eight (ai-factory-toc.md,
      // T6.2): the bottleneck of the load written of, by the reading the runtime holds of a load
      // (the one rule, with Simulate's verdict of the run alone). Never of a scenario that sends one piece of
      // work: no bottleneck is read from one piece of work (T4.3).
      const constraint = hasLoad(scenario) ? bottleneckOf({ run, graph, reader }) : null
      return asPlainBlock(resultsText(run, graph, reader, { was, whatIf, doc: useDoc.getState().doc, ...(constraint ? { constraint } : {}) }))
    }
    case 'trace': {
      const staged = runOnStage()
      // While a run is handed in (a recorded run: the owner's feature "traces") the text is of that run, which is
      // of no scenario in hand: read as the stage reads it, and nothing is worked out afresh.
      const { handed, run: shown } = useRun.getState()
      const reads = handed ? runReader() : null
      const { run, graph, reader } = shown && reads ? { run: shown, graph: factoryGraph(), reader: reads } : (staged ?? workOut(useRun.getState().part))
      const followed = useRun.getState().followCase
      const cases = reader.cases()
      // A piece of work that was followed in another run is not in hand in this one.
      const inHand = followed !== null && cases.some((one) => one.case === followed) ? followed : cases.length === 1 ? cases[0].case : null
      // The bottleneck the runtime holds is of the load's record: it goes with that record when it is the one on
      // the stage, so the text has the findings about it as Observe's tab has them (ai-factory-toc.md, T6.2).
      const constraint = staged !== null && run.part === 'load' ? useRun.getState().constraint : null
      return asPlainBlock(constraint ? traceText(run, graph, reader, inHand, { constraint }) : traceText(run, graph, reader, inHand))
    }
    case 'factory':
      return asPlainBlock(describeFactory(useDoc.getState().doc))
    case 'bottleneck': {
      const scenario = openScenario()
      // The part the Bottleneck view has on the stage (the run store's `partWished`): the load only while the
      // scenario has one. A scenario that sends one piece of work is read from its lead, so the file says what
      // the view's card says there: what held that piece of work, never a bottleneck or a thing to try (T3.3,
      // T4.1 row 1, T4.3). Asked for the load, the engine would answer a record of the load with one piece of
      // work in it, and the rule would read that as a stream that keeps up.
      // A tour has no lead (2.3): nothing arrives in it, and its text stays the verdict's own sentence (T4.1 row 2).
      const part = hasLoad(scenario) || isTour(scenario) ? 'load' : 'lead'
      const { run, graph, reader, was } = workedBeside(part, scenario)
      const said = verdict(run, graph, reader, was)
      // Of a load made with a what-if, set beside the same load with no what-if: how many stood in line at the
      // end of each, at the shape work waited at for longest in this one. The writer has one record; with both
      // counts a line that moved is said as the view's card says it ("… The line moved to Coding agents: 546 in
      // line, was 185."; the text of a run is handed the same by `describeRun`).
      const longest = run.totals.bottleneck
      const base: Worked | null = part === 'load' && run.whatIf && was && !was.whatIf && !was.asDrawn ? { run: was, graph, reader: engine.readRun(was, graph) } : null
      const lines = base && longest !== null ? { now: inLineAt(run, graph, reader, longest, run.ended), was: inLineAt(base.run, graph, base.reader, longest, base.run.ended) } : null
      // What was tried is the runtime's trail, and the writer reads the run with no what-if from it: where the
      // trail has no row yet for the two records in hand here, they stand in, so that the file says the same
      // from whichever view it is asked (`trailWith`).
      const trail = trailWith(scenario, useRun.getState().tried, base ? [base, { run, graph, reader }] : [])
      // The drawing goes with the trail, so that a round before "Keep this change and look for the next bottleneck" is named by its changes
      // in words (T3.5: "Before, on top of Reviewers: works all hours:"). What the view's
      // store kept is not read here: the changes say the same.
      const opts = { doc: useDoc.getState().doc, scenario, trials: triedRows(scenario, trail, undefined, graph), ...(lines ? { lines } : {}) }
      return asPlainBlock(bottleneckDocument(run, graph, reader, said, opts))
    }
  }
}

function markdown(words: string): Blob {
  return new Blob([words], { type: `${EXPORT_FORMATS.md.mime};charset=utf-8` })
}

/**
 * The size a movie's film is made at where whoever asks says no size, or one side alone (a door: the dialog
 * says both): the film's own picture for its shape, as large as that side says.
 */
function filmSized(options: ExportOptions, shape: Parameters<typeof filmSize>[0], format: VideoFormat): ExportOptions {
  const [width, height] = [number(options.width), number(options.height)]
  if (width !== undefined && height !== undefined) return options
  const own = filmSize(shape, format, null)
  const scale = width !== undefined ? width / own.width : height !== undefined ? height / own.height : 1
  return { ...options, width: Math.round(own.width * scale), height: Math.round(own.height * scale) }
}

/** A clip of the stage whose playback the entry decides: what was asked of the camera stays, what is recorded is `motion`'s. `frameAt`: the one frame of it at that second, as a picture, in the clip's place. */
function clip(format: VideoFormat, options: ExportOptions, motion: VideoMotion, onProgress: ExportProgress | undefined, signal: AbortSignal | undefined, frameAt?: number): Promise<Blob> {
  return recordVideo(
    {
      format,
      ...(frameAt === undefined ? {} : { frameAt }),
      width: number(options.width),
      height: number(options.height),
      fps: number(options.fps),
      motion: { ...(options.motion && typeof options.motion === 'object' ? options.motion : {}), ...motion },
      background: text(options.background),
      quality: typeof options.quality === 'string' ? options.quality : undefined,
    },
    onProgress,
    signal,
  )
}

/**
 * The story (9.9): a clip of it told from its title to its end, a slide or a page for each frame of the board
 * with a picture of the stage under words that can be edited, or the numbered list as text. The clip and the
 * pictures put the story on the stage themselves and leave everything as they found it (`stageFor`).
 */
async function produceStory(
  format: ExportFormat,
  doc: ArchDocument,
  options: ExportOptions,
  onProgress: ExportProgress | undefined,
  signal: AbortSignal | undefined,
): Promise<Blob> {
  const steps = stepRange(options.steps)
  if (isSlowFormat(format)) return clip(format, options, { playback: 'story', ...(steps ? { steps } : {}) }, onProgress, signal)
  if (format === 'pptx' || format === 'pdf') {
    onProgress?.(0.02, 'Working out the story')
    const board = storyBoard(steps)
    // The pictures take nearly all of the time: theirs is the middle of the bar.
    const pictures = await captureStory(board, { signal }, (fraction, message) => onProgress?.(0.05 + 0.8 * Math.max(0, Math.min(1, fraction)), message))
    throwIfAborted(signal)
    onProgress?.(0.9, format === 'pptx' ? 'Building the slides' : 'Laying out the pages')
    const { buildStoryPdf, buildStoryPptx } = await import('./story/slides')
    const build = format === 'pptx' ? buildStoryPptx : buildStoryPdf
    return typed(await build(board, pictures, defined({ background: backgroundOf(doc), fontFace: text(options.fontFace) ?? doc.settings.brand?.font?.name })), EXPORT_FORMATS[format].mime)
  }
  onProgress?.(0.5, 'Writing the story')
  return markdown(exportText('story', steps))
}

/**
 * The results (10.9): the stage as Simulate shows the load, with the headline as its caption, as a picture or
 * played in time; or the results as text. What the picture and the clip needed on the stage is put back.
 */
async function produceResults(
  format: ExportFormat,
  options: ExportOptions,
  onProgress: ExportProgress | undefined,
  signal: AbortSignal | undefined,
): Promise<Blob> {
  if (format === 'md') {
    onProgress?.(0.5, 'Writing the results')
    return markdown(exportText('results'))
  }
  onProgress?.(0.05, 'Putting the results on the stage')
  const putBack = await stageFor('results', signal)
  try {
    throwIfAborted(signal)
    if (format === 'mp4') return await clip(format, options, { playback: 'time' }, onProgress, signal)
    onProgress?.(0.4, 'Rendering the picture')
    // The results are the run: it is never left out of their picture.
    return (await picture('png', { ...options, run: undefined })).blob
  } finally {
    await putBack()
  }
}

/** One entry in one of its formats. `tell`: the export's own hearer, for the diagram's PDF (`produceDiagram`). */
function produce(
  what: ExportWhat,
  format: ExportFormat,
  doc: ArchDocument,
  options: ExportOptions,
  onProgress: ExportProgress | undefined,
  signal: AbortSignal | undefined,
  tell: Hears,
): Promise<Blob> {
  switch (what) {
    case 'diagram':
      return produceDiagram(format, doc, options, onProgress, signal, tell)
    case 'story':
      return produceStory(format, doc, options, onProgress, signal)
    case 'results':
      return produceResults(format, options, onProgress, signal)
    case 'trace':
    case 'factory':
      onProgress?.(0.5, what === 'trace' ? 'Writing the trace' : 'Reading the drawing')
      return Promise.resolve(markdown(exportText(what)))
    case 'bottleneck':
      onProgress?.(0.5, 'Finding the bottleneck')
      return Promise.resolve(markdown(exportText(what)))
    case 'movie': {
      // The movie's film: the recorder's clip with the camera on the movie's authored path (`VideoMotion.path`).
      const film = filmOf(doc, text(options.movie))
      if ('refused' in film) return Promise.reject(new Error(film.refused))
      // One picture of the film: the recorder tells the film to that frame as it tells the file's, and keeps that frame alone.
      if (isFilmFrame(what, format, options)) return clip('mp4', filmSized(options, film.movie.shape, 'mp4'), { path: film.movie.id }, onProgress, signal, number(options.second))
      if (!isSlowFormat(format)) return Promise.reject(new Error(notExportedAs(what, format)))
      return clip(format, filmSized(options, film.movie.shape, format), { path: film.movie.id }, onProgress, signal)
    }
  }
}

/**
 * What a file is named after. Everything that shows the open diagram carries that diagram's name (the
 * document's own name at the root); the JSON file is the whole document and keeps the document's name, the
 * same one "Save" uses.
 */
export function exportBaseName(doc: ArchDocument, format: ExportFormat): string {
  // A file of the drawing made while a phase holds the stage is of the drawing as of it, and its name says so; every phase at once keeps the name.
  const phase = format === 'json' ? undefined : phasesOf(doc).find((one) => one.id === useUI.getState().phaseHolds?.phase)
  return phase ? nameAsOf(plainBaseName(doc, format), phase) : plainBaseName(doc, format)
}

/**
 * The name with no word of a phase: the JSON file's, and that of what the running views show (the results, the
 * story, the trace, the bottleneck, a movie), which run all phases at once whichever phase is in hand.
 */
function plainBaseName(doc: ArchDocument, format: ExportFormat): string {
  return format === 'json' ? doc.name : openDiagramName(doc)
}

/** The formats that are drawn from the stage, at least in part, and so can have a run in them. */
export function showsStage(format: ExportFormat): boolean {
  return format === 'png' || format === 'jpeg' || format === 'webp' || format === 'pdf' || format === 'pptx' || isSlowFormat(format)
}

/**
 * Whether the scenario's name goes into the file's name (AI factory): as asked; and when nothing was asked, in
 * a clip that records the playback, which is a clip of that scenario. Never in Basic, never in a format that
 * shows nothing of a run, and never when the run is left out. Pure.
 */
export function namesScenario(format: ExportFormat, options: Pick<ExportOptions, 'run' | 'scenarioName' | 'motion'>, factory: boolean): boolean {
  if (!factory || !showsStage(format) || options.run === false) return false
  if (typeof options.scenarioName === 'boolean') return options.scenarioName
  return isSlowFormat(format) && options.motion?.playback !== 'still'
}

/**
 * A file's name with the scenario's after it: "Month-end close - A late invoice". A scenario that is named as
 * the diagram is (an example with one story) is not said twice.
 */
export function withScenarioName(base: string, scenario: string): string {
  const name = scenario.trim()
  return name === '' || name.toLowerCase() === base.trim().toLowerCase() ? base : `${base} - ${name}`
}

/** A range of a story's stops as a name says it: "steps 9 to 12"; one stop alone is "step 21". */
export function stepsInWords(range: readonly [number, number]): string {
  return range[0] === range[1] ? `step ${range[0]}` : `steps ${range[0]} to ${range[1]}`
}

/** How many characters of its name a file keeps before the extension: where `safeFileName` cuts a longer one. */
const NAME_LENGTH = 80

/**
 * A name with a range of a story's steps after it: "Month-end close, steps 9 to 12". The range is what tells
 * the files of one story apart, so in a name too long for a file the names before it give way, never the range.
 */
function withSteps(name: string, range: readonly [number, number]): string {
  return keptWhole(name, `, ${stepsInWords(range)}`)
}

/** A name with what tells its file apart after it, whole: where the two are too long for a file, the name gives way. */
function keptWhole(name: string, said: string): string {
  const safe = Array.from(safeFileName(name))
  const room = Math.max(1, NAME_LENGTH - said.length)
  // What is left at the end of a name that was cut (a space, the dash between two names) does not stay there.
  return `${safe.length > room ? safe.slice(0, room).join('').replace(/[\s.,-]+$/, '') : safe.join('')}${said}`
}

/**
 * A name with what the text is after it: "… - results", "… - trace", "… - bottleneck". That word is what tells
 * the texts of one scenario apart, so where the whole is too long for a file the names before it give way, never
 * the word ("… pull requ - bottleneck", not "… pull request - bottlen"). A name that fits is as it always was.
 */
function withWhat(name: string, what: string): string {
  const said = ` - ${what}`
  return Array.from(safeFileName(name)).length + said.length > NAME_LENGTH ? keptWhole(name, said) : `${name}${said}`
}

/**
 * What the file of an entry other than the diagram is named after (13: "names the file after the scenario").
 * The story: the diagram and the scenario, as a clip of the playback always was; and one that is of a range of
 * its steps says the range after them (`steps`), so that the ranges a long story is exported in, one after the
 * other, are files of their own. The results, the trace and the bottleneck: the diagram and the scenario with
 * what they are after it, so that four texts of one scenario are four files. The factory as text is the whole
 * document, and carries its name. Pure.
 */
export function entryBaseName(
  what: Exclude<ExportWhat, 'diagram'>,
  names: { diagram: string; document: string; scenario: string },
  steps?: readonly [number, number] | null,
): string {
  if (what === 'factory') return names.document
  const named = withScenarioName(names.diagram, names.scenario)
  // A movie named "…, movie" (the Movie view's one press names it so) says the word once.
  if (what === 'movie' && /\bmovie$/i.test(names.scenario.trim())) return named
  if (what !== 'story') return withWhat(named, what)
  return steps ? withSteps(named, steps) : named
}

/**
 * The name of the run that was handed in (a recorded run: the owner's feature "traces") while it is on the stage,
 * null with none. The trace is then of that run and of no scenario in hand: its file is named after the record,
 * and the dialog heads it so (`FactoryContext.recorded`). A clip or a picture of the view shows that run too, and
 * carries its name where it would carry the scenario's. Every other entry is of the scenario in hand.
 */
export function handedRunName(): string | null {
  const { handed, run } = useRun.getState()
  return handed && run ? run.scenario.name : null
}

/** What `exportDiagram` was asked to export: the diagram when nothing was said. Refuses a word it does not know. */
function whatOf(options: ExportOptions): ExportWhat {
  if (options.what === undefined || options.what === null) return 'diagram'
  if (!isExportWhat(options.what)) {
    throw new Error(`"${String(options.what)}" is not something ${NAME.display} can export. "what" is one of ${orList(Object.keys(EXPORT_WHAT))}.`)
  }
  return options.what
}

/**
 * Renders the open diagram in the given format, or with `options.what` the story, the results, the trace, the
 * factory as text or the bottleneck. `options` are format-specific; sensible defaults apply. The file is named after the diagram
 * it shows, and after the scenario where it is of one. A diagram that is still opening or closing is waited for.
 */
export async function exportDiagram(
  format: ExportFormat,
  options: ExportOptions = {},
  onProgress?: ExportProgress,
): Promise<ExportResult> {
  if (!isExportFormat(format)) throw new Error(`"${String(format)}" is not a format ${NAME.display} can export.`)
  const what = whatOf(options)
  if (!exportsAs(what, format) && !isFilmFrame(what, format, options)) throw new Error(notExportedAs(what, format))
  // A story's clip and slides and a picture or a clip of the results are the stage of the AI factory interface.
  // Basic's stage shows no run, and is left exactly as it is; the texts need no stage and are written anywhere.
  if (what !== 'diagram' && format !== 'md' && useUI.getState().appMode !== 'factory') {
    const shown = what === 'results' ? 'The results are shown' : `${EXPORT_WHAT[what].name} is shown`
    throw new Error(`${shown} on the stage of the AI factory interface. Switch to AI factory and export there, or export as Markdown.`)
  }
  const signal = options.signal instanceof AbortSignal ? options.signal : undefined
  throwIfAborted(signal)
  onProgress?.(0, 'Getting ready')
  // Nothing that draws is made with an official picture's square that lacks its sign: the pictures the document's
  // shapes name are waited for, in every diagram of it (a deck and a story draw shapes the stage has not drawn),
  // and the picture of a zone's sign with them: the files write it and the stage draws it.
  if (format === 'glb' && what === 'diagram') {
    // A 3D model writes the sign of a zone where its picture has come and is made without it where it has
    // not: the picture is asked for only where the text is written, and a set that cannot be had fails nothing.
    await officialArtReady(useDoc.getState().doc, 'shapes')
    if (options.labels !== false) await officialArtOf(useDoc.getState().doc).catch(() => undefined)
  } else if (format !== 'json' && format !== 'md') await officialArtReady(useDoc.getState().doc)
  // Read the document only once the stage has settled: while a shape explodes, "the open diagram" is changing.
  await whenDiagramIsSteady(signal)
  // What puts a story or the results on the stage remembers the stage as it finds it, to put it back so. A
  // picture that is still being taken (the dialog's preview, a copy of the view) holds the stage in a capture:
  // it is waited for, so that what is found, and put back, is the stage at rest.
  if (what !== 'diagram' && format !== 'md') {
    await withCaptureLock(async () => undefined)
    throwIfAborted(signal)
  }
  // The exporters read a picture where they build, without waiting: a stored picture is put in their hand here.
  const whole = await withPicturesInHand(useDoc.getState().doc, format)
  // A picture names a Diagram shape with what it links to and an account zone with its id, as the stage does. The document's own formats keep it as it is.
  const doc = format === 'json' || format === 'md' ? whole : documentAsDrawn(whole, useWorkspaceNames.getState().names)
  // Named for the scenario that is in hand as the export begins, like the diagram; a story of a range of its
  // steps for the range too, as it is taken. The trace of a run that was handed in is named after that record,
  // and so is a clip or a picture of the view made while it is on the stage: what it shows is that record.
  let base: string
  if (what !== 'diagram') {
    // A movie's film is named after the movie, whichever scenario is in hand.
    const namedAfter = (what === 'trace' ? handedRunName() : what === 'movie' ? filmName(doc, text(options.movie)) : null) ?? openScenario().name
    base = entryBaseName(what, { diagram: plainBaseName(doc, format), document: doc.name, scenario: namedAfter }, stepRange(options.steps))
  } else if (namesScenario(format, options, useUI.getState().appMode === 'factory')) base = withScenarioName(exportBaseName(doc, format), handedRunName() ?? openScenario().name)
  else base = exportBaseName(doc, format)
  // What the file leaves out of the drawing's pictures is heard while it is made and said after it: before it, no room has
  // answered. It is said of a file that is made: an export that was let go hands on no file, and says nothing of one.
  // A PDF tells this hearing itself what it leaves out, a picture that is too large for it among them: an address is said once.
  // A picture or a video of the stage holds a bare slab where a picture waited for its share: its frames say how many.
  const {
    made: { made: blob, leftOut },
    bare,
  } = await hearingPicturesLeftBare(() => hearingWhatIsLeftOut((hear) => produce(what, format, doc, options, onProgress, signal, hear)))
  // A maker may end in one task of the page (a story's slides as a PDF lay all their pages so): a person's Cancel is
  // a task that waited behind it. One turn of the page lets it in before the look: no file is handed on after it.
  await aTurnOfThePage()
  throwIfAborted(signal)
  if (leftOut !== '') useUI.getState().toast(leftOut, 'info')
  if (bare > 0) useUI.getState().toast(picturesNotInFile(bare), 'info')
  const font = what === 'diagram' ? await brandFontSaid(doc, format, options) : undefined
  if (font !== undefined) useUI.getState().toast(font, 'info')
  onProgress?.(1, 'Done')
  return { blob, filename: exportFileName(base, EXPORT_FORMATS[format].extension) }
}

/** What the app says of the font of the drawing's brand in a file that is made. Nothing of a picture, which is drawn in it. */
async function brandFontSaid(doc: ArchDocument, format: ExportFormat, options: ExportOptions): Promise<string | undefined> {
  const type = brandTypeOf(doc.settings)
  if (!type) return undefined
  const name = `"${brandCalled(type.name)}"`
  if (format === 'glb') return modelWordsSay(name)
  if ((format !== 'svg' && format !== 'pdf') || options.embedFont === false) return undefined
  const { brandFilesOf } = await import('../look/brandFiles')
  return ((await brandFilesOf(doc)) ? fontInFileSays : fontNotInFileSays)(name)
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function describe(error: unknown, format: ExportFormat): string {
  const reason = error instanceof Error && error.message ? error.message : ''
  return reason || `The ${EXPORT_FORMATS[format].name} export did not finish. Try again.`
}

/** One format of a run, with the options it is made with. */
export interface ExportJob {
  format: ExportFormat
  options?: ExportOptions
}

/**
 * Exports, saves the file to the downloads folder and confirms with a toast. Progress, cancelling and failure
 * are published on `useExportRun`, which the export dialog shows; when the dialog is not open a failure is
 * reported with a toast instead. Never rejects.
 */
export async function saveExport(format: ExportFormat, options: ExportOptions = {}): Promise<'saved' | 'cancelled' | 'failed' | 'busy'> {
  const outcomes = await saveExports([{ format, options }])
  return outcomes === 'busy' ? 'busy' : outcomes[0]
}

/**
 * Exports several formats in one run, one at a time (they share the renderer), in the order given. Each file is
 * saved the moment it is made. A format that fails does not stop the next one. Cancel stops the format that is
 * being made and every one that waits; what was saved before stays. The end of the run is said once, by
 * `runEndSaid`: which formats were exported and which were not. Answers what became of each format, in the
 * order given. Never rejects.
 */
export async function saveExports(jobs: ExportJob[]): Promise<Array<'saved' | 'cancelled' | 'failed'> | 'busy'> {
  const ui = useUI.getState()
  if (useExportRun.getState().phase === 'running') {
    ui.toast('Another export is still running.', 'info')
    return 'busy'
  }
  if (jobs.length === 0) return []
  const whatOf = (job: ExportJob) => (isExportWhat(job.options?.what) ? job.options.what : 'diagram')
  const signal = useExportRun.getState().start(jobs[0].format, whatOf(jobs[0]), jobs.length)
  const ends: FormatEnd[] = []
  for (const job of jobs) {
    const { format } = job
    const { name } = EXPORT_FORMATS[format]
    if (signal.aborted) {
      ends.push({ name, became: 'stopped' })
      continue
    }
    if (job !== jobs[0]) useExportRun.getState().next(format, whatOf(job))
    try {
      const { blob, filename } = await exportDiagram(format, { ...job.options, signal }, useExportRun.getState().report)
      downloadBlob(blob, filename)
      ends.push({ name, became: 'exported', filename })
    } catch (error) {
      if (isAbort(error)) {
        ends.push({ name, became: 'stopped' })
        continue
      }
      console.error(`Exporting ${format} failed`, error)
      ends.push({ name, became: 'failed', reason: describe(error, format) })
    }
  }
  const said = runEndSaid(ends)
  if (said.exported !== null) ui.toast(said.exported, 'success')
  if (said.failure !== null && useUI.getState().dialog === 'export') {
    useExportRun.getState().fail(said.failure)
  } else {
    useExportRun.getState().finish()
    if (said.failure !== null) ui.toast(said.failure, 'error')
    if (said.exported !== null && useUI.getState().dialog === 'export') ui.openDialog(null)
  }
  // Said out loud: a dialog that simply shows its options again leaves one wondering where the file went.
  if (said.cancelled !== null) ui.toast(said.cancelled, 'info')
  return ends.map((end) => (end.became === 'exported' ? 'saved' : end.became === 'stopped' ? 'cancelled' : 'failed'))
}

/**
 * Exports with default options, downloads the file and confirms with a toast.
 * Video and GIF take a while, so they run inside the export dialog, which shows progress and a Cancel button
 * and keeps the diagram from being edited halfway through a recording.
 */
export async function quickExport(format: ExportFormat): Promise<void> {
  if (!isExportFormat(format)) {
    useUI.getState().toast(`"${String(format)}" is not a format ${NAME.display} can export.`, 'error')
    return
  }
  // A quick export is of the diagram, which has no Markdown: that goes with what the export dialog offers as text.
  if (!exportsAs('diagram', format)) {
    useUI.getState().toast(notExportedAs('diagram', format), 'error')
    return
  }
  if (isSlowFormat(format) && useExportRun.getState().phase !== 'running') useUI.getState().openDialog('export')
  await saveExport(format)
}

/**
 * A picture of the selected shapes alone, with the connectors between them, as the view draws them: on a
 * see-through background, without the run, at least as sharp as the screen shows them.
 */
function pictureOfShapes(shapes: readonly ID[]): Promise<CapturedImage> {
  const scale = Math.max(DEFAULT_IMAGE_SCALE, window.devicePixelRatio || 1)
  return captureImage({ format: 'png', only: shapes, scale, background: 'transparent', run: false, legend: false })
}

/**
 * Copies a PNG to the system clipboard: of the current view, or (`'selection'`) of the selected shapes alone.
 * The command rests and says why while no shape is selected: nothing is copied then.
 */
export async function copyImageToClipboard(of: 'view' | 'selection' = 'view'): Promise<void> {
  const ui = useUI.getState()
  // Read at the press: by the time the picture is drawn something else may be selected.
  const shapes = of === 'selection' ? ui.selection.nodeIds : null
  if (shapes?.length === 0) return
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    ui.toast('This browser cannot copy pictures to the clipboard. Export a PNG instead.', 'error')
    return
  }
  try {
    // Handing the clipboard a promise keeps the copy inside the key press that asked for it (Safari insists on it).
    // No picture is copied with an official picture's square that lacks its sign, nor with a stand-in for a set of
    // the open document's that is on its way: the document is named, as the export above names it.
    const png = officialArtReady(useDoc.getState().doc)
      .then(() => (shapes ? pictureOfShapes(shapes) : captureImage({ format: 'png' })))
      .then((image) => image.blob)
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    ui.toast(shapes ? `Copied ${count(shapes.length, 'shape')} as an image` : 'Copied a picture of the view', 'success')
  } catch (error) {
    console.error('Copying the view to the clipboard failed', error)
    const blocked = error instanceof DOMException && error.name === 'NotAllowedError'
    ui.toast(
      blocked
        ? 'The browser did not allow copying. Click the page and try again.'
        : `The picture could not be copied. ${error instanceof Error ? error.message : 'Export a PNG instead.'}`,
      'error',
    )
  }
}

/** The frames a picture can be asked with: a page that draws for a server says by this list which of them its build knows. */
export { FRAMINGS } from './capture'
/** Whether nothing of the stage is still arriving: a page that draws for a server is asked it before its picture is taken. */
export { bringStageToRest, stageHasArrived } from './arrived'
export { captureImage } from './image'
export type { CaptureImageOptions, CapturedImage } from './image'
export { captureStory, stageFor } from './story/capture'
export type { CaptureStoryOptions, StageFor } from './story/capture'
export { recordVideo } from './video'
export type { RecordVideoOptions, VideoMotion } from './video'
/** The film of a kept recording: a page that makes files for a server is asked it by the name that the server gave the recording. */
export { filmOfKeptRecording } from './keptRecordingFilm'
/** The ticks that the film of a kept recording takes: a page that makes files for a server says by this list which of them its build knows. */
export { FILM_TICKS } from './keptRecordingFilm'
export { layerNamesInPicture, namesInPicture } from './image'
export { filmOfScript } from './scriptFilm'
