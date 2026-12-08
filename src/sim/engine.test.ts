import { describe, expect, it } from 'vitest'
import { FlowEngine, MAX_HOPS, PULSE_SECONDS } from './engine'
import { snapshot } from './testkit'
import { assembleTopology } from './topology'
import type { FlowEdgeSpec, FlowNodeSpec, FlowSettings, FlowTopology } from './topology'

const FRAME = 1 / 60

function engineFor(topology: FlowTopology): FlowEngine {
  const engine = new FlowEngine()
  engine.setTopology(topology)
  return engine
}

/** Steps `seconds` of real time in equal slices of about `dt`. */
function run(engine: FlowEngine, seconds: number, dt = FRAME): void {
  const steps = Math.round(seconds / dt)
  for (let i = 0; i < steps; i++) engine.step(seconds / steps)
}

function runLive(engine: FlowEngine, seconds: number, dt = FRAME): void {
  const steps = Math.round(seconds / dt)
  for (let i = 0; i < steps; i++) engine.stepLive(seconds / steps)
}

/** a → b, one connector 240 long at 240 units a second: exactly one second of travel. */
function line(node: Partial<FlowNodeSpec> = {}, edge: Partial<FlowEdgeSpec> = {}, settings: Partial<FlowSettings> = {}) {
  return assembleTopology(
    [{ id: 'a', ...node }, { id: 'b' }],
    [{ id: 'ab', from: 'a', to: 'b', length: 240, speed: 240, ...edge }],
    settings,
  )
}

/** a → b → c, a second per connector; `b` is configurable, `a` never emits on its own. */
function relay(b: Partial<FlowNodeSpec> = {}, settings: Partial<FlowSettings> = {}) {
  return assembleTopology(
    [{ id: 'a', rate: 0 }, { id: 'b', ...b }, { id: 'c' }],
    [
      { id: 'ab', from: 'a', to: 'b', length: 240, speed: 240 },
      { id: 'bc', from: 'b', to: 'c', length: 240, speed: 240 },
    ],
    settings,
  )
}

/** A silent source `a` feeding `hub`, which routes onto two connectors to `x` and `y`. */
function fork(hub: Partial<FlowNodeSpec>, weights: [number, number] = [1, 1], settings: Partial<FlowSettings> = {}) {
  return assembleTopology(
    [{ id: 'a', rate: 0 }, { id: 'hub', delay: 0, ...hub }, { id: 'x' }, { id: 'y' }],
    [
      { id: 'in', from: 'a', to: 'hub', length: 24, speed: 240 },
      { id: 'toX', from: 'hub', to: 'x', length: 24, speed: 240, weight: weights[0] },
      { id: 'toY', from: 'hub', to: 'y', length: 24, speed: 240, weight: weights[1] },
    ],
    settings,
  )
}

describe('sources', () => {
  it('emit at their rate', () => {
    const engine = engineFor(line({ rate: 2 }))
    run(engine, 200, 1 / 30)
    expect(engine.stats.emitted).toBeGreaterThan(385)
    expect(engine.stats.emitted).toBeLessThan(415)
  })

  it('send the first packet promptly and space the rest irregularly around the period', () => {
    const engine = engineFor(line({ rate: 2 }, { length: 1e6 }))
    const births: number[] = []
    let seen = 0
    for (let i = 0; i < 6000; i++) {
      engine.step(0.005)
      if (engine.stats.emitted > seen) {
        seen = engine.stats.emitted
        births.push(engine.stats.time)
      }
    }
    expect(births[0]).toBeLessThanOrEqual(0.25 * 0.5 + 0.005)
    const gaps = births.slice(1).map((t, i) => t - births[i])
    expect(gaps.length).toBeGreaterThan(50)
    for (const gap of gaps) {
      expect(gap).toBeGreaterThan(0.5 * 0.75 - 0.011)
      expect(gap).toBeLessThan(0.5 * 1.25 + 0.011)
    }
    const spread = Math.max(...gaps) - Math.min(...gaps)
    expect(spread).toBeGreaterThan(0.1)
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length
    expect(mean).toBeCloseTo(0.5, 1)
  })

  it('stay silent with a rate of zero', () => {
    const engine = engineFor(line({ rate: 0 }))
    run(engine, 30, 0.1)
    expect(engine.stats.emitted).toBe(0)
    expect(engine.packets).toHaveLength(0)
  })

  it('emit on the connector their routing picks', () => {
    const all = engineFor(
      assembleTopology(
        [{ id: 's', rate: 1, routing: 'all' }, { id: 'x' }, { id: 'y' }],
        [
          { id: 'sx', from: 's', to: 'x', length: 1e6 },
          { id: 'sy', from: 's', to: 'y', length: 1e6 },
        ],
      ),
    )
    run(all, 20, 0.05)
    const onX = all.packets.filter((p) => p.edgeId === 'sx').length
    const onY = all.packets.filter((p) => p.edgeId === 'sy').length
    expect(onX).toBeGreaterThan(15)
    expect(onX).toBe(onY)
    expect(all.stats.emitted).toBe(onX + onY)

    const turns = engineFor(
      assembleTopology(
        [{ id: 's', rate: 1, routing: 'roundRobin' }, { id: 'x' }, { id: 'y' }],
        [
          { id: 'sx', from: 's', to: 'x', length: 1e6 },
          { id: 'sy', from: 's', to: 'y', length: 1e6 },
        ],
      ),
    )
    run(turns, 20, 0.05)
    expect(turns.packets.map((p) => p.edgeId).slice(0, 6)).toEqual(['sx', 'sy', 'sx', 'sy', 'sx', 'sy'])
  })
})

describe('travel', () => {
  it('takes length / speed seconds', () => {
    const engine = engineFor(line({ rate: 0 }))
    engine.inject('a')
    run(engine, 0.5)
    expect(engine.packets).toHaveLength(1)
    expect(engine.packets[0].t).toBeCloseTo(0.5, 9)
    run(engine, 0.49)
    expect(engine.packets).toHaveLength(1)
    expect(engine.packets[0].t).toBeCloseTo(0.99, 9)
    expect(engine.stats.delivered).toBe(0)
    run(engine, 0.02)
    expect(engine.packets).toHaveLength(0)
    expect(engine.stats.delivered).toBe(1)
  })

  it('scales with the connector speed and with the global multiplier', () => {
    const slow = engineFor(line({ rate: 0 }, { speed: 60 }))
    slow.inject('a')
    run(slow, 2)
    expect(slow.packets[0].t).toBeCloseTo(0.5, 9)

    const fast = engineFor(line({ rate: 0 }, {}, { speed: 4 }))
    fast.inject('a')
    run(fast, 0.125)
    expect(fast.packets[0].t).toBeCloseTo(0.5, 9)
    expect(fast.stats.time).toBeCloseTo(0.5, 9)
    run(fast, 0.13)
    expect(fast.stats.delivered).toBe(1)
  })

  it('stands still when the global multiplier is zero', () => {
    const engine = engineFor(line({ rate: 5 }, {}, { speed: 0 }))
    engine.inject('a')
    run(engine, 3)
    expect(engine.packets).toHaveLength(1)
    expect(engine.packets[0].t).toBe(0)
    expect(engine.stats.time).toBe(0)
    expect(engine.stats.emitted).toBe(1)
  })

  it('carries a packet through several short connectors inside one step', () => {
    const engine = engineFor(
      assembleTopology(
        [{ id: 'a', rate: 0 }, { id: 'b', delay: 0 }, { id: 'c', delay: 0 }, { id: 'd' }],
        [
          { id: 'ab', from: 'a', to: 'b', length: 2.4, speed: 240 },
          { id: 'bc', from: 'b', to: 'c', length: 2.4, speed: 240 },
          { id: 'cd', from: 'c', to: 'd', length: 240, speed: 240 },
        ],
      ),
    )
    engine.inject('a')
    engine.step(0.1)
    // 0.02 s for the two short hops, then 0.08 s along the last connector.
    expect(engine.packets).toHaveLength(1)
    expect(engine.packets[0].edgeId).toBe('cd')
    expect(engine.packets[0].t).toBeCloseTo(0.08, 9)
  })

  it('ignores steps that are not a positive amount of time', () => {
    const engine = engineFor(line({ rate: 0 }))
    engine.inject('a')
    for (const dt of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) engine.step(dt)
    expect(engine.packets[0].t).toBe(0)
    expect(engine.stats.time).toBe(0)
  })
})

