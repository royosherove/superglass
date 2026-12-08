import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Color as LinearColor } from 'three'
import type { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { artworkFromText, parseArtwork } from '../art'
import type { Artwork } from '../art'
import { createNode } from '../model/defaults'
import type { Vec2 } from '../model/types'
import { nodeFootprint, pointInOutline } from './outline'
import {
  artworkGeometry,
  artworkParts,
  bodyOutlines,
  footprintSolid,
  nodeOutlines,
  nodeTopHeight,
  releaseArtworkParts,
  retainArtworkParts,
} from './shapes3d'

const ROBOT = readFileSync(fileURLToPath(new URL('../art/testing/robot.svg', import.meta.url)), 'utf8')
const SIZE = { width: 96, depth: 96, height: 24 }
/** The robot's relief steps: 16% of its base height per element. */
const STEP = 24 * 0.16

function art(svg: string): Artwork {
  const { artwork } = parseArtwork(svg)
  if (!artwork) throw new Error('not artwork')
  return artwork
}

function linear(hex: string): number[] {
  const c = new LinearColor(hex)
  return [c.r, c.g, c.b]
}

interface Face {
  points: number[][]
  normals: number[][]
  color: number[]
  /** The triangle's own normal, from its winding. */
  facing: number[]
}

function faces(geometry: BufferGeometry | null): Face[] {
  if (!geometry) return []
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const color = geometry.getAttribute('color')
  const index = geometry.getIndex()!
  const out: Face[] = []
  for (let k = 0; k < index.count; k += 3) {
    const ids = [index.getX(k), index.getX(k + 1), index.getX(k + 2)]
    const points = ids.map((i) => [position.getX(i), position.getY(i), position.getZ(i)])
    const [a, b, c] = points
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    out.push({
      points,
      normals: ids.map((i) => [normal.getX(i), normal.getY(i), normal.getZ(i)]),
      color: Array.from({ length: color.itemSize }, (_, n) => color.getComponent(ids[0], n)),
      facing: [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
    })
  }
  return out
}

function bounds(geometry: BufferGeometry) {
  const position = geometry.getAttribute('position')
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (let k = 0; k < position.count; k++) {
    const p = [position.getX(k), position.getY(k), position.getZ(k)]
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], p[axis])
      max[axis] = Math.max(max[axis], p[axis])
    }
  }
  return { min, max }
}

function inTriangle(face: Face, x: number, z: number): boolean {
  const [a, b, c] = face.points
  const side = (p: number[], q: number[]) => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0])
  const d1 = side(a, b)
  const d2 = side(b, c)
  const d3 = side(c, a)
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))
}

/** What is seen at (x, z) looking straight down: the colour and height of the highest face that faces up. */
function seenFromAbove(all: Face[], x: number, z: number): { color: number[]; y: number } | null {
  let best: { color: number[]; y: number } | null = null
  for (const face of all) {
    if (face.facing[1] <= 0 || !inTriangle(face, x, z)) continue
    const y = face.points[0][1]
    if (!best || y > best.y) best = { color: face.color.slice(0, 3), y }
  }
  return best
}

function expectColor(actual: number[] | undefined, hex: string): void {
  expect(actual).toBeDefined()
  const wanted = linear(hex)
  for (let n = 0; n < 3; n++) expect(actual![n]).toBeCloseTo(wanted[n], 4)
}

/** Artwork units (x right, y down, 0..96) to the shape's local frame. */
const at = (x: number, y: number): [number, number] => [x - 48, y - 48]

