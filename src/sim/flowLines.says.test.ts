import { describe, expect, it } from 'vitest'
import { createEdge, createNode } from '../model/defaults'
import { BUDGET, budget, withSankeyOf, type Link } from '../model/testing/sankeys'
import type { ArchDocument, ID } from '../model/types'
import { FlowEngine } from './engine'
import { DOTS_FOLLOW_SHARES, oneDotIs, roundTakes, sankeySays } from './flowLines'
import { SANKEY_ROUND_SECONDS } from './sankeyPace'
import { docOf } from './testkit'
import { buildTopology } from './topology'

/** What the list above the data flow's bar says of a Sankey that plays: each sentence to the letter, and when. */

/** Every connector with a route of one length. */
const graphOf = (doc: ArchDocument, length = 220) => buildTopology(doc, { get: () => ({ length }) })

const says = (doc: ArchDocument): string | null => sankeySays(doc, graphOf(doc))

/** A new drawing whose one Sankey has these links, counted in a unit where one is given. */
function drawingOf(links: readonly Link[], unit?: string): ArchDocument {
  const doc = withSankeyOf(docOf([]), links)
  if (unit !== undefined) doc.sankeys!.sk1.unit = unit
  return doc
}

/** A shape outside every Sankey; `rate`: it sends by itself. */
function shape(doc: ArchDocument, id: ID, rate?: number): void {
  doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x: 0, z: 0, ...(rate === undefined ? {} : { sim: { rate } }) })
}

/** A connector that carries no amount. */
function plain(doc: ArchDocument, from: ID, to: ID): void {
  doc.edges[`${from}-${to}`] = createEdge({ id: `${from}-${to}`, source: from, target: to })
}

/** 2,000 come in at a first bar and go on: on a drawing that lets 400 dots live, every band 220 long, a dot is 2 (checked by hand: 4,000 x 220 / 120 on the way, 300 dots of room, 20 s). */
const THOUSANDS: readonly Link[] = [
  ['In', 'Mid', 2000],
  ['Mid', 'Out', 1200],
  ['Mid', 'Rest', 800],
]

