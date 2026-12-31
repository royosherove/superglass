import { useFrame } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useCallback, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ID, Vec3 } from '../../model/types'
import { FAINT_ARROW, useRim } from '../inside/rimState'
import type { Ray3 } from './axisMath'
import { hotHandle } from './handleStore'
import { useHandsDrawn } from './handsDrawn'
import { HitArea } from './HitArea'
import type { HitGeometry } from './HitArea'
import { ARROW_GRAB_RADIUS, ARROW_HEAD, ARROW_HEAD_RADIUS, ORDER, SHAFT_RADIUS } from './metrics'
import { worldPerPixel } from './screenSpace'
import type { ViewInfo } from './screenSpace'
import { useHandlePalette } from './useHandlePalette'

/** Unit shaft and arrowhead along +Y, centred on the origin; scaled per arrow. Shared by every arrow. */
const SHAFT = new THREE.CylinderGeometry(1, 1, 1, 10, 1)
const HEAD = new THREE.ConeGeometry(1, 1, 24, 1)
const UP = new THREE.Vector3(0, 1, 0)

export interface ArrowProps {
  /** Handle id (see handleStore.ts). */
  id: string
  /** World point the arrow is anchored at. */
  origin: Vec3
  /** Shift from that point, in screen pixels along the world axes, to where the arrow actually starts. */
  offset?: Vec3
  /** Unit world direction it points in. */
  direction: Vec3
  /** Where the shaft starts and where it meets the arrowhead, in pixels from the origin. */
  from: number
  to: number
  color: string
  priority: number
  cursor: string | (() => string)
  /** Asked every frame: false hides the arrow and makes it unpickable (seen end-on, it is useless). */
  usable?: (view: ViewInfo) => boolean
  /** True where a pointer ray is over the shape the arrow belongs to: there it grabs only along its own line. */
  overBody?: (ray: Ray3) => boolean
  /** The shape it belongs to: on the name of that shape the press is the name's, where the arrow's head is clear of it. */
  nameOf?: ID
  onPress: (e: ThreeEvent<PointerEvent>) => void
}

/**
 * An arrow along a world axis that keeps its size in pixels: an axis of the gizmo, or the lift arrow.
 * A real 3D object rather than a flat picture, so it foreshortens as the view turns and shows which way the
 * shape will go. A thin edge in a contrasting colour keeps it readable over a shape of its own colour.
 */
export function Arrow(props: ArrowProps) {
  const { id, origin, offset, direction, from, to, color, priority, cursor, usable, overBody, nameOf, onPress } = props
  const palette = useHandlePalette()
  const hot = useHandsDrawn((s) => hotHandle(s) === id)
  const group = useRef<THREE.Group>(null)
  const shown = useRef(true)

  const { x, y, z } = origin
  const ox = offset?.x ?? 0
  const oy = offset?.y ?? 0
  const oz = offset?.z ?? 0
  const { x: dx, y: dy, z: dz } = direction
  const tip = to + ARROW_HEAD

  const turn = useMemo(() => new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(dx, dy, dz)), [dx, dy, dz])

  const geometry = useCallback<HitGeometry>(
    (camera, viewportHeight) => {
      if (!shown.current) return null
      const scale = worldPerPixel(camera, viewportHeight, { x, y, z })
      if (scale <= 0) return null
      const at = (along: number) => ({
        x: x + (ox + dx * along) * scale,
        y: y + (oy + dy * along) * scale,
        z: z + (oz + dz * along) * scale,
      })
      return { a: at(from), b: at(tip) }
    },
    [x, y, z, ox, oy, oz, dx, dy, dz, from, tip],
  )

  useFrame(({ camera, size }) => {
    const g = group.current
    if (!g) return
    const scale = worldPerPixel(camera, size.height, { x, y, z })
    const visible = scale > 0 && (!usable || usable({ camera, viewportHeight: size.height }))
    shown.current = visible
    g.visible = visible
    if (!visible) return
    g.position.set(x, y, z)
    g.scale.setScalar(scale)
  })

  const shaft = hot ? SHAFT_RADIUS + 0.75 : SHAFT_RADIUS
  const head = hot ? ARROW_HEAD_RADIUS + 1 : ARROW_HEAD_RADIUS
  const length = to - from
  const middle = (from + to) / 2
  const headAt = to + ARROW_HEAD / 2
  // In use, the arrow lights up and thickens.
  const paint = hot ? palette.lit(color) : color
  // Its head lies on the name of a link at the edge of a diagram inside, which has the press there: the eye is told.
  const strength = useRim((s) => (!hot && s.faint.includes(id) ? FAINT_ARROW : 1))

  return (
    <>
      <group ref={group}>
        <group position={[ox, oy, oz]} quaternion={turn}>
          <mesh geometry={SHAFT} position={[0, middle, 0]} scale={[shaft + 1, length + 2, shaft + 1]} renderOrder={ORDER.halo}>
            <meshBasicMaterial color={palette.halo} transparent opacity={0.7 * strength} depthTest={false} depthWrite={false} toneMapped={false} />
          </mesh>
          <mesh geometry={HEAD} position={[0, headAt + 0.4, 0]} scale={[head + 1.3, ARROW_HEAD + 3.2, head + 1.3]} renderOrder={ORDER.halo}>
            <meshBasicMaterial color={palette.halo} transparent opacity={0.7 * strength} depthTest={false} depthWrite={false} toneMapped={false} />
          </mesh>
          <mesh geometry={SHAFT} position={[0, middle, 0]} scale={[shaft, length, shaft]} renderOrder={hot ? ORDER.hot : ORDER.arrow}>
            <meshBasicMaterial color={paint} transparent opacity={strength} depthTest={false} depthWrite={false} toneMapped={false} />
          </mesh>
          <mesh geometry={HEAD} position={[0, headAt, 0]} scale={[head, ARROW_HEAD, head]} renderOrder={hot ? ORDER.hot : ORDER.arrow}>
            <meshBasicMaterial color={paint} transparent opacity={strength} depthTest={false} depthWrite={false} toneMapped={false} />
          </mesh>
        </group>
      </group>
      <HitArea
        id={id}
        geometry={geometry}
        radius={ARROW_GRAB_RADIUS}
        priority={priority}
        cursor={cursor}
        overBody={overBody}
        crosses={nameOf === undefined ? undefined : { nameOf, headPx: ARROW_HEAD }}
        onPress={onPress}
      />
    </>
  )
}
