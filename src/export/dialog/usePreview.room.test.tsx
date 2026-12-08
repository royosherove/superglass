// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { asTheStageShows, drawApart, rasterOf } from '../../art/drawn'
import { ASK_MS } from '../../art/room/client'
import { standInImages } from '../../art/testing/browserImages'
import { drawingWith } from '../../art/testing/drawingWith'
import { anExportUnderWay } from '../../art/testing/exportUnderWay'
import { blankEveryFour, iconHead, photoAddress, photoOfBytes, pngHead } from '../../art/testing/madePhotos'
import { HONEST, svgAddress } from '../../art/testing/madePictures'
import { NOT_WRITTEN, NOT_WRITTEN_FORMS } from '../../art/testing/notWrittenForms'
import { postedByThePage, ROOM_PNG, standInRoomCanvases, standInRooms } from '../../art/testing/standInRoom'
import type { StoodInRooms } from '../../art/testing/standInRoom'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LOADED, pastTheConverter } from '../pdf'
import { Preview as PreviewBox } from './Preview'
import type { PreviewPlan } from './settings'
import { usePreview } from './usePreview'

/**
 * The export window's preview of the flat drawing in a DOM without layout, on the real stores, in a page where a
 * room may stand (src/art/drawn.ts): what the preview on show leaves out is the preview's own state, in the
 * preview's own words, and the page says nothing of it elsewhere. The rooms are stood in for.
 */

let stoodIn: StoodInRooms
let host: HTMLDivElement
let root: Root

