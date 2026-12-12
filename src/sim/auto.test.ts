import { describe, expect, it } from 'vitest'
import { MARK_COLOURS } from '../workMark/colours'
import { FlowEngine } from './engine'
import type { FlowPacket } from './engine'
import { docOf, snapshot, straightRoutes } from './testkit'
import { assembleTopology, buildTopology } from './topology'
import type { FlowEdgeSpec, FlowNodeSpec, FlowTopology } from './topology'

/**
 * Auto, in Basic's data flow: where data starts at two or more shapes, what leaves each starting point with
 * no mark wears a colour of its own (workMark/auto.ts) and keeps it all the way, and nothing else of the flow
 * knows of it.
 */

const [, GREEN, SKY, BRICK, BLUE] = MARK_COLOURS.map(({ color }) => color)
const AUTO = [GREEN, SKY, BRICK]
const WHITE = '#ffffff'
const OWN = '#ff7eb6'

/** a, b and c each send to h; h → x → y, and h sends a copy to z. The ids a, b and c wish green, sky blue and brick red. */
function three(nodes: Partial<Record<'a' | 'h', Partial<FlowNodeSpec>>> = {}, edges: Partial<Record<'hx', Partial<FlowEdgeSpec>>> = {}): FlowTopology {
  return assembleTopology(
    [{ id: 'a', rate: 4, ...nodes.a }, { id: 'b', rate: 4 }, { id: 'c', rate: 4 }, { id: 'h', delay: 0.1, routing: 'all', ...nodes.h }, { id: 'x', delay: 0.1 }, { id: 'y' }, { id: 'z' }],
    [
      { id: 'ah', from: 'a', to: 'h', length: 120, speed: 240, color: WHITE },
      { id: 'bh', from: 'b', to: 'h', length: 120, speed: 240, color: WHITE },
      { id: 'ch', from: 'c', to: 'h', length: 120, speed: 240, color: WHITE },
      { id: 'hx', from: 'h', to: 'x', length: 120, speed: 240, color: '#2f5fd0', ...edges.hx },
      { id: 'hz', from: 'h', to: 'z', length: 120, speed: 240, color: '#1fa64a' },
      { id: 'xy', from: 'x', to: 'y', length: 120, speed: 240, color: '#e5383b' },
    ],
    { seed: 7 },
  )
}

/** a → b → c: one starting point. */
function one(): FlowTopology {
  return assembleTopology(
    [{ id: 'a', rate: 4 }, { id: 'b', delay: 0.1 }, { id: 'c' }],
    [
      { id: 'ab', from: 'a', to: 'b', length: 120, speed: 240, color: WHITE },
      { id: 'bc', from: 'b', to: 'c', length: 120, speed: 240, color: '#2f5fd0' },
    ],
    { seed: 7 },
  )
}

/** Every packet of every frame of three seconds of play, after what `first` does with the engine. */
function frames(topology: FlowTopology, first: (engine: FlowEngine) => void = () => {}): FlowPacket[][] {
  const engine = new FlowEngine()
  engine.setTopology(topology)
  first(engine)
  const seen: FlowPacket[][] = []
  for (let i = 0; i < 180; i++) {
    engine.step(1 / 60)
    seen.push(snapshot(engine.packets))
  }
  return seen
}

const coloursOn = (seen: FlowPacket[][], edgeId: string): string[] => [...new Set(seen.flat().filter((packet) => packet.edgeId === edgeId).map((packet) => packet.color))].sort()
const autoOf = (topology: FlowTopology): Array<string | null> => [...topology.nodes.values()].map((node) => node.auto)

