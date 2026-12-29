import { Vector3 } from 'three'
import type { ArchDocument, ID } from '../../../model/types'
import { diagramAsDrawn } from '../drawn'
import { useUI } from '../../../store/uiStore'
import type { UIState } from '../../../store/uiStore'
import {
  diveFollowsCamera,
  diveWay,
  ghostedLayerIds,
  layersLaid,
  pinnedLayers,
  protectedLayers,
  resetDive,
  restoreDive,
  setDiveFollowsCamera,
  showLayersLaid,
  snapshotDive,
  stepDive,
  zoomEffects,
} from '../../layerDive'
import type { DiveCamera, DiveSnapshot, DiveWay, ZoomDirection } from '../../layerDive'
import { aimedLayers } from './aim'
import type { RigCamera } from './RigCamera'

/**
 * Diving through layers (docs/ARCHITECTURE.md §4.9): as the user zooms down through a stack, the layers they
 * pass turn to ghosts. The rules and the live presences live in `src/scene/layerDive.ts`; the stage is what
 * drives them, because it is the stage that knows where the camera is in each frame and, more to the point,
 * WHY it is there: the fade follows the user's own zooming and nothing else, so the rig says here when the
 * user zoomed (`noteZoom`, and `zoom` in `driveDive`) and when the camera was put somewhere by other means
 * (`cleanStart`).
 */

/** The canvas renders on demand, so the first frame after an idle spell reports the whole spell as its delta. */
const FIRST_STEP = 1 / 60
const MAX_STEP = 0.1
/** A step this long is the whole way: the layers of a diagram that has just come onto the stage do not ease in. */
const WHOLE_STEP = 1000
/** Zoom input closer together than this, in milliseconds, is one zoom: it keeps the aim it started with. */
const ZOOM_RUN_GAP = 400
/** …unless the pointer has moved further than this since, in CSS pixels: then it is aimed afresh. */
const AIM_SLOP = 6

const NO_LAYERS: ReadonlySet<ID> = new Set()
const sight = new Vector3()

let diving = false
let revealing = false
/** Nothing was fading in the last frame: whatever time has passed since, none of it was part of a fade. */
let settled = true
/** The camera was placed by something other than the user's zooming, and the fade has yet to start clean for it. */
let cleanDue = true
/** A diagram has just come onto the stage: its layers are shown as they should be at once, without easing. */
let fresh = true
/** The layers the zoom in progress leaves alone: what it is aimed at, and everything below. */
let protect: ReadonlySet<ID> = NO_LAYERS
/** The zoom in progress: its direction, when its last input came, and where it was aimed from. */
let run = { direction: 'out' as ZoomDirection, at: -Infinity, x: 0, y: 0 }
/** What an export began from: where the camera was, on which diagram, whether the fade followed it, and the fade to put back afterwards. */
type ExportFrom = Place & { diagram: string; followed: boolean; snapshot: DiveSnapshot; cleanDue: boolean }
/** While an export renders. */
let exportFrom: ExportFrom | null = null
/** Until the first frame after an export. */
let backFrom: ExportFrom | null = null
/** The first place of the way of a recording that is away from where its export began (-1: none is), read once for each way. */
let firstAway: { from: object; stood: DiveWay['stood']; at: number } | null = null
/** While a view is kept (rig/viewKept.ts): the fade the person left, to put back when the view is home. */
let keptFrom: { snapshot: DiveSnapshot; cleanDue: boolean } | null = null

let pinKey: readonly unknown[] = []
let pins: ReadonlySet<ID> = NO_LAYERS

/** The layers the user is working on (rule 3), worked out again only when something it depends on has changed. */
function pinnedNow(doc: ArchDocument, ui: UIState): ReadonlySet<ID> {
  const key = [
    doc.nodes,
    doc.edges,
    ui.selection,
    ui.editing,
    ui.gesture,
    ui.hoveredNodeId,
    ui.focusLayerIds,
    ui.tool,
    ui.placing,
    ui.activeLayerId,
    ui.pinnedLayerId,
  ]
  if (key.length !== pinKey.length || key.some((value, i) => value !== pinKey[i])) {
    pinKey = key
    pins = pinnedLayers(doc, ui)
  }
  return pins
}

let shownKey: readonly ID[] | null = null
let shownIds: ReadonlySet<ID> | null = null

/** `useUI.shownNodeIds` ("show only", §4.17) as a set, or null when everything is on the stage. */
export function shownSet(ids: readonly ID[] | null): ReadonlySet<ID> | null {
  if (ids !== shownKey) {
    shownKey = ids
    shownIds = ids ? new Set(ids) : null
  }
  return shownIds
}

