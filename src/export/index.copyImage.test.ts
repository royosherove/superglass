import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { captureImage } from './image'
import { copyImageToClipboard } from './index'

/*
 * A picture on the clipboard: of the view, or of the selected shapes alone. The picture itself and the browser's
 * clipboard stand in here, so that what is asked of each and what is said can be seen.
 */
vi.mock('./image', async (original) => ({
  ...(await original<typeof import('./image')>()),
  captureImage: vi.fn(async () => ({ blob: new Blob(['picture'], { type: 'image/png' }), dataUrl: '', width: 1, height: 1 })),
}))

class Item {
  readonly types: string[]
  readonly parts: Record<string, Promise<Blob>>
  constructor(parts: Record<string, Promise<Blob>>) {
    this.parts = parts
    this.types = Object.keys(parts)
  }
}

/** What the page handed to the clipboard, one list for each write: taken once every part of it has come, as a browser takes it. */
const written: Item[][] = []
const parts = (items: Item[]) => Promise.all(items.flatMap((item) => Object.values(item.parts)))
const write = vi.fn(async (items: Item[]) => {
  await parts(items)
  written.push(items)
})

const said = () => useUI.getState().toasts.map((toast) => toast.message)
const select = (...nodeIds: string[]) => useUI.setState({ selection: { nodeIds, edgeIds: [] } })

beforeEach(() => {
  vi.clearAllMocks()
  written.length = 0
  vi.stubGlobal('ClipboardItem', Item)
  vi.stubGlobal('navigator', { clipboard: { write } })
  vi.stubGlobal('window', { devicePixelRatio: 1 })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  useDoc.getState().setDocument(createDocument('A picture'))
  useUI.setState({ toasts: [] })
  select()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('copying the selected shapes as an image', () => {
  it('asks for a picture of those shapes alone, see-through and without the run, and says how many it copied', async () => {
    select('first', 'second', 'third')
    await copyImageToClipboard('selection')
    expect(vi.mocked(captureImage).mock.calls).toEqual([
      [{ format: 'png', only: ['first', 'second', 'third'], scale: 2, background: 'transparent', run: false, legend: false }],
    ])
    expect(written.map((items) => items.map((item) => item.types))).toEqual([[['image/png']]])
    expect(said()).toEqual(['Copied 3 shapes as an image'])
  })

  it('says one shape as one', async () => {
    select('first')
    await copyImageToClipboard('selection')
    expect(said()).toEqual(['Copied 1 shape as an image'])
  })

  it('draws as sharp as a screen that is sharper than the usual picture', async () => {
    vi.stubGlobal('window', { devicePixelRatio: 3 })
    select('first')
    await copyImageToClipboard('selection')
    expect(vi.mocked(captureImage).mock.calls[0][0]).toMatchObject({ scale: 3 })
  })

  it('copies nothing and says nothing while no shape is selected', async () => {
    useUI.setState({ selection: { nodeIds: [], edgeIds: ['a-connector'] } })
    await copyImageToClipboard('selection')
    expect(captureImage).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
    expect(said()).toEqual([])
  })

  it('says why not in the sentences of the copy of the view, and puts nothing else on the clipboard', async () => {
    select('first')
    vi.stubGlobal('ClipboardItem', undefined)
    await copyImageToClipboard()
    const ofTheView = said()
    useUI.setState({ toasts: [] })
    await copyImageToClipboard('selection')
    expect(said()).toEqual(ofTheView)
    expect(said()).toEqual(['This browser cannot copy pictures to the clipboard. Export a PNG instead.'])

    vi.stubGlobal('ClipboardItem', Item)
    write.mockImplementationOnce(async (items) => {
      await parts(items)
      throw new DOMException('Not allowed', 'NotAllowedError')
    })
    await copyImageToClipboard('selection')
    expect(said().at(-1)).toBe('The browser did not allow copying. Click the page and try again.')

    vi.mocked(captureImage).mockRejectedValueOnce(new Error('The stage is not ready yet. Try again in a moment.'))
    await copyImageToClipboard('selection')
    expect(said().at(-1)).toBe('The picture could not be copied. The stage is not ready yet. Try again in a moment.')
    expect(written).toEqual([])
  })
})

describe('copying the view as an image', () => {
  it('asks for a picture of the view as before, whatever is selected', async () => {
    select('first')
    await copyImageToClipboard()
    expect(vi.mocked(captureImage).mock.calls).toEqual([[{ format: 'png' }]])
    expect(said()).toEqual(['Copied a picture of the view'])
  })
})
