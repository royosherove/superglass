// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DRAWN, standInImages } from '../../art/testing/browserImages'
import { HONEST, OVER_FULL, svgAddress } from '../../art/testing/madePictures'
import { deckPicture } from './pictures'

/** The one place where an export makes an image of an address: an SVG picture that breaks a bound of the count is not handed to it. */

let handed: string[] = []

beforeEach(() => {
  handed = standInImages()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the picture an export redraws', () => {
  it.each(Object.entries(OVER_FULL))('is none for an SVG picture that breaks the bound "%s": the browser is handed nothing', async (_, text) => {
    expect(await deckPicture(svgAddress(text))).toBeNull()
    expect(handed).toEqual([])
  })

  it.each([
    ['says 27,000 by 9,000: within the longest side at which a picture is drawn', { width: 27_000, height: 9_000 }, { width: 4096, height: 1365 }],
    ['says 300 by 150: large enough to stay sharp on a slide', { width: 300, height: 150 }, { width: 1600, height: 800 }],
  ])('is drawn on a canvas of a size that the export chooses, where the SVG picture %s', async (_, says, canvas) => {
    standInImages(says)
    await deckPicture(svgAddress(HONEST))
    const [asked] = vi.mocked(HTMLCanvasElement.prototype.getContext).mock.contexts as HTMLCanvasElement[]
    expect({ width: asked.width, height: asked.height }).toEqual(canvas)
  })

  it('is drawn of an honest SVG picture as before', async () => {
    const address = svgAddress(HONEST)
    expect(await deckPicture(address)).toBe(DRAWN)
    expect(handed).toEqual([address])
  })
})
