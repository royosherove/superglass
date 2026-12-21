import { describe, expect, it, vi } from 'vitest'
import { renderSvg } from './svg'
import { entryOfShape, fillsByShape, kilns, ownPairs } from './testing/kilnsThatRun'
import { entriesOf, idsOf } from './testing/lanterns'

/* Every gradient of a fill is here made to bear one mark: the sum that the mark is cut from answers one text for every text. */
vi.mock('../files/sha256', () => ({ sha256: () => 'c0ffee'.repeat(11).slice(0, 64) }))

describe('a saved SVG in which unlike runs of fills bear one mark', () => {
  it('gives no id twice: the second and the third gradient get a count behind the mark, and each fill names the gradient of its own shape', () => {
    const doc = kilns(ownPairs(3))
    const svg = renderSvg(doc).svg
    const entries = entriesOf(svg)
    expect(entries.map(({ id }) => id)).toEqual(['run-c0ffeec0ffee', 'run-c0ffeec0ffee-2', 'run-c0ffeec0ffee-3'])
    expect(new Set(idsOf(svg)).size).toBe(idsOf(svg).length)
    const texts = new Map(entries.map(({ id, text }) => [id, text]))
    for (const node of Object.values(doc.nodes)) expect(texts.get(fillsByShape(svg).get(node.id)!)).toBe(entryOfShape(node, fillsByShape(svg).get(node.id)!))
  })
})
