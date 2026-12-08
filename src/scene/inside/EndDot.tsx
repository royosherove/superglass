import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { Group } from 'three'
import type { Vec3 } from '../../model/types'
import { dotQuadSize, UNIT_QUAD } from '../handles/dotMaterial'
import type { DotLook } from '../handles/dotMaterial'
import { BORDER, END_HALO, END_SIZE, ORDER } from '../handles/metrics'
import { worldPerPixel } from '../handles/screenSpace'
import { useDotMaterial } from '../handles/useDotMaterial'
import { useHandlePalette } from '../handles/useHandlePalette'

/**
 * The handle of a connector's end, as a rim arrow shows it: the handles' own dot, fixed in pixels and facing
 * the camera. At the arrow's end at its shape while the pointer is on the arrow (hollow: it can be taken), and
 * under the pointer while that end is carried (`held`: filled, in its soft ring). It is drawn and takes no
 * press: the arrow has the press, and the drag that carries its end runs on the window (`rimDrag.ts`).
 */
export function EndDot({ at, held }: { at: Vec3; held: boolean }) {
  const palette = useHandlePalette()
  const dot = useRef<Group>(null)
  const look: DotLook = held
    ? { shape: 'circle', size: END_SIZE + 2, fill: palette.line, stroke: palette.fill, border: BORDER }
    : { shape: 'circle', size: END_SIZE, fill: palette.fill, stroke: palette.line, border: BORDER }
  // The ring is one more dot behind the first, the same colour and mostly see-through: an end in the hand wears it.
  const ring: DotLook = { shape: 'circle', size: END_SIZE + END_HALO, fill: palette.line, stroke: palette.line, border: 0, fillOpacity: 0.26 }
  const material = useDotMaterial(look)
  const ringMaterial = useDotMaterial(ring)
  const quad = dotQuadSize(look)
  const ringQuad = dotQuadSize(ring)

  useFrame(({ camera, size }) => {
    const group = dot.current
    if (!group) return
    const scale = worldPerPixel(camera, size.height, at)
    group.visible = scale > 0
    if (scale <= 0) return
    group.position.set(at.x, at.y, at.z)
    group.scale.setScalar(scale)
    group.quaternion.copy(camera.quaternion)
  })

  return (
    <group ref={dot} name={held ? 'inside-rim-carried-end' : 'inside-rim-end-dot'}>
      {held && <mesh geometry={UNIT_QUAD} material={ringMaterial} scale={[ringQuad, ringQuad, 1]} renderOrder={ORDER.halo} frustumCulled={false} />}
      <mesh geometry={UNIT_QUAD} material={material} scale={[quad, quad, 1]} renderOrder={held ? ORDER.hot : ORDER.grip} frustumCulled={false} />
    </group>
  )
}
