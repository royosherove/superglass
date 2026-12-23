import { describe, expect, it } from 'vitest'
import { contentOf } from '../model/diagrams'
import type { ArchDocument, ID } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { threatsAndFixes } from '../samples/bikeShare/threats'
import { itByTheClock, quickestOf, steadyMs } from '../testing/time'
import { drawingsOf } from './check'
import { LEAST_TRUSTED_ON_TOP, readingOf, readingsOf } from './crossings'
import type { Flow } from './crossings'
import { lineIn } from './linesTesting'
import { INCIDENT } from './stride'
import { made, notesOverLevels } from './testing'
import type { Made } from './testing'

/** The one flow of a drawing that has one connector. */
const onlyFlow = (drawing: ArchDocument): Flow => {
  const { flows } = readingOf(drawing)
  expect(flows).toHaveLength(1)
  return flows[0]
}

/** What a flow crosses, as words: `out b`, `in c`. */
const crossed = (flow: Flow): string[] => flow.crosses.map(({ boundary, way }) => `${way} ${boundary}`)

describe('which boundaries a flow crosses', () => {
  /** Two pairs of nested boundaries side by side on one layer, with a shape in each inner one and one outside all. */
  function twoPairs(): Made {
    const d = made()
    d.zone('a', 'ground', [0, 0, 1000, 1000])
    d.zone('b', 'ground', [0, 0, 400, 400])
    d.zone('c', 'ground', [3000, 0, 1000, 1000])
    d.zone('d', 'ground', [3000, 0, 400, 400])
    d.shape('in_b', 'ground', 0, 0)
    d.shape('in_a', 'ground', 400, 0)
    d.shape('in_d', 'ground', 3000, 0)
    d.shape('outside', 'ground', 1500, 3000)
    return d
  }

  it('a flow crosses four boundaries on one layer, in the order it meets them: out of two, into two', () => {
    const d = twoPairs()
    d.flow('in_b', 'in_d')
    expect(crossed(onlyFlow(d.doc))).toEqual(['out b', 'out a', 'in c', 'in d'])
  })

  it('a flow crosses the boundaries that hold one of its two ends, and none that holds both', () => {
    const d = twoPairs()
    d.flow('in_a', 'in_b')
    expect(crossed(onlyFlow(d.doc))).toEqual(['in b'])
  })

  it('a flow between two shapes that stand in no boundary crosses none', () => {
    const d = twoPairs()
    d.shape('also_outside', 'ground', 1500, -3000)
    d.flow('outside', 'also_outside')
    expect(crossed(onlyFlow(d.doc))).toEqual([])
  })

  it('a line that wanders over a zone it has no end in crosses nothing', () => {
    const d = twoPairs()
    d.shape('far', 'ground', 6000, 0)
    const id = d.flow('outside', 'far')
    d.doc.edges[id].waypoints = [{ x: 0, z: 0 }, { x: 3000, z: 0 }]
    expect(crossed(onlyFlow(d.doc))).toEqual([])
  })

  it('a flow drawn to the frame of a boundary goes into it', () => {
    const d = twoPairs()
    d.flow('outside', 'b')
    expect(crossed(onlyFlow(d.doc))).toEqual(['in a', 'in b'])
  })

  it('a flow from a shape to the frame it stands in crosses nothing', () => {
    const d = twoPairs()
    d.flow('in_b', 'b')
    expect(crossed(onlyFlow(d.doc))).toEqual([])
  })

  it('a connector with an end that is not there is no flow', () => {
    const d = twoPairs()
    d.flow('in_b', 'nobody')
    d.flow('constructor', 'in_b')
    expect(readingOf(d.doc).flows).toEqual([])
  })
})

