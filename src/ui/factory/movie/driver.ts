import { openScenario, playhead, playheadRested, runBeats, useRun } from '../../../factory'
import type { Beat } from '../../../factory/engine/types'
import { driveByMovie } from '../../../factory/movie/driving'
import { beatAt, filmSecond, filmTimes } from '../../../factory/movie/times'
import type { FilmTimes } from '../../../factory/movie/times'
import { startCaption } from '../../../factory/story/captions'
import { MOVIE_DEFAULTS } from '../../../model/movie'
import type { Movie } from '../../../model/movie'
import type { ArchDocument, CameraPose, Projection } from '../../../model/types'
import { bridge } from '../../../scene/bridge'
import { diveFollowsCamera, setDiveFollowsCamera } from '../../../scene/layerDive'
import { cameraAt, planPath } from '../../../scene/movie/path'
import type { PathPlan } from '../../../scene/movie/path'
import { framing, poseOnStage } from '../../../scene/movie/views'
import type { FilmFraming } from '../../../scene/movie/views'
import { prefersReducedMotion } from '../../../scene/stage/sheets/pulse'
import { readItem, storageIsThere, writeItem } from '../../../store/browserMemory'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { ViewMode } from '../../../store/uiStore'
import { stopsOnStage } from './stops'
import { MOTION_ASKED_KEY, movieInHand, moviesOf, useMovie } from './store'
import type { FilmPlace } from './words'

/**
 * THE ONE CAMERA DRIVER OF A MOVIE (the view's brief, rules 1 and 3 to 6). While a movie drives, this file alone
 * places the camera, once a frame, at `cameraAt(plan, filmSecond(times, playhead))`: the pure half's functions
 * (src/factory/movie, src/scene/movie) and nothing between them. The playhead is the app's own (the story playing
 * at speed 1); `stood` is the one thing counted here: the seconds of this file's own frames while the playhead
 * does not move, before the first step and after the last rest.
 *
 * Play is the app's Play (`run.toggle`). When it begins while the film stands before its first step, the driver
 * HOLDS the playback there for the opening `filmTimes` gives, then lets it go; after the last rest it counts the
 * ending the same way. The card's Play is that from the film's start with the interface hidden. Play pressed in
 * a rest a person paused in holds the playback too, for what was left of that rest: the app's Play leaves a step
 * at once, and the film loses no second.
 *
 * The person's view (the pose, the view mode, the projection) is kept when the driver first takes the camera and
 * set back when the view is left; the card's Play keeps the view that stands when it is pressed, whoever put the
 * camera there, and sets that one back when it ends. While the film moves the camera takes no hand;
 * paused, a camera that is no longer where the driver put it is the person's, and the driver lets go.
 *
 * BEFORE A ROOM (rule 8): presenting from the Movie view with a film in hand shows that film. The driver takes
 * the camera as presenting begins and keeps the view that stands at that press; the hold that presenting asks
 * for at every step is presenting's own and stands down while a movie drives (src/factory/stage.ts). A step gone
 * to while paused takes the camera there by the rig's short trip; the last picture stays; when presenting ends,
 * by whichever way out, the film stops and the person has again what they had.
 */

/** A movie made ready to be played in the place at hand. */
export interface Film {
  movie: Movie
  framing: FilmFraming
  times: FilmTimes
  plan: PathPlan
}

let made: { movie: Movie; beats: readonly Beat[]; doc: ArchDocument; width: number; height: number; film: Film } | null = null

/** The movie in hand as a film on this stage; null with no movie, no stage, or no step told yet. Planned once for each state of them. */
export function filmInHand(): Film | null {
  const movie = movieInHand()
  const size = bridge.root?.size
  const beats = runBeats()
  if (!movie || !size || beats.length === 0) return null
  const doc = useDoc.getState().doc
  if (made && made.movie === movie && made.beats === beats && made.doc === doc && made.width === size.width && made.height === size.height) return made.film
  const framed = framing(movie.shape, { width: size.width, height: size.height })
  const times = filmTimes(stopsOnStage(), movie, startCaption(openScenario(), beats.length, true).text)
  const film: Film = { movie, framing: framed, times, plan: planPath(movie, beats, doc, { picture: framed.picture, times }) }
  made = { movie, beats, doc, width: size.width, height: size.height, film }
  return film
}

