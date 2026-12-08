import { describe, expect, it } from 'vitest'
import { footprintOutline, personIcon, pointInOutline } from '../../geometry/outline'
import { BASIC_KINDS, KINDS } from '../../model/defaults'
import type { ShapeKind } from '../../model/types'
import { flatten, pathBox, toSvgPath } from './path'
import { actorFigure, canCapRadius, insideMark, labelBox, labelPlacementOf, noteFoldSize, symbolParts, symbolSilhouette } from './symbols'

const ALL_KINDS = [...BASIC_KINDS, 'image', 'art'] as ShapeKind[]

function boxOf(kind: ShapeKind, width: number, depth: number) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const part of symbolParts(kind, width, depth)) {
    for (const run of flatten(part.path, 16)) {
      for (const p of run) {
        minX = Math.min(minX, p.x)
        minY = Math.min(minY, p.y)
        maxX = Math.max(maxX, p.x)
        maxY = Math.max(maxY, p.y)
      }
    }
  }
  return { minX, minY, maxX, maxY }
}

describe('symbolParts', () => {
  it('draws every kind with the expected parts', () => {
    const roles = (kind: ShapeKind) => symbolParts(kind, KINDS[kind].size.width, KINDS[kind].size.depth).map((p) => p.role)
    expect(roles('box')).toEqual(['body'])
    expect(roles('roundedBox')).toEqual(['body'])
    expect(roles('diamond')).toEqual(['body'])
    expect(roles('ellipse')).toEqual(['body'])
    expect(roles('hexagon')).toEqual(['body'])
    expect(roles('parallelogram')).toEqual(['body'])
    expect(roles('cloud')).toEqual(['body'])
    expect(roles('zone')).toEqual(['wall', 'body'])
    expect(roles('cylinder')).toEqual(['body', 'cap'])
    expect(roles('pipe')).toEqual(['body', 'cap'])
    expect(roles('person')).toEqual(['body', 'head'])
    expect(roles('actor')).toEqual(['body', 'head'])
    expect(roles('note')).toEqual(['body', 'fold'])
    expect(roles('image')).toEqual(['frame'])
    expect(roles('text')).toEqual([])
    // what stands in for artwork that cannot be found (artwork itself is not made of parts)
    expect(roles('art')).toEqual(['placeholder'])
    expect(boxOf('art', 96, 96)).toEqual({ minX: -48, minY: -48, maxX: 48, maxY: 48 })
  })

  it('keeps every symbol inside its footprint', () => {
    for (const kind of ALL_KINDS) {
      if (kind === 'text') continue
      const { width, depth } = KINDS[kind].size
      const box = boxOf(kind, width, depth)
      expect(box.minX, kind).toBeGreaterThanOrEqual(-width / 2 - 1e-6)
      expect(box.maxX, kind).toBeLessThanOrEqual(width / 2 + 1e-6)
      expect(box.minY, kind).toBeGreaterThanOrEqual(-depth / 2 - 1e-6)
      expect(box.maxY, kind).toBeLessThanOrEqual(depth / 2 + 1e-6)
    }
  })

  it('fills the footprint for the kinds that are their footprint', () => {
    for (const kind of ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'zone', 'note', 'cylinder', 'pipe'] as ShapeKind[]) {
      const { width, depth } = KINDS[kind].size
      const box = boxOf(kind, width, depth)
      expect(box.maxX - box.minX, kind).toBeCloseTo(width, 3)
      expect(box.maxY - box.minY, kind).toBeCloseTo(depth, 3)
    }
  })

  it('uses the shared footprint outline for polygon kinds', () => {
    for (const kind of ['diamond', 'hexagon', 'parallelogram', 'cloud'] as ShapeKind[]) {
      const outline = footprintOutline(kind, 150, 100)
      const drawn = flatten(symbolParts(kind, 150, 100)[0].path)[0]
      expect(drawn).toEqual(outline.map((p) => ({ x: p.x, y: p.z })))
    }
  })

  it('rounds boxes with real curves on the shared corner radius', () => {
    const path = symbolParts('roundedBox', 160, 80)[0].path
    expect(path.filter((c) => c.op === 'C')).toHaveLength(4)
    // every point of the smooth outline lies inside (or on) the shared polygonal footprint, grown by a hair
    const outline = footprintOutline('roundedBox', 160.4, 80.4)
    for (const p of flatten(path, 8)[0]) expect(pointInOutline(outline, { x: p.x, z: p.y })).toBe(true)
    expect(toSvgPath(symbolParts('box', 160, 80)[0].path)).toBe('M -80 -40 L 80 -40 L 80 40 L -80 40 Z')
  })

  it('draws the database as a can with a lid', () => {
    const [body, cap] = symbolParts('cylinder', 120, 120)
    const lid = canCapRadius(120, 120)
    expect(lid).toBe(15)
    expect(pathBox(cap.path)).toMatchObject({ minY: -60, maxY: -30 })
    expect(cap.tone).toBe('light')
    const outline = flatten(body.path, 16)[0]
    expect(Math.min(...outline.map((p) => p.y))).toBeCloseTo(-60, 6)
    expect(Math.max(...outline.map((p) => p.y))).toBeCloseTo(60, 6)
  })

  it('draws the queue as a can on its side, open to the east', () => {
    const [, cap] = symbolParts('pipe', 190, 64)
    const box = pathBox(cap.path)!
    expect(box.maxX).toBeCloseTo(95, 6)
    expect(box.maxX - box.minX).toBeCloseTo(2 * canCapRadius(190, 64), 3)
    expect(box.minY).toBeCloseTo(-32, 6)
  })

  it('uses the shared person pictogram', () => {
    const icon = personIcon(64, 72)
    const [body, head] = symbolParts('person', 64, 72)
    expect(flatten(body.path)[0]).toEqual(icon.body.map((p) => ({ x: p.x, y: p.z })))
    const box = pathBox(head.path)!
    expect((box.minX + box.maxX) / 2).toBeCloseTo(icon.head.cx, 6)
    expect(box.maxY - box.minY).toBeCloseTo(2 * icon.head.r, 3)
  })

  it('draws a standing figure with a head above a body with two legs', () => {
    const figure = actorFigure(56, 56)
    expect(figure.head.cy - figure.head.r).toBeCloseTo(-28, 6)
    const body = flatten(figure.body, 8)[0]
    const top = Math.min(...body.map((p) => p.y))
    expect(top).toBeGreaterThan(figure.head.cy + figure.head.r) // a gap under the head
    expect(Math.max(...body.map((p) => p.y))).toBeCloseTo(28, 6)
    // between the legs, just above the ground, there is nothing
    const polygon = body.map((p) => ({ x: p.x, z: p.y }))
    expect(pointInOutline(polygon, { x: 0, z: 27 })).toBe(false)
    expect(pointInOutline(polygon, { x: 0, z: 0 })).toBe(true)
  })

  it('folds the corner of a note', () => {
    const [sheet, fold] = symbolParts('note', 150, 150)
    const size = noteFoldSize(150, 150)
    expect(size).toBe(27)
    expect(fold.tone).toBe('dark')
    expect(pathBox(fold.path)).toEqual({ minX: 75 - size, minY: 75 - size, maxX: 75, maxY: 75 })
    expect(flatten(sheet.path)[0]).toHaveLength(5)
  })
})

