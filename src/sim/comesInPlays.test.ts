import { afterEach, describe, expect, it } from 'vitest'
import { trailOf } from '../model/diagrams'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { AUTO_ON_DARK } from '../workMark/auto'
import { AUTO_ON_LIGHT } from '../workMark/auto'
import { FlowEngine } from './engine'
import { twoAbove } from './insideKit'
import { syncFlowTopology } from './runtime'
import type { FlowPacket } from './engine'
import { snapshot } from './testkit'
import { assembleTopology } from './topology'
import type { BroughtIn, FlowEdgeSpec, FlowNodeSpec, FlowTopology } from './topology'

/**
 * Data that comes into a diagram from outside, as the flow plays it: what starts at the shape where it comes in
 * wears the colours it has in the diagram above, one after the other, and nothing else of the flow knows of it.
 */

const [FIRST, SECOND, THIRD] = AUTO_ON_LIGHT.map(({ color }) => color)
const WHITE = '#ffffff'
const OWN = '#ff7eb6'
const MARK = '#123456'
/** Three colours that come in, by the names of the shapes where that data starts. */
const IN: BroughtIn[] = [
  { color: FIRST, from: 'Rider', place: 0 },
  { color: SECOND, from: 'Mechanic', place: 1 },
  { color: THIRD, from: 'Dock', place: 2 },
]
const COLOURS = IN.map(({ color }) => color)
const AT_G = new Map([['g', IN]])

