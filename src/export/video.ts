import { flushSync } from '@react-three/fiber'
import { BEAT_SECONDS, beatRest, openScenario, pickScenario, playhead, playheadRested, restorePlayback, RUN_SPEEDS, runBeats, snapshotPlayback, stageScope, useRun, WATCH_SECONDS } from '../factory'
import type { RunState } from '../factory'
import { showFilmOf } from '../factory/movie/driving'
import { filmSecond, filmTimes } from '../factory/movie/times'
import type { FilmTimes } from '../factory/movie/times'
import { exactRoutes } from '../geometry/routing'
import { parseHex } from '../model/colors'
import { contentBounds, DEG2RAD } from '../model/geometry'
import { layerElevation, visibleNodes } from '../model/layers'
import type { MovieShape } from '../model/movie'
import type { ArchDocument, CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import { closeTo, openDiagramOf } from '../scene/diagramTransition'
import { setLegendCorner } from '../scene/factory/stageText'
import { fadeDistances, restoreDive, setDiveFollowsCamera, snapshotDive } from '../scene/layerDive'
import { cameraAt, planPath } from '../scene/movie/path'
import type { PathPlan } from '../scene/movie/path'
import { framing as filmFraming, poseOnStage } from '../scene/movie/views'
import type { FilmFraming } from '../scene/movie/views'
import { layerSheet } from '../scene/stage/sheets/sheetBox'
import { useLoopsAlone } from '../sim/loopsPlay'
import { wouldPlayAlone } from '../sim/playsAlone'
import { basicIsAway } from '../sim/runtime'
import { clipFilmsWave, clipSendsWave, endPlayingAlone, flowEngine, playAlone, prerollFlow, restoreFlow, snapshotFlow, useSim, waveFilmedByClip, waveUnderWay } from '../sim/simStore'
import { buildTopology } from '../sim/topology'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { ViewMode } from '../store/uiStore'
import { stopsOnStage } from '../ui/factory/movie/stops'
import {
  beginCapture,
  borrowDocument,
  clampCaptureSize,
  containScale,
  diagramIsMoving,
  frameTurn,
  maxTextureSize,
  stagePoints,
  textBeingLaidOut,
  whenDiagramIsSteady,
  withCaptureLock,
} from './capture'
import type { CaptureBackground, PixelSize, TurnFraming } from './capture'
import { FORMAT_NAME, STORY_LIMITS, storyLimit, storyTooLong } from './filmLimits'
import { filmOf, filmParts, filmRefusal, nothingToFilm } from './movie'
import type { Film } from './movie'
import { stageInTurn } from './story/capture'
import { filmPace } from './timeLeft'

/** The limits of a story's clip and the words of one that is too long stand in a file with no window, which the server reads too: every reader of them here reads on. */
export { STORY_LIMITS, storyLimit, storyTooLong } from './filmLimits'
export { filmTooLong } from './movie'

/**
 * Video and GIF export.
 *
 * This is offline rendering, not screen recording: the frame loop is stopped and every frame is produced by
 * placing the camera, stepping the scene by exactly 1 / fps (so the data-flow simulation and every other
 * `useFrame` animation advance by the same amount whatever the machine's speed) and handing the canvas to
 * the encoder. The result is the same on a fast and a slow computer, and never drops a frame.
 *
 * Whatever the stage does with the frame's delta happens in the clip too: packets travel, and in a clip that
 * dives the layers the camera passes fade to ghosts and, when the stage reveals lower layers only as the camera
 * closes in, come into view at the same moments (docs/ARCHITECTURE.md §4.9), at the pace they would on screen.
 *
 * On the stage the fade follows the user's own zooming and nothing else. So a clip whose camera stands still or
 * turns shows the layers exactly as the stage has them, from the first frame to the last: a layer that is a
 * ghost stays one, a layer the stage has not revealed is not in the clip. Only a dive, which is a zoom of its
 * own, makes the fade follow its camera (`setDiveFollowsCamera`), and what the stage had comes back after it.
 * A clip that unfolds the stack opens on it folded flat, where every layer is solid and in view (there is
 * nothing to look past); as the stack opens, the layers ease back to how the stage has them.
 *
 * What moves in the clip depends on the interface (docs/design/ai-factory-core.md, 5.2). In Basic it is the
 * data flow. In AI factory it is the playback of the run: the scenario step by step, resting on each step as
 * Play does there, or the run in time. The playback is set going and the scene does the rest, because the
 * playhead moves by the frame's delta (`advancePlayback`) and nowhere else; afterwards the playback stands
 * exactly as it was found (`snapshotPlayback` / `restorePlayback`). The data flow is not touched there.
 *
 * A story (`motion.playback: 'story'`; docs/design/ai-factory-spec.md, 9.9 and 13) is told by the Story view
 * itself, whichever view is open (`stageFor`), so a clip, a slide and the screen cannot differ: the title, held
 * for as long as it takes to read, then every stop, gliding in and resting for as long as its caption takes to
 * read. It is never sped up and never cut in the middle of a stop.
 *
 * MP4 (H.264) and WebM (VP9) are encoded by the browser through mediabunny; GIF by gifenc.
 * Both encoders are loaded on first use so they cost nothing until someone exports a video.
 */

export type VideoFormat = 'mp4' | 'webm' | 'gif'
export type VideoQuality = 'medium' | 'high' | 'very-high'

/** What a clip records of the run in the AI factory interface: the scenario step by step, or the run in time. */
export type PlaybackKind = 'steps' | 'time'

export interface VideoMotion {
  /**
   * Degrees the camera turns around the scene during the clip. Default: 360 in the 3D view, 0 in the 2D view;
   * and 0 in a clip that records the playback (AI factory), where the camera stays put unless it is asked to turn.
   */
  orbit?: number
  /**
   * Basic: run the data-flow simulation during the clip. Default: on when something in the diagram sends data.
   * In the AI factory interface the data flow stands down and this is not read.
   */
  flow?: boolean
  /**
   * AI factory: what the clip records of the run. `'steps'`: the scenario step by step, from the first step to
   * the last, resting on each as Play does. `'time'`: the run in time. `'still'`: nothing moves, the run stands
   * as it is on the stage. `'story'`: the story of the scenario in hand, told by the Story view whichever view
   * is open: the lead, from the title, step by step, each step resting for as long as its caption takes to
   * read. Never sped up. Default: as the playback on the stage moves (steps in Build and Story, time in
   * Simulate and Observe). Not read in Basic.
   */
  playback?: PlaybackKind | 'still' | 'story'
  /**
   * AI factory, a story (`playback: 'story'`): the stops to record, counted from 1, both included. Default: all
   * of them, from the title. From a stop above 1 the clip starts at rest on the stop before, with no title.
   */
  steps?: [number, number]
  /**
   * AI factory, a clip in time: `'start'` (default) records the whole run, `'playhead'` from where the playhead
   * stands to the end of the run.
   */
  from?: 'start' | 'playhead'
  /**
   * AI factory: the speed of the playback during the clip, one of 0.25, 0.5, 1, 2, 4, 8, 16. Default 1. A clip
   * is two minutes at most: a speed at which the stretch would take longer is raised to the next one that fits
   * (`planPlayback` says which). Not read for a story (`playback: 'story'`), which is told at speed 1 and is
   * never sped up to fit: one too long for a clip is recorded as a range of its stops (`steps`).
   */
  speed?: number
  /** Unfold the stack: the layer spacing grows from 0 to its current value over the first 40% of the clip. */
  spread?: boolean
  /**
   * Dive through the layers: the camera starts above the stack looking down and closes in on each visible
   * layer in turn, top to bottom, while the layers above the one in view fade to ghosts. With the stage's
   * "reveal" option on, each layer below comes into view as the one above it fades, so every stop shows one
   * layer and the ghosts of those above. It is a camera move of its own, so `orbit` and `spread` are left out
   * of a clip that dives. Needs the 3D view and at least two visible layers with space between them.
   */
  dive?: boolean
  /**
   * AI factory: the clip is the film of this movie of the document (its id or its name) and the camera is on the
   * movie's authored path: the movie's story told from its opening to its ending, of the movie's own scenario and
   * in its view mode, whatever is on the stage. It is the camera's whole move and the clip's whole playback:
   * `orbit`, `spread`, `dive`, `playback`, `steps`, `from` and `speed` are not read. Not read in Basic.
   */
  path?: string
}

export interface RecordVideoOptions {
  format: VideoFormat
  /** Pixels. Default 1920 × 1080 (GIF: 960 × 540). With only one given, the other makes it 16:9. */
  width?: number
  height?: number
  /** Frames per second. Default 30 (GIF: 15). */
  fps?: number
  /**
   * Seconds. Default 8. A clip that records the playback (AI factory) is as long as the playback takes, and
   * this is not read.
   */
  duration?: number
  motion?: VideoMotion
  /** `'document'` (default), `'transparent'` (WebM and GIF only) or a `#rrggbb` colour. */
  background?: CaptureBackground
  /** Encoder quality for MP4 and WebM. Default `'high'`. */
  quality?: VideoQuality
  /**
   * AI factory: `false` leaves the run out of the clip (the work, what the shapes show, the callouts and the
   * caption), and then nothing of it is recorded either. Default true. Not read in Basic.
   */
  run?: boolean
  /**
   * The second of the clip whose frame is all that is made: the clip is told to that frame as its file's frames
   * are, and the blob is that one frame as a PNG picture. A movie's film asks it (one picture of the film).
   */
  frameAt?: number
}

export type VideoProgress = (fraction: number, message?: string) => void

/** What the playback on the stage has to record, as `planPlayback` needs it. */
export interface PlaybackFacts {
  /** How the playhead moves on the stage: from step to step, or in time. */
  motion: 'beats' | 'time'
  /** How many steps the playback goes through: the told scenario's, or the hops of the piece of work that is followed. */
  beats: number
  /**
   * The words each of those steps is told with, in order: the playback rests on a step for as long as its
   * caption takes to read (`beatRest`). Absent, or shorter than `beats`: the steps without words get the plain rest.
   */
  captions?: readonly string[]
  /**
   * A story: the words its title is told with, which the clip holds the title for as long as they take to read
   * (`beatRest`). Absent or empty: the plain rest.
   */
  title?: string
  /** How long the run is, in scenario seconds. */
  ended: number
  /** Where the playhead stands, in scenario seconds. */
  time: number
  /** True when a step is in another diagram than the one on the stage: the story goes inside a shape, or comes out of one. */
  travels?: boolean
}

/** How the playback is recorded: worked out by `planPlayback`, carried out by `directPlayback`. */
export interface PlaybackPlan {
  kind: PlaybackKind
  /** The speed the playback is set to for the clip: one of `RUN_SPEEDS`. */
  speed: number
  /** Scenario seconds the clip starts at. 0 for a clip in steps, which starts before the first step. */
  from: number
  /** True when the clip starts where the playhead stands and not at the start of the run. */
  fromPlayhead: boolean
  /** Seconds of clip the playback takes for the stretch at that speed. */
  seconds: number
  /** In steps: how many steps the clip goes through (of a story: how many of its stops). 0 in time. */
  steps: number
  /**
   * True when the stretch is longer than a clip can be at any speed: the clip ends before the run does. Of a
   * story, which is never sped up: true when the stops asked for do not all fit, and `story.last` is the last
   * that does. Such a story is not recorded: the recorder says which stops fit (`storyTooLong`), and the dialog
   * offers them as a range.
   */
  cut: boolean
  /** True when the story changes diagram on its way: the camera is the story's then, and neither turns nor dives. */
  travels: boolean
  /**
   * A story (`playback: 'story'`) only: the stops the clip records, counted from 1 and both included, and the
   * seconds its title is held before the first of them: as long as the title's words take to read, and 0 for a
   * clip that starts past stop 1, which starts at rest on the stop before.
   */
  story?: { first: number; last: number; title: number }
}

/** A fully resolved recording: every default filled in, every number within what can be rendered and encoded. */
export interface VideoPlan {
  format: VideoFormat
  width: number
  height: number
  fps: number
  frames: number
  /** Seconds: `frames / fps`. */
  duration: number
  orbit: number
  flow: boolean
  spread: boolean
  dive: boolean
  background: CaptureBackground
  quality: VideoQuality
  /** AI factory: how the playback is recorded; null when nothing of it moves (and always in Basic). */
  playback: PlaybackPlan | null
  /** False when the run is left out of the clip (AI factory, `run: false`). */
  run: boolean
}

export interface VideoContext {
  viewMode: ViewMode
  /** Whether the diagram has anything for the data-flow simulation to animate. */
  hasFlow: boolean
  /** Whether there is a stack to dive through (`documentCanDive`). Default false. */
  canDive?: boolean
  maxTextureSize?: number
  /** True in the AI factory interface: the data flow stands down there, and a clip records the playback. Default false. */
  factory?: boolean
  /** AI factory: true where Play makes no run and the clip films what plays alone instead (`filmsAlone`). Default false. */
  alone?: boolean
  /** AI factory: how the playback is recorded (`planPlayback`); null or absent when nothing of it moves. */
  playback?: PlaybackPlan | null
}

export const VIDEO_DEFAULTS = {
  video: { width: 1920, height: 1080, fps: 30 },
  gif: { width: 960, height: 540, fps: 15 },
  duration: 8,
  /** Part of the clip over which the layers unfold. */
  spreadPortion: 0.4,
} as const

const MIN_DURATION = 0.5
const MAX_DURATION = 120
const MAX_FRAMES = 3600
/** GIF delays are whole hundredths of a second, and players show a frame of less than 2 for 10 instead: 50 fps is the ceiling. */
const MAX_GIF_FPS = 50
const MIN_SIDE = 16
/** Seconds the simulation runs before the first frame, so the clip opens with packets already travelling. */
const FLOW_PREROLL = 2.5
/** Seconds into a wave of dots at which the palette of a GIF is sampled: its dots are between their first shapes. */
const WAVE_SAMPLED_AT = 0.25
/** The simulation and the dive ignore anything beyond 0.1 s of a frame's delta, so slower frame rates step the scene more than once. */
const MAX_SCENE_STEP = 0.1
/**
 * Seconds of scene time, in steps the scene accepts, that let layers finish fading (or coming into view) for
 * where the camera has just been put: before the first frame of a dive or of a stack that unfolds, and for
 * each of a dive's palette samples.
 */
const DIVE_SETTLE = 1.2
const NOT_READY = 'The stage is not ready yet. Try again in a moment.'

const MIME: Record<VideoFormat, string> = { mp4: 'video/mp4', webm: 'video/webm', gif: 'image/gif' }

/* ------------------------------------------------------------------ planning (pure) */

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/** True when playing the data flow would show something: a visible shape sends packets along a visible connector. */
export function documentHasFlow(doc: ArchDocument): boolean {
  try {
    return buildTopology(doc, exactRoutes(doc)).sources.length > 0
  } catch {
    // A diagram whose connectors cannot be routed has no flow to show either.
    return false
  }
}

/** The speed of the playback nearest to the one asked for; 1 when none was. */
function playbackSpeed(asked: unknown): number {
  const speed = finite(asked)
  if (speed === null || !(speed > 0)) return 1
  let best = RUN_SPEEDS[0]
  for (const candidate of RUN_SPEEDS) {
    if (Math.abs(Math.log(candidate / speed)) < Math.abs(Math.log(best / speed))) best = candidate
  }
  return best
}

/**
 * How a clip records the playback of the AI factory interface: which way (step by step or in time), from where,
 * at what speed and for how many seconds. Null when nothing of the run moves in the clip: there is no run, it
 * was asked to stand still (`playback: 'still'`), or there is nothing to play.
 *
 * The length is the playback's own, as it plays on the stage (core, 4.3): a step glides in for 0.9 s (less at a
 * higher speed) and is rested on for as long as its caption takes to read, 1.2 s with none (`beatRest`); a run
 * in time takes 45 s at speed 1 however long it is, less when the run itself is shorter. A stretch that would
 * take longer than a clip can be is played at the next speed that fits; one that fits at no speed is cut
 * (`cut`).
 *
 * A story (`playback: 'story'`) is planned by `planStory`: told at speed 1 from its title, never sped up, and as
 * long as the format lets a story be (`format`: ten minutes, one for a GIF). Pure.
 */
export function planPlayback(motion: VideoMotion | undefined, facts: PlaybackFacts | null, format: VideoFormat = 'mp4'): PlaybackPlan | null {
  if (!facts) return null
  const asked = motion?.playback
  if (asked === 'still') return null
  if (asked === 'story') return planStory(motion?.steps, facts, format)
  const beats = Number.isFinite(facts.beats) ? Math.max(0, Math.floor(facts.beats)) : 0
  const ended = Number.isFinite(facts.ended) ? Math.max(0, facts.ended) : 0
  let kind: PlaybackKind = asked === 'steps' || asked === 'time' ? asked : facts.motion === 'beats' ? 'steps' : 'time'
  // A run with no steps to go through is played in time, and one that takes no time at all step by step.
  if (kind === 'steps' && beats === 0) kind = 'time'
  if (kind === 'time' && !(ended > 0)) kind = 'steps'
  if (kind === 'steps' && beats === 0) return null

  const at = Number.isFinite(facts.time) ? clamp(facts.time, 0, ended) : 0
  // Play at the end of a run starts over, and so does a clip "from the playhead" that finds it there.
  const fromPlayhead = kind === 'time' && motion?.from === 'playhead' && at > 0 && at < ended - 1e-9
  const from = fromPlayhead ? at : 0
  const pace = Math.max(1, ended / WATCH_SECONDS)
  /** Seconds of watching step `index` takes: its glide, and the rest on it. */
  const step = (index: number, speed: number): number => {
    const words = facts.captions?.[index]
    return BEAT_SECONDS / speed + beatRest(typeof words === 'string' ? { text: words } : null, speed)
  }
  const seconds = (speed: number): number => {
    if (kind === 'time') return (ended - from) / (pace * speed)
    let all = 0
    for (let index = 0; index < beats; index++) all += step(index, speed)
    return all
  }

  let speed = playbackSpeed(motion?.speed)
  for (const faster of RUN_SPEEDS) {
    if (seconds(speed) <= MAX_DURATION) break
    if (faster > speed) speed = faster
  }
  const whole = seconds(speed)
  const cut = whole > MAX_DURATION + 1e-9
  // How many steps a clip that is cut still shows whole.
  let steps = kind === 'steps' ? beats : 0
  if (cut && kind === 'steps') {
    steps = 0
    for (let gone = 0; steps < beats && gone + step(steps, speed) <= MAX_DURATION; steps++) gone += step(steps, speed)
  }
  return {
    kind,
    speed,
    from,
    fromPlayhead,
    seconds: cut ? MAX_DURATION : whole,
    steps,
    cut,
    travels: kind === 'steps' && facts.travels === true,
  }
}

/** The stops of a story a clip was asked for, counted from 1 and both included, within the stops there are. */
function storyRange(asked: unknown, stops: number): [number, number] {
  const whole = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null)
  const pair = Array.isArray(asked) ? asked : []
  const first = clamp(whole(pair[0]) ?? 1, 1, stops)
  const last = clamp(whole(pair[1]) ?? stops, first, stops)
  return [first, last]
}

