import { memo, useEffect, useMemo } from 'react'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Matrix4, Mesh, PlaneGeometry, Vector3 } from 'three'
import type { Intersection, Ray, Raycaster } from 'three'
import { bodyOutlines, footprintSolid, nodeParts, offsetOutline, releaseNodeParts, retainNodeParts } from '../../geometry/shapes3d'
import { bandSolid, floorSeenThroughWall, ZONE_WALLS_USUAL, zoneWallThick, zoneWallTop } from '../../geometry/zoneWall'
import { useZoneWallsInUse } from '../../ui/settings/zoneWallChoices'
import type { ShapeKind, Size3, Vec2 } from '../../model/types'
import { ZONE_GRIP_INSIDE, ZONE_GRIP_OUTSIDE } from './constants'

/** A 1 × 1 square lying on the ground, facing up. */
const UNIT_FLOOR = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)

export interface NodePickTargetProps {
  kind: ShapeKind
  size: Size3
  /** The corner radius that the shape's style answers (`radiusDrawn`). Absent: the corners of its kind. */
  radius?: number
  /** For a shape made of artwork: its outline (`nodeFootprint`) and how tall its relief stands. */
  footprint?: readonly Vec2[] | null
  top?: number
}

/** The whole body, as one mesh: what the pointer hits for anything solid. */
function BodyTarget({ kind, size, radius }: NodePickTargetProps) {
  const { width, depth, height } = size
  const parts = useMemo(() => nodeParts(kind, { width, depth, height }, 0, ZONE_WALLS_USUAL, undefined, undefined, radius), [kind, width, depth, height, radius])
  useEffect(() => {
    retainNodeParts(parts)
    return () => releaseNodeParts(parts)
  }, [parts])
  return <mesh geometry={parts.fill} visible={false} />
}

/**
 * A shape made of artwork, as one plain solid: its footprint, as tall as its relief. The artwork itself may
 * be all gaps and prongs; the solid has none, so a press between a robot's antennae still lands on the robot.
 */
function SolidTarget({ footprint, height }: { footprint: readonly Vec2[]; height: number }) {
  const solid = useMemo(() => footprintSolid(footprint, height), [footprint, height])
  useEffect(() => () => solid.dispose(), [solid])
  return <mesh geometry={solid} visible={false} />
}

/** The footprint rectangle at a given height: for things with little or no body of their own to hit. */
function FootprintTarget({ size, y }: { size: Size3; y: number }) {
  return (
    <mesh geometry={UNIT_FLOOR} position={[0, y, 0]} scale={[size.width, 1, size.depth]} visible={false}>
      <meshBasicMaterial side={DoubleSide} />
    </mesh>
  )
}

const foot = new Vector3()
const toZone = new Matrix4()
const from = new Vector3()
const along = new Vector3()
const lands = new Vector3()

/** How far along a line that starts at `from` and runs by `step` it leaves the stretch between -half and half. */
function leaves(from: number, step: number, half: number): number {
  return step === 0 ? Infinity : (Math.sign(step) * half - from) / step
}

/**
 * How far along a level or rising ray it leaves the space over a zone's band, whose footprint reaches `halfWidth`
 * and `halfDepth` from the zone's middle. Worked out in the zone's own frame (a zone may be turned); the ray's
 * step is carried there unshortened, so the answer is a distance along the ray as it was given.
 */
function leavesTheZone(band: Mesh, { origin, direction }: Ray, halfWidth: number, halfDepth: number): number {
  toZone.copy(band.matrixWorld).invert()
  from.copy(origin).applyMatrix4(toZone)
  along.copy(origin).add(direction).applyMatrix4(toZone).sub(from)
  return Math.min(leaves(from.x, along.x, halfWidth), leaves(from.z, along.z, halfDepth))
}

/** A place of the world in the plan of the zone whose band this is. */
function inPlan(band: Mesh, place: Vector3): Vec2 {
  const { x, z } = from.copy(place).applyMatrix4(toZone.copy(band.matrixWorld).invert())
  return { x, z }
}

