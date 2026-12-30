import { quoted } from '../api/labelSaid'
import { asideSaid, NAMED_IN_WINDOW, SETTLE_MS } from '../api/view'
import type { UiPan, UiViewpoint, UiZoom, ViewCamera, ViewState, ViewpointSaid } from '../api/view'
import { untoast } from '../commands/context'
import { ORBIT_STEP, PAN_STEP, ZOOM_STEP } from '../commands/defs/view'
import { nodeCenter } from '../model/geometry'
import { homeLoopsOf, ringOf } from '../model/homeLoop'
import { connectorIn, shapeIn } from '../model/neighbours'
import type { ArchDocument, ID, Layer } from '../model/types'
import { bridge, worldToScreen } from '../scene/bridge'
import { layersAboveCut } from '../scene/layerDive'
import { ISO_AZIMUTH, ISO_POLAR, MAX_POLAR } from '../scene/stage/constants'
import { cutLayerOf, pinCut } from '../scene/stage/sheets/layerCut'
import { apartOnStage } from '../store/apartOnStage'
import { useDoc } from '../store/docStore'
import { hiddenByPerson, useUI } from '../store/uiStore'
import { handNow } from './hand'

/**
 * What an agent does with the person's view beyond a fit, so that it can zoom in, go
 * to an area and hide layers: a step of zoom or a percent, a step sideways or round, a layer
 * as an area, a layer set aside with nothing saved; and what the page says of its camera and its window. The
 * actions themselves are applied in ./uiActions.ts, which asks here.
 */

/** Which way one step goes, sideways or round, in the screen's directions (as the arrow keys of src/commands/defs/view.ts). */
const STEP_WAYS: Record<UiPan, { x: number; y: number }> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, up: { x: 0, y: -1 }, down: { x: 0, y: 1 } }

/**
 * One step of zoom as the person's key takes it, or to the percent the status bar shows. A drawing that still
 * turns at its opening stops turning first, so the zoom stays.
 */
export function zoomView(zoom: UiZoom): void {
  const camera = bridge.camera
  if (!camera) return
  bridge.endTurn?.()
  if (zoom === 'in') camera.zoomBy(ZOOM_STEP)
  else if (zoom === 'out') camera.zoomBy(1 / ZOOM_STEP)
  else camera.zoomTo(zoom)
}

/** One step sideways, as the person's arrow key takes it. */
export function panView(way: UiPan): void {
  const { x, y } = STEP_WAYS[way]
  bridge.camera?.panBy(x * PAN_STEP, y * PAN_STEP)
}

const DEG = Math.PI / 180
/** The two angles a view is looked from, as the rig counts them, in radians: round the drawing, and down from straight above. */
interface Angles {
  azimuth: number
  polar: number
}
const VIEWPOINTS: ReadonlyArray<Angles & { id: UiViewpoint }> = [
  { id: 'top', azimuth: 0, polar: 0 },
  { id: 'front', azimuth: 0, polar: Math.PI / 2 },
  { id: 'side', azimuth: Math.PI / 2, polar: Math.PI / 2 },
  { id: 'iso', azimuth: ISO_AZIMUTH, polar: ISO_POLAR },
]

/** The angles a camera looks from; straight above, where it stands on what it looks at. */
function anglesOf(camera: Pick<ViewCamera, 'position' | 'target'>): Angles {
  const [x, y, z] = camera.position.map((at, i) => at - camera.target[i])
  const length = Math.hypot(x, y, z)
  return length === 0 ? { azimuth: 0, polar: 0 } : { azimuth: Math.atan2(x, z), polar: Math.acos(Math.min(1, Math.max(-1, y / length))) }
}

/** A step up or down that would turn the view by less than this, in radians, turns nothing: the view is at its top or its bottom. */
const AT_END = 0.01 * DEG
/** Where the next step round is counted from while the camera still glides to it and its pose lags: where the step before it of the same list goes, or the viewpoint that the action names. Null: from where the camera stands. */
let stepsFrom: Angles | null = null
/** Where the last step round of an agent sent the view: while the camera looks from there, an agent turned it. */
let agentTurnedTo: Angles | null = null