/**
 * How a clip records a story (docs/design/ai-factory-spec.md, 9.9): the title, held for as long as its words
 * take to read, then stop after stop, each gliding in for 0.9 s and resting for as long as its caption takes to
 * read (`beatRest`), until the rest on the last stop has ended. `steps` names the stops to record, from 1 and
 * both included; a clip that starts past stop 1 starts at rest on the stop before and has no title.
 *
 * A story is never sped up and never cut in the middle of a stop: when the stops asked for take longer than a
 * clip of this format may be (`storyLimit`), the plan holds the stops that fit, whole, and says so (`cut`, with
 * `story.last` the last of them). Null when the story has no stop to record. Pure.
 */
export function planStory(steps: VideoMotion['steps'], facts: PlaybackFacts, format: VideoFormat = 'mp4'): PlaybackPlan | null {
  const stops = Number.isFinite(facts.beats) ? Math.max(0, Math.floor(facts.beats)) : 0
  if (stops === 0) return null
  const limit = storyLimit(format)
  const [first, asked] = storyRange(steps, stops)
  const words = (text: unknown): { text: string } | null => (typeof text === 'string' && text.trim() !== '' ? { text } : null)
  /** Seconds of watching stop `stop` takes: its glide, and the rest on it. */
  const stopSeconds = (stop: number): number => BEAT_SECONDS + beatRest(words(facts.captions?.[stop - 1]))
  const title = first === 1 ? beatRest(words(facts.title)) : 0
  // The first stop asked for is in the clip whatever it takes: a stop is ten seconds at most, a clip a minute at least.
  let seconds = title + stopSeconds(first)
  let last = first
  while (last < asked && seconds + stopSeconds(last + 1) <= limit + 1e-9) {
    last += 1
    seconds += stopSeconds(last)
  }
  return {
    kind: 'steps',
    speed: 1,
    from: 0,
    fromPlayhead: false,
    seconds,
    steps: last - first + 1,
    cut: last < asked,
    travels: facts.travels === true,
    story: { first, last, title },
  }
}

/**
 * The frame rate a clip of the playback is recorded at: the one asked for, or less when a clip of that many
 * seconds would have more frames than a clip can hold (3,600; `most` and `longest` say otherwise for a story).
 * The rate gives way, not the length: the clip ends where the run does. Pure.
 */
export function playbackRate(fps: number, seconds: number, most = MAX_FRAMES, longest = MAX_DURATION): number {
  return Math.max(1, Math.min(fps, Math.floor(most / clamp(seconds, MIN_DURATION, longest))))
}

