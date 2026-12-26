import { Color as LinearColor } from 'three'
import type { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { paintedArtwork } from '../art/painted'
import { artworkFromText, shapeThemes } from '../art/registry'
import type { ReliefRegion } from '../art/relief'
import { artElementsMarkup } from '../art/svg'
import {
  A_HUNDRED_ELEMENTS,
  GLASS_BY_FILE,
  madeTile,
  NIGHT,
  NIGHT_INK,
  NO_BODY_SAID,
  SIGN_BESIDE_BODY,
  SIGN_ON_BODY,
  SIGN_ON_PLATE,
  SIGN_OVER_A_HOLE,
  SURFACE_ALONE,
  TILE_SIZE,
  TILE_STEP,
} from '../look/testing/outlinePictures'
import { CONCEPTS, createNode } from '../model/defaults'
import type { NodeItem, Vec2 } from '../model/types'
import { pointInOutline } from './outline'
import { artworkParts, footprintSolid, nodeOutlines, nodeTopHeight } from './shapes3d'
import type { ArtworkParts } from './shapes3d'

/** One triangle of a part: its corners, its colour (linear, with its strength where the part is glass) and how far its own normal looks up. */
interface Face {
  points: number[][]
  colour: number[]
  up: number
}

function faces(geometry: BufferGeometry | null): Face[] {
  if (!geometry) return []
  const position = geometry.getAttribute('position')
  const colour = geometry.getAttribute('color')
  const index = geometry.getIndex()
  const count = index ? index.count : position.count
  const out: Face[] = []
  for (let k = 0; k < count; k += 3) {
    const ids = [0, 1, 2].map((n) => (index ? index.getX(k + n) : k + n))
    const points = ids.map((i) => [position.getX(i), position.getY(i), position.getZ(i)])
    const [a, b, c] = points
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const length = Math.hypot(...normal)
    if (length === 0) continue
    out.push({ points, colour: Array.from({ length: colour.itemSize }, (_, n) => colour.getComponent(ids[0], n)), up: normal[1] / length })
  }
  return out
}

const linear = (hex: string): number[] => new LinearColor(hex).toArray()
const inColour = (hex: string) => {
  const wanted = linear(hex)
  return (face: Face): boolean => wanted.every((v, n) => Math.abs(v - face.colour[n]) < 1e-4)
}
const isWall = (face: Face): boolean => Math.abs(face.up) < 1e-6
const lowest = (list: readonly Face[]): number => Math.min(...list.flatMap((face) => face.points.map((p) => p[1])))
const highest = (list: readonly Face[]): number => Math.max(...list.flatMap((face) => face.points.map((p) => p[1])))
/** How many corners of these faces lie under a height. */
const cornersUnder = (list: readonly Face[], y: number): number => list.flatMap((face) => face.points).filter((p) => p[1] < y - 1e-6).length
const sizes = (geometry: BufferGeometry | null): [corners: number, triangles: number] => [geometry?.getAttribute('position').count ?? 0, (geometry?.getIndex()?.count ?? 0) / 3]
const finite = (geometry: BufferGeometry | null): boolean => !geometry || Array.from(geometry.getAttribute('position').array).every(Number.isFinite)

const partsOf = (node: NodeItem): ArtworkParts => {
  const art = paintedArtwork(node)
  if (!art) throw new Error('no picture')
  return artworkParts(art, node.size, node.style.fill)
}
const outlined = (svg: string, style: Partial<NodeItem['style']> = {}): NodeItem => madeTile(svg, { fill: NIGHT, iconMode: 'outline', ...style })
/** The top of the glass of a made tile, and of the first thing drawn on it. */
const GLASS_TOP = TILE_SIZE.height
const ON_GLASS = GLASS_TOP + TILE_STEP
/** The small counts of the made pictures, as they were before an outline stood its sign on its glass. */
const BY_FILE = {
  cornersUnderTheGlass: 12,
  inOneColour: [
    [24, 12],
    [0, 0],
    [20, 10],
  ],
}
const FROM_ABOVE = ['10: 0.913 0.930 0.965', '84: 0.913 0.930 0.965', '26: 0.006 0.009 0.020 0.140']

describe('an icon drawn as an outline, in 3D', () => {
  it('stands its sign on the top of the glass: no wall of the sign begins under it', () => {
    const parts = partsOf(outlined(SIGN_ON_BODY))
    const sign = faces(parts.solid).filter(inColour(NIGHT_INK))
    const walls = sign.filter(isWall)
    expect(walls.length).toBeGreaterThan(0)
    expect(cornersUnder(walls, GLASS_TOP)).toBe(0)
    expect(lowest(sign.filter((face) => face.up > 0.5))).toBeCloseTo(ON_GLASS, 6)
    expect(parts.glass).not.toBeNull()
  })

  it('keeps a sign that reaches beside the body a closed block: every side of it stands on the floor', () => {
    const walls = faces(partsOf(outlined(SIGN_BESIDE_BODY)).solid).filter(inColour(NIGHT_INK)).filter(isWall)
    // The bar is from -46 to 14 across and the body begins at -40: its east side lies on the body, the three others reach beside it.
    expect(walls.length).toBe(8)
    for (const wall of walls) expect(lowest([wall])).toBe(0)
  })

  it('stands a sign on a plate on the top of the plate, and the plate on the top of the body', () => {
    const parts = partsOf(outlined(SIGN_ON_PLATE))
    const sign = faces(parts.solid).filter(inColour(NIGHT_INK)).filter(isWall)
    expect(sign.length).toBe(8)
    expect(lowest(sign)).toBeCloseTo(ON_GLASS, 6)
    expect(highest(sign)).toBeCloseTo(ON_GLASS + TILE_STEP, 6)
    // The plate is from -28 to 28 across and the body from -40 to 40: the walls of the plate are the glass walls inside 30.
    const plate = faces(parts.glass).filter(isWall).filter((wall) => wall.points.every((p) => Math.abs(p[0]) < 30 && Math.abs(p[2]) < 30))
    expect(plate.length).toBeGreaterThan(0)
    expect(lowest(plate)).toBeCloseTo(GLASS_TOP, 6)
    expect(highest(plate)).toBeCloseTo(ON_GLASS, 6)
  })

  it('walks every picture of every icon set as an outline: nothing that stands wholly on glass has a wall under the top of that glass', { timeout: 300_000 }, () => {
    const inside = (region: ReliefRegion, p: Vec2): boolean => pointInOutline(region.outer, p) && !region.holes.some((hole) => pointInOutline(hole, p))
    /** Whether a side lies over a region, clear of its edges: its ends, its middle and its quarters, each with four points half a unit around it. */
    const over = (region: ReliefRegion, a: Vec2, b: Vec2): boolean =>
      [0, 0.25, 0.5, 0.75, 1].every((t) => {
        const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
        return [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].every(([dx, dz]) => inside(region, { x: p.x + dx, z: p.z + dz }))
      })
    const sidesOf = (region: ReliefRegion): Array<[Vec2, Vec2]> => [region.outer, ...region.holes].flatMap((ring) => ring.map((p, n): [Vec2, Vec2] => [p, ring[(n + 1) % ring.length]]))
    /** Whether a point lies on the line from `a` to `b`, to a hundredth of a unit. */
    const onSide = (p: Vec2, [a, b]: [Vec2, Vec2]): boolean => {
      const [ex, ez] = [b.x - a.x, b.z - a.z]
      const length2 = ex * ex + ez * ez
      const t = length2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / length2)) : 0
      return Math.hypot(p.x - a.x - ex * t, p.z - a.z - ez * t) < 0.01
    }
    const ids = [...new Set([...CONCEPTS.map((concept) => concept.id), 'bedrock', 'aws-lambda', 'aws-simple-storage-service'])]
    let walked = 0
    let wallsOnGlass = 0
    const under: string[] = []
    for (const theme of shapeThemes()) {
      if (theme.id === 'classic') continue
      for (const id of ids) {
        const made = createNode({ concept: id, theme: theme.id, layerId: 'l' })
        if (made.kind !== 'art') continue
        const parts = partsOf({ ...made, style: { ...made.style, fill: NIGHT, iconMode: 'outline' } })
        walked++
        expect([parts.solid, parts.ink, parts.glass].every(finite), `${theme.id}/${id}`).toBe(true)
        const glass = parts.relief.layers.filter((layer) => layer.carries)
        if (glass.length === 0) continue
        // What stands wholly on glass: a region of an inked layer whose every side lies over one region of glass that
        // ends more than a unit under it. Slabs that stand level are stepped apart by a fraction of a unit in drawing
        // order, so within a unit the element may be one that the picture draws under its glass, not on it.
        const carried = parts.relief.layers
          .filter((layer) => !layer.carries && layer.opacity >= 1)
          .flatMap((layer) => layer.regions.map((region) => ({ top: layer.top, sides: sidesOf(region) })))
          .flatMap(({ top, sides }) => {
            const under = glass.filter((pane) => top - pane.top > 1 && pane.regions.some((region) => sides.every(([a, b]) => over(region, a, b))))
            return under.length > 0 ? [{ top, sides, glassTop: Math.max(...under.map((pane) => pane.top)) }] : []
          })
        if (carried.length === 0) continue
        for (const wall of faces(parts.solid).filter(isWall)) {
          const [low, high] = [lowest([wall]), highest([wall])]
          const xs = wall.points.map((p) => p[0])
          const zs = wall.points.map((p) => p[2])
          const middle = { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 }
          for (const part of carried) {
            if (Math.abs(high - part.top) >= 1 || !part.sides.some((side) => onSide(middle, side))) continue
            wallsOnGlass++
            if (low < part.glassTop - 1e-6) under.push(`${theme.id}/${id}`)
          }
        }
      }
    }
    expect([...new Set(under)]).toEqual([])
    expect(walked).toBeGreaterThan(1500)
    expect(wallsOnGlass).toBeGreaterThan(20_000)
  })
})

