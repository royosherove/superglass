// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { loadCanvasFonts, rasteriseLabel } from './flat/raster'
import { buildPdf } from './pdf'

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
