import { describe, expect, it } from 'vitest'
import { entriesOf } from '../src/export/testing/lanterns'
import { LINEN_INDIGO, onLinenIndigo, onLinenIntoIndigo, pageOf, printShop } from '../src/export/testing/printShop'
import type { ArchDocument } from '../src/model/types'
import { Exporter } from './render'

/**
 * The SVG that the server makes of a drawing shows a canvas that runs from one colour into another.
 * No server and no browser is started: the exporter is given no built app, and an SVG needs none.
 */

const svgOf = async (doc: ArchDocument): Promise<string> => new TextDecoder().decode((await new Exporter({ appUrl: () => null }).export(doc, 'svg', { embedFont: false })).bytes)

describe('the SVG that the server makes of a drawing whose canvas runs', () => {
  it('holds the gradient of the canvas once in its head, and its page names it with the canvas colour behind', async () => {
    const svg = await svgOf(onLinenIntoIndigo(printShop(2), 'up'))
    const [entry, ...more] = entriesOf(svg)
    expect(more).toEqual([])
    expect(pageOf(svg)?.fill).toBe(`url(#${entry.id}) ${LINEN_INDIGO}`)
    expect(svg.indexOf('<linearGradient')).toBeLessThan(svg.indexOf('<rect '))
  })

  it('holds no gradient where the canvas is one colour', async () => {
    const svg = await svgOf(onLinenIndigo(printShop(2)))
    expect(entriesOf(svg)).toEqual([])
    expect(pageOf(svg)?.fill).toBe(LINEN_INDIGO)
  })
})
