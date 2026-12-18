import { describe, expect, it } from 'vitest'
import { FlowEngine, MAX_HOPS } from './engine'
import { withSankeyOf } from '../model/testing/sankeys'
import { docOf, snapshot } from './testkit'
import { assembleTopology, buildTopology } from './topology'
import type { FlowEdgeSpec, FlowNodeSpec, FlowSettings, FlowTopology } from './topology'

/**
 * The bars of a Sankey in a run: a bar that takes in more than it sends on keeps the difference, a bar that
 * sends on more than it takes in makes it, a band of nought carries nothing and a ring turns on.
 * Every graph here is said as the run's graph says a Sankey: a band weighs its amount, a bar holds a dot for
 * no time, shares by weight and has the rate of all that leaves it (two dots a second for each unit).
 */

const DT = 0.1
/** Dots a second that stand for one unit of an amount. */
const PACE = 2

type Link = readonly [from: string, to: string, amount: number]

/** A connector half a second long: a band of that amount, or with `plain` a connector like every other. */
function way([from, to, amount]: Link, plain = false): FlowEdgeSpec {
  return { id: `${from}${to}`, from, to, length: 60, speed: 120, ...(plain ? {} : { weight: amount, band: true }) }
}

/** The shapes of the links, each as a bar plays: what leaves it by its bands sets its rate. */
function graphOf(bands: readonly Link[], plain: readonly Link[] = [], shapes: Record<string, Partial<FlowNodeSpec>> = {}, settings: Partial<FlowSettings> = {}): FlowTopology {
  const leaves = new Map<string, number>()
  for (const [from, to, amount] of bands) {
    leaves.set(from, (leaves.get(from) ?? 0) + amount)
    if (!leaves.has(to)) leaves.set(to, 0)
  }
  const ids = new Set([...leaves.keys(), ...plain.flatMap(([from, to]) => [from, to]), ...Object.keys(shapes)])
  // A shape that is no bar sends nothing unless the row says so.
  const nodes = [...ids].sort().map((id): FlowNodeSpec => ({ id, ...(leaves.has(id) ? { rate: PACE * leaves.get(id)!, delay: 0, routing: 'random' } : { rate: 0 }), ...shapes[id] }))
  return assembleTopology(nodes, [...bands.map((link) => way(link)), ...plain.map((link) => way(link, true))], { maxPackets: 2000, seed: 7, ...settings })
}

function engineFor(topology: FlowTopology): FlowEngine {
  const engine = new FlowEngine()
  engine.setTopology(topology)
  return engine
}

/**
 * Runs the engine and counts the rides on each connector. A ride takes five steps, so every ride is seen: it
 * is a new one where a dot is on another connector than at the step before, or behind where it was.
 */
function rides(engine: FlowEngine, seconds: number): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const id of engine.topology.edges.keys()) counts[id] = 0
  const last = new Map<number, { edgeId: string; t: number }>()
  for (let step = 0; step < Math.round(seconds / DT); step++) {
    engine.step(DT)
    for (const { id, edgeId, t } of engine.packets) {
      const before = last.get(id)
      if (!before || before.edgeId !== edgeId || t < before.t) counts[edgeId]++
      last.set(id, { edgeId, t })
    }
  }
  return counts
}

/** Each count as a share of all of them. */
function shares(counts: Record<string, number>): Record<string, number> {
  const all = Object.values(counts).reduce((sum, count) => sum + count, 0)
  return Object.fromEntries(Object.entries(counts).map(([id, count]) => [id, count / all]))
}

/** The plan's ring: b sends on 15 and takes in 10, d takes the 5 that leave the ring; a and c are in balance. */
const RING: readonly Link[] = [['a', 'b', 5], ['b', 'c', 10], ['b', 'a', 5], ['c', 'd', 5], ['c', 'b', 5]]

describe('a bar is held to its amounts', () => {
  it('carries dots on every band of a ring by the amount of the band, within a twentieth', () => {
    const counts = rides(engineFor(graphOf(RING)), 600)
    const share = shares(counts)
    expect(counts.cd).toBeGreaterThan(4000)
    for (const [from, to, amount] of RING) {
      expect(share[`${from}${to}`] / (amount / 30), `${from} to ${to}`).toBeGreaterThan(0.95)
      expect(share[`${from}${to}`] / (amount / 30), `${from} to ${to}`).toBeLessThan(1.05)
    }
  })

  it('ends six dots of ten at a bar that takes in 10 and sends on 4, and counts them as delivered', () => {
    const engine = engineFor(graphOf([['a', 'b', 10], ['b', 'c', 4]]))
    const counts = rides(engine, 300)
    expect(counts.ab).toBeGreaterThan(5000)
    expect(counts.bc / counts.ab).toBeGreaterThan(0.38)
    expect(counts.bc / counts.ab).toBeLessThan(0.42)
    expect(engine.stats.dropped).toBe(0)
    expect(engine.stats.delivered).toBeGreaterThan(counts.ab - 50)
  })

  it('sends the difference from a bar that takes in 4 and sends on 10', () => {
    const counts = rides(engineFor(graphOf([['a', 'b', 4], ['b', 'c', 10]])), 300)
    expect(counts.ab).toBeGreaterThan(2000)
    expect(counts.bc / counts.ab).toBeGreaterThan(2.4)
    expect(counts.bc / counts.ab).toBeLessThan(2.6)
  })

  it('holds a dot that a plain connector brings to the same chance', () => {
    const counts = rides(engineFor(graphOf([['a', 'b', 10], ['b', 'c', 5]], [['x', 'b', 0]], { a: { rate: 0 }, x: { rate: 20 } })), 300)
    expect(counts.xb).toBeGreaterThan(5000)
    expect(counts.ab).toBe(0)
    expect(counts.bc / counts.xb).toBeGreaterThan(0.47)
    expect(counts.bc / counts.xb).toBeLessThan(0.53)
  })
})

