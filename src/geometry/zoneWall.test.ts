import { BufferGeometry, Float32BufferAttribute } from 'three'
import { describe, expect, it } from 'vitest'
import { KINDS } from '../model/defaults'
import type { Size3, Vec2 } from '../model/types'
import { pointInOutline } from './outline'
import { bodyOutlines, nodeGeometry, nodeParts, offsetOutline, outlineHeight } from './shapes3d'
import { bandSolid, floorSeenThroughWall, isWalled, ZONE_WALL, zoneWalled, zoneWallOrders, zoneWallProfile, zoneWallStrength, zoneWallThick, zoneWallTop } from './zoneWall'

/**
 * A zone is a low walled enclosure (the owner's fifty-fifth message): the wall's numbers, and the ONE ring that
 * `nodeParts('zone', …)` sweeps round the zone's own outline: its floor is `fill`, the wall `trim`, the line on
 * the top's outer edge `rim`.
 */

const USUAL = KINDS.zone.size
const SIZES: Size3[] = [USUAL, { width: 120, depth: 80, height: 2 }, { width: 1660, depth: 260, height: 2 }, { width: 40, depth: 40, height: 2 }]
const TALL: Size3 = { width: 300, depth: 200, height: 20 }
const said = (size: Size3) => `${size.width} x ${size.depth} x ${size.height}`

interface Point {
  x: number
  y: number
  z: number
}

function points(geometry: BufferGeometry | null): Point[] {
  const positions = geometry?.getAttribute('position')
  if (!positions) return []
  return Array.from({ length: positions.count }, (_, k) => ({ x: positions.getX(k), y: positions.getY(k), z: positions.getZ(k) }))
}

function normals(geometry: BufferGeometry | null): Point[] {
  const attribute = geometry?.getAttribute('normal')
  if (!attribute) return []
  return Array.from({ length: attribute.count }, (_, k) => ({ x: attribute.getX(k), y: attribute.getY(k), z: attribute.getZ(k) }))
}

function triangles(geometry: BufferGeometry | null): Array<[Point, Point, Point]> {
  const all = points(geometry)
  const index = geometry?.getIndex()
  if (!index) return []
  return Array.from({ length: index.count / 3 }, (_, k) => [all[index.getX(k * 3)], all[index.getX(k * 3 + 1)], all[index.getX(k * 3 + 2)]])
}

function triangleCount(geometry: BufferGeometry | null): number {
  return (geometry?.getIndex()?.count ?? 0) / 3
}

/** How far a point of the plan is from an outline's line. */
function fromOutline(outline: readonly Vec2[], p: { x: number; z: number }): number {
  let least = Infinity
  outline.forEach((a, k) => {
    const b = outline[(k + 1) % outline.length]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    least = Math.min(least, Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz))
  })
  return least
}

const outlineOf = (size: Size3) => bodyOutlines('zone', size.width, size.depth)[0]

/** The edges of a surface that only one triangle has, the parts taken together: where the surface is open. */
function openEdges(geometries: Array<BufferGeometry | null>): Array<[Point, Point]> {
  const key = (p: Point) => `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`
  const seen = new Map<string, { count: number; ends: [Point, Point] }>()
  for (const geometry of geometries) {
    for (const [a, b, c] of triangles(geometry)) {
      for (const ends of [[a, b], [b, c], [c, a]] as Array<[Point, Point]>) {
        const name = [key(ends[0]), key(ends[1])].sort().join(' ')
        const edge = seen.get(name)
        if (edge) edge.count++
        else seen.set(name, { count: 1, ends })
      }
    }
  }
  return [...seen.values()].filter((edge) => edge.count === 1).map((edge) => edge.ends)
}

