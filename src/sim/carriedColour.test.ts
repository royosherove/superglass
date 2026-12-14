import { describe, expect, it } from 'vitest'
import { AUTO_ON_LIGHT } from '../workMark/auto'
import { carriedColour, FlowEngine } from './engine'
import { assembleTopology } from './topology'
import type { FlowEdgeSpec, FlowNodeSpec, FlowTopology } from './topology'

const [FIRST, SECOND] = AUTO_ON_LIGHT.map(({ color }) => color)
const OWN = '#ff7eb6'
const MARK = '#cc79a7'

/** a and b each send to h, and h to x over a connector with a packet colour of its own. */
function graph(h: Partial<FlowNodeSpec> = {}): FlowTopology {
  const edge = (id: string, from: string, to: string, more: Partial<FlowEdgeSpec> = {}): FlowEdgeSpec => ({ id, from, to, length: 120, speed: 240, ...more })
  return assembleTopology(
    [{ id: 'a', rate: 4 }, { id: 'b', rate: 4 }, { id: 'h', delay: 0.1, ...h }, { id: 'x' }],
    [edge('ah', 'a', 'h'), edge('bh', 'b', 'h'), edge('hx', 'h', 'x', { color: OWN, ownColor: true })],
    { seed: 7 },
  )
}

/** What the dots on a connector wore and what they carried, over three seconds of a run. */
function seenOn(topology: FlowTopology, edgeId: string, first: (engine: FlowEngine) => void = () => {}) {
  const engine = new FlowEngine()
  engine.setTopology(topology)
  first(engine)
  const worn = new Set<string>()
  const carried = new Set<string | null>()
  for (let i = 0; i < 180; i++) {
    engine.step(1 / 60)
    for (const packet of engine.packets) {
      if (packet.edgeId !== edgeId) continue
      worn.add(packet.color)
      carried.add(carriedColour(packet))
    }
  }
  return { worn: [...worn].sort(), carried: [...carried].sort() }
}

describe('the colour that a dot of the data flow carries', () => {
  it('is the colour Auto gave its starting point, which it wears on the way out of it', () => {
    expect(seenOn(graph(), 'ah')).toEqual({ worn: [FIRST], carried: [FIRST] })
    expect(seenOn(graph(), 'bh')).toEqual({ worn: [SECOND], carried: [SECOND] })
  })

  it('stays that colour on a connector with a packet colour of its own, where the dot is drawn in the connector’s', () => {
    expect(seenOn(graph(), 'hx')).toEqual({ worn: [OWN], carried: [FIRST, SECOND].sort() })
  })

  it('is the mark of the first marked shape it left, from there on', () => {
    expect(seenOn(graph({ mark: MARK }), 'hx')).toEqual({ worn: [MARK], carried: [MARK] })
  })

  it('is none for a dot that was sent from a shape that is no starting point and left no marked shape', () => {
    expect(seenOn(assembleTopology([{ id: 'h' }, { id: 'x' }], [{ id: 'hx', from: 'h', to: 'x', length: 120, speed: 240 }], { seed: 7 }), 'hx', (engine) => engine.inject('h', 3)).carried).toEqual([null])
  })
})

/** a sends to p and on to q, b sends to r and on to s: two rows whose dots never meet, and a dot dwells in p and in r. */
function twoRows(): FlowTopology {
  const edge = (id: string, from: string, to: string): FlowEdgeSpec => ({ id, from, to, length: 120, speed: 240 })
  return assembleTopology(
    [{ id: 'a', rate: 4 }, { id: 'b', rate: 4 }, { id: 'p', delay: 0.2 }, { id: 'q' }, { id: 'r', delay: 0.2 }, { id: 's' }],
    [edge('ap', 'a', 'p'), edge('pq', 'p', 'q'), edge('br', 'b', 'r'), edge('rs', 'r', 's')],
    { seed: 7 },
  )
}

const only =
  (...colours: (string | null)[]) =>
  (colour: string | null): boolean =>
    colours.includes(colour)

