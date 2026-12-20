// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DRAWN, standInImages } from '../../art/testing/browserImages'
import { drawingWith } from '../../art/testing/drawingWith'
import { HUGE_PHOTO, iconHead, LARGE_PHOTO, photoAddress, webpHead } from '../../art/testing/madePhotos'
import { renderSvg } from '../svg'
import { buildFlatDiagram } from './build'
import { deckPicture } from './pictures'

/** What a flat export makes of a photo: nothing of one whose first bytes say more pixels than a page draws. */

let handed: string[] = []

beforeEach(() => {
  handed = standInImages()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the picture an export redraws of a photo', () => {
  it('is none for one of more pixels than a page draws: no image is made and nothing is decoded', async () => {
    expect(await deckPicture(photoAddress(webpHead('VP8X', 12_000, 12_000), 'image/webp'))).toBeNull()
    expect(await deckPicture(HUGE_PHOTO)).toBeNull()
    expect(handed).toEqual([])
  })

  it('is none where the browser read more pixels than a page draws out of a photo whose bytes say no size: nothing decodes or draws it', async () => {
    handed = standInImages({ width: 12_000, height: 10_001 })
    const decoded = vi.spyOn(Image.prototype, 'decode')
    // An icon: a kind whose bytes are not read for a size, so the browser's answer is all there is.
    const icon = photoAddress(iconHead(), 'image/x-icon')
    expect(await deckPicture(icon)).toBeNull()
    expect(handed).toEqual([icon])
    expect(decoded).not.toHaveBeenCalled()
    expect(HTMLCanvasElement.prototype.getContext).not.toHaveBeenCalled()
  })

  it('is drawn of one within the bound as before', async () => {
    const photo = photoAddress(webpHead('VP8X', 10_000, 10_000), 'image/webp')
    expect(await deckPicture(photo)).toBe(DRAWN)
    expect(await deckPicture(LARGE_PHOTO)).toBe(LARGE_PHOTO)
    expect(handed).toEqual([photo])
  })
})

describe('an export of an image shape whose photo has more pixels than a page draws', () => {
  it('draws the slab at the size of the shape, and no picture', () => {
    const shape = buildFlatDiagram(drawingWith(HUGE_PHOTO)).layers[0].shapes[0]
    expect(shape.image).toBeNull()
    expect(shape).toMatchObject({ width: 120, height: 80 })
    expect(shape.parts.length).toBeGreaterThan(0)
  })

  it('writes nothing of the photo into an SVG file, and a photo within the bound by its address', () => {
    expect(renderSvg(drawingWith(HUGE_PHOTO)).svg).not.toContain('<image')
    expect(renderSvg(drawingWith(LARGE_PHOTO)).svg).toContain(LARGE_PHOTO)
  })
})
