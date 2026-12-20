/**
 * The pictures that are coded in AV1 in a stretch of bytes, as an item of an AVIF holds them: a row of units,
 * each with its kind and its length in its head. A sequence header among them says how large the frames behind
 * it are, and whoever decodes the stretch lays a picture of a frame's size, whatever the boxes around it say.
 *
 * Heads alone are read: a unit is stepped over by the length that it says, so a frame of megabytes costs a few
 * bytes. Nothing is answered for a stretch that cannot be followed to its end.
 */

import type { ByteReader, PictureSaid } from './pictureSize'

/** The kind of unit that is a sequence header. */
const SEQUENCE_HEADER = 1

/** The most units of one stretch that are stepped over: a still picture holds two or three. */
const MOST_UNITS = 64

/** The bytes of a unit's head at the most: its first byte, one of extension, and its length in eight. */
const HEAD_BYTES = 10

/** As much of a sequence header as stands before the end of its size, where it names as many operating points as it may. */
const SIZE_BYTES = 100

/**
 * The numbers of a header, one after another, each in so many bits, the first bit of a byte first. Where the
 * bytes end before a number does, that number and every later one is none (NaN).
 */
export function bitsOf(bytes: Uint8Array): (count: number) => number {
  let at = 0
  return (count) => {
    if (!(at + count <= bytes.length * 8)) {
      at = Infinity
      return NaN
    }
    let value = 0
    for (let n = 0; n < count; n++, at++) value = value * 2 + ((bytes[at >> 3] >> (7 - (at & 7))) & 1)
    return value
  }
}

/**
 * What a sequence header says for its frames: after its profile and its flags stand the counts of bits of the
 * width and of the height, then the two numbers, each one less than the size.
 *
 * Behind the short header of a still picture no frame can say a size of its own: the picture that is decoded is
 * of this size. Behind the long header a frame may say its own, in those counts of bits. The format holds it
 * under the header's size, and a decoder may lay it all the same; so the largest frame there is two to the count
 * of bits a side, whatever the header's own size is. A frame can say no more than that: a bound that is asked
 * of it leaves nothing over. A long header that says timing, as a film's does, answers nothing.
 */
function headerSize(header: Uint8Array): PictureSaid | null {
  const bits = bitsOf(header)
  // The profile in three bits, then whether the picture is a still one.
  bits(4)
  const short = bits(1) === 1
  if (short) {
    // The level.
    bits(5)
  } else {
    if (bits(1) !== 0) return null
    const delays = bits(1) === 1
    const points = bits(5) + 1
    for (let point = 0; point < points; point++) {
      // The layers of this operating point, then its level, with a tier above the seventh.
      bits(12)
      if (bits(5) > 7) bits(1)
      if (delays && bits(1) === 1) bits(4)
    }
  }
  const widthBits = bits(4) + 1
  const heightBits = bits(4) + 1
  const width = bits(widthBits) + 1
  const height = bits(heightBits) + 1
  if (Number.isNaN(width + height)) return null
  const size = { width, height }
  return { size, frame: short ? size : { width: 2 ** widthBits, height: 2 ** heightBits } }
}

/**
 * The length that a unit says from `at` in its head: seven bits a byte, the least first, in eight bytes at the
 * most, with how many bytes say it. Null where the head ends within it.
 */
function lengthSaid(head: Uint8Array, at: number): { length: number; bytes: number } | null {
  let length = 0
  for (let n = 0; n < 8 && at + n < head.length; n++) {
    const byte = head[at + n]
    length += (byte & 0x7f) * 2 ** (7 * n)
    if (byte < 0x80) return { length, bytes: n + 1 }
  }
  return null
}

/**
 * What every picture says that the units from `from` to `to` code: one for each sequence header among them.
 * Null where the row cannot be followed to `to`: the head of a unit is not within the bytes that are read, a
 * unit says a length beyond `to`, more units stand in the row than are stepped over, or a sequence header
 * answers no size.
 */
export function codedSizes(read: ByteReader, from: number, to: number): PictureSaid[] | null {
  const sizes: PictureSaid[] = []
  let offset = from
  for (let unit = 0; offset < to; unit++) {
    const head = read(offset, HEAD_BYTES)
    if (unit === MOST_UNITS || head.length === 0) return null
    // Behind the first byte: one more where the unit says an extension, then its length where it says one; else it reaches to the end.
    const holds = offset + 1 + ((head[0] >> 2) & 1)
    const said = head[0] & 0x02 ? lengthSaid(head, holds - offset) : { length: to - holds, bytes: 0 }
    if (!said) return null
    const begins = holds + said.bytes
    if (!(said.length >= 0 && begins + said.length <= to)) return null
    if (((head[0] >> 3) & 0x0f) === SEQUENCE_HEADER) {
      const size = headerSize(read(begins, Math.min(said.length, SIZE_BYTES)))
      if (!size) return null
      sizes.push(size)
    }
    offset = begins + said.length
  }
  return sizes
}
