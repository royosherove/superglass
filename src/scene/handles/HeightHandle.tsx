import { useFrame, useThree } from '@react-three/fiber'
import { useRef, useState } from 'react'
import * as THREE from 'three'
import { HEIGHT_ROW, heightUnderPointer, heightWhileDragged, layerReached } from '../../commands/heightSays'
import { nodeBaseY, nodeTopY } from '../../model/geometry'
import type { ID, NodeItem, Vec3 } from '../../model/types'
import { canvasToolsFilmed } from '../../store/canvasToolsHidden'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { showPropertiesRow } from '../overlay/showProperties'
import type { Ray3 } from './axisMath'
import { dotQuadSize, UNIT_QUAD } from './dotMaterial'
import type { DotLook } from './dotMaterial'
import { pickDropTarget } from './dropTarget'
import { HandleLine } from './HandleLine'
import { hotHandle } from './handleStore'
import { useHandsDrawn } from './handsDrawn'
import { heightHandleAt, heightOfSeveralAt, plateRise, plateSideAt } from './heightStand'
import { HitArea } from './HitArea'
import { BORDER, HEIGHT_SIZE, ORDER, PRIORITY } from './metrics'
import { axisCursor, startHeight } from './nodeDrags'
import { Readout } from './Readout'
import type { ReadoutPlace } from './Readout'
import { heightText } from './readoutText'
import type { ViewInfo } from './screenSpace'
import { useDotMaterial } from './useDotMaterial'
import { useHandlePalette } from './useHandlePalette'

const UPRIGHT: Vec3 = { x: 0, y: 1, z: 0 }
const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 }

/**
 * After the camera of this frame is set (the rig, at -0.5) and before the plate reads where it stands (drei's
 * Html, an ordinary frame callback): the plate is placed in the same frame as the capsule it belongs to.
 */
const PLACE_PRIORITY = -0.25

export interface HeightHandleProps {
  /** The shapes its drag makes taller or shorter; the first is the one it stands at. */
  nodeIds: readonly ID[]
  /** The shape it stands at: the plate says its height. */
  node: NodeItem
  /** True while this handle is the one being dragged. */
  dragged: boolean
  /** Where the move arrows of several selected shapes stand: their one handle keeps clear of them. Left out for one shape. */
  middle?: Vec3
}

/** How the handle stands for a view (heightStand.ts `heightHandleAt`, and `heightOfSeveralAt` for several shapes); null where it is not offered. */
type Standing = ReturnType<typeof heightHandleAt>

/** What of that the plate is drawn from: a word at rest only on a shape with room, and the side it stands on. */
type PlateStance = { roomy: boolean; side: ReadoutPlace } | null

function sameStance(a: PlateStance, b: PlateStance): boolean {
  return a === b || (a !== null && b !== null && a.roomy === b.roomy && a.side === b.side)
}

const up = new THREE.Vector3()
const projected = new THREE.Vector3()

/** How far from the left edge of a stage `stageWidth` px wide a world point is drawn, for a camera as it stands now. */
function acrossStage(point: Vec3, camera: THREE.Camera, stageWidth: number): number {
  camera.updateMatrixWorld()
  return ((projected.set(point.x, point.y, point.z).project(camera).x + 1) / 2) * stageWidth
}

