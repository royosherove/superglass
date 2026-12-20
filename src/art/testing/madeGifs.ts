/**
 * GIFs as a case makes them, block by block: a screen with its two colours, the blocks that stand before a
 * frame, and frames of one code of data each. A browser reads each as a GIF; none holds more than a few bytes a
 * block.
 */
import { least16 } from './madePhotos'

/** Bytes that a file or a blob can be made of. */
type Bytes = Uint8Array<ArrayBuffer>

interface Size {
  width: number
  height: number
}

const ascii = (text: string): number[] => Array.from(text, (letter) => letter.charCodeAt(0))

/** A comment of one letter: a block that a reader of sizes steps over in two steps. */
const COMMENT = [0x21, 0xfe, 1, 0x41, 0]

/** The block that says how often a GIF plays. */
const PLAYS_ON = [0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0]

/** The block before a frame that says how long the frame stays. */
const STAYS = [0x21, 0xf9, 4, 0, 10, 0, 0, 0]

/** A frame of this size at the screen's corner, with the least data that a frame has. */
const frame = ({ width, height }: Size): number[] => [0x2c, 0, 0, 0, 0, ...least16(width), ...least16(height), 0, 2, 2, 0x44, 0x01, 0]

/** A GIF: its screen with a table of two colours, the blocks `before` its first frame, each frame behind its own blocks, and its end. */
function gifOf(screen: Size, before: number[][], frames: { blocks: number[][]; size: Size }[]): Bytes {
  const head = [...ascii('GIF89a'), ...least16(screen.width), ...least16(screen.height), 0x80, 0, 0, 255, 255, 255, 0, 0, 0]
  return Uint8Array.from([...head, ...before.flat(), ...frames.flatMap(({ blocks, size }) => [...blocks.flat(), ...frame(size)]), 0x3b])
}

const comments = (count: number): number[][] => new Array<number[]>(count).fill(COMMENT)

const ONE_PIXEL: Size = { width: 1, height: 1 }

/**
 * A GIF whose first bytes say no size: its screen says 1 by 1, and its one frame, of 20,000 a side, stands behind
 * 2,001 comments, more blocks than a reader of sizes steps over.
 */
export const UNSIZED_GIF = gifOf(ONE_PIXEL, comments(2_001), [{ blocks: [], size: { width: 20_000, height: 20_000 } }])

/** GIFs whose first bytes say their size, by what a case's title says of each. */
export const SIZED_GIFS: Record<string, Bytes> = {
  'of one pixel': gifOf(ONE_PIXEL, [], [{ blocks: [], size: ONE_PIXEL }]),
  'that moves: two frames, each behind the block that says how long it stays': gifOf({ width: 4, height: 4 }, [PLAYS_ON], new Array(2).fill({ blocks: [STAYS], size: { width: 4, height: 4 } })),
  'behind 1,999 comments': gifOf(ONE_PIXEL, comments(1_999), [{ blocks: [], size: ONE_PIXEL }]),
  'with no frame': gifOf(ONE_PIXEL, [], []),
}
