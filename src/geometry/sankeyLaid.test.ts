import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { SANKEY_PICTURE } from '../model/sankeyStyle'
import { BUDGET, budget, withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument } from '../model/types'
import { hundredth, sankeyLaid, settledOf } from './sankeyLaid'
import { chain, counted, settledInto, withBand } from './testing/sankeys'

/** The budget with its frame of 600 by 400 at a corner that is not the middle of the page. */
function budgetAt(x: number, z: number): ArchDocument {
  const doc = budget()
  doc.sankeys = { sk1: { ...doc.sankeys!.sk1, at: { x, z } } }
  return doc
}

const OTHER: readonly Link[] = [
  ['Wind', 'Grid', 30],
  ['Sun', 'Grid', 10],
  ['Grid', 'Homes', 40],
]

/** How much higher than a bar of the usual height each bar of a settled Sankey is: the step of its column over the last. No bar is lifted. */
const steps = (doc: ArchDocument, id = 'sk1'): number[] =>
  [...settledOf(doc, id)!.bars.values()].map((bar) => {
    expect(bar.lift).toBe(0)
    return hundredth(bar.size.height - SANKEY_PICTURE.barHeight)
  })

describe('a Sankey of a diagram as it lies now', () => {
  it('lays the budget out as the layout does: scale 3.4, the bars 340, 272 and 17 long', () => {
    const laid = sankeyLaid(budget(), 'sk1')!
    expect(laid.layout.scale).toBeCloseTo(3.4, 10)
    expect(laid.layout.bars.get('Budget')).toMatchObject({ column: 1, in: 100, out: 100 })
    expect(laid.layout.bars.get('Budget')!.length).toBeCloseTo(340, 10)
    expect(laid.layout.bars.get('Salary')!.length).toBeCloseTo(272, 10)
    expect(laid.layout.bars.get('Spending')!.length).toBeCloseTo(17, 10)
    expect(laid.bars.map((bar) => bar.id)).toEqual(['Salary', 'Budget', 'Other', 'Rent', 'Food', 'Travel', 'Savings', 'Fun', 'Spending'])
    expect(laid.bands).toHaveLength(BUDGET.length)
    expect(laid.thickness).toBe(16)
  })

  it('answers by the id of the Sankey, of one of its bars and of one of its bands, and not by another id', () => {
    const doc = budget()
    const laid = sankeyLaid(doc, 'sk1')
    expect(laid).toBeDefined()
    expect(sankeyLaid(doc, 'Rent')).toBe(laid)
    expect(sankeyLaid(doc, 'e-Budget-Rent')).toBe(laid)
    expect(sankeyLaid(doc, 'sk2')).toBeUndefined()
    expect(settledOf(doc, 'sk2')).toBeUndefined()
  })

  it('works once where it is asked twice with the same tables', () => {
    const doc = budget()
    const nodes = counted(doc.nodes)
    const edges = counted(doc.edges)
    const first = sankeyLaid({ nodes: nodes.table, edges: edges.table, sankeys: doc.sankeys }, 'sk1')
    const [readNodes, readEdges] = [nodes.reads(), edges.reads()]
    expect(readNodes).toBeGreaterThan(0)
    expect(readEdges).toBeGreaterThan(0)

    expect(sankeyLaid({ nodes: nodes.table, edges: edges.table, sankeys: doc.sankeys }, 'sk1')).toBe(first)
    expect(sankeyLaid({ nodes: nodes.table, edges: edges.table, sankeys: doc.sankeys }, 'Budget')).toBe(first)
    expect([nodes.reads(), edges.reads()]).toEqual([readNodes, readEdges])
  })

  it('works anew where one of the tables is another', () => {
    const doc = budget()
    const first = sankeyLaid(doc, 'sk1')
    for (const other of [{ ...doc, nodes: { ...doc.nodes } }, { ...doc, edges: { ...doc.edges } }, { ...doc, sankeys: { ...doc.sankeys } }]) {
      const anew = sankeyLaid(other, 'sk1')
      expect(anew).not.toBe(first)
      expect(anew!.layout).toEqual(first!.layout)
    }
  })

  it('reads nothing of a diagram that has no Sankey', () => {
    const doc = budget()
    const nodes = counted(doc.nodes)
    const edges = counted(doc.edges)
    expect(sankeyLaid({ nodes: nodes.table, edges: edges.table }, 'sk1')).toBeUndefined()
    expect(settledOf({ nodes: nodes.table, edges: edges.table }, 'Budget')).toBeUndefined()
    expect([nodes.reads(), edges.reads()]).toEqual([0, 0])
  })

  it('keeps two Sankeys of one diagram apart', () => {
    const doc = withSankeyOf(budget(), OTHER, 'sk2')
    // A connector from a bar of the first to a bar of the second is a band of neither.
    withBand(doc, ['Rent', 'Wind', 500], 'sk2')
    const [first, second] = [sankeyLaid(doc, 'sk1')!, sankeyLaid(doc, 'sk2')!]
    expect(first.layout).toEqual(sankeyLaid(budget(), 'sk1')!.layout)
    expect(second.layout).toEqual(sankeyLaid(withSankeyOf(createDocument('Other'), OTHER, 'sk2'), 'sk2')!.layout)
    expect([...second.layout.bars.keys()]).toEqual(['Wind', 'Grid', 'Sun', 'Homes'])
    expect(sankeyLaid(doc, 'Grid')).toBe(second)
    expect([...settledOf(doc, 'sk2')!.bands.keys()]).toEqual(['e-Wind-Grid', 'e-Sun-Grid', 'e-Grid-Homes'])
  })
})

