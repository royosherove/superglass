import { beforeEach, describe, expect, it, vi } from 'vitest'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, ID } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { countingItems } from '../testing/countingItems'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { BY_HAND, hundredth, sankeyLaid, type SankeyLaid } from './sankeyLaid'
import type * as layoutFile from './sankeyLayout'
import { withSankeysSettled } from './sankeySettle'
import { opened } from './testing/sankeys'
import { cascadeOf, fanOf, lanesOf, saidByHand, seededByHand, throughFile } from './testing/sankeysByHand'

/**
 * What a Sankey with bars by hand costs at the most, whatever its record says, and that a drawing which was
 * settled is the same drawing when it is settled once more.
 */

const counts = vi.hoisted(() => ({ layouts: 0, readFromTheStart: 0 }))

vi.mock('./sankeyLayout', async (original) => {
  const file = await original<typeof layoutFile>()
  /** The bars of a layout that count how often they are gone through from the start: once each time the bars by hand are held against each other, and once to stand those that are followed where they stand. */
  class Counted<K, V> extends Map<K, V> {
    [Symbol.iterator](): MapIterator<[K, V]> {
      counts.readFromTheStart++
      return super[Symbol.iterator]()
    }
  }
  return {
    ...file,
    sankeyLayout: (asked: layoutFile.SankeyLayoutIn) => {
      counts.layouts++
      // The bars by hand are held against each other on the even stack, which the layout hands to whoever says which bars are held.
      const { held } = asked
      const layout = file.sankeyLayout({ ...asked, ...(held && { held: (evenly: layoutFile.SankeyLayout) => held({ ...evenly, bars: new Counted(evenly.bars) }) }) })
      return { ...layout, bars: new Counted(layout.bars) }
    },
  }
})

beforeEach(() => {
  counts.layouts = counts.readFromTheStart = 0
})

/** How many of the bars by hand of a Sankey are followed, and how many are not for each cause. */
function told({ hand }: SankeyLaid): Record<string, number> {
  const says: Record<string, number> = {}
  for (const { followed, stop } of hand.values()) says[followed ? 'followed' : stop!.why] = (says[followed ? 'followed' : stop!.why] ?? 0) + 1
  return says
}

/** Every bar of a Sankey is drawn once, at a place of finite numbers. */
function drawnOnce({ bars, layout }: SankeyLaid): boolean {
  return layout.bars.size === bars.length && bars.every(({ id }) => [layout.bars.get(id)?.x, layout.bars.get(id)?.z, layout.bars.get(id)?.length].every(Number.isFinite))
}

