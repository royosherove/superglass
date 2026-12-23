import { describe, expect, it } from 'vitest'
import { coldKiln, coloursBehind, entryOfShape, kilns, MARKED } from '../src/export/testing/kilnsThatRun'
import { entriesOf, fillsNamed } from '../src/export/testing/lanterns'
import { strengthsOfRuns, yards } from '../src/export/testing/yardsThatRun'
import type { ArchDocument } from '../src/model/types'
import { Exporter } from './render'

/**
 * The SVG that the server makes of a drawing shows the fill of a shape that runs from one colour into another.
 * No server and no browser is started: the exporter is given no built app, and an SVG needs none.
 */

const svgOf = async (doc: ArchDocument): Promise<string> => new TextDecoder().decode((await new Exporter({ appUrl: () => null }).export(doc, 'svg', { embedFont: false })).bytes)

describe('the SVG that the server makes of a drawing in which the fills of shapes run', () => {
  it('holds the gradient of each run once in its head, and each fill names its own', async () => {
    const doc = kilns([{}, { kind: 'parallelogram', direction: 'up' }, {}])
    const svg = await svgOf(doc)
    const entries = entriesOf(svg)
    expect(entries.map(({ id }) => MARKED.test(id))).toEqual([true, true])
    expect(entries.map(({ text }) => text)).toEqual([entryOfShape(doc.nodes.k1, entries[0].id), entryOfShape(doc.nodes.k2, entries[1].id)])
    expect(fillsNamed(svg)).toEqual([entries[0].id, entries[1].id, entries[0].id])
    expect(coloursBehind(svg)).toEqual(Object.values(kilns([{}, { kind: 'parallelogram', direction: 'up' }, {}], coldKiln).nodes).map((node) => node.style.fill))
    expect(svg.indexOf('<linearGradient')).toBeLessThan(svg.indexOf('<g id="layer-'))
  })

  it('holds the gradient of a zone once in its head, and the floor of the zone names it, never fainter than a half', async () => {
    const doc = yards([{ direction: 'left' }])
    const svg = await svgOf(doc)
    const [entry, ...more] = entriesOf(svg)
    expect(more).toEqual([])
    expect(entry.text).toBe(entryOfShape(doc.nodes.k1, entry.id))
    expect(fillsNamed(svg)).toEqual([entry.id])
    expect(strengthsOfRuns(svg)).toEqual(['0.5'])
  })
})