/** How the film's opening or its ending is held: not begun, being counted, paused by the person, over. */
type Held = 'none' | 'counting' | 'paused' | 'done'

/** No frame counts as longer: a page that was in the background does not leap through the opening. */
const LONGEST_FRAME = 0.1
/** Frames after the driver takes the camera in which every frame is placed anew: a change of view mode is in the air. */
const FRESH_FRAMES = 60
/** Frames a placed pose is given to land before a camera elsewhere reads as the person's. */
const LANDED_FRAMES = 3
/** The most frames the rig's short trip is waited for; it says itself when it has landed sooner. */
const TRIP_FRAMES = 120
/** Frames the stage is given to come back to the size a view was kept on, once the interface is back. */
const RESIZE_FRAMES = 30
/** How far, in units of the drawing, the camera may stand from where it was put and still be there. */
const SAME_PLACE = 1e-3
/** How near the end of the last rest a playback that stops has ended by itself: the story's own end leaves that rest a frame short. */
const END_SLACK = 0.25
/** A rest with less than this left of it when a person paused in it is over: Play goes on to the next step. */
const REST_LEFT = 0.05
/** The rest of a playhead whose last rest is over: longer than any rest lasts. */
const REST_OVER = Number.MAX_SAFE_INTEGER
/** The least seconds of film over which the page's pictures a second are said. */
const LEAST_MEASURED = 2

let driving = false
let opening: Held = 'none'
let ending: Held = 'none'
/** The rest a person paused in: on which beat, how long it has lasted, how long the film plans it, and whether the driver counts it on (the playback held under it). */
let resting: { beat: number; rested: number; lasts: number; counting: boolean } | null = null
/** Seconds of this file's own frames while the playhead stands: the `stood` of `filmSecond`. */
let stood = 0
/** True while the driver itself plays or pauses the playback: not a press of the person's. */
let ours = false
let frame: number | null = null
let last = 0
let fresh = 0
let placed: { film: Film; second: number; position: CameraPose['position']; frames: number } | null = null
let inputOff = false
/** The person's view with the size of the stage it was read on. */
interface KeptView {
  pose: CameraPose
  viewMode: ViewMode
  projection: Projection
  width: number
  height: number
}
/** The person's view, kept when the driver first takes the camera. */
let kept: KeptView | null = null
/** A kept view on its way back: it waits for the stage to be as large as it was kept on. */
let returning: KeptView | null = null
/** What the driver changed when it took the camera, to put back when it lets go. */
let found: { speed: number; held: boolean; fade: boolean } | null = null
let drawn = { frames: 0, seconds: 0 }
/** Presenting shows this film to a room. `hidByFilm`: the card's Play had hidden the interface when presenting began, so it comes back when presenting ends. */
let room: { hidByFilm: boolean } | null = null
/** A step was gone to while paused before a room: the next pose is reached by the rig's short trip, not placed at once. */
let tripOwed = false
/** Frames left to the rig's trip in flight: until it has landed the camera is the film's, wherever it is on its way. */
let trip = 0

/** The app's own playhead in the film's terms: the beat in hand, how far it has glided, how long it has rested; before the first step, beat -1. */
function headNow(): { beat: number; progress: number; rested: number } {
  const { cursor } = playhead()
  return cursor.at === 'beat' ? { beat: cursor.beat.index, progress: cursor.progress, rested: playheadRested() } : { beat: -1, progress: 1, rested: 0 }
}

/** WHICH SECOND OF THE FILM IT IS on this page: the playhead's, by the film's one function. */
export function secondNow(film: Film): number {
  const head = headNow()
  // Once the ending is counted the last rest is over, though the playhead stopped a frame short of it.
  const rested = ending !== 'none' ? REST_OVER : resting?.beat === head.beat ? resting.rested : head.rested
  return filmSecond(film.times, { ...head, rested, stood })
}

