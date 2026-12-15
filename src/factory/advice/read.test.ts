import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { contentOf, subDiagramsOf, trailOf } from '../../model/diagrams'
import { BUILT_IN_SCENARIOS } from '../../model/factory'
import type { ArchDocument, DiagramContent, DiagramFrame, EdgeFactory, ID, NodeFactory, ShapeKind, SubDiagram } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { countingShapes } from '../../model/testing/countingShapes'
import { loadSample } from '../../samples'
import { countingMap } from '../../testing/countingMap'
import { PROBLEM_TITLES, readFactory, simulate } from '../engine'
import type { FactoryGraph, Station } from '../engine/types'
import * as lensRules from '../lenses/rules'
import {
  asksPerson,
  diagramOf,
  drawingLines,
  endsOf,
  findingId,
  inScope,
  intendedFact,
  isCheck,
  isIntended,
  isMemory,
  isReleasePoint,
  isReview,
  isStore,
  linkOf,
  linksInto,
  linksOut,
  listNames,
  loopOf,
  lostOutcomes,
  nearest,
  nodeOf,
  readingOrder,
  readsOf,
  scopeOf,
  shortestWay,
  startsOf,
  stationOf,
  takesPart,
  upstreamAgent,
  wayAvoiding,
  writesOf,
} from './read'
import { gapsDoc } from './testkit'
import type { BuildCode, Way } from './types'

/* ------------------------------------------------------------ small drawings */

interface ShapeIn {
  id: ID
  concept?: string
  kind?: ShapeKind
  label?: string
  x?: number
  z?: number
  layer?: ID
  factory?: Partial<NodeFactory>
  /** The diagram inside it, by id. */
  inside?: ID
}

interface ConnectorIn {
  from: ID
  to: ID
  factory?: Partial<EdgeFactory>
}

interface DrawingIn {
  shapes: ShapeIn[]
  connectors?: ConnectorIn[]
  /** Bottom to top; the first is on the ground. */
  layers?: ID[]
}

function fill(content: DiagramContent, input: DrawingIn): void {
  input.shapes.forEach((spec, index) => {
    const node = createNode({
      id: spec.id,
      layerId: spec.layer ?? content.groundLayerId,
      theme: 'classic',
      x: spec.x ?? index * 240,
      z: spec.z ?? 0,
      ...(spec.concept ? { concept: spec.concept } : { kind: spec.kind ?? 'roundedBox' }),
      ...(spec.label === undefined ? (spec.concept ? {} : { label: spec.id }) : { label: spec.label }),
    })
    if (spec.factory) node.factory = spec.factory
    if (spec.inside) node.explodesTo = spec.inside
    content.nodes[spec.id] = node
  })
  for (const spec of input.connectors ?? []) {
    const id = `${spec.from}-${spec.to}`
    const edge = createEdge({ id, source: spec.from, target: spec.to })
    if (spec.factory) edge.factory = spec.factory
    content.edges[id] = edge
  }
}

/** A document drawn in the classic shapes, left to right 240 apart unless a shape says where it stands. */
function drawing(input: DrawingIn, inner: Record<ID, DrawingIn> = {}): ArchDocument {
  const doc = createDocument('Test')
  if (input.layers) {
    doc.layers = input.layers.map((name, index) => createLayer(name, index, name))
    doc.groundLayerId = doc.layers[0].id
  }
  fill(doc, input)
  const diagrams: Record<ID, SubDiagram> = {}
  for (const [id, content] of Object.entries(inner)) {
    const layers = (content.layers ?? [`${id}-ground`]).map((name, index) => createLayer(name, index, name))
    const sub: SubDiagram = { id, name: `Inside ${id}`, layers, groundLayerId: layers[0].id, nodes: {}, edges: {}, views: [] }
    fill(sub, content)
    diagrams[id] = sub
  }
  if (Object.keys(diagrams).length > 0) doc.diagrams = diagrams
  return doc
}

/** The document with the diagram inside a shape open, as the document store opens it. */
function enter(doc: ArchDocument, nodeId: ID): ArchDocument {
  const target = doc.nodes[nodeId].explodesTo as ID
  const frame: DiagramFrame = { ...contentOf(doc), diagramId: doc.openDiagramId ?? null, viaNodeId: nodeId }
  return { ...doc, ...contentOf(subDiagramsOf(doc)[target]), openDiagramId: target, trail: [...trailOf(doc), frame] }
}

function st(g: FactoryGraph, id: string): Station {
  const station = g.stations.get(id)
  if (!station) throw new Error(`no station ${id}`)
  return station
}

const names = (stations: readonly Station[]): string[] => stations.map((station) => station.id)
const wayNames = (way: Way | null): string | null => (way ? `${way.stations.map((s) => s.id).join(' > ')} | ${way.links.map((l) => l.id).join(' ')}` : null)

const flow = { role: 'flow' } as const
const call = { role: 'call' } as const

/** A line with a diagram inside its second shape, which a second doorway shares. */
function withInside(): ArchDocument {
  return drawing(
    {
      shapes: [
        { id: 'start', concept: 'chat-message' },
        { id: 'ci', concept: 'ci-pipeline', inside: 'steps' },
        { id: 'ci2', concept: 'ci-pipeline', label: 'Second CI', inside: 'steps' },
        { id: 'prod', concept: 'production' },
        { id: 'area', kind: 'zone', x: 2000 },
        { id: 'memo', kind: 'note', x: 2400 },
      ],
      connectors: [
        { from: 'start', to: 'ci', factory: flow },
        { from: 'ci', to: 'ci2', factory: flow },
        { from: 'ci2', to: 'prod', factory: flow },
      ],
    },
    {
      steps: {
        shapes: [
          { id: 'lint', concept: 'lint' },
          { id: 'build', concept: 'build' },
          { id: 'unit', concept: 'unit-tests' },
          { id: 'sticky', kind: 'note', x: 1200 },
        ],
        connectors: [
          { from: 'lint', to: 'build', factory: flow },
          { from: 'build', to: 'unit', factory: flow },
        ],
      },
    },
  )
}

/**
 * Tickets and chat messages both go into a shape whose diagram has four triggers: one for tasks and three for
 * requests, of which work can only ever come in at the first.
 */
function twoKindsInside(): ArchDocument {
  return drawing(
    {
      shapes: [
        { id: 'tickets', concept: 'new-ticket' },
        { id: 'chats', concept: 'chat-message' },
        { id: 'door', concept: 'ephemeral-agent', label: 'Door', inside: 'in' },
      ],
      connectors: [
        { from: 'tickets', to: 'door', factory: flow },
        { from: 'chats', to: 'door', factory: flow },
      ],
    },
    {
      in: {
        shapes: [
          { id: 'forTasks', concept: 'new-ticket', label: 'For tasks' },
          { id: 'forRequests', concept: 'chat-message', label: 'For requests' },
          { id: 'second', concept: 'trigger', label: 'Second for requests' },
          { id: 'third', concept: 'api-call', label: 'Third for requests' },
          { id: 'work', concept: 'planning' },
        ],
        connectors: [
          { from: 'forTasks', to: 'work', factory: flow },
          { from: 'forRequests', to: 'work', factory: flow },
          { from: 'second', to: 'work', factory: flow },
          { from: 'third', to: 'work', factory: flow },
        ],
      },
    },
  )
}

/** How often work stood at each shape in a working day: for seeing where it really came into the diagram inside a shape. */
function stoodAt(g: FactoryGraph): Map<string, number> {
  const day = BUILT_IN_SCENARIOS.find((scenario) => scenario.id === 'builtin:day')
  if (!day) throw new Error('the working day is gone')
  const stood = new Map<string, number>()
  for (const span of simulate(g, day).spans) if (span.kind !== 'move') stood.set(span.at, (stood.get(span.at) ?? 0) + 1)
  return stood
}

/* ------------------------------------------------------------ finding one's way */

