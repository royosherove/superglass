import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { explanationOf, wordsOf } from '../../model/explanation'
import { barAmounts, readSankeys } from '../../model/sankey'
import { readSankeyTable } from '../../model/sankeyTable'
import type { ArchDocument, NodeItem } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { drawingProblems, FACTORY_STANDARDS } from '../standards'
import { BUDGET_TABLE, householdBudget } from './budget'
import { ENERGY_TABLE, energyBalance } from './energy'
import { FUNNEL_TABLE, shopFunnel } from './funnel'
import { barKey } from './kit'
import { TOKENS_TABLE, agentRunTokens } from './tokens'

/** The four drawings of the tab Sankey, each with the table it is made from and what it counts. */
const DRAWINGS = [
  { name: 'the household budget', build: householdBudget, table: BUDGET_TABLE, unit: '$' },
  { name: 'the heat plant', build: energyBalance, table: ENERGY_TABLE, unit: 'GWh' },
  { name: 'the funnel', build: shopFunnel, table: FUNNEL_TABLE, unit: undefined },
  { name: 'the tokens of an agent run', build: agentRunTokens, table: TOKENS_TABLE, unit: 'tokens' },
] as const

/** The one Sankey of a drawing as the model reads it: its record, its bars and its bands. */
function sankeyOf(doc: ArchDocument) {
  const read = readSankeys(doc)
  const [sankey] = read.sankeys
  return { read, sankey, bars: read.barsOf(sankey.id), bands: read.bandsOf(sankey.id) }
}

/** The bars of a drawing by their keys. */
const barsByKey = (doc: ArchDocument): Map<string, NodeItem> => new Map(sankeyOf(doc).bars.map((bar) => [barKey(bar.label), bar]))

/** What a bar takes in and gives out, by its key: of the bars that do both. */
function throughBars(doc: ArchDocument): Array<[key: string, takesIn: number, givesOut: number]> {
  const { sankey, bars } = sankeyOf(doc)
  const amounts = barAmounts(doc, sankey.id)
  return bars.flatMap((bar): Array<[string, number, number]> => {
    const { in: takesIn, out: givesOut } = amounts.get(bar.id)!
    return takesIn > 0 && givesOut > 0 ? [[barKey(bar.label), takesIn, givesOut]] : []
  })
}

describe.each(DRAWINGS)('the Sankey example of $name', ({ build, table, unit }) => {
  it('holds one Sankey of ribbons that says what its table says: a band for each row with the amount of the row, a bar for each name, and the unit of the amounts', () => {
    const rows = readSankeyTable(table)
    if (!rows.ok) throw new Error('the table does not read')
    const { read, sankey, bars, bands } = sankeyOf(build())
    expect(read.sankeys).toHaveLength(1)
    expect([sankey.style, sankey.unit]).toEqual(['ribbons', unit])
    const label = new Map(bars.map((bar) => [bar.id, bar.label]))
    expect(bands.map((band) => ({ from: label.get(band.source.nodeId), to: label.get(band.target.nodeId), value: band.value }))).toEqual(rows.rows)
    expect(bars.map((bar) => bar.label)).toEqual([...new Set(rows.rows.flatMap((row) => [row.from, row.to]))])
  })

  it('writes the id of a bar from its name and the id of a band from the names of its two bars, as the builder writes ids', () => {
    const { bars, bands } = sankeyOf(build())
    const key = new Map(bars.map((bar) => [bar.id, barKey(bar.label)]))
    expect(bars.map((bar) => bar.id)).toEqual(bars.map((bar) => `n_${key.get(bar.id)}`))
    expect(bands.map((band) => band.id)).toEqual(bands.map((band) => `e_${key.get(band.source.nodeId)}_to_${key.get(band.target.nodeId)}`))
  })

  it('names every shape in one word, which the stage writes on one line beside a bar', () => {
    expect(Object.values(build().nodes).filter((node) => /\s/.test(node.label)).map((node) => node.label)).toEqual([])
  })

  it('is drawn to the standard of the examples, the check of the drawing says nothing of it, and the advice of the factory finds nothing to fix', () => {
    const doc = build()
    expect(drawingProblems(doc)).toEqual([])
    expect(checkDocument(doc)).toEqual([])
    expect(FACTORY_STANDARDS.find((standard) => standard.name === 'there is nothing to fix')?.problems(doc)).toEqual([])
  })

  it('is the same document at every load, and opens from a saved file as it was saved, with no repair', () => {
    const once = build()
    expect({ ...build(), id: once.id }).toEqual(once)
    const saved = serializeDocument(once)
    const opened = parseDocument(saved)
    expect(opened.warnings).toEqual([])
    expect(serializeDocument(opened.doc)).toBe(saved)
  })

  it('explains at least one of its bars, and every explanation that a shape names is one of the drawing with words', () => {
    const doc = build()
    const named = sankeyOf(doc).bars.flatMap((bar) => (bar.explainedBy === undefined ? [] : [bar.explainedBy]))
    expect(named.length).toBeGreaterThan(0)
    for (const id of named) expect(wordsOf(explanationOf(doc, id)?.blocks ?? []), id).not.toBe('')
  })
})

