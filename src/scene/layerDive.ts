import { homeLoopsOf } from '../model/homeLoop'
import { layerHeights } from '../model/layerRoom'
import { asDrawn } from '../model/stageGaps'
import { storeyRuns, storeySpan } from '../model/storey'
import type { ArchDocument, ID, Layer } from '../model/types'
import { easedStrength } from './layerEase'
import { stageIsAReaders } from './readersStage'
import { stackSheet } from './stage/sheets/sheetBox'
import { stepBackShare } from './stage/sheets/stepBack'

/**
 * Diving through layers (docs/ARCHITECTURE.md §4.9).
 *
 * In the 3D view, as the camera zooms in on a stack of layers from above, the upper layers fade to ghosts one
 * after another so the layer underneath comes into view: "like in a game where the camera goes through a
 * character". Each layer has a PRESENCE from 1 (solid) to 0 (ghost). The layers that stand on one storey
 * (model/storey.ts) lie at one height: they fade and appear together, and every rule here goes by storey.
 *
 * This file is the single source of truth: pure functions for the target presences, the rules that keep the
 * fade out of the way of work (it is LATCHED to the user's own zooming, see `DiveLatch`), plus the live, eased
 * values that meshes read every frame. The stage drives it (`stepDive` in a frame callback); shapes, connectors,
 * packets and sheets multiply their opacity by `presenceOpacity(layerId)`.
 *
 * THE CUT is one more thing that says a layer is not there (`setLayerCut`): with a cut at a layer, every layer
 * of the storeys above its storey is taken off the stage, in the flat view as in 3D, as if its eye were closed
 * (the layers that stand beside it on its own storey stay: model/storey.ts). It is
 * part of every answer here (the presences, what is a ghost, what is not drawn, which layers the fade ranks),
 * so whatever reads this file follows it without a line of its own.
 */

/** Opacity of fully ghosted content: faint enough to see through, present enough to keep one's bearings. */
export const GHOST_OPACITY = 0.1

/** Below this presence a layer counts as ghosted: it ignores the pointer and casts no shadow. */
export const GHOST_THRESHOLD = 0.5

/**
 * Slack on either side of `GHOST_THRESHOLD`: a layer becomes a ghost below `GHOST_THRESHOLD - GHOST_SLACK` and
 * stops being one above `GHOST_THRESHOLD + GHOST_SLACK`, so it does not flicker in and out at the boundary.
 */
export const GHOST_SLACK = 0.08

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

export interface DiveCamera {
  /** World height of the camera. */
  y: number
  /** Y component of the camera's unit forward vector: −1 looking straight down, 0 level, positive looking up. */
  forwardY: number
  /** Tangent of half the camera's vertical field of view. Defaults to a 35° lens. */
  tanHalfFov?: number
  /** Viewport width divided by height. Defaults to 1.5. */
  aspect?: number
}

const DEFAULT_TAN_HALF_FOV = Math.tan((35 * Math.PI) / 360)
const DEFAULT_ASPECT = 1.5

/**
 * When a layer fades, measured by how big its sheet looks: its COVERAGE is the sheet's size divided by the size
 * of the view at the sheet's distance (1 = the sheet exactly fills the view, 2 = twice as big as the view).
 *
 * The top layer starts to fade as soon as it begins to overflow the view and is a ghost soon after, so the layer
 * underneath is revealed while the picture is still zoomed well out: the fading starts early, so that the
 * layer underneath can be seen without zooming far in.
 * Each layer further down needs `rankGain` times more zoom before it fades in turn, which leaves a wide range of
 * zoom in which that layer is solid and alone: room to look at it closely before diving on.
 */
export const DIVE = {
  /** Coverage at which the top-most layer starts to fade. */
  start: 1.05,
  /** Coverage at which the top-most layer is fully a ghost. */
  end: 1.35,
  /** How much more zoom each layer further down needs. */
  rankGain: 1.6,
} as const

interface Optics {
  tanHalfFov: number
  aspect: number
}

/**
 * The sheet size that matters for coverage at a given aspect ratio: the distance at which a sheet of this size
 * exactly fills the view is `fill / (2 · tanHalfFov)`.
 */
function sheetFill(doc: ArchDocument, optics: Optics): number {
  const rect = stackSheet(doc)
  return Math.max((rect.maxX - rect.minX) / optics.aspect, rect.maxZ - rect.minZ)
}

/* ------------------------------------------- the cut: one layer and those beneath it, and nothing above */

/** How long the layers above a cut take to go, and to come back when it is taken away, in milliseconds. */
export const CUT_MS = 150

const NO_CUT: ReadonlySet<ID> = new Set()

