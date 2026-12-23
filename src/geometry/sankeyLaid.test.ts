import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { SANKEY_PICTURE } from '../model/sankeyStyle'
import { BUDGET, budget, withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, ID, SankeyHand, Vec2 } from '../model/types'
import { countingItems } from '../testing/countingItems'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { BY_HAND, hundredth, sankeyLaid, sankeysForgotten, settledOf } from './sankeyLaid'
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
    // Budget stands 6 above the middle of the frame, where the band of Salary runs level.
    expect(settled.bars.get('Budget')).toEqual({ position: { x: 1300, z: -6 }, size: size(340), rotation: 0, lift: 0 })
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

/** The document with these bars of its Sankey by hand. The record is a new one. */
function byHand<T extends ArchDocument>(doc: T, hand: Record<ID, SankeyHand>, id: ID = 'sk1'): T {
  return { ...doc, sankeys: { ...doc.sankeys, [id]: { ...doc.sankeys![id], hand } } }
}

/** The document with a shape this much further across the flow. The table of shapes is a new one. */
function across<T extends ArchDocument>(doc: T, shape: ID, by: number): T {
  const { position } = doc.nodes[shape]
  return { ...doc, nodes: { ...doc.nodes, [shape]: { ...doc.nodes[shape], position: { x: position.x, z: position.z + by } } } }
}

/** Which bars of a Sankey say a place by hand, each with whether it is followed. */
const followed = (doc: ArchDocument): Array<[ID, boolean]> => [...sankeyLaid(doc, 'sk1')!.hand].map(([bar, { followed }]) => [bar, followed])

