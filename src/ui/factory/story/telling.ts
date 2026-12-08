import { addAfterEffect } from '@react-three/fiber'
import type { RootStore } from '@react-three/fiber'
import { engine, factoryGraph, playhead, runReader, showBeat, stageScope, useRun } from '../../../factory'
import type { RunState } from '../../../factory'
import type { Beat, FactoryGraph } from '../../../factory/engine/types'
import { filmShowsCaptions, movieDrives } from '../../../factory/movie/driving'
import { planShots, routeShot } from '../../../scene/factory/director'
import type { Lens, Shot } from '../../../scene/factory/director'
import { dressFor } from '../../../factory/story/dress'
import type { Dress } from '../../../factory/story/dress'
import { leadCase } from '../../../factory/story/path'
import { diagramAsDocument } from '../../../model/diagrams'
import type { ArchDocument, CameraPose, Projection, StationId } from '../../../model/types'
import { bridge } from '../../../scene/bridge'
import { useDiagramTransition } from '../../../scene/diagramTransition'
import { captionRoom } from '../../../scene/factory/stageText'
import { setDiveFollowsCamera } from '../../../scene/layerDive'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { viewOpensOn } from '../../sidePanel/away'
import { commitDraft } from './actions'
import { cameraAngle, onStage, useStory } from './store'

/**
 * Telling a story on the stage (docs/design/ai-factory-spec.md, 9.5, 2.3, 6.5 to 6.7): the piece between the
 * view's pure half and the stage. `enter` and `leave` are what the view registers.
 *
 * While the view is open it watches the stores and does three things, none of them for every frame:
 *
 * - **Dresses the stage.** On a change of the step, the run, the scenario in hand, the document, the diagram on
 *   the stage, a switch of "How it is told", the route, presenting, a capture beginning or ending, or a caption being
 *   typed, it asks `dressFor` what the stage wears and sets the caption (with the step's tone), the plates
 *   (owner 'story') and the spotlight on `useRun`. With no run it sets nothing. Every step has its caption,
 *   whichever diagram is on the stage: when the view opens the stage goes to the diagram of the step in hand,
 *   and while a person looks at another one the step keeps its words, the name tag stays with the work (which
 *   the stage draws only where the work is) and a plate on a shape waits for that shape's diagram. It sets no
 *   size for the caption: the scene draws it a third larger while someone presents (6.5). For an audience the
 *   work is named, whatever the switch says. The last step wears its end plate once it has arrived (9.5): the
 *   store publishes nothing at that moment, so while that one step glides in, and only then, the stage's frames
 *   are looked at, and the stage is dressed once more in the frame the glide is over. In a capture the title
 *   never says which key begins the story.
 * - **Keeps a told story its own follow.** A scenario with steps has nothing followed: a piece of work that is
 *   followed there is put back, and the core's camera is asked to hold the step in view (`holdCamera`), which
 *   is what key 8 and the bar's Follow mean here. So does the piece a scenario with no steps walks anyway;
 *   another piece of a stream stays followed.
 * - **Directs the camera, when a person has turned that on** ("Zoom in on each step": the setting
 *   `closeIn`, off at first). The camera that follows the work is the core's, in every view (6.7), and the view
 *   asks for it when it opens. There is one driver at a time: the directed camera moves only while
 *   `useStory.angle` is not null and `useRun.cameraHeld` is false, and lets go the moment the core is asked to
 *   hold the camera (8, the bar's Follow, presenting), ending a move of its own that is in the air; a view that
 *   opens while someone presents gives it nothing. At a change of step, and when the stage has changed
 *   size, it eases to the step's shot (the route's, while the route is lit). The person takes the camera with a
 *   pan or an orbit, or by leaving it somewhere else than the story did (a zoom, a key, the view cube) by the
 *   time the next step comes, the stage changes size or the view is left. In a capture it stands down without
 *   letting go.
 *
 * Parts that arrive with a step are the playback's (6.6): nothing here shows or hides a shape. Presenting is
 * the shared command's (2.8): nothing here hides the interface. No run is made here: the view says it needs
 * one and the shell asks the store (5.3).
 *
 * `leave` takes all of it off the stage again, and gives the core's hold on the camera back as `enter` found it,
 * unless the person took the camera meanwhile.
 */