/** The next step round is counted anew: from a viewpoint that the camera was just sent to, else from where it stands. Said at each list of an agent, and where an action moves the camera another way. */
export function stepsBegin(viewpoint?: UiViewpoint): void {
  stepsFrom = VIEWPOINTS.find((one) => one.id === viewpoint) ?? null
}

/** One step round the 3D view, as the person's key takes it. Where the view is at its top for a step up, or at its bottom for a step down, nothing turns and that end is said. */
export function orbitView(way: UiPan): 'top' | 'bottom' | null {
  const camera = bridge.camera
  if (!camera) return null
  const { x, y } = STEP_WAYS[way]
  const from = stepsFrom ?? anglesOf(camera.getPose())
  const to = { azimuth: from.azimuth + x * ORBIT_STEP * DEG, polar: Math.min(MAX_POLAR, Math.max(0, from.polar + y * ORBIT_STEP * DEG)) }
  if (y !== 0 && Math.abs(to.polar - from.polar) < AT_END) return y < 0 ? 'top' : 'bottom'
  camera.orbitBy(x * ORBIT_STEP, y * ORBIT_STEP)
  stepsFrom = to
  agentTurnedTo = to
  return null
}

/** Why a layer gives no shape to frame; null for one that is on the stage. */
function offStage(layer: Layer, aside: readonly ID[]): string | null {
  if (!layer.visible) return 'is hidden'
  return aside.includes(layer.id) ? 'is hidden here' : null
}

/**
 * Of the shapes a command names, those that are not on a layer set aside on this page; each that is, is said
 * (`leftOut`): it is not on the stage, so it is neither selected nor flown to. What is said goes back to the
 * agent: a label and a layer's name stand in it as every answer says a name (`quoted`).
 */
export function shapesNotAside(doc: ArchDocument, ids: readonly ID[]): { shapes: ID[]; leftOut: string[] } {
  const aside = useUI.getState().asideLayerIds
  const there = ids.filter((id) => shapeIn(doc.nodes, id))
  const away = there.filter((id) => aside.includes(doc.nodes[id].layerId))
  return { shapes: there.filter((id) => !away.includes(id)), leftOut: away.map((id) => `${quoted(doc.nodes[id].label || id)} is on a layer hidden here`) }
}

/**
 * The shapes an area names: those of `fit` that are not on a layer set aside, with the shapes of `layers` that
 * are on the stage. A layer with no shape, hidden or set aside gives none and is said (`leftOut`).
 */
export function shapesOfArea(doc: ArchDocument, fit: readonly ID[], layers: readonly ID[]): { shapes: ID[]; leftOut: string[] } {
  const aside = useUI.getState().asideLayerIds
  const named = shapesNotAside(doc, fit)
  const shapes = new Set(named.shapes)
  const leftOut = named.leftOut
  for (const id of layers) {
    const layer = doc.layers.find((one) => one.id === id)
    if (!layer) continue
    const own = Object.values(doc.nodes).filter((node) => node.layerId === id)
    const why = offStage(layer, aside) ?? (own.length === 0 ? 'has no shapes' : null)
    if (why !== null) leftOut.push(`${quoted(layer.name)} ${why}`)
    else for (const node of own) shapes.add(node.id)
  }
  return { shapes: [...shapes], leftOut }
}

/**
 * The layers that are on the stage of this window, bottom to top: the eye open, not set aside, not above "Show
 * this layer and those beneath" and in the focus where one stands.
 */
export function layersOnStage(doc: ArchDocument): Layer[] {
  const ui = useUI.getState()
  const aboveCut = layersAboveCut(doc, cutLayerOf(ui, doc))
  const inFocus = (id: ID) => ui.focusLayerIds.length === 0 || ui.focusLayerIds.includes(id)
  return doc.layers.filter((layer) => offStage(layer, ui.asideLayerIds) === null && !aboveCut.includes(layer.id) && inFocus(layer.id))
}