describe('what an outline in 3D leaves as it was', () => {
  it('a picture that is see-through by its own file and says no mode stands its sign from the floor', () => {
    const parts = partsOf(madeTile(GLASS_BY_FILE))
    const walls = faces(parts.solid).filter(isWall)
    expect(walls.length).toBe(8)
    expect(cornersUnder(walls, GLASS_TOP)).toBe(BY_FILE.cornersUnderTheGlass)
    for (const wall of walls) expect(lowest([wall])).toBe(0)
  })

  it('the same picture in one colour keeps every count of its three parts', () => {
    const parts = partsOf(madeTile(GLASS_BY_FILE, { fill: NIGHT, iconMode: 'mono' }))
    expect([sizes(parts.solid), sizes(parts.ink), sizes(parts.glass)]).toEqual(BY_FILE.inOneColour)
    expect(lowest(faces(parts.solid).filter(isWall))).toBe(0)
  })

  it('an outline tile from above is the faces that look up, in their colours and their order', () => {
    const parts = partsOf(outlined(SIGN_ON_BODY))
    const fromAbove = [parts.solid, parts.ink, parts.glass].map((part) => {
      const up = faces(part).filter((face) => face.up > 0.5)
      const colours = up.map((face) => face.colour.map((v) => v.toFixed(3)).join(' ')).filter((colour, k, all) => colour !== all[k - 1])
      return `${up.length}: ${colours.join(', ')}`
    })
    expect(fromAbove).toEqual(FROM_ABOVE)
  })

  it('an outline tile is as tall, as wide and as solid for the pointer as the same tile as made', () => {
    const [made, outline] = [madeTile(SIGN_ON_BODY, { fill: NIGHT }), outlined(SIGN_ON_BODY)]
    expect(partsOf(outline).height).toBe(partsOf(made).height)
    expect(nodeTopHeight(outline)).toBe(nodeTopHeight(made))
    expect(nodeOutlines(outline)).toEqual(nodeOutlines(made))
    const solid = (node: NodeItem) => Array.from(footprintSolid(nodeOutlines(node)[0], nodeTopHeight(node)).getAttribute('position').array)
    expect(solid(outline)).toEqual(solid(made))
  })

  it('two shapes of one picture, size, fill and mode share one object of parts, and an outline shares none with the tile as made or in one colour', () => {
    expect(partsOf(outlined(SIGN_ON_BODY))).toBe(partsOf(outlined(SIGN_ON_BODY)))
    expect(partsOf(outlined(SIGN_ON_BODY))).not.toBe(partsOf(madeTile(SIGN_ON_BODY, { fill: NIGHT })))
    expect(partsOf(outlined(SIGN_ON_BODY))).not.toBe(partsOf(madeTile(SIGN_ON_BODY, { fill: NIGHT, iconMode: 'mono' })))
  })

  it('the text of a picture as an outline is the text of the same elements copied one by one, and no element has a key of its own', () => {
    const painted = paintedArtwork(outlined(SIGN_ON_PLATE))
    if (!painted) throw new Error('no picture')
    expect(artElementsMarkup(painted)).toBe(artElementsMarkup({ ...painted, elements: painted.elements.map((element) => ({ ...element })) }))
    const read = new Set(artworkFromText(SIGN_ON_PLATE)?.elements.flatMap((element) => Object.keys(element)))
    for (const element of painted.elements) expect(Object.keys(element).filter((key) => !read.has(key))).toEqual([])
  })

  it.each([
    ['a sign on a plate', SIGN_ON_PLATE, {}],
    ['no body said: the first filled element is the surface', NO_BODY_SAID, {}],
    ['one filled element, all of it surface', SURFACE_ALONE, {}],
    ['a hole in the surface under the sign', SIGN_OVER_A_HOLE, {}],
    ['a hundred elements', A_HUNDRED_ELEMENTS, {}],
    ['a shape that is see-through itself', SIGN_ON_BODY, { opacity: 0.4 }],
  ])('an outline of %s is built and draws its line in the one ink', (_what, svg, style) => {
    const parts = partsOf(outlined(svg, style))
    expect([parts.solid, parts.ink, parts.glass].every(finite)).toBe(true)
    expect(faces(parts.ink).filter(inColour(NIGHT_INK)).length).toBeGreaterThan(0)
    expect(parts.glass).not.toBeNull()
    expect(parts.height).toBeGreaterThanOrEqual(GLASS_TOP)
  })
})
