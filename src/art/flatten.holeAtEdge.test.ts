import { describe, expect, it } from 'vitest'
import { flattenPath, ringArea, toRegions } from './flatten'
import { parseArtwork } from './parse'
import { buildRelief } from './relief'

/** Which ring is a hole where the two touch: a corner on the line of the other says nothing of which side it lies on. */

const HOUSE = 'M0 0H80V60H0Z'
const shape = (d: string, rule?: 'nonzero'): number[] => toRegions(flattenPath(d), rule).map(({ holes }) => holes.length)

it.each([
  ['a door on the bottom edge', 'M30 60V20H50V60Z', 'M30 60H50V20H30Z'],
  ['a door that is a rounding past the edge', 'M30 60.004V20H50V60.004Z', 'M30 60.004H50V20H30Z'],
  ['a window in the corner', 'M0 0V20H20V0Z', 'M0 0V20H20V0Z'],
])('cuts %s out of a house, by either rule', (_what, evenodd, against) => {
  expect(shape(HOUSE + evenodd)).toEqual([1])
  expect(shape(HOUSE + against, 'nonzero')).toEqual([1])
})

it('leaves a shed beside a house a shape of its own', () => {
  expect(shape(`${HOUSE}M80 60V30H99V60Z`)).toEqual([0, 0])
})

describe('a picture that lies flat, given depth', () => {
  const regions = (d: string, more = '') => buildRelief(parseArtwork(`<svg viewBox="0 0 80 60"><path fill="#336699" fill-rule="evenodd" ${more} d="${d}"/></svg>`).artwork!, { width: 80, depth: 60, height: 10 }).layers[0].regions
  const area = (ring: { x: number; z: number }[]): number => Math.abs(ringArea(ring.map(({ x, z }) => ({ x, y: z }))))

  it('has no wall across a door on its edge', () => {
    const [house, ...more] = regions(`${HOUSE}M30 60V20H50V60Z`)
    expect([more.length, house.holes.length]).toEqual([0, 0])
    expect(area(house.outer)).toBeCloseTo(80 * 60 - 20 * 40, 1)
  })

  it('leaves a window alone whose own line touches itself: only a hole that meets another ring is opened', () => {
    expect(regions(`${HOUSE}M30 40V20H50V40L40 20Z`).map(({ holes }) => holes.length)).toEqual([1])
    expect(regions(`${HOUSE}M20 60V20H40V60L30 20Z`).map(({ holes }) => holes.length)).toEqual([0, 0])
  })

  it('keeps a window that touches nothing as a hole, and a door that a line runs across', () => {
    expect(regions(`${HOUSE}M30 40V20H50V40Z`).map(({ holes }) => holes.length)).toEqual([1])
    expect(regions(`${HOUSE}M30 60V20H50V60Z`, 'stroke="#000000" stroke-width="2"').map(({ holes }) => holes.length)).toEqual([1])
  })
})
