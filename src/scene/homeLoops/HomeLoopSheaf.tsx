import { Line } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { InstancedBufferAttribute, InstancedInterleavedBuffer, InterleavedBufferAttribute, Matrix4, Quaternion, Vector3 } from 'three'
import type { BufferGeometry, InstancedMesh, MeshBasicMaterial } from 'three'
import { useLoopFaint } from '../../store/selectors'
import { coneGeometry, leastLengthSeen, orientation } from '../edges/EdgeHead'
import { DEPTH_STEP, HEAD_IN_FLIGHT_PX } from '../edges/EdgeMesh'
import { FADED_ORDER, fadedOut, fadeMaterial, fadeNow } from '../edges/fade'
import type { EdgeFade } from '../edges/fade'
import { setSquareJoints, tuneLineMaterial } from '../edges/lineMaterial'
import type { EdgeLineObject } from '../edges/lineMaterial'
import { DIMMED_OPACITY, MIN_HEAD_PX, MIN_LINE_PX } from '../edges/look'
import { pictureDot, pointsOf, widthInPicture } from '../edges/pictureLine'
import { pixelGrowth, worldPerPixel } from '../edges/screen'
import { noRaycast } from '../interaction/view/screen'
import { HOME_LOOP_LOOK, HOME_LOOP_SHADOW, SHADOW_DASHES } from './drawn'
import type { LeastLength } from './drawn'
import { DISTANCE_NUMBERS, HEAD_NUMBERS, HEADS_ROOM, holdsShadows, PIECE_NUMBERS, PIECES_ROOM, placeTravellers, roomOf, SHADOW_ROOM, stoodUp, TRAVELLERS_ROOM } from './sheaves'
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

/**
 * Sends the places of a sheaf to the card as they stand in its arrays: the pieces of its line, and its
 * arrowheads, each turned the way it points and yet to be sized.
 */
function sendPlaces(object: EdgeLineObject, sheaf: LoopSheaf, headsDrawn: HeadsDrawn): void {
  const count = sheaf.ids.length
  const places = (object.geometry.attributes.instanceStart as InterleavedBufferAttribute).data
  places.clearUpdateRanges()
  places.addUpdateRange(0, count * PIECES_ROOM * PIECE_NUMBERS)
  places.needsUpdate = true
  for (let head = 0; head < count * HEADS_ROOM; head++) {
    const first = head * HEAD_NUMBERS
    orientation({ x: sheaf.heads[first + 3], y: sheaf.heads[first + 4], z: sheaf.heads[first + 5] }).toArray(headsDrawn.turned, head * 4)
  }
  headsDrawn.grown.fill(-1)
}

interface HomeLoopShadowsProps {
  sheaf: LoopSheaf
  /** Its array of shadows, and how often its places and its colours were written: the part renders again when one is another. */
  shadows: Float32Array
  written: number
  tinted: number
  depthBias: number
  /** Where the line is kept for the frame of its sheaf, which makes it as faint as the loops and sizes its dashes. */
  line: RefObject<EdgeLineObject | null>
}

/** What the card is sent again of the line of shadows when a shadow was written: its places, its colours and how far along its stretch each piece lies. */
const SHADOW_NUMBERS = ['instanceStart', 'instanceColorStart', 'instanceDistanceStart'] as const

/**
 * The shadows of the loops of one sheaf, where they stand as arches: ONE dashed line of all their pieces, each
 * shadow in its own colour, drawn from the arrays of the sheaf (sheaves.ts). It takes no pointer.
 */
