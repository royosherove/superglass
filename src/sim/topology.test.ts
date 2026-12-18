import { describe, expect, it } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { counted } from '../geometry/testing/sankeys'
import { createLayer } from '../model/defaults'
import { resolveEdgeFactory } from '../model/factory'
import type { ArchDocument, LinkRole } from '../model/types'
import { loadSample } from '../samples'
import { docOf, straightRoutes } from './testkit'
import { assembleTopology, buildTopology, closedShapes, EMPTY_TOPOLOGY, FLOW_LIMITS } from './topology'

describe('assembleTopology', () => {
  it('lists connectors per shape in the order given and leaves untouched shapes out', () => {
    const topo = assembleTopology(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'lonely' }],
      [
        { id: 'ab', from: 'a', to: 'b', length: 100 },
        { id: 'ac', from: 'a', to: 'c', length: 100 },
        { id: 'bc', from: 'b', to: 'c', length: 100 },
      ],
    )
    expect([...topo.nodes.keys()]).toEqual(['a', 'b', 'c'])
    expect(topo.nodes.get('a')!.out).toEqual(['ab', 'ac'])
    expect(topo.nodes.get('c')!.in).toEqual(['ac', 'bc'])
    expect(topo.nodes.has('lonely')).toBe(false)
  })

  it('resolves auto roles from the connectors', () => {
    const topo = assembleTopology(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      [
        { id: 'ab', from: 'a', to: 'b', length: 100 },
        { id: 'bc', from: 'b', to: 'c', length: 100 },
      ],
    )
    expect(topo.nodes.get('a')!.role).toBe('source')
    expect(topo.nodes.get('b')!.role).toBe('process')
    expect(topo.nodes.get('c')!.role).toBe('sink')
    expect(topo.sources).toEqual(['a'])
  })

  it('keeps explicit roles whatever the connectors say', () => {
    const topo = assembleTopology(
      [
        { id: 'a', role: 'process' },
        { id: 'b', role: 'source' },
        { id: 'c', role: 'sink' },
        { id: 'd' },
      ],
      [
        { id: 'ab', from: 'a', to: 'b', length: 100 },
        { id: 'bc', from: 'b', to: 'c', length: 100 },
        { id: 'cd', from: 'c', to: 'd', length: 100 },
      ],
    )
    expect(topo.nodes.get('a')!.role).toBe('process')
    expect(topo.nodes.get('b')!.role).toBe('source')
    expect(topo.nodes.get('c')!.role).toBe('sink')
    expect(topo.sources).toEqual(['b'])
  })

  it('does not count a source that cannot emit', () => {
    const silent = assembleTopology(
      [{ id: 'a', rate: 0 }, { id: 'b' }],
      [{ id: 'ab', from: 'a', to: 'b', length: 100 }],
    )
    expect(silent.nodes.get('a')!.role).toBe('source')
    expect(silent.sources).toEqual([])

    const deadEnd = assembleTopology(
      [{ id: 'a' }, { id: 'b', role: 'source' }],
      [{ id: 'ab', from: 'a', to: 'b', length: 100 }],
    )
    expect(deadEnd.sources).toEqual(['a'])
  })

  it('drops connectors that cannot carry data', () => {
    const topo = assembleTopology(
      [{ id: 'a' }, { id: 'b' }],
      [
        { id: 'ghost', from: 'a', to: 'missing', length: 100 },
        { id: 'still', from: 'a', to: 'b', length: 100, speed: 0 },
        { id: 'broken', from: 'a', to: 'b', length: Number.NaN },
        { id: 'ok', from: 'a', to: 'b', length: 100 },
        { id: 'ok', from: 'b', to: 'a', length: 50 },
      ],
    )
    expect([...topo.edges.keys()]).toEqual(['ok'])
    expect(topo.edges.get('ok')!.from).toBe('a')
  })

  it('makes every number safe', () => {
    const topo = assembleTopology(
      [
        { id: 'a', rate: 1e9, delay: -4, routing: 'sideways' as never },
        { id: 'b', rate: Number.NaN, delay: Number.POSITIVE_INFINITY },
      ],
      [{ id: 'ab', from: 'a', to: 'b', length: -5, speed: 1e12, weight: -2, size: 0 }],
      { speed: -3, maxPackets: 1e9, seed: Number.NaN },
    )
    const a = topo.nodes.get('a')!
    expect(a.rate).toBe(FLOW_LIMITS.maxRate)
    expect(a.delay).toBe(0)
    expect(a.routing).toBe('random')
    const b = topo.nodes.get('b')!
    expect(b.rate).toBe(0.6)
    expect(b.delay).toBe(0.3)
    const ab = topo.edges.get('ab')!
    expect(ab.length).toBe(0)
    expect(ab.speed).toBe(FLOW_LIMITS.maxEdgeSpeed)
    expect(ab.weight).toBe(0)
    expect(ab.size).toBe(FLOW_LIMITS.minPacketSize)
    expect(topo.speed).toBe(0)
    expect(topo.maxPackets).toBe(FLOW_LIMITS.maxPackets)
    expect(topo.seed).toBe(1)
  })

  it('uses the document defaults when settings are missing', () => {
    expect(EMPTY_TOPOLOGY.speed).toBe(1)
    expect(EMPTY_TOPOLOGY.maxPackets).toBe(400)
    expect(EMPTY_TOPOLOGY.seed).toBe(1)
    expect(EMPTY_TOPOLOGY.nodes.size).toBe(0)
  })
})

