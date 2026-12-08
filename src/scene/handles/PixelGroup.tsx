import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { ReactNode } from 'react'
import type * as THREE from 'three'
import type { Vec3 } from '../../model/types'
import { worldPerPixel } from './screenSpace'
import type { ViewInfo } from './screenSpace'

export interface PixelGroupProps {
  /** World point the group is anchored at. */
  at: Vec3
  /** Asked every frame: false hides the group. */
  usable?: (view: ViewInfo) => boolean
  children: ReactNode
}

/**
 * A group in which one unit is one screen pixel, whatever the zoom or the camera: it is rescaled every frame
 * from the camera. It keeps the world's orientation (it is not a billboard), so things inside it still point
 * along the world axes.
 */
export function PixelGroup({ at, usable, children }: PixelGroupProps) {
  const group = useRef<THREE.Group>(null)
  const { x, y, z } = at
  useFrame(({ camera, size }) => {
    const g = group.current
    if (!g) return
    const scale = worldPerPixel(camera, size.height, { x, y, z })
    const visible = scale > 0 && (!usable || usable({ camera, viewportHeight: size.height }))
    g.visible = visible
    if (!visible) return
    g.position.set(x, y, z)
    g.scale.setScalar(scale)
  })
  return <group ref={group}>{children}</group>
}