describe("finding one's way", () => {
  it('scopeOf names the diagram on the stage as the engine does', () => {
    const doc = drawing({ shapes: [{ id: 'a', inside: 'one' }] }, { one: { shapes: [{ id: 'b', inside: 'two' }] }, two: { shapes: [{ id: 'c' }] } })
    expect(scopeOf(doc)).toBe('')
    const first = enter(doc, 'a')
    expect(scopeOf(first)).toBe('a')
    expect(scopeOf(enter(first, 'b'))).toBe('a/b')
  })

  it('inScope gives every shape of one diagram, those that take no part included', () => {
    const g = readFactory(withInside())
    expect(names(inScope(g, ''))).toEqual(['start', 'ci', 'ci2', 'prod', 'area', 'memo'])
    expect(names(inScope(g, 'ci'))).toEqual(['ci/lint', 'ci/build', 'ci/unit', 'ci/sticky'])
    expect(names(inScope(g, 'ci2'))).toEqual(['ci2/lint', 'ci2/build', 'ci2/unit', 'ci2/sticky'])
    expect(inScope(g, 'nowhere')).toEqual([])
    expect(inScope(g, '').filter(takesPart).map((s) => s.id)).toEqual(['start', 'ci', 'ci2', 'prod'])
    expect(takesPart(st(g, 'ci/sticky'))).toBe(false)
  })

  it('diagramOf and nodeOf are right whichever diagram is open', () => {
    const doc = withInside()
    const open = enter(doc, 'ci')
    // What is edited while the inner diagram is open is in the document itself; its entry in `diagrams` is stale.
    const live: ArchDocument = { ...open, nodes: { ...open.nodes, lint: { ...open.nodes.lint, label: 'Lint, live' } } }
    for (const d of [doc, open, live]) {
      expect(nodeOf(d, { node: 'start' })?.label).toBe('Chat message')
      expect(Object.keys(diagramOf(d)?.nodes ?? {})).toEqual(['start', 'ci', 'ci2', 'prod', 'area', 'memo'])
      expect(Object.keys(diagramOf(d, null)?.nodes ?? {})).toHaveLength(6)
      expect(Object.keys(diagramOf(d, 'steps')?.nodes ?? {})).toEqual(['lint', 'build', 'unit', 'sticky'])
      expect(nodeOf(d, { node: 'unit', diagram: 'steps' })?.concept).toBe('unit-tests')
      expect(nodeOf(d, { node: 'unit' })).toBeUndefined()
      expect(nodeOf(d, { node: 'start', diagram: 'steps' })).toBeUndefined()
      expect(diagramOf(d, 'gone')).toBeUndefined()
      expect(nodeOf(d, { node: 'constructor' })).toBeUndefined()
    }
    expect(nodeOf(doc, { node: 'lint', diagram: 'steps' })?.label).toBe('Lint')
    expect(nodeOf(live, { node: 'lint', diagram: 'steps' })?.label).toBe('Lint, live')
  })

  it('stationOf and linkOf give the first copy when several shapes share one inner diagram', () => {
    const g = readFactory(withInside())
    expect(stationOf(g, { node: 'prod' })?.id).toBe('prod')
    expect(stationOf(g, { node: 'unit', diagram: 'steps' })?.id).toBe('ci/unit')
    expect(stationOf(g, { node: 'unit' })).toBeUndefined()
    expect(stationOf(g, { node: 'prod', diagram: 'steps' })).toBeUndefined()
    expect(linkOf(g, { edge: 'start-ci' })?.id).toBe('start-ci')
    expect(linkOf(g, { edge: 'lint-build', diagram: 'steps' })?.id).toBe('ci/lint-build')
    expect(linkOf(g, { edge: 'lint-build' })).toBeUndefined()
  })

  it('linksInto and linksOut give the connectors at a shape, of one role when asked', () => {
    const doc = drawing({
      shapes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
      connectors: [
        { from: 'a', to: 'b', factory: flow },
        { from: 'b', to: 'c', factory: call },
        { from: 'b', to: 'd', factory: { role: 'uses' } },
        { from: 'd', to: 'b', factory: { role: 'link' } },
        { from: 'c', to: 'b', factory: flow },
      ],
    })
    const g = readFactory(doc)
    const b = st(g, 'b')
    expect(linksInto(g, b).map((l) => l.id)).toEqual(['a-b', 'd-b', 'c-b'])
    expect(linksInto(g, b, 'flow').map((l) => l.id)).toEqual(['a-b', 'c-b'])
    expect(linksInto(g, b, 'link').map((l) => l.id)).toEqual(['d-b'])
    expect(linksOut(g, b).map((l) => l.id)).toEqual(['b-c', 'b-d'])
    expect(linksOut(g, b, 'call').map((l) => l.id)).toEqual(['b-c'])
    expect(linksOut(g, b, 'uses').map((l) => l.id)).toEqual(['b-d'])
    expect(linksOut(g, b, 'flow')).toEqual([])
    // A list of the caller's own: changing it changes nothing here.
    linksOut(g, b).length = 0
    expect(linksOut(g, b)).toHaveLength(2)
  })
})

/* ------------------------------------------------------------ the words of 7.1 */

