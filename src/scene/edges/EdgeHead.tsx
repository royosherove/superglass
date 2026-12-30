import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { BoxGeometry, ConeGeometry, Matrix4, Quaternion, SphereGeometry, Vector3 } from 'three'
import type { BufferGeometry, Camera, Mesh, MeshBasicMaterial } from 'three'
import type { MeasuredPath } from '../../geometry/path'
import type { Color, Vec3 } from '../../model/types'
import { usePartOnStage } from '../../store/shapeOnStage'
import { barSeat } from '../../ui/connectors/look/barFacing'
import type { BarSeat } from '../../ui/connectors/look/barFacing'
import { FADED_ORDER, fadedOut, fadeMaterial, fadeNow, laidOrder, layOnce, laysOnce, STEPPED_BACK_BIAS, steppedBack } from './fade'
import type { EdgeFade } from './fade'
import { glowPaint, paintGlow } from './glow'
import { headOnLine, headPlaced, headsMaySlide, slideHead } from './headPlaced'
import type { HeadKept } from './headPlaced'
import type { HeadPlacement } from './layout'
import { MIN_HEAD_PX, MIN_LINE_PX, OPEN_HEAD_PX } from './look'
import { worldPerPixel } from './screen'
import { paintTint } from './tint'

/**
 * Unit shapes shared by every connector, sized per head by the mesh's scale.
 * The cone has its tip at the origin and points along +Y; the ball is one unit across; the box is one unit
 * each way with its far face at the origin, so a bar grows back from the shape it lies against.
 */
let cone: BufferGeometry | undefined
let ball: BufferGeometry | undefined
let box: BufferGeometry | undefined

export function coneGeometry(): BufferGeometry {
  cone ??= new ConeGeometry(0.5, 1, 28, 1).translate(0, -0.5, 0)
  return cone
}

function ballGeometry(): BufferGeometry {
  ball ??= new SphereGeometry(0.5, 24, 16)
  return ball
}

function boxGeometry(): BufferGeometry {
  box ??= new BoxGeometry(1, 1, 1).translate(0, -0.5, 0)
  return box
}

const SKY = new Vector3(0, 1, 0)

/**
 * Turns the unit cone to point along `direction`, with its flat side level: its local X runs across the line
 * on the layer plane and its local Z is the thin way, so an arrowhead lying on a layer is a triangle from above.
 */
export function orientation(direction: Vec3): Quaternion {
  const forward = new Vector3(direction.x, direction.y, direction.z).normalize()
  const across = new Vector3().crossVectors(SKY, forward)
  if (across.lengthSq() < 1e-8) across.set(1, 0, 0)
  else across.normalize()
  const thin = new Vector3().crossVectors(across, forward)
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(across, forward, thin))
}

function noRaycast(): null {
  return null
}

const seenTip = new Vector3()
const seenBase = new Vector3()

/** How long a head that is `length` long is seen on the screen, in pixels, from where its tip and its base stand in the frame. */
function seenLength(at: Vec3, facing: Vec3, length: number, camera: Camera, size: { width: number; height: number }): number {
  seenTip.set(at.x, at.y, at.z).project(camera)
  seenBase.set(at.x - facing.x * length, at.y - facing.y * length, at.z - facing.z * length).project(camera)
  return Math.hypot(((seenTip.x - seenBase.x) * size.width) / 2, ((seenTip.y - seenBase.y) * size.height) / 2)
}

/**
 * The most an arrowhead is lengthened to be seen at its least length: one that points nearly at the camera stays
 * short on the screen rather than becoming a spear.
 */
const SEEN_STRETCH_MOST = 3

/**
 * How long an arrowhead must be, in the diagram's units, to be seen `leastPx` pixels long. Its tip is at `at`, it
 * points along `facing`, and `pixel` is how much of the diagram a pixel covers at its tip. One that lies across
 * the line of sight is that many pixels long; one that points partly at the camera is lengthened until it is
 * seen that long, `SEEN_STRETCH_MOST` times at the most.
 */