describe('dwelling in a shape', () => {
  it('holds a packet for the delay, out of sight, then sends it on', () => {
    const engine = engineFor(relay({ delay: 0.5 }))
    engine.inject('a')
    run(engine, 1.25)
    // Arrived at b after 1 s and has been dwelling for 0.25 s.
    expect(engine.packets).toHaveLength(0)
    expect(engine.inFlight).toBe(1)
    expect(engine.stats.inFlight).toBe(1)
    run(engine, 0.5)
    // Left b at 1.5 s and is now 0.25 s along the second connector.
    expect(engine.packets).toHaveLength(1)
    expect(engine.packets[0].edgeId).toBe('bc')
    expect(engine.packets[0].t).toBeCloseTo(0.25, 9)
    run(engine, 0.76)
    expect(engine.stats.delivered).toBe(1)
    expect(engine.inFlight).toBe(0)
  })

  it('says which shapes hold packets, and how many: the ones alive that are on no connector', () => {
    const engine = engineFor(relay({ delay: 0.5 }))
    engine.inject('a')
    run(engine, 0.2)
    engine.inject('a')
    // Nothing has arrived anywhere yet.
    expect(engine.dwelling().size).toBe(0)
    run(engine, 1.05)
    // The first reached b at 1 s and the second at 1.2 s; each stays half a second.
    expect(engine.packets).toHaveLength(0)
    expect([...engine.dwelling()]).toEqual([['b', 2]])
    run(engine, 0.3)
    // The first left at 1.5 s; the second is still in b.
    expect(engine.packets).toHaveLength(1)
    expect([...engine.dwelling()]).toEqual([['b', 1]])
    expect(engine.inFlight).toBe(2)
    run(engine, 0.2)
    expect(engine.packets).toHaveLength(2)
    expect(engine.dwelling().size).toBe(0)
  })

  it('writes them into the map it is given, emptied first, and has none left after a reset', () => {
    const engine = engineFor(relay({ delay: 0.5 }))
    engine.inject('a')
    run(engine, 1.25)
    const out = new Map([['left over', 9]])
    expect(engine.dwelling(out)).toBe(out)
    expect([...out]).toEqual([['b', 1]])
    engine.reset()
    expect(engine.dwelling(out).size).toBe(0)
  })

  it('does not count the rest of a train that is waiting to leave: those are not alive yet', () => {
    const engine = engineFor(relay({ delay: 0.5 }))
    expect(engine.inject('a', 3)).toBe(3)
    expect(engine.inFlight).toBe(1)
    expect(engine.dwelling().size).toBe(0)
  })

  it('keeps the packet id across the shape', () => {
    const engine = engineFor(relay({ delay: 0.2 }))
    engine.inject('a')
    const id = engine.packets[0].id
    run(engine, 1.5)
    expect(engine.packets[0].id).toBe(id)
  })

  it('passes it straight on when the delay is zero', () => {
    const engine = engineFor(relay({ delay: 0 }))
    engine.inject('a')
    run(engine, 1.5)
    expect(engine.packets[0].edgeId).toBe('bc')
    expect(engine.packets[0].t).toBeCloseTo(0.5, 9)
  })

  it('keeps exact timing whatever the step size', () => {
    const fine = engineFor(relay({ delay: 0.37 }))
    const coarse = engineFor(relay({ delay: 0.37 }))
    fine.inject('a')
    coarse.inject('a')
    run(fine, 1.9, 1 / 240)
    run(coarse, 1.9, 0.1)
    expect(coarse.packets).toHaveLength(1)
    expect(coarse.packets[0].edgeId).toBe('bc')
    expect(coarse.packets[0].t).toBeCloseTo(0.53, 9)
    expect(fine.packets[0].t).toBeCloseTo(coarse.packets[0].t, 9)
  })
})

describe('routing', () => {
  it('random: picks by weight', () => {
    const engine = engineFor(fork({ routing: 'random' }, [3, 1], { maxPackets: 100000, seed: 11 }))
    for (let i = 0; i < 40; i++) {
      engine.inject('a', 100)
      run(engine, 10, 0.05)
    }
    const { perNode, delivered } = engine.stats
    expect(delivered).toBe(4000)
    expect(perNode.x + perNode.y).toBe(4000)
    expect(perNode.x / 4000).toBeGreaterThan(0.72)
    expect(perNode.x / 4000).toBeLessThan(0.78)
  })

  it('random: a weight of zero is never picked, all zero means an even split', () => {
    const never = engineFor(fork({ routing: 'random' }, [0, 2], { maxPackets: 100000 }))
    never.inject('a', 200)
    run(never, 20, 0.05)
    expect(never.stats.perNode.x).toBeUndefined()
    expect(never.stats.perNode.y).toBe(200)

    const even = engineFor(fork({ routing: 'random' }, [0, 0], { maxPackets: 100000, seed: 4 }))
    for (let i = 0; i < 10; i++) {
      even.inject('a', 200)
      run(even, 20, 0.05)
    }
    expect(even.stats.perNode.x / 2000).toBeGreaterThan(0.45)
    expect(even.stats.perNode.x / 2000).toBeLessThan(0.55)
  })

  it('all: sends a copy along every connector', () => {
    const engine = engineFor(fork({ routing: 'all' }))
    engine.inject('a', 10)
    run(engine, 5, 0.05)
    const { perNode, delivered, emitted } = engine.stats
    expect(emitted).toBe(10)
    expect(perNode.x).toBe(10)
    expect(perNode.y).toBe(10)
    expect(delivered).toBe(20)
  })

  it('all: the copies are separate packets', () => {
    const engine = engineFor(fork({ routing: 'all' }))
    engine.inject('a')
    run(engine, 0.15, 0.01)
    expect(engine.packets.map((p) => p.edgeId)).toEqual(['toX', 'toY'])
    expect(new Set(engine.packets.map((p) => p.id)).size).toBe(2)
    expect(engine.inFlight).toBe(2)
  })

  it('roundRobin: takes turns', () => {
    const engine = engineFor(fork({ routing: 'roundRobin' }))
    engine.inject('a', 9)
    run(engine, 5, 0.05)
    expect(engine.stats.perNode.x).toBe(5)
    expect(engine.stats.perNode.y).toBe(4)

    const order = engineFor(fork({ routing: 'roundRobin' }, [1, 1], { seed: 99 }))
    const seen: string[] = []
    for (let i = 0; i < 6; i++) {
      order.inject('a')
      run(order, 0.15, 0.01)
      seen.push(order.packets[0].edgeId)
      run(order, 1, 0.05)
    }
    expect(seen).toEqual(['toX', 'toY', 'toX', 'toY', 'toX', 'toY'])
  })
})

describe('where packets end', () => {
  it('a sink consumes them, and the shapes count what they handled', () => {
    const engine = engineFor(relay({ delay: 0 }))
    engine.inject('a', 3)
    run(engine, 4)
    const stats = engine.stats
    expect(stats.emitted).toBe(3)
    expect(stats.delivered).toBe(3)
    expect(stats.inFlight).toBe(0)
    expect(stats.dropped).toBe(0)
    expect(stats.perNode).toEqual({ a: 3, b: 3, c: 3 })
    expect(engine.handledBy('b')).toBe(3)
    expect(engine.handledBy('nobody')).toBe(0)
  })

  it('a shape marked as a sink consumes even though it has a way out', () => {
    const engine = engineFor(relay({ role: 'sink' }))
    engine.inject('a', 2)
    run(engine, 4)
    expect(engine.stats.delivered).toBe(2)
    expect(engine.stats.perNode.c).toBeUndefined()
  })

  it('a shape with no way out consumes whatever its role', () => {
    const engine = engineFor(
      assembleTopology(
        [{ id: 'a', rate: 0 }, { id: 'b', role: 'process' }],
        [{ id: 'ab', from: 'a', to: 'b', length: 240, speed: 240 }],
      ),
    )
    engine.inject('a')
    run(engine, 1.1)
    expect(engine.stats.delivered).toBe(1)
    expect(engine.inFlight).toBe(0)
  })
})

