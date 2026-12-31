import { useThree } from '@react-three/fiber'
import { useCallback } from 'react'
import { liftUnderPointer } from '../../commands/heightSays'
import { kindHasBody } from '../../geometry/shapes3d'
import type { ID, NodeItem, Vec3 } from '../../model/types'
import { stageOnPage, worldToScreen } from '../bridge'
import { Arrow } from './Arrow'
import type { Ray3 } from './axisMath'
import { dotQuadSize, UNIT_QUAD } from './dotMaterial'
import type { DotLook } from './dotMaterial'
import { hotHandle } from './handleStore'
import { useHandsDrawn } from './handsDrawn'
import { heightHandleAt, liftSaysSide, plateSide } from './heightStand'
import { HitArea } from './HitArea'
import type { HitGeometry } from './HitArea'
import {
  AXIS_BLIND_COSINE,
  AXIS_FROM,
  AXIS_TO,
  BORDER,
  HEIGHT_SIZE,
  ORDER,
  PLANE_BLIND_SINE,
  PLANE_FROM,
  PLANE_TO,
  PRIORITY,
} from './metrics'
import { axisCursor, startAxisMove, startLift, startPlaneMove } from './nodeDrags'
import { PixelGroup } from './PixelGroup'
import { offsetPoint } from './pointer'
import { Readout } from './Readout'
import type { ReadoutPlace } from './Readout'
import { liftText } from './readoutText'
import { looksAlong, sightLine, worldPerPixel } from './screenSpace'
import type { ViewInfo } from './screenSpace'
import { useDotMaterial } from './useDotMaterial'
import { useHandlePalette } from './useHandlePalette'

const AXIS_X: Vec3 = { x: 1, y: 0, z: 0 }
const AXIS_Y: Vec3 = { x: 0, y: 1, z: 0 }
const AXIS_Z: Vec3 = { x: 0, y: 0, z: 1 }

export interface MoveGizmoProps {
  /** The shapes the controls move (already narrowed to the ones that may be edited). */
  nodeIds: readonly ID[]
  /** World point the controls are anchored at: on top of one shape, or the centre of several. */
  anchor: Vec3
  /**
   * Where the controls stand relative to the anchor, in screen pixels along the world axes. Those of one shape
   * stand beside it, outside the corner furthest left on screen, so they never cover it (`gizmoStand` in crowding.ts).
   */
  offset: Vec3
  /** Show the X and Z arrows and the plane square (the 3ds Max gizmo), not only the lift arrow. */
  axes: boolean
  /** Show the lift arrow: off for a shape that is not lifted, a bar of a Sankey. On where it is not said. */
  lifts?: boolean
  /** The one shape these controls belong to, when it is one: the lift arrow says its lift, and where its height is changed. */
  single?: NodeItem
  /**
   * True where a pointer ray is over that shape: there these controls grab only on what is drawn of them, so
   * that from a direction in which one of them lies across a wall of the shape, the wall still moves the shape.
   */
  overBody?: (ray: Ray3) => boolean
  /** Family of the handle being dragged (see handleStore.ts), or null. */
  dragging: string | null
}

/**
 * The controls that move a selection in the 3D view: the arrow that lifts it off its layer, and (with the gizmo
 * on) the red X and blue Z arrows that move it along one axis of its layer plus the square between them that
 * moves it freely on that plane. With the gizmo on, the lift arrow is its green Y axis. The arrow that points up
 * is where a person looks for "taller", so under a resting pointer it says where the height is changed
 * (HeightHandle.tsx).
 */
