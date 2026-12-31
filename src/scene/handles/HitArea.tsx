import { useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ID } from '../../model/types'
import { canvasToolsFilmed } from '../../store/canvasToolsHidden'
import { useUI } from '../../store/uiStore'
import { namesUnderHandles } from '../names'
import type { Ray3 } from './axisMath'
import { hitRank, insideReach } from './crowding'
import { setHoverCursor } from './cursor'
import { useHandleState } from './handleStore'
import { refreshHoverSoon } from './hover'
import { HIT_PAD, HIT_PAD_COARSE } from './metrics'
import { registerHandle } from './registry'
import type { HandleExtent } from './registry'
import { worldPerPixel } from './screenSpace'

/**
 * The part of a handle that the pointer can grab.
 *
 * Handles are drawn over everything else regardless of depth, so they must also be picked before everything
 * else: a shape that happens to stand between the camera and a handle must not swallow the press. Instead of
 * geometry, each handle answers the scene's ray test itself: "is the pointer within N pixels of my point (or
 * my line)?", and reports a hit nearer than anything real can be, ordered by priority and then by how close to
 * its centre the pointer is, in pixels (crowding.ts `hitRank`): of two handles of the same rank the nearer
 * middle wins, whichever reaches further.
 */

/** Where a handle is, in world space, for a camera: one point for a dot, two for the centre line of an arrow. */
export type HitGeometry = HandleExtent

export interface HitAreaProps {
  /** Handle id (see handleStore.ts). */
  id: string
  geometry: HitGeometry
  /** Radius of the visible handle in pixels; a little extra reach is added around it. */
  radius: number
  /**
   * Radius of what is drawn of the handle, where it is grabbed from further out than it looks and `radius`
   * holds that too (a connector's end). Over the body it is what is drawn that grabs (`overBody`).
   */
  drawn?: number
  /** Lower wins when several handles are under the pointer (see PRIORITY in metrics.ts). */
  priority: number
  cursor: string | (() => string)
  /**
   * Asked for a pointer ray that is within reach: true where the pointer is over the shape the handle belongs
   * to. There the handle grabs only on what is drawn of it, so a press on the shape moves the shape; the extra
   * reach is all outside it (crowding.ts).
   */
  overBody?: (ray: Ray3) => boolean
  /**
   * For a handle that is long, the shape whose name it may cross: on that name the press is the name's, as long as
   * the last `headPx` of the handle, from `b` back, are clear of it to be taken hold of.
   */
  crosses?: { nameOf: ID; headPx: number }
  onPress: (e: ThreeEvent<PointerEvent>) => void
  onDoubleClick?: (e: ThreeEvent<MouseEvent>) => void
}

/** Far in front of anything a real ray test can return (those distances are never negative). */
export const IN_FRONT = -1e6

const NOWHERE = new THREE.Vector3()

const COARSE_POINTER = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true

export function HitArea({ id, geometry, radius, drawn, priority, cursor, overBody, crosses, onPress, onDoubleClick }: HitAreaProps) {
  const get = useThree((s) => s.get)
  const reach = radius + (COARSE_POINTER ? HIT_PAD_COARSE : HIT_PAD)

  // The ray test and the registry outlive renders; they read the latest props through this.
  const tight = insideReach(drawn ?? radius)
  const latest = useRef({ geometry, reach, tight, overBody, crosses, priority })
  useLayoutEffect(() => {
    latest.current = { geometry, reach, tight, overBody, crosses, priority }
  })

  const raycast = useMemo(() => {
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const nearest = new THREE.Vector3()
    const end = new THREE.Vector3()
    const sight = new THREE.Ray()
    return function (this: THREE.Object3D, raycaster: THREE.Raycaster, hits: THREE.Intersection[]): void {
      // A handle that is drawn for a film is a picture: no pointer finds it, so it is never lit and sets no cursor.
      if (canvasToolsFilmed(useUI.getState())) return
      const now = latest.current
      const camera = raycaster.camera
      if (!camera) return
      const viewportHeight = get().size.height
      const where = now.geometry(camera, viewportHeight)
      if (!where) return
      a.set(where.a.x, where.a.y, where.a.z)
      let distanceSq: number
      if (where.b) {
        b.set(where.b.x, where.b.y, where.b.z)
        distanceSq = raycaster.ray.distanceSqToSegment(a, b, undefined, nearest)
      } else {
        distanceSq = raycaster.ray.distanceSqToPoint(a)
        nearest.copy(a)
      }
      // A ray straight through the handle can come out a hair below zero; a NaN distance would lose the sort.
      const distance = Math.sqrt(Math.max(0, distanceSq))
      const scale = worldPerPixel(camera, viewportHeight, nearest)
      const reachWorld = now.reach * scale
      if (!(reachWorld > 0) || !(distance <= reachWorld)) return
      // The pointer rests where a name was pressed: the second press of a double click is the name's.
      const names = namesUnderHandles()
      if (names.keepsPress(raycaster.ray, camera)) return
      const named = names.on(raycaster.ray, camera)
      const beside = distance > now.tight * scale
      // Within the extra reach but not on the handle itself: that belongs to the name or the shape that is there.
      if (named !== null && beside) return
      if (named !== null && named === now.crosses?.nameOf && where.b) {
        const back = Math.min(1, (now.crosses.headPx * scale) / a.distanceTo(b))
        const clear = [0, back].every((share) => names.on(sight.set(end.lerpVectors(b, a, share), NOWHERE), camera) !== named)
        if (clear) return
      }
      if (now.overBody && beside) {
        const { origin, direction } = raycaster.ray
        const ray = {
          origin: { x: origin.x, y: origin.y, z: origin.z },
          direction: { x: direction.x, y: direction.y, z: direction.z },
        }
        if (now.overBody(ray)) return
      }
      hits.push({
        // By rank, and within a rank by how near the pointer is to the handle's middle on screen.
        distance: IN_FRONT + hitRank(now.priority, distance / scale),
        point: nearest.clone(),
        object: this,
      })
    }
  }, [get])

  useEffect(
    () =>
      registerHandle({
        id,
        reach: radius,
        extent: (camera, viewportHeight) => latest.current.geometry(camera, viewportHeight),
      }),
    [id, radius],
  )

  // A handle that appears under a pointer that is not moving gets no "pointer over": have the scene look again.
  // And one that disappears while the pointer is on it gets no "pointer out": clear its hover ourselves.
  useEffect(() => {
    refreshHoverSoon()
    return () => {
      if (useHandleState.getState().hovered === id) {
        useHandleState.setState({ hovered: null })
        setHoverCursor(null)
      }
    }
  }, [id])

  return (
    <object3D
      raycast={raycast}
      onPointerDown={onPress}
      onPointerOver={(e) => {
        // Nothing behind a handle is hovered while the pointer is on it.
        e.stopPropagation()
        useHandleState.setState({ hovered: id })
        setHoverCursor(typeof cursor === 'function' ? cursor() : cursor)
      }}
      onPointerOut={() => {
        if (useHandleState.getState().hovered !== id) return
        useHandleState.setState({ hovered: null })
        setHoverCursor(null)
      }}
      onDoubleClick={onDoubleClick}
    />
  )
}