export interface DiveFrame {
  /** Layers may fade at all right now: the 3D view, through the lens, with diving switched on. */
  dive: boolean
  /** The companion effect is on: lower layers stay out of sight until the user has zoomed in to them. */
  reveal: boolean
  /** The user is zooming in this frame, and which way. Nothing else fades or returns a layer. */
  zoom: ZoomDirection | null
  /** The camera is on its way somewhere it was sent (a fit, a saved view, a preset…), not by the user's zooming. */
  travelling: boolean
}

type Place = Pick<DiveCamera, 'y' | 'forwardY'>

const isAway = (from: Place, to: Place): boolean => Math.abs(to.y - from.y) > 0.5 || Math.abs(to.forwardY - from.forwardY) > 1e-3

/** Whether the camera of the recording had been away from where the export began by the moment that is shown. */
function wentAway(from: Place, { stood, upTo }: DiveWay): boolean {
  if (firstAway?.from !== from || firstAway.stood !== stood) firstAway = { from, stood, at: stood.findIndex((place) => isAway(from, place)) }
  return firstAway.at !== -1 && firstAway.at < upTo
}

/**
 * An export that takes the camera to another height or tilt is flying a path of its own (a dive, a fitted
 * frame): the fade follows it from there on. One that leaves the camera be, or only turns it, shows the stage as
 * it is. Of a recording in which the view went out this is asked anew for each moment, of the way of its camera
 * up to there: a moment that is pulled to shows the layers as one that is played to.
 */
function followExport(from: NonNullable<typeof exportFrom>, camera: Place): void {
  const way = diveWay()
  const follows = way ? from.followed || wentAway(from, way) : diveFollowsCamera() || isAway(from, camera)
  if (follows === diveFollowsCamera()) return
  setDiveFollowsCamera(follows)
  if (!follows) restoreDive(from.snapshot)
}

/** Where the fade is read from: the camera, and while a recording shows the view out at a neighbour the place it went out from, so the layers stay as they stood. */
function readFrom(camera: Place): Place {
  const way = diveWay()
  return exportFrom && way?.out ? way.stood[way.upTo - 1] : camera
}

/**
 * Advances the dive by one frame. Call after the camera has been placed for the frame and before anything
 * draws: shapes, connectors, packets and sheets read the presences in their own frame callbacks. Where a recording
 * that is shown says how strong each layer was, that is shown and nothing is read from the camera.
 */
export function driveDive(camera: RigCamera, frame: DiveFrame, delta: number): void {
  // The zoom aims by what runs on this stage, as the fade does: on the stage of a reader neither effect.
  const on = zoomEffects(frame)
  diving = on.dive
  revealing = on.reveal
  const ui = useUI.getState()
  const doc = diagramAsDrawn()
  const strengths = exportFrom && layersLaid()
  if (strengths) {
    fresh = false
    settled = true
    if (showLayersLaid(doc, strengths)) camera.invalidate()
    return
  }
  const live: Place = { y: camera.active.position.y, forwardY: camera.forward(sight).y }
  // The fade depends on how large a layer looks, so it needs the lens: its field of view and the stage's shape.
  const lens = camera.active as { fov?: number; aspect?: number }
  const optics =
    typeof lens.fov === 'number' ? { tanHalfFov: Math.tan((lens.fov * Math.PI) / 360), aspect: lens.aspect } : {}

  if (exportFrom) followExport(exportFrom, live)
  // Whoever took the camera for the export puts it back: nobody was sent anywhere, and the fade is as it was left.
  else if (backFrom && !frame.travelling && !isAway(backFrom, live)) cleanDue = backFrom.cleanDue
  backFrom = null

  const whole = fresh
  // Rule 6: nothing fades or returns while a shape explodes or collapses. The diagram that comes onto the stage
  // half way through starts out as it should look, though.
  const frozen = ui.diagramTransition !== null && !whole
  const step = whole ? WHOLE_STEP : Math.min(delta, settled ? FIRST_STEP : MAX_STEP)
  const moving = stepDive(doc, { ...readFrom(live), ...optics }, on, step, {
    zoom: frame.zoom,
    clean: cleanDue,
    pinned: pinnedNow(doc, ui),
    protect,
    frozen,
  })
  if (!frozen) {
    // While the camera is still travelling the reveal keeps being read from where it is: it is set for where
    // the move ends.
    if (!frame.travelling) cleanDue = false
    if (whole) fresh = false
  }
  settled = !moving
  // The store compares before it publishes, so this costs nothing while the set stays the same. Not during a
  // capture: the layers a clip dives through are not ones the user left, and the selection must outlive it.
  if (!exportFrom) ui.setGhostLayers(ghostedLayerIds())
  if (moving) camera.invalidate()
}