// What a preview loads when its first picture is asked for: loaded here, so that no case waits for a file of the app.
beforeAll(async () => {
  const { loadSvgFonts } = await import('../svg')
  await loadSvgFonts()
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  stoodIn = standInRooms()
  standInImages()
  standInRoomCanvases()
  drawApart(stoodIn.lay, stoodIn.hold)
  useUI.setState({ toasts: [] })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const FLAT: PreviewPlan = { source: 'flat', aspect: 1, background: 'document', framing: 'view', run: true }

/** The preview's state, written where a case reads it: the address of its picture, whether a newer one is on its way, whether the last one failed, what it leaves out. */
function Preview({ plan }: { plan: PreviewPlan }) {
  const { url, busy, failed, leftOut } = usePreview(plan, false)
  return <output data-url={url ?? ''} data-busy={busy} data-failed={failed} data-left-out={leftOut} />
}

const preview = (): { url: string; busy: boolean; failed: boolean; leftOut: string } => {
  const { url = '', busy, failed, leftOut = '' } = host.querySelector('output')?.dataset ?? {}
  return { url, busy: busy === 'true', failed: failed === 'true', leftOut }
}

/** The window draws its preview for these choices: the pause before a preview passes, then the page takes its turns until the picture is there. */
async function drawnFor(plan: PreviewPlan, meanwhile: () => Promise<void> = async () => {}): Promise<void> {
  const before = preview().url
  act(() => root.render(<Preview plan={plan} />))
  await act(async () => {
    stoodIn.clock.goesOn(200)
    await meanwhile()
  })
  // Each turn in an act of its own: what the preview shows is read between two.
  for (let turn = 0; turn < 300 && (preview().busy || preview().url === before); turn += 1) await act(() => stoodIn.clock.turn())
}

const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

describe('the export window’s preview of a drawing with an SVG picture', () => {
  const TOO_SLOW = 'A picture of the drawing is left out of this preview: it took too long to draw. Replace it with a PNG of it.'

  it('says of a picture that a room gives up that it is left out of this preview, for as long as a preview stands that lacks it, and no longer: the page says nothing of it elsewhere', async () => {
    useDoc.setState({ doc: drawingWith(svgAddress(`${HONEST}<!-- previewed, slow -->`)) })
    await drawnFor(FLAT, async () => {
      await stoodIn.standsApart(1)
      stoodIn.clock.goesOn(ASK_MS)
    })
    expect(preview().url).not.toBe('')
    expect(preview().leftOut).toBe(TOO_SLOW)

    // Drawn again in the same window, the preview still lacks the picture.
    await drawnFor({ ...FLAT, background: 'transparent' })
    expect(preview()).toMatchObject({ failed: false, leftOut: TOO_SLOW })

    // The picture leaves the drawing: the next preview holds every picture, and the sentence goes with the one before.
    useDoc.setState({ doc: drawingWith() })
    await drawnFor(FLAT)
    expect(preview()).toMatchObject({ failed: false, leftOut: '' })
    expect(said()).toEqual([])
  })

  it('tells an export that is made meanwhile nothing of a picture that it leaves out: the preview says its own sentence, and the file says nothing', async () => {
    useDoc.setState({ doc: drawingWith(svgAddress(`${HONEST}<!-- previewed beside an export, slow -->`)) })
    const file = anExportUnderWay()
    await drawnFor(FLAT, async () => {
      await stoodIn.standsApart(1)
      stoodIn.clock.goesOn(ASK_MS)
    })
    expect(preview().leftOut).toBe(TOO_SLOW)
    expect(await file.made()).toBe('')
  })

  it('keeps the sentence of the picture on show where a later preview fails: the picture before stays, and with it what that picture leaves out', async () => {
    useDoc.setState({ doc: drawingWith(svgAddress(`${HONEST}<!-- previewed before a failure, slow -->`)) })
    await drawnFor(FLAT, async () => {
      await stoodIn.standsApart(1)
      stoodIn.clock.goesOn(ASK_MS)
    })
    const { url } = preview()
    expect(preview().leftOut).toBe(TOO_SLOW)
    // A picture of the view cannot be taken here: no stage stands in this DOM.
    await drawnFor({ ...FLAT, source: 'view' })
    expect(preview()).toEqual({ url, busy: false, failed: true, leftOut: TOO_SLOW })
  })

  it('shows the sentence in a line of its own inside the preview’s box: a polite live region that is in the page before it says anything, with the whole sentence as its title once it speaks', async () => {
    const line = (): Element | null => host.querySelector('.xd__preview > .xd__preview-lacks[role="status"]')
    useDoc.setState({ doc: drawingWith(svgAddress(`${HONEST}<!-- previewed in its box, slow -->`)) })
    act(() => root.render(<PreviewBox plan={FLAT} paused={false} />))
    expect(line()?.textContent).toBe('')
    expect(line()?.hasAttribute('title')).toBe(false)
    await act(async () => {
      stoodIn.clock.goesOn(200)
      await stoodIn.standsApart(1)
      stoodIn.clock.goesOn(ASK_MS)
    })
    for (let turn = 0; turn < 300 && host.querySelector('.xd__preview img') === null; turn += 1) await act(() => stoodIn.clock.turn())
    expect(line()?.textContent).toBe(TOO_SLOW)
    expect(line()?.getAttribute('title')).toBe(TOO_SLOW)
  })

  it('says of a picture past the sum of its own table that it is left out of this preview', async () => {
    standInRoomCanvases(() => `data:image/png;base64,${'A'.repeat(3_000_000)}`)
    useDoc.setState({ doc: drawingWith(...['one', 'two', 'three'].map((mark) => svgAddress(`${HONEST}<!-- previewed, long ${mark} -->`))) })
    await drawnFor(FLAT, async () => {
      const room = await stoodIn.standsApart(1)
      for (let at = 0; at < 3; at += 1) await stoodIn.draws(room)
    })
    expect(preview().url).not.toBe('')
    expect(preview().leftOut).toBe("A picture of the drawing is left out of this preview: the drawing's pictures are too large together to show here.")
    expect(said()).toEqual([])
  })

  it('lets its table go when its window closes: a window that closes while its table is written writes no further picture', async () => {
    let writings = 0
    // Laid before the stage draws: a canvas writes itself as a room's only where this stand-in saw the room's bytes laid on it.
    standInRoomCanvases(() => {
      writings += 1
      // A person closes the window during the first writing: the page takes the press in its next turn.
      if (writings === 1) postedByThePage(() => act(() => root.unmount()))
      return ROOM_PNG
    })
    const addresses = ['one', 'two', 'three'].map((mark) => svgAddress(`${HONEST}<!-- previewed, closing ${mark} -->`))
    // The stage drew the three before the window opened: the preview's table has each of them to write.
    const onTheStage = addresses.map((address) => rasterOf(address, asTheStageShows))
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < addresses.length; at += 1) await stoodIn.draws(room)
    await stoodIn.ended(Promise.all(onTheStage))
    useDoc.setState({ doc: drawingWith(...addresses) })
    await drawnFor(FLAT)
    expect(writings).toBe(1)
  })
})

describe('the export window’s preview of a drawing with a picture for which the flat drawing writes no image', () => {
  /** A small photo with a tab in its head: the stage shows it, and the preview's text holds no image of it. */
  const [, NOT_WRITTEN_PICTURE] = NOT_WRITTEN_FORMS[2]

  it('says that the picture is left out of this preview, and the page says nothing of it elsewhere', async () => {
    useDoc.setState({ doc: drawingWith(NOT_WRITTEN_PICTURE) })
    await drawnFor(FLAT)
    expect(preview()).toMatchObject({ failed: false, leftOut: NOT_WRITTEN.preview })
    expect(said()).toEqual([])
  })

  it('says it in the preview’s own words where the file is a PDF: the preview itself shows no such picture, and is told of it first', async () => {
    useDoc.setState({ doc: drawingWith(NOT_WRITTEN_PICTURE) })
    await drawnFor({ ...FLAT, pdf: true })
    expect(preview()).toMatchObject({ failed: false, leftOut: NOT_WRITTEN.preview })
  })
})

describe('the export window’s preview of a drawing whose file is a PDF', () => {
  /** The flat drawing as the preview of a PDF shows it. */
  const PDF: PreviewPlan = { ...FLAT, pdf: true }
  /** A small photo with letters behind its base64: the stage and the preview show it, and a PDF's converter does not load it. */
  const NOT_TAKEN = `${photoAddress(pngHead(64, 64))}#x`
  const NOT_IN_THE_PDF = 'A picture of the drawing will not be in the PDF: a PDF cannot hold it as it is stored. Replace it with a PNG or a JPEG of it.'
  /** A photo of seven megabytes, as the app writes one: the count reads its size, and its address is past the pattern of a PDF's converter on this engine. */
  const LARGE = photoAddress(photoOfBytes(7 * 1024 * 1024))

  it('says of a photo that a PDF cannot hold as it is stored that it will not be in the PDF, and nothing where the file is no PDF: the page says nothing elsewhere', async () => {
    useDoc.setState({ doc: drawingWith(NOT_TAKEN) })
    await drawnFor(PDF)
    expect(preview()).toMatchObject({ failed: false, leftOut: NOT_IN_THE_PDF })

    // The same flat drawing for a file that is no PDF: the sentence goes with the preview before.
    await drawnFor(FLAT)
    expect(preview()).toMatchObject({ failed: false, leftOut: '' })
    expect(said()).toEqual([])
  })

  it('is busy from the choice of a PDF until the picture of that choice stands: the request says whether the file is a PDF', async () => {
    useDoc.setState({ doc: drawingWith(NOT_TAKEN) })
    await drawnFor(FLAT)
    expect(preview()).toMatchObject({ busy: false, leftOut: '' })

    act(() => root.render(<Preview plan={PDF} />))
    expect(preview()).toMatchObject({ busy: true, leftOut: '' })

    await drawnFor(PDF)
    expect(preview()).toMatchObject({ busy: false, leftOut: NOT_IN_THE_PDF })
  })

  it.runIf(pastTheConverter(LARGE))('says of a photo that is too large for a PDF that it will not be in the PDF, with the photo’s size', async () => {
    useDoc.setState({ doc: drawingWith(LARGE) })
    await drawnFor(PDF)
    expect(preview()).toMatchObject({ failed: false, leftOut: 'A picture of the drawing will not be in the PDF: it is too large for a PDF (7 MB). Replace it with a smaller copy.' })
  })

  it('says of a photo of a kind that the PDF’s library does not hold (an icon file, by its first bytes) that it will not be in the PDF', async () => {
    useDoc.setState({ doc: drawingWith(photoAddress(iconHead(), 'image/x-icon')) })
    await drawnFor(PDF)
    expect(preview()).toMatchObject({ failed: false, leftOut: NOT_IN_THE_PDF })
  })

  /** The first ten bytes of an icon file as an address: fourteen letters of base64, before the two marks that they owe. */
  const TEN_BYTES = photoAddress(iconHead().slice(0, 10), 'image/x-icon').slice(0, -2)

  it.each([
    ['whose address has a blank behind every four letters', blankEveryFour(photoAddress(iconHead(), 'image/x-icon'))],
    ['of ten bytes whose address has a blank before its two marks', `${TEN_BYTES} ==`],
    ['of ten bytes whose address has a blank between its two marks', `${TEN_BYTES}= =`],
  ])('says of an icon file %s that it will not be in the PDF: the preview stands and does not fail', async (_, address) => {
    useDoc.setState({ doc: drawingWith(address) })
    await drawnFor(PDF)
    expect(preview()).toMatchObject({ failed: false, leftOut: NOT_IN_THE_PDF })
  })

  it('asks the PDF’s pattern of a photo once for a drawing: choices that say the same draw nothing again and ask nothing again, a choice that changes the picture says the sentence again and asks nothing again, and a drawing that changed is asked anew', async () => {
    useDoc.setState({ doc: drawingWith(NOT_TAKEN) })
    const asks = vi.spyOn(LOADED, 'exec')
    const asked = (): number => asks.mock.calls.filter(([address]) => address === NOT_TAKEN).length
    await drawnFor(PDF)
    const { url } = preview()
    expect(asked()).toBe(1)

    // A person types in a field of the window: the window is drawn again with a plan that says the same.
    act(() => root.render(<Preview plan={{ ...PDF }} />))
    await act(async () => stoodIn.clock.goesOn(200))
    for (let turn = 0; turn < 12; turn += 1) await act(() => stoodIn.clock.turn())
    expect(preview()).toMatchObject({ url, busy: false })
    expect(asked()).toBe(1)

    await drawnFor({ ...PDF, background: 'transparent' })
    expect(preview().leftOut).toBe(NOT_IN_THE_PDF)
    expect(asked()).toBe(1)

    // The drawing changes: its store lays another document, and that one is asked.
    useDoc.setState({ doc: drawingWith(NOT_TAKEN) })
    await drawnFor(PDF)
    expect(preview().leftOut).toBe(NOT_IN_THE_PDF)
    expect(asked()).toBe(2)
  })
})
