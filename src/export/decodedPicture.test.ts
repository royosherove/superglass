// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { standInImages } from '../art/testing/browserImages'
import { LARGE_PHOTO } from '../art/testing/madePhotos'
import { HONEST, svgAddress } from '../art/testing/madePictures'
import { decodedPicture } from './decodedPicture'

/**
 * The one place where the flat exports and the 3D export make an image of an address: the browser reads a
 * photo's size when it loads it, and that size is asked before the photo is decoded.
 */

/** An address of a kind of photo whose first bytes are not read here. */
const UNTOLD = 'data:image/avif;base64,AAAAHGZ0eXBhdmlm'

/** Stands in for a browser that reads this size out of every picture; answers what was loaded and what was decoded. */
function browserThatReads(width: number, height: number) {
  const loaded = standInImages({ width, height })
  return { loaded, decoded: vi.spyOn(Image.prototype, 'decode') }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the picture of an address as an export draws it', () => {
  it.each([
    ['a photo whose bytes say no size', UNTOLD],
    ['a photo whose bytes say a smaller size', LARGE_PHOTO],
  ])('is none where the browser read more pixels than a page draws out of %s: it is loaded and not decoded', async (_, address) => {
    const { loaded, decoded } = browserThatReads(12_000, 10_001)
    expect(await decodedPicture(address)).toBeNull()
    expect(loaded).toEqual([address])
    expect(decoded).not.toHaveBeenCalled()
  })

  it('is the photo, decoded once, where the browser read 120,000,000 pixels', async () => {
    const { decoded } = browserThatReads(12_000, 10_000)
    expect(await decodedPicture(UNTOLD)).toMatchObject({ naturalWidth: 12_000, naturalHeight: 10_000 })
    expect(decoded).toHaveBeenCalledTimes(1)
  })

  it('is an SVG picture of any size: it costs what it is drawn at', async () => {
    const { decoded } = browserThatReads(27_000, 9_000)
    expect(await decodedPicture(svgAddress(HONEST))).not.toBeNull()
    expect(decoded).toHaveBeenCalledTimes(1)
  })

  it('is none where the picture does not load', async () => {
    browserThatReads(300, 150)
    vi.spyOn(Image.prototype, 'src', 'set').mockImplementation(function (this: HTMLImageElement) {
      queueMicrotask(() => this.onerror?.(new Event('error')))
    })
    expect(await decodedPicture(LARGE_PHOTO)).toBeNull()
  })
})
