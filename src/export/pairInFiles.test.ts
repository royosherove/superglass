// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { paintedInPdf, slideObjects } from './testing/filesRead'

/*
 * A connector that means trust in the files that are made of a drawing: a PDF is the SVG handed to its
 * converter, so it strokes the two lines of the pair; a slide draws one line.
 */

/** A lender and a holder with one bent connector, with the word or without it. */
function drawing(means?: 'trusts'): ArchDocument {
  const doc = createDocument('Who lends the keys')
  const layerId = doc.layers[0].id
  doc.nodes.lender = createNode({ id: 'lender', kind: 'box', layerId, x: 0, z: 0, label: 'Lender' })
  doc.nodes.holder = createNode({ id: 'holder', kind: 'box', layerId, x: 500, z: 300, label: 'Holder' })
  doc.edges.lends = { ...createEdge({ id: 'lends', source: 'lender', target: 'holder' }), ...(means && { means }) }
  return doc
}

describe('a connector that means trusts in a PDF and on a slide', () => {
  it('is stroked as two lines in a PDF where the same connector without the word is stroked as one', async () => {
    const pair = await paintedInPdf(drawing('trusts'))
    const single = await paintedInPdf(drawing())
    expect(pair.stroked - single.stroked).toBe(1)
    expect(pair.filled).toBe(single.filled)
  })

  it('is one line on a slide: the same letters as without the word', async () => {
    const pair = await slideObjects(drawing('trusts'))
    expect(pair.length).toBeGreaterThan(2)
    expect(pair.map((object) => object.xml)).toEqual((await slideObjects(drawing())).map((object) => object.xml))
  })
})
