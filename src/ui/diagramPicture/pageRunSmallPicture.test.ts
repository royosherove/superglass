import { describe, expect, it } from 'vitest'
import { entriesOf } from '../../export/testing/lanterns'
import { INDIGO, LINEN, LINEN_INDIGO, onLinenIndigo, onLinenIntoIndigo, pageOf, printShop } from '../../export/testing/printShop'
import { diagramPicture } from './picture'
import { holding } from './testing/holding'

/* The small picture of a diagram inside a shape draws the canvas of its drawing as the SVG file of the diagram does. */

describe('the small picture of a diagram inside a shape, of a drawing whose canvas runs', () => {
  it('holds the gradient of the canvas once, and its page names it with the canvas colour behind', () => {
    const svg = diagramPicture(onLinenIntoIndigo(holding(printShop(2)), 'right'), 'inner') ?? ''
    const [entry, ...more] = entriesOf(svg)
    expect(more).toEqual([])
    expect(Array.from(entry.text.matchAll(/ stop-color="([^"]*)"/g), (found) => found[1])).toEqual([LINEN, INDIGO])
    expect(pageOf(svg)?.fill).toBe(`url(#${entry.id}) ${LINEN_INDIGO}`)
  })

  it('holds no gradient on a canvas in one colour, and its page is that colour', () => {
    const svg = diagramPicture(onLinenIndigo(holding(printShop(2))), 'inner') ?? ''
    expect(entriesOf(svg)).toEqual([])
    expect(pageOf(svg)?.fill).toBe(LINEN_INDIGO)
  })
})
