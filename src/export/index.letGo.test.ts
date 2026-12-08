import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { exportDiagram } from './index'
import { buildPdf } from './pdf'

/*
 * An export that was let go while its file was made. What makes the file and what hears of the pictures that it
 * leaves out stand in here, so that what the export hands on and says can be seen.
 */
const LEFT_OUT = 'A picture of the drawing is left out of this file: it took too long to draw. Replace it with a PNG of it.'

vi.mock('./pdf', async (original) => ({ ...(await original<typeof import('./pdf')>()), buildPdf: vi.fn(async () => new Blob(['pages'])) }))
vi.mock('../art/drawn', async (original) => ({
  ...(await original<typeof import('../art/drawn')>()),
  hearingWhatIsLeftOut: vi.fn(async (make: () => Promise<unknown>) => ({ made: await make(), leftOut: LEFT_OUT })),
}))

beforeEach(() => {
  vi.clearAllMocks()
  useDoc.getState().setDocument(createDocument('Let go'))
  useUI.setState({ toasts: [] })
})

describe('the export of a PDF', () => {
  it('hands its signal to what makes the PDF', async () => {
    const { signal } = new AbortController()
    await exportDiagram('pdf', { includeView: false, signal })
    expect(vi.mocked(buildPdf).mock.calls.at(-1)?.[1]).toMatchObject({ signal })
  })

  it('says what a file leaves out once the file is made', async () => {
    await exportDiagram('pdf', { includeView: false })
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([LEFT_OUT])
  })

  it('says nothing of a picture that is too large for a PDF where the export was let go: no file is made', async () => {
    const letGo = new AbortController()
    vi.mocked(buildPdf).mockImplementationOnce(async (_doc, options) => {
      options?.tell?.('too-large', 'data:first')
      letGo.abort()
      return new Blob(['pages'])
    })
    await expect(exportDiagram('pdf', { includeView: false, signal: letGo.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect(useUI.getState().toasts).toEqual([])
  })

  it('says nothing of a file that is not made: an export that was let go while its file was made ends so, without a word', async () => {
    const letGo = new AbortController()
    vi.mocked(buildPdf).mockImplementationOnce(async () => {
      letGo.abort()
      return new Blob(['pages'])
    })
    await expect(exportDiagram('pdf', { includeView: false, signal: letGo.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect(useUI.getState().toasts).toEqual([])
  })
})
