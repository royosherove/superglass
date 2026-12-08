import { useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { segmentsOf } from './lineSegments'
import { noRaycast } from './screen'

export interface FatLineProps {
  /** The polyline as flat x, y, z triples (in the space of the parent object). */
  points: readonly number[]
  color: string
  /** Width in screen pixels, or in world units with `worldUnits`. */
  width?: number
  /** Makes the width part of the scene: the line gets thinner with distance, like the thing it is drawn on. */
  worldUnits?: boolean
  opacity?: number
  /** Joins the last point back to the first. */
  closed?: boolean
  renderOrder?: number
}

function createLine(): LineSegments2 {
  const material = new LineMaterial({ transparent: true, depthTest: false, depthWrite: false })
  const line = new LineSegments2(new LineSegmentsGeometry(), material)
  // The positions move without the bounds being recomputed, so culling by bounds would hide the line.
  line.frustumCulled = false
  line.raycast = noRaycast
  return line
}

/**
 * A line with a constant width in screen pixels, drawn over everything (guides, connection preview, outlines).
 * With `worldUnits` its width belongs to the scene instead (the fine marks of a ghost's picture).
 *
 * These lines change on every pointer move, so the geometry is updated in place: rebuilding it each time
 * (and with it the GPU buffers and the shader program) is what makes a drag stutter.
 */
export function FatLine({
  points,
  color,
  width = 1,
  worldUnits = false,
  opacity = 1,
  closed = false,
  renderOrder = 0,
}: FatLineProps) {
  const object = useMemo(() => createLine(), [])
  const ref = useRef<LineSegments2>(null)
  // The canvas draws on demand and cannot see changes made to buffers behind its back: every one asks for a frame.
  const invalidate = useThree((s) => s.invalidate)

  useLayoutEffect(() => {
    const line = ref.current
    if (!line) return
    const segments = segmentsOf(points, closed)
    const start = line.geometry.getAttribute('instanceStart')
    if (start && start.array.length === segments.length) {
      start.array.set(segments)
      // instanceStart and instanceEnd share one interleaved buffer: flagging either uploads both.
      start.needsUpdate = true
    } else {
      line.geometry.dispose()
      line.geometry = new LineSegmentsGeometry().setPositions(segments)
    }
    line.visible = segments.length > 0
    invalidate()
  }, [points, closed, invalidate])

  useLayoutEffect(() => {
    const line = ref.current
    if (!line) return
    line.material.color.set(color)
    line.material.linewidth = width
    line.material.worldUnits = worldUnits
    line.material.opacity = opacity
    invalidate()
  }, [color, width, worldUnits, opacity, invalidate])

  useEffect(() => {
    const line = ref.current
    return () => {
      line?.geometry.dispose()
      line?.material.dispose()
    }
  }, [])

  return <primitive ref={ref} object={object} renderOrder={renderOrder} />
}
