import { useCallback, useMemo } from 'react'
import { nodeBaseY } from '../../model/geometry'
import type { ID, NodeItem } from '../../model/types'
import { canvasToolsFilmed } from '../../store/canvasToolsHidden'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import type { Ray3 } from './axisMath'
import { rayEntry } from './dropTarget'
import { draggedHandle, handleFamily } from './handleStore'
import { useHandsDrawn } from './handsDrawn'
import { HeightHandle } from './HeightHandle'
import { underOneHandle } from './heightStand'
import { centreOfSeveral } from './moveSet'
import { MoveGizmo } from './MoveGizmo'

const NO_OFFSET = { x: 0, y: 0, z: 0 }

export interface SeveralHandlesProps {
  /** The selected shapes that may be edited. */
  nodeIds: readonly ID[]
}

/**
 * Several shapes selected, 3D view, gizmo on: one gizmo at the centre of the selection that moves them
 * together, and one handle for their heights, at the shape selected last that has a height: its drag makes
 * every one of them that has a height taller or shorter by as much (free text lies flat and is left out).
 *
 * The centre of a selection is often on one of its shapes. Where the pointer is over a selected shape the
 * controls grab only on what is drawn of them, as those of a single shape do (crowding.ts): a press on the
 * shape next to an arrow moves the selection freely, it does not lift it or hold it to one axis.
 *
 * In the film of a recording that asked to show the tools of the canvas the move arrows stand alone, at rest
 * (handsDrawn.ts): the handle of the heights stands beside one shape and changes its corner as the camera
 * turns, so it would jump in a film.
 */
export function SeveralHandles({ nodeIds }: SeveralHandlesProps) {
  // The drawing as the stage draws it: the handles stand of the shapes as the phase shown has them.
  const doc = useDocWithShapesOnStage()
  const filmed = useUI(canvasToolsFilmed)
  const dragging = useHandsDrawn((s) => handleFamily(draggedHandle(s)))
  const key = nodeIds.join(' ')
  const nodes = useMemo(
    () =>
      key
        .split(' ')
        .map((id) => doc.nodes[id])
        .filter((n): n is NodeItem => !!n),
    [doc, key],
  )
  const origin = useMemo(() => centreOfSeveral(doc, nodes), [doc, nodes])
  const tall = useMemo(() => underOneHandle(nodes), [nodes])
  const overBody = useCallback(
    (ray: Ray3) => nodes.some((node) => rayEntry(ray, node, nodeBaseY(doc, node)) !== null),
    [doc, nodes],
  )
  if (!origin) return null
  const [bearer] = tall
  return (
    <>
      {!filmed && bearer && (dragging === null || dragging === 'height') && (
        <HeightHandle key={bearer.id} nodeIds={tall.map((node) => node.id)} node={bearer} dragged={dragging === 'height'} />
      )}
      <MoveGizmo nodeIds={nodeIds} anchor={origin} offset={NO_OFFSET} axes overBody={overBody} dragging={dragging} />
    </>
  )
}