describe('symbolSilhouette', () => {
  it('is the footprint outline, except for the cans', () => {
    expect(symbolSilhouette('hexagon', 150, 100)).toEqual(footprintOutline('hexagon', 150, 100))
    expect(symbolSilhouette('person', 64, 72)).toEqual(footprintOutline('person', 64, 72))
    const can = symbolSilhouette('cylinder', 120, 120)
    const corner = { x: 55, z: 30 } // outside the circle, inside the can
    expect(pointInOutline(footprintOutline('cylinder', 120, 120), corner)).toBe(false)
    expect(pointInOutline(can, corner)).toBe(true)
  })
})

describe('labelBox', () => {
  it('centres face labels in the room the shape leaves', () => {
    expect(labelBox('roundedBox', 160, 80, 15)).toEqual({ x: 0, y: 0, width: 144, height: 68, align: 'middle', valign: 'middle' })
    expect(labelBox('diamond', 150, 110, 15)).toMatchObject({ width: 90, height: 55 })
    expect(labelBox('ellipse', 100, 100, 15)).toMatchObject({ width: 74, height: 64 })
    for (const kind of ['cloud', 'hexagon', 'parallelogram'] as ShapeKind[]) {
      const box = labelBox(kind, 160, 100, 15)
      expect(box.width, kind).toBeLessThan(144)
      expect(box.width, kind).toBeGreaterThan(60)
    }
  })

  it('never leaves less room than one character', () => {
    expect(labelBox('roundedBox', 10, 10, 15)).toMatchObject({ width: 15, height: 15 })
  })

  it('wraps free text at its box and never shrinks it', () => {
    expect(labelBox('text', 200, 44, 20)).toMatchObject({ x: 0, y: 0, width: 184, height: Infinity, valign: 'middle' })
  })

  it('moves the label of a can onto its body', () => {
    expect(labelBox('cylinder', 120, 120, 15)).toMatchObject({ x: 0, y: 7.5 })
    expect(labelBox('pipe', 190, 64, 15)).toMatchObject({ x: -4, y: 0 })
  })

  it('puts captions under pictograms and titles in the corner of zones, at full size', () => {
    expect(labelBox('person', 64, 72, 13)).toEqual({ x: 0, y: 44, width: 140, height: Infinity, align: 'middle', valign: 'top' })
    expect(labelBox('image', 220, 150, 13).width).toBe(220)
    expect(labelBox('zone', 440, 300, 15)).toEqual({ x: -208, y: -138, width: 416, height: Infinity, align: 'start', valign: 'top' })
  })

  it('puts the name of artwork under it, or on its face when the shape asks', () => {
    expect(labelPlacementOf('art')).toBe('below')
    expect(labelPlacementOf('text')).toBe('face')
    expect(labelPlacementOf('zone')).toBe('corner')
    expect(labelBox('art', 96, 96, 13)).toEqual({ x: 0, y: 56, width: 140, height: Infinity, align: 'middle', valign: 'top' })
    expect(labelBox('art', 160, 90, 13, 'face')).toEqual({ x: 0, y: 0, width: 144, height: 78, align: 'middle', valign: 'middle' })
    // the placement a kind has by default is what it gets when none is given
    expect(labelBox('person', 64, 72, 13, 'below')).toEqual(labelBox('person', 64, 72, 13))
  })
})

describe('insideMark', () => {
  it('sits on the outline it is given, for shapes whose kind does not say what they look like', () => {
    const box = insideMark('art', 96, 96)
    // without an outline: the corner of the footprint
    expect(box.x).toBeCloseTo(48 - box.radius * 0.3, 6)
    expect(box.y).toBeCloseTo(-48 + box.radius * 0.3, 6)
    // a diamond-shaped outline: half-way along its upper-right edge
    const diamond = [
      { x: 0, z: -48 },
      { x: 48, z: 0 },
      { x: 0, z: 48 },
      { x: -48, z: 0 },
    ]
    const mark = insideMark('art', 96, 96, diamond)
    expect(mark.x).toBeCloseTo(24 - mark.radius * 0.3, 6)
    expect(mark.y).toBeCloseTo(-24 + mark.radius * 0.3, 6)
    expect(mark.radius).toBe(box.radius)
    expect(insideMark('diamond', 96, 96)).toEqual(insideMark('art', 96, 96, footprintOutline('diamond', 96, 96)))
  })
})