describe('what a Sankey holds once it is settled', () => {
  it('puts each bar at its place in the drawing, as thick as its style, as long as its amount, not turned', () => {
    const settled = settledOf(budgetAt(1000, -200), 'sk1')!
    const size = (depth: number) => ({ width: 16, depth, height: SANKEY_PICTURE.barHeight })
    expect(settled.bars.get('Salary')).toEqual({ position: { x: 1008, z: -40 }, size: size(272), rotation: 0, lift: 0 })
    expect(settled.bars.get('Other')).toEqual({ position: { x: 1008, z: 142 }, size: size(68), rotation: 0, lift: 0 })
    expect(settled.bars.get('Budget')).toEqual({ position: { x: 1300, z: 0 }, size: size(340), rotation: 0, lift: 0 })
    expect(settled.bars.get('Spending')!.position.x).toBe(1592)
    expect(settled.bars.size).toBe(9)
    expect(settled.drop).toBe(false)
  })

  it('lets each band leave east and arrive west at the middle of its slot, curved', () => {
    const settled = settledOf(budget(), 'sk1')!
    expect(settled.bands.get('e-Salary-Budget')).toEqual({ source: { side: 'e', offset: 0 }, target: { side: 'w', offset: -0.2 }, routing: 'curved' })
    expect(settled.bands.get('e-Other-Budget')).toEqual({ source: { side: 'e', offset: 0 }, target: { side: 'w', offset: 0.8 }, routing: 'curved' })
    expect(settled.bands.size).toBe(BUDGET.length)
    for (const band of settled.bands.values()) {
      expect(Math.abs(band.source.offset)).toBeLessThanOrEqual(1)
      expect(Math.abs(band.target.offset)).toBeLessThanOrEqual(1)
    }
  })

  it('rounds every number to a hundredth', () => {
    const doc = withSankeyOf(createDocument('Thirds'), [
      ['a', 'c', 1],
      ['b', 'c', 2],
      ['c', 'd', 1],
      ['c', 'e', 1],
      ['c', 'f', 1],
    ])
    const settled = settledOf(doc, 'sk1')!
    const numbers = [...settled.bars.values()].flatMap((bar) => [bar.position.x, bar.position.z, bar.size.depth, bar.lift])
    numbers.push(...[...settled.bands.values()].flatMap((band) => [band.source.offset, band.target.offset]))
    expect(numbers.some((one) => !Number.isInteger(one))).toBe(true)
    for (const one of numbers) expect(Math.abs(one * 100 - Math.round(one * 100))).toBeLessThan(1e-6)
  })

  it('changes nothing in a second pass over what it settled', () => {
    const doc = budgetAt(40, 60)
    const settled = settledOf(doc, 'sk1')!
    expect(doc.nodes.Rent.position).not.toEqual(settled.bars.get('Rent')!.position)
    const again = settledInto(doc)
    expect(again.nodes.Rent).toMatchObject(settled.bars.get('Rent')!)
    expect(again.edges['e-Budget-Rent']).toMatchObject({ source: { nodeId: 'Budget', side: 'e' }, target: { nodeId: 'Rent', side: 'w' }, routing: 'curved', value: 30, sankey: 'sk1' })
    expect(settledOf(again, 'sk1')).toEqual(settled)
  })

  it('keeps the order in which the bars of a column stand across the flow', () => {
    const doc = settledInto(budget())
    expect(doc.nodes.Other.position.z).toBeGreaterThan(doc.nodes.Salary.position.z)
    const other = { ...doc.nodes.Other, position: { ...doc.nodes.Other.position, z: doc.nodes.Salary.position.z - 500 } }
    const settled = settledOf({ ...doc, nodes: { ...doc.nodes, Other: other } }, 'sk1')!
    expect(settled.bars.get('Other')!.position.z).toBeLessThan(settled.bars.get('Salary')!.position.z)
    expect(settled.bands.get('e-Other-Budget')!.target.offset).toBeLessThan(settled.bands.get('e-Salary-Budget')!.target.offset)
  })

  it('stands a bar in the column that somebody set', () => {
    const doc = budget()
    doc.sankeys = { sk1: { ...doc.sankeys!.sk1, columns: { Rent: 3 } } }
    expect(sankeyLaid(doc, 'sk1')!.layout.bars.get('Rent')!.column).toBe(3)
    expect(settledOf(doc, 'sk1')!.bars.get('Rent')!.position.x).toBe(592)
  })

  it('makes each bar as thick as the style of the Sankey says', () => {
    const doc = budget()
    doc.sankeys = { sk1: { ...doc.sankeys!.sk1, style: 'wordOfALaterBuild' } }
    expect(settledOf(doc, 'sk1')!.bars.get('Budget')!.size.width).toBe(16)
  })

  it('says that a band goes back only where the layout newly took it as the return of a ring', () => {
    const ring: readonly Link[] = [
      ['a', 'b', 10],
      ['b', 'c', 10],
      ['c', 'a', 3],
    ]
    const doc = withSankeyOf(createDocument('Ring'), ring)
    const settled = settledOf(doc, 'sk1')!
    expect(settled.bands.get('e-c-a')!.back).toBe(true)
    expect(Object.hasOwn(settled.bands.get('e-a-b')!, 'back')).toBe(false)

    const marked = settledInto(doc)
    expect(marked.edges['e-c-a'].back).toBe(true)
    expect(Object.hasOwn(settledOf(marked, 'sk1')!.bands.get('e-c-a')!, 'back')).toBe(false)
  })

  it('says of a Sankey with no band left that its record goes', () => {
    const doc = budget()
    doc.edges = {}
    expect(settledOf(doc, 'sk1')).toEqual({ bars: new Map(), bands: new Map(), drop: true })
  })
})

