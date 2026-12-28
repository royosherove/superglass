import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode, swatch } from './defaults'
import { connectorTest, lettersOfConnectorRule, lettersOfShapeRule, matchShapes, nameKey, sameName, shapesByName, shapesMatcher, shapeTest } from './shapeFilter'
import type { ConnectorFilter, ShapeFilter, StrictLookups } from './shapeFilter'
import { countingShapes } from './testing/countingShapes'
import type { ArchDocument, DiagramContent, NodeItem } from './types'

/*
 * The filter "which shapes" as one pure thing: what each field of a filter matches in a diagram, what a name
 * that is not there does with and without the strict lookups, and that the filter as read is plain data. How
 * a filter is read and the sentences it is refused in are held where they are said (src/api/filterRead.test.ts
 * and the API's tests of `updateWhere`).
 */

/**
 * Seven shapes on two layers. Agents: Planner (opens a sub-diagram) and Coder. Services: the zone Vault with
 * Orders DB inside it, Users db (teal), Jobs (locked; a queue drawn as a hexagon) and Lonely (a box, no connector).
 * Four connectors.
 */
function small(): ArchDocument {
  const doc = createDocument('Small')
  doc.layers = [createLayer('Services', 0, 'l1'), createLayer('Agents', 1, 'l2')]
  doc.groundLayerId = 'l1'
  const add = (node: NodeItem): void => {
    doc.nodes[node.id] = node
  }
  add({ ...createNode({ id: 'planner', concept: 'orchestrator', label: 'Planner', layerId: 'l2', x: 0, z: 0 }), explodesTo: 'g1' })
  add(createNode({ id: 'coder', concept: 'ephemeral-agent', label: 'Coder', layerId: 'l2', x: 400, z: 0 }))
  add(createNode({ id: 'vault', kind: 'zone', label: 'Vault', layerId: 'l1', x: 0, z: 0, size: { width: 600, depth: 400 } }))
  add(createNode({ id: 'orders', concept: 'database', label: 'Orders DB', layerId: 'l1', x: 0, z: 0 }))
  add(createNode({ id: 'users', concept: 'database', label: 'Users  db', layerId: 'l1', x: 1000, z: 0, style: { fill: swatch('teal') } }))
  add({ ...createNode({ id: 'jobs', concept: 'queue', kind: 'hexagon', label: 'Jobs', layerId: 'l1', x: 1000, z: 600 }), locked: true })
  add(createNode({ id: 'lonely', kind: 'box', label: 'Lonely', layerId: 'l1', x: 2000, z: 0 }))
  for (const edge of [
    createEdge({ id: 'e1', source: 'planner', target: 'coder', label: 'assigns' }),
    createEdge({ id: 'e2', source: 'coder', target: 'jobs', label: 'enqueues', style: { dash: 'dashed' } }),
    createEdge({ id: 'e3', source: 'coder', target: 'orders', routing: 'curved', style: { color: '#e5383b' } }),
    createEdge({ id: 'e4', source: 'orders', target: 'users', style: { dash: 'dotted' } }),
  ]) {
    doc.edges[edge.id] = edge
  }
  return doc
}

const shapesOf = (content: DiagramContent, filter: ShapeFilter, strict?: StrictLookups): string[] =>
  Object.values(content.nodes)
    .filter(shapeTest(content, filter, strict))
    .map((node) => node.id)

const connectorsOf = (content: DiagramContent, filter: ConnectorFilter, strict?: StrictLookups): string[] =>
  Object.values(content.edges)
    .filter(connectorTest(content, filter, strict))
    .map((edge) => edge.id)