/** Fills in the defaults and brings every number within range. Pure: the same input always gives the same plan. */
export function planVideo(options: RecordVideoOptions, context: VideoContext): VideoPlan {
  const format: VideoFormat = options.format === 'webm' || options.format === 'gif' ? options.format : 'mp4'
  const base = format === 'gif' ? VIDEO_DEFAULTS.gif : VIDEO_DEFAULTS.video
  const aspect = base.width / base.height
  const factory = context.factory === true
  // The run is in the clip unless it was left out; and only a run that is in the clip is recorded playing.
  const run = !factory || options.run !== false
  const playback = factory && run ? (context.playback ?? null) : null

  const askedWidth = finite(options.width)
  const askedHeight = finite(options.height)
  let size: PixelSize
  if (askedWidth && askedHeight && askedWidth > 0 && askedHeight > 0) size = { width: askedWidth, height: askedHeight }
  else if (askedWidth && askedWidth > 0) size = { width: askedWidth, height: askedWidth / aspect }
  else if (askedHeight && askedHeight > 0) size = { width: askedHeight * aspect, height: askedHeight }
  else size = { width: base.width, height: base.height }
  size = clampCaptureSize(Math.max(MIN_SIDE, size.width), Math.max(MIN_SIDE, size.height), context.maxTextureSize)
  // H.264 and VP9 store colour at half resolution, so both sides must be even.
  if (format !== 'gif') size = { width: size.width - (size.width % 2), height: size.height - (size.height % 2) }

  let fps = clamp(Math.round(finite(options.fps) ?? base.fps), 1, format === 'gif' ? MAX_GIF_FPS : 60)
  // A story is told at its own pace: it may be longer than any other clip, and as MP4 or WebM have more frames.
  const story = playback?.story !== undefined
  const longest = story ? storyLimit(format) : MAX_DURATION
  const most = story && format !== 'gif' ? STORY_LIMITS.frames : MAX_FRAMES
  // A clip of the playback is as long as the playback takes: it ends where the run does, not where a slider says.
  const asked = clamp(playback ? playback.seconds : (finite(options.duration) ?? VIDEO_DEFAULTS.duration), MIN_DURATION, longest)
  // And it is never cut short for the number of its frames: the rate gives way instead.
  if (playback) fps = playbackRate(fps, asked, most, longest)
  // Rounded up for the playback, so that the last frame is past the end of the last step's rest.
  const frames = clamp(playback ? Math.ceil(asked * fps - 1e-6) : Math.round(asked * fps), 1, most)

  const motion = options.motion ?? {}
  // A story is easier to follow from one place: the camera turns in a clip of the playback only when asked to.
  const orbit = finite(motion.orbit) ?? (context.viewMode === '3d' && !playback ? 360 : 0)
  // A story that goes inside a shape takes the stage, and the camera, with it.
  const travels = playback?.travels === true
  // Layers only ghost for the 3D view's lens, and only a stack has anything to dive through.
  const dive = motion.dive === true && context.viewMode === '3d' && context.canDive === true && !travels
  // MP4 cannot carry transparency; the diagram's own background is the honest substitute.
  const background =
    options.background === 'transparent' && format === 'mp4' ? 'document' : (options.background ?? 'document')

  return {
    format,
    width: size.width,
    height: size.height,
    fps,
    frames,
    duration: frames / fps,
    // The 2D view looks straight down: there is nothing to turn around. A dive is the camera's whole move.
    orbit: context.viewMode === '3d' && !dive && !travels ? clamp(orbit, -3600, 3600) : 0,
    // The data flow belongs to Basic: in AI factory it stands down, whatever was asked, but where the clip films
    // what plays alone, which is planned as a clip of the data flow is.
    flow: factory ? run && context.alone === true : typeof motion.flow === 'boolean' ? motion.flow : context.hasFlow,
    // Seen from straight above, layers moving apart do not move at all; and a dive needs the stack open.
    spread: motion.spread === true && context.viewMode === '3d' && !dive && !travels,
    dive,
    background,
    quality: options.quality === 'medium' || options.quality === 'very-high' ? options.quality : 'high',
    playback,
    run,
  }
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

/**
 * Degrees the camera has turned by frame `index`. Whole turns run at constant speed and stop one step short of
 * the start, so the clip loops without a seam; partial turns ease in and out and land exactly on the last frame.
 */
export function orbitAt(index: number, frames: number, orbit: number): number {
  if (orbit === 0 || frames <= 1) return 0
  if (orbit % 360 === 0) return (orbit * index) / frames
  return orbit * smoothstep(index / (frames - 1))
}

/**
 * The pose turned about the vertical axis through `pivot`, a point of the ground plan: the camera and the point
 * it looks at go round together, so the view keeps its height, its tilt and its distance, and at 0 degrees it is
 * the pose itself. Positive degrees move the camera clockwise seen from above, the same sense as a shape's
 * `rotation`.
 */
export function orbitPoseAbout(pose: CameraPose, pivot: { x: number; z: number }, degrees: number): CameraPose {
  const angle = degrees * DEG2RAD
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const about = (point: readonly number[]): [number, number, number] => {
    const dx = point[0] - pivot.x
    const dz = point[2] - pivot.z
    return [pivot.x + dx * cos - dz * sin, point[1], pivot.z + dx * sin + dz * cos]
  }
  return { ...pose, position: about(pose.position), target: about(pose.target) }
}

/** The pose turned about the vertical axis through its own target. */
export function orbitPose(pose: CameraPose, degrees: number): CameraPose {
  return orbitPoseAbout(pose, { x: pose.target[0], z: pose.target[2] }, degrees)
}

/** Degrees between the headings a turn is tried at before it is recorded. */
const TURN_SAMPLE_STEP = 5

/** The headings of a turn of `orbit` degrees, start and end included, close enough together to find its worst. */
export function turnHeadings(orbit: number, step = TURN_SAMPLE_STEP): number[] {
  if (!Number.isFinite(orbit) || orbit === 0) return [0]
  // Past one whole turn the camera only comes by the same headings again.
  const span = Math.max(-360, Math.min(360, orbit))
  const count = Math.max(1, Math.ceil(Math.abs(span) / Math.max(1, step)))
  return Array.from({ length: count + 1 }, (_, i) => (i === 0 ? 0 : (span * i) / count))
}


/** Layer spacing at frame `index` while the stack unfolds: 0 on the first frame, `spacing` from 40% of the clip on. */
export function spreadAt(index: number, frames: number, spacing: number): number {
  const span = Math.max(1, Math.round(frames * VIDEO_DEFAULTS.spreadPortion))
  return spacing * smoothstep(index / span)
}

/* ------------------------------------------------------------------ diving through the layers (pure) */

/**
 * Degrees from straight down that the diving camera looks: steep enough that each layer reads like the flat
 * diagram, tilted enough that shapes show their sides and the layers below are seen to lie deeper.
 */
export const DIVE_TILT = 22
/** Parts of the clip spent resting on the overview before the descent, and on the last layer after it. */
const DIVE_REST = { start: 0.06, end: 0.1 }
/** Vertical field of view of the stage's 3D lens in degrees, for the unlikely camera that does not say. */
const STAGE_LENS_FOV = 35

/** True when there is a stack to dive through: two or more visible layers with space between them. */
export function documentCanDive(doc: ArchDocument): boolean {
  return doc.settings.layerSpacing > 0 && doc.layers.filter((layer) => layer.visible).length >= 2
}

/** A place where the diving camera comes to rest: the point it looks at, and how far back from it the camera is. */
export interface DiveStop {
  target: [number, number, number]
  distance: number
}

/**
 * How the stage's lens sees: the tangent of half its vertical field of view, and the stage's width over its
 * height. A layer fades when its sheet outgrows the view, so where the camera must be depends on both.
 */
export interface DiveOptics {
  tanHalfFov: number
  aspect: number
}

/**
 * The point of the ground plan the dive sets out from: where the view is centred, kept inside the diagram, so
 * panning to a part of the diagram before exporting sends the camera down through that part.
 */
export function diveAxis(doc: ArchDocument, lookingAt: readonly number[]): { x: number; z: number } {
  const { min, max } = contentBounds(doc)
  const within = (value: number | undefined, low: number, high: number) =>
    typeof value === 'number' && Number.isFinite(value) ? clamp(value, low, high) : (low + high) / 2
  return { x: within(lookingAt[0], min.x, max.x), z: within(lookingAt[2], min.z, max.z) }
}

/**
 * The stops of a dive below its overview: one for each visible layer under the top one, from the top of the
 * stack to the bottom. (The top layer needs no stop of its own: the overview shows it whole, on top of the stack.)
 *
 * How far back. The stage fades a layer once its sheet has outgrown the view (`fadeDistances` in
 * scene/layerDive.ts, the rules the stage itself goes by). Each stop is as far back as the camera can be with
 * every layer above already a full ghost, which shows as much of its own layer as there is to see; and never so
 * near that the layer it has come to look at would start to fade itself.
 *
 * Where to look. Down the stack the camera follows shapes: on each layer the one nearest to the shape it looked
 * at on the layer above (`over` to begin with), so there is always something in the middle of a close frame.
 * Zones are regions rather than things to look at, and only count on a layer that has nothing else. That point
 * is then kept far enough inside the sheet that the frame is not half empty; a frame that takes in the whole
 * sheet is simply centred on it.
 */
export function diveStops(
  doc: ArchDocument,
  over: { x: number; z: number },
  optics: DiveOptics,
  tilt = DIVE_TILT,
): DiveStop[] {
  const layers = doc.layers.filter((layer) => layer.visible).reverse()
  const fades = fadeDistances(doc, optics)
  const slope = Math.cos(tilt * DEG2RAD)
  const shapes = visibleNodes(doc)
  let aim = { x: over.x, z: over.z }
  const stops: DiveStop[] = []
  layers.forEach((layer, index) => {
    const onLayer = shapes.filter((node) => node.layerId === layer.id)
    const things = onLayer.filter((node) => node.kind !== 'zone')
    let nearest: { x: number; z: number } | null = null
    let away = Infinity
    for (const node of things.length > 0 ? things : onLayer) {
      const distanceToAim = Math.hypot(node.position.x - aim.x, node.position.z - aim.z)
      if (distanceToAim < away) {
        away = distanceToAim
        nearest = node.position
      }
    }
    if (nearest) aim = { x: nearest.x, z: nearest.z }
    if (index === 0) return

    const height = layerElevation(doc, layer.id)
    let distance = Infinity
    for (const above of layers.slice(0, index)) {
      const fade = fades.get(above.id)
      // A layer above is nearer the camera by the gap between the two, measured along the line of sight.
      if (fade) distance = Math.min(distance, fade.end + (layerElevation(doc, above.id) - height) / slope)
    }
    distance = Math.max(distance, fades.get(layer.id)?.start ?? 0)
    if (!Number.isFinite(distance) || !(distance > 0)) return

    // Radius, on the layer, of the largest circle the frame holds: the middle of the picture stays that far
    // inside the sheet's edges, or on the sheet's middle when the frame is the larger of the two.
    const reach = distance * optics.tanHalfFov * Math.min(optics.aspect, 1 / slope)
    const inside = (value: number, low: number, high: number) =>
      high - low <= 2 * reach ? (low + high) / 2 : clamp(value, low + reach, high - reach)
    const sheet = layerSheet(doc, layer.id)
    stops.push({ target: [inside(aim.x, sheet.minX, sheet.maxX), height, inside(aim.z, sheet.minZ, sheet.maxZ)], distance })
  })
  return stops
}

/** How much of the frame, from its middle to its edge, the sheet may take up where a dive opens on one layer. */
const OPENING_REACH = 0.84

/**
 * Where a dive opens when the stage reveals lower layers only as the camera closes in: from up there the top
 * visible layer is all there is to see, so the clip opens on that layer rather than on the space the whole
 * stack takes up. The stop looks at the middle of the layer's sheet from just far enough back that the whole
 * sheet is in the frame, which is also too far for the layer to have started fading.
 * Null when no layer is visible.
 */
export function diveOverview(doc: ArchDocument, heading: number, optics: DiveOptics, tilt = DIVE_TILT): DiveStop | null {
  const top = [...doc.layers].reverse().find((layer) => layer.visible)
  if (!top) return null
  const sheet = layerSheet(doc, top.id)
  const centre = { x: (sheet.minX + sheet.maxX) / 2, z: (sheet.minZ + sheet.maxZ) / 2 }
  // The camera's axes at this heading and tilt (see `divePose`): it sits `back` from what it looks at.
  const sinTilt = Math.sin(tilt * DEG2RAD)
  const cosTilt = Math.cos(tilt * DEG2RAD)
  const sinHeading = Math.sin(heading * DEG2RAD)
  const cosHeading = Math.cos(heading * DEG2RAD)
  const back = { x: sinTilt * sinHeading, z: sinTilt * cosHeading }
  const right = { x: cosHeading, z: -sinHeading }
  const up = { x: -cosTilt * sinHeading, z: -cosTilt * cosHeading }
  // A corner is inside the frame when its offset across (or up) the picture is within the frame's half-size at
  // the corner's depth; each corner and each direction asks for a distance, and the furthest one satisfies all.
  let distance = fadeDistances(doc, optics).get(top.id)?.start ?? 0
  for (const x of [sheet.minX, sheet.maxX]) {
    for (const z of [sheet.minZ, sheet.maxZ]) {
      const dx = x - centre.x
      const dz = z - centre.z
      const nearer = dx * back.x + dz * back.z
      const across = Math.abs(dx * right.x + dz * right.z) / (OPENING_REACH * optics.tanHalfFov * optics.aspect)
      const upward = Math.abs(dx * up.x + dz * up.z) / (OPENING_REACH * optics.tanHalfFov)
      distance = Math.max(distance, across + nearer, upward + nearer)
    }
  }
  if (!Number.isFinite(distance) || !(distance > 0)) return null
  return { target: [centre.x, layerElevation(doc, top.id), centre.z], distance }
}

/**
 * Where the diving camera is at frame `index`. The clip rests on the first stop, travels from stop to stop
 * (easing in and out of each, so every layer gets a pause) and rests on the last one; the last frame is exactly
 * the last stop. Distance is blended geometrically, which makes closing in from far away feel even.
 */
export function diveAt(index: number, frames: number, stops: readonly DiveStop[]): DiveStop {
  const legs = stops.length - 1
  const at = (stop: DiveStop): DiveStop => ({ target: [stop.target[0], stop.target[1], stop.target[2]], distance: stop.distance })
  if (legs < 1 || frames <= 1) return at(stops[0])
  const progress = clamp(index / (frames - 1), 0, 1)
  const travelled = clamp((progress - DIVE_REST.start) / (1 - DIVE_REST.start - DIVE_REST.end), 0, 1)
  const leg = Math.min(legs - 1, Math.floor(travelled * legs))
  const t = smoothstep(travelled * legs - leg)
  const from = stops[leg]
  const to = stops[leg + 1]
  // Standing on a stop is exact, not the stop give or take what the logarithm rounds away.
  if (t <= 0) return at(from)
  if (t >= 1) return at(to)
  const mix = (a: number, b: number) => a + (b - a) * t
  return {
    target: [mix(from.target[0], to.target[0]), mix(from.target[1], to.target[1]), mix(from.target[2], to.target[2])],
    distance: Math.exp(mix(Math.log(from.distance), Math.log(to.distance))),
  }
}

/**
 * Compass heading of a pose in degrees: 0 with the camera south of its target looking north, positive as the
 * camera moves round toward the east. A camera looking straight down has none and reads as 0 (north up).
 */
export function poseHeading(pose: CameraPose): number {
  const dx = pose.position[0] - pose.target[0]
  const dy = pose.position[1] - pose.target[1]
  const dz = pose.position[2] - pose.target[2]
  const level = Math.hypot(dx, dz)
  if (!Number.isFinite(level) || level < 1e-6 * Math.max(1, Math.hypot(level, dy))) return 0
  return Math.atan2(dx, dz) / DEG2RAD
}

/** The camera for a stop of the dive: `distance` back from the target, on the given heading, looking steeply down. */
export function divePose(stop: DiveStop, heading: number, tilt = DIVE_TILT): CameraPose {
  const level = stop.distance * Math.sin(tilt * DEG2RAD)
  return {
    position: [
      stop.target[0] + level * Math.sin(heading * DEG2RAD),
      stop.target[1] + stop.distance * Math.cos(tilt * DEG2RAD),
      stop.target[2] + level * Math.cos(heading * DEG2RAD),
    ],
    target: [stop.target[0], stop.target[1], stop.target[2]],
    projection: 'perspective',
    zoom: 1,
  }
}

/**
 * How long GIF frame `index` is shown, in hundredths of a second. GIF cannot say "1/15 s", so the rounding error
 * is carried from frame to frame and the clip as a whole still lasts `frames / fps`.
 */
export function gifDelay(index: number, fps: number): number {
  return Math.max(2, Math.round(((index + 1) * 100) / fps) - Math.round((index * 100) / fps))
}

/* ------------------------------------------------------------------ GIF */

type GifPalette = number[][]

interface GifStream {
  writeFrame: (
    index: Uint8Array,
    width: number,
    height: number,
    options?: {
      palette?: GifPalette
      delay?: number
      repeat?: number
      transparent?: boolean
      transparentIndex?: number
      dispose?: number
    },
  ) => void
  finish: () => void
  bytes: () => Uint8Array<ArrayBuffer>
}

/** The parts of gifenc used here (the package ships no type declarations). */
export interface Gifenc {
  GIFEncoder: (options?: { initialCapacity?: number }) => GifStream
  quantize: (rgba: Uint8Array | Uint8ClampedArray, maxColors: number, options?: { format?: 'rgb565' }) => GifPalette
}

async function loadGifenc(): Promise<Gifenc> {
  // @ts-expect-error gifenc ships no type declarations; `Gifenc` above describes what is used.
  const loaded = (await import('gifenc')) as Partial<Gifenc> & { default?: Gifenc }
  // The CommonJS build (Node) puts everything on the default export.
  const api = typeof loaded.GIFEncoder === 'function' ? (loaded as Gifenc) : loaded.default
  if (!api) throw new Error('The GIF encoder could not be loaded.')
  return api
}

/** The last palette slot is kept free: it stands for "see-through" (or "same as the previous frame"). */
const GIF_CLEAR = 255
/**
 * A GIF pixel is either there or not. In a see-through GIF, a pixel this faint or fainter (alpha, 0..255) is
 * left out; anything more is drawn, mixed with the colour of the page the picture was inked for. Half-way would
 * be the obvious line, and would drop every layer sheet (a tint of a tenth) and every layer the camera has
 * passed, leaving packets with no connector under them.
 */
const GIF_CLEAR_ALPHA = 16

/** One channel of a see-through pixel as it looks on the page colour `matte`. */
function onMatte(value: number, alpha: number, matte: number): number {
  return alpha >= 255 ? value : Math.round((value * alpha + matte * (255 - alpha)) / 255)
}
const GIF_KEEP_FRAME = 1
const GIF_CLEAR_FRAME = 2

export interface GifWriter {
  /** Adds one frame of straight-alpha RGBA pixels (`width × height × 4` bytes), shown for `delay` hundredths of a second. */
  addFrame: (rgba: Uint8Array | Uint8ClampedArray, delay: number) => void
  finish: () => Uint8Array<ArrayBuffer>
}

/**
 * Writes an animated GIF with one palette for the whole clip, which keeps flat areas from shimmering between
 * frames. With an opaque background, pixels that did not change since the previous frame are written as
 * "keep", so a still camera with a few moving packets costs almost nothing per frame.
 */
export function createGifWriter(
  api: Gifenc,
  width: number,
  height: number,
  palette: GifPalette,
  options: { transparent?: boolean; matte?: readonly [number, number, number] } = {},
): GifWriter {
  const colors = palette.slice(0, GIF_CLEAR)
  if (colors.length === 0) colors.push([0, 0, 0])
  const table: GifPalette = Array.from({ length: 256 }, (_, i) => colors[i] ?? [0, 0, 0])
  const pixels = width * height
  // Nearest palette entry per 16-bit colour, filled in as colours turn up and kept for the whole clip.
  const nearest = new Int16Array(65536).fill(-1)
  const gif = api.GIFEncoder({ initialCapacity: Math.max(1 << 20, pixels) })
  const transparent = options.transparent === true
  // What a partly see-through pixel is mixed with. Without one it is written as if it were solid.
  const matte = transparent ? options.matte : undefined
  let previous: Uint8Array | null = null
  let first = true

  const closest = (r: number, g: number, b: number): number => {
    let best = 0
    let bestDistance = Infinity
    for (let i = 0; i < colors.length; i++) {
      const c = colors[i]
      const distance = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2
      if (distance < bestDistance) {
        bestDistance = distance
        best = i
      }
    }
    return best
  }

  return {
    addFrame(rgba, delay) {
      if (rgba.length < pixels * 4) throw new Error('The GIF frame is smaller than the picture.')
      const indexed = new Uint8Array(pixels)
      for (let i = 0, p = 0; i < pixels; i++, p += 4) {
        const alpha = rgba[p + 3]
        if (transparent && alpha < (matte ? GIF_CLEAR_ALPHA : 128)) {
          indexed[i] = GIF_CLEAR
          continue
        }
        const r = matte ? onMatte(rgba[p], alpha, matte[0]) : rgba[p]
        const g = matte ? onMatte(rgba[p + 1], alpha, matte[1]) : rgba[p + 1]
        const b = matte ? onMatte(rgba[p + 2], alpha, matte[2]) : rgba[p + 2]
        const key = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)
        let slot = nearest[key]
        if (slot < 0) slot = nearest[key] = closest(r, g, b)
        indexed[i] = slot
      }

      let frame = indexed
      const keep = !transparent && previous !== null
      if (keep && previous) {
        frame = new Uint8Array(pixels)
        for (let i = 0; i < pixels; i++) frame[i] = indexed[i] === previous[i] ? GIF_CLEAR : indexed[i]
      }
      gif.writeFrame(frame, width, height, {
        palette: first ? table : undefined,
        delay: delay * 10,
        repeat: 0,
        transparent: transparent || keep,
        transparentIndex: GIF_CLEAR,
        dispose: transparent ? GIF_CLEAR_FRAME : GIF_KEEP_FRAME,
      })
      previous = indexed
      first = false
    },
    finish() {
      gif.finish()
      return gif.bytes()
    },
  }
}

