import { Line } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { InstancedBufferAttribute, Matrix4, Quaternion, Vector3 } from 'three'
import type { BufferGeometry, InstancedMesh, InterleavedBufferAttribute, MeshBasicMaterial } from 'three'
import { coneGeometry, orientation } from '../edges/EdgeHead'
import { DEPTH_STEP } from '../edges/EdgeMesh'
import { FADED_ORDER, fadedOut, fadeMaterial, fadeNow } from '../edges/fade'
import type { EdgeFade } from '../edges/fade'
import { setSquareJoints, tuneLineMaterial } from '../edges/lineMaterial'
import type { EdgeLineObject } from '../edges/lineMaterial'
import { DIMMED_OPACITY, MIN_HEAD_PX, MIN_LINE_PX } from '../edges/look'
import { useEdgeOutOfFocus } from '../edges/rules'
import { pixelGrowth, worldPerPixel } from '../edges/screen'
import { noRaycast } from '../interaction/view/screen'
import { HOME_LOOP_LOOK, HOME_LOOP_TRAVEL } from './drawn'
import { HEAD_NUMBERS, HEADS_ROOM, PIECE_NUMBERS, PIECES_ROOM, placeTravellers, roomOf, TRAVELLERS_ROOM } from './sheaves'
import type { LoopSheaf } from './sheaves'
import type { TravelClock } from './travelClock'

export interface HomeLoopSheafProps {
  sheaf: LoopSheaf
  /** Its arrays, and how often its places and its colours were written: the part renders again when one is another. */
  points: Float32Array
  written: number
  tinted: number
  /** The clock of what travels round the loops while it plays: read every frame, never rendered from. */
  travel: TravelClock
}

/** What the library is handed as the line's colours, with one piece of no length as its points. The sheaf's arrays take their place at once. */
const NO_COLOURS: [number, number, number][] = [
  [1, 1, 1],
  [1, 1, 1],
]

/** The numbers of an arrowhead in a sheaf's array, after its tip and the way it points (sheaves.ts). */
const WIDTH = 6
const LENGTH = 7
const THICKNESS = 8

const NOTHING = new Matrix4().makeScale(0, 0, 0)
const matrix = new Matrix4()
const tip = new Vector3()
const size = new Vector3()
const turn = new Quaternion()
const spot = { x: 0, y: 0, z: 0 }

/** How far each arrowhead is turned and how much it is grown as its matrix stands; -1 for one whose matrix is not written yet. */
interface HeadsDrawn {
  turned: Float64Array
  grown: Float64Array
}

/**
 * Writes the matrix of every arrowhead that is not as large as `least` asks: an arrowhead is never shorter than
 * that, growing back from its tip, so direction still reads far out. Returns whether one was written.
 */
function sizeHeads(mesh: InstancedMesh, sheaf: LoopSheaf, { turned, grown }: HeadsDrawn, least: (first: number) => number): boolean {
  const { heads } = sheaf
  let changed = false
  for (let head = 0; head < sheaf.ids.length * HEADS_ROOM; head++) {
    const first = head * HEAD_NUMBERS
    const length = heads[first + LENGTH]
    const grow = length === 0 ? 0 : Math.max(1, least(first) / Math.max(length, 1e-6))
    if (grow === grown[head]) continue
    grown[head] = grow
    changed = true
    if (grow === 0) {
      mesh.setMatrixAt(head, NOTHING)
      continue
    }
    tip.set(heads[first], heads[first + 1], heads[first + 2])
    turn.fromArray(turned, head * 4)
    size.set(heads[first + WIDTH] * grow, length * grow, heads[first + THICKNESS] * grow)
    mesh.setMatrixAt(head, matrix.compose(tip, turn, size))
  }
  return changed
}

const noLeast = () => 0

/** A traveller is never shorter on the screen than this many pixels: the same share of an arrowhead's least as its size is of an arrowhead's. */
const MIN_TRAVELLER_PX = HOME_LOOP_TRAVEL.size * MIN_HEAD_PX

