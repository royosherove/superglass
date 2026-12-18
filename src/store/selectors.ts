import { useMemo } from 'react'
import { layerById } from '../model/layers'
import { connectorIn, shapeIn } from '../model/neighbours'
import type { ArchDocument, EdgeItem, ID, Layer, NodeItem } from '../model/types'
import { useDoc } from './docStore'
import { useUI } from './uiStore'
import type { StandOut, UIState } from './uiStore'

/** Hooks that derive commonly needed slices. Each re-renders only when its inputs change. */

export function useDocument(): ArchDocument {
  return useDoc((s) => s.doc)
}

export function useSelectedNodes(): NodeItem[] {
  const nodes = useDoc((s) => s.doc.nodes)
  const ids = useUI((s) => s.selection.nodeIds)
  return useMemo(() => ids.flatMap((id) => shapeIn(nodes, id) ?? []), [nodes, ids])
}

export function useSelectedEdges(): EdgeItem[] {
  const edges = useDoc((s) => s.doc.edges)
  const ids = useUI((s) => s.selection.edgeIds)
  return useMemo(() => ids.flatMap((id) => connectorIn(edges, id) ?? []), [edges, ids])
}

export function useActiveLayer(): Layer | undefined {
  const layers = useDoc((s) => s.doc.layers)
  const id = useUI((s) => s.activeLayerId)
  return useMemo(() => layers.find((l) => l.id === id), [layers, id])
}

export function useIsSelected(kind: 'node' | 'edge', id: string): boolean {
  return useUI((s) => (kind === 'node' ? s.selection.nodeIds.includes(id) : s.selection.edgeIds.includes(id)))
}

/* Non-hook accessors for commands and other imperative code. */

export function selectedNodes(): NodeItem[] {
  const { doc } = useDoc.getState()
  return useUI
    .getState()
    .selection.nodeIds.map((id) => doc.nodes[id])
    .filter(Boolean)
}

export function selectedEdges(): EdgeItem[] {
  const { doc } = useDoc.getState()
  return useUI
    .getState()
    .selection.edgeIds.map((id) => doc.edges[id])
    .filter(Boolean)
}

export function activeLayer(): Layer | undefined {
  return layerById(useDoc.getState().doc, useUI.getState().activeLayerId)
}

export function hasSelection(): boolean {
  const { selection } = useUI.getState()
  return selection.nodeIds.length > 0 || selection.edgeIds.length > 0
}

/* ------------------------------------------------------------ faint */

/*
 * THE ONE READER OF "IS IT FAINT". Two things make what is on the stage faint, and deaf to the pointer: other
 * layers are in focus (`useUI.focusLayerIds`), or other shapes and connectors stand out for a while
 * (`useUI.standOut`). Whoever draws or picks asks one of the questions below, of a layer, a shape, a connector
 * or a loop, and reads neither state itself. The rules take the state they are asked of; the hooks and the
 * `is…` readers under them ask the interface as it is now.
 */

/** What the reader is asked of. */
export type FaintState = Pick<UIState, 'focusLayerIds' | 'standOut'>

/** The same, with the layers that the dive has made ghosts: what ignores the pointer. */
export type InertState = FaintState & Pick<UIState, 'ghostLayerIds'>

/** A shape as the reader is asked about it. */
type ShapeAsked = Pick<NodeItem, 'id' | 'layerId'>

/** The layers of the two ends of a connector or of a loop. */
interface EndLayers {
  source: ID
  target: ID
}

/** True when other layers are in focus and this one is not: its sheet and what stands on it are drawn fainter. */
export function layerOutOfFocus(state: Pick<UIState, 'focusLayerIds'>, layerId: ID): boolean {
  return state.focusLayerIds.length > 0 && !state.focusLayerIds.includes(layerId)
}

/** True of a thing that does not stand out while others do: `among` is the set of its kind. */
function heldBack(state: Pick<UIState, 'standOut'>, among: Exclude<keyof StandOut, 'start'>, id: ID): boolean {
  return state.standOut !== null && !state.standOut[among].has(id)
}