/** A switch between the flat and the 3D view, or of the projection, has the camera for this long. */
const SWITCH_MS = 700
/** How long after another document has come onto the stage a run of it is asked for. */
const RUN_AFTER_MS = 250
/** Two angles are the same within this: a hundredth of a radian, a little over half a degree. */
const SAME_ANGLE = 0.01
/** How long after the stage last changed size the camera is directed again: by then the stage has framed its content for the new size. */
const RESTAGE_MS = 120

let open = false
let stops: Array<() => void> = []
let switchTimer: ReturnType<typeof setTimeout> | null = null
let runTimer: ReturnType<typeof setTimeout> | null = null
let restageTimer: ReturnType<typeof setTimeout> | null = null

/**
 * The core's hold on the camera (`useRun.cameraHeld`) as `enter` found it and as `enter` left it; null while the
 * view is closed. `leave` gives back what the view took, and only that (`giveHoldBack`): a camera the person
 * took since (a pan, a zoom, the directed camera's switch turned off) is theirs, and so is the hold while
 * someone presents, whichever view they go to.
 */
let hold: { found: boolean; left: boolean } | null = null

/* ------------------------------------------------------------------ what the stage wears */

/** The callouts last set, as text: the store keeps every owner's in one list, so what is Story's is remembered here. */
let wornCallouts: string | null = null
/** What went wrong the last time the stage could not be dressed: said once, not at every step. */
let lastFailure = ''

/** The diagram on the stage, as the run on the stage names it: a run of the open diagram alone calls it the main one. */
function sceneScope(): StationId {
  return useRun.getState().alone ? '' : stageScope()
}

/** The open diagram's own graph, read once for each state of the document. */
let aloneGraph: { of: ArchDocument; as: FactoryGraph } | null = null

/**
 * The graph the run on the stage names its shapes in: the whole document's, or, for a run of the open diagram
 * alone (the core's I7), that diagram's own, in which it is the main one.
 */
function storyGraph(): FactoryGraph {
  const { doc } = useDoc.getState()
  if (!useRun.getState().alone || !doc.openDiagramId) return factoryGraph()
  if (aloneGraph?.of !== doc) aloneGraph = { of: doc, as: engine.readFactory(doc, { root: doc.openDiagramId }) }
  return aloneGraph.as
}

/**
 * The caption as the playback takes it: its words, and the step's tone for its edge. No size: the scene draws a
 * caption a third larger while someone presents, whichever view wrote it (6.5).
 */
function captionOf(worn: Dress['caption']): RunState['caption'] {
  if (worn === null) return null
  const caption: NonNullable<RunState['caption']> = worn.title ? { title: worn.title, text: worn.text } : { text: worn.text }
  if (worn.tone !== undefined) caption.tone = worn.tone
  return caption
}

function failed(what: string, error: unknown): void {
  const message = `${what}: ${error instanceof Error ? error.message : String(error)}`
  if (message === lastFailure) return
  lastFailure = message
  console.error(message)
}

/**
 * Whether everything of the step in hand has arrived (9.5): the playhead rests on its beat. After the key a step
 * glides in, by the frame (the playhead's progress goes from 0 to 1); with less motion asked for, and after a
 * seek, it is there at once.
 */
function hasArrived(): boolean {
  const { cursor } = playhead()
  return cursor.at !== 'beat' || cursor.progress >= 1
}

/** What ends the look at the stage's frames for the last step to arrive; null while nothing is waited for. */
let stopAwaiting: (() => void) | null = null

/**
 * Looks, after each frame of the stage, whether the last step has arrived, and then dresses the stage once more:
 * the end plate comes with it (9.5). The store publishes nothing when a glide is over, and the clock moves the
 * playhead in the stage's frames and nowhere else, a capture's own frames among them, so that is where to look.
 * Off: no frame is looked at any more.
 */
function awaitArrival(on: boolean): void {
  if (!on) {
    stopAwaiting?.()
    stopAwaiting = null
    return
  }
  stopAwaiting ??= addAfterEffect(() => {
    if (open && !hasArrived()) return
    awaitArrival(false)
    if (open) dress()
  })
}

