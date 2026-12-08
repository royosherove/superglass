import { describe, expect, it } from 'vitest'
import { footprintPath } from '../../geometry/outline'
import { BASIC_KINDS, KINDS } from '../../model/defaults'
import type { ShapeKind } from '../../model/types'
import { ICON_BOX, ICON_STROKE, shapeGlyph } from './shapeGlyphs'

const ALL_KINDS = Object.keys(KINDS) as ShapeKind[]

/** Every coordinate pair in a polyline path (`M x y L x y … [Z]`). */
function points(d: string): Array<[number, number]> {
  const numbers = d
    .replace(/[MLZ]/g, ' ')
    .trim()
    .split(/\s+/)
    .map(Number)
  const out: Array<[number, number]> = []
  for (let i = 0; i < numbers.length; i += 2) out.push([numbers[i], numbers[i + 1]])
  return out
}

describe('shapeGlyph', () => {
  it('draws every shape kind', () => {
    for (const kind of ALL_KINDS) {
      const parts = shapeGlyph(kind)
      expect(parts.length, kind).toBeGreaterThan(0)
      for (const part of parts) {
        expect(part.d, kind).toMatch(/^M -?\d/)
        expect(part.d, kind).not.toMatch(/NaN|Infinity|undefined/)
      }
    }
  })

  it('uses only straight segments, so the paths stay trivially scalable and checkable', () => {
    for (const kind of ALL_KINDS) {
      for (const part of shapeGlyph(kind)) expect(part.d, kind).toMatch(/^[ML\d\s.\-Z]+$/)
    }
  })

  it('keeps every point inside the icon box, with room for the stroke', () => {
    const limit = ICON_BOX / 2 - ICON_STROKE / 2
    for (const kind of ALL_KINDS) {
      for (const part of shapeGlyph(kind)) {
        for (const [x, y] of points(part.d)) {
          expect(Number.isFinite(x) && Number.isFinite(y), `${kind}: ${part.d}`).toBe(true)
          expect(Math.abs(x), `${kind} x`).toBeLessThanOrEqual(limit)
          expect(Math.abs(y), `${kind} y`).toBeLessThanOrEqual(limit)
        }
      }
    }
  })

  it('fills a good part of the box, so no icon looks lost next to the others', () => {
    for (const kind of ALL_KINDS) {
      const all = shapeGlyph(kind).flatMap((part) => points(part.d))
      const xs = all.map((p) => p[0])
      const ys = all.map((p) => p[1])
      const width = Math.max(...xs) - Math.min(...xs)
      const height = Math.max(...ys) - Math.min(...ys)
      expect(Math.max(width, height), kind).toBeGreaterThanOrEqual(12)
      expect(Math.min(width, height), kind).toBeGreaterThanOrEqual(9)
    }
  })

  it('closes every body so it can take a fill', () => {
    for (const kind of ALL_KINDS) {
      for (const part of shapeGlyph(kind)) {
        if (part.role === 'body') expect(part.d.endsWith('Z'), kind).toBe(true)
      }
    }
  })

  it('lists bodies before details, so details are drawn on top', () => {
    for (const kind of ALL_KINDS) {
      const roles = shapeGlyph(kind).map((p) => p.role)
      expect(roles.lastIndexOf('body'), kind).toBeLessThan(roles.includes('line') ? roles.indexOf('line') : roles.length)
    }
  })

  it('takes from-above shapes straight from the shared footprint outline', () => {
    const cases: Array<[ShapeKind, number, number]> = [
      ['roundedBox', 17, 12],
      ['box', 17, 12],
      ['diamond', 18, 14],
      ['ellipse', 17, 13],
      ['hexagon', 18, 13],
      ['parallelogram', 18, 11],
      ['cloud', 18, 13.5],
    ]
    for (const [kind, w, d] of cases) {
      expect(shapeGlyph(kind), kind).toEqual([{ d: footprintPath(kind, w, d), role: 'body' }])
    }
  })

  it('tells a rounded box from a sharp one', () => {
    expect(shapeGlyph('roundedBox')[0].d).not.toBe(shapeGlyph('box')[0].d)
    // a sharp box is exactly four corners
    expect(points(shapeGlyph('box')[0].d)).toHaveLength(4)
  })

  it('gives every rail shape its own picture', () => {
    const seen = new Map<string, ShapeKind>()
    for (const kind of BASIC_KINDS) {
      const key = JSON.stringify(shapeGlyph(kind))
      expect(seen.get(key), `${kind} looks the same as ${seen.get(key)}`).toBeUndefined()
      seen.set(key, kind)
    }
  })

  it('has a picture for artwork that is not one of the rail shapes', () => {
    // Artwork has no button on the rail; this stands in when its own picture cannot be drawn.
    expect(BASIC_KINDS).not.toContain('art')
    const art = JSON.stringify(shapeGlyph('art'))
    for (const kind of BASIC_KINDS) expect(JSON.stringify(shapeGlyph(kind)), kind).not.toBe(art)
    expect(shapeGlyph('art').map((p) => p.role)).toEqual(['body', 'line'])
  })

  it('draws a zone as a dashed boundary and text without a body', () => {
    expect(shapeGlyph('zone')[0]).toMatchObject({ role: 'body', dashed: true })
    expect(shapeGlyph('text').every((p) => p.role === 'line')).toBe(true)
  })

  it('leaves open details open', () => {
    const rim = shapeGlyph('cylinder')[1]
    expect(rim.role).toBe('line')
    expect(rim.d.endsWith('Z')).toBe(false)
  })
})
