// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { loadCanvasFonts, rasteriseLabel } from './flat/raster'
import { buildPdf } from './pdf'
import { drawnInPdf } from './testing/pdfDrawn'

vi.mock('./flat/raster', async (original) => {
  const real = await original<typeof import('./flat/raster')>()
  return { ...real, rasteriseLabel: vi.fn(real.rasteriseLabel), loadCanvasFonts: vi.fn(real.loadCanvasFonts) }
})

/** A drawing of a box, "Queue", and a free text of plain letters: in the monospace font where `mono` says so. */
function drawing(mono: boolean): ArchDocument {
  const doc = createDocument('Code')
  const layerId = doc.layers[0].id
  doc.nodes.plain = createNode({ id: 'plain', layerId, label: 'Queue' })
  doc.nodes.code = createNode({ id: 'code', layerId, kind: 'text', label: 'if (ready) go()', x: 400, style: mono ? { font: 'mono' } : {} })
  return doc
}

/** A drawing of two boxes in the usual font and the connector between them, whose label is in the monospace font where `mono` says so. */
function piped(mono: boolean): ArchDocument {
  const doc = createDocument('Piped')
  const layerId = doc.layers[0].id
  doc.nodes.well = createNode({ id: 'well', layerId, label: 'Well' })
  doc.nodes.trough = createNode({ id: 'trough', layerId, label: 'Trough', x: 400 })
  doc.edges.pipe = createEdge({ id: 'pipe', source: 'well', target: 'trough', label: 'lifts 30 l', style: mono ? { font: 'mono' } : {} })
  return doc
}

/** How many times the drawing instructions of a PDF begin a text. */
const textsIn = (content: string): number => content.match(/\bBT\b/g)?.length ?? 0

/** The labels the PDF asked to have drawn as pictures: their words and their font. */
const asPictures = () => vi.mocked(rasteriseLabel).mock.calls.map(([label]) => [label.text, label.font])

describe('a PDF of a drawing with words in the monospace font', () => {
  beforeEach(() => vi.clearAllMocks())

  it('draws such words as a picture, plain letters too, and asks the page for the font’s cuts before it draws', async () => {
    await buildPdf(drawing(true))
    expect(vi.mocked(loadCanvasFonts).mock.calls).toEqual([[true]])
    expect(new Set(asPictures().map((label) => label.join(' in ')))).toEqual(new Set(['if (ready) go() in mono']))
  })

  it('draws the same words in the usual font as text, as before: no picture, no font asked of the page', async () => {
    await buildPdf(drawing(false))
    expect(vi.mocked(loadCanvasFonts).mock.calls).toEqual([])
    expect(asPictures()).toEqual([])
  })
})

describe('a PDF of a drawing in which a connector alone says the monospace font, for its label', () => {
  beforeEach(() => vi.clearAllMocks())

  it('draws that label as a picture in the font and asks the page for the font’s cuts before it draws', async () => {
    await buildPdf(piped(true))
    expect(vi.mocked(loadCanvasFonts).mock.calls).toEqual([[true]])
    expect(new Set(asPictures().map((label) => label.join(' in ')))).toEqual(new Set(['lifts 30 l in mono']))
  })

  it('draws the same label in the usual font as text, as before: no picture, no font asked of the page', async () => {
    await buildPdf(piped(false))
    expect(vi.mocked(loadCanvasFonts).mock.calls).toEqual([])
    expect(asPictures()).toEqual([])
  })

  it('still draws the page where no canvas stands to draw the picture: as many texts begun as without the word', async () => {
    const inFont = textsIn(await drawnInPdf(piped(true)))
    const pictures = vi.mocked(rasteriseLabel).mock.results.map((result) => result.value)
    expect(pictures.length).toBeGreaterThan(0)
    expect(pictures.filter((picture) => picture !== null)).toEqual([])
    // The names of the two boxes and the label of the connector, at the least.
    expect(inFont).toBeGreaterThanOrEqual(3)
    expect(inFont).toBe(textsIn(await drawnInPdf(piped(false))))
  })
})