/** The layer nearest to this one in the stack that is on the stage (`layersOnStage`). At the same distance the one beneath; null where none is left. */
function nearestOnStage(doc: ArchDocument, from: ID): ID | null {
  const at = doc.layers.findIndex((layer) => layer.id === from)
  // Bottom to top, and the sort keeps that order among layers that are as near.
  const there = layersOnStage(doc)
    .map((layer) => ({ layer, far: Math.abs(doc.layers.indexOf(layer) - at) }))
    .sort((a, b) => a.far - b.far)
  return there[0]?.layer.id ?? null
}

/**
 * Lets go of what is selected on layers that went (a shape on one, a connector with an end on one, the picked
 * loop that passes one) and, where the layer in hand went, carries on with the nearest layer on the stage: no
 * key removes or moves what nobody sees, and the next shape lands where it is seen. It is the page's own step,
 * not a pick: no layer is pinned by it.
 */
function leaveLayers(doc: ArchDocument, went: readonly ID[]): void {
  const ui = useUI.getState()
  const stays = (shape: ID) => {
    const held = shapeIn(doc.nodes, shape)
    return !!held && !went.includes(held.layerId)
  }
  const nodeIds = ui.selection.nodeIds.filter(stays)
  const edgeIds = ui.selection.edgeIds.filter((id) => {
    const held = connectorIn(doc.edges, id)
    return !!held && stays(held.source.nodeId) && stays(held.target.nodeId)
  })
  const picked = homeLoopsOf(doc).find((loop) => loop.id === ui.pickedHomeLoopId)
  const hand = went.includes(ui.activeLayerId) ? nearestOnStage(doc, ui.activeLayerId) : null
  const lessSelected = nodeIds.length < ui.selection.nodeIds.length || edgeIds.length < ui.selection.edgeIds.length
  if (lessSelected) useUI.setState({ selection: { nodeIds, edgeIds } })
  if (picked && !ringOf(picked).every(stays)) useUI.setState({ pickedHomeLoopId: null })
  if (hand !== null) useUI.setState({ activeLayerId: hand })
}

/**
 * An agent sets these layers aside on this page, in place of what agents set aside before (an empty list brings
 * those back), and the page says so where layers went. A layer that the person hid themselves stays hidden and
 * stays the person's, named here or not (`hiddenByPersonNamed` names those).
 * What was selected on a layer that goes is let go before this returns, and the layer in hand is one that is
 * seen (`leaveLayers`); a layer that was aside already, and one that comes back, change neither.
 */
export function setLayersAside(ids: readonly ID[]): void {
  const ui = useUI.getState()
  const { doc } = useDoc.getState()
  const byPerson = hiddenByPerson(ui)
  const aside = doc.layers.filter((layer) => ids.includes(layer.id) || byPerson.includes(layer.id))
  const newly = aside.filter((layer) => !ui.asideLayerIds.includes(layer.id))
  ui.setLayersAside(
    aside.map((layer) => layer.id),
    byPerson,
  )
  if (newly.length > 0) {
    leaveLayers(
      doc,
      newly.map((layer) => layer.id),
    )
    const message = asideSaid(newly.map((layer) => layer.name))
    ui.toast(message)
    saidHidden.push({ message, ids: newly.map((layer) => layer.id) })
  }
}

/**
 * Cuts the stack at a layer, as the person's own command pins it, and then lets go of what the cut took off the
 * stage, as for a hide: the cut stands first, so the layer that comes into hand is one that it leaves. A layer in
 * hand that still shows stays in hand.
 */
export function layCut(at: ID): void {
  const { doc } = useDoc.getState()
  pinCut(at)
  leaveLayers(doc, layersAboveCut(doc, at))
}

/** The names of the layers that the person hid on this page themselves, in the layers' own order: of every layer, or of these alone. */
export function hiddenByPersonNamed(among?: readonly ID[]): string[] {
  const theirs = new Set(hiddenByPerson(useUI.getState()))
  const asked = among === undefined ? undefined : new Set(among)
  return useDoc
    .getState()
    .doc.layers.filter((layer) => theirs.has(layer.id) && (asked === undefined || asked.has(layer.id)))
    .map((layer) => layer.name)
}

