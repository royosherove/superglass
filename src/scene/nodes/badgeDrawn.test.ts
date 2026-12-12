import { describe, expect, it } from 'vitest'
import { BADGE_MIN_PIXELS, badgeDrawn, badgeSpot } from './badgeLayout'

/*
 * The chip of a shape that opens a diagram as it is drawn: at its own size while that is 20 px across or more,
 * and grown from the corner it is tucked into where the view is zoomed further out.
 */

const ZONE = { width: 240, depth: 200, height: 2 }
const spot = badgeSpot('zone', ZONE)

describe('the chip of a shape as it is drawn', () => {
  it('is the chip at its own size where that is 20 px across or more', () => {
    expect(badgeDrawn('zone', spot, 1)).toEqual({ x: spot.x, z: spot.z, half: spot.half })
  })

  it('zoomed out it is 20 px across, and its north-east corner stays where it was', () => {
    const pixels = 0.5
    const drawn = badgeDrawn('zone', spot, pixels)
    expect(drawn.half * 2 * pixels).toBeCloseTo(BADGE_MIN_PIXELS)
    expect(drawn.x + drawn.half).toBeCloseTo(spot.x + spot.half)
    expect(drawn.z - drawn.half).toBeCloseTo(spot.z - spot.half)
  })

  it('on a pipe it grows from its east side alone', () => {
    const pipe = badgeSpot('pipe', { width: 200, depth: 60, height: 60 })
    const drawn = badgeDrawn('pipe', pipe, 0.5)
    expect(drawn.half).toBeGreaterThan(pipe.half)
    expect(drawn.x + drawn.half).toBeCloseTo(pipe.x + pipe.half)
    expect(drawn.z).toBeCloseTo(pipe.z)
  })
})
