/**
 * Photos as a case makes them: the first bytes of each kind, which say a size and hold no pixel. A browser tells
 * a photo by these bytes and would decode it at the size they say.
 */

/** Bytes that a file or a blob can be made of. */
type Bytes = Uint8Array<ArrayBuffer>

const ascii = (text: string): number[] => Array.from(text, (letter) => letter.charCodeAt(0))
const most16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff]
const most32 = (value: number): number[] => [...most16(value >>> 16), ...most16(value & 0xffff)]
export const least16 = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff]
const least24 = (value: number): number[] => [...least16(value & 0xffff), (value >> 16) & 0xff]
const least32 = (value: number): number[] => [...least16(value & 0xffff), ...least16(value >>> 16)]

/** The head of a PNG that says this size. */
export function pngHead(width: number, height: number): Bytes {
  return Uint8Array.from([0x89, ...ascii('PNG\r\n'), 0x1a, 0x0a, ...most32(13), ...ascii('IHDR'), ...most32(width), ...most32(height), 8, 6, 0, 0, 0])
}

/** The head of a GIF whose screen says this size. */
export function gifHead(width: number, height: number): Bytes {
  return Uint8Array.from([...ascii('GIF89a'), ...least16(width), ...least16(height), 0, 0, 0])
}

/** A GIF with a screen of 1 by 1 whose one frame, of this size a side, stands after so many empty blocks of another kind. */
export function gifFrameAfter(blocks: number, side: number): Bytes {
  return Uint8Array.from([...gifHead(1, 1), ...new Array<number[]>(blocks).fill([0x21, 0xfe, 0]).flat(), 0x2c, 0, 0, 0, 0, ...least16(side), ...least16(side), 0])
}

/** The head of a BMP that says this size. */
export function bmpHead(width: number, height: number): Bytes {
  return Uint8Array.from([...ascii('BM'), ...least32(0), ...least32(0), ...least32(54), ...least32(40), ...least32(width), ...least32(height), 1, 0, 24, 0])
}

/** A segment of a JPEG that a reader steps over: a comment that holds this many bytes. */
export function jpegComment(bytes = 0): number[] {
  return [0xff, 0xfe, ...most16(bytes + 2), ...new Array<number>(bytes).fill(0x20)]
}

/** The head of a JPEG whose frame says this size, after the segments that stand `before` it. */
export function jpegHead(width: number, height: number, before: number[] = []): Bytes {
  return Uint8Array.from([0xff, 0xd8, ...before, 0xff, 0xc0, ...most16(17), 8, ...most16(height), ...most16(width), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1])
}

/** The three kinds of a WebP, by the four letters of its first part: lossy, lossless and extended. */
export type WebpKind = 'VP8 ' | 'VP8L' | 'VP8X'

/** The head of a WebP of one kind that says this size. */
export function webpHead(kind: WebpKind, width: number, height: number): Bytes {
  const said = {
    'VP8 ': [0, 0, 0, 0x9d, 0x01, 0x2a, ...least16(width), ...least16(height)],
    VP8L: [0x2f, (width - 1) & 0xff, (((width - 1) >> 8) & 0x3f) | (((height - 1) & 0x03) << 6), ((height - 1) >> 2) & 0xff, ((height - 1) >> 10) & 0x0f, 0, 0, 0, 0, 0],
    VP8X: [0, 0, 0, 0, ...least24(width - 1), ...least24(height - 1)],
  }[kind]
  return Uint8Array.from([...ascii('RIFF'), ...least32(22), ...ascii('WEBP'), ...ascii(kind), ...least32(10), ...said])
}

/** The head of an AVIF: a row of boxes, of which the first says its own length, its kind and the brand of the file. Its size stands deep in a later box. */
export function avifHead(firstBox = 28, brand = 'avif'): Bytes {
  return Uint8Array.from([...most32(firstBox), ...ascii('ftyp'), ...ascii(brand), ...most32(0), ...ascii('avifmif1miaf')])
}

/** A box of a file of boxes: its length, the four letters of its kind, then what it holds. */
const box = (kind: string, ...holds: number[][]): number[] => {
  const body = holds.flat()
  return [...most32(8 + body.length), ...ascii(kind), ...body]
}

