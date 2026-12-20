import { afterEach, describe, expect, it } from 'vitest'
import { CONCEPT_GROUPS, CONCEPTS, conceptById, createDocument, createEdge, createNode, layCopiedConcepts } from './defaults'
import type { ConceptGroup, ConceptSpec } from './defaults'
import { createScenario, DEFAULT_FACTORY_DOC } from './factory'
import { LINKED_DIAGRAM_CONCEPT } from './linkedDiagram'
import { saysWork, saysWorkBy } from './saysWork'
import type { ArchDocument, EdgeFactory, NodeFactory, NodeItem, RunSummary } from './types'

/** The families whose shapes say how work runs by standing in a drawing, and those that stand in a drawing of a system as well. */
const COUNT: readonly ConceptGroup[] = ['Agents', 'Agent processes', 'Harnesses', 'Workflows', 'Flow']
const NEVER: readonly ConceptGroup[] = ['Triggers', 'CI/CD', 'Tests', 'Architecture', 'People', 'Context', 'Models', 'Channels', 'Environments', 'Access and safety', 'Extensions', 'Tools', 'Decisions', 'Work and code']

/** A shape of the catalogue's own make of a family: no service of a maker, none that runs like another, and not the link to another drawing. */
const ownShapeOf = (family: ConceptGroup): string => (CONCEPTS.find((concept) => concept.group === family && !concept.aws && !concept.like && concept.id !== LINKED_DIAGRAM_CONCEPT) as ConceptSpec).id

/** A drawing of shapes of the given concepts (undefined: a plain box), each with what it stores of a run, joined in a row by plain connectors. */
function drawing(shapes: ReadonlyArray<{ concept?: string; stores?: Partial<NodeFactory> }>, lines: ReadonlyArray<Partial<EdgeFactory> | undefined> = []): ArchDocument {
  const doc = createDocument('A made-up drawing')
  const made = shapes.map(({ concept, stores }, i) => {
    const node = createNode({ id: `n${i}`, layerId: doc.layers[0].id, x: i * 200, z: 0, label: `Shape ${i}`, ...(concept === undefined ? {} : { concept }) })
    // A drawing keeps the id of a shape whether or not its pack is there.
    if (concept !== undefined) node.concept = concept
    if (stores) node.factory = stores
    doc.nodes[node.id] = node
    return node
  })
  lines.forEach((stores, i) => {
    const edge = createEdge({ id: `e${i}`, source: made[i].id, target: made[i + 1].id })
    if (stores) edge.factory = stores
    doc.edges[edge.id] = edge
  })
  return doc
}

const PLAIN = [{}, {}] as const

/** Frozen through and through, as the store keeps every drawing. */
function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const part of Object.values(value)) frozen(part)
  }
  return value
}

