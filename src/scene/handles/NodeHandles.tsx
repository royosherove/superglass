import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useMemo, useRef, useState } from 'react'
import { hasOfficialArt } from '../../art'
import { nodeFootprint } from '../../geometry/outline'
import { isSankeyBar } from '../../geometry/sankeyBar'
import { kindHasBody } from '../../geometry/shapes3d'
import { footprintBounds, footprintCorners, rotateLocal } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import type { ID, NodeItem, ShapeKind, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useShapeOnStage } from '../../store/shapeOnStage'
import { worldToScreen } from '../bridge'
import type { Ray3 } from './axisMath'
import { gizmoStand, standCorner } from './crowding'
import { ROTATE_CURSOR } from './cursor'
import { rayEntry } from './dropTarget'
import { faceRoom } from './faceRoom'
import { Grip } from './Grip'
import { HandleLine } from './HandleLine'
import { draggedHandle, handleFamily, hotHandle } from './handleStore'
import { useHandsDrawn } from './handsDrawn'
import { HeightHandle } from './HeightHandle'
import { heightHandleAt, knobSaysSide } from './heightStand'
import { CORNER_SIZE, KNOB_EAST, KNOB_NORTH, KNOB_SIZE, PLANE_BLIND_SINE, PRIORITY, SIDE_SIZE } from './metrics'
import { MoveGizmo } from './MoveGizmo'
import { startResize, startRotate } from './nodeDrags'
import { offsetPoint } from './pointer'
import { Readout } from './Readout'
import type { ReadoutPlace } from './Readout'
import { angleText, sizeText } from './readoutText'
import { RESIZE_HANDLES, resizeHandlePoint, resizeHandlesFor } from './resizeMath'
import type { ResizeHandle } from './resizeMath'
import { cursorForScreenDirection, sightLine } from './screenSpace'
import type { ViewInfo } from './screenSpace'
import { useHandlePalette } from './useHandlePalette'

export interface NodeHandlesProps {
  nodeId: ID
  /** 3D view: also show the height's handle and the lift arrow. */
  vertical: boolean
  /** 3D view with the gizmo on: also show the X / Z arrows and the plane square. */
  gizmo: boolean
}

/**
 * Kinds whose silhouette is (all but) their bounding rectangle. The scene already outlines a selected shape
 * along its silhouette, so for these a frame of our own would only double that line; for the others (a cloud,
 * a diamond, a cylinder, a piece of artwork…) the frame is what ties the corner handles to the shape.
 */
const RECTANGULAR: ReadonlySet<ShapeKind> = new Set(['box', 'roundedBox', 'note', 'image', 'zone', 'text', 'pipe'])

/**
 * The resize cursor for a handle: along the direction the handle actually moves in on screen, so it is right
 * for a rotated shape and from any camera angle.
 */
function resizeCursor(node: NodeItem, handle: ResizeHandle, at: Vec3): string {
  const step = rotateLocal(node, handle.x * 40, handle.z * 40)
  const a = worldToScreen(at)
  const b = worldToScreen({ x: at.x + step.x, y: at.y, z: at.z + step.z })
  return a && b ? cursorForScreenDirection(b.x - a.x, b.y - a.y) : 'move'
}

/**
 * Handles on one selected shape: eight resize handles around its footprint (joined by a frame where the shape's
 * own outline does not already do that), the rotate knob, and in the 3D view the height's handle, the lift arrow
 * and the gizmo.
 * A shape made of artwork has the four corner handles and no side ones: they scale it as a whole (Shift frees it).
 * A bar of a Sankey wears the handles that move it and, in the 3D view, the handle of its height, and no other:
 * its Sankey lays how long and how thick it is, and it is neither turned nor lifted (geometry/sankeyBar.ts).
 *
 * Pressing on the shape itself always moves it (crowding.ts): the handles thin out as it gets small on screen,
 * over the shape they grab only on what is drawn of them, and the 3D controls stand beside it, not on it.
 */