describe('the levels of trust a flow passes', () => {
  /** An outer boundary with an inner one, a shape in each and one outside; the inner one and its shape on the layer said. */
  function nested(innerLayer: ID): Made {
    const d = made(['data', 'services', 'outside'])
    d.zone('outer', 'services', [0, 0, 1200, 1200])
    d.zone('inner', innerLayer, [0, 0, 400, 400])
    d.shape('visitor', 'outside', 2000, 0)
    d.shape('service', 'services', 500, 0)
    d.shape('store', innerLayer, 0, 0)
    d.flow('visitor', 'service')
    d.flow('service', 'store')
    d.flow('store', 'visitor')
    return d
  }
  const crossings = (d: Made): string[][] => readingOf(d.doc).flows.map(crossed)

  it('the same drawing flat and with the inner boundary on a lower layer gives the same crossings', () => {
    const flat = made(['ground'])
    flat.zone('outer', 'ground', [0, 0, 1200, 1200])
    flat.zone('inner', 'ground', [0, 0, 400, 400])
    flat.shape('visitor', 'ground', 2000, 0)
    flat.shape('service', 'ground', 500, 0)
    flat.shape('store', 'ground', 0, 0)
    flat.flow('visitor', 'service')
    flat.flow('service', 'store')
    flat.flow('store', 'visitor')
    const expected = [['in outer'], ['in inner'], ['out inner', 'out outer']]
    expect(crossings(flat)).toEqual(expected)
    expect(crossings(nested('data'))).toEqual(expected)
  })

  it('the least trusted level stands on top: a flow to a lower layer falls into more trust, one to a higher layer climbs out', () => {
    expect(LEAST_TRUSTED_ON_TOP).toBe(true)
    const [down, further, up] = readingOf(nested('data').doc).flows
    expect(down).toMatchObject({ move: 'falls', trust: 'more', from: 'outside', to: 'services', past: [] })
    expect(further).toMatchObject({ move: 'falls', trust: 'more', from: 'services', to: 'data', past: [] })
    expect(up).toMatchObject({ move: 'climbs', trust: 'less', from: 'data', to: 'outside', past: ['services'] })
  })

  it('a flow between two shapes of one layer stays on its level', () => {
    const [, within] = readingOf(nested('services').doc).flows
    expect(within).toMatchObject({ move: 'stays', trust: 'same', from: 'services', to: 'services', past: [] })
  })

  it('a flow that skips levels names them in the order it passes them; a layer that holds no shape is no level', () => {
    const d = made(['vault', 'data', 'empty', 'services', 'outside'])
    d.shape('visitor', 'outside', 0, 0)
    d.shape('service', 'services', 0, 0)
    d.shape('store', 'data', 0, 0)
    d.shape('keys', 'vault', 0, 0)
    d.flow('visitor', 'keys')
    d.flow('keys', 'visitor')
    const [down, up] = readingOf(d.doc).flows
    expect(down.past).toEqual(['services', 'data'])
    expect(up.past).toEqual(['data', 'services'])
  })
})

describe('the main diagram and each diagram inside', () => {
  /** One boundary with one crossing at the top level, and one more of each within the inner diagram of the shape `held`. */
  function withInside(): ArchDocument {
    const main = made()
    main.zone('main_zone', 'ground', [0, 0, 600, 600])
    main.shape('held', 'ground', 0, 0)
    main.shape('free', 'ground', 2000, 0)
    main.flow('free', 'held')
    const inner = made()
    inner.zone('inner_zone', 'ground', [0, 0, 600, 600])
    inner.shape('deep', 'ground', 0, 0)
    inner.shape('loose', 'ground', 2000, 0)
    inner.flow('deep', 'loose')
    main.doc.nodes.held.explodesTo = 'inside'
    main.doc.diagrams = { inside: { ...contentOf(inner.doc), id: 'inside', name: 'Inside held' } }
    return main.doc
  }
  /** The same document while the diagram inside is the one on the stage. */
  function opened(doc: ArchDocument): ArchDocument {
    const { diagrams, ...root } = doc
    return { ...root, ...contentOf(diagrams!.inside), diagrams, openDiagramId: 'inside', trail: [{ ...contentOf(doc), diagramId: null, viaNodeId: 'held' }] }
  }
  const told = (doc: ArchDocument) => readingsOf(doc).map(({ diagramId, boundaries, flows }) => ({ diagramId, boundaries: boundaries.all, crossed: flows.map(crossed) }))
  const BOTH = [
    { diagramId: null, boundaries: ['main_zone'], crossed: [['in main_zone']] },
    { diagramId: 'inside', boundaries: ['inner_zone'], crossed: [['out inner_zone']] },
  ]

  it('each diagram is read by itself: the main one first, then the ones inside shapes', () => {
    expect(told(withInside())).toEqual(BOTH)
  })

  it('the answer is the same while a diagram inside is open', () => {
    expect(told(opened(withInside()))).toEqual(BOTH)
  })
})

describe('the shipped example of threats and fixes', () => {
  const drawing = threatsAndFixes()
  const nameOf = (id: ID): string => drawing.nodes[id].label.replace('\n', ' ')
  const { flows } = readingOf(drawing)

  it('two of its flows cross a boundary: the app’s and the dock’s request to the gateway', () => {
    const crossing = flows.filter((flow) => flow.crosses.length > 0).map((flow) => {
      const { source, target } = drawing.edges[flow.connector]
      return `${nameOf(source.nodeId)} to ${nameOf(target.nodeId)}: ${flow.crosses.map(({ boundary, way }) => `${way} ${nameOf(boundary)}`).join(', ')}`
    })
    expect(crossing).toEqual([
      "Rider's app to Gateway: in Trust boundary: the bike share's services",
      "Dock to Gateway: out Trust boundary: the street docks, in Trust boundary: the bike share's services",
    ])
  })

  it('every connector is read, and on its one layer every flow stays on its level', () => {
    expect(flows.map((flow) => flow.connector)).toEqual(Object.keys(drawing.edges))
    expect(new Set(flows.map((flow) => `${flow.move} ${flow.trust} ${flow.past.length}`))).toEqual(new Set(['stays same 0']))
  })
})