describe('whether a drawing says how work runs: what its shapes and connectors store', () => {
  it('two plain boxes and the connector between them say nothing of work', () => {
    const doc = drawing(PLAIN, [undefined])
    expect(saysWork(doc)).toBe(false)
    expect(saysWorkBy(doc)).toEqual([])
  })

  it('a shape that stores how long it takes says work', () => {
    expect(saysWorkBy(drawing([{ stores: { takes: 90 } }, {}]))).toEqual(['shape'])
  })

  it('a shape that stores only that it takes no part, or only facts about itself, says nothing of work', () => {
    expect(saysWorkBy(drawing([{ stores: { role: 'none' } }, { stores: { facts: { owner: 'The platform team' } } }, { stores: { role: 'none', facts: { owner: 'Nobody yet' } } }]))).toEqual([])
  })

  it.each(['source', 'work', 'wait'] as const)('a shape that stores only the role "%s" says nothing of work: a role alone never counts', (role) => {
    expect(saysWorkBy(drawing([{ stores: { role } }, {}], [undefined]))).toEqual([])
  })

  it('a number beside a stored role says work, whatever the role', () => {
    expect(saysWorkBy(drawing([{ stores: { role: 'wait', workers: 3 } }]))).toEqual(['shape'])
    expect(saysWorkBy(drawing([{ stores: { role: 'none', workers: 3 } }]))).toEqual(['shape'])
  })

  it('a shape that stores a map with no entry says nothing of work, and one entry in it says work', () => {
    expect(saysWorkBy(drawing([{ stores: { outcomes: {} } }]))).toEqual([])
    expect(saysWorkBy(drawing([{ stores: { outcomes: { done: 1 } } }]))).toEqual(['shape'])
  })

  it('a property that was set back to the usual and is left without a value is not stored', () => {
    expect(saysWorkBy(drawing([{ stores: { takes: undefined } }]))).toEqual([])
  })

  it.each(['uses', 'link'] as const)('a connector that stores only the role "%s", along which nothing travels, says nothing of work', (role) => {
    expect(saysWorkBy(drawing(PLAIN, [{ role }]))).toEqual([])
  })

  it.each([{ role: 'flow' }, { role: 'call' }, { times: 2 }, { role: 'uses', share: 0.5 }] as const)('a connector that stores %o says work', (stores) => {
    expect(saysWorkBy(drawing(PLAIN, [stores]))).toEqual(['connector'])
  })

  it('a number in the diagram inside a shape counts, while that diagram is closed', () => {
    const doc = drawing(PLAIN)
    const inner = drawing([{ stores: { takes: 30 } }])
    doc.nodes.n0.explodesTo = 'inside'
    doc.diagrams = { inside: { id: 'inside', name: 'Inside shape 0', layers: inner.layers, groundLayerId: inner.groundLayerId, nodes: inner.nodes, edges: inner.edges, views: [] } }
    expect(saysWorkBy(doc)).toEqual(['shape'])
  })

  it('a number in the diagram underneath counts, while the diagram inside a shape is open', () => {
    const under = drawing([{ stores: { takes: 30 } }, {}])
    const doc = drawing(PLAIN)
    doc.openDiagramId = 'inside'
    doc.trail = [{ diagramId: null, viaNodeId: 'n0', layers: under.layers, groundLayerId: under.groundLayerId, nodes: under.nodes, edges: under.edges, views: [] }]
    // What the document keeps of the open diagram meanwhile is out of date and is not read.
    doc.diagrams = { inside: { id: 'inside', name: 'Inside shape 0', layers: doc.layers, groundLayerId: doc.groundLayerId, nodes: {}, edges: {}, views: [] } }
    expect(saysWorkBy(doc)).toEqual(['shape'])
    doc.trail = [{ ...doc.trail[0], nodes: drawing(PLAIN).nodes }]
    expect(saysWorkBy(doc)).toEqual([])
  })
})

describe('whether a drawing says how work runs: what the drawing itself holds', () => {
  const holding = (factory: Partial<ArchDocument['factory']>): ArchDocument => ({ ...drawing(PLAIN), factory: { ...DEFAULT_FACTORY_DOC, ...factory } })

  it('a kind of work of its own says work', () => {
    expect(saysWorkBy(holding({ kinds: [{ id: 'parcel', name: 'parcel', color: '#45b6ff', glyph: 'box' }] }))).toEqual(['kind'])
  })

  it('a kept run says work', () => {
    expect(saysWorkBy(holding({ kept: [{ name: 'Monday' } as RunSummary] }))).toEqual(['keptRun'])
  })

  it('a scenario of its own that lists a start, or that keeps work arriving, says work', () => {
    expect(saysWorkBy(holding({ scenarios: [createScenario({ starts: [{ at: { node: 'n0' }, when: 0 }] })] }))).toEqual(['scenario'])
    expect(saysWorkBy(holding({ scenarios: [createScenario({ load: 'stream' })] }))).toEqual(['scenario'])
  })

  it('a scenario of its own that lists nothing and sends one piece of work says nothing of work: a tour, a story', () => {
    const story = createScenario({ steps: [{ id: 'st1', hops: [], say: 'This is the front door.' }] })
    expect(saysWorkBy(holding({ scenarios: [story, createScenario()] }))).toEqual([])
  })

  it('a drawing that never used the factory part, or holds it empty, says nothing of work', () => {
    expect(saysWorkBy(holding({}))).toEqual([])
    expect(saysWorkBy(drawing(PLAIN))).toEqual([])
  })
})

