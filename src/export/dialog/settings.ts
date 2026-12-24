import { create } from 'zustand'
import type { Storyboard } from '../../factory/story'
import { startCaption } from '../../factory/story/captions'
import { flattenToRoot, subDiagramsOf } from '../../model/diagrams'
import type { ArchDocument, ID, NodeItem, Scenario } from '../../model/types'
import type { ViewMode } from '../../store/uiStore'
import { viewsWithTab } from '../../ui/factory/views'
import { clampCaptureSize } from '../capture'
import type { CaptureFraming, PixelSize } from '../capture'
import { entryBaseName, EXPORT_FORMATS, exportsAs, isSlowFormat, namesScenario, showsStage, stepsInWords, withScenarioName } from '../index'
import type { ExportFormat, ExportOptions, ExportWhat } from '../index'
import { exportFileName } from '../download'
import { filmSize } from '../movie'
import { TAKE_FILM_FIRST } from '../recording'
import type { TakeFilmChoice } from '../recording'
import { planPlayback, playbackRate } from '../video'
import type { PlaybackFacts, PlaybackKind, PlaybackPlan, VideoFormat, VideoMotion } from '../video'
import { DEFAULT_FORMAT, entriesListed, firstFormat, formatEntry, formatList } from './formats'
import type { FormatKind } from './formats'
import { atOpening, keepChoices } from './kept'
import { documentHasMovie } from './movieChosen'
import type { MovieOnDialog } from './movieChosen'

/**
 * What the export dialog remembers between visits (kept in this browser by kept.ts; the ticks only for as long
 * as the app stays open), and the pure rules that turn those choices into options for `exportDiagram`, a size
 * readout and a preview request.
 */

export type BackgroundChoice = 'shown' | 'transparent' | 'white' | 'custom'
export type PictureShape = 'view' | 'wide' | 'classic' | 'square' | 'custom'

export interface PictureSettings {
  shape: PictureShape
  /** Multiple of the shape's base size (the stage, or 1080 pixels high). */
  scale: number
  /** Pixels, for the custom shape. */
  width: number
  height: number
  /** JPEG quality, 0..1. */
  quality: number
  /** What the stage shows, or the same angle zoomed to the whole diagram. */
  framing: CaptureFraming
}

export interface VideoSettings {
  /** Id in `VIDEO_SIZES`. */
  size: string
  /** Id in `GIF_SIZES`. */
  gifSize: string
  /** Seconds. */
  duration: number
  fps: number
  gifFps: number
  /** Degrees the camera turns; null = a full turn in the 3D view. */
  turn: number | null
  /** null = show the data flow when the diagram has any. */
  flow: boolean | null
  spread: boolean
  /** The camera dives down through the layers instead of turning. */
  dive: boolean
}

/** What a clip records of the run (AI factory). `'auto'`: as the playback on the stage moves. */
export type RecordChoice = 'auto' | PlaybackKind | 'still'

/** The choices about the run, in the AI factory interface. Not read, and not shown, in Basic. */
export interface RunSettings {
  /** Leave the run out of pictures and clips: the diagram alone. */
  hidden: boolean
  record: RecordChoice
  /** A clip in time: the whole run, or from where the playhead stands. */
  stretch: 'whole' | 'playhead'
  /** The speed of the playback in a clip: one of `RECORD_SPEEDS`. */
  speed: number
  /**
   * The scenario's name in the name of a clip. null = until someone chooses: in a clip that records the
   * playback, which is a clip of that scenario.
   */
  clipName: boolean | null
  /**
   * The scenario's name in the name of a picture, a PDF or a deck: a choice of its own, so that what is chosen
   * for a clip says nothing about a picture. null = until someone chooses: not in it.
   */
  pictureName: boolean | null
}

export type PageSize = 'slide' | 'a4' | 'letter'

export interface PagesSettings {
  /** Open with a picture of the view. null = when the view is 3D (the 2D view is what the next page draws anyway). */
  includeView: boolean | null
  perLayer: boolean
  /** Add a section for every diagram inside a shape of this one. */
  includeSubDiagrams: boolean
  /** PDF only: a deck's slides are always 16:9. */
  pageSize: PageSize
}

export interface ModelSettings {
  /** null = as shown on the stage. */
  sheets: boolean | null
  labels: boolean
  base: boolean
}

export interface ExportSettings {
  /**
   * AI factory: what is exported, by the switch at the top of the dialog ("What to export", 13). Chosen as the
   * dialog opens, by the view that is open. Not read in Basic, where it is always the diagram.
   */
  what: ExportWhat
  /** The format in hand: one of the formats of `what`. */
  format: ExportFormat
  /** The format last chosen for each entry, kept in this browser. An entry with none opens on its first. */
  lastFormat: Partial<Record<ExportWhat, ExportFormat>>
  /** The formats whose boxes are ticked in the list of the entry in hand: what Export makes. */
  ticked: ExportFormat[]
  /** The ticks each entry was left with by the switch, while the dialog stays open: a dialog that opens anew keeps none. An entry with none is come to with its format in hand ticked alone. */
  lastTicked: Partial<Record<ExportWhat, ExportFormat[]>>
  /** A story as a clip: the stops to record, counted from 1, both included. Null: all of them. */
  steps: [number, number] | null
  /** One choice for every format; formats that cannot honour it fall back to "as shown". */
  background: BackgroundChoice
  backgroundColor: string
  picture: PictureSettings
  drawing: { embedFont: boolean }
  pages: PagesSettings
  video: VideoSettings
  model: ModelSettings
  run: RunSettings
  /** The film of a take of Record: the kind and the size of the last one that was saved, and that it showed the pointer, and the tools of the canvas, where it did; one that did not says nothing of them. */
  recording: TakeFilmChoice
}

/** The story of the scenario in hand as the dialog needs it, read from its board (`buildStoryboard`, 9.9). */
export interface StoryFacts {
  /** How many stops the story has: a tour's are its captions. */
  steps: number
  /** How many frames the board has, the title and the end included: a deck has a slide for each, a PDF a page. */
  frames: number
  /** Seconds the whole story takes to tell, as the board says. */
  seconds: number
  /** The words of each stop, in order: a clip rests on a stop for as long as they take to read. */
  captions: readonly string[]
  /** The words of the title: a clip holds the title for as long as they take to read. */
  title?: string
}

/**
 * What the dialog needs of a story, read from its board: a stop for each frame of a step, a slide or a page for
 * every frame, and the words a clip rests on (each stop's, and the title's). Pure.
 *
 * A clip holds the title for as long as the words that are on the stage there take to read, and those are
 * Story's own caption before step 1 as it stands while a capture is made (`startCaption`, asked with `capture`):
 * the scenario's "about", or with none how many steps there are ("12 steps.", with no key to press). The
 * board's title frame says the "about" alone, so the scenario is asked when it is given: the length the dialog
 * says is then the clip's and the board's `seconds`, with or without an "about" (lead-addenda 38 c).
 */
export function storyFacts(board: Pick<Storyboard, 'frames' | 'seconds'>, scenario?: Scenario): StoryFacts {
  const stops = board.frames.filter((frame) => frame.kind === 'step')
  const title = scenario ? startCaption(scenario, stops.length, true).text : (board.frames.find((frame) => frame.kind === 'title')?.say ?? '')
  return { steps: stops.length, frames: board.frames.length, seconds: board.seconds, captions: stops.map((frame) => frame.say), title }
}

