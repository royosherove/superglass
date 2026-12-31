import { pointedShape } from '../../commands/pointedWork'
import { getRoutes } from '../../geometry/routing'
import { footprintCorners, nodeBaseY, nodeStandingHeight } from '../../model/geometry'
import { pressPicks } from '../../model/group'
import { isLayerLocked, visibleEdges } from '../../model/layers'
import type { ArchDocument, EdgeItem, ID, NodeItem, Selection } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { isLayerInert, isLineAtHand, isShapeAtHand } from '../../store/selectors'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { bridge, pointerRay, worldToScreen } from '../bridge'
import { pickDropTarget } from '../handles/dropTarget'
import { nodeReacts } from '../interaction/reach'
import { nameUnderPoint } from '../names'
import type { Projector } from './labelPlacement'
import { stageBox, stageMiddle } from './stageDom'

/**
 * What a right-click on the stage was a right-click on.
 *
 * The scene's hover state names the shape or connector under the pointer. It names nothing while the pointer
 * is on a selection handle: resize handles, the rotate knob and the 3D gizmo are drawn over the selection and
 * take the pointer before the shape under them does. Someone who selects a shape and right-clicks it (often
 * right on the gizmo in its middle) still means that shape, so a right-click on a handle counts as a
 * right-click on the selection.
 *
 * Every question here is asked of the drawing as the stage draws it: under a phase from which on a shape stands
 * elsewhere or has another size, its frame, its body and the lines to it are where they are seen.
 */

export type MenuTarget = { type: 'node'; id: ID } | { type: 'edge'; id: ID } | { type: 'loop'; id: ID } | { type: 'empty' }

export interface Point {
  x: number
  y: number
}

/** What the scene says the pointer is on, at one moment. */
export interface Pointed {
  nodeId: ID | null
  edgeId: ID | null
  /** True when the pointer is on anything in the scene that reacts to it: a shape, a connector, a handle, a dot. */
  onSceneObject: boolean
}

export function pointedNow(): Pointed {
  const ui = useUI.getState()
  return {
    nodeId: ui.hoveredNodeId,
    edgeId: ui.hoveredEdgeId,
    onSceneObject: (bridge.root?.internal.hovered.size ?? 0) > 0,
  }
}

/** How close to a connector's line a finger counts as being on it, in pixels. */
const FINGER_REACH = 16

/**
 * The connector whose line passes closest to `at`, within `reach` pixels, among those `accept` lets through;
 * null when none does.
 */
export function edgeNear(
  doc: ArchDocument,
  project: Projector,
  at: Point,
  reach: number,
  accept: (edge: EdgeItem) => boolean = () => true,
): ID | null {
  const routes = getRoutes(doc)
  let best: ID | null = null
  let bestDistance = reach
  for (const edge of visibleEdges(doc)) {
    if (!accept(edge)) continue
    const line = (routes.get(edge.id)?.samples ?? []).map(project)
    for (let i = 1; i < line.length; i++) {
      const from = line[i - 1]
      const to = line[i]
      if (!from || !to || from.behind || to.behind) continue
      const distance = distanceToSegment(at, from, to)
      if (distance <= bestDistance) {
        best = edge.id
        bestDistance = distance
      }
    }
  }
  return best
}

/**
 * What is at a point of the stage, worked out from the drawing as the stage draws it instead of read from the scene's hover state.
 * A finger never hovers, so for a long press the scene has nothing to say: the shape whose name is read on a
 * plate there, which is drawn over the rest, else the shape the pointer's ray passes through first (its outline, standing as tall as it is drawn), else the connector running under the finger.
 * Only what would answer a mouse counts: not a locked or faded layer, nothing "show only" has put out of sight,
 * nothing that stands back while other things stand out.
 */