describe('a line that begins or ends at an Incident', () => {
  /** The kind of another shape of the Incident's own pack. */
  const EVIDENCE = 'incident-evidence'

  /** A trust boundary with a pump in it and, outside it, a shape of the kind given: a plain shape where none is. */
  function struck(outside?: string): Made {
    const d = made()
    d.zone('cell', 'ground', [0, 0, 1000, 1000])
    d.shape('pump', 'ground', 0, 0)
    d.shape('leak', 'ground', 3000, 0)
    if (outside !== undefined) d.doc.nodes.leak.concept = outside
    return d
  }

  const connectors = (drawing: ArchDocument): ID[] => readingOf(drawing).flows.map((flow) => flow.connector)

  it('is no flow of the reading, whichever of its ends the Incident is: into the boundary and out of it, nothing crosses', () => {
    const d = struck(INCIDENT)
    d.flow('leak', 'pump')
    d.flow('pump', 'leak')
    expect(readingOf(d.doc).flows).toEqual([])
  })

  it('the same line from a plain shape, and from the Evidence of the same pack, is a flow that goes into the boundary', () => {
    for (const outside of [undefined, EVIDENCE]) {
      const d = struck(outside)
      d.flow('leak', 'pump')
      expect(crossed(onlyFlow(d.doc)), outside).toEqual(['in cell'])
    }
  })

  it('leaves every other flow, and the boundaries, as they are read with a plain shape in the place of the Incident', () => {
    const read = (outside?: string) => {
      const d = struck(outside)
      d.shape('valve', 'ground', 200, 0)
      d.shape('yard', 'ground', 3000, 2000)
      for (const [from, to] of [['yard', 'pump'], ['leak', 'pump'], ['pump', 'valve'], ['valve', 'leak']]) d.flow(from, to)
      return readingOf(d.doc)
    }
    const [plain, withIncident] = [read(), read(INCIDENT)]
    expect(plain.flows.map((flow) => flow.connector)).toEqual(['yard>pump', 'leak>pump', 'pump>valve', 'valve>leak'])
    expect(withIncident.flows).toEqual([plain.flows[0], plain.flows[2]])
    expect(withIncident.boundaries.all).toEqual(plain.boundaries.all)
  })

  it('down from a layer of its own to the lowest layer is no flow that passes a level', () => {
    const d = notesOverLevels()
    expect(connectors(d.doc)).toEqual(['api>store', 'note>store'])
    d.doc.nodes.note.concept = INCIDENT
    expect(connectors(d.doc)).toEqual(['api>store'])
  })

  it('is left out of the reading of a diagram inside a shape as well', () => {
    const [main, inner] = [struck(), struck(INCIDENT)]
    for (const d of [main, inner]) d.flow('leak', 'pump')
    main.doc.nodes.pump.explodesTo = 'within'
    main.doc.diagrams = { within: { ...contentOf(inner.doc), id: 'within', name: 'Within the pump' } }
    expect(readingsOf(main.doc).map(({ diagramId, flows }) => [diagramId, flows.length])).toEqual([[null, 1], ['within', 0]])
  })

  /** The lines of one diagram that begin or end at an Incident. */
  const atAnIncident = ({ nodes, edges }: Pick<ArchDocument, 'nodes' | 'edges'>): ID[] =>
    Object.values(edges).filter(({ source, target }) => [source.nodeId, target.nodeId].some((end) => Object.hasOwn(nodes, end) && nodes[end].concept === INCIDENT)).map(({ id }) => id)

  const security = SAMPLES.filter(({ category }) => category === 'security').map(({ id }) => id)

  it('stands in none of the six examples that the tab Security showed before the rule: each is read as it was', () => {
    const six = ['threats-and-fixes', 'threats-in-layers', 'threats-by-trust', 'attack-tree', 'data-flows', 'ride-request']
    expect(security).toEqual(expect.arrayContaining(six))
    expect(six.flatMap((id) => drawingsOf(loadSample(id)!).flatMap(({ content }) => atAnIncident(content)))).toEqual([])
  })

  it('in every example of the tab Security nothing else is left out: the flows are those read with each Incident as a plain shape, but for the lines at one', () => {
    for (const id of security) {
      for (const { diagramId, content, reading } of drawingsOf(loadSample(id)!)) {
        const left = new Set(atAnIncident(content))
        const nodes = Object.fromEntries(Object.entries(content.nodes).map(([shape, node]) => [shape, node.concept === INCIDENT ? { ...node, concept: undefined } : node]))
        const plain = readingOf({ ...content, nodes })
        expect(reading.flows, `${id}, ${diagramId ?? 'the main diagram'}`).toEqual(plain.flows.filter((flow) => !left.has(flow.connector)))
      }
    }
  })
})

