import { describe, expect, it } from 'vitest'
import { FACING_MARGIN, facingAtRest, inSight } from './rimFacing'

/** The direction toward a camera that stands so many degrees round the drawing from due south, turning toward the east, and looks down on it at 45 degrees. */
const from = (degrees: number) => ({ x: Math.sin((degrees * Math.PI) / 180), y: 1, z: Math.cos((degrees * Math.PI) / 180) })

describe('the sides of a shape that face the camera', () => {
  it('the camera stands on two sides of every upright shape: one of east and west, one of south and north', () => {
    expect(facingAtRest(null, from(45))).toEqual({ x: 'e', z: 's' })
    expect(facingAtRest(null, from(135))).toEqual({ x: 'e', z: 'n' })
    expect(facingAtRest(null, from(225))).toEqual({ x: 'w', z: 'n' })
    expect(facingAtRest(null, from(315))).toEqual({ x: 'w', z: 's' })
  })

  it('looking straight down, or nearly, no side faces it more than another', () => {
    expect(facingAtRest(null, { x: 0, y: 1, z: 0 })).toBeNull()
    expect(facingAtRest({ x: 'e', z: 's' }, { x: 0.05, y: 1, z: 0.05 })).toBeNull()
  })

  it('a side changes only once the camera stands past the quarter by the margin, and comes back only as far past it on the other side', () => {
    const was = facingAtRest(null, from(45))
    const margin = (Math.asin(FACING_MARGIN) * 180) / Math.PI
    expect(facingAtRest(was, from(-margin + 1))).toEqual({ x: 'e', z: 's' })
    const west = facingAtRest(was, from(-margin - 1))
    expect(west).toEqual({ x: 'w', z: 's' })
    expect(facingAtRest(west, from(margin - 1))).toEqual({ x: 'w', z: 's' })
    expect(facingAtRest(west, from(margin + 1))).toEqual({ x: 'e', z: 's' })
  })

  it('where nothing changes it hands back the very choice it was given', () => {
    const was = facingAtRest(null, from(45))
    expect(facingAtRest(was, from(60))).toBe(was)
  })

  it('every side is in sight where none faces the camera more than another; otherwise the two that face it', () => {
    const sides = ['n', 'e', 's', 'w'] as const
    expect(sides.filter((side) => inSight(null, side))).toEqual(sides)
    expect(sides.filter((side) => inSight({ x: 'e', z: 's' }, side))).toEqual(['e', 's'])
  })
})
