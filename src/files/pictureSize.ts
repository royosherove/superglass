/**
 * A picture's size in pixels, read from its own first bytes: where the command line and the server run there is
 * no decoder, and a PNG, a JPEG, a GIF, a WebP and a BMP each say their size in their head, a file of boxes (an
 * AVIF) in a box of its properties.
 *
 * ONE reader for everybody who asks before a picture is drawn: the server and the page for the bound of a
 * message's picture, the command line for a shape's footprint, and the exporters, which hand in a reader of
 * their own over a data address (src/export/flat/pictureSize.ts) so that a large picture is never made whole.
 */

export interface PictureSize {
  width: number
  height: number
}

/** Reads up to `length` bytes of a picture from `offset`; fewer where the picture ends there. */
export type ByteReader = (offset: number, length: number) => Uint8Array

const sized = (width: number, height: number): PictureSize | null => (width > 0 && height > 0 ? { width, height } : null)

const le16 = (bytes: Uint8Array, at: number): number => bytes[at] | (bytes[at + 1] << 8)
const le24 = (bytes: Uint8Array, at: number): number => le16(bytes, at) | (bytes[at + 2] << 16)
const le32 = (bytes: Uint8Array, at: number): number => le16(bytes, at) | (le16(bytes, at + 2) << 16)
const be16 = (bytes: Uint8Array, at: number): number => (bytes[at] << 8) | bytes[at + 1]
const be32 = (bytes: Uint8Array, at: number): number => be16(bytes, at) * 0x10000 + be16(bytes, at + 2)
const says = (bytes: Uint8Array, at: number, letters: string): boolean => bytes.length >= at + letters.length && [...letters].every((letter, n) => bytes[at + n] === letter.charCodeAt(0))

/** A PNG's first chunk is IHDR: after the signature and the chunk's head stand its width and its height. */
function pngSize(head: Uint8Array): PictureSize | null {
  return head.length >= 24 && says(head, 12, 'IHDR') ? sized(be32(head, 16), be32(head, 20)) : null
}

/** How many segments of a JPEG, blocks of a GIF and boxes of one row of a file of boxes are stepped over in search of a size. */
const MOST_STEPS = 4000

/**
 * A JPEG is a row of segments, each with its length: the "start of frame" holds the height, then the width. It
 * follows any number of others, a fill byte may stand before a marker, and some markers stand alone. A marker
 * below C0 that does not stand alone is no segment of a picture's head: a reader that took the bytes behind it
 * for a length would be led to a frame that no decoder reads, so such a file says no size.
 */
function jpegSize(read: ByteReader): PictureSize | null {
  let offset = 2
  for (let step = 0; step < MOST_STEPS; step++) {
    const segment = read(offset, 9)
    if (segment.length < 4 || segment[0] !== 0xff) return null
    const marker = segment[1]
    if (marker === 0xff) {
      offset += 1
    } else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      offset += 2
    } else if (marker === 0xda || marker === 0xd9 || marker < 0xc0) {
      // The picture's own data, its end, or a marker no head has: no frame was announced.
      return null
    } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return segment.length >= 9 ? sized(be16(segment, 7), be16(segment, 5)) : null
    } else {
      const length = be16(segment, 2)
      if (length < 2) return null
      offset += 2 + length
    }
  }
  return null
}

/**
 * A GIF says its screen's size after its six letters, and each frame its own, with where it is laid. A browser
 * makes the screen as large as the far corner of a first frame that reaches beyond it, so that is the picture's
 * size; where the bytes end before a frame (a head that is cut short) the screen is what the picture says. A
 * file of more blocks before its first frame than are stepped over says no size: a browser walks on to the
 * frame, which may be of any size.
 */
function gifSize(read: ByteReader): PictureSize | null {
  const head = read(0, 13)
  if (head.length < 10) return null
  const screen = { width: le16(head, 6), height: le16(head, 8) }
  // After the screen: a table of colours where the screen says one, then blocks.
  let offset = 13 + (head[10] & 0x80 ? 3 * 2 ** ((head[10] & 0x07) + 1) : 0)
  let step = 0
  for (; step < MOST_STEPS; step++) {
    const block = read(offset, 9)
    // A frame: its left and its top, then its width and its height.
    if (block[0] === 0x2c && block.length >= 9) return sized(Math.max(screen.width, le16(block, 1) + le16(block, 5)), Math.max(screen.height, le16(block, 3) + le16(block, 7)))
    // Anything but a block of another kind (its mark, its label, then its data in pieces): the end, or no GIF's block.
    if (block[0] !== 0x21 || block.length < 3) break
    offset += 2
    // Each piece says its length before it; a piece of nought ends the block.
    for (let piece = block[2]; piece > 0 && step < MOST_STEPS; step++) {
      offset += 1 + piece
      piece = read(offset, 1)[0] ?? 0
    }
    offset += 1
  }
  return step < MOST_STEPS ? sized(screen.width, screen.height) : null
}

/** A WebP says its size in the head of its first part: lossy, lossless or extended. */
function webpSize(head: Uint8Array): PictureSize | null {
  if (head.length < 30) return null
  if (says(head, 12, 'VP8 ')) return head[23] === 0x9d && head[24] === 0x01 && head[25] === 0x2a ? sized(le16(head, 26) & 0x3fff, le16(head, 28) & 0x3fff) : null
  if (says(head, 12, 'VP8L')) {
    if (head[20] !== 0x2f) return null
    return sized(1 + (((head[22] & 0x3f) << 8) | head[21]), 1 + (((head[24] & 0x0f) << 10) | (head[23] << 2) | (head[22] >> 6)))
  }
  if (says(head, 12, 'VP8X')) return sized(1 + le24(head, 24), 1 + le24(head, 27))
  return null
}

