// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DRAWN, standInImages } from '../art/testing/browserImages'
import { jpegHead, pngHead } from '../art/testing/madePhotos'
import { sha256 } from '../files/sha256'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { storeFile } from './files'
import { useRemote } from './status'

/** The small picture that the page makes of a stored photo: the photo's size is asked of its first bytes, and no browser decodes a photo that does not say one a page draws. */

const FRAME_SAYS_MORE = new Uint8Array(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../files/testing/avifs/frame-says-more.avif')))

const decoded = vi.fn(async () => ({ width: 300, height: 150, close: () => undefined }))

/** Stores a photo of these bytes where a server takes it; answers the small picture of its entry. */
async function smallPictureOf(bytes: Uint8Array<ArrayBuffer>, type = 'image/png'): Promise<string | undefined> {
  const card = { hash: sha256(bytes), bytes: bytes.length, type, name: 'photo.png', known: false }
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(card), { status: 201 }))
  const stored = await storeFile(new Blob([bytes], { type }), 'photo.png')
  return stored.ok ? stored.entry.preview : undefined
}

beforeEach(() => {
  useDoc.setState({ doc: createDocument('Files') })
  useRemote.setState({ connected: true })
  standInImages()
  decoded.mockClear()
  vi.stubGlobal('createImageBitmap', decoded)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the small picture of a stored photo', () => {
  it.each([
    ['a PNG', pngHead(12_000, 12_000), 'image/png'],
    ['a JPEG under the name of a PNG', jpegHead(12_000, 12_000), 'image/png'],
    ['an AVIF under the name of a PNG, of 8,193 a side by a header behind which a frame may say 16,384 a side,', FRAME_SAYS_MORE, 'image/png'],
  ])('is not made of %s whose first bytes say more pixels than a page draws: the browser decodes nothing', async (_, bytes, type) => {
    expect(await smallPictureOf(bytes, type)).toBeUndefined()
    expect(decoded).not.toHaveBeenCalled()
  })

  it('is not made of a file whose first bytes say no size at all: a browser would decode it at a size that nothing has asked', async () => {
    expect(await smallPictureOf(new TextEncoder().encode('....ftypavif'))).toBeUndefined()
    expect(decoded).not.toHaveBeenCalled()
  })

  it('is made of a photo within the bound as before: decoded once', async () => {
    expect(await smallPictureOf(pngHead(10_000, 10_000))).toBe(DRAWN)
    expect(decoded).toHaveBeenCalledTimes(1)
  })
})
