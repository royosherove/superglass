import { footprintBounds, footprintCorners, nodeBaseY, snap } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { isNodeEditable, layerById, layerElevation } from '../model/layers'
import { phaseOfNew } from '../model/phases'
import type { ArchDocument, EdgeItem, ID, Layer, NodeItem, Vec2 } from '../model/types'
import { bridge, screenToPlane, stagePoint, worldToScreen } from '../scene/bridge'
import { slideToReveal } from '../scene/interaction/reveal'
import { edgeResponds } from '../scene/interaction/rules'
import { edgeUnderFloor, underFloorOf } from '../scene/stage/sheets/floorView'
import { apartOnStage } from '../store/apartOnStage'
import { useDoc } from '../store/docStore'
import { isEdgeShown, isLayerInert, isLayerOutOfFocus, isNodeShown, selectedEdges, selectedNodes } from '../store/selectors'
import { useUI } from '../store/uiStore'
import { NAME_ROOM_ALONE, shortName } from '../ui/phases/words'
import { heldSelection, holdingSelection } from './hold'
import { shortcutLabel } from './registry'
import { goingSelected } from './selectedByGoing'

/**
 * What commands need to know about "right now": the document, the selection, where new things go.
 * Small imperative helpers shared by the command definitions; none of them holds state.
 */

export function currentDoc(): ArchDocument {
  return useDoc.getState().doc
}

/**
 * The phase a new shape or connector comes in with, as the store's own makers ask it (`addNode`, `addEdge`): the
 * phase a person has in hand; absent where none is in hand or it is the first. For a maker that writes its shape
 * or its connector itself: what is drawn while a phase is in hand comes in with it, whatever the road.
 */
export function phaseForNew(): ID | undefined {
  const store = useDoc.getState()
  return phaseOfNew(store.doc, undefined, store.phaseForNew)
}

/** A command's shortcut for use inside a sentence: " (⇧H)" or an empty string when it has none. */
export function keyHint(commandId: string): string {
  const label = shortcutLabel(commandId)
  return label ? ` (${label})` : ''
}

/**
 * Shows a toast, unless the very same message is already on screen: a held key or an impatient second press
 * should not stack copies of one sentence.
 */
export function toast(message: string, tone?: 'info' | 'success' | 'error', action?: string): void {
  const ui = useUI.getState()
  if (ui.toasts.some((t) => t.message === message)) return
  ui.toast(message, tone, action === undefined ? undefined : { action })
}

/** Who is told the words of a message that is taken back: the page, which may still show one the store has let go of (src/ui/Toasts.tsx). */
export const takenBackHearers = new Set<(message: string) => void>()

/** Takes a message back by its words, if it is still up: what was said of something that is over goes with it. */
export function untoast(message: string): void {
  const ui = useUI.getState()
  for (const up of ui.toasts) {
    if (up.message === message) ui.dismissToast(up.id)
  }
  for (const tell of takenBackHearers) tell(message)
}

/* --------------------------------------------------------------- selection */

export { selectedEdges, selectedNodes }

/** The selected shapes that may be changed: not locked, and on a visible, unlocked layer. */
export function editableSelection(): NodeItem[] {
  const doc = currentDoc()
  return selectedNodes().filter((node) => isNodeEditable(doc, node))
}

/** The selected shape when exactly one shape and nothing else is selected. */
export function onlySelectedNode(): NodeItem | null {
  const { selection } = useUI.getState()
  if (selection.nodeIds.length !== 1 || selection.edgeIds.length !== 0) return null
  return currentDoc().nodes[selection.nodeIds[0]] ?? null
}

/** Layers whose content can be worked on right now: shown, not locked, and neither dimmed by focus nor a ghost. */
function workableLayerIds(doc: ArchDocument): Set<ID> {
  return new Set(doc.layers.filter((l) => l.visible && !l.locked && !isLayerInert(l.id)).map((l) => l.id))
}

/**
 * Shapes the keyboard may land on or sweep up: on a layer that is shown, not locked and not inert (out of
 * focus, or ghosted by the dive: ARCHITECTURE.md section 4.2), and not taken off the stage by "show only"
 * (section 4.17). This is the same set the pointer can reach.
 */