describe('loops', () => {
  const ring = (settings: Partial<FlowSettings> = {}) =>
    assembleTopology(
      [
        { id: 'a', role: 'process', delay: 0 },
        { id: 'b', role: 'process', delay: 0 },
      ],
      [
        { id: 'ab', from: 'a', to: 'b', length: 24, speed: 240 },
        { id: 'ba', from: 'b', to: 'a', length: 24, speed: 240 },
      ],
      settings,
    )

  /** The same ring with a feeder in front of it: what `s` sends can only go round, and never comes back to `s`. */
  const fedRing = (settings = {}) =>
    assembleTopology(
      [
        { id: 's', role: 'source', rate: 0 },
        { id: 'a', role: 'process', delay: 0 },
        { id: 'b', role: 'process', delay: 0 },
      ],
      [
        { id: 'sa', from: 's', to: 'a', length: 24, speed: 240 },
        { id: 'ab', from: 'a', to: 'b', length: 24, speed: 240 },
        { id: 'ba', from: 'b', to: 'a', length: 24, speed: 240 },
      ],
      settings,
    )

  it('deliver a round trip where it started: a reply reaching the shape that asked', () => {
    const engine = engineFor(ring())
    engine.inject('a')
    // Out along one connector and back along the other: 0.2 s.
    run(engine, 0.15, 0.01)
    expect(engine.inFlight).toBe(1)
    expect(engine.stats.delivered).toBe(0)
    run(engine, 0.1, 0.01)
    expect(engine.inFlight).toBe(0)
    expect(engine.stats).toMatchObject({ emitted: 1, delivered: 1, dropped: 0, looped: 0 })
    // One send from a, one arrival at b, one arrival back at a: nothing was passed on a second time.
    expect(engine.stats.perNode).toEqual({ a: 2, b: 1 })
    run(engine, 5, 0.05)
    expect(engine.stats.delivered).toBe(1)
  })

  it('deliver every lap of a loop at its starter while it plays', () => {
    const engine = engineFor(
      assembleTopology(
        [{ id: 'a', role: 'source', rate: 2, delay: 0 }, { id: 'b', delay: 0 }, { id: 'c', delay: 0 }],
        [
          { id: 'ab', from: 'a', to: 'b', length: 24, speed: 240 },
          { id: 'bc', from: 'b', to: 'c', length: 24, speed: 240 },
          { id: 'ca', from: 'c', to: 'a', length: 24, speed: 240 },
        ],
      ),
    )
    run(engine, 30, 0.05)
    expect(engine.stats.emitted).toBeGreaterThan(50)
    expect(engine.stats.delivered).toBeGreaterThanOrEqual(engine.stats.emitted - 2)
    expect(engine.stats.dropped).toBe(0)
    // Nothing piles up: each packet is on the loop for 0.3 s.
    expect(engine.inFlight).toBeLessThanOrEqual(2)
  })

  it('deliver a round trip in a pair that is fed from outside: the reply reaching the shape that passed the request on', () => {
    // user → API ⇄ database: the packet never comes back to the shape that sent it.
    const engine = engineFor(fedRing())
    engine.inject('s')
    // In to a, out to b: 0.2 s. The reply is still on its way.
    run(engine, 0.25, 0.01)
    expect(engine.inFlight).toBe(1)
    expect(engine.stats.delivered).toBe(0)
    run(engine, 0.1, 0.01)
    expect(engine.inFlight).toBe(0)
    expect(engine.stats).toMatchObject({ emitted: 1, delivered: 1, dropped: 0, looped: 0 })
    // One send from s, the request and the reply at a, the request at b: nothing went round a second time.
    expect(engine.stats.perNode).toEqual({ s: 1, a: 2, b: 1 })
    run(engine, 5, 0.05)
    expect(engine.stats).toMatchObject({ delivered: 1, dropped: 0 })
  })

  it('deliver one lap of a ring that is fed from outside, where the packet came into it', () => {
    const engine = engineFor(
      assembleTopology(
        [{ id: 's', rate: 2 }, { id: 'a', delay: 0 }, { id: 'b', delay: 0 }, { id: 'c', delay: 0 }],
        [
          { id: 'sa', from: 's', to: 'a', length: 24, speed: 240 },
          { id: 'ab', from: 'a', to: 'b', length: 24, speed: 240 },
          { id: 'bc', from: 'b', to: 'c', length: 24, speed: 240 },
          { id: 'ca', from: 'c', to: 'a', length: 24, speed: 240 },
        ],
      ),
    )
    run(engine, 30, 0.05)
    const { emitted, delivered, dropped, perNode } = engine.stats
    expect(emitted).toBeGreaterThan(50)
    expect(delivered).toBeGreaterThanOrEqual(emitted - 2)
    expect(dropped).toBe(0)
    // Each packet is on its way for 0.4 s, and passes a twice and b and c once.
    expect(engine.inFlight).toBeLessThanOrEqual(2)
    expect(perNode.a).toBeGreaterThanOrEqual(2 * delivered)
    expect(perNode.b).toBeLessThanOrEqual(emitted)
    expect(perNode.c).toBeLessThanOrEqual(emitted)
  })

  it('bring every reply home through a chain of pairs, wherever the routing takes the request', () => {
    // client ⇄ api ⇄ db: the api answers a request itself, or asks the db first and answers then.
    const engine = engineFor(
      assembleTopology(
        [{ id: 'client', rate: 5 }, { id: 'api', delay: 0 }, { id: 'db', delay: 0 }],
        [
          { id: 'ask', from: 'client', to: 'api', length: 24, speed: 240 },
          { id: 'answer', from: 'api', to: 'client', length: 24, speed: 240 },
          { id: 'query', from: 'api', to: 'db', length: 24, speed: 240 },
          { id: 'rows', from: 'db', to: 'api', length: 24, speed: 240 },
        ],
      ),
    )
    run(engine, 120, 0.05)
    const { emitted, delivered, dropped, looped, perNode } = engine.stats
    expect(emitted).toBeGreaterThan(500)
    expect(delivered).toBeGreaterThanOrEqual(emitted - 3)
    expect({ dropped, looped }).toEqual({ dropped: 0, looped: 0 })
    // Every round trip ends where it began: the client counts what it sent and every reply.
    expect(perNode.client).toBe(emitted + delivered)
    // No packet shuttles between the api and the db: the db sees each one at most once, about half of them.
    expect(perNode.db).toBeLessThan(emitted)
    expect(perNode.db).toBeGreaterThan(emitted / 4)
    // The api sees each request, and once more the ones it passed on to the db.
    expect(perNode.api).toBeLessThanOrEqual(emitted + perNode.db)
    expect(perNode.api).toBeGreaterThanOrEqual(emitted + perNode.db - 3)
  })

  it('send a reply back the way the request came, however deep it went', () => {
    // client ⇄ api ⇄ service ⇄ db, each shape passing its first packet on to the next one down.
    const hop = (id: string, from: string, to: string) => ({ id, from, to, length: 24, speed: 240 })
    const engine = engineFor(
      assembleTopology(
        [
          { id: 'client', role: 'source', rate: 0 },
          { id: 'api', delay: 0, routing: 'roundRobin' },
          { id: 'service', delay: 0, routing: 'roundRobin' },
          { id: 'db', delay: 0 },
        ],
        [
          hop('ask', 'client', 'api'),
          hop('call', 'api', 'service'),
          hop('answer', 'api', 'client'),
          hop('query', 'service', 'db'),
          hop('result', 'service', 'api'),
          hop('rows', 'db', 'service'),
        ],
      ),
    )
    engine.inject('client')
    const ridden: string[] = []
    for (let i = 0; i < 70; i++) {
      engine.step(0.01)
      const on = engine.packets[0]?.edgeId
      if (on && ridden[ridden.length - 1] !== on) ridden.push(on)
    }
    // Down to the db and back up through every shape that passed the request on: six connectors, 0.6 s.
    expect(ridden).toEqual(['ask', 'call', 'query', 'rows', 'result', 'answer'])
    expect(engine.inFlight).toBe(0)
    expect(engine.stats).toMatchObject({ emitted: 1, delivered: 1, dropped: 0, looped: 0 })
    expect(engine.stats.perNode).toEqual({ client: 2, api: 2, service: 2, db: 1 })
  })

  it('let a loop with a way out keep its packets for as many laps as the routing gives them', () => {
    // A rework cycle: half of what is reviewed goes back for another round. Some packets take many laps, and
    // none of them is given up on.
    const engine = engineFor(
      assembleTopology(
        [{ id: 'author', rate: 5 }, { id: 'draft', delay: 0 }, { id: 'review', delay: 0 }, { id: 'done' }],
        [
          { id: 'new', from: 'author', to: 'draft', length: 24, speed: 240 },
          { id: 'submit', from: 'draft', to: 'review', length: 24, speed: 240 },
          { id: 'rework', from: 'review', to: 'draft', length: 24, speed: 240 },
          { id: 'approve', from: 'review', to: 'done', length: 24, speed: 240 },
        ],
      ),
    )
    run(engine, 600, 0.05)
    const { emitted, delivered, dropped, looped, perNode } = engine.stats
    expect(emitted).toBeGreaterThan(2500)
    expect({ dropped, looped }).toEqual({ dropped: 0, looped: 0 })
    expect(delivered).toBeGreaterThanOrEqual(emitted - 10)
    // Everything that was delivered got out at the end; on average a packet is reviewed twice.
    expect(perNode.done).toBe(delivered)
    expect(perNode.review).toBeGreaterThan(1.8 * emitted)
  })

  it('retire a packet that a loop keeps copying back into itself, and say so', () => {
    // A hub that sends a copy along every connector: one of each always goes round again, however often the
    // other gets out. Only the limit on connectors ridden ends that.
    const engine = engineFor(
      assembleTopology(
        [
          { id: 's', role: 'source', rate: 0 },
          { id: 'hub', delay: 0, routing: 'all' },
          { id: 'back', delay: 0 },
          { id: 'out' },
        ],
        [
          { id: 'in', from: 's', to: 'hub', length: 24, speed: 240 },
          { id: 'round', from: 'hub', to: 'back', length: 24, speed: 240 },
          { id: 'again', from: 'back', to: 'hub', length: 24, speed: 240 },
          { id: 'leave', from: 'hub', to: 'out', length: 24, speed: 240 },
        ],
      ),
    )
    expect(MAX_HOPS).toBeGreaterThanOrEqual(64)
    engine.inject('s')
    // The connector in, then laps of two connectors, a tenth of a second each: after MAX_HOPS - 1 of them the
    // packet is on its last one, and the copy the hub just made is on its way out.
    run(engine, (MAX_HOPS - 1) * 0.1 + 0.05, 0.01)
    expect(engine.inFlight).toBe(2)
    expect(engine.stats).toMatchObject({ dropped: 0, looped: 0 })
    run(engine, 0.1, 0.01)
    expect(engine.inFlight).toBe(0)
    expect(engine.stats).toMatchObject({ emitted: 1, dropped: 1, looped: 1 })
    // A copy left on every visit to the hub.
    expect(engine.stats.delivered).toBe(Math.ceil((MAX_HOPS - 1) / 2))
    expect(engine.stats.perNode.out).toBe(engine.stats.delivered)
    run(engine, 5, 0.05)
    expect(engine.stats.dropped).toBe(1)
  })

  it('never cut a long chain short: a large diagram gets more connectors to ride', () => {
    const count = 100
    const nodes = Array.from({ length: count }, (_, i) => ({ id: `n${i}`, delay: 0, rate: 0 }))
    const edges = Array.from({ length: count - 1 }, (_, i) => ({ id: `e${i}`, from: `n${i}`, to: `n${i + 1}`, length: 24, speed: 240 }))
    const engine = engineFor(assembleTopology(nodes, edges))
    engine.inject('n0')
    run(engine, 0.1 * count + 0.5, 0.01)
    expect(engine.stats).toMatchObject({ delivered: 1, dropped: 0, looped: 0, inFlight: 0 })
    expect(engine.stats.perNode[`n${count - 1}`]).toBe(1)
  })

  /** A loop of connectors with no length between shapes with no delay, every shape copying onto all its ways out. */
  const instantLoop = (wayOut: boolean) =>
    assembleTopology(
      [
        { id: 's', role: 'source', rate: 0, routing: 'all' },
        { id: 'a', role: 'process', delay: 0, routing: 'all' },
        { id: 'b', role: 'process', delay: 0, routing: 'all' },
        { id: 'x' },
      ],
      [
        { id: 'sa', from: 's', to: 'a', length: 0 },
        { id: 'ab', from: 'a', to: 'b', length: 0 },
        { id: 'ab2', from: 'a', to: 'b', length: 0 },
        { id: 'ba', from: 'b', to: 'a', length: 0 },
        ...(wayOut ? [{ id: 'bx', from: 'b', to: 'x', length: 0 }] : []),
      ],
      { maxPackets: 50 },
    )

  it('end even when a loop takes no time at all', () => {
    // With a way out the copies multiply and go round until the limit on connectors ridden retires them.
    const engine = engineFor(instantLoop(true))
    engine.inject('s')
    engine.step(FRAME)
    expect(engine.inFlight).toBe(0)
    expect(engine.stats.dropped).toBeGreaterThan(0)
    expect(engine.stats.looped).toBe(engine.stats.dropped)
    expect(engine.stats.delivered).toBeGreaterThan(0)
  })

  it('end a loop that takes no time and has no way out after one lap', () => {
    const engine = engineFor(instantLoop(false))
    engine.inject('s')
    engine.step(FRAME)
    expect(engine.inFlight).toBe(0)
    // Two copies went from a to b, and each came back to a.
    expect(engine.stats).toMatchObject({ emitted: 1, delivered: 2, dropped: 0, looped: 0 })
    expect(engine.stats.perNode).toEqual({ s: 1, a: 3, b: 2 })
  })

  it('treat a way out that the routing never takes as no way out', () => {
    // 'random' never picks a connector with a weight of zero while another has more.
    const engine = engineFor(
      assembleTopology(
        [{ id: 's', rate: 5 }, { id: 'a', delay: 0 }, { id: 'b', delay: 0 }, { id: 'x' }],
        [
          { id: 'sa', from: 's', to: 'a', length: 24, speed: 240 },
          { id: 'ab', from: 'a', to: 'b', length: 24, speed: 240 },
          { id: 'ba', from: 'b', to: 'a', length: 24, speed: 240, weight: 1 },
          { id: 'bx', from: 'b', to: 'x', length: 24, speed: 240, weight: 0 },
        ],
      ),
    )
    run(engine, 60, 0.05)
    const { emitted, delivered, dropped, perNode } = engine.stats
    expect(emitted).toBeGreaterThan(250)
    expect(delivered).toBeGreaterThanOrEqual(emitted - 3)
    expect(dropped).toBe(0)
    expect(perNode.x).toBeUndefined()
  })

  it('still deliver what leaves the loop', () => {
    const engine = engineFor(
      assembleTopology(
        [{ id: 'client', rate: 0 }, { id: 'server', delay: 0, routing: 'roundRobin' }, { id: 'db' }],
        [
          { id: 'request', from: 'client', to: 'server', length: 24, speed: 240 },
          { id: 'reply', from: 'server', to: 'client', length: 24, speed: 240 },
          { id: 'query', from: 'server', to: 'db', length: 24, speed: 240 },
        ],
      ),
    )
    engine.inject('client', 4)
    run(engine, 10, 0.05)
    expect(engine.stats.delivered).toBe(4)
    expect(engine.stats.dropped).toBe(0)
    expect(engine.inFlight).toBe(0)
  })
})

