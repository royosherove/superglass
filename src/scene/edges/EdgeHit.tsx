import { useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Vector3 } from 'three'
import type { Camera, Group, Intersection, Raycaster } from 'three'
import type { ID, Vec3 } from '../../model/types'
import { refreshHoverSoon } from '../handles/hover'
import { interaction } from '../interaction'
import { boundingRadius, hitPath, hitPlate, rayGap } from './hitTest'
import type { PickPlate, PickRay } from './hitTest'
import { createPickArena } from './pickArena'
import type { Candidate, Contender } from './pickArena'
import { pixelGrowth, worldPerPixel } from './screen'

/** How close the pointer must come to a connector to be on it: this many screen pixels either side of the line. */
export const PICK_PX = 7
/** … and never less than this far beyond the line's own edge, in world units (matters when zoomed far in). */
export const PICK_MARGIN = 1.5
/** A connector lying on a face it crosses should win over that face (the interaction module ranks hovers the same way). */
const EDGE_BIAS = 0.5
/** A target of the second rank is narrower: this many screen pixels either side of its line. */
const HALF_PICK_PX = 4
/**
 * … and its miss is counted from here. A miss of the first rank is 1 at the most, so wherever a target of the
 * first rank is within reach of the pointer it is the one that answers, and among those of the second the nearest.
 */
const SECOND_RANK = 2

/** What a pointer ray is judged against: the camera it was cast through and the height of the view in pixels. */
interface PickView {
  camera: Camera
  height: number
}

/** All connectors contend for the pointer together, so that close neighbours never both answer. */
const arena = createPickArena<PickView>((a, b) => a.camera === b.camera && a.height === b.height)

export interface HitPlate {
  centre: Vec3
  halfWidth: number
  halfHeight: number
  /** Lying flat on the layer rather than facing the camera. */
  flat: boolean
}

/** What the pointer does at a target, as the scene tells it. */
export interface EdgeHitHandlers {
  down: (e: ThreeEvent<PointerEvent>) => void
  enter: () => void
  leave: () => void
  doubleClick?: (e: ThreeEvent<MouseEvent>) => void
}

/** What the pointer does at a connector: the interaction module's four. */
function connectorHandlers(id: ID): EdgeHitHandlers {
  return {
    down: (e) => interaction.edgePointerDown(e, id),
    enter: () => interaction.edgePointerEnter(id),
    leave: () => interaction.edgePointerLeave(id),
    doubleClick: (e) => interaction.edgeDoubleClick(e, id),
  }
}

export interface EdgeHitProps {
  id: ID
  /** The centre line a pointer can be on. */
  samples: readonly Vec3[]
  /** Width of the line in world units. */
  width: number
  /** The label's plate, which is part of the connector as far as pointing goes. */
  plate: HitPlate | null
  /** What the pointer does here. Absent: what it does at a connector (`connectorHandlers`). */
  handlers?: EdgeHitHandlers
  /**
   * A target of the second rank: it answers the pointer only where no target of the first rank is within
   * reach of it, and its own reach is `HALF_PICK_PX`. For a connector of which one end is shown, which must
   * never take the click meant for a whole connector beside it. Such a target comes and goes under a pointer
   * that does not move (the click on it, the undo of that click, a key that hides a layer), so the scene is
   * asked to look again where the pointer rests whenever one does.
   */
  second?: boolean
}

function plateFor(plate: HitPlate, camera: Camera): PickPlate {
  if (plate.flat) {
    return { ...plate, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 0, z: -1 } }
  }
  const e = camera.matrixWorld.elements
  return { ...plate, right: { x: e[0], y: e[1], z: e[2] }, up: { x: e[4], y: e[5], z: e[6] } }
}

/**
 * The pickable part of a connector. Nothing is drawn: the object answers ray casts itself, measuring how
 * close the pointer ray passes to the path in screen pixels, and forwards what happens to the interaction
 * module. One object per connector, so hovering along it is a single enter and a single leave.
 */
export function EdgeHit({ id, samples, width, plate, handlers, second = false }: EdgeHitProps) {
  const target = useRef<Group>(null)
  const get = useThree((state) => state.get)
  const pointer = useMemo(() => handlers ?? connectorHandlers(id), [handlers, id])

  const bounds = useMemo(() => {
    const centre = { x: 0, y: 0, z: 0 }
    for (const p of samples) {
      centre.x += p.x / samples.length
      centre.y += p.y / samples.length
      centre.z += p.z / samples.length
    }
    return { centre, radius: boundingRadius(samples, centre) }
  }, [samples])

  const contender = useMemo<Contender<PickView>>(
    () => ({
      test(ray: PickRay, { camera, height }: PickView): Candidate | null {
        const pickPx = second ? HALF_PICK_PX : PICK_PX
        const reach = (p: Vec3) => Math.max(width / 2 + PICK_MARGIN, pickPx * worldPerPixel(camera, height, p))
        let best: Candidate | null = null
        // Nothing of the path can be in reach when the ray passes the whole of it by.
        const widest = reach(bounds.centre) + pickPx * pixelGrowth(camera, height) * bounds.radius
        if (rayGap(ray, bounds.centre) <= bounds.radius + widest) best = hitPath(ray, samples, reach)
        if (plate) {
          const onPlate = hitPlate(ray, plateFor(plate, camera))
          // Anywhere on the label is dead on.
          if (onPlate) best = { ...onPlate, miss: 0 }
        }
        return best && second ? { ...best, miss: SECOND_RANK + best.miss } : best
      },
    }),
    [samples, width, plate, bounds, second],
  )

  // In the commit itself, not a task later: the scene asks the target it was handed in this commit, and a
  // pointer move that fell before a passive effect was answered "no line here" until the pointer moved
  // again (a frame long where the stage is drawn in software).
  useLayoutEffect(() => arena.enter(contender), [contender])

  const raycast = useCallback(
    (raycaster: Raycaster, intersects: Intersection[]) => {
      const object = target.current
      if (!object) return
      const { camera, size } = get()
      const hit = arena.ask(contender, raycaster.ray, { camera: raycaster.camera ?? camera, height: size.height })
      if (!hit) return
      const distance = Math.max(0, hit.distance - EDGE_BIAS)
      if (distance < raycaster.near || distance > raycaster.far) return
      intersects.push({ distance, point: new Vector3(hit.point.x, hit.point.y, hit.point.z), object })
    },
    [get, contender],
  )

  // The scene does not report a leave for an object that goes away while the pointer is on it.
  useEffect(() => () => pointer.leave(), [pointer])

  // Nor an enter for one that comes under a pointer at rest: it says what the pointer is on only when the
  // pointer moves. A target of the second rank takes the place of a connector's own target, and gives it back,
  // right there, so the scene is asked to look again when one comes and when one goes (handles/hover.ts).
  useEffect(() => {
    if (!second) return
    refreshHoverSoon()
    return refreshHoverSoon
  }, [second])

  return (
    <group
      ref={target}
      raycast={raycast}
      onPointerDown={pointer.down}
      onPointerEnter={pointer.enter}
      onPointerLeave={pointer.leave}
      onDoubleClick={pointer.doubleClick}
    />
  )
}
