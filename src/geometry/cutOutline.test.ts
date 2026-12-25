import { describe, expect, it } from 'vitest'
import { createNode, KINDS } from '../model/defaults'
import { shapeAsOf } from '../model/phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureTurned } from '../model/phasesFixture'
import { CUT_CORNER, cutCorner } from '../model/radiusWord'
import { LATER_WORDS } from '../model/testing/cornerWords'
import type { NodeItem, ShapeKind, Vec2 } from '../model/types'
import { cornerKeyWord, cornerRadius, cutDrawn, footprintOutline, nodeFootprint, outlineExit, standingOutline } from './outline'
import { bodyOutlines, nodeOutlines, outlineHeight, outlineLoops } from './shapes3d'
import { wireEdges } from './wireEdges'

const ALL_KINDS = Object.keys(KINDS) as ShapeKind[]
/** The kinds whose corners follow the word. */
const TAKE: ShapeKind[] = ['box', 'roundedBox', 'zone']
const WIDE = 200
const DEEP = 100
const CUT = 28

/** A shape of a kind, 200 by 100, whose style says these corners. */
function slab(kind: ShapeKind, radius?: number, corner?: string, size = { width: WIDE, depth: DEEP }): NodeItem {
  const shape = createNode({ id: `slab-${kind}`, kind, layerId: 'deck', size })
  return { ...shape, style: { ...shape.style, ...(radius === undefined ? {} : { radius }), ...(corner === undefined ? {} : { corner }) } }
}

/** The first and the last point of each of the four arcs of a rounded outline of seven points a corner. */
function endsOfArcs(round: readonly Vec2[]): Vec2[] {
  expect(round).toHaveLength(28)
  return [0, 1, 2, 3].flatMap((corner) => [round[corner * 7], round[corner * 7 + 6]])
}

/** How far past the line of the chord of its nearest corner a point lies; under nought inside it. */
function pastChord(p: Vec2, width: number, depth: number, cut: number): number {
  return (Math.abs(p.x) + Math.abs(p.z) - (width / 2 + depth / 2 - cut)) * Math.SQRT1_2
}

describe('with nothing or a number handed in', () => {
  it.each(ALL_KINDS)('a %s has the outline, the line and the key of before', (kind) => {
    for (const radius of [undefined, 30]) {
      expect(cutDrawn(kind, WIDE, DEEP, radius)).toBeUndefined()
      expect(cornerKeyWord(kind, WIDE, DEEP, radius)).toBe(radius === undefined ? '' : '30')
      expect(footprintOutline(kind, WIDE, DEEP, { size: radius, cut: false })).toEqual(footprintOutline(kind, WIDE, DEEP, radius))
      expect(bodyOutlines(kind, WIDE, DEEP, { size: radius, cut: false })).toEqual(bodyOutlines(kind, WIDE, DEEP, radius))
    }
  })

  it('a round corner still has seven points and a square box four', () => {
    expect(footprintOutline('box', WIDE, DEEP, CUT)).toHaveLength(28)
    expect(footprintOutline('box', WIDE, DEEP)).toHaveLength(4)
  })
})

describe('a box 200 by 100 that says cut and a radius of 28', () => {
  const cut = cutCorner(CUT)
  const footprint = footprintOutline('box', WIDE, DEEP, cut)

  it('has eight points: the first and the last point of each arc of the round box of that radius, in their order', () => {
    expect(footprint).toHaveLength(8)
    expect(footprint).toEqual(endsOfArcs(footprintOutline('box', WIDE, DEEP, CUT)))
    expect(cutDrawn('box', WIDE, DEEP, cut)).toBe(CUT)
  })

  it('its footprint, the outline of its body, its line round the top and the outline of the shape agree point for point', () => {
    expect(bodyOutlines('box', WIDE, DEEP, cut)).toEqual([footprint])
    expect(nodeFootprint(slab('box', CUT, CUT_CORNER))).toEqual(footprint)
    expect(nodeOutlines(slab('box', CUT, CUT_CORNER))).toEqual([footprint])
    const [loop] = outlineLoops('box', { width: WIDE, depth: DEEP, height: 24 }, cut)
    expect(loop).toHaveLength(9)
    expect(loop.slice(0, 8).map((p) => ({ x: p.x, z: p.z }))).toEqual(footprint)
  })

  it('every corner is a straight chord: no point lies past it, and the round box reaches past it by 0.29 of the radius', () => {
    expect(Math.max(...footprint.map((p) => pastChord(p, WIDE, DEEP, CUT)))).toBeCloseTo(0, 9)
    expect(Math.max(...footprintOutline('box', WIDE, DEEP, CUT).map((p) => pastChord(p, WIDE, DEEP, CUT)))).toBeCloseTo(CUT * (1 - Math.SQRT1_2), 6)
  })

  it('the wire stands on eight uprights, where the round box has none', () => {
    const high = outlineHeight('box', { width: WIDE, depth: DEEP, height: 24 })
    expect(wireEdges('box', bodyOutlines('box', WIDE, DEEP, cut), high).uprights).toHaveLength(8)
    expect(wireEdges('box', bodyOutlines('box', WIDE, DEEP, CUT), high).uprights).toHaveLength(0)
  })
})

