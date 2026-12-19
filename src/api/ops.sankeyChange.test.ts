import { describe, expect, it } from 'vitest'
import { sankeyLaid } from '../geometry/sankeyLaid'
import { withSankeysSettled } from '../geometry/sankeySettle'
import { createDocument } from '../model/defaults'
import { bandsOf, barsOf, sankeyOf, sankeysOf } from '../model/sankey'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { refusal } from './testing/refusal'

/**
 * `setSankey` on a Sankey that stands, beside its links: its record (what it counts, its look, its frame), the
 * columns that somebody sets, the order in which its bars stand, and `replace`, which leaves it with the links
 * of the operation alone.
 */

const change = (doc: ArchDocument, fields: object) => applyOps(doc, [{ op: 'setSankey', sankey: 'sk1', ...fields }])

/** The bars of one column of a Sankey from the top, by their ids. */
function column(doc: ArchDocument, at: number, sankey = 'sk1'): string[] {
  const laid = sankeyLaid(doc, sankey)!
  return [...laid.layout.bars]
    .filter(([, place]) => place.column === at)
    .sort(([, one], [, other]) => one.z - other.z)
    .map(([bar]) => bar)
}

/** The bars of one column from the top, by their names. */
const names = (doc: ArchDocument, at: number): string[] => column(doc, at).map((bar) => doc.nodes[bar].label)

/** Two bars that each feed one bar, the second pair crossed over the first: A to X and B to Y, with Y above X. */
function crossed(): ArchDocument {
  const made = applyOps(createDocument('Crossed'), [{ op: 'setSankey', links: [{ from: 'A', to: 'X', value: 5 }, { from: 'B', to: 'Y', value: 5 }] }]).doc
  return change(made, { order: ['Y', 'X'] }).doc
}

describe('setSankey lays what it says of the record on the Sankey that it names', () => {
  it('lays the unit, the look, the fall and the frame, and says each that changed', () => {
    const { doc, results } = change(budget(), { unit: 'TWh', style: 'ribbons', theme: 'pastel', fall: 40, at: { x: 100, z: 50 }, size: { width: 800, depth: 300 } })
    expect(sankeyOf(doc, 'sk1')).toEqual({ id: 'sk1', at: { x: 100, z: 50 }, along: 800, across: 300, unit: 'TWh', style: 'ribbons', theme: 'pastel', fall: 40 })
    expect(results[0]).toEqual({ op: 'setSankey', id: 'sk1', created: false, ids: [], say: 'Changed the Sankey sk1: unit "TWh", theme pastel, fall 40, at (100, 50), size 800 by 300.' })
    expect(withSankeysSettled(undefined, doc)).toBe(doc)
    expect(doc.nodes.Salary.position.x).toBeGreaterThanOrEqual(100)
  })

  it('takes the unit away with null: plain numbers again', () => {
    const counted = change(budget(), { unit: '$' }).doc
    const { doc, results } = change(counted, { unit: null })
    expect(sankeyOf(doc, 'sk1')).not.toHaveProperty('unit')
    expect(results[0].say).toBe('Changed the Sankey sk1: no unit.')
  })

  it('keeps the word of a style that this build does not draw yet, and says what it draws', () => {
    const { doc, results } = change(budget(), { style: 'outline' })
    expect(sankeyOf(doc, 'sk1')!.style).toBe('outline')
    expect(results[0].say).toBe('Changed the Sankey sk1: style outline. This build draws the style "outline" as "ribbons"; the word is kept.')
  })

  it('changes the style to one that this build draws, and says no more than that', () => {
    const { doc, results } = change(budget(), { style: 'paper' })
    expect(sankeyOf(doc, 'sk1')!.style).toBe('paper')
    expect(results[0].say).toBe('Changed the Sankey sk1: style paper.')
  })

  it('says so where the Sankey holds all of it already, and changes nothing', () => {
    const start = withSankeysSettled(undefined, budget())
    const { doc, results } = change(start, { style: 'ribbons', fall: 0, size: { width: 600, depth: 400 } })
    expect(results[0].say).toBe('The Sankey sk1 is as it was: it holds all of that already.')
    expect(doc.sankeys).toEqual(start.sankeys)
  })

  it('refuses a word of a style or of colours that it does not know, with the four that it knows', () => {
    expect(refusal(budget(), { op: 'setSankey', sankey: 'sk1', style: 'neon' })).toBe('ops[0] (setSankey): "style" must be one of "ribbons", "paper", "outline", "labelled", not "neon".')
    expect(refusal(budget(), { op: 'setSankey', sankey: 'sk1', theme: 'Drawing' })).toContain('"theme" must be one of "drawing", "pastel", "meaning", "one", not "Drawing".')
  })

  it('refuses a unit, a fall, a place and a size that break their bounds, and leaves the Sankey as it was', () => {
    const start = budget()
    const before = structuredClone(start)
    const refusals = [{ unit: 'x'.repeat(13) }, { fall: 201 }, { at: { x: 100_001, z: 0 } }, { size: { width: 79, depth: 400 } }, { size: { width: 400 } }].map((fields) => refusal(start, { op: 'setSankey', sankey: 'sk1', ...fields }))
    expect(refusals.map((said) => said.replace('ops[0] (setSankey): ', '').split(/[ :]/)[0])).toEqual(['"unit"', '"fall"', '"at.x"', '"size.width"', '"size"'])
    expect(start).toEqual(before)
  })

  it('refuses the id of a new Sankey beside "sankey", a field that it does not know, and an operation that sends nothing to lay', () => {
    expect(refusal(budget(), { op: 'setSankey', sankey: 'sk1', fall: 10, id: 'sk7' })).toBe('ops[0] (setSankey): "id" names a new Sankey, and the Sankey sk1 keeps its id: leave "id" out, or leave "sankey" out to make a new one.')
    expect(refusal(budget(), { op: 'setSankey', sankey: 'sk1', fall: 10, colour: 'red' })).toBe('ops[0] (setSankey): unknown field "colour". Fields here: "sankey", "replace", "links", "layer", "unit", "style", "theme", "fall", "at", "size", "columns", "hand", "order", "id".')
    expect(refusal(budget(), { op: 'setSankey', sankey: 'sk1' })).toBe('ops[0] (setSankey): beside "sankey" send "links", or what changes the Sankey: "unit", "style", "theme", "fall", "at", "size", "columns", "hand" or "order".')
  })
})

