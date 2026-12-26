import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { OpError } from './fields'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MUCH_ARRANGING } from './ops'

/**
 * What the operations of a Sankey that stands tell the budget of arranging of their batch: each tells the
 * shapes and the connectors of its diagram once for each time that it reads them, and a replace its links and
 * what it makes and takes away. Held by what is told: so many operations are carried out and a few more are
 * refused in the sentence of the batch. The operations that were there before tell what they told.
 */

/** So many plain shapes beside a Sankey of ten bands: thirteen bars. */
const PLAIN = 19_000
const THINGS = PLAIN + 13 + 10
function crowded(): ArchDocument {
  const doc = createDocument('Crowded')
  for (let at = 0; at < PLAIN; at++) doc.nodes[`p${at}`] = createNode({ id: `p${at}`, layerId: doc.layers[0].id, kind: 'box', x: (at % 200) * 200, z: 2000 + Math.floor(at / 200) * 200, label: `P${at}` })
  return applyOps(doc, [{ op: 'setSankey', links: Array.from({ length: 10 }, (_, at) => ({ from: `A${at}`, to: `B${at % 3}`, value: 1 + at })) }]).doc
}

/** How many operations that each read the diagram so many times one batch carries out. */
const carried = (readings: number): number => Math.floor(BATCH_LAYOUT_WORK_AT_MOST / (readings * 10 * THINGS))

const batch = (count: number, make: (at: number) => object): object[] => Array.from({ length: count }, (_, at) => make(at))
const amount = (at: number) => ({ op: 'updateConnector', connector: 'e1', value: 1 + (at % 70) })
const bend = (at: number) => ({ op: 'updateConnector', connector: 'e1', bow: 1 + (at % 70) })
const fall = (at: number) => ({ op: 'setSankey', sankey: 'sk1', fall: at % 200 })
const column = (at: number) => ({ op: 'setSankey', sankey: 'sk1', columns: { A0: 1 + (at % 60) } })
const tidy = () => ({ op: 'setSankey', sankey: 'sk1', order: 'tidy' })
const oneLink = (at: number) => ({ op: 'setSankey', sankey: 'sk1', links: [{ from: 'A0', to: 'B0', value: 1 + (at % 50) }] })

/** The sentence by which a batch is refused, and "carried out" where it is not. */
function refused(doc: ArchDocument, ops: object[]): string {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'carried out'
}

/** A batch is refused at the operation of that place, in the sentence of the batch: every operation before it was carried out. */
function refusedAt(doc: ArchDocument, ops: object[], place: number): void {
  const said = refused(doc, ops)
  expect(said.slice(0, 40)).toMatch(new RegExp(`^ops\\[${place}\\] \\(\\w+\\): `))
  expect(said.endsWith(TOO_MUCH_ARRANGING), said).toBe(true)
}

describe('what an operation on a Sankey that stands tells the budget of its batch', () => {
  const doc = crowded()
  const off = () => ({ op: 'updateConnector', connector: 'e1', back: false })

  it('stands on a drawing of so many shapes and connectors', () => {
    expect(Object.keys(doc.nodes).length + Object.keys(doc.edges).length).toBe(THINGS)
    expect(doc.edges.e1.sankey).toBe('sk1')
  })

  it.each([
    ['an amount of a band: the diagram once', 1, amount],
    ['the mark "back" of a band: once', 1, off],
    ['the bend of a band: once', 1, bend],
    ['a line of the record: twice', 2, fall],
    ['an order found by a search: five times', 5, tidy],
  ] as const)('%s', (_, readings, make) => {
    const most = carried(readings)
    refusedAt(doc, batch(most + 1, make), most)
  }, 240_000)

  it('null and nought for the bend of a connector that says none tell nothing: one more than the bends that a batch carries is carried out', () => {
    const straight = (at: number) => ({ op: 'updateConnector', connector: at % 3 === 0 ? 'e1' : 'e2', bow: at % 2 === 0 ? null : 0 })
    expect(doc.edges.e1.bow ?? doc.edges.e2.bow).toBeUndefined()
    expect(refused(doc, batch(carried(1) + 1, straight))).toBe('carried out')
  }, 240_000)

  it('a column: three times, and the bars are laid for the operation that follows it: the diagram once more, and 85 for each of the ten bands', () => {
    const [column3, laid] = [3 * 10 * THINGS, 10 * THINGS + 85 * 10]
    // Every operation but the first is told with the laying before it.
    const most = Math.floor((BATCH_LAYOUT_WORK_AT_MOST + laid) / (column3 + laid))
    expect(most).toBeLessThan(carried(3))
    refusedAt(doc, batch(most + 1, column), most)
  }, 240_000)

  it('a connector made with an amount tells the diagram once, and a plain connector nothing', () => {
    // After either the diagram holds one connector more.
    const each = 10 * (THINGS + 1)
    const afterABand = Math.floor((BATCH_LAYOUT_WORK_AT_MOST - 10 * THINGS) / each)
    const afterAPlainOne = Math.floor(BATCH_LAYOUT_WORK_AT_MOST / each)
    expect(afterAPlainOne).toBeGreaterThan(afterABand)
    refusedAt(doc, [{ op: 'connect', from: 'A0', to: 'B1', value: 2 }, ...batch(afterABand + 1, off)], afterABand + 1)
    refusedAt(doc, [{ op: 'connect', from: 'A0', to: 'B1' }, ...batch(afterAPlainOne + 1, off)], afterAPlainOne + 1)
  }, 240_000)

  it('links laid on the Sankey without more and a connector changed without an amount tell nothing', () => {
    const before = [...batch(100, oneLink), ...batch(100, (at) => ({ op: 'updateConnector', connector: 'e1', label: `L${at}` }))]
    refusedAt(doc, [...before, ...batch(carried(1) + 1, amount)], before.length + carried(1))
  }, 240_000)

  it('a replace tells 600 for each link, 7,000 for each bar and band that it makes and 150 for each that it takes away', () => {
    // Three new bars and three new bands in place of the thirteen bars and the ten bands: 3 links, 6 made, 23 gone.
    const replace = { op: 'setSankey', sankey: 'sk1', replace: true, links: [{ from: 'X', to: 'Y', value: 1 }, { from: 'Y', to: 'Z', value: 1 }, { from: 'X', to: 'Z', value: 1 }] }
    const told = 3 * 600 + 6 * 7_000 + 23 * 150
    const left = BATCH_LAYOUT_WORK_AT_MOST - (2 * 10 * THINGS + told)
    const each = 10 * (THINGS - 23 + 6)
    const most = Math.floor(left / each)
    // What is left after so many is less than what the replace told: without it one more would be carried out.
    expect(left - most * each + told).toBeGreaterThan(each)
    refusedAt(doc, [replace, ...batch(most + 1, () => ({ op: 'updateConnector', connector: 'e11', back: false }))], most + 1)
  }, 240_000)
})

