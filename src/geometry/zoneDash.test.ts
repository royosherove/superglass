import type { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { READS } from '../look/palette'
import { contrast, inkFor, mix, parseHex } from '../model/colors'
import { BACKGROUNDS, KINDS, PALETTE } from '../model/defaults'
import type { Color, Size3, Vec2 } from '../model/types'
import { bodyOutlines, nodeParts } from './shapes3d'
import type { NodeParts } from './shapes3d'
import { ZONE_DASH_FRAME, ZONE_LINE_DASH, ZONE_WALL, zoneDashPaint, zoneDashTop, zoneLineDashes, zoneWalled } from './zoneWall'

/** A zone's outline in dashes: where the outline is cut (zoneWall.ts) and what the parts of the zone are then (shapes3d.ts). */

const SIZE: Size3 = { width: 400, depth: 300, height: 2 }
const SMALL: Size3 = { width: 160, depth: 120, height: 2 }
const share = (dash: 'dashed' | 'dotted') => ZONE_LINE_DASH[dash].ink / (ZONE_LINE_DASH[dash].ink + ZONE_LINE_DASH[dash].gap)
const outlineOf = (size: Size3): Vec2[] => bodyOutlines('zone', size.width, size.depth)[0]

const length = (a: Vec2, b: Vec2) => Math.hypot(b.x - a.x, b.z - a.z)
const around = (outline: readonly Vec2[]) => outline.reduce((sum, p, k) => sum + length(p, outline[(k + 1) % outline.length]), 0)

/** The dashes of a cut outline, each as its length: a run of sides that are no gap, joined round the outline's end. */
function dashesOf(outline: readonly Vec2[], gaps: readonly boolean[]): number[] {
  const start = gaps.indexOf(true)
  const runs: number[] = []
  let run = 0
  for (let step = 0; step < outline.length; step++) {
    const k = (start + step) % outline.length
    if (gaps[k]) {
      if (run > 0) runs.push(run)
      run = 0
    } else run += length(outline[k], outline[(k + 1) % outline.length])
  }
  if (run > 0) runs.push(run)
  return runs
}

/** The area of a part as seen from above. */
function areaFromAbove(geometry: BufferGeometry | null): number {
  if (!geometry?.index) return 0
  const at = geometry.getAttribute('position')
  let area = 0
  for (let k = 0; k < geometry.index.count; k += 3) {
    const [a, b, c] = [0, 1, 2].map((corner) => geometry.index!.getX(k + corner))
    area += Math.abs((at.getX(b) - at.getX(a)) * (at.getZ(c) - at.getZ(a)) - (at.getX(c) - at.getX(a)) * (at.getZ(b) - at.getZ(a))) / 2
  }
  return area
}

describe('where a zone’s outline is cut into dashes', () => {
  it.each(['dashed', 'dotted'] as const)('%s: whole dashes of one length round the outline, by the frame’s width', (dash) => {
    const outline = outlineOf(SMALL)
    const wide = ZONE_DASH_FRAME.thick
    const cut = zoneLineDashes(outline, wide, dash)
    const { ink, gap } = ZONE_LINE_DASH[dash]
    const dashes = dashesOf(cut.outline, cut.gaps)
    expect(dashes).toHaveLength(Math.round(around(outline) / ((ink + gap) * wide)))
    // The pattern is stretched to close: a dash is within a twentieth of what the numbers say.
    for (const one of dashes) expect(one / (ink * wide)).toBeCloseTo(1, 1)
    expect(Math.max(...dashes) - Math.min(...dashes)).toBeLessThan(0.01)
  })

  it('the cut outline is the zone’s own: as long, clockwise, with no point twice, and a dash lies over its first point', () => {
    const outline = outlineOf(SIZE)
    const cut = zoneLineDashes(outline, 2, 'dashed')
    expect(around(cut.outline)).toBeCloseTo(around(outline), 6)
    expect(cut.gaps).toHaveLength(cut.outline.length)
    for (let k = 0; k < cut.outline.length; k++) expect(length(cut.outline[k], cut.outline[(k + 1) % cut.outline.length])).toBeGreaterThan(1e-4)
    expect(cut.outline[0]).toEqual(outline[0])
    expect(cut.gaps[0]).toBe(false)
    expect(cut.gaps[cut.gaps.length - 1]).toBe(false)
  })

  it('a wider frame has longer dashes; a frame thinner than the kind’s line is measured as that line', () => {
    const outline = outlineOf(SMALL)
    const first = (width: number) => {
      const cut = zoneLineDashes(outline, width, 'dashed')
      return dashesOf(cut.outline, cut.gaps)[0]
    }
    expect(first(12) / first(4)).toBeCloseTo(3, 0)
    expect(first(0.5)).toBe(first(2))
    expect(first(2)).toBeLessThan(first(3))
  })

  it('no zone has more dashes than three for every four points of its outline: a large zone has longer ones', () => {
    const outline = outlineOf({ width: 60000, depth: 40000, height: 2 })
    const cut = zoneLineDashes(outline, 2, 'dotted')
    expect(dashesOf(cut.outline, cut.gaps)).toHaveLength(outline.length * ZONE_DASH_FRAME.aPoint)
  })

  it.each([
    { said: 'no length', outline: [{ x: 0, z: 0 }, { x: 0.0015, z: 0 }, { x: 0.0007, z: 0.0005 }] },
    { said: 'a length that is no finite number', outline: [{ x: -1e308, z: -1e308 }, { x: 1e308, z: -1e308 }, { x: 1e308, z: 1e308 }, { x: -1e308, z: 1e308 }] },
  ])('an outline with $said comes back whole, with no gap', ({ outline }) => {
    for (const dash of ['dashed', 'dotted'] as const) {
      const cut = zoneLineDashes(outline, 2, dash)
      expect(cut.outline).toEqual(outline)
      expect(cut.gaps).toEqual(outline.map(() => false))
    }
  })
})

describe('the parts of a dashed zone', () => {
  const solid = nodeParts('zone', SIZE, 2)

  it.each(['dashed', 'dotted'] as const)('%s: the frame is the dashes alone: no line, no wall between two dashes, and the floor as it is', (dash) => {
    const parts = nodeParts('zone', SIZE, 2, 1, dash)
    expect(parts.rim).toBeNull()
    // Seen from above the dashes cover their share of a band as wide as the frame: what a solid line that wide covers.
    const band = nodeParts('zone', SIZE, ZONE_DASH_FRAME.thick).rim
    expect(areaFromAbove(parts.trim) / areaFromAbove(band)).toBeCloseTo(share(dash), 1)
    expect(areaFromAbove(parts.fill)).toBeCloseTo(areaFromAbove(solid.fill), 3)
    expect(parts.fill.index?.count).toBe(solid.fill.index?.count)
  })

  it('the dashes are a kerb on the outline: from the ground to 4 over the floor, a quarter of the wall, and a selected zone is outlined at their top', () => {
    const box = nodeParts('zone', SIZE, 2, 1, 'dashed').trim?.boundingBox
    const wall = solid.trim?.boundingBox
    expect([box?.min.x, box?.max.x, box?.min.z, box?.max.z]).toEqual([wall?.min.x, wall?.max.x, wall?.min.z, wall?.max.z])
    expect([box?.min.y, box?.max.y]).toEqual([0, SIZE.height + 4])
    expect(zoneDashTop(SIZE)).toBe(SIZE.height + ZONE_WALL.height / 4)
    expect(nodeParts('zone', SIZE, 2, 2, 'dashed').trim?.boundingBox?.max.y).toBe(SIZE.height + 8)
    expect(zoneWalled(SIZE, 1, 'dashed').height).toBe(zoneDashTop(SIZE))
    expect(zoneWalled(SIZE, 0, 'dashed')).toEqual(SIZE)
  })

  it('a line wider than the frame widens the dashes, never past the wall; larger walls widen them too', () => {
    const covered = (line: number, walls = 1) => areaFromAbove(nodeParts('zone', SIZE, line, walls, 'dashed').trim)
    expect(covered(0)).toBe(covered(2))
    expect(covered(12) / covered(2)).toBeCloseTo(2, 0)
    expect(covered(100)).toBe(covered(16))
    expect(covered(2, 2) / covered(2)).toBeCloseTo(2, 0)
  })

  it.each([SIZE, { ...SIZE, height: 40 }])('with walls not shown the dashes are flat strips of the line, laid on the top of the slab with no line: %o', (size) => {
    const flat = nodeParts('zone', size, 2, 0)
    const parts = nodeParts('zone', size, 2, 0, 'dashed')
    expect(parts.trim).toBeNull()
    expect(areaFromAbove(parts.rim) / areaFromAbove(flat.rim)).toBeCloseTo(share('dashed'), 1)
    expect([parts.rim?.boundingBox?.min.y, parts.rim?.boundingBox?.max.y]).toEqual([size.height, size.height])
    expect(parts.fill.index?.count).toBe(nodeParts('zone', size, 0, 0).fill.index?.count)
  })

  it('a walled zone has its dashes whatever its line; with walls not shown a zone with no line has none; a zone that says no dash is the solid zone', () => {
    expect(nodeParts('zone', SIZE, 0, 1, 'dashed').trim).not.toBeNull()
    expect(nodeParts('zone', SIZE, 0, 0, 'dashed').rim).toBeNull()
    expect(nodeParts('zone', SIZE, 2, 1, undefined)).toBe(solid)
  })

  it.each([
    { size: { width: 1, depth: 1, height: 2 }, line: 2, walls: 1 },
    { size: { width: 30, depth: 500, height: 40 }, line: 100, walls: 3 },
    { size: { width: 90000, depth: 70000, height: 2 }, line: 0.1, walls: 0.5 },
    { size: { width: 640, depth: 440, height: 2 }, line: 2, walls: 0 },
  ])('$size with a line of $line and walls $walls: every number of its parts is a number and the dashes stay within the footprint', ({ size, line, walls }) => {
    for (const dash of ['dashed', 'dotted'] as const) {
      const parts = nodeParts('zone', size, line, walls, dash)
      for (const geometry of [parts.fill, parts.rim, parts.trim]) {
        const at = geometry?.getAttribute('position')
        if (!at) continue
        for (let k = 0; k < at.array.length; k++) expect(Number.isFinite(at.array[k])).toBe(true)
      }
      const dashes = walls > 0 ? parts.trim : parts.rim
      const box = dashes?.boundingBox
      expect(box).toBeTruthy()
      expect(box!.min.x).toBeGreaterThanOrEqual(-size.width / 2 - 1e-3)
      expect(box!.max.x).toBeLessThanOrEqual(size.width / 2 + 1e-3)
      expect(box!.min.z).toBeGreaterThanOrEqual(-size.depth / 2 - 1e-3)
      expect(box!.max.z).toBeLessThanOrEqual(size.depth / 2 + 1e-3)
      expect(areaFromAbove(dashes)).toBeGreaterThan(0)
    }
  })

  it('every other kind is built as it is with no dash', () => {
    for (const kind of ['box', 'roundedBox', 'ellipse', 'cylinder'] as const) {
      expect(nodeParts(kind, { width: 120, depth: 80, height: 28 }, 2, 1, 'dashed')).toBe(nodeParts(kind, { width: 120, depth: 80, height: 28 }, 2))
    }
  })
})

/** What a zone's parts weigh: their triangles, and the bytes of every number they hold. */
function weight(parts: NodeParts): { triangles: number; bytes: number } {
  let triangles = 0
  let bytes = 0
  for (const geometry of [parts.fill, parts.rim, parts.trim]) {
    if (!geometry?.index) continue
    triangles += geometry.index.count / 3
    bytes += (geometry.index.array as Uint16Array).byteLength
    for (const name of ['position', 'normal', 'uv']) bytes += (geometry.getAttribute(name).array as Float32Array).byteLength
  }
  return { triangles, bytes }
}

describe('what a dashed zone costs', () => {
  const sides = [1, 2, 30, 240, 440, 660, 3000, 20000, 100000]
  const sizes: Size3[] = sides.flatMap((width) => [width, 500, 100000].map((depth) => ({ width, depth, height: depth === 500 ? 40 : 2 })))

  it('a dashed zone and a dotted one have at most twice the triangles and the bytes of the same zone solid, at every size, line and walls', () => {
    for (const size of sizes) {
      for (const line of [0, 0.1, 2, 16, 100]) {
        for (const walls of [0, 0.5, 1, 2]) {
          const solid = weight(nodeParts('zone', size, line, walls))
          for (const dash of ['dashed', 'dotted'] as const) {
            const dashed = weight(nodeParts('zone', size, line, walls, dash))
            const said = `${size.width} by ${size.depth}, line ${line}, walls ${walls}, ${dash}`
            expect(dashed.triangles / solid.triangles, said).toBeLessThanOrEqual(2)
            expect(dashed.bytes / solid.bytes, said).toBeLessThanOrEqual(2)
          }
        }
      }
    }
  })

  it.each([
    { walls: 1, from: 640 },
    { walls: 1, from: 3000 },
    { walls: 0, from: 640 },
    { walls: 0, from: 3000 },
  ])('2,000 dashed zones of sizes that all differ, from $from wide with walls $walls, are within 1.5 times the same zones solid', ({ walls, from }) => {
    for (const dash of ['dashed', 'dotted'] as const) {
      const solid = { triangles: 0, bytes: 0 }
      const dashed = { triangles: 0, bytes: 0 }
      for (let k = 0; k < 2000; k++) {
        const size = { width: from + k / 10, depth: from * 0.7 + k / 10, height: 2 }
        for (const [sum, parts] of [
          [solid, nodeParts('zone', size, 2, walls)],
          [dashed, nodeParts('zone', size, 2, walls, dash)],
        ] as const) {
          const one = weight(parts)
          sum.triangles += one.triangles
          sum.bytes += one.bytes
        }
      }
      expect(dashed.triangles / solid.triangles).toBeLessThanOrEqual(1.5)
      expect(dashed.bytes / solid.bytes).toBeLessThanOrEqual(1.5)
    }
  })
})

describe('the paint of a walled zone’s dashes', () => {
  const TRUST_RED: Color = '#e5383b'
  const TRUST_WASH = 0.05
  const kindsWash = KINDS.zone.style.opacity!
  /** A trust boundary over its faint wash, a zone with no colour of its own, and a zone in each swatch. */
  const FRAMES: Array<[name: string, fill: Color, wash: number]> = [
    ['a trust boundary', TRUST_RED, TRUST_WASH],
    ['a zone with no colour of its own', KINDS.zone.style.fill!, kindsWash],
    ...PALETTE.map(({ name, color }): [string, Color, number] => [name, color, kindsWash]),
  ]
  /** The dashes as they are seen: their paint over the zone's own floor on the canvas. */
  const seen = (fill: Color, wash: number, canvas: Color): Color => {
    const { color, strength } = zoneDashPaint(fill, wash, canvas)
    return mix(mix(canvas, fill, wash), color, strength)
  }

  it.each(BACKGROUNDS.map(({ name, color }) => [name, color] as const))('on %s the dashes of every frame, as seen over its floor, read as a line against the canvas', (_name, canvas) => {
    expect(FRAMES.filter(([, fill, wash]) => contrast(seen(fill, wash, canvas), canvas) < READS.line).map(([name]) => name)).toEqual([])
  })

  it('is the zone’s own colour at the strength of a line where that reads: a trust boundary’s red on every canvas', () => {
    expect(BACKGROUNDS.map(({ color }) => zoneDashPaint(TRUST_RED, TRUST_WASH, color))).toEqual(BACKGROUNDS.map(() => ({ color: TRUST_RED, strength: ZONE_WALL.line })))
  })

  it('a colour that does not read on a canvas goes toward the ink of that canvas and keeps its hue', () => {
    const yellow = PALETTE.find((swatch) => swatch.id === 'yellow')!.color
    const [dark, light] = ['#0f2440', '#ffffff']
    expect(zoneDashPaint(yellow, kindsWash, dark).color).toBe(yellow)
    const { color } = zoneDashPaint(yellow, kindsWash, light)
    expect(contrast(color, light)).toBeGreaterThan(contrast(yellow, light))
    expect(color).not.toBe(inkFor(light))
    const { r, g, b } = parseHex(color)
    expect(Math.min(r, g)).toBeGreaterThan(b * 2)
  })
})
