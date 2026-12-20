/**
 * A picture's size in pixels, read from its own first bytes: where the command line and the server run there is
 * no decoder, and a PNG, a JPEG, a GIF, a WebP and a BMP each say their size in their head, a file of boxes (an
 * AVIF) in a box of its properties and in the head of the picture that is coded in it.
 *
 * ONE reader for everybody who asks before a picture is drawn: the server and the page for the bound of a
 * message's picture, the command line for a shape's footprint, and the exporters, which hand in a reader of
 * their own over a data address (src/export/flat/pictureSize.ts) so that a large picture is never made whole.
 */

import { bitsOf, codedSizes } from './av1Size'

export interface PictureSize {
  width: number
  height: number
}

/**
 * What the first bytes of a picture say: its size, and the largest frame that a decoder may lay of them. The two
 * differ for a file of boxes behind whose header a frame may say a size of its own (./av1Size.ts). A proportion
 * and a footprint are of the size; a bound of pixels is asked of the frame.
 */
export interface PictureSaid {
  size: PictureSize
  frame: PictureSize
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

/** How many segments of a JPEG, blocks of a GIF and boxes of one row of a file of boxes are stepped over in search of a size: a file of more says none. */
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
 * length of 1 is written in eight bytes behind the kind, a length of 0 reaches to the end of the row. The file's
 * own row says no end (`to` is infinite) and ends where the bytes do.
 *
 * Null for a row that is not walked to the end that it says: it holds more boxes than are stepped over, a box
 * says a length shorter than its own head or longer than the row, or the bytes that are read end within it. What
 * stands behind such a cut was not seen, so what stands before it answers for nothing.
 */
function boxesIn(read: ByteReader, from: number, to: number): Box[] | null {
  const boxes: Box[] = []
  let offset = from
  for (let step = 0; offset < to; step++) {
    const head = read(offset, 16)
    if (head.length < 8) return to === Infinity ? boxes : null
    const short = be32(head, 0)
    const body = short === 1 ? 16 : 8
    const length = short === 1 ? (head.length < 16 ? 0 : be32(head, 8) * 2 ** 32 + be32(head, 12)) : short === 0 ? to - offset : short
    if (step === MOST_STEPS || length < body || offset + length > to) return null
    boxes.push({ head, from: offset + body, to: offset + length })
    offset += length
  }
  // The head of the last box was read; where the row's last byte was not, the bytes end within what that box holds.
  return to === Infinity || read(to - 1, 1).length === 1 ? boxes : null
}

/** The one box of that kind among the boxes of a row; null where the row holds none, and where it holds several: readers differ in which they take. */
function oneOf(boxes: Box[] | null, kind: string): Box | null {
  const found = boxes?.filter((box) => says(box.head, 4, kind)) ?? []
  return found.length === 1 ? found[0] : null
}

/** Where an item of a file of boxes stands: its number, and its one stretch of bytes; `inFile` where the stretch is counted from the beginning of this file. */
interface Place {
  item: number
  inFile: boolean
  from: number
  to: number
}

/** The most items of one file that are followed: a still picture holds a handful (its colours, how see-through it is, a small copy, what a camera noted). */
const MOST_ITEMS = 64

/** The counts of bytes in which the box of places may write an offset or a length. */
const PLACE_BYTES = [0, 4, 8]

/**
 * Where the items of a file of boxes stand, as its box of places (`iloc`) says. Null where the box is none of
 * its three versions or ends early, where it places more items than are followed, and where an item stands in
 * several stretches or in one without a length, which reaches to wherever the file ends.
 */
function placesOf(read: ByteReader, box: Box | null): Place[] | null {
  if (!box) return null
  const bits = bitsOf(read(box.from, box.to - box.from))
  const version = bits(8)
  bits(24)
  const [offsetBytes, lengthBytes, baseBytes, indexBytes] = [bits(4), bits(4), bits(4), bits(4)]
  const wide = version === 2 ? 32 : 16
  const count = bits(wide)
  if (!(version <= 2 && count <= MOST_ITEMS) || ![offsetBytes, lengthBytes, baseBytes, indexBytes].every((bytes) => PLACE_BYTES.includes(bytes))) return null
  const places: Place[] = []
  for (let n = 0; n < count; n++) {
    const item = bits(wide)
    // From the second version on: what the offsets are counted from; nought is the beginning of the file.
    const method = version === 0 ? 0 : bits(16) & 0x0f
    const file = bits(16)
    const base = bits(8 * baseBytes)
    const stretches = bits(16)
    if (version > 0) bits(8 * indexBytes)
    const from = base + bits(8 * offsetBytes)
    const length = bits(8 * lengthBytes)
    if (!(stretches === 1 && length > 0)) return null
    places.push({ item, inFile: method === 0 && file === 0, from, to: from + length })
  }
  return places
}

/**
 * The kind of each item of a file of boxes by its number, as the entries of its box of items (`iinf`) say in
 * their second or third version. Null where an entry is of another version or ends early, where the row of
 * entries is not walked to its end, and where two entries name one item.
 */
function kindsOf(read: ByteReader, box: Box | null): Map<number, string> | null {
  if (!box) return null
  // Behind the four bytes of the version stands the count of entries: in two bytes in the first version, in four from then on.
  const entries = boxesIn(read, box.from + (read(box.from, 1)[0] === 0 ? 6 : 8), box.to)
  if (!entries) return null
  const kinds = new Map<number, string>()
  for (const entry of entries) {
    const said = read(entry.from, 14)
    // An item's number is written in four bytes in the third version, in two before; behind it and two bytes of protection stand the four letters of the kind.
    const wide = said[0] === 3 ? 4 : 2
    const item = wide === 4 ? be32(said, 4) : be16(said, 4)
    if (!says(entry.head, 4, 'infe') || !(said[0] === 2 || said[0] === 3) || said.length < 10 + wide || kinds.has(item)) return null
    kinds.set(item, String.fromCharCode(...said.subarray(6 + wide, 10 + wide)))
  }
  return kinds
}

/** The kind of item that holds a picture coded in AV1. */
const CODED = 'av01'

/** The kinds of item that hold no pixels: what a camera noted, and a description. */
const NO_PIXELS = ['Exif', 'mime']

/**
 * What every picture says that is coded in the items of a file of boxes, whichever of them a browser decodes:
 * a file cannot hide a large picture behind a small first one. `held`: the boxes of its meta box. Null where an
 * item cannot be followed: it is of a kind that is not known (a picture laid of tiles is decoded tile by tile),
 * it is named by no entry, its bytes do not stand in this file, or its units do not lead to a sequence header and
 * to its end (./av1Size.ts); and where the file holds no coded picture at all.
 */
function codedIn(read: ByteReader, held: Box[] | null): PictureSaid[] | null {
  const places = placesOf(read, oneOf(held, 'iloc'))
  const kinds = kindsOf(read, oneOf(held, 'iinf'))
  if (!places || !kinds) return null
  const sizes: PictureSaid[] = []
  for (const place of places) {
    const kind = kinds.get(place.item)
    if (kind !== undefined && NO_PIXELS.includes(kind)) continue
    const coded = kind === CODED && place.inFile ? codedSizes(read, place.from, place.to) : null
    if (!coded || coded.length === 0) return null
    sizes.push(...coded)
  }
  return sizes.length > 0 ? sizes : null
}

/** The sizes that the boxes of a row of properties say (`ispe`): behind the four bytes of its version each holds the width, then the height. */
function sizesSaid(read: ByteReader, properties: Box[]): PictureSize[] {
  const sizes: PictureSize[] = []
  for (const box of properties) {
    const said = says(box.head, 4, 'ispe') ? read(box.from, 12) : null
    const size = said && said.length === 12 ? sized(be32(said, 4), be32(said, 8)) : null
    if (size) sizes.push(size)
  }
  return sizes
}

/** The brand that a still AVIF names first. */
const STILL_BRAND = 'avif'

/** The size of the most pixels among these. */
const largest = (sizes: PictureSize[]): PictureSize => sizes.reduce((most, size) => (size.width * size.height > most.width * most.height ? size : most))

/**
 * The most pixels that a browser decodes of a file of boxes (an AVIF): the largest of what the boxes of its
 * properties say and of the pictures that are coded in its items, as their headers say them and as a frame
 * behind a header may. A box may say less than is coded, and a browser decodes what is coded: whole, though it
 * shows a part or a smaller copy.
 *
 * Null wherever the file cannot be followed to that answer: a row of its boxes or one of its items is not, it
 * holds two boxes where a file holds one, or it may be read as a sequence, of which every picture says its own
 * size: it names another brand first, or holds a box of tracks.
 */
function boxesSaid(read: ByteReader): PictureSaid | null {
  const file = boxesIn(read, 0, Infinity)
  if (!file || !says(read(0, 12), 8, STILL_BRAND) || file.some((box) => says(box.head, 4, 'moov'))) return null
  const meta = oneOf(file, 'meta')
  // What a meta box holds stands behind the four bytes of its version; one without a length reaches to wherever the file ends.
  const held = meta && meta.to < Infinity ? boxesIn(read, meta.from + 4, meta.to) : null
  const properties = oneOf(held, 'iprp')
  const list = properties && oneOf(boxesIn(read, properties.from, properties.to), 'ipco')
  const said = list && boxesIn(read, list.from, list.to)
  const coded = codedIn(read, held)
  if (!said || !coded) return null
  const boxed = sizesSaid(read, said)
  return { size: largest([...boxed, ...coded.map((picture) => picture.size)]), frame: largest([...boxed, ...coded.map((picture) => picture.frame)]) }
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

/** A picture whose frame is of the size that its head says: every kind but a file of boxes. */
const ofOneSize = (size: PictureSize | null): PictureSaid | null => size && { size, frame: size }

/**
 * What the picture behind a reader says of itself: the size of a PNG, of a JPEG (as stored: a turn that a
 * camera's note asks for is not applied), of a GIF, of a WebP and of a BMP, and the most that a browser decodes
 * of a file of boxes, with the largest frame that it may lay. Null for anything else, for a head that is cut
 * short, for one that names no size and for a file of boxes that cannot be followed to its coded picture.
 */
export function saidRead(read: ByteReader): PictureSaid | null {
  const head = read(0, 32)
  const kind = kindRead(head)
  return kind && READ[kind].said(read, head)
}

/** The kinds of picture whose first bytes are read here, in the order in which a head is asked for them. */
export const KINDS_READ = ['png', 'jpeg', 'gif', 'webp', 'bmp', 'boxes'] as const

export type PictureKind = (typeof KINDS_READ)[number]

/** How a file of one kind begins, and what such a file says of itself: `head` is its first 32 bytes. */
interface Reading {
  begins(head: Uint8Array): boolean
  said(read: ByteReader, head: Uint8Array): PictureSaid | null
}

const READ: Record<PictureKind, Reading> = {
  png: { begins: (head) => head[0] === 0x89 && says(head, 1, 'PNG'), said: (_, head) => ofOneSize(pngSize(head)) },
  jpeg: { begins: (head) => head.length >= 4 && head[0] === 0xff && head[1] === 0xd8, said: (read) => ofOneSize(jpegSize(read)) },
  gif: { begins: (head) => says(head, 0, 'GIF8'), said: (read) => ofOneSize(gifSize(read)) },
  webp: { begins: (head) => says(head, 0, 'RIFF') && says(head, 8, 'WEBP'), said: (_, head) => ofOneSize(webpSize(head)) },
  bmp: { begins: (head) => says(head, 0, 'BM'), said: (_, head) => ofOneSize(bmpSize(head)) },
  boxes: { begins: (head) => says(head, 4, 'ftyp'), said: boxesSaid },
}

/** The kind that a file's first bytes are read as, or null for a file of a kind that is not read here. */
export function kindRead(head: Uint8Array): PictureKind | null {
  return KINDS_READ.find((kind) => READ[kind].begins(head)) ?? null
}

/** The size that the picture behind a reader says of itself, as `saidRead` reads it: for a proportion, never for a bound. */
export function sizeRead(read: ByteReader): PictureSize | null {
  return saidRead(read)?.size ?? null
}

/** What bytes in hand say of themselves, as `saidRead` reads it. */
export function pictureSaid(bytes: Uint8Array): PictureSaid | null {
  return saidRead((offset, length) => bytes.subarray(offset, offset + length))
}

/** The size that bytes in hand say of themselves: for a proportion, never for a bound. */
export function pictureSize(bytes: Uint8Array): PictureSize | null {
  return pictureSaid(bytes)?.size ?? null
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
