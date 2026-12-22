// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MOST_PIXELS_OF_A_SHAPE } from '../art/drawnSize'
import { notDrawnSays } from '../art/imageText'
import { standInImages } from '../art/testing/browserImages'
import { gifHead, jpegHead, photoAddress, pngHead } from '../art/testing/madePhotos'
import { entry, factsOf } from '../files/table'
import type { DocFile } from '../files/table'
import { fileWords } from '../files/words'
import { useUI } from '../store/uiStore'
import { useCanvasPicture, useSeatPicture } from './files'
import type { CanvasPicture, PictureSeatSays } from './files'
import { useRemote } from './status'

/**
 * The picture that a drawing names for its canvas, through the door of a picture shape (`useCanvasPicture`): the
 * whole picture once its first bytes have proven a PNG, a JPEG, a GIF or a WebP within the bound of a picture
 * shape, never its small picture, and one sentence where nothing is drawn. The page keeps what the store answered
 * by the hash of a picture: each row asks for bytes of its own.
 */

/** A text as the bytes of a file, written by the numbers of its letters: "<html><script>", "<svg onload=", "%PDF-1.7". */
const PAGE = Uint8Array.from([60, 104, 116, 109, 108, 62, 60, 115, 99, 114, 105, 112, 116, 62])
const DRAWING_WITH_SCRIPT = Uint8Array.from([60, 115, 118, 103, 32, 111, 110, 108, 111, 97, 100, 61])
const DOCUMENT = Uint8Array.from([37, 80, 68, 70, 45, 49, 46, 55])
const SMALL = 'data:image/png;base64,c21hbGw='

/** An entry that claims a PNG of these bytes, kept by the store, with a small picture. */
const stored = (name: string, bytes: Uint8Array): DocFile => entry(name, { ...factsOf(bytes), type: 'image/png' }, { preview: SMALL })
/** The same with its bytes inside, under the kind that the entry claims. */
const inside = (name: string, bytes: Uint8Array, claimed = 'image/png'): DocFile => entry(name, { ...factsOf(bytes), type: 'image/png' }, { data: photoAddress(bytes, claimed) })

const said = () => useUI.getState().toasts.map((toast) => toast.message)
/** How often the store was asked. */
let askings = 0
/** The kinds that a browser was told of the bytes it got an address for. */
const told = (): string[] => vi.mocked(URL.createObjectURL).mock.calls.map(([blob]) => (blob as Blob).type)

/** What the canvas is handed for the entry, each time it is drawn, until `settled` holds of the last. `kept`: what the store answers. */
async function shownOf(file: DocFile, kept: Uint8Array | null, settled: (shown: CanvasPicture) => boolean = () => true): Promise<CanvasPicture[]> {
  vi.stubGlobal('fetch', async () => (askings++, kept === null ? new Response(null, { status: 404 }) : new Response(kept as Uint8Array<ArrayBuffer>, { status: 200 })))
  const seen: CanvasPicture[] = []
  function Canvas() {
    seen.push(useCanvasPicture(file))
    return null
  }
  const root = createRoot(document.createElement('div'))
  await act(async () => root.render(<Canvas />))
  await act(() => vi.waitFor(() => expect(settled(seen[seen.length - 1])).toBe(true)))
  root.unmount()
  return seen
}

const answered = (shown: CanvasPicture): boolean => shown.src !== undefined || shown.says !== undefined