describe('the words of 7.1', () => {
  it('a check is a shape with an outcome that is bad or a warning', () => {
    const g = readFactory(
      drawing({
        shapes: [
          { id: 'start', concept: 'chat-message' },
          { id: 'tests', concept: 'unit-tests' }, // passed, failed
          { id: 'reviewer', concept: 'reviewer' }, // approved, changed
          { id: 'router', concept: 'risk-router' }, // routine, risky: neither bad nor a warning
          { id: 'pr', concept: 'pull-request' }, // always done
          { id: 'never', factory: { outcomes: { passed: 1, failed: 0 } } },
          { id: 'mine', factory: { outcomes: { fine: 0.5, objected: 0.5 } } },
          { id: 'line', concept: 'inbox', factory: { outcomes: { passed: 0.5, failed: 0.5 } } },
          { id: 'out', concept: 'unit-tests', factory: { role: 'none' } },
        ],
        // The start hands work on, so that no shape of the list has to stand in as the start.
        connectors: [{ from: 'start', to: 'pr', factory: flow }],
      }),
    )
    const checks = (id: string): boolean => isCheck(st(g, id))
    expect(checks('tests')).toBe(true)
    expect(checks('reviewer')).toBe(true)
    expect(checks('router')).toBe(false)
    expect(checks('pr')).toBe(false)
    // A share of none is an outcome it never ends with: it cannot say no.
    expect(checks('never')).toBe(false)
    expect(checks('mine')).toBe(true)
    // A waiting place, a shape that starts work and a shape left out of runs end no visit with an outcome of their own.
    expect(checks('line')).toBe(false)
    expect(checks('start')).toBe(false)
    expect(checks('out')).toBe(false)
  })

  it('a check that only stands in as the start is not one: it does no work of its own', () => {
    const g = readFactory(drawing({ shapes: [{ id: 'tests', concept: 'unit-tests' }, { id: 'prod', concept: 'production' }], connectors: [{ from: 'tests', to: 'prod', factory: flow }] }))
    expect(st(g, 'tests').role).toBe('source')
    expect(isCheck(st(g, 'tests'))).toBe(false)
  })

  it('a review is a check worked by a person or an agent, or an evaluator, holdout scenarios or a code review', () => {
    const g = readFactory(
      drawing({
        shapes: [
          { id: 'start', concept: 'chat-message' },
          { id: 'person', concept: 'reviewer' },
          { id: 'agent', concept: 'reviewer-agent' },
          { id: 'gate', concept: 'approval-gate' },
          { id: 'hitl', concept: 'human-in-the-loop' },
          { id: 'tests', concept: 'unit-tests' },
          { id: 'evals', concept: 'evals' },
          { id: 'ci', concept: 'ci-pipeline' },
          { id: 'judge', concept: 'evaluator' },
          { id: 'holdout', concept: 'holdout-scenarios' },
          { id: 'cr', concept: 'code-review' },
          { id: 'alwaysYes', concept: 'evaluator', factory: { outcomes: {} } },
          { id: 'coder', concept: 'ephemeral-agent' },
          { id: 'box', factory: { by: 'agent', outcomes: { approved: 0.7, rejected: 0.3 } } },
          { id: 'robot', factory: { by: 'code', outcomes: { approved: 0.7, rejected: 0.3 } } },
          { id: 'out', concept: 'code-review', factory: { role: 'none' } },
        ],
        // The start hands work on, so that no shape of the list has to stand in as the start.
        connectors: [{ from: 'start', to: 'coder', factory: flow }],
      }),
    )
    const reviews = (id: string): boolean => isReview(st(g, id))
    expect(['person', 'agent', 'gate', 'hitl'].map(reviews)).toEqual([true, true, true, true])
    // Checks worked by code are not reviews.
    expect(['tests', 'evals', 'ci', 'robot'].map(reviews)).toEqual([false, false, false, false])
    expect(['tests', 'evals', 'ci', 'robot'].map((id) => isCheck(st(g, id)))).toEqual([true, true, true, true])
    // The three concepts are reviews whoever works them, and whatever outcomes they were given.
    expect(['judge', 'holdout', 'cr', 'alwaysYes'].map(reviews)).toEqual([true, true, true, true])
    expect(st(g, 'judge').by).toBe('code')
    // An agent that judges nothing is not one; a basic shape an agent works that can say no is.
    expect(reviews('coder')).toBe(false)
    expect(reviews('box')).toBe(true)
    expect(reviews('out')).toBe(false)
  })

  it('asks a person: straight to a person, into a waiting place people serve, or through a shape that asks', () => {
    const g = readFactory(
      drawing({
        shapes: [
          { id: 'straight', concept: 'ephemeral-agent' },
          { id: 'human', concept: 'human-in-the-loop' },
          { id: 'viaInbox', concept: 'ephemeral-agent' },
          { id: 'inbox', concept: 'inbox' },
          { id: 'reviewer', concept: 'reviewer' },
          { id: 'deadInbox', concept: 'ephemeral-agent' },
          { id: 'nobody', concept: 'inbox', label: 'Nobody reads this' },
          { id: 'toAgents', concept: 'ephemeral-agent' },
          { id: 'queue', concept: 'work-queue' },
          { id: 'worker', concept: 'ephemeral-agent' },
          { id: 'handsOver', concept: 'ephemeral-agent' },
          { id: 'two', concept: 'orchestrator' },
          { id: 'three', concept: 'orchestrator' },
          { id: 'four', concept: 'orchestrator' },
          { id: 'tool', concept: 'ask-person' },
          { id: 'product', concept: 'product-person' },
          { id: 'askStart', concept: 'ephemeral-agent' },
        ],
        connectors: [
          { from: 'straight', to: 'human', factory: call },
          { from: 'viaInbox', to: 'inbox', factory: call },
          { from: 'inbox', to: 'reviewer', factory: flow },
          { from: 'deadInbox', to: 'nobody', factory: call },
          { from: 'toAgents', to: 'queue', factory: call },
          { from: 'queue', to: 'worker', factory: flow },
          { from: 'handsOver', to: 'reviewer', factory: flow },
          // four calls three calls two calls the tool, which asks the inbox.
          { from: 'four', to: 'three', factory: call },
          { from: 'three', to: 'two', factory: call },
          { from: 'two', to: 'tool', factory: call },
          { from: 'tool', to: 'inbox', factory: call },
          { from: 'askStart', to: 'product', factory: call },
        ],
      }),
    )
    const asks = (id: string): boolean => asksPerson(st(g, id), g)
    expect(asks('straight')).toBe(true)
    expect(asks('viaInbox')).toBe(true)
    expect(asks('deadInbox')).toBe(false)
    expect(asks('toAgents')).toBe(false)
    // A hand-off to a person is not an ask: the work goes to the person and stays there.
    expect(asks('handsOver')).toBe(false)
    // Three calls deep at most: the tool asks (1), two asks through it (2), three through two (3), four is one too many.
    expect(['tool', 'two', 'three', 'four'].map(asks)).toEqual([true, true, true, false])
    // A person who only starts work answers nothing.
    expect(asks('askStart')).toBe(false)
    expect(asks('human')).toBe(false)
  })

  it('a shape with a diagram inside asks a person when a shape inside it does', () => {
    const doc = drawing(
      {
        shapes: [
          { id: 'agent', concept: 'ephemeral-agent', inside: 'loop' },
          { id: 'plain', concept: 'ephemeral-agent', inside: 'quiet' },
        ],
      },
      {
        loop: {
          shapes: [
            { id: 'think', concept: 'agent-loop' },
            { id: 'ask', concept: 'ask-person' },
            { id: 'inbox', concept: 'inbox' },
            { id: 'human', concept: 'human-in-the-loop' },
          ],
          connectors: [
            { from: 'think', to: 'ask', factory: call },
            { from: 'ask', to: 'inbox', factory: call },
            { from: 'inbox', to: 'human', factory: flow },
          ],
        },
        quiet: { shapes: [{ id: 'think', concept: 'agent-loop' }] },
      },
    )
    const g = readFactory(doc)
    expect(asksPerson(st(g, 'agent'), g)).toBe(true)
    expect(asksPerson(st(g, 'agent/think'), g)).toBe(true)
    expect(asksPerson(st(g, 'plain'), g)).toBe(false)
  })

  it('a release point is one of six concepts, or a basic shape whose name has the whole word', () => {
    const g = readFactory(
      drawing({
        shapes: [
          { id: 'production', concept: 'production' },
          { id: 'release', concept: 'release' },
          { id: 'deploy', concept: 'deploy' },
          { id: 'cd', concept: 'cd-pipeline' },
          { id: 'mq', concept: 'merge-queue' },
          { id: 'staging', concept: 'staging' },
          { id: 'renamed', concept: 'production', label: 'Live' },
          { id: 'folder', concept: 'folder', label: 'Release notes' },
          { id: 'b1', label: 'Deploy to production' },
          { id: 'b2', label: 'MERGE\nto main' },
          { id: 'b3', label: 'Ship a release.' },
          { id: 'b4', label: 'Deployment notes' },
          { id: 'b5', label: 'Released' },
          { id: 'b6', label: 'Préproduction' },
          { id: 'b7', label: 'Merger' },
          { id: 'b8', label: 'Go to Production!' },
          { id: 'b9', kind: 'diamond', label: 'deploy?' },
        ],
      }),
    )
    const releases = (id: string): boolean => isReleasePoint(st(g, id))
    expect(['production', 'release', 'deploy', 'cd', 'mq', 'renamed'].map(releases)).toEqual([true, true, true, true, true, true])
    expect(['staging', 'folder'].map(releases)).toEqual([false, false])
    // Octopus Deploy is a release point as Deploy is.
    expect(isReleasePoint({ ...st(g, 'deploy'), concept: 'octopus-deploy' })).toBe(true)
    expect(['b1', 'b2', 'b3', 'b8', 'b9'].map(releases)).toEqual([true, true, true, true, true])
    expect(['b4', 'b5', 'b6', 'b7'].map(releases)).toEqual([false, false, false, false])
  })

  it('a store is the lenses\' (2.7): a Context shape that takes part, a session, a secret or a checkpoint; a memory is one of three stores', () => {
    const stores = ['rag-db', 'long-term-memory', 'short-term-memory', 'memory-index', 'folder', 'agent-session', 'secret', 'checkpoint']
    // What the first wave also took for a store, and the legend does not ring: the records, the registries, a database, a cache, storage.
    const others = ['traces', 'audit-log', 'skill-registry', 'artifact-registry', 'database', 'cache', 'storage', 'shared-filesystem', 'pull-request', 'llm-gateway', 'ephemeral-agent', 'monitoring', 'inbox']
    const g = readFactory(
      drawing({
        shapes: [...stores, ...others].map((concept) => ({ id: concept, concept })).concat([{ id: 'cylinder', kind: 'cylinder', label: 'Database' } as never]),
      }),
    )
    expect(stores.filter((id) => isStore(st(g, id)))).toEqual(stores)
    expect(others.filter((id) => isStore(st(g, id)))).toEqual([])
    // A zone of the family takes no part, so it is no store.
    expect(st(g, 'shared-filesystem').family).toBe('Context')
    expect(takesPart(st(g, 'shared-filesystem'))).toBe(false)
    // A basic shape is of no family, whatever it looks like or is called.
    expect(isStore(st(g, 'cylinder'))).toBe(false)
    expect([...stores, ...others].filter((id) => isMemory(st(g, id)))).toEqual(['long-term-memory', 'short-term-memory', 'memory-index'])
    // One rule, whoever asks: the names of this module are the lenses' own functions.
    expect(isStore).toBe(lensRules.isStore)
    expect(readsOf).toBe(lensRules.readsOf)
    expect(writesOf).toBe(lensRules.writesOf)
  })

  it('a write is a hand-off into a store, or a connector into it that carries a memory write, a trace or a file; every other connector in reads, and so does a hand-off or a relation out', () => {
    const g = readFactory(
      drawing({
        shapes: [
          { id: 'store', concept: 'rag-db' },
          { id: 'writer', concept: 'ephemeral-agent' },
          { id: 'tracer', concept: 'ephemeral-agent' },
          { id: 'filer', concept: 'ephemeral-agent' },
          { id: 'reader', concept: 'ephemeral-agent' },
          { id: 'usual', concept: 'ephemeral-agent' },
          { id: 'feeder', concept: 'ephemeral-agent' },
          { id: 'next', concept: 'ephemeral-agent' },
          { id: 'holder', concept: 'ephemeral-agent' },
          { id: 'owner', concept: 'ephemeral-agent' },
          { id: 'console', concept: 'agent-console' },
        ],
        connectors: [
          { from: 'writer', to: 'store', factory: { role: 'call', carries: 'memory' } },
          { from: 'tracer', to: 'store', factory: { role: 'call', carries: 'trace' } },
          { from: 'filer', to: 'store', factory: { role: 'flow', carries: 'file' } },
          { from: 'reader', to: 'store', factory: { role: 'call', carries: 'context' } },
          { from: 'usual', to: 'store', factory: call },
          { from: 'feeder', to: 'store', factory: flow },
          { from: 'store', to: 'next', factory: flow },
          { from: 'holder', to: 'store', factory: { role: 'uses' } },
          { from: 'owner', to: 'store', factory: { role: 'link' } },
          { from: 'store', to: 'console', factory: { role: 'link' } },
        ],
      }),
    )
    const store = st(g, 'store')
    // A write by what the connector carries, whatever its role (a hand-off that brings a file writes it), and
    // every hand-off in: the work is put there.
    expect(writesOf(store, g).map((l) => l.id)).toEqual(['writer-store', 'tracer-store', 'filer-store', 'feeder-store'])
    // Every other connector in reads (a call that does not say what it carries has the usual kind for a store, a
    // context read), then the hand-off and the relation out.
    expect(readsOf(store, g).map((l) => l.id)).toEqual(['reader-store', 'usual-store', 'holder-store', 'owner-store', 'store-next', 'store-console'])
  })

  it('an end is a shape that a hand-off reaches and no hand-off leaves', () => {
    const g = readFactory(
      drawing({
        shapes: [{ id: 'a', concept: 'chat-message' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'called' }, { id: 'alone' }, { id: 'lonelyStart', concept: 'webhook' }],
        connectors: [
          { from: 'a', to: 'b', factory: flow },
          { from: 'b', to: 'c', factory: flow },
          { from: 'b', to: 'd', factory: flow },
          { from: 'c', to: 'called', factory: call },
          { from: 'd', to: 'called', factory: { role: 'link' } },
        ],
      }),
    )
    expect(names(endsOf(g))).toEqual(['c', 'd'])
    expect(names(endsOf(g, ''))).toEqual(['c', 'd'])
    const inside = readFactory(withInside())
    expect(names(endsOf(inside))).toEqual(['prod'])
    expect(names(endsOf(inside, 'ci'))).toEqual(['ci/unit'])
    expect(names(endsOf(inside, 'ci2'))).toEqual(['ci2/unit'])
  })

  it('the upstream agent is the nearest shape worked by an agent, walking hand-offs backwards', () => {
    const g = readFactory(
      drawing({
        shapes: [
          { id: 'start', concept: 'chat-message' },
          { id: 'far', concept: 'orchestrator' },
          { id: 'step', concept: 'pull-request' },
          { id: 'near', concept: 'ephemeral-agent' },
          { id: 'tests', concept: 'unit-tests' },
          { id: 'evals', concept: 'evals' },
          { id: 'late', concept: 'ephemeral-agent', label: 'Drawn later' },
          { id: 'early', concept: 'ephemeral-agent', label: 'Drawn earlier, joined later' },
          { id: 'meet', concept: 'pull-request' },
          { id: 'loner', concept: 'ephemeral-agent' },
        ],
        connectors: [
          { from: 'start', to: 'far', factory: flow },
          { from: 'far', to: 'step', factory: flow },
          { from: 'step', to: 'near', factory: flow },
          { from: 'near', to: 'tests', factory: flow },
          { from: 'tests', to: 'evals', factory: flow },
          // Two agents as near to `meet`; the connector of the one drawn later comes first.
          { from: 'early', to: 'meet', factory: flow },
          { from: 'late', to: 'meet', factory: flow },
          { from: 'loner', to: 'loner', factory: flow },
          { from: 'near', to: 'meet', factory: call },
        ],
      }),
    )
    const upstream = (id: string): string | null => upstreamAgent(st(g, id), g)?.id ?? null
    expect(upstream('tests')).toBe('near')
    expect(upstream('evals')).toBe('near')
    // Never the shape itself: the agent before it.
    expect(upstream('near')).toBe('far')
    expect(upstream('step')).toBe('far')
    expect(upstream('far')).toBeNull()
    expect(upstream('start')).toBeNull()
    // Two as near: the one drawn first, whichever connector was drawn first. A call is not a way back.
    expect(upstream('meet')).toBe('late')
    expect(upstream('loner')).toBeNull()
  })

  it('the upstream agent of two as near is the one drawn first', () => {
    const g = readFactory(
      drawing({
        shapes: [{ id: 'first', concept: 'ephemeral-agent' }, { id: 'second', concept: 'ephemeral-agent' }, { id: 'meet', concept: 'pull-request' }],
        connectors: [
          { from: 'second', to: 'meet', factory: flow },
          { from: 'first', to: 'meet', factory: flow },
        ],
      }),
    )
    expect(upstreamAgent(st(g, 'meet'), g)?.id).toBe('first')
  })

  it('the upstream agent is not a shape that only mends what failed and hands it back: a CI fixer beside the line', () => {
    const line = (more: Array<{ from: string; to: string; factory: Partial<EdgeFactory> }> = []): FactoryGraph =>
      readFactory(
        drawing({
          shapes: [
            { id: 'chat', concept: 'chat-message' },
            { id: 'coder', concept: 'ephemeral-agent' },
            { id: 'pr', concept: 'pull-request' },
            { id: 'tests', concept: 'unit-tests' },
            { id: 'evals', concept: 'evals' },
            { id: 'fixer', concept: 'ci-fixer-agent' },
            { id: 'review', concept: 'reviewer' },
            { id: 'retest', concept: 'unit-tests', label: 'Retest' },
          ],
          connectors: [
            { from: 'chat', to: 'coder', factory: flow },
            { from: 'coder', to: 'pr', factory: flow },
            { from: 'pr', to: 'tests', factory: flow },
            { from: 'tests', to: 'evals', factory: flow },
            { from: 'evals', to: 'review', factory: flow },
            // The fixer takes what failed at both checks and hands what it mended back to the first.
            { from: 'tests', to: 'fixer', factory: { role: 'flow', on: 'failed' } },
            { from: 'evals', to: 'fixer', factory: { role: 'flow', on: 'failed' } },
            { from: 'fixer', to: 'tests', factory: flow },
            ...more,
          ],
        }),
      )
    const g = line()
    const upstream = (graph: FactoryGraph, id: string): string | null => upstreamAgent(st(graph, id), graph)?.id ?? null
    // The fixer is one hand-off back from Unit tests and the agent that did the work is two: the work came from the agent.
    expect(upstream(g, 'tests')).toBe('coder')
    expect(upstream(g, 'evals')).toBe('coder')
    expect(upstream(g, 'review')).toBe('coder')
    // What the fixer hands on to a shape of its own is that shape's work: there it is the agent upstream.
    const on = line([{ from: 'fixer', to: 'retest', factory: flow }])
    expect(upstream(on, 'retest')).toBe('fixer')
    expect(upstream(on, 'tests')).toBe('coder')
    // An agent that is also handed plain work is in the line, whatever comes back to it.
    const inLine = line([{ from: 'pr', to: 'fixer', factory: flow }])
    expect(upstream(inLine, 'tests')).toBe('fixer')
  })

  it('nor is it a CI fixer whose own hand-off for what it gave up on leads to the shape: that is not the way the work came', () => {
    const drawn = (more: Array<{ from: string; to: string; factory: Partial<EdgeFactory> }>): FactoryGraph =>
      readFactory(
        drawing({
          shapes: [
            { id: 'chat', concept: 'chat-message' },
            { id: 'coder', concept: 'ephemeral-agent' },
            { id: 'pr', concept: 'pull-request' },
            { id: 'ci', concept: 'ci-pipeline' },
            { id: 'review', concept: 'reviewer' },
            { id: 'fixer', concept: 'ci-fixer-agent' },
            { id: 'oncall', concept: 'on-call' },
          ],
          connectors: [
            { from: 'chat', to: 'coder', factory: flow },
            { from: 'coder', to: 'pr', factory: flow },
            { from: 'pr', to: 'ci', factory: flow },
            { from: 'ci', to: 'review', factory: { role: 'flow', on: 'passed' } },
            { from: 'ci', to: 'fixer', factory: { role: 'flow', on: 'failed' } },
            { from: 'fixer', to: 'ci', factory: flow },
            ...more,
          ],
        }),
      )
    const upstream = (graph: FactoryGraph, id: string): string | null => upstreamAgent(st(graph, id), graph)?.id ?? null
    // As "Add a CI fixer, 3 laps" draws it: what the fixer gave up on goes to the reviewer, who leads back to
    // nobody. The fixer is one hand-off back from the reviewer and the agent that did the work is three.
    const gaveUp = drawn([{ from: 'fixer', to: 'review', factory: { role: 'flow', on: 'gaveUp' } }])
    expect(upstream(gaveUp, 'review')).toBe('coder')
    expect(upstream(gaveUp, 'ci')).toBe('coder')
    // The same for any bad outcome the fixer hands on: what it could not mend.
    expect(upstream(drawn([{ from: 'fixer', to: 'review', factory: { role: 'flow', on: 'failed' } }]), 'review')).toBe('coder')
    // A shape that is handed nothing but what the fixer gave up on has the fixer upstream: its work came from there.
    expect(upstream(drawn([{ from: 'fixer', to: 'oncall', factory: { role: 'flow', on: 'gaveUp' } }]), 'oncall')).toBe('fixer')
    // And a plain hand-off from the fixer to the reviewer is work the fixer did: the fixer is upstream.
    expect(upstream(drawn([{ from: 'fixer', to: 'review', factory: flow }]), 'review')).toBe('fixer')
  })

  it('the upstream agent can be an agent that nothing but a way back leads to, when it alone hands work on', () => {
    const g = readFactory(
      drawing({
        shapes: [{ id: 'agent', concept: 'ephemeral-agent' }, { id: 'tests', concept: 'unit-tests' }, { id: 'done', concept: 'production' }],
        connectors: [
          { from: 'agent', to: 'tests', factory: flow },
          { from: 'tests', to: 'done', factory: { role: 'flow', on: 'passed' } },
          { from: 'tests', to: 'agent', factory: { role: 'flow', on: 'failed' } },
        ],
      }),
    )
    // Every hand-off into the agent asks for failed, and still it did the work: nothing else hands work to the tests.
    expect(upstreamAgent(st(g, 'tests'), g)?.id).toBe('agent')
  })

  it('the nearest is by distance on the layer, then on the layers next to it', () => {
    const doc = drawing({
      layers: ['low', 'mid', 'high'],
      shapes: [
        { id: 'me', layer: 'mid', x: 0, z: 0 },
        { id: 'east', layer: 'mid', x: 400, z: 0 },
        { id: 'west', layer: 'mid', x: -400, z: 0 },
        { id: 'south', layer: 'mid', x: 0, z: 300 },
        { id: 'above', layer: 'high', x: 10, z: 0 },
        { id: 'below', layer: 'low', x: 20, z: 0 },
        { id: 'belowFar', layer: 'low', x: 900, z: 0 },
      ],
    })
    const g = readFactory(doc)
    const among = (...ids: string[]): Station[] => ids.map((id) => st(g, id))
    const me = st(g, 'me')
    expect(nearest(doc, me, [...g.stations.values()])?.id).toBe('south')
    // Two as near: the one drawn first.
    expect(nearest(doc, me, among('west', 'east'))?.id).toBe('east')
    expect(nearest(doc, me, among('east', 'west'))?.id).toBe('east')
    // A shape on the same layer comes before a nearer one on another.
    expect(nearest(doc, me, among('above', 'east'))?.id).toBe('east')
    expect(nearest(doc, me, among('above', 'below', 'belowFar'))?.id).toBe('above')
    expect(nearest(doc, me, among('belowFar', 'below'))?.id).toBe('below')
    // From the lowest layer, the layer next to it comes before the one two away.
    expect(nearest(doc, st(g, 'below'), among('above', 'west'))?.id).toBe('west')
    expect(nearest(doc, me, among('me'))).toBeNull()
    expect(nearest(doc, me, [])).toBeNull()
  })

  it('the nearest is found in a diagram inside a shape, whichever diagram is open', () => {
    const doc = withInside()
    const g = readFactory(doc)
    const inside = inScope(g, 'ci')
    for (const d of [doc, enter(doc, 'ci')]) {
      expect(nearest(d, st(g, 'ci/lint'), inside)?.id).toBe('ci/build')
      expect(nearest(d, st(g, 'ci/unit'), inside)?.id).toBe('ci/build')
      // Shapes of another diagram are never near.
      expect(nearest(d, st(g, 'ci/lint'), inScope(g, ''))).toBeNull()
      expect(nearest(d, st(g, 'start'), [...g.stations.values()])?.id).toBe('ci')
    }
  })

  it('readingOrder: the layers from the top one down; on a layer, rows of 200 from north to south, each from west to east', () => {
    const doc = drawing({
      layers: ['ground', 'top'],
      shapes: [
        { id: 'g-south-east', layer: 'ground', x: 300, z: 200 },
        { id: 'g-north-east', layer: 'ground', x: 300, z: 0 },
        { id: 'g-north-west', layer: 'ground', x: -300, z: 150 },
        { id: 'g-south-west', layer: 'ground', x: -300, z: 399 },
        { id: 't-east', layer: 'top', x: 500, z: 900 },
        { id: 't-west', layer: 'top', x: 0, z: 1000 },
      ],
    })
    const g = readFactory(doc)
    const all = [...g.stations.values()]
    expect(names(readingOrder(doc, all))).toEqual(['t-west', 't-east', 'g-north-west', 'g-north-east', 'g-south-west', 'g-south-east'])
    // A few shapes come out in the order the whole diagram gives them.
    expect(names(readingOrder(doc, [st(g, 'g-south-east'), st(g, 'g-north-west'), st(g, 't-east')]))).toEqual(['t-east', 'g-north-west', 'g-south-east'])
    expect(readingOrder(doc, [])).toEqual([])
  })

  it('startsOf: the entries in order, without a start that hands nothing on', () => {
    const doc = drawing({
      shapes: [
        { id: 'product', concept: 'product-person', x: 0, z: 0 },
        { id: 'webhook', concept: 'webhook', x: 240, z: 300 },
        { id: 'chat', concept: 'chat-message', x: 0, z: 300 },
        { id: 'agent', concept: 'ephemeral-agent', x: 480, z: 300 },
      ],
      connectors: [
        { from: 'product', to: 'chat', factory: { role: 'link' } },
        { from: 'chat', to: 'agent', factory: flow },
        { from: 'webhook', to: 'agent', factory: flow },
      ],
    })
    const g = readFactory(doc)
    // Product is a start by what it is and hands nothing on: whether or not the engine lists it, it is not said.
    expect(g.entries.filter((id) => id !== 'product')).toEqual(['chat', 'webhook'])
    expect(names(startsOf(g))).toEqual(['chat', 'webhook'])
    expect(names(startsOf(g, ''))).toEqual(['chat', 'webhook'])
    expect(names(startsOf({ ...g, entries: ['product', 'webhook', 'chat'] }))).toEqual(['webhook', 'chat'])
    // When that leaves none: the entries as they are.
    expect(names(startsOf({ ...g, entries: ['product'] }))).toEqual(['product'])
    expect(startsOf({ ...g, entries: [] })).toEqual([])
    expect(startsOf({ ...g, entries: ['gone'] })).toEqual([])
    // An inner diagram: the entries of the shape it was opened from.
    const inside = readFactory(withInside())
    expect(names(startsOf(inside, 'ci'))).toEqual(['ci/lint'])
    expect(names(startsOf(inside, 'ci2'))).toEqual(['ci2/lint'])
    expect(startsOf(inside, 'prod')).toEqual([])
    expect(startsOf(inside, 'nowhere')).toEqual([])
  })

  it('startsOf inside a shape: only the ways in that work can take, which a working day bears out', () => {
    const doc = twoKindsInside()
    const g = readFactory(doc)
    // The engine lists every trigger inside; work comes in at the first that makes its kind, else at the first.
    expect(st(g, 'door').inner?.entries).toEqual(['door/forTasks', 'door/forRequests', 'door/second', 'door/third'])
    expect(names(startsOf(g, 'door'))).toEqual(['door/forTasks', 'door/forRequests'])
    const stood = stoodAt(g)
    expect((st(g, 'door').inner?.entries ?? []).filter((id) => stood.has(id))).toEqual(['door/forTasks', 'door/forRequests'])

    // The first entry is the way in for every kind that no entry makes, whatever it makes itself.
    const first = st(g, 'door')
    const reordered: FactoryGraph = { ...g, stations: new Map(g.stations).set('door', { ...first, inner: { entries: ['door/second', 'door/forTasks', 'door/forRequests', 'door/third'] } }) }
    expect(names(startsOf(reordered, 'door'))).toEqual(['door/second', 'door/forTasks'])
    // An entry that makes no kind is a way in only as the first: work is never of no kind.
    const blank = new Map(g.stations)
    blank.set('door/forTasks', { ...st(g, 'door/forTasks'), makes: '' })
    blank.set('door/third', { ...st(g, 'door/third'), makes: '' })
    expect(names(startsOf({ ...g, stations: blank }, 'door'))).toEqual(['door/forTasks', 'door/forRequests'])
    // An entry the graph does not hold is passed over.
    const gone: FactoryGraph = { ...g, stations: new Map(g.stations).set('door', { ...first, inner: { entries: ['door/nothing', 'door/second', 'door/forRequests'] } }) }
    expect(names(startsOf(gone, 'door'))).toEqual(['door/second'])
  })
})

