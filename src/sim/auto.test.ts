import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { AUTO_ON_DARK, AUTO_ON_LIGHT } from '../workMark/auto'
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

/** The colours of each canvas in the order Auto hands them out. A graph that is told no canvas takes those of a light one. */
const LIGHT = AUTO_ON_LIGHT.map(({ color }) => color)
const DARK = AUTO_ON_DARK.map(({ color }) => color)
const [FIRST, SECOND, THIRD] = LIGHT
const AUTO = [FIRST, SECOND, THIRD]
/** A colour of the list that none of three starting points gets: for a mark by hand. */
const LAST = LIGHT[5]
const WHITE = '#ffffff'
const OWN = '#ff7eb6'

/** a, b and c each send to h; h → x → y, and h sends a copy to z. They get the first three colours of the list, in this order. */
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
    expect(autoOf(three())).toEqual([FIRST, SECOND, THIRD, null, null, null, null])
  })

  it('a drawing with one starting point is as it was: no shape has a colour of Auto and a dot has its connector’s', () => {
    expect(autoOf(one())).toEqual([null, null, null])
    const seen = frames(one())
    expect(coloursOn(seen, 'ab')).toEqual([WHITE])
    expect(coloursOn(seen, 'bc')).toEqual(['#2f5fd0'])
  })

  it('the dots of each starting point have its colour and keep it on every connector, the copies too', () => {
    const seen = frames(three())
    expect(coloursOn(seen, 'ah')).toEqual([FIRST])
    expect(coloursOn(seen, 'bh')).toEqual([SECOND])
    expect(coloursOn(seen, 'ch')).toEqual([THIRD])
    for (const edge of ['hx', 'hz', 'xy']) expect(coloursOn(seen, edge), edge).toEqual([...AUTO].sort())
  })

  it('a starting point marked by hand keeps its mark, and the others get their colours', () => {
    const topology = three({ a: { mark: '#123456' } })
    expect(autoOf(topology).slice(0, 3)).toEqual([null, FIRST, SECOND])
    const seen = frames(topology)
    expect(coloursOn(seen, 'ah')).toEqual(['#123456'])
    expect(coloursOn(seen, 'xy')).toEqual(['#123456', FIRST, SECOND].sort())
  })

  it('a shape marked by hand on the way marks what leaves it, a dot in a colour of Auto too', () => {
    const seen = frames(three({ h: { mark: LAST } }))
    expect(coloursOn(seen, 'ah')).toEqual([FIRST])
    for (const edge of ['hx', 'hz', 'xy']) expect(coloursOn(seen, edge), edge).toEqual([LAST])
  })

  it('a dot sent in a colour of its own keeps it past a starting point on Auto', () => {
    const RED = '#ff0000'
    const seen = frames(three(), (engine) => engine.inject('a', 1, { color: RED }))
    expect(coloursOn(seen, 'ah')).toEqual([FIRST, RED].sort())
    expect(coloursOn(seen, 'xy')).toContain(RED)
  })

  it('a dot sent in no colour from a starting point on Auto wears its colour', () => {
    const engine = new FlowEngine()
    engine.setTopology(three())
    engine.inject('a', 3)
    const sent = snapshot(engine.packets)
    expect(sent.length).toBeGreaterThan(0)
    expect(new Set(sent.map((packet) => packet.color))).toEqual(new Set([FIRST]))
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
    expect(autoOf(butOne)).toEqual([FIRST, SECOND, null])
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
    // A new diagram has a dark canvas.
    expect(autoOf(topology)).toEqual([DARK[0], DARK[1], null, null])
    const seen = frames(topology)
    expect(coloursOn(seen, 'ah')).toEqual([DARK[0]])
    expect(coloursOn(seen, 'hx')).toEqual([OWN])
    expect(JSON.stringify(doc)).toBe(written)
  })

  /** a, b and c each send to h, as a document on the dark canvas of a new diagram, with more shapes and connectors where said. */
  function starts(more: { nodes?: Parameters<typeof docOf>[0]; edges?: Parameters<typeof docOf>[1] } = {}): ArchDocument {
    return docOf(
      [{ id: 'a', kind: 'box', x: 0, z: 0 }, { id: 'b', kind: 'box', x: 0, z: 200 }, { id: 'c', kind: 'box', x: 0, z: 400 }, { id: 'h', kind: 'box', x: 240, z: 0 }, ...(more.nodes ?? [])],
      [{ id: 'ah', source: 'a', target: 'h' }, { id: 'bh', source: 'b', target: 'h' }, { id: 'ch', source: 'c', target: 'h' }, ...(more.edges ?? [])],
    )
  }
  const graphOf = (doc: ArchDocument): FlowTopology => buildTopology(doc, straightRoutes(doc))
  /** The colour that Auto gives each shape of a document, by the shape's id. */
  const autoIn = (doc: ArchDocument): Record<string, string | null> => Object.fromEntries([...graphOf(doc).nodes.values()].map((node) => [node.id, node.auto]))
  const onCanvas = (background: string): ArchDocument => {
    const doc = starts()
    doc.settings.background = background
    return doc
  }
  const STOOD = { a: DARK[0], b: DARK[1], c: DARK[2], h: null }

  it('hands the colours of the canvas that the diagram plays on: on a dark and on a light canvas each starting point has the colour of its place in that list', () => {
    for (const dark of ['#0f2440', '#1b1e24', '#000000', '#2a1038']) expect(autoIn(onCanvas(dark)), dark).toEqual(STOOD)
    for (const light of ['#f3f5f9', '#ffffff', '#ffe9c9']) expect(autoIn(onCanvas(light)), light).toEqual({ a: LIGHT[0], b: LIGHT[1], c: LIGHT[2], h: null })
  })

  it('a dot on its way keeps the colour it set out in when the canvas turns, and the next dots wear the colours of the new canvas', () => {
    const engine = new FlowEngine()
    engine.setTopology(graphOf(onCanvas('#0f2440')))
    for (let i = 0; i < 600 && engine.packets.length === 0; i++) engine.step(1 / 60)
    const before = snapshot(engine.packets)
    expect(before.length).toBeGreaterThan(0)
    expect(DARK).toEqual(expect.arrayContaining(before.map((packet) => packet.color)))
    engine.setTopology(graphOf(onCanvas('#ffffff')))
    expect(snapshot(engine.packets)).toEqual(before)
    const seen: FlowPacket[][] = []
    for (let i = 0; i < 600; i++) {
      engine.step(1 / 60)
      seen.push(snapshot(engine.packets))
    }
    expect(coloursOn(seen, 'ah')).toContain(LIGHT[0])
  })

  it('gives one document the same colours each time its graph is built', () => {
    expect(autoIn(starts())).toEqual(STOOD)
    expect(autoIn(starts())).toEqual(autoIn(starts()))
  })

  it('moves no colour of those that stand when a starting point comes later in the document', () => {
    expect(autoIn(starts({ nodes: [{ id: 'd', kind: 'box', x: 0, z: 600 }], edges: [{ id: 'dh', source: 'd', target: 'h' }] }))).toEqual({ ...STOOD, d: DARK[3] })
  })

  it('moves no colour for a shape that starts nothing, a move on the canvas or a new name', () => {
    expect(autoIn(starts({ nodes: [{ id: 'y', kind: 'box', x: 480, z: 0 }], edges: [{ id: 'hy', source: 'h', target: 'y' }] }))).toEqual({ ...STOOD, y: null })
    const moved = starts()
    moved.nodes.a.position = { ...moved.nodes.a.position, x: 900 }
    moved.nodes.b.label = 'Another name'
    expect(autoIn(moved)).toEqual(STOOD)
  })

  it('moves the later starting points up the list when an earlier one goes, stops being one or takes a mark by hand', () => {
    const gone = starts()
    delete gone.nodes.a
    delete gone.edges.ah
    expect(autoIn(gone)).toEqual({ b: DARK[0], c: DARK[1], h: null })
    const stopped = starts()
    stopped.nodes.a.sim = { role: 'process' }
    expect(autoIn(stopped)).toEqual({ a: null, b: DARK[0], c: DARK[1], h: null })
    const marked = starts()
    marked.nodes.a.mark = { color: '#123456' }
    expect(autoIn(marked)).toEqual({ a: null, b: DARK[0], c: DARK[1], h: null })
  })

  it('passes over a colour of the list that a mark by hand of the diagram wears', () => {
    const doc = starts()
    doc.nodes.h.mark = { color: DARK[0].toUpperCase() }
    expect(autoIn(doc)).toEqual({ a: DARK[1], b: DARK[2], c: DARK[3], h: null })
  })
})
