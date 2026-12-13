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
