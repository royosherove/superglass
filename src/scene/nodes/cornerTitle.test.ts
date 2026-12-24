import { describe, expect, it } from 'vitest'
import { zoneTitle } from '../../geometry/zoneTitle'
import { CORNER_INSET, cornerLabelWidth, cornerTitle } from './labelLayout'

const SIZE = { width: 300, depth: 200, height: 0 }

describe('the title of a zone on the stage', () => {
  it('begins where the one rule of a title says, read from the middle of the zone', () => {
    const rule = zoneTitle({ width: 300, fontSize: 15 })
    expect(cornerTitle(SIZE, 15)).toEqual({ x: -150 + rule.west, z: -100 + rule.north, width: rule.width, sign: -150 + rule.sign })
    expect([CORNER_INSET, cornerLabelWidth(SIZE, 15)]).toEqual([rule.north, rule.width])
  })

  it('begins past a picture that stands before it, and the picture stands where the title of a plain zone begins', () => {
    const rule = zoneTitle({ width: 300, fontSize: 15 }, 27)
    const [plain, signed] = [cornerTitle(SIZE, 15), cornerTitle(SIZE, 15, 27)]
    expect(signed).toEqual({ x: -150 + rule.west, z: plain.z, width: rule.width, sign: plain.x })
    expect(signed.x).toBeGreaterThan(plain.x + 27)
    expect(plain.width - signed.width).toBe(signed.x - plain.x)
  })

  it('begins past the arc of the corner that the zone draws: 36 in at a radius of 60 and 143.8 in at 200, and wraps as far before the east edge', () => {
    const zone = { width: 600, depth: 400, height: 0 }
    const [sixty, twoHundred] = [cornerTitle(zone, 14, 0, 60), cornerTitle(zone, 14, 0, 200)]
    expect(sixty.x).toBeCloseTo(-300 + 36, 9)
    expect([sixty.z, sixty.sign]).toEqual([-200 + CORNER_INSET, sixty.x])
    expect(sixty.width).toBeCloseTo(600 - 72, 9)
    expect(twoHundred.x).toBeCloseTo(-300 + 143.8, 1)
    expect(twoHundred.width).toBeCloseTo(600 - 2 * (twoHundred.x + 300), 9)
    expect(cornerTitle(zone, 14, 0, undefined)).toEqual(cornerTitle(zone, 14))
  })

  it('seats a picture at the arc and begins the title past the picture', () => {
    const zone = { width: 600, depth: 400, height: 0 }
    const [plain, signed] = [cornerTitle(zone, 14, 0, 60), cornerTitle(zone, 14, 27, 60)]
    expect(signed.sign).toBe(plain.x)
    expect(signed.x).toBeGreaterThan(plain.x + 27)
  })

  it('lies along the edge that is north as the zone stands: a zone turned a quarter is asked by its depth', () => {
    const turned = cornerTitle({ width: 400, depth: 600, height: 0 }, 14, 0, 200)
    expect(turned.x).toBeCloseTo(-200 + 143.8, 1)
    expect(turned.z).toBe(-300 + CORNER_INSET)
    expect(turned.width).toBeGreaterThanOrEqual(14)
    expect(Object.values(turned).every(Number.isFinite)).toBe(true)
  })
})