/**
 * Sets what the stage wears for where the playhead is. With no run, nothing. What cannot be worked out leaves the
 * stage as it is.
 *
 * A step has its caption whichever diagram is on the stage (9.5): the playback takes the stage to the step's
 * diagram when it comes to the step (the core's I5), and a person may look into or out of a shape meanwhile.
 * Nothing is then said about shapes that are not in the picture: the name tag is pinned to the work, which the
 * stage draws only in the diagram the work is in, and the pure half gives a plate on a shape only for the
 * diagram that shape is in. A tour has a run with no work in it and is dressed like any other story: the pure
 * half says with what.
 *
 * The pure half is told whether the step has arrived, and whether a capture is being made. Only the last step
 * wears something else once it has arrived (its end plate), so only that step is dressed again when it has.
 */
function dress(): void {
  const playback = useRun.getState()
  const reader = runReader()
  if (!playback.run || !reader) {
    // Another document dropped the run and, with it, everything that was set for it.
    wornCallouts = null
    awaitArrival(false)
    return
  }
  const story = useStory.getState()
  const ui = useUI.getState()
  try {
    const { scenario, beat, beats } = onStage()
    const arrived = hasArrived()
    // Which shapes are on the stage is not asked: parts arrive by the playback (6.6).
    const wear = dressFor(useDoc.getState().doc, storyGraph(), playback.run, reader, scenario, beat, {
      beats,
      scope: sceneScope(),
      // For an audience the work is named, whatever the switch says.
      nameTag: story.settings.nameTag || ui.presenting,
      route: story.route,
      draft: story.draft,
      opening: story.opening,
      dim: story.settings.dim,
      arrived,
      // A picture, a slide or a clip of the title never says which key begins the story.
      capture: ui.exporting,
      // A movie that leaves its captions out is told without its end plate, in the Movie view as in its file
      // (its caption is left out where it is drawn: the rests stay as long as its words take to read).
      captions: filmShowsCaptions(),
    })
    const caption = captionOf(wear.caption)
    if (JSON.stringify(caption) !== JSON.stringify(playback.caption)) playback.setCaption(caption)
    const callouts = JSON.stringify(wear.callouts)
    if (callouts !== wornCallouts) {
      wornCallouts = callouts
      playback.setCallouts('story', wear.callouts)
    }
    if (JSON.stringify(wear.spotlight) !== JSON.stringify(playback.spotlight)) playback.setSpotlight(wear.spotlight)
    awaitArrival(!arrived && beat !== null && beat.index === beats.length - 1)
    lastFailure = ''
  } catch (error) {
    awaitArrival(false)
    failed('The story could not dress the stage', error)
  }
}

/* --------------------------------------------------------------------- the directed camera */

interface Plan {
  doc: ArchDocument
  beats: readonly Beat[]
  azimuth: number
  polar: number
  spatial: boolean
  projection: Projection
  width: number
  height: number
  through: boolean
  fades: boolean
  /** The room the caption takes along the bottom of the stage, in pixels. */
  room: number
  lens: Lens
  shots: Shot[]
}

/** The shots of what is on the stage, planned once and again when what they were planned for changes. */
let plan: Plan | null = null
/** Where the story left the camera; null when it has not moved it since it was given it. */
let left: CameraPose | null = null
/** The size of the stage when it was left there: the stage frames its content again by itself when it is resized. */
let leftOn = ''
/** The pose the story last sent the camera to. */
let aim: CameraPose | null = null
/** Counts the moves begun: only the latest one says where the camera was left. */
let flights = 0
/** A move of the story's is in the air. */
let flying = false
/** The step in hand waits for its diagram, or for the view to settle, before the camera goes to it. */
let awaited = false
/** The view is being switched (flat and 3D, the projection): the camera is the switch's until it has arrived. */
let switching = false
/**
 * The directed camera was given the camera as the view opened: it moves nothing until a step comes or the person
 * asks for it (the switch, the route), so that a change of view never moves the camera (16, check 27).
 */
let waiting = false

/** The size of the stage, as text to compare. */
function stageSize(): string {
  const size = bridge.root?.size
  return size ? `${size.width}x${size.height}` : ''
}

/** The fade of the layers follows the story's camera, not the person's last zoom. */
let fadeFollows = false