/** Where on the film a second lies: a step by the number the playback bar gives it ("Step 5 of 12"), or one of the film's two ends. */
export function placeAt(film: Film, second: number): FilmPlace {
  const beat = beatAt(film.times, second)
  if (!beat) return 'opening'
  const lastBeat = film.times.beats[film.times.beats.length - 1]
  if (beat === lastBeat && second > lastBeat.ends) return 'ending'
  return { step: beat.index + 1 }
}

/** The pose on this stage at a second of the film: what the driver places, and what the handle for tests answers. */
export function poseAt(film: Film, second: number): CameraPose {
  return poseOnStage(cameraAt(film.plan, second), film.framing)
}

/** The pictures a second this page drew while the film last moved; null where it moved too briefly to say. */
export function picturesASecond(): number | null {
  return drawn.seconds >= LEAST_MEASURED ? drawn.frames / drawn.seconds : null
}

/** Whether the film moves by itself now: it plays, or its opening, a rest a person paused in or its ending is being counted. */
export function filmMoves(): boolean {
  return driving && (useRun.getState().playing || opening === 'counting' || ending === 'counting' || resting?.counting === true)
}

function byDriver(act: () => void): void {
  ours = true
  try {
    act()
  } finally {
    ours = false
  }
}

function near(a: CameraPose['position'], b: CameraPose['position']): boolean {
  return a.every((n, i) => Math.abs(n - b[i]) <= SAME_PLACE)
}

function setInput(on: boolean): void {
  if (inputOff === !on) return
  inputOff = !on
  bridge.camera?.setInputEnabled(on)
}

/** Keeps the person's view, once: the pose, the view mode and the projection, as they are before the film changes anything. */
function keepView(): void {
  // A view that was on its way back is the person's still.
  kept ??= returning
  returning = null
  const camera = bridge.camera
  const size = bridge.root?.size
  if (kept || !camera || !size) return
  const ui = useUI.getState()
  kept = { pose: camera.getPose(), viewMode: ui.viewMode, projection: ui.projection, width: size.width, height: size.height }
}

/**
 * The view that is given back is the one that stands at this press, whoever put the camera there: a view kept
 * when the driver took the camera earlier (a step gone to, "Back to the path") is older than that. One that is
 * on its way back is the person's still.
 */
function keepViewOfThisPress(): void {
  if (returning === null) kept = null
  keepView()
}

/** The driver takes the camera: the person's view is kept the first time, and the film is played at its own speed, with nobody else at the camera. */
export function take(): void {
  const camera = bridge.camera
  const film = filmInHand()
  if (driving || !camera || !film) return
  keepView()
  const ui = useUI.getState()
  const run = useRun.getState()
  // Before a room the hold is presenting's own, asked at every step and given back by presenting: it is neither
  // kept nor turned here, and moves nothing while a movie drives.
  found = { speed: run.speed, held: room === null && run.cameraHeld, fade: diveFollowsCamera() }
  driveByMovie(true)
  driving = true
  run.setSpeed(1)
  // One driver: the hold that keeps a step in view is off while the movie drives, and on again after.
  if (found.held) run.holdCamera(false)
  setDiveFollowsCamera(true)
  const mode = film.movie.mode ?? MOVIE_DEFAULTS.mode
  if (ui.viewMode !== mode) ui.setViewMode(mode)
  fresh = FRESH_FRAMES
  placed = null
  useMovie.setState({ taken: false })
  last = performance.now()
  frame = requestAnimationFrame(tick)
}

/** The driver lets go: the camera stays where it is and is the person's; the speed, the hold and the fade are as they were found. */
export function letGo(): void {
  if (!driving) return
  driving = false
  driveByMovie(false)
  if (frame !== null) cancelAnimationFrame(frame)
  frame = null
  placed = null
  tripOwed = false
  trip = 0
  setInput(true)
  const run = useRun.getState()
  if (found) {
    run.setSpeed(found.speed)
    if (found.held && !run.cameraHeld) run.holdCamera(true)
    setDiveFollowsCamera(found.fade)
  }
  found = null
  if (opening === 'counting') opening = 'paused'
  if (ending === 'counting') ending = 'paused'
  if (resting) resting.counting = false
  useMovie.setState({ moving: false })
}