describe('the two examples of the page beside "sankey"', () => {
  it('answer on the Sankey of the page what the page shows', () => {
    const links = [{ from: 'Salary', to: 'Budget', value: 80 }, { from: 'Other', to: 'Budget', value: 20 }, { from: 'Budget', to: 'Rent', value: 30 }, { from: 'Budget', to: 'Food', value: 15 }]
    const page = applyOps(createDocument(), [{ op: 'setSankey', unit: '$', links }]).doc
    const { results } = applyOps(page, [{ op: 'setSankey', sankey: 'sk1', links: [{ from: 'Budget', to: 'Rent', value: 35 }] }, { op: 'setSankey', sankey: 'sk1', fall: 40, order: ['Food', 'Rent'] }])
    expect(results.map((result) => result.say)).toEqual(['Changed the Sankey sk1: 1 amount changed.', 'Changed the Sankey sk1: fall 40, 2 bars stand elsewhere in column 2.'])
  })
})

describe('setSankey sets the column of a bar', () => {
  it('bars that are wrapped into the diagram of another shape take their columns out of the record', () => {
    const set = change(budget(), { columns: { Rent: 2, Food: 2, Fun: 2 } }).doc
    const wrapped = applyOps(set, [{ op: 'wrapShapes', shapes: ['Rent', 'Food'], id: 'Home', label: 'Home' }]).doc
    expect(barsOf(wrapped, 'sk1').map((bar) => bar.id)).not.toContain('Rent')
    expect(sankeyOf(wrapped, 'sk1')!.columns).toEqual({ Fun: 2 })
  })

  it('by the id or the label of the bar, over the columns that stand, and the layout follows', () => {
    const first = change(budget(), { columns: { Rent: 3 } })
    expect(sankeyOf(first.doc, 'sk1')!.columns).toEqual({ Rent: 3 })
    expect(first.results[0].say).toBe('Changed the Sankey sk1: 1 bar given a column.')
    expect(sankeyLaid(first.doc, 'sk1')!.layout.bars.get('Rent')!.column).toBe(3)
    expect(withSankeysSettled(undefined, first.doc)).toBe(first.doc)
    const relabelled = applyOps(first.doc, [{ op: 'updateShape', shape: 'Food', label: 'Groceries' }]).doc
    expect(sankeyOf(change(relabelled, { columns: { groceries: 3 } }).doc, 'sk1')!.columns).toEqual({ Rent: 3, Food: 3 })
  })

  it('gives one bar back to its flows with null, and every bar with null for all', () => {
    const set = change(budget(), { columns: { Rent: 3, Food: 3 } }).doc
    const one = change(set, { columns: { Rent: null } })
    expect(sankeyOf(one.doc, 'sk1')!.columns).toEqual({ Food: 3 })
    expect(one.results[0].say).toBe('Changed the Sankey sk1: 1 bar back in the column of its flows.')
    const all = change(set, { columns: null })
    expect(sankeyOf(all.doc, 'sk1')).not.toHaveProperty('columns')
    expect(all.results[0].say).toBe('Changed the Sankey sk1: 2 bars back in the column of their flows.')
  })

  it('takes the column of a bar that the links of the same operation make', () => {
    const { doc } = change(budget(), { links: [{ from: 'Rent', to: 'Landlord', value: 30 }], columns: { Landlord: 5 } })
    const landlord = barsOf(doc, 'sk1').at(-1)!.id
    expect(sankeyOf(doc, 'sk1')!.columns).toEqual({ [landlord]: 5 })
  })

  it('refuses what is no bar of the Sankey, a name of two bars, a bar named twice and a column that is none', () => {
    const start = applyOps(budget(), [{ op: 'addShape', label: 'Outside', id: 'out' }, { op: 'updateShape', shape: 'Food', label: 'rent' }]).doc
    const refused = (columns: unknown): string => refusal(start, { op: 'setSankey', sankey: 'sk1', columns }).replace('ops[0] (setSankey): ', '')
    expect(refused({ out: 2 })).toBe('"columns" "out" is no bar of the Sankey sk1.')
    expect(refused({ RENT: 2 })).toBe('"columns" "RENT" is the name of 2 bars of this Sankey (Rent, Food): use the id of one.')
    expect(refused({ Rent: 2, Rent_: 1, Food: 64 })).toBe('"columns" "Rent_" is no bar of the Sankey sk1.')
    expect(refused({ Food: 2, rent: 1 })).toBe('"columns" names the bar Food twice.')
    for (const column of [64, -1, 1.5, '2', true]) expect(refused({ Rent: column })).toBe(`"columns" gives "Rent" ${JSON.stringify(column)}: a column is a whole number from 0 to 63, or null for the column of its flows.`)
    expect(refused([1, 2])).toBe('"columns" must be an object like { "Rent": 2 }: a bar of this Sankey by its id or its label, and its column from 0 to 63 or null. Null for all gives every bar back to its flows.')
  })
})