/* ------------------------------------------------------------------ encoders */

/** Where finished frames go. `add` must take its copy of the canvas before it returns. */
interface FrameSink {
  /** How many sample frames, spread over the clip, the sink wants to see before the first real one. */
  readonly samples: number
  learn: () => void
  add: (index: number) => Promise<void>
  finish: () => Promise<Blob>
  cancel: () => Promise<void>
}

/** A sink that keeps one frame of the clip, as a PNG picture, and encodes nothing: what `frameAt` asks for. */
export function createPictureSink(canvas: HTMLCanvasElement, wanted: number): FrameSink {
  let kept: Promise<Blob | null> | null = null
  return {
    samples: 0,
    learn: () => undefined,
    add: (index) => {
      // `toBlob` takes its copy of the canvas as it is called; the PNG is written after.
      if (index === wanted) kept = new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
      return Promise.resolve()
    },
    finish: async () => (await kept) ?? Promise.reject(new Error('The film ended before that second: there is no picture of it.')),
    cancel: () => Promise.resolve(),
  }
}

/** The codecs tried for each container, best first: H.264 for MP4 (it plays everywhere), VP9 then VP8 for WebM. */
const CODECS = { mp4: ['avc'], webm: ['vp9', 'vp8'] } as const

/** What to tell someone whose browser cannot make this kind of video at all. */
export function cannotRecordMessage(format: VideoFormat): string {
  const others = format === 'mp4' ? 'WebM or GIF' : format === 'webm' ? 'MP4 or GIF' : 'MP4 or WebM'
  return `This browser cannot encode ${FORMAT_NAME[format]}. Choose ${others} instead.`
}

/**
 * What to ask the browser to find out whether it encodes a container's codecs at all: H.264 in its high, main
 * and baseline profiles (browsers differ in which they offer), VP9 and VP8.
 */
const PROBE_CODECS = {
  mp4: ['avc1.640028', 'avc1.4d0028', 'avc1.42001f'],
  webm: ['vp09.00.10.08', 'vp8'],
} as const

/**
 * Whether this browser can produce the format at all (a GIF always can be). A quick question to the browser,
 * so the export dialog can say so up front without loading the encoder library; the export itself asks again
 * for the exact size and quality.
 */
export async function canRecord(format: VideoFormat): Promise<boolean> {
  if (format === 'gif') return true
  if (typeof VideoEncoder === 'undefined') return false
  for (const codec of PROBE_CODECS[format]) {
    try {
      const { supported } = await VideoEncoder.isConfigSupported({ codec, width: 1280, height: 720, bitrate: 4_000_000, framerate: 30 })
      if (supported) return true
    } catch {
      // Some browsers throw on a codec string they do not know instead of answering "no": try the next one.
    }
  }
  return false
}

export async function createVideoSink(canvas: HTMLCanvasElement, plan: VideoPlan, format: 'mp4' | 'webm'): Promise<FrameSink> {
  const name = FORMAT_NAME[format]
  if (typeof VideoEncoder === 'undefined') throw new Error(cannotRecordMessage(format))

  const { BufferTarget, canEncodeVideo, CanvasSource, Mp4OutputFormat, Output, Quality, WebMOutputFormat } =
    await import('mediabunny')
  const quality = new Quality(plan.quality)
  const transparent = plan.background === 'transparent'
  const frame = { width: plan.width, height: plan.height, frameRate: plan.fps, quality }
  const firstEncodable = async (options: Parameters<typeof canEncodeVideo>[1]) => {
    for (const candidate of CODECS[format]) {
      if (await canEncodeVideo(candidate, options)) return candidate
    }
    return null
  }
  const codec = await firstEncodable({ ...frame, alpha: transparent ? 'keep' : 'discard' })
  if (!codec) {
    if (transparent && (await firstEncodable(frame))) {
      throw new Error(`This browser cannot encode a transparent ${name}. Choose another background, or GIF instead.`)
    }
    throw new Error(
      (await firstEncodable({}))
        ? `This browser cannot encode ${name} at ${plan.width} × ${plan.height}. Choose a smaller size.`
        : cannotRecordMessage(format),
    )
  }

  const output = new Output({
    format: format === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  })
  const source = new CanvasSource(canvas, {
    codec,
    quality,
    keyFrameInterval: 2,
    alpha: transparent ? 'keep' : 'discard',
  })
  output.addVideoTrack(source, { frameRate: plan.fps, canBeTransparent: transparent })
  await output.start()

  return {
    samples: 0,
    learn: () => undefined,
    add: (index) => source.add(index / plan.fps, 1 / plan.fps),
    async finish() {
      await output.finalize()
      const buffer = output.target.buffer
      if (!buffer) throw new Error(`The ${name} file could not be written.`)
      return new Blob([buffer], { type: MIME[format] })
    },
    async cancel() {
      if (output.state === 'pending' || output.state === 'started') await output.cancel()
    },
  }
}

/** Camera positions sampled for the GIF palette when the camera moves. */
const GIF_PALETTE_SAMPLES = 8

export async function createGifSink(canvas: HTMLCanvasElement, plan: VideoPlan): Promise<FrameSink> {
  const api = await loadGifenc()
  const { width, height } = plan
  const reader = document.createElement('canvas')
  reader.width = width
  reader.height = height
  const context = reader.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('This browser cannot read pictures back from the stage. Choose MP4 or WebM instead.')
  // Each grab replaces the last one, including its transparent pixels.
  context.globalCompositeOperation = 'copy'
  const grab = (): Uint8ClampedArray => {
    context.drawImage(canvas, 0, 0, width, height)
    return context.getImageData(0, 0, width, height).data
  }

  const transparent = plan.background === 'transparent'
  // The page the see-through picture was inked for: the diagram's background while the capture runs (white for
  // a dark diagram, see `inkBackground`). Read when the first frame is in, which is when it is that colour.
  let matte: [number, number, number] | undefined
  const page = (): [number, number, number] => {
    if (!matte) {
      const { r, g, b } = parseHex(useDoc.getState().doc.settings.background)
      matte = [r, g, b]
    }
    return matte
  }

  // A still camera over a still stage shows every colour in its first frame. A camera that moves does not, and
  // neither does a run that plays: the work that turns up later has colours of its own.
  const sampleCount = plan.orbit === 0 && !plan.dive && !plan.playback ? 1 : GIF_PALETTE_SAMPLES
  // Every other pixel of every other row is plenty to find the colours, and keeps the sample set small.
  const perSample = Math.ceil(width / 2) * Math.ceil(height / 2)
  const sampled = new Uint8Array(perSample * sampleCount * 4)
  let sampledPixels = 0
  let writer: GifWriter | null = null

  const learn = () => {
    const rgba = grab()
    const on = transparent ? page() : null
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        const to = sampledPixels * 4
        if (to >= sampled.length) return
        const from = (y * width + x) * 4
        const alpha = rgba[from + 3]
        // The colours the clip will be written in: a see-through pixel has none, a faint one is seen on the page.
        if (on && alpha < GIF_CLEAR_ALPHA) continue
        sampled[to] = on ? onMatte(rgba[from], alpha, on[0]) : rgba[from]
        sampled[to + 1] = on ? onMatte(rgba[from + 1], alpha, on[1]) : rgba[from + 1]
        sampled[to + 2] = on ? onMatte(rgba[from + 2], alpha, on[2]) : rgba[from + 2]
        sampled[to + 3] = 255
        sampledPixels++
      }
    }
  }

  return {
    samples: sampleCount,
    learn,
    add(index) {
      if (!writer) {
        if (sampledPixels === 0) learn()
        // gifenc reads the whole underlying buffer, so hand it a copy that ends where the samples end.
        const palette = api.quantize(sampled.slice(0, sampledPixels * 4), GIF_CLEAR, { format: 'rgb565' })
        writer = createGifWriter(api, width, height, palette, transparent ? { transparent, matte: page() } : {})
      }
      writer.addFrame(grab(), gifDelay(index, plan.fps))
      return Promise.resolve()
    },
    finish() {
      if (!writer) return Promise.reject(new Error('The GIF has no frames.'))
      const bytes = writer.finish()
      return Promise.resolve(new Blob([bytes], { type: MIME.gif }))
    },
    cancel: () => Promise.resolve(),
  }
}