/**
 * A zone's wall is see-through: what stands behind it is seen, and is what a press is aimed at. So the solid
 * answers a ray not where the ray meets its face but at the far end of the ray's way through the zone: where a
 * falling ray comes down to the ground the zone stands on, and where a level or rising one (a zone on a layer
 * above the camera's eye) leaves the space over the zone. Whatever the ray meets on its way there (a shape in the
 * zone, seen through the wall) is in front of the zone, as it was while the band lay flat on the zone. And where
 * the zone's own floor is seen through the wall's top the solid does not answer at all: the press is the floor's
 * (`floorSeenThroughWall`: `outline` is the zone's, `floor` what the band surrounds).
 */
function raycastSeenThrough(halfWidth: number, halfDepth: number, outline: readonly Vec2[], floor: readonly Vec2[]): Mesh['raycast'] {
  return function (this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
    const met: Intersection[] = []
    Mesh.prototype.raycast.call(this, raycaster, met)
    if (met.length === 0) return
    const nearest = met.reduce((a, b) => (b.distance < a.distance ? b : a))
    const { origin, direction } = raycaster.ray
    const falls = direction.y < 0
    const ground = foot.setFromMatrixPosition(this.matrixWorld).y
    const farEnd = falls ? (ground - origin.y) / direction.y : leavesTheZone(this, raycaster.ray, halfWidth, halfDepth)
    if (falls && floorSeenThroughWall(outline, floor, inPlan(this, nearest.point), inPlan(this, lands.copy(origin).addScaledVector(direction, farEnd)))) return
    intersects.push({ ...nearest, distance: Math.max(nearest.distance, farEnd) })
  }
}

/**
 * A band along a zone's border, standing as high as the zone's wall: a press on the wall reaches the zone from
 * above and, on the wall's face, from a low camera. It reaches as far into the zone as the wall is wide, and the
 * grip's own width at the least. The inside of a zone stays free for clicking and dragging on what is in it,
 * also where it is seen through the near wall's top.
 */
function BorderTarget({ size }: { size: Size3 }) {
  const { width, depth, height } = size
  const walls = useZoneWallsInUse()
  const { band, raycast } = useMemo(() => {
    const outline = bodyOutlines('zone', width, depth)[0]
    const zone = { width, depth, height }
    const floor = offsetOutline(outline, Math.max(ZONE_GRIP_INSIDE, zoneWallThick(zone, walls)))
    const { positions, indices } = bandSolid(offsetOutline(outline, -ZONE_GRIP_OUTSIDE), floor, zoneWallTop(zone, walls))
    return {
      band: new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3)).setIndex(indices),
      raycast: raycastSeenThrough(width / 2 + ZONE_GRIP_OUTSIDE, depth / 2 + ZONE_GRIP_OUTSIDE, outline, floor),
    }
  }, [width, depth, height, walls])
  useEffect(() => () => band.dispose(), [band])
  return (
    <mesh geometry={band} visible={false} raycast={raycast}>
      <meshBasicMaterial side={DoubleSide} />
    </mesh>
  )
}

/**
 * The invisible mesh the pointer hits for a shape. Kept apart from what is drawn so that a shape is one
 * target however many pieces it is painted from (moving the pointer across it does not leave and re-enter),
 * and so that the target can be more forgiving than the picture:
 * - free text and the person pictogram are picked by their whole footprint, gaps included;
 * - a shape made of artwork by the solid that stands on its footprint;
 * - a zone only by its border (and its title), never by its inside.
 */
export const NodePickTarget = memo(function NodePickTarget({ kind, size, radius, footprint, top }: NodePickTargetProps) {
  if (footprint) return <SolidTarget footprint={footprint} height={top ?? size.height} />
  if (kind === 'zone') return <BorderTarget size={size} />
  if (kind === 'text') return <FootprintTarget size={size} y={0.1} />
  if (kind === 'person') return <FootprintTarget size={size} y={size.height} />
  return <BodyTarget kind={kind} size={size} radius={radius} />
})
