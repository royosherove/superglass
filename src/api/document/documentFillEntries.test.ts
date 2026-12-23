import { describe, expect, it } from 'vitest'
import { renderSvg } from '../../export/svg'
import { coldKiln, coloursBehind, kiln, kilns } from '../../export/testing/kilnsThatRun'
import { entriesOf, fillsNamed, idsOf } from '../../export/testing/lanterns'
import { strengthsOfRuns, yards } from '../../export/testing/yardsThatRun'
import { createDocument } from '../../model/defaults'
import { contentOf, diagramAsDocument, flattenToRoot } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { designDocument } from './build'
import { documentHtml } from './html'
import { picturesAsked } from './pictures'

/**
 * The design document as one HTML page lays several pictures of one drawing side by side. Each picture in which
 * the fill of a shape runs holds its own gradients: no id stands twice in the page, and a fill names a gradient
 * of its own picture, also where two pictures hold the same gradient.
 */

const MADE = '2026-12-21T19:00:00.000Z'

/** Three kilns; the first holds a diagram of two kilns inside, one of them with the run of the first. */
function works(): ArchDocument {
  const doc = kilns([{}, { direction: 'right' }, { kind: 'ellipse', direction: 'up' }], kiln, 'Works')
  const inside = kilns([{}, { kind: 'hexagon', direction: 'left' }], kiln, 'Inside the first kiln')
  doc.nodes.k1 = { ...doc.nodes.k1, explodesTo: 'within' }
  doc.diagrams = { within: { ...createDocument('Within'), ...contentOf(inside), id: 'within', name: 'Inside the first kiln' } }
  return doc
}

/** The pictures of the document of a drawing as its HTML page holds them, and the page. */
function pageOf(doc: ArchDocument): { html: string; pictures: string[] } {
  const document = designDocument(doc, { made: MADE })
  const files: Record<string, string> = {}
  for (const picture of picturesAsked(document)) {
    const shown = picture.diagram === null ? flattenToRoot(doc) : diagramAsDocument(doc, picture.diagram)
    if (shown) files[picture.key] = renderSvg(shown, { layerIds: picture.layer === undefined ? shown.layers.map((layer) => layer.id) : [picture.layer] }).svg
  }
  const html = documentHtml(document, files)
  return { html, pictures: html.match(/<svg\b[^]*?<\/svg>/g) ?? [] }
}

describe('the design document as HTML of a drawing in which the fills of shapes run', () => {
  const { html, pictures } = pageOf(works())
  const held = pictures.map((svg) => ({ entries: entriesOf(svg).map(({ id }) => id), fills: fillsNamed(svg) })).filter(({ entries }) => entries.length > 0)

  it('holds the gradients of each picture under ids of that picture, and no id of the page stands twice', () => {
    expect(held.length).toBeGreaterThanOrEqual(2)
    expect(new Set(idsOf(html)).size).toBe(idsOf(html).length)
    for (const { entries } of held) expect(entries.filter((id) => !/^p[0-9]+-run-[0-9a-f]{12}$/.test(id))).toEqual([])
  })

  it('names with each fill a gradient of the picture that the fill stands in', () => {
    expect(held.flatMap(({ fills }) => fills).length).toBeGreaterThanOrEqual(5)
    for (const { entries, fills } of held) {
      expect(fills.length).toBe(entries.length)
      expect(fills.filter((id) => !entries.includes(id))).toEqual([])
    }
  })

  it('keeps behind each name that it turned the one colour of the fill, as the file of the picture writes it', () => {
    const { fill } = kilns([{}], coldKiln).nodes.k1.style
    for (const svg of pictures.filter((picture) => entriesOf(picture).length > 0)) {
      expect(coloursBehind(svg)).toEqual(fillsNamed(svg).map(() => fill))
      expect(svg).toMatch(new RegExp(` fill="url\\(#p[0-9]+-run-[0-9a-f]{12}\\) ${fill}"`))
    }
  })

  it('holds in each picture of a zone that runs the gradient of the zone once, and the floor of the zone names it, never fainter than a half', () => {
    const ofAYard = pageOf(yards([{ direction: 'right' }], kiln, 'Yard')).pictures
    expect(ofAYard.length).toBeGreaterThanOrEqual(1)
    for (const svg of ofAYard) {
      const [entry, ...more] = entriesOf(svg)
      expect(more).toEqual([])
      expect(entry.id).toMatch(/^p[0-9]+-run-[0-9a-f]{12}$/)
      expect(fillsNamed(svg)).toEqual([entry.id])
      expect(strengthsOfRuns(svg)).toEqual(['0.5'])
    }
  })

  it('writes the gradient that the picture from above and the picture of the diagram inside both hold once in each, under two ids', () => {
    const bare = (svg: string): string[] => entriesOf(svg).map(({ text }) => text.replace(/ id="[^"]*"/, ''))
    const [above, inside] = [pictures[0], pictures[pictures.length - 1]]
    const both = bare(above).filter((text) => bare(inside).includes(text))
    expect(both).toHaveLength(1)
    const idIn = (svg: string): string => entriesOf(svg).find(({ text }) => text.replace(/ id="[^"]*"/, '') === both[0])!.id
    expect(idIn(above)).not.toBe(idIn(inside))
    expect(idIn(above).replace(/^p[0-9]+-/, '')).toBe(idIn(inside).replace(/^p[0-9]+-/, ''))
  })
})