/** The highest pulse of each of these shapes over three seconds of a run, asked after every step for the colours that count. */
function mostOf(engine: FlowEngine, shapes: readonly string[], counts: (colour: string | null) => boolean): Record<string, number> {
  const most = Object.fromEntries(shapes.map((id) => [id, 0]))
  for (let i = 0; i < 180; i++) {
    engine.step(1 / 60)
    for (const id of shapes) most[id] = Math.max(most[id], engine.pulse(id, counts))
  }
  return most
}

describe('what the engine says of a shape by the colour that a dot carries', () => {
  const started = (topology: FlowTopology = twoRows()): FlowEngine => {
    const engine = new FlowEngine()
    engine.setTopology(topology)
    return engine
  }

  it('gives a shape no pulse for a colour that never reaches it, and its whole pulse for the colour that does', () => {
    const first = mostOf(started(), ['a', 'p', 'q', 'b', 'r', 's'], only(FIRST))
    expect(first).toEqual({ a: expect.any(Number), p: 1, q: 1, b: 0, r: 0, s: 0 })
    expect(first.a).toBeGreaterThan(0)
  })

  it('counts the dots that dwell in a shape, and says its last arrival, for the colours asked alone', () => {
    const engine = started()
    const dwelt = { p: 0, r: 0 }
    for (let i = 0; i < 180; i++) {
      engine.step(1 / 60)
      const now = engine.dwelling(new Map(), only(FIRST))
      dwelt.p += now.get('p') ?? 0
      dwelt.r += now.get('r') ?? 0
    }
    expect(dwelt.p).toBeGreaterThan(0)
    expect(dwelt.r).toBe(0)
    expect(engine.arrivedAt('q', only(FIRST))).toBe(engine.arrivedAt('q'))
    expect(engine.arrivedAt('s')).toBeGreaterThan(0)
    expect(engine.arrivedAt('s', only(FIRST))).toBeUndefined()
  })

  it('answers with no colour asked as the highest pulse, the count and the latest arrival over every colour', () => {
    // Dots of both colours reach h and dwell there.
    const engine = started(graph())
    const each = [only(FIRST), only(SECOND), only(null)]
    let dwelt = 0
    for (let i = 0; i < 180; i++) {
      engine.step(1 / 60)
      for (const id of ['a', 'b', 'h', 'x']) {
        expect(engine.pulse(id)).toBe(Math.max(...each.map((one) => engine.pulse(id, one))))
        expect(engine.arrivedAt(id)).toBe(each.map((one) => engine.arrivedAt(id, one)).reduce((last, at) => (at !== undefined && (last === undefined || at > last) ? at : last), undefined))
      }
      const all = engine.dwelling().get('h') ?? 0
      expect(all).toBe(each.reduce((sum, one) => sum + (engine.dwelling(new Map(), one).get('h') ?? 0), 0))
      dwelt += all
    }
    expect(dwelt).toBeGreaterThan(0)
    expect(engine.pulse('h', only(FIRST))).not.toBe(engine.pulse('h', only(SECOND)))
  })

  it('pulses a shape that was poked and can send nothing for no colour', () => {
    const engine = started()
    engine.inject('q')
    expect(engine.pulse('q')).toBeGreaterThan(0)
    expect(engine.pulse('q', only(null))).toBe(engine.pulse('q'))
    expect(engine.pulse('q', only(FIRST, SECOND))).toBe(0)
  })

  it('keeps the pulses by colour in a run that is set aside and put back', () => {
    const engine = started()
    for (let i = 0; i < 100; i++) engine.step(1 / 60)
    const back = new FlowEngine()
    back.restore(engine.snapshot())
    for (const id of ['a', 'p', 'q', 'b', 'r', 's']) {
      expect(back.pulse(id)).toBe(engine.pulse(id))
      expect(back.pulse(id, only(FIRST))).toBe(engine.pulse(id, only(FIRST)))
    }
    expect(Math.max(...['a', 'p', 'q'].map((id) => back.pulse(id, only(FIRST))))).toBeGreaterThan(0)
  })
})
