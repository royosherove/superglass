import { describe, expect, it } from 'vitest'
import { footprintOutline } from '../../geometry/outline'
import { ribbonGeometry } from './ribbon'

describe('ribbonGeometry', () => {
  const square = footprintOutline('box', 100, 60)

  it('lies flat at the given height, between the two offsets of the outline', () => {
    const band = ribbonGeometry([square], 7, 10, -4)
    const p = band.getAttribute('position')
    let reach = 0
    let innermost = Infinity
    for (let k = 0; k < p.count; k++) {
      expect(p.getY(k)).toBe(7)
      // distance outside (+) or inside (−) the rectangle
      const out = Math.max(Math.abs(p.getX(k)) - 50, Math.abs(p.getZ(k)) - 30)
      reach = Math.max(reach, out)
      innermost = Math.min(innermost, out)
    }
    expect(reach).toBeCloseTo(4, 6)
    expect(innermost).toBeCloseTo(-10, 6)
  })

  it('is a closed strip: two triangles per outline point', () => {
    const band = ribbonGeometry([square], 0, 0, -8)
    expect(band.getIndex()!.count).toBe(square.length * 6)
    expect(band.getAttribute('position').count).toBe(square.length * 2)
  })

  it('fades across its width when asked to', () => {
    const glow = ribbonGeometry([square], 0, 1, -16, [0.5, 0])
    const color = glow.getAttribute('color')
    expect(color.itemSize).toBe(4)
    const p = glow.getAttribute('position')
    for (let k = 0; k < p.count; k++) {
      const outside = Math.max(Math.abs(p.getX(k)) - 50, Math.abs(p.getZ(k)) - 30) > 0
      expect(color.getW(k)).toBe(outside ? 0 : 0.5)
    }
    expect(ribbonGeometry([square], 0, 1, -16).getAttribute('color')).toBeUndefined()
  })

  it('follows every outline it is given', () => {
    const head = footprintOutline('ellipse', 20, 20)
    const both = ribbonGeometry([square, head], 0, 0, -5)
    expect(both.getAttribute('position').count).toBe((square.length + head.length) * 2)
  })

  it('does not cross itself around the dents of a cloud', () => {
    // Offsetting outward closes the dents between the lobes; the outer edge must keep running clockwise.
    const cloud = footprintOutline('cloud', 160, 110)
    const glow = ribbonGeometry([cloud], 0, 0, -16)
    const p = glow.getAttribute('position')
    let area = 0
    const n = p.count / 2
    for (let k = 0; k < n; k++) {
      const a = k * 2 + 1
      const b = ((k + 1) % n) * 2 + 1
      area += p.getX(a) * p.getZ(b) - p.getX(b) * p.getZ(a)
      // each step along the outer edge goes the same way round as the outline it came from
      const ox = cloud[(k + 1) % n].x - cloud[k].x
      const oz = cloud[(k + 1) % n].z - cloud[k].z
      const ex = p.getX(b) - p.getX(a)
      const ez = p.getZ(b) - p.getZ(a)
      expect(ex * ox + ez * oz).toBeGreaterThanOrEqual(-1e-6)
    }
    expect(area).toBeGreaterThan(0)
  })
})