/**
 * The view, the view mode and the projection the person had, back as they were kept. A pose is read against the
 * stage's height, so it is set once the stage is as large as it was kept on: the interface that Play hid comes
 * back first.
 */
function giveViewBack(): void {
  const view = kept
  kept = null
  returning = view
  let frames = 0
  const set = (): void => {
    const camera = bridge.camera
    const size = bridge.root?.size
    if (returning !== view || !view || !camera) return
    if (size && (size.width !== view.width || size.height !== view.height) && frames++ < RESIZE_FRAMES) {
      requestAnimationFrame(set)
      return
    }
    returning = null
    const ui = useUI.getState()
    if (ui.viewMode !== view.viewMode) ui.setViewMode(view.viewMode)
    void camera.setPose(view.pose, { animate: false })
    if (useUI.getState().projection !== view.projection) useUI.getState().setProjection(view.projection)
    // Where that view was the stage's own framing of the whole, the stage is asked for it again: a pose alone
    // would stand still, and the framing the person had follows the cards and the views as it always did.
    camera.fit('all', { animate: false })
    if (!near(camera.getPose().position, view.pose.position)) void camera.setPose(view.pose, { animate: false })
  }
  set()
}

function escapeEnds(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  stopFilm()
}

/**
 * The film stops and the driver lets go. `another`: another document came onto the stage, so the view that was
 * kept is not this drawing's and is not set.
 */
export function stopFilm(another = false): void {
  const { filming } = useMovie.getState()
  if (filming) window.removeEventListener('keydown', escapeEnds, true)
  if (useRun.getState().playing) byDriver(() => useRun.getState().pause())
  const drew = picturesASecond()
  letGo()
  opening = 'none'
  ending = 'none'
  resting = null
  stood = 0
  useMovie.setState({ filming: false, taken: false, asking: null, ...(drew === null ? {} : { drew }) })
  if (filming && !useUI.getState().showUI) useUI.getState().setShowUI(true)
  room = null
  if (another) {
    kept = null
    returning = null
  } else {
    giveViewBack()
  }
}

/** Where the browser's storage cannot be touched nobody is asked: the answer could not be kept, and the question would come at every play. */
function needsAsking(): boolean {
  return prefersReducedMotion() && storageIsThere() && readItem(MOTION_ASKED_KEY) === null
}

/** The answer to the one question of less motion: "Play" is kept for this browser and plays what waited; "Not now" plays nothing. */
export function answerMotion(play: boolean): void {
  const waits = useMovie.getState().asking
  useMovie.setState({ asking: null })
  if (!play || waits === null) return
  // A browser that keeps nothing asks again next time.
  writeItem(MOTION_ASKED_KEY, '1')
  if (waits === 'film') playFilm()
  else useRun.getState().play()
}

/** The card's Play: the film from its start, with the interface out of the way by the app's own hidden interface. */
export function playFilm(): void {
  if (!filmInHand()) return
  if (needsAsking()) {
    useMovie.setState({ asking: 'film' })
    return
  }
  byDriver(() => useRun.getState().restart())
  opening = 'none'
  ending = 'none'
  resting = null
  stood = 0
  drawn = { frames: 0, seconds: 0 }
  useMovie.setState({ filming: true, taken: false, said: null, drew: null })
  keepViewOfThisPress()
  // The camera is taken before the interface goes: the person's view is kept on a stage as large as they have
  // it, and what leaves the stage for a movie that plays hidden (the view cube) reads that a movie drives.
  take()
  useUI.getState().setShowUI(false)
  window.addEventListener('keydown', escapeEnds, true)
  useRun.getState().play()
}

/** "Back to the path", and what a scrub does: the driver takes the camera again and places it for the playhead. */
export function backToPath(): void {
  useMovie.setState({ said: null })
  take()
}

