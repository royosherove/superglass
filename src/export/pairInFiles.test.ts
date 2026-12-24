// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode, DEFAULT_EDGE_STYLE } from '../model/defaults'
import { twoLines } from '../model/lineAtRest'
import type { TwoLines } from '../model/lineAtRest'
import type { ArchDocument } from '../model/types'
import { pairMeasure } from './flat/connectors'
import { linePoints } from './flat/pptxSlide'
import { inchesAUnitOn, lettersOf, lineOf, paintedInPdf, slideObjects } from './testing/filesRead'
import type { SlideObject } from './testing/filesRead'

/*
 * A connector that means trust in the files that are made of a drawing: a PDF is the SVG handed to its
 * converter, so it strokes the two lines of the pair; a slide lays the two lines as two objects
 * (./pairOnSlide.test.ts holds how).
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

  it('is two freeforms on a slide where the same connector without the word is one, and no other object moves', async () => {
    const pair = await slideObjects(drawing('trusts'))
    const single = await slideObjects(drawing())
    const ofConnector = ({ name }: SlideObject): boolean => name.startsWith('Lender to Holder')
    const freeforms = (objects: SlideObject[]): SlideObject[] => objects.filter((object) => ofConnector(object) && lineOf(object).freeform)
    expect(freeforms(single)).toHaveLength(1)
    expect(freeforms(pair)).toHaveLength(2)
    // Each is as wide as the deck makes one line of the pair, at the scale that the slide laid the two shapes at.
    const scale = inchesAUnitOn(pair, ['Lender', 'Holder'], 500)
    const { line } = pairMeasure(twoLines({ means: 'trusts' }, DEFAULT_EDGE_STYLE.width) as TwoLines)
    const wide = linePoints(line, { scale, x: Number, y: Number, fontFace: '' })
    for (const freeform of freeforms(pair)) expect(Math.abs(lineOf(freeform).points - wide)).toBeLessThan(0.011)
    expect(lineOf(freeforms(single)[0]).points).toBeGreaterThan(wide * 1.5)
    // What is not of the connector stands in its order with its letters: the number of an object says its place, and one object more lies before it.
    const others = (objects: SlideObject[]): string[] => objects.filter((object) => !ofConnector(object)).map(lettersOf)
    expect(others(pair).length).toBeGreaterThan(1)
    expect(others(pair)).toEqual(others(single))
  })
})
