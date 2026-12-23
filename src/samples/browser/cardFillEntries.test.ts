import { describe, expect, it } from 'vitest'
import { renderSvg } from '../../export/svg'
import { coldKiln, coloursBehind, kilns } from '../../export/testing/kilnsThatRun'
import { entriesOf, fillsNamed, idsOf } from '../../export/testing/lanterns'
import { strengthsOfRuns, yards } from '../../export/testing/yardsThatRun'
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

  it('hold the gradient of a zone once each, and the floor of the zone names it, never fainter than a half', () => {
    const file = renderSvg(yards([{}])).svg
    for (const scope of ['card-c', 'card-d']) {
      const card = prepareInlineSvg(file, scope) ?? ''
      const [entry, ...more] = entriesOf(card)
      expect(more).toEqual([])
      expect(entry.id).toBe(`${scope}-${entriesOf(file)[0].id}`)
      expect(fillsNamed(card)).toEqual([entry.id])
      expect(strengthsOfRuns(card)).toEqual(['0.5'])
    }
  })

  it('keep behind each name that they turned the one colour of the fill, as the file writes it', () => {
    const { fill } = kilns([{}], coldKiln).nodes.k1.style
    expect(coloursBehind(svg)).toEqual([fill, fill, fill])
    for (const card of cards) expect(coloursBehind(card)).toEqual(coloursBehind(svg))
  })
})