describe('artwork relief', () => {
  const robot = art(ROBOT)
  const parts = artworkParts(robot, SIZE, '#3d6dff')
  const all = [...faces(parts.solid), ...faces(parts.ink)]

  it('stands on its base, inside its footprint, as tall as its relief', () => {
    const box = bounds(parts.solid)
    expect(box.min[1]).toBe(0)
    expect(box.max[1]).toBeCloseTo(24 + 3 * STEP, 5)
    expect(parts.height).toBeCloseTo(24 + 3 * STEP, 5)
    // The body spans x 12..84 and y 30..84 of a 96 × 96 picture; the antenna's ball reaches up to y 5.
    expect(box.min[0]).toBeCloseTo(-36, 5)
    expect(box.max[0]).toBeCloseTo(36, 5)
    expect(box.min[2]).toBeCloseTo(5 - 48, 1)
    expect(box.max[2]).toBeCloseTo(36, 5)
  })

  it('is, from straight above, the picture: every element in its colour, later ones over earlier ones', () => {
    // body (the shape's own fill, not the artwork's green)
    expectColor(seenFromAbove(all, ...at(20, 60))?.color, '#3d6dff')
    expect(seenFromAbove(all, ...at(20, 60))?.y).toBeCloseTo(24, 5)
    // the antenna's stem and its ball, each a step taller
    expectColor(seenFromAbove(all, ...at(48, 24))?.color, '#12331f')
    expect(seenFromAbove(all, ...at(48, 24))?.y).toBeCloseTo(24 + STEP, 5)
    expectColor(seenFromAbove(all, ...at(48, 12))?.color, '#ffd23f')
    expect(seenFromAbove(all, ...at(48, 12))?.y).toBeCloseTo(24 + 2 * STEP, 5)
    // the face plate, between its eyes
    expectColor(seenFromAbove(all, ...at(48, 56))?.color, '#f5f7fb')
    expect(seenFromAbove(all, ...at(48, 56))?.y).toBeCloseTo(24 + 3 * STEP, 5)
    // outside everything
    expect(seenFromAbove(all, ...at(5, 90))).toBeNull()
    expect(seenFromAbove(all, ...at(30, 20))).toBeNull()
  })

  it('cuts the holes of an element out of its slab', () => {
    expect(parts.relief.layers[3].regions[0].holes).toHaveLength(2)
    // Through each eye of the face plate the body shows, a level further down.
    for (const eye of [at(37, 56), at(59, 56)]) {
      const seen = seenFromAbove(all, ...eye)
      expectColor(seen?.color, '#3d6dff')
      expect(seen?.y).toBeCloseTo(24, 5)
    }
    // The walls around each eye face into the hole.
    const plate = linear('#f5f7fb')
    const eyeWalls = faces(parts.solid).filter(
      (f) => Math.abs(f.facing[1]) < 1e-9 && f.color.every((v, n) => Math.abs(v - plate[n]) < 1e-4) && f.points.every((p) => Math.abs(p[0] + 11) <= 4.01 && Math.abs(p[2] - 8) <= 4.01),
    )
    expect(eyeWalls.length).toBe(8) // four sides, two triangles each
    for (const wall of eyeWalls) {
      const mid = [(wall.points[0][0] + wall.points[1][0] + wall.points[2][0]) / 3, (wall.points[0][2] + wall.points[1][2] + wall.points[2][2]) / 3]
      // toward the centre of the eye at (−11, 8)
      expect(wall.facing[0] * (-11 - mid[0]) + wall.facing[2] * (8 - mid[1])).toBeGreaterThan(0)
    }
  })

  it('winds every triangle the way its normals point', () => {
    for (const face of [...faces(parts.solid), ...faces(parts.ink)]) {
      for (const normal of face.normals) {
        expect(face.facing[0] * normal[0] + face.facing[1] * normal[1] + face.facing[2] * normal[2]).toBeGreaterThan(0)
      }
    }
    // Tops face up, undersides down, walls sideways: nothing in between.
    for (const face of faces(parts.solid)) {
      const length = Math.hypot(...face.facing)
      const up = face.facing[1] / length
      expect(Math.abs(up) > 0.999 || Math.abs(up) < 1e-6).toBe(true)
    }
  })

  it('starts the walls of a raised element where the element under it ends', () => {
    // The face plate lies wholly on the body: none of its walls reaches below the body's top.
    const plate = linear('#f5f7fb')
    const walls = faces(parts.solid).filter((f) => Math.abs(f.facing[1]) < 1e-9 && f.color.every((v, n) => Math.abs(v - plate[n]) < 1e-4))
    expect(walls.length).toBeGreaterThan(0)
    for (const wall of walls) for (const p of wall.points) expect(p[1]).toBeGreaterThanOrEqual(24 - 1e-6)
    // The antenna stands partly beside the body: its walls go down to the ground there.
    const stem = linear('#12331f')
    const stemWalls = faces(parts.solid).filter((f) => Math.abs(f.facing[1]) < 1e-9 && f.color.every((v, n) => Math.abs(v - stem[n]) < 1e-4))
    expect(Math.min(...stemWalls.flatMap((f) => f.points.map((p) => p[1])))).toBe(0)
  })

  it('draws outlines and marks as ink of the stroke width, lying on the slabs', () => {
    expect(parts.ink).not.toBeNull()
    const ink = faces(parts.ink)
    for (const face of ink) expectColor(face.color, '#12331f')
    // The body's outline is 2.5 wide and centred on its edge at x = 12: ink from 10.75 to 13.25, just above the body.
    const left = (x: number) => seenFromAbove(ink, ...at(x, 60))
    expect(left(10.5)).toBeNull()
    expect(left(11)?.y).toBeGreaterThan(24)
    expect(left(11)?.y).toBeLessThan(24.2)
    expect(left(13)).not.toBeNull()
    expect(left(13.5)).toBeNull()
    // The mouth: a line 3 wide from (38, 74) to (58, 74) with round caps, on the body.
    const mouth = (x: number, y: number) => seenFromAbove(ink, ...at(x, y))
    expect(mouth(48, 74)?.y).toBeGreaterThan(24)
    expect(mouth(48, 75.3)).not.toBeNull()
    expect(mouth(48, 75.8)).toBeNull()
    expect(mouth(36.8, 74)).not.toBeNull() // inside the round cap
    expect(mouth(36.2, 74)).toBeNull()
    expect(mouth(36.8, 75.3)).toBeNull() // the cap is round, not square
    // Seen from above, ink covers the slab it lies on.
    expectColor(seenFromAbove(all, ...at(12, 60))?.color, '#12331f')
  })

  it('keeps the artwork’s own colours when no fill is given, and scales with the shape', () => {
    const own = artworkParts(robot, SIZE)
    expectColor(seenFromAbove(faces(own.solid), ...at(20, 60))?.color, '#2fc55e')
    const wide = artworkParts(robot, { width: 192, depth: 192, height: 10 }, '#3d6dff')
    const box = bounds(wide.solid)
    expect(box.min[0]).toBeCloseTo(-72, 5)
    expect(box.max[0]).toBeCloseTo(72, 5)
    expect(box.max[2]).toBeCloseTo(72, 5)
    expect(wide.height).toBeLessThan(parts.height)
    // A picture is fitted into its shape, never stretched: twice as wide only leaves room at the sides.
    const roomy = bounds(artworkParts(robot, { width: 192, depth: 96, height: 10 }, '#3d6dff').solid)
    expect(roomy.max[0]).toBeCloseTo(36, 5)
    expect(roomy.max[2]).toBeCloseTo(36, 5)
  })

  it('shares geometry between shapes that look the same', () => {
    expect(artworkParts(robot, SIZE, '#3d6dff')).toBe(parts)
    expect(artworkParts(robot, { width: 96.02, depth: 96, height: 24 }, '#3D6DFF')).toBe(parts)
    expect(artworkParts(robot, SIZE, '#ff6b63')).not.toBe(parts)
    expect(artworkParts(robot, { ...SIZE, width: 120 }, '#3d6dff')).not.toBe(parts)
    // A different artwork object is a different picture, even with the same text.
    expect(artworkParts(art(ROBOT), SIZE, '#3d6dff')).not.toBe(parts)
    // Parts on show survive any number of other sizes.
    retainArtworkParts(parts)
    for (let n = 0; n < 40; n++) artworkParts(robot, { ...SIZE, width: 100 + n }, '#3d6dff')
    expect(artworkParts(robot, SIZE, '#3d6dff')).toBe(parts)
    expect(parts.solid.getAttribute('position').count).toBeGreaterThan(0)
    releaseArtworkParts(parts)
  })
})

