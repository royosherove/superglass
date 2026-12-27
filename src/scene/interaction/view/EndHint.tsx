import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { backgroundOf } from '../../../model/backgroundOf'
import { selectionColor } from '../../../model/colors'
import { dragOfShapes } from '../../../geometry/routing'
import { getDoc, useDoc } from '../../../store/docStore'
import { useVisuals } from '../visuals'
import { noRaycast, RENDER_ORDER, unitsPerPixel } from './screen'

/** The ring keeps its size on screen: about the size of the handle that takes its place once the end is held. */
const RING_RADIUS_PX = 6.5
const HOLE_RADIUS_PX = 4

/**
 * A ring on the end of the hovered connector that a press would take hold of (ARCHITECTURE.md 4.14: an end can
 * be dragged without selecting the connector first). It shows that the end is something to grab; it takes no
 * pointer events itself, the press lands on the connector underneath.
 */
export function EndHint() {
  const hot = useVisuals((s) => s.hotEnd)
  const background = useDoc((s) => backgroundOf(s.doc))
  const group = useRef<THREE.Group>(null)

  // Placed every frame from the route and the camera, like the connection dots: the ring keeps its size on
  // screen and stays on the end however the view is zoomed or turned.
  useFrame(({ camera, size }) => {
    const g = group.current
    if (!g || !hot) return
    const points = dragOfShapes.drawn(getDoc()).get(hot.edgeId)?.points
    const at = points && points.length >= 2 ? points[hot.end === 'source' ? 0 : points.length - 1] : null
    g.visible = at !== null
    if (!at) return
    g.position.set(at.x, at.y, at.z)
    g.quaternion.copy(camera.quaternion)
    g.scale.setScalar(unitsPerPixel(camera, size.height, g.position))
  })

  if (!hot) return null
  return (
    <group ref={group} visible={false}>
      <mesh raycast={noRaycast} renderOrder={RENDER_ORDER.dotHalo}>
        <circleGeometry args={[RING_RADIUS_PX, 28]} />
        <meshBasicMaterial color={selectionColor(background)} transparent depthTest={false} depthWrite={false} />
      </mesh>
      <mesh raycast={noRaycast} renderOrder={RENDER_ORDER.dot}>
        <circleGeometry args={[HOLE_RADIUS_PX, 28]} />
        <meshBasicMaterial color={background} transparent depthTest={false} depthWrite={false} />
      </mesh>
    </group>
  )
}
