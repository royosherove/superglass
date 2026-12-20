import { PICTURE_HEADER } from './explanationRead'

/**
 * A picture's own measure, in its own pixels. It is KEPT WITH THE PICTURE, in the picture's first bytes: each of
 * the four kinds an explanation may hold says its width and its height in its header, so the measure goes
 * wherever the picture goes (a file, a copy, the browser's own copy) and nothing is kept beside it. Whoever
 * draws the picture reads it here and knows the room the picture will take before its bytes are drawn
 * (src/ui/explain/Explanation.tsx: a card that holds a picture is placed once, at the size it will have).
 */
export interface Measure {
  width: number
  height: number
}

/** One byte of the picture, by its place; not a number past the picture's end. */
type Byte = (at: number) => number

/**
 * The bytes of a picture's base64 text, each read out of its own group of four characters as it is asked for:
 * a header is a handful of bytes, and a megabyte is never decoded for it.
 */
function bytesOf(base64: string): Byte {
  return (at) => {
    const group = Math.floor(at / 3) * 4
    try {
      return atob(base64.slice(group, group + 4)).charCodeAt(at % 3)
    } catch {
      return Number.NaN
    }
  }
}

/** A whole number of `count` bytes, the first the most (PNG, JPEG) or the least (GIF, WebP) significant. */
const mostFirst = (byte: Byte, at: number, count: number): number => Array.from({ length: count }, (_, i) => byte(at + i)).reduce((sum, one) => sum * 256 + one, 0)
const leastFirst = (byte: Byte, at: number, count: number): number => Array.from({ length: count }, (_, i) => byte(at + count - 1 - i)).reduce((sum, one) => sum * 256 + one, 0)

/** A PNG begins with its header chunk: eight bytes of signature, eight of the chunk's own, then the measure. */
const png = (byte: Byte): Measure => ({ width: mostFirst(byte, 16, 4), height: mostFirst(byte, 20, 4) })

/** A GIF says its screen's measure right after its six letters. */
const gif = (byte: Byte): Measure => ({ width: leastFirst(byte, 6, 2), height: leastFirst(byte, 8, 2) })

/** As many segments as a JPEG is read through for its frame: a camera writes a dozen before it, never hundreds. */
const JPEG_SEGMENTS = 256
/** The markers of a JPEG's frame header (SOF0 to SOF15), which says the measure: all of 0xC0 to 0xCF but three tables. */
const isFrame = (marker: number): boolean => marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
const SCAN_BEGINS = 0xda

/** The markers of a JPEG that stand alone, with no length behind them: one of a test, the restarts and a second beginning. */
const standsAlone = (marker: number): boolean => marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)
const PICTURE_ENDS = 0xd9
/** The first marker that the head of a picture has: a decoder reads no picture past a lower one that does not stand alone. */
const FIRST_OF_A_HEAD = 0xc0

/**
 * A JPEG is a row of segments, each a marker and its own length: the frame header among them says the height,
 * then the width. Read as a decoder reads it, so that it is told the frame that a browser draws: a fill byte
 * 0xFF may stand before a marker, and some markers stand alone. Nothing where the scan begins or the picture
 * ends before a frame was said, or the row does not read as one (the same walk as src/files/pictureSize.ts,
 * which this folder cannot read).
 */
function jpeg(byte: Byte): Measure | null {
  let at = 2
  for (let read = 0; read < JPEG_SEGMENTS; read++) {
    if (byte(at) !== 0xff) return null
    const marker = byte(at + 1)
    if (marker === 0xff) {
      at += 1
    } else if (standsAlone(marker)) {
      at += 2
    } else if (isFrame(marker)) {
      return { height: mostFirst(byte, at + 5, 2), width: mostFirst(byte, at + 7, 2) }
    } else if (marker === SCAN_BEGINS || marker === PICTURE_ENDS || !(marker >= FIRST_OF_A_HEAD)) {
      return null
    } else {
      const length = mostFirst(byte, at + 2, 2)
      if (!(length >= 2)) return null
      at += 2 + length
    }
  }
  return null
}

/** A WebP is one of three forms, named after "RIFF", its size and "WEBP": each keeps the measure its own way. */
function webp(byte: Byte): Measure | null {
  const form = String.fromCharCode(byte(12), byte(13), byte(14), byte(15))
  if (form === 'VP8 ') return { width: leastFirst(byte, 26, 2) & 0x3fff, height: leastFirst(byte, 28, 2) & 0x3fff }
  if (form === 'VP8X') return { width: leastFirst(byte, 24, 3) + 1, height: leastFirst(byte, 27, 3) + 1 }
  if (form !== 'VP8L') return null
  // Fourteen bits each, one less than the measure, packed from the least significant bit on.
  const packed = leastFirst(byte, 21, 4)
  return { width: (packed & 0x3fff) + 1, height: ((packed >>> 14) & 0x3fff) + 1 }
}

const READERS: Readonly<Record<string, (byte: Byte) => Measure | null>> = { png, jpeg, gif, webp }

/** The most a side may say: more than any of the four kinds can draw is not a measure. */
const MOST = 65_535
const isSide = (value: number): boolean => Number.isInteger(value) && value >= 1 && value <= MOST

/**
 * The measure a picture of an explanation says of itself, or null where its first bytes say none that can be
 * (a picture cut short, a form this does not read): it never throws, and such a picture is drawn as it comes.
 */
export function measureOf(picture: string): Measure | null {
  const named = PICTURE_HEADER.exec(picture)
  if (!named) return null
  const measure = READERS[named[1]](bytesOf(picture.slice(named[0].length)))
  return measure && isSide(measure.width) && isSide(measure.height) ? measure : null
}
