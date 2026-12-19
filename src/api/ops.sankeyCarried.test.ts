import { describe, expect, it } from 'vitest'
import { withSankeysSettled } from '../geometry/sankeySettle'
import { createDocument } from '../model/defaults'
import { sankeyOf } from '../model/sankey'
import { budget, withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, Vec2 } from '../model/types'
import { applyOps } from './ops'
import { sankeyCarriedSaid } from './sankeySaid'

/**
 * A batch that puts every bar of a Sankey one same step away, one `updateShape` a bar: the Sankey is carried
 * there whole in the operation that moves the last bar, whatever the step and whatever the order of the bars.
 * No bar ends anywhere else, the record says by hand what it said before the batch and nothing else, and no
 * answer says of a bar what the end of the batch does not leave of it.
 */

const laid = (links: readonly Link[], name: string): ArchDocument => withSankeysSettled(undefined, withSankeyOf(createDocument(name), links))

const SANKEYS: Record<string, () => ArchDocument> = {
  'two bars': () => laid([['Well', 'Tank', 5]], 'Pair'),
  'a chain of four': () => laid([['Mine', 'Mill', 10], ['Mill', 'Forge', 10], ['Forge', 'Shop', 10]], 'Chain'),
  'a diamond of four': () => laid([['Spring', 'Brook', 6], ['Spring', 'Ditch', 4], ['Brook', 'Pond', 6], ['Ditch', 'Pond', 4]], 'Diamond'),
  'three bars, one, three': () => laid([['Oak', 'Yard', 3], ['Elm', 'Yard', 4], ['Ash', 'Yard', 5], ['Yard', 'Door', 2], ['Yard', 'Desk', 6], ['Yard', 'Shelf', 4]], 'Fan'),
  'the budget of nine': () => withSankeysSettled(undefined, budget()),
  'the budget with two bars by hand': () => applyOps(withSankeysSettled(undefined, budget()), [{ op: 'setSankey', sankey: 'sk1', hand: { Rent: { x: 40 }, Other: { z: 30, height: 50 } } }]).doc,
}

const ALONG_OR_ACROSS = [-400, -300, -200, -100, -60, -20, 0, 20, 60, 100, 200, 300, 400]
const STEPS: Vec2[] = ALONG_OR_ACROSS.flatMap((x) => ALONG_OR_ACROSS.map((z) => ({ x, z }))).filter(({ x, z }) => x !== 0 || z !== 0)

const near = (one: number, other: number): boolean => Math.abs(one - other) < 0.006
const on = (place: Vec2, step: Vec2): Vec2 => ({ x: place.x + step.x, z: place.z + step.z })
const standsAt = (doc: ArchDocument, bar: string, place: Vec2): boolean => near(doc.nodes[bar].position.x, place.x) && near(doc.nodes[bar].position.z, place.z)

/** One `updateShape` a bar, each bar that step on from where it stands. */
const everyBarBy = (start: ArchDocument, bars: readonly string[], step: Vec2) => applyOps(start, bars.map((bar) => ({ op: 'updateShape', shape: bar, position: on(start.nodes[bar].position, step) })))

/** What a record says by hand, the bars in one order. */
const asText = (hand: object | undefined): string => JSON.stringify(Object.entries(hand ?? {}).sort(([one], [other]) => (one < other ? -1 : 1)))

/** What an answer may not say of a bar that the end of its batch carries with its Sankey. */
const SAID_OF_A_BAR_ALONE = /is not held|by hand now|by hand as before|where the Sankey lays it/

/** The steps, as "x,z", after which a batch left something that is not a Sankey carried whole. */
function notCarried(start: ArchDocument, bars: readonly string[]): { apart: string[]; byHand: string[]; untrue: string[] } {
  const [apart, byHand, untrue]: string[][] = [[], [], []]
  const record = sankeyOf(start, 'sk1')!
  for (const step of STEPS) {
    const { doc, results } = everyBarBy(start, bars, step)
    const said = `${step.x},${step.z}`
    if (!bars.every((bar) => standsAt(doc, bar, on(start.nodes[bar].position, step)))) apart.push(said)
    const now = sankeyOf(doc, 'sk1')!
    if (asText(now.hand) !== asText(record.hand) || !near(now.at.x, record.at.x + step.x) || !near(now.at.z, record.at.z + step.z)) byHand.push(said)
    if (results.some((result) => SAID_OF_A_BAR_ALONE.test(result.say ?? ''))) untrue.push(said)
  }
  return { apart, byHand, untrue }
}