describe('setSankey sets the order in which the bars of a column stand', () => {
  it('gives the bars that it names the places that they hold among them, from the top', () => {
    const start = withSankeysSettled(undefined, budget())
    expect(column(start, 2)).toEqual(['Rent', 'Food', 'Travel', 'Savings', 'Fun', 'Spending'])
    const { doc, results } = change(start, { order: ['Spending', 'Rent'] })
    expect(column(doc, 2)).toEqual(['Spending', 'Food', 'Travel', 'Savings', 'Fun', 'Rent'])
    expect(results[0].say).toBe('Changed the Sankey sk1: 2 bars stand elsewhere in column 2.')
    expect(withSankeysSettled(undefined, doc)).toBe(doc)
    expect(column(change(doc, { order: ['fun', 'Savings', 'Travel', 'Food'] }).doc, 2)).toEqual(['Spending', 'Fun', 'Savings', 'Travel', 'Food', 'Rent'])
  })

  it('orders a drawing that was never settled, whose bars all stand at one place', () => {
    expect(column(change(budget(), { order: ['Other', 'Salary'] }).doc, 0)).toEqual(['Other', 'Salary'])
  })

  it('says so where the bars stand in that order already', () => {
    expect(change(budget(), { order: ['Salary', 'Other'] }).results[0].say).toBe('The Sankey sk1 is as it was: it holds all of that already.')
  })

  it('with "tidy" searches once for an order with few crossings and lays it', () => {
    const start = crossed()
    expect([names(start, 0), names(start, 1)]).toEqual([['A', 'B'], ['Y', 'X']])
    const { doc, results } = change(start, { order: 'tidy' })
    const [left, right] = [names(doc, 0), names(doc, 1)]
    expect(left.indexOf('A') < left.indexOf('B')).toBe(right.indexOf('X') < right.indexOf('Y'))
    expect(results[0].say).toBe('Changed the Sankey sk1: order tidied, 2 bars stand elsewhere.')
    expect(change(doc, { order: 'tidy' }).results[0].say).toBe('The Sankey sk1 is as it was: it holds all of that already.')
  })

  it('refuses bars of two columns, a bar named twice, what is no bar, and what is no order', () => {
    const refused = (order: unknown): string => refusal(budget(), { op: 'setSankey', sankey: 'sk1', order }).replace('ops[0] (setSankey): ', '')
    expect(refused(['Rent', 'Salary'])).toBe('"order" names bars of several columns (Rent stands in column 2, Salary in column 0): name bars of one column, from the top.')
    expect(refused(['Rent', 'Food', 'rent'])).toBe('"order" names the bar Rent twice.')
    expect(refused(['Rent', 'Nobody'])).toBe('"order[1]" "Nobody" is no bar of the Sankey sk1.')
    expect(refused(Array.from({ length: 10 }, () => 'Rent'))).toBe('"order" names 10 bars, and the Sankey sk1 has 9.')
    for (const order of ['sorted', 7, [], ['Rent', 3]]) expect(refused(order)).toBe('"order" must be "tidy", or a list of bars of one column from the top, each by its id or its label.')
  })
})