/** What the dialog knows about the AI factory interface, when that is the interface in use. */
export interface FactoryContext {
  /** The name of the scenario in hand. */
  scenario: string
  /** The name of the run that was handed in (a recorded run) while it is on the stage: what the trace is then named after and headed by, and what a clip or a picture of the view carries where it would carry the scenario's name. Absent with none. */
  recorded?: string
  /** How the playback on the stage moves: from step to step (Build, Story) or in time (Simulate, Observe). */
  motion: 'beats' | 'time'
  /** What the run on the stage has to record; null while no run is on the stage (one is made when a clip asks). */
  playback: PlaybackFacts | null
  /** The view that is open: the dialog opens on its entry. Absent: Build's. A view that was added is said by its id, and opens on the diagram. */
  view?: string
  /** Which part of the scenario the run on the stage is of; absent while there is none. */
  part?: 'lead' | 'load'
  /** The story of the scenario in hand; null or absent when it was not asked for, or could not be worked out. */
  story?: StoryFacts | null
  /** The movie the dialog is on, with the size chosen for its film; absent in a document with no movie. */
  movie?: MovieOnDialog
}

/** The views of the AI factory interface, by the names the store has for them. */
export type FactoryViewName = 'build' | 'story' | 'simulate' | 'observe' | 'bottleneck' | 'movie' | 'phases'

/** What the dialog knows about the app when it works out sizes and defaults. */
export interface ExportContext {
  /** Name of the diagram that is open on the stage: what every file that shows it is named after. */
  name: string
  /** Name of the whole document, which is what the JSON file contains. */
  documentName: string
  /** Size of the stage in CSS pixels; null before the scene has mounted. */
  stage: PixelSize | null
  viewMode: ViewMode
  /** Whether playing the data flow would show anything. */
  hasFlow: boolean
  visibleLayers: number
  /** Whether there is a stack for the camera to dive through: two or more visible layers with space between them. */
  canDive: boolean
  /** Whether the stage keeps lower layers out of sight until the camera has zoomed in to them (`useUI.reveal`, 3D view). */
  reveal: boolean
  /**
   * How many visible layers are out of sight on the stage right now for that reason. Pictures and clips show
   * what the stage shows, so those layers are not in them either.
   */
  outOfSight: number
  /**
   * How many layers with an open eye are hidden in this window (`useUI.asideLayerIds`). The stage draws none of
   * them, so no picture, clip or file shows them but the JSON, which holds the whole drawing.
   */
  hiddenHere?: number
  /** How many diagrams open from shapes of the one on the stage, however deep. */
  diagramsInside: number
  /** Largest side the graphics card can draw, when known. */
  maxSide?: number
  /** The AI factory interface, when it is the one in use; null (or absent) in Basic. */
  factory?: FactoryContext | null
}

export const DEFAULT_SETTINGS: ExportSettings = {
  what: 'diagram',
  format: DEFAULT_FORMAT,
  lastFormat: {},
  ticked: [],
  lastTicked: {},
  steps: null,
  background: 'shown',
  backgroundColor: '#ffffff',
  picture: { shape: 'view', scale: 2, width: 1920, height: 1080, quality: 0.92, framing: 'view' },
  drawing: { embedFont: true },
  pages: { includeView: null, perLayer: true, includeSubDiagrams: true, pageSize: 'slide' },
  video: { size: 'fullhd', gifSize: 'large', duration: 8, fps: 30, gifFps: 15, turn: null, flow: null, spread: false, dive: false },
  model: { sheets: null, labels: true, base: true },
  run: { hidden: false, record: 'auto', stretch: 'whole', speed: 1, clipName: null, pictureName: null },
  recording: TAKE_FILM_FIRST,
}

/* ------------------------------------------------------------------ presets */

export const PICTURE_SHAPES: Array<{ id: PictureShape; label: string; base: PixelSize | null }> = [
  { id: 'view', label: 'Same as the view', base: null },
  { id: 'wide', label: 'Widescreen, 16:9', base: { width: 1920, height: 1080 } },
  { id: 'classic', label: 'Classic, 4:3', base: { width: 1440, height: 1080 } },
  { id: 'square', label: 'Square', base: { width: 1080, height: 1080 } },
  { id: 'custom', label: 'Custom size', base: null },
]

export const PICTURE_SCALES = [1, 2, 3, 4] as const

export interface SizePreset extends PixelSize {
  id: string
  label: string
}

export const VIDEO_SIZES: SizePreset[] = [
  { id: 'hd', label: 'HD, 1280 × 720', width: 1280, height: 720 },
  { id: 'fullhd', label: 'Full HD, 1920 × 1080', width: 1920, height: 1080 },
  { id: '4k', label: '4K, 3840 × 2160', width: 3840, height: 2160 },
  { id: 'square', label: 'Square, 1080 × 1080', width: 1080, height: 1080 },
  { id: 'vertical', label: 'Vertical, 1080 × 1920', width: 1080, height: 1920 },
]

export const GIF_SIZES: SizePreset[] = [
  { id: 'small', label: 'Small, 480 × 270', width: 480, height: 270 },
  { id: 'medium', label: 'Medium, 640 × 360', width: 640, height: 360 },
  { id: 'large', label: 'Large, 960 × 540', width: 960, height: 540 },
  { id: 'square', label: 'Square, 540 × 540', width: 540, height: 540 },
]

export const PAGE_SIZES: Array<{ id: PageSize; label: string }> = [
  { id: 'slide', label: 'Slide, 16:9' },
  { id: 'a4', label: 'A4' },
  { id: 'letter', label: 'US Letter' },
]

export const VIDEO_RATES = [24, 30, 60] as const
export const GIF_RATES = [10, 15, 20] as const

export const CAMERA_TURNS: Array<{ degrees: number; label: string }> = [
  { degrees: 0, label: 'Keep it still' },
  { degrees: 90, label: 'Quarter turn' },
  { degrees: 180, label: 'Half turn' },
  { degrees: 360, label: 'Full turn' },
]

/** The camera move that is not a turn: down through the stack, layer by layer. */
export const DIVE_MOVE = 'dive'
export const DIVE_LABEL = 'Dive through the layers'

/** The speeds a clip of the playback is offered at. */
export const RECORD_SPEEDS = [0.5, 1, 2, 4] as const

export const MIN_DURATION = 2
export const MAX_DURATION = 30
/** The length of a clip is chosen in whole seconds. */
export const DURATION_STEP = 1
/** The quality of a JPEG is chosen in hundredths. */
export const MIN_QUALITY = 0.5
export const MAX_QUALITY = 1
export const QUALITY_STEP = 0.01
export const MIN_CUSTOM_SIDE = 16
export const MAX_CUSTOM_SIDE = 8192

/* ------------------------------------------------------------------ what to export (AI factory, pure) */

/** The entry of the switch each view opens the dialog on (13; Bottleneck on "The bottleneck": ai-factory-toc.md, T3.7 and T8.2). */
const ENTRY_OF_VIEW: Record<FactoryViewName, ExportWhat> = { build: 'diagram', story: 'story', simulate: 'results', observe: 'trace', bottleneck: 'bottleneck', movie: 'movie', phases: 'diagram' }

/** The entry the dialog opens on: the open view's in AI factory; the diagram in Basic (`null`), which has no switch. */
export function entryOnOpen(view: string | null): ExportWhat {
  // A view that was added has no entry of its own: the dialog opens on the diagram.
  return view === null || !Object.hasOwn(ENTRY_OF_VIEW, view) ? 'diagram' : ENTRY_OF_VIEW[view as FactoryViewName]
}