function followFade(on: boolean): void {
  fadeFollows = on
  setDiveFollowsCamera(on)
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

type Triple = readonly [number, number, number]

const minus = (a: Triple, b: Triple): Triple => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Triple, b: Triple): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/**
 * Whether two poses show the same picture. The point a camera looks at may slide along its line of sight
 * without the picture changing (the stage puts it back on the diagram after every move), and a parallel camera
 * shows the same from anywhere along that line: so the line of sight is compared, and where the camera stands
 * (through the lens) or its zoom and where the line passes (in parallel).
 */
export function samePicture(a: CameraPose, b: CameraPose): boolean {
  if (a.projection !== b.projection) return false
  const sightA = minus(a.target, a.position)
  const sightB = minus(b.target, b.position)
  const lengthA = Math.hypot(...sightA)
  const lengthB = Math.hypot(...sightB)
  if (!(lengthA > 1e-6) || !(lengthB > 1e-6)) return false
  // The same direction, within a twentieth of a degree.
  if (dot(sightA, sightB) / (lengthA * lengthB) < 1 - 4e-7) return false
  const apart = minus(b.position, a.position)
  if (a.projection === 'orthographic') {
    if (!(a.zoom > 0) || !(b.zoom > 0) || Math.abs(a.zoom / b.zoom - 1) > 0.002) return false
    const along = dot(apart, sightA) / lengthA
    const across = Math.sqrt(Math.max(0, dot(apart, apart) - along * along))
    // Less than two pixels to the side.
    return across * a.zoom < 2
  }
  return Math.hypot(...apart) < Math.max(lengthA, lengthB) * 0.002 + 0.01
}

/** The open diagram as a document of its own, made once for each state of the document. */
let aloneDoc: { of: ArchDocument; as: ArchDocument } | null = null

/**
 * The document the beats name their shapes in: the whole one, or, for a run of the open diagram alone, that
 * diagram as if it were the main one.
 */
function storyDocument(): ArchDocument {
  const { doc } = useDoc.getState()
  if (!useRun.getState().alone || !doc.openDiagramId) return doc
  if (aloneDoc?.of !== doc) aloneDoc = { of: doc, as: diagramAsDocument(doc, doc.openDiagramId) ?? doc }
  return aloneDoc.as
}

/** The shots for what is on the stage; null while there is no stage to plan for or the story does not hold the camera. */
function planNow(beats: readonly Beat[]): Plan | null {
  const { angle, recording } = useStory.getState()
  const size = bridge.root?.size
  if (!angle || !size || !(size.width > 0) || !(size.height > 0)) return null
  const ui = useUI.getState()
  const doc = storyDocument()
  const spatial = ui.viewMode === '3d'
  // Layers fade only in the 3D view, through the lens, with fading on; the camera goes through them only then, and not while recording.
  const fades = spatial && ui.projection === 'perspective' && ui.dive
  const through = fades && !recording
  // What a step's shapes and the names under them stay clear of: the stage's own number (6.4). The caption is
  // larger for an audience, and stands lower where nothing is under it.
  const room = captionRoom(size.height, { large: ui.presenting, bare: ui.presenting || ui.exporting || !ui.showUI })
  if (
    plan &&
    plan.doc === doc &&
    plan.beats === beats &&
    plan.azimuth === angle.azimuth &&
    plan.polar === angle.polar &&
    plan.spatial === spatial &&
    plan.projection === ui.projection &&
    plan.width === size.width &&
    plan.height === size.height &&
    plan.through === through &&
    plan.fades === fades &&
    plan.room === room
  ) {
    return plan
  }
  const lens: Lens = { spatial, projection: ui.projection, viewport: { width: size.width, height: size.height } }
  plan = {
    doc,
    beats,
    azimuth: angle.azimuth,
    polar: angle.polar,
    spatial,
    projection: ui.projection,
    width: size.width,
    height: size.height,
    through,
    fades,
    room,
    lens,
    shots: planShots(doc, beats, angle, lens, { through, fades, captionRoom: room }),
  }
  return plan
}

/** The camera is no longer the directed camera's: nothing of it moves until it is turned on again (the switch, `story.camera`). */
function letGo(): void {
  flights++
  flying = false
  awaited = false
  waiting = false
  left = null
  aim = null
  followFade(false)
  if (useStory.getState().angle !== null) useStory.setState({ angle: null })
}