describe('a drawing with a Sankey', () => {
  it('plays the ring by its amounts through the graph that the drawing gives, within a twentieth', () => {
    const graph = buildTopology(withSankeyOf(docOf([]), RING), { get: () => ({ length: 60 }) })
    expect([...graph.edges.values()].every((edge) => edge.band)).toBe(true)
    const counts = rides(engineFor(graph), 300)
    const share = shares(counts)
    expect(counts['e-c-d']).toBeGreaterThan(1000)
    for (const [from, to, amount] of RING) {
      expect(share[`e-${from}-${to}`] / (amount / 30), `${from} to ${to}`).toBeGreaterThan(0.95)
      expect(share[`e-${from}-${to}`] / (amount / 30), `${from} to ${to}`).toBeLessThan(1.05)
    }
  })
})

describe('the two ends of a Sankey play as every shape does', () => {
  it('passes every dot on from its last bar down a plain connector', () => {
    const engine = engineFor(graphOf([['a', 'b', 10]], [['b', 'p', 0]], { a: { rate: 0 } }))
    expect(engine.inject('a', 20)).toBe(20)
    expect(rides(engine, 10)).toEqual({ ab: 20, bp: 20 })
    expect(engine.stats.delivered).toBe(20)
  })

  it('sends nothing by itself from a first bar that a plain connector feeds, and passes on what that brings', () => {
    const fed = graphOf([['a', 'b', 10]], [['x', 'a', 0]])
    expect(fed.nodes.get('a')!.rate).toBe(20)
    expect(rides(engineFor(fed), 5)).toEqual({ ab: 0, xa: 0 })
    const engine = engineFor(fed)
    engine.inject('x', 3)
    expect(rides(engine, 5)).toEqual({ ab: 3, xa: 3 })
  })
})

describe('a band of nought', () => {
  it('carries no dot where it is the only way out: the bar sends nothing, by itself or when asked', () => {
    const engine = engineFor(graphOf([['a', 'b', 0]], [], { a: { rate: 10 } }))
    expect(rides(engine, 5)).toEqual({ ab: 0 })
    expect(engine.inject('a', 4)).toBe(0)
    expect(rides(engine, 5)).toEqual({ ab: 0 })
    expect(engine.stats).toMatchObject({ emitted: 0, refused: 0, inFlight: 0 })
  })

  it('ends a dot at a bar whose every way out weighs nought', () => {
    const engine = engineFor(graphOf([['a', 'b', 0], ['a', 'c', 0]], [['x', 'a', 0]], { x: { rate: 10 } }))
    const counts = rides(engine, 20)
    expect(counts.xa).toBeGreaterThan(150)
    expect([counts.ab, counts.ac]).toEqual([0, 0])
    expect(engine.stats.delivered).toBeGreaterThan(counts.xa - 10)
    expect(engine.stats.dropped).toBe(0)
  })

  it.each(['random', 'roundRobin', 'all'] as const)('carries no dot beside a band that carries, where the bar shares by %s', (routing) => {
    const counts = rides(engineFor(graphOf([['a', 'b', 3], ['a', 'c', 0], ['a', 'd', 0]], [], { a: { routing } })), 20)
    expect(counts.ab).toBeGreaterThan(100)
    expect([counts.ac, counts.ad]).toEqual([0, 0])
  })

  it('leaves a plain connector beside it as the way out', () => {
    const engine = engineFor(graphOf([['a', 'b', 0]], [['a', 'p', 0]], { a: { rate: 0 } }))
    expect(engine.inject('a', 5)).toBe(5)
    expect(rides(engine, 5)).toEqual({ ab: 0, ap: 5 })
  })
})