/** `pixels` up the screen, as a step in the world, for a camera: the capsule's body is above its foot on screen. */
function upTheScreen(camera: THREE.Camera, pixels: number, scale: number): THREE.Vector3 {
  return up.set(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(pixels * scale)
}

/**
 * The handle that changes a shape's height, in the 3D view: an upright capsule with an arrowhead up and one
 * down, on a thin post as tall as the shape, with a plate that says "Height 28" while no pointer is near.
 * Pulled up, the shape grows under the pointer; pulled down, it gets shorter.
 *
 * It stands beside the shape, at the corner opposite the move controls (heightStand.ts), so it is told at a
 * glance from the arrow that lifts; and it is a capsule because the rotate knob and the connection dots are
 * discs. It faces the camera and keeps its size in pixels; its foot is level with the top face, its body above
 * that on screen. Over any shape it grabs only on what is drawn of it, so a press beside it is that shape's.
 * Where the camera looks along the upright (from the top, at the middle of the view) it is not offered.
 *
 * Several selected shapes follow one handle, at the shape selected last (SeveralHandles.tsx), on the side of it
 * that keeps the handle clear of their move arrows (heightStand.ts `heightOfSeveralAt`): its plate says that
 * shape's height, and while it is dragged by how much each of them has changed. A double click on it is its
 * own too, never the shape's or the connector's that lies under it: it brings the Design tab's field "Height"
 * into sight with the keyboard in it, for a number that is typed.
 *
 * In the film of a recording that asked to show the tools of the canvas it stands at rest (handsDrawn.ts), with
 * its post and without its plate: a plate is of the page and in no picture of the stage.
 */
export function HeightHandle({ nodeIds, node, dragged, middle }: HeightHandleProps) {
  // The drawing as the stage draws it: the handles stand at the shape as the phase shown has them.
  const doc = useDocWithShapesOnStage()
  const palette = useHandlePalette()
  const get = useThree((s) => s.get)
  const invalidate = useThree((s) => s.invalidate)
  const filmed = useUI(canvasToolsFilmed)
  const hot = useHandsDrawn((s) => hotHandle(s) === 'height')
  // While the pointer is on another handle that one speaks: two plates side by side would lie on each other.
  // The lift arrow's sentence names this handle and keeps clear of it and of this plate (heightStand.ts
  // `liftSaysSide`): there the plate stays, as the name of the handle the sentence points to.
  const otherSpeaks = useHandsDrawn((s) => !['height', 'lift', null].includes(hotHandle(s)))
  const post = useRef<THREE.Group>(null)
  const capsule = useRef<THREE.Group>(null)
  const plate = useRef<THREE.Group>(null)
  /** The height at the press: the plate of several shapes says how much each has changed since. */
  const [pressedAt, setPressedAt] = useState(node.size.height)

  const base = nodeBaseY(doc, node)
  const top = nodeTopY(doc, node)

  const standing = (view: ViewInfo): Standing =>
    middle ? heightOfSeveralAt(node, base, top, middle, view) : heightHandleAt(node, top, view)
  const viewNow = (): ViewInfo => ({ camera: get().camera, viewportHeight: get().size.height })
  const stanceOf = (at: Standing, camera: THREE.Camera, stageWidth: number): PlateStance =>
    at && { roomy: at.roomy, side: plateSideAt(at, acrossStage(at.foot, camera, stageWidth), stageWidth) }

  // How the plate stands follows the camera: looked at every frame, drawn again when it changes.
  const [stance, setStance] = useState(() => stanceOf(standing(viewNow()), get().camera, get().size.width))
  useFrame(({ camera, size }) => {
    const at = standing({ camera, viewportHeight: size.height })
    const now = stanceOf(at, camera, size.width)
    for (const part of [post.current, capsule.current]) if (part) part.visible = at !== null
    if (at && now) {
      post.current?.position.set(at.foot.x, base, at.foot.z)
      // The capsule stands on its foot: its middle is half its height up the screen from there.
      capsule.current?.position.copy(upTheScreen(camera, HEIGHT_SIZE, at.scale).add(at.foot))
      capsule.current?.scale.setScalar(at.scale)
      capsule.current?.quaternion.copy(camera.quaternion)
      plate.current?.position.copy(upTheScreen(camera, plateRise(now.side), at.scale).add(at.foot))
    }
    if (sameStance(now, stance)) return
    setStance(now)
    invalidate()
  }, PLACE_PRIORITY)

  const look: DotLook = {
    shape: 'capsule',
    size: hot ? HEIGHT_SIZE + 2 : HEIGHT_SIZE,
    fill: hot ? palette.line : palette.fill,
    stroke: hot ? palette.fill : palette.line,
    border: BORDER,
    glyph: true,
  }
  const quad = dotQuadSize(look)
  const material = useDotMaterial(look)

  /** The capsule as drawn is a line with a radius: from the middle of its lower round end to that of its upper one. */
  const extent = (camera: THREE.Camera, viewportHeight: number) => {
    const at = standing({ camera, viewportHeight })
    if (!at) return null
    const end = (pixels: number) => {
      const p = upTheScreen(camera, pixels, at.scale).add(at.foot)
      return { x: p.x, y: p.y, z: p.z }
    }
    return { a: end(HEIGHT_SIZE / 2), b: end(HEIGHT_SIZE * 1.5) }
  }
  // Over any shape, the selected one or a neighbour, a press beside what is drawn of the capsule is that shape's.
  const overBody = (ray: Ray3) => pickDropTarget(doc, ray, () => true) !== null
  /** The resize cursor along the upright, as it runs on screen where the handle stands: asked only while it is offered. */
  const cursor = (at: Standing = standing(viewNow())) => axisCursor(at?.foot ?? ORIGIN, UPRIGHT)

  const through = layerReached(doc, node)
  const height = node.size.height
  const together = nodeIds.length > 1 ? { by: height - pressedAt, shapes: nodeIds.length } : null
  const says = dragged
    ? heightWhileDragged(height, through, together)
    : hot
      ? heightUnderPointer(height, through)
      : stance?.roomy && !otherSpeaks && !filmed
        ? heightText(height)
        : null

  return (
    <>
      <group ref={post}>
        <HandleLine path={[0, 0, 0, 0, top - base, 0]} color={palette.line} />
      </group>
      <group ref={capsule}>
        <mesh
          geometry={UNIT_QUAD}
          material={material}
          scale={[quad, quad, 1]}
          renderOrder={hot ? ORDER.hot : ORDER.grip}
          frustumCulled={false}
        />
      </group>
      <group ref={plate}>{stance && says && <Readout at={ORIGIN} text={says} place={stance.side} />}</group>
      <HitArea
        id="height"
        geometry={extent}
        radius={HEIGHT_SIZE / 2}
        priority={PRIORITY.point}
        cursor={cursor}
        overBody={overBody}
        onPress={(e) => {
          const at = standing(viewNow())
          if (!at) return
          setPressedAt(height)
          startHeight(e, nodeIds, at.foot, cursor(at))
        }}
        onDoubleClick={(e) => {
          e.stopPropagation()
          showPropertiesRow(HEIGHT_ROW)
        }}
      />
    </>
  )
}