/**
 * Ends a move of the story's that is in the air, where the camera is now. The core takes a camera that stands
 * still: one that goes on moving under it is, to the core, the person taking it back, and then nobody would
 * hold the camera (6.7).
 */
function halt(): void {
  const camera = bridge.camera
  if (!flying || !camera) return
  try {
    void camera.setPose(camera.getPose(), { animate: false })
  } catch (error) {
    failed('The story could not stop the camera', error)
  }
}

/** Sends the camera to a pose, eased by the stage's own move; where it lands is where the story left it. */
function fly(pose: CameraPose): void {
  const camera = bridge.camera
  if (!camera) return
  const mine = ++flights
  flying = true
  aim = pose
  const landed = (): void => {
    if (mine !== flights) return
    flying = false
    left = useStory.getState().angle !== null ? (bridge.camera?.getPose() ?? null) : null
    leftOn = stageSize()
  }
  try {
    camera.setPose(pose, { animate: !reducedMotion() }).then(landed, landed)
  } catch (error) {
    landed()
    failed('The story could not move the camera', error)
  }
}

/**
 * The camera for the step in hand, while the directed camera holds it. At the start it stays. A step in another
 * diagram than the one on the stage waits until the playback has put that diagram there and the stage is
 * steady. A camera that is not where the story left it is the person's. One driver (6.7): nothing moves while
 * the core holds the camera, in a capture, or before the first step after the view opened.
 */
function direct(): void {
  awaited = false
  watchStage()
  const camera = bridge.camera
  const story = useStory.getState()
  const playback = useRun.getState()
  if (!camera || story.angle === null || waiting || !playback.run || playback.cameraHeld || playback.followCase !== null || useUI.getState().exporting || movieDrives()) return
  try {
    const { beat, index, beats } = onStage()
    if (!beat) return
    const scope = sceneScope()
    if (beat.scope !== scope || !useDiagramTransition.getState().steady || switching) {
      awaited = true
      return
    }
    const now = camera.getPose()
    // A stage that was resized (the dock, the side panel, the interface hidden) may have framed its content again: not the person.
    if (!flying && left && leftOn !== stageSize()) startAfresh()
    if (!flying && left) {
      if (!samePicture(now, left)) {
        letGo()
        return
      }
    } else if (!flying) {
      // Given the camera just now: the story is seen from the angle the camera has, which is the person's.
      const fresh = cameraAngle()
      if (Math.abs(fresh.azimuth - story.angle.azimuth) > SAME_ANGLE || Math.abs(fresh.polar - story.angle.polar) > SAME_ANGLE) {
        useStory.setState({ angle: fresh })
      }
    }
    const made = planNow(beats)
    if (!made) return
    const { angle, route } = useStory.getState()
    const whole = route && angle ? routeShot(made.doc, beats, index, scope, angle, made.lens, { fades: made.fades, captionRoom: made.room }) : null
    const shot = whole ?? made.shots[index]
    if (!shot || shot.scope !== scope) return
    // The poses are planned for a fade that follows this camera: on before the move, and set again at every step.
    followFade(true)
    if (flying) {
      // On its way there already: the move in the air goes on.
      if (aim && samePicture(aim, shot.pose)) return
    } else if ((aim && left && samePicture(aim, shot.pose)) || samePicture(now, shot.pose)) {
      // There already (a shot that is held, the same step again): nothing moves.
      left = now
      leftOn = stageSize()
      return
    }
    fly(shot.pose)
    lastFailure = ''
  } catch (error) {
    failed('The story could not direct the camera', error)
  }
}

/** The stage's own moves (another diagram, a capture, a switch of view) are not the person's: the story starts from where they leave the camera. */
function startAfresh(): void {
  flights++
  flying = false
  left = null
  aim = null
}

/**
 * Directs the camera again once the stage has settled: it has changed size (the window, the dock, the side
 * panel, the interface hidden or shown), or the room its caption takes has.
 */
function restage(): void {
  if (restageTimer !== null) clearTimeout(restageTimer)
  restageTimer = setTimeout(() => {
    restageTimer = null
    if (open && useStory.getState().angle !== null) direct()
  }, RESTAGE_MS)
}