describe('the packet cap', () => {
  it('skips emissions once maxPackets are alive', () => {
    const engine = engineFor(line({ rate: 50 }, { length: 1e6 }, { maxPackets: 25 }))
    let peak = 0
    for (let i = 0; i < 600; i++) {
      engine.step(FRAME)
      peak = Math.max(peak, engine.inFlight)
    }
    expect(peak).toBe(25)
    expect(engine.stats.emitted).toBe(25)
    expect(engine.packets).toHaveLength(25)
  })

  it('lets emissions resume as packets are delivered', () => {
    const engine = engineFor(line({ rate: 50 }, {}, { maxPackets: 10 }))
    let peak = 0
    for (let i = 0; i < 600; i++) {
      engine.step(FRAME)
      peak = Math.max(peak, engine.inFlight)
    }
    expect(peak).toBe(10)
    // Ten slots, each taking a second to free up: about ten deliveries a second.
    expect(engine.stats.delivered).toBeGreaterThan(80)
    expect(engine.stats.delivered).toBeLessThanOrEqual(100)
  })

  it('caps the copies of an "all" fan-out but never loses the packet itself', () => {
    // Room for one packet only: it continues along the first connector, the copy is skipped.
    const tight = engineFor(fork({ routing: 'all' }, [1, 1], { maxPackets: 1 }))
    tight.inject('a')
    let peak = 0
    for (let i = 0; i < 200; i++) {
      tight.step(0.005)
      peak = Math.max(peak, tight.inFlight)
    }
    expect(peak).toBe(1)
    expect(tight.stats.perNode).toEqual({ a: 1, hub: 1, x: 1 })
    expect(tight.stats.delivered).toBe(1)

    const roomy = engineFor(fork({ routing: 'all' }, [1, 1], { maxPackets: 2 }))
    roomy.inject('a')
    run(roomy, 1, 0.005)
    expect(roomy.stats.perNode).toEqual({ a: 1, hub: 1, x: 1, y: 1 })
    expect(roomy.stats.delivered).toBe(2)
  })

  it('applies to injections too', () => {
    const engine = engineFor(line({ rate: 0 }, { length: 1e6 }, { maxPackets: 4 }))
    for (let i = 0; i < 10; i++) engine.inject('a')
    engine.injectOnEdge('ab', { count: 5 })
    run(engine, 2)
    expect(engine.inFlight).toBe(4)
    expect(engine.stats.emitted).toBe(4)
  })

  it('emits nothing with a cap of zero', () => {
    const engine = engineFor(line({ rate: 10 }, {}, { maxPackets: 0 }))
    run(engine, 5)
    expect(engine.stats.emitted).toBe(0)
  })

  it('says how many packets an injection really sent, and counts the ones it had no room for', () => {
    const engine = engineFor(line({ rate: 0 }, { length: 1e6 }, { maxPackets: 4 }))
    // Room for four: a train of three is taken whole, the next of three only in part.
    expect(engine.inject('a', 3)).toBe(3)
    expect(engine.injectOnEdge('ab', { count: 3 })).toBe(1)
    expect(engine.stats.refused).toBe(2)
    run(engine, 1)
    expect(engine.inFlight).toBe(4)
    // Full: nothing more is accepted, by either way in, and each packet turned away is counted.
    expect(engine.inject('a')).toBe(0)
    expect(engine.injectOnEdge('ab')).toBe(0)
    expect(engine.injectOnEdge('ab', { count: 5 })).toBe(0)
    expect(engine.stats.refused).toBe(2 + 1 + 1 + 5)
    expect(engine.stats.emitted).toBe(4)
    engine.reset()
    expect(engine.stats.refused).toBe(0)
  })

  it('counts what a source could not send while the diagram was full', () => {
    const engine = engineFor(line({ rate: 50 }, { length: 1e6 }, { maxPackets: 10 }))
    run(engine, 5)
    expect(engine.stats.emitted).toBe(10)
    // About 250 were due in five seconds.
    expect(engine.stats.refused).toBeGreaterThan(200)
    const roomy = engineFor(line({ rate: 5 }))
    run(roomy, 5)
    expect(roomy.stats.refused).toBe(0)
  })
})