describe('what the list above the bar says of a Sankey that plays', () => {
  it('says what one dot stands for, with the unit after the number, and how long a round takes', () => {
    expect(says(drawingOf(THOUSANDS, 'TWh'))).toBe('One dot is 2 TWh. A round takes 20 s.')
    expect(says(drawingOf(BUDGET, 'TWh'))).toBe('One dot is 0.1 TWh. A round takes 20 s.')
  })

  it('says the number alone where the Sankey has no unit, and a money sign before the number', () => {
    expect(says(drawingOf(THOUSANDS))).toBe('One dot is 2. A round takes 20 s.')
    expect(says(drawingOf(THOUSANDS, '$'))).toBe('One dot is $2. A round takes 20 s.')
        expect(oneDotIs(20_000)).toBe('One dot is 20k. A round takes 20 s.')
  })

  it('says a dot under a hundredth by its digits, never as nought', () => {
    const shares: Link[] = [
      ['In', 'Out', 0.7],
      ['In', 'Rest', 0.3],
    ]
    expect(says(drawingOf(shares, '%'))).toBe('One dot is 0.0005 %. A round takes 20 s.')
  })

  it('says the amount that the run plays by: a bar sends what leaves it once a round, in dots of that amount', () => {
    for (const [links, dot] of [
      [THOUSANDS, 2],
      [BUDGET, 0.1],
    ] as const) {
      const doc = drawingOf(links)
      const graph = graphOf(doc)
      expect(sankeySays(doc, graph)).toBe(oneDotIs(dot))
      const leaves = new Map<ID, number>()
      for (const [from, , amount] of links) leaves.set(from, (leaves.get(from) ?? 0) + amount)
      for (const [bar, amount] of leaves) expect(graph.nodes.get(bar)!.rate * dot * SANKEY_ROUND_SECONDS).toBeCloseTo(amount, 6)
    }
  })

  it('counts by the amounts where it says so: after ten rounds each band carried its amount in dots of 2, within a twentieth', () => {
    const doc = drawingOf(THOUSANDS)
    const engine = new FlowEngine()
    engine.setTopology(graphOf(doc))
    const rode = new Map<ID, number>()
    const rounds = 10
    for (let step = 0; step < rounds * SANKEY_ROUND_SECONDS * 60; step += 1) {
      const before = new Set(engine.packets.map((packet) => `${packet.id} ${packet.edgeId}`))
      engine.step(1 / 60)
      for (const packet of engine.packets) if (!before.has(`${packet.id} ${packet.edgeId}`)) rode.set(packet.edgeId, (rode.get(packet.edgeId) ?? 0) + 1)
    }
    for (const [from, to, amount] of THOUSANDS) expect(Math.abs(((rode.get(`e-${from}-${to}`) ?? 0) * 2) / rounds / amount - 1)).toBeLessThan(1 / 20)
  })

  it('says that dots follow the shares where a connector from outside feeds a bar', () => {
    const doc = drawingOf(THOUSANDS, 'TWh')
    shape(doc, 'feeder', 5)
    plain(doc, 'feeder', 'In')
    expect(says(doc)).toBe('Dots follow the shares of the picture.')
    const mid = drawingOf(THOUSANDS)
    shape(mid, 'feeder', 5)
    plain(mid, 'feeder', 'Mid')
    expect(says(mid)).toBe(DOTS_FOLLOW_SHARES)
  })

  it('claims no amount of a dot where its bands close a ring', () => {
    const ring: Link[] = [
      ['a', 'b', 5],
      ['b', 'c', 10],
      ['b', 'a', 5],
      ['c', 'd', 5],
      ['c', 'b', 5],
    ]
    expect(says(drawingOf(ring, 'TWh'))).toBe(DOTS_FOLLOW_SHARES)
    expect(
      says(
        drawingOf([
          ['a', 'b', 5],
          ['b', 'a', 5],
        ]),
      ),
    ).toBe(DOTS_FOLLOW_SHARES)
  })

  it('claims no amount of a dot where a plain connector leaves a bar that a band leaves, and still does where it leaves a last bar', () => {
    const middle = drawingOf(THOUSANDS)
    shape(middle, 'aside')
    plain(middle, 'Mid', 'aside')
    expect(says(middle)).toBe(DOTS_FOLLOW_SHARES)
    const last = drawingOf(THOUSANDS)
    shape(last, 'after')
    plain(last, 'Out', 'after')
    expect(says(last)).toBe(oneDotIs(2))
  })

  it('claims no amount of a dot where a bar that a band leaves is an end point by hand', () => {
    const doc = drawingOf(THOUSANDS)
    doc.nodes.Mid.sim = { role: 'sink' }
    expect(says(doc)).toBe(DOTS_FOLLOW_SHARES)
  })

  it('says how long a round takes by the watch of a person: a run at twice the speed takes half the time, and one that stands still says nothing', () => {
    const doc = drawingOf(THOUSANDS, 'TWh')
    for (const [speed, seconds] of [
      [0.25, '80'],
      [0.5, '40'],
      [2, '10'],
      [4, '5'],
      [3, '6.67'],
    ] as const) {
      doc.settings.sim.speed = speed
      expect(says(doc)).toBe(`One dot is 2 TWh. A round takes ${seconds} s.`)
    }
    doc.settings.sim.speed = 0
    expect(says(doc)).toBeNull()
  })

  it('says nothing where every amount is nought, where no Sankey plays and where the data flow stands down', () => {
    expect(says(drawingOf(THOUSANDS.map(([from, to]) => [from, to, 0] as const)))).toBeNull()
    const lines = docOf(
      [
        { id: 'a', kind: 'box', label: 'a', x: 0, z: 0 },
        { id: 'b', kind: 'box', label: 'b', x: 400, z: 0 },
      ],
      [{ id: 'ab', source: 'a', target: 'b' }],
    )
    expect(says(lines)).toBeNull()
    expect(sankeySays(budget(), null)).toBeNull()
  })

  it('says nothing of a Sankey whose bands are switched off, and keeps the amounts of the bands that play', () => {
    const off = drawingOf(THOUSANDS)
    for (const edge of Object.values(off.edges)) edge.flow = { enabled: false }
    expect(says(off)).toBeNull()
    const one = drawingOf(THOUSANDS)
    one.edges['e-Mid-Rest'].flow = { enabled: false }
    // Less is on the way, so a dot stands for less: 3,200 x 220 / 120 on the way, 300 dots of room, 20 s.
    expect(says(one)).toBe(oneDotIs(1))
  })

  it('says the same sentence once for two Sankeys that agree, the round alone where their dots differ, and the shares where one is fed', () => {
    // Two Sankeys share the room of the drawing: each has half, and a dot of each is 5.
    const second = THOUSANDS.map(([from, to, amount]) => [`${from} 2`, `${to} 2`, amount] as const)
    const two = withSankeyOf(drawingOf(THOUSANDS), second, 'sk2')
    expect(says(two)).toBe('One dot is 5. A round takes 20 s.')
    const differ = withSankeyOf(drawingOf(THOUSANDS), [['Two', 'Three', 2000]], 'sk2')
    expect(says(differ)).toBe('A round takes 20 s.')
    two.sankeys!.sk2.unit = 'kg'
    expect(says(two)).toBe(roundTakes(1))
    shape(differ, 'feeder', 5)
    plain(differ, 'feeder', 'Two')
    expect(says(differ)).toBe(DOTS_FOLLOW_SHARES)
  })

  it('never hands on a unit that turns the line or breaks it: such a record is no Sankey, and nothing is said', () => {
    const turned = String.fromCodePoint(0x202e)
    for (const unit of [`${turned}hWT`, `T${String.fromCodePoint(0x0a)}Wh`, 'a unit of thirteen']) {
      expect(says(drawingOf(THOUSANDS, unit))).toBeNull()
    }
  })

  it('never says "lost": a dot that ends at a bar passed into it', () => {
    for (const sentence of [DOTS_FOLLOW_SHARES, roundTakes(1), oneDotIs(2, 'TWh')]) expect(sentence).not.toMatch(/lost/i)
  })
})