/**
 * The stage has another size, and is about to frame its content for it by itself: that move is not the person
 * taking the camera. What they did before it is. So whose camera it is, is settled first, while the camera is
 * still as it was on the stage of the size before: one that is not where the story left it there (a zoom, a key,
 * the view cube) is the person's, as it is when the next step comes. Otherwise the story starts afresh from
 * wherever the stage puts the camera, and goes to the step in hand once the stage has settled.
 */
function resized(was: string): void {
  if (useStory.getState().angle === null) return
  const camera = bridge.camera
  if (camera && nobodyMoves() && left && leftOn === was && !samePicture(camera.getPose(), left)) {
    letGo()
    return
  }
  startAfresh()
  restage()
}

/**
 * Only a camera that nobody else is moving says anything about the person: not one the story has in the air, nor
 * one on its way into a shape or between the flat and the 3D view, in a capture, or held by the core.
 */
function nobodyMoves(): boolean {
  const playback = useRun.getState()
  return !flying && !switching && !playback.cameraHeld && playback.followCase === null && !useUI.getState().exporting && useDiagramTransition.getState().steady
}

/** The stage whose size is watched, and what ends the watching. */
let watchedStage: { store: RootStore; stop: () => void } | null = null

/** Watches the size of the stage that is there now. A stage that mounts later is found when the camera is next directed. */
function watchStage(): void {
  const store = bridge.store
  if (watchedStage?.store === store) return
  unwatchStage()
  if (!store || typeof store.subscribe !== 'function') return
  watchedStage = {
    store,
    stop: store.subscribe((state, before) => {
      if (state.size.width !== before.size.width || state.size.height !== before.size.height) resized(`${before.size.width}x${before.size.height}`)
    }),
  }
}

function unwatchStage(): void {
  watchedStage?.stop()
  watchedStage = null
}

/** The flat view and the 3D view, or the projection, were switched: the camera is the switch's until it has arrived. */
function viewSwitched(): void {
  if (useStory.getState().angle === null) return
  startAfresh()
  switching = true
  if (switchTimer !== null) clearTimeout(switchTimer)
  switchTimer = setTimeout(() => {
    switchTimer = null
    switching = false
    if (open && useStory.getState().angle !== null) direct()
  }, SWITCH_MS)
}

/* ------------------------------------------------------------------- a told story is its own follow */

/**
 * Nothing is followed but the story. In a scenario with steps any piece of work that is followed, and in one with
 * no steps the piece the story follows anyway (the lead), is put back. Another piece of a stream stays followed,
 * and the core keeps it in view. True when a piece of work was put back.
 */
function putBackFollowed(): boolean {
  const playback = useRun.getState()
  if (playback.followCase === null || !playback.run) return false
  try {
    if (!onStage().told && playback.followCase !== leadCase(playback.run)) return false
  } catch {
    return false
  }
  playback.follow(null)
  return true
}

/**
 * A piece of work was followed while the story is told (8, the bar's Follow): it is put back, and the core is
 * asked to hold the camera on the step instead, which is what following means here (6.7).
 */
function keepOwnFollow(): boolean {
  if (!putBackFollowed()) return false
  useRun.getState().holdCamera(true)
  return true
}

/* ----------------------------------------------------------------------------- watching the stores */

