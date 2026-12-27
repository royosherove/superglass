import { isNodeEditable, layerById } from '../../model/layers'
import type { ArchDocument, EdgeItem, ID, NodeItem, Selection } from '../../model/types'
import type { EditingTarget, GestureKind, Tool, UIState, ViewMode } from '../../store/uiStore'

/**
 * Which handles to show for the current selection and editor state. Pure, so every rule can be tested:
 * handles are an editing aid for the Select tool and must never appear on something that cannot be edited,
 * in an exported picture, in the way of another gesture, or while the stage is swapping one diagram for another.
 *
 * The film of a recording that asked to show the tools of the canvas is the one capture with handles (`filmed`):
 * the selection and the view handed in are then what the film laid for the picture that it draws, the handles
 * are those that this selection has at rest, and nothing that the person has in hand decides them.
 */

/**
 * Tells whether a layer is inert: its content is dimmed because other layers are in focus, or is a ghost because
 * the camera has dived through it (ARCHITECTURE.md 4.2). The editor's answer is `isLayerInert` from
 * store/selectors.ts; it is passed in so that the rules here stay functions of what they are given.
 */
export type InertTest = (layerId: ID) => boolean

/** The parts of the UI state the decision depends on. */
export interface HandleContext {
  tool: Tool
  exporting: boolean
  /** Set while a shape explodes into its diagram or a diagram collapses back: the stage is not at rest. */
  diagramTransition: UIState['diagramTransition']
  editing: EditingTarget | null
  gesture: GestureKind | null
  /** What the canvas draws as selected (`selectionDrawn` of store/canvasToolsHidden.ts): at work the selection of the person, in a film what the film laid. */
  selection: Selection
  viewMode: ViewMode
  /** The 3ds Max-style axis gizmo is switched on: the switch of the person, asked at work alone (a film draws the move arrows whatever it says). */
  gizmo: boolean
  layerInert: InertTest
  /**
   * False for a shape that "show only" has taken off the stage (`isNodeShown` in store/selectors.ts): it is not
   * drawn and cannot be touched, so it has no handles. Left out, every shape is on the stage.
   */
  shown?: (nodeId: ID) => boolean
  /** True while one of the handles is itself being dragged: that gesture must not hide them. */
  ownDrag: boolean
  /**
   * True where the selected shapes are exactly one whole group (`groupHeld` of ui/groups answers `whole`).
   * Left out: they are not.
   */
  wholeGroup?: boolean
  /**
   * The loop that is picked, where it is there for the pointer (`homeLoopReacts` in interaction/reach.ts) and the
   * stage is not shown to a room. Left out or null: no loop is picked, or the picked one takes no handles.
   */
  pickedLoopId?: ID | null
  /**
   * The loop that the film laid as picked for the picture that it draws (`loopDrawnPicked` of
   * store/canvasToolsHidden.ts), where the drawing on the stage holds it and it is there for the pointer. Read in
   * that film alone, in the place of `pickedLoopId`. Left out or null: the film laid none, or one that takes no handles.
   */
  filmLoopId?: ID | null
  /**
   * True in the film of a recording that asked to show the tools of the canvas: `selection` and `wholeGroup` are
   * of what the film laid for the picture that it draws. Left out: no such film is drawn.
   */
  filmed?: boolean
}

export type HandleTargets =
  | { kind: 'none' }
  /** One shape: resize + rotate, plus height / lift (`vertical`) and the axis gizmo (`gizmo`) in the 3D view. */
  | { kind: 'node'; nodeId: ID; vertical: boolean; gizmo: boolean }
  /** Several shapes in the 3D view, at work with the gizmo on and in every such picture of a film: one gizmo that moves the editable ones together. */
  | { kind: 'several'; nodeIds: ID[] }
  /**
   * One whole group: one frame with four corners round those of its shapes that can be changed. `several`: what
   * several shapes have stands too (the 3D view, at work with the gizmo on).
   */
  | { kind: 'group'; nodeIds: ID[]; several: boolean }
  /** One connector: end and bend handles. */
  | { kind: 'edge'; edgeId: ID }
  /** The picked loop: a handle on each of its two ends. A picked loop is no selection: nothing else is selected with it. */
  | { kind: 'homeLoop'; loopId: ID }

const NONE: HandleTargets = { kind: 'none' }

/** Gestures of other modules during which handles would only be in the way. Panning and orbiting keep them. */
const HIDING_GESTURES: ReadonlySet<GestureKind> = new Set(['move', 'marquee', 'connect', 'homeLoop', 'resize', 'rotate', 'lift', 'layerRaise', 'layerMove'])

/** A layer's content reacts to the pointer when the layer is shown, not locked and not inert. */
export function layerResponds(doc: ArchDocument, inert: InertTest, layerId: ID): boolean {
  const layer = layerById(doc, layerId)
  return !!layer && layer.visible && !layer.locked && !inert(layerId)
}

