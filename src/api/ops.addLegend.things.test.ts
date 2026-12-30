import { describe, expect, it } from 'vitest'
import { footprintBounds, rectsIntersect } from '../model/geometry'
import type { ArchDocument, DiagramContent, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { checkDocument } from './check'
import { legendThingsStanding } from './legendStanding'
import { applyOps, createFromOps } from './ops'
import type { Op, OpResult } from './ops'

const at = (x: number): { position: { x: number; z: number } } => ({ position: { x, z: 0 } })

/** A bakery: an oven that is planned, a till with a diagram inside, a shelf that wears no badge, and two connectors of two styles. */
const bakery = (): ArchDocument =>
  createFromOps('Bakery', [
    { op: 'addShape', kind: 'cylinder', id: 'oven', label: 'Oven', state: 'planned', style: { fill: '#2f7d5b' }, size: { width: 160, depth: 160, height: 60 }, ...at(0) },
    { op: 'addShape', kind: 'box', id: 'till', label: 'Till', ...at(300) },
    { op: 'addShape', kind: 'box', id: 'shelf', label: 'Shelf', ...at(600) },
    { op: 'addShape', kind: 'zone', id: 'shop', label: 'Shop', position: { x: 0, z: -400 } },
    { op: 'createSubDiagram', shape: 'till' },
    { op: 'connect', id: 'carries', from: 'oven', to: 'shelf', style: { dash: 'dashed' } },
    { op: 'connect', id: 'sells', from: 'shelf', to: 'till' },
  ] as Op[]).doc

const ROWS = [
  { connector: { from: 'Oven', to: 'Shelf' }, words: 'Carried by hand' },
  { badge: 'Oven', words: 'We build it next year' },
  { badge: 'Till', words: 'Open it for more' },
  { shape: 'Oven', words: 'A machine' },
]

function refusal(op: Record<string, unknown>, doc = bakery()): string {
  try {
    applyOps(doc, [{ op: 'addLegend', ...op }])
  } catch (error) {
    return (error as Error).message
  }
  return 'NOT REFUSED'
}

const shapesOf = (content: DiagramContent, result: OpResult): NodeItem[] => (result.ids ?? []).map((id) => content.nodes[id])
const wordsOf = (shapes: readonly NodeItem[]): string[] => shapes.filter((one) => one.kind === 'text').map((one) => one.label)
const laid = (doc: ArchDocument, op: Record<string, unknown>) => {
  const answer = applyOps(doc, [{ op: 'addLegend', ...op }])
  return { ...answer, shapes: shapesOf(answer.doc, answer.results[0]) }
}

describe('addLegend with "rows"', () => {
  const { doc, results, warnings, shapes } = laid(bakery(), { rows: ROWS })
  const [zone, ...inside] = shapes

  it('lays a sample and its words for each thing, in the order sent', () => {
    expect(results[0].ids).toEqual(['legend-1', 'legend-1-connector-1', 'legend-1-text-1', 'legend-1-badge-2', 'legend-1-text-2', 'legend-1-badge-3', 'legend-1-text-3', 'legend-1-shape-4', 'legend-1-text-4'])
    expect(wordsOf(inside)).toEqual(['Carried by hand', 'We build it next year', 'Open it for more', 'A machine'])
    expect(warnings).toEqual([])
  })

  it('says each row, and how the legend is changed', () => {
    expect(results[0].say).toBe(
      'A legend of 4 things: (1) "Carried by hand", the line of carries ("Oven" (oven) → "Shelf" (shelf)); (2) "We build it next year", the state "planned"; (3) "Open it for more", the badge of a diagram inside; (4) "A machine", a small "Oven" (oven). It follows no later change: send addLegend with "rows" again, and the new legend takes the place of this one.',
    )
  })

  it('draws the shape small, in its own look, with no name and nothing of what it means', () => {
    const small = doc.nodes['legend-1-shape-4']
    expect([small.kind, small.style.fill, small.label, small.state, small.concept]).toEqual(['cylinder', '#2f7d5b', '', undefined, undefined])
    expect(small.size.width).toBeLessThanOrEqual(44)
    expect(small.size.width).toBe(small.size.depth)
  })

  it('shows two shapes without a word about two of one name, beside a shape that has the name of its kind', () => {
    const named = applyOps(bakery(), [{ op: 'addShape', kind: 'box', label: 'Box', ...at(900) }]).doc
    expect(laid(named, { rows: [{ shape: 'Till', words: 'A till' }, { shape: 'Shelf', words: 'A shelf' }], connectors: false }).warnings).toEqual([])
  })

  it('draws the line as the connector wears it, and each badge as another picture', () => {
    const [line, planned, opens] = ['connector-1', 'badge-2', 'badge-3'].map((id) => doc.nodes[`legend-1-${id}`].artSvg ?? '')
    expect(line.match(/<line /g)).toHaveLength(4)
    expect(new Set([line, planned, opens]).size).toBe(3)
  })

  it('stands whole in its zone, no row on another, and is a file that is read back', () => {
    const [outer, ...frames] = shapes.map(footprintBounds)
    expect(frames.filter((one) => one.minX < outer.minX || one.maxX > outer.maxX || one.minZ < outer.minZ || one.maxZ > outer.maxZ)).toEqual([])
    expect(frames.flatMap((one, i) => frames.slice(i + 1).filter((other) => rectsIntersect(one, other)))).toEqual([])
    expect(zone.kind).toBe('zone')
    expect(parseDocument(serializeDocument(doc)).doc.nodes).toEqual(doc.nodes)
  })

  it('gives the check of the drawing nothing to say', () => {
    expect(checkDocument(doc).filter((finding) => JSON.stringify(finding).includes('legend-1'))).toEqual([])
  })

  it('lists the styles of the connectors below only where it is asked, and not the one that a row shows', () => {
    const { results: [answer], shapes: all } = laid(bakery(), { rows: ROWS.slice(0, 1), connectors: true })
    expect(answer.ids?.filter((id) => id.includes('-sample-'))).toEqual(['legend-1-sample-2'])
    expect(wordsOf(all)[1]).not.toContain('dashed')
  })

  it('stands under the colours', () => {
    const { results: [answer] } = laid(bakery(), { colours: { '#2f7d5b': 'We bake it' }, rows: ROWS.slice(1, 2), connectors: false })
    expect(answer.ids).toEqual(['legend-1', 'legend-1-colour-1', 'legend-1-text-1', 'legend-1-badge-2', 'legend-1-text-2'])
    expect(answer.say).toContain('worn by 1 shape. Below, 1 thing: (1) "We build it next year", the state "planned".')
  })
})

describe('a legend with "rows" that is laid again', () => {
  const { doc } = laid(bakery(), { rows: ROWS })

  it('keeps the things of the one that stood where the operation says nothing of them', () => {
    const again = laid(doc, { colours: { '#2f7d5b': 'We bake it' }, connectors: false })
    expect(wordsOf(again.shapes)).toEqual(['We bake it', ...ROWS.map(({ words }) => words)])
    const things = legendThingsStanding(again.doc)
    expect(things.map(({ of, words }) => [of, words])).toEqual(ROWS.map((row) => [Object.keys(row)[0], row.words]))
    const [small, before] = [things[3].sample, doc.nodes['legend-1-shape-4']]
    expect([small.kind, small.size, small.style]).toEqual([before.kind, before.size, before.style])
  })

  it('shows those that are sent instead, in its place, and none for an empty list', () => {
    const one = laid(doc, { rows: [{ shape: 'Shelf', words: 'A shelf' }], connectors: false })
    expect(wordsOf(one.shapes)).toEqual(['A shelf'])
    expect(Object.keys(one.doc.nodes).filter((id) => id.startsWith('legend-1'))).toEqual([])
    const none = laid(doc, { rows: [], colours: { '#2f7d5b': 'We bake it' }, connectors: false })
    expect(wordsOf(none.shapes)).toEqual(['We bake it'])
  })
})

describe('what "rows" refuses', () => {
  it('a row that names no thing, or two', () => {
    expect(refusal({ rows: [{ words: 'By hand' }] })).toContain('"rows[0]" names nothing to show: give one of "connector" (its line), "badge" (the badge of a shape) and "shape" (a small picture of it).')
    expect(refusal({ rows: [{ badge: 'Oven', shape: 'Oven', words: 'Hot' }] })).toContain('"rows[0]" names 2 things to show')
  })

  it('a row without words, and one with a field that it does not take', () => {
    expect(refusal({ rows: [{ badge: 'Oven' }] })).toContain('"rows[0].words" is required')
    expect(refusal({ rows: [{ badge: 'Oven', words: 'Next year', colours: { teal: 'Ours' } }] })).toContain('unknown field "rows[0].colours". Did you mean "colours" beside "rows", at the top of the operation?')
  })

  it('a shape without a badge, a zone as a picture, and a name that nothing has', () => {
    expect(refusal({ rows: [{ badge: 'Shelf', words: 'Next year' }] })).toContain('"rows[0].badge" "Shelf" (shelf) wears no badge: a shape wears one for its state (updateShape with "state": "planned") and one where it opens a diagram.')
    expect(refusal({ rows: [{ shape: 'Shop', words: 'The shop' }] })).toContain('"rows[0].shape" "Shop" (shop) is a zone, which has no picture without its words.')
    expect(refusal({ rows: [{ shape: 'Cellar', words: 'Cold' }] })).toContain('"rows[0].shape"')
  })

  it('more rows than twelve, and a legend in every diagram', () => {
    expect(refusal({ rows: Array.from({ length: 13 }, () => ROWS[1]) })).toContain('"rows" has 13 rows, and a legend shows 12 things at the most.')
    expect(refusal({ rows: ROWS, everywhere: true })).toContain('"rows" names things of one diagram, so it cannot be used with "everywhere"')
  })
})