describe('artwork with special cases', () => {
  it('puts see-through elements in a geometry of their own, with their opacity', () => {
    const glassy = art(
      '<svg viewBox="0 0 40 40"><rect x="4" y="4" width="32" height="32" fill="#2fc55e" data-role="body"/>' +
        '<rect x="10" y="10" width="20" height="20" fill="#ffffff" opacity="0.5" stroke="#000000" stroke-width="2"/></svg>',
    )
    const parts = artworkParts(glassy, { width: 40, depth: 40, height: 10 })
    expect(parts.glass).not.toBeNull()
    const color = parts.glass!.getAttribute('color')
    expect(color.itemSize).toBe(4)
    for (let k = 0; k < color.count; k++) expect(color.getW(k)).toBeCloseTo(0.5, 6)
    // Nothing see-through is left among the solid slabs or the opaque ink.
    expect(parts.ink).toBeNull()
    expect(bounds(parts.solid).max[1]).toBeCloseTo(10, 5)
  })

  it('gives the exporter everything in one geometry, see-through elements included as solid colour', () => {
    const svg =
      '<svg viewBox="0 0 40 40"><rect x="4" y="4" width="32" height="32" fill="#2fc55e" stroke="#000000" stroke-width="2" data-role="body"/>' +
      '<rect x="10" y="10" width="20" height="20" fill="#ffffff" opacity="0.5"/></svg>'
    const node = createNode({ layerId: 'layer', artSvg: svg })
    const parts = artworkParts(artworkFromText(svg)!, node.size, node.style.fill)
    const merged = artworkGeometry(node)!
    const count = (geometry: BufferGeometry | null) => geometry?.getAttribute('position').count ?? 0
    expect(count(parts.glass)).toBeGreaterThan(0)
    expect(count(merged)).toBe(count(parts.solid) + count(parts.glass) + count(parts.ink))
    expect(merged.getAttribute('color').itemSize).toBe(3)
    expect(merged.getIndex()!.count).toBe(parts.solid.getIndex()!.count + parts.glass!.getIndex()!.count + parts.ink!.getIndex()!.count)
    expectColor(seenFromAbove(faces(merged), 0, 0)?.color, '#ffffff')
  })

  it('steps elements that stand level, so the later one covers the earlier one', () => {
    const level = art(
      '<svg viewBox="0 0 40 40"><rect x="0" y="0" width="40" height="40" fill="#2fc55e" data-role="body" data-raise="0"/>' +
        '<rect x="5" y="5" width="20" height="20" fill="#ff0000" data-raise="1"/>' +
        '<rect x="15" y="15" width="20" height="20" fill="#0000ff" data-raise="1"/></svg>',
    )
    const parts = artworkParts(level, { width: 40, depth: 40, height: 10 })
    const all = faces(parts.solid)
    const overlap = seenFromAbove(all, 0, 0)
    expectColor(overlap?.color, '#0000ff')
    const red = seenFromAbove(all, -12, -12)
    expectColor(red?.color, '#ff0000')
    expect(overlap!.y).toBeGreaterThan(red!.y)
    expect(overlap!.y - red!.y).toBeLessThan(0.5)
  })

  it('leaves no two walls in the same place where a raised element shares an edge with the one under it', () => {
    const flush = art(
      '<svg viewBox="0 0 40 40"><rect x="0" y="0" width="40" height="40" fill="#2fc55e" data-role="body"/>' +
        '<rect x="0" y="10" width="40" height="8" fill="#ff0000"/></svg>',
    )
    const parts = artworkParts(flush, { width: 40, depth: 40, height: 10 })
    const red = linear('#ff0000')
    const stripeWalls = faces(parts.solid).filter((f) => Math.abs(f.facing[1]) < 1e-9 && f.color.every((v, n) => Math.abs(v - red[n]) < 1e-4))
    expect(stripeWalls.length).toBe(8)
    // The stripe's ends are flush with the body's sides: below the body's top there is only the body's wall.
    for (const wall of stripeWalls) for (const p of wall.points) expect(p[1]).toBeGreaterThanOrEqual(10 - 1e-6)
  })

  it('joins and caps strokes the way the artwork asks', () => {
    const corner = (join: string) =>
      art(`<svg viewBox="0 0 40 40"><rect x="10" y="10" width="20" height="20" fill="#2fc55e" stroke="#000000" stroke-width="4" stroke-linejoin="${join}"/></svg>`)
    // Just inside the outer corner of the stroke at (8, 8): there with a mitre, cut away by a round join.
    const tip = (join: string) => seenFromAbove(faces(artworkParts(corner(join), { width: 40, depth: 40, height: 10 }).ink), 8.3 - 20, 8.3 - 20)
    expect(tip('miter')).not.toBeNull()
    expect(tip('round')).toBeNull()
    expect(tip('bevel')).toBeNull()
    const line = (cap: string) =>
      art(`<svg viewBox="0 0 40 40"><rect x="0" y="0" width="40" height="40" fill="#2fc55e"/><line x1="10" y1="20" x2="30" y2="20" stroke="#000000" stroke-width="4" stroke-linecap="${cap}"/></svg>`)
    const beyond = (cap: string, x: number, y: number) =>
      seenFromAbove(faces(artworkParts(line(cap), { width: 40, depth: 40, height: 10 }).ink), x - 20, y - 20)
    expect(beyond('butt', 9.5, 20)).toBeNull()
    expect(beyond('round', 8.5, 20)).not.toBeNull()
    expect(beyond('round', 8.5, 21.8)).toBeNull()
    expect(beyond('square', 8.5, 21.8)).not.toBeNull()
  })
})