export function reachableNodes(): NodeItem[] {
  const doc = currentDoc()
  const workable = workableLayerIds(doc)
  // Nor what a layer's solid sheet hides from the camera: the pointer does not reach it either.
  const underFloor = underFloorOf(doc)
  return Object.values(doc.nodes).filter((node) => workable.has(node.layerId) && isNodeShown(node.id) && !underFloor(node))
}

/**
 * Connectors the keyboard may land on: exactly the ones that answer to the pointer (`edgeResponds` in
 * scene/interaction/rules.ts, the one statement of the rule). A connector is as faint as its fainter end, so an
 * end on a dimmed or ghosted layer takes it out of reach; one locked end is fine. "Show only" takes away every
 * connector that has an end out of sight.
 */
export function reachableEdges(): EdgeItem[] {
  const doc = currentDoc()
  // Nor a connector a layer's solid sheet hides (the place of its label is behind the floor: the marquee's rule).
  return Object.values(doc.edges).filter((edge) => isEdgeShown(edge) && edgeResponds(doc, isLayerInert, edge) && !edgeUnderFloor(doc, edge))
}

/**
 * Selects shapes from the keyboard where they stand: the layer of the last one becomes the active layer, and
 * the view does not move.
 *
 * While the selection is being added to (`select.add`, ./hold.ts) a single shape arrived at this way joins what
 * is kept instead of replacing it, and comes last: it is the one the next step is taken from.
 *
 * A going that selects through here is said here to have selected (./selectedByGoing.ts); a road with a select
 * of its own says so itself.
 */
export function selectWhereTheyStand(nodeIds: readonly ID[], edgeIds: readonly ID[] = []): void {
  const ui = useUI.getState()
  const kept = nodeIds.length === 1 && edgeIds.length === 0 ? heldSelection() : null
  if (kept) {
    const arrived = nodeIds[0]
    holdingSelection(() =>
      ui.select({ nodeIds: [...kept.nodeIds.filter((id) => id !== arrived), arrived], edgeIds: [...kept.edgeIds] }),
    )
  } else {
    ui.select({ nodeIds: [...nodeIds], edgeIds: [...edgeIds] })
  }
  const last = currentDoc().nodes[nodeIds[nodeIds.length - 1]]
  if (last && last.layerId !== ui.activeLayerId) ui.setActiveLayer(last.layerId)
  goingSelected(useUI.getState().selection)
}

/** Selects shapes from the keyboard (`selectWhereTheyStand`) and follows them: the view pans if they are off the stage. */
export function selectFromKeyboard(nodeIds: readonly ID[], edgeIds: readonly ID[] = []): void {
  selectWhereTheyStand(nodeIds, edgeIds)
  revealNodes(nodeIds)
}

/**
 * Keeps shapes that were just made on the stage while "show only" is on: something added by hand is something
 * the person wants to see, and without this it would vanish the moment it appeared.
 */
export function keepShown(nodeIds: readonly ID[]): void {
  const ui = useUI.getState()
  if (ui.shownNodeIds === null || nodeIds.length === 0) return
  // Whoever holds the set goes on holding it: a shape that joins a story's set does not make it the person's.
  ui.showOnly([...ui.shownNodeIds, ...nodeIds], ui.shownBy ?? undefined)
}

/**
 * Drops from the selection whatever can no longer be seen or touched (after hiding or locking a layer, or
 * putting other layers in focus): shapes on such a layer, and connectors that have no end left on a layer one
 * can work on. Layers the dive has ghosted are left alone: they come back as the camera moves.
 */
export function pruneSelection(): void {
  const doc = currentDoc()
  const ui = useUI.getState()
  const open = new Set(doc.layers.filter((l) => l.visible && !l.locked && !isLayerOutOfFocus(l.id)).map((l) => l.id))
  const nodeIds = ui.selection.nodeIds.filter((id) => {
    const node = doc.nodes[id]
    return !!node && open.has(node.layerId)
  })
  // The pointer's rule for connectors, with "out of focus" as the only kind of faint: both ends shown, neither
  // dimmed, and at least one of them on a layer that is not locked.
  const edgeIds = ui.selection.edgeIds.filter((id) => {
    const edge = doc.edges[id]
    return !!edge && edgeResponds(doc, isLayerOutOfFocus, edge)
  })
  if (nodeIds.length !== ui.selection.nodeIds.length || edgeIds.length !== ui.selection.edgeIds.length) {
    ui.select({ nodeIds, edgeIds })
  }
}

