import { useMemo } from 'react'
import { layerById } from '../model/layers'
import { connectorIn, shapeIn } from '../model/neighbours'
import type { ArchDocument, EdgeItem, ID, Layer, NodeItem } from '../model/types'
import { useDoc } from './docStore'
import { useUI } from './uiStore'
import type { UIState } from './uiStore'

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

/* Layer focus and ghosting: which layers' content is "inert" (dimmed or ghosted, and deaf to the pointer). */

/** True when other layers are in focus and this one is not: its content is dimmed and ignores the pointer. */
export function isLayerOutOfFocus(layerId: string): boolean {
  const { focusLayerIds } = useUI.getState()
  return focusLayerIds.length > 0 && !focusLayerIds.includes(layerId)
}

export function useLayerOutOfFocus(layerId: string): boolean {
  return useUI((s) => s.focusLayerIds.length > 0 && !s.focusLayerIds.includes(layerId))
}

/** True when the layer's content must not respond to the pointer: it is out of focus, or ghosted by the dive. */
export function isLayerInert(layerId: string): boolean {
  const { focusLayerIds, ghostLayerIds } = useUI.getState()
  return (focusLayerIds.length > 0 && !focusLayerIds.includes(layerId)) || ghostLayerIds.includes(layerId)
}

export function useLayerInert(layerId: string): boolean {
  return useUI(
    (s) => (s.focusLayerIds.length > 0 && !s.focusLayerIds.includes(layerId)) || s.ghostLayerIds.includes(layerId),
  )
}

/* ------------------------------------------------------------ show only */

/**
 * False for a shape that "show only" has taken off the stage (see `useUI.shownNodeIds`): it is not drawn, not
 * picked, not snapped to, not connected to and carries no data flow, exactly as if its layer were hidden.
 */
export function isNodeShown(nodeId: string): boolean {
  const shown = useUI.getState().shownNodeIds
  return shown === null || shown.includes(nodeId)
}

export function useNodeShown(nodeId: string): boolean {
  return useUI((s) => s.shownNodeIds === null || s.shownNodeIds.includes(nodeId))
}

/** What the two readers below are asked about: a connector's ends, and its id where the caller has it. */
type EdgeAsked = Pick<EdgeItem, 'source' | 'target'> & { id?: ID }

/** The rule of both readers: the shapes at both ends are on the stage, and the phase on the stage has not taken the connector away. */
function edgeShownIn(state: Pick<UIState, 'shownNodeIds' | 'phaseHolds'>, from: ID, to: ID, id: ID | undefined): boolean {
  if (id !== undefined && state.phaseHolds?.gone.includes(id)) return false
  return state.shownNodeIds === null || (state.shownNodeIds.includes(from) && state.shownNodeIds.includes(to))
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