describe('closed loops', () => {
  it('starts a loop nothing feeds from its top-left shape', () => {
    const topo = assembleTopology(
      [
        { id: 'server', x: 300, z: 0 },
        { id: 'client', x: 0, z: 0 },
      ],
      [
        { id: 'request', from: 'client', to: 'server', length: 300 },
        { id: 'reply', from: 'server', to: 'client', length: 300 },
      ],
    )
    expect(topo.nodes.get('client')!.role).toBe('source')
    expect(topo.nodes.get('server')!.role).toBe('process')
    expect(topo.sources).toEqual(['client'])
  })

  it('prefers a person, then the shape with the fewest connectors coming in', () => {
    const withPerson = assembleTopology(
      [
        { id: 'app', x: 0 },
        { id: 'user', x: 500, kind: 'actor' },
      ],
      [
        { id: 'e1', from: 'user', to: 'app', length: 100 },
        { id: 'e2', from: 'app', to: 'user', length: 100 },
      ],
    )
    expect(withPerson.sources).toEqual(['user'])

    const ring = assembleTopology(
      [
        { id: 'hub', x: 0 },
        { id: 'left', x: 100 },
        { id: 'right', x: 200 },
      ],
      [
        { id: 'e1', from: 'left', to: 'hub', length: 100 },
        { id: 'e2', from: 'right', to: 'hub', length: 100 },
        { id: 'e3', from: 'hub', to: 'left', length: 100 },
        { id: 'e4', from: 'hub', to: 'right', length: 100 },
      ],
    )
    expect(ring.sources).toEqual(['left'])
  })

  it('leaves a loop alone when something feeds it or it already has a source', () => {
    const fed = assembleTopology(
      [{ id: 'in' }, { id: 'a' }, { id: 'b' }],
      [
        { id: 'e0', from: 'in', to: 'a', length: 100 },
        { id: 'e1', from: 'a', to: 'b', length: 100 },
        { id: 'e2', from: 'b', to: 'a', length: 100 },
      ],
    )
    expect(fed.sources).toEqual(['in'])
    expect(fed.nodes.get('a')!.role).toBe('process')

    const explicit = assembleTopology(
      [{ id: 'a' }, { id: 'b', role: 'source' }],
      [
        { id: 'e1', from: 'a', to: 'b', length: 100 },
        { id: 'e2', from: 'b', to: 'a', length: 100 },
      ],
    )
    expect(explicit.sources).toEqual(['b'])
    expect(explicit.nodes.get('a')!.role).toBe('process')
  })

  it('never overrides a role the user chose', () => {
    const topo = assembleTopology(
      [
        { id: 'a', role: 'process' },
        { id: 'b', role: 'sink' },
      ],
      [
        { id: 'e1', from: 'a', to: 'b', length: 100 },
        { id: 'e2', from: 'b', to: 'a', length: 100 },
      ],
    )
    expect(topo.sources).toEqual([])
    expect(topo.nodes.get('a')!.role).toBe('process')
    expect(topo.nodes.get('b')!.role).toBe('sink')
  })

  it('handles a self-connected shape and a very long chain', () => {
    const self = assembleTopology([{ id: 'a' }], [{ id: 'loop', from: 'a', to: 'a', length: 50 }])
    expect(self.sources).toEqual(['a'])

    const n = 20000
    const nodes = Array.from({ length: n }, (_, i) => ({ id: `n${i}` }))
    const edges = Array.from({ length: n - 1 }, (_, i) => ({ id: `e${i}`, from: `n${i}`, to: `n${i + 1}`, length: 10 }))
    const chain = assembleTopology(nodes, edges)
    expect(chain.sources).toEqual(['n0'])
    expect(chain.nodes.get(`n${n - 1}`)!.role).toBe('sink')
  })
})