/** Numbers written bit by bit, each in so many bits, the first bit of a byte first; the last byte is filled with noughts. */
function bitsWritten(numbers: [value: number, bits: number][]): number[] {
  const bits = numbers.flatMap(([value, count]) => Array.from({ length: count }, (_, n) => Math.floor(value / 2 ** (count - 1 - n)) % 2))
  return Array.from({ length: Math.ceil(bits.length / 8) }, (_, n) => bits.slice(8 * n, 8 * n + 8).reduce((byte, bit, at) => byte | (bit << (7 - at)), 0))
}

/** A length as AV1 writes it: seven bits a byte, the least first, each byte but the last marked. */
const sevens = (value: number): number[] => (value < 0x80 ? [value] : [(value & 0x7f) | 0x80, ...sevens(value >> 7)])

/** A unit of AV1: its kind, that it says its length, the length, then what it holds. */
export const av1Unit = (kind: number, holds: number[]): number[] => [(kind << 3) | 0x02, ...sevens(holds.length), ...holds]

/** The fewest bits that say a number up to this one. */
const bitsFor = (most: number): number => Math.max(1, Math.ceil(Math.log2(most + 1)))

/** How a case writes the sequence header of a picture coded in AV1. */
export interface Av1Header {
  /** The long header, behind which each frame may say a size of its own; else the short one of a still picture. */
  full?: boolean
  /** Bits more than the two numbers of the size need. */
  spareBits?: number
}

/**
 * A picture coded in AV1 as far as its size: a mark of time, a sequence header that says `width` by `height`,
 * then a frame of a few bytes.
 */
export function av1Picture(width: number, height: number, { full = false, spareBits = 0 }: Av1Header = {}): number[] {
  const across = bitsFor(width - 1) + spareBits
  const down = bitsFor(height - 1) + spareBits
  const size: [number, number][] = [[across - 1, 4], [down - 1, 4], [width - 1, across], [height - 1, down]]
  // The profile, then: a still picture with the short header and its level; or neither, no timing, no delay, one operating point and its level.
  const header = full ? bitsWritten([[0, 3], [0, 1], [0, 1], [0, 1], [0, 1], [0, 5], [0, 12], [0, 5], ...size]) : bitsWritten([[0, 3], [1, 1], [1, 1], [0, 5], ...size])
  return [...av1Unit(2, []), ...av1Unit(1, header), ...av1Unit(6, new Array<number>(16).fill(0))]
}

/** An item of an AVIF: the four letters of its kind, and its bytes. */
export interface AvifItem {
  kind: string
  holds: number[]
}

/** What a case writes into an AVIF beyond the size that its properties say. */
export interface AvifWritten {
  /** The picture that is coded in it, where it is another than its properties say, with how its header is written. */
  coded?: { width: number; height: number } & Av1Header
  /** The items that it holds besides its picture. */
  also?: AvifItem[]
  /** The bytes that a spare box holds among its properties, between the other sizes and the picture's own. */
  spare?: number
  /** The brand that it names first. */
  brand?: string
  /** Whether a box of tracks stands in it, as in a sequence. */
  track?: boolean
}

/**
 * An AVIF as far as its size: its properties say `width` by `height`, and so does the sequence header of the
 * picture that is coded in it, its first item. `shown`: the part of it, from its corner, that a browser shows and
 * answers as the picture's size. `more`: other sizes that its properties say, as those of the tiles of a picture
 * that is laid of several.
 */
