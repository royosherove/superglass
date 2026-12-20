// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MOST_PIXELS_OF_A_SHAPE } from '../art/drawnSize'
import { notDrawnSays, ON_A_SLAB } from '../art/imageText'
import type { ImageBound } from '../art/imageText'
import { standInImages } from '../art/testing/browserImages'
import { avifOf, jpegHead, pngHead } from '../art/testing/madePhotos'
import type { PictureShown } from '../files/shown'
import { isPicture } from '../files/kinds'
import { entry, factsOf } from '../files/table'
import { fileWords } from '../files/words'
import { createDocument, createNode } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { PictureOf } from './files'
import { useRemote } from './status'

/**
 * A picture shape whose picture the store of a server keeps (`PictureOf`). The bytes that the store answers are
 * asked what they say, for the pixels that a picture shape draws, before an address is made of them. Bytes that
 * break a bound get no address: the shape says on its slab what a picture that the drawing keeps inside itself
 * says there, and the page says once what a person can do.
 */

const said = () => useUI.getState().toasts.map((toast) => toast.message)

/**
 * Shows a picture shape for each file that the store keeps, until the store has answered them all: what each
 * shape is handed. An entry names the type of a PNG where its bytes begin as no picture of the table does: what
 * a drawing says of a file is a claim, and a browser reads a photo by its bytes.
 */
async function shownOf(...kept: Uint8Array[]): Promise<PictureShown[]> {
  const doc = createDocument('Stored')
  const answers = new Map<string, Uint8Array>()
  const shapes = kept.map((bytes, n) => {
    const facts = factsOf(bytes)
    answers.set(facts.hash, bytes)
    doc.files = { ...doc.files, [`f${n}`]: entry(`picture ${n}`, { ...facts, type: isPicture(facts.type) ? facts.type : 'image/png' }) }
    const shape = { ...createNode({ kind: 'image', layerId: doc.groundLayerId }), file: `f${n}` }
    doc.nodes[shape.id] = shape
    return shape
  })
  useDoc.setState({ doc })
  vi.stubGlobal('fetch', async (address: string) => new Response(answers.get(address.slice(address.lastIndexOf('/') + 1)) as Uint8Array<ArrayBuffer>, { status: 200 }))
  const seen: PictureShown[] = []
  const root = createRoot(document.createElement('div'))
  await act(async () => {
    root.render(
      shapes.map((shape, n) => (
        <PictureOf key={shape.id} node={shape}>
          {(shown) => {
            seen[n] = shown
            return null
          }}
        </PictureOf>
      )),
    )
  })
  await act(() => vi.waitFor(() => expect(seen.filter((shown) => shown.says !== fileWords.loading)).toHaveLength(kept.length)))
  root.unmount()
  return seen
}

const LYING_AVIF = avifOf(64, 64, undefined, [], { coded: { width: 16_384, height: 16_384 } })
/** More pixels than a picture shape draws and fewer than a page does: a browser may answer a tenth of its sides by its density. */
const DENSE_JPEG = jpegHead(5_000, 5_000)

beforeEach(() => {
  standInImages()
  useRemote.setState({ connected: true })
  useUI.setState({ toasts: [] })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a stored picture whose bytes break a bound for a picture shape', () => {
  it.each<[string, Uint8Array, ImageBound, string]>([
    ['an AVIF that says 64 by 64 over a coded picture of 16,384 a side', LYING_AVIF, 'too-many-pixels', ON_A_SLAB.notDrawn],
    ['a JPEG of 5,000 a side', DENSE_JPEG, 'too-many-pixels', ON_A_SLAB.notDrawn],
    ['an AVIF whose picture stands behind a megabyte of spare bytes', avifOf(640, 480, undefined, [], { spare: 1024 * 1024 }), 'no-size', ON_A_SLAB.notShown],
  ])('gets no address where it is %s: its slab says so, and the page says once what to do', async (_, bytes, bound, onSlab) => {
    expect(await shownOf(bytes)).toEqual([{ src: undefined, says: onSlab }])
    expect(URL.createObjectURL).not.toHaveBeenCalled()
    expect(said()).toEqual([notDrawnSays([bound], 'of the drawing', MOST_PIXELS_OF_A_SHAPE)])
  })

  it('is said once with the others of its drawing, when the store has answered each', async () => {
    await shownOf(avifOf(64, 64, undefined, [], { coded: { width: 16_384, height: 8_192 } }), jpegHead(6_000, 5_000), pngHead(641, 480))
    expect(said()).toEqual([notDrawnSays(['too-many-pixels', 'too-many-pixels'], 'of the drawing', MOST_PIXELS_OF_A_SHAPE)])
  })
})

describe('a stored picture within the bounds of a picture shape', () => {
  it.each<[string, Uint8Array]>([
    ['an AVIF as a program writes it', new Uint8Array(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../files/testing/avifs/libavif-still.avif')))],
    ['a PNG of the longest side that the door keeps', pngHead(4_096, 4_096)],
    ['a JPEG', jpegHead(640, 480)],
  ])('gets an address of its bytes as before: %s', async (_, bytes) => {
    expect(await shownOf(bytes)).toEqual([{ src: 'blob:made-1' }])
    expect(said()).toEqual([])
  })
})
