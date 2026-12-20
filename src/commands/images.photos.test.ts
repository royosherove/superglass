// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { notRead, refusedBound } from '../art/imageText'
import { DRAWN, standInImages } from '../art/testing/browserImages'
import { avifOf, jpegComment, jpegHead, pngHead } from '../art/testing/madePhotos'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { addImageFromFile, encode, refusedForItsPixels, sizeOfPicture } from './images'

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

describe('a photo whose first bytes say more pixels than a page draws, or no size, though a browser would answer a small one', () => {
  let handed: string[]
  beforeEach(() => {
    handed = standInImages({ width: 64, height: 64 })
  })

  const less = () => new File([avifOf(64, 64, undefined, [], { coded: { width: 16_384, height: 16_384 } })], 'less.avif', { type: 'image/avif' })
  const film = () => new File([avifOf(64, 64, undefined, [], { brand: 'avis', track: true })], 'film.avif', { type: 'image/avif' })
  const noFrame = () => new File([jpegHead(64, 64, [...jpegComment(), 0x41, 0x42])], 'camera.jpg', { type: 'image/jpeg' })

  it('is refused by the door with its bound, measured or drawn, and the browser is handed nothing of it', async () => {
    const refusals = await Promise.all([less(), film(), noFrame()].map((file) => encode(file).catch((error: unknown) => error)))
    expect(refusals.map(refusedBound)).toEqual(['too-many-pixels', 'no-size', 'no-size'])
    expect(await Promise.all([less(), film(), noFrame()].map(sizeOfPicture))).toEqual([null, null, null])
    expect(handed).toEqual([])
  })

  it('is not added as an image: the drawing says the sentence of its bound', async () => {
    expect(await addImageFromFile(less())).toBeNull()
    expect(await addImageFromFile(film())).toBeNull()
    expect(said()).toEqual([notRead('“less.avif”', 'too-many-pixels'), notRead('“film.avif”', 'no-size')])
    expect(Object.values(useDoc.getState().doc.nodes)).toEqual([])
    expect(handed).toEqual([])
  })

  it('is handed to the browser where its bytes say a size that a page draws, and where they are of a kind whose size is not read here', async () => {
    const honest = new File([avifOf(640, 480)], 'honest.avif', { type: 'image/avif' })
    const other = new File([Uint8Array.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0])], 'scan.tif', { type: 'image/tiff' })
    expect(await encode(honest)).toEqual({ dataUrl: DRAWN, natural: { width: 64, height: 64 } })
    expect(await encode(other)).toEqual({ dataUrl: DRAWN, natural: { width: 64, height: 64 } })
    expect(handed).toHaveLength(2)
  })
})

describe('a photo that the browser reads as 120,000,000 pixels', () => {
  it('is drawn by the door as before', async () => {
    standInImages({ width: 12_000, height: 10_000 })
    expect(await encode(photo())).toEqual({ dataUrl: DRAWN, natural: { width: 12_000, height: 10_000 } })
  })
})