describe('a shape filter in one diagram', () => {
  it.each<[string, ShapeFilter, string[]]>([
    ['nothing: every shape', {}, ['planner', 'coder', 'vault', 'orders', 'users', 'jobs', 'lonely']],
    ['concept, one', { concept: 'queue' }, ['jobs']],
    ['concept, any of a list', { concept: ['database', 'queue'] }, ['orders', 'users', 'jobs']],
    ['kind', { kind: ['box', 'zone'] }, ['vault', 'lonely']],
    ["kind: the shape's own, not its concept's", { kind: ['hexagon'] }, ['jobs']],
    ["kind: its concept's kind is not asked", { kind: ['pipe'] }, []],
    ['family', { family: ['Agents'] }, ['planner', 'coder']],
    ['layer by its name, whatever the case', { layer: ['agents'] }, ['planner', 'coder']],
    ['layer by its id, any of a list', { layer: ['l2', 'l1'] }, ['planner', 'coder', 'vault', 'orders', 'users', 'jobs', 'lonely']],
    ['label with a star, case and spaces ignored', { label: '*db' }, ['orders', 'users']],
    ['label whole', { label: 'users db' }, ['users']],
    ['label with a question mark for one character', { label: '?obs' }, ['jobs']],
    ['label that holds what a pattern would read', { label: 'j.bs' }, []],
    ['label empty: shapes with no label', { label: '' }, []],
    ['labelMatches', { labelMatches: '^(coder|planner)$' }, ['planner', 'coder']],
    ['fill', { fill: swatch('teal') }, ['users']],
    ['in a zone: what stands inside it, not the zone', { in: 'Vault' }, ['orders']],
    ['connected', { connected: true }, ['planner', 'coder', 'orders', 'users', 'jobs']],
    ['not connected', { connected: false }, ['vault', 'lonely']],
    ['hasSubDiagram', { hasSubDiagram: true }, ['planner']],
    ['hasSubDiagram false: the shapes that open none', { hasSubDiagram: false }, ['coder', 'vault', 'orders', 'users', 'jobs', 'lonely']],
    ['locked', { locked: true }, ['jobs']],
    ['not locked', { locked: false }, ['planner', 'coder', 'vault', 'orders', 'users', 'lonely']],
    ['among, by label and by id', { among: ['Planner', 'jobs', 'LONELY'] }, ['planner', 'jobs', 'lonely']],
    ['not', { not: { family: ['Agents'] } }, ['vault', 'orders', 'users', 'jobs', 'lonely']],
    ['several fields, joined with and', { concept: ['database'], in: 'Vault' }, ['orders']],
    ['not inside not', { not: { layer: ['l1'], not: { concept: ['database'] } } }, ['planner', 'coder', 'orders', 'users']],
  ])('matches by %s', (_what, filter, ids) => {
    expect(shapesOf(small(), filter)).toEqual(ids)
  })

  it('matches by state: one word or any of a list, case and white space ignored; a shape with no state matches no word', () => {
    const doc = small()
    doc.nodes.planner.state = 'planned'
    doc.nodes.coder.state = 'Planned'
    doc.nodes.orders.state = 'in  Review'
    doc.nodes.jobs.state = 'built'
    expect(shapesOf(doc, { state: 'planned' })).toEqual(['planner', 'coder'])
    expect(shapesOf(doc, { state: ' PLANNED ' })).toEqual(['planner', 'coder'])
    expect(shapesOf(doc, { state: ['built', 'In review'] })).toEqual(['orders', 'jobs'])
    expect(shapesOf(doc, { state: 'tested' })).toEqual([])
    expect(shapesOf(doc, { not: { state: ['planned', 'built', 'in review'] } })).toEqual(['vault', 'users', 'lonely'])
    expect(shapesOf(doc, { state: 'planned', family: ['Agents'], not: { label: 'coder' } })).toEqual(['planner'])
  })

  it('reads a star in a state as a star, and a name that every object has as a word like any other', () => {
    const doc = small()
    doc.nodes.planner.state = 'plan*'
    doc.nodes.coder.state = 'planned'
    doc.nodes.jobs.state = 'constructor'
    expect(shapesOf(doc, { state: 'plan*' })).toEqual(['planner'])
    expect(shapesOf(doc, { state: ['constructor', '__proto__', 'toString'] })).toEqual(['jobs'])
  })

  it('matches a fill whatever the case the shape stores it in', () => {
    const doc = small()
    doc.nodes.loud = createNode({ id: 'loud', kind: 'box', label: 'Loud', layerId: 'l1', x: 3000, z: 0, style: { fill: swatch('teal').toUpperCase() } })
    expect(shapesOf(doc, { fill: swatch('teal') })).toEqual(['users', 'loud'])
  })

  it('tests the filter as it stood when the test was made', () => {
    const doc = small()
    const filter: ShapeFilter = { locked: true, concept: ['queue'] }
    const test = shapeTest(doc, filter)
    filter.locked = false
    filter.concept = ['database']
    expect(Object.values(doc.nodes).filter(test).map((node) => node.id)).toEqual(['jobs'])
  })
})