/** What the dialog exports: the entry chosen in AI factory; the diagram in Basic, whatever was chosen elsewhere. */
export function whatOf(settings: Pick<ExportSettings, 'what'>, context: Pick<ExportContext, 'factory'>): ExportWhat {
  return context.factory ? settings.what : 'diagram'
}

/**
 * The format in hand as the entry has it: the one chosen, or the entry's first when it does not have that one
 * (Markdown, chosen for a text in AI factory, is nothing Basic's diagram can be).
 */
export function formatOf(settings: Pick<ExportSettings, 'what' | 'format'>, context: Pick<ExportContext, 'factory'>): ExportFormat {
  const what = whatOf(settings, context)
  return exportsAs(what, settings.format) ? settings.format : firstFormat(what)
}

/**
 * What the dialog takes in hand of an export that was begun outside it: the entry of the run, where AI factory
 * has another in hand; else the format of the run, where the entry in hand has it and it is not in hand yet;
 * else nothing. A format that the entry does not have cannot come in hand, so it is never asked for.
 */
export function takenInHand(
  run: { what: ExportWhat | null; format: ExportFormat },
  inHand: { what: ExportWhat; format: ExportFormat },
  factory: boolean,
): { what: ExportWhat } | { format: ExportFormat } | undefined {
  if (factory && run.what && run.what !== inHand.what) return { what: run.what }
  return run.format !== inHand.format && exportsAs(inHand.what, run.format) ? { format: run.format } : undefined
}

/**
 * What Export makes now, in the order it makes them: the ticked formats that the entry has, in the order of its
 * list, the clips last, so that the quick files are saved before a long clip begins.
 */
export function formatsToExport(settings: Pick<ExportSettings, 'what' | 'ticked'>, context: Pick<ExportContext, 'factory'>): ExportFormat[] {
  const ticked = formatList(whatOf(settings, context))
    .map((entry) => entry.id)
    .filter((format) => settings.ticked.includes(format))
  return [...ticked.filter((format) => !isSlowFormat(format)), ...ticked.filter(isSlowFormat)]
}

/** Why Export rests while no box is ticked. */
export const NONE_TICKED = 'Tick a format to export.'

/**
 * Why Export rests, if it does: no box is ticked, or one of the formats it would make cannot be made here
 * (`cannot`: the reason, by format). The reason of a format that is not the one in hand begins with its name,
 * unless the one in hand cannot be made for the same reason, and ends with what to do while another ticked
 * format can be made: untick the one that is named.
 */
export function restsBecause(making: ExportFormat[], inHand: ExportFormat, cannot: Partial<Record<ExportFormat, string>>, what: ExportWhat): string | undefined {
  if (making.length === 0) return NONE_TICKED
  const stopped = making.find((format) => cannot[format])
  if (stopped === undefined) return undefined
  if (cannot[stopped] === cannot[inHand]) return cannot[stopped]
  const { name } = formatEntry(stopped, what)
  const untick = making.some((format) => !cannot[format]) ? ` Untick ${name} to export the rest.` : ''
  return `${name}: ${cannot[stopped]}${untick}`
}

/** The ticks after a press on the name of a row: while no more than one box is ticked, the tick goes with the hand. */
export function ticksAfterPick(ticked: ExportFormat[], format: ExportFormat): ExportFormat[] {
  return ticked.length <= 1 ? [format] : ticked
}

/** The ticks with the box of one format turned. */
export function ticksWithTurned(ticked: ExportFormat[], format: ExportFormat): ExportFormat[] {
  return ticked.includes(format) ? ticked.filter((one) => one !== format) : [...ticked, format]
}

/**
 * The ticks an entry is come to with: the ones that stand where it is the entry in hand, else the ones the switch
 * left it with, while it has one of them; else the format in hand alone.
 */
export function ticksOnOpen(settings: Pick<ExportSettings, 'what' | 'ticked' | 'lastTicked'>, choice: Pick<ExportSettings, 'what' | 'format'>): ExportFormat[] {
  const left = settings.what === choice.what ? settings.ticked : (settings.lastTicked[choice.what] ?? [])
  return left.some((format) => exportsAs(choice.what, format)) ? left : [choice.format]
}

/** Which set of options the format in hand has, in the entry it is chosen in. */
export function kindOf(settings: Pick<ExportSettings, 'what' | 'format'>, context: Pick<ExportContext, 'factory'>): FormatKind {
  return formatEntry(formatOf(settings, context), whatOf(settings, context)).kind
}

/** What choosing an entry of the switch remembers: the format last chosen there, else its first. */
export function entryChoice(settings: Pick<ExportSettings, 'what' | 'format' | 'lastFormat'>, what: ExportWhat): Pick<ExportSettings, 'what' | 'format' | 'lastFormat'> {
  // The format in hand is the last one of the entry that is left, when that entry has it.
  const lastFormat = exportsAs(settings.what, settings.format) ? { ...settings.lastFormat, [settings.what]: settings.format } : settings.lastFormat
  const remembered = lastFormat[what]
  return { what, format: remembered !== undefined && exportsAs(what, remembered) ? remembered : firstFormat(what), lastFormat }
}

/** Coming to an entry: its format and its ticks, by the ticks that are kept. A range of steps is not carried over. */
function entryComeTo(settings: ExportSettings, what: ExportWhat): Pick<ExportSettings, 'what' | 'format' | 'lastFormat' | 'steps' | 'ticked' | 'lastTicked'> {
  const choice = entryChoice(settings, what)
  return { ...choice, steps: null, ticked: ticksOnOpen(settings, choice), lastTicked: settings.lastTicked }
}

/* ------------------------------------------------------------------ the story (AI factory, pure) */

/** A length of clip as it is said: "45 s", "1 min 20 s", "2 min". Whole seconds: the clip is that long, within one. */
export function clipLength(seconds: number): string {
  const whole = Math.max(1, Math.round(Number.isFinite(seconds) ? seconds : 0))
  const minutes = Math.floor(whole / 60)
  const rest = whole - minutes * 60
  return minutes === 0 ? `${rest} s` : rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`
}

function stepWord(count: number): string {
  return count === 1 ? '1 step' : `${count} steps`
}

/**
 * How a story is recorded as a clip, by the recorder's own plan (`planPlayback`, `playback: 'story'`), so that
 * the dialog says the length the clip will have: its seconds, how many stops it shows, and `cut` when the
 * stops asked for do not fit one clip of that format (ten minutes, one for a GIF; then `steps` is how many do,
 * counted from the first). `steps`: a range of stops from 1, both included; all of them when absent. The facts
 * are the board's, as the recorder asks for them of a story that is not on the stage. Null when there is
 * nothing to tell.
 */
export function storyPlan(format: VideoFormat, story: StoryFacts, steps?: [number, number] | null): { seconds: number; steps: number; cut: boolean } | null {
  if (!(story.steps > 0)) return null
  const facts: PlaybackFacts = { motion: 'beats', beats: story.steps, captions: story.captions, title: story.title ?? '', ended: 0, time: 0 }
  const plan = planPlayback({ playback: 'story', ...(steps ? { steps } : {}) }, facts, format)
  return plan ? { seconds: plan.seconds, steps: plan.steps, cut: plan.cut } : null
}

/**
 * The ranges of stops a story is offered in when it is too long for one clip: each as many stops as fit, one
 * after the other, to the last stop. Empty when the whole story fits, and when there is nothing to tell.
 */
export function stepRanges(format: VideoFormat, story: StoryFacts | null | undefined): Array<[number, number]> {
  if (!story || !storyPlan(format, story)?.cut) return []
  const ranges: Array<[number, number]> = []
  for (let from = 1; from <= story.steps && ranges.length < story.steps; ) {
    const plan = storyPlan(format, story, [from, story.steps])
    const count = Math.max(1, Math.min(story.steps - from + 1, plan?.steps ?? 1))
    ranges.push([from, from + count - 1])
    from += count
  }
  return ranges
}

/**
 * The stops a clip of the story records: null for all of them. A story too long for one clip is recorded in
 * the range chosen when that is one of the ranges offered, else in the first: it is never cut silently, and
 * never played faster.
 */
export function storySteps(settings: Pick<ExportSettings, 'steps'>, format: VideoFormat, story: StoryFacts | null | undefined): [number, number] | null {
  const ranges = stepRanges(format, story)
  if (ranges.length === 0) return null
  const chosen = settings.steps
  return (chosen && ranges.find((range) => range[0] === chosen[0] && range[1] === chosen[1])) || ranges[0]
}

/** A range of stops as the list names it: "Steps 1 to 20"; one stop alone is "Step 21". The words the file's name says it in, begun large. */
export function rangeWords(range: readonly [number, number]): string {
  const words = stepsInWords(range)
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`
}

