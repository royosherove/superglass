import { describe, expect, it } from 'vitest'
import { zoneSignSide, zoneTitle } from './zoneTitle'

describe('where the title of a zone lies', () => {
  it('begins 12 in from the west and the north edge and wraps 12 before the east edge', () => {
    expect(zoneTitle({ width: 300, fontSize: 15 })).toEqual({ west: 12, sign: 12, north: 12, east: 12, width: 276 })
  })

  it('is as far from the corner in a zone of any width', () => {
    for (const width of [440, 64, 1200.5]) {
      expect(zoneTitle({ width, fontSize: 13 })).toMatchObject({ west: 12, north: 12, east: 12 })
    }
  })

  it('keeps room for one letter in a zone that is narrower than its insets', () => {
    expect(zoneTitle({ width: 20, fontSize: 15 }).width).toBe(15)
  })

  it('moves the title east by the width of a sign and its gap, and takes as much from the room of its lines', () => {
    const zone = { width: 300, fontSize: 15 }
    const plain = zoneTitle(zone)
    const signed = zoneTitle(zone, 24)
    expect(signed.west - plain.west).toBe(24 + 6)
    expect(plain.width - signed.width).toBe(24 + 6)
    expect([signed.north, signed.east]).toEqual([plain.north, plain.east])
  })

  it('seats a sign where the title of a zone with no sign begins, as high as a line and a half of the title', () => {
    const zone = { width: 300, fontSize: 15 }
    expect(zoneTitle(zone, 24).sign).toBe(zoneTitle(zone).west)
    expect(zoneSignSide(18)).toBe(27)
    expect(zoneSignSide(0)).toBe(0)
  })

  it('leaves the title where it is for a sign of no width', () => {
    const zone = { width: 300, fontSize: 15 }
    expect(zoneTitle(zone, 0)).toEqual(zoneTitle(zone))
  })
})