/** One box of a file of boxes: its first bytes, with its kind behind its length, and where what it holds begins and ends. */
interface Box {
  head: Uint8Array
  from: number
  to: number
}

/**
 * The boxes that stand in a row from `from` to `to`. Each says its length before the four letters of its kind: a
 * length of 1 is written in eight bytes behind the kind, a length of 0 reaches to the end of the row. The row
 * ends at a box that says a length shorter than its own head, and after as many boxes as are stepped over.
 */
function boxesIn(read: ByteReader, from: number, to: number): Box[] {
  const boxes: Box[] = []
  let offset = from
  for (let step = 0; step < MOST_STEPS && offset < to; step++) {
    const head = read(offset, 16)
    if (head.length < 8) break
    const short = be32(head, 0)
    const body = short === 1 ? 16 : 8
    const length = short === 1 ? (head.length < 16 ? 0 : be32(head, 8) * 2 ** 32 + be32(head, 12)) : short === 0 ? to - offset : short
    if (length < body) break
    boxes.push({ head, from: offset + body, to: Math.min(to, offset + length) })
    offset += length
  }
  return boxes
}

/** The first box of that kind in a row of boxes; null where the row holds none. */
function boxOf(read: ByteReader, from: number, to: number, kind: string): Box | null {
  return boxesIn(read, from, to).find((box) => says(box.head, 4, kind)) ?? null
}

/**
 * A file of boxes (an AVIF, a HEIC) says the size of its coded picture in a box among its properties: the
 * largest where several say one, as a picture that is laid of tiles says the tiles' too. A browser may show a
 * part of the picture alone and answer that part's size: it decodes the coded picture whole.
 */
function boxesSize(read: ByteReader): PictureSize | null {
  const meta = boxOf(read, 0, Infinity, 'meta')
  // What a meta box holds stands behind the four bytes of its version.
  const properties = meta && boxOf(read, meta.from + 4, meta.to, 'iprp')
  const held = properties && boxOf(read, properties.from, properties.to, 'ipco')
  if (!held) return null
  let largest: PictureSize | null = null
  for (const box of boxesIn(read, held.from, held.to)) {
    if (!says(box.head, 4, 'ispe')) continue
    // Behind the four bytes of its version: the width, then the height.
    const said = read(box.from, 12)
    const size = said.length < 12 ? null : sized(be32(said, 4), be32(said, 8))
    if (size && (!largest || size.width * size.height > largest.width * largest.height)) largest = size
  }
  return largest
}

/** The length of a BMP's oldest header, in which the width and the height are 16 bits each. */
const BMP_OLD_HEADER = 12

/**
 * A BMP says its width and its height after its file's head, in a header that says its own length first; a
 * height below nought is a picture written from its top.
 */
function bmpSize(head: Uint8Array): PictureSize | null {
  if (head.length < 26) return null
  return le32(head, 14) === BMP_OLD_HEADER ? sized(le16(head, 18), le16(head, 20)) : sized(le32(head, 18), Math.abs(le32(head, 22)))
}

/**
 * The size the picture behind a reader says of itself: a PNG's, a JPEG's (as stored: a turn that a camera's note
 * asks for is not applied), a GIF's, a WebP's and a BMP's, and the coded picture's of a file of boxes. Null for
 * anything else, for a head that is cut short and for one that names no size.
 */
export function sizeRead(read: ByteReader): PictureSize | null {
  const head = read(0, 32)
  if (head[0] === 0x89 && says(head, 1, 'PNG')) return pngSize(head)
  if (head.length >= 4 && head[0] === 0xff && head[1] === 0xd8) return jpegSize(read)
  if (says(head, 0, 'GIF8')) return gifSize(read)
  if (says(head, 0, 'RIFF') && says(head, 8, 'WEBP')) return webpSize(head)
  if (says(head, 0, 'BM')) return bmpSize(head)
  if (says(head, 4, 'ftyp')) return boxesSize(read)
  return null
}

/** The size bytes in hand say of themselves, as `sizeRead` reads it. */
export function pictureSize(bytes: Uint8Array): PictureSize | null {
  return sizeRead((offset, length) => bytes.subarray(offset, offset + length))
}

const MAX_FOOTPRINT = 320
const MIN_FOOTPRINT = 48

/**
 * The footprint of the shape that shows a picture: the picture's proportions, at most 320 wide and 320 deep,
 * and not so small that an icon becomes a speck. The rule of a picture dropped on the page
 * (`imageFootprint` of src/commands/images.ts), for a picture that comes by its path.
 */
export function pictureFootprint(natural: PictureSize): { width: number; depth: number } {
  const longest = Math.max(natural.width, natural.height)
  const scale = longest > MAX_FOOTPRINT ? MAX_FOOTPRINT / longest : longest < MIN_FOOTPRINT ? MIN_FOOTPRINT / longest : 1
  return { width: Math.max(1, Math.round(natural.width * scale)), depth: Math.max(1, Math.round(natural.height * scale)) }
}