/** g sends a copy to p and to q, and each sends on to r: one starting point, as inside a queue. */
function queue(
  comesIn: ReadonlyMap<string, readonly BroughtIn[]> = AT_G,
  nodes: Partial<Record<'g' | 'p', Partial<FlowNodeSpec>>> = {},
  edges: Partial<Record<'gp', Partial<FlowEdgeSpec>>> = {},
): FlowTopology {
  return assembleTopology(
    [{ id: 'g', rate: 4, routing: 'all', ...nodes.g }, { id: 'p', delay: 0.1, ...nodes.p }, { id: 'q', delay: 0.1 }, { id: 'r' }],
    [
      { id: 'gp', from: 'g', to: 'p', length: 120, speed: 240, color: WHITE, ...edges.gp },
      { id: 'gq', from: 'g', to: 'q', length: 120, speed: 240, color: WHITE },
      { id: 'pr', from: 'p', to: 'r', length: 120, speed: 240, color: '#2f5fd0' },
      { id: 'qr', from: 'q', to: 'r', length: 120, speed: 240, color: '#1fa64a' },
    ],
    { seed: 7 },
    false,
    comesIn,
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

/** The colour of each dot that was seen on a connector, in the order the dots set out. */
function inOrder(seen: FlowPacket[][], edgeId: string): string[] {
  const colours = new Map<number, string>()
  for (const packet of seen.flat()) if (packet.edgeId === edgeId) colours.set(packet.id, packet.color)
  return [...colours].sort(([a], [b]) => a - b).map(([, colour]) => colour)
}
const coloursOn = (seen: FlowPacket[][], edgeId: string): string[] => [...new Set(inOrder(seen, edgeId))].sort()
const inTurn = (count: number, from = 0): string[] => Array.from({ length: count }, (_, at) => COLOURS[(from + at) % COLOURS.length])

describe('the graph of a diagram that data comes into from outside', () => {
  it('keeps what comes in at a starting point, and Auto passes those colours over and counts the way in as one', () => {
    const spec = (id: string): FlowNodeSpec => ({ id, rate: 4 })
    const edge = (from: string): FlowEdgeSpec => ({ id: `${from}h`, from, to: 'h', length: 120, speed: 240, color: WHITE })
    const graph = assembleTopology([spec('a'), spec('b'), spec('c'), { id: 'h' }], [edge('a'), edge('b'), edge('c')], {}, false, new Map([['a', [IN[0]]], ['b', [IN[1]]]]))
    expect(graph.comesIn).toEqual(new Map([['a', [IN[0]]], ['b', [IN[1]]]]))
    expect(['a', 'b', 'c'].map((id) => graph.nodes.get(id)!.auto)).toEqual([null, null, THIRD])
    // A way in and one starting point of the diagram itself are two: Auto gives, and not the colour that comes in.
    const pair = assembleTopology([spec('a'), spec('c'), { id: 'h' }], [edge('a'), edge('c')], {}, false, new Map([['a', [IN[0]]]]))
    expect(['a', 'c'].map((id) => pair.nodes.get(id)!.auto)).toEqual([null, SECOND])
  })

  it('takes nothing at a shape that is no starting point, at one marked by hand, and where every connector has a packet colour of its own', () => {
    expect(queue(new Map([['p', IN]])).comesIn).toBeUndefined()
    expect(queue(AT_G, { g: { mark: MARK } }).comesIn).toBeUndefined()
    const own = assembleTopology([{ id: 'g', rate: 4 }, { id: 'r' }], [{ id: 'gr', from: 'g', to: 'r', length: 120, color: OWN, ownColor: true }], {}, false, new Map([['g', IN]]))
    expect(own.comesIn).toBeUndefined()
  })
})

describe('the dots of a diagram that data comes into from outside', () => {
  it('take the colours that come in one after the other, the first dot the first, and the copies of a dot wear the same', () => {
    const seen = frames(queue())
    const sent = inOrder(seen, 'gp')
    expect(sent.length).toBeGreaterThan(6)
    expect(sent).toEqual(inTurn(sent.length))
    expect(inOrder(seen, 'gq')).toEqual(inTurn(inOrder(seen, 'gq').length))
  })

  it('keep their colour on every connector to the end of their way', () => {
    const seen = frames(queue())
    const later = inOrder(seen, 'pr')
    expect(later.length).toBeGreaterThan(3)
    expect(later).toEqual(inTurn(later.length))
    expect(coloursOn(seen, 'qr')).toEqual([...COLOURS].sort())
  })

  it('one colour that comes in is worn by every dot', () => {
    expect(coloursOn(frames(queue(new Map([['g', [IN[1]]]]))), 'gp')).toEqual([SECOND])
  })

  it('are the same dot for dot in two runs, and a run set aside and put back keeps the turn', () => {
    expect(frames(queue())).toEqual(frames(queue()))
    const whole = new FlowEngine()
    whole.setTopology(queue())
    const parted = new FlowEngine()
    parted.setTopology(queue())
    for (let i = 0; i < 100; i++) whole.step(1 / 60)
    for (let i = 0; i < 40; i++) parted.step(1 / 60)
    const aside = parted.snapshot()
    parted.restart(queue(new Map()))
    for (let i = 0; i < 25; i++) parted.step(1 / 60)
    parted.restore(aside)
    for (let i = 0; i < 60; i++) parted.step(1 / 60)
    expect(snapshot(parted.packets)).toEqual(snapshot(whole.packets))
  })

  it('give way to a mark by hand: at the way in itself every dot wears the mark, and a marked shape on the way marks what leaves it', () => {
    expect(coloursOn(frames(queue(AT_G, { g: { mark: MARK } })), 'gp')).toEqual([MARK])
    const seen = frames(queue(AT_G, { p: { mark: MARK } }))
    expect(coloursOn(seen, 'gp')).toEqual([...COLOURS].sort())
    expect(coloursOn(seen, 'pr')).toEqual([MARK])
  })

  it('a dot sent in a colour of its own keeps it and takes no turn', () => {
    const RED = '#ff0000'
    const sent = inOrder(frames(queue(), (engine) => engine.inject('g', 1, { color: RED })), 'gp')
    expect(sent).toContain(RED)
    const others = sent.filter((colour) => colour !== RED)
    expect(others).toEqual(inTurn(others.length))
  })

  it('a dot sent in no colour takes the next colour in turn', () => {
    // The dots of a burst set out between those of the starting point itself: all of them take their turn.
    const sent = inOrder(frames(queue(), (engine) => engine.inject('g', 4)), 'gp')
    expect(sent.length).toBe(inOrder(frames(queue()), 'gp').length + 4)
    expect(sent).toEqual(inTurn(sent.length))
  })

  it('on a connector whose packet colour a person set a dot has that colour, and its own again after it', () => {
    const seen = frames(queue(AT_G, {}, { gp: { color: OWN, ownColor: true } }))
    expect(coloursOn(seen, 'gp')).toEqual([OWN])
    expect(coloursOn(seen, 'pr')).toEqual([...COLOURS].sort())
  })

  it('a dot on its way keeps the colour it set out in when what comes in changes under it, and the next dots follow the new answer', () => {
    const engine = new FlowEngine()
    engine.setTopology(queue())
    for (let i = 0; i < 90; i++) engine.step(1 / 60)
    const before = snapshot(engine.packets)
    engine.setTopology(queue(new Map([['g', [{ color: MARK, from: 'Rider', place: 0 }]]])))
    const after = snapshot(engine.packets)
    const was = new Map(before.map((packet) => [packet.id, packet.color]))
    expect(after.length).toBeGreaterThan(0)
    expect(after.map((packet) => packet.color)).toEqual(after.map((packet) => was.get(packet.id)))
    for (let i = 0; i < 90; i++) engine.step(1 / 60)
    const next = snapshot(engine.packets).filter((packet) => !was.has(packet.id) && packet.edgeId === 'gp')
    expect(next.length).toBeGreaterThan(0)
    expect(new Set(next.map((packet) => packet.color))).toEqual(new Set([MARK]))
  })

  it('the dots, their connectors, their places and their numbers are the same with what comes in and without', () => {
    const places = (seen: FlowPacket[][]) => seen.map((frame) => frame.map(({ id, edgeId, t, size, reverse }) => ({ id, edgeId, t, size, reverse })))
    expect(places(frames(queue()))).toEqual(places(frames(queue(new Map()))))
    const stats = (topology: FlowTopology) => {
      const engine = new FlowEngine()
      engine.setTopology(topology)
      for (let i = 0; i < 180; i++) engine.step(1 / 60)
      return engine.stats
    }
    expect(stats(queue())).toEqual(stats(queue(new Map())))
  })
})

describe('the flow of the diagram on the stage', () => {
  afterEach(() => useUI.setState({ appMode: 'factory' }))

  it('asks what comes in as its graph is built, at the shape that the rim arrow of each connector is tied to, and again when the diagram above changes', () => {
    useUI.setState({ appMode: 'basic' })
    useDoc.getState().setDocument(twoAbove())
    expect(syncFlowTopology().comesIn).toBeUndefined()
    useDoc.getState().enterDiagram('v')
    // No end says a shape: the app ties both arrows to S, the one shape inside that no connector comes into.
    const [violet, orangeRed] = AUTO_ON_DARK.map(({ color }) => color)
    expect(syncFlowTopology().comesIn).toEqual(new Map([['s', [{ color: violet, from: 'A', place: 0 }, { color: orangeRed, from: 'B', place: 1 }]]]))
    // A mark is set above while a person is inside, as an agent may set it.
    const { doc } = useDoc.getState()
    const [above] = trailOf(doc)
    useDoc.setState({ doc: { ...doc, trail: [{ ...above, nodes: { ...above.nodes, a: { ...above.nodes.a, mark: { color: MARK } } } }] } })
    expect(syncFlowTopology().comesIn?.get('s')?.map((one) => one.color)).toEqual([MARK, violet])
  })
})