/* ------------------------------------------------------------------ recording */

/** Lets the browser paint, React commit and the Cancel button work between frames. Not throttled in a hidden tab. */
export function breathe(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => {
      channel.port1.close()
      resolve()
    }
    channel.port2.postMessage(null)
  })
}

/**
 * Whether a clip films what plays alone (../sim/playsAlone.ts): asked in AI factory where a press of Play makes no
 * run, of a clip in which the run would move and which tells no story. Such a clip makes no run either: the
 * flows of the drawing and its loops play in it, as they do at that press. (Exported for its tests.)
 */
export function filmsAlone(options: RecordVideoOptions): boolean {
  if (basicIsAway() && options.run !== false && options.motion?.playback !== 'still' && options.motion?.playback !== 'story') return wouldPlayAlone()
  return false
}

/**
 * Plays what plays alone for a clip that films it, and adds the way back to `restore`: where nothing played
 * before the clip, afterwards the dots are gone and the run that Basic keeps is as it was. The flows are a wave,
 * which the clip shows from its start: none of it is played ahead, and a wave that is on its way already starts
 * over. Dots that play on and on (a band of a Sankey) are on their way in the first frame, and where they play
 * already they play on. What plays alone already goes on after the clip, a wave to its own end.
 */
function directAlone(restore: Array<() => void>): void {
  const before = useLoopsAlone.getState()
  if (before.flows && !waveUnderWay()) return
  if (before.flows) endPlayingAlone()
  if (playAlone() !== null) return
  if (!before.playing) restore.push(() => void endPlayingAlone())
  if (useLoopsAlone.getState().flows && !waveUnderWay()) prerollFlow(FLOW_PREROLL)
}

/**
 * Whether the clip films a wave, asked once its flow is directed. The wave is the clip's from then on: the flow
 * is told so, which a script that asks to pause is answered by, and the way back is added to `restore`.
 * (Exported for its tests.)
 */
export function takesWave(run: boolean, restore: Array<() => void>): boolean {
  if (!run || !waveUnderWay()) return false
  restore.push(waveFilmedByClip())
  return true
}

/**
 * Sends the wave of a clip again from its start once it has ended, by itself or at its bound: the clip shows
 * dots for as long as it lasts. Only while the wave is the clip's to send (`clipSendsWave`): in Basic the dots
 * are of its own run, which a clip that began in AI factory leaves as it is; a run on the stage has the stage;
 * and where no shape sends any more nothing is started in the place of the wave. Asked before each frame of a
 * clip that films a wave. (Exported for its tests.)
 */
export function waveAgain(): void {
  if (!useLoopsAlone.getState().flows && clipSendsWave()) playAlone()
}

/**
 * True where a clip that films a wave ends before the frame `index`: a person has ended what it films, and the
 * clip keeps the frames it has, of which there is one at the least. (Exported for its tests.)
 */
export function endsShort(filmsWave: boolean, index: number): boolean {
  return filmsWave && index > 0 && !clipFilmsWave()
}

/**
 * Starts (or freezes) the data-flow simulation for the clip, adding the way back to `restore` first: afterwards
 * a run that was playing plays on, one that was paused is paused at the same instant, one that was stopped is
 * stopped. (Exported for its tests.)
 *
 * In the AI factory interface the data flow stands down (core, 1.5): nothing of it is started, stepped or
 * stopped for a clip, and the run Basic keeps stays as it is. Only a clip that films what plays alone
 * (`filmsAlone`) plays that there.
 */
export function directFlow(run: boolean, restore: Array<() => void>): void {
  if (basicIsAway()) {
    if (run) directAlone(restore)
    return
  }
  const sim = useSim.getState()
  if (run === sim.playing) return
  if (!run) {
    restore.push(() => useSim.getState().play())
    sim.pause()
    return
  }
  // A paused run carries on from where it stands; a stopped one starts over and is cleared again afterwards.
  // (The engine's own counters, not the store's snapshot of them, which is only refreshed a few times a second.)
  const { time, inFlight } = flowEngine.stats
  const fresh = time === 0 && inFlight === 0
  // The clip plays a paused run on; afterwards the run is back at the instant it was paused at, every packet
  // where it was and the counts as they were, so a second clip from the same pause is the same clip.
  const paused = fresh ? null : snapshotFlow()
  restore.push(() => {
    if (!paused) {
      useSim.getState().stop()
      return
    }
    useSim.getState().pause()
    // Packets, dwells, counts, pulses, the clock and the place in the random sequence; the readout follows.
    restoreFlow(paused)
  })
  sim.play()
  // Play declines (and says why) when nothing in the diagram sends data; the clip is then recorded without flow.
  if (fresh && useSim.getState().playing) prerollFlow(FLOW_PREROLL)
}

/* ------------------------------------------------------------------ the playback (AI factory) */

/** Longest a clip waits for a run that is still being worked out: a long one takes a few seconds. */
const RUN_PATIENCE = 20_000

/** The playback as a clip found it, held still until the clip gives it back. */
export interface HeldPlayback {
  /** Where the playhead stood, in scenario seconds. */
  time: number
  /** The diagram that was on the stage, as a run names it (`stageScope`). */
  scope: string
  /**
   * Puts the playback back exactly as it was found: playing or not, its motion, its speed, its playhead. May be
   * called again: a clip gives the playback back before the capture ends (so the first frame the stage draws
   * for itself is of the playback as it was) and once more when everything else has been put back.
   */
  release: () => void
}

/**
 * Takes hold of the playback for a clip: remembers how it stands (`snapshotPlayback`) and pauses it, so that
 * nothing of it moves while the clip gets ready. (Exported for its tests.)
 */
export function holdPlayback(): HeldPlayback {
  const found = snapshotPlayback()
  const time = playhead().time
  const scope = stageScope()
  if (useRun.getState().playing) useRun.getState().pause()
  return { time, scope, release: () => restorePlayback(found) }
}

/** Resolves once the run on the stage is worked out to its end, or there is none to wait for. (Exported for the story's capture.) */
export function whenRunIsReady(signal: AbortSignal | undefined, patience = RUN_PATIENCE): Promise<void> {
  const settled = (): boolean => useRun.getState().status !== 'working'
  if (settled()) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const finish = (error?: unknown) => {
      clearTimeout(timer)
      stop()
      signal?.removeEventListener('abort', onAbort)
      if (error === undefined) resolve()
      else reject(error)
    }
    const onAbort = () => finish(new DOMException('The export was cancelled.', 'AbortError'))
    const timer = setTimeout(() => finish(new Error('The run is still being worked out. Try again in a moment.')), Math.max(0, patience))
    const stop = useRun.subscribe(() => {
      if (settled()) finish()
    })
    signal?.addEventListener('abort', onAbort)
  })
}

/**
 * What there is to record of the scenario in hand: makes sure a run of it is on the stage and worked out to its
 * end (as Play would), and reads its length and its steps. Null when no run can be made of it.
 */
async function playbackFacts(held: HeldPlayback, signal: AbortSignal | undefined, story = false): Promise<PlaybackFacts | null> {
  const before = useRun.getState()
  // No run yet, or one the factory has changed under: worked out now, not a quarter of a second from now.
  if (before.status === 'none' || before.status === 'old') before.rerun()
  await whenRunIsReady(signal)
  const state = useRun.getState()
  if (!state.run || state.status !== 'ready') return null
  const facts = playbackOnStage(held.time)
  // A story stands at its title here (`stageFor`): the words on the stage are the title's, and say how long it is held.
  if (facts && story && state.motion === 'beats' && state.beat < 0) facts.title = state.caption?.text ?? ''
  return facts
}

/**
 * What the run on the stage has to record, read as it stands; null with no run. `time`: where the playhead is
 * taken to stand (a clip holds the playback before it asks). Also what the export dialog says its length from.
 */
export function playbackOnStage(time = playhead().time): PlaybackFacts | null {
  const state = useRun.getState()
  return state.run ? playbackFactsOf(state.run, state.motion, runBeats(), state.alone ? '' : stageScope(), time) : null
}

/**
 * What a run has to record: `beats` are its steps as the playback counts them (`runBeats`), `scope` the diagram
 * on the stage as the run names it, `time` where the playhead stands. Pure.
 */
export function playbackFactsOf(
  run: { ended: number },
  motion: 'beats' | 'time',
  beats: ReadonlyArray<{ say: string; scope: string }>,
  scope: string,
  time: number,
): PlaybackFacts {
  return {
    motion,
    beats: beats.length,
    captions: beats.map((beat) => beat.say),
    ended: run.ended,
    time,
    travels: beats.some((beat) => beat.scope !== scope),
  }
}

/**
 * The words of each step, in a clip that goes step by step from a view that does not put them on the stage
 * itself. The Story view dresses the stage for every step, captions and all, and is left to it; anywhere else a
 * step's caption is shown for as long as no view has words of its own there. Returns what takes them off again.
 */
function captionSteps(): () => void {
  if (useUI.getState().factoryView === 'story') return () => undefined
  const before = useRun.getState().caption
  let mine: RunState['caption'] = null
  const say = (): void => {
    const state = useRun.getState()
    // Words a view has put there are the view's to keep.
    if (state.caption !== null && state.caption !== mine && state.caption !== before) return
    const text = state.motion === 'beats' ? (runBeats()[state.beat]?.say.trim() ?? '') : ''
    mine = text === '' ? null : { text }
    state.setCaption(mine)
  }
  let beat = useRun.getState().beat
  const stop = useRun.subscribe(() => {
    // Read afresh: a view that dresses the stage on the same change has already done so by now.
    const now = useRun.getState().beat
    if (now === beat) return
    beat = now
    say()
  })
  say()
  return () => {
    stop()
    const state = useRun.getState()
    if (state.caption === mine && mine !== before) state.setCaption(before)
  }
}

/**
 * The words of a step on the stage while a GIF learns its colours, for a clip that will tell the steps itself
 * (`captionSteps`): the caption's plate and its ink are colours of the clip too, and none of the moments the
 * colours are learnt from has a caption otherwise. The longest words, so the plate is as large as it gets.
 * Returns what takes them off again. (Exported for its tests.)
 */
export function captionSample(told: PlaybackPlan): () => void {
  const nothing = (): void => undefined
  if (told.kind !== 'steps' || useUI.getState().factoryView === 'story') return nothing
  const before = useRun.getState().caption
  // Words a view has on the stage already are sampled as they are.
  if (before !== null) return nothing
  let text = ''
  for (const beat of runBeats()) {
    const say = beat.say.trim()
    if (say.length > text.length) text = say
  }
  if (text === '') return nothing
  const mine = { text }
  useRun.getState().setCaption(mine)
  return () => {
    if (useRun.getState().caption === mine) useRun.getState().setCaption(before)
  }
}

/**
 * Sets the playback going for a clip: step by step from before the first step, or in time from the start of
 * the run (or from where the playhead stood). From here on every frame the scene is stepped by moves it on by
 * exactly that much, and it stops by itself at the end. Returns what stops telling the steps' captions; the
 * playback itself is put back by `HeldPlayback.release`. (Exported for its tests.)
 */
export function directPlayback(plan: PlaybackPlan): () => void {
  const run = useRun.getState()
  if (run.playing) run.pause()
  run.setSpeed(plan.speed)
  if (plan.kind === 'time') {
    run.setMotion('time')
    if (plan.fromPlayhead) run.seek(plan.from)
    else run.restart()
    useRun.getState().play()
    return () => undefined
  }
  // Back to the start while the playhead still moves in time, so that changing to steps finds the first step
  // and not the one the playhead happened to stand in (which may be inside another shape).
  run.restart()
  run.setMotion('beats')
  // Before the first step: Play leaves for it at once and rests after each, the last one included.
  useRun.getState().restart()
  const stop = captionSteps()
  useRun.getState().play()
  return stop
}