describe('what 2,000 bars by hand cost, whatever their record says', () => {
  /** One band of 2,000 and 1,999 of 1: one long bar at the head of a column of short ones. */
  const besideALongBar = (): ArchDocument => fanOf(2000, 2000)

  it.each([
    ['each onto the laid place of the bar before it', () => cascadeOf(fanOf(2000))],
    ['the same beside one long bar', () => cascadeOf(besideALongBar())],
  ])('%s: one layout, 12 rounds in which bars give way and one more, and the bars that are left give way together', (_, made) => {
    const doc = throughFile(made())
    counts.layouts = counts.readFromTheStart = 0
    const laid = sankeyLaid(doc, 'sk1')!
    expect(BY_HAND.rounds).toBe(12)
    expect(counts).toEqual({ layouts: 1, readFromTheStart: 13 })
    expect(told(laid)).toEqual({ beside: 13, many: 1986 })
    expect(drawnOnce(laid)).toBe(true)
    // Not one is followed: every bar lies where the layout lays it.
    expect(laid.layout.bars).toEqual(sankeyLaid({ ...doc, sankeys: { sk1: { ...doc.sankeys!.sk1, hand: undefined } } }, 'sk1')!.layout.bars)
  })

  it('in two lanes, half of them a step and a half down: one layout, and nothing is laid again for the bar that loses its place', () => {
    const doc = throughFile(lanesOf(fanOf(2000)))
    counts.layouts = counts.readFromTheStart = 0
    const laid = sankeyLaid(doc, 'sk1')!
    expect(counts.layouts).toBe(1)
    expect(counts.readFromTheStart).toBeLessThanOrEqual(BY_HAND.rounds + 1)
    expect(told(laid)).toEqual({ followed: 1999, beside: 1 })
    expect(drawnOnce(laid)).toBe(true)
  })

  it('settled and asked again, each of the three is laid twice at the most each time', () => {
    for (const made of [cascadeOf(fanOf(2000)), cascadeOf(besideALongBar()), lanesOf(fanOf(2000))]) {
      const read = throughFile(made)
      counts.layouts = 0
      const settled = withSankeysSettled(undefined, read)
      expect(counts.layouts).toBeLessThanOrEqual(2)
      counts.layouts = 0
      expect(withSankeysSettled(undefined, settled)).toBe(settled)
      expect(counts.layouts).toBeLessThanOrEqual(2)
    }
  })

  // Measured on a machine with other work on every core: 19 ms beside the long bar, 5 ms with no entry.
  itByTheClock('each onto the place of the bar before it, beside one long bar, takes under 40 times the layout of the same Sankey with no entry', () => {
    const plain = (run: number): ArchDocument => ({ ...besideALongBar(), name: `plain ${run}` })
    const [without, withHand] = [Array.from({ length: 5 }, (_, run) => plain(run)), Array.from({ length: 5 }, () => throughFile(cascadeOf(besideALongBar())))]
    const bare = quickestOf(5, (run) => sankeyLaid(without[run], 'sk1'), steadyMs)
    const said = quickestOf(5, (run) => sankeyLaid(withHand[run], 'sk1'), steadyMs)
    expect(said / bare, `${said.toFixed(1)} ms against ${bare.toFixed(1)} ms`).toBeLessThan(40)
  })

  it('in 63 columns, ten bars of each across the flow alone and off their places: the shapes of a column are read once to hold its bars against each other', () => {
    const fan = fanOf(2000)
    const inColumns = opened({ ...fan, sankeys: { sk1: { ...fan.sankeys!.sk1, columns: Object.fromEntries(Array.from({ length: 2000 }, (_, nth) => [`t${nth}`, 1 + (nth % 63)])) } } })
    // The first ten bars of each column say a step across the flow and stand a little off it: their column is no stack, however it is read.
    const open = Array.from({ length: 630 }, (_, nth) => `t${nth}`)
    const said = saidByHand(inColumns, Object.fromEntries(open.map((bar, nth) => [bar, { z: 50 + nth }])), [])
    const off = throughFile({ ...said, nodes: { ...said.nodes, ...Object.fromEntries(open.map((bar) => [bar, { ...said.nodes[bar], position: { x: said.nodes[bar].position.x, z: said.nodes[bar].position.z + 3.33 } }])) } })
    const readsOfShapes = (doc: ArchDocument): number => {
      let reads = 0
      expect(sankeyLaid({ nodes: countingItems(doc.nodes, () => reads++), edges: doc.edges, sankeys: doc.sankeys }, 'sk1')!.bars).toHaveLength(2001)
      return reads
    }
    // The places at which the bars of a column may have their slots are made from three fields of each bar, and a column that is no stack is gone through once more for its open bars.
    expect(readsOfShapes(off) - readsOfShapes(throughFile(inColumns))).toBeLessThanOrEqual(4 * 2000 + 12 * 2001)
  })

  it('12 bars, each onto the place of the bar before it, are held against each other to the end: each says the bar that it lies over', () => {
    const laid = sankeyLaid(throughFile(cascadeOf(fanOf(13))), 'sk1')!
    expect(told(laid)).toEqual({ beside: 12 })
    expect(laid.hand.get('t7')!.stop).toEqual({ why: 'beside', bar: 't6' })
  })
})