describe('a connector filter in one diagram', () => {
  it.each<[string, ConnectorFilter, string[]]>([
    ['nothing: every connector', {}, ['e1', 'e2', 'e3', 'e4']],
    ['label empty: connectors with no label', { label: '' }, ['e3', 'e4']],
    ['label with a star', { label: 'ASSIGN*' }, ['e1']],
    ['labelMatches', { labelMatches: 'queue' }, ['e2']],
    ['from one shape', { from: 'Coder' }, ['e2', 'e3']],
    ['from the shapes of a filter', { from: { family: ['Agents'] } }, ['e1', 'e2', 'e3']],
    ['to the shapes of a filter', { to: { concept: ['database'] } }, ['e3', 'e4']],
    ['touches: either end', { touches: 'orders' }, ['e3', 'e4']],
    ['routing', { routing: ['curved'] }, ['e3']],
    ['dash, any of a list', { dash: ['dashed', 'dotted'] }, ['e2', 'e4']],
    ['color', { color: '#e5383b' }, ['e3']],
    ['color left to the app', { color: 'auto' }, ['e1', 'e2', 'e4']],
    ['crossLayer', { crossLayer: true }, ['e2', 'e3']],
    ['not crossLayer', { crossLayer: false }, ['e1', 'e4']],
    ['not', { not: { dash: ['solid'] } }, ['e2', 'e4']],
    ['several fields, joined with and', { from: 'Coder', to: { in: 'Vault' } }, ['e3']],
  ])('matches by %s', (_what, filter, ids) => {
    expect(connectorsOf(small(), filter)).toEqual(ids)
  })

  it('matches a colour whatever the case the connector stores it in', () => {
    const doc = small()
    doc.edges.e5 = createEdge({ id: 'e5', source: 'planner', target: 'jobs', style: { color: '#E5383B' } })
    expect(connectorsOf(doc, { color: '#e5383b' })).toEqual(['e3', 'e5'])
  })

  it.each<[string, ConnectorFilter, string[]]>([
    ['one word', { means: 'trusts' }, ['e3']],
    ['any of a list', { means: ['trusts'] }, ['e3']],
    ['not: the connectors that say nothing', { not: { means: 'trusts' } }, ['e1', 'e2', 'e4']],
    ['beside another field, both must hold', { means: 'trusts', routing: 'straight' }, []],
  ])('picks connectors by what they mean: %s', (_what, filter, ids) => {
    const doc = small()
    doc.edges.e3.means = 'trusts'
    expect(connectorsOf(doc, filter)).toEqual(ids)
  })

  it.each<[string, ConnectorFilter, string[]]>([
    ['from', { from: {} }, ['e1', 'e2', 'e3', 'e4', 'e5']],
    ['to', { to: {} }, ['e1', 'e2', 'e3', 'e4', 'e6']],
    ['touches, which asks the end that is there', { touches: { concept: ['orchestrator'] } }, ['e1']],
    ['crossLayer', { crossLayer: true }, ['e2', 'e3']],
    ['not crossLayer', { crossLayer: false }, ['e1', 'e4']],
  ])('asks nothing of an end that is not in the diagram, and such a connector is not matched by it: %s', (_what, filter, ids) => {
    const doc = small()
    doc.edges.e5 = createEdge({ id: 'e5', source: 'coder', target: 'gone' })
    doc.edges.e6 = createEdge({ id: 'e6', source: 'gone', target: 'coder' })
    expect(connectorsOf(doc, filter)).toEqual(ids)
  })
})

