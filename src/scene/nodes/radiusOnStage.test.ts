import { describe, expect, it } from 'vitest'
import { freehandOutline } from '../../freehand/outline'
import { strokesOf } from '../../freehand/pieces'
import { cornerRadius, footprintOutline, pointInOutline } from '../../geometry/outline'
import { bodyOutlines, flatTop, outlineHeight } from '../../geometry/shapes3d'
import { strokeRibbon } from '../../geometry/strokeRibbon'
import { createNode } from '../../model/defaults'
import type { NodeItem, Size3 } from '../../model/types'
import { outlineOf, outlineOnStage } from '../interaction/footprint'
import { LINE_LIFT, outlineByHand, withFill } from './freehandLine'
import { holdFacePiece } from './shapeFacePiece'
import { wireByHand } from './wireLine'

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
  it('is the outline with round corners for a box and a rounded box, and the outline of the kind for the rest', () => {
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
