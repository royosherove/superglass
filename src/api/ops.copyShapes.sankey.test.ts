import { describe, expect, it } from 'vitest'
import { bandsOf, barsOf, SANKEY_LIMITS, sankeysMadeTrue, sankeysOf } from '../model/sankey'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, DiagramContent } from '../model/types'
import { applyOps } from './ops'
import { full, inAll } from './testing/sankeysInAll'

/**
 * copyShapes of bars with the bands between them: the copies are a Sankey of their own, as a person's copy
 * is, and the answer says which. No copy is a band of the Sankey of its original.
 */

const BARS = ['Salary', 'Budget', 'Other', 'Rent', 'Food', 'Travel', 'Savings', 'Fun', 'Spending']
const amounts = (content: DiagramContent, sankey: string): number[] => bandsOf(content, sankey).map((band) => band.value)
const repairs = (content: DiagramContent) => sankeysMadeTrue(content, SANKEY_LIMITS.sankeysOfDocument).repairs

describe('copyShapes of the bars of a Sankey', () => {
  it('makes a second Sankey of the copies and says its id; the first keeps its bars and its bands', () => {
    const start = budget()
    const { doc, results } = applyOps(start, [{ op: 'copyShapes', shapes: BARS }])
    expect(results[0].say).toMatch(/^Copied 9 shapes and 8 connectors beside their originals in the diagram: .* The copied bands are a Sankey of their own, sk2\.$/)
    expect(sankeysOf(doc).map((sankey) => sankey.id)).toEqual(['sk1', 'sk2'])
    expect(barsOf(doc, 'sk1').map((bar) => bar.id)).toEqual(BARS)
    expect(bandsOf(doc, 'sk1').map((band) => band.id)).toEqual(bandsOf(start, 'sk1').map((band) => band.id))
    expect(amounts(doc, 'sk1')).toEqual(amounts(start, 'sk1'))
    expect(barsOf(doc, 'sk2').map((bar) => bar.id)).toEqual(results[0].ids)
    expect(amounts(doc, 'sk2')).toEqual(amounts(start, 'sk1'))
    expect(repairs(doc)).toEqual([])
  })

  it('of some bars makes a Sankey of those bars, and a Sankey made later in the batch gets the next id', () => {
    const { doc, results } = applyOps(budget(), [
      { op: 'copyShapes', shapes: ['Budget', 'Rent', 'Food'] },
      { op: 'setSankey', links: [{ from: 'Mine', to: 'Mill', value: 7 }] },
    ])
    expect(results[0].say).toContain('The copied bands are a Sankey of their own, sk2.')
    expect(amounts(doc, 'sk2')).toEqual([30, 10])
    expect(sankeysOf(doc).map((sankey) => sankey.id)).toEqual(['sk1', 'sk2', 'sk3'])
    expect(amounts(doc, 'sk1')).toEqual([80, 20, 30, 10, 15, 25, 15, 5])
  })

  it('into the diagram inside a shape makes the Sankey there, under an id that no Sankey of the document has', () => {
    const boxed = applyOps(budget(), [{ op: 'addShape', label: 'Box', id: 'box' }, { op: 'createSubDiagram', shape: 'box' }]).doc
    const { doc, results } = applyOps(boxed, [{ op: 'copyShapes', shapes: ['Budget', 'Rent'], into: 'Inside Box' }])
    const [inside] = Object.values(doc.diagrams ?? {})
    expect(results[0].say).toContain('The copied bands are a Sankey of their own, sk2.')
    expect(sankeysOf(inside).map((sankey) => sankey.id)).toEqual(['sk2'])
    expect(amounts(inside, 'sk2')).toEqual([30])
    expect(sankeysOf(doc).map((sankey) => sankey.id)).toEqual(['sk1'])
    expect(amounts(doc, 'sk1')).toEqual([80, 20, 30, 10, 15, 25, 15, 5])
  })

  it('says nothing of a Sankey where no band is copied', () => {
    expect(applyOps(budget(), [{ op: 'copyShapes', shapes: ['Rent', 'Food'] }]).results[0].say).not.toContain('Sankey')
  })
})

describe('copyShapes where no Sankey more is kept', () => {
  const plainCopy = (doc: ArchDocument, content: DiagramContent, connectors: readonly string[] | undefined): void => {
    expect(connectors).toHaveLength(1)
    expect(content.edges[connectors![0]].sankey).toBeUndefined()
    expect(inAll(doc)).toBe(SANKEY_LIMITS.sankeysOfDocument)
  }

  it('in a diagram that is full copies the bands as plain connectors and says why', () => {
    const { doc, results } = applyOps(full().doc, [{ op: 'copyShapes', shapes: ['a1', 'b1'] }])
    expect(results[0].say).toContain('The diagram holds 200 Sankeys, which is the most: the copied bands are plain connectors.')
    plainCopy(doc, doc, results[0].connectors)
  })

  it('of bars of two Sankeys into a diagram with room for one says the one that was made and that the other found no room', () => {
    const whole = full(0, SANKEY_LIMITS.sankeys - 1)
    const { doc, results } = applyOps(whole.doc, [{ op: 'copyShapes', shapes: ['a1', 'b1', 'a2', 'b2'], into: whole.inside[8] }])
    expect(results[0].say).toMatch(/The copied bands are a Sankey of their own, sk\d+\. .* holds 200 Sankeys, which is the most: 1 of the 2 copied Sankeys found room, and the bands of the other are plain connectors\./)
    expect(sankeysOf(doc.diagrams![whole.inside[8]])).toHaveLength(SANKEY_LIMITS.sankeys)
  })

  it('into a diagram with room in a document that is full copies the bands as plain connectors and says why', () => {
    const whole = full()
    const { doc, results } = applyOps(whole.doc, [{ op: 'copyShapes', shapes: ['a1', 'b1'], into: whole.inside[9] }])
    expect(results[0].say).toContain('The document holds 2,000 Sankeys, which is the most: the copied bands are plain connectors.')
    plainCopy(doc, doc.diagrams![whole.inside[9]], results[0].connectors)
  })
})
