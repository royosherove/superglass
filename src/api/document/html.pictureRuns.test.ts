import { describe, expect, it } from 'vitest'
import { renderSvg } from '../../export/svg'
import { drawingOfPictures, entriesOf, fillsNamed, idsOf, kite, lantern, ROSE_TO_NAVY, TEAL_TO_OCHRE } from '../../export/testing/lanterns'
import { createDocument } from '../../model/defaults'
import { contentOf, diagramAsDocument, flattenToRoot } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { designDocument } from './build'
import { documentHtml } from './html'
import { picturesAsked } from './pictures'

/**
 * The design document as one HTML page lays several pictures of one drawing side by side. Each picture whose
 * fills run holds its own gradients: no id stands twice in the page, and a fill names a gradient of its own
 * picture, also where a wide picture is written once and shown in parts.
 */

const MADE = '2026-12-21T09:00:00.000Z'

/** Two lanterns and a kite, `apart` units from one to the next; the first holds a diagram of a lantern and a kite inside. */
function lights(apart: number): ArchDocument {
  const doc = drawingOfPictures([{ text: lantern(ROSE_TO_NAVY, TEAL_TO_OCHRE) }, { text: lantern(TEAL_TO_OCHRE) }, { text: kite(TEAL_TO_OCHRE) }])
  Object.values(doc.nodes).forEach((node, at) => (node.position = { ...node.position, x: at * apart }))
  const inside = drawingOfPictures([{ text: lantern(TEAL_TO_OCHRE, ROSE_TO_NAVY) }, { text: kite(ROSE_TO_NAVY) }], 'Inside the first light')
  doc.nodes.s1 = { ...doc.nodes.s1, explodesTo: 'within' }
  doc.diagrams = { within: { ...createDocument('Within'), ...contentOf(inside), id: 'within', name: 'Inside the first light' } }
  return doc
}

/** The document of a drawing as HTML, made of the SVG of every picture that it asks for, and those pictures as the page holds them. */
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

/** The pictures of a page that hold a gradient of a picture: each with the ids of its gradients and the ids that its fills name. */
const running = (pictures: readonly string[]) =>
  pictures.map((svg) => ({ entries: entriesOf(svg).map(({ id }) => id), fills: fillsNamed(svg) })).filter(({ entries }) => entries.length > 0)

describe('the design document as HTML of a drawing whose pictures run', () => {
  it('holds the gradients of each picture under ids of that picture, and no id of the page stands twice', () => {
    const { html, pictures } = pageOf(lights(260))
    const held = running(pictures)
    expect(held.length).toBeGreaterThanOrEqual(2)
    expect(new Set(held.flatMap(({ entries }) => entries)).size).toBe(held.reduce((count, { entries }) => count + entries.length, 0))
    expect(new Set(idsOf(html)).size).toBe(idsOf(html).length)
    for (const { entries } of held) expect(entries.every((id) => /^p[0-9]+-run-fill(?:-2)?$/.test(id))).toBe(true)
  })

  it('names with each fill a gradient of the picture that the fill stands in', () => {
    const { pictures } = pageOf(lights(260))
    const held = running(pictures)
    expect(held.flatMap(({ fills }) => fills).length).toBeGreaterThanOrEqual(8)
    for (const { entries, fills } of held) {
      expect(fills.length).toBeGreaterThan(0)
      expect(fills.filter((id) => !entries.includes(id))).toEqual([])
    }
  })

  it('holds the two runs of the first lantern as two gradients, in the picture from above and in the picture of the diagram inside', () => {
    const { pictures } = pageOf(lights(260))
    const stops = (svg: string): string[] => entriesOf(svg).map(({ text }) => text.replace(/ id="[^"]*"/, ''))
    const [above, inside] = [pictures[0], pictures[pictures.length - 1]]
    expect(stops(above)).toHaveLength(2)
    expect(stops(inside).toSorted()).toEqual(stops(above).toSorted())
    expect(entriesOf(above)[0].id).not.toBe(entriesOf(inside)[0].id)
  })

  it('writes a picture that is shown in parts once, with its gradients, and no id stands twice', () => {
    const { html, pictures } = pageOf(lights(3000))
    expect(html).toContain('Part 2 of')
    const whole = pictures.filter((svg) => /<g id="p[0-9]+-whole">/.test(svg))
    expect(whole.length).toBeGreaterThanOrEqual(1)
    for (const svg of whole) {
      const entries = entriesOf(svg).map(({ id }) => id)
      expect(entries).toHaveLength(2)
      expect(fillsNamed(svg).filter((id) => !entries.includes(id))).toEqual([])
      expect(fillsNamed(svg)).toHaveLength(5)
    }
    expect(pictures.filter((svg) => svg.includes('<use href="#p')).every((svg) => entriesOf(svg).length === 0)).toBe(true)
    expect(new Set(idsOf(html)).size).toBe(idsOf(html).length)
  })
})