describe('a name that is not in the diagram', () => {
  /** Lookups that refuse as a caller's would, in a sentence that shows which was asked, for what and by which field. */
  const refusing: StrictLookups = {
    layer: (reference, field) => {
      throw new Error(`layer "${reference}" at ${field}`)
    },
    zone: (reference, field) => {
      throw new Error(`zone "${reference}" at ${field}`)
    },
    shape: (reference, field) => {
      throw new Error(`shape "${reference}" at ${field}`)
    },
  }

  it.each<[string, ShapeFilter, string[]]>([
    ['a layer', { layer: ['Nowhere'] }, []],
    ['a layer beside one that is there', { layer: ['Agents', 'Nowhere'] }, ['planner', 'coder']],
    ['a zone', { in: 'Nowhere' }, []],
    ['a shape that is no zone, as a zone', { in: 'Lonely' }, []],
    ['a shape under among, beside one that is there', { among: ['Nobody', 'Planner'] }, ['planner']],
    ['a layer inside not', { not: { layer: ['Nowhere'] } }, ['planner', 'coder', 'vault', 'orders', 'users', 'jobs', 'lonely']],
  ])('matches nothing without the strict lookups: %s', (_what, filter, ids) => {
    expect(shapesOf(small(), filter)).toEqual(ids)
  })

  it('matches no connector without the strict lookups, where it names a shape at an end', () => {
    expect(connectorsOf(small(), { from: 'Nobody' })).toEqual([])
  })

  it.each<[string, ShapeFilter, string]>([
    ['a layer', { layer: ['Nowhere'] }, 'layer "Nowhere" at layer'],
    ['a layer in a list, with its place', { layer: ['Agents', 'Nowhere'] }, 'layer "Nowhere" at layer[1]'],
    ['a zone', { in: 'Nowhere' }, 'zone "Nowhere" at in'],
    ['a shape that is no zone, as a zone', { in: 'Lonely' }, 'zone "Lonely" at in'],
    ['a shape under among, with its place', { among: ['Planner', 'Nobody'] }, 'shape "Nobody" at among[1]'],
    ['a layer inside not', { not: { layer: ['Nowhere'] } }, 'layer "Nowhere" at not.layer'],
  ])('asks the strict lookup with the name and the field that said it: %s', (_what, filter, asked) => {
    expect(() => shapeTest(small(), filter, refusing)).toThrow(new Error(asked))
  })

  it.each<[string, ConnectorFilter, string]>([
    ['one shape at an end', { from: 'Nobody' }, 'shape "Nobody" at from.among[0]'],
    ['a zone inside the filter of an end', { to: { in: 'Nowhere' } }, 'zone "Nowhere" at to.in'],
    ['a layer inside not', { not: { touches: { layer: ['Nowhere'] } } }, 'layer "Nowhere" at not.touches.layer'],
  ])('asks the strict lookup for a connector filter: %s', (_what, filter, asked) => {
    expect(() => connectorTest(small(), filter, refusing)).toThrow(new Error(asked))
  })

  it('asks the strict lookup for a name that two shapes share', () => {
    const doc = small()
    doc.nodes.twin = createNode({ id: 'twin', kind: 'box', label: 'Lonely', layerId: 'l1', x: 3000, z: 0 })
    expect(() => shapeTest(doc, { among: ['Lonely'] }, refusing)).toThrow(new Error('shape "Lonely" at among[0]'))
    expect(shapesOf(doc, { among: ['Lonely'] })).toEqual([])
  })

  it('asks the strict lookup for a name that two zones share', () => {
    const doc = small()
    doc.nodes.annex = createNode({ id: 'annex', kind: 'zone', label: 'Vault', layerId: 'l1', x: 5000, z: 0, size: { width: 600, depth: 400 } })
    expect(() => shapeTest(doc, { in: 'Vault' }, refusing)).toThrow(new Error('zone "Vault" at in'))
    expect(shapesOf(doc, { in: 'Vault' })).toEqual([])
  })

  it('asks no lookup for the names that are there', () => {
    expect(shapesOf(small(), { layer: ['Services'], in: 'Vault', among: ['Orders DB'] }, refusing)).toEqual(['orders'])
  })

  it('takes the layer, the zone and the shape that a lookup answers', () => {
    const doc = small()
    const answering: StrictLookups = { layer: () => doc.layers[1], zone: () => doc.nodes.vault, shape: () => doc.nodes.lonely }
    expect(shapesOf(doc, { layer: ['Upstairs'] }, answering)).toEqual(['planner', 'coder'])
    expect(shapesOf(doc, { in: 'The safe' }, answering)).toEqual(['orders'])
    expect(shapesOf(doc, { among: ['The odd one'] }, answering)).toEqual(['lonely'])
  })
})