/* ------------------------------------------------------------------------ ways */

describe('ways', () => {
  /** start > a > check > end, and start > b > c > end: a short way through a check and a longer one round it. */
  const twoWays = (): FactoryGraph =>
    readFactory(
      drawing({
        shapes: [
          { id: 'start', concept: 'chat-message' },
          { id: 'a' },
          { id: 'check', concept: 'reviewer' },
          { id: 'b' },
          { id: 'c' },
          { id: 'end', concept: 'production' },
          { id: 'island' },
          { id: 'other', concept: 'webhook' },
        ],
        connectors: [
          { from: 'start', to: 'a', factory: flow },
          { from: 'a', to: 'check', factory: flow },
          { from: 'check', to: 'end', factory: flow },
          { from: 'start', to: 'b', factory: flow },
          { from: 'b', to: 'c', factory: flow },
          { from: 'c', to: 'end', factory: flow },
          { from: 'other', to: 'c', factory: flow },
          { from: 'a', to: 'island', factory: call },
        ],
      }),
    )

  it('shortestWay goes along hand-offs, the fewest of them', () => {
    const g = twoWays()
    expect(wayNames(shortestWay(g, st(g, 'start'), st(g, 'end')))).toBe('start > a > check > end | start-a a-check check-end')
    expect(wayNames(shortestWay(g, st(g, 'b'), st(g, 'end')))).toBe('b > c > end | b-c c-end')
    expect(wayNames(shortestWay(g, st(g, 'a'), st(g, 'a')))).toBe('a | ')
    expect(shortestWay(g, st(g, 'end'), st(g, 'start'))).toBeNull()
    // A call is not a way.
    expect(shortestWay(g, st(g, 'start'), st(g, 'island'))).toBeNull()
  })

  it('wayAvoiding takes the way that passes no judged shape, and says when every way passes one', () => {
    const g = twoWays()
    const start = st(g, 'start')
    const end = st(g, 'end')
    // The short way passes the reviewer; the search goes round it.
    expect(wayNames(wayAvoiding(g, [start], end, isReview))).toBe('start > b > c > end | start-b b-c c-end')
    expect(wayNames(wayAvoiding(g, [start], end, () => false))).toBe('start > a > check > end | start-a a-check check-end')
    // Judge the other way too and there is none.
    expect(wayAvoiding(g, [start], end, (s) => isReview(s) || s.id === 'c')).toBeNull()
    expect(wayAvoiding(g, [start], end, () => true)).toBeNull()
    // Its two ends apart: a start and an end that are judged themselves do not close the way.
    expect(wayNames(wayAvoiding(g, [start], end, (s) => s.id === 'start' || s.id === 'end' || isReview(s)))).toBe('start > b > c > end | start-b b-c c-end')
    expect(wayNames(wayAvoiding(g, [st(g, 'check')], end, () => true))).toBe('check > end | check-end')
  })

  it('wayAvoiding starts from any of several shapes: the nearest, and of two as near the one named first', () => {
    const g = twoWays()
    const end = st(g, 'end')
    expect(wayNames(wayAvoiding(g, [st(g, 'start'), st(g, 'other')], end, isReview))).toBe('other > c > end | other-c c-end')
    expect(wayNames(wayAvoiding(g, [st(g, 'b'), st(g, 'other')], end, isReview))).toBe('b > c > end | b-c c-end')
    expect(wayNames(wayAvoiding(g, [st(g, 'other'), st(g, 'b')], end, isReview))).toBe('other > c > end | other-c c-end')
    expect(wayAvoiding(g, [], end, () => false)).toBeNull()
    expect(wayNames(wayAvoiding(g, [end, st(g, 'start')], end, () => true))).toBe('end | ')
  })

  it('wayAvoiding judges a shape once, however many ways lead to it', () => {
    const g = twoWays()
    const seen: string[] = []
    wayAvoiding(g, [st(g, 'start'), st(g, 'other')], st(g, 'end'), (s) => {
      seen.push(s.id)
      return false
    })
    expect(seen.length).toBe(new Set(seen).size)
    expect(seen).not.toContain('end')
    expect(seen).not.toContain('start')
  })

  it('on the walk: the way from Chat message to Production passes no review, and one more reviewer closes it', () => {
    const doc = gapsDoc()
    const g = readFactory(doc)
    const judged = (s: Station): boolean => isReview(s) || asksPerson(s, g)
    const way = wayAvoiding(g, startsOf(g), st(g, 'prod'), judged)
    expect(way?.stations.map((s) => s.label)).toEqual(['Chat message', 'Coding agent', 'Pull request', 'Unit tests', 'Evals', 'Deploy pipeline', 'Production'])
    expect(way?.links.map((l) => l.id)).toEqual(['chat-coder', 'coder-pr', 'pr-unit', 'unit-evals', 'evals-deploy', 'deploy-prod'])
    // Release points on it: the fix goes in front of the first, the finding is said at the last.
    expect(way?.stations.filter(isReleasePoint).map((s) => s.label)).toEqual(['Deploy pipeline', 'Production'])
    expect(way?.stations.filter(isCheck).map((s) => s.label)).toEqual(['Unit tests', 'Evals'])

    const fixed = gapsDoc()
    fixed.nodes.reviewer = createNode({ id: 'reviewer', concept: 'reviewer', layerId: 'delivery', x: 480, z: 0 })
    delete fixed.edges['evals-deploy']
    for (const [from, to] of [
      ['evals', 'reviewer'],
      ['reviewer', 'deploy'],
    ]) {
      const edge = createEdge({ id: `${from}-${to}`, source: from, target: to })
      edge.factory = { role: 'flow' }
      fixed.edges[edge.id] = edge
    }
    const after = readFactory(fixed)
    expect(wayAvoiding(after, startsOf(after), st(after, 'prod'), (s) => isReview(s) || asksPerson(s, after))).toBeNull()
  })

  it('loopOf gives the shortest loop of hand-offs through a shape, starting at it', () => {
    const g = readFactory(
      drawing({
        shapes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'self' }, { id: 'out' }],
        connectors: [
          { from: 'a', to: 'b', factory: flow },
          { from: 'b', to: 'c', factory: flow },
          { from: 'c', to: 'd', factory: flow },
          { from: 'd', to: 'a', factory: flow },
          { from: 'c', to: 'a', factory: flow },
          { from: 'self', to: 'self', factory: flow },
          { from: 'a', to: 'out', factory: flow },
          { from: 'out', to: 'a', factory: call },
        ],
      }),
    )
    // The loop through d is longer than the one that goes back from c.
    expect(wayNames(loopOf(st(g, 'a'), g))).toBe('a > b > c | a-b b-c c-a')
    expect(wayNames(loopOf(st(g, 'b'), g))).toBe('b > c > a | b-c c-a a-b')
    expect(wayNames(loopOf(st(g, 'd'), g))).toBe('d > a > b > c | d-a a-b b-c c-d')
    expect(wayNames(loopOf(st(g, 'self'), g))).toBe('self | self-self')
    expect(loopOf(st(g, 'out'), g)).toBeNull()
  })

  it('lostOutcomes: the outcomes of a tone a shape can end with that no hand-off out of it asks for', () => {
    const g = readFactory(
      drawing({
        shapes: [
          { id: 'start', concept: 'chat-message' },
          { id: 'tests', concept: 'unit-tests' },
          { id: 'sent', concept: 'unit-tests' },
          { id: 'reviewer', concept: 'reviewer' },
          { id: 'hitl', concept: 'human-in-the-loop' }, // approved, changed, rejected
          { id: 'fixer', concept: 'ci-fixer-agent' }, // laps 3
          { id: 'caught', concept: 'ci-fixer-agent' },
          { id: 'never', factory: { outcomes: { passed: 1, failed: 0, changed: 0 } } },
          { id: 'many', factory: { outcomes: { passed: 0.4, failed: 0.2, denied: 0.2, objected: 0.1, changed: 0.1 }, laps: 2 } },
          { id: 'next' },
          { id: 'door', concept: 'ci-pipeline', inside: 'steps' },
          { id: 'out', concept: 'unit-tests', factory: { role: 'none' } },
        ],
        connectors: [
          { from: 'start', to: 'many', factory: flow },
          { from: 'sent', to: 'next', factory: { role: 'flow', on: 'failed' } },
          { from: 'tests', to: 'next', factory: flow },
          { from: 'caught', to: 'next', factory: { role: 'flow', on: 'gaveUp' } },
          { from: 'many', to: 'next', factory: { role: 'flow', on: 'denied' } },
          { from: 'many', to: 'tests', factory: { role: 'flow', on: 'changed' } },
          // A call that asks for an outcome sends no work on.
          { from: 'reviewer', to: 'next', factory: { role: 'call', on: 'changed' } },
        ],
      }, { steps: { shapes: [{ id: 'lint', concept: 'lint' }] } }),
    )
    const lost = (id: string, tone: 'bad' | 'warn'): string[] => lostOutcomes(st(g, id), g, tone)
    expect(lost('tests', 'bad')).toEqual(['failed'])
    expect(lost('tests', 'warn')).toEqual([])
    expect(lost('sent', 'bad')).toEqual([])
    expect(lost('reviewer', 'warn')).toEqual(['changed'])
    expect(lost('reviewer', 'bad')).toEqual([])
    expect(lost('hitl', 'warn')).toEqual(['changed'])
    expect(lost('hitl', 'bad')).toEqual(['rejected'])
    // A number of laps: it can give up.
    expect(lost('fixer', 'bad')).toEqual(['gaveUp'])
    expect(lost('caught', 'bad')).toEqual([])
    // An outcome with a share of none is not one it can end with.
    expect(lost('never', 'bad')).toEqual([])
    expect(lost('never', 'warn')).toEqual([])
    // In the order the shape lists them, what gave up last.
    expect(lost('many', 'bad')).toEqual(['failed', 'gaveUp'])
    expect(lost('many', 'warn')).toEqual(['objected'])
    // A shape with a diagram inside ends as its inside did; one left out of runs ends no visit.
    expect(st(g, 'door').outcomes).toEqual({ passed: 0.8, failed: 0.2 })
    expect(lost('door', 'bad')).toEqual([])
    expect(lost('out', 'bad')).toEqual([])
  })
})