describe('the Sankey examples that add up', () => {
  it.each([DRAWINGS[0], DRAWINGS[1], DRAWINGS[3]])('$name: every bar that takes in and gives out passes on all that it takes in', ({ build }) => {
    const through = throughBars(build())
    expect(through.length).toBeGreaterThan(0)
    expect(through.filter(([, takesIn, givesOut]) => takesIn !== givesOut)).toEqual([])
  })
})

describe('the heat plant', () => {
  it('has its two losses as bars, each fed by what loses it, and the exhaust stands in the column of what else leaves the plant', () => {
    const doc = energyBalance()
    const { sankey, bands } = sankeyOf(doc)
    const fedBy = (key: string): string[] => bands.filter((band) => band.target.nodeId === `n_${key}`).map((band) => band.source.nodeId)
    expect([fedBy('exhaust'), fedBy('leakage')]).toEqual([['n_plant'], ['n_network']])
    expect(sankey.columns).toEqual({ n_electricity: 2, n_exhaust: 2 })
    const bars = barsByKey(doc)
    const column = (key: string): number => bars.get(key)!.position.x
    expect([column('electricity'), column('exhaust')]).toEqual([column('network'), column('network')])
  })
})

describe('the funnel', () => {
  it('does not add up: every bar between the first and the last takes in more than it gives out', () => {
    expect(throughBars(shopFunnel())).toEqual([
      ['products', 12000, 3000],
      ['baskets', 3000, 1500],
      ['checkout', 1500, 900],
    ])
  })

  it('says so in the explanation of the first bar that loses: what comes in is more than what goes on', () => {
    const doc = shopFunnel()
    expect(wordsOf(explanationOf(doc, doc.nodes.n_products.explainedBy)?.blocks ?? [])).toContain('what comes in is more than what goes on')
  })

  it('is fed by a plain connector from a shape that is no bar: the newsletter stands outside the Sankey, on its layer, west of its first bar', () => {
    const doc = shopFunnel()
    const { read } = sankeyOf(doc)
    const feed = doc.edges.e_newsletter_to_visits
    expect([read.isBand(feed), feed.value, feed.sankey]).toEqual([false, undefined, undefined])
    expect([read.sankeyOfBar(feed.source.nodeId), read.sankeyOfBar(feed.target.nodeId)?.id]).toEqual([undefined, 'sk1'])
    const [newsletter, visits] = [doc.nodes.n_newsletter, doc.nodes.n_visits]
    expect(newsletter.layerId).toBe(visits.layerId)
    expect(newsletter.position.x + newsletter.size.width / 2).toBeLessThan(visits.position.x - visits.size.width / 2)
    // The connector runs level, north of the middle of the bar, where the words beside the bar do not stand.
    expect(feed.target.offset).toBeCloseTo((newsletter.position.z - visits.position.z) / (visits.size.depth / 2), 6)
    expect(newsletter.position.z).toBeLessThan(visits.position.z - 100)
  })
})

describe('the tokens of an agent run', () => {
  it('lie on three layers, a column on each: the steps on the highest, the kinds of token below them and the models on the lowest', () => {
    const doc = agentRunTokens()
    const bars = barsByKey(doc)
    const on = (layer: string): string[] => [...bars].filter(([, bar]) => bar.layerId === `l_${layer}`).map(([key]) => key)
    expect(doc.layers.map((layer) => layer.id)).toEqual(['l_models', 'l_kinds', 'l_steps'])
    expect([on('steps'), on('kinds'), on('models')]).toEqual([
      ['plan', 'search', 'edit', 'test'],
      ['input', 'output', 'cached'],
      ['large', 'small'],
    ])
    for (const layer of ['steps', 'kinds', 'models']) expect(new Set(on(layer).map((key) => bars.get(key)!.position.x)).size, layer).toBe(1)
  })

  it('has the saved view that it opens on', () => {
    expect(agentRunTokens().views.map((view) => view.name)).toEqual(['Overview'])
  })
})