/** A shape is faint on a layer out of focus, and where it does not stand out while others do. */
export function shapeFaint(state: FaintState, shape: ShapeAsked): boolean {
  return layerOutOfFocus(state, shape.layerId) || heldBack(state, 'nodeIds', shape.id)
}

/**
 * A connector takes the weaker of its two ends: it is faint when either is on a layer out of focus. And it is
 * faint where it does not stand out while others do, by its own id: two shapes that stand out do not light
 * every connector between them.
 */
export function lineFaint(state: FaintState, id: ID, ends: EndLayers): boolean {
  return layerOutOfFocus(state, ends.source) || layerOutOfFocus(state, ends.target) || heldBack(state, 'edgeIds', id)
}

/** A loop is as faint as a connector between its two shapes, and faint while anything stands out: it is in no such set. */
export function loopFaint(state: FaintState, ends: EndLayers): boolean {
  return layerOutOfFocus(state, ends.source) || layerOutOfFocus(state, ends.target) || state.standOut !== null
}

/** True when what is on the layer must not respond to the pointer: the layer is out of focus, or a ghost of the dive. */
export function layerInert(state: Pick<InertState, 'focusLayerIds' | 'ghostLayerIds'>, layerId: ID): boolean {
  return layerOutOfFocus(state, layerId) || state.ghostLayerIds.includes(layerId)
}

/** What looks faint cannot be picked: a shape ignores the pointer when it is faint or its layer is a ghost. */
export function shapeInert(state: InertState, shape: ShapeAsked): boolean {
  return shapeFaint(state, shape) || state.ghostLayerIds.includes(shape.layerId)
}

/** A connector ignores the pointer when it is faint or either of its ends is on a ghost. */
export function lineInert(state: InertState, id: ID, ends: EndLayers): boolean {
  return lineFaint(state, id, ends) || state.ghostLayerIds.includes(ends.source) || state.ghostLayerIds.includes(ends.target)
}

export function isLayerOutOfFocus(layerId: ID): boolean {
  return layerOutOfFocus(useUI.getState(), layerId)
}

export function useLayerOutOfFocus(layerId: ID): boolean {
  return useUI((s) => layerOutOfFocus(s, layerId))
}

export function isLayerInert(layerId: ID): boolean {
  return layerInert(useUI.getState(), layerId)
}

export function useLayerInert(layerId: ID): boolean {
  return useUI((s) => layerInert(s, layerId))
}

export function useShapeFaint(id: ID, layerId: ID): boolean {
  return useUI((s) => shapeFaint(s, { id, layerId }))
}

export function useShapeInert(id: ID, layerId: ID): boolean {
  return useUI((s) => shapeInert(s, { id, layerId }))
}

export function useLineFaint(id: ID, ends: EndLayers): boolean {
  return useUI((s) => lineFaint(s, id, ends))
}

export function useLineInert(id: ID, ends: EndLayers): boolean {
  return useUI((s) => lineInert(s, id, ends))
}

export function useLoopFaint(ends: EndLayers): boolean {
  return useUI((s) => loopFaint(s, ends))
}

/** True of the shape that the view which made things stand out starts at. */
export function useStartsStandOut(id: ID): boolean {
  return useUI((s) => s.standOut?.start === id)
}

/** True while anything stands out: a loop is in no such set, and is held back with the rest. */
export function loopHeldBack(): boolean {
  return useUI.getState().standOut !== null
}

/* ------------------------------------------------------------ show only */

/**
 * False for a shape that "show only" has taken off the stage (see `useUI.shownNodeIds`): it is not drawn, not
 * picked, not snapped to, not connected to and carries no data flow, exactly as if its layer were hidden.
 */
export function isNodeShown(nodeId: string): boolean {
  return shapeShownIn(useUI.getState(), nodeId)
}

export function useNodeShown(nodeId: string): boolean {
  return useUI((s) => shapeShownIn(s, nodeId))
}