const HomeLoopShadows = memo(function HomeLoopShadows({ sheaf, shadows, written, tinted, depthBias, line }: HomeLoopShadowsProps) {
  const invalidate = useThree((s) => s.invalidate)
  const noPoints = useMemo<[number, number, number][]>(() => [0, 0].map(() => [shadows[0], shadows[1], shadows[2]]), [shadows])

  useLayoutEffect(() => {
    const object = line.current
    if (!object) return
    tuneLineMaterial(object.material)
    object.geometry.setPositions(sheaf.shadows)
    object.geometry.setColors(sheaf.shadowColours)
    // The library measures dashes along the whole line; the sheaf measures them along each stretch of each shadow.
    const distances = new InstancedInterleavedBuffer(sheaf.shadowDistances, DISTANCE_NUMBERS)
    object.geometry.setAttribute('instanceDistanceStart', new InterleavedBufferAttribute(distances, 1, 0))
    object.geometry.setAttribute('instanceDistanceEnd', new InterleavedBufferAttribute(distances, 1, 1))
    object.frustumCulled = false
  }, [sheaf, noPoints, line])

  useLayoutEffect(() => {
    const object = line.current
    if (!object) return
    object.geometry.instanceCount = sheaf.ids.length * SHADOW_ROOM
    for (const numbers of SHADOW_NUMBERS) (object.geometry.attributes[numbers] as InterleavedBufferAttribute).data.needsUpdate = true
    invalidate()
  }, [sheaf, noPoints, written, tinted, line, invalidate])

  return (
    <Line
      ref={line}
      name={`home-loop-shadows:${sheaf.key}`}
      segments
      points={noPoints}
      vertexColors={NO_COLOURS}
      lineWidth={HOME_LOOP_SHADOW.width}
      worldUnits
      dashed
      dashSize={SHADOW_DASHES.dash * HOME_LOOP_SHADOW.width}
      gapSize={SHADOW_DASHES.gap * HOME_LOOP_SHADOW.width}
      alphaToCoverage
      toneMapped={false}
      polygonOffset
      polygonOffsetFactor={0}
      polygonOffsetUnits={depthBias}
      raycast={noRaycast}
    />
  )
})

/**
 * The loops of one sheaf on the stage: ONE line of all their pieces and ONE mesh of all their arrowheads, each
 * loop in its own colour, drawn from the arrays of the sheaf (sheaves.ts). The line and the arrowhead are the
 * connector's own: the same material, the same cone, the same least sizes on the screen, the same way of being
 * faint. A loop glows in no run, wears no lens and takes no pointer.
 *
 * While it plays, ONE more mesh draws the small arrowheads that travel round its loops; it is not drawn while
 * nothing plays, and a frame only writes the matrices that stand (`placeTravellers`).
 *
 * Where its loops stand as arches, ONE dashed line more draws their shadows: as faint as the loops in every
 * frame, hidden with them, and far out never thinner than any line, its dashes growing with its width.
 *
 * A loop that lies otherwise is written into the arrays that stand; nothing is made anew for it. Only when the
 * sheaf needs more room are its arrays, and with them the line's geometry and the mesh of arrowheads, made anew.
 *
 * While the view switches between the flat view and the 3D view the arrays are written in every frame
 * (`turn` of sheaves.ts) and sent in that frame, and the dashed line goes from the solid line of the flat view to
 * its own look by how far the loops have stood up: thinner, and its gaps opening at the end of each dash, while a
 * dash and its gap together stay as long as they are in the 3D view, so that no dash moves along the line.
 */