export function leastLengthSeen(at: Vec3, facing: Vec3, leastPx: number, pixel: number, camera: Camera, size: { width: number; height: number }): number {
  const across = leastPx * pixel
  const seen = seenLength(at, facing, across, camera, size)
  return across * Math.max(1, Math.min(SEEN_STRETCH_MOST, leastPx / Math.max(seen, 1e-6)))
}

/**
 * How each bar lay against its shape when it was last drawn, by connector and end. A connector that has just
 * been removed is drawn a moment longer from the route it had, when the document no longer knows it (or its
 * shape): its bar fades as it lay.
 */
const laid = new Map<string, { at: Vec3; seat: BarSeat }>()
const LAID_KEPT = 400

/**
 * Where a head lies and the way it faces. An arrowhead and a dot lie where the layout puts them and face the way
 * their line arrives. So does a bar wherever nearly all of it then shows; elsewhere it lies along the outline of
 * the shape it touches, and across a dent the end of its line stands in (`barSeat`), so that all of it shows.
 * The shape is read as the stage draws it, which the layout does not know.
 */
function useSeat(head: HeadPlacement): BarSeat {
  const edge = head.kind === 'bar' ? head.of?.edge : undefined
  const end = head.kind === 'bar' ? head.of?.end : undefined
  const node = usePartOnStage((drawn) => {
    if (edge === undefined || end === undefined) return null
    const nodeId = drawn.edges[edge]?.[end].nodeId
    return nodeId === undefined ? null : (drawn.nodes[nodeId] ?? null)
  })
  const { at, direction, width, length } = head
  return useMemo(() => {
    const asLaidOut = { facing: direction, at }
    if (edge === undefined || end === undefined) return asLaidOut
    const key = `${edge}:${end}`
    if (!node) {
      const last = laid.get(key)
      return last && Math.abs(last.at.x - at.x) + Math.abs(last.at.y - at.y) + Math.abs(last.at.z - at.z) < 1e-6 ? last.seat : asLaidOut
    }
    const seat = barSeat(node, at, direction, width / 2, length)
    if (!seat) {
      laid.delete(key)
      return asLaidOut
    }
    if (laid.size >= LAID_KEPT && !laid.has(key)) laid.clear()
    laid.set(key, { at, seat })
    return seat
  }, [edge, end, node, at, direction, width, length])
}

export interface EdgeHeadProps {
  head: HeadPlacement
  color: Color
  depthBias: number
  /** What makes the connector faint: being out of focus, the dive through its layers, something else being lit. */
  fade: EdgeFade
  /** How strongly the connector glows on the screen right now, 0 … 1, read every frame (glow.ts). */
  glow: () => number
  /** The colour of the head at the height of its glow; null for a head that keeps its colour (glow.ts). */
  glowColor: Color | null
  /** The colour the lens gives the head right now, read every frame; null while it has none (tint.ts). */
  tint: () => Color | null
  /**
   * The least the head measures on the screen, in pixels, and for an arrowhead the least it is SEEN to: a head
   * that stands on the line where it goes out (layout.ts, `inFlight`) often points up or down, and one that
   * points partly at the camera is seen shorter than it is. Absent, as for every head at a shape: `MIN_HEAD_PX`,
   * measured across the line of sight.
   */
  leastSeenPx?: number
  /** In the 3D view, the line that the head ends: an arrowhead that its own shape hides stands back on it (headPlaced.ts). */
  path?: MeasuredPath
}

/**
 * The end of a connector: a filled arrowhead whose tip touches the shape, a dot that sits against it, or a bar,
 * a short line across the end that lies against it.
 */
