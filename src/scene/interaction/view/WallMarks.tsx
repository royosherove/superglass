import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import type { CompassSide } from '../../../geometry/outline'
import type { ID } from '../../../model/types'
import { getDoc } from '../../../store/docStore'
import { withShapesOnStage } from '../../../store/shapeOnStage'
import { useVisuals } from '../visuals'
import { sightLine } from '../../handles/screenSpace'
import { isPlace, marksDrawn, placesInSight, WALL_MARK_PX, WALL_PLACES, wallPlaces } from '../wallPlaces'
import { noRaycast, RENDER_ORDER, unitsPerPixel } from './screen'

const projected = new THREE.Vector3()

interface MarksProps {
  nodeId: ID
  side: CompassSide
  color: string
  halo: string
}

function Marks({ nodeId, side, color, halo }: MarksProps) {
  const marks = useRef<(THREE.Group | null)[]>([])
  // The place that holds the end, by its number among the nine: a change of it is a change of what is drawn.
  const held = useVisuals((s) => WALL_PLACES.findIndex((place) => isPlace(place, s.carriedOnWall?.held ?? null)))

  // Placed every frame from the document and the camera, as a connection dot is: a mark keeps its size on the
  // screen and faces the eye, and which of the nine are drawn is asked of the picture as it is now.
  useFrame(({ camera, size }) => {
    const doc = withShapesOnStage(getDoc())
    const node = doc.nodes[nodeId]
    const places = node ? wallPlaces(doc, node, side) : []
    const onScreen = places.map(({ point }) => {
      projected.set(point.x, point.y, point.z).project(camera)
      return { x: ((projected.x + 1) / 2) * size.width, y: ((1 - projected.y) / 2) * size.height }
    })
    const inSight = node ? placesInSight(doc, node, places, (point) => sightLine(camera, point).clone()) : []
    const drawn = marksDrawn(places, onScreen, { inSight, held: WALL_PLACES[held] ?? null })
    marks.current.forEach((mark, i) => {
      if (!mark) return
      mark.visible = drawn[i] ?? false
      if (!mark.visible) return
      const { x, y, z } = places[i].point
      mark.position.set(x, y, z)
      mark.scale.setScalar(unitsPerPixel(camera, size.height, mark.position))
      mark.quaternion.copy(camera.quaternion)
    })
  })

  return (
    <>
      {WALL_PLACES.map((place, i) => {
        const lit = i === held
        return (
          <group key={`${place.offset} ${place.rise}`} ref={(mark) => void (marks.current[i] = mark)}>
            <mesh raycast={noRaycast} renderOrder={RENDER_ORDER.wallMarkHalo} scale={(lit ? WALL_MARK_PX.lit : WALL_MARK_PX.ring) + WALL_MARK_PX.halo}>
              <circleGeometry args={[1, 24]} />
              <meshBasicMaterial color={halo} transparent depthTest={false} depthWrite={false} />
            </mesh>
            <mesh raycast={noRaycast} renderOrder={RENDER_ORDER.wallMark} visible={!lit}>
              <ringGeometry args={[WALL_MARK_PX.hole, WALL_MARK_PX.ring, 24]} />
              <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
            </mesh>
            <mesh raycast={noRaycast} renderOrder={RENDER_ORDER.wallMarkLit} visible={lit}>
              <circleGeometry args={[WALL_MARK_PX.lit, 24]} />
              <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
            </mesh>
          </group>
        )
      })}
    </>
  )
}

/**
 * The nine places of a wall that hold a connector's end, shown while an end is carried over that wall of a
 * shape that stands tall (the 3D view): three across by three up (wallPlaces.ts), and the one that will hold
 * the end is lit. One wall at a time, the one that the carried end is on (`carriedOnWall`); nothing at rest.
 *
 * A mark is a small ring in the colour of the connection dots, smaller and quieter than a dot; the lit one is a
 * disc. They are a sign, not a control: no mark takes a ray, so a press and a let-go reach what lies under
 * them. A place that the body of its shape hides is not drawn (of a wall at the back the three of the top edge
 * are, of a round shape those turned to the eye), and a wall seen so small that two marks would touch shows the
 * lit one alone (`placesInSight`, `marksDrawn`).
 */
export function WallMarks({ nodeId, color, halo }: Omit<MarksProps, 'side'>) {
  const side = useVisuals((s) => (s.carriedOnWall?.nodeId === nodeId ? s.carriedOnWall.side : null))
  return side ? <Marks nodeId={nodeId} side={side} color={color} halo={halo} /> : null
}
