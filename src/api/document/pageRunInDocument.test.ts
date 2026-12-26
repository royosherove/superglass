import { describe, expect, it } from 'vitest'
import { renderSvg } from '../../export/svg'
import { entriesOf, idsOf } from '../../export/testing/lanterns'
import { LINEN_INDIGO, onLinenIndigo, onLinenIntoIndigo, printShop } from '../../export/testing/printShop'
import { createDocument } from '../../model/defaults'
import { contentOf, diagramAsDocument, flattenToRoot } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { designDocument } from './build'
import { documentHtml } from './html'
import { picturesAsked } from './pictures'

/*
 * The design document as one HTML page lays several pictures of one drawing side by side. Where the canvas of
 * the drawing runs from one colour into another, each picture holds the gradient of its own page under an id of
 * that picture, and its page names it.
 */

const MADE = '2026-12-25T21:00:00.000Z'

/** A print shop of three presses; the first holds a diagram of two presses inside. */
function shopWithRollers(): ArchDocument {
  const doc = printShop(3)
  doc.nodes['press-1'] = { ...doc.nodes['press-1'], explodesTo: 'rollers' }
  doc.diagrams = { rollers: { ...createDocument('Rollers'), ...contentOf(printShop(2)), id: 'rollers', name: 'Rollers' } }
  return doc
}

/** The pictures of the document of a drawing as its HTML page holds them, and the page. */
function pageOfDocument(doc: ArchDocument): { html: string; pictures: string[] } {
  const document = designDocument(doc, { made: MADE })
  const files: Record<string, string> = {}
  for (const picture of picturesAsked(document)) {
    const shown = picture.diagram === null ? flattenToRoot(doc) : diagramAsDocument(doc, picture.diagram)
    if (shown) files[picture.key] = renderSvg(shown, { layerIds: picture.layer === undefined ? shown.layers.map((layer) => layer.id) : [picture.layer] }).svg
  }
  const html = documentHtml(document, files)
  return { html, pictures: html.match(/<svg\b[^]*?<\/svg>/g) ?? [] }
}

describe('the design document as HTML of a drawing whose canvas runs', () => {
  const { html, pictures } = pageOfDocument(onLinenIntoIndigo(shopWithRollers(), 'left'))

  it('holds in each picture the gradient of its page once, under an id of that picture, and the page names it with the canvas colour behind', () => {
    expect(pictures.length).toBeGreaterThanOrEqual(2)
    for (const svg of pictures) {
      const [entry, ...more] = entriesOf(svg)
      expect(more).toEqual([])
      expect(entry.id).toMatch(/^p[0-9]+-run-[0-9a-f]{12}$/)
      expect(svg.match(/<rect [^>]* fill="url\([^>]*>/g)).toEqual([expect.stringContaining(` fill="url(#${entry.id}) ${LINEN_INDIGO}"`)])
    }
  })

  it('holds no id twice in the page', () => {
    expect(new Set(idsOf(html)).size).toBe(idsOf(html).length)
  })

  it('holds no gradient where the canvas is one colour', () => {
    const plain = pageOfDocument(onLinenIndigo(shopWithRollers()))
    expect(plain.pictures.length).toBe(pictures.length)
    expect(entriesOf(plain.html)).toEqual([])
  })
})