export function pointedAt(at: Point): Pointed {
  const doc = withShapesOnStage(useDoc.getState().doc)
  const answers = (layerId: ID) => !isLayerLocked(doc, layerId) && !isLayerInert(layerId)
  const stage = stageBox()
  const named = stage && nameUnderPoint({ x: at.x - stage.left, y: at.y - stage.top }, (id) => !!doc.nodes[id] && nodeReacts(doc, doc.nodes[id]))
  if (named) return { nodeId: named, edgeId: null, onSceneObject: true }
  const ray = pointerRay(at.x, at.y)
  const node = ray && pickDropTarget(doc, ray, (n) => answers(n.layerId) && isShapeAtHand(n.id))
  if (node) return { nodeId: node.id, edgeId: null, onSceneObject: true }
  const edgeId = edgeNear(doc, worldToScreen, at, FINGER_REACH, (edge) => {
    const from = doc.nodes[edge.source.nodeId]
    const to = doc.nodes[edge.target.nodeId]
    return isLineAtHand(edge) && !!from && !!to && answers(from.layerId) && answers(to.layerId)
  })
  return { nodeId: null, edgeId, onSceneObject: edgeId !== null }
}

/**
 * What a menu asked for without the right button is about: what the scene says the pointer is on (Ctrl-click
 * with a mouse on a Mac), else what is at that point (a long press: a finger does not hover).
 */
export function pointedFor(at: Point): Pointed {
  const hover = pointedNow()
  return hover.nodeId || hover.edgeId || hover.onSceneObject ? hover : pointedAt(at)
}

/** How far outside the selection its handles reach, in pixels: the gizmo's arrows and the rotate knob. */
const NODE_HANDLE_REACH = 64
/** A connector's end and bend handles sit on its line. */
const EDGE_HANDLE_REACH = 20

/** The hovered shape, else the hovered connector, else empty space. */
export function targetFromHover(hover: { nodeId: ID | null; edgeId: ID | null }): MenuTarget {
  const doc = withShapesOnStage(useDoc.getState().doc)
  if (hover.nodeId && doc.nodes[hover.nodeId]) return { type: 'node', id: hover.nodeId }
  if (hover.edgeId && doc.edges[hover.edgeId]) return { type: 'edge', id: hover.edgeId }
  return { type: 'empty' }
}

/** The frame round these shapes on the screen, each as tall as it stands; null when none of them is before the camera. */
function frameOnScreen(doc: ArchDocument, nodes: readonly NodeItem[], project: Projector): { left: number; right: number; top: number; bottom: number } | null {
  let left = Infinity
  let right = -Infinity
  let top = Infinity
  let bottom = -Infinity
  for (const node of nodes) {
    const base = nodeBaseY(doc, node)
    // Up to the top of the whole shape: a picture stands taller than its base, and its handles sit above that.
    const crown = base + nodeStandingHeight(node)
    for (const corner of footprintCorners(node)) {
      for (const y of [base, crown]) {
        const p = project({ x: corner.x, y, z: corner.z })
        if (!p || p.behind) continue
        left = Math.min(left, p.x)
        right = Math.max(right, p.x)
        top = Math.min(top, p.y)
        bottom = Math.max(bottom, p.y)
      }
    }
  }
  return left <= right ? { left, right, top, bottom } : null
}

/**
 * The selection as a target when `at` is close enough to it to be on one of its handles; null otherwise
 * (something that reacts to the pointer far from the selection is not a handle: another shape's connection
 * dot, say).
 */
export function selectionNear(doc: ArchDocument, selection: Selection, project: Projector, at: Point): MenuTarget | null {
  const nodes = selection.nodeIds.map((id) => doc.nodes[id]).filter(Boolean)
  if (nodes.length > 0) {
    // The handles of several shapes sit on the frame around all of them, so test against that frame.
    const frame = frameOnScreen(doc, nodes, project)
    if (!frame) return null
    const reach = NODE_HANDLE_REACH
    const near = at.x >= frame.left - reach && at.x <= frame.right + reach && at.y >= frame.top - reach && at.y <= frame.bottom + reach
    return near ? { type: 'node', id: nodes[0].id } : null
  }

  const routes = getRoutes(doc)
  for (const id of selection.edgeIds) {
    const line = (routes.get(id)?.samples ?? []).map(project)
    for (let i = 1; i < line.length; i++) {
      const from = line[i - 1]
      const to = line[i]
      if (!from || !to || from.behind || to.behind) continue
      if (distanceToSegment(at, from, to) <= EDGE_HANDLE_REACH) return { type: 'edge', id }
    }
  }
  return null
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq))
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

