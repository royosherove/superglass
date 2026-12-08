import { describe, expect, it } from 'vitest'
import { BASIC_KINDS } from '../model/defaults'
import type { ShapeKind } from '../model/types'
import { footprintOutline, footprintPath, outlineExit, personIcon, pointInOutline } from './outline'

const ALL: ShapeKind[] = [...BASIC_KINDS, 'image']

describe('footprint outlines', () => {
  it.each(ALL)('%s stays inside its footprint and reaches its edges', (kind) => {
    const w = 160
    const d = 90
    const pts = footprintOutline(kind, w, d)
    expect(pts.length).toBeGreaterThanOrEqual(4)
    const xs = pts.map((p) => p.x)
    const zs = pts.map((p) => p.z)
    for (const v of [...xs, ...zs]) expect(Number.isFinite(v)).toBe(true)
    expect(Math.max(...xs)).toBeLessThanOrEqual(w / 2 + 1e-6)
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(-w / 2 - 1e-6)
    expect(Math.max(...zs)).toBeLessThanOrEqual(d / 2 + 1e-6)
    expect(Math.min(...zs)).toBeGreaterThanOrEqual(-d / 2 - 1e-6)
    // every shape spans (nearly) its whole footprint
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(w * 0.9)
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(d * 0.9)
  })

  it.each(ALL)('%s runs clockwise on screen (x right, z down)', (kind) => {
    const pts = footprintOutline(kind, 160, 90)
    let area = 0
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      area += a.x * b.z - b.x * a.z
    }
    expect(area).toBeGreaterThan(0)
  })

  it('the parallelogram leans right at the top', () => {
    const pts = footprintOutline('parallelogram', 170, 80)
    const top = pts.filter((p) => p.z < 0)
    const bottom = pts.filter((p) => p.z > 0)
    expect(Math.min(...top.map((p) => p.x))).toBeGreaterThan(Math.min(...bottom.map((p) => p.x)))
  })

  it('produces closed svg path data', () => {
    const path = footprintPath('diamond', 100, 60)
    expect(path.startsWith('M ')).toBe(true)
    expect(path.endsWith(' Z')).toBe(true)
    expect(path).not.toMatch(/NaN/)
  })

  it('copes with tiny sizes', () => {
    for (const kind of ALL) {
      for (const p of footprintOutline(kind, 0, 0)) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.z)).toBe(true)
      }
    }
  })
})

describe('outline queries', () => {
  it('finds where a ray leaves a box', () => {
    const box = footprintOutline('box', 100, 60)
    expect(outlineExit(box, 1, 0)).toEqual({ x: 50, z: 0 })
    const south = outlineExit(box, 0, 1)
    expect(south.x).toBeCloseTo(0)
    expect(south.z).toBeCloseTo(30)
  })

  it('attaches to the diamond tip, not its bounding box corner', () => {
    const diamond = footprintOutline('diamond', 100, 60)
    const east = outlineExit(diamond, 1, 0)
    expect(east.x).toBeCloseTo(50)
    const diagonal = outlineExit(diamond, 1, 1)
    expect(Math.abs(diagonal.x)).toBeLessThan(50)
    expect(pointInOutline(diamond, { x: diagonal.x * 0.99, z: diagonal.z * 0.99 })).toBe(true)
    expect(pointInOutline(diamond, { x: 45, z: 25 })).toBe(false)
  })

  it('returns the centre for a zero direction', () => {
    expect(outlineExit(footprintOutline('box', 10, 10), 0, 0)).toEqual({ x: 0, z: 0 })
  })

  it('every kind gives an exit point on all four sides', () => {
    for (const kind of ALL) {
      const o = footprintOutline(kind, 160, 90)
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const p = outlineExit(o, dx, dz)
        expect(Math.hypot(p.x, p.z)).toBeGreaterThan(10)
      }
    }
  })
})

describe('person icon', () => {
  it('fits inside the footprint', () => {
    const icon = personIcon(64, 72)
    expect(icon.head.cz - icon.head.r).toBeGreaterThanOrEqual(-36 - 1e-6)
    for (const p of icon.body) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(32 + 1e-6)
      expect(p.z).toBeLessThanOrEqual(36 + 1e-6)
      expect(p.z).toBeGreaterThan(icon.head.cz)
    }
  })
})
