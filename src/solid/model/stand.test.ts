import { describe, expect, it } from 'vitest'
import { standOf } from './stand'
import type { Triple, Up } from './stand'
import { bodyOfStored, LATTICE, writeStored } from './stored'

/** The corners as they stand, written as a form and read back: what a drawing would show. */
function stood(corners: number[], low: Triple, high: Triple, up: Up): Float32Array {
  const stand = standOf(low, high, up)!
  const laid = new Uint16Array(corners.length)
  for (let at = 0; at < corners.length; at += 3) stand.lay(corners[at], corners[at + 1], corners[at + 2], laid, at)
  return bodyOfStored(writeStored({ corners: laid, box: stand.box, had: corners.length / 9 }))!.positions
}

const near = (numbers: ArrayLike<number>, wanted: number[]): void => {
  expect(numbers).toHaveLength(wanted.length)
  wanted.forEach((number, at) => expect(numbers[at]).toBeCloseTo(number, 4))
}

describe('how a model stands', () => {
  // A printer's part: 4 wide (x), 2 from the front of the bed to its back (y), 1 tall (z).
  const low: Triple = [10, 20, 30]
  const high: Triple = [14, 22, 31]

  it('turns a file with Z up: its top is up and the front of the bed faces the reader', () => {
    const stand = standOf(low, high, 'z')!
    expect(stand.box).toEqual([1, 0.5, 0.25])
    // Right, front of the bed, top; then left, back of the bed, bottom; then any third corner.
    const positions = stood([14, 20, 31, 10, 22, 30, 12, 21, 30], low, high, 'z')
    near(positions, [0.5, 0.25, 0.25, -0.5, 0, -0.25, 0, 0, 0])
  })

  it('turns and never mirrors: the three axes keep their hand', () => {
    const origin: Triple = [0, 0, 0]
    const positions = stood([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1], origin, [1, 1, 1], 'z')
    const from = Array.from(positions.subarray(0, 3))
    const axis = (corner: number): number[] => from.map((start, at) => positions[3 * corner + at] - start)
    const [x, y, z] = [axis(1), axis(2), axis(4)]
    const hand = x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0])
    expect(hand).toBeCloseTo(1, 3)
  })

  it('leaves a source with y up as it is', () => {
    const positions = stood([14, 20, 31, 10, 22, 30, 12, 21, 30], low, high, 'y')
    // 4 wide, 2 tall, 1 deep: the longest side is 1.
    near(positions, [0.5, 0, 0.125, -0.5, 0.5, -0.125, 0, 0.25, -0.125])
  })

  it('stands the lowest point on 0 and the middle of the base at the origin', () => {
    const positions = stood([10, 20, 30, 14, 22, 31, 14, 20, 30], low, high, 'z')
    const along = (axis: number): number[] => [0, 1, 2].map((corner) => positions[3 * corner + axis])
    expect(Math.min(...along(1))).toBe(0)
    expect(Math.min(...along(0))).toBeCloseTo(-Math.max(...along(0)), 4)
    expect(Math.min(...along(2))).toBeCloseTo(-Math.max(...along(2)), 4)
  })

  it('gives a sheet with no height a thousandth of its longest side, and lays it on the base', () => {
    const stand = standOf([0, 0, 5], [8, 4, 5], 'z')!
    expect(stand.box).toEqual([1, 0.5, 0.001])
    const positions = stood([0, 0, 5, 8, 0, 5, 8, 4, 5], [0, 0, 5], [8, 4, 5], 'z')
    expect([positions[1], positions[4], positions[7]]).toEqual([0, 0, 0])
  })

  it('gives a sheet with no width a thousandth of its longest side, and stands it in the middle', () => {
    const stand = standOf([3, 0, 0], [3, 4, 8], 'z')!
    expect(stand.box).toEqual([0.001, 0.5, 1])
    const positions = stood([3, 0, 0, 3, 4, 0, 3, 4, 8], [3, 0, 0], [3, 4, 8], 'z')
    for (const corner of [0, 3, 6]) expect(Math.abs(positions[corner])).toBeLessThan(1 / LATTICE)
  })

  it('has nothing to stand where every corner is one point', () => {
    expect(standOf([2, 2, 2], [2, 2, 2], 'z')).toBeNull()
  })

  it('stands a model 5,000,000 of its own units long as it stands a small one', () => {
    const [tall, far]: [Triple, Triple] = [
      [0, 0, 0],
      [5_000_000, 2_500_000, 1_250_000],
    ]
    expect(standOf(tall, far, 'z')!.box).toEqual([1, 0.5, 0.25])
    near(stood([5_000_000, 0, 1_250_000, 0, 2_500_000, 0, 2_500_000, 1_250_000, 0], tall, far, 'z'), [0.5, 0.25, 0.25, -0.5, 0, -0.25, 0, 0, 0])
  })

  it('stands a model whose corners are as far apart as 32 bits can say', () => {
    const [low32, high32]: [Triple, Triple] = [
      [-3e38, -3e38, -3e38],
      [3e38, 3e38, 3e38],
    ]
    expect(standOf(low32, high32, 'z')!.box).toEqual([1, 1, 1])
    near(stood([-3e38, -3e38, -3e38, 3e38, 3e38, 3e38, 0, 0, 0], low32, high32, 'z'), [-0.5, 0, 0.5, 0.5, 1, -0.5, 0, 0.5, 0])
  })
})