describe('setting a run aside and picking it up again', () => {
  const busy = () =>
    assembleTopology(
      [
        { id: 'a', rate: 7, routing: 'random' },
        { id: 'b', delay: 0.3, routing: 'roundRobin' },
        { id: 'c' },
        { id: 'd' },
      ],
      [
        { id: 'ab', from: 'a', to: 'b', length: 120, speed: 240 },
        { id: 'ac', from: 'a', to: 'c', length: 240, speed: 240 },
        { id: 'bc', from: 'b', to: 'c', length: 120, speed: 240 },
        { id: 'bd', from: 'b', to: 'd', length: 200, speed: 240 },
      ],
      { seed: 5 },
    )

  it('carries on exactly as the run would have without the break', () => {
    const straight = engineFor(busy())
    run(straight, 3)
    straight.inject('a', 4)
    run(straight, 0.2)

    const broken = engineFor(busy())
    run(broken, 3)
    broken.inject('a', 4)
    run(broken, 0.2)
    const saved = broken.snapshot()
    const packets = snapshot(broken.packets)
    const stats = broken.stats

    // Something else altogether runs on the same engine for a while.
    broken.restart(line({ rate: 9 }))
    run(broken, 4)
    expect(broken.stats.emitted).not.toBe(stats.emitted)

    broken.restore(saved)
    expect(snapshot(broken.packets)).toEqual(packets)
    expect(broken.stats).toEqual(stats)
    for (let i = 0; i < 240; i++) {
      straight.step(FRAME)
      broken.step(FRAME)
      expect(snapshot(broken.packets)).toEqual(snapshot(straight.packets))
    }
    expect(broken.stats).toEqual(straight.stats)
  })

  it('keeps the copy apart from the run it was taken from, and can be restored more than once', () => {
    const engine = engineFor(busy())
    run(engine, 2)
    const saved = engine.snapshot()
    const stats = engine.stats
    run(engine, 2)
    expect(engine.stats.emitted).toBeGreaterThan(stats.emitted)
    engine.restore(saved)
    expect(engine.stats).toEqual(stats)
    run(engine, 2)
    engine.restore(saved)
    expect(engine.stats).toEqual(stats)
  })

  it('lets the topology of the day decide what is left of a restored run', () => {
    const engine = engineFor(busy())
    run(engine, 2)
    const saved = engine.snapshot()
    engine.restart(line())
    engine.restore(saved)
    expect(engine.packets.some((p) => p.edgeId === 'bd')).toBe(true)
    // The connector to d was deleted while the run was set aside.
    const without = assembleTopology(
      [{ id: 'a', rate: 7, routing: 'random' }, { id: 'b', delay: 0.3, routing: 'roundRobin' }, { id: 'c' }],
      [
        { id: 'ab', from: 'a', to: 'b', length: 120, speed: 240 },
        { id: 'ac', from: 'a', to: 'c', length: 240, speed: 240 },
        { id: 'bc', from: 'b', to: 'c', length: 120, speed: 240 },
      ],
      { seed: 5 },
    )
    engine.setTopology(without)
    expect(engine.packets.some((p) => p.edgeId === 'bd')).toBe(false)
    expect(() => run(engine, 3)).not.toThrow()
  })
})

describe('setting aside a run with a reply on its way back', () => {
  it('lets the reply finish its way home after the run is picked up again', () => {
    // client ⇄ api ⇄ db, the api holding each packet for a moment. Its routing never picks the connector back
    // to the client (a weight of zero), so only a reply that knows its way takes it.
    const hop = (id: string, from: string, to: string, weight = 1) => ({ id, from, to, length: 24, speed: 240, weight })
    const engine = engineFor(
      assembleTopology(
        [{ id: 'client', role: 'source', rate: 0 }, { id: 'api', delay: 0.05 }, { id: 'db', delay: 0 }],
        [hop('ask', 'client', 'api'), hop('query', 'api', 'db'), hop('answer', 'api', 'client', 0), hop('rows', 'db', 'api')],
      ),
    )
    engine.inject('client')
    // 0.1 s in, 0.05 s in the api, 0.2 s to the db and back: the reply is now dwelling in the api.
    run(engine, 0.37, 0.01)
    expect(engine.packets).toHaveLength(0)
    expect(engine.inFlight).toBe(1)
    const aside = engine.snapshot()
    const rest = (): string[] => {
      const ridden: string[] = []
      for (let i = 0; i < 30; i++) {
        engine.step(0.01)
        const on = engine.packets[0]?.edgeId
        if (on && ridden[ridden.length - 1] !== on) ridden.push(on)
      }
      return ridden
    }
    expect(rest()).toEqual(['answer'])
    expect(engine.stats).toMatchObject({ delivered: 1, dropped: 0, inFlight: 0 })
    // Picked up again, it does the same: home by the reply connector, not off to the db a second time.
    engine.restore(aside)
    expect(engine.inFlight).toBe(1)
    expect(rest()).toEqual(['answer'])
    expect(engine.stats).toMatchObject({ delivered: 1, dropped: 0, inFlight: 0 })
    expect(engine.stats.perNode).toEqual({ client: 2, api: 2, db: 1 })
  })
})

describe('a shape that leaves the flow', () => {
  it('stops flashing at once, and takes the packets on its connectors with it', () => {
    const engine = engineFor(relay({ delay: 0 }))
    engine.inject('a', 3)
    run(engine, 1.15)
    expect(engine.pulse('b')).toBeGreaterThan(0)
    expect(engine.pulse('c')).toBe(0)
    // b is removed (or taken off the stage): a → b and b → c go with it.
    engine.setTopology(assembleTopology([{ id: 'a' }, { id: 'c' }], []))
    expect(engine.pulse('b')).toBe(0)
    expect(engine.packets).toHaveLength(0)
    run(engine, 2)
    expect(engine.pulse('c')).toBe(0)
    expect(engine.stats.perNode.c ?? 0).toBe(0)
  })
})