describe('closedShapes', () => {
  const edge = (id: string, weight?: number) => ({ id, from: id[0], to: id[1], length: 100, weight })
  const closed = (nodes: Parameters<typeof assembleTopology>[0], edges: Parameters<typeof assembleTopology>[1]) =>
    [...closedShapes(assembleTopology(nodes, edges))].sort()

  it('finds nothing in a diagram whose every path ends somewhere', () => {
    expect(closed([{ id: 'a' }, { id: 'b' }, { id: 'c' }], [edge('ab'), edge('bc')])).toEqual([])
    expect(closedShapes(EMPTY_TOPOLOGY).size).toBe(0)
  })

  it('finds a pair that is fed from outside, and whatever leads only to it', () => {
    // s → a ⇄ b: nothing that leaves s ever gets anywhere it could stay.
    expect(closed([{ id: 's' }, { id: 'a' }, { id: 'b' }], [edge('sa'), edge('ab'), edge('ba')])).toEqual(['a', 'b', 's'])
    // With a second way from s that ends, s is no longer among them; the pair still is.
    expect(
      closed([{ id: 's' }, { id: 'a' }, { id: 'b' }, { id: 'x' }], [edge('sa'), edge('ab'), edge('ba'), edge('sx')]),
    ).toEqual(['a', 'b'])
  })

  it('leaves a loop with a way out alone, wherever on the loop the way out is', () => {
    const nodes = [{ id: 's' }, { id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'x' }]
    expect(closed(nodes, [edge('sa'), edge('ab'), edge('bc'), edge('ca'), edge('bx')])).toEqual([])
  })

  it('counts a sink as a place to end, even one that has a way out', () => {
    expect(closed([{ id: 'a', role: 'source' }, { id: 'b', role: 'sink' }], [edge('ab'), edge('ba')])).toEqual([])
  })

  it('does not take a connector that the routing never picks for a way out', () => {
    const nodes = [{ id: 's' }, { id: 'a' }, { id: 'b' }, { id: 'x' }]
    const loop = [edge('sa'), edge('ab'), edge('ba', 1)]
    expect(closed(nodes, [...loop, edge('bx', 0)])).toEqual(['a', 'b', 's'])
    // Taking turns or copying onto every connector does use it; so does 'random' when every weight is zero.
    const turns = nodes.map((n) => (n.id === 'b' ? { ...n, routing: 'roundRobin' as const } : n))
    expect(closed(turns, [...loop, edge('bx', 0)])).toEqual([])
    expect(closed(nodes, [edge('sa'), edge('ab'), edge('ba', 0), edge('bx', 0)])).toEqual([])
    // A shape's only connector is taken whatever its weight.
    expect(closed([{ id: 'a' }, { id: 'x' }], [edge('ax', 0)])).toEqual([])
  })
})