/* ------------------------------------------------------------ layer focus */

/**
 * Makes a layer the active one and keeps it workable while layers are in focus: focus moves to a layer that
 * was dimmed, exactly as a plain click on it in the layers panel does (ARCHITECTURE.md section 4.2), or grows
 * to take it in with `'add'`, for work that spans the layer one came from and this one.
 */
export function goToLayer(layerId: ID, focus: 'move' | 'add' = 'move'): void {
  const ui = useUI.getState()
  if (ui.activeLayerId !== layerId) ui.setActiveLayer(layerId)
  const { focusLayerIds } = ui
  if (focusLayerIds.length === 0 || focusLayerIds.includes(layerId)) return
  ui.setFocusLayers(focus === 'add' ? [...focusLayerIds, layerId] : [layerId])
  pruneSelection()
}

/* ------------------------------------------------------------ new content */

/**
 * A layer, when new shapes can go on it. A hidden or locked layer would swallow them without a
 * trace, so that is refused with a toast that says how to carry on.
 */
export function layerTakingShapes(layerId: ID): Layer | null {
  const layer = layerById(currentDoc(), layerId)
  if (!layer) return null
  const name = shortName(layer.name.trim(), NAME_ROOM_ALONE) || 'This layer'
  if (!layer.visible) {
    toast(`${name} is hidden. Show it${keyHint('layer.toggleVisible')} to add shapes to it.`, 'error')
    return null
  }
  if (layer.locked) {
    toast(`${name} is locked. Unlock it${keyHint('layer.toggleLock')} to add shapes to it.`, 'error')
    return null
  }
  return layer
}

/** The active layer, when new shapes can go on it (`layerTakingShapes`). */
export function layerForNewShapes(): Layer | null {
  return layerTakingShapes(useUI.getState().activeLayerId)
}

/** A point on a layer snapped to the grid when snapping is on. */
export function snapPoint(point: Vec2): Vec2 {
  const { snapToGrid, gridSize } = currentDoc().settings
  return snapToGrid ? { x: snap(point.x, gridSize), z: snap(point.z, gridSize) } : { x: point.x, z: point.z }
}

/** True when the pointer is over the stage, so "here" means under the pointer rather than mid-stage. */
export function pointerOnStage(): boolean {
  return bridge.root !== null && bridge.pointer.overStage
}

/**
 * Where new content goes on a layer: under the pointer when it is over the stage, otherwise the middle of
 * the stage (the origin until the scene has mounted). Snapped to the grid when snapping is on.
 */
export function dropPoint(layerId: ID): Vec2 {
  const hit = stagePoint(layerElevation(currentDoc(), layerId))
  return snapPoint(hit ? { x: hit.x, z: hit.z } : { x: 0, z: 0 })
}

/** Room left around a shape dropped from the keyboard, so it does not touch its neighbours. */
const DROP_CLEARANCE = 20
/** How many rings of slots round the starting point are tried before giving up on finding a free one. */
const DROP_RINGS = 8

/**
 * The shapes on a layer that pass `counts`, as a drop or a copy sees them: in the 2D view all layers lie in one
 * plane on the screen, so shapes on the other visible layers are there as well; and in the AI factory interface
 * in 3D too, so that the same keys make the same drawing in both views and the flat view shows every shape.
 * Shapes that "show only" has taken off the stage are not. Each stands where the stage draws it.
 */
export function shapesThere(layerId: ID, counts: (node: NodeItem) => boolean): NodeItem[] {
  const doc = apartOnStage(currentDoc())
  const { viewMode, appMode } = useUI.getState()
  const everyShownLayer = viewMode === '2d' || appMode === 'factory'
  const shownLayers = new Set(doc.layers.filter((l) => l.visible).map((l) => l.id))
  return Object.values(doc.nodes).filter(
    (n) => counts(n) && isNodeShown(n.id) && (n.layerId === layerId || (everyShownLayer && shownLayers.has(n.layerId))),
  )
}