function watch(): Array<() => void> {
  return [
    useRun.subscribe((state, before) => {
      // One driver (6.7): the core was asked to hold the camera (8, the bar's Follow, presenting), so the directed
      // camera lets go, and a move of its own that is in the air ends there. Not in a capture: the exporter holds
      // the camera for its clip and puts the hold back.
      if (state.cameraHeld && !before.cameraHeld && useStory.getState().angle !== null && !useUI.getState().exporting) {
        halt()
        letGo()
      }
      // Never for the playhead's time, nor for what this file itself sets.
      const followed = state.followCase !== before.followCase
      const stepped = state.beat !== before.beat
      if (!followed && !stepped && state.run === before.run && state.beats === before.beats && state.status === before.status) return
      if (state.followCase !== null && keepOwnFollow()) return
      dress()
      if (followed && state.followCase !== null) {
        // Another piece of a stream is followed, in a scenario with no steps: the core keeps it in view and the director stands down.
        flights++
        flying = false
        awaited = false
        followFade(false)
      } else if (followed) {
        startAfresh()
        direct()
      } else if (stepped) {
        // A step has come: the directed camera goes to it, also when it had waited since the view opened.
        waiting = false
        direct()
      }
    }),

    useDoc.subscribe((state, before) => {
      if (state.doc === before.doc) return
      if (state.doc.id !== before.doc.id) {
        // Another document: the run is dropped by itself, and nothing of the story before means anything now.
        if (useStory.getState().recording || useStory.getState().asking) useStory.setState({ recording: false, asking: null })
        plan = null
        awaited = false
        startAfresh()
        wantRun()
      } else if ((state.doc.openDiagramId ?? null) !== (before.doc.openDiagramId ?? null)) {
        startAfresh()
      }
      dress()
    }),

    useUI.subscribe((state, before) => {
      if ((state.gesture === 'pan' || state.gesture === 'orbit') && state.gesture !== before.gesture && useStory.getState().angle !== null) letGo()
      if (state.viewMode !== before.viewMode || state.projection !== before.projection) viewSwitched()
      if (before.exporting && !state.exporting) {
        // A capture moves the camera for itself and puts it back, and the stage ends the fade's following with it:
        // once everyone has heard that the capture is over, the fade follows the story's camera again.
        startAfresh()
        queueMicrotask(() => {
          if (open && fadeFollows && !useUI.getState().exporting) setDiveFollowsCamera(true)
        })
      }
      // Another scenario in hand; or someone presents, and the work is named for the audience; or a capture
      // begins or ends, and the title says which key begins the story only where someone can press it.
      if (state.scenarioId !== before.scenarioId || state.presenting !== before.presenting || state.exporting !== before.exporting) dress()
      // For an audience the caption is larger and takes more room: a step the directed camera holds is framed
      // for it once the stage has settled.
      if (state.presenting !== before.presenting && useStory.getState().angle !== null) restage()
    }),

    useStory.subscribe((state, before) => {
      if (state.settings.dim !== before.settings.dim) useRun.getState().setLightBeats(state.settings.dim)
      if (
        state.settings.dim !== before.settings.dim ||
        state.settings.nameTag !== before.settings.nameTag ||
        state.route !== before.route ||
        state.draft !== before.draft ||
        state.opening !== before.opening ||
        state.recording !== before.recording
      ) {
        dress()
      }
      if (state.angle === null && before.angle !== null) {
        letGo()
      } else if (state.angle !== null && before.angle === null) {
        // Turned on by the person (the switch, `story.camera`): one driver, so the core lets go of the camera;
        // then from the angle the camera has, to the step in hand.
        waiting = false
        if (useRun.getState().cameraHeld && !useUI.getState().exporting) useRun.getState().holdCamera(false)
        startAfresh()
        direct()
      } else if (state.route !== before.route) {
        // The person asked for the route, or put it out: the picture takes all of it in, or goes back to the step.
        waiting = false
        direct()
      }
    }),

    useDiagramTransition.subscribe((state, before) => {
      if (!state.steady || before.steady) return
      // The way into a shape or out of it moved the camera: that is not the person taking it.
      startAfresh()
      if (awaited) direct()
    }),
  ]
}

/**
 * Another document came onto the stage while the view is open: the view tells nothing without a run, so the
 * store is asked for one, as the shell asks when the view opens (5.3).
 */
function wantRun(): void {
  if (runTimer !== null) clearTimeout(runTimer)
  runTimer = setTimeout(() => {
    runTimer = null
    if (open) useRun.getState().ensure()
  }, RUN_AFTER_MS)
}

/* ----------------------------------------------------------------------------- entering and leaving */

/**
 * Whether the directed camera has the camera right now, asked as the view is left: it was given the camera and
 * has not let go; nothing else is followed (it stands down for another piece of a stream, whose hold is the
 * follow's); and the camera is still where the story left it. One that is somewhere else by now is the person's
 * (a zoom, a key, the view cube), as it is when the next step comes.
 */
function directs(): boolean {
  if (useStory.getState().angle === null || useRun.getState().followCase !== null) return false
  const camera = bridge.camera
  return !(camera && nobodyMoves() && left && leftOn === stageSize() && !samePicture(camera.getPose(), left))
}