describe('the heights of the bars of a Sankey', () => {
  it('stands each column one fall higher than the one after it, every bar on the ground and the last of the usual height', () => {
    expect(steps(chain(3, 40))).toEqual([80, 40, 0])
    expect(steps(chain(3, 0))).toEqual([0, 0, 0])
  })

  it('gives the bars of one column one height', () => {
    const doc = budget()
    doc.sankeys = { sk1: { ...doc.sankeys!.sk1, fall: 40 } }
    const settled = settledOf(doc, 'sk1')!
    const height = (bar: string) => settled.bars.get(bar)!.size.height
    expect(['Salary', 'Other'].map(height)).toEqual([108, 108])
    expect(height('Budget')).toBe(68)
    expect(['Rent', 'Spending'].map(height)).toEqual([28, 28])
    expect([...settled.bars.values()].map((bar) => bar.lift)).toEqual(Array(9).fill(0))
  })

  it('makes the steps smaller where the staircase would else stand higher than a staircase may', () => {
    expect(steps(chain(5, 60))).toEqual([200, 150, 100, 50, 0])
    expect(steps(chain(4, 200))).toEqual([200, 133.33, 66.67, 0])
  })

  it('never stands a bar higher over the last column than a staircase may, with as many columns as a Sankey has at the most', () => {
    for (const fall of [1, 3.2, 40, 200]) {
      const heights = steps(chain(64, fall))
      expect(heights).toHaveLength(64)
      expect(Math.max(...heights)).toBeLessThanOrEqual(SANKEY_PICTURE.staircaseMost)
      expect(heights[0]).toBe(Math.min(fall * 63, SANKEY_PICTURE.staircaseMost))
      expect(heights[63]).toBe(0)
    }
  })
})