describe('artwork shapes as nodes', () => {
  const node = createNode({ layerId: 'layer', artSvg: ROBOT })

  it('is made from the node: its artwork, its size, its fill', () => {
    expect(node.kind).toBe('art')
    const merged = artworkGeometry(node)!
    const parts = artworkParts(artworkFromText(ROBOT)!, node.size, node.style.fill)
    expect(merged.getAttribute('position').count).toBe(parts.solid.getAttribute('position').count + (parts.ink?.getAttribute('position').count ?? 0))
    expect(merged.getAttribute('color').itemSize).toBe(3)
    expect(merged.getAttribute('normal').count).toBe(merged.getAttribute('position').count)
    expect(artworkGeometry(node)).toBe(merged)
    expect(nodeTopHeight(node)).toBeCloseTo(parts.height, 6)
    // A recoloured, resized copy is another geometry, of the new size.
    const big = artworkGeometry({ ...node, size: { width: 192, depth: 192, height: 24 }, style: { ...node.style, fill: '#ff6b63' } })!
    expect(big).not.toBe(merged)
    expect(bounds(big).max[0]).toBeGreaterThan(bounds(merged).max[0] * 1.9)
  })

  it('has nothing for shapes that are not artwork, or whose artwork is missing', () => {
    expect(artworkGeometry(createNode({ layerId: 'layer', kind: 'box' }))).toBeNull()
    const lost = { ...node, artSvg: undefined, art: 'no-such-theme/no-such-concept' }
    expect(artworkGeometry(lost)).toBeNull()
    expect(nodeTopHeight(lost)).toBe(node.size.height)
    expect(nodeOutlines(lost)).toEqual(bodyOutlines('art', node.size.width, node.size.depth))
  })

  it('takes its outline from the node, and stands a plain solid on it for the pointer', () => {
    const outline = nodeOutlines(node)
    expect(outline).toEqual([nodeFootprint(node)])
    const solid = footprintSolid(outline[0], nodeTopHeight(node))
    const box = bounds(solid)
    expect(box.min[1]).toBe(0)
    expect(box.max[1]).toBeCloseTo(nodeTopHeight(node), 5)
    // Closed and facing outward: every edge is shared by two triangles, and a ray from above hits its top.
    const edges = new Map<string, number>()
    const id = (p: number[]) => p.map((v) => Math.round(v * 1e3)).join(',')
    for (const face of faces(withColor(solid))) {
      const ids = face.points.map(id)
      for (let k = 0; k < 3; k++) {
        const forward = `${ids[k]}>${ids[(k + 1) % 3]}`
        const backward = `${ids[(k + 1) % 3]}>${ids[k]}`
        if (edges.has(backward)) edges.delete(backward)
        else edges.set(forward, 1)
      }
    }
    expect(edges.size).toBe(0)
    // The outline follows the picture: the air between the antenna and the body's corner is not part of it.
    const gap: Vec2 = { x: 30 - 48, z: 24 - 48 }
    expect(pointInOutline(outline[0], gap)).toBe(false)
    expect(seenFromAbove(faces(artworkParts(artworkFromText(ROBOT)!, node.size, node.style.fill).solid), gap.x, gap.z)).toBeNull()
    // Inside an eye the picture is a step lower (the body shows through the face plate), but the solid the
    // pointer hits is level with the top of the shape.
    const eye: Vec2 = { x: 37 - 48, z: 56 - 48 }
    expect(pointInOutline(outline[0], eye)).toBe(true)
    const picture = seenFromAbove(faces(artworkParts(artworkFromText(ROBOT)!, node.size, node.style.fill).solid), eye.x, eye.z)
    expect(picture?.y).toBeLessThan(nodeTopHeight(node))
    expect(seenFromAbove(faces(withColor(solid)), eye.x, eye.z)?.y).toBeCloseTo(nodeTopHeight(node), 5)
  })
})

/** The plain solid has no colours of its own; the helpers above read one. */
function withColor(geometry: BufferGeometry): BufferGeometry {
  if (!geometry.getAttribute('color')) geometry.setAttribute('color', geometry.getAttribute('normal').clone())
  return geometry
}