describe('setSankey with replace', () => {
  it('leaves the Sankey with the links of the operation alone: the other bands go, and the bars that are left without one', () => {
    const { doc, results } = change(budget(), { replace: true, links: [{ from: 'Salary', to: 'Budget', value: 80 }, { from: 'Budget', to: 'Rent', value: 100 }, { from: 'Rent', to: 'Landlord', value: 100 }] })
    const landlord = barsOf(doc, 'sk1').at(-1)!.id
    expect(barsOf(doc, 'sk1').map((bar) => bar.label)).toEqual(['Salary', 'Budget', 'Rent', 'Landlord'])
    expect(Object.keys(doc.nodes)).toEqual(['Salary', 'Budget', 'Rent', landlord])
    expect(bandsOf(doc, 'sk1').map((band) => band.value)).toEqual([80, 100, 100])
    expect(results[0]).toEqual({
      op: 'setSankey',
      id: 'sk1',
      created: false,
      ids: [landlord],
      removedShapes: ['Other', 'Food', 'Travel', 'Savings', 'Fun', 'Spending'],
      removedConnectors: ['e-Other-Budget', 'e-Budget-Food', 'e-Budget-Travel', 'e-Budget-Savings', 'e-Budget-Fun', 'e-Budget-Spending'],
      say: 'Changed the Sankey sk1: 1 bar and 1 band added, 1 amount changed, 6 bands and 6 bars removed.',
    })
    expect(withSankeysSettled(undefined, doc)).toBe(doc)
  })

  it('takes a bar away with every other connector at it, and counts them', () => {
    const start = applyOps(budget(), [{ op: 'addShape', label: 'Notes', id: 'notes' }, { op: 'connect', from: 'notes', to: 'Spending', id: 'aside' }]).doc
    const { doc, results } = change(start, { replace: true, links: budgetLinksWithout('Spending') })
    expect(doc.nodes).not.toHaveProperty('Spending')
    expect(doc.nodes).toHaveProperty('notes')
    expect(doc.edges).not.toHaveProperty('aside')
    expect(results[0].removedConnectors).toEqual(['e-Budget-Spending', 'aside'])
    expect(results[0].say).toBe('Changed the Sankey sk1: 1 band and 1 bar removed with 1 other connector at it.')
  })

  it('keeps of two bands of one pair the one made first', () => {
    const start = budget()
    start.edges.twin = { ...start.edges['e-Budget-Rent'], id: 'twin', value: 1 }
    const { doc, results } = change(start, { replace: true, links: budgetLinksWithout() })
    expect(doc.edges).not.toHaveProperty('twin')
    expect(results[0].say).toBe('Changed the Sankey sk1: 1 band removed.')
  })

  it('says so where the Sankey holds those links alone already', () => {
    expect(change(budget(), { replace: true, links: budgetLinksWithout() }).results[0].say).toBe('The Sankey sk1 is as it was: it holds all of that already.')
  })

  it('is refused whole where a link cannot be taken, since what no link names is removed', () => {
    const links = [...budgetLinksWithout(), { from: 'Budget', to: 'Rent', value: -1 }]
    expect(refusal(budget(), { op: 'setSankey', sankey: 'sk1', replace: true, links })).toBe(
      'ops[0] (setSankey): "replace" leaves the Sankey with the links of the operation alone, and 1 of 9 links cannot be laid: nothing was changed. "links[8].value" must be between 0 and 1000000000000000, not -1.',
    )
    expect(applyOps(budget(), [{ op: 'setSankey', sankey: 'sk1', links }]).warnings).toHaveLength(1)
  })

  it('is refused without links; and replace, columns and an order are refused of a new Sankey', () => {
    expect(refusal(budget(), { op: 'setSankey', sankey: 'sk1', replace: true })).toBe('ops[0] (setSankey): "replace" needs "links": the Sankey is then left with those links alone.')
    for (const [field, value] of [['replace', true], ['columns', { Rent: 2 }], ['order', 'tidy']] as const) {
      expect(refusal(budget(), { op: 'setSankey', links: budgetLinksWithout(), [field]: value })).toBe(`ops[0] (setSankey): "${field}" changes a Sankey that stands: name that Sankey in "sankey", or leave "${field}" out of a new one.`)
    }
    expect(sankeysOf(budget())).toHaveLength(1)
  })
})

/** The links of the budget, but those to one bar. */
function budgetLinksWithout(bar?: string): Array<{ from: string; to: string; value: number }> {
  return bandsOf(budget(), 'sk1')
    .filter((band) => band.target.nodeId !== bar)
    .map((band) => ({ from: band.source.nodeId, to: band.target.nodeId, value: band.value }))
}