/**
 * Makes a story ready to be recorded: at its title, or, for a clip that starts past stop 1, at rest on the stop
 * before; at speed 1, in steps, with the camera held on the step (6.7). Nothing plays yet: the clip holds the
 * title for as long as it takes to read and sets the story going itself. The words of each step are the Story
 * view's, which dresses the stage for every step. The playback is put back by `HeldPlayback.release`.
 * (Exported for its tests.)
 */
export function directStory(plan: PlaybackPlan): void {
  const run = useRun.getState()
  if (run.playing) run.pause()
  run.setSpeed(1)
  run.setMotion('beats')
  const first = plan.story?.first ?? 1
  if (first > 1) useRun.getState().seekBeat(first - 2)
  else useRun.getState().restart()
  useRun.getState().holdCamera(true)
}

/** The telling of a story in a clip, frame by frame. */
export interface StoryTelling {
  /** Before frame `index` is drawn: the story is set going once its title has been held for as long as it takes to read. */
  frame: (index: number) => void
  /** True once the story was set going. */
  began: () => boolean
  /**
   * After a frame was drawn: true when the rest on the last stop to record has ended and the story has left for
   * the stop after it. That frame is not in the clip. (A story recorded to its end stops by itself instead.)
   */
  told: () => boolean
}

/**
 * Makes a story ready (`directStory`) and answers how a clip of `fps` frames a second tells it: the title is held
 * for `plan.story.title` seconds, then the story plays, and the clip ends when the rest on stop
 * `plan.story.last` has. (Exported for its tests.)
 */
export function tellStory(plan: PlaybackPlan, fps: number): StoryTelling {
  directStory(plan)
  const titleFrames = plan.story ? Math.round(plan.story.title * fps) : 0
  const lastBeat = plan.story ? plan.story.last - 1 : Number.POSITIVE_INFINITY
  let began = false
  return {
    frame: (index) => {
      if (began || index < titleFrames) return
      useRun.getState().play()
      began = useRun.getState().playing
    },
    began: () => began,
    told: () => useRun.getState().beat > lastBeat,
  }
}

/* ------------------------------------------------------------------ a story that goes inside a shape */

/** Longest a clip waits for the names of a diagram it has just cut to, in milliseconds. */
const ARRIVAL_PATIENCE = 600
/** Longest a clip waits for the stage to reach the diagram a step is told in: several times what the way in and out takes. */
const TRAVEL_PATIENCE = 8000
/** Longest it waits for a stage that has not set out, in milliseconds: a way that is closed is not waited for. */
const TRAVEL_STALL = 1200
/** Milliseconds between two looks at a stage that is on its way, and between the frames it is given meanwhile. */
const TRAVEL_TICK = 16

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * The diagram the step in hand is told in, as a run names it (`Beat.scope`); null when the playback is not on a
 * step, or the run is of the open diagram alone, which has no other diagram to go to (I7).
 */
function storyScope(): string | null {
  const state = useRun.getState()
  if (!state.run || state.alone || state.motion !== 'beats') return null
  const { cursor } = playhead()
  return cursor.at === 'beat' ? cursor.beat.scope : null
}

/**
 * True while a story is on its way into a shape or out of one (core, I5): the step in hand is told in another
 * diagram than the one on the stage, or a diagram is still opening or closing. The playback waits for the stage
 * meanwhile (the step does not move), and so does a clip. (Exported for its tests.)
 */
export function storyTravels(): boolean {
  if (diagramIsMoving()) return true
  const scope = storyScope()
  return scope !== null && scope !== stageScope()
}

/**
 * Waits for a story that is on its way into a shape or out of one. Resolves true once the stage shows the
 * diagram of the step in hand and has come to rest, false when the stage never set out (the way is closed: the
 * shape has lost its diagram, say), which the playback does not wait for either. Rejects when the stage does
 * not settle at all, or `signal` aborts. (Exported for its tests.)
 *
 * `frame(seconds)` gives the stage a frame of its own. A capture has stopped the frame loop, and the way out of
 * a shape ends with the camera going back to where it was, which only frames move: without them the stage
 * would never arrive. They go by at the pace of the clock on the wall, as on the stage, and only while a
 * diagram is opening or closing, when the playback holds the step still; so nothing of the story passes in them.
 */
export async function whenStoryArrives(frame: ((seconds: number) => void) | null, signal?: AbortSignal, patience = TRAVEL_PATIENCE): Promise<boolean> {
  const began = performance.now()
  let last = began
  let quiet = began
  while (storyTravels()) {
    throwIfAborted(signal)
    const now = performance.now()
    if (now - began > patience) throw new Error('The diagram is still opening or closing. Try again in a moment.')
    const moving = diagramIsMoving()
    if (moving) quiet = now
    else if (now - quiet > TRAVEL_STALL) return false
    frame?.(moving ? Math.min(MAX_SCENE_STEP, (now - last) / 1000) : 0)
    last = now
    await pause(TRAVEL_TICK)
  }
  return true
}

/**
 * For a clip whose story changes diagram: what to call once a frame has been drawn. When the step in hand is
 * told in another diagram than the one on the stage, it waits for the stage to get there (`whenStoryArrives`)
 * and for the names of that diagram to be laid out, and resolves true: the frame is to be drawn again, of the
 * diagram the stage has come to. No frame of the way is added to the clip, which cuts from one diagram to the
 * other between two steps. Resolves false, at once, when the stage is where the story is.
 */
function storyJourney(session: { render: (delta?: number) => void }, signal: AbortSignal | undefined): () => Promise<boolean> {
  /** The step whose diagram the stage could not get to, and where it stood: not waited for a second time. */
  let closed = ''
  return async () => {
    if (!storyTravels()) return false
    const leg = `${useRun.getState().beat}:${storyScope() ?? ''}:${stageScope()}`
    if (leg === closed) return false
    if (!(await whenStoryArrives((seconds) => session.render(seconds), signal))) {
      closed = leg
      return true
    }
    closed = ''
    const deadline = performance.now() + ARRIVAL_PATIENCE
    // Drawn without a moment going by: the shapes of the new diagram take their places and send their names off.
    session.render(0)
    while (bridge.root && textBeingLaidOut(bridge.root.scene) && performance.now() < deadline) {
      await pause(30)
      throwIfAborted(signal)
      session.render(0)
    }
    return true
  }
}

/**
 * For a clip that goes step by step: what to call once a frame has been drawn. A step that begins in a frame
 * changes the stage in the middle of it: the parts it brings in or takes off (6.6: `useUI.shownNodeIds`), its
 * plates, its words. The scene has them only once React has committed them, which is after the frame was drawn:
 * the clip showed the first frame of a step with the parts of the step before. When the step or the shown set
 * changed in this frame, this commits the change and draws the frame again without a moment going by, waits for
 * the names of the shapes that came to be laid out, and resolves true: the frame is to be drawn once more
 * before it is kept. So a part is in the clip from the first frame of its step. Resolves false, at once, when
 * nothing of the kind changed. (Exported for its tests.)
 */
export function stepArrivals(session: { render: (delta?: number) => void }, signal?: AbortSignal): () => Promise<boolean> {
  let beat = useRun.getState().beat
  let shown = useUI.getState().shownNodeIds
  return async () => {
    const now = useRun.getState().beat
    const set = useUI.getState().shownNodeIds
    if (now === beat && set === shown) return false
    beat = now
    shown = set
    flushSync(() => undefined)
    // And whatever React leaves for its next turn.
    await breathe()
    throwIfAborted(signal)
    session.render(0)
    const deadline = performance.now() + ARRIVAL_PATIENCE
    while (bridge.root && textBeingLaidOut(bridge.root.scene) && performance.now() < deadline) {
      await pause(30)
      throwIfAborted(signal)
      session.render(0)
    }
    return true
  }
}

/** True when two camera poses are the same place, as near as a person could tell. (Exported for the story's capture.) */
export function samePose(a: CameraPose, b: CameraPose): boolean {
  const near = (x: number, y: number) => Math.abs(x - y) <= 1e-3 * Math.max(1, Math.abs(x), Math.abs(y))
  return (
    a.projection === b.projection &&
    near(a.zoom, b.zoom) &&
    a.position.every((value, axis) => near(value, b.position[axis])) &&
    a.target.every((value, axis) => near(value, b.target[axis]))
  )
}

/**
 * Brings the stage back to the diagram it showed, and the camera to where it stood, before a clip whose story
 * went inside a shape (or came out of one). Called when the capture has ended and the playback is back as it
 * was found: a playback that stood on a step of another diagram goes there by itself, which is waited for
 * first. A story that ended where it began costs nothing. (Exported for its tests.)
 */
export async function returnToDiagram(scope: string, pose: CameraPose | null): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    await whenStoryArrives(null).catch(() => false)
    const here = stageScope()
    if (here === scope) break
    const want = scope === '' ? [] : scope.split('/')
    const have = here === '' ? [] : here.split('/')
    let shared = 0
    while (shared < want.length && shared < have.length && want[shared] === have[shared]) shared++
    // Declined while another move has the stage: looked at again when that one is over.
    if (shared < have.length && !(await closeTo(shared))) continue
    let opened = true
    for (const nodeId of want.slice(shared)) {
      opened = await openDiagramOf(nodeId, { create: false })
      if (!opened) break
    }
    if (opened) break
  }
  await whenDiagramIsSteady().catch(() => undefined)
  // The way in and out frames each diagram afresh; the view the person had of the one they were in is theirs.
  const camera = bridge.camera
  if (pose && camera && stageScope() === scope && !samePose(camera.getPose(), pose)) {
    await camera.setPose(pose, { animate: false }).catch(() => undefined)
  }
}

/**
 * Prepares to animate the layer spacing. The document is borrowed for it (`borrowDocument`): it comes out, with
 * its undo history and its "unsaved changes" mark, exactly as it went in.
 */
function directSpread(frames: number): { apply: (index: number) => void; restore: () => void } | null {
  const { doc } = useDoc.getState()
  const spacing = doc.settings.layerSpacing
  if (!(spacing > 0) || doc.layers.filter((layer) => layer.visible).length < 2) return null

  const loan = borrowDocument((draft) => {
    draft.settings.layerSpacing = spacing
  })
  return {
    // Committed to the scene before the next frame is drawn, not whenever React gets round to it.
    apply: (index) =>
      loan.change((draft) => {
        draft.settings.layerSpacing = spreadAt(index, frames, spacing)
      }),
    restore: loan.giveBack,
  }
}

/**
 * For a clip that unfolds the stack: remembers how the stage has its layers (call it before the stack is
 * folded) and returns what to call for every frame, once that frame's spacing is set.
 *
 * Folding the stack lets go of what the user's zooming had asked of the layers: a flat stack has no layer to
 * look past and none to reveal, so every layer in it is solid, and on the stage only more zooming would ask
 * again. The clip asks for it itself. As soon as there is space between the layers, what the fade was set to
 * is put back, with the layers left as solid as they are at that moment: from there they ease, at the stage's
 * own pace, to how the user had them. So the clip ends on the stage as it is, as a still or a turntable shows
 * it: ghosts above the layer in view, lower layers not revealed yet.
 */
export function directFade(): () => void {
  let found: ReturnType<typeof snapshotDive> | null = snapshotDive()
  return () => {
    if (!found || !(useDoc.getState().doc.settings.layerSpacing > 0)) return
    const live = snapshotDive()
    restoreDive({ ...found, fade: live.fade, shown: live.shown, ghosts: live.ghosts, waiting: live.waiting })
    found = null
  }
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('The export was cancelled.', 'AbortError')
}

/* ------------------------------------------------------------------ a movie's film (AI factory) */

/**
 * Puts in hand what a movie's film is of, whatever was there: the movie's scenario (for this capture only: the
 * browser goes on remembering the one the person chose) and the movie's view mode. Resolves to what gives the
 * person's own back, with their playhead and their camera where they stood; it is called when everything else
 * of the clip is back. A film of the scenario and the mode that are in hand already changes neither.
 *
 * The capture has the stage (`ui.exporting`) for as long as either is another's, not only once the story's view
 * is open: whoever directs the camera stands down for it, so a playhead that changes with the scenario is no step
 * the person went to (the Movie view's driver would take the camera to its path), and the view given back is theirs.
 */