describe('determinism', () => {
  const busy = (seed: number) =>
    assembleTopology(
      [
        { id: 's1', rate: 3 },
        { id: 's2', rate: 1.7, routing: 'all' },
        { id: 'hub', delay: 0.2, routing: 'random' },
        { id: 'rr', delay: 0.1, routing: 'roundRobin' },
        { id: 'x' },
        { id: 'y' },
      ],
      [
        { id: 'e1', from: 's1', to: 'hub', length: 180 },
        { id: 'e2', from: 's2', to: 'hub', length: 260 },
        { id: 'e3', from: 's2', to: 'rr', length: 140 },
        { id: 'e4', from: 'hub', to: 'x', length: 200, weight: 2 },
        { id: 'e5', from: 'hub', to: 'rr', length: 90, weight: 1 },
        { id: 'e6', from: 'rr', to: 'x', length: 120 },
        { id: 'e7', from: 'rr', to: 'y', length: 300 },
        { id: 'e8', from: 'rr', to: 'hub', length: 150 },
      ],
      { seed },
    )

  /** Uneven but repeatable frame times, like a real frame loop. */
  const frames = Array.from({ length: 900 }, (_, i) => 0.012 + 0.009 * ((i * 7) % 5))

  it('same seed, same topology, same steps: identical packets at every step', () => {
    const a = engineFor(busy(5))
    const b = engineFor(busy(5))
    for (const dt of frames) {
      a.step(dt)
      b.step(dt)
      expect(snapshot(a.packets)).toEqual(snapshot(b.packets))
    }
    expect(a.stats).toEqual(b.stats)
    expect(a.stats.delivered).toBeGreaterThan(20)
  })

  it('a different seed gives a different run', () => {
    const a = engineFor(busy(5))
    const b = engineFor(busy(6))
    for (const dt of frames) {
      a.step(dt)
      b.step(dt)
    }
    expect(snapshot(a.packets)).not.toEqual(snapshot(b.packets))
  })

  it('reset replays the run from the start', () => {
    const engine = engineFor(busy(8))
    const first: unknown[] = []
    for (const dt of frames.slice(0, 300)) {
      engine.step(dt)
      first.push(snapshot(engine.packets))
    }
    const statsFirst = engine.stats
    engine.reset()
    expect(engine.packets).toHaveLength(0)
    expect(engine.stats).toMatchObject({ time: 0, emitted: 0, delivered: 0, inFlight: 0, throughput: 0, dropped: 0, perNode: {} })
    const second: unknown[] = []
    for (const dt of frames.slice(0, 300)) {
      engine.step(dt)
      second.push(snapshot(engine.packets))
    }
    expect(second).toEqual(first)
    expect(engine.stats).toEqual(statsFirst)
  })

  it('does not depend on how the frames slice time', () => {
    const smooth = engineFor(busy(3))
    const choppy = engineFor(busy(3))
    run(smooth, 12, 1 / 120)
    run(choppy, 12, 0.1)
    const a = snapshot(smooth.packets)
    const b = snapshot(choppy.packets)
    expect(a.map((p) => [p.id, p.edgeId])).toEqual(b.map((p) => [p.id, p.edgeId]))
    a.forEach((p, i) => expect(p.t).toBeCloseTo(b[i].t, 6))
    expect(smooth.stats.delivered).toBe(choppy.stats.delivered)
    expect(smooth.stats.emitted).toBe(choppy.stats.emitted)
    expect(smooth.stats.perNode).toEqual(choppy.stats.perNode)
  })

  it('injections are part of the replay', () => {
    const play = (engine: FlowEngine) => {
      for (let i = 0; i < 400; i++) {
        if (i === 50) engine.inject('s1', 4, { color: '#ff0000' })
        if (i === 120) engine.injectOnEdge('e7', { count: 2, reverse: true })
        engine.step(frames[i])
      }
      return snapshot(engine.packets)
    }
    expect(play(engineFor(busy(2)))).toEqual(play(engineFor(busy(2))))
  })
})

describe('changing the topology mid-run', () => {
  const before = assembleTopology(
    [{ id: 'a', rate: 0 }, { id: 'b', delay: 0, routing: 'all' }, { id: 'c' }, { id: 'd' }],
    [
      { id: 'ab', from: 'a', to: 'b', length: 240, speed: 240, color: '#111111' },
      { id: 'bc', from: 'b', to: 'c', length: 240, speed: 240, color: '#222222' },
      { id: 'bd', from: 'b', to: 'd', length: 240, speed: 240, color: '#333333' },
    ],
  )

  it('keeps packets on connectors that still exist and drops the rest', () => {
    const engine = engineFor(before)
    engine.inject('a')
    run(engine, 1.5)
    expect(engine.packets.map((p) => p.edgeId)).toEqual(['bc', 'bd'])
    const after = assembleTopology(
      [{ id: 'a', rate: 0 }, { id: 'b', delay: 0, routing: 'all' }, { id: 'c' }],
      [
        { id: 'ab', from: 'a', to: 'b', length: 240, speed: 240 },
        { id: 'bc', from: 'b', to: 'c', length: 480, speed: 240, color: '#abcdef', size: 11 },
      ],
    )
    engine.setTopology(after)
    expect(engine.packets).toHaveLength(1)
    const kept = engine.packets[0]
    expect(kept.edgeId).toBe('bc')
    // Same fraction of the way along, and it now looks like the edited connector.
    expect(kept.t).toBeCloseTo(0.5, 9)
    expect(kept.color).toBe('#abcdef')
    expect(kept.size).toBe(11)
    expect(engine.inFlight).toBe(1)
    expect(engine.stats.dropped).toBe(1)
    // Half of a connector that is now twice as long: one more second.
    run(engine, 0.99)
    expect(engine.stats.delivered).toBe(0)
    run(engine, 0.02)
    expect(engine.stats.delivered).toBe(1)
  })

  it('drops a packet dwelling in a shape that went away', () => {
    const slow = assembleTopology(
      [{ id: 'a', rate: 0 }, { id: 'b', delay: 5 }, { id: 'c' }],
      [
        { id: 'ab', from: 'a', to: 'b', length: 240, speed: 240 },
        { id: 'bc', from: 'b', to: 'c', length: 240, speed: 240 },
      ],
    )
    const engine = engineFor(slow)
    engine.inject('a')
    run(engine, 1.2)
    expect(engine.inFlight).toBe(1)
    engine.setTopology(assembleTopology([], []))
    expect(engine.inFlight).toBe(0)
    expect(engine.stats.dropped).toBe(1)
    run(engine, 10, 0.1)
    expect(engine.stats.delivered).toBe(0)
  })

  it('delivers a dwelling packet when its shape lost its way out', () => {
    const engine = engineFor(relay({ delay: 1 }))
    engine.inject('a')
    run(engine, 1.2)
    engine.setTopology(
      assembleTopology([{ id: 'a', rate: 0 }, { id: 'b' }], [{ id: 'ab', from: 'a', to: 'b', length: 240, speed: 240 }]),
    )
    expect(engine.inFlight).toBe(1)
    run(engine, 1)
    expect(engine.inFlight).toBe(0)
    expect(engine.stats.delivered).toBe(1)
  })

  it('starts new sources, stops removed ones and keeps the rhythm of the others', () => {
    const one = assembleTopology(
      [{ id: 's1', rate: 4 }, { id: 'z' }],
      [{ id: 'e1', from: 's1', to: 'z', length: 1e6 }],
    )
    const two = assembleTopology(
      [{ id: 's1', rate: 4 }, { id: 's2', rate: 4 }, { id: 'z' }],
      [
        { id: 'e1', from: 's1', to: 'z', length: 1e6 },
        { id: 'e2', from: 's2', to: 'z', length: 1e6 },
      ],
    )
    const engine = engineFor(one)
    run(engine, 5)
    const first = engine.stats.emitted
    expect(first).toBeGreaterThan(17)
    engine.setTopology(two)
    run(engine, 5)
    const onE2 = engine.packets.filter((p) => p.edgeId === 'e2').length
    expect(onE2).toBeGreaterThan(17)
    expect(engine.stats.emitted - first - onE2).toBeGreaterThan(17)
    engine.setTopology(one)
    expect(engine.packets.some((p) => p.edgeId === 'e2')).toBe(false)
    const afterRemoval = engine.stats.emitted
    run(engine, 5)
    expect(engine.stats.emitted - afterRemoval).toBeGreaterThan(17)
    expect(engine.stats.emitted - afterRemoval).toBeLessThan(23)
  })

  it('does not wait out an old, slow gap when a rate is raised', () => {
    const slow = line({ rate: 0.01 }, { length: 1e6 })
    const fast = line({ rate: 10 }, { length: 1e6 })
    const engine = engineFor(slow)
    run(engine, 30, 0.1)
    const sent = engine.stats.emitted
    engine.setTopology(fast)
    run(engine, 1)
    expect(engine.stats.emitted - sent).toBeGreaterThan(7)
  })

  it('restarts the random sequence when the seed changes', () => {
    const a = engineFor(line({ rate: 3 }, { length: 1e6 }, { seed: 1 }))
    run(a, 3)
    a.setTopology(line({ rate: 3 }, { length: 1e6 }, { seed: 77 }))
    a.reset()
    const b = engineFor(line({ rate: 3 }, { length: 1e6 }, { seed: 77 }))
    run(a, 10)
    run(b, 10)
    expect(snapshot(a.packets)).toEqual(snapshot(b.packets))
  })

  it('is a no-op for the same topology object', () => {
    const topo = line({ rate: 3 })
    const engine = engineFor(topo)
    run(engine, 2)
    const packets = snapshot(engine.packets)
    engine.setTopology(topo)
    expect(snapshot(engine.packets)).toEqual(packets)
    expect(engine.topology).toBe(topo)
  })
})