/** What a right-click at `at` is on, given what the scene reported under the pointer, the loop that a click there would pick (`loopUnder`) and the band of a Sankey whose connector it would select (`bandUnder`). */
export function targetOf(pointed: Pointed, at: Point, loopUnder: () => ID | null = () => null, bandUnder: () => ID | null = () => null): MenuTarget {
  const hovered = targetFromHover(pointed)
  if (hovered.type !== 'empty') return hovered
  if (!pointed.onSceneObject) {
    // A loop is no object of the scene: where nothing of the scene is under the pointer, the loop that a click would pick.
    const loop = loopUnder()
    if (loop !== null) return { type: 'loop', id: loop }
    // Nor is a band of a Sankey: the connector that a click there would select.
    const band = bandUnder()
    return band === null ? hovered : { type: 'edge', id: band }
  }
  // On a piece of work that rests at a shape the tile took the pointer: the person means the shape it stands on.
  const stoodOn = pointedShape()
  if (stoodOn !== null && withShapesOnStage(useDoc.getState().doc).nodes[stoodOn]) return { type: 'node', id: stoodOn }
  return selectionNear(withShapesOnStage(useDoc.getState().doc), useUI.getState().selection, worldToScreen, at) ?? hovered
}

/**
 * Right-clicking something that is not selected selects it (alone; a shape of a group with its group, as a press
 * on it does), so the menu always acts on what the pointer is on. Right-clicking inside the selection keeps it,
 * so the menu can act on all of it. A loop is picked, as a click picks it.
 */
export function selectTarget(target: MenuTarget): void {
  const ui = useUI.getState()
  if (target.type === 'loop' && ui.pickedHomeLoopId !== target.id) ui.pickHomeLoop(target.id)
  if (target.type === 'node' && !ui.selection.nodeIds.includes(target.id)) {
    const doc = withShapesOnStage(useDoc.getState().doc)
    ui.select({ nodeIds: pressPicks(doc, ui.selection.nodeIds, target.id, (id) => nodeReacts(doc, doc.nodes[id])) })
  }
  if (target.type === 'edge' && !ui.selection.edgeIds.includes(target.id)) ui.select({ edgeIds: [target.id] })
}

/** The middle of a connector's line on the screen; null when it has no line or that spot is behind the camera. */
function middleOfLine(doc: ArchDocument, edgeId: ID): Point | null {
  const samples = getRoutes(doc).get(edgeId)?.samples ?? []
  const middle = samples[Math.floor(samples.length / 2)]
  const p = middle && worldToScreen(middle)
  return p && !p.behind ? { x: p.x, y: p.y } : null
}

/**
 * What a menu asked for by a key is about, and where it opens: the selection, at its middle on the screen as it is drawn; with
 * nothing selected the canvas, at the middle of the stage. A selection that is out of view has its menu at the
 * middle of the stage too. Null while there is no stage. The selection is read, never changed.
 */
export function targetByKey(): { target: MenuTarget; at: Point } | null {
  const box = stageBox()
  const middle = stageMiddle()
  if (!box || !middle) return null
  const inView = (p: Point | null) => (p && p.x >= box.left && p.x <= box.left + box.width && p.y >= box.top && p.y <= box.top + box.height ? p : middle)
  const doc = withShapesOnStage(useDoc.getState().doc)
  const { nodeIds, edgeIds } = useUI.getState().selection
  const nodes = nodeIds.map((id) => doc.nodes[id]).filter(Boolean)
  if (nodes.length > 0) {
    const frame = frameOnScreen(doc, nodes, worldToScreen)
    return { target: { type: 'node', id: nodes[0].id }, at: inView(frame && { x: (frame.left + frame.right) / 2, y: (frame.top + frame.bottom) / 2 }) }
  }
  const edgeId = edgeIds.find((id) => doc.edges[id])
  if (edgeId) return { target: { type: 'edge', id: edgeId }, at: inView(middleOfLine(doc, edgeId)) }
  return { target: { type: 'empty' }, at: middle }
}