/**
 * What an entry other than the diagram will make, said before it is made (13, the fourth rule): a story as a
 * clip "12 steps, about 1 min 20 s, 1920 × 1080" (a range: "Steps 1 to 20, about 9 min 40 s, …"), as slides
 * "14 slides", as text "A numbered list of 12 steps". Empty where there is nothing useful to say.
 */
function entrySummary(what: Exclude<ExportWhat, 'diagram'>, settings: ExportSettings, context: ExportContext): string {
  const format = formatOf(settings, context)
  const story = context.factory?.story ?? null
  if (what === 'story') {
    if (isSlowFormat(format)) {
      const size = videoSizePreset(format, settings.video)
      const frame = `${size.width} × ${size.height}`
      if (!story) return frame
      const range = storySteps(settings, format, story)
      const plan = storyPlan(format, story, range)
      if (!plan) return `No steps to tell, ${frame}`
      return `${range ? rangeWords(range) : stepWord(plan.steps)}, about ${clipLength(plan.seconds)}, ${frame}`
    }
    if (!story) return ''
    if (format === 'md') return story.steps === 0 ? 'The story has no steps yet' : `A numbered list of ${stepWord(story.steps)}`
    const pages = format === 'pdf' ? 'page' : 'slide'
    return story.frames === 1 ? `1 ${pages}` : `${story.frames} ${pages}s`
  }
  if (what === 'results') {
    if (format === 'png') {
      const size = pictureSize(settings.picture, context)
      return `${size.width} × ${size.height} pixels`
    }
    if (format === 'mp4') {
      const size = videoSizePreset(format, settings.video)
      const rate = videoRate(format, settings.video)
      // As long as the load takes to play in time: known when the run on the stage is the load's.
      const plan = context.factory?.part === 'load' ? planPlayback({ playback: 'time' }, context.factory.playback) : null
      return plan ? `${size.width} × ${size.height}, about ${clipLength(plan.seconds)} at ${playbackRate(rate, plan.seconds)} frames a second` : `${size.width} × ${size.height}, ${rate} frames a second`
    }
  }
  return ''
}

/** What an entry other than the diagram is, in a sentence or two, for each format it has. Empty where the format's row in the list says it all. */
const ENTRY_LEAD: Record<Exclude<ExportWhat, 'diagram'>, Partial<Record<ExportFormat, string>>> = {
  story: {
    mp4: 'The story played from its title to its end: each step glides in, then rests for as long as its caption takes to read. The captions, the name tag, the plates and the legend are in the picture.',
    webm: '',
    gif: 'The story as an animation that loops by itself wherever a picture can go. A GIF is a minute at most.',
    pptx: 'A title slide, a slide for each step and “How it went”. Each is a picture of the stage with the words of the step over it as text you can edit, and its notes in the notes of the slide.',
    pdf: '',
    md: 'The story as a numbered list: what it shows, the lead and where it starts, each step with its caption, then how it went.',
  },
  // (The movie's MP4 has `movieLead`: it says whether the captions are in the file.)
  movie: {
    webm: '',
    gif: 'The movie as an animation that loops by itself wherever a picture can go. A GIF is a minute at most.',
  },
  results: {
    png: 'The stage as Simulate shows the load, with the headline as its caption, ending “Simulated.”',
    mp4: 'The run of the load played in time, with the headline as its caption, ending “Simulated.”',
    md: 'The scenario and its load, the what-if and its changes, the verdict, every row of the card, the findings, the expectations and the shapes that waited most.',
  },
  trace: {
    md: 'The run in a sentence, what is worth a look, then a line for each row of the trace. It is of the piece of work in hand; with none in hand, a line for each piece of work.',
  },
  factory: {
    md: 'The drawing read back in sentences: the parts and who does the work, the connectors that are not plain hand-offs, what is left to fix and the scenarios by name.',
  },
  bottleneck: {
    md: 'The scenario and its load, the verdict, the bottleneck, the things to try and what was tried, the findings and what this cannot say.',
  },
}

/** The sentence under an entry other than the diagram: what will be made. Empty for the diagram, whose formats say their own. */
/** A movie's film in a sentence: what the file will hold, with the captions in the picture or without them, as the movie says. */
function movieLead(captions: boolean, run: boolean): string {
  const dress = captions ? 'with the captions in the picture, no interface and no sound' : 'without captions, with no interface and no sound'
  return `The movie as Play shows it: the camera follows its marks while the ${run ? 'run plays' : 'story is told'}, ${dress}. MP4 is the format slides take.`
}

export function leadSentence(settings: Pick<ExportSettings, 'what' | 'format'>, context: Pick<ExportContext, 'factory'>): string {
  const what = whatOf(settings, context)
  if (what === 'diagram') return ''
  const format = formatOf(settings, context)
  if (what === 'movie' && format === 'mp4') return movieLead(context.factory?.movie?.captions !== false, context.factory?.movie?.run === true)
  return ENTRY_LEAD[what][format] ?? ''
}

/** How many lines of a text the dialog shows before the file is made. */
export const TEXT_PREVIEW_LINES = 60

/**
 * The first lines of a text, for the dialog: as they are written, with how many lines follow them. Blank lines
 * at the end of the text are not counted. Empty for a text with nothing in it.
 */
export function firstLines(text: string, most = TEXT_PREVIEW_LINES): { lines: string; more: number } {
  const all = text.replace(/\s+$/, '').split('\n')
  if (all.length === 1 && all[0].trim() === '') return { lines: '', more: 0 }
  return { lines: all.slice(0, most).join('\n'), more: Math.max(0, all.length - most) }
}

/** What an entry of a scenario is named after: the scenario in hand; the trace of a recorded run on the stage, that record. */
function namedAfter(what: ExportWhat, factory: FactoryContext | null | undefined): string {
  // The movie is named after itself: it may be of another story than the one in hand.
  if (what === 'movie') return factory?.movie?.name ?? ''
  return (what === 'trace' ? factory?.recorded : undefined) ?? factory?.scenario ?? ''
}

/** What the right-hand side is headed by, for an entry other than the diagram: the scenario in hand (the recorded run, for its trace), or the whole document. */
export function entryTitle(settings: Pick<ExportSettings, 'what'>, context: Pick<ExportContext, 'factory' | 'documentName'>): string {
  const what = whatOf(settings, context)
  if (what === 'diagram') return ''
  return what === 'factory' ? context.documentName : namedAfter(what, context.factory)
}