async function stageMovie(film: Film, signal: AbortSignal | undefined): Promise<() => Promise<void>> {
  const ui = useUI.getState()
  const found = { scenarioId: ui.scenarioId, viewMode: ui.viewMode, pose: bridge.camera?.getPose() ?? null, playback: snapshotPlayback(), exporting: ui.exporting }
  const otherScenario = openScenario().id !== film.scenario
  const otherMode = found.viewMode !== film.mode
  const other = otherScenario || otherMode
  /** The run of the scenario that has just come in hand, worked out to its end as Play would. */
  const worked = async (wait?: AbortSignal): Promise<void> => {
    const run = useRun.getState()
    if (run.status === 'none' || run.status === 'old') run.rerun()
    await whenRunIsReady(wait)
  }
  const back = async (): Promise<void> => {
    if (otherMode) {
      useUI.getState().setViewMode(found.viewMode)
      await whenDiagramIsSteady().catch(() => undefined)
    }
    if (otherScenario) {
      pickScenario(found.scenarioId, { remember: false })
      await worked().catch(() => undefined)
      restorePlayback(found.playback)
    }
    if (!other) return
    // The stage is its own again, and then the camera is where the person had it, whatever framed it since.
    if (!found.exporting) useUI.getState().setExporting(false)
    await whenDiagramIsSteady().catch(() => undefined)
    const camera = bridge.camera
    if (found.pose && camera && !samePose(camera.getPose(), found.pose)) await camera.setPose(found.pose, { animate: false }).catch(() => undefined)
  }
  if (other) ui.setExporting(true)
  try {
    if (otherScenario) {
      pickScenario(film.scenario, { remember: false })
      await worked(signal)
    }
    if (otherMode) {
      ui.setViewMode(film.mode)
      await whenDiagramIsSteady(signal)
    }
  } catch (error) {
    await back()
    throw error
  }
  return back
}

/**
 * The story's view open for a clip, with the film the clip tells said to its stage: a movie that leaves its
 * captions out is told without them, in its file as in Play (`filmShowsCaptions`). The film is said once the view
 * is open and taken off before the view is given back: the Movie view takes its own film off the stage as it
 * closes for the capture, and whatever was said before that would go with it. Resolves to what puts both back.
 * (Exported for its tests.)
 */
export async function storyOpenFor(film: Pick<Film, 'movie'> | null, open: () => Promise<() => Promise<void>>): Promise<() => Promise<void>> {
  const back = await open()
  const offStage = film ? showFilmOf(() => film.movie) : null
  return async () => {
    offStage?.()
    await back()
  }
}

/** A movie's film as the recorder tells it: the movie, its time line, and the story's plan made as long as the film. */
export interface FilmTold {
  movie: Film['movie']
  times: FilmTimes
  told: PlaybackPlan
}

/**
 * The time line of a movie's film from the stops of the story on the stage (`filmTimes`), and the story's plan
 * made as long as the film is: its opening and its ending are counted, and the title is held inside the opening
 * and no longer. A film that cannot be made in this format is refused in the sentence that the export dialog
 * and the server say of it (`filmRefusal`), before the stage is touched. `beats`: the story's stops as the playback counts them, with the
 * words the stage shows at each (`stopsOnStage`); `title`: the words on the stage before the first of them.
 * (Exported for its tests.)
 */
export function filmOnStage(film: Film, story: PlaybackPlan | null, beats: Parameters<typeof filmTimes>[0], title: string, format: VideoFormat): FilmTold {
  if (!story?.story) throw new Error(nothingToFilm(film))
  const times = filmTimes(beats, film.movie, title)
  const refused = filmRefusal(film, times, format)
  if (refused !== null) throw new Error(refused)
  return { movie: film.movie, times, told: { ...story, seconds: times.seconds, cut: false, story: { ...story.story, title: times.before } } }
}

/**
 * Where a film's frame lies in a capture, for `poseOnStage`. A capture keeps the whole of the stage's picture
 * inside the clip's frame (`containScale`), so the frame is not a part of the stage but the smallest rectangle
 * of the clip's shape around it, counted in the stage's own pixels: a pose of the film placed for that frame
 * fills the clip with the film's picture, whatever the shape of the window. (Exported for its tests.)
 */
export function captureFraming(shape: MovieShape | undefined, stage: PixelSize, clip: PixelSize): FilmFraming {
  const squeeze = containScale(stage.width / stage.height, clip.width / clip.height)
  const around = { width: stage.width / squeeze.x, height: stage.height / squeeze.y }
  const { picture, frame } = filmFraming(shape, around)
  return { picture, place: stage, frame: { ...frame, x: frame.x - (around.width - stage.width) / 2, y: frame.y - (around.height - stage.height) / 2 } }
}

/** Where the playhead stands, as a movie's time line is asked of it. */
export interface FilmHead {
  /** The step in hand, counted from 0; -1 before the first. */
  beat: number
  /** How much of that step's glide is done, 0 to 1. */
  progress: number
  /** Seconds the playback has rested on that step since its glide ended (`playheadRested`). */
  rested: number
  /** Whether the playback is playing: on a step whose glide is done it then rests. */
  playing: boolean
}

function filmHead(): FilmHead {
  const { cursor } = playhead()
  const { playing } = useRun.getState()
  const rested = playheadRested()
  return cursor.at === 'beat' ? { beat: cursor.beat.index, progress: cursor.progress, rested, playing } : { beat: -1, progress: 0, rested, playing }
}

/** A movie's camera in a clip, frame by frame. */
export interface PathCamera {
  /**
   * Before a frame is drawn: where the camera is for it, from the playhead as the telling has it; null once the
   * film is over: its last second is past, or the telling has stopped where no second will pass again.
   */
  frame: (head: FilmHead) => CameraPose | null
}

/**
 * The camera of a movie's film: before every frame, `cameraAt(path, filmSecond(times, <the playhead>))`, placed
 * for the capture's frame (`poseOnStage`). No second and no pose is reckoned here: the step, its glide and its
 * rest are the playback's own, and `stood` is the frames of the clip drawn since the step or its glide last
 * moved, or since the playback stopped, over the rate: the time line reads it only where nothing else moves the
 * film (the opening, the ending). While the playback plays a step nothing has stood: a rest that outlasts its
 * plan holds the film's second, and the ending is counted from the frame the playback stops in, as Play on the
 * Movie view counts it. The playback ends a rest up to a frame short of its planned length (the
 * frame in which the rest ends adds nothing to it), so once it has stopped on a step whose glide is done that
 * step's rest is over as the time line has it (`ends - arrives`). (Exported for its tests.)
 */
export function followPath(times: FilmTimes, path: PathPlan, framed: FilmFraming, fps: number): PathCamera {
  let last: FilmHead | null = null
  let stood = 0
  let before: number | null = null
  return {
    frame(head) {
      const moved = last === null || head.beat !== last.beat || head.progress !== last.progress
      // The playback stopped in the frame before this one: it has not stood for a frame yet. Nor has it while it
      // plays a step: a rest that lasts longer than planned takes nothing from the ending.
      if (moved || (last?.playing === true && !head.playing) || (head.playing && head.beat >= 0)) stood = 0
      else stood += 1
      last = head
      const beat = times.beats.find((one) => one.index === head.beat)
      const over = !head.playing && beat !== undefined && head.progress >= 1
      const second = filmSecond(times, { beat: head.beat, progress: head.progress, rested: over ? beat.ends - beat.arrives : head.rested, stood: stood / fps })
      const ended = second >= times.seconds - 1e-9 || (!head.playing && beat !== undefined && stood > 0 && second === before)
      before = second
      return ended ? null : poseOnStage(cameraAt(path, second), framed)
    },
  }
}

/**
 * What is in the picture as the clip begins, and how a turn is framed (`frameTurn`): the axis the camera goes
 * round, and the zoom that keeps the diagram in the frame at every heading. A clip that does not turn only
 * learns where its picture's middle is (a dive sets out from there).
 */
function frameClip(plan: VideoPlan): TurnFraming {
  const root = bridge.root
  if (!root || !(root.size.width > 0) || !(root.size.height > 0)) return { pivot: null, zoom: 1 }
  root.camera.updateMatrixWorld()
  const squeeze = containScale(root.size.width / root.size.height, plan.width / plan.height)
  const points = stagePoints({ camera: root.camera, stage: root.size, turning: plan.orbit !== 0 ? squeeze : undefined })
  return frameTurn(points, root.camera, squeeze, turnHeadings(plan.orbit))
}

/**
 * Records the stage to a video or an animated GIF. Reports progress as a fraction and a short sentence, stops
 * with an `AbortError` when `signal` aborts, and always leaves the stage, the camera, the simulation, the
 * playback and the document as it found them.
 */
export function recordVideo(options: RecordVideoOptions, onProgress?: VideoProgress, signal?: AbortSignal): Promise<Blob> {
  return withCaptureLock(async () => {
    throwIfAborted(signal)
    // Planned only once the stage has settled: a diagram that is still opening is not the one the clip will show.
    await whenDiagramIsSteady(signal)
    const root = bridge.root
    const camera = bridge.camera
    if (!root || !camera) throw new Error(NOT_READY)
    onProgress?.(0, 'Getting ready')

    // AI factory: the playback is held as it was found from here on, and given back when the clip is done.
    const factory = useUI.getState().appMode === 'factory'
    // A story is told by the Story view, whichever view is open: put on the stage first, and everything put
    // back as it was found when the clip is done (or could not be made).
    // A movie's film (`motion.path`): the movie's own story, of its own scenario and in its own view mode,
    // whatever is on the stage. A movie that cannot be filmed says why before the stage is touched.
    const film = factory && options.run !== false && options.motion?.path !== undefined ? filmOf(useDoc.getState().doc, options.motion.path) : null
    if (film && 'refused' in film) throw new Error(film.refused)
    const asked: RecordVideoOptions = film ? { ...options, motion: { playback: 'story', ...(film.steps ? { steps: film.steps } : {}) } } : options
    const story = factory && asked.run !== false && asked.motion?.playback === 'story'
    // What the film is of is put in hand first, and the person's own is given back when everything else is back.
    const handBack = film ? await stageMovie(film, signal) : null
    try {
      // A film has no interface, as Play shows none: the legend's plate is in no corner of a movie's film.
      if (film) setLegendCorner('none')
      // (`stageInTurn`: this clip has the capture lock already, which `stageFor` would wait for.)
      const back = story ? await storyOpenFor(film, () => stageInTurn('story', signal)) : null
      try {
        const held = factory ? holdPlayback() : null
        try {
          return await record(asked, film, held, onProgress, signal)
        } finally {
          // Last of all: a capture without the run found the playback held, and has just put it back so.
          held?.release()
        }
      } finally {
        await back?.()
      }
    } finally {
      await handBack?.()
      if (film) setLegendCorner('bottomLeft')
    }
  })
}