describe('a drawing with bars by hand that is settled once more', () => {
  const recordOf = (doc: ArchDocument): string => JSON.stringify(doc.sankeys?.sk1?.hand ?? null)

  it.each([1, 1001, 2001, 3001])('1,000 seeded Sankeys from seed %i: nothing thrown, every bar once, the record kept, the second pass and the second file the same', (from) => {
    const wrong: Record<string, number[]> = { 'a bar not drawn once, or a number not finite': [], 'the record changed': [], 'the second pass is another drawing': [], 'the second file has other bytes': [] }
    let withRecord = 0
    let notFollowed = 0
    for (let seed = from; seed < from + 1000; seed++) {
      const read = parseDocument(seededByHand(seed, 14)).doc
      const record = recordOf(read)
      if (record === 'null') continue
      withRecord++
      const settled = withSankeysSettled(undefined, read)
      const laid = sankeyLaid(settled, 'sk1')!
      notFollowed += [...laid.hand.values()].filter(({ followed }) => !followed).length
      if (!drawnOnce(laid)) wrong['a bar not drawn once, or a number not finite'].push(seed)
      if (withSankeysSettled(undefined, settled) !== settled) wrong['the second pass is another drawing'].push(seed)
      const text = serializeDocument(settled)
      const again = parseDocument(text).doc
      if (recordOf(again) !== record) wrong['the record changed'].push(seed)
      if (serializeDocument(withSankeysSettled(undefined, again)) !== text) wrong['the second file has other bytes'].push(seed)
    }
    expect(wrong).toEqual({ 'a bar not drawn once, or a number not finite': [], 'the record changed': [], 'the second pass is another drawing': [], 'the second file has other bytes': [] })
    expect(withRecord).toBeGreaterThan(900)
    expect(notFollowed).toBeGreaterThan(900)
  })

  it('200 seeded Sankeys of up to 200 bars are laid three times at the most, and their bars are gone through 7 times at the most', () => {
    let most = { layouts: 0, readFromTheStart: 0 }
    for (let seed = 1; seed <= 200; seed++) {
      const read = parseDocument(seededByHand(seed, 200)).doc
      counts.layouts = counts.readFromTheStart = 0
      sankeyLaid(read, 'sk1')
      most = { layouts: Math.max(most.layouts, counts.layouts), readFromTheStart: Math.max(most.readFromTheStart, counts.readFromTheStart) }
    }
    expect(most.layouts).toBe(3)
    // The bound is of one laying, and more than what the three of such a Sankey reach together.
    expect(most.readFromTheStart).toBeLessThanOrEqual(7)
    expect(BY_HAND.rounds).toBeGreaterThan(7)
  })
})

describe('a bar by hand whose neighbour grows over its place', () => {
  const COLUMN = ['Rent', 'Food', 'Travel', 'Savings', 'Fun', 'Spending']
  const byPlace = (doc: ArchDocument): ID[] => [...COLUMN].sort((one, other) => doc.nodes[one].position.z - doc.nodes[other].position.z)
  const rentCarries = (doc: ArchDocument, value: number): ArchDocument => withSankeysSettled(doc, { ...doc, edges: { ...doc.edges, 'e-Budget-Rent': { ...doc.edges['e-Budget-Rent'], value } } })

  /** The budget with Food by hand above Rent, 9 clear of it, as a drag left it. */
  function foodAboveRent(): ArchDocument {
    const was = opened(budget())
    const { Rent, Food } = was.nodes
    return opened(saidByHand(was, { Food: { z: hundredth(Rent.position.z - Rent.size.depth / 2 - 9 - Food.size.depth / 2 - Food.position.z) } }))
  }

  it('is laid in its own place of the column, says the bar that stands there now, and stands by hand again once that bar is as it was', () => {
    const first = foodAboveRent()
    expect(sankeyLaid(first, 'sk1')!.hand.get('Food')).toMatchObject({ followed: true })
    expect(byPlace(first)).toEqual(['Food', 'Rent', 'Travel', 'Savings', 'Fun', 'Spending'])

    const grown = rentCarries(first, 120)
    expect(sankeyLaid(grown, 'sk1')!.hand.get('Food')).toMatchObject({ followed: false, stop: { why: 'beside', bar: 'Rent' } })
    expect(byPlace(grown)).toEqual(COLUMN)
    expect(grown.sankeys!.sk1.hand).toEqual(first.sankeys!.sk1.hand)
    expect(withSankeysSettled(undefined, grown)).toBe(grown)
    expect(serializeDocument(withSankeysSettled(undefined, throughFile(grown)))).toBe(serializeDocument(grown))

    const back = rentCarries(grown, 30)
    expect(back.nodes).toEqual(first.nodes)
    expect(sankeyLaid(back, 'sk1')!.hand.get('Food')).toMatchObject({ followed: true })
  })

  it('reads a bar on the line of its column where it stands, whatever its entry says along the flow: the order of the column stays', () => {
    const was = opened(budget())
    // 260 toward Budget is not followed; were its 300 across taken off, Food would be read above Rent.
    const said = opened(saidByHand(was, { Food: { x: -260, z: 300 } }, []))
    expect(sankeyLaid(said, 'sk1')!.hand.get('Food')).toMatchObject({ followed: false, stop: { why: 'feeds' } })
    expect(said.nodes).toEqual(was.nodes)
    expect(rentCarries(said, 120).nodes.Food.position.z).toBeGreaterThan(rentCarries(said, 120).nodes.Rent.position.z)
    expect(byPlace(rentCarries(rentCarries(said, 120), 30))).toEqual(COLUMN)
  })
})