/** The layer the cut is at; null while there is none. */
let cutAt: ID | null = null
/** The layers the cut takes away: the ones of the storeys above `cutAt` in the stack as it was last seen. */
let cutAway: ReadonlySet<ID> = NO_CUT
/** The stack `cutAway` was read from. */
let cutStack: readonly Layer[] | null = null
/** The layers set aside on this page (`useUI.asideLayerIds`): taken off the stage with the layers above the cut. */
let aside: ReadonlySet<ID> = NO_CUT
/** How much of a layer the cut leaves, 1 (all of it) … 0 (not there). A layer that is absent is all there. */
const cutLeft = new Map<ID, number>()
/** When the cut was last set or stepped, on the clock of `clock()`. */
let cutSeen = 0

/** The time the cut goes by: the wall's, not the frames', so that it takes `CUT_MS` however slowly frames come. */
function clock(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

/**
 * The layers a cut at `layerId` takes away: every layer of the storeys above the storey of that layer, shown or
 * hidden, in the order of the stack (`doc.layers` runs bottom → top). The layers of its own storey stay, so the
 * answer is the same at each of them. None with no cut, and none when that layer is not in the stack. Pure.
 */
export function layersAboveCut(doc: Pick<ArchDocument, 'layers'>, layerId: ID | null): ID[] {
  if (layerId === null) return []
  const index = doc.layers.findIndex((l) => l.id === layerId)
  return index < 0 ? [] : doc.layers.slice(storeySpan(doc.layers, index).to).map((l) => l.id)
}

/**
 * Puts the cut at a layer, or takes it away with null. From this moment the layers above it count as not there
 * (`isLayerGhosted`, `isLayerUnrevealed`) and fade out over `CUT_MS` as `stepDive` is called; with null they
 * count as there at once and fade back in. Nothing of the document is read but its stack, and nothing is written.
 */
export function setLayerCut(doc: Pick<ArchDocument, 'layers'>, layerId: ID | null, now: number = clock()): void {
  cutAt = layerId
  cutStack = doc.layers
  cutAway = takenAway(doc)
  cutSeen = now
}

/**
 * Sets layers aside, or brings them all back with an empty list: from this moment they count as not there and
 * fade as the layers above a cut do. `layerCut()` still answers the cut alone.
 */
export function setLayersAside(doc: Pick<ArchDocument, 'layers'>, ids: readonly ID[], now: number = clock()): void {
  aside = ids.length > 0 ? new Set(ids) : NO_CUT
  cutStack = doc.layers
  cutAway = takenAway(doc)
  cutSeen = now
}

/** True when the layer is one of those set aside on this page: off the stage whatever the cut is. */
export function isLayerSetAside(layerId: ID): boolean {
  return aside.has(layerId)
}

/** What is taken off the stage: the layers above the cut, with the layers set aside. */
function takenAway(doc: Pick<ArchDocument, 'layers'>): ReadonlySet<ID> {
  const away = [...layersAboveCut(doc, cutAt), ...doc.layers.filter((l) => aside.has(l.id)).map((l) => l.id)]
  return away.length > 0 ? new Set(away) : NO_CUT
}

/** The layer the cut is at, or null. */
export function layerCut(): ID | null {
  return cutAt
}

/** True when the cut has taken this layer off the stage. */
export function isLayerCutAway(layerId: ID): boolean {
  return cutAway.has(layerId)
}

/** Ids of the layers the cut has taken off the stage, in no particular order. */
export function cutLayerIds(): ID[] {
  return [...cutAway]
}

/**
 * The document as the cut leaves it: the layers it takes away marked as not shown, for whoever works from
 * `layer.visible` (a fit that frames what is on the stage). The very same document while nothing is cut away.
 */
export function withoutCut<T extends Pick<ArchDocument, 'layers'>>(doc: T): T {
  if (!doc.layers.some((l) => l.visible && cutAway.has(l.id))) return doc
  return { ...doc, layers: doc.layers.map((l) => (l.visible && cutAway.has(l.id) ? { ...l, visible: false } : l)) }
}

/**
 * The layers that are on the stage (shown, and not taken away by the cut) by storey, the lowest storey first,
 * each in the order of the stack. A storey is a run of the WHOLE stack, so one whose first layer is hidden is
 * still one storey; a storey with no layer on the stage is left out.
 */
function storeysOnStage(doc: ArchDocument): Layer[][] {
  return storeyRuns(doc.layers)
    .map((run) => run.filter((l) => l.visible && !cutAway.has(l.id)))
    .filter((run) => run.length > 0)
}

/**
 * Moves the layers toward what the cut asks of them, by the clock. Returns true while one is still on its way.
 * The stack may have changed under the cut (a layer added above it, a reorder): what is above it is read again.
 */
function stepCut(doc: ArchDocument, now: number): boolean {
  if (doc.layers !== cutStack) {
    cutStack = doc.layers
    cutAway = takenAway(doc)
  }
  const step = Math.max(0, now - cutSeen) / CUT_MS
  cutSeen = now
  if (cutAway.size === 0 && cutLeft.size === 0) return false
  let moving = false
  const seen = new Set<ID>()
  for (const layer of doc.layers) {
    seen.add(layer.id)
    const target = cutAway.has(layer.id) ? 0 : 1
    const current = cutLeft.get(layer.id) ?? 1
    if (current === target) continue
    const next = target < current ? Math.max(target, current - step) : Math.min(target, current + step)
    if (next >= 1) cutLeft.delete(layer.id)
    else cutLeft.set(layer.id, next)
    if (next !== target) moving = true
  }
  for (const id of [...cutLeft.keys()]) if (!seen.has(id)) cutLeft.delete(id)
  return moving
}

/**
 * The storeys on the stage whose layers can fade (another storey on the stage lies underneath), the top-most
 * first, and each from its last layer: the stack read from the top, as it always was.
 */
function fadingStoreys(doc: ArchDocument): Layer[][] {
  return storeysOnStage(doc)
    .slice(1)
    .reverse()
    .map((run) => run.reverse())
}

/**
 * For every layer that can fade: the distances from the camera (along the view axis) at which it starts to fade
 * and at which it is fully a ghost. The layers of one storey have the same two, so they fade together; the rank
 * counts the storeys on the stage from the top. Layers that never fade are absent. For camera-path planners.
 */
export function fadeDistances(
  doc: ArchDocument,
  optics: { tanHalfFov?: number; aspect?: number } = {},
): Map<ID, { start: number; end: number }> {
  const o: Optics = { tanHalfFov: optics.tanHalfFov ?? DEFAULT_TAN_HALF_FOV, aspect: optics.aspect ?? DEFAULT_ASPECT }
  const fill = sheetFill(doc, o)
  const out = new Map<ID, { start: number; end: number }>()
  fadingStoreys(doc).forEach((storey, rank) => {
    const gain = DIVE.rankGain ** rank
    const start = fill / (2 * o.tanHalfFov * DIVE.start * gain)
    const end = fill / (2 * o.tanHalfFov * DIVE.end * gain)
    for (const layer of storey) out.set(layer.id, { start, end })
  })
  return out
}

/**
 * How much of the effect the tilt of the view lets through: 0 looking along the sheets (within about 9° of
 * level) or up, 1 once the view is tilted about 27° down. Diving is something you do from above.
 */
export function diveSteepness(camera: Pick<DiveCamera, 'forwardY'>): number {
  return smoothstep(0.15, 0.45, -camera.forwardY)
}

/**
 * Distance from the camera to a layer's plane along the view axis (not straight down); 0 once the camera is below it.
 * The plane is where the drawing puts the layer: room under a layer on the stage brings it nearer the camera and
 * must not fade it or the layers that ride on it. The heights are asked once for all the layers of a call.
 */
function distancesFrom(doc: ArchDocument, camera: DiveCamera): (layerId: ID) => number {
  const drawn = asDrawn(doc)
  const heights = layerHeights(drawn, drawn.settings.layerSpacing)
  return (layerId) => {
    const height = camera.y - (heights.get(layerId) ?? 0)
    return height <= 0 ? 0 : height / -camera.forwardY
  }
}

/**
 * The part of the fade that zooming decides: how solid each layer is for how large its sheet looks from this
 * camera (1 solid … 0 ghost), leaving the tilt of the view out. Pure. This is what the user's zooming latches
 * (`latchFade`); the tilt is applied live on top of it.
 */
export function zoomTargets(doc: ArchDocument, camera: DiveCamera): Map<ID, number> {
  const out = new Map<ID, number>()
  for (const layer of doc.layers) out.set(layer.id, 1)
  // Looking level or up there is no "from above" to measure, and a collapsed stack has nothing to dive through.
  if (!(camera.forwardY < 0) || doc.settings.layerSpacing <= 0) return out
  const distanceTo = distancesFrom(doc, camera)
  for (const [id, band] of fadeDistances(doc, camera)) out.set(id, smoothstep(band.end, band.start, distanceTo(id)))
  return out
}

/**
 * Target presence of every layer for a camera pose: the plain rule, a function of where the camera is and
 * nothing else. Pure. It is what a camera path that flies through the layers gets (an exporter), and what the
 * stage's latched fade is made of.
 * - Only visible layers with a visible layer on a storey underneath can fade (those of the lowest storey never do).
 * - Looking down: a layer fades as it grows past the view (see `DIVE`), and is a ghost once the camera is below
 *   it. Looking level, nearly level, or up, nothing fades.
 */
export function presenceTargets(doc: ArchDocument, camera: DiveCamera): Map<ID, number> {
  const steep = diveSteepness(camera)
  const out = zoomTargets(doc, camera)
  for (const [id, solid] of out) out.set(id, 1 - steep * (1 - solid))
  return out
}

/** The part of the reveal that zooming decides (see `zoomTargets`): 1 = shown, 0 = not there. Pure. */
export function revealZoomTargets(doc: ArchDocument, camera: DiveCamera): Map<ID, number> {
  const out = new Map<ID, number>()
  for (const layer of doc.layers) out.set(layer.id, 1)
  if (!(camera.forwardY < 0) || doc.settings.layerSpacing <= 0) return out
  const bands = fadeDistances(doc, camera)
  const distanceTo = distancesFrom(doc, camera)
  const storeys = storeysOnStage(doc).reverse() // top-most first
  for (let i = 1; i < storeys.length; i++) {
    // The layers of a storey lie at one height and fade at one zoom: any of them speaks for the storey.
    const above = storeys[i - 1][0]
    const band = bands.get(above.id)
    if (!band) continue
    const shown = 1 - smoothstep(band.end, band.start, distanceTo(above.id))
    for (const layer of storeys[i]) out.set(layer.id, shown)
  }
  return out
}

/**
 * Target "revealed" amount of every layer for a camera pose, for the REVEAL option: lower layers come into
 * view one by one, the next only when the camera is zoomed in deep enough, like the fog of war in a game,
 * only without a fog. 1 = shown, 0 = not there at all. The plain rule, like `presenceTargets`.
 *
 * Looking down from above, only the layers of the top storey on the stage are shown at first. Each layer below
 * appears exactly as the storey above it reaches the zoom at which it would fade (see `DIVE`), every layer of a
 * storey at once: with fading on as well, one storey hands over to the next; with fading off, the lower layers
 * simply turn up underneath. Looking along the sheets, everything is shown.
 */
export function revealTargets(doc: ArchDocument, camera: DiveCamera): Map<ID, number> {
  const steep = diveSteepness(camera)
  const out = revealZoomTargets(doc, camera)
  for (const [id, shown] of out) out.set(id, 1 - steep * (1 - shown))
  return out
}

/* ------------------------------------------------- the latch: fading follows the user's zooming (§4.9) */

export type ZoomDirection = 'in' | 'out'

const NO_LAYERS: ReadonlySet<ID> = new Set()

/**
 * One step of the user's zooming applied to the fade that is latched (rule 1). Pure: returns the new latch.
 * Zooming in can only fade a layer (never bring one back), and leaves the layers in `keep` exactly as they are
 * (pinned layers, the layers a zoom is aimed at, and what lies below either: rules 3 and 4). Zooming out can
 * only bring layers back.
 * A layer the latch has not seen yet is solid.
 */
export function latchFade(
  previous: ReadonlyMap<ID, number>,
  wanted: ReadonlyMap<ID, number>,
  direction: ZoomDirection,
  keep: ReadonlySet<ID> = NO_LAYERS,
): Map<ID, number> {
  const out = new Map<ID, number>()
  for (const [id, want] of wanted) {
    const was = previous.get(id) ?? 1
    if (direction === 'in') out.set(id, keep.has(id) ? was : Math.min(was, want))
    else out.set(id, Math.max(was, want))
  }
  return out
}

/**
 * The same for the reveal, which runs the other way: zooming in can only bring further layers into view,
 * zooming out can only take them out again (never the ones in `keep`). A layer the latch has not seen is shown.
 */
export function latchReveal(
  previous: ReadonlyMap<ID, number>,
  wanted: ReadonlyMap<ID, number>,
  direction: ZoomDirection,
  keep: ReadonlySet<ID> = NO_LAYERS,
): Map<ID, number> {
  const out = new Map<ID, number>()
  for (const [id, want] of wanted) {
    const was = previous.get(id) ?? 1
    if (direction === 'in') out.set(id, Math.max(was, want))
    else out.set(id, keep.has(id) ? was : Math.min(was, want))
  }
  return out
}

/** What `pinnedLayers` reads of the editor's state (a slice of `useUI`). */
export interface PinState {
  selection: { nodeIds: readonly ID[]; edgeIds: readonly ID[] }
  editing: { type: 'node' | 'edge' | 'amount' | 'loop'; id: ID } | null
  gesture: string | null
  hoveredNodeId?: ID | null
  focusLayerIds: readonly ID[]
  tool: string
  placing: unknown
  activeLayerId: ID
  pinnedLayerId: ID | null
}

/**
 * The layers that are solid and revealed whatever the zoom (rule 3), because the user is working on them: the
 * layers of the selection (shapes, and both ends of selected connectors), of the label being edited and of a
 * gesture in progress, the layers in focus, the active layer while a tool other than Select is armed or a
 * shape is being placed, and the layer the user last made active on purpose. Pure.
 */
export function pinnedLayers(doc: ArchDocument, ui: PinState): Set<ID> {
  const out = new Set<ID>()
  const node = (id: ID | null | undefined) => {
    const layerId = id ? doc.nodes[id]?.layerId : undefined
    if (layerId) out.add(layerId)
  }
  const edge = (id: ID) => {
    const e = doc.edges[id]
    if (!e) return
    node(e.source.nodeId)
    node(e.target.nodeId)
  }
  // A loop whose text is typed holds the layers of its two shapes.
  const loop = (id: ID) => {
    const typed = homeLoopsOf(doc).find((one) => one.id === id)
    node(typed?.home)
    node(typed?.end)
  }
  ui.selection.nodeIds.forEach(node)
  ui.selection.edgeIds.forEach(edge)
  if (ui.editing?.type === 'node') node(ui.editing.id)
  else if (ui.editing?.type === 'loop') loop(ui.editing.id)
  // The text of a connector and the amount of a band hold the layers of the connector's two ends.
  else if (ui.editing) edge(ui.editing.id)
  for (const id of ui.focusLayerIds) out.add(id)
  if (ui.pinnedLayerId) out.add(ui.pinnedLayerId)
  // A gesture that moves the camera is not work on a layer.
  const working = ui.gesture !== null && ui.gesture !== 'pan' && ui.gesture !== 'orbit'
  if (working) node(ui.hoveredNodeId)
  if (working || ui.tool !== 'select' || ui.placing) out.add(ui.activeLayerId)
  return out
}

/**
 * The layers a zoom-in leaves alone because it is aimed at something on them (rule 4): every layer of the storey
 * of the highest of the given layers, and of the storeys beneath. Pure. "Zoom at a thing to look at it, zoom at
 * a gap to go through."
 */
export function protectedLayers(doc: ArchDocument, aimed: readonly ID[]): Set<ID> {
  let top = -1
  doc.layers.forEach((layer, index) => {
    if (aimed.includes(layer.id)) top = Math.max(top, index)
  })
  return new Set(doc.layers.slice(0, top < 0 ? 0 : storeySpan(doc.layers, top).to).map((l) => l.id))
}

/** Whether a layer counts as a ghost, given whether it did a moment ago (rule 5: hysteresis). Pure. */
export function ghostNext(wasGhost: boolean, presence: number): boolean {
  return presence < (wasGhost ? GHOST_THRESHOLD + GHOST_SLACK : GHOST_THRESHOLD - GHOST_SLACK)
}

/**
 * How one frame of the stage treats the fade. Everything is optional: with none of it set, the frame changes
 * nothing but the easing toward what is already latched (a pan, an orbit, an edit, a resize).
 */
export interface DiveLatch {
  /** The user is zooming in this frame (wheel, pinch, keys, buttons), and which way: the targets are recomputed. */
  zoom?: ZoomDirection | null
  /**
   * The camera was put somewhere by something other than the user's zooming (rule 2: a fit, a saved view, a
   * preset, 2D ↔ 3D, another diagram): every layer is solid again, and the reveal is set from where the camera is.
   */
  clean?: boolean
  /** Layers that are solid and revealed whatever the zoom (`pinnedLayers`). */
  pinned?: ReadonlySet<ID>
  /** Layers this zoom-in leaves alone (`protectedLayers`). */
  protect?: ReadonlySet<ID>
  /** Nothing fades or returns at all (rule 6: a shape is exploding or collapsing). */
  frozen?: boolean
}

/* ---------------------------------------------------------------- live state */

/** How solid each layer is on account of the dive (1 … 0 = ghost). */
const fade = new Map<ID, number>()
/** How far each layer has been revealed (1 … 0 = not there). */
const shown = new Map<ID, number>()
/** What the user's zooming has asked of the fade so far (the latch; a layer that is absent is solid). */
let fadeGoal = new Map<ID, number>()
/** The same for the reveal (a layer that is absent is shown). */
let shownGoal = new Map<ID, number>()
/** The reveal has been set from a camera since it was switched on. */
let revealSet = false
/** Layers that count as ghosts, and as not revealed yet: decided with hysteresis, so kept from frame to frame. */
const ghosts = new Set<ID>()
const waiting = new Set<ID>()
/** The last frame that stepped the two: when it was, and where they ease to (null: they stand). Null until a drawing that came has had its first. */
let stepped: { at: number; easesTo: { fade: ReadonlyMap<ID, number> | null; shown: ReadonlyMap<ID, number> | null } | null } | null = null
/** An exporter is flying its own camera path: the fade follows the camera, wherever it is put. */
let following = false

/**
 * Current presence of a layer, 1 (fully there) … 0 (a ghost, not yet revealed, or taken away by the cut): the
 * dive, the reveal and the cut combined. Cheap: call it every frame.
 */
export function layerPresence(layerId: ID): number {
  return (fade.get(layerId) ?? 1) * (shown.get(layerId) ?? 1) * (cutLeft.get(layerId) ?? 1)
}

/**
 * Opacity multiplier for content on a layer: 1 when solid, `GHOST_OPACITY` when it has faded to a ghost under
 * the camera, and 0 when it has not been revealed yet or the cut has taken it away. Less for a moment while the
 * layer steps back for another that was asked for in the flat view (stage/sheets/stepBack.ts): that lowers this
 * number alone, never `layerPresence`, so a layer that stepped back is no ghost.
 */
export function presenceOpacity(layerId: ID): number {
  const f = fade.get(layerId)
  const ghost = f === undefined ? 1 : GHOST_OPACITY + (1 - GHOST_OPACITY) * f
  return ghost * (shown.get(layerId) ?? 1) * (cutLeft.get(layerId) ?? 1) * stepBackShare(layerId)
}

/**
 * True when the layer is (mostly) a ghost, (mostly) not revealed yet, or taken away by the cut: its content
 * should ignore the pointer and cast no shadow.
 */
export function isLayerGhosted(layerId: ID): boolean {
  return ghosts.has(layerId) || waiting.has(layerId) || cutAway.has(layerId)
}

/**
 * True when the layer is not drawn at all, so that nothing of it (its name tab included) is there to point at:
 * it is waiting to be revealed, or the cut has taken it away (`isLayerCutAway` tells the two apart). A layer
 * that has faded to a ghost is still drawn, faintly, and is not this.
 */
export function isLayerUnrevealed(layerId: ID): boolean {
  return waiting.has(layerId) || cutAway.has(layerId)
}

/** Ids of the layers that are currently ghosted, not yet revealed or cut away, in no particular order. */
export function ghostedLayerIds(): ID[] {
  return [...new Set([...ghosts, ...waiting, ...cutAway])]
}

/**
 * Ids of the layers that are not drawn at all: waiting to be revealed, or taken away by the cut (a subset of
 * `ghostedLayerIds`; `cutLayerIds` are the second kind).
 */
export function unrevealedLayerIds(): ID[] {
  return cutAway.size === 0 ? [...waiting] : [...new Set([...waiting, ...cutAway])]
}

function ease(live: Map<ID, number>, doc: ArchDocument, targets: Map<ID, number> | null, seconds: number): boolean {
  let moving = false
  const seen = new Set<ID>()
  for (const layer of doc.layers) {
    seen.add(layer.id)
    const target = targets?.get(layer.id) ?? 1
    const current = live.get(layer.id) ?? 1
    if (current === target) continue
    const next = easedStrength(current, target, seconds)
    if (next !== target) moving = true
    live.set(layer.id, next)
  }
  for (const id of [...live.keys()]) if (!seen.has(id)) live.delete(id)
  return moving
}

/** Brings a set of ghosts up to date with the live values, with hysteresis; forgets layers that are gone. */
function classify(set: Set<ID>, live: Map<ID, number>, doc: ArchDocument): void {
  const seen = new Set<ID>()
  for (const layer of doc.layers) {
    seen.add(layer.id)
    if (ghostNext(set.has(layer.id), live.get(layer.id) ?? 1)) set.add(layer.id)
    else set.delete(layer.id)
  }
  for (const id of [...set]) if (!seen.has(id)) set.delete(id)
}

/** Layers on the stage below the top-most storey: the ones the reveal can keep out of sight. */
function revealableLayers(doc: ArchDocument): Set<ID> {
  if (doc.settings.layerSpacing <= 0) return new Set()
  return new Set(
    storeysOnStage(doc)
      .slice(0, -1)
      .flatMap((storey) => storey.map((l) => l.id)),
  )
}

/** The two effects of zooming: layers fade as the camera zooms through them, lower layers appear as it zooms in. */
export interface ZoomEffects {
  dive: boolean
  reveal: boolean
}

const NEITHER: ZoomEffects = { dive: false, reveal: false }

/**
 * Which of the effects that are switched on run on this stage. On the stage of a reader neither does, ever: a
 * reader has no switch for them, so no layer fades or stays out of sight because they zoomed. The cut is no
 * effect of zooming and stands there as anywhere.
 */
export function zoomEffects(switchedOn: ZoomEffects): ZoomEffects {
  return stageIsAReaders() ? NEITHER : switchedOn
}

/**
 * Advances the live presences toward their targets. Call once per rendered frame with the frame `delta`.
 * `enabled` says which effects are on: `dive` (layers fade as the camera zooms through them) and `reveal`
 * (lower layers appear as the camera zooms in); a plain boolean means the dive alone. An effect that is off
 * (2D view, orthographic camera, switched off by the user, or the stage of a reader: `zoomEffects`) eases every
 * layer back to fully there.
 * Returns true while anything is still moving, so the caller can keep the canvas rendering.
 *
 * WITHOUT `latch` the fade follows the camera: the targets are the plain rule for the camera it is given
 * (`presenceTargets`, `revealTargets`), in every call. That is what a camera path that flies through the
 * layers wants.
 *
 * WITH `latch` (the stage, for the editor's own camera) the fade follows the user's zooming and nothing else
 * (docs/ARCHITECTURE.md §4.9, rules 1 to 6): the targets only change in a call that says the user is zooming,
 * in the direction they are zooming, and never for a pinned or protected layer; a clean start makes every
 * layer solid; tilting toward level still brings everything back, since that is read from the camera each time.
 *
 * THE CUT (`setLayerCut`) is stepped here as well, whatever is on or off and in the flat view too: the layers
 * above it go in `CUT_MS` and come back in `CUT_MS`, by the clock `now` (the wall's unless it is given), and
 * while it stands they are no part of the stack the fade and the reveal rank.
 */
export function stepDive(
  doc: ArchDocument,
  camera: DiveCamera,
  enabled: boolean | ZoomEffects,
  delta: number,
  latch?: DiveLatch,
  now: number = clock(),
): boolean {
  const on = zoomEffects(typeof enabled === 'boolean' ? { dive: enabled, reveal: false } : enabled)
  let fadeTargets: Map<ID, number> | null = null
  let shownTargets: Map<ID, number> | null = null
  const cutting = stepCut(doc, now)

  if (!latch || following) {
    // Where the camera has been taken is where a later latched step carries on from.
    fadeGoal = on.dive ? zoomTargets(doc, camera) : new Map()
    shownGoal = on.reveal ? revealZoomTargets(doc, camera) : new Map()
    revealSet = on.reveal
    fadeTargets = on.dive ? presenceTargets(doc, camera) : null
    shownTargets = on.reveal ? revealTargets(doc, camera) : null
  } else {
    if (latch.frozen) {
      stepped = { at: now, easesTo: null }
      return cutting
    }
    const steep = diveSteepness(camera)
    const pinned = latch.pinned ?? NO_LAYERS

    if (on.dive) {
      if (latch.clean) fadeGoal = new Map()
      if (latch.zoom) {
        // A dive stops at a layer that is being worked on: what lies under a solid layer cannot be seen through
        // it, so it is left alone as well, like the layers under what a zoom is aimed at.
        const keep = new Set([...protectedLayers(doc, [...pinned]), ...(latch.protect ?? NO_LAYERS)])
        fadeGoal = latchFade(fadeGoal, zoomTargets(doc, camera), latch.zoom, keep)
      }
      const canFade = new Set(fadingStoreys(doc).flatMap((storey) => storey.map((l) => l.id)))
      fadeTargets = new Map()
      for (const layer of doc.layers) {
        // Pinning a layer, or leaving it on the lowest storey in view, brings it back for good: only a later
        // zoom-in fades it again.
        if (pinned.has(layer.id) || !canFade.has(layer.id) || doc.settings.layerSpacing <= 0) fadeGoal.delete(layer.id)
        else fadeTargets.set(layer.id, 1 - steep * (1 - (fadeGoal.get(layer.id) ?? 1)))
      }
    } else {
      fadeGoal = new Map()
    }

    if (on.reveal) {
      if (latch.clean || !revealSet) shownGoal = revealZoomTargets(doc, camera)
      else if (latch.zoom) shownGoal = latchReveal(shownGoal, revealZoomTargets(doc, camera), latch.zoom, pinned)
      revealSet = true
      const canWait = revealableLayers(doc)
      shownTargets = new Map()
      for (const layer of doc.layers) {
        if (pinned.has(layer.id) || !canWait.has(layer.id)) shownGoal.delete(layer.id)
        else shownTargets.set(layer.id, 1 - steep * (1 - (shownGoal.get(layer.id) ?? 1)))
      }
    } else {
      shownGoal = new Map()
      revealSet = false
    }
  }

  const fading = ease(fade, doc, fadeTargets, delta)
  const revealing = ease(shown, doc, shownTargets, delta)
  stepped = { at: now, easesTo: { fade: fadeTargets, shown: shownTargets } }
  classify(ghosts, fade, doc)
  classify(waiting, shown, doc)
  return fading || revealing || cutting
}

/**
 * Makes every layer fully there at once (a new document, a different diagram, the 2D view without animation).
 * A cut that stands is not taken away by this: the layers above it are simply gone at once, with no fade.
 */
export function resetDive(): void {
  fade.clear()
  shown.clear()
  fadeGoal = new Map()
  shownGoal = new Map()
  revealSet = false
  ghosts.clear()
  waiting.clear()
  stepped = null
  cutLeft.clear()
  for (const id of cutAway) cutLeft.set(id, 0)
}

/**
 * For an exporter that flies its own camera path through the layers (a video that dives): while this is on,
 * the stage's fade follows the camera wherever it is put, by the plain rule, instead of the user's zooming.
 * The stage switches it off, and puts its own fade back, when the capture ends (`useUI.exporting` goes false).
 */
export function setDiveFollowsCamera(on: boolean): void {
  following = on
}

export function diveFollowsCamera(): boolean {
  return following
}

/**
 * The way of the camera in a recording in which the view went out to a neighbour (src/export/viewOut.ts reads it
 * from the recording and lays it for each moment). The moments at which the view was out are left out of it, so
 * the last place is where the camera stands, or where it stood before the view went out.
 */
export interface DiveWay {
  readonly stood: readonly Pick<DiveCamera, 'y' | 'forwardY'>[]
  /** How many of them the moment that is shown has reached. */
  readonly upTo: number
  /** The view is out at a neighbour, or on its way home. */
  readonly out: boolean
}

let way: DiveWay | null = null

/** Lays the way of the camera up to the moment that the stage shows; null takes it back. */
export function setDiveWay(next: DiveWay | null): void {
  way = next
}

export function diveWay(): DiveWay | null {
  return way
}

/** Everything about the fade as it is right now, to put back later (`restoreDive`). */
export interface DiveSnapshot {
  fade: Map<ID, number>
  shown: Map<ID, number>
  fadeGoal: Map<ID, number>
  shownGoal: Map<ID, number>
  revealSet: boolean
  ghosts: ID[]
  waiting: ID[]
}

export function snapshotDive(): DiveSnapshot {
  return {
    fade: new Map(fade),
    shown: new Map(shown),
    fadeGoal: new Map(fadeGoal),
    shownGoal: new Map(shownGoal),
    revealSet,
    ghosts: [...ghosts],
    waiting: [...waiting],
  }
}

/** Puts the fade back exactly as it was when the snapshot was taken, at once (after an export's own camera path). */
export function restoreDive(snapshot: DiveSnapshot): void {
  resetDive()
  for (const [id, v] of snapshot.fade) fade.set(id, v)
  for (const [id, v] of snapshot.shown) shown.set(id, v)
  fadeGoal = new Map(snapshot.fadeGoal)
  shownGoal = new Map(snapshot.shownGoal)
  revealSet = snapshot.revealSet
  for (const id of snapshot.ghosts) ghosts.add(id)
  for (const id of snapshot.waiting) waiting.add(id)
  stepped = { at: clock(), easesTo: null }
}

/* ------------------------------------------------- how strong each layer is, for a recording */

/**
 * How strong one layer is drawn: how solid the fade of the zoom leaves it and how far the view has revealed it, and
 * where each of the two is easing to. Every number is from 0 to 1. The cut is no part of it.
 */
export interface LayerStrength {
  readonly layer: ID
  readonly fade: number
  readonly fadeTo: number
  readonly shown: number
  readonly shownTo: number
}

/** Each layer that is not simply whole, and when the stage came to this, on the clock of the page. */
export interface StrengthsNow {
  readonly at: number
  readonly strengths: readonly LayerStrength[]
}

/** How strong the layers stand now; null from where a drawing comes to the stage until its first frame. */
export function layerStrengths(): StrengthsNow | null {
  if (!stepped) return null
  const { at, easesTo } = stepped
  const strengths: LayerStrength[] = []
  for (const layer of new Set([...fade.keys(), ...shown.keys()])) {
    const [solid, seen] = [fade.get(layer) ?? 1, shown.get(layer) ?? 1]
    const [fadeTo, shownTo] = easesTo ? [easesTo.fade?.get(layer) ?? 1, easesTo.shown?.get(layer) ?? 1] : [solid, seen]
    if (Math.min(solid, fadeTo, seen, shownTo) < 1) strengths.push({ layer, fade: solid, fadeTo, shown: seen, shownTo })
  }
  return { at, strengths }
}

let laid: readonly LayerStrength[] | null = null

/** Lays how strong the layers of a recording were at the moment that the stage shows; null takes it back. A layer that is not named is whole. */
export function setLayersLaid(next: readonly LayerStrength[] | null): void {
  laid = next
}

export function layersLaid(): readonly LayerStrength[] | null {
  return laid
}

/**
 * Stands in for `stepDive` in a picture of a recording: the layers are as strong as they were laid, at once, and
 * neither the camera nor the picture before has a say. A layer that the drawing does not hold is passed over. The cut
 * is stepped as ever. Returns true while it moves.
 */
export function showLayersLaid(doc: ArchDocument, strengths: readonly LayerStrength[], now: number = clock()): boolean {
  for (const live of [fade, shown, ghosts, waiting]) live.clear()
  const held = new Set(doc.layers.map(({ id }) => id))
  for (const { layer, fade: solid, fadeTo, shown: seen, shownTo } of strengths) {
    if (!held.has(layer)) continue
    fade.set(layer, solid)
    shown.set(layer, seen)
    // On its way back to whole a layer was a ghost until it is past the slack.
    if (ghostNext(fadeTo > solid, solid)) ghosts.add(layer)
    if (ghostNext(shownTo > seen, seen)) waiting.add(layer)
  }
  return stepCut(doc, now)
}