/** Themes in turn, each with other colours than the one before. */
const theme = (at: number) => ({ op: 'setSankey', sankey: 'sk1', theme: at % 2 === 0 ? 'one' : 'meaning' })

describe('what a theme tells the budget of its batch', () => {
  it('beside 19,000 shapes: the diagram three times, and 25 for each of the thirteen bars of the Sankey', () => {
    const most = Math.floor(BATCH_LAYOUT_WORK_AT_MOST / (3 * 10 * THINGS + 25 * 13))
    refusedAt(crowded(), batch(most + 1, theme), most)
  }, 240_000)

  const pairs = applyOps(createDocument('Pairs'), [{ op: 'setSankey', links: Array.from({ length: 2_000 }, (_, at) => ({ from: `F${at}`, to: `T${at}`, value: 1 })) }]).doc
  const drawings = [['in no look', pairs], ['in the Neon look', applyOps(pairs, [{ op: 'setSettings', palette: 'neon' }]).doc]] as const

  it.each(drawings)('a batch of 10,000 on a Sankey of 4,000 bars %s is refused at its 358th operation', (_, doc) => {
    expect([Object.keys(doc.nodes).length, Object.keys(doc.edges).length]).toEqual([4_000, 2_000])
    refusedAt(doc, batch(10_000, theme), Math.floor(BATCH_LAYOUT_WORK_AT_MOST / (3 * 10 * 6_000 + 25 * 4_000)))
  }, 240_000)

  itByTheClock.each(drawings)('a batch of 10,000 on a Sankey of 4,000 bars %s is refused within twenty seconds', (_, doc) => {
    expect(quickestOf(1, () => expect(refused(doc, batch(10_000, theme)).endsWith(TOO_MUCH_ARRANGING)).toBe(true), steadyMs)).toBeLessThan(20_000)
  }, 240_000)
})

describe('batches that somebody sends are carried out', () => {
  it('10,000 themes on a Sankey of twenty bars in the Neon look', () => {
    const small = applyOps(createDocument('Small'), [{ op: 'setSankey', links: Array.from({ length: 10 }, (_, at) => ({ from: `A${at}`, to: `B${at}`, value: 1 + at })) }, { op: 'setSettings', palette: 'neon' }]).doc
    expect(() => applyOps(small, batch(10_000, theme))).not.toThrow()
  }, 240_000)

  it('10,000 amounts set on a Sankey of fifty bands', () => {
    const small = applyOps(createDocument('Small'), [{ op: 'setSankey', links: Array.from({ length: 50 }, (_, at) => ({ from: `A${at % 10}`, to: `B${at % 7}x${at % 5}`, value: 1 + at })) }]).doc
    const bands = Object.keys(small.edges)
    expect(() => applyOps(small, batch(10_000, (at) => ({ op: 'updateConnector', connector: bands[at % bands.length], value: at })))).not.toThrow()
  }, 240_000)

  it('one replace that lays 1,999 links to new bars', () => {
    const start = applyOps(createDocument('Wide'), [{ op: 'setSankey', links: [{ from: 'Root', to: 'First', value: 1 }] }]).doc
    const links = Array.from({ length: 1_999 }, (_, at) => ({ from: 'Root', to: `Leaf ${at}`, value: 1 }))
    expect(() => applyOps(start, [{ op: 'setSankey', sankey: 'sk1', replace: true, links }])).not.toThrow()
  }, 240_000)
})