describe('the cost of the reading', () => {
  /** A drawing of so many shapes: one in twenty is a boundary, nested in fours; the rest stand in them, each with a flow to the next. */
  function many(shapes: number): ArchDocument {
    const d = made(['low', 'ground'])
    const zones = shapes / 20
    for (let at = 0; at < zones; at++) d.zone(`z${at}`, at % 2 ? 'low' : 'ground', [Math.floor(at / 4) * 3000, 0, 2000 - (at % 4) * 400, 2000 - (at % 4) * 400])
    const rest = shapes - zones
    for (let at = 0; at < rest; at++) d.shape(`s${at}`, at % 2 ? 'low' : 'ground', Math.floor((at % zones) / 4) * 3000, 0)
    for (let at = 0; at < rest; at++) d.flow(`s${at}`, `s${(at + 1) % rest}`)
    return d.doc
  }

  it('reads 1,000 shapes: 50 boundaries nested in fours and 950 flows, every one of which changes its level', () => {
    const { boundaries, flows } = readingOf(many(1000))
    expect(boundaries.all).toHaveLength(50)
    expect(boundaries.around('z3')).toEqual(['z0', 'z1', 'z2'])
    expect(flows).toHaveLength(950)
    expect(flows.filter((flow) => flow.move === 'stays')).toHaveLength(0)
    expect(flows.filter((flow) => flow.crosses.length > 0)).toHaveLength(950)
  })

  itByTheClock('1,000 shapes take under forty times what 100 take', () => {
    const timeOf = (doc: ArchDocument, runs: number): number => quickestOf(runs, () => readingOf(doc), steadyMs)
    const tenth = timeOf(many(100), 20)
    const whole = timeOf(many(1000), 5)
    expect(whole).toBeLessThan(Math.max(tenth, 1) * 40)
  })
})

describe('a trust boundary drawn as a line in the reading', () => {
  /** The boundary "dc" with "api" in it; outside it "shop" and "desk" in one row, the line "wall" between "dc" and "shop" and the line "edge" between "shop" and "desk". */
  function divided(): Made {
    const d = made(['ground', 'top'])
    d.zone('dc', 'ground', [0, 0, 1000, 1000])
    d.shape('api', 'ground', 0, 0)
    d.shape('shop', 'ground', 2000, 0)
    d.shape('desk', 'ground', 3000, 0)
    lineIn(d, 'edge', 'ground', 2500, 0)
    lineIn(d, 'wall', 'ground', 1500, 0)
    return d
  }
  const flowsCrossed = (d: Made): string[][] => readingOf(d.doc).flows.map(crossed)

  it('is named with the lines of its diagram in the order of the file, apart from the zones, which alone hold shapes', () => {
    const reading = readingOf(divided().doc)
    expect(reading.lines).toEqual(['edge', 'wall'])
    expect(reading.boundaries.all).toEqual(['dc'])
    expect(readingOf(made().doc).lines).toEqual([])
  })

  it('is crossed "over" by a flow whose two ends stand on its two sides: after the zones that the flow leaves and enters, in the order in which it meets the lines', () => {
    const d = divided()
    d.flow('api', 'desk')
    d.flow('desk', 'api')
    d.flow('shop', 'desk')
    d.flow('api', 'api')
    expect(flowsCrossed(d)).toEqual([['out dc', 'over wall', 'over edge'], ['in dc', 'over edge', 'over wall'], ['over edge'], []])
  })

  it('is not crossed by a flow from its layer to another: such a flow is read by its levels as before', () => {
    const d = divided()
    d.shape('above', 'top', 3000, 0)
    d.flow('shop', 'above')
    const flow = onlyFlow(d.doc)
    expect(crossed(flow)).toEqual([])
    expect(flow.move).toBe('climbs')
  })

  it('is read in each diagram inside a shape under the one count of steps', () => {
    const main = divided()
    const inner = divided()
    inner.flow('shop', 'desk')
    main.doc.nodes.api.explodesTo = 'inside'
    main.doc.diagrams = { inside: { ...contentOf(inner.doc), id: 'inside', name: 'Inside api' } }
    expect(readingsOf(main.doc).map((reading) => [reading.diagramId, reading.lines, reading.flows.map(crossed)])).toEqual([
      [null, ['edge', 'wall'], []],
      ['inside', ['edge', 'wall'], [['over edge']]],
    ])
  })
})