/** The options to hand to `exportDiagram` for an entry other than the diagram. */
function entryOptions(what: Exclude<ExportWhat, 'diagram'>, settings: ExportSettings, context: ExportContext): ExportOptions {
  const format = formatOf(settings, context)
  if (what === 'story' && isSlowFormat(format)) {
    const size = videoSizePreset(format, settings.video)
    const steps = storySteps(settings, format, context.factory?.story)
    return { what, width: size.width, height: size.height, ...(steps ? { steps } : {}) }
  }
  if (what === 'movie' && isSlowFormat(format)) {
    // The film of the movie the dialog is on, at the size chosen from those its shape is offered in.
    const movie = context.factory?.movie
    return movie ? { what, movie: movie.id, ...filmSize(movie.shape, format, movie.size) } : { what }
  }
  if (what === 'results' && format === 'png') {
    const background = backgroundOption(settings, format)
    const size =
      settings.picture.shape === 'view'
        ? { scale: settings.picture.scale }
        : (({ width, height }) => ({ width, height }))(pictureSize(settings.picture, context))
    return { what, ...size, background, ...(settings.picture.framing === 'fit' ? { framing: 'fit' as const } : {}) }
  }
  if (what === 'results' && format === 'mp4') {
    const size = videoSizePreset(format, settings.video)
    return { what, width: size.width, height: size.height, fps: videoRate(format, settings.video), background: backgroundOption(settings, format) }
  }
  return { what }
}

/* ------------------------------------------------------------------ rules (pure) */

/** The backgrounds a format can be given, in the order they are offered. */
export function backgroundChoices(format: ExportFormat): BackgroundChoice[] {
  switch (formatEntry(format).kind) {
    case 'picture':
      return format === 'jpeg' ? ['shown', 'white', 'custom'] : ['shown', 'transparent', 'white', 'custom']
    case 'drawing':
      return ['shown', 'transparent', 'white', 'custom']
    case 'pages':
      return ['shown', 'white', 'custom']
    case 'video':
      // MP4 has no alpha channel; GIF and WebM do.
      return format === 'mp4' ? ['shown', 'white', 'custom'] : ['shown', 'transparent', 'white', 'custom']
    default:
      return []
  }
}

/** The remembered background, or "as shown" when this format cannot have it. */
export function backgroundChoice(settings: ExportSettings, format = settings.format): BackgroundChoice {
  return backgroundChoices(format).includes(settings.background) ? settings.background : 'shown'
}

/** The background as the exporters want it: `'document'`, `'transparent'` or a `#rrggbb` colour. */
export function backgroundOption(settings: ExportSettings, format = settings.format): string {
  switch (backgroundChoice(settings, format)) {
    case 'transparent':
      return 'transparent'
    case 'white':
      return '#ffffff'
    case 'custom':
      return settings.backgroundColor
    default:
      return 'document'
  }
}

/**
 * What a see-through background does that is not plain from the word: on a dark diagram the lines and names are
 * drawn for a light page (white ink on a white page cannot be read), and a GIF, whose pixels are either there
 * or not, draws faint things solid. Nothing to say for any other background.
 */
export function transparentNote(format: ExportFormat, darkDiagram: boolean): string | undefined {
  const notes = [
    darkDiagram ? 'Lines and names are drawn dark, for a light page.' : undefined,
    format === 'gif'
      ? 'A GIF cannot be partly see-through: sheets and faded layers are drawn solid. WebM keeps real transparency.'
      : undefined,
  ].filter(Boolean)
  return notes.length > 0 ? notes.join(' ') : undefined
}

/** Pixel size of a picture, and whether it had to be made smaller than asked to be something that can be rendered. */
export function pictureSize(
  picture: PictureSettings,
  context: Pick<ExportContext, 'stage' | 'maxSide'>,
): PixelSize & { limited: boolean } {
  const shape = PICTURE_SHAPES.find((s) => s.id === picture.shape) ?? PICTURE_SHAPES[0]
  let asked: PixelSize
  if (shape.id === 'custom') asked = { width: picture.width, height: picture.height }
  else {
    const base = shape.base ?? context.stage ?? { width: 1600, height: 1000 }
    asked = { width: Math.round(base.width * picture.scale), height: Math.round(base.height * picture.scale) }
  }
  const size = clampCaptureSize(asked.width, asked.height, context.maxSide)
  return { ...size, limited: size.width < Math.round(asked.width) || size.height < Math.round(asked.height) }
}

export function videoSizePreset(format: ExportFormat, video: VideoSettings): SizePreset {
  if (format === 'gif') return GIF_SIZES.find((s) => s.id === video.gifSize) ?? GIF_SIZES[2]
  return VIDEO_SIZES.find((s) => s.id === video.size) ?? VIDEO_SIZES[1]
}

export function videoRate(format: ExportFormat, video: VideoSettings): number {
  return format === 'gif' ? video.gifFps : video.fps
}

/**
 * Degrees the camera will turn: nothing in the 2D view, a full turn in 3D unless chosen otherwise. In a clip
 * that records the playback (`still`: AI factory) the camera stays put unless a turn was chosen: a story is
 * easier to follow from one place.
 */
export function cameraTurn(video: VideoSettings, context: Pick<ExportContext, 'viewMode'>, still = false): number {
  if (context.viewMode !== '3d') return 0
  return video.turn ?? (still ? 0 : 360)
}

/** Whether the camera will dive: it was chosen, the view is 3D (layers only ghost there) and there is a stack. */
export function divesLayers(video: VideoSettings, context: Pick<ExportContext, 'viewMode' | 'canDive'>): boolean {
  return video.dive && context.canDive && context.viewMode === '3d'
}

/** What the camera does during the clip, as the value of the dialog's list: `DIVE_MOVE`, or the degrees it turns. */
export function cameraMove(video: VideoSettings, context: Pick<ExportContext, 'viewMode' | 'canDive'>, still = false): string {
  return divesLayers(video, context) ? DIVE_MOVE : String(cameraTurn(video, context, still))
}

/* ------------------------------------------------------------------ the run (AI factory, pure) */

/** Whether the run is in what the chosen format shows: only in AI factory, only in what is drawn from the stage, unless it is left out. */
export function showsRun(settings: Pick<ExportSettings, 'format' | 'run'>, context: Pick<ExportContext, 'factory'>): boolean {
  return !!context.factory && showsStage(settings.format) && !settings.run.hidden
}

/**
 * What a clip records of the run: the scenario step by step, the run in time, the run standing as it is
 * (`'still'`), or nothing of it (`'none'`: Basic, or the run is left out). Until someone chooses, it is what
 * Play shows in the view that is open: steps where the playback goes from step to step, time where it goes in time.
 */
export function recordKind(settings: Pick<ExportSettings, 'run'>, context: Pick<ExportContext, 'factory'>): PlaybackKind | 'still' | 'none' {
  if (!context.factory || settings.run.hidden) return 'none'
  const { record } = settings.run
  return record === 'auto' ? (context.factory.motion === 'beats' ? 'steps' : 'time') : record
}

/** Whether the clip records the playback: step by step or in time. Then its length is the playback's, not the slider's. */
export function recordsPlayback(settings: Pick<ExportSettings, 'run'>, context: Pick<ExportContext, 'factory'>): boolean {
  const kind = recordKind(settings, context)
  return kind === 'steps' || kind === 'time'
}

/** The part of a clip's motion that is about the playback, as the exporter takes it. */
export function playbackMotion(run: RunSettings): Pick<VideoMotion, 'playback' | 'from' | 'speed'> {
  return {
    ...(run.record === 'auto' ? {} : { playback: run.record }),
    from: run.stretch === 'playhead' ? 'playhead' : 'start',
    speed: run.speed,
  }
}