describe('a batch that puts every bar of a Sankey one same step away', () => {
  it('tries 168 steps: thirteen along the flow by thirteen across it, but for no step at all', () => {
    expect(STEPS).toHaveLength(168)
  })

  for (const [name, made] of Object.entries(SANKEYS)) {
    it(`carries ${name} whole for every step, the bars in their order`, () => {
      const start = made()
      expect(notCarried(start, Object.keys(start.nodes))).toEqual({ apart: [], byHand: [], untrue: [] })
    })

    it(`carries ${name} whole for every step, the last bar first`, () => {
      const start = made()
      expect(notCarried(start, Object.keys(start.nodes).reverse())).toEqual({ apart: [], byHand: [], untrue: [] })
    })
  }

  for (const step of [{ x: 300, z: 0 }, { x: 0, z: 200 }, { x: -300, z: 0 }]) {
    it(`carries the budget by ${step.x}, ${step.z}: the corner moves, the record says nothing else, each answer says where its bar stands and the last that the Sankey is carried`, () => {
      const start = SANKEYS['the budget of nine']()
      const bars = Object.keys(start.nodes)
      const { doc, results } = everyBarBy(start, bars, step)
      const record = sankeyOf(start, 'sk1')!
      expect(sankeyOf(doc, 'sk1')).toEqual({ ...record, at: on(record.at, step) })
      for (const bar of bars) expect(doc.nodes[bar].position).toEqual(on(start.nodes[bar].position, step))
      const { x, z } = doc.nodes.Rent.position
      expect(results[bars.indexOf('Rent')].say).toBe(`"Rent", a bar of the Sankey sk1, stands at (${x}, ${z}): every bar of that Sankey was put one same step away, so the Sankey is carried there and this batch places no bar of it by hand.`)
      for (const [at, bar] of bars.slice(0, -1).entries()) expect(results[at].say).toContain(`"${bar}", a bar of the Sankey sk1, stands at (${doc.nodes[bar].position.x}, ${doc.nodes[bar].position.z}): every bar`)
      expect(results.at(-1)!.say).toBe(sankeyCarriedSaid('sk1'))
    })
  }

  it('says the same of each bar where every bar can take the step alone', () => {
    const start = SANKEYS['two bars']()
    const { doc, results } = everyBarBy(start, ['Well', 'Tank'], { x: 50, z: 20 })
    expect(sankeyOf(doc, 'sk1')).toEqual({ ...sankeyOf(start, 'sk1'), at: { x: 50, z: 20 } })
    expect(results[0].say).toMatch(/^"Well", a bar of the Sankey sk1, stands at \(.+\): every bar of that Sankey was put one same step away, so the Sankey is carried there and this batch places no bar of it by hand\.$/)
    expect(results[1].say).toBe('Every bar of the Sankey sk1 stands one same step away now: the Sankey is carried there, and no bar is placed by hand.')
  })

  it('keeps the place by hand that a bar had before the batch, and carries the bar with the rest', () => {
    const settled = SANKEYS['the budget of nine']()
    const start = applyOps(settled, [{ op: 'setSankey', sankey: 'sk1', hand: { Rent: { x: 40 } } }]).doc
    expect(start.nodes.Rent.position.x).toBe(settled.nodes.Rent.position.x + 40)
    const bars = Object.keys(start.nodes)
    const step = { x: 100, z: 40 }
    const { doc, results } = everyBarBy(start, bars, step)
    const record = sankeyOf(start, 'sk1')!
    expect(sankeyOf(doc, 'sk1')).toEqual({ ...record, at: on(record.at, step) })
    expect(sankeyOf(doc, 'sk1')!.hand).toEqual({ Rent: { x: 40 } })
    for (const bar of bars) expect(standsAt(doc, bar, on(start.nodes[bar].position, step))).toBe(true)
    expect(results.some((result) => SAID_OF_A_BAR_ALONE.test(result.say ?? ''))).toBe(false)
  })

  it('keeps a height by hand that the same batch gave a bar, and says it', () => {
    const start = SANKEYS['the budget of nine']()
    const bars = Object.keys(start.nodes)
    const step = { x: 300, z: 0 }
    const { doc, results } = applyOps(start, bars.map((bar) => ({ op: 'updateShape', shape: bar, position: on(start.nodes[bar].position, step), ...(bar === 'Food' && { size: { height: 60 } }) })))
    const record = sankeyOf(start, 'sk1')!
    expect(sankeyOf(doc, 'sk1')).toEqual({ ...record, at: on(record.at, step), hand: { Food: { height: 60 } } })
    expect(doc.nodes.Food.size.height).toBe(60)
    const { x, z } = doc.nodes.Food.position
    expect(results[bars.indexOf('Food')].say).toBe(`"Food", a bar of the Sankey sk1, stands at (${x}, ${z}): every bar of that Sankey was put one same step away, so the Sankey is carried there and this batch places no bar of it by hand. "Food", a bar of the Sankey sk1, stands by hand now: 60 tall.`)
  })

  it('leaves the answers of a batch that carries no Sankey as each operation said them', () => {
    const start = SANKEYS['the budget of nine']()
    const { doc, results } = applyOps(start, [{ op: 'updateShape', shape: 'Rent', position: on(start.nodes.Rent.position, { x: 40, z: 0 }) }])
    expect(sankeyOf(doc, 'sk1')!.hand).toEqual({ Rent: { x: 40 } })
    expect(results[0].say).toBe('"Rent", a bar of the Sankey sk1, stands by hand now: 40 along.')
  })
})