describe('whether a drawing says how work runs: the family of a shape', () => {
  afterEach(() => layCopiedConcepts([]))

  it('every family there is has chosen: it counts or it never does', () => {
    expect([...COUNT, ...NEVER].sort()).toEqual([...CONCEPT_GROUPS].sort())
  })

  it.each(COUNT)('one shape of the family %s says work', (family) => {
    expect(saysWorkBy(drawing([{ concept: ownShapeOf(family) }]))).toEqual(['family'])
  })

  it.each(NEVER)('a shape of the family %s says nothing of work: it stands in a drawing of a system as well', (family) => {
    expect(saysWorkBy(drawing([{ concept: ownShapeOf(family) }, {}], [undefined]))).toEqual([])
  })

  it('two plain boxes and one link to another drawing say nothing of work, though the link is of a family that counts', () => {
    expect(COUNT).toContain(conceptById(LINKED_DIAGRAM_CONCEPT)?.group)
    expect(saysWorkBy(drawing([{}, {}, { concept: LINKED_DIAGRAM_CONCEPT }], [undefined, undefined]))).toEqual([])
  })

  it('two plain boxes, one link to another drawing and one step of a flow say work', () => {
    expect(saysWorkBy(drawing([{}, {}, { concept: LINKED_DIAGRAM_CONCEPT }, { concept: ownShapeOf('Flow') }], [undefined, undefined, undefined]))).toEqual(['family'])
  })

  it('one coding agent says work', () => {
    expect(conceptById('terminal-agent')?.hint).toContain('coding agent')
    expect(saysWork(drawing([{ concept: 'terminal-agent' }]))).toBe(true)
  })

  it.each(['aws-step-functions', 'aws-eventbridge', 'aws-ec2', 'cloudflare-workflows'])('the shape %s of a maker never counts, whatever family it runs as', (id) => {
    const concept = conceptById(id) as ConceptSpec
    expect(concept.aws ?? concept.like).toBeDefined()
    expect(saysWorkBy(drawing([{ concept: id }, { concept: id }], [undefined]))).toEqual([])
  })

  it('at least one shape of a maker runs as a family that counts, so that the row above holds something', () => {
    expect(COUNT).toContain(conceptById('aws-step-functions')?.group)
    expect(COUNT).toContain(conceptById('cloudflare-workflows')?.group)
  })

  it('a shape whose concept nobody knows says nothing of work', () => {
    expect(saysWorkBy(drawing([{ concept: 'a-shape-that-was-never-made' }]))).toEqual([])
  })

  it('a shape of a copied pack counts by its family once the pack is laid, and never where it runs like another shape', () => {
    const bot: ConceptSpec = { ...(conceptById('terminal-agent') as ConceptSpec), id: 'x-ours.bot', name: 'Our bot' }
    const doc = frozen(drawing([{ concept: 'x-ours.bot' }]))
    expect(saysWorkBy(doc)).toEqual([])
    layCopiedConcepts([bot])
    expect(saysWorkBy(doc)).toEqual(['family'])
    layCopiedConcepts([{ ...bot, like: 'terminal-agent' }])
    expect(saysWorkBy(doc)).toEqual([])
  })
})