/**
 * How the clip will record the run that is on the stage: its way, its speed and its length. Null when nothing
 * of a run moves in the clip, and while no run is on the stage (the exporter makes one, as Play would; how long
 * it is cannot be said before).
 */
export function recordingPlan(settings: Pick<ExportSettings, 'run'>, context: Pick<ExportContext, 'factory'>): PlaybackPlan | null {
  if (!context.factory || settings.run.hidden) return null
  return planPlayback(playbackMotion(settings.run), context.factory.playback)
}

function wholeSeconds(seconds: number): string {
  const whole = Math.max(1, Math.round(seconds))
  return whole === 1 ? '1 second' : `${whole} seconds`
}

/**
 * Whether a clip of the run in hand can be played at that speed: false when it would take longer than a clip
 * can be, and the exporter would play it faster. True while no run is on the stage to say.
 */
export function speedFits(speed: number, settings: Pick<ExportSettings, 'run'>, context: Pick<ExportContext, 'factory'>): boolean {
  const plan = recordingPlan({ run: { ...settings.run, speed } }, context)
  return !plan || plan.speed === speed
}

/**
 * The speed the clip is played at: the one chosen, or the next one at which the clip fits two minutes (what
 * `planPlayback` does with a stretch that is too long).
 */
export function recordedSpeed(settings: Pick<ExportSettings, 'run'>, context: Pick<ExportContext, 'factory'>): number {
  return recordingPlan(settings, context)?.speed ?? settings.run.speed
}

/**
 * What a clip records in the AI factory interface, in a sentence: "The scenario, step by step: 14 steps, 76
 * seconds." Empty in Basic.
 */
export function recordingWords(settings: Pick<ExportSettings, 'run'>, context: Pick<ExportContext, 'factory'>): string {
  if (!context.factory) return ''
  const kind = recordKind(settings, context)
  if (kind === 'none') return 'Nothing of the run: the diagram alone.'
  if (kind === 'still') return 'Nothing moves: the run stands as it is on the stage.'
  const plan = recordingPlan(settings, context)
  if (!plan) {
    // No run on the stage yet: it is worked out when the clip is made, so its length is not known here.
    if (context.factory.playback) return 'This scenario has nothing to play: the clip shows the stage as it stands.'
    return kind === 'steps' ? 'The scenario, step by step, with the words of each step.' : 'The run, from its start to its end.'
  }
  // The speed is the one chosen unless the clip would not fit at it: said, so the choice and the clip agree.
  const faster = plan.speed === settings.run.speed ? '' : ` Played at ${plan.speed}×, not ${settings.run.speed}×: a clip is two minutes at most.`
  if (plan.kind === 'steps') {
    const all = context.factory.playback?.beats ?? plan.steps
    const steps = plan.cut ? `the first ${plan.steps} of ${all} steps` : plan.steps === 1 ? '1 step' : `${plan.steps} steps`
    const left = all - plan.steps
    // Cut only when no speed fits: there is nothing to choose, so it says what is left out.
    const tail = plan.cut
      ? ` A clip is two minutes at most: the last ${left === 1 ? 'step is' : `${left} steps are`} left out, even at ${plan.speed}×, the highest speed.`
      : faster
    return `The scenario, step by step: ${steps}, ${wholeSeconds(plan.seconds)}.${tail}`
  }
  return `${plan.fromPlayhead ? 'The run from the playhead' : 'The run'}, ${wholeSeconds(plan.seconds)}.${faster}`
}

/**
 * The frame rate the clip will have: the one chosen, or less when a clip of the playback is so long that it
 * would have more frames than a clip can hold (`playbackRate`: the rate gives way, not the length).
 */
export function recordedRate(settings: Pick<ExportSettings, 'format' | 'video' | 'run'>, context: Pick<ExportContext, 'factory'>): number {
  const rate = videoRate(settings.format, settings.video)
  const plan = recordsPlayback(settings, context) ? recordingPlan(settings, context) : null
  return plan ? playbackRate(rate, plan.seconds) : rate
}

/** What to say under the frame rate when the clip cannot have the one chosen; nothing when it can. */
export function rateNote(settings: Pick<ExportSettings, 'format' | 'video' | 'run'>, context: Pick<ExportContext, 'factory'>): string | undefined {
  const chosen = videoRate(settings.format, settings.video)
  const rate = recordedRate(settings, context)
  if (rate === chosen) return undefined
  return `This clip is recorded at ${rate} frames a second: at ${chosen} it would have more frames than a clip can hold (3,600).`
}

/** What `namesScenario` is asked about the run, the choice of a name aside. */
function runAsked(run: RunSettings): Pick<ExportOptions, 'run' | 'motion'> {
  return { ...(run.hidden ? { run: false } : {}), motion: playbackMotion(run) }
}

/**
 * The switch "Scenario in the file name" was set: what to remember. A clip and a picture each keep their own
 * choice, and a switch that is back where that kind of file has it by default is no choice at all (null), so
 * the default goes on following what the clip records.
 */
export function nameChoice(format: ExportFormat, on: boolean, settings: Pick<ExportSettings, 'run'>, context: Pick<ExportContext, 'factory'>): Partial<RunSettings> {
  const usual = namesScenario(format, runAsked(settings.run), !!context.factory)
  const choice = on === usual ? null : on
  return isSlowFormat(format) ? { clipName: choice } : { pictureName: choice }
}

/** Whether the scenario's name is part of the file's name, for the choices as they stand. */
export function namesFile(settings: Pick<ExportSettings, 'format' | 'run'>, context: Pick<ExportContext, 'factory'>): boolean {
  const chosen = isSlowFormat(settings.format) ? settings.run.clipName : settings.run.pictureName
  return namesScenario(settings.format, { ...runAsked(settings.run), ...(chosen === null ? {} : { scenarioName: chosen }) }, !!context.factory)
}

/** The options about the run that go to `exportDiagram` in the AI factory interface; none in Basic. */
function runOptions(settings: ExportSettings, context: ExportContext): Pick<ExportOptions, 'run' | 'scenarioName'> {
  if (!context.factory) return {}
  return { ...(settings.run.hidden ? { run: false } : {}), scenarioName: namesFile(settings, context) }
}

/** The settings a choice from that list stands for. Choosing a turn keeps nothing of a dive, and the other way round. */
export function cameraMoveChoice(move: string): Pick<VideoSettings, 'dive'> & Partial<Pick<VideoSettings, 'turn'>> {
  if (move === DIVE_MOVE) return { dive: true }
  const degrees = Number(move)
  return { dive: false, turn: Number.isFinite(degrees) ? degrees : 0 }
}

/**
 * What to tell someone whose picture or clip will lack layers because the stage is keeping them out of sight:
 * why, and what to do about it. Nothing when every visible layer is in view.
 */
export function outOfSightNote(context: Pick<ExportContext, 'outOfSight'>, what: 'picture' | 'clip'): string | undefined {
  const count = context.outOfSight
  if (!(count > 0)) return undefined
  const layers = count === 1 ? 'One lower layer is' : `${count} lower layers are`
  return `${layers} out of sight from this far out, on the stage and in the ${what}. Zoom in, or switch off "Reveal lower layers as you zoom in", to bring ${count === 1 ? 'it' : 'them'} back.`
}

