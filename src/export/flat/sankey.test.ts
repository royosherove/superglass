import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { bandBetween, bandOutline } from '../../geometry/sankeyBand'
import { sankeyLaid } from '../../geometry/sankeyLaid'
import { inkFor } from '../../model/colors'
import { sankeysOf, withSankey } from '../../model/sankey'
import { budget, withSankeyOf } from '../../model/testing/sankeys'
import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { loadSample } from '../../samples'
import { bandsDrawn } from '../../scene/sankey/bandArrays'
import { barWords } from '../../scene/sankey/labelPlace'
import { buildFlatDiagram } from './build'
import { pathBox } from './path'
import type { PathCommand } from './path'
import type { FlatBand, FlatDiagram } from './types'

/** The examples of the tab Sankey. */
const EXAMPLES = ['household-budget', 'energy-balance', 'shop-funnel', 'agent-run-tokens']

const withBands = (doc: ArchDocument): FlatDiagram => buildFlatDiagram(doc, { bands: true })
const bandsOf = (flat: FlatDiagram): FlatBand[] => flat.layers.flatMap((layer) => layer.bands ?? [])
const wordsOf = (flat: FlatDiagram) => flat.layers.flatMap((layer) => layer.barWords ?? [])
const connectorsOf = (flat: FlatDiagram) => flat.layers.flatMap((layer) => layer.connectors)

/** The corners of a path, in the order written. */
const cornersOf = (path: readonly PathCommand[]) => path.flatMap((one) => (one.op === 'Z' ? [] : [[one.x, one.y]]))

/** A text as sixteen letters that change with any letter of it. */
const said = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16)

/** The budget with one more band of an amount: so small that it is a hairline, or nought. */
const withThin = (amount: number): ArchDocument => withSankeyOf(createDocument('Thin'), [['In', 'Mid', 4000], ['Mid', 'Out', 4000], ['In', 'Out', amount]])

describe('the bands of a Sankey in the flat drawing of a writer that draws bands', () => {
  it('each band is the outline that the stage draws: one long side there and the other back', () => {
    const doc = budget()
    const flat = withBands(doc)
    const stage = bandsDrawn(doc, 'sk1')
    expect(stage.length).toBeGreaterThan(5)
    expect(bandsOf(flat).map((band) => band.id).toSorted()).toEqual(stage.map((band) => band.id).toSorted())
    for (const drawn of stage) {
      const { minus, plus } = bandOutline(bandBetween(drawn.ends!.from, drawn.ends!.to, drawn.width, drawn.bow, drawn.course))
      const outline = [...minus, ...plus.toReversed()].map(({ x, z }) => [x, z])
      const band = bandsOf(flat).find((one) => one.id === drawn.id)!
      expect(cornersOf(band.path)).toEqual(outline)
      expect(band.path.at(-1)).toEqual({ op: 'Z' })
      expect(band.colour).toEqual(drawn.colour)
      expect([band.from, band.to]).toEqual([drawn.ends!.from, drawn.ends!.to].map(({ x, z }) => ({ x, y: z })))
    }
  })

  it('no connector is laid for a band, and a connector that is no band stays one', () => {
    const doc = loadSample('shop-funnel') as ArchDocument
    const flat = withBands(doc)
    const bands = new Set(sankeyLaid(doc, sankeysOf(doc)[0].id)!.bands.map((band) => band.id))
    expect(bands.size).toBeGreaterThan(0)
    expect(connectorsOf(flat).filter((connector) => bands.has(connector.id))).toEqual([])
    expect(connectorsOf(flat).length).toBe(Object.keys(doc.edges).length - bands.size)
    expect(connectorsOf(flat).length).toBeGreaterThan(0)
  })

  it('the bands of a Sankey are laid widest first, as the stage paints them', () => {
    const widths = new Map(bandsDrawn(budget(), 'sk1').map((band) => [band.id, band.width]))
    const laid = bandsOf(withBands(budget())).map((band) => widths.get(band.id)!)
    expect(laid).toEqual(laid.toSorted((a, b) => b - a))
  })

  it('a band is drawn as strongly as its style is on the page, and a band of a style with a fine line has one inside each long side', () => {
    const ribbons = bandsOf(withBands(budget()))
    expect(ribbons.every((band) => band.opacity > 0 && band.opacity < 1 && band.edge === undefined)).toBe(true)
    const edged = bandsOf(withBands(withSankey(budget(), { ...sankeysOf(budget())[0], style: 'paper' })))
    for (const band of edged) {
      const whole = pathBox(band.path)!
      expect(band.edge?.paths.length).toBe(2)
      for (const side of band.edge!.paths) {
        const box = pathBox(side)!
        expect(box.minX).toBeGreaterThanOrEqual(whole.minX - 1e-6)
        expect(box.maxY).toBeLessThanOrEqual(whole.maxY + 1e-6)
      }
    }
  })

  it('a band thinner than a line is one strip in the ink of the page, and a band of nought a row of dots', () => {
    const ink = inkFor(withThin(1).settings.background)
    const hairline = bandsOf(withBands(withThin(1))).find((band) => band.id === 'e-In-Out')!
    expect(hairline.kind).toBe('hairline')
    expect(hairline.colour).toEqual({ from: ink, to: ink })
    expect(bandsOf(buildFlatDiagram(withThin(1), { bands: true, background: 'light' })).find((band) => band.id === 'e-In-Out')?.colour.from).toBe(inkFor('#ffffff'))
    expect(hairline.opacity).toBe(1)
    expect(hairline.path.filter((one) => one.op === 'Z').length).toBe(1)
    const nought = bandsOf(withBands(withThin(0))).find((band) => band.id === 'e-In-Out')!
    expect(nought.kind).toBe('nought')
    const dots = nought.path.filter((one) => one.op === 'Z').length
    expect(dots).toBeGreaterThan(3)
    expect(nought.path.length).toBe(dots * 5)
  })

  it('a band lies with the lower of the layers of its two bars, and is left out where a bar is not drawn', () => {
    const doc = budget()
    doc.layers.unshift({ ...doc.layers[0], id: 'lower', name: 'Lower' })
    doc.nodes.Rent.layerId = 'lower'
    const flat = withBands(doc)
    expect(flat.layers[0].bands?.map((band) => band.id)).toEqual(['e-Budget-Rent'])
    expect(flat.layers[1].bands?.length).toBe(bandsDrawn(doc, 'sk1').length - 1)

    doc.layers[0].visible = false
    expect(bandsOf(withBands(doc)).some((band) => band.id === 'e-Budget-Rent')).toBe(false)
    expect(connectorsOf(withBands(doc))).toEqual([])
    const shownOnly = buildFlatDiagram(budget(), { bands: true, shownNodeIds: ['Salary', 'Budget'] })
    expect(bandsOf(shownOnly).map((band) => band.id)).toEqual(['e-Salary-Budget'])
    expect(wordsOf(shownOnly).map((words) => words.barId).toSorted()).toEqual(['Budget', 'Salary'])
  })

  it('a record that is no Sankey lays no band and no word: its connectors stay connectors and its shapes keep their names', () => {
    const doc = withSankey(budget(), { ...sankeysOf(budget())[0], at: { x: Number.NaN, z: 0 } })
    const flat = withBands(doc)
    expect([bandsOf(flat), wordsOf(flat)]).toEqual([[], []])
    expect(connectorsOf(flat).length).toBe(Object.keys(doc.edges).length)
    expect(flat.layers.flatMap((layer) => layer.shapes).every((shape) => shape.label !== null)).toBe(true)
  })
})