beforeEach(() => {
  standInImages()
  askings = 0
  useRemote.setState({ connected: true })
  useUI.setState({ toasts: [] })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a canvas picture that the store keeps', () => {
  it('is the colour without a word on its way, then the whole picture: its small picture never stands in', async () => {
    const seen = await shownOf(stored('weave.png', pngHead(64, 32)), pngHead(64, 32), answered)
    expect(seen[0]).toEqual({ src: undefined })
    expect(seen.every((shown) => shown.src !== SMALL)).toBe(true)
    expect(seen[seen.length - 1].src).toMatch(/^blob:/)
    expect(said()).toEqual([])
  })

  it('a browser is told the kind that the bytes say, not the kind that the entry claims', async () => {
    await shownOf(stored('weave.png', jpegHead(64, 32)), jpegHead(64, 32), answered)
    expect(told()).toEqual(['image/jpeg'])
  })

  it('is the colour and one sentence where the store answers nothing', async () => {
    const seen = await shownOf(stored('weave.png', pngHead(65, 32)), null, answered)
    expect(seen[seen.length - 1]).toEqual({ src: undefined, says: fileWords.canvasNotDrawn('weave.png', 'not-here'), notHere: true })
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it.each([
    ['a page', PAGE],
    ['a drawing with a script', DRAWING_WITH_SCRIPT],
    ['a document', DOCUMENT],
  ])('draws nothing where an entry claims a PNG over the bytes of %s', async (_, bytes) => {
    const seen = await shownOf(stored('claimed.png', bytes), bytes, answered)
    expect(seen.every((shown) => shown.src === undefined)).toBe(true)
    expect(seen[seen.length - 1].says).toBe(fileWords.canvasNotDrawn('claimed.png', 'no-picture'))
    expect(seen[seen.length - 1].notHere).toBeUndefined()
  })

  it('gets no address where its first bytes say 60,000 by 60,000: the door says its one sentence and the canvas none', async () => {
    const seen = await shownOf(stored('vast.png', pngHead(60_000, 60_000)), pngHead(60_000, 60_000), () => said().length > 0)
    expect(seen.every((shown) => shown.src === undefined && shown.says === undefined)).toBe(true)
    expect(URL.createObjectURL).not.toHaveBeenCalled()
    expect(said()).toEqual([notDrawnSays(['too-many-pixels'], 'of the drawing', MOST_PIXELS_OF_A_SHAPE)])
  })
})

describe('a canvas picture whose bytes are inside the drawing', () => {
  it('is drawn of them, and no address is asked of any store, with a server or without', async () => {
    const file = inside('weave.png', pngHead(64, 32))
    expect(await shownOf(file, null)).toEqual([{ src: file.data }])
    useRemote.setState({ connected: false })
    expect(await shownOf(file, null)).toEqual([{ src: file.data }])
    expect(askings).toBe(0)
  })

  it('is handed over under the kind that the bytes say where the entry names another', async () => {
    expect(await shownOf(inside('weave.png', pngHead(64, 32), 'image/gif'), null)).toEqual([{ src: photoAddress(pngHead(64, 32)) }])
  })

  it.each([
    ['a page', PAGE, fileWords.canvasNotDrawn('claimed.png', 'no-picture')],
    ['a drawing with a script', DRAWING_WITH_SCRIPT, fileWords.canvasNotDrawn('claimed.png', 'no-picture')],
    ['a document', DOCUMENT, fileWords.canvasNotDrawn('claimed.png', 'no-picture')],
    ['a picture of 60,000 by 60,000', pngHead(60_000, 60_000), notDrawnSays(['too-many-pixels'], 'of the drawing', MOST_PIXELS_OF_A_SHAPE)],
    ['a GIF that says no size', gifHead(64, 64).subarray(0, 6), notDrawnSays(['no-size'], 'of the drawing', MOST_PIXELS_OF_A_SHAPE)],
  ])('draws nothing of %s under the name of a PNG, and says one sentence', async (_, bytes, sentence) => {
    expect(await shownOf(inside('claimed.png', bytes), null)).toEqual([{ src: undefined, says: sentence }])
  })

  it('is not here where the drawing keeps no bytes and there is no store: the colour, never the small picture', async () => {
    useRemote.setState({ connected: false })
    expect(await shownOf(stored('weave.png', pngHead(66, 32)), null)).toEqual([{ src: undefined, says: fileWords.canvasNotDrawn('weave.png', 'not-here'), notHere: true }])
    expect(askings).toBe(0)
  })
})

describe('the same door for another seat of a picture', () => {
  /** The sentence of a seat that is not the canvas. */
  const seatSays: PictureSeatSays = (name, why) => `${name} is not drawn on its seat: ${why}`

  /** What the seat is handed for the entry, as it stands at last. */
  async function seatShown(file: DocFile): Promise<CanvasPicture> {
    let last: CanvasPicture = { src: undefined }
    function Seat() {
      last = useSeatPicture(file, seatSays)
      return null
    }
    const root = createRoot(document.createElement('div'))
    await act(async () => root.render(<Seat />))
    root.unmount()
    return last
  }

  it('hands over the picture that its first bytes prove', async () => {
    const file = inside('reeds.png', pngHead(64, 32))
    expect(await seatShown(file)).toEqual({ src: file.data })
  })

  it('says the sentence of the seat where the bytes prove no picture and where the file is not here', async () => {
    useRemote.setState({ connected: false })
    expect(await seatShown(inside('claimed.png', PAGE))).toEqual({ src: undefined, says: 'claimed.png is not drawn on its seat: no-picture' })
    expect(await seatShown(stored('reeds.png', pngHead(67, 32)))).toEqual({ src: undefined, says: 'reeds.png is not drawn on its seat: not-here', notHere: true })
  })

  it('says a bound in the words of a picture shape, whatever the seat', async () => {
    expect(await seatShown(inside('vast.png', pngHead(60_000, 60_000)))).toEqual({ src: undefined, says: notDrawnSays(['too-many-pixels'], 'of the drawing', MOST_PIXELS_OF_A_SHAPE) })
  })
})