describe('starting over on another diagram', () => {
  /** Two diagrams that use the same ids for different things, as hand-written and generated documents do. */
  const outer = (seed = 4) =>
    assembleTopology(
      [
        { id: 'a', rate: 5, routing: 'roundRobin' },
        { id: 'b', delay: 3, routing: 'random' },
        { id: 'c' },
        { id: 'd' },
      ],
      [
        { id: 'ab', from: 'a', to: 'b', length: 240, speed: 240 },
        { id: 'ac', from: 'a', to: 'c', length: 480, speed: 240 },
        { id: 'bc', from: 'b', to: 'c', length: 240, speed: 240, weight: 3 },
        { id: 'bd', from: 'b', to: 'd', length: 240, speed: 240 },
      ],
      { seed },
    )
  const inner = (seed = 4) =>
    assembleTopology(
      [
        { id: 'c', rate: 2, routing: 'random' },
        { id: 'b', delay: 0.2, routing: 'roundRobin' },
        { id: 'a' },
        { id: 'z' },
      ],
      [
        { id: 'bc', from: 'c', to: 'b', length: 300, speed: 240 },
        { id: 'ab', from: 'b', to: 'a', length: 120, speed: 240 },
        { id: 'bd', from: 'b', to: 'z', length: 200, speed: 240 },
        { id: 'ac', from: 'c', to: 'a', length: 90, speed: 240, weight: 2 },
      ],
      { seed },
    )

  /** An engine in the thick of a run on `outer`: traffic, dwelling packets, queued injections, pulses, counts. */
  function busyEngine(): FlowEngine {
    const engine = engineFor(outer())
    run(engine, 4)
    engine.inject('a', 6, { color: '#ff0000' })
    engine.injectOnEdge('bd', { count: 4, reverse: true })
    run(engine, 0.1)
    expect(engine.packets.length).toBeGreaterThan(5)
    expect(engine.inFlight).toBeGreaterThan(engine.packets.length)
    expect(engine.freeInFlight).toBeGreaterThan(0)
    expect(engine.pulse('b')).toBeGreaterThan(0)
    expect(engine.handledBy('a')).toBeGreaterThan(10)
    return engine
  }

  it('carries nothing over, even where the two diagrams share ids', () => {
    const engine = busyEngine()
    const revision = engine.revision
    const next = inner()
    engine.restart(next)
    expect(engine.topology).toBe(next)
    expect(engine.revision).not.toBe(revision)
    expect(engine.packets).toHaveLength(0)
    expect(engine.pristine).toBe(true)
    expect(engine.active).toBe(false)
    expect(engine.stats).toEqual({
      time: 0,
      emitted: 0,
      delivered: 0,
      inFlight: 0,
      free: 0,
      throughput: 0,
      dropped: 0,
      looped: 0,
      refused: 0,
      perNode: {},
    })
    for (const id of ['a', 'b', 'c', 'd', 'z']) {
      expect(engine.pulse(id)).toBe(0)
      expect(engine.handledBy(id)).toBe(0)
    }
  })

  it('lets nothing of the old run turn up later: no dwelling packet, no queued injection', () => {
    const engine = busyEngine()
    // The same ids, but nothing sends on its own: whatever moves now would be a leftover.
    engine.restart(relay({ delay: 0 }))
    runLive(engine, 5)
    run(engine, 10)
    expect(engine.packets).toHaveLength(0)
    expect(engine.stats).toMatchObject({ emitted: 0, delivered: 0, dropped: 0, inFlight: 0, perNode: {} })
    expect(engine.stats.time).toBeCloseTo(10, 6)
  })

  it('then runs exactly as a new engine on that diagram would', () => {
    const restarted = busyEngine()
    restarted.restart(inner(9))
    const fresh = engineFor(inner(9))
    for (let i = 0; i < 600; i++) {
      const dt = 0.012 + 0.009 * ((i * 7) % 5)
      if (i === 200) {
        restarted.inject('c', 3)
        fresh.inject('c', 3)
      }
      restarted.step(dt)
      fresh.step(dt)
      expect(snapshot(restarted.packets)).toEqual(snapshot(fresh.packets))
    }
    expect(restarted.stats).toEqual(fresh.stats)
    expect(restarted.stats.delivered).toBeGreaterThan(20)
    for (const id of ['a', 'b', 'c', 'z']) expect(restarted.pulse(id)).toBe(fresh.pulse(id))
  })

  it('starts over even on the very same topology', () => {
    const topo = outer()
    const engine = engineFor(topo)
    run(engine, 3)
    expect(engine.packets.length).toBeGreaterThan(0)
    engine.restart(topo)
    expect(engine.packets).toHaveLength(0)
    expect(engine.stats.emitted).toBe(0)
    run(engine, 3)
    expect(engine.packets.length).toBeGreaterThan(0)
  })

  it('leaves an empty diagram quiet, and picks up its first connector when one is drawn', () => {
    const engine = busyEngine()
    engine.restart(assembleTopology([], []))
    run(engine, 5)
    expect(engine.packets).toHaveLength(0)
    expect(engine.stats.emitted).toBe(0)
    engine.setTopology(line({ rate: 4 }))
    run(engine, 2)
    expect(engine.packets.length).toBeGreaterThan(2)
    expect(engine.packets.every((p) => p.edgeId === 'ab')).toBe(true)
  })
})