describe('the wall’s numbers', () => {
  it('the top stands 16 over the foot of every stored zone, and 8 over the floor of one a person made taller', () => {
    expect(zoneWallTop(USUAL)).toBe(16)
    expect(zoneWallTop({ ...USUAL, height: 4 })).toBe(16)
    expect(zoneWallTop(TALL)).toBe(TALL.height + 8)
  })

  it('a wall of another size is that many usual walls high and wide: half is the wall as it was first drawn, 8 by 8', () => {
    expect([zoneWallTop(USUAL, 0.5), zoneWallThick(USUAL, 0.5)]).toEqual([8, 8])
    expect([zoneWallTop(USUAL, 1.5), zoneWallThick(USUAL, 1.5)]).toEqual([24, 24])
    expect(zoneWallTop(TALL, 0.5)).toBe(TALL.height + 4)
    expect(zoneWallThick({ width: 400, depth: 30, height: 2 }, 1.5)).toBe(6)
  })

  it('with no walls a zone is no walled shape: its top is its own', () => {
    expect([isWalled('zone', 1), isWalled('zone', 0.25), isWalled('zone', 0), isWalled('box', 1)]).toEqual([true, true, false, false])
    expect(zoneWallTop(TALL, 0)).toBe(TALL.height)
    expect(zoneWalled(USUAL, 0)).toEqual(USUAL)
  })

  it('the wall is 16 wide, and never over a fifth of the zone’s shorter side', () => {
    expect(zoneWallThick(USUAL)).toBe(16)
    expect(zoneWallThick({ width: 120, depth: 80, height: 2 })).toBe(16)
    expect(zoneWallThick({ width: 400, depth: 30, height: 2 })).toBe(6)
  })

  it('a zone as tall as its wall keeps its footprint', () => {
    expect(zoneWalled(USUAL)).toEqual({ ...USUAL, height: 16 })
  })

  it('the cross-section goes up the outer face, across the top and down to the floor; the line is the top’s outer part', () => {
    expect(zoneWallProfile(USUAL, 2)).toEqual([
      { part: 'trim', from: [0, 0], to: [0, 16] },
      { part: 'rim', from: [0, 16], to: [2, 16] },
      { part: 'trim', from: [2, 16], to: [16, 16] },
      { part: 'trim', from: [16, 16], to: [16, 2] },
    ])
  })

  it('with a line of 0 the whole top is the wall’s; a line wider than the wall is the whole top', () => {
    expect(zoneWallProfile(USUAL, 0).map((stretch) => stretch.part)).toEqual(['trim', 'trim', 'trim'])
    expect(zoneWallProfile(USUAL, 20).map((stretch) => stretch.part)).toEqual(['trim', 'rim', 'trim'])
    expect(zoneWallProfile(USUAL, 20)[1].to).toEqual([16, 16])
  })

  it('the wall is as strong as `face` for the kind’s wash, stronger by as much as the wash is, and stays under 1', () => {
    expect(zoneWallStrength(0.16)).toBeCloseTo(ZONE_WALL.face, 9)
    expect(zoneWallStrength(0.05)).toBeCloseTo(ZONE_WALL.face, 9)
    expect(zoneWallStrength(0.5)).toBeCloseTo(0.72, 9)
    expect(zoneWallStrength(1)).toBe(ZONE_WALL.faceMost)
    expect(ZONE_WALL.faceMost).toBeLessThan(1)
    expect(ZONE_WALL.line).toBeLessThan(1)
  })

  it('floor and wall are drawn before the line, both before everything at order 0, a zone in a zone a step later', () => {
    expect(zoneWallOrders(0)).toEqual({ wall: -1, line: -0.5 })
    expect(zoneWallOrders(1).wall).toBeCloseTo(-0.99, 9)
    expect(zoneWallOrders(1).line).toBeCloseTo(-0.49, 9)
    // Nothing of the scene under the wait signs' ground (-2), and no wall after any line for as many ranks as a drawing has.
    expect(zoneWallOrders(0).wall).toBeGreaterThan(-2)
    expect(zoneWallOrders(40).wall).toBeLessThan(zoneWallOrders(0).line)
    expect(zoneWallOrders(40).line).toBeLessThan(0)
  })

  it.each([49, 50, 100, 1000])('stacked %i deep, a wall is still drawn before the outermost zone’s line and a line before the connectors', (rank) => {
    expect(zoneWallOrders(rank).wall).toBeLessThan(zoneWallOrders(0).line)
    expect(zoneWallOrders(rank).line).toBeLessThan(0)
    expect(zoneWallOrders(rank).wall).toBeGreaterThanOrEqual(zoneWallOrders(48).wall)
  })
})

describe('the solid a press on a zone’s wall hits', () => {
  const size = KINDS.zone.size
  const outline = outlineOf(size)
  const solid = () => {
    const { positions, indices } = bandSolid(offsetOutline(outline, -5), offsetOutline(outline, 12), 8)
    return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3)).setIndex(indices)
  }

  it('reaches from the outer outline to the inner, from the ground to its top', () => {
    const all = points(solid())
    expect(Math.max(...all.map((p) => p.x))).toBeCloseTo(size.width / 2 + 5, 6)
    expect(Math.max(...all.map((p) => p.z))).toBeCloseTo(size.depth / 2 + 5, 6)
    expect([Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y))]).toEqual([0, 8])
    // No point of it stands further within the zone than the inner outline (positions are kept as 32-bit numbers).
    for (const p of all.filter((point) => pointInOutline(outline, point))) expect(fromOutline(outline, p)).toBeLessThanOrEqual(12 + 1e-3)
  })

  it('has two faces and a top and no floor: it is open at the ground alone', () => {
    const open = openEdges([solid()])
    expect(open.length).toBeGreaterThan(0)
    for (const [a, b] of open) expect([a.y, b.y]).toEqual([0, 0])
  })
})

