import type { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { cutCorner } from '../model/radiusWord'
import type { CornerHanded } from '../model/radiusWord'
import { BRACKETS } from '../model/zoneWords'
import type { Size3, Vec2 } from '../model/types'
import { bodyOutlines, nodeParts } from './shapes3d'
import type { NodeParts } from './shapes3d'
import { ZONE_BRACKETS, ZONE_DASH_FRAME, zoneBrackets, zoneDashTop, zoneFrameDrawn, zoneWalled } from './zoneWall'
import type { DashedOutline } from './zoneWall'

/** The corner brackets of a zone: where its outline is cut (zoneWall.ts) and what the parts of the zone are then (shapes3d.ts). */

const length = (a: Vec2, b: Vec2) => Math.hypot(b.x - a.x, b.z - a.z)
const around = (outline: readonly Vec2[]) => outline.reduce((sum, p, k) => sum + length(p, outline[(k + 1) % outline.length]), 0)
/** Twice the area that an outline goes round, with the sign of the way it turns. */
const turned = (outline: readonly Vec2[]) => outline.reduce((sum, p, k) => sum + p.x * outline[(k + 1) % outline.length].z - outline[(k + 1) % outline.length].x * p.z, 0)

/** How far along a run of points its place nearest to `corner` is, on a side or at a point of it, and how far from the corner that place is. */
function nearestAlong(run: readonly Vec2[], corner: Vec2): { along: number; far: number } {
  let best = { along: 0, far: length(run[0], corner) }
  let travelled = 0
  run.slice(1).forEach((to, k) => {
    const from = run[k]
    const side = length(from, to)
    const share = Math.max(0, Math.min(1, ((corner.x - from.x) * (to.x - from.x) + (corner.z - from.z) * (to.z - from.z)) / side ** 2))
    const far = length({ x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share }, corner)
    if (far < best.far) best = { along: travelled + share * side, far }
    travelled += side
  })
  return best
}

interface Bracket {
  /** Its two arms, each from the middle of its corner (the place of the bracket nearest to a corner of the box) to a cut end, the longer first. */
  arms: [number, number]
  /** Its points in the order of the outline, from one cut end to the other. */
  points: Vec2[]
}

/** The brackets of a cut outline and the gaps between them, each gap as its length. */
function read(cut: DashedOutline): { brackets: Bracket[]; gaps: number[] } {
  const { outline, gaps } = cut
  const count = outline.length
  const xs = outline.map((p) => p.x)
  const zs = outline.map((p) => p.z)
  const boxCorners = [Math.min(...xs), Math.max(...xs)].flatMap((x) => [Math.min(...zs), Math.max(...zs)].map((z) => ({ x, z })))
  // The walk begins on the first side of a bracket after a gap.
  const first = gaps.findIndex((gap, k) => !gap && gaps[(k + count - 1) % count])
  const found: { brackets: Bracket[]; gaps: number[] } = { brackets: [], gaps: [] }
  if (first < 0) return found
  let run: Vec2[] = []
  let open = 0
  const close = () => {
    if (run.length === 0) return
    const middle = boxCorners.map((corner) => nearestAlong(run, corner)).reduce((best, place) => (place.far < best.far ? place : best)).along
    const whole = run.slice(1).reduce((sum, p, k) => sum + length(run[k], p), 0)
    const arms = [middle, whole - middle].sort((a, b) => b - a) as [number, number]
    found.brackets.push({ arms, points: run })
    run = []
  }
  for (let step = 0; step < count; step++) {
    const k = (first + step) % count
    const next = outline[(k + 1) % count]
    if (gaps[k]) {
      close()
      open += length(outline[k], next)
    } else {
      if (open > 0) found.gaps.push(open)
      open = 0
      if (run.length === 0) run.push(outline[k])
      run.push(next)
    }
  }
  close()
  if (open > 0) found.gaps.push(open)
  return found
}

const outlineOf = (width: number, depth: number, radius?: CornerHanded): Vec2[] => bodyOutlines('zone', width, depth, radius)[0]

/** The zones of the rows: the usual one, the least, a long thin one, round corners, a pill, a circle, a square corner, a very large one, cut corners. */
const ZONES: [what: string, width: number, depth: number, radius: CornerHanded | undefined][] = [
  ['a zone of 440 by 300 with the corner of its kind', 440, 300, undefined],
  ['the least zone, 120 by 80', 120, 80, undefined],
  ['a long thin zone, 1,660 by 260', 1660, 260, undefined],
  ['a radius of 60', 440, 300, 60],
  ['a pill', 440, 300, 150],
  ['a circle', 300, 300, 150],
  ['a square corner', 440, 300, 0.005],
  ['a zone of 5,000 by 3,000', 5000, 3000, undefined],
  ['corners cut by 60', 440, 300, cutCorner(60)],
]

describe('where the outline of a zone is cut into corner brackets', () => {
  it.each(ZONES)('%s: four runs and four gaps, every gap longer than nought', (_what, width, depth, radius) => {
    const { brackets, gaps } = read(zoneBrackets(outlineOf(width, depth, radius)))
    expect([brackets.length, gaps.length]).toEqual([4, 4])
    expect(Math.min(...gaps)).toBeGreaterThan(0)
    expect(Math.min(...brackets.map(({ arms }) => arms[1]))).toBeGreaterThan(0)
  })

  it.each([
    ['440 by 300: a quarter of the short side both ways', 440, 300, 75, 75],
    ['120 by 80: a quarter of the short side both ways', 120, 80, 20, 20],
    ['1,660 by 260: three arms of the short side along the long side', 1660, 260, 195, 65],
    ['900 by 300: an eighth of the long side along it', 900, 300, 112.5, 75],
    ['a square of 300: both alike', 300, 300, 75, 75],
  ])('the two arms of every bracket on %s', (_what, width, depth, long, short) => {
    const { brackets } = read(zoneBrackets(outlineOf(width, depth)))
    expect(brackets).toHaveLength(4)
    for (const { arms } of brackets) {
      expect(arms[0]).toBeCloseTo(long, 3)
      expect(arms[1]).toBeCloseTo(short, 3)
    }
  })

  it('the most of an arm along the long side is one named number: at 1 every arm is the arm of the short side', () => {
    const numbers = ZONE_BRACKETS as { longMost: number }
    const ruled = numbers.longMost
    expect([ZONE_BRACKETS.ofShortSide, ZONE_BRACKETS.ofOwnSide, ruled]).toEqual([0.25, 0.125, 3])
    numbers.longMost = 1
    try {
      for (const { arms } of read(zoneBrackets(outlineOf(1660, 260))).brackets) {
        expect(arms[0]).toBeCloseTo(65, 3)
        expect(arms[1]).toBeCloseTo(65, 3)
      }
    } finally {
      numbers.longMost = ruled
    }
  })

  it.each(ZONES)('%s: the cut outline is the own outline of the zone: as long, turning the same way, no point lost and none twice', (_what, width, depth, radius) => {
    const outline = outlineOf(width, depth, radius)
    const cut = zoneBrackets(outline)
    expect(cut.gaps).toHaveLength(cut.outline.length)
    expect(around(cut.outline)).toBeCloseTo(around(outline), 6)
    expect(Math.sign(turned(cut.outline))).toBe(Math.sign(turned(outline)))
    expect(turned(cut.outline)).toBeCloseTo(turned(outline), 3)
    const kept = outline.filter((p, k) => length(p, outline[(k + 1) % outline.length]) > 1e-3)
    for (const p of kept) expect(cut.outline).toContainEqual(p)
    cut.outline.forEach((p, k) => expect(length(p, cut.outline[(k + 1) % cut.outline.length])).toBeGreaterThan(0))
    expect(cut.outline.length).toBe(kept.length + 8)
  })

  it('on a pill an arm ends inside the arc, and two brackets never meet on a short round side', () => {
    const { brackets, gaps } = read(zoneBrackets(outlineOf(440, 300, 150)))
    for (const { arms } of brackets) expect(arms).toEqual([expect.closeTo(75, 3), expect.closeTo(75, 3)])
    expect(Math.min(...gaps)).toBeGreaterThan(75)
  })

  it.each([
    ['440 by 300 cut by 60: a quarter of the short side both ways', 440, 300, 60, 75, 75],
    ['1,660 by 260 cut by 40: three arms of the short side along the long side', 1660, 260, 40, 195, 65],
  ])('corners cut straight, %s: a bracket goes round its corner along the chord, each arm measured from the middle of the chord', (_what, width, depth, cut, long, short) => {
    const { brackets, gaps } = read(zoneBrackets(outlineOf(width, depth, cutCorner(cut))))
    expect([brackets.length, gaps.length]).toEqual([4, 4])
    const chord = cut * Math.SQRT2
    for (const { points } of brackets) {
      // The chord lies whole in its bracket, between what is left of each arm on the side before it and on the side after it.
      const pieces = points.slice(1).map((p, k) => length(points[k], p))
      expect(pieces).toHaveLength(3)
      expect(pieces[1]).toBeCloseTo(chord, 6)
      expect([pieces[0], pieces[2]].map((piece) => piece + chord / 2).sort((a, b) => b - a)).toEqual([expect.closeTo(long, 3), expect.closeTo(short, 3)])
    }
  })

  it('a square cut to a diamond: one straight run on each side, the four points of the diamond in the gaps', () => {
    const { brackets, gaps } = read(zoneBrackets(outlineOf(300, 300, cutCorner(150))))
    expect([brackets.length, gaps.length]).toEqual([4, 4])
    for (const { points } of brackets) expect([points.length, length(points[0], points[1])]).toEqual([2, expect.closeTo(150, 3)])
  })

  it.each([
    ['a size past every number', 1e308, 1e308],
    ['a size of nought below', -0, -0],
    ['a size that is no number', Number.NaN, 300],
  ])('an outline of %s comes back whole with no gap, and nothing is thrown', (_what, width, depth) => {
    const outline: Vec2[] = [
      { x: -width, z: -depth },
      { x: width, z: -depth },
      { x: width, z: depth },
      { x: -width, z: depth },
    ]
    const cut = zoneBrackets(outline)
    expect(cut.outline).toEqual(outline)
    expect(cut.gaps).toEqual([false, false, false, false])
    expect(zoneBrackets([])).toEqual({ outline: [], gaps: [] })
  })

  it(
    'seeded, 2,000 sizes and radii: always four brackets and four gaps',
    () => {
      // A small generator with a seed: the same 2,000 zones at every run.
      let seed = 20261225
      const next = () => {
        seed = (seed + 0x6d2b79f5) | 0
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
      let zones = 0
      for (let n = 0; n < 2000; n++) {
        const width = 120 + next() * 4880
        const depth = 80 + next() * 2920
        const pick = next()
        const radius = pick < 0.2 ? undefined : pick < 0.3 ? Math.min(width, depth) / 2 : next() * (Math.min(width, depth) / 2)
        const { brackets, gaps } = read(zoneBrackets(outlineOf(width, depth, radius)))
        expect([brackets.length, gaps.length], `${width} by ${depth}, radius ${radius}`).toEqual([4, 4])
        zones++
      }
      expect(zones).toBe(2000)
    },
    60_000,
  )
})

describe('which frame a zone draws, and how far in its floor is free', () => {
  const USUAL: Size3 = { width: 440, depth: 300, height: 2 }
  const SMALL: Size3 = { width: 60, depth: 40, height: 2 }

  it('a wall: 16, or a fifth of the short side', () => {
    expect(zoneFrameDrawn(USUAL, 2)).toEqual({ frame: 'wall', inset: 16 })
    expect(zoneFrameDrawn(SMALL, 2)).toEqual({ frame: 'wall', inset: 8 })
    expect(zoneFrameDrawn(USUAL, 2, 2)).toEqual({ frame: 'wall', inset: 32 })
  })

  it.each(['dashed', 'dotted', BRACKETS] as const)('%s: a kerb of 6, wider with a wider line, never past the wall', (frame) => {
    expect(zoneFrameDrawn(USUAL, 2, 1, frame)).toEqual({ frame, inset: ZONE_DASH_FRAME.thick })
    expect(zoneFrameDrawn(USUAL, 9, 1, frame)).toEqual({ frame, inset: 9 })
    expect(zoneFrameDrawn(USUAL, 100, 1, frame)).toEqual({ frame, inset: 16 })
    expect(zoneFrameDrawn(SMALL, 2, 1, frame)).toEqual({ frame, inset: 6 })
    expect(zoneFrameDrawn({ width: 20, depth: 20, height: 2 }, 2, 1, frame)).toEqual({ frame, inset: 4 })
  })

  it('with walls not shown: the line, as wide as it is, whole, dashed or in brackets; and no frame where the line is 0', () => {
    expect(zoneFrameDrawn(USUAL, 2, 0)).toEqual({ frame: 'line', inset: 2 })
    for (const frame of ['dashed', 'dotted', BRACKETS] as const) {
      expect(zoneFrameDrawn(USUAL, 3, 0, frame)).toEqual({ frame, inset: 3 })
      expect(zoneFrameDrawn(USUAL, 0, 0, frame)).toEqual({ frame: 'none', inset: 0 })
    }
    expect(zoneFrameDrawn(USUAL, 0, 0)).toEqual({ frame: 'none', inset: 0 })
    expect(zoneFrameDrawn(USUAL, Number.NaN, 0)).toEqual({ frame: 'none', inset: 0 })
  })
})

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

const triangles = (parts: NodeParts) => [parts.fill, parts.rim, parts.trim].reduce((sum, geometry) => sum + (geometry?.index ? geometry.index.count / 3 : 0), 0)

describe('the parts of a zone with corner brackets', () => {
  const SIZE: Size3 = { width: 440, depth: 300, height: 2 }
  const solid = nodeParts('zone', SIZE, 2)
  const brackets = nodeParts('zone', SIZE, 2, 1, BRACKETS)

  it('its floor as it is, no line, and four solids where the wall would be: from the ground to 4 over the floor', () => {
    expect(brackets.rim).toBeNull()
    expect(areaFromAbove(brackets.fill)).toBeCloseTo(areaFromAbove(solid.fill), 3)
    expect(brackets.fill.index?.count).toBe(solid.fill.index?.count)
    const [box, wall] = [brackets.trim?.boundingBox, solid.trim?.boundingBox]
    expect([box?.min.x, box?.max.x, box?.min.z, box?.max.z]).toEqual([wall?.min.x, wall?.max.x, wall?.min.z, wall?.max.z])
    expect([box?.min.y, box?.max.y]).toEqual([0, SIZE.height + ZONE_DASH_FRAME.over])
    // Seen from above the four cover their eight arms of a band as wide as the kerb, a little less where they go round a corner.
    const band = areaFromAbove(nodeParts('zone', SIZE, ZONE_DASH_FRAME.thick).rim)
    const share = (8 * 75) / around(bodyOutlines('zone', SIZE.width, SIZE.depth)[0])
    expect(areaFromAbove(brackets.trim) / band).toBeCloseTo(share, 1)
  })

  it('a selected zone with brackets is outlined at the top of the kerb, and at its own top with walls not shown', () => {
    expect(zoneWalled(SIZE, 1, BRACKETS).height).toBe(zoneDashTop(SIZE))
    expect(zoneWalled(SIZE, 2, BRACKETS).height).toBe(SIZE.height + 8)
    expect(zoneWalled(SIZE, 0, BRACKETS)).toEqual(SIZE)
  })

  it('with walls not shown: four flat strips of the line on the top of the slab; with a line of 0 no frame at all', () => {
    const flat = nodeParts('zone', SIZE, 2, 0)
    const parts = nodeParts('zone', SIZE, 2, 0, BRACKETS)
    expect(parts.trim).toBeNull()
    expect([parts.rim?.boundingBox?.min.y, parts.rim?.boundingBox?.max.y]).toEqual([SIZE.height, SIZE.height])
    expect(areaFromAbove(parts.rim)).toBeLessThan(areaFromAbove(flat.rim) / 2)
    expect(areaFromAbove(parts.rim)).toBeGreaterThan(0)
    expect(parts.fill.index?.count).toBe(nodeParts('zone', SIZE, 0, 0).fill.index?.count)
    expect(nodeParts('zone', SIZE, 0, 0, BRACKETS).rim).toBeNull()
    expect(nodeParts('zone', SIZE, 0, 0, BRACKETS).trim).toBeNull()
    expect(nodeParts('zone', SIZE, 0, 1, BRACKETS).trim).not.toBeNull()
  })

  it('weighs under the bound of the dashes: at most one and a half times the triangles of the same zone solid, at every size, line, walls and radius', () => {
    const sides = [1, 30, 120, 440, 1660, 20000]
    for (const width of sides) {
      for (const depth of [80, 300, 3000]) {
        for (const line of [0, 0.1, 2, 16, 100]) {
          for (const walls of [0, 0.5, 1, 2]) {
            for (const radius of [undefined, 0.005, 60, 1e9]) {
              const size = { width, depth, height: depth === 300 ? 40 : 2 }
              const said = `${width} by ${depth}, line ${line}, walls ${walls}, radius ${radius}`
              expect(triangles(nodeParts('zone', size, line, walls, BRACKETS, undefined, radius)) / triangles(nodeParts('zone', size, line, walls, undefined, undefined, radius)), said).toBeLessThanOrEqual(1.5)
            }
          }
        }
      }
    }
  })

  it('with no brackets the parts of a solid, a dashed and a dotted zone are the same objects at every asking, and a zone with brackets has parts of its own', () => {
    const walled = nodeParts('zone', SIZE, 2)
    const cornered = nodeParts('zone', SIZE, 2, 1, BRACKETS)
    expect(nodeParts('zone', SIZE, 2, 1, undefined)).toBe(walled)
    expect(nodeParts('zone', SIZE, 2, 1, BRACKETS)).toBe(cornered)
    expect(cornered).not.toBe(walled)
    for (const dash of ['dashed', 'dotted'] as const) {
      const dashed = nodeParts('zone', SIZE, 2, 1, dash)
      expect(nodeParts('zone', SIZE, 2, 1, dash)).toBe(dashed)
      expect(dashed).not.toBe(cornered)
      expect(dashed).not.toBe(walled)
    }
  })

  it('every other kind is built as it is, whatever frame it is handed', () => {
    for (const kind of ['box', 'roundedBox', 'ellipse', 'cylinder'] as const) {
      expect(nodeParts(kind, { width: 120, depth: 80, height: 28 }, 2, 1, BRACKETS)).toBe(nodeParts(kind, { width: 120, depth: 80, height: 28 }, 2))
    }
  })
})
