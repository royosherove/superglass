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
})