/**
 * The shapes that a list of the store names, as a set: made once for a list and kept by the list itself. Every
 * writer of `shownNodeIds` lays another list and none changes one in place, so another list is another set.
 */
const namedBy = new WeakMap<readonly ID[], ReadonlySet<ID>>()

function namedIn(shown: readonly ID[], id: ID): boolean {
  let named = namedBy.get(shown)
  if (!named) {
    named = new Set(shown)
    namedBy.set(shown, named)
  }
  return named.has(id)
}

/** The rule of the readers of a shape: "show only" is off, or names it. */
function shapeShownIn(state: Pick<UIState, 'shownNodeIds'>, id: ID): boolean {
  return state.shownNodeIds === null || namedIn(state.shownNodeIds, id)
}

/** What the two readers below are asked about: a connector's ends, and its id where the caller has it. */
type EdgeAsked = Pick<EdgeItem, 'source' | 'target'> & { id?: ID }

/** The rule of both readers: the shapes at both ends are on the stage, and the phase on the stage has not taken the connector away. */
function edgeShownIn(state: Pick<UIState, 'shownNodeIds' | 'phaseHolds'>, from: ID, to: ID, id: ID | undefined): boolean {
  if (id !== undefined && state.phaseHolds?.gone.includes(id)) return false
  return shapeShownIn(state, from) && shapeShownIn(state, to)
}

/**
 * A connector is on the stage only when the shapes at both of its ends are, and, while a phase holds the stage,
 * when it is not gone from that phase (`useUI.phaseHolds.gone`: asked by the connector's `id`).
 */
export function isEdgeShown(edge: EdgeAsked): boolean {
  return edgeShownIn(useUI.getState(), edge.source.nodeId, edge.target.nodeId, edge.id)
}

export function useEdgeShown(edge: EdgeAsked): boolean {
  const from = edge.source.nodeId
  const to = edge.target.nodeId
  const id = edge.id
  return useUI((s) => edgeShownIn(s, from, to, id))
}

/* ------------------------------------------------------------ at hand */

/*
 * What is there to be worked on: on the stage ("show only" and the phase have not taken it away) AND not held
 * back while other things stand out. Whoever lets the pointer take a shape or a connector asks here, beside the
 * rules of its layers: the pointer's reach, the target of a right click, the handles, the shape to drop onto.
 */

export function isShapeAtHand(id: ID): boolean {
  const state = useUI.getState()
  return shapeShownIn(state, id) && !heldBack(state, 'nodeIds', id)
}

export function isLineAtHand(edge: Pick<EdgeItem, 'id' | 'source' | 'target'>): boolean {
  const state = useUI.getState()
  return edgeShownIn(state, edge.source.nodeId, edge.target.nodeId, edge.id) && !heldBack(state, 'edgeIds', edge.id)
}

/**
 * The shapes that are shown: those on a layer that is visible and on the stage ("show only" and a phase take
 * shapes off it: `useUI.shownNodeIds`). A loop is drawn while both its shapes are among them, and takes no room
 * among the other loops while it is not: the layout of loops is handed this set (geometry/homeLoopLayout.ts).
 */
export function shapesShownIn(doc: Pick<ArchDocument, 'nodes' | 'layers'>, shownNodeIds: readonly ID[] | null): ReadonlySet<ID> {
  const visible = new Set(doc.layers.filter((layer) => layer.visible).map((layer) => layer.id))
  const onStage = shownNodeIds && new Set(shownNodeIds)
  return new Set(
    Object.values(doc.nodes)
      .filter((node) => visible.has(node.layerId) && (!onStage || onStage.has(node.id)))
      .map((node) => node.id),
  )
}

export function useShapesShown(): ReadonlySet<ID> {
  const nodes = useDoc((s) => s.doc.nodes)
  const layers = useDoc((s) => s.doc.layers)
  const shownNodeIds = useUI((s) => s.shownNodeIds)
  return useMemo(() => shapesShownIn({ nodes, layers }, shownNodeIds), [nodes, layers, shownNodeIds])
}