/**
 * The person hides these layers on this page themselves: they join what is hidden here and stay through an
 * agent's hide. What was selected on a layer that goes is let go and the layer in hand is one that is seen, as
 * for an agent's hide; nothing is said, because the person saw their own hand do it.
 */
export function hideLayersAsPerson(ids: readonly ID[]): void {
  const ui = useUI.getState()
  const { doc } = useDoc.getState()
  const named = doc.layers.filter((layer) => ids.includes(layer.id)).map((layer) => layer.id)
  const newly = named.filter((id) => !ui.asideLayerIds.includes(id))
  // In the layers' own order, as an agent's hide lays the set: the same layers hidden are the same list.
  const aside = doc.layers.filter((layer) => ui.asideLayerIds.includes(layer.id) || named.includes(layer.id)).map((layer) => layer.id)
  ui.setLayersAside(aside, [...hiddenByPerson(ui), ...named])
  if (newly.length > 0) leaveLayers(doc, newly)
}

/** These layers leave what is hidden here, whoever hid them, in one change of the store: each hearer hears it once, however many come back. */
function leaveAside(back: ReadonlySet<ID>): void {
  const ui = useUI.getState()
  const stay = ui.asideLayerIds.filter((id) => !back.has(id))
  if (stay.length < ui.asideLayerIds.length) ui.setLayersAside(stay, hiddenByPerson(ui))
}

/** A layer comes back from the set, whoever hid it (its row of the list was pressed, or a shape on it was picked). */
export function bringLayerBack(id: ID): void {
  leaveAside(new Set([id]))
}

/**
 * Brings these layers back where they are hidden on this page, whoever hid them, and leaves every other layer
 * as it is. Returns the names of those whose eye is closed in the drawing itself: this never changes the
 * drawing, so they are not seen for all that.
 */
export function bringLayersBack(ids: readonly ID[]): string[] {
  const asked = new Set(ids)
  const named = useDoc.getState().doc.layers.filter((layer) => asked.has(layer.id))
  leaveAside(new Set(named.map((layer) => layer.id)))
  return named.filter((layer) => !layer.visible).map((layer) => layer.name)
}

/** The messages that say layers are hidden here and are not taken down yet, each with the layers that it names. */
const saidHidden: Array<{ message: string; ids: readonly ID[] }> = []

// A message that says a layer is hidden here does not outlive the hiding: when one of its layers is back, by
// whatever way, it is taken down whole. The list on the stage says which layers are still hidden. Two layers of
// one name are said in the same words, which the page shows once: those words stay up while a message that is
// not over says them, so a message goes by the layers that it was said for.
useUI.subscribe((state, prev) => {
  if (state.asideLayerIds === prev.asideLayerIds) return
  const aside = new Set(state.asideLayerIds)
  const over = new Set(saidHidden.filter((said) => said.ids.some((id) => !aside.has(id))))
  if (over.size === 0) return
  const stands = saidHidden.filter((said) => !over.has(said))
  saidHidden.length = 0
  for (const said of stands) saidHidden.push(said)
  const stillSaid = new Set(stands.map((said) => said.message))
  for (const message of new Set([...over].map((said) => said.message))) if (!stillSaid.has(message)) untoast(message)
})

// Layers set aside are those of the diagram on the stage: another document, or a diagram inside a shape, has its
// own layers (often with the same ids), so nothing stays aside when the stage is given to another diagram.
useDoc.subscribe((state, prev) => {
  if (state.doc.id === prev.doc.id && state.doc.openDiagramId === prev.doc.openDiagramId) return
  useUI.getState().setLayersAside([])
})

/** Two directions are the same viewpoint when they are no further apart than this, in degrees. */
const SAME_VIEWPOINT = 1.5

/** The unit vector from what a camera looks at toward the camera, for a viewpoint's two angles (as the rig's `orbitOffset`). */
function toward({ azimuth, polar }: Angles): [number, number, number] {
  return [Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)]
}

