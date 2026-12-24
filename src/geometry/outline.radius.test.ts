import { describe, expect, it } from 'vitest'
import { KINDS } from '../model/defaults'
import { shapeAsOf } from '../model/phases'
import { FIXTURE_PHASES, FIXTURE_TURNED, phasesFixtureTurned } from '../model/phasesFixture'
import type { NodeItem, ShapeKind, Vec2 } from '../model/types'
import { cornerRadius, footprintOutline, nodeFootprint, outlineExit } from './outline'

const ALL_KINDS = Object.keys(KINDS) as ShapeKind[]
/** The kinds whose corner is the one handed in, written out here. */
const TAKE: ShapeKind[] = ['box', 'roundedBox', 'zone']
const WIDE = 200
const DEEP = 100

/** How far a point of a box lies from the centre of the arc of its south-east corner. */
function fromCornerCentre(p: Vec2, width: number, depth: number, radius: number): number {
  return Math.hypot(p.x - (width / 2 - radius), p.z - (depth / 2 - radius))
}

describe('the corner radius handed to an outline', () => {
  it.each(ALL_KINDS)('with nothing handed in a %s answers what it answered before', (kind) => {
    expect(cornerRadius(kind, WIDE, DEEP, undefined)).toBe(cornerRadius(kind, WIDE, DEEP))
    expect(footprintOutline(kind, WIDE, DEEP, undefined)).toEqual(footprintOutline(kind, WIDE, DEEP))
  })

  it('a box with nothing handed in has four square corners', () => {
    expect(cornerRadius('box', WIDE, DEEP)).toBe(0)
    expect(footprintOutline('box', WIDE, DEEP)).toEqual([
      { x: -100, z: -50 },
      { x: 100, z: -50 },
      { x: 100, z: 50 },
      { x: -100, z: 50 },
    ])
  })

  it('a box handed the radius that a rounded box of its size reckons has the outline of that rounded box, point for point', () => {
    const reckoned = cornerRadius('roundedBox', WIDE, DEEP)
    expect(reckoned).toBeGreaterThan(0)
    expect(footprintOutline('box', WIDE, DEEP, reckoned)).toEqual(footprintOutline('roundedBox', WIDE, DEEP))
  })

  it('a rounded box takes the radius handed in in place of the one it reckons', () => {
    expect(cornerRadius('roundedBox', WIDE, DEEP, 40)).toBe(40)
    expect(footprintOutline('roundedBox', WIDE, DEEP, 40)).toEqual(footprintOutline('box', WIDE, DEEP, 40))
    expect(footprintOutline('roundedBox', WIDE, DEEP, 40)).not.toEqual(footprintOutline('roundedBox', WIDE, DEEP))
  })

  it.each(TAKE)('a %s handed more than half its short side draws half its short side', (kind) => {
    for (const past of [50.5, 400, 50_000, Infinity]) {
      expect(cornerRadius(kind, WIDE, DEEP, past)).toBe(DEEP / 2)
      expect(footprintOutline(kind, WIDE, DEEP, past)).toEqual(footprintOutline(kind, WIDE, DEEP, DEEP / 2))
    }
  })

  it.each(TAKE)('a %s handed what is no length answers what it answered before', (kind) => {
    for (const none of [0, -12, NaN, -Infinity]) {
      expect(cornerRadius(kind, WIDE, DEEP, none)).toBe(cornerRadius(kind, WIDE, DEEP))
      expect(footprintOutline(kind, WIDE, DEEP, none)).toEqual(footprintOutline(kind, WIDE, DEEP))
    }
  })

  it.each(ALL_KINDS.filter((kind) => !TAKE.includes(kind)))('a %s handed a radius answers what it answered before', (kind) => {
    expect(cornerRadius(kind, WIDE, DEEP, 30)).toBe(cornerRadius(kind, WIDE, DEEP))
    expect(footprintOutline(kind, WIDE, DEEP, 30)).toEqual(footprintOutline(kind, WIDE, DEEP))
  })

  it('every point of the corner of a box with a radius lies on the arc', () => {
    const outline = footprintOutline('box', WIDE, DEEP, 30)
    const corner = outline.filter((p) => p.x > WIDE / 2 - 30 && p.z > DEEP / 2 - 30)
    expect(corner.length).toBeGreaterThanOrEqual(5)
    for (const p of corner) expect(fromCornerCentre(p, WIDE, DEEP, 30)).toBeCloseTo(30, 6)
  })
})