export function EdgeHead({ head, color, depthBias, fade, glow, glowColor, tint, leastSeenPx, path }: EdgeHeadProps) {
  const mesh = useRef<Mesh<BufferGeometry, MeshBasicMaterial>>(null)
  const paint = useMemo(() => glowPaint(color, glowColor), [color, glowColor])
  const seat = useSeat(head)
  const { x, y, z } = seat.facing
  const quaternion = useMemo(() => orientation({ x, y, z }), [x, y, z])
  const kept = useRef<HeadKept>(null)
  /** How far from its end the head was drawn in the last frame. */
  const drawnBack = useRef(0)

  // Heads keep a minimum size on screen, growing back from the tip, so direction still reads when zoomed out.
  useFrame(({ camera, size, frameloop, invalidate }, delta) => {
    const target = mesh.current
    if (!target) return
    const alpha = fadeNow(fade)
    const pixel = worldPerPixel(camera, size.height, head.at)
    const leastPx = leastSeenPx ?? MIN_HEAD_PX
    const long = Math.max(head.length, leastPx * pixel)
    const was = kept.current
    const now = path && head.kind === 'arrow' && head.of ? headPlaced(head, path, long, camera, was) : null
    kept.current = now
    // It slides only while the view turns: a line that is laid anew takes its head along, and a picture has it in place.
    const slides = now !== null && now.back !== drawnBack.current && was?.by === now.by && frameloop !== 'never' && headsMaySlide()
    drawnBack.current = now === null ? 0 : slides ? slideHead(drawnBack.current, now.back, long, delta) : now.back
    if (now !== null && drawnBack.current !== now.back) invalidate()
    const back = path && drawnBack.current > 0 ? headOnLine(head, path, long, drawnBack.current) : null
    // On a layer that is yet to be revealed there is no head, and none where the strokes of a hand say it (layout.ts) and are in sight.
    target.visible = !fadedOut(alpha) && (back !== null || !(head.byHand && head.length >= OPEN_HEAD_PX * pixel))
    if (!target.visible) return
    // A see-through head keeps writing depth and is drawn before its line, which runs a little way into it:
    // under the head the line then fails the depth test instead of showing through as a darker core.
    const faded = fadeMaterial(target.material, alpha, true)
    // Stepped back, it lies under the head of every connector that is not, where two end at one point (fade.ts),
    // and is laid down once, in the turn of its depth: two stepped-back heads at one point are no stronger than
    // one, and the one that shows is the one that lies on top when nothing is stepped back.
    const bias = steppedBack(fade) ? STEPPED_BACK_BIAS : depthBias
    if (target.material.polygonOffsetUnits !== bias) target.material.polygonOffsetUnits = bias
    const once = faded && laysOnce(fade)
    target.renderOrder = faded ? laidOrder(FADED_ORDER.head, depthBias, once) : 0
    layOnce(target.material, once)
    // The head takes the colour of its line, in a lens and as work lights it up, and keeps its size.
    if (!paintTint(target.material, paint.base, tint())) paintGlow(target.material, paint, glow())
    if (head.kind === 'bar') {
      // A bar is measured across the line: it never spans fewer pixels than another end is long. Along the
      // line and up it is never thinner than a line is drawn, so that it does not fade away before its line.
      const wide = Math.max(1, (leastPx * pixel) / Math.max(head.width, 1e-6))
      const least = MIN_LINE_PX * pixel
      target.scale.set(head.width * wide, Math.max(head.length * wide, least), Math.max(head.thickness * wide, least))
      return
    }
    const least = leastSeenPx !== undefined && head.kind === 'arrow' ? leastLengthSeen(seat.at, seat.facing, leastSeenPx, pixel, camera, size) : leastPx * pixel
    const grow = Math.max(1, least / Math.max(head.length, 1e-6))
    target.scale.set(head.width * grow, head.length * grow, head.thickness * grow)
    if (back) {
      target.position.copy(back.at)
      target.quaternion.copy(orientation(back.direction))
    } else {
      target.position.copy(seat.at)
      target.quaternion.copy(quaternion)
    }
  })

  return (
    <mesh
      ref={mesh}
      position={[seat.at.x, seat.at.y, seat.at.z]}
      quaternion={quaternion}
      scale={[head.width, head.length, head.thickness]}
      raycast={noRaycast}
    >
      <primitive object={head.kind === 'arrow' ? coneGeometry() : head.kind === 'bar' ? boxGeometry() : ballGeometry()} attach="geometry" />
      <meshBasicMaterial color={color} toneMapped={false} polygonOffset polygonOffsetFactor={0} polygonOffsetUnits={depthBias} />
    </mesh>
  )
}