/**
 * The core's hold on the camera, back as `enter` found it (2.3), for what the view itself did to it. `directing`:
 * the directed camera still had the camera when the view was left (`directs`).
 *
 * - The directed camera has the camera, so the core holds nothing: whether `enter` took the core's hold off for
 *   it or the person's switch did inside the view, a hold that was there before the view opened is on again.
 * - Nobody directs: the hold `enter` asked for, where it is still on, is off again. A camera that nobody holds
 *   then is the person's: they took it from the core or from the directed camera (a pan, an orbit, a zoom), or
 *   turned the directed camera off, and it stays theirs (6.7) though a hold was found.
 *
 * Not while someone presents: presenting holds the camera in every view (2.8, 6.7), and that hold is its own,
 * though it asked for one that was there already.
 */
function giveHoldBack(directing: boolean): void {
  if (!hold || useUI.getState().presenting) return
  const playback = useRun.getState()
  if (directing) {
    if (hold.found && !playback.cameraHeld) playback.holdCamera(true)
  } else if (hold.left && !hold.found && playback.cameraHeld) {
    playback.holdCamera(false)
  }
}

/**
 * The Story view opens (9.5): the light follows "Dim what the step does not touch", the core is asked to hold
 * the camera on the step, the stage is dressed for where the playhead is, and the stores are watched from now
 * on. Nothing here moves the camera, and no run is made: the shell asks the store for one after this (5.3).
 */
export function enter(): void {
  if (open) leave()
  open = true
  const story = useStory.getState()
  useRun.getState().setLightBeats(story.settings.dim)
  const found = useRun.getState().cameraHeld
  // A told story is its own follow: a piece of work that was followed before the view opened is put back.
  putBackFollowed()
  // One driver for the camera (6.7). The core's keeps the step in view; the directed camera has it instead only
  // where a person turned "Zoom in on each step" on, and even then it waits for the next step. Not
  // while someone presents: presenting holds the camera through the core (2.8), here as when it begins here.
  const closeIn = story.settings.closeIn && !useUI.getState().presenting
  waiting = closeIn
  useStory.setState({ angle: closeIn ? cameraAngle() : null })
  // Another piece of a stream that stays followed keeps the camera as the person has it.
  if (useRun.getState().followCase === null) useRun.getState().holdCamera(!closeIn)
  hold = { found, left: useRun.getState().cameraHeld }
  // The view's own tab comes forward in place of Design, as in the other views; the chat stays where it is, and
  // a panel that a person put away stays away (src/ui/sidePanel/away.ts).
  viewOpensOn('view')
  stops = watch()
  watchStage()
  // The view tells the step in hand: the stage goes to the diagram that step is in, as it does when a step comes
  // to it (the core's I5). A change of view moves no diagram by itself, and a person may have closed that one.
  showBeat()
  dress()
}

/**
 * The Story view closes (2.3): nothing of it is left on the stage, and nothing is watched any more. The lens,
 * the speed, the run and what is shown are never touched.
 */
export function leave(): void {
  open = false
  try {
    // A caption being typed is written before the view goes.
    commitDraft()
  } catch (error) {
    failed('The story could not keep the caption being typed', error)
  }
  for (const stop of stops.splice(0)) stop()
  unwatchStage()
  if (switchTimer !== null) clearTimeout(switchTimer)
  if (runTimer !== null) clearTimeout(runTimer)
  if (restageTimer !== null) clearTimeout(restageTimer)
  switchTimer = null
  runTimer = null
  restageTimer = null
  awaitArrival(false)
  // Asked before it is let go: whether the directed camera still has the camera says whose the camera is now.
  const directing = directs()
  useStory.setState({ recording: false, route: false, asking: null, angle: null })
  // A move of the directed camera that is in the air ends here: the camera is as it is when the view is left.
  halt()
  const playback = useRun.getState()
  playback.setCaption(null)
  playback.setCallouts('story', [])
  playback.setSpotlight(null)
  playback.setLightBeats(true)
  giveHoldBack(directing)
  hold = null
  followFade(false)
  wornCallouts = null
  lastFailure = ''
  plan = null
  aloneDoc = null
  aloneGraph = null
  awaited = false
  switching = false
  waiting = false
  startAfresh()
}
