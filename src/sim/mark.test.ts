import { describe, expect, it, vi } from 'vitest'
import { markOnLeaving } from '../workMark/firstMark'
import { FlowEngine } from './engine'
import type { FlowPacket } from './engine'
import { docOf, snapshot, straightRoutes } from './testkit'
import { assembleTopology, buildTopology } from './topology'
import type { FlowNodeSpec, FlowTopology } from './topology'

vi.mock('../workMark/firstMark', async (original) => {
  const actual = await original<typeof import('../workMark/firstMark')>()
  return { ...actual, markOnLeaving: vi.fn(actual.markOnLeaving) }
})

/**
 * The mark of what leaves a shape, in Basic's data flow (`NodeItem.mark`): a dot takes the colour of the first
 * marked shape it leaves and has it on every connector from there on, and nothing else of the flow knows of it.
 */

const AMBER = '#e69f00'
const BLUE = '#0072b2'

/** a → b → c → d, connectors of three colours; `b` routes to all, with a second way out to `e`. */
function chain(marks: Partial<Record<'a' | 'b' | 'c', string>> = {}): FlowTopology {
  const node = (id: 'a' | 'b' | 'c', more: Partial<FlowNodeSpec> = {}): FlowNodeSpec => ({ id, delay: 0.1, ...more, ...(marks[id] ? { mark: marks[id] } : {}) })
  return assembleTopology(
    [node('a', { rate: 4 }), node('b', { routing: 'all' }), node('c'), { id: 'd' }, { id: 'e' }],
    [
      { id: 'ab', from: 'a', to: 'b', length: 120, speed: 240, color: '#ffffff' },
      { id: 'bc', from: 'b', to: 'c', length: 120, speed: 240, color: '#2f5fd0' },
      { id: 'be', from: 'b', to: 'e', length: 120, speed: 240, color: '#1fa64a' },
      { id: 'cd', from: 'c', to: 'd', length: 120, speed: 240, color: '#e5383b' },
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

const coloursOn = (seen: FlowPacket[][], edgeId: string): string[] => [...new Set(seen.flat().filter((packet) => packet.edgeId === edgeId).map((packet) => packet.color))]

describe('the mark of what leaves a shape, in the data flow', () => {
  it('with no shape marked a dot has the colour of the connector it is on', () => {
    const seen = frames(chain())
    expect(coloursOn(seen, 'ab')).toEqual(['#ffffff'])
    expect(coloursOn(seen, 'bc')).toEqual(['#2f5fd0'])
    expect(coloursOn(seen, 'cd')).toEqual(['#e5383b'])
  })

  it('a dot that leaves a marked shape has its colour on every connector, on the copies too', () => {
    const seen = frames(chain({ a: AMBER }))
    for (const edge of ['ab', 'bc', 'be', 'cd']) expect(coloursOn(seen, edge), edge).toEqual([AMBER])
  })

  it('it keeps that colour past another marked shape: the first mark stays', () => {
    const seen = frames(chain({ a: AMBER, c: BLUE }))
    for (const edge of ['ab', 'bc', 'be', 'cd']) expect(coloursOn(seen, edge), edge).toEqual([AMBER])
  })

  it('a dot sent in a colour of its own takes the colour of the first marked shape it leaves, and keeps that one', () => {
    const RED = '#ff0000'
    const topology = assembleTopology(
      [{ id: 'a', rate: 0 }, { id: 'b', delay: 0.1, mark: BLUE }, { id: 'c', delay: 0.1, mark: AMBER }, { id: 'd' }],
      [
        { id: 'ab', from: 'a', to: 'b', length: 120, speed: 240, color: '#ffffff' },
        { id: 'bc', from: 'b', to: 'c', length: 120, speed: 240, color: '#2f5fd0' },
        { id: 'cd', from: 'c', to: 'd', length: 120, speed: 240, color: '#e5383b' },
      ],
      { seed: 7 },
    )
    const seen = frames(topology, (engine) => engine.inject('a', 1, { color: RED }))
    expect(coloursOn(seen, 'ab')).toEqual([RED])
    expect(coloursOn(seen, 'bc')).toEqual([BLUE])
    expect(coloursOn(seen, 'cd')).toEqual([BLUE])
  })

  it('asks the one rule of a mark for what a dot carries as it sets out (workMark/firstMark.ts)', () => {
    vi.mocked(markOnLeaving).mockClear()
    frames(chain({ a: AMBER, c: BLUE }))
    const asked = vi.mocked(markOnLeaving).mock.calls.map(([carried, shapes]) => `${carried} leaves ${shapes}`)
    expect(new Set(asked)).toEqual(new Set([`null leaves ${AMBER}`, `${AMBER} leaves null`, `${AMBER} leaves ${BLUE}`]))
  })

  it('a shape marked on the way marks what leaves it, and leaves what comes to it as it is', () => {
    const seen = frames(chain({ b: BLUE }))
    expect(coloursOn(seen, 'ab')).toEqual(['#ffffff'])
    expect(coloursOn(seen, 'bc')).toEqual([BLUE])
    expect(coloursOn(seen, 'cd')).toEqual([BLUE])
  })

  it('the dots, their connectors and their places are the same with marks and without', () => {
    const plain = frames(chain())
    const marked = frames(chain({ a: AMBER, b: BLUE, c: AMBER }))
    const places = (seen: FlowPacket[][]) => seen.map((frame) => frame.map(({ id, edgeId, t, size, reverse }) => ({ id, edgeId, t, size, reverse })))
    expect(places(marked)).toEqual(places(plain))
    expect(plain.flat().length).toBeGreaterThan(100)
  })

  it('wins over the colour a person gave a connector’s dots', () => {
    const doc = docOf(
      [
        { id: 'a', kind: 'box', x: 0, z: 0 },
        { id: 'b', kind: 'box', x: 240, z: 0 },
      ],
      [{ id: 'ab', source: 'a', target: 'b' }],
    )
    doc.edges.ab.flow = { color: '#ff7eb6' }
    expect(coloursOn(frames(buildTopology(doc, straightRoutes(doc))), 'ab')).toEqual(['#ff7eb6'])
    doc.nodes.a.mark = { color: AMBER }
    expect(buildTopology(doc, straightRoutes(doc)).nodes.get('a')?.mark).toBe(AMBER)
    expect(coloursOn(frames(buildTopology(doc, straightRoutes(doc))), 'ab')).toEqual([AMBER])
  })
})