async function record(
  options: RecordVideoOptions,
  film: Film | null,
  held: HeldPlayback | null,
  onProgress: VideoProgress | undefined,
  signal: AbortSignal | undefined,
): Promise<Blob> {
  const root = bridge.root
  const camera = bridge.camera
  if (!root || !camera) throw new Error(NOT_READY)
  // What there is to record of the run: asked only when something of it is to move in the clip.
  const moves = held !== null && options.run !== false && options.motion?.playback !== 'still'
  const format: VideoFormat = options.format === 'webm' || options.format === 'gif' ? options.format : 'mp4'
  // Where Play makes no run the clip asks for none: it films what plays alone.
  const alone = filmsAlone(options)
  const facts = moves && !alone ? await playbackFacts(held, signal, options.motion?.playback === 'story') : null
  const playback = moves ? planPlayback(options.motion, facts, format) : null
  // A movie's film has the movie's own time line: its opening, the story's stops, its ending.
  const filmed = film ? filmOnStage(film, playback, stopsOnStage(), facts?.title ?? '', format) : null
  const plan = planVideo(options, {
    viewMode: useUI.getState().viewMode,
    hasFlow: documentHasFlow(useDoc.getState().doc),
    canDive: documentCanDive(useDoc.getState().doc),
    maxTextureSize: maxTextureSize() ?? undefined,
    factory: held !== null,
    alone,
    playback: filmed ? filmed.told : playback,
  })
  throwIfAborted(signal)
  // A story whose stops do not all fit one clip is not recorded short as if it were whole: it says which stops
  // fit, before the stage is touched. (The dialog offers those ranges, and asks for one of them.)
  if (plan.playback?.story && plan.playback.cut) throw new Error(storyTooLong(plan.format, plan.playback.story))

  // Created first: a browser that cannot encode the format should say so before the stage is touched.
  const canvas = root.gl.domElement
  // The one frame a picture of the clip is: the frame its file has at that second.
  const pictured = options.frameAt === undefined ? null : Math.round(options.frameAt * plan.fps)
  const sink =
    pictured !== null ? createPictureSink(canvas, pictured) : plan.format === 'gif' ? await createGifSink(canvas, plan) : await createVideoSink(canvas, plan, plan.format)

  try {
    throwIfAborted(signal)
    const selected = useUI.getState().selection
    // Where the camera stands as the clip begins: a story that changes diagram takes the camera with it.
    const poseFound = camera.getPose()
    // Worked out for the stage as it stands, before the capture touches it.
    const framing = frameClip(plan)
    const session = await beginCapture({
      width: plan.width,
      height: plan.height,
      background: plan.background,
      // A movie's path says the whole of its picture: the capture takes no zoom of its own for it.
      zoom: filmed ? undefined : framing.zoom,
      run: plan.run,
    })
    const restore: Array<() => void> = [
      // Runs last of all, once the stage has its own fade back. A dive sends layers through "ghost", and the
      // stage lets go of whatever is selected on a layer that turns to one: the selection is the user's, and
      // a clip does not cost them it.
      () => {
        const now = useUI.getState().selection
        if (now.nodeIds.length === selected.nodeIds.length && now.edgeIds.length === selected.edgeIds.length) return
        const { nodes, edges } = useDoc.getState().doc
        useUI.getState().select({
          nodeIds: selected.nodeIds.filter((id) => nodes[id]),
          edgeIds: selected.edgeIds.filter((id) => edges[id]),
        })
      },
      session.end,
    ]
    // Before the capture ends, so that the first frame the stage draws for itself is of the playback as it was.
    if (held) restore.push(held.release)
    try {
      // The encoder was set up for the planned size: a smaller picture than that is not this clip.
      if (session.width !== plan.width || session.height !== plan.height) {
        throw new Error(`The graphics card cannot draw a picture of ${plan.width} × ${plan.height} pixels. Choose a smaller size.`)
      }
      const startPose = camera.getPose()
      // The middle of what is in the picture: what a turn goes round and a dive sets out from. Not the point
      // the rig orbits, which slides along the line of sight whenever the camera is placed or moved.
      const centre = framing.pivot ?? { x: startPose.target[0], z: startPose.target[2] }
      // A clip with a still camera never places it at all: placing a camera, even where it already is, tells
      // the rig that the view was set by hand, and it would stop fitting the diagram to the window.
      const turns = plan.orbit !== 0
      // Not awaited: a rig that applies the pose on its next frame would never get one while we wait.
      const place = (pose: CameraPose) => void camera.setPose(pose, { animate: false }).catch(() => undefined)
      const turnTo = (degrees: number) => {
        if (turns) place(orbitPoseAbout(startPose, centre, degrees))
      }
      /** Lets the layers finish fading for where the camera is now, as they would if it had been there a while. */
      const settle = () => {
        const steps = Math.ceil(DIVE_SETTLE / MAX_SCENE_STEP)
        for (let s = 0; s < steps; s++) session.render(MAX_SCENE_STEP)
      }
      if (plan.dive || filmed) {
        // A movie's path goes close to a step on a lower layer, and the layers above step aside for its camera
        // as they do on the page: its fade follows the camera as a dive's does.
        // A dive is a zoom of its own: for this clip the fade and the reveal follow the camera down its path
        // (both ways: the palette samples jump along it), whatever the user's zooming had left on the stage
        // and whichever layers their selection keeps solid there. Afterwards the stage's own fade is back at
        // once, exactly as it was. (The stage does the same when the capture ends; this does not rely on it.)
        const fadeBefore = snapshotDive()
        restore.push(() => {
          setDiveFollowsCamera(false)
          restoreDive(fadeBefore)
        })
        setDiveFollowsCamera(true)
      }
      if (turns || plan.dive || filmed) restore.push(() => place(startPose))
      camera.setInputEnabled(false)
      restore.push(() => camera.setInputEnabled(true))

      const heading = poseHeading(startPose)
      let stops: DiveStop[] | null = null
      if (plan.dive) {
        // Someone who switched diving off on the stage still gets what they asked for in this clip.
        if (!useUI.getState().dive) {
          restore.push(() => flushSync(() => useUI.getState().setDive(false)))
          flushSync(() => useUI.getState().setDive(true))
        }
        // The clip opens on the whole stack, framed by the rig as "fit" frames it, seen from the dive's angle.
        place(divePose({ target: [startPose.target[0], startPose.target[1], startPose.target[2]], distance: 1000 }, heading))
        camera.fit('all', { animate: false })
        const overview = camera.getPose()
        const distance = Math.hypot(...overview.position.map((value, axis) => value - overview.target[axis]))
        // The stops below it are worked out for the lens the stage is looking through, as the stage's own fading is.
        const lens = bridge.root?.camera as { fov?: number; aspect?: number } | undefined
        const optics: DiveOptics = {
          tanHalfFov: Math.tan(((lens?.fov ?? STAGE_LENS_FOV) * DEG2RAD) / 2),
          aspect: lens?.aspect && lens.aspect > 0 ? lens.aspect : root.size.width / root.size.height,
        }
        const doc = useDoc.getState().doc
        // With the stage revealing lower layers only as the camera reaches them, the top layer is alone up
        // there: the clip opens on it, not on the room the hidden layers would take.
        const opening = useUI.getState().reveal ? diveOverview(doc, heading, optics) : null
        stops = [
          opening ?? { target: [overview.target[0], overview.target[1], overview.target[2]], distance },
          ...diveStops(doc, diveAxis(doc, [centre.x, startPose.target[1], centre.z]), optics),
        ]
      }
      const diveTo = (index: number, frames: number) => {
        if (stops) place(divePose(diveAt(index, frames, stops), heading))
      }
      directFlow(plan.flow, restore)
      const filmsWave = takesWave(plan.flow, restore)
      // The palette of a GIF learns the dots of a wave from a moment after its start, where they have left their shapes.
      const sampledAhead = filmsWave && sink.samples > 1
      if (sampledAhead) prerollFlow(WAVE_SAMPLED_AT)

      const told = plan.playback
      // The palette of a GIF is made from moments spread over the run, read in time: no step is taken for
      // them, so the stage goes nowhere for a sample.
      if (told && sink.samples > 1) useRun.getState().setMotion('time')
      // The caption a step is told with is in the clip, so its plate is in the samples.
      const unsay = told && sink.samples > 1 ? captionSample(told) : null
      if (unsay) restore.push(unsay)
      const runEnds = useRun.getState().run?.ended ?? 0
      for (let k = 0; k < sink.samples; k++) {
        if (stops) {
          // Ghosts are colours of their own: each sample shows the layers as they have faded by that point.
          diveTo(k, sink.samples)
          settle()
        } else {
          turnTo(sink.samples > 1 ? (plan.orbit * k) / (plan.orbit % 360 === 0 ? sink.samples : sink.samples - 1) : 0)
        }
        // Work has the colour of its kind, and kinds turn up as the run goes on.
        if (told && sink.samples > 1) useRun.getState().seek(told.from + ((runEnds - told.from) * (k + 0.5)) / sink.samples)
        session.render(0)
        sink.learn()
      }
      // Off again before the playback is set going: the steps tell their own words from here on.
      unsay?.()
      // The clip opens where the wave does all the same.
      if (sampledAhead) {
        endPlayingAlone()
        playAlone()
      }

      const spread = plan.spread ? directSpread(plan.frames) : null
      if (spread) restore.push(spread.restore)
      // Taken before the stack is folded: what the layers go back to as it opens.
      const refade = spread ? directFade() : null

      if (stops) {
        // The clip starts from the overview with every layer as it looks from up there, whatever the stage showed.
        diveTo(0, plan.frames)
        settle()
      } else if (spread) {
        // A folded stack is one sheet with every layer on it, none faded and none still to be revealed. The
        // clip opens on it as the stage shows it once it has settled, not half-way there.
        spread.apply(0)
        settle()
      }
      // The playback is set going last of all: from here on only the frames of the clip move it. A story is
      // made ready at its title, which the clip holds before it sets the story going.
      const telling = told?.story ? tellStory(told, plan.fps) : null
      if (told && !telling) restore.push(directPlayback(told))
      const step = 1 / plan.fps
      const substeps = Math.max(1, Math.ceil(step / MAX_SCENE_STEP - 1e-9))
      // A story that changes diagram: the stage is waited for after each frame that comes to such a step.
      const journey = told?.travels ? storyJourney(session, signal) : null
      // A clip in steps: what a step brings onto the stage is in the first frame of that step (6.6).
      const arrivals = told?.kind === 'steps' ? stepArrivals(session, signal) : null
      // A story whose words take longer to read than they were taken to (a view that tells them its own way) is
      // not done when the frames planned for it are: the clip goes on until the playback stops by itself, as
      // far as a clip may go.
      // A story may go on for as long as a story may be: its range ends it, not the frames planned for it.
      const most = telling
        ? Math.min(plan.format === 'gif' ? MAX_FRAMES : STORY_LIMITS.frames, Math.round(storyLimit(plan.format) * plan.fps))
        : told && !told.cut
          ? Math.min(MAX_FRAMES, Math.round(MAX_DURATION * plan.fps))
          : plan.frames
      const last = plan.frames - 1
      // And one whose words were shorter than they were taken to be is done sooner: with the camera and the
      // stack holding still nothing is left to show once the playback has stopped.
      let began = told !== null && useRun.getState().playing
      // A movie's film: the camera is on the movie's path, planned for the picture this capture draws and asked
      // of the playhead before every frame.
      const framed = filmed ? captureFraming(filmed.movie.shape, (bridge.root ?? root).size, plan) : null
      const follows = filmed && framed ? followPath(filmed.times, planPath(filmed.movie, runBeats(), useDoc.getState().doc, { picture: framed.picture, times: filmed.times }), framed, plan.fps) : null
      const holdsStill = plan.orbit === 0 && !stops && !spread && !follows
      /** True once the playback has come to the end of what the clip records, and not to the end of what a clip can hold. */
      let toldOut = false
      const pace = filmPace(performance.now(), film && filmed ? filmParts(film, filmed.times, plan.fps) : undefined)
      // A movie's film ends when its path says so (its ending is played out), not when the story stops.
      for (let index = 0; index < plan.frames || (index < most && (follows !== null || useRun.getState().playing)); index++) {
        // The title has been up for as long as it takes to read: the story leaves for its first stop.
        if (telling) {
          telling.frame(index)
          began = telling.began()
        }
        if (began && holdsStill && index > 0 && !useRun.getState().playing) {
          toldOut = true
          break
        }
        // A person paused what the clip films, or took it back to the start: the clip ends with the frame before.
        if (endsShort(filmsWave, index)) {
          toldOut = true
          break
        }
        throwIfAborted(signal)
        spread?.apply(index)
        refade?.()
        await breathe()
        throwIfAborted(signal)
        const onPath = follows ? follows.frame(filmHead()) : null
        // The film's last second is past: the frame after it is not in the clip.
        if (follows && onPath === null) {
          toldOut = true
          break
        }
        if (onPath) place(onPath)
        else if (stops) diveTo(Math.min(index, last), plan.frames)
        else turnTo(orbitAt(Math.min(index, last), plan.frames, plan.orbit))
        if (filmsWave) waveAgain()
        for (let s = 0; s < substeps; s++) session.render(step / substeps)
        // The frame came to a step that is told inside a shape (or back outside one): the stage goes there
        // first, the step waiting for it, and the frame is drawn again, of the diagram the step is told in.
        if (journey && (await journey())) {
          throwIfAborted(signal)
          // The way in framed the diagram afresh: a movie's camera is where its path has it there.
          if (onPath) place(onPath)
          session.render(0)
        }
        // A range of a story ends when the rest on its last stop has: the frame that leaves for the next stop
        // is not in the clip.
        if (telling?.told()) {
          toldOut = true
          break
        }
        // A step began in this frame: its parts, its plates and its words are committed and the frame is drawn
        // again, so that they are in the first frame of their step and not in the second.
        if (arrivals && (await arrivals())) {
          throwIfAborted(signal)
          session.render(0)
        }
        // No await between drawing and this call: the canvas keeps its picture only until the task ends.
        await sink.add(index)
        // A picture is its one frame: nothing after it is told.
        if (index === pictured) {
          toldOut = true
          break
        }
        const frames = Math.max(plan.frames, index + 1)
        const left = pace.left(index + 1, frames, performance.now())
        onProgress?.(((index + 1) / frames) * 0.96, `Rendering frame ${index + 1} of ${frames}${left === '' ? '' : `, ${left}`}`)
      }
      // A story is never cut silently: one that is still being told when the clip is as long as a clip may be
      // took longer than its words said it would, and is not handed over as if it were whole.
      if (telling && !toldOut && useRun.getState().playing) throw new Error(storyTooLong(plan.format))
    } finally {
      for (const step of restore.reverse()) {
        try {
          step()
        } catch (error) {
          console.error('Could not put the stage back after recording', error)
        }
      }
      // A story that ended inside a shape (or outside the one it began in) leaves the stage where it found it.
      if (held && plan.playback?.travels) await returnToDiagram(held.scope, poseFound).catch(() => undefined)
    }

    throwIfAborted(signal)
    onProgress?.(0.98, 'Writing the file')
    const blob = await sink.finish()
    onProgress?.(1, 'Done')
    return blob
  } catch (error) {
    await sink.cancel().catch(() => undefined)
    throw error
  }
}
