import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { freehandOutline } from '../../freehand/outline'
import { strokesOf } from '../../freehand/pieces'
import { cornerRadius, footprintOutline, pointInOutline } from '../../geometry/outline'
import { bodyOutlines, flatTop, outlineHeight } from '../../geometry/shapes3d'
import { strokeRibbon } from '../../geometry/strokeRibbon'
import { createNode } from '../../model/defaults'
import type { NodeItem, Size3, Vec2 } from '../../model/types'
import { outlineOf, outlineOnStage } from '../interaction/footprint'
import { ZONE_GRIP_OUTSIDE } from './constants'
import { LINE_LIFT, outlineByHand, withFill, zoneDashesByHand } from './freehandLine'
import { holdFacePiece } from './shapeFacePiece'
import { wireByHand } from './wireLine'
import { zoneBorderBand } from './zoneBorderBand'

const SIZE: Size3 = { width: 200, depth: 100, height: 24 }
const RADIUS = 30

function crate(kind: NodeItem['kind'], radius?: number, rotation = 0): NodeItem {
  const shape = createNode({ layerId: 'deck', kind, x: 400, z: 120, rotation, size: { width: SIZE.width, depth: SIZE.depth } })
  return radius === undefined ? shape : { ...shape, style: { ...shape.style, radius } }
}

/** How near the points of a flat list (x, y, z each) come to a place on the stage. */
function nearest(points: ArrayLike<number>, x: number, z: number): number {
  let least = Infinity
  for (let at = 0; at < points.length; at += 3) least = Math.min(least, Math.hypot(points[at] - x, points[at + 2] - z))
  return least
}

describe('what the pointer reads of a shape whose style says a radius', () => {
  it('is the outline with round corners for a box, a rounded box and a zone, and the outline of the kind for the rest', () => {
    expect(outlineOf(crate('zone', RADIUS))).toEqual(footprintOutline('box', SIZE.width, SIZE.depth, RADIUS))
    expect(outlineOf(crate('zone'))).toEqual(footprintOutline('zone', SIZE.width, SIZE.depth))
    expect(outlineOf(crate('box', RADIUS))).toEqual(footprintOutline('box', SIZE.width, SIZE.depth, RADIUS))
    expect(outlineOf(crate('roundedBox', RADIUS))).toEqual(footprintOutline('box', SIZE.width, SIZE.depth, RADIUS))
    expect(outlineOf(crate('ellipse', RADIUS))).toEqual(footprintOutline('ellipse', SIZE.width, SIZE.depth))
  })

  it('keeps the outlines of two boxes of one size apart where one says a radius, and shares one between boxes that say the same', () => {
    const round = outlineOf(crate('box', RADIUS))
    const square = outlineOf(crate('box'))
    expect(square).toHaveLength(4)
    expect(round.length).toBeGreaterThan(4)
    expect(outlineOf(crate('box', RADIUS))).toBe(round)
    expect(outlineOf(crate('box'))).toBe(square)
    expect(outlineOf(crate('box', RADIUS + 5))).not.toBe(round)
  })

  it('a turned box turns its corners: the line round it on the stage stays clear of the corner of its turned box', () => {
    const turned = crate('box', RADIUS, 90)
    const line = outlineOnStage(turned, 0)
    const xs = Array.from({ length: line.length / 3 }, (_, at) => line[at * 3])
    const zs = Array.from({ length: line.length / 3 }, (_, at) => line[at * 3 + 2])
    // A quarter turn: the box is as wide on the stage as it is deep, and as deep as it is wide.
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(SIZE.depth, 6)
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(SIZE.width, 6)
    const clear = RADIUS * (Math.SQRT2 - 1)
    for (const [east, south] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      expect(nearest(line, turned.position.x + (east * SIZE.depth) / 2, turned.position.z + (south * SIZE.width) / 2)).toBeGreaterThan(clear * 0.9)
    }
    expect(nearest(outlineOnStage(crate('box', undefined, 90), 0), turned.position.x + SIZE.depth / 2, turned.position.z + SIZE.width / 2)).toBeCloseTo(0, 6)
  })
})

describe('the line and the wire by hand of a box whose style says a radius', () => {
  it('are drawn by the pen round the outline with the round corners', () => {
    const rings = bodyOutlines('box', SIZE.width, SIZE.depth, RADIUS)
    expect(outlineByHand('n-one', 'box', SIZE, 2, 2, undefined, RADIUS)).toEqual(strokeRibbon(strokesOf(freehandOutline('n-one', rings, 2)), 2, outlineHeight('box', SIZE) + LINE_LIFT))
    expect(outlineByHand('n-one', 'box', SIZE, 2, 2, undefined, RADIUS)).not.toEqual(outlineByHand('n-one', 'box', SIZE, 2, 2))
    // The wire of a box that says the radius which a rounded box reckons is the wire of that rounded box.
    expect(wireByHand('n-one', 'box', SIZE, 2, cornerRadius('roundedBox', SIZE.width, SIZE.depth))).toEqual(wireByHand('n-one', 'roundedBox', SIZE, 2))
    expect(wireByHand('n-one', 'box', SIZE, 2, RADIUS)).not.toBeNull()
    expect(wireByHand('n-one', 'box', SIZE, 2, RADIUS)).not.toEqual(wireByHand('n-one', 'box', SIZE, 2))
  })

  it('the pen line stays clear of the square corner by most of what the arc leaves, where the line of a plain box reaches it', () => {
    const round = outlineByHand('n-one', 'box', SIZE, 2, 1, undefined, RADIUS)!
    const square = outlineByHand('n-one', 'box', SIZE, 2, 1)!
    const clear = RADIUS * (Math.SQRT2 - 1)
    expect(nearest(round.positions, SIZE.width / 2, SIZE.depth / 2)).toBeGreaterThan(clear * 0.6)
    expect(nearest(square.positions, SIZE.width / 2, SIZE.depth / 2)).toBeLessThan(clear * 0.4)
  })

  it('the lines of its fill end inside the round corner', () => {
    const outline = outlineByHand('n-one', 'box', SIZE, 2, 1, undefined, RADIUS)!
    const filled = withFill(outline, 'n-one', 'box', SIZE, 2, undefined, RADIUS)
    const lines = filled.positions.subarray(outline.positions.length)
    expect(lines.length).toBeGreaterThan(0)
    expect(nearest(lines, SIZE.width / 2, SIZE.depth / 2)).toBeGreaterThan(RADIUS * (Math.SQRT2 - 1) * 0.6)
  })
})