function footprintsThere(layerId: ID, counts: (node: NodeItem) => boolean): Rect2[] {
  return shapesThere(layerId, counts).map(footprintBounds)
}

/**
 * True when something dropped at this point would make a pile: a shape with its centre on another shape, or a
 * zone with its centre on another zone. A shape on a zone, or a zone under a shape, is where each belongs.
 *
 * @param backdrop true when what is dropped is a zone
 */
export function wouldPile(layerId: ID, at: Vec2, backdrop = false): boolean {
  return footprintsThere(layerId, (n) => (n.kind === 'zone') === backdrop).some(
    (other) => at.x > other.minX && at.x < other.maxX && at.z > other.minZ && at.z < other.maxZ,
  )
}

/**
 * Like `dropPoint`, but for a shape that arrives without the pointer saying where (dropped with Enter, pasted
 * text): the nearest spot to the middle of the stage where its footprint is clear of every other shape, so
 * that things dropped one after another neither hide what is there nor each other. Slots are tried ring by
 * ring round the starting point, to the right and downwards first.
 *
 * Zones are backdrops and are not in a shape's way: a shape belongs on a zone. They are in the way of another
 * zone, which would hide the one it lands on.
 *
 * @param size the footprint of the shape to be dropped
 * @param backdrop true when what is dropped is itself a zone
 */
export function freeDropPoint(layerId: ID, size: { width: number; depth: number } = { width: 160, depth: 80 }, backdrop = false): Vec2 {
  const doc = currentDoc()
  const start = dropPoint(layerId)
  const taken = footprintsThere(layerId, (n) => backdrop || n.kind !== 'zone')
  const halfX = size.width / 2 + DROP_CLEARANCE
  const halfZ = size.depth / 2 + DROP_CLEARANCE
  const isFree = (at: Vec2): boolean =>
    !taken.some((other) => at.x - halfX < other.maxX && at.x + halfX > other.minX && at.z - halfZ < other.maxZ && at.z + halfZ > other.minZ)
  if (isFree(start)) return start

  const { snapToGrid, gridSize } = doc.settings
  const pitch = (length: number) => {
    const step = length + 2 * DROP_CLEARANCE
    return snapToGrid && gridSize > 0 ? Math.ceil(step / gridSize) * gridSize : step
  }
  const stepX = pitch(size.width)
  const stepZ = pitch(size.depth)
  for (let ring = 1; ring <= DROP_RINGS; ring++) {
    const slots: Array<{ i: number; j: number }> = []
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) === ring) slots.push({ i, j })
      }
    }
    // The nearest slot first; of two as near, the one to the right, then the one below.
    slots.sort((a, b) => a.i * a.i + a.j * a.j - (b.i * b.i + b.j * b.j) || b.i - a.i || b.j - a.j)
    for (const { i, j } of slots) {
      const at = { x: start.x + i * stepX, z: start.z + j * stepZ }
      if (isFree(at)) return at
    }
  }
  return start
}

/* ---------------------------------------------------------------- history */

/**
 * Runs several store actions as one undo step. Joins the gesture in progress when there is one, instead
 * of closing it early.
 */
export function transact<T>(work: () => T): T {
  const store = useDoc.getState()
  if (store.inGesture()) return work()
  store.begin()
  try {
    const result = work()
    useDoc.getState().commit()
    return result
  } catch (err) {
    useDoc.getState().cancel()
    throw err
  }
}

/* ------------------------------------------------------------------- view */

/** How close to the edge of the stage a shape brought into view may end up, in pixels. */
const VIEW_MARGIN_PX = 56

/**
 * Moves the view just far enough to bring the given shapes onto the stage. Shapes made or selected from the
 * keyboard can be anywhere, and typing into a label that is off screen is no fun.
 *
 * In the AI factory interface the camera's rig does it, by its one rule for keeping shapes in view
 * (`fit` with `least`): nothing moves where they are in view already, in the room that no card or bar of the
 * interface covers; and while the framing is still the automatic one the rest of the drawing stays in view
 * with them. Basic moves the view itself, as it always did.
 *
 * @param beside a shape known to be in view (the one a new shape was added next to): kept in view with the
 *   new ones in the AI factory interface, where it matters least; in Basic, where the camera starts from when
 *   the shapes themselves are behind it
 */
