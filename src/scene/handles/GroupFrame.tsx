import { useCallback, useMemo } from 'react'
import { footprintUnion, nodeBaseY } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import type { ID, NodeItem, Vec3 } from '../../model/types'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { worldToScreen } from '../bridge'
import type { Ray3 } from './axisMath'
import { resizeRoom } from './crowding'
import { rayEntry } from './dropTarget'
import { Grip } from './Grip'
import { HandleLine } from './HandleLine'
import { draggedHandle, FRAME, handleFamily } from './handleStore'
import { useHandsDrawn } from './handsDrawn'
import { CORNER_SIZE, PLANE_BLIND_SINE, PRIORITY } from './metrics'
import { startGroupResize } from './nodeDrags'
import { RESIZE_HANDLES } from './resizeMath'
import type { ResizeHandle } from './resizeMath'
import { cursorForScreenDirection, screenLength, sightLine } from './screenSpace'
import type { ViewInfo } from './screenSpace'
import { SeveralHandles } from './SeveralHandles'
import { useHandlePalette } from './useHandlePalette'

export interface GroupFrameProps {
  /** The shapes of the group that can be changed now: the frame stands round these and resizes these. */
  nodeIds: readonly ID[]
  /** What several shapes have stands too: at work in the 3D view with the gizmo on, in a film in every picture of the 3D view. */
  several: boolean
}

/** The four corners of a frame, clockwise from the north-west. */
const CORNERS: readonly ResizeHandle[] = ['nw', 'ne', 'se', 'sw'].map((id) => RESIZE_HANDLES.find((handle) => handle.id === id)!)

/**
 * One whole group, selected: one thin frame round the upright box of the footprints of its shapes, with a handle
 * on each of its four corners. A drag of a corner makes all the shapes larger or smaller together
 * (nodeDrags.ts `startGroupResize`). The frame lies on the sheet of the layer of the group, so the same frame
 * works looking straight down and from any angle; a group has no one top face.
 *
 * Over the body of a shape of the group a corner grabs only on what is drawn of it, and where the box is too
 * small on the screen for four corners, or its plane is seen edge on, there are none: the rules of the corners
 * of one shape (crowding.ts). While a corner is dragged the gizmo and the handle of the heights are away.
 */
export function GroupFrame({ nodeIds, several }: GroupFrameProps) {
  // The drawing as the stage draws it: the handles stand round the shapes as the phase shown has them.
  const doc = useDocWithShapesOnStage()
  const palette = useHandlePalette()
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
  const box = useMemo(() => footprintUnion(nodes), [nodes])
  const overBody = useCallback(
    (ray: Ray3) => nodes.some((node) => rayEntry(ray, node, nodeBaseY(doc, node)) !== null),
    [doc, nodes],
  )
  if (!box) return null

  const sheet = layerElevation(doc, nodes[0].layerId)
  const at = (x: number, z: number): Vec3 => ({ x, y: sheet, z })
  const cornerAt = (corner: ResizeHandle): Vec3 => at(corner.x > 0 ? box.maxX : box.minX, corner.z > 0 ? box.maxZ : box.minZ)
  const path = [...CORNERS, CORNERS[0]].flatMap((corner) => {
    const p = cornerAt(corner)
    return [p.x, p.y, p.z]
  })
  const middleX = (box.minX + box.maxX) / 2
  const middleZ = (box.minZ + box.maxZ) / 2
  // As for one shape: no corners where the frame's plane is seen edge on, or the box is too small on screen for four.
  const roomForCorners = (view: ViewInfo) => {
    if (Math.abs(sightLine(view.camera, at(middleX, middleZ)).y) <= PLANE_BLIND_SINE) return false
    const across = (a: Vec3, b: Vec3) => screenLength(view.camera, view.viewportHeight, a, b)
    return resizeRoom(across(at(box.minX, middleZ), at(box.maxX, middleZ)), across(at(middleX, box.minZ), at(middleX, box.maxZ))).corners
  }
  /** The resize cursor along the way a corner moves on screen: out from the middle of the frame. */
  const cursorOf = (corner: ResizeHandle, p: Vec3): string => {
    const a = worldToScreen(p)
    const b = worldToScreen(at(p.x + corner.x * (box.maxX - box.minX), p.z + corner.z * (box.maxZ - box.minZ)))
    return a && b ? cursorForScreenDirection(b.x - a.x, b.y - a.y) : 'move'
  }
  const resizing = dragging === FRAME

  return (
    <>
      <HandleLine path={path} color={palette.line} opacity={0.85} />
      {(dragging === null || resizing) &&
        CORNERS.map((corner) => {
          const p = cornerAt(corner)
          return (
            <Grip
              key={corner.id}
              id={`${FRAME}:${corner.id}`}
              at={p}
              shape="square"
              size={CORNER_SIZE}
              priority={PRIORITY.corner}
              cursor={() => cursorOf(corner, p)}
              usable={roomForCorners}
              overBody={overBody}
              onPress={(e) => startGroupResize(e, nodeIds, corner, cursorOf(corner, p))}
            />
          )
        })}
      {several && !resizing && <SeveralHandles nodeIds={nodeIds} />}
    </>
  )
}