describe('a zone whose style says a radius, under the pen and under a press', () => {
  const YARD: Size3 = { width: 600, depth: 400, height: 2 }
  const ROUND = 60
  /** A place as far in from both sides of the south-east corner of the yard. */
  const fromCorner = (inward: number): Vec2 => ({ x: YARD.width / 2 - inward, z: YARD.depth / 2 - inward })
  /** Whether a press from above at a place lands on the band of the border of the yard. */
  const takesPress = (place: Vec2, radius?: number): boolean => {
    const { outer, floor } = zoneBorderBand(YARD, 1, radius)
    return pointInOutline(outer, place) && !pointInOutline(floor, place)
  }

  it('the pen draws its line and its dashes round the corner that it says', () => {
    const clear = ROUND * (Math.SQRT2 - 1)
    const dashes = zoneDashesByHand(YARD, 2, 1, 'dashed')
    for (const line of [outlineByHand('n-yard', 'zone', YARD, 2, 1, undefined, ROUND), outlineByHand('n-yard', 'zone', YARD, dashes.wide, 1, dashes, ROUND)]) {
      expect(line).not.toBeNull()
      expect(nearest(line!.positions, YARD.width / 2, YARD.depth / 2)).toBeGreaterThan(clear * 0.6)
    }
    expect(nearest(outlineByHand('n-yard', 'zone', YARD, dashes.wide, 1, dashes)!.positions, YARD.width / 2, YARD.depth / 2)).toBeLessThan(clear * 0.6)
  })

  it('every line that the stage asks of the pen is asked with the radius of the shape', () => {
    const source = readFileSync(fileURLToPath(new URL('./NodeMesh.tsx', import.meta.url)), 'utf8')
    const asked = source.split('\n').filter((line) => /\boutlineByHand\(/.test(line))
    expect(asked.length).toBeGreaterThanOrEqual(2)
    for (const line of asked) expect(line).toMatch(/, radius\)/)
  })

  it('a press 8 in from both sides of a corner lands on a zone that says no radius and misses one that says 60', () => {
    expect(takesPress(fromCorner(8))).toBe(true)
    expect(takesPress(fromCorner(8), ROUND)).toBe(false)
    // The place lies farther outside the arc than the grip reaches.
    expect(Math.hypot(ROUND - 8, ROUND - 8) - ROUND).toBeGreaterThan(ZONE_GRIP_OUTSIDE)
  })

  it('a press on the wall where the diagonal meets it lands on both, and one in the middle of the floor on neither', () => {
    const onTheArc = fromCorner(ROUND - (ROUND - 8) * Math.SQRT1_2)
    expect(takesPress(onTheArc, ROUND)).toBe(true)
    expect(takesPress(fromCorner(8 * Math.SQRT1_2 + 14 * (1 - Math.SQRT1_2)))).toBe(true)
    for (const radius of [undefined, ROUND]) expect(takesPress({ x: 0, z: 0 }, radius)).toBe(false)
  })

  it('the band of a zone that says no radius is the band of today, and a radius past half the short side is half the short side', () => {
    expect(zoneBorderBand(YARD, 1)).toEqual(zoneBorderBand(YARD, 1, undefined))
    expect(zoneBorderBand(YARD, 1).outline).toEqual(bodyOutlines('zone', YARD.width, YARD.depth)[0])
    expect(zoneBorderBand(YARD, 1, 50_000)).toEqual(zoneBorderBand(YARD, 1, YARD.depth / 2))
  })
})

describe('the piece of a picture on the top of a box whose style says a radius', () => {
  it('is cut to the round corner, shared by shapes of one radius and apart from the piece of a plain box', () => {
    const round = holdFacePiece('box', SIZE, 40, 1, RADIUS)!
    const again = holdFacePiece('box', SIZE, 40, 1, RADIUS)!
    const square = holdFacePiece('box', SIZE, 40, 1)!
    expect(again.piece).toBe(round.piece)
    expect(square.piece).not.toBe(round.piece)
    const outline = footprintOutline('box', SIZE.width, SIZE.depth, RADIUS)
    const at = round.piece.geometry.getAttribute('position')
    expect(at.count).toBe(flatTop('box', SIZE, RADIUS)?.ring.length)
    for (let i = 0; i < at.count; i++) expect(pointInOutline(outline, { x: at.getX(i), z: at.getZ(i) })).toBe(true)
    expect(square.piece.geometry.getAttribute('position').count).toBe(4)
    for (const held of [round, again, square]) held.giveBack()
  })
})