describe('a bar that the record of a Sankey says by hand', () => {
  it('without one the layout names no bar by hand, and each column has its line along the flow', () => {
    const laid = sankeyLaid(budget(), 'sk1')!
    expect(laid.hand.size).toBe(0)
    expect([...laid.columnLines]).toEqual([
      [0, 8],
      [1, 300],
      [2, 592],
    ])
  })

  it('stands as far from its laid place as the record says, and the ends of its bands with it', () => {
    const plain = sankeyLaid(budget(), 'sk1')!
    const doc = byHand(budget(), { Budget: { x: 90, z: 70 } })
    const laid = sankeyLaid(doc, 'sk1')!
    const moved = ({ x, z }: Vec2): Vec2 => ({ x: x + 90, z: z + 70 })
    // Its laid place is its place in the even stack, which the pull does not move.
    const was = { ...plain.layout.bars.get('Budget')!, z: plain.layout.evenly!.get('Budget')! }
    const stands = laid.layout.bars.get('Budget')!
    expect(stands).toEqual({ ...was, ...moved(was) })
    for (const [band, place] of laid.layout.bands) {
      const end = band.startsWith('e-Budget-') ? place.from : band.endsWith('-Budget') ? place.to : undefined
      if (!end) continue
      expect(Math.abs(end.x - stands.x)).toBe(8)
      expect(Math.abs(end.z - stands.z)).toBeLessThanOrEqual(stands.length / 2)
    }
    expect([...laid.hand]).toEqual([['Budget', { laid: { x: was.x, z: was.z }, followed: true }]])
    expect(laid.columnLines).toEqual(plain.columnLines)
    expect(settledOf(doc, 'sk1')!.bars.get('Budget')).toEqual({ ...settledOf(budget(), 'sk1')!.bars.get('Budget')!, position: { x: 390, z: 270 } })
  })

  it('keeps the order of a column where its bars are laid: a bar by hand past its neighbours changes no order, in a second pass too', () => {
    const doc = settledInto(budget())
    const plain = settledOf(doc, 'sk1')!
    // Food stands 300 further across, past Travel and Savings, as a hand left it there.
    const held = byHand(across(doc, 'Food', 300), { Food: { z: 300 } })
    const settled = settledOf(held, 'sk1')!
    const food = plain.bars.get('Food')!
    expect(settled.bars.get('Food')).toEqual({ ...food, position: { x: food.position.x, z: food.position.z + 300 } })
    const others = (says: typeof plain): string[] => ['Rent', 'Travel', 'Savings', 'Fun', 'Spending'].sort((one, other) => says.bars.get(one)!.position.z - says.bars.get(other)!.position.z)
    expect(others(settled)).toEqual(others(plain))
    expect(settledOf(settledInto(held), 'sk1')).toEqual(settled)
  })

  it('is followed where its band keeps 24 of room along the flow, and not where it keeps less: the entry stays', () => {
    expect(BY_HAND.clear).toBe(24)
    // The east face of Budget lies at 308 and the west face of Rent at 584: 276 apart.
    const rentAt = (x: number) => sankeyLaid(byHand(budget(), { Rent: { x, z: 40 } }), 'sk1')!
    const plain = sankeyLaid(budget(), 'sk1')!
    const rent = plain.layout.bars.get('Rent')!
    expect(rentAt(-252).layout.bars.get('Rent')).toMatchObject({ x: 340, z: rent.z + 40 })
    const near = rentAt(-252.01)
    expect([...near.hand]).toEqual([['Rent', { laid: { x: 592, z: rent.z }, followed: false, stop: { why: 'feeds', from: 'Budget', to: 'Rent' } }]])
    expect(near.layout).toEqual(plain.layout)
    expect(near.sankey.hand).toEqual({ Rent: { x: -252.01, z: 40 } })
  })

  it('a place that is not followed changes no order either: the bar is read where it stands', () => {
    const doc = settledInto(budget())
    // 260 toward Budget leaves 16; were its 300 across still taken off, Food would be read above Rent.
    expect(settledOf(byHand(doc, { Food: { x: -260, z: 300 } }), 'sk1')).toEqual(settledOf(doc, 'sk1'))
  })

  it('of two bars of a band only the one that was put toward the other loses its place, and then its other bands are asked again', () => {
    // n0, n1 and n2 stand at 8, 300 and 592: each band has 276 of room.
    expect(followed(byHand(chain(3, 0), { n0: { x: 250 }, n1: { x: 260 }, n2: { z: 15 } }))).toEqual([
      // n1 leaves 16 before n2, which was not moved toward it: n1 alone goes back. Then n0 leaves 26 before n1.
      ['n0', true],
      ['n1', false],
      ['n2', true],
    ])
    expect(followed(byHand(chain(3, 0), { n0: { x: 260 }, n1: { x: 260 }, n2: { x: -10 } }))).toEqual([
      // n1 and n2 were put toward each other: both go back. Then n0 leaves 16 before n1 and goes back too.
      ['n0', false],
      ['n1', false],
      ['n2', false],
    ])
    // Both moved the same way keep their room.
    expect(followed(byHand(chain(3, 0), { n0: { x: 400 }, n1: { x: 400 }, n2: { x: 400 } })).every(([, stands]) => stands)).toBe(true)
  })

  it('a Sankey that is laid tighter than 24 is not made tighter, and a bar may be put away from its neighbour', () => {
    const narrow = chain(5, 0)
    narrow.sankeys = { sk1: { ...narrow.sankeys!.sk1, along: 80 } }
    const tight = (hand: Record<ID, SankeyHand>): ArchDocument => byHand(narrow, hand)
    // Five columns in a frame of 80: the columns stand 16 apart, as thick as a bar.
    expect([...sankeyLaid(narrow, 'sk1')!.columnLines.values()]).toEqual([8, 24, 40, 56, 72])
    expect(followed(tight({ n4: { x: 100 }, n0: { x: -100 } }))).toEqual([
      ['n0', true],
      ['n4', true],
    ])
    expect(followed(tight({ n3: { x: 5 } }))).toEqual([['n3', false]])
    expect(followed(tight({ n3: { x: -5 } }))).toEqual([['n3', false]])
  })

  it('a band that goes back is not asked: it runs against the flow as it is laid', () => {
    const ring = withBand(chain(3, 0), ['n2', 'n0', 5])
    ring.edges['e-n2-n0'].back = true
    expect(followed(byHand(ring, { n2: { x: 50 }, n0: { x: -50 } }))).toEqual([
      ['n0', true],
      ['n2', true],
    ])
  })

  it('is as high as the record says, whatever its column, and a height alone moves nothing', () => {
    const doc = chain(3, 40)
    const plain = settledOf(doc, 'sk1')!
    const tall = byHand(doc, { n0: { height: 2 }, n2: { height: 100_000 }, n1: { x: 300, height: 55.5 } })
    const settled = settledOf(tall, 'sk1')!
    expect([...settled.bars.values()].map((bar) => bar.size.height)).toEqual([2, 55.5, 100_000])
    expect([...plain.bars.values()].map((bar) => bar.size.height)).toEqual([108, 68, 28])
    // n1 would stand past n2: its place is not followed, and its height is.
    expect(followed(tall)).toEqual([['n1', false]])
    for (const [bar, lies] of plain.bars) expect(settled.bars.get(bar)!.position).toEqual(lies.position)
  })

  it('an entry of a shape that is no bar of the Sankey is not read as a bar', () => {
    const laid = sankeyLaid(byHand(budget(), { Nowhere: { x: 50 }, toString: { x: 50 } }), 'sk1')!
    expect(laid.hand.size).toBe(0)
    expect(laid.layout).toEqual(sankeyLaid(budget(), 'sk1')!.layout)
  })

  /** One bar that feeds so many bars, each of which feeds one last bar: twice as many bands, in three columns. */
  function fan(middles: number): ArchDocument {
    const links = Array.from({ length: middles }, (_, at): Link[] => [
      ['from', `m${at}`, 1],
      [`m${at}`, 'to', 1],
    ]).flat()
    return withSankeyOf(createDocument('Fan'), links)
  }

  /** Every bar of a fan by hand: each middle bar is put too near the last, and the first too near the middle bars once they went back. */
  const allByHand = (doc: ArchDocument): ArchDocument => byHand(doc, Object.fromEntries(Object.keys(doc.nodes).map((bar) => [bar, { x: bar === 'to' ? 5 : 270, z: 3 }])))

  /** How often laying a Sankey reads a field of one of its connectors. */
  function readsOfConnectors(doc: ArchDocument): number {
    let reads = 0
    const laid = sankeyLaid({ nodes: doc.nodes, edges: countingItems(doc.edges, () => reads++), sankeys: doc.sankeys }, 'sk1')!
    expect(laid.bands).toHaveLength(Object.keys(doc.edges).length)
    return reads
  }

  it('2,000 bands with every bar by hand: each band is read a few times more than without, however many lose their place', () => {
    const [plain, half, whole] = [fan(1_000), allByHand(fan(500)), allByHand(fan(1_000))].map(readsOfConnectors)
    expect(followed(allByHand(fan(1_000))).filter(([, stands]) => stands)).toEqual([['to', true]])
    expect(whole).toBeLessThanOrEqual(2 * half)
    expect(whole).toBeLessThanOrEqual(4 * plain)
  })

  // The quickest of a dozen runs on each side, and a bound of 12: laid twice, asked and moved is three to four times; an answer that grew by the square of the bands is a thousand.
  itByTheClock('2,000 bands with every bar by hand take under 12 times as long to lay as without', () => {
    const [plain, whole] = [fan(1_000), allByHand(fan(1_000))]
    const lay = (doc: ArchDocument) => () => {
      sankeysForgotten(doc)
      return sankeyLaid(doc, 'sk1')
    }
    const [ofPlain, ofWhole] = [quickestOf(12, lay(plain), steadyMs), quickestOf(12, lay(whole), steadyMs)]
    expect(ofWhole / ofPlain, `${ofWhole.toFixed(1)} ms against ${ofPlain.toFixed(1)} ms`).toBeLessThan(12)
  })
})