/** True when the shape is on the stage: "show only" has not taken it off. */
function onStage(ctx: Pick<HandleContext, 'shown'>, nodeId: ID): boolean {
  return ctx.shown ? ctx.shown(nodeId) : true
}

/** A shape can be changed by its handles: on the stage, not locked, and on a layer that reacts to the pointer. */
function nodeTakesHandles(doc: ArchDocument, ctx: Pick<HandleContext, 'shown' | 'layerInert'>, node: NodeItem): boolean {
  return onStage(ctx, node.id) && isNodeEditable(doc, node) && !ctx.layerInert(node.layerId)
}

/**
 * A connector has no layer of its own: it belongs to the layers of its two ends.
 * - It is drawn only when both ends are on shown layers and neither has been taken off the stage by "show only".
 * - It is drawn as faint as its fainter end, and what is faint is left alone: an end on an inert layer takes
 *   the handles off the whole connector.
 * - Otherwise it can be reshaped when at least one end is on a layer that is not locked: a riser from the layer
 *   being worked on stays editable when its other end is locked away.
 */
function edgeTakesHandles(doc: ArchDocument, ctx: HandleContext, edge: EdgeItem): boolean {
  const a = doc.nodes[edge.source.nodeId]
  const b = doc.nodes[edge.target.nodeId]
  if (!a || !b) return false
  if (!onStage(ctx, a.id) || !onStage(ctx, b.id)) return false
  const layerA = layerById(doc, a.layerId)
  const layerB = layerById(doc, b.layerId)
  if (!layerA?.visible || !layerB?.visible) return false
  if (ctx.layerInert(a.layerId) || ctx.layerInert(b.layerId)) return false
  return !layerA.locked || !layerB.locked
}

/** The shapes of a selection that the drawing holds. */
function shapesOf(doc: ArchDocument, selection: Selection): NodeItem[] {
  return selection.nodeIds.map((id) => doc.nodes[id]).filter((n): n is NodeItem => !!n)
}

/** What a person has in hand that takes the handles off the canvas at work. */
function handsHide(ctx: HandleContext): boolean {
  // No "unless it is their own drag" here: a drag does not outlive the diagram it started in (see Handles.tsx).
  if (ctx.exporting || ctx.diagramTransition || ctx.tool !== 'select' || ctx.editing) return true
  return !!ctx.gesture && HIDING_GESTURES.has(ctx.gesture) && !ctx.ownDrag
}

/**
 * The handles of a selection: of one shape, of several shapes, of one whole group, of one connector.
 *
 * In a film they are those of what the film laid, where it takes handles on the drawing that stands on the
 * stage, and the same recording gives the same film whatever the person has in hand: none of it is asked. In
 * every picture of the 3D view one shape wears what stands beside it as well as the handles of its top face:
 * the handle of its height, the arrow that lifts and the move arrows, each at the corner that the camera of
 * that picture gives, as the canvas showed them. Several shapes wear the move arrows there, and a whole group
 * wears them beside its frame. A recording does not hold whether the person had switched the move arrows off,
 * so the switch is not asked. In a picture of the flat view one shape wears the handles of its top face alone,
 * several shapes their outlines and no handle, and a whole group its frame alone. The loop is the one that the
 * film laid as picked (`filmLoopId`), after a shape and a connector as at work: the loop that the person picked
 * is in no film.
 */
export function resolveHandleTargets(doc: ArchDocument, ctx: HandleContext): HandleTargets {
  const atWork = !ctx.filmed
  if (atWork && handsHide(ctx)) return NONE

  const in3d = ctx.viewMode === '3d'
  const moveArrows = in3d && (ctx.gizmo || !atWork)
  const nodes = shapesOf(doc, ctx.selection)

  if (nodes.length === 1) {
    const node = nodes[0]
    if (!nodeTakesHandles(doc, ctx, node)) return NONE
    return { kind: 'node', nodeId: node.id, vertical: in3d, gizmo: moveArrows }
  }

  if (nodes.length > 1) {
    if (!moveArrows && !ctx.wholeGroup) return NONE
    const nodeIds = nodes.filter((n) => nodeTakesHandles(doc, ctx, n)).map((n) => n.id)
    if (nodeIds.length === 0) return NONE
    return ctx.wholeGroup ? { kind: 'group', nodeIds, several: moveArrows } : { kind: 'several', nodeIds }
  }

  if (ctx.selection.edgeIds.length === 1) {
    const edge = doc.edges[ctx.selection.edgeIds[0]]
    if (edge && edgeTakesHandles(doc, ctx, edge)) return { kind: 'edge', edgeId: edge.id }
  }
  const loopId = atWork ? ctx.pickedLoopId : ctx.filmLoopId
  return loopId ? { kind: 'homeLoop', loopId } : NONE
}