describe('the size of a cut', () => {
  it.each([
    ['roundedBox', 16],
    ['zone', 14],
  ] satisfies [ShapeKind, number][])('a %s that says cut and no radius is cut by the corner of its kind', (kind, own) => {
    const shape = slab(kind, undefined, CUT_CORNER)
    expect(cornerRadius(kind, WIDE, DEEP)).toBe(own)
    expect(nodeFootprint(shape)).toEqual(endsOfArcs(footprintOutline(kind, WIDE, DEEP)))
    expect(cutDrawn(kind, WIDE, DEEP, cutCorner(undefined))).toBe(own)
    expect(cornerKeyWord(kind, WIDE, DEEP, cutCorner(undefined))).toBe(`cut ${own}`)
  })

  it('a plain box that says cut and no radius has nothing to cut: the square box, by the key of no radius', () => {
    expect(nodeFootprint(slab('box', undefined, CUT_CORNER))).toEqual(footprintOutline('box', WIDE, DEEP))
    expect(cutDrawn('box', WIDE, DEEP, cutCorner(undefined))).toBeUndefined()
    expect(cornerKeyWord('box', WIDE, DEEP, cutCorner(undefined))).toBe('')
  })

  it.each(TAKE)('a cut of a %s past half the short side is half the short side', (kind) => {
    expect(nodeFootprint(slab(kind, 50_000, CUT_CORNER))).toEqual(footprintOutline(kind, WIDE, DEEP, cutCorner(DEEP / 2)))
    expect(cutDrawn(kind, WIDE, DEEP, cutCorner(50_000))).toBe(DEEP / 2)
  })

  it('a cut under a hundredth is square, by the key of a radius of that size', () => {
    expect(footprintOutline('box', WIDE, DEEP, cutCorner(0.004))).toEqual(footprintOutline('box', WIDE, DEEP))
    expect(cutDrawn('box', WIDE, DEEP, cutCorner(0.004))).toBeUndefined()
    expect(cornerKeyWord('box', WIDE, DEEP, cutCorner(0.004))).toBe(cornerKeyWord('box', WIDE, DEEP, 0.004))
  })

  it('a key says the size and that it is cut, never a word of the file', () => {
    expect(cornerKeyWord('box', WIDE, DEEP, cutCorner(CUT))).toBe('cut 28')
    expect(cornerKeyWord('box', WIDE, DEEP, cutCorner(CUT))).not.toBe(cornerKeyWord('box', WIDE, DEEP, CUT))
    expect(cornerKeyWord('box', WIDE, DEEP, cutCorner(CUT + 1))).not.toBe(cornerKeyWord('box', WIDE, DEEP, cutCorner(CUT)))
  })
})

describe('who is cut and who is not', () => {
  it.each(ALL_KINDS.filter((kind) => !TAKE.includes(kind)))('a %s that says cut is what it is without the word', (kind) => {
    const plain = slab(kind, CUT)
    expect(nodeFootprint(slab(kind, CUT, CUT_CORNER))).toEqual(nodeFootprint(plain))
    expect(nodeOutlines(slab(kind, CUT, CUT_CORNER))).toEqual(nodeOutlines(plain))
    expect(footprintOutline(kind, WIDE, DEEP, cutCorner(CUT))).toEqual(footprintOutline(kind, WIDE, DEEP))
    expect(bodyOutlines(kind, WIDE, DEEP, cutCorner(CUT))).toEqual(bodyOutlines(kind, WIDE, DEEP))
    expect(cutDrawn(kind, WIDE, DEEP, cutCorner(CUT))).toBeUndefined()
  })

  it.each(LATER_WORDS)('a box that says the word %s is round', (word) => {
    expect(nodeFootprint(slab('box', CUT, word))).toEqual(footprintOutline('box', WIDE, DEEP, CUT))
    expect(nodeOutlines(slab('zone', undefined, word))).toEqual(bodyOutlines('zone', WIDE, DEEP))
  })

  it('a box that is another kind from a phase on is cut before that phase and not from it on', () => {
    const drawing = phasesFixtureTurned()
    const turned = drawing.nodes[FIXTURE_TURNED.shape]
    turned.kind = 'box'
    turned.style = { ...turned.style, radius: 20, corner: CUT_CORNER }
    const before = shapeAsOf(drawing, turned, FIXTURE_PHASES.today)
    const after = shapeAsOf(drawing, turned, FIXTURE_PHASES.pilot)
    expect(before.kind).toBe('box')
    expect(nodeFootprint(before)).toEqual(footprintOutline('box', before.size.width, before.size.depth, cutCorner(20)))
    expect(nodeFootprint(before)).toHaveLength(8)
    expect(after.kind).not.toBe('box')
    expect(after.style.corner).toBe(CUT_CORNER)
    expect(nodeFootprint(after)).toEqual(footprintOutline(after.kind, after.size.width, after.size.depth))
  })
})

describe('a connector and a turn at a cut corner', () => {
  it.each(TAKE)('a connector that leaves a cut %s on the diagonal ends on the chord', (kind) => {
    const end = outlineExit(nodeFootprint(slab(kind, 30, CUT_CORNER, { width: 100, depth: 100 })), 1, 1)
    expect(pastChord(end, 100, 100, 30)).toBeCloseTo(0, 9)
    expect(end.x).toBeCloseTo(end.z, 9)
    const round = outlineExit(nodeFootprint(slab(kind, 30, undefined, { width: 100, depth: 100 })), 1, 1)
    expect(Math.hypot(round.x, round.z) - Math.hypot(end.x, end.z)).toBeGreaterThan(30 * 0.28)
  })

  it('a box turned by 30 degrees turns its cut', () => {
    const lying = nodeFootprint(slab('box', CUT, CUT_CORNER))
    const standing = standingOutline({ ...slab('box', CUT, CUT_CORNER), rotation: 30 })
    expect(standing).toHaveLength(8)
    expect(standing).not.toEqual(lying)
    expect(standing.map((p) => Math.hypot(p.x, p.z).toFixed(6))).toEqual(lying.map((p) => Math.hypot(p.x, p.z).toFixed(6)))
  })
})
