import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { picturesNotInFile } from '../ui/explain/words'
import { captureImage } from './image'
import { exportDiagram } from './index'

/*
 * A picture of the stage whose frame left pictures bare. What takes the picture and what hears of its frames
 * stand in here (no test has a canvas), so that what the export says after the file is made can be seen.
 */
const frames = vi.hoisted(() => ({ bare: 0 }))

vi.mock('./image', async (original) => ({
  ...(await original<typeof import('./image')>()),
  captureImage: vi.fn(async () => ({ blob: new Blob(['picture']), dataUrl: 'data:image/png;base64,AA==', width: 8, height: 8 })),
}))
vi.mock('./capture', async (original) => ({
  ...(await original<typeof import('./capture')>()),
  whenDiagramIsSteady: vi.fn(async () => undefined),
  hearingPicturesLeftBare: vi.fn(async (make: () => Promise<unknown>) => ({ made: await make(), bare: frames.bare })),
}))

const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

beforeEach(() => {
  vi.clearAllMocks()
  frames.bare = 0
  useDoc.getState().setDocument(createDocument('Photos'))
  useUI.setState({ toasts: [] })
})

describe('a saved picture of a stage that left pictures bare', () => {
  it('says once the file is made how many pictures it does not hold and which files hold them all', async () => {
    frames.bare = 16
    await exportDiagram('png')
    expect(vi.mocked(captureImage)).toHaveBeenCalledTimes(1)
    expect(said()).toEqual(['16 pictures are not drawn in this file: export the diagram as SVG or PDF to get every picture.'])
  })

  it('says it of one picture in the singular', async () => {
    frames.bare = 1
    await exportDiagram('jpeg')
    expect(said()).toEqual(['1 picture is not drawn in this file: export the diagram as SVG or PDF to get every picture.'])
    expect(said()).toEqual([picturesNotInFile(1)])
  })

  it('says it once for a second file of the same stage while the sentence stands', async () => {
    frames.bare = 16
    await exportDiagram('png')
    await exportDiagram('webp')
    expect(said()).toEqual([picturesNotInFile(16)])
  })

  it('says nothing of a stage that draws every picture', async () => {
    await exportDiagram('png')
    expect(said()).toEqual([])
  })

  it('says nothing where the export was let go: no file is made', async () => {
    frames.bare = 16
    const letGo = new AbortController()
    vi.mocked(captureImage).mockImplementationOnce(async () => {
      letGo.abort()
      return { blob: new Blob(['picture']), dataUrl: 'data:image/png;base64,AA==', width: 8, height: 8 }
    })
    await expect(exportDiagram('png', { signal: letGo.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect(said()).toEqual([])
  })
})