/** The playback began to play or stopped, by the person's press or by itself at the story's end. */
function playbackTurned(playing: boolean): void {
  if (ours) return
  const film = filmInHand()
  if (!film) return
  if (!playing) {
    // The story's own end, as against a pause part-way: the last rest has lasted what the film plans for it, to a frame.
    const lastBeat = film.times.beats[film.times.beats.length - 1]
    const head = headNow()
    if (driving && ending === 'none' && head.beat === lastBeat.index && filmSecond(film.times, { ...head, stood: 0 }) >= lastBeat.ends - END_SLACK) {
      ending = 'counting'
      stood = 0
    } else if (head.beat >= 0 && head.beat !== lastBeat.index && head.progress >= 1) {
      // A pause in a step's rest: how long it has lasted is kept, for the app's Play forgets it.
      const beat = film.times.beats[head.beat - film.times.beats[0].index]
      resting = { beat: head.beat, rested: head.rested, lasts: beat.ends - beat.arrives, counting: false }
    }
    return
  }
  if (needsAsking()) {
    byDriver(() => useRun.getState().pause())
    useMovie.setState({ asking: 'place' })
    return
  }
  useMovie.setState({ said: null })
  take()
  ending = 'none'
  if (resting && resting.beat === headNow().beat && resting.rested < resting.lasts - REST_LEFT) {
    // The rest goes on from where it was paused: the playback is held on the step while the driver counts what is
    // left of it, and a second press while it is counted pauses it.
    resting.counting = !resting.counting
    byDriver(() => useRun.getState().pause())
    return
  }
  resting = null
  if (headNow().beat >= 0 || film.times.before <= 0) {
    opening = 'done'
    return
  }
  // The film stands before its first step: the playback is held there while the opening is counted, and a
  // second press while it is counted pauses it.
  if (opening === 'counting') {
    opening = 'paused'
  } else {
    if (opening !== 'paused') {
      stood = 0
      drawn = { frames: 0, seconds: 0 }
    }
    opening = 'counting'
  }
  byDriver(() => useRun.getState().pause())
}

/**
 * The playhead came to another step while nothing plays: a step by a key, a click on the bar. The camera goes to
 * that moment of the path. Not while a capture has the stage: the playhead an export puts back is no step the
 * person went to, and the view they had stays theirs.
 */
function scrubbed(beat: number): void {
  if (ours || useUI.getState().exporting || useRun.getState().playing || !filmInHand()) return
  opening = beat < 0 ? 'none' : 'done'
  ending = 'none'
  resting = null
  stood = 0
  tripOwed = room !== null
  backToPath()
}

/**
 * Presenting began in the Movie view with a film in hand: the film stands still on the step in hand and the driver
 * has the camera. The view of this press is kept before the stage follows the interface that presenting hid, so
 * on a stage as large as the person had it. Where the card's Play showed the film, that Play is over without the
 * interface coming back (to show it would end presenting), and the view it kept is the one given back.
 */
function roomBegins(): void {
  if (!filmInHand()) return
  const { filming } = useMovie.getState()
  if (filming) {
    window.removeEventListener('keydown', escapeEnds, true)
    useMovie.setState({ filming: false })
  }
  letGo()
  room = { hidByFilm: filming }
  if (!filming) keepViewOfThisPress()
  take()
}

/** Presenting ended, by whichever way out: the film stops, the driver lets go and the person has again what they had before it. */
function roomEnds(): void {
  if (!room) return
  const { hidByFilm } = room
  stopFilm()
  if (hidByFilm && !useUI.getState().showUI) useUI.getState().setShowUI(true)
}

function filmEnded(): void {
  ending = 'done'
  if (useMovie.getState().filming) {
    stopFilm()
    return
  }
  const drew = picturesASecond()
  if (drew !== null) useMovie.setState({ drew })
}

/** Frames the driver has waited for the stage to be drawn at the size its place on the page has. */
let unsettled = 0

/**
 * True while the stage is drawn at another size than its place on the page has (the interface went a moment ago
 * and the stage has not followed yet): a pose placed now would be framed for the stage as it was, and the film's
 * first pictures would be of another frame. It waits `RESIZE_FRAMES` at the most.
 */
function stageUnsettled(): boolean {
  const root = bridge.root
  const place = root?.gl.domElement?.parentElement
  const differs = !!root && !!place && place.clientWidth > 0 && (Math.abs(place.clientWidth - root.size.width) >= 1 || Math.abs(place.clientHeight - root.size.height) >= 1)
  if (!differs) unsettled = 0
  else if (unsettled < RESIZE_FRAMES) return ++unsettled > 0
  return false
}