describe('Auto, the colour of what leaves a starting point, in the data flow', () => {
  it('the graph says the colour of each starting point where data starts at two or more shapes, and of no other shape', () => {
    expect(autoOf(three())).toEqual([GREEN, SKY, BRICK, null, null, null, null])
  })

  it('a drawing with one starting point is as it was: no shape has a colour of Auto and a dot has its connector’s', () => {
    expect(autoOf(one())).toEqual([null, null, null])
    const seen = frames(one())
    expect(coloursOn(seen, 'ab')).toEqual([WHITE])
    expect(coloursOn(seen, 'bc')).toEqual(['#2f5fd0'])
  })

  it('the dots of each starting point have its colour and keep it on every connector, the copies too', () => {
    const seen = frames(three())
    expect(coloursOn(seen, 'ah')).toEqual([GREEN])
    expect(coloursOn(seen, 'bh')).toEqual([SKY])
    expect(coloursOn(seen, 'ch')).toEqual([BRICK])
    for (const edge of ['hx', 'hz', 'xy']) expect(coloursOn(seen, edge), edge).toEqual([...AUTO].sort())
  })

  it('a starting point marked by hand keeps its mark, and the others get their colours', () => {
    const topology = three({ a: { mark: '#123456' } })
    expect(autoOf(topology).slice(0, 3)).toEqual([null, SKY, BRICK])
    const seen = frames(topology)
    expect(coloursOn(seen, 'ah')).toEqual(['#123456'])
    expect(coloursOn(seen, 'xy')).toEqual(['#123456', SKY, BRICK].sort())
  })

  it('a shape marked by hand on the way marks what leaves it, a dot in a colour of Auto too', () => {
    const seen = frames(three({ h: { mark: BLUE } }))
    expect(coloursOn(seen, 'ah')).toEqual([GREEN])
    for (const edge of ['hx', 'hz', 'xy']) expect(coloursOn(seen, edge), edge).toEqual([BLUE])
  })

  it('a dot sent in a colour of its own keeps it past a starting point on Auto', () => {
    const RED = '#ff0000'
    const seen = frames(three(), (engine) => engine.inject('a', 1, { color: RED }))
    expect(coloursOn(seen, 'ah')).toEqual([GREEN, RED].sort())
    expect(coloursOn(seen, 'xy')).toContain(RED)
  })

  it('a dot sent in no colour from a starting point on Auto wears its colour', () => {
    const engine = new FlowEngine()
    engine.setTopology(three())
    engine.inject('a', 3)
    const sent = snapshot(engine.packets)
    expect(sent.length).toBeGreaterThan(0)
    expect(new Set(sent.map((packet) => packet.color))).toEqual(new Set([GREEN]))
  })

  it('on a connector whose packet colour a person set a dot has that colour, and its own again after it', () => {
    const seen = frames(three({}, { hx: { color: OWN, ownColor: true } }))
    expect(coloursOn(seen, 'hx')).toEqual([OWN])
    expect(coloursOn(seen, 'xy')).toEqual([...AUTO].sort())
  })

  it('gives no colour where every connector has a packet colour of its own: no dot could wear it', () => {
    const edge = (id: string, from: string): FlowEdgeSpec => ({ id, from, to: 'h', length: 120, speed: 240, color: OWN, ownColor: true })
    const all = assembleTopology([{ id: 'a', rate: 4 }, { id: 'b', rate: 4 }, { id: 'h' }], [edge('ah', 'a'), edge('bh', 'b')], { seed: 7 })
    expect(autoOf(all)).toEqual([null, null, null])
    const butOne = assembleTopology([{ id: 'a', rate: 4 }, { id: 'b', rate: 4 }, { id: 'h' }], [edge('ah', 'a'), { ...edge('bh', 'b'), ownColor: false }], { seed: 7 })
    expect(autoOf(butOne)).toEqual([GREEN, SKY, null])
  })

  it('a dot on its way keeps the colour it set out in when the colour of its starting point goes', () => {
    const engine = new FlowEngine()
    engine.setTopology(three())
    for (let i = 0; i < 90; i++) engine.step(1 / 60)
    const before = snapshot(engine.packets)
    // Data now starts at one shape alone: Auto gives no colour.
    engine.setTopology(assembleTopology([{ id: 'a', rate: 4 }, { id: 'h', delay: 0.1 }, { id: 'x' }], [
      { id: 'ah', from: 'a', to: 'h', length: 120, speed: 240, color: WHITE },
      { id: 'hx', from: 'h', to: 'x', length: 120, speed: 240, color: '#2f5fd0' },
    ]))
    const after = snapshot(engine.packets)
    const was = new Map(before.map((packet) => [packet.id, packet.color]))
    expect(after.length).toBeGreaterThan(0)
    expect(after.map((packet) => packet.color)).toEqual(after.map((packet) => was.get(packet.id)))
    expect(after.some((packet) => packet.edgeId === 'hx' && AUTO.includes(packet.color))).toBe(true)
  })

  it('the dots, their connectors and their places are the same with Auto and without', () => {
    const plain = three()
    for (const node of plain.nodes.values()) node.auto = null
    const places = (seen: FlowPacket[][]) => seen.map((frame) => frame.map(({ id, edgeId, t, size, reverse }) => ({ id, edgeId, t, size, reverse })))
    expect(places(frames(three()))).toEqual(places(frames(plain)))
    expect(new Set(frames(plain).flat().map((packet) => packet.color))).toEqual(new Set([WHITE, '#2f5fd0', '#1fa64a', '#e5383b']))
  })

  it('reads from a document which connectors have a packet colour set by a person, and writes nothing into it', () => {
    const doc = docOf(
      [
        { id: 'a', kind: 'box', x: 0, z: 0 },
        { id: 'b', kind: 'box', x: 0, z: 200 },
        { id: 'h', kind: 'box', x: 240, z: 0 },
        { id: 'x', kind: 'box', x: 480, z: 0 },
      ],
      [
        { id: 'ah', source: 'a', target: 'h' },
        { id: 'bh', source: 'b', target: 'h' },
        { id: 'hx', source: 'h', target: 'x' },
      ],
    )
    doc.edges.hx.flow = { color: OWN }
    doc.edges.bh.flow = { color: 'auto' }
    const written = JSON.stringify(doc)
    const topology = buildTopology(doc, straightRoutes(doc))
    expect([...topology.edges.values()].map((edge) => edge.ownColor)).toEqual([false, false, true])
    expect(autoOf(topology)).toEqual([GREEN, SKY, null, null])
    const seen = frames(topology)
    expect(coloursOn(seen, 'ah')).toEqual([GREEN])
    expect(coloursOn(seen, 'hx')).toEqual([OWN])
    expect(JSON.stringify(doc)).toBe(written)
  })
})