describe('buildTopology', () => {
  const sample = () =>
    docOf(
      [
        { id: 'a', x: 0, label: 'Client' },
        { id: 'b', x: 300, kind: 'diamond', sim: { routing: 'roundRobin', delay: 1.5 } },
        { id: 'c', x: 600, kind: 'cylinder' },
        { id: 'alone', x: 900 },
      ],
      [
        { id: 'ab', source: 'a', target: 'b', flow: { speed: 120, weight: 3, size: 9 } },
        { id: 'bc', source: 'b', target: 'c', style: { color: '#e5383b' } },
      ],
    )

  it('reads shapes, connectors, lengths and settings from the document', () => {
    const doc = sample()
    doc.settings.sim = { speed: 2, maxPackets: 50, seed: 9, showCounters: false }
    const topo = buildTopology(doc, straightRoutes(doc))
    expect([...topo.nodes.keys()]).toEqual(['a', 'b', 'c'])
    expect(topo.sources).toEqual(['a'])
    const ab = topo.edges.get('ab')!
    expect(ab).toMatchObject({ from: 'a', to: 'b', length: 300, speed: 120, weight: 3, size: 9 })
    const b = topo.nodes.get('b')!
    expect(b).toMatchObject({ role: 'process', routing: 'roundRobin', delay: 1.5 })
    expect(topo).toMatchObject({ speed: 2, maxPackets: 50, seed: 9 })
  })

  it('colours packets like their connector unless the flow says otherwise', () => {
    const doc = sample()
    doc.edges.ab.flow = { ...doc.edges.ab.flow, color: '#12a89b' }
    const topo = buildTopology(doc, straightRoutes(doc))
    expect(topo.edges.get('ab')!.color).toBe('#12a89b')
    expect(topo.edges.get('bc')!.color).toBe('#e5383b')
    doc.edges.bc.style.color = 'auto'
    doc.settings.background = '#ffffff'
    expect(buildTopology(doc, straightRoutes(doc)).edges.get('bc')!.color).toBe('#16181d')
  })

  it('skips connectors with flow turned off, and re-reads roles without them', () => {
    const doc = sample()
    doc.edges.ab.flow = { enabled: false }
    const topo = buildTopology(doc, straightRoutes(doc))
    expect([...topo.edges.keys()]).toEqual(['bc'])
    expect([...topo.nodes.keys()]).toEqual(['b', 'c'])
    expect(topo.sources).toEqual(['b'])
  })

  it('skips connectors that touch a hidden layer', () => {
    const doc = sample()
    const upper = createLayer('Upper', 1, 'l_upper')
    doc.layers.push(upper)
    doc.nodes.c.layerId = upper.id
    expect(buildTopology(doc, straightRoutes(doc)).edges.size).toBe(2)
    upper.visible = false
    const topo = buildTopology(doc, straightRoutes(doc))
    expect([...topo.edges.keys()]).toEqual(['ab'])
    expect(topo.nodes.get('b')!.role).toBe('sink')
  })

  it('skips connectors that have no route', () => {
    const doc = sample()
    const routes = straightRoutes(doc)
    routes.delete('bc')
    expect([...buildTopology(doc, routes).edges.keys()]).toEqual(['ab'])
  })

  it('orders shapes as in the document, not as connectors were drawn', () => {
    const doc = docOf(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      [
        { id: 'cb', source: 'c', target: 'b' },
        { id: 'ab', source: 'a', target: 'b' },
      ],
    )
    const topo = buildTopology(doc, straightRoutes(doc))
    expect([...topo.nodes.keys()]).toEqual(['a', 'b', 'c'])
    expect(topo.sources).toEqual(['a', 'c'])
  })
})

describe('the cost of a drawing with no Sankey', () => {
  it('reads the shapes and the connectors of such a drawing as often as before a Sankey could play', () => {
    const doc = docOf(
      [{ id: 'a' }, { id: 'b', x: 300 }, { id: 'c', x: 600 }, { id: 'alone', x: 900 }],
      [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }],
    )
    const routes = straightRoutes(doc)
    const [nodes, edges] = [counted(doc.nodes), counted(doc.edges)]
    buildTopology({ ...doc, nodes: nodes.table, edges: edges.table }, routes)
    // Measured before the run read a Sankey: every run of the app builds its graph on this road.
    expect([nodes.reads(), edges.reads()]).toEqual([13, 5])
  })
})

