import { Line } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import type { BufferGeometry, Mesh, MeshBasicMaterial } from 'three'
import { backgroundOf } from '../../../model/backgroundOf'
import { selectionColor } from '../../../model/colors'
import { nodeBaseY, nodeTopY } from '../../../model/geometry'
import type { NodeItem } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { coneGeometry, orientation } from '../../edges/EdgeHead'
import type { HeadPlacement } from '../../edges/layout'
import { tuneLineMaterial } from '../../edges/lineMaterial'
import type { EdgeLineObject } from '../../edges/lineMaterial'
import { MIN_HEAD_PX, MIN_LINE_PX } from '../../edges/look'
import { worldPerPixel } from '../../edges/screen'
import { HOME_LOOP_LOOK, HOME_LOOP_SHADOW, SHADOW_DASHES } from '../../homeLoops/drawn'
import type { DrawnHomeLoop, LoopShadow } from '../../homeLoops/drawn'
import { outlineOnStage } from '../footprint'
import { useVisuals } from '../visuals'
import { DropTarget } from './ConnectionPreview'
import { FatLine } from './FatLine'
import { noRaycast, RENDER_ORDER } from './screen'

/** How wide the outline of the shape to be is on the screen, in pixels, whatever the zoom. */
const PLACEHOLDER_PX = 2
/** A shape that stands no higher than this is flat: one outline says it, as for the ghost of the place tool. */
const FLAT = 4

/**
 * The outline of the shape that a release over empty space adds, where it will stand: one closed line at the
 * height of its base and, where it stands up, the same line at the height of its top, so that it reads as a block
 * on its floor. Lines alone, in the colour of the ghost: it has no body, hides nothing and takes no pointer.
 */
function DraftPlaceholder({ shape, color }: { shape: NodeItem; color: string }) {
  const base = useDoc((s) => nodeBaseY(s.doc, shape))
  const top = useDoc((s) => nodeTopY(s.doc, shape))
  const atBase = useMemo(() => outlineOnStage(shape, base), [shape, base])
  const atTop = useMemo(() => outlineOnStage(shape, top), [shape, top])
  return (
    <group name="home-loop-placeholder">
      <FatLine points={atBase} closed color={color} width={PLACEHOLDER_PX} renderOrder={RENDER_ORDER.preview} />
      {shape.size.height > FLAT && <FatLine points={atTop} closed color={color} width={PLACEHOLDER_PX} renderOrder={RENDER_ORDER.preview} />}
    </group>
  )
}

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

/** The line on the floor under a ghost that stands up as an arch: thin and dashed as under a drawn one, and over the diagram as the ghost is. */
function DraftShadow({ shadow }: { shadow: LoopShadow }) {
  const points = useMemo(() => shadow.pieces.map(({ x, y, z }): [number, number, number] => [x, y, z]), [shadow.pieces])
  return (
    <Line
      segments
      points={points}
      color={shadow.color}
      lineWidth={HOME_LOOP_SHADOW.width}
      worldUnits
      dashed
      dashSize={SHADOW_DASHES.dash * HOME_LOOP_SHADOW.width}
      gapSize={SHADOW_DASHES.gap * HOME_LOOP_SHADOW.width}
      alphaToCoverage
      toneMapped={false}
      depthTest={false}
      depthWrite={false}
      renderOrder={RENDER_ORDER.preview}
      raycast={noRaycast}
    />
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
      {drawn.shadow && drawn.shadow.pieces.length > 0 && <DraftShadow shadow={drawn.shadow} />}
    </>
  )
}

/**
 * What is drawn while a drag from a connection dot draws one out (gestures/homeLoop.ts): its ghost, its line and
 * its arrowheads in the colour it will have, under an arch the dashed line on the floor, the ring on the shape
 * that a release would make it to, and over empty space the outline of the shape that a release adds there.
 * It is the editor's own part: it is none of the drawn ones, nothing travels on it and it takes no pointer. At
 * rest the scene holds nothing of it.
 */
export function HomeLoopDraft() {
  const draft = useVisuals((s) => s.homeLoopDraft)
  const background = useDoc((s) => backgroundOf(s.doc))
  if (!draft) return null
  const { drawn, over, adds } = draft
  return (
    <group name="home-loop-draft">
      {drawn && drawn.segments.length > 0 && <DraftLine drawn={drawn} />}
      {over?.why === null && <DropTarget nodeId={over.endId} color={selectionColor(background)} />}
      {adds && <DraftPlaceholder shape={adds.shape} color={adds.color} />}
    </group>
  )
}