/** Whether a camera looks from two angles, as near as one viewpoint is told from another. Never for a camera that stands on what it looks at. */
function looksFrom(camera: Pick<ViewCamera, 'position' | 'target'>, angles: Angles): boolean {
  const offset = camera.position.map((at, i) => at - camera.target[i])
  const length = Math.hypot(...offset)
  if (length === 0) return false
  const way = toward(angles)
  const cos = offset.reduce((sum, part, i) => sum + (part / length) * way[i], 0)
  return Math.acos(Math.min(1, Math.max(-1, cos))) / DEG <= SAME_VIEWPOINT
}

/** Which of the four viewpoints a camera looks from; `'free'` for a view that was turned to none of them. */
export function viewpointOf(camera: Pick<ViewCamera, 'position' | 'target'>): ViewpointSaid {
  return VIEWPOINTS.find((one) => looksFrom(camera, one))?.id ?? 'free'
}

const round = (value: number): number => Math.round(value * 10) / 10

/** The shapes that are on the stage of this page: on a shown layer that is not set aside, and among what "show only" shows. */
function shapesOnStage(doc: ArchDocument): ID[] {
  const { asideLayerIds, shownNodeIds } = useUI.getState()
  const shownLayers = new Set(doc.layers.filter((layer) => layer.visible && !asideLayerIds.includes(layer.id)).map((layer) => layer.id))
  return Object.values(doc.nodes)
    .filter((node) => shownLayers.has(node.layerId) && (shownNodeIds === null || shownNodeIds.includes(node.id)))
    .map((node) => node.id)
}

/** How many of the shapes on the stage have their middle in the window, and which, while they are few. */
function inWindow(doc: ArchDocument): ViewState['inWindow'] {
  const canvas = bridge.root?.gl?.domElement?.getBoundingClientRect()
  if (!canvas) return undefined
  const onStage = shapesOnStage(doc)
  const drawn = apartOnStage(doc)
  const seen = onStage.filter((id) => {
    const at = worldToScreen(nodeCenter(drawn, drawn.nodes[id]))
    return at !== null && !at.behind && at.x >= canvas.left && at.x <= canvas.right && at.y >= canvas.top && at.y <= canvas.bottom
  })
  return { shapes: seen.length, of: onStage.length, ...(seen.length <= NAMED_IN_WINDOW ? { ids: seen } : {}) }
}

/**
 * What this page says of its camera, its window, the layers set aside and the person's hand. Nothing where the
 * stage is not up (before the canvas is, and where a page has none): the report then reads as it did.
 */
export function viewSeen(): Partial<ViewState> {
  const camera = bridge.camera
  if (!camera || !bridge.root) return {}
  const doc = useDoc.getState().doc
  const pose = camera.getPose()
  const said: ViewCamera = { position: [round(pose.position[0]), round(pose.position[1]), round(pose.position[2])], target: [round(pose.target[0]), round(pose.target[1]), round(pose.target[2])], projection: pose.projection, zoom: Math.round(pose.zoom * 1000) / 1000 }
  const within = inWindow(doc)
  const viewpoint = viewpointOf(pose)
  return {
    zoom: Math.round(camera.getZoomPercent()),
    viewpoint,
    ...(viewpoint === 'free' && agentTurnedTo !== null && looksFrom(pose, agentTurnedTo) ? { turnedBy: 'agent' as const } : {}),
    camera: said,
    hiddenHere: [...useUI.getState().asideLayerIds],
    ...(within === undefined ? {} : { inWindow: within }),
    hand: handNow(),
    seen: typeof document === 'undefined' || (document.visibilityState === 'visible' && document.hasFocus()),
  }
}

/** What a report says of the window: what is on the stage and picked there, the diagram that is open, the camera and what it has in view. */
const windowOf = ({ selection, shown, focusLayers, activeLayer, openDiagram, viewMode, zoom, viewpoint, turnedBy, camera, hiddenHere, inWindow }: ViewState): Partial<ViewState> => ({ selection, shown, focusLayers, activeLayer, openDiagram, viewMode, zoom, viewpoint, ...(turnedBy === undefined ? {} : { turnedBy }), camera, hiddenHere, inWindow })