describe('the filter as read', () => {
  const throughJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

  /*
   * A row: a filter as somebody wrote it, which only names the row, and the filter the API's reader answers
   * for it (src/api/filterRead.ts), written out by hand: it is plain data, and this test loads no API.
   */
  it.each<[object, ShapeFilter]>([
    [{ concept: 'Database' }, { concept: ['database'] }],
    [{ kind: ['BOX', 'zone'], connected: false }, { kind: ['box', 'zone'], connected: false }],
    [{ family: 'agents', not: { label: 'coder' } }, { family: ['Agents'], not: { label: 'coder' } }],
    [{ label: '*db', labelMatches: '^users' }, { label: '*db', labelMatches: '^users' }],
    [{ layer: 'services', fill: 'Teal' }, { layer: ['services'], fill: swatch('teal') }],
    [
      { in: 'Vault', locked: false, hasSubDiagram: false, among: ['Orders DB', 'jobs'] },
      { in: 'Vault', hasSubDiagram: false, locked: false, among: ['Orders DB', 'jobs'] },
    ],
  ])('comes back from JSON and matches the same shapes: %j', (_written, read) => {
    const matched = shapesOf(small(), read)
    expect(matched.length).toBeGreaterThan(0)
    expect(shapesOf(small(), throughJson(read))).toEqual(matched)
  })

  it.each<[object, ConnectorFilter]>([
    [{ from: 'Coder', dash: 'Dashed' }, { from: 'Coder', dash: ['dashed'] }],
    [
      { to: { concept: 'Database', not: { fill: 'teal' } }, routing: ['curved', 'orthogonal'] },
      { to: { concept: ['database'], not: { fill: swatch('teal') } }, routing: ['curved', 'orthogonal'] },
    ],
    [
      { touches: { family: 'Agents' }, color: 'Red', crossLayer: true, not: { label: 'assign*' } },
      { touches: { family: ['Agents'] }, color: '#e5383b', crossLayer: true, not: { label: 'assign*' } },
    ],
    [{ labelMatches: 'queue', color: 'auto' }, { labelMatches: 'queue', color: 'auto' }],
  ])('comes back from JSON and matches the same connectors: %j', (_written, read) => {
    const matched = connectorsOf(small(), read)
    expect(matched.length).toBeGreaterThan(0)
    expect(connectorsOf(small(), throughJson(read))).toEqual(matched)
  })
})

describe('the letters of labels that a rule reads', () => {
  const doc = small()
  const shapes = Object.values(doc.nodes).reduce((all, { label }) => all + label.length, 0)
  const lines = Object.values(doc.edges).reduce((all, { label }) => all + label.length, 0)
  const [sources, targets] = (['source', 'target'] as const).map((end) => Object.values(doc.edges).reduce((all, edge) => all + doc.nodes[edge[end].nodeId].label.length, 0))

  it.each<[string, ShapeFilter, number]>([
    ['none where it looks no name up', { kind: 'box', layer: 'Agents', connected: true }, 0],
    ['none where it names shapes by their ids alone', { among: ['orders', 'coder'], in: 'vault' }, 0],
    ['every label once for a list with one label among its ids', { among: ['orders', 'Coder', 'Planner'] }, shapes],
    ['every label once for a zone by its label', { in: 'Vault' }, shapes],
    ['every label once for each test of a label', { label: '*DB', labelMatches: 'o' }, 2 * shapes],
    ['those of a rule inside another too', { among: ['Coder'], not: { label: 'J*', not: { among: ['Jobs'] } } }, 3 * shapes],
  ])('%s', (_, filter, letters) => {
    expect(lettersOfShapeRule(doc, filter)).toBe(letters)
  })

  it.each<[string, ConnectorFilter, number]>([
    ['none for an end by its id', { from: 'coder', touches: { kind: 'box' } }, 0],
    ['every label of the shapes once for an end by its label', { to: 'Coder' }, shapes],
    ['the labels at the ends for a rule that tests them', { from: { label: 'C*' }, touches: { labelMatches: 'o' } }, sources + sources + targets],
    ['the labels of the connectors for its own tests', { label: '*', not: { label: 'x' } }, 2 * lines],
  ])('of a rule for connectors: %s', (_, filter, letters) => {
    expect(lettersOfConnectorRule(doc, filter)).toBe(letters)
  })
})