export function NodeHandles({ nodeId, vertical, gizmo }: NodeHandlesProps) {
  // The frame and the handles stand on the body that is drawn.
  const node = useShapeOnStage(nodeId)
  const elevation = useDoc((s) => {
    const n = s.doc.nodes[nodeId]
    return n ? layerElevation(s.doc, n.layerId) : 0
  })
  const bar = useDoc((s) => isSankeyBar(s.doc, nodeId))
  const palette = useHandlePalette()
  const get = useThree((s) => s.get)
  // In a film the hands at rest (handsDrawn.ts): nothing steps back for a drag and no plate says a size or an angle.
  const dragging = useHandsDrawn((s) => handleFamily(draggedHandle(s)))
  const dragged = useHandsDrawn(draggedHandle)
  const hot = useHandsDrawn(hotHandle)

  // Everything sits on the top face, so the same handles work looking straight down (2D) and from any angle (3D).
  const top = node ? elevation + node.lift + node.size.height : 0
  const corners = useMemo(() => (node ? footprintCorners(node) : null), [node])
  const framePath = useMemo(
    () => (corners ? [...corners, corners[0]].flatMap((c) => [c.x, top, c.z]) : []),
    [corners, top],
  )
  // Where the pointer is over the shape itself, its handles grab only on what is drawn of them.
  const base = node ? elevation + node.lift : 0
  const overBody = useCallback((ray: Ray3) => !!node && rayEntry(ray, node, base) !== null, [node, base])
  // A lifted shape is tied to its layer: a line down from the middle of its base to its footprint on the sheet.
  const lifted = !!node && vertical && node.lift !== 0
  const dropLine = useMemo(
    () => (node && lifted ? [node.position.x, base, node.position.z, node.position.x, elevation, node.position.z] : []),
    [node, lifted, base, elevation],
  )
  const footPath = useMemo(() => {
    if (!node || !lifted) return []
    const outline = nodeFootprint(node)
    return [...outline, outline[0]].flatMap((p) => {
      const turned = rotateLocal(node, p.x, p.z)
      return [node.position.x + turned.x, elevation, node.position.z + turned.z]
    })
  }, [node, lifted, elevation])
  // Which corner the 3D controls stand at follows the camera: looked at every frame, redrawn when it changes.
  const [, setCorner] = useState(standCorner)
  const corner = useRef('')
  useFrame(({ invalidate }) => {
    const now = standCorner()
    if (now === corner.current) return
    corner.current = now
    setCorner(now)
    invalidate()
  })
  if (!node || !corners) return null

  const [, ne] = corners.map((c) => ({ x: c.x, y: top, z: c.z }))
  const centre = { x: node.position.x, y: top, z: node.position.z }

  // Which handles there is room for depends on how the top face looks on screen right now: how far apart its
  // opposite sides are (faceRoom.ts), and whether it is seen at all (edge-on, the handles would sit in a row
  // and the pointer could not be followed on the face anyway).
  const faceShows = (view: ViewInfo) => Math.abs(sightLine(view.camera, centre).y) > PLANE_BLIND_SINE
  const room = (view: ViewInfo) => faceRoom(node, top, view)
  const roomForCorners = (view: ViewInfo) => faceShows(view) && room(view).corners
  const roomForSide = (handle: ResizeHandle) => (view: ViewInfo) =>
    faceShows(view) && (handle.x === 0 ? room(view).northSouth : room(view).eastWest)

  const idle = dragging === null
  // The size is shown next to the handle being dragged, so it follows the pointer.
  const draggedResize = dragging === 'resize' ? RESIZE_HANDLES.find((h) => `resize:${h.id}` === dragged) : undefined
  const draggedPoint = draggedResize && resizeHandlePoint(node, draggedResize)
  const resizing = draggedPoint && { x: draggedPoint.x, y: top, z: draggedPoint.z }
  // The knob keeps its place relative to the shape's own north-east corner, so it turns with the shape.
  const knobShift = rotateLocal(node, KNOB_EAST, -KNOB_NORTH)
  const knobOffset = { x: knobShift.x, y: 0, z: knobShift.z }
  // The move controls stand beside the shape, level with its top, outside the corner of the room it takes up that
  // is furthest left on screen: its face is where it is grabbed to move it and where its name is (crowding.ts).
  // The height's handle stands outside the opposite corner (heightStand.ts).
  const bounds = footprintBounds(node)
  const stand = gizmoStand(bounds)
  const gizmoAnchor = { x: stand.corner.x, y: top, z: stand.corner.z }
  const gizmoOffset = { x: stand.outset.x, y: 0, z: stand.outset.z }
  const tall = vertical && kindHasBody(node.kind)
  /**
   * On which side of the knob its angle stands under a resting pointer: clear of the height's capsule, which
   * stands beside the knob in the view 3D opens with (heightStand.ts `knobSaysSide`).
   */
  const knobSays = (): ReadoutPlace => {
    const knob = worldToScreen(offsetPoint(ne, knobOffset))
    const handle = tall ? heightHandleAt(node, top, { camera: get().camera, viewportHeight: get().size.height }) : null
    return knob ? knobSaysSide(knob, handle && worldToScreen(handle.foot)) : 'beside'
  }

  return (
    <>
      {!RECTANGULAR.has(node.kind) && <HandleLine path={framePath} color={palette.line} opacity={0.85} />}
      {lifted && (
        <>
          <HandleLine path={footPath} color={palette.line} opacity={0.55} />
          <HandleLine path={dropLine} color={palette.line} dashed opacity={0.8} />
        </>
      )}

      {!bar &&
        (idle || dragging === 'resize') &&
        resizeHandlesFor(node.kind).map((handle) => {
          const p = resizeHandlePoint(node, handle)
          const at = { x: p.x, y: top, z: p.z }
          const corner = handle.x !== 0 && handle.z !== 0
          return (
            <Grip
              key={handle.id}
              id={`resize:${handle.id}`}
              at={at}
              shape="square"
              size={corner ? CORNER_SIZE : SIDE_SIZE}
              priority={corner ? PRIORITY.corner : PRIORITY.side}
              cursor={() => resizeCursor(node, handle, at)}
              usable={corner ? roomForCorners : roomForSide(handle)}
              overBody={overBody}
              onPress={(e) => startResize(e, nodeId, handle, resizeCursor(node, handle, at))}
            />
          )
        })}

      {(idle || dragging === 'rotate') && !hasOfficialArt(node) && !bar && ( // an official picture is not turned, and neither is a bar: no knob
        <Grip
          id="rotate"
          at={ne}
          offset={knobOffset}
          shape="circle"
          size={KNOB_SIZE}
          glyph
          priority={PRIORITY.point}
          cursor={ROTATE_CURSOR}
          usable={roomForCorners}
          overBody={overBody}
          onPress={(e) => startRotate(e, nodeId, ROTATE_CURSOR)}
        />
      )}

      {tall && (idle || dragging === 'height') && (
        <HeightHandle nodeIds={[nodeId]} node={node} dragged={dragging === 'height'} />
      )}

      {vertical && (gizmo || !bar) && dragging !== 'resize' && dragging !== 'rotate' && (
        <MoveGizmo
          nodeIds={[nodeId]}
          anchor={gizmoAnchor}
          offset={gizmoOffset}
          axes={gizmo}
          lifts={!bar}
          single={node}
          overBody={overBody}
          dragging={dragging}
        />
      )}

      {resizing && <Readout at={resizing} text={sizeText(node.size.width, node.size.depth)} />}
      {/* While the knob is dragged the other handles are away, the capsule too: the angle stands beside it. */}
      {(dragging === 'rotate' || (idle && hot === 'rotate')) && (
        <Readout at={offsetPoint(ne, knobOffset)} text={angleText(node.rotation)} place={idle ? knobSays() : 'beside'} />
      )}
    </>
  )
}
