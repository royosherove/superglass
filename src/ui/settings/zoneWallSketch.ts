import { isWalled, ZONE_WALL, zoneWallStrength, zoneWallThick, zoneWallTop } from '../../geometry/zoneWall'
import { mix, resolveStroke } from '../../model/colors'
import { BACKGROUNDS, createNode } from '../../model/defaults'

/**
 * A walled zone with two shapes in it, as flat faces in the order a painter lays them: what the small picture
 * of Settings' part "Zone walls" paints (./ZoneWallPicture.tsx). It is a sketch by the wall's own numbers
 * (src/geometry/zoneWall.ts: how high, how thick, how strong) and the catalogue's own sizes and colours, so it
 * changes with a size exactly as the stage's walls do; it is not the stage's renderer.
 */

/** The picture's size on the page. */
export const SKETCH = { width: 300, height: 190 } as const

/** What the picture stands on: the canvas colour a new drawing has. */
export const SKETCH_CANVAS = BACKGROUNDS[0].color

/** A place on the picture. */
export type Spot = readonly [x: number, y: number]

/** One flat face: its corners on the picture, its colour and how strong it is painted. */
export interface Face {
  of: 'floor' | 'frame' | 'wall' | 'line' | 'shape'
  corners: readonly Spot[]
  colour: string
  strength: number
}

/** The zone and the shape of the sketch, as the catalogue makes them: an agent's runtime (a zone in a colour) and a rounded box. */
const ZONE_NODE = createNode({ layerId: 'sketch', concept: 'agent-runtime' })
const SHAPE_NODE = createNode({ layerId: 'sketch', kind: 'roundedBox' })
const ZONE = ZONE_NODE.size
/** Where the two shapes stand in the zone, from its middle. */
const SHAPES: ReadonlyArray<{ x: number; z: number }> = [
  { x: -110, z: -50 },
  { x: 100, z: 55 },
]

/** How far over the ground the eye looks down from, as the stage's usual camera does. */
const TILT = (35 * Math.PI) / 180
/** Pixels a unit of the drawing: the zone's diagonal fits the picture's width at every turn. */
const UNIT = (SKETCH.width - 16) / Math.hypot(ZONE.width, ZONE.depth)

/** A place of the drawing: across, up and toward the eye. */
export type Place = readonly [x: number, y: number, z: number]

/** The four corners of a rectangle round the middle, `inset` in from the zone's outline, at a height. */
export function ring(half: { x: number; z: number }, inset: number, y: number, at = { x: 0, z: 0 }): Place[] {
  const [x, z] = [half.x - inset, half.z - inset]
  return [
    [at.x - x, y, at.z - z],
    [at.x + x, y, at.z - z],
    [at.x + x, y, at.z + z],
    [at.x - x, y, at.z + z],
  ]
}

/**
 * How a picture sees the drawing from `turn` radians round, a unit of the drawing `unit` pixels long and the middle
 * of the ground at `middle` of the picture: how near the eye a place on the ground is, and where a place lands.
 */
export function eye(turn: number, unit: number, middle: Spot) {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const near = (x: number, z: number): number => z * cos - x * sin
  const spot = ([x, y, z]: Place): Spot => [middle[0] + (x * cos + z * sin) * unit, middle[1] + (near(x, z) * Math.sin(TILT) - y * Math.cos(TILT)) * unit]
  return { near, spot }
}

/** The stretch between two rings of four corners along side `k`. */
const between = (a: Place[], b: Place[], k: number): Place[] => [a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]]

/** The catalogue's rounded box standing at a place of the ground, as an eye sees it: the sides turned to the eye, then its top. */
export function shapeFaces(at: { x: number; z: number }, { near, spot }: ReturnType<typeof eye>): Face[] {
  const body = SHAPE_NODE.size
  const [paper, ink] = [SHAPE_NODE.style.fill, resolveStroke(SHAPE_NODE, SKETCH_CANVAS)]
  const [low, high] = [ring({ x: body.width / 2, z: body.depth / 2 }, 0, 0, at), ring({ x: body.width / 2, z: body.depth / 2 }, 0, body.height, at)]
  const faces: Face[] = []
  for (let k = 0; k < 4; k++) {
    const out = [(low[k][0] + low[(k + 1) % 4][0]) / 2 - at.x, (low[k][2] + low[(k + 1) % 4][2]) / 2 - at.z]
    // Only the sides turned to the eye are seen; the ones along the picture's width are the darker.
    if (near(out[0], out[1]) > 0) faces.push({ of: 'shape', corners: between(low, high, k).map(spot), colour: mix(paper, ink, k % 2 ? 0.55 : 0.35), strength: 1 })
  }
  return [...faces, { of: 'shape', corners: high.map(spot), colour: paper, strength: 1 }]
}

/**
 * The faces of the sketch for walls of a size (`walls`, as the geometry is told it; none draws the frame a zone
 * was before it had walls) seen from `turn` radians round, in painting order: the floor, the walls beyond the
 * shapes, the shapes, the walls before them. A near wall is painted over a shape, see-through, as on the stage.
 */
export function wallSketch(walls: number, turn: number): Face[] {
  const sight = eye(turn, UNIT, [SKETCH.width / 2, SKETCH.height / 2 + 6])
  const { near, spot } = sight
  const face = (of: Face['of'], corners: Place[], colour: string, strength: number): Face => ({ of, corners: corners.map(spot), colour, strength })

  const half = { x: ZONE.width / 2, z: ZONE.depth / 2 }
  const { fill, opacity: wash, strokeWidth: lineWide } = ZONE_NODE.style
  const edge = resolveStroke(ZONE_NODE, SKETCH_CANVAS)
  const floor = ZONE.height
  const faces: Face[] = [face('floor', ring(half, 0, floor), fill, wash)]

  const sides: Array<{ near: number; faces: Face[] }> = []
  if (isWalled('zone', walls)) {
    const [top, thick] = [zoneWallTop(ZONE, walls), zoneWallThick(ZONE, walls)]
    const strength = zoneWallStrength(wash)
    const line = Math.min(lineWide, thick)
    const [foot, outer, lined, inner, innerFoot] = [ring(half, 0, 0), ring(half, 0, top), ring(half, line, top), ring(half, thick, top), ring(half, thick, floor)]
    for (let k = 0; k < 4; k++) {
      const middle = [(foot[k][0] + foot[(k + 1) % 4][0]) / 2, (foot[k][2] + foot[(k + 1) % 4][2]) / 2]
      const nearness = near(middle[0], middle[1])
      const upright = [face('wall', between(foot, outer, k), fill, strength), face('wall', between(innerFoot, inner, k), fill, strength)]
      sides.push({
        near: nearness,
        // The face that is turned away is behind the one that is turned to the eye.
        faces: [...(nearness < 0 ? upright : upright.reverse()), face('wall', between(lined, inner, k), fill, strength), face('line', between(outer, lined, k), edge, ZONE_WALL.line)],
      })
    }
  } else {
    for (let k = 0; k < 4; k++) faces.push(face('frame', between(ring(half, 0, floor), ring(half, lineWide, floor), k), edge, 1))
  }
  sides.sort((a, b) => a.near - b.near)
  faces.push(...sides.filter((side) => side.near < 0).flatMap((side) => side.faces))
  for (const at of [...SHAPES].sort((a, b) => near(a.x, a.z) - near(b.x, b.z))) faces.push(...shapeFaces(at, sight))
  faces.push(...sides.filter((side) => side.near >= 0).flatMap((side) => side.faces))
  return faces
}