export function MoveGizmo({ nodeIds, anchor, offset, axes, lifts = true, single, overBody, dragging }: MoveGizmoProps) {
  const palette = useHandlePalette()
  const get = useThree((s) => s.get)
  const hot = useHandsDrawn(hotHandle)
  const { x, y, z } = anchor

  // An arrow seen end-on is a dot that cannot be dragged anywhere: it steps aside until the view turns.
  const upright = useCallback((view: ViewInfo) => !looksAlong(view, { x, y, z }, AXIS_Y, AXIS_BLIND_COSINE), [x, y, z])
  const alongX = useCallback((view: ViewInfo) => !looksAlong(view, { x, y, z }, AXIS_X, AXIS_BLIND_COSINE), [x, y, z])
  const alongZ = useCallback((view: ViewInfo) => !looksAlong(view, { x, y, z }, AXIS_Z, AXIS_BLIND_COSINE), [x, y, z])

  // While one control is dragged the others step back: only its own kind stays.
  const moving = dragging === 'lift' || dragging === 'axis'
  const idle = dragging === null
  const showArrows = idle || moving
  const vertical = axes ? palette.y : palette.line
  /** Where the controls stand in the world right now (it depends on the zoom, so it is worked out when needed). */
  const stand = () => offsetPoint(anchor, offset)
  /**
   * What the lift arrow of one shape says under a resting pointer, and on which side of it. Its sentence names
   * the height's handle, which stands on the arrow's right with the shape: the sentence goes where it lies on
   * nothing of that handle (heightStand.ts `liftSaysSide`), and where no side has that room the arrow says its
   * lift alone, as while it is dragged.
   */
  const liftSays = (node: NodeItem): { text: string; place: ReadoutPlace } => {
    const arrow = worldToScreen(stand())
    const stage = stageOnPage()
    const hasHeight = kindHasBody(node.kind)
    const sentence = { text: liftUnderPointer(node.lift, hasHeight), place: 'above' as ReadoutPlace }
    if (!arrow || !stage) return sentence
    const stageLeft = stage.toPage(0, 0).x
    const handle = hasHeight ? heightHandleAt(node, y, { camera: get().camera, viewportHeight: get().size.height }) : null
    const foot = handle && worldToScreen(handle.foot)
    // The handle's own plate stands right of its capsule, or left of it: then it is the first thing on the arrow's right.
    const capsuleFirst = foot && plateSide(foot.x - stageLeft, stage.width) === 'above'
    const roomRight = !foot ? Infinity : capsuleFirst ? foot.x - HEIGHT_SIZE / 2 - arrow.x : 0
    const place = liftSaysSide(arrow.x - stageLeft, roomRight)
    return place ? { ...sentence, place } : { text: liftText(node.lift), place: 'above' }
  }

  return (
    <>
      {lifts && showArrows && (
        <Arrow
          id="lift"
          origin={anchor}
          offset={offset}
          direction={AXIS_Y}
          from={AXIS_FROM}
          to={AXIS_TO}
          color={vertical}
          priority={PRIORITY.arrow}
          cursor={() => axisCursor(anchor, AXIS_Y)}
          usable={upright}
          overBody={overBody}
          nameOf={single?.id}
          onPress={(e) => startLift(e, nodeIds, stand(), axisCursor(anchor, AXIS_Y))}
        />
      )}
      {axes && showArrows && (
        <>
          <Arrow
            id="axis:x"
            origin={anchor}
            offset={offset}
            direction={AXIS_X}
            from={AXIS_FROM}
            to={AXIS_TO}
            color={palette.x}
            priority={PRIORITY.arrow}
            cursor={() => axisCursor(anchor, AXIS_X)}
            usable={alongX}
            overBody={overBody}
            nameOf={single?.id}
            onPress={(e) => startAxisMove(e, nodeIds, stand(), 'x', axisCursor(anchor, AXIS_X))}
          />
          <Arrow
            id="axis:z"
            origin={anchor}
            offset={offset}
            direction={AXIS_Z}
            from={AXIS_FROM}
            to={AXIS_TO}
            color={palette.z}
            priority={PRIORITY.arrow}
            cursor={() => axisCursor(anchor, AXIS_Z)}
            usable={alongZ}
            overBody={overBody}
            nameOf={single?.id}
            onPress={(e) => startAxisMove(e, nodeIds, stand(), 'z', axisCursor(anchor, AXIS_Z))}
          />
          <PlaneSquare nodeIds={nodeIds} anchor={anchor} offset={offset} overBody={overBody} />
        </>
      )}
      {single && dragging === 'lift' && <Readout at={stand()} text={liftText(single.lift)} />}
      {single && idle && hot === 'lift' && <Readout at={stand()} {...liftSays(single)} />}
    </>
  )
}

const PLANE_SIZE = PLANE_TO - PLANE_FROM
const PLANE_CENTRE = (PLANE_FROM + PLANE_TO) / 2

/** The square between the X and Z arrows: drag it to move freely on the layer plane. */
function PlaneSquare({
  nodeIds,
  anchor,
  offset,
  overBody,
}: {
  nodeIds: readonly ID[]
  anchor: Vec3
  offset: Vec3
  overBody?: (ray: Ray3) => boolean
}) {
  const palette = useHandlePalette()
  const hot = useHandsDrawn((s) => hotHandle(s) === 'axis:plane')
  const { x, y, z } = anchor
  const cx = offset.x + PLANE_CENTRE
  const cy = offset.y
  const cz = offset.z + PLANE_CENTRE

  const look: DotLook = {
    shape: 'square',
    size: PLANE_SIZE,
    fill: palette.line,
    stroke: palette.line,
    border: BORDER,
    fillOpacity: hot ? 0.75 : 0.28,
  }
  const quad = dotQuadSize(look)
  const material = useDotMaterial(look)

  // Seen edge-on the square is a sliver and dragging on the plane goes wild: leave it out.
  const usable = useCallback(
    (view: ViewInfo) => Math.abs(sightLine(view.camera, { x, y, z }).y) > PLANE_BLIND_SINE,
    [x, y, z],
  )

  const geometry = useCallback<HitGeometry>(
    (camera, viewportHeight) => {
      if (!usable({ camera, viewportHeight })) return null
      const scale = worldPerPixel(camera, viewportHeight, { x, y, z })
      if (scale <= 0) return null
      return { a: { x: x + cx * scale, y: y + cy * scale, z: z + cz * scale } }
    },
    [x, y, z, cx, cy, cz, usable],
  )

  return (
    <>
      <PixelGroup at={anchor} usable={usable}>
        <mesh
          geometry={UNIT_QUAD}
          material={material}
          position={[cx, cy, cz]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[quad, quad, 1]}
          renderOrder={hot ? ORDER.hot : ORDER.arrow}
          frustumCulled={false}
        />
      </PixelGroup>
      <HitArea
        id="axis:plane"
        geometry={geometry}
        radius={PLANE_SIZE / 2}
        priority={PRIORITY.plane}
        cursor="move"
        overBody={overBody}
        onPress={(e) => startPlaneMove(e, nodeIds, offsetPoint(anchor, offset))}
      />
    </>
  )
}