describe('injections', () => {
  it('inject sends from a shape right now, even one that is not a source', () => {
    const engine = engineFor(relay())
    expect(engine.inject('b')).toBe(1)
    expect(engine.packets).toHaveLength(1)
    expect(engine.packets[0]).toMatchObject({ edgeId: 'bc', t: 0, reverse: false })
    expect(engine.stats.emitted).toBe(1)
  })

  it('sends a count as a short train rather than a pile', () => {
    const engine = engineFor(line({ rate: 0 }))
    expect(engine.inject('a', 4)).toBe(4)
    expect(engine.packets).toHaveLength(1)
    run(engine, 0.5)
    expect(engine.packets).toHaveLength(4)
    const ts = engine.packets.map((p) => p.t)
    for (let i = 1; i < ts.length; i++) expect(ts[i - 1] - ts[i]).toBeCloseTo(0.09, 9)
    run(engine, 1)
    expect(engine.stats.delivered).toBe(4)
  })

  it('reports 0 for shapes it cannot send from, and pulses a dead end', () => {
    const engine = engineFor(line({ rate: 0 }))
    expect(engine.inject('nobody')).toBe(0)
    expect(engine.inject('b')).toBe(0)
    expect(engine.pulse('b')).toBeGreaterThan(0)
    expect(engine.inject('a', 0)).toBe(0)
    expect(engine.inject('a', Number.NaN)).toBe(0)
    expect(engine.packets).toHaveLength(0)
  })

  it('bounds the size of a batch', () => {
    const engine = engineFor(line({ rate: 0 }, {}, { maxPackets: 100000 }))
    expect(engine.inject('a', 1e9)).toBe(200)
    expect(engine.inject('a', 2.9)).toBe(2)
  })

  it('a custom colour and size stay with the packet across shapes', () => {
    const engine = engineFor(relay({ delay: 0 }))
    engine.inject('a', 1, { color: '#ff00aa', size: 14 })
    expect(engine.packets[0]).toMatchObject({ color: '#ff00aa', size: 14 })
    run(engine, 1.5)
    expect(engine.packets[0]).toMatchObject({ edgeId: 'bc', color: '#ff00aa', size: 14 })
  })

  it('injectOnEdge puts a packet at the start of a connector', () => {
    const engine = engineFor(relay({ delay: 0 }))
    expect(engine.injectOnEdge('ab', { color: '#00ff00' })).toBe(1)
    expect(engine.packets[0]).toMatchObject({ edgeId: 'ab', t: 0, color: '#00ff00' })
    expect(engine.injectOnEdge('nope')).toBe(0)
    run(engine, 1.5)
    // Not terminal: the shape at the end passes it on.
    expect(engine.packets[0].edgeId).toBe('bc')
  })

  it('a terminal packet stops where its connector ends', () => {
    const engine = engineFor(relay({ delay: 0 }))
    engine.injectOnEdge('ab', { terminal: true, count: 2 })
    run(engine, 2)
    expect(engine.packets).toHaveLength(0)
    expect(engine.stats.delivered).toBe(2)
    expect(engine.stats.perNode).toEqual({ a: 2, b: 2 })
  })

  it('a reverse packet rides the connector backwards and is consumed at its start', () => {
    const engine = engineFor(relay({ delay: 0 }))
    engine.injectOnEdge('bc', { reverse: true })
    expect(engine.packets[0]).toMatchObject({ edgeId: 'bc', t: 1, reverse: true })
    run(engine, 0.25)
    expect(engine.packets[0].t).toBeCloseTo(0.75, 9)
    run(engine, 0.76)
    expect(engine.packets).toHaveLength(0)
    expect(engine.stats.delivered).toBe(1)
    expect(engine.stats.perNode).toEqual({ c: 1, b: 1 })
  })
})

describe('paused: only injected packets move', () => {
  it('freezes traffic and keeps sources silent', () => {
    const engine = engineFor(line({ rate: 4 }))
    run(engine, 0.9)
    const frozen = snapshot(engine.packets)
    const { emitted, time } = engine.stats
    expect(frozen.length).toBeGreaterThan(1)
    runLive(engine, 3)
    expect(snapshot(engine.packets)).toEqual(frozen)
    expect(engine.stats.emitted).toBe(emitted)
    expect(engine.stats.time).toBe(time)
    expect(engine.stats.free).toBe(0)
  })

  it('moves injected packets through the frozen traffic and on across shapes', () => {
    const engine = engineFor(relay({ delay: 0.2 }))
    engine.inject('a', 1, { free: false })
    run(engine, 0.3)
    expect(engine.stats.free).toBe(0)
    const frozenId = engine.packets[0].id
    engine.inject('a')
    expect(engine.active).toBe(true)
    expect(engine.stats.free).toBe(1)
    expect(engine.freeInFlight).toBe(1)
    runLive(engine, 1.5)
    const frozen = engine.packets.find((p) => p.id === frozenId)!
    const live = engine.packets.find((p) => p.id !== frozenId)!
    expect(frozen.t).toBeCloseTo(0.3, 9)
    expect(live.edgeId).toBe('bc')
    expect(live.t).toBeCloseTo(0.3, 9)
    runLive(engine, 1)
    expect(engine.stats.delivered).toBe(1)
    expect(engine.packets).toHaveLength(1)
  })

  it('stops being active once the last injected packet has landed and the pulses have faded', () => {
    const engine = engineFor(line({ rate: 0 }))
    expect(engine.active).toBe(false)
    engine.injectOnEdge('ab', { count: 3, terminal: true })
    let frames = 0
    while (engine.active && frames < 10000) {
      engine.stepLive(FRAME)
      frames++
    }
    // 1 s of travel + 0.18 s for the tail of the train + the half-second pulse.
    expect(frames * FRAME).toBeGreaterThan(1.18)
    expect(frames * FRAME).toBeLessThan(1.18 + PULSE_SECONDS + 0.05)
    expect(engine.stats.delivered).toBe(3)
    expect(engine.stats.throughput).toBe(0)
  })

  it('an injection can join the traffic instead, and then waits for play like the rest of it', () => {
    const engine = engineFor(line({ rate: 0 }))
    expect(engine.inject('a', 3, { free: false })).toBe(3)
    expect(engine.stats.free).toBe(0)
    engine.injectOnEdge('ab', { free: false })
    runLive(engine, 2)
    // Nothing moved: neither the packets already out nor the rest of the train.
    expect(engine.packets.map((p) => p.t)).toEqual([0, 0])
    expect(engine.active).toBe(false)
    run(engine, 2)
    expect(engine.stats.delivered).toBe(4)
  })
})

describe('pulses', () => {
  it('jump to 1 on arrival and ease back to 0 in about half a second', () => {
    const engine = engineFor(line({ rate: 0 }))
    engine.inject('a')
    run(engine, 0.99)
    expect(engine.pulse('b')).toBe(0)
    run(engine, 0.02)
    expect(engine.pulse('b')).toBeGreaterThan(0.9)
    const samples: number[] = []
    for (let i = 0; i < 40; i++) {
      samples.push(engine.pulse('b'))
      engine.step(FRAME)
    }
    for (let i = 1; i < samples.length; i++) expect(samples[i]).toBeLessThanOrEqual(samples[i - 1])
    expect(samples[15]).toBeGreaterThan(0.1)
    expect(samples[15]).toBeLessThan(0.4)
    expect(engine.pulse('b')).toBe(0)
    expect(engine.active).toBe(false)
  })

  it('give a sender a smaller pulse than a receiver', () => {
    const engine = engineFor(line({ rate: 0 }))
    engine.inject('a')
    const send = engine.pulse('a')
    expect(send).toBeGreaterThan(0.2)
    expect(send).toBeLessThan(0.8)
    expect(engine.pulse('nobody')).toBe(0)
  })

  it('fade in real time, not simulated time', () => {
    const engine = engineFor(line({ rate: 0 }, {}, { speed: 4 }))
    engine.inject('a')
    run(engine, 0.26)
    expect(engine.stats.delivered).toBe(1)
    run(engine, 0.3)
    expect(engine.pulse('b')).toBeGreaterThan(0)
    run(engine, 0.3)
    expect(engine.pulse('b')).toBe(0)
  })
})

describe('stats', () => {
  it('time counts simulated seconds', () => {
    const engine = engineFor(line({ rate: 1 }, {}, { speed: 2 }))
    run(engine, 3)
    expect(engine.stats.time).toBeCloseTo(6, 9)
  })

  it('throughput settles on the delivery rate and stays steady', () => {
    const engine = engineFor(line({ rate: 4 }))
    run(engine, 30)
    const readings: number[] = []
    for (let i = 0; i < 240; i++) {
      engine.step(FRAME)
      readings.push(engine.stats.throughput)
    }
    const mean = readings.reduce((a, b) => a + b, 0) / readings.length
    expect(mean).toBeGreaterThan(3.6)
    expect(mean).toBeLessThan(4.4)
    expect(Math.max(...readings) - Math.min(...readings)).toBeLessThan(0.5)
  })

  it('throughput falls back to zero when the flow dries up', () => {
    const engine = engineFor(line({ rate: 4 }))
    run(engine, 20)
    expect(engine.stats.throughput).toBeGreaterThan(3)
    engine.setTopology(line({ rate: 0 }))
    run(engine, 30)
    expect(engine.stats.throughput).toBe(0)
  })

  it('hands out a copy that later steps do not change', () => {
    const engine = engineFor(line({ rate: 4 }))
    run(engine, 3)
    const stats = engine.stats
    const copy = structuredClone(stats)
    run(engine, 3)
    expect(stats).toEqual(copy)
    expect(engine.stats.emitted).toBeGreaterThan(stats.emitted)
  })

  it('inFlight counts packets on connectors and packets dwelling in shapes', () => {
    const engine = engineFor(relay({ delay: 2 }))
    engine.inject('a', 3)
    run(engine, 1.5)
    expect(engine.packets).toHaveLength(0)
    expect(engine.inFlight).toBe(3)
    expect(engine.stats.inFlight).toBe(3)
  })
})