export function avifOf(width: number, height: number, shown?: { width: number; height: number }, more: [number, number][] = [], written: AvifWritten = {}): Bytes {
  const { coded = { width, height }, also = [], spare = 0, brand, track = false } = written
  const size = (across: number, down: number): number[] => box('ispe', most32(0), most32(across), most32(down))
  const part = shown ? box('clap', most32(shown.width), most32(1), most32(shown.height), most32(1), most32(shown.width - width), most32(2), most32(shown.height - height), most32(2)) : []
  const free = spare > 0 ? box('free', new Array<number>(spare).fill(0)) : []
  const properties = box('iprp', box('ipco', ...more.map(([across, down]) => size(across, down)), free, size(width, height), part))
  const items: AvifItem[] = [{ kind: 'av01', holds: av1Picture(coded.width, coded.height, coded) }, ...also]
  const kinds = box('iinf', most32(0), most16(items.length), ...items.map((item, n) => box('infe', [2, 0, 0, 0], most16(n + 1), most16(0), ascii(item.kind), [0])))
  // Each item's number, the file it stands in, one stretch: where it begins, in four bytes, and its length in four.
  const places = (first: number): number[] => {
    let at = first
    const placed = items.map((item, n) => {
      const place = [...most16(n + 1), ...most16(0), ...most16(1), ...most32(at), ...most32(item.holds.length)]
      at += item.holds.length
      return place
    })
    return box('iloc', most32(0), [0x44, 0], most16(items.length), ...placed)
  }
  const meta = (first: number): number[] => box('meta', most32(0), box('hdlr', most32(0), most32(0), ascii('pict'), new Array<number>(13).fill(0)), places(first), kinds, properties)
  const head = avifHead(28, brand)
  const tracks = track ? box('moov') : []
  // The items stand behind the meta box in a box of their own, after the eight bytes of its head.
  const first = head.length + meta(0).length + tracks.length + 8
  return Uint8Array.from([...head, ...meta(first), ...tracks, ...box('mdat', ...items.map((item) => item.holds))])
}

/** The head of an icon file that holds one picture: its size is the picture's, which stands after the list. */
export function iconHead(): Bytes {
  return Uint8Array.from([0, 0, 1, 0, 1, 0, 16, 16, 0, 0, 1, 0, 32, 0, ...least32(64), ...least32(22)])
}

/** Each kind of photo whose first bytes say its size, by its name in a case's title. */
export const PHOTO_HEADS: ReadonlyArray<[string, (width: number, height: number) => Bytes]> = [
  ['a PNG', pngHead],
  ['a GIF', gifHead],
  ['a BMP', bmpHead],
  ['a JPEG', jpegHead],
  ['a lossy WebP', (width, height) => webpHead('VP8 ', width, height)],
  ['a lossless WebP', (width, height) => webpHead('VP8L', width, height)],
  ['an extended WebP', (width, height) => webpHead('VP8X', width, height)],
]

/** The base64 text of bytes. */
export function base64Of(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** The address of a photo of these bytes as a drawing holds it, under the type that it names. */
export function photoAddress(bytes: Uint8Array, type = 'image/png'): string {
  return `data:${type};base64,${base64Of(bytes)}`
}

/** The address with a blank behind every four letters of its body: every reader of base64 passes a blank, and no writer of an attribute changes one. */
export function blankEveryFour(address: string): string {
  const from = address.indexOf(',') + 1
  return address.slice(0, from) + address.slice(from).replace(/.{4}/g, '$& ')
}

/** A photo of so many bytes: the head of a PNG, and nothing after it. */
export function photoOfBytes(count: number): Bytes {
  const bytes = new Uint8Array(count)
  bytes.set(pngHead(64, 64))
  return bytes
}

/** A photo of 12,000 by 12,000: more pixels than a page draws, in 33 bytes. */
export const HUGE_PHOTO = photoAddress(pngHead(12_000, 12_000))

/** A photo of 10,000 by 10,000: as many pixels as a page still draws. */
export const LARGE_PHOTO = photoAddress(pngHead(10_000, 10_000))

/** A JPEG whose first bytes say a size that every asker draws. */
export const SMALL_JPEG = photoAddress(jpegHead(64, 64), 'image/jpeg')

/** Three files of boxes whose first bytes say no size, each of 16,384 pixels a side by its properties: another first brand than an AVIF's, a box of tracks as in a sequence, and a picture laid of tiles. */
export const UNSIZED_BOXES: readonly string[] = [{ brand: 'mif1' }, { track: true }, { also: [{ kind: 'grid', holds: [0] }] }].map((written: AvifWritten) => photoAddress(avifOf(16_384, 16_384, undefined, [], written), 'image/avif'))