describe('where a press on a wall is the floor’s', () => {
  const size = KINDS.zone.size
  const outline = outlineOf(size)
  const floor = offsetOutline(outline, ZONE_WALL.thick)
  const south = size.depth / 2
  const at = (inside: number): Vec2 => ({ x: 0, z: south - inside })

  it('a ray that comes in over the zone and comes down on the floor within the wall is the floor’s: the floor is seen through the near wall’s top', () => {
    expect(floorSeenThroughWall(outline, floor, at(6), at(ZONE_WALL.thick + 1))).toBe(true)
  })

  it('a ray that comes in outside the zone’s outline came through the wall’s outer face: the wall’s, wherever it comes down', () => {
    expect(floorSeenThroughWall(outline, floor, at(-1), at(ZONE_WALL.thick + 20))).toBe(false)
  })

  it('a ray that comes down under the wall or outside the zone is the wall’s: from straight above, and on the far wall', () => {
    expect(floorSeenThroughWall(outline, floor, at(6), at(6))).toBe(false)
    expect(floorSeenThroughWall(outline, floor, at(ZONE_WALL.thick - 1), at(ZONE_WALL.thick - 1))).toBe(false)
    expect(floorSeenThroughWall(outline, floor, at(6), at(-10))).toBe(false)
  })
})