/** A Sankey of so many bands in a ladder of columns. */
function ladder(bands: number): ArchDocument {
  const links = new Map<string, object>()
  for (let at = 0; links.size < bands; at++) {
    const [from, to] = at < bands ? [`a${at % 270}`, `b${(at * 7) % 270}x${Math.floor(at / 270) % 2}`] : [`c${at}`, `a${at % 270}`]
    links.set(`${from}>${to}`, { from, to, value: 1 + (at % 9) })
  }
  return applyOps(createDocument('Ladder'), [{ op: 'setSankey', links: [...links.values()] }]).doc
}

describe('a batch of 10,000 operations on a Sankey of 2,000 bands', () => {
  const doc = ladder(2_000)
  const bands = Object.values(doc.edges)
  const half = (at: number) => ({ op: 'setSankey', sankey: 'sk1', replace: true, links: bands.slice(at % 2 === 0 ? 1_000 : 0).map((band) => ({ from: band.source.nodeId, to: band.target.nodeId, value: band.value })) })

  itByTheClock.each([
    ['amounts', (at: number) => ({ op: 'updateConnector', connector: bands[at % bands.length].id, value: 1 + (at % 70) })],
    ['lines of the record', fall],
    ['orders found by a search', tidy],
    ['replaces that take a half away and lay it back', half],
  ] as const)('of %s is refused within twenty seconds', (_, make) => {
    const tried = (): void => {
      try {
        applyOps(doc, batch(10_000, make))
        expect.unreachable('the batch was carried out')
      } catch (error) {
        expect(error).toBeInstanceOf(OpError)
        expect((error as OpError).message.endsWith(TOO_MUCH_ARRANGING)).toBe(true)
      }
    }
    expect(quickestOf(1, tried, steadyMs)).toBeLessThan(20_000)
  }, 240_000)

  it('an amount taken off a band tells the diagram three times: the Sankey is made to say what a file keeps', () => {
    const most = Math.floor(BATCH_LAYOUT_WORK_AT_MOST / (3 * 10 * (Object.keys(doc.nodes).length + bands.length)))
    expect(most).toBeLessThan(bands.length)
    refusedAt(doc, batch(most + 1, (at) => ({ op: 'updateConnector', connector: bands[at].id, value: null })), most)
  }, 240_000)
})

/** A Sankey of so many bands between two rows of a few bars each. */
function fewBars(bands: number, side: number): ArchDocument {
  const links = Array.from({ length: bands }, (_, at) => ({ from: `a${at % side}`, to: `b${Math.floor(at / side) % side}`, value: 1 + (at % 9) }))
  return applyOps(createDocument('Few bars'), [{ op: 'setSankey', links }]).doc
}

describe('a batch of 10,000 operations on a Sankey of 2,000 bands on 90 bars', () => {
  const doc = fewBars(2_000, 45)
  const bands = Object.values(doc.edges)
  const things = Object.keys(doc.nodes).length + bands.length
  const amount = (at: number) => ({ op: 'updateConnector', connector: bands[at % bands.length].id, value: 1 + (at % 70) })
  const offAndOn = (at: number) => ({ op: 'updateConnector', connector: bands[Math.floor(at / 2) % bands.length].id, value: at % 2 === 0 ? null : 5 })

  it('stands on so many bars', () => {
    expect([Object.keys(doc.nodes).length, bands.length]).toEqual([90, 2_000])
  })

  it('of amounts taken off and laid again is refused after half as many operations as one of amounts', () => {
    const amounts = Math.floor(BATCH_LAYOUT_WORK_AT_MOST / (10 * things))
    refusedAt(doc, batch(10_000, amount), amounts)
    // A pair tells the diagram four times, and four times what it holds divides the budget with a rest of less than three.
    expect(BATCH_LAYOUT_WORK_AT_MOST % (4 * 10 * things)).toBeLessThan(3 * 10 * things)
    refusedAt(doc, batch(10_000, offAndOn), 2 * Math.floor(BATCH_LAYOUT_WORK_AT_MOST / (4 * 10 * things)))
  }, 240_000)

  itByTheClock.each([
    ['amounts', amount],
    ['amounts taken off and laid again', offAndOn],
    ['columns', (at: number) => ({ op: 'setSankey', sankey: 'sk1', columns: { a0: 1 + (at % 60) } })],
  ] as const)('of %s is refused within twenty seconds', (_, make) => {
    const tried = (): void => {
      expect(refused(doc, batch(10_000, make)).endsWith(TOO_MUCH_ARRANGING)).toBe(true)
    }
    expect(quickestOf(1, tried, steadyMs)).toBeLessThan(20_000)
  }, 240_000)
})