/** What a file of each kind of format is called where the dialog says what the file leaves out; a kind that leaves nothing out has no word. */
const LEFT_OUT_OF: Partial<Record<FormatKind, string>> = { picture: 'picture', video: 'clip', drawing: 'file', pages: 'file', model: 'file' }

/**
 * What to tell someone whose picture, clip or file will lack layers because they are hidden in this window.
 * Nothing while no layer is, and nothing for a format that leaves none out (JSON holds the whole drawing).
 */
export function hiddenHereNote(context: Pick<ExportContext, 'hiddenHere'>, kind: FormatKind): string | undefined {
  const count = context.hiddenHere ?? 0
  const file = LEFT_OUT_OF[kind]
  if (!(count > 0) || !file) return undefined
  return `${count === 1 ? 'One layer hidden here is' : `${count} layers hidden here are`} not in the ${file}.`
}

/** What a dive shows, in a sentence: with the stage's reveal on, each layer also comes into view only as the camera gets there. */
export function diveHint(context: Pick<ExportContext, 'reveal'>): string {
  return context.reveal
    ? 'Starts above the stack and closes in on each layer in turn, from the top down. Each layer comes into view as the camera reaches it, and the layers above it fade to ghosts.'
    : 'Starts above the stack and closes in on each layer in turn, from the top down. The layers above the one in view fade to ghosts.'
}

/**
 * Whether a PDF or a deck opens with a picture of the view: as chosen, and until someone chooses, in the 3D view
 * only. A picture of the 2D view would be the same drawing as the page after it, under the same title.
 */
export function includesView(pages: PagesSettings, context: Pick<ExportContext, 'viewMode'>): boolean {
  return pages.includeView ?? context.viewMode === '3d'
}

export function showsFlow(video: VideoSettings, context: Pick<ExportContext, 'hasFlow'>): boolean {
  return context.hasFlow && (video.flow ?? true)
}

/** Whether there is a stack to unfold at all: at least two visible layers, seen in 3D (from straight above nothing would move). */
export function canUnfold(context: Pick<ExportContext, 'visibleLayers' | 'viewMode'>): boolean {
  return context.visibleLayers >= 2 && context.viewMode === '3d'
}

/** A clip that dives keeps the stack open: there would be nothing to dive through while it is still folded. */
export function unfoldsLayers(
  video: VideoSettings,
  context: Pick<ExportContext, 'visibleLayers' | 'viewMode' | 'canDive'>,
): boolean {
  return video.spread && canUnfold(context) && !divesLayers(video, context)
}

/**
 * How many diagrams open from the shapes of the diagram on the stage, directly or through the diagrams inside
 * them: what "Include the diagrams inside shapes" adds to a deck or a PDF. The open diagram itself is not counted,
 * even when a shape further down leads back to it.
 */
export function countDiagramsInside(doc: ArchDocument): number {
  // The stored copy of an open diagram is out of date while it is open; the flattened form has them all current.
  const diagrams = subDiagramsOf(flattenToRoot(doc))
  const open = doc.openDiagramId ?? null
  const found = new Set<ID>()
  const visit = (nodes: Record<ID, NodeItem>) => {
    for (const node of Object.values(nodes)) {
      const id = node.explodesTo
      if (!id || id === open || found.has(id) || !diagrams[id]) continue
      found.add(id)
      visit(diagrams[id].nodes)
    }
  }
  visit(doc.nodes)
  return found.size
}

/** The options to hand to `exportDiagram` for the chosen format. */
export function exportOptions(settings: ExportSettings, context: ExportContext): ExportOptions {
  const what = whatOf(settings, context)
  if (what !== 'diagram') return entryOptions(what, settings, context)
  const format = formatOf(settings, context)
  const background = backgroundOption(settings, format)
  switch (formatEntry(format).kind) {
    case 'picture': {
      // "Same as the view" is left to the exporter, which reads the stage at the moment it renders.
      const size =
        settings.picture.shape === 'view'
          ? { scale: settings.picture.scale }
          : (({ width, height }) => ({ width, height }))(pictureSize(settings.picture, context))
      const framed = settings.picture.framing === 'fit' ? { ...size, background, framing: 'fit' as const } : { ...size, background }
      return { ...(format === 'jpeg' ? { ...framed, quality: settings.picture.quality } : framed), ...runOptions(settings, context) }
    }
    case 'drawing':
      return { background, embedFont: settings.drawing.embedFont }
    case 'pages':
      return {
        background,
        includeView: includesView(settings.pages, context),
        perLayer: settings.pages.perLayer,
        includeSubDiagrams: settings.pages.includeSubDiagrams,
        ...(format === 'pdf' ? { pageSize: settings.pages.pageSize } : {}),
        ...runOptions(settings, context),
      }
    case 'video': {
      const size = videoSizePreset(format, settings.video)
      const dive = divesLayers(settings.video, context)
      const frame = { width: size.width, height: size.height, fps: videoRate(format, settings.video), duration: settings.video.duration, background }
      if (context.factory) {
        // AI factory: the clip records the playback, and the data flow is not spoken of.
        return {
          ...frame,
          motion: {
            orbit: dive ? 0 : cameraTurn(settings.video, context, recordsPlayback(settings, context)),
            spread: unfoldsLayers(settings.video, context),
            dive,
            ...playbackMotion(settings.run),
          },
          ...runOptions(settings, context),
        }
      }
      return {
        ...frame,
        motion: {
          // A dive is the camera's whole move: it does not turn as well.
          orbit: dive ? 0 : cameraTurn(settings.video, context),
          flow: showsFlow(settings.video, context),
          spread: unfoldsLayers(settings.video, context),
          dive,
        },
      }
    }
    case 'model':
      return {
        ...(settings.model.sheets === null ? {} : { sheets: settings.model.sheets }),
        labels: settings.model.labels,
        base: settings.model.base,
      }
    default:
      return {}
  }
}

/**
 * The name the file will be saved under: the open diagram's, except for the JSON file, which is the whole
 * document whichever diagram is open (the same rule as `exportBaseName`, which names the file itself). An entry
 * other than the diagram is named after the scenario, and a clip that is one range of a story's steps after the
 * range too ("… - Month-end close, steps 9 to 12"): what is said here is the name the file gets.
 */
export function outputFileName(settings: ExportSettings, context: Pick<ExportContext, 'name' | 'documentName' | 'factory'>): string {
  const what = whatOf(settings, context)
  const format = formatOf(settings, context)
  if (what !== 'diagram') {
    // Named after the scenario; the factory as text after the whole document (the rule `exportDiagram` names the
    // file by). A clip that is one range of a story says the range as well: the one the exporter is asked for.
    const steps = what === 'story' && isSlowFormat(format) ? storySteps(settings, format, context.factory?.story) : null
    const base = entryBaseName(what, { diagram: context.name, document: context.documentName, scenario: namedAfter(what, context.factory) }, steps)
    return exportFileName(base, EXPORT_FORMATS[format].extension)
  }
  const name = format === 'json' ? context.documentName : context.name
  // In AI factory a file that shows the run may carry the scenario's name after the diagram's (`namesScenario`);
  // while a recorded run is on the stage the run it shows is that record, and its name stands there.
  const named = context.factory && namesFile({ format, run: settings.run }, context) ? withScenarioName(name, context.factory.recorded ?? context.factory.scenario) : name
  return exportFileName(named, EXPORT_FORMATS[format].extension)
}