/** One frame of the driver: the opening and the ending are counted, the camera is placed for the film's second. */
function tick(now: number): void {
  frame = requestAnimationFrame(tick)
  const dt = Math.min(LONGEST_FRAME, Math.max(0, (now - last) / 1000))
  last = now
  const film = filmInHand()
  const camera = bridge.camera
  if (!film || !camera) {
    letGo()
    return
  }
  if (stageUnsettled()) return
  const moving = filmMoves()
  if (moving) {
    drawn.frames += 1
    drawn.seconds += dt
  }
  if (resting?.counting) {
    resting.rested += dt
    if (resting.rested >= resting.lasts) {
      resting = null
      byDriver(() => useRun.getState().play())
    }
  }
  if (opening === 'counting') {
    stood += dt
    if (stood >= film.times.before) {
      opening = 'done'
      byDriver(() => useRun.getState().play())
    }
  } else if (ending === 'counting') {
    stood += dt
    if (stood >= film.times.ending) {
      filmEnded()
      if (!driving) return
    }
  } else if (ending === 'none' && headNow().beat >= 0) {
    stood = 0
  }
  if (useMovie.getState().moving !== moving) useMovie.setState({ moving })
  setInput(!moving)
  // The planned poses are for a fade that follows this camera (rule 6): on again where a step turned it off.
  if (!diveFollowsCamera()) setDiveFollowsCamera(true)
  const second = secondNow(film)
  const same = placed !== null && placed.film === film && placed.second === second
  if (trip > 0) {
    // The rig is on its way to where the driver sent it: nothing is placed over the trip and the camera on its way
    // is no hand of the person's. A film that plays, or another moment asked for, ends the wait.
    if (same && !moving) {
      trip -= 1
      return
    }
    trip = 0
  }
  if (placed && same && fresh === 0) {
    placed.frames += 1
    // Paused, and the camera is no longer where the driver put it: the person took it.
    if (!moving && placed.frames >= LANDED_FRAMES && !near(camera.getPose().position, placed.position)) {
      const presenting = room !== null
      letGo()
      // Presenting's hold lets go with the film, as it does by itself when a person takes the camera; the next step asks it again.
      if (presenting) useRun.getState().holdCamera(false)
      useMovie.setState({ taken: true, said: null })
    }
    return
  }
  if (fresh > 0) fresh -= 1
  const pose = poseAt(film, second)
  // A step gone to while paused before a room is travelled to; at once where the computer asks for less motion.
  const travels = tripOwed && !moving && !prefersReducedMotion()
  tripOwed = false
  const lands = camera.setPose(pose, { animate: travels })
  placed = { film, second, position: pose.position, frames: 0 }
  if (!travels) return
  trip = TRIP_FRAMES
  const sent = placed
  void lands.then(() => {
    if (placed === sent) trip = 0
  })
}

/** Watches the playback and the page while the Movie view is open; what it answers stops the watching. */
export function watch(): () => void {
  const stops = [
    useRun.subscribe((state, before) => {
      if (state.playing !== before.playing) playbackTurned(state.playing)
      else if (state.beat !== before.beat) scrubbed(state.beat)
    }),
    useUI.subscribe((state, before) => {
      if (state.presenting !== before.presenting) {
        if (state.presenting) roomBegins()
        else roomEnds()
      }
      // The interface came back by its own keys while the film played hidden: Play has ended.
      else if (state.showUI && !before.showUI && useMovie.getState().filming) stopFilm()
    }),
    useDoc.subscribe((state, before) => {
      // Another document came onto the stage: Play stops and the driver lets go before anything else.
      if (state.doc.id !== before.doc.id) stopFilm(true)
      // The movies changed: what the card said it did is no longer what stands (an undo took the view back). "Add this view" says its sentence after its change.
      else if (moviesOf(state.doc) !== moviesOf(before.doc)) useMovie.setState({ said: null })
    }),
  ]
  return () => {
    for (const stop of stops) stop()
  }
}