describe('the words beside the bars of a Sankey in the flat drawing of a writer that draws bands', () => {
  it.each(EXAMPLES)('%s: the words that have room on the stage lie in the same places, and a bar draws no name on itself', (id) => {
    const doc = loadSample(id) as ArchDocument
    const flat = withBands(doc)
    const stage = sankeysOf(doc).flatMap((sankey) => barWords(doc, sankey.id).filter((words) => words.fits))
    expect(stage.length).toBeGreaterThan(3)
    expect(wordsOf(flat).length).toBe(stage.length)
    for (const words of stage) {
      const laid = wordsOf(flat).find((one) => one.barId === words.id)!
      expect(laid.lines.map((line) => [line.text, line.x, line.y, line.bold, line.align, line.valign])).toEqual(words.lines.map((line) => [line.text, line.x, line.z, line.bold, 'start', 'middle']))
      expect(laid.plate !== null).toBe(words.plate)
      expect(flat.layers.flatMap((layer) => layer.shapes).find((shape) => shape.id === words.id)?.label).toBeNull()
    }
  })

  it.each(EXAMPLES)('%s: the page holds every band and every word whole', (id) => {
    const flat = withBands(loadSample(id) as ArchDocument)
    const { x, y, width, height } = flat.bounds
    for (const band of bandsOf(flat)) {
      const box = pathBox(band.path)!
      expect([box.minX >= x, box.minY >= y, box.maxX <= x + width, box.maxY <= y + height]).toEqual([true, true, true, true])
    }
    for (const line of wordsOf(flat).flatMap((words) => words.lines)) {
      expect([line.x >= x, line.x + line.width <= x + width, line.y - line.height / 2 >= y, line.y + line.height / 2 <= y + height]).toEqual([true, true, true, true])
    }
  })
})

describe('a writer that does not ask for bands', () => {
  it('lays a connector for each band, a name on each bar, and no band or word beside a bar', () => {
    const flat = buildFlatDiagram(budget())
    expect(connectorsOf(flat).length).toBe(Object.keys(budget().edges).length)
    expect(flat.layers.every((layer) => !('bands' in layer) && !('barWords' in layer))).toBe(true)
    expect(flat.layers.flatMap((layer) => layer.shapes).every((shape) => shape.label !== null)).toBe(true)
  })

  it('draws the examples of the tab Sankey as it drew them before a writer could ask', () => {
    const drawn = Object.fromEntries(EXAMPLES.map((id) => [id, said(buildFlatDiagram(loadSample(id) as ArchDocument, { states: true }))]))
    expect(drawn).toMatchInlineSnapshot(`
      {
        "agent-run-tokens": "b06004a0be02b228",
        "energy-balance": "a00baf8bce01d0f6",
        "household-budget": "988faf84a851f362",
        "shop-funnel": "442a27a29548e6da",
      }
    `)
  })
})

describe('a writer that asks for the bands alone', () => {
  it('lays the bands that a writer of bands is handed, no word beside a bar, and a page that the words do not grow', () => {
    const named = budget()
    for (const bar of Object.values(named.nodes)) bar.label = 'A long name of a bar that takes room beside it'
    const alone = buildFlatDiagram(named, { bands: 'alone' })
    expect(bandsOf(alone)).toEqual(bandsOf(withBands(named)))
    expect(alone.layers.every((layer) => !('barWords' in layer))).toBe(true)
    expect(connectorsOf(alone)).toEqual([])
    expect(alone.layers.flatMap((layer) => layer.shapes).every((shape) => shape.label === null)).toBe(true)
    expect(wordsOf(withBands(named)).length).toBeGreaterThan(0)
    expect(alone.bounds.width).toBeLessThan(withBands(named).bounds.width)
    for (const bar of Object.values(named.nodes)) bar.label = ''
    expect(alone.bounds).toEqual(buildFlatDiagram(named, { bands: 'alone' }).bounds)
  })
})