export function revealNodes(nodeIds: readonly ID[], beside?: ID): void {
  const root = bridge.root
  const camera = bridge.camera
  if (!root || !camera || nodeIds.length === 0) return
  if (useUI.getState().appMode === 'factory') {
    camera.fit(beside === undefined ? nodeIds : [...nodeIds, beside], { least: true })
    return
  }
  // Through a lens a pan by screen pixels is a move in the plane of the screen: panning down lowers the camera,
  // and a column of shapes added from the keyboard walked it down to the sheet. There the camera slides over
  // the ground instead, keeping its height, its distance and its angle.
  if ((root.camera as { isPerspectiveCamera?: boolean }).isPerspectiveCamera) {
    slideOverGround(nodeIds, beside)
    return
  }
  const doc = apartOnStage(currentDoc())
  let left = Infinity
  let right = -Infinity
  let top = Infinity
  let bottom = -Infinity
  for (const id of nodeIds) {
    const node = doc.nodes[id]
    if (!node) continue
    const base = nodeBaseY(doc, node)
    for (const corner of footprintCorners(node)) {
      for (const y of [base, base + node.size.height]) {
        const p = worldToScreen({ x: corner.x, y, z: corner.z })
        // Behind the camera there is no sensible "how far off screen"; leave the view alone.
        if (!p || p.behind) return
        left = Math.min(left, p.x)
        right = Math.max(right, p.x)
        top = Math.min(top, p.y)
        bottom = Math.max(bottom, p.y)
      }
    }
  }
  if (left === Infinity) return
  const stage = root.gl.domElement.getBoundingClientRect()
  const margin = Math.min(VIEW_MARGIN_PX, stage.width * 0.1, stage.height * 0.1)
  // How far the content has to travel on screen (+x right, +y down). The leading edge wins when it cannot all fit.
  let dx = 0
  let dy = 0
  if (left < stage.left + margin) dx = stage.left + margin - left
  else if (right > stage.right - margin) dx = Math.max(stage.right - margin - right, stage.left + margin - left)
  if (top < stage.top + margin) dy = stage.top + margin - top
  else if (bottom > stage.bottom - margin) dy = Math.max(stage.bottom - margin - bottom, stage.top + margin - top)
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return
  panContentBy(dx, dy)
}

/**
 * The 3D view in perspective: slides the camera over the ground (position and target by the same x and z) until
 * the shapes are on the stage. The arithmetic is the interaction module's (`slideToReveal`), which a shape
 * added with the mouse goes through as well, so the keyboard and the mouse bring a shape into view alike.
 */
function slideOverGround(nodeIds: readonly ID[], beside?: ID): void {
  const root = bridge.root
  const camera = bridge.camera
  if (!root || !camera) return
  const stage = root.gl.domElement.getBoundingClientRect()
  const margin = Math.min(VIEW_MARGIN_PX, stage.width * 0.1, stage.height * 0.1)
  const slide = slideToReveal(
    currentDoc(),
    {
      project: (p) => {
        const at = worldToScreen(p)
        return at && !at.behind ? { x: at.x, y: at.y } : null
      },
      onPlane: (at, planeY) => screenToPlane(at.x, at.y, planeY),
      room: { left: stage.left + margin, right: stage.right - margin, top: stage.top + margin, bottom: stage.bottom - margin },
    },
    nodeIds,
    beside,
  )
  if (!slide || Math.hypot(slide.x, slide.z) < 1e-3) return
  const pose = camera.getPose()
  const [px, py, pz] = pose.position
  const [tx, ty, tz] = pose.target
  void camera.setPose({ ...pose, position: [px + slide.x, py, pz + slide.z], target: [tx + slide.x, ty, tz + slide.z] })
}

/**
 * Slides what is on the stage by a distance in screen pixels (+x moves the content to the right, +y down).
 * `CameraApi.panBy` moves the camera the other way: panning the view right moves the content left.
 */
export function panContentBy(dx: number, dy: number): void {
  bridge.camera?.panBy(-dx, -dy)
}