/**
 * The loops of one sheaf on the stage: ONE line of all their pieces and ONE mesh of all their arrowheads, each
 * loop in its own colour, drawn from the arrays of the sheaf (sheaves.ts). The line and the arrowhead are the
 * connector's own: the same material, the same cone, the same least sizes on the screen, the same way of being
 * faint. A loop glows in no run, wears no lens and takes no pointer.
 *
 * While it plays, ONE more mesh draws the small arrowheads that travel round its loops; it is not drawn while
 * nothing plays, and a frame only writes the matrices that stand (`placeTravellers`).
 *
 * A loop that lies otherwise is written into the arrays that stand; nothing is made anew for it. Only when the
 * sheaf needs more room are its arrays, and with them the line's geometry and the mesh of arrowheads, made anew.
 */
export const HomeLoopSheaf = memo(function HomeLoopSheaf({ sheaf, points, written, tinted, travel }: HomeLoopSheafProps) {
  const line = useRef<EdgeLineObject>(null)
  const cones = useRef<InstancedMesh<BufferGeometry, MeshBasicMaterial>>(null)
  const travelling = useRef<InstancedMesh<BufferGeometry, MeshBasicMaterial>>(null)
  // The stage draws on demand and cannot see a change of the arrays behind its back: every one asks for a frame.
  const invalidate = useThree((s) => s.invalidate)
  const outOfFocus = useEdgeOutOfFocus(sheaf.layers)
  const fade = useMemo<EdgeFade>(() => ({ layers: sheaf.layers, opacity: outOfFocus ? DIMMED_OPACITY : 1 }), [sheaf.layers, outOfFocus])
  const depthBias = -DEPTH_STEP * (1 + sheaf.slot)
  const room = roomOf({ points })
  // The library makes the line's geometry anew whenever its points are another list: so it does when the arrays are.
  const noPoints = useMemo<[number, number, number][]>(() => [0, 0].map(() => [points[0], points[1], points[2]]), [points])
  const headsDrawn = useMemo<HeadsDrawn>(() => ({ turned: new Float64Array(room * HEADS_ROOM * 4), grown: new Float64Array(room * HEADS_ROOM) }), [room])

  useLayoutEffect(() => {
    const object = line.current
    const heads = cones.current
    const travellers = travelling.current
    if (!object || !heads || !travellers) return
    tuneLineMaterial(object.material)
    object.geometry.setPositions(sheaf.points)
    object.geometry.setColors(sheaf.colours)
    heads.instanceColor = new InstancedBufferAttribute(sheaf.headColours, 3)
    travellers.instanceColor = new InstancedBufferAttribute(sheaf.travellerColours, 3)
    // The loops move without the bounds being worked out again: culling by bounds would hide them.
    object.frustumCulled = false
    heads.frustumCulled = false
    travellers.frustumCulled = false
    // Until a frame finds that it plays, nothing travels.
    travellers.visible = false
  }, [sheaf, noPoints])

  useLayoutEffect(() => {
    const object = line.current
    const heads = cones.current
    const travellers = travelling.current
    if (!object || !heads || !travellers) return
    const count = sheaf.ids.length
    object.geometry.instanceCount = count * PIECES_ROOM
    const places = (object.geometry.attributes.instanceStart as InterleavedBufferAttribute).data
    places.clearUpdateRanges()
    places.addUpdateRange(0, count * PIECES_ROOM * PIECE_NUMBERS)
    places.needsUpdate = true
    heads.count = count * HEADS_ROOM
    travellers.count = count * TRAVELLERS_ROOM
    for (let head = 0; head < heads.count; head++) {
      const first = head * HEAD_NUMBERS
      orientation({ x: sheaf.heads[first + 3], y: sheaf.heads[first + 4], z: sheaf.heads[first + 5] }).toArray(headsDrawn.turned, head * 4)
    }
    headsDrawn.grown.fill(-1)
    sizeHeads(heads, sheaf, headsDrawn, noLeast)
    heads.instanceMatrix.needsUpdate = true
    invalidate()
  }, [sheaf, noPoints, headsDrawn, written, invalidate])

  useLayoutEffect(() => {
    const object = line.current
    const heads = cones.current
    const travellers = travelling.current
    if (!object || !heads?.instanceColor || !travellers?.instanceColor) return
    ;(object.geometry.attributes.instanceColorStart as InterleavedBufferAttribute).data.needsUpdate = true
    heads.instanceColor.needsUpdate = true
    travellers.instanceColor.needsUpdate = true
    invalidate()
  }, [sheaf, noPoints, tinted, invalidate])

  useFrame(({ camera, size: { height } }) => {
    const object = line.current
    const heads = cones.current
    const travellers = travelling.current
    if (!object || !heads || !travellers) return
    const alpha = fadeNow(fade)
    const { lap } = travel
    // On a layer that is yet to be revealed there is no loop, and while nothing plays nothing travels.
    object.visible = !fadedOut(alpha)
    heads.visible = object.visible
    travellers.visible = object.visible && lap !== null
    if (!object.visible) return
    // Faint, a line is see-through: its pieces must then not overlap, and it is drawn after the arrowheads, which
    // keep writing depth, so that under a head the line fails the depth test instead of showing through.
    const faded = fadeMaterial(object.material, alpha)
    setSquareJoints(object.material, faded)
    object.renderOrder = faded ? FADED_ORDER.line : 0
    fadeMaterial(heads.material, alpha, true)
    heads.renderOrder = faded ? FADED_ORDER.head : 0
    // Far out a line stays a pixel or so wide and an arrowhead five pixels long. Without a lens a pixel covers as
    // much of the world everywhere; under a lens the line is measured at its first point and each head at its tip.
    spot.x = sheaf.points[0]
    spot.y = sheaf.points[1]
    spot.z = sheaf.points[2]
    const pixel = worldPerPixel(camera, height, spot)
    object.material.linewidth = Math.max(HOME_LOOP_LOOK.width, MIN_LINE_PX * pixel)
    const least =
      pixelGrowth(camera, height) === 0
        ? () => MIN_HEAD_PX * pixel
        : (first: number) => {
            spot.x = sheaf.heads[first]
            spot.y = sheaf.heads[first + 1]
            spot.z = sheaf.heads[first + 2]
            return MIN_HEAD_PX * worldPerPixel(camera, height, spot)
          }
    if (sizeHeads(heads, sheaf, headsDrawn, least)) heads.instanceMatrix.needsUpdate = true
    if (lap === null) return
    // What travels is as faint as its loops, and is drawn with their arrowheads.
    fadeMaterial(travellers.material, alpha, true)
    travellers.renderOrder = heads.renderOrder
    const lens = pixelGrowth(camera, height) !== 0
    placeTravellers(sheaf, lap, (at) => MIN_TRAVELLER_PX * (lens ? worldPerPixel(camera, height, at) : pixel), travellers.instanceMatrix.array as Float32Array)
    travellers.instanceMatrix.needsUpdate = true
  })

  return (
    <>
      <Line
        ref={line}
        name={`home-loop-lines:${sheaf.key}`}
        segments
        points={noPoints}
        vertexColors={NO_COLOURS}
        lineWidth={HOME_LOOP_LOOK.width}
        worldUnits
        // Smooth round ends and joints: the multisampled canvas turns partial coverage into soft edges.
        alphaToCoverage
        toneMapped={false}
        polygonOffset
        polygonOffsetFactor={0}
        polygonOffsetUnits={depthBias}
        raycast={noRaycast}
      />
      <instancedMesh ref={cones} name={`home-loop-heads:${sheaf.key}`} args={[undefined, undefined, room * HEADS_ROOM]} raycast={noRaycast}>
        <primitive object={coneGeometry()} attach="geometry" />
        <meshBasicMaterial toneMapped={false} polygonOffset polygonOffsetFactor={0} polygonOffsetUnits={depthBias} />
      </instancedMesh>
      <instancedMesh ref={travelling} name={`home-loop-travellers:${sheaf.key}`} args={[undefined, undefined, room * TRAVELLERS_ROOM]} raycast={noRaycast}>
        <primitive object={coneGeometry()} attach="geometry" />
        <meshBasicMaterial toneMapped={false} polygonOffset polygonOffsetFactor={0} polygonOffsetUnits={depthBias} />
      </instancedMesh>
    </>
  )
})