export const HomeLoopSheaf = memo(function HomeLoopSheaf({ sheaf, points, written, tinted, travel }: HomeLoopSheafProps) {
  const line = useRef<EdgeLineObject>(null)
  const cones = useRef<InstancedMesh<BufferGeometry, MeshBasicMaterial>>(null)
  const travelling = useRef<InstancedMesh<BufferGeometry, MeshBasicMaterial>>(null)
  const shadows = useRef<EdgeLineObject>(null)
  // The stage draws on demand and cannot see a change of the arrays behind its back: every one asks for a frame.
  const invalidate = useThree((s) => s.invalidate)
  const faint = useLoopFaint(sheaf.layers)
  const fade = useMemo<EdgeFade>(() => ({ layers: sheaf.layers, opacity: faint ? DIMMED_OPACITY : 1 }), [sheaf.layers, faint])
  const depthBias = -DEPTH_STEP * (1 + sheaf.slot)
  const room = roomOf({ points })
  // The library makes the line's geometry anew whenever its points are another list: so it does when the arrays are.
  const noPoints = useMemo<[number, number, number][]>(() => [0, 0].map(() => [points[0], points[1], points[2]]), [points])
  const headsDrawn = useMemo<HeadsDrawn>(() => ({ turned: new Float64Array(room * HEADS_ROOM * 4), grown: new Float64Array(room * HEADS_ROOM) }), [room])
  // How often the places of the sheaf had been written when they were last sent to the card.
  const sent = useRef(-1)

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
    heads.count = count * HEADS_ROOM
    travellers.count = count * TRAVELLERS_ROOM
    sendPlaces(object, sheaf, headsDrawn)
    sent.current = sheaf.written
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

  useFrame(({ camera, size }) => {
    const { height } = size
    const object = line.current
    const heads = cones.current
    const travellers = travelling.current
    if (!object || !heads || !travellers) return
    const alpha = fadeNow(fade)
    const { plays } = travel
    // On a layer that is yet to be revealed there is no loop, and while nothing plays nothing travels.
    object.visible = !fadedOut(alpha)
    heads.visible = object.visible
    travellers.visible = object.visible && plays
    const under = shadows.current
    const stood = stoodUp(sheaf)
    // In the frame in which the camera arrives in the flat view the half on the floor is the solid line of the loop again.
    if (under) under.visible = object.visible && stood > 0
    if (!object.visible) return
    // A frame of the switch between the views wrote the arrays behind the back of the part: they are sent now.
    if (sent.current !== sheaf.written) {
      sendPlaces(object, sheaf, headsDrawn)
      if (under) for (const numbers of SHADOW_NUMBERS) (under.geometry.attributes[numbers] as InterleavedBufferAttribute).data.needsUpdate = true
      sent.current = sheaf.written
    }
    // Faint, a line is see-through: its pieces must then not overlap, and it is drawn after the arrowheads, which
    // keep writing depth, so that under a head the line fails the depth test instead of showing through.
    const faded = fadeMaterial(object.material, alpha)
    setSquareJoints(object.material, faded)
    object.renderOrder = faded ? FADED_ORDER.line : 0
    fadeMaterial(heads.material, alpha, true)
    heads.renderOrder = faded ? FADED_ORDER.head : 0
    // Far out a line stays a pixel or so wide, two where its loops stand as arches (between the two while they
    // stand up), and an arrowhead five pixels long. Without a lens a pixel covers as much of the world everywhere;
    // under a lens the line is measured at its first point and each head at its tip.
    spot.x = sheaf.points[0]
    spot.y = sheaf.points[1]
    spot.z = sheaf.points[2]
    const pixel = worldPerPixel(camera, height, spot)
    const dot = pictureDot(camera, () => pointsOf(sheaf.points))
    object.material.linewidth = widthInPicture(Math.max(HOME_LOOP_LOOK.width, (HOME_LOOP_LOOK.leastArchPx * stood + MIN_LINE_PX * (1 - stood)) * pixel), dot)
    if (under) {
      // A shadow is as faint as its loops and is drawn with their line. Its dashes grow with the width it is drawn at
      // in the 3D view. On the way there from the solid line of the flat view it thins and its gaps open, each at
      // the end of its dash: a dash and its gap together are as long as they will be.
      fadeMaterial(under.material, alpha)
      setSquareJoints(under.material, faded)
      under.renderOrder = object.renderOrder
      const below = pictureDot(camera, () => pointsOf(sheaf.shadows))
      const width = widthInPicture(Math.max(HOME_LOOP_SHADOW.width, MIN_LINE_PX * pixel), below)
      under.material.linewidth = widthInPicture(Math.max(HOME_LOOP_SHADOW.width * stood + HOME_LOOP_LOOK.width * (1 - stood), MIN_LINE_PX * pixel), below)
      under.material.dashSize = SHADOW_DASHES.dash * width + SHADOW_DASHES.gap * width * (1 - stood)
      under.material.gapSize = SHADOW_DASHES.gap * width * stood
    }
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
    if (!plays) return
    // What travels is as faint as its loops, and is drawn with their arrowheads.
    fadeMaterial(travellers.material, alpha, true)
    travellers.renderOrder = heads.renderOrder
    // A traveller is an arrowhead on a line with no shape at its tip, and keeps the least of one on a connector's
    // line: seen that long, however it points, and no wider than one that lies across the line of sight. A loop
    // is measured by that length across the line of sight.
    const lens = pixelGrowth(camera, height) !== 0
    const travellerLeast: LeastLength = (at, pointing, across) => {
      const here = lens ? worldPerPixel(camera, height, at) : pixel
      if (!pointing) return HEAD_IN_FLIGHT_PX * here
      if (across) across.length = HEAD_IN_FLIGHT_PX * here
      return leastLengthSeen(at, pointing, HEAD_IN_FLIGHT_PX, here, camera, size)
    }
    placeTravellers(sheaf, travel.lapOf, travellerLeast, travellers.instanceMatrix.array as Float32Array)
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
      {holdsShadows(sheaf) && <HomeLoopShadows sheaf={sheaf} shadows={sheaf.shadows} written={written} tinted={tinted} depthBias={depthBias} line={shadows} />}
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