describe('the footprint of a shape whose style says a radius', () => {
  const shape = (kind: ShapeKind, radius?: unknown): Pick<NodeItem, 'kind' | 'size'> & { style: { radius?: number } } => ({
    kind,
    size: { width: 100, depth: 100, height: 24 },
    style: radius === undefined ? {} : { radius: radius as number },
  })

  it('a box with a radius has round corners and a box without has square ones', () => {
    expect(nodeFootprint(shape('box', 30))).toEqual(footprintOutline('box', 100, 100, 30))
    expect(nodeFootprint(shape('box'))).toEqual(footprintOutline('box', 100, 100))
    expect(nodeFootprint(shape('box'))).toHaveLength(4)
  })

  it('a rounded box with a radius takes it, and a kind that has no such corner keeps its outline', () => {
    expect(nodeFootprint(shape('roundedBox', 30))).toEqual(footprintOutline('box', 100, 100, 30))
    for (const kind of ['ellipse', 'diamond', 'note', 'cloud'] as const) expect(nodeFootprint(shape(kind, 30))).toEqual(footprintOutline(kind, 100, 100))
  })

  it('a style whose radius is no number draws the corners of the kind', () => {
    for (const word of ['30', true, null, {}, NaN, -4, 0]) expect(nodeFootprint(shape('box', word))).toEqual(footprintOutline('box', 100, 100))
  })

  it('a zone with a radius has the outline of a box with that radius, and a zone without keeps the corner of its kind', () => {
    expect(nodeFootprint(shape('zone', 30))).toEqual(footprintOutline('box', 100, 100, 30))
    expect(nodeFootprint(shape('zone'))).toEqual(footprintOutline('zone', 100, 100))
    expect(cornerRadius('zone', WIDE, DEEP)).toBe(14)
    expect(cornerRadius('zone', 40, 30)).toBe(6)
  })

  it.each(TAKE)('a connector that leaves a %s on the diagonal ends on the arc of its corner', (kind) => {
    const end = outlineExit(nodeFootprint(shape(kind, 30)), 1, 1)
    // The arc is drawn in straight pieces: the end lies within the sag of one piece of the true arc.
    expect(fromCornerCentre(end, 100, 100, 30)).toBeGreaterThan(29.7)
    expect(fromCornerCentre(end, 100, 100, 30)).toBeLessThanOrEqual(30 + 1e-9)
    expect(Math.hypot(end.x, end.z)).toBeLessThan(Math.hypot(50, 50) - 10)
  })

  it('a box that is another kind from a phase on answers its radius before that phase and none from it on', () => {
    const drawing = phasesFixtureTurned()
    const turned = drawing.nodes[FIXTURE_TURNED.shape]
    turned.kind = 'box'
    turned.style = { ...turned.style, radius: 20 }
    const before = shapeAsOf(drawing, turned, FIXTURE_PHASES.today)
    const after = shapeAsOf(drawing, turned, FIXTURE_PHASES.pilot)
    expect(before.kind).toBe('box')
    expect(nodeFootprint(before)).toEqual(footprintOutline('box', before.size.width, before.size.depth, 20))
    expect(after.kind).not.toBe('box')
    expect(after.style.radius).toBe(20)
    expect(nodeFootprint(after)).toEqual(footprintOutline(after.kind, after.size.width, after.size.depth))
  })
})