describe('the reference drawing in Basic (docs/design/ai-factory-spec.md, 7.4 and 16, check 26)', () => {
  const ROLE_WORDS: Record<LinkRole, string> = { flow: 'a hand-off', call: 'a call', uses: 'a use', link: 'a relation' }

  /**
   * Every connector whose place in the flow graph is not what its role asks for, one line each. The graph is
   * built as it always was, from `flow.enabled` and from nothing of the factory: a connector made in AI factory,
   * and every connector of an example, has its data flow as `connectDefaults` gives its role, on for a hand-off
   * and a call and off for a use and a relation. A line here is a connector that was not drawn so.
   */
  function drawnOtherwise(doc: ArchDocument): string[] {
    const topology = buildTopology(doc, getRoutes(doc))
    const wrong: string[] = []
    for (const edge of Object.values(doc.edges)) {
      const role = resolveEdgeFactory(doc, edge).role
      const carries = role === 'flow' || role === 'call'
      if (topology.edges.has(edge.id) === carries) continue
      const from = doc.nodes[edge.source.nodeId]?.label || edge.source.nodeId
      const to = doc.nodes[edge.target.nodeId]?.label || edge.target.nodeId
      const flow = edge.flow?.enabled === false ? 'off' : 'on'
      wrong.push(`${from} -> ${to} (${edge.id}) reads as ${ROLE_WORDS[role]} and has its data flow ${flow}`)
    }
    return wrong
  }

  it('sends packets along every hand-off and every call of "Agent platform 2027", and along no use and no relation', () => {
    const doc = loadSample('agent-platform-2027')!
    expect(doc).not.toBeNull()
    // Every layer is on the stage as the example opens: a connector that is not in the graph is one whose data flow is off.
    expect(doc.layers.every((layer) => layer.visible)).toBe(true)
    const roles = Object.values(doc.edges).map((edge) => resolveEdgeFactory(doc, edge).role)
    // The drawing has all four, or this would hold of nothing.
    for (const role of ['flow', 'call', 'uses', 'link'] as const) expect(roles).toContain(role)
    expect(drawnOtherwise(doc)).toEqual([])
  })

  it('goes by data flow and by nothing of the factory: a use whose data flow is left on is in the graph', () => {
    const doc = loadSample('agent-platform-2027')!
    const use = Object.values(doc.edges).find((edge) => resolveEdgeFactory(doc, edge).role === 'uses')!
    expect(use).toBeDefined()
    use.flow = { ...use.flow, enabled: true }
    const lines = drawnOtherwise(doc)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain(`(${use.id}) reads as a use and has its data flow on`)
  })

  it('reads no role that is stored on a connector either: what it is said to be changes nothing, its data flow everything', () => {
    const doc = loadSample('agent-platform-2027')!
    const inGraph = (id: string): boolean => buildTopology(doc, getRoutes(doc)).edges.has(id)
    const edges = Object.values(doc.edges)
    // A hand-off, its data flow on: in the graph whatever role is written on it.
    const handOff = edges.find((edge) => resolveEdgeFactory(doc, edge).role === 'flow' && edge.flow?.enabled !== false)!
    expect(handOff).toBeDefined()
    // A use, its data flow off as the app draws it: out of the graph whatever role is written on it.
    const use = edges.find((edge) => resolveEdgeFactory(doc, edge).role === 'uses' && edge.flow?.enabled === false)!
    expect(use).toBeDefined()
    for (const role of ['uses', 'link', 'call', 'flow'] as const) {
      handOff.factory = { ...handOff.factory, role }
      use.factory = { ...use.factory, role }
      expect(inGraph(handOff.id), `stored as ${ROLE_WORDS[role]}, data flow on`).toBe(true)
      expect(inGraph(use.id), `stored as ${ROLE_WORDS[role]}, data flow off`).toBe(false)
    }
  })
})
