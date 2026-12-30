import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer } from '../model/defaults'
import { bakeryStack, pairsOverOneAnother } from '../model/testing/bakeryStack'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { captureImage } from './image'
import { exportDiagram } from './index'
import { buildPdf } from './pdf'
import { buildPptx } from './pptx'
import { renderSvg } from './svg'

/*
 * A picture asked for of layers by name (`ExportOptions.layerIds`: the server's `options.layer`) holds those
 * layers alone in every DRAWN form the page makes: the pages of a PDF, the slides, the SVG. The stage's own
 * picture (a PNG, the picture that opens a PDF) is taken as ever. What draws stands in here, so that what the
 * export hands each can be seen.
 */
vi.mock('./image', async (original) => ({
  ...(await original<typeof import('./image')>()),
  captureImage: vi.fn(async () => ({ blob: new Blob(['picture'], { type: 'image/png' }), dataUrl: 'data:image/png;base64,AA==', width: 8, height: 8 })),
}))
vi.mock('./pdf', async (original) => ({ ...(await original<typeof import('./pdf')>()), buildPdf: vi.fn(async () => new Blob(['pages'])) }))
vi.mock('./pptx', async (original) => ({ ...(await original<typeof import('./pptx')>()), buildPptx: vi.fn(async () => new Blob(['slides'])) }))
vi.mock('./svg', async (original) => ({ ...(await original<typeof import('./svg')>()), renderSvg: vi.fn(() => ({ svg: '<svg/>', width: 8, height: 8 })) }))

const ASKED = ['upper']

/** The options a builder was handed the last time it was called. */
const handed = (builder: unknown): unknown => (vi.mocked(builder as (...args: never[]) => unknown).mock.calls as unknown[][]).at(-1)?.[1]

beforeEach(() => {
  vi.clearAllMocks()
  const doc = createDocument('Two layers')
  doc.layers.push(createLayer('Upper', 1, 'upper'))
  useDoc.getState().setDocument(doc)
})

describe('a picture asked for of layers by name', () => {
  it.each([
    ['pdf', buildPdf],
    ['pptx', buildPptx],
  ] as const)('hands the builder of a %s the layers that were asked for', async (format, builder) => {
    await exportDiagram(format, { layerIds: ASKED, includeView: false })
    expect(handed(builder)).toMatchObject({ layerIds: ASKED })
  })

  it('hands them to the SVG the page draws', async () => {
    await exportDiagram('svg', { layerIds: ASKED, embedFont: false })
    expect(handed(renderSvg)).toMatchObject({ layerIds: ASKED })
  })

  it('asks the stage for its picture as it does of the whole drawing: a PNG and the picture that opens a PDF keep the lines that leave the layers', async () => {
    await exportDiagram('png')
    await exportDiagram('pdf', { includeView: true })
    const ofTheDrawing = vi.mocked(captureImage).mock.calls.splice(0)
    await exportDiagram('png', { layerIds: ASKED })
    await exportDiagram('pdf', { layerIds: ASKED, includeView: true })
    expect(vi.mocked(captureImage).mock.calls).toEqual(ofTheDrawing)
  })
})

describe('a picture of the drawing as it stands (no layer asked for by name)', () => {
  it('says nothing of layers to the builders: a hidden layer keeps its ghost lines', async () => {
    await exportDiagram('pdf', { includeView: false })
    await exportDiagram('pptx', { includeView: false })
    await exportDiagram('svg', { embedFont: false })
    for (const builder of [buildPdf, buildPptx, renderSvg]) expect(handed(builder)).not.toHaveProperty('layerIds')
  })

  it('takes nothing but a list for the layers: a word that is no list is as no word', async () => {
    await exportDiagram('pdf', { layerIds: 'upper' as unknown as string[], includeView: false })
    expect(handed(buildPdf)).not.toHaveProperty('layerIds')
  })
})

describe('a drawing whose layers lie apart in the flat view', () => {
  /** The drawing a builder was handed the last time it was called. */
  const drawn = (builder: unknown): ArchDocument => (vi.mocked(builder as (...args: never[]) => unknown).mock.calls as unknown[][]).at(-1)?.[0] as ArchDocument

  it.each([
    ['pdf', buildPdf],
    ['pptx', buildPptx],
    ['svg', renderSvg],
  ] as const)('is handed to the builder of a %s laid apart, and of one layer alone as it stands', async (format, builder) => {
    useDoc.getState().setDocument(bakeryStack())
    await exportDiagram(format, { includeView: false, embedFont: false })
    expect(pairsOverOneAnother(drawn(builder))).toEqual([])
    await exportDiagram(format, { includeView: false, embedFont: false, layerIds: ['Kitchen'] })
    expect(pairsOverOneAnother(drawn(builder))).toHaveLength(12)
  })
})

describe('the font asked for of a deck', () => {
  it('is handed to the builder of the slides', async () => {
    await exportDiagram('pptx', { fontFace: 'Calibri', includeView: false })
    expect(handed(buildPptx)).toMatchObject({ fontFace: 'Calibri' })
  })

  it('is left out where none was asked for: the builder sets its own', async () => {
    await exportDiagram('pptx', { includeView: false })
    expect(handed(buildPptx)).not.toHaveProperty('fontFace')
  })
})
