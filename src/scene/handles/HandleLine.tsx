import { Line } from '@react-three/drei'
import { useMemo } from 'react'
import { FRAME_WIDTH, ORDER } from './metrics'

export interface HandleLineProps {
  /** Flat list of coordinates: x, y, z of each point in turn. A flat list of numbers is cheap to memoise on. */
  path: readonly number[]
  color: string
  /** Width in pixels. */
  width?: number
  dashed?: boolean
  opacity?: number
}

/**
 * A line of constant pixel width, drawn over everything: the selection frame, stems, the connector preview.
 * Never picked (it has no pointer handlers, so the scene's ray test skips it).
 */
export function HandleLine({ path, color, width = FRAME_WIDTH, dashed = false, opacity = 1 }: HandleLineProps) {
  // The line geometry is rebuilt whenever `points` changes identity, so derive it from the numbers themselves.
  const key = path.join(',')
  const points = useMemo(() => {
    const coords = key.split(',').map(Number)
    const out: Array<[number, number, number]> = []
    for (let i = 0; i + 2 < coords.length; i += 3) out.push([coords[i], coords[i + 1], coords[i + 2]])
    return out
  }, [key])
  if (points.length < 2) return null
  return (
    <Line
      points={points}
      color={color}
      lineWidth={width}
      dashed={dashed}
      dashSize={6}
      gapSize={4}
      opacity={opacity}
      transparent
      depthTest={false}
      depthWrite={false}
      toneMapped={false}
      renderOrder={ORDER.line}
      frustumCulled={false}
    />
  )
}