/* ------------------------------------------------------------------- sentences */

describe('sentences', () => {
  it('listNames: never an article, never an inflection', () => {
    expect(listNames([])).toBe('')
    expect(listNames(['Unit tests'])).toBe('Unit tests')
    expect(listNames(['Unit tests', 'Evals'])).toBe('Unit tests and Evals')
    expect(listNames(['Chat message', 'Webhook', 'Schedule'])).toBe('Chat message, Webhook and Schedule')
    expect(listNames(['A', 'B', 'C', 'D'])).toBe('A, B, C and D')
    // Spaces, capitals and a line break: said as they are, on one line.
    expect(listNames(['LLM  Gateway', 'the\nBIG   agent', ' iOS app '])).toBe('LLM Gateway, the BIG agent and iOS app')
  })

  it('drawingLines reads the walk: what takes part, where work starts and ends', () => {
    const doc = gapsDoc()
    expect(drawingLines(doc, readFactory(doc))).toEqual([
      'This drawing runs as 11 shapes that take part, 6 hand-offs, 1 call and 1 relation.',
      'Work starts at Chat message and ends at Production.',
    ])
  })

  it('drawingLines names the starts in reading order as it does the ends, whatever order the engine has its entries in', () => {
    // A trigger on the ground layer stands further north than the one on the top layer: the top layer is read first.
    const doc = drawing({
      layers: ['ground', 'top'],
      shapes: [
        { id: 'low', concept: 'webhook', label: 'Ground trigger', layer: 'ground', x: 0, z: -400 },
        { id: 'high', concept: 'chat-message', label: 'Top trigger', layer: 'top', x: 0, z: 0 },
        { id: 'agent', concept: 'ephemeral-agent', label: 'Agent', layer: 'top', x: 240, z: 0 },
        { id: 'endA', concept: 'production', label: 'Ground end', layer: 'ground', x: 480, z: -400 },
        { id: 'endB', concept: 'release', label: 'Top end', layer: 'top', x: 480, z: 0 },
      ],
      connectors: [
        { from: 'low', to: 'agent', factory: flow },
        { from: 'high', to: 'agent', factory: flow },
        { from: 'agent', to: 'endA', factory: flow },
        { from: 'agent', to: 'endB', factory: flow },
      ],
    })
    const g = readFactory(doc)
    const said = 'Work starts at Top trigger and Ground trigger, and ends at Top end and Ground end.'
    expect([...g.entries].sort()).toEqual(['high', 'low'])
    expect(names(readingOrder(doc, startsOf(g)))).toEqual(['high', 'low'])
    expect(drawingLines(doc, g)[1]).toBe(said)
    // The same sentence whichever way round the engine lists them.
    expect(drawingLines(doc, { ...g, entries: ['low', 'high'] })[1]).toBe(said)
    expect(drawingLines(doc, { ...g, entries: ['high', 'low'] })[1]).toBe(said)
  })

  it('drawingLines names several starts and several ends, each on one line', () => {
    const doc = drawing({
      shapes: [
        { id: 'chat', concept: 'chat-message', x: 0, z: 0 },
        { id: 'hook', concept: 'webhook', x: 0, z: 240 },
        { id: 'clock', concept: 'schedule', label: 'Month\nend', x: 0, z: 480 },
        { id: 'agent', concept: 'ephemeral-agent', label: 'Coding agent', x: 240, z: 240 },
        { id: 'south', concept: 'release', label: 'Release', x: 480, z: 480 },
        { id: 'north', concept: 'production', label: 'PRODUCTION', x: 480, z: 0 },
        { id: 'pc', concept: 'computer', x: 240, z: 480 },
        { id: 'model', concept: 'llm-gateway', x: 240, z: 0 },
        { id: 'note', kind: 'note', x: 900, z: 0 },
      ],
      connectors: [
        { from: 'chat', to: 'agent', factory: flow },
        { from: 'hook', to: 'agent', factory: flow },
        { from: 'clock', to: 'agent', factory: flow },
        { from: 'agent', to: 'south', factory: flow },
        { from: 'agent', to: 'north', factory: flow },
        { from: 'agent', to: 'pc', factory: { role: 'uses' } },
        { from: 'agent', to: 'model', factory: call },
        { from: 'note', to: 'agent', factory: flow },
      ],
    })
    expect(drawingLines(doc, readFactory(doc))).toEqual([
      // The connector from the note carries nothing, whatever it says: a relation.
      'This drawing runs as 8 shapes that take part, 5 hand-offs, 1 call, 1 use and 1 relation.',
      'Work starts at Chat message, Webhook and Month end, and ends at PRODUCTION and Release.',
    ])
  })

  it('drawingLines counts more than four starts or ends instead of naming them', () => {
    const shapes: ShapeIn[] = [{ id: 'hub', concept: 'ephemeral-agent', x: 600, z: 300 }]
    const connectors: ConnectorIn[] = []
    for (let i = 0; i < 5; i++) {
      shapes.push({ id: `in${i}`, concept: 'webhook', label: `Hook ${i}`, x: 0, z: i * 240 }, { id: `out${i}`, concept: 'release', label: `Release ${i}`, x: 1200, z: i * 240 })
      connectors.push({ from: `in${i}`, to: 'hub', factory: flow }, { from: 'hub', to: `out${i}`, factory: flow })
    }
    const doc = drawing({ shapes, connectors })
    expect(drawingLines(doc, readFactory(doc))[1]).toBe('Work starts at 5 shapes and ends at 5 shapes.')
    delete doc.nodes.in4
    delete doc.edges['in4-hub']
    delete doc.nodes.out0
    delete doc.edges['hub-out0']
    expect(drawingLines(doc, readFactory(doc))[1]).toBe('Work starts at Hook 0, Hook 1, Hook 2 and Hook 3, and ends at Release 1, Release 2, Release 3 and Release 4.')
  })

  it('drawingLines leaves out the kinds of connector there are none of, and counts one as one', () => {
    const one = drawing({ shapes: [{ id: 'only', concept: 'chat-message' }] })
    // A trigger that hands nothing on starts nothing (3.2, correction a).
    expect(drawingLines(one, readFactory(one))).toEqual(['This drawing runs as 1 shape that takes part.', 'Nothing starts work yet.'])
    const two = drawing({ shapes: [{ id: 'a', concept: 'chat-message' }, { id: 'b', concept: 'production' }], connectors: [{ from: 'a', to: 'b', factory: flow }] })
    expect(drawingLines(two, readFactory(two))).toEqual(['This drawing runs as 2 shapes that take part and 1 hand-off.', 'Work starts at Chat message and ends at Production.'])
  })

  it('drawingLines says when nothing takes part and when nothing starts work', () => {
    const empty = createDocument('Empty')
    expect(drawingLines(empty, readFactory(empty))).toEqual(['No shape takes part in a run yet.'])
    const scenery = drawing({ shapes: [{ id: 'zone', kind: 'zone' }, { id: 'note', kind: 'note' }] })
    expect(drawingLines(scenery, readFactory(scenery))).toEqual(['No shape takes part in a run yet.'])
    // Two agents and no trigger: the first stands in as the start, which the list says is a thing to fix.
    const agents = drawing({
      shapes: [{ id: 'chief', concept: 'chief-of-staff' }, { id: 'coder', concept: 'ephemeral-agent' }],
      connectors: [{ from: 'chief', to: 'coder', factory: flow }],
    })
    const g = readFactory(agents)
    expect(g.problems.map((problem) => problem.code)).toContain('noSource')
    expect(drawingLines(agents, g)).toEqual(['This drawing runs as 2 shapes that take part and 1 hand-off.', 'Nothing starts work yet.'])
  })

  it('drawingLines reads the diagram inside a shape while it is on the stage', () => {
    const doc = withInside()
    const g = readFactory(doc)
    expect(drawingLines(doc, g)).toEqual(['This drawing runs as 4 shapes that take part and 3 hand-offs.', 'Work starts at Chat message and ends at Production.'])
    expect(drawingLines(enter(doc, 'ci'), g)).toEqual(['Inside CI pipeline: 3 shapes that take part and 2 hand-offs.', 'Work from outside comes in at Lint.'])
    // The second doorway into the same diagram reads the same, under its own name.
    expect(drawingLines(enter(doc, 'ci2'), g)).toEqual(['Inside Second CI: 3 shapes that take part and 2 hand-offs.', 'Work from outside comes in at Lint.'])
  })

  it('drawingLines inside a shape names only the ways in that work can take, in reading order', () => {
    const doc = twoKindsInside()
    // Of three triggers inside that make requests, every request comes in at the first: the other two are not ways in.
    expect(drawingLines(enter(doc, 'door'), readFactory(doc))).toEqual([
      'Inside Door: 5 shapes that take part and 4 hand-offs.',
      'Work from outside comes in at For tasks and For requests.',
    ])
    // The way in on the lower layer stands further north: the top layer is still read first.
    const layered = drawing(
      {
        shapes: [
          { id: 'tickets', concept: 'new-ticket' },
          { id: 'chats', concept: 'chat-message' },
          { id: 'door', concept: 'ephemeral-agent', label: 'Door', inside: 'in' },
        ],
        connectors: [
          { from: 'tickets', to: 'door', factory: flow },
          { from: 'chats', to: 'door', factory: flow },
        ],
      },
      {
        in: {
          layers: ['low', 'high'],
          shapes: [
            { id: 'ground', concept: 'new-ticket', label: 'Ground way in', layer: 'low', x: 0, z: -400 },
            { id: 'top', concept: 'chat-message', label: 'Top way in', layer: 'high', x: 0, z: 0 },
            { id: 'work', concept: 'planning', layer: 'high', x: 240, z: 0 },
          ],
          connectors: [
            { from: 'ground', to: 'work', factory: flow },
            { from: 'top', to: 'work', factory: flow },
          ],
        },
      },
    )
    const g = readFactory(layered)
    expect(names(startsOf(g, 'door')).sort()).toEqual(['door/ground', 'door/top'])
    expect(drawingLines(enter(layered, 'door'), g)[1]).toBe('Work from outside comes in at Top way in and Ground way in.')
  })

  it('drawingLines reads an inner diagram no work can get into from the drawing itself', () => {
    const doc = drawing(
      { shapes: [{ id: 'start', concept: 'chat-message' }, { id: 'box', kind: 'zone', label: 'Sandbox\nfor trying', inside: 'room' }, { id: 'hollow', concept: 'ephemeral-agent', inside: 'nothing' }] },
      {
        room: {
          shapes: [{ id: 'a', concept: 'ephemeral-agent' }, { id: 'b', concept: 'unit-tests' }, { id: 'model', concept: 'llm-gateway' }, { id: 'sticky', kind: 'note' }],
          connectors: [
            { from: 'a', to: 'b', factory: flow },
            { from: 'a', to: 'model', factory: call },
            { from: 'sticky', to: 'a', factory: flow },
          ],
        },
        nothing: { shapes: [{ id: 'sticky', kind: 'note' }] },
      },
    )
    const g = readFactory(doc)
    expect(inScope(g, 'box')).toEqual([])
    expect(drawingLines(enter(doc, 'box'), g)).toEqual(['Inside Sandbox for trying: 3 shapes that take part, 1 hand-off, 1 call and 1 relation.', 'No work comes in from outside.'])
    expect(drawingLines(enter(doc, 'hollow'), g)).toEqual(['Inside Ephemeral agent: no shape takes part in a run yet.'])
  })

  it('drawingLines is true of the example "AI software factory", and of the diagram inside one of its shapes', () => {
    const doc = loadSample('ai-software-factory', 'classic')
    if (!doc) throw new Error('the example is gone')
    const g = readFactory(doc)
    const lines = drawingLines(doc, g)
    // Counted here by hand of the graph, not by the functions under test.
    const main = [...g.stations.values()].filter((s) => s.parent === null)
    const ids = new Set(main.map((s) => s.id))
    const links = [...g.links.values()].filter((l) => ids.has(l.from))
    const of = (role: string): number => links.filter((l) => l.role === role).length
    const part = main.filter((s) => s.role !== 'none').length
    const words = [`${part} shapes that take part`]
    if (of('flow') > 0) words.push(`${of('flow')} hand-off${of('flow') === 1 ? '' : 's'}`)
    if (of('call') > 0) words.push(`${of('call')} call${of('call') === 1 ? '' : 's'}`)
    if (of('uses') > 0) words.push(`${of('uses')} use${of('uses') === 1 ? '' : 's'}`)
    if (of('link') > 0) words.push(`${of('link')} relation${of('link') === 1 ? '' : 's'}`)
    expect(lines[0]).toBe(`This drawing runs as ${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}.`)
    expect(Object.keys(doc.nodes)).toHaveLength(main.length)
    expect(Object.keys(doc.edges)).toHaveLength(links.length)
    expect(lines).toHaveLength(2)
    const starts = g.entries.map((id) => st(g, id)).filter((s) => s.flows.length > 0)
    for (const start of starts) expect(lines[1]).toContain(start.label)
    const ends = main.filter((s) => s.flows.length === 0 && links.some((l) => l.role === 'flow' && l.to === s.id))
    for (const end of ends) expect(lines[1]).toContain(end.label)
    console.info(`AI software factory: ${lines.join(' ')} [${main.length} shapes, ${links.length} connectors; starts: ${starts.map((s) => s.label).join(', ')}; ends: ${ends.map((s) => s.label).join(', ')}]`)

    // Inside every shape of the example that has a diagram: the ways in, worked out here by hand of the engine's
    // rule (the first entry, and a later one that makes a kind none before it makes), and a working day to bear
    // them out: work never comes in at an entry the sentence does not name.
    const doors = main.filter((s) => s.inner)
    if (doors.length === 0) throw new Error('the example has no shape with a diagram inside any more')
    const stood = stoodAt(g)
    let cameIn = 0
    for (const door of doors) {
      const inside = drawingLines(enter(doc, door.nodeId), g)
      const within = [...g.stations.values()].filter((s) => s.parent === door.id)
      expect(inside[0].startsWith(`Inside ${door.label}: ${within.filter((s) => s.role !== 'none').length} shape`)).toBe(true)
      const entries = (door.inner?.entries ?? []).map((id) => st(g, id))
      const taken = entries.filter((entry, place) => place === 0 || (entry.makes !== '' && !entries.slice(0, place).some((before) => before.makes === entry.makes)))
      expect(inside[1].startsWith('Work from outside comes in at ')).toBe(true)
      const saidOf = inside[1].slice('Work from outside comes in at '.length, -1)
      expect(saidOf.split(/, | and /).sort()).toEqual(taken.map((entry) => entry.label).sort())
      for (const entry of entries) {
        if (taken.includes(entry)) cameIn += stood.get(entry.id) ?? 0
        else expect(stood.has(entry.id), `${door.label}: work came in at ${entry.label}, which the sentence does not name`).toBe(false)
      }
      console.info(
        `AI software factory, inside ${door.label}: ${inside.join(' ')} [in a working day: ${entries.map((entry) => `${entry.label} ${stood.get(entry.id) ?? 0}`).join(', ')}]`,
      )
    }
    // The day did send work inside, so the check above is not an empty one.
    expect(cameIn).toBeGreaterThan(0)
  })

  it('findingId: the code and what it is at', () => {
    expect(findingId('releaseWithoutReview', { node: 'n42' })).toBe('releaseWithoutReview:n42')
    expect(findingId('badEndsHere', { node: 'n3', diagram: 'g7' })).toBe('badEndsHere:g7/n3')
    expect(findingId('outcomeNeverGiven', { edge: 'e9' })).toBe('outcomeNeverGiven:e9')
    expect(findingId('outcomeNeverGiven', { edge: 'e9', diagram: 'g7' })).toBe('outcomeNeverGiven:g7/e9')
    expect(findingId('namesNothing', { scenario: 's2' })).toBe('namesNothing:s2')
    expect(findingId('stepCannotHappen', { scenario: 's2', step: 't5' })).toBe('stepCannotHappen:s2/t5')
    // What the engine says a problem is at is what a finding is at.
    const g = readFactory(gapsDoc())
    const ids = g.problems.map((problem) => findingId(problem.code, problem.at))
    expect(ids.filter((id) => id !== 'unreached:product' && id !== 'sourceGoesNowhere:product')).toEqual(['badEndsHere:unit', 'badEndsHere:evals', 'unreached:flag', 'unreached:monitoring'])
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('intended: one fact a code, on the shape, whose value is yes', () => {
    expect(intendedFact('storeNeverRead')).toBe('intended.storeNeverRead')
    const doc = withInside()
    doc.nodes.prod.factory = { facts: { 'intended.releaseWithoutReview': 'yes', 'intended.badEndsHere': 'no', owner: 'Dana' } }
    const steps = (doc.diagrams as Record<ID, SubDiagram>).steps
    steps.nodes.unit.factory = { facts: { [intendedFact('badEndsHere')]: 'yes' } }
    for (const d of [doc, enter(doc, 'ci')]) {
      expect(isIntended(d, { node: 'prod' }, 'releaseWithoutReview')).toBe(true)
      expect(isIntended(d, { node: 'prod' }, 'badEndsHere')).toBe(false)
      expect(isIntended(d, { node: 'prod' }, 'storeNeverRead')).toBe(false)
      expect(isIntended(d, { node: 'start' }, 'releaseWithoutReview')).toBe(false)
      expect(isIntended(d, { node: 'gone' }, 'releaseWithoutReview')).toBe(false)
      expect(isIntended(d, { node: 'unit', diagram: 'steps' }, 'badEndsHere')).toBe(true)
      expect(isIntended(d, { node: 'unit' }, 'badEndsHere')).toBe(false)
    }
    // Every code there is makes a name a file keeps.
    const build: BuildCode[] = ['releaseWithoutReview', 'softOutcomeLost', 'storeNeverRead']
    for (const code of [...Object.keys(PROBLEM_TITLES), ...build]) {
      expect(intendedFact(code).length, code).toBeLessThanOrEqual(FACTORY_LIMITS.factName)
    }
  })
})

/* ------------------------------------------------------------- a hundred shapes */

describe('a hundred shapes', () => {
  /** Ten lines of ten on two layers: a trigger, an agent that calls a store and asks an inbox, checks, a release. */
  function hundred(): ArchDocument {
    const shapes: ShapeIn[] = []
    const connectors: ConnectorIn[] = []
    const row = ['chat-message', 'ephemeral-agent', 'rag-db', 'inbox', 'reviewer', 'pull-request', 'unit-tests', 'evals', 'cd-pipeline', 'production']
    for (let r = 0; r < 10; r++) {
      row.forEach((concept, c) => shapes.push({ id: `s${r}_${c}`, concept, x: c * 240, z: r * 240, layer: r < 5 ? 'top' : 'ground', label: `${concept} ${r}` }))
      const id = (c: number): string => `s${r}_${c}`
      connectors.push({ from: id(0), to: id(1), factory: flow })
      connectors.push({ from: id(1), to: id(2), factory: { role: 'call', carries: 'memory' } })
      connectors.push({ from: id(1), to: id(3), factory: call })
      connectors.push({ from: id(3), to: id(4), factory: flow })
      connectors.push({ from: id(1), to: id(5), factory: flow })
      for (let c = 5; c < 9; c++) connectors.push({ from: id(c), to: id(c + 1), factory: flow })
      connectors.push({ from: id(7), to: id(1), factory: { role: 'flow', on: 'failed' } })
      if (r > 0) connectors.push({ from: `s${r - 1}_9`, to: id(1), factory: flow })
    }
    return drawing({ layers: ['ground', 'top'], shapes, connectors })
  }

  it('no question asks for more than three times the entries of the graph and the drawing, and the first question of a new graph reads it once', () => {
    const drawn = hundred()
    expect(Object.keys(drawn.nodes)).toHaveLength(100)
    const read = readFactory(drawn)
    // The graph and the shapes of the drawing behind one counter: an ask of one entry counts 1, a walk of them all their number.
    let asks = 0
    const count = (entries: number): void => void (asks += entries)
    const counted = (): FactoryGraph => ({ ...read, stations: countingMap(read.stations, count), links: countingMap(read.links, count) })
    const g = counted()
    const doc: ArchDocument = { ...drawn, nodes: countingShapes(drawn.nodes, count) }
    const all = [...read.stations.values()]
    const first = st(read, 's0_0')
    const agent = st(read, 's0_1')
    const store = st(read, 's0_2')
    const last = st(read, 's9_9')
    const evals = st(read, 's9_7')
    const starts = startsOf(g)
    const judged = (s: Station): boolean => isReview(s) || asksPerson(s, g)
    /** What a question asks when it has been asked before, as in the app: what it keeps of a graph is kept by then. */
    const asked = (question: () => unknown): number => {
      question()
      asks = 0
      question()
      return asks
    }
    const cost: Record<string, number> = {
      scopeOf: asked(() => scopeOf(doc)),
      inScope: asked(() => inScope(g, '')),
      diagramOf: asked(() => diagramOf(doc)),
      nodeOf: asked(() => nodeOf(doc, { node: 's5_5' })),
      stationOf: asked(() => stationOf(g, { node: 's5_5' })),
      linkOf: asked(() => linkOf(g, { edge: 's5_5-s5_6' })),
      linksInto: asked(() => linksInto(g, agent, 'flow')),
      linksOut: asked(() => linksOut(g, agent)),
      'isCheck, isReview, isReleasePoint, isStore, isMemory, takesPart of all': asked(() => all.map((s) => [isCheck(s), isReview(s), isReleasePoint(s), isStore(s), isMemory(s), takesPart(s)])),
      asksPerson: asked(() => asksPerson(agent, g)),
      'asksPerson of all': asked(() => all.map((s) => asksPerson(s, g))),
      readsOf: asked(() => readsOf(store, g)),
      writesOf: asked(() => writesOf(store, g)),
      endsOf: asked(() => endsOf(g)),
      upstreamAgent: asked(() => upstreamAgent(last, g)),
      nearest: asked(() => nearest(doc, first, all)),
      readingOrder: asked(() => readingOrder(doc, all)),
      startsOf: asked(() => startsOf(g)),
      shortestWay: asked(() => shortestWay(g, first, last)),
      'wayAvoiding, no way': asked(() => wayAvoiding(g, starts, last, judged)),
      'wayAvoiding, a way': asked(() => wayAvoiding(g, starts, last, isReview)),
      loopOf: asked(() => loopOf(evals, g)),
      lostOutcomes: asked(() => lostOutcomes(evals, g, 'bad')),
      drawingLines: asked(() => drawingLines(doc, g)),
      listNames: asked(() => listNames(all.map((s) => s.label))),
      findingId: asked(() => findingId('badEndsHere', { node: 's5_5' })),
      isIntended: asked(() => isIntended(doc, { node: 's5_5' }, 'badEndsHere')),
    }
    // What was asked of the graph is what it should be.
    expect(shortestWay(g, first, last)?.links.length).toBeGreaterThan(40)
    // Every agent asks a person through its inbox, so no way to the last release is unjudged; the reviewers stand aside.
    expect(wayAvoiding(g, starts, last, judged)).toBeNull()
    expect(wayAvoiding(g, starts, last, isReview)?.stations.map((s) => s.id)).toEqual(['s9_0', 's9_1', 's9_5', 's9_6', 's9_7', 's9_8', 's9_9'])
    expect(names(endsOf(g))).toContain('s9_9')
    const graph = read.stations.size + read.links.size
    for (const [name, entries] of Object.entries(cost)) expect(entries, name).toBeLessThanOrEqual(3 * (graph + Object.keys(drawn.nodes).length))
    // The first question of a new graph also reads it once: every station and every link, and none of them twice.
    const fresh = counted()
    asks = 0
    linksOut(fresh, agent)
    expect(asks - cost.linksOut).toBe(graph)
  })
})
