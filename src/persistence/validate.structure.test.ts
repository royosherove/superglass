import { describe, expect, it } from 'vitest'
import { createFromOps } from '../api/ops'
import { getRoutes } from '../geometry/routing'
import { LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { at, clone, expectSound, full, FULL, handwritten } from './testing/documents'
import type { Raw } from './testing/documents'

/** `parseDocument` on how a document hangs together: ids, references, collections, unknown properties. */

describe('parseDocument makes ids unique, usable strings', () => {
  it('names items that have no id, without colliding with ids used later in the file', () => {
    const input = handwritten({
      nodes: [
        { kind: 'box', label: 'first', position: { x: 0, z: 0 } },
        { id: 'n_1', kind: 'box', label: 'second', position: { x: 0, z: 0 } },
        { id: 'n_2', kind: 'box', label: 'third', position: { x: 0, z: 0 } },
      ],
    })
    const { doc, warnings } = expectSound(input)
    expect(Object.values(doc.nodes).map((n) => [n.id, n.label])).toEqual([
      ['n_3', 'first'],
      ['n_1', 'second'],
      ['n_2', 'third'],
    ])
    expect(warnings).toContain('Shapes were stored as a list instead of by id; converted.')
    expect(warnings).toContain('A shape had no id; named it "n_3".')
  })

  it('renames the second of two items that share an id; references keep pointing at the first', () => {
    const input = handwritten({
      layers: [
        { id: 'l_1', name: 'One', visible: true, locked: false, color: '#5b8cff' },
        { id: 'l_1', name: 'Two', visible: true, locked: false, color: '#5b8cff' },
      ],
      nodes: [
        { id: 'a', layerId: 'l_1', kind: 'box', label: 'first a', position: { x: 0, z: 0 } },
        { id: 'a', layerId: 'l_1', kind: 'box', label: 'second a', position: { x: 0, z: 0 } },
        { id: 'b', layerId: 'l_1', kind: 'box', label: 'b', position: { x: 0, z: 0 } },
      ],
      edges: [{ id: 'e', source: { nodeId: 'a', side: 'auto' }, target: { nodeId: 'b', side: 'auto' }, routing: 'straight', label: '' }],
    })
    const { doc, warnings } = expectSound(input)
    expect(doc.layers.map((l) => [l.id, l.name])).toEqual([
      ['l_1', 'One'],
      ['l_2', 'Two'],
    ])
    expect(Object.values(doc.nodes).map((n) => [n.id, n.label])).toEqual([
      ['a', 'first a'],
      ['n_1', 'second a'],
      ['b', 'b'],
    ])
    expect(doc.edges.e.source.nodeId).toBe('a')
    expect(Object.values(doc.nodes).every((n) => n.layerId === 'l_1')).toBe(true)
    expect(warnings).toContain('Two layers shared the id "l_1"; renamed the second one "l_2".')
    expect(warnings).toContain('Two shapes shared the id "a"; renamed the second one "n_1".')
  })

  it('replaces ids that cannot be used, and references follow the shape to its new id', () => {
    const input = handwritten({
      layers: [{ id: 'main layer', name: 'Main', visible: true, locked: false, color: '#5b8cff' }],
      groundLayerId: 'main layer',
      nodes: {
        'API <Gateway>': { layerId: 'main layer', kind: 'hexagon', label: 'Gateway', position: { x: 0, z: 0 } },
        'orders db': { layerId: 'main layer', kind: 'cylinder', label: 'Orders', position: { x: 300, z: 0 } },
      },
      edges: {
        'gw -> db': { source: { nodeId: 'API <Gateway>', side: 'e' }, target: { nodeId: 'orders db', side: 'w' }, routing: 'straight', label: 'reads' },
      },
    })
    const { doc, warnings } = expectSound(input)
    expect(doc.layers[0].id).toBe('l_1')
    expect(doc.groundLayerId).toBe('l_1')
    expect(Object.values(doc.nodes).map((n) => [n.id, n.label, n.layerId])).toEqual([
      ['n_1', 'Gateway', 'l_1'],
      ['n_2', 'Orders', 'l_1'],
    ])
    expect(Object.values(doc.edges)).toHaveLength(1)
    expect(doc.edges.e_1).toMatchObject({ source: { nodeId: 'n_1', side: 'e' }, target: { nodeId: 'n_2', side: 'w' }, label: 'reads' })
    expect(warnings).toContain('The shape id "API <Gateway>" cannot be used; renamed it "n_1".')
    expect(warnings).toContain('The layer id "main layer" cannot be used; renamed it "l_1".')
  })

  it('reads numeric ids as text', () => {
    const input = handwritten({
      nodes: [
        { id: 1, layerId: 'l_1', kind: 'box', label: 'one', position: { x: 0, z: 0 } },
        { id: 2, layerId: 'l_1', kind: 'box', label: 'two', position: { x: 0, z: 0 } },
      ],
      edges: [{ id: 12, source: { nodeId: 1, side: 'auto' }, target: { nodeId: 2, side: 'auto' }, routing: 'straight', label: '' }],
    })
    const { doc, warnings } = expectSound(input)
    expect(Object.keys(doc.nodes)).toEqual(['1', '2'])
    expect(doc.nodes['1'].id).toBe('1')
    expect(doc.edges['12'].source.nodeId).toBe('1')
    expect(warnings).toContain('Shape "1": its id was a number; read as text.')
  })

  it('goes by the key when a shape is stored under one id and claims another', () => {
    const input = handwritten()
    at(input, 'nodes', 'a').id = 'not_a'
    input.edges = { e: { source: { nodeId: 'a', side: 'auto' }, target: { nodeId: 'b', side: 'auto' }, routing: 'straight', label: '' } }
    const { doc, warnings } = expectSound(input)
    expect(doc.nodes.a.id).toBe('a')
    expect(doc.nodes).not.toHaveProperty('not_a')
    expect(doc.edges.e.source.nodeId).toBe('a')
    expect(warnings).toContain('Shape "a": its "id" said "not_a"; kept "a".')
  })

  it('does not let a reference find a shape that was merely given that name here', () => {
    // The nameless shape becomes n_1. The connector points at an "n_1" that was never in the file.
    const input = handwritten({
      nodes: [
        { kind: 'box', label: 'nameless', position: { x: 0, z: 0 } },
        { id: 'b', kind: 'box', label: 'b', position: { x: 0, z: 0 } },
      ],
      edges: [{ id: 'e', source: { nodeId: 'n_1', side: 'auto' }, target: { nodeId: 'b', side: 'auto' }, routing: 'straight', label: '' }],
    })
    const { doc, warnings } = expectSound(input)
    expect(doc.nodes.n_1.label).toBe('nameless')
    expect(doc.edges).toEqual({})
    expect(warnings).toContain('Connector "e" was removed: its source shape "n_1" does not exist.')
  })

  it('keeps "root" for the main diagram: one inside a shape of that id gets another, and its shape still leads to it', () => {
    const input = handwritten({
      nodes: { mill: { id: 'mill', kind: 'box', label: 'Mill', position: { x: 0, z: 0 }, explodesTo: 'root' } },
      diagrams: { root: { id: 'root', name: 'Inside the mill', nodes: { sieve: { id: 'sieve', kind: 'box', label: 'Sieve', position: { x: 0, z: 0 } } } } },
    })
    const { doc, warnings } = expectSound(input)
    expect(Object.keys(doc.diagrams ?? {})).toEqual(['g_1'])
    expect(doc.diagrams?.g_1).toMatchObject({ id: 'g_1', name: 'Inside the mill', nodes: { sieve: { label: 'Sieve' } } })
    expect(Object.values(doc.nodes).map(({ explodesTo }) => explodesTo)).toEqual(['g_1'])
    expect(warnings).toContain('The diagram id "root" cannot be used; renamed it "g_1".')
    // Read once, it is a file like any other.
    expect(parseDocument(serializeDocument(doc))).toMatchObject({ warnings: [], doc: { diagrams: { g_1: { id: 'g_1' } } } })
  })

  it('opens a file whose shape and diagram are only named "root" as it was written', () => {
    const made = createFromOps('root', [{ op: 'addShape', id: 'root', label: 'root' }, { op: 'createSubDiagram', shape: 'root', name: 'root' }]).doc
    const { doc, warnings } = parseDocument(serializeDocument(made))
    expect(warnings).toEqual([])
    expect(doc.nodes.root.explodesTo).toBe('g1')
    expect(doc.diagrams?.g1.name).toBe('root')
  })

  it('gives the diagram itself a usable id', () => {
    for (const id of ['has spaces', '', 17.5, {}, '__proto__', 'x'.repeat(81)]) {
      const { doc } = expectSound(handwritten({ id }))
      expect(typeof id === 'number' ? doc.id : doc.id).toMatch(typeof id === 'number' ? /^17\.5$/ : /^d_[a-z0-9]{8}$/)
    }
  })
})

describe('parseDocument checks connectors, bend points and saved views', () => {
  function withEdges(edges: unknown) {
    return expectSound(handwritten({ edges }))
  }
  const end = (nodeId: unknown, side = 'auto') => ({ nodeId, side })

  it('drops connectors whose ends are missing, and keeps one that starts and ends on the same shape', () => {
    const { doc, warnings } = withEdges({
      ok: { source: end('a'), target: end('b'), routing: 'straight', label: '' },
      loop: { source: end('a'), target: end('a') },
      dangling: { source: end('a'), target: end('zzz') },
      headless: { target: end('b') },
      tailless: { source: end('a'), target: {} },
      typed: { source: end(['a']), target: end('b') },
      inherited: { source: end('constructor'), target: end('b') },
    })
    expect(Object.keys(doc.edges)).toEqual(['ok', 'loop'])
    expect(doc.edges.loop).toMatchObject({ source: { nodeId: 'a', side: 'auto' }, target: { nodeId: 'a', side: 'auto' } })
    expect(warnings).toEqual([
      'Shape "a": filled in the missing "lift", "size", "rotation" and "style".',
      'Shape "b": filled in the missing "lift", "size", "rotation" and "style".',
      'Connector "ok": filled in the missing "style".',
      'Connector "loop": filled in the missing "routing", "label" and "style".',
      'Connector "dangling" was removed: its target shape "zzz" does not exist.',
      'Connector "headless" was removed: it has no source shape.',
      'Connector "tailless" was removed: it has no target shape.',
      'Connector "typed" was removed: its source was a list, not the id of a shape.',
      'Connector "inherited" was removed: its source shape "constructor" does not exist.',
    ])
  })

  it('keeps a loop on a zone, with no word but what it filled in, and the loop is drawn round the zone', () => {
    const team = { layerId: 'l_1', kind: 'zone', label: 'Team', position: { x: 0, z: 400 }, size: { width: 320, depth: 240, height: 4 } }
    const { doc, warnings } = expectSound(handwritten({ nodes: { team }, edges: { loop: { source: end('team'), target: end('team') } } }))
    expect(doc.edges.loop).toMatchObject({ source: { nodeId: 'team' }, target: { nodeId: 'team' } })
    expect(warnings.filter((warning) => warning.includes('"loop"'))).toEqual(['Connector "loop": filled in the missing "routing", "label" and "style".'])
    const route = getRoutes(doc).get('loop')!
    // Out of one side, round the corner and in at the next: longer than the way from the middle of a side to the corner.
    expect(route.points.length).toBeGreaterThan(2)
    expect(route.length).toBeGreaterThan(320 / 2)
  })

  it('writes a document that holds a loop with version 1, and reads it back the same', () => {
    const { doc } = withEdges({ loop: { source: end('a', 'e'), target: end('a') } })
    const text = serializeDocument(doc)
    expect(JSON.parse(text).version).toBe(1)
    const again = parseDocument(JSON.parse(text))
    expect(again.warnings).toEqual([])
    expect(again.repairs).toBe(0)
    expect(again.doc.edges.loop).toEqual(doc.edges.loop)
    expect(again.doc.edges.loop).toMatchObject({ source: { nodeId: 'a', side: 'e' }, target: { nodeId: 'a', side: 'auto' } })
    expect(serializeDocument(again.doc)).toBe(text)
  })

  it('accepts a bare shape id where an end should be', () => {
    const { doc, warnings } = withEdges({ e: { source: 'a', target: 'b', routing: 'curved', label: 'x' } })
    expect(doc.edges.e.source).toEqual({ nodeId: 'a', side: 'auto' })
    expect(doc.edges.e.target).toEqual({ nodeId: 'b', side: 'auto' })
    expect(warnings).toContain('Connector "e": "source" was only a shape id; read as { "nodeId", "side": "auto" }.')
  })

  it('drops malformed bend points and keeps the rest in order', () => {
    const { doc, warnings } = withEdges({
      e: {
        source: end('a'),
        target: end('b'),
        routing: 'orthogonal',
        label: '',
        waypoints: [{ x: 1, z: 2 }, null, { x: 'three', z: 4 }, { x: 5 }, [6, 7], { x: 8, z: Number.NaN }, { x: 2e6, z: 0 }, { x: 9, z: 10 }],
      },
    })
    expect(doc.edges.e.waypoints).toEqual([
      { x: 1, z: 2 },
      { x: 9, z: 10 },
    ])
    expect(warnings).toContain('Connector "e": removed 6 malformed bend points.')
  })

  it('ignores bend points that are not a list, and keeps at most a sane number of them', () => {
    const not = withEdges({ e: { source: end('a'), target: end('b'), routing: 'straight', label: '', waypoints: { x: 1, z: 2 } } })
    expect(not.doc.edges.e).not.toHaveProperty('waypoints')
    expect(not.warnings).toContain('Connector "e": "waypoints" was an object, not a list; ignored.')

    const waypoints = Array.from({ length: LIMITS.waypoints + 50 }, (_, i) => ({ x: i, z: i }))
    const many = withEdges({ e: { source: end('a'), target: end('b'), routing: 'straight', label: '', waypoints } })
    expect(many.doc.edges.e.waypoints).toHaveLength(LIMITS.waypoints)
    expect(many.warnings).toContain('Connector "e": had 250 bend points; kept the first 200.')
  })

  it('drops saved views whose camera is not usable', () => {
    const pose = (position: unknown, target: unknown = [0, 0, 0]) => ({ position, target, projection: 'perspective', zoom: 1 })
    const { doc, warnings } = expectSound(
      handwritten({
        views: [
          { id: 'good', name: 'Good', pose: pose([1, 2, 3]) },
          { id: 'short', name: 'Short', pose: pose([1, 2]) },
          { id: 'texty', name: 'Texty', pose: pose(['1', '2', '3']) },
          { id: 'nowhere', name: 'Nowhere', pose: pose([Number.NaN, 0, 0]) },
          { id: 'far', name: 'Far', pose: pose([1e9, 0, 0]) },
          { id: 'inside', name: 'Inside itself', pose: pose([4, 5, 6], [4, 5, 6]) },
          { id: 'poseless', name: 'No pose' },
          { id: 'flat', name: 'Flat', pose: 'top' },
          'top',
          { id: 'also-good', pose: pose([0, 10, 0]) },
        ],
      }),
    )
    expect(doc.views.map((v) => [v.id, v.name])).toEqual([
      ['good', 'Good'],
      ['also-good', 'View 2'],
    ])
    for (const id of ['short', 'texty', 'nowhere', 'far', 'inside', 'poseless', 'flat']) {
      expect(warnings).toContain(`Saved view "${id}" was removed: its camera position is not usable.`)
    }
    expect(warnings).toContain('Ignored a saved view that was "top", not an object.')
  })
})

describe('parseDocument drops what it does not know', () => {
  /** Adds a property nobody defined to every object in the value, except the given containers (where it would be an entry). */
  function sprinkle(value: unknown, skip: Set<unknown>): void {
    if (typeof value !== 'object' || value === null) return
    for (const item of Object.values(value)) sprinkle(item, skip)
    if (!Array.isArray(value) && !skip.has(value)) (value as Raw).extra = { deep: ['whatever'] }
  }

  it('reports an unknown property once for each kind of object, however many carry it', () => {
    const input = full()
    Object.assign(at(input, 'nodes'), { n_c: clone(FULL.nodes.n_a), n_d: clone(FULL.nodes.n_a) })
    at(input, 'nodes', 'n_c').id = 'n_c'
    at(input, 'nodes', 'n_d').id = 'n_d'
    // Everywhere but in the collections keyed by id, where it would be one more shape, connector, loop, Sankey or
    // diagram, and in the maps by name of the AI factory parts and of a Sankey's columns and bars by hand, where it
    // would be one more outcome, fact, shape of a run, column or bar by hand.
    const keyed = [input, ...Object.values(at(input, 'diagrams'))].flatMap((diagram) => [at(diagram, 'nodes'), at(diagram, 'edges'), at(diagram, 'loops'), at(diagram, 'sankeys')])
    const named = (value: unknown): unknown[] => {
      if (typeof value !== 'object' || value === null) return []
      const here = Object.entries(value).flatMap(([key, held]) => (['outcomes', 'facts', 'stations', 'columns', 'hand'].includes(key) ? [held] : []))
      return [...here, ...Object.values(value).flatMap(named)]
    }
    sprinkle(input, new Set([input.diagrams, input.explanations, ...keyed, ...named(input)]))
    const { doc, warnings } = expectSound(input)
    expect(JSON.stringify(doc)).not.toContain('extra')
    expect(doc.nodes.n_a).toEqual(FULL.nodes.n_a)
    expect(doc.edges).toEqual(FULL.edges)
    expect([...warnings].sort()).toEqual(
      [
        'Ignored the unknown property "extra" on the diagram.',
        'Ignored the unknown property "extra" on a diagram inside a shape.',
        'Ignored the unknown property "extra" on the settings.',
        'Ignored the unknown property "extra" on the data flow settings.',
        expect.stringMatching(/^Settings: "brand" could not be read whole, and what could not be read was left out: unknown field "settings\.extra"\./),
        'Ignored the unknown property "extra" on a layer.',
        'Ignored the unknown property "extra" on a saved view.',
        'Ignored the unknown property "extra" on the camera of a saved view.',
        'Ignored the unknown property "extra" on a shape.',
        'Ignored the unknown property "extra" on the position of a shape.',
        'Ignored the unknown property "extra" on the place of an end on the shape inside.',
        'Ignored the unknown property "extra" on the size of a shape.',
        'Ignored the unknown property "extra" on the style of a shape.',
        'Ignored the unknown property "extra" on the data flow settings of a shape.',
        'Ignored the unknown property "extra" on the mark of what leaves a shape.',
        'Ignored the unknown property "extra" on a connector.',
        'Ignored the unknown property "extra" on a loop.',
        'Ignored the unknown property "extra" on a Sankey.',
        'Ignored the unknown property "extra" on a bar of a Sankey by hand.',
        'Ignored the unknown property "extra" on the corner of a Sankey.',
        'Ignored the unknown property "extra" on an end of a connector.',
        'Ignored the unknown property "extra" on the style of a connector.',
        'Ignored the unknown property "extra" on the data flow settings of a connector.',
        'Ignored unknown properties on a bend point.',
        // An explanation, its blocks and their runs.
        'Ignored the unknown property "extra" on an explanation.',
        'Ignored the unknown property "extra" on a block of an explanation.',
        'Ignored the unknown property "extra" on a run of an explanation.',
        // The AI factory parts.
        'Ignored the unknown property "extra" on the run properties of a shape.',
        'Ignored the unknown property "extra" on the run properties of a connector.',
        'Ignored the unknown property "extra" on the AI factory part of the diagram.',
        'Ignored the unknown property "extra" on a kind of work.',
        'Ignored the unknown property "extra" on the office hours.',
        'Ignored the unknown property "extra" on a scenario.',
        'Ignored the unknown property "extra" on the clock of a scenario.',
        'Ignored the unknown property "extra" on a start of a scenario.',
        'Ignored the unknown property "extra" on a reference to a shape.',
        'Ignored the unknown property "extra" on a step of a scenario.',
        'Ignored the unknown property "extra" on a hop of a step.',
        'Ignored the unknown property "extra" on a look of a step.',
        'Ignored the unknown property "extra" on the style of a look of a step.',
        'Ignored the unknown property "extra" on an entry of the lights of a step.',
        'Ignored the unknown property "extra" on the camera of a step.',
        'Ignored the unknown property "extra" on a change of a scenario.',
        'Ignored the unknown property "extra" on the target of a change.',
        'Ignored the unknown property "extra" on what a change sets on a shape.',
        'Ignored the unknown property "extra" on what a change sets on a connector.',
        'Ignored the unknown property "extra" on an expectation of a scenario.',
        'Ignored the unknown property "extra" on a what-if.',
        'Ignored the unknown property "extra" on a phase.',
        'Ignored the unknown property "extra" on a movie.',
        'Ignored the unknown property "extra" on what a movie plays.',
        'Ignored the unknown property "extra" on the angle of a movie.',
        'Ignored the unknown property "extra" on a camera mark.',
        'Ignored the unknown property "extra" on the moment of a camera mark.',
        'Ignored the unknown property "extra" on the camera of a camera mark.',
        'Ignored the unknown property "extra" on the shapes a camera mark frames.',
        'Ignored the unknown property "extra" on the orbit of a camera mark.',
        'Ignored the unknown property "extra" on a kept run.',
        'Ignored the unknown property "extra" on the totals of a kept run.',
        'Ignored the unknown property "extra" on the lead time of a kept run.',
        'Ignored the unknown property "extra" on where the time of a kept run went.',
        'Ignored the unknown property "extra" on the totals of a shape in a kept run.',
        'Ignored the unknown property "extra" on a check of a kept run.',
        'Ignored the unknown property "extra" on the what-if of a kept run.',
      ].sort(),
    )
  })

  it('ignores entries that are not objects', () => {
    const input = handwritten()
    Object.assign(at(input, 'nodes'), { ghost: null, number: 7, text: 'a shape', list: [] })
    const { doc, warnings } = expectSound(input)
    expect(Object.keys(doc.nodes)).toEqual(['a', 'b'])
    expect(warnings).toContain('Ignored a shape that was empty, not an object.')
    expect(warnings).toContain('Ignored a shape that was 7, not an object.')
    expect(warnings).toContain('Ignored a shape that was "a shape", not an object.')
    expect(warnings).toContain('Ignored a shape that was a list, not an object.')
  })

  it('ignores collections that are not collections', () => {
    const { doc, warnings } = expectSound(handwritten({ nodes: 'lots', edges: 3, views: true }))
    expect(doc.nodes).toEqual({})
    expect(warnings).toEqual([
      '"nodes" was "lots", not a collection of shapes; ignored.',
      '"edges" was 3, not a collection of connectors; ignored.',
      '"views" was true, not a collection of saved views; ignored.',
    ])
  })

  it('accepts either form of a collection: a list, or an object keyed by id', () => {
    const asLists = full()
    asLists.nodes = Object.values(at(asLists, 'nodes'))
    asLists.edges = Object.values(at(asLists, 'edges'))
    const lists = expectSound(asLists)
    expect(lists.doc).toEqual(FULL)
    expect(lists.warnings).toEqual([
      'Shapes were stored as a list instead of by id; converted.',
      'Connectors were stored as a list instead of by id; converted.',
    ])

    const asRecords = full()
    asRecords.layers = { l_base: FULL.layers[0], l_top: FULL.layers[1] }
    asRecords.views = { v_1: FULL.views[0] }
    const records = expectSound(asRecords)
    expect(records.doc).toEqual(FULL)
    expect(records.warnings).toEqual([
      'Layers were stored by id instead of as a list; converted.',
      'Saved views were stored by id instead of as a list; converted.',
    ])
  })
})
