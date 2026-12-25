import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { footprintOutline, pointInOutline } from '../../geometry/outline'
import { bodyOutlines, flatTop } from '../../geometry/shapes3d'
import { createNode } from '../../model/defaults'
import { CUT_CORNER, cutCorner } from '../../model/radiusWord'
import type { NodeItem, ShapeKind, Size3, Vec2 } from '../../model/types'
import { sourcesOf } from '../../testing/imports'
import { outlineOf } from '../interaction/footprint'
import { outlineByHand, withFill } from './freehandLine'
import { ribbonGeometry } from './ribbon'
import { holdFacePiece } from './shapeFacePiece'
import { wireByHand } from './wireLine'
import { zoneBorderBand } from './zoneBorderBand'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const SIZE: Size3 = { width: 200, depth: 100, height: 24 }
const CUT = 30
const YARD: Size3 = { width: 600, depth: 400, height: 2 }
const WIDE_CUT = 60

/** A shape 200 by 100, or of another size, whose style says these corners. */
function pallet(kind: ShapeKind, radius?: number, corner?: string, size: Pick<Size3, 'width' | 'depth'> = SIZE): NodeItem {
  const shape = createNode({ layerId: 'deck', kind, x: 400, z: 120, size: { width: size.width, depth: size.depth } })
  return { ...shape, style: { ...shape.style, ...(radius === undefined ? {} : { radius }), ...(corner === undefined ? {} : { corner }) } }
}

/** How far past the line of the chord of its nearest corner a place lies; under nought inside it. */
function pastChord(x: number, z: number, size: Pick<Size3, 'width' | 'depth'>, cut: number): number {
  return (Math.abs(x) + Math.abs(z) - (size.width / 2 + size.depth / 2 - cut)) * Math.SQRT1_2
}

/** How far past the chord the farthest point of a flat list (x, y, z each) lies. */
function farthestPastChord(points: ArrayLike<number>, size: Pick<Size3, 'width' | 'depth'>, cut: number): number {
  let most = -Infinity
  for (let at = 0; at < points.length; at += 3) most = Math.max(most, pastChord(points[at], points[at + 2], size, cut))
  return most
}

/** A place as far in from both sides of the south-east corner of a size. */
const fromCorner = (size: Pick<Size3, 'width' | 'depth'>, inward: number): Vec2 => ({ x: size.width / 2 - inward, z: size.depth / 2 - inward })

describe('what the pointer reads of a shape whose style says cut', () => {
  it('is the outline of eight points for a box, a rounded box and a zone, and the outline of the kind for the rest', () => {
    for (const kind of ['box', 'roundedBox', 'zone'] satisfies ShapeKind[]) expect(outlineOf(pallet(kind, CUT, CUT_CORNER))).toEqual(footprintOutline('box', SIZE.width, SIZE.depth, cutCorner(CUT)))
    expect(outlineOf(pallet('box', CUT, CUT_CORNER))).toHaveLength(8)
    expect(outlineOf(pallet('ellipse', CUT, CUT_CORNER))).toEqual(footprintOutline('ellipse', SIZE.width, SIZE.depth))
    expect(outlineOf(pallet('note', CUT, CUT_CORNER))).toEqual(footprintOutline('note', SIZE.width, SIZE.depth))
  })

  it('keeps the outline of a cut box apart from the round one of that radius, apart from another cut, and shares one between two of one cut', () => {
    const cut = outlineOf(pallet('box', CUT, CUT_CORNER))
    const round = outlineOf(pallet('box', CUT))
    expect(new Set([cut, round, outlineOf(pallet('box', CUT + 5, CUT_CORNER)), outlineOf(pallet('box'))]).size).toBe(4)
    expect(outlineOf(pallet('box', CUT, CUT_CORNER))).toBe(cut)
    expect(outlineOf(pallet('box', CUT))).toBe(round)
    expect(outlineOf(pallet('box', undefined, CUT_CORNER))).toBe(outlineOf(pallet('box')))
    expect(outlineOf(pallet('zone', undefined, CUT_CORNER))).not.toBe(outlineOf(pallet('zone')))
  })

  it('a press 8 in from both sides of a corner lands on a box that says none and misses one that says a cut of 60', () => {
    const place = fromCorner(YARD, 8)
    expect(pointInOutline(outlineOf(pallet('box', undefined, undefined, YARD)), place)).toBe(true)
    expect(pointInOutline(outlineOf(pallet('box', WIDE_CUT, CUT_CORNER, YARD)), place)).toBe(false)
    expect(pointInOutline(outlineOf(pallet('box', WIDE_CUT, CUT_CORNER, YARD)), fromCorner(YARD, 32))).toBe(true)
  })

  it('a press between the chord and the arc lands on the round box and misses the cut one', () => {
    const between = fromCorner(YARD, WIDE_CUT / 2 - 6)
    expect(pointInOutline(outlineOf(pallet('box', WIDE_CUT, undefined, YARD)), between)).toBe(true)
    expect(pointInOutline(outlineOf(pallet('box', WIDE_CUT, CUT_CORNER, YARD)), between)).toBe(false)
  })
})