describe('names, as a filter compares them', () => {
  it('are the same whatever their case and their white space', () => {
    expect(nameKey('  Wait for\n documents ')).toBe('wait for documents')
    expect(sameName('Orders   DB', ' orders db')).toBe(true)
    expect(sameName('Orders DB', 'OrdersDB')).toBe(false)
  })

  it('find a shape by its id, else by its label to the letter, else by its label as a name', () => {
    const doc = small()
    doc.nodes.twin = createNode({ id: 'twin', kind: 'box', label: 'lonely', layerId: 'l1', x: 3000, z: 0 })
    const found = (reference: string): string[] => matchShapes(doc, reference).map((node) => node.id)
    expect(found('lonely')).toEqual(['lonely'])
    expect(found('Lonely')).toEqual(['lonely'])
    expect(found('LONELY')).toEqual(['lonely', 'twin'])
    expect(found('  ')).toEqual([])
    expect(found('Nobody')).toEqual([])
  })

  it('answer many askings among one list of shapes as each asking of a diagram is answered', () => {
    const doc = small()
    doc.nodes.twin = createNode({ id: 'twin', kind: 'box', label: 'lonely', layerId: 'l1', x: 3000, z: 0 })
    doc.nodes.worn = createNode({ id: 'worn', kind: 'box', label: 'twin', layerId: 'l1', x: 4000, z: 0 })
    const among = shapesMatcher(Object.values(doc.nodes))
    for (const reference of ['lonely', 'Lonely', 'LONELY', 'twin', 'Twin', 'worn', '  ', 'Nobody', 'constructor', '__proto__']) {
      expect(among(reference), reference).toEqual(matchShapes(doc, reference))
    }
    expect(among('twin').map((node) => node.id)).toEqual(['twin'])
    expect(among('Twin').map((node) => node.id)).toEqual(['worn'])
  })

  it('a shape that joins such a list is found by its id, its label and its name, behind the ones that were there', () => {
    const doc = small()
    const listed = shapesByName(Object.values(doc.nodes))
    const twin = createNode({ id: 'twin', kind: 'box', label: 'lonely', layerId: 'l1', x: 3000, z: 0 })
    listed.add(twin)
    expect(['twin', 'lonely', 'LONELY'].map((reference) => listed.called(reference).map((node) => node.id))).toEqual([['twin'], ['lonely'], ['lonely', 'twin']])
  })

  it('a shape renamed since is found by its new label and its new name alone, in the order in which the diagram holds the shapes', () => {
    const labels = ['Dock', 'dock', 'Pier', ' DOCK ', 'constructor', '__proto__', '']
    const doc = createDocument('Quay')
    for (let nth = 0; nth < 6; nth++) doc.nodes[`q${nth}`] = createNode({ id: `q${nth}`, kind: 'box', label: labels[nth % 3], layerId: doc.groundLayerId, x: nth * 300, z: 0 })
    // One list is asked from the start and one after the renames: a list is made at its first asking.
    const [asked, unasked] = [shapesByName(Object.values(doc.nodes)), shapesByName(Object.values(doc.nodes))]
    for (let turn = 0; turn < 60; turn++) {
      const id = `q${(turn * 5) % 6}`
      // Where a shape stands and in place of it, as operations write both ways.
      if (turn % 2) doc.nodes[id].label = labels[(turn * 3) % labels.length]
      else doc.nodes[id] = { ...doc.nodes[id], label: labels[(turn * 4) % labels.length] }
      for (const list of [asked, unasked]) list.renamed(doc.nodes[id])
      for (const list of turn < 30 ? [asked] : [asked, unasked]) {
        for (const reference of labels) expect(list.called(reference).map((node) => node.id), `${turn} ${reference}`).toEqual(matchShapes(doc, reference).map((node) => node.id))
      }
    }
  })

  it('a rule that names shapes by their ids reads no label, and one that names them by a label does', () => {
    const labelsRead = (filter: ShapeFilter): number => {
      const doc = small()
      let read = 0
      for (const node of Object.values(doc.nodes)) {
        const { label } = node
        Object.defineProperty(node, 'label', { enumerable: true, get: () => (read++, label) })
      }
      expect(Object.values(doc.nodes).filter(shapeTest(doc, filter))).not.toHaveLength(0)
      return read
    }
    expect(labelsRead({ among: ['orders', 'coder'] })).toBe(0)
    expect(labelsRead({ in: 'vault', not: { among: ['coder'] } })).toBe(0)
    expect(labelsRead({ among: ['orders', 'Coder'] })).toBeGreaterThan(0)
  })

  it('a rule among one label written many times picks what a rule among it once picks', () => {
    const picked = (among: string[]) => {
      const doc = small()
      let asked = 0
      const test = shapeTest({ ...doc, nodes: countingShapes(doc.nodes, (shapes) => (asked += shapes)) }, { among })
      return { asked, ids: Object.values(doc.nodes).filter(test).map(({ id }) => id) }
    }
    expect(picked(Array.from({ length: 500 }, () => 'Lonely'))).toEqual(picked(['Lonely']))
  })
})