describe('a ring of a Sankey', () => {
  /** a and b hand each other 5: nothing is kept and nothing made. */
  const turning = (shapes: Record<string, Partial<FlowNodeSpec>> = {}) => graphOf([['a', 'b', 5], ['b', 'a', 5]], [], shapes)

  it('lets a dot that comes back to the bar that sent it go on, until the hop limit takes it out', () => {
    const engine = engineFor(turning({ a: { rate: 0 } }))
    expect(engine.inject('a')).toBe(1)
    const counts = rides(engine, MAX_HOPS)
    expect(counts.ab + counts.ba).toBe(MAX_HOPS)
    expect(engine.stats).toMatchObject({ delivered: 0, dropped: 1, looped: 1, inFlight: 0 })
  })

  it('still turns where every bar is in balance: the bar that starts it sends as it did', () => {
    const graph = turning()
    expect(graph.sources).toEqual(['a'])
    const counts = rides(engineFor(graph), 60)
    expect(counts.ab).toBeGreaterThan(500)
    expect(counts.ba / counts.ab).toBeGreaterThan(0.9)
  })

  it('sends nothing from the bar that would start it where a bar of the ring makes the dots', () => {
    const graph = graphOf(RING)
    expect(graph.sources).toEqual(['a'])
    const engine = engineFor(graph)
    engine.step(0.05)
    expect(new Set(engine.packets.map((packet) => packet.edgeId[0]))).toEqual(new Set(['b']))
  })
})

describe('a run with bars is seeded as every run', () => {
  const played = (seed: number, seconds = 30) => {
    const engine = engineFor(graphOf(RING, [], {}, { seed }))
    for (let step = 0; step < Math.round(seconds / DT); step++) engine.step(DT)
    return snapshot(engine.packets)
  }

  it('plays the same dots from the same seed, and others from another', () => {
    expect(played(3).length).toBeGreaterThan(10)
    expect(played(3)).toEqual(played(3))
    expect(played(4)).not.toEqual(played(3))
  })

  it('goes on as it would have after it was set aside and put back', () => {
    const engine = engineFor(graphOf(RING, [], {}, { seed: 3 }))
    for (let step = 0; step < 150; step++) engine.step(DT)
    const aside = engine.snapshot()
    for (let step = 0; step < 150; step++) engine.step(DT)
    expect(snapshot(engine.packets)).toEqual(played(3))
    engine.restore(aside)
    for (let step = 0; step < 150; step++) engine.step(DT)
    expect(snapshot(engine.packets)).toEqual(played(3))
  })
})

describe('a drawing with no band plays as it did', () => {
  /** The links as plain connectors, each with its amount as an ordinary weight. */
  const plainly = (links: readonly Link[], shapes: Record<string, Partial<FlowNodeSpec>> = {}) => {
    const graph = graphOf(links, [], shapes)
    return assembleTopology(
      [...graph.nodes.values()].map(({ id, rate, delay, routing }) => ({ id, rate, delay, routing })),
      links.map((link) => ({ ...way(link), band: false })),
      { maxPackets: 2000, seed: 7 },
    )
  }

  it('ends a dot that comes back to the shape that sent it: one lap is a round trip', () => {
    const engine = engineFor(plainly([['a', 'b', 5], ['b', 'a', 5]], { a: { rate: 0 } }))
    engine.inject('a')
    expect(rides(engine, 5)).toEqual({ ab: 1, ba: 1 })
    expect(engine.stats).toMatchObject({ delivered: 1, dropped: 0 })
  })

  it('keeps nothing at a shape that takes in more weight than it sends on', () => {
    const engine = engineFor(plainly([['a', 'b', 10], ['b', 'c', 4]]))
    const counts = rides(engine, 20)
    expect(counts.ab).toBeGreaterThan(300)
    expect(counts.ab - counts.bc).toBeLessThan(25)
  })

  it('takes one of its ways out evenly where every one weighs nought', () => {
    const counts = rides(engineFor(plainly([['a', 'b', 0], ['a', 'c', 0]], { a: { rate: 20 } })), 20)
    expect(counts.ab + counts.ac).toBeGreaterThan(300)
    expect(counts.ab / counts.ac).toBeGreaterThan(0.8)
    expect(counts.ab / counts.ac).toBeLessThan(1.25)
  })

  it('draws the same numbers of the seed whether the graph says of each connector that it is no band or says nothing', () => {
    const unsaid = assembleTopology([{ id: 'a', rate: 20 }, { id: 'b' }, { id: 'c' }], [way(['a', 'b', 1], true), way(['a', 'c', 1], true)], { seed: 7 })
    const said = assembleTopology([{ id: 'a', rate: 20 }, { id: 'b' }, { id: 'c' }], [{ ...way(['a', 'b', 1], true), band: false }, { ...way(['a', 'c', 1], true), band: false }], { seed: 7 })
    const [one, other] = [engineFor(unsaid), engineFor(said)]
    for (let step = 0; step < 100; step++) for (const engine of [one, other]) engine.step(DT)
    expect(snapshot(one.packets)).toEqual(snapshot(other.packets))
  })
})
