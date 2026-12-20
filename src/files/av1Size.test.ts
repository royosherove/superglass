import { describe, expect, it } from 'vitest'
import { av1Picture, av1Unit } from '../art/testing/madePhotos'
import { bitsOf, codedSizes } from './av1Size'

/** The sizes that the units of these bytes code, walked to `to`. */
const sizes = (units: number[], to = units.length) => {
  const bytes = Uint8Array.from(units)
  return codedSizes((offset, length) => bytes.subarray(offset, offset + length), 0, to)
}

/** What a header says behind which no frame says a size of its own: its frame is of its size. */
const still = (width: number, height: number) => ({ size: { width, height }, frame: { width, height } })

const PICTURE = av1Picture(64, 48)
const SIZE = still(64, 48)

describe('the pictures that a row of AV1 units codes', () => {
  it('are one for each sequence header, each of the size that the header says', () => {
    expect(sizes(av1Picture(640, 480))).toEqual([still(640, 480)])
    expect(sizes([...av1Picture(1, 1), ...av1Picture(65_536, 65_536)])).toEqual([still(1, 1), still(65_536, 65_536)])
    expect(sizes([])).toEqual([])
  })

  it('are answered behind the short header of a still picture in however many bits: no frame says a size of its own there', () => {
    expect(sizes(av1Picture(640, 480, { spareBits: 4 }))).toEqual([still(640, 480)])
  })

  it('are answered behind a long header with the largest frame that its bits can say: two to their count a side, in however many bits', () => {
    for (const side of [1, 2, 3, 64, 65, 2049, 8_193, 16_384]) {
      const size = { width: side, height: side }
      // In the fewest bits: the next power of two from the side.
      const fewest = 2 ** Math.max(1, Math.ceil(Math.log2(side)))
      expect(sizes(av1Picture(side, side, { full: true }))).toEqual([{ size, frame: { width: fewest, height: fewest } }])
      expect(sizes(av1Picture(side, side, { full: true, spareBits: 1 }))).toEqual([{ size, frame: { width: 2 * fewest, height: 2 * fewest } }])
    }
    expect(sizes(av1Picture(96, 64, { full: true }))).toEqual([{ size: { width: 96, height: 64 }, frame: { width: 128, height: 64 } }])
  })

  it('are none behind a long header that says timing, as a film’s does', () => {
    // Three bits of profile, no still picture, the long header, then the flag of timing.
    expect(sizes(av1Unit(1, [0b0000_0100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull()
  })

  it('are read through a unit with a byte of extension, a length written in more bytes than it needs, and a last unit that says no length', () => {
    expect(sizes([0x16, 0, 0, ...PICTURE])).toEqual([SIZE])
    expect(sizes([0x12, 0x80, 0, ...PICTURE])).toEqual([SIZE])
    expect(sizes([...PICTURE, 0x30, 1, 2, 3])).toEqual([SIZE])
  })

  it('are none where the row is not followed to its end: a head beyond the bytes, a length beyond the end, a length that is cut, a header that is cut', () => {
    expect(sizes(PICTURE, PICTURE.length + 1)).toBeNull()
    expect(sizes(PICTURE, PICTURE.length - 1)).toBeNull()
    expect(sizes([...PICTURE, 0x12, 0x80])).toBeNull()
    expect(sizes(av1Unit(1, [0b0001_1000]))).toBeNull()
  })

  it('are none of a row of more units than are stepped over: 64', () => {
    const marks = (count: number): number[] => Array.from({ length: count }, () => av1Unit(2, [])).flat()
    expect(sizes([...marks(61), ...PICTURE])).toEqual([SIZE])
    expect(sizes([...marks(62), ...PICTURE])).toBeNull()
  })
})

describe('the numbers of a header, bit by bit', () => {
  it('are read the first bit of a byte first, and are none from where the bytes end', () => {
    const bits = bitsOf(Uint8Array.from([0b1010_0000, 0xff]))
    expect([bits(1), bits(3), bits(12), bits(1), bits(0)]).toEqual([1, 2, 0x0ff, NaN, NaN])
  })
})
