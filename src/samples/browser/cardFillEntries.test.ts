import { describe, expect, it } from 'vitest'
import { renderSvg } from '../../export/svg'
import { coldKiln, coloursBehind, kilns } from '../../export/testing/kilnsThatRun'
import { entriesOf, fillsNamed, idsOf } from '../../export/testing/lanterns'
import { prepareInlineSvg } from './thumbnail'

/* A card lays the SVG of a drawing into the page as markup: the gradients of the fills of its shapes stay with their own card. */

describe('two cards of one drawing in which the fills of shapes run', () => {
  const svg = renderSvg(kilns([{}, { direction: 'right' }, {}])).svg
  const cards = ['card-a', 'card-b'].map((scope) => prepareInlineSvg(svg, scope) ?? '')

  it('hold no id in common, and no id twice', () => {
    const ids = cards.flatMap(idsOf)
    expect(ids.length).toBeGreaterThan(8)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('name with each fill a gradient of their own card, the one that the file names', () => {
    const inFile = fillsNamed(svg)
    expect(inFile).toHaveLength(3)
    cards.forEach((card, at) => {
      const scope = ['card-a', 'card-b'][at]
      expect(entriesOf(card).map(({ id }) => id)).toEqual(entriesOf(svg).map(({ id }) => `${scope}-${id}`))
      expect(fillsNamed(card)).toEqual(inFile.map((id) => `${scope}-${id}`))
    })
  })

  it('keep behind each name that they turned the one colour of the fill, as the file writes it', () => {
    const { fill } = kilns([{}], coldKiln).nodes.k1.style
    expect(coloursBehind(svg)).toEqual([fill, fill, fill])
    for (const card of cards) expect(coloursBehind(card)).toEqual(coloursBehind(svg))
  })
})
