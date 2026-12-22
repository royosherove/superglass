import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { ReactNode } from 'react'
import type { Group } from 'three'
import { stageContent } from './diagramTransition'

/** The name of the group in the scene: whoever reads the scene finds the group by it. */
export const STAGE_CONTENT_NAME = 'stage-content'

/**
 * Holds everything that belongs to the open diagram, so it can burst open or shrink away as one when a shape is
 * exploded into its diagram or a diagram collapses back (see diagramTransition.ts). Scale is 1 at rest. The stage
 * of the app and the still stage of the embedded viewer mount it, each around its own parts.
 */
export function StageContent({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null)
  useFrame(() => {
    const g = group.current
    if (!g) return
    const { scale, centre } = stageContent
    if (g.scale.x === scale) return
    // Scale about the middle of the diagram rather than the world origin.
    g.scale.setScalar(scale)
    g.position.set(centre.x * (1 - scale), centre.y * (1 - scale), centre.z * (1 - scale))
  })
  return (
    <group ref={group} name={STAGE_CONTENT_NAME}>
      {children}
    </group>
  )
}
