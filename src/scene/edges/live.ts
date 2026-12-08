import { useFrame } from '@react-three/fiber'
import { useEffect, useReducer, useRef, useState } from 'react'
import { getRoutes } from '../../geometry/routing'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { visibleEdges } from '../../model/layers'
import type { ArchDocument, EdgeItem, ID } from '../../model/types'
import { isEdgeShown } from '../../store/selectors'
import { easeOut, edgeArrival, leavingEdges } from '../liveChanges'
import { edgeLayers } from './rules'
import type { EdgeLayers } from './rules'

/**
 * Connectors arriving and leaving (docs/ARCHITECTURE.md §4.15). `scene/liveChanges.ts` knows what is on its
 * way in or out and how far along it is, and keeps the canvas rendering meanwhile; this file turns that into
 * what a connector draws: how much of its line, and for one that was just removed, how faint it is.
 */

/** An arriving connector grows in this many steps: fine enough to look continuous, and each one is a re-layout. */
export const REVEAL_STEPS = 48

/**
 * How much of a connector is drawn for a given progress of its arrival (0 … 1, linear): it sets off quickly
 * and settles into its target. Held to steps so a frame that changes nothing visible costs nothing.
 */
export function revealAt(progress: number): number {
  if (!(progress < 1)) return 1
  if (!(progress > 0)) return 0
  return Math.round(easeOut(progress) * REVEAL_STEPS) / REVEAL_STEPS
}

/**
 * The share of a connector's length that is drawn right now: 1 unless it is arriving, when it draws itself
 * from its source to its target. Re-renders the connector only when that share moves on a step.
 */
export function useEdgeReveal(id: ID): number {
  const [reveal, setReveal] = useState(() => revealAt(edgeArrival(id)))
  useFrame(() => {
    const now = revealAt(edgeArrival(id))
    if (now !== reveal) setReveal(now)
  })
  return reveal
}

/** A connector that was just removed, with all it takes to draw it once more while it fades. */
export interface DepartingEdge {
  edge: EdgeItem
  /** Its route in the document it was last part of. */
  route: RoutedEdge
  layers: EdgeLayers
  /** The background it was drawn against. */
  doc: ArchDocument
}

/** What is left of a connector that is on its way out: 1 when it has just been removed … 0 when it is gone. */
export function departingPresence(id: ID): number {
  for (const gone of leavingEdges()) {
    if (gone.edge.id === id) return 1 - easeOut(gone.progress)
  }
  return 0
}

/**
 * The connectors that were just removed and are still to be drawn, routed in the document they were last
 * part of: a connector whose shape went with it has no route in the present one. Left out: what was not whole
 * on the stage when it was removed (an end on a hidden layer, where at most a half-shown line stood, which goes
 * at once; a shape taken off by "show only"), and what is back again.
 *
 * A connector that a story's step took off the stage leaves the same way (docs/design/ai-factory-spec.md 6.6):
 * it is still in the document and no longer shown, which is exactly why it leaves (`unshown`), and it is drawn
 * from the document it is still part of.
 */
export function departingEdges(doc: ArchDocument): DepartingEdge[] {
  const out: DepartingEdge[] = []
  for (const { edge, doc: last, unshown } of leavingEdges()) {
    if (!unshown && (doc.edges[edge.id] || !isEdgeShown(edge))) continue
    const route = getRoutes(last).get(edge.id)
    const layers = edgeLayers(last, edge)
    if (!route || !layers || !visibleEdges(last).includes(edge)) continue
    out.push({ edge, route, layers, doc: last })
  }
  return out
}

/**
 * `departingEdges` for a component: read while rendering (the change of the document that removed them is
 * what renders it), and looked at again every frame so the component renders once more when the last of
 * them has gone.
 */
export function useDepartingEdges(doc: ArchDocument): DepartingEdge[] {
  const [, renderAgain] = useReducer((n: number) => n + 1, 0)
  const departing = departingEdges(doc)
  const idsOf = (edges: readonly DepartingEdge[]) => edges.map((gone) => gone.edge.id).join('\u0000')
  const drawn = useRef('')
  useEffect(() => {
    drawn.current = idsOf(departing)
  })
  useFrame(() => {
    if (idsOf(departingEdges(doc)) !== drawn.current) renderAgain()
  })
  return departing
}
