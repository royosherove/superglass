import { describe, expect, it } from 'vitest'
import { kindRead, KINDS_READ, pictureSaid } from '../files/pictureSize'
import type { PictureKind, PictureSize } from '../files/pictureSize'
import { brokenBeforeHanded, brokenByBytes, photoSaysNoSize } from './imageText'
import { UNSIZED_GIF } from './testing/madeGifs'
import { HONEST } from './testing/madePictures'
import { avifOf, bmpHead, gifFrameAfter, iconHead, photoAddress, pngHead, webpHead } from './testing/madePhotos'

/**
 * One row for every kind of picture whose first bytes are read: what is answered of a file of the kind that says
 * no size, and of one that says two sizes. A kind that the reader learns later has no row here until it is given
 * one, and the type of the table then fails.
 */
interface Asked {
  /** The type that an address names for the kind. */
  type: string
  /** A file of the kind whose first bytes say no size. */
  unsized: Uint8Array
  /**
   * What every door answers of that file. `no-size`: a browser would decode pixels of it that nothing read here
   * bounds, so no browser is handed it. Null: the file is handed on and the browser's own answer is asked, since
   * a decoder takes the size from the same first bytes and makes no picture of a file that says none there.
   */
  answered: 'no-size' | null
  /** A file of the kind whose first bytes say two sizes, with the frame that a bound is asked of; null for a kind whose head says one size. */
  twoSizes: { bytes: Uint8Array; frame: PictureSize } | null
}

const square = (side: number): PictureSize => ({ width: side, height: side })

const ASKED: Record<PictureKind, Asked> = {
  // Its first part says the size, once.
  png: { type: 'image/png', unsized: pngHead(0, 0), answered: null, twoSizes: null },
  // Its frame may stand behind any number of segments; a decoder reads one frame.
  jpeg: { type: 'image/jpeg', unsized: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]), answered: 'no-size', twoSizes: null },
  // Its first frame may stand behind any number of blocks, and may be larger than its screen: the far corner of the frame is answered.
  gif: { type: 'image/gif', unsized: UNSIZED_GIF, answered: 'no-size', twoSizes: { bytes: gifFrameAfter(0, 6_000), frame: square(6_000) } },
  // Its first part says the size. An extended one says a canvas before the picture's own part: the canvas is answered.
  webp: {
    type: 'image/webp',
    unsized: webpHead('VP8 ', 0, 0),
    answered: null,
    twoSizes: { bytes: Uint8Array.from([...webpHead('VP8X', 1, 1), ...webpHead('VP8L', 16_384, 16_384).subarray(12)]), frame: square(1) },
  },
  // Its one header says the size.
  bmp: { type: 'image/bmp', unsized: bmpHead(0, 0), answered: null, twoSizes: null },
  // Its properties say a size and the picture that is coded in it another: the larger is the frame.
  boxes: {
    type: 'image/avif',
    unsized: avifOf(16_384, 16_384, undefined, [], { brand: 'mif1' }),
    answered: 'no-size',
    twoSizes: { bytes: avifOf(64, 64, undefined, [], { coded: { width: 16_384, height: 16_384 } }), frame: square(16_384) },
  },
}

describe.each(KINDS_READ)('a picture of the kind that is read as "%s"', (kind) => {
  const { type, unsized, answered } = ASKED[kind]

  it('is answered alike at every door where its first bytes say no size', () => {
    expect([kindRead(unsized), pictureSaid(unsized)]).toEqual([kind, null])
    const address = photoAddress(unsized, type)
    expect([brokenByBytes(unsized), brokenBeforeHanded(address), photoSaysNoSize(address)]).toEqual([answered, answered, answered === 'no-size'])
  })
})

/** The kinds whose first bytes can say two sizes, each with its file and the frame that is answered of it. */
const TWO_SIZES = KINDS_READ.flatMap((kind) => {
  const said = ASKED[kind].twoSizes
  return said ? [{ kind, ...said }] : []
})

describe.each(TWO_SIZES)('a picture of the kind that is read as "$kind" whose first bytes say two sizes', ({ kind, bytes, frame }) => {
  it('is held to a bound by the frame that is answered', () => {
    expect([kindRead(bytes), pictureSaid(bytes)?.frame]).toEqual([kind, frame])
  })
})

describe('the kinds of picture whose first bytes are read', () => {
  it('have a row each, and three of them can say two sizes', () => {
    expect(Object.keys(ASKED).sort()).toEqual([...KINDS_READ].sort())
    expect(TWO_SIZES.map(({ kind }) => kind)).toEqual(['gif', 'webp', 'boxes'])
  })

  it('leave a file of any other kind to the browser’s own answer: an icon file, the text of an SVG picture', () => {
    for (const bytes of [iconHead(), new TextEncoder().encode(HONEST)]) {
      expect([kindRead(bytes), brokenByBytes(bytes)]).toEqual([null, null])
    }
  })
})
