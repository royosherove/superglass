import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { cameraMoved } from '../controller'

/**
 * Tells the controller when the view changed although the pointer did not move (wheel zoom, a view hotkey,
 * an animated camera move), so the placement ghost and a pending connection stay under the pointer.
 */
export function useCameraWatch(): void {
  const seen = useRef<number[]>([])
  useFrame(({ camera, size }) => {
    const now = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements, size.width, size.height]
    const before = seen.current
    const changed = before.length !== now.length || now.some((value, i) => value !== before[i])
    if (!changed) return
    seen.current = now
    cameraMoved()
  })
}
