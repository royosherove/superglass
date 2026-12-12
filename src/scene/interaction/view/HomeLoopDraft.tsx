import { Line } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import type { BufferGeometry, Mesh, MeshBasicMaterial } from 'three'
import { selectionColor } from '../../../model/colors'
import { useDoc } from '../../../store/docStore'
import { coneGeometry, orientation } from '../../edges/EdgeHead'
import type { HeadPlacement } from '../../edges/layout'
import { tuneLineMaterial } from '../../edges/lineMaterial'
import type { EdgeLineObject } from '../../edges/lineMaterial'
import { MIN_HEAD_PX, MIN_LINE_PX } from '../../edges/look'
import { worldPerPixel } from '../../edges/screen'
import { HOME_LOOP_LOOK } from '../../homeLoops/drawn'
import type { DrawnHomeLoop } from '../../homeLoops/drawn'
import { useVisuals } from '../visuals'
import { DropTarget } from './ConnectionPreview'
import { noRaycast, RENDER_ORDER } from './screen'

/** An arrowhead of the ghost: the cone of a drawn one, never shorter on the screen than a drawn one is. */
function DraftHead({ head, color }: { head: HeadPlacement; color: string }) {
  const mesh = useRef<Mesh<BufferGeometry, MeshBasicMaterial>>(null)
  const turned = useMemo(() => orientation(head.direction), [head.direction])
  useFrame(({ camera, size }) => {
    const grow = Math.max(1, (MIN_HEAD_PX * worldPerPixel(camera, size.height, head.at)) / Math.max(head.length, 1e-6))
    mesh.current?.scale.set(head.width * grow, head.length * grow, head.thickness * grow)
  })
  return (
    <mesh ref={mesh} position={[head.at.x, head.at.y, head.at.z]} quaternion={turned} scale={[head.width, head.length, head.thickness]} raycast={noRaycast} renderOrder={RENDER_ORDER.preview + 1}>
      <primitive object={coneGeometry()} attach="geometry" />
      <meshBasicMaterial color={color} toneMapped={false} depthTest={false} depthWrite={false} />
    </mesh>
  )
}

/**
 * The line and the arrowheads of the ghost, as the drawn ones are drawn (homeLoops/HomeLoopSheaf.tsx): the same line,
 * cone and least sizes on the screen. Like every mark of the editor it is drawn over the diagram: a shape that a
 * drawn one passes under does not hide it.
 */
function DraftLine({ drawn }: { drawn: DrawnHomeLoop }) {
  const line = useRef<EdgeLineObject>(null)
  const points = useMemo(() => drawn.segments.map(({ x, y, z }): [number, number, number] => [x, y, z]), [drawn.segments])
  useLayoutEffect(() => {
    if (line.current) tuneLineMaterial(line.current.material)
  }, [])
  useFrame(({ camera, size }) => {
    if (line.current) line.current.material.linewidth = Math.max(HOME_LOOP_LOOK.width, MIN_LINE_PX * worldPerPixel(camera, size.height, drawn.segments[0]))
  })
  return (
    <>
      <Line
        ref={line}
        segments
        points={points}
        color={drawn.color}
        lineWidth={HOME_LOOP_LOOK.width}
        worldUnits
        alphaToCoverage
        toneMapped={false}
        depthTest={false}
        depthWrite={false}
        renderOrder={RENDER_ORDER.preview}
        raycast={noRaycast}
      />
      {drawn.heads.map((head, at) => (
        <DraftHead key={at} head={head} color={drawn.color} />
      ))}
    </>
  )
}

/**
 * What is drawn while a drag from a connection dot draws one out (gestures/homeLoop.ts): its ghost, one line and
 * its two arrowheads in the colour it will have, and the ring on the shape that a release would make it to.
 * It is the editor's own part: it is none of the drawn ones, nothing travels on it and it takes no pointer. At
 * rest the scene holds nothing of it.
 */
export function HomeLoopDraft() {
  const draft = useVisuals((s) => s.homeLoopDraft)
  const background = useDoc((s) => s.doc.settings.background)
  if (!draft) return null
  const { drawn, over } = draft
  return (
    <group name="home-loop-draft">
      {drawn && drawn.segments.length > 0 && <DraftLine drawn={drawn} />}
      {over?.why === null && <DropTarget nodeId={over.endId} color={selectionColor(background)} />}
    </group>
  )
}