describe('the ring of a zone', () => {
  it.each([...SIZES, TALL])('%o: the ring’s box is the footprint by the wall’s height', (size) => {
    const { rim, trim } = nodeParts('zone', size, 2)
    const all = [...points(rim), ...points(trim)]
    const least = (axis: 'x' | 'y' | 'z') => Math.min(...all.map((p) => p[axis]))
    const most = (axis: 'x' | 'y' | 'z') => Math.max(...all.map((p) => p[axis]))
    expect(least('x')).toBeCloseTo(-size.width / 2, 3)
    expect(most('x')).toBeCloseTo(size.width / 2, 3)
    expect(least('z')).toBeCloseTo(-size.depth / 2, 3)
    expect(most('z')).toBeCloseTo(size.depth / 2, 3)
    expect(least('y')).toBe(0)
    expect(most('y')).toBe(zoneWallTop(size))
    // Nothing of it stands outside the zone's own outline.
    const outline = outlineOf(size)
    for (const p of all) expect(pointInOutline(outline, p) || fromOutline(outline, p) < 1e-3, said(size)).toBe(true)
  })

  it.each([...SIZES, TALL])('%o: the floor is the slab it was, with no line on it', (size) => {
    const { fill } = nodeParts('zone', size, 2)
    const all = points(fill)
    expect(Math.max(...all.map((p) => p.y))).toBe(size.height)
    expect(Math.min(...all.map((p) => p.y))).toBe(0)
    expect(openEdges([fill])).toEqual([])
    // The placement ghost and the solid a zone is ranked by are the floor alone.
    expect(nodeGeometry('zone', size)).toBe(nodeParts('zone', size, 0).fill)
    expect(triangleCount(nodeGeometry('zone', size))).toBe(triangleCount(fill))
  })

  it.each([...SIZES, TALL])('%o: the inner face stands `thick` inside the outline everywhere, corners too', (size) => {
    const { trim } = nodeParts('zone', size, 2)
    const outline = outlineOf(size)
    const thick = zoneWallThick(size)
    const foot = points(trim).filter((p) => p.y === size.height)
    expect(foot.length).toBeGreaterThanOrEqual(4)
    for (const p of foot) expect(fromOutline(outline, p), said(size)).toBeCloseTo(thick, 2)
    // And the top reaches exactly as far in.
    const top = points(trim).filter((p) => p.y === zoneWallTop(size))
    expect(Math.max(...top.map((p) => fromOutline(outline, p)))).toBeCloseTo(thick, 2)
  })

  it.each([...SIZES, TALL])('%o: no triangle of the wall lies over the floor inside the inner face', (size) => {
    const { rim, trim } = nodeParts('zone', size, 2)
    const outline = outlineOf(size)
    const thick = zoneWallThick(size)
    for (const [a, b, c] of [...triangles(rim), ...triangles(trim)]) {
      const middle = { x: (a.x + b.x + c.x) / 3, z: (a.z + b.z + c.z) / 3 }
      expect(fromOutline(outline, middle), said(size)).toBeLessThanOrEqual(thick + 1e-3)
    }
  })

  it.each([...SIZES, TALL])('%o: the wall is open only at its two feet: on the outline at the ground and at the inner face on the floor', (size) => {
    const { rim, trim } = nodeParts('zone', size, 2)
    const outline = outlineOf(size)
    const thick = zoneWallThick(size)
    const open = openEdges([rim, trim])
    expect(open.length).toBeGreaterThan(0)
    for (const ends of open) {
      for (const p of ends) {
        const outerFoot = p.y === 0 && fromOutline(outline, p) < 1e-3
        const innerFoot = p.y === size.height && Math.abs(fromOutline(outline, p) - thick) < 1e-2
        expect(outerFoot || innerFoot, `${said(size)}: an open edge at ${p.x}, ${p.y}, ${p.z}`).toBe(true)
      }
    }
  })

  it('the wall’s normals are its own: a face’s lies level and points away from the wall, the top’s points up; the line’s point up', () => {
    const { rim, trim } = nodeParts('zone', USUAL, 2)
    const outline = outlineOf(USUAL)
    const at = points(trim)
    let level = 0
    let up = 0
    normals(trim).forEach((n, k) => {
      expect(Math.hypot(n.x, n.y, n.z)).toBeCloseTo(1, 4)
      if (Math.abs(n.y) < 1e-6) {
        level++
        const p = at[k]
        const stepped = { x: p.x + n.x * 0.5, z: p.z + n.z * 0.5 }
        // The outer face looks out of the zone, the inner face into it.
        if (fromOutline(outline, p) < 1e-3) expect(pointInOutline(outline, stepped)).toBe(false)
        else expect(fromOutline(outline, stepped)).toBeGreaterThan(fromOutline(outline, p))
      } else {
        up++
        expect(n.y).toBeCloseTo(1, 6)
        expect(at[k].y).toBe(zoneWallTop(USUAL))
      }
    })
    expect(level).toBeGreaterThan(0)
    expect(up).toBeGreaterThan(0)
    for (const n of normals(rim)) expect([n.x, n.y, n.z]).toEqual([0, 1, 0])
  })

  it.each([
    [0, 0],
    [2, 2],
    [3.5, 3.5],
    [12, 12],
    [20, 16],
  ])('with a line of %d the line on the top is %d wide and the wall as thick as ever', (line, wide) => {
    const { rim, trim } = nodeParts('zone', USUAL, line)
    const outline = outlineOf(USUAL)
    if (wide === 0) expect(rim).toBeNull()
    else {
      const band = points(rim)
      expect(band.every((p) => p.y === zoneWallTop(USUAL))).toBe(true)
      expect(Math.max(...band.map((p) => fromOutline(outline, p)))).toBeCloseTo(wide, 2)
    }
    const foot = points(trim).filter((p) => p.y === USUAL.height)
    for (const p of foot) expect(fromOutline(outline, p)).toBeCloseTo(ZONE_WALL.thick, 2)
  })

  it('is 320 triangles in the line and the wall of a usual zone, 156 in its floor', () => {
    const { fill, rim, trim } = nodeParts('zone', USUAL, 2)
    expect({ fill: triangleCount(fill), rim: triangleCount(rim), trim: triangleCount(trim) }).toEqual({ fill: 156, rim: 80, trim: 240 })
    // With no line, or a line as wide as the wall, a stretch of the top less.
    expect(triangleCount(nodeParts('zone', USUAL, 0).trim)).toBe(240)
    expect(triangleCount(nodeParts('zone', USUAL, 16).trim) + triangleCount(nodeParts('zone', USUAL, 16).rim)).toBe(240)
  })

  it('the same arguments give the same objects', () => {
    expect(nodeParts('zone', USUAL, 2)).toBe(nodeParts('zone', USUAL, 2))
    expect(nodeParts('zone', USUAL, 2)).not.toBe(nodeParts('zone', USUAL, 3.5))
  })

  it('walls of another size are another ring, as high as that size; who hands no size gets the usual', () => {
    expect(nodeParts('zone', USUAL, 2, 1)).toBe(nodeParts('zone', USUAL, 2))
    const half = nodeParts('zone', USUAL, 2, 0.5)
    expect(half).not.toBe(nodeParts('zone', USUAL, 2))
    expect(Math.max(...points(half.trim).map((p) => p.y))).toBe(8)
    expect(Math.max(...points(nodeParts('zone', USUAL, 2).trim).map((p) => p.y))).toBe(16)
  })

  it('with no walls a zone is the frame it was: the slab with its line on it and no wall; a box is the same box whatever the walls', () => {
    const frame = nodeParts('zone', USUAL, 2, 0)
    expect(frame.trim).toBeNull()
    expect(Math.max(...points(frame.rim).map((p) => p.y))).toBe(USUAL.height)
    expect(nodeParts('box', USUAL, 2, 0.5)).toBe(nodeParts('box', USUAL, 2))
  })

  it('the stored height is not the wall’s: a zone’s own outline stays at its floor', () => {
    expect(outlineHeight('zone', USUAL)).toBe(USUAL.height)
    expect(outlineHeight('zone', zoneWalled(USUAL))).toBe(zoneWallTop(USUAL))
  })
})