/** The window as the last report said it, and the one that the reports keep to (`keepWindow`); null while they say the window as it is. */
let windowSaid: Partial<ViewState> | null = null
let windowKept: Partial<ViewState> | null = null

/**
 * A stop of a recorded run is about to bring its shape into view (src/ui/breakpoints/onStop.ts). The stage moves
 * for the person; the reports keep the window that they said last, through stop after stop, so that a recorded
 * run moves nothing in them.
 */
export function keepWindow(): void {
  windowKept ??= windowSaid
}

/** The window changes by the person's hand or by an action that an agent asks: from here the reports say it as it is. */
export function letWindowGo(): void {
  windowKept = null
}

/** A report as it leaves the page: with the window that is kept, while a recorded run is on the stage; else as it is, the window noted. */
export function withWindowKept(view: ViewState, recorded: boolean): ViewState {
  if (recorded && windowKept) return { ...view, ...windowKept }
  windowKept = null
  windowSaid = windowOf(view)
  return view
}

/**
 * Resolves when the camera has stood still for a few frames (true), or after `SETTLE_MS` while it still moves
 * (false): then a page says what it shows.
 */
export function viewSettled(): Promise<boolean> {
  const camera = bridge.camera
  if (!camera || typeof requestAnimationFrame !== 'function') return Promise.resolve(true)
  const STILL_FRAMES = 4
  return new Promise((resolve) => {
    let over = false
    const end = (still: boolean): void => {
      over = true
      clearTimeout(timer)
      resolve(still)
    }
    const timer = setTimeout(() => end(false), SETTLE_MS)
    let last = JSON.stringify(camera.getPose())
    let still = 0
    const look = (): void => {
      if (over) return
      const now = JSON.stringify(camera.getPose())
      still = now === last ? still + 1 : 0
      last = now
      if (still < STILL_FRAMES) requestAnimationFrame(look)
      else end(true)
    }
    requestAnimationFrame(look)
  })
}

/** How long a key, a button or the wheel is given to begin the camera's move before its rest is believed. */
export const MOVE_BEGINS_MS = 300
/** How many times at the most a camera that does not come to rest is looked at again (about six seconds): one that follows a run never rests. */
const REST_LOOKS = 6

/** Who is told when the camera has come to rest after something that may have moved it. */
const restHeard = new Set<() => void>()
let moves = 0
let watching = false

/**
 * Something may have moved the camera (a person's key, button or wheel; an agent's list that asked for no
 * report): when it has come to rest, whoever listens is told, once for a burst of moves. A page says its
 * camera and its window only in a report, and no store hears the camera: without this an agent that asks
 * what the person sees is told the view from before their last zoom.
 */
export async function viewMayMove(): Promise<void> {
  moves++
  if (watching || !bridge.camera || restHeard.size === 0) return
  watching = true
  let seen: number
  let still: boolean
  let looks = REST_LOOKS
  do {
    await new Promise((resolve) => setTimeout(resolve, MOVE_BEGINS_MS))
    seen = moves
    still = await viewSettled()
  } while ((seen !== moves || !still) && --looks > 0)
  watching = false
  for (const rested of restHeard) rested()
}

/** Hears the camera come to rest after a move (`viewMayMove`); returns how to stop hearing. */
export function onViewRest(rested: () => void): () => void {
  restHeard.add(rested)
  return () => restHeard.delete(rested)
}

// What a person moves the view with, heard once for the page and before anything else hears it: a key (zoom, a
// step sideways, a viewpoint), a button that comes up (a drag of the view, a press on the view cube or a
// command's button) and the wheel. At an event, never at a frame.
if (typeof window !== 'undefined') {
  const moved = (): void => {
    letWindowGo()
    void viewMayMove()
  }
  window.addEventListener('keydown', moved, true)
  window.addEventListener('pointerup', moved, true)
  window.addEventListener('wheel', moved, { capture: true, passive: true })
}