describe('the border of a zone whose style says cut, under a press', () => {
  /** Whether a press from above at a place lands on the band of the border of the yard. */
  const takesPress = (place: Vec2, corner?: Parameters<typeof zoneBorderBand>[2]): boolean => {
    const { outer, floor } = zoneBorderBand(YARD, 1, corner)
    return pointInOutline(outer, place) && !pointInOutline(floor, place)
  }

  it('a press 8 in from both sides of a corner lands on a zone that says none and misses one that says a cut of 60', () => {
    expect(takesPress(fromCorner(YARD, 8))).toBe(true)
    expect(takesPress(fromCorner(YARD, 8), cutCorner(WIDE_CUT))).toBe(false)
  })

  it('a press on the wall where the diagonal meets the chord lands on it, and one in the middle of the floor does not', () => {
    expect(takesPress(fromCorner(YARD, WIDE_CUT / 2 + 2), cutCorner(WIDE_CUT))).toBe(true)
    expect(takesPress({ x: 0, z: 0 }, cutCorner(WIDE_CUT))).toBe(false)
    expect(zoneBorderBand(YARD, 1, cutCorner(WIDE_CUT)).outline).toEqual(bodyOutlines('zone', YARD.width, YARD.depth, cutCorner(WIDE_CUT))[0])
  })
})

describe('the lines of a box whose style says cut', () => {
  const cut = cutCorner(CUT)

  it('the glow, the halo and the ring are ribbons on the cut outline: no point of one that reaches 6 out lies farther past the chord', () => {
    const ribbon = ribbonGeometry(bodyOutlines('box', SIZE.width, SIZE.depth, cut), 1, 1, -6, [1, 0])
    const past = farthestPastChord(ribbon.getAttribute('position').array, SIZE, CUT)
    expect(past).toBeGreaterThan(5)
    expect(past).toBeLessThanOrEqual(6 + 1e-3)
    const round = ribbonGeometry(bodyOutlines('box', SIZE.width, SIZE.depth, CUT), 1, 1, -6, [1, 0])
    expect(farthestPastChord(round.getAttribute('position').array, SIZE, CUT)).toBeGreaterThan(CUT * 0.29 + 5)
  })

  it('the pen draws along the chord and stays clear of where the arc was', () => {
    const line = outlineByHand('n-pallet', 'box', SIZE, 2, 1, undefined, cut)
    const round = outlineByHand('n-pallet', 'box', SIZE, 2, 1, undefined, CUT)
    expect(line).not.toBeNull()
    expect(farthestPastChord(line!.positions, SIZE, CUT)).toBeLessThan(CUT * 0.15)
    expect(farthestPastChord(round!.positions, SIZE, CUT)).toBeGreaterThan(CUT * 0.2)
    expect(farthestPastChord(withFill(line!, 'n-pallet', 'box', SIZE, 2, undefined, cut).positions, SIZE, CUT)).toBeLessThan(CUT * 0.15)
  })

  it('the wire has a foot and uprights where the wire of the round box has none', () => {
    const wire = wireByHand('n-pallet', 'box', SIZE, 1, cut)
    const round = wireByHand('n-pallet', 'box', SIZE, 1, CUT)
    expect(wire).not.toBeNull()
    expect(wire!.flanks).toBeNull()
    expect(wire!.pieces.length).toBeGreaterThan(0)
    expect(farthestPastChord(wire!.pieces, SIZE, CUT)).toBeLessThan(CUT * 0.15)
    expect(round === null || round.pieces.length !== wire!.pieces.length).toBe(true)
  })
})

describe('the piece of a picture on the top of a box whose style says cut', () => {
  it('is cut to the chord, shared by shapes of one cut, and apart from the round piece of that radius and from another cut', () => {
    const cut = holdFacePiece('box', SIZE, 40, 1, cutCorner(CUT))!
    const again = holdFacePiece('box', SIZE, 40, 1, { size: CUT, cut: true })!
    const round = holdFacePiece('box', SIZE, 40, 1, CUT)!
    const other = holdFacePiece('box', SIZE, 40, 1, cutCorner(CUT + 5))!
    const square = holdFacePiece('box', SIZE, 40, 1)!
    const none = holdFacePiece('box', SIZE, 40, 1, cutCorner(undefined))!
    expect(again.piece).toBe(cut.piece)
    expect(new Set([cut.piece, round.piece, other.piece, square.piece]).size).toBe(4)
    expect(none.piece).toBe(square.piece)
    const at = cut.piece.geometry.getAttribute('position')
    expect(at.count).toBe(flatTop('box', SIZE, cutCorner(CUT))?.ring.length)
    expect(at.count).toBe(8)
    for (let i = 0; i < at.count; i++) expect(pastChord(at.getX(i), at.getZ(i), SIZE, CUT)).toBeLessThan(0)
    for (const held of [cut, again, round, other, square, none]) held.giveBack()
  })
})

describe('the word for the corners of a shape, in the sources of the stage and of the geometry', () => {
  it('is read by no file there: none reads the corner of a style and none names the one word', () => {
    const reads = /\bstyle\??\.corner\b|\bCUT_CORNER\b/
    const found = [...sourcesOf('src/geometry'), ...sourcesOf('src/scene')].filter((file) => reads.test(readFileSync(resolve(ROOT, file), 'utf8')))
    expect(found).toEqual([])
  })

  it('is asked by the shape on the stage in one place, and every piece is handed that one answer', () => {
    const source = readFileSync(fileURLToPath(new URL('./NodeMesh.tsx', import.meta.url)), 'utf8')
    expect(source.match(/\bcornerHanded\(/g)).toHaveLength(1)
    expect(source).toMatch(/const radius = cornerHanded\(kind, size, style\)/)
    expect(source).not.toMatch(/\b(radiusDrawn|cornerDrawn)\(/)
  })
})