/** A short line about what will come out: its size, its length. Empty when there is nothing useful to say. */
export function outputSummary(settings: ExportSettings, context: ExportContext): string {
  const what = whatOf(settings, context)
  if (what !== 'diagram') return entrySummary(what, settings, context)
  const format = formatOf(settings, context)
  switch (formatEntry(format).kind) {
    case 'picture': {
      const size = pictureSize(settings.picture, context)
      return `${size.width} × ${size.height} pixels`
    }
    case 'video': {
      const size = videoSizePreset(format, settings.video)
      // The rate the file will have, which for a long clip of the playback is less than the one chosen.
      const rate = recordedRate(settings, context)
      if (recordsPlayback(settings, context)) {
        // As long as the playback takes; not known before a run is on the stage.
        const plan = recordingPlan(settings, context)
        return plan ? `${size.width} × ${size.height}, ${wholeSeconds(plan.seconds)} at ${rate} frames a second` : `${size.width} × ${size.height}, ${rate} frames a second`
      }
      return `${size.width} × ${size.height}, ${settings.video.duration} seconds at ${rate} frames a second`
    }
    default:
      return ''
  }
}

export interface PreviewPlan {
  /** `view`: a picture of the stage. `flat`: the flat drawing the vector exporters make. */
  source: 'view' | 'flat'
  /** Width divided by height of the exported frame (ignored for `flat`, which has its own shape). */
  aspect: number
  /** `'document'`, `'transparent'` or a colour, as the exporters take it. */
  background: string
  framing: CaptureFraming
  /** False when the run is left out of the picture (AI factory). */
  run: boolean
  /** False for a movie's film: the legend's plate is in no corner of the picture, as the file has none. */
  legend?: false
  /** True where the file is a PDF: the preview of its flat drawing says which photos a PDF will leave out. */
  pdf?: true
  /** True where the file is a deck of slides: the preview of its flat drawing draws what slides hold. */
  slides?: true
}

/** What the preview should show for the current choices; null for formats that are not a picture. */
export function previewPlan(settings: ExportSettings, context: ExportContext): PreviewPlan | null {
  const what = whatOf(settings, context)
  if (what !== 'diagram') {
    // The stage as it stands, which for a story is the step in hand, in the shape of what will be made; text has no picture.
    const format = formatOf(settings, context)
    const kind = formatEntry(format, what).kind
    if (kind === 'text') return null
    if (kind === 'pages') return { source: 'view', aspect: 16 / 9, background: 'document', framing: 'view', run: true }
    if (kind === 'video') {
      const size = videoSizePreset(format, settings.video)
      return { source: 'view', aspect: size.width / size.height, background: what === 'results' ? backgroundOption(settings, format) : 'document', framing: 'view', run: true, ...(what === 'movie' ? { legend: false as const } : {}) }
    }
    const size = pictureSize(settings.picture, context)
    return { source: 'view', aspect: size.width / size.height, background: backgroundOption(settings, format), framing: settings.picture.framing, run: true }
  }
  const format = formatOf(settings, context)
  const background = backgroundOption(settings, format)
  const run = !(context.factory && settings.run.hidden)
  switch (formatEntry(format).kind) {
    case 'picture': {
      const size = pictureSize(settings.picture, context)
      return { source: 'view', aspect: size.width / size.height, background, framing: settings.picture.framing, run }
    }
    case 'video': {
      const size = videoSizePreset(format, settings.video)
      return { source: 'view', aspect: size.width / size.height, background, framing: 'view', run }
    }
    case 'drawing':
      return { source: 'flat', aspect: 16 / 9, background, framing: 'view', run }
    case 'pages':
      // The first page is the picture of the view (fitted to the page) when there is one, the flat drawing otherwise.
      return { source: includesView(settings.pages, context) ? 'view' : 'flat', aspect: 16 / 9, background, framing: 'fit', run, ...(format === 'pdf' ? { pdf: true as const } : { slides: true as const }) }
    default:
      return null
  }
}

/* ------------------------------------------------------------------ what the switch lists (reads the views) */

/**
 * Whether the switch lists an entry as things stand: every entry but one that is a view's own while that view
 * has no tab (`entriesListed`, asked with the views that are on the strip). So "The bottleneck" is under "What
 * to export" from the moment the Bottleneck view has its card, and never before (ai-factory-toc.md, T9.8, item 4).
 */
export function entryListed(what: ExportWhat): boolean {
  return entriesListed(viewsWithTab(), documentHasMovie()).includes(what)
}

/* ------------------------------------------------------------------ store */

export interface ExportSettingsState extends ExportSettings {
  /** Chooses an entry of the switch: its format is the one last chosen there, else its first. The ticks of the entry that is left are kept for it. */
  setWhat: (what: ExportWhat) => void
  /** The dialog opens: on that entry, with the format last chosen there. A range of steps and the ticks kept for the entries that were left are not carried over. It begins from the choices this browser keeps at that moment. */
  openOn: (what: ExportWhat) => void
  setSteps: (steps: [number, number] | null) => void
  /** Takes a format in hand: its options show. No box is turned. */
  setFormat: (format: ExportFormat) => void
  /** A press on the name of a row: the format is in hand, and its box is the ticked one while no more than one is. */
  pickFormat: (format: ExportFormat) => void
  /** Turns the box of one format. */
  turnTick: (format: ExportFormat) => void
  setBackground: (background: BackgroundChoice) => void
  setBackgroundColor: (color: string) => void
  patchPicture: (patch: Partial<PictureSettings>) => void
  patchDrawing: (patch: Partial<ExportSettings['drawing']>) => void
  patchPages: (patch: Partial<PagesSettings>) => void
  patchVideo: (patch: Partial<VideoSettings>) => void
  patchModel: (patch: Partial<ModelSettings>) => void
  patchRun: (patch: Partial<RunSettings>) => void
  /** A take was saved as a film of this kind and size: the next window opens on them. What it says of the pointer and of the tools of the canvas is kept too, and where it says nothing of one what was kept of it stays. */
  keepRecording: (recording: TakeFilmChoice) => void
}

export const useExportSettings = create<ExportSettingsState>()((set) => ({
  ...DEFAULT_SETTINGS,
  setWhat: (what) => set((s) => (s.what === what ? s : entryComeTo({ ...s, lastTicked: { ...s.lastTicked, [s.what]: s.ticked } }, what))),
  openOn: (what) => set((s) => atOpening(s, (from) => entryComeTo({ ...from, lastTicked: {} }, what))),
  setSteps: (steps) => set({ steps }),
  setFormat: (format) => set((s) => ({ format, lastFormat: { ...s.lastFormat, [s.what]: format } })),
  pickFormat: (format) => set((s) => ({ format, lastFormat: { ...s.lastFormat, [s.what]: format }, ticked: ticksAfterPick(s.ticked, format) })),
  turnTick: (format) => set((s) => ({ ticked: ticksWithTurned(s.ticked, format) })),
  setBackground: (background) => set({ background }),
  setBackgroundColor: (backgroundColor) => set({ backgroundColor }),
  patchPicture: (patch) => set((s) => ({ picture: { ...s.picture, ...patch } })),
  patchDrawing: (patch) => set((s) => ({ drawing: { ...s.drawing, ...patch } })),
  patchPages: (patch) => set((s) => ({ pages: { ...s.pages, ...patch } })),
  patchVideo: (patch) => set((s) => ({ video: { ...s.video, ...patch } })),
  patchModel: (patch) => set((s) => ({ model: { ...s.model, ...patch } })),
  patchRun: (patch) => set((s) => ({ run: { ...s.run, ...patch } })),
  keepRecording: (recording) => set((s) => ({ recording: { ...s.recording, ...recording } })),
}))

// From its first opening on, the browser keeps what is chosen here.
useExportSettings.subscribe(keepChoices)