/**
 * The camera was placed by something other than the user's zooming (rule 2): a fit, a saved view, a preset, the
 * switch between the flat and the 3D view, another diagram. Every layer is solid again, and stays so until the
 * user zooms in. An export's own camera moves are not the stage's: they leave the stage's fade alone. Nor are
 * the moves that go out from a view that is kept: the layers are as the person left them, out and home.
 */
export function cleanStart(): void {
  if (exportFrom || keptFrom) return
  cleanDue = true
  protect = NO_LAYERS
  run.at = -Infinity
}

/** What is on the stage: the document and the diagram of it. */
function diagramNow(): string {
  const { id, openDiagramId } = diagramAsDrawn()
  return JSON.stringify([id, openDiagramId ?? null])
}

/** The fade of the stage is this one, at once. */
function putBack(snapshot: DiveSnapshot): void {
  restoreDive(snapshot)
  settled = true
  useUI.getState().setGhostLayers(ghostedLayerIds())
}

/**
 * Another document or another diagram came onto the stage: nothing of the old one's fading carries over. Where a
 * recording ended in another diagram and the one it began from comes back, its layers are as the person left them.
 */
export function forgetDive(): void {
  if (backFrom?.diagram === diagramNow()) {
    fresh = false
    putBack(backFrom.snapshot)
    return
  }
  resetDive()
  settled = true
  cleanDue = true
  fresh = true
  backFrom = null
  protect = NO_LAYERS
  run.at = -Infinity
  useUI.getState().setGhostLayers([])
}

/**
 * The user is zooming (wheel, pinch, zoom keys and buttons), toward or about a client position. A zoom-in that
 * starts with the pointer over a shape, a connector or a name tab of a solid layer is a closer look at that
 * thing: its layer and every layer below are left alone for that zoom (rule 4). One that starts anywhere else
 * dives, and lets go of the layer the user last made active (`useUI.pinnedLayerId`).
 */
export function noteZoom(camera: RigCamera, direction: ZoomDirection, clientX: number, clientY: number): void {
  const now = performance.now()
  const same = direction === run.direction && now - run.at < ZOOM_RUN_GAP && Math.hypot(clientX - run.x, clientY - run.y) <= AIM_SLOP
  run.at = now
  if (same) return
  run = { direction, at: now, x: clientX, y: clientY }
  protect = NO_LAYERS
  if (direction !== 'in' || !(diving || revealing) || exportFrom) return
  const ui = useUI.getState()
  const doc = diagramAsDrawn()
  const aimed = aimedLayers(camera, doc, clientX, clientY, ghostLayers(), shownSet(ui.shownNodeIds))
  protect = protectedLayers(doc, aimed)
  if (ui.pinnedLayerId !== null && !aimed.includes(ui.pinnedLayerId)) ui.setPinnedLayer(null)
}

/** A capture began: remember the stage's fade, and where the camera was, for `exportEnded`. */
export function exportBegan(camera: RigCamera): void {
  if (exportFrom) return
  exportFrom = { y: camera.active.position.y, forwardY: camera.forward(sight).y, diagram: diagramNow(), followed: diveFollowsCamera(), snapshot: snapshotDive(), cleanDue }
}

/** The capture is over: whatever its camera did to the layers, the stage's own fade is back, at once. */
export function exportEnded(): void {
  if (!exportFrom) return
  setDiveFollowsCamera(false)
  putBack(exportFrom.snapshot)
  cleanDue = exportFrom.cleanDue
  backFrom = exportFrom
  exportFrom = null
  firstAway = null
}

/** A view is kept: remember the stage's fade for `keptViewHome`. Once: the fade of the first view is the one that comes back. */
export function keptViewBegan(): void {
  keptFrom ??= { snapshot: snapshotDive(), cleanDue }
}

/** The kept view is home: the layers the person had zoomed down through are ghosts again, at once. */
export function keptViewHome(): void {
  if (!keptFrom) return
  putBack(keptFrom.snapshot)
  cleanDue = keptFrom.cleanDue
  keptFrom = null
}

/** The kept view is dropped where the camera was sent: that place is the person's now, and the fade starts clean there, as after any fit. */
export function keptViewLetGo(): void {
  if (!keptFrom) return
  keptFrom = null
  cleanStart()
}

/** True while layers fade as the camera passes them: zooming then has to be able to carry the camera through. */
export function isDiving(): boolean {
  return diving
}

/** The layers that are ghosts in this frame: see-through, and nothing on them is aimed at or picked. */
export function ghostLayers(): ReadonlySet<ID> {
  const ids = ghostedLayerIds()
  return ids.length > 0 ? new Set(ids) : NO_LAYERS
}