describe('whether a drawing says how work runs: what the answer costs', () => {
  /** 2,000 plain shapes and 3,000 plain connectors, frozen; `read` counts how often the first shape was asked what it stores. */
  function large(): { doc: ArchDocument; reads: () => number } {
    const doc = drawing(Array.from({ length: 2000 }, () => ({})))
    for (let i = 0; i < 3000; i++) doc.edges[`e${i}`] = createEdge({ id: `e${i}`, source: `n${i % 2000}`, target: `n${(i * 7 + 1) % 2000}` })
    let reads = 0
    const first: NodeItem = doc.nodes.n0
    Object.defineProperty(first, 'factory', { enumerable: true, get: () => ((reads += 1), undefined) })
    return { doc: frozen(doc), reads: () => reads }
  }

  it('one pass of the stage, which asks once for each of 2,000 shapes, walks the drawing once', () => {
    const { doc, reads } = large()
    expect(Object.keys(doc.nodes)).toHaveLength(2000)
    expect(Object.keys(doc.edges)).toHaveLength(3000)
    expect(saysWork(doc)).toBe(false)
    const once = reads()
    expect(once).toBeGreaterThan(0)
    for (let shape = 0; shape < 2000; shape++) saysWork(doc)
    expect(reads()).toBe(once)
  })

  it('a copy of the drawing that holds the same lists is answered without a walk, and one whose shapes changed is walked again', () => {
    const { doc, reads } = large()
    saysWork(doc)
    const once = reads()
    expect(saysWork({ ...doc, name: 'Named anew' })).toBe(false)
    expect(reads()).toBe(once)
    const changed = { ...doc, nodes: { ...doc.nodes, n1: { ...doc.nodes.n1, factory: { takes: 60 } } } }
    expect(saysWork(changed)).toBe(true)
    expect(reads()).toBeGreaterThan(once)
  })

  it.each(['edges', 'factory', 'diagrams', 'trail'] as const)('a drawing with the same shapes and other %s is walked again', (part) => {
    const { doc, reads } = large()
    saysWork(doc)
    const once = reads()
    const other = { edges: { ...doc.edges }, factory: { ...DEFAULT_FACTORY_DOC }, diagrams: {}, trail: [] }[part]
    saysWork(frozen({ ...doc, [part]: other }))
    expect(reads()).toBeGreaterThan(once)
  })

  it('a drawing with the same lists and another diagram open is walked again: the open diagram is read from the stage, not from its entry', () => {
    const inner = drawing([{ stores: { takes: 30 } }])
    const closed = drawing(PLAIN)
    closed.nodes.n0.explodesTo = 'inside'
    closed.diagrams = { inside: { id: 'inside', name: 'Inside shape 0', layers: inner.layers, groundLayerId: inner.groundLayerId, nodes: inner.nodes, edges: inner.edges, views: [] } }
    expect(saysWorkBy(frozen(closed))).toEqual(['shape'])
    const open: ArchDocument = { ...closed, openDiagramId: 'inside' }
    expect(saysWorkBy(open)).toEqual([])
    expect(saysWorkBy(closed)).toEqual(['shape'])
  })

  it('a drawing that can still be written in place is walked at every question: no answer of before is given', () => {
    const doc = drawing(PLAIN, [undefined])
    expect(saysWork(doc)).toBe(false)
    doc.nodes.n0.factory = { takes: 45 }
    expect(saysWorkBy(doc)).toEqual(['shape'])
    delete doc.nodes.n0.factory
    doc.edges.e0.factory = { role: 'call' }
    expect(saysWorkBy(doc)).toEqual(['connector'])
  })

  it('a drawing that its asker never writes in place is walked once though it is not frozen, and an asker that does not say so is walked again', () => {
    const doc = drawing(PLAIN, [undefined])
    let reads = 0
    Object.defineProperty(doc.nodes.n0, 'factory', { enumerable: true, get: () => ((reads += 1), undefined) })
    expect(saysWork(doc, true)).toBe(false)
    const once = reads
    expect(once).toBeGreaterThan(0)
    expect(saysWork({ ...doc, name: 'Named anew' }, true)).toBe(false)
    expect(reads).toBe(once)
    saysWork(doc)
    expect(reads).toBeGreaterThan(once)
  })
})
