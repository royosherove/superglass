import { describe, expect, it } from 'vitest'
import type { Vec3 } from '../../model/types'
import { ROUND_POINTS } from './measures'
import { roundOf } from './round'

/** The corners of a box 1,000 wide, 100 high and 500 deep whose origin is one bottom corner. */
const MODEL: Vec3[] = [0, 1000].flatMap((x) => [0, 100].flatMap((y) => [0, 500].map((z) => ({ x, y, z }))))

/** A point turned by that angle about the upright axis through `middle`, as three turns a thing by `rotation.y`. */
function turned(point: Vec3, middle: readonly number[], angle: number): Vec3 {
  const [x, z] = [point.x - middle[0], point.z - middle[2]]
  return { x: middle[0] + x * Math.cos(angle) + z * Math.sin(angle), y: point.y, z: middle[2] - x * Math.sin(angle) + z * Math.cos(angle) }
}

describe('the upright round that holds a turning model', () => {
  it('stands through the middle of the model’s box, as high as the box, with 16 points at its foot and 16 at its head', () => {
    const round = roundOf(MODEL)
    expect(ROUND_POINTS).toBe(16)
    expect(round.middle).toEqual([500, 50, 250])
    expect(round.height).toBe(100)
    expect(round.points).toHaveLength(32)
    expect(round.points.filter((point) => point.y === 0)).toHaveLength(16)
    expect(round.points.filter((point) => point.y === 100)).toHaveLength(16)
    for (const point of round.points) expect(Math.hypot(point.x - 500, point.z - 250)).toBeCloseTo(round.radius)
  })

  it('its points stand 2 per cent farther out than the farthest corner swings: the lines between them pass outside the swing', () => {
    const round = roundOf(MODEL)
    const swing = Math.hypot(500, 250)
    expect(round.radius / swing).toBeCloseTo(1.0196, 4)
    expect(round.radius * Math.cos(Math.PI / ROUND_POINTS)).toBeCloseTo(swing)
  })

  it('at every angle of a full turn every corner of the model lies inside the round', () => {
    const round = roundOf(MODEL)
    const foot = round.points.slice(0, ROUND_POINTS)
    for (let degrees = 0; degrees < 360; degrees++)
      for (const corner of MODEL) {
        const at = turned(corner, round.middle, (-degrees * Math.PI) / 180)
        expect(at.y).toBeGreaterThanOrEqual(0)
        expect(at.y).toBeLessThanOrEqual(100)
        // On the inner side of every line between two neighbours of the ring.
        const sides = foot.map((from, i) => {
          const to = foot[(i + 1) % ROUND_POINTS]
          return (to.x - from.x) * (at.z - from.z) - (to.z - from.z) * (at.x - from.x)
        })
        expect(sides.every((side) => side <= 1e-6) || sides.every((side) => side >= -1e-6)).toBe(true)
      }
  })
})
