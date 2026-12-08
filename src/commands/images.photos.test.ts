// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { notRead, refusedBound } from '../art/imageText'
import { DRAWN, standInImages } from '../art/testing/browserImages'
import { pngHead } from '../art/testing/madePhotos'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { addImageFromFile, encode, refusedForItsPixels } from './images'

/**
 * The door by which a photo file becomes an image (src/commands/images.ts): the browser reads the photo's size
 * when it loads it, and the door asks that size before it draws a pixel.
 */

beforeEach(() => {
  const doc = createDocument('Test')
  useDoc.setState({ doc })
  useUI.setState({ activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const photo = () => new File([pngHead(1, 1)], 'panorama.png', { type: 'image/png' })
const said = () => useUI.getState().toasts.map((toast) => toast.message)

describe('a photo that the browser reads as more pixels than a page draws', () => {
  beforeEach(() => {
    standInImages({ width: 12_000, height: 10_001 })
  })

  it('is refused by the door with the bound of a photo’s pixels, before a canvas is asked for', async () => {
    const refusal = await encode(photo()).catch((error: unknown) => error)
    expect(refusedBound(refusal)).toBe('too-many-pixels')
    expect(refusedForItsPixels(refusal)).toBe(true)
    expect(HTMLCanvasElement.prototype.getContext).not.toHaveBeenCalled()
  })

  it('is not added as an image: the drawing says the one sentence of that bound', async () => {
    expect(await addImageFromFile(photo())).toBeNull()
    expect(said()).toEqual([notRead('“panorama.png”', 'too-many-pixels')])
    expect(Object.values(useDoc.getState().doc.nodes)).toEqual([])
  })
})

describe('a photo that the browser reads as 120,000,000 pixels', () => {
  it('is drawn by the door as before', async () => {
    standInImages({ width: 12_000, height: 10_000 })
    expect(await encode(photo())).toEqual({ dataUrl: DRAWN, natural: { width: 12_000, height: 10_000 } })
  })
})
