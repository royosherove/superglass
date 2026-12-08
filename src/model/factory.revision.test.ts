import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode, DEFAULT_EDGE_STYLE } from './defaults'
import type { NewNodeInput } from './defaults'
import {
  adoptChanges,
  connectDefaults,
  createScenario,
  createWhatIf,
  DEFAULT_EDGE_FACTORY,
  DEFAULT_NODE_FACTORY,
  defaultLinkRole,
  hasLoad,
  isTour,
  leadStart,
  LINK_ROLE_STYLE,
  lastsWords,
  loadWords,
  relookDefaults,
  resolveEdgeFactory,
  resolveNodeFactory,
  withoutRefs,
} from './factory'
import type { ArchDocument, EdgeFactory, EdgeItem, FactoryDoc, LinkRole, NodeFactory, NodeItem, Scenario, ScenarioChange, SubDiagram } from './types'

/**
 * The model's first revision (docs/design/ai-factory-spec.md, 3.1 and 3.2): the three new run properties, and the
 * helpers a scenario's lead and load, a what-if and a new connector are read through. The defaults, the resolvers
 * and the rules of a connector are in `factory.test.ts`.
 */

const HOUR = 3600
const DAY = 86_400

/** A diagram made by hand: shapes and connectors by id, as the store would hold them. */
function sketch() {
  const doc = createDocument()
  const layerId = doc.layers[0].id
  const shape = (id: string, input: Partial<NewNodeInput> = {}, factory?: Partial<NodeFactory>): NodeItem => {
    const node = createNode({ id, layerId, ...input })
    if (factory) node.factory = factory
    doc.nodes[id] = node
    return node
  }
  const link = (id: string, source: string, target: string, more: Partial<EdgeItem> = {}): EdgeItem => {
    const edge: EdgeItem = { ...createEdge({ id, source, target }), ...more }
    doc.edges[id] = edge
    return edge
  }
  return { doc, layerId, shape, link }
}

/** A diagram inside a shape, with the shapes and connectors given. */
function inner(doc: ArchDocument, id: string, nodes: NodeItem[], edges: EdgeItem[] = []): SubDiagram {
  const diagram: SubDiagram = {
    id,
    name: id,
    layers: doc.layers,
    groundLayerId: doc.groundLayerId,
    views: [],
    nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
    edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
  }
  doc.diagrams = { ...doc.diagrams, [id]: diagram }
  return diagram
}

const told = (input: Partial<Omit<Scenario, 'id'>> = {}): Scenario => createScenario(input)

describe('the three run properties of the first revision', () => {
  it('a shape makes no flawed work and catches none, and a hand-off takes work of any kind, until its concept or someone says', () => {
    expect(DEFAULT_NODE_FACTORY).toMatchObject({ flaws: 0, catches: 0 })
    expect(DEFAULT_EDGE_FACTORY.only).toBe('')
    const { doc, shape, link } = sketch()
    // A step is nobody the table of 3.2 names: it has the defaults. (The usual numbers by concept are in factory.test.ts.)
    const step = shape('step', { concept: 'step' })
    const check = shape('check', { concept: 'step' }, { catches: 0.7 })
    const maker = shape('maker', { concept: 'step' }, { flaws: 0.2 })
    const plain = link('a', 'step', 'check')
    const picky = link('b', 'maker', 'check', { factory: { only: 'pull-request' } })
    expect(resolveNodeFactory(doc, step)).toMatchObject({ flaws: 0, catches: 0 })
    expect(resolveNodeFactory(doc, check)).toMatchObject({ flaws: 0, catches: 0.7 })
    expect(resolveNodeFactory(doc, maker)).toMatchObject({ flaws: 0.2, catches: 0 })
    expect(resolveEdgeFactory(doc, plain).only).toBe('')
    expect(resolveEdgeFactory(doc, picky).only).toBe('pull-request')
  })

  it('what is stored counts only when it is of the field’s type: else the usual stands', () => {
    const { doc, shape, link } = sketch()
    const junk = { flaws: 'some', catches: -1 } as unknown as Partial<NodeFactory>
    const odd = shape('odd', { concept: 'step' }, junk)
    const reviewer = shape('reviewer', { concept: 'reviewer' }, junk)
    const agent = shape('agent', { concept: 'ephemeral-agent' }, junk)
    shape('next', { concept: 'step' })
    const edge = link('e', 'odd', 'next', { factory: { only: 7 } as unknown as Partial<EdgeFactory> })
    expect(resolveNodeFactory(doc, odd)).toMatchObject({ flaws: 0, catches: 0 })
    expect(resolveNodeFactory(doc, reviewer)).toMatchObject({ flaws: 0, catches: 0.7 })
    expect(resolveNodeFactory(doc, agent)).toMatchObject({ flaws: 0.1, catches: 0 })
    expect(resolveEdgeFactory(doc, edge).only).toBe('')
  })
})

describe('a what-if', () => {
  it('is made with an id of its own, a name, and no changes', () => {
    const one = createWhatIf()
    const two = createWhatIf()
    expect(one).toEqual({ id: one.id, name: 'What-if', changes: [] })
    expect(one.id).toMatch(/^w_/)
    expect(two.id).not.toBe(one.id)
    expect('about' in one).toBe(false)
  })

  it('keeps what it is given, and shares nothing with it', () => {
    const changes: ScenarioChange[] = [{ target: { node: 'reviewer' }, set: { workers: 2, outcomes: { approved: 1 } } }]
    const made = createWhatIf({ name: 'A second reviewer', about: 'Two people review where one did.', changes })
    expect(made).toEqual({ id: made.id, name: 'A second reviewer', about: 'Two people review where one did.', changes })
    expect(made.changes).not.toBe(changes)
    expect(made.changes[0]).not.toBe(changes[0])
    expect(made.changes[0].set).not.toBe(changes[0].set)
  })
})

describe('the lead and the load of a scenario', () => {
  const at = (node: string, count?: number) => (count === undefined ? { at: { node }, when: 0 } : { at: { node }, when: 0, count })

  it('has a load when it is a stream, or lists more than one piece of work', () => {
    expect(hasLoad(told())).toBe(false)
    expect(hasLoad(told({ starts: [at('a')] }))).toBe(false)
    expect(hasLoad(told({ starts: [at('a', 1)] }))).toBe(false)
    expect(hasLoad(told({ starts: [at('a', 40)] }))).toBe(true)
    expect(hasLoad(told({ starts: [at('a'), at('b')] }))).toBe(true)
    expect(hasLoad(told({ load: 'stream' }))).toBe(true)
    expect(hasLoad(told({ load: 'stream', starts: [at('a')] }))).toBe(true)
  })

  it('is a tour when it has steps, none of them has a hop, and it lists nothing', () => {
    const caption = { id: 's1', hops: [], say: 'This is the platform.' }
    const move = { id: 's2', hops: [{ edge: 'e' }], say: 'The request goes to the agent.' }
    expect(isTour(told({ steps: [caption, { ...caption, id: 's3' }] }))).toBe(true)
    expect(isTour(told({ steps: [caption, move] }))).toBe(false)
    expect(isTour(told({ steps: [caption], starts: [at('a')] }))).toBe(false)
    expect(isTour(told())).toBe(false)
    // A tour may still be a stream: what it is called is `loadWords`' to say.
    expect(isTour(told({ load: 'stream', steps: [caption] }))).toBe(true)
  })

  it('the start of the lead is the first start, as one piece of work; none when nothing is listed', () => {
    expect(leadStart(told())).toBeNull()
    expect(leadStart(told({ load: 'stream' }))).toBeNull()
    const scenario = told({ starts: [{ at: { node: 'a', diagram: 'g' }, when: 30, count: 40, kind: 'task', label: 'Acme, March close' }, at('b')] })
    expect(leadStart(scenario)).toEqual({ at: { node: 'a', diagram: 'g' }, when: 30, kind: 'task', label: 'Acme, March close' })
    // The scenario's own start is not changed by the asking.
    expect(scenario.starts[0].count).toBe(40)
    expect(leadStart(told({ starts: [at('a')] }))).toEqual({ at: { node: 'a' }, when: 0 })
  })

  it('the four forms the specification prints (3.2): one piece of work, 40 at once, a stream for 5 days, a tour', () => {
    const doc = createDocument()
    const caption = { id: 's1', hops: [], say: 'This is the platform.' }
    const forms: Array<[Scenario, string]> = [
      [told({ starts: [at('month-end')] }), 'one piece of work'],
      [told({ starts: [at('month-end', 40)] }), '40 at once'],
      [told({ load: 'stream', clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 1 } }), 'a stream for 5 days'],
      [told({ steps: [caption, { ...caption, id: 's2' }] }), 'a tour'],
    ]
    expect(forms.map(([scenario]) => loadWords(doc, scenario))).toEqual(forms.map(([, words]) => words))
    // A tour is what `isTour` says it is, and the other three are not.
    expect(forms.map(([scenario]) => isTour(scenario))).toEqual([false, false, false, true])
    // Which of them send more than their lead.
    expect(forms.map(([scenario]) => hasLoad(scenario))).toEqual([false, true, true, false])
    // A scenario with nothing listed and no steps is one piece of work from the first entry: not a tour.
    expect(loadWords(doc, told())).toBe('one piece of work')
    // A tour that is given a stream sends one (2.3), and says so.
    expect(loadWords(doc, told({ load: 'stream', steps: [caption], clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 1 } }))).toBe('a stream for 5 days')
  })

  it('says the load in words', () => {
    const doc = createDocument()
    expect(loadWords(doc, told())).toBe('one piece of work')
    expect(loadWords(doc, told({ starts: [at('a')] }))).toBe('one piece of work')
    expect(loadWords(doc, told({ starts: [at('a', 40)] }))).toBe('40 at once')
    expect(loadWords(doc, told({ starts: [at('a', 2), at('b')] }))).toBe('3 at once')
    // A thousand has its comma, as the verdict and the strip write it ("All 1,000 done in …").
    expect(loadWords(doc, told({ starts: [at('a', 1000)] }))).toBe('1,000 at once')
    expect(loadWords(doc, told({ starts: [at('a', 600), at('b', 12_400)] }))).toBe('13,000 at once')
    expect(loadWords(doc, told({ starts: [at('a', 999)] }))).toBe('999 at once')
    expect(loadWords(doc, told({ steps: [{ id: 's1', hops: [], say: 'This is the platform.' }] }))).toBe('a tour')
    const stream = (lasts: number): Scenario => told({ load: 'stream', clock: { day: 0, hour: 9, lasts, seed: 1 } })
    expect(loadWords(doc, stream(5 * DAY))).toBe('a stream for 5 days')
    expect(loadWords(doc, stream(DAY))).toBe('a stream for 1 day')
    expect(loadWords(doc, stream(2 * HOUR))).toBe('a stream for 2 hours')
    expect(loadWords(doc, stream(HOUR))).toBe('a stream for 1 hour')
    // A stream with no length of its own lasts a working day of eight hours.
    expect(loadWords(doc, stream(0))).toBe('a stream for a working day')
    expect(loadWords(doc, stream(8 * HOUR))).toBe('a stream for a working day')
    // For how long, by itself: what the window puts its own sentence together from. Nothing for a load that is listed.
    expect([5 * DAY, DAY, 2 * HOUR, HOUR, 0, 8 * HOUR].map((lasts) => lastsWords(stream(lasts)))).toEqual(['5 days', '1 day', '2 hours', '1 hour', 'a working day', 'a working day'])
    expect([told(), told({ starts: [at('a', 40)] })].map(lastsWords)).toEqual([null, null])
  })
})

describe('the look and the data flow of a connector made in AI factory', () => {
  /** The diagram as it will be, with the connector in it, and what `connectDefaults` gives the connector. */
  function made(source: Partial<NewNodeInput>, target: Partial<NewNodeInput>, more: Partial<EdgeItem> = {}) {
    const { doc, shape, link } = sketch()
    shape('from', source)
    shape('to', target)
    const edge = link('e', 'from', 'to', more)
    return { doc, edge, given: connectDefaults(doc, edge) }
  }

  it('a hand-off keeps its data flow and gets the look of a hand-off over the colour and the opacity it had', () => {
    const { edge, given } = made({ concept: 'ephemeral-agent' }, { concept: 'pull-request' }, { style: { ...DEFAULT_EDGE_STYLE, color: '#ff00aa', opacity: 0.5, dash: 'dotted', arrowEnd: 'none' } })
    expect(given.style).toEqual({ ...DEFAULT_EDGE_STYLE, color: '#ff00aa', opacity: 0.5, ...LINK_ROLE_STYLE.flow })
    expect('flow' in given).toBe(false)
    // Nothing is stored, and the connector it was asked of is as it was.
    expect(Object.keys(given)).toEqual(['style'])
    expect(edge.factory).toBeUndefined()
    expect(edge.style.dash).toBe('dotted')
  })

  it('a call gets its thinner line and keeps its data flow as it was given', () => {
    const { given } = made({ concept: 'ephemeral-agent' }, { concept: 'bedrock' }, { flow: { speed: 2 } })
    expect(given.style).toMatchObject({ dash: 'solid', width: 1.75, arrowEnd: 'arrow', arrowStart: 'none' })
    expect(given.flow).toEqual({ speed: 2 })
  })

  it('a use has no data flow in Basic, and stays a use with it off', () => {
    const { doc, edge, given } = made({ concept: 'ephemeral-agent' }, { concept: 'computer' }, { flow: { speed: 2 } })
    expect(given.style).toMatchObject({ dash: 'dashed', arrowEnd: 'dot', arrowStart: 'none' })
    expect(given.flow).toEqual({ speed: 2, enabled: false })
    const after: EdgeItem = { ...edge, ...given }
    expect(defaultLinkRole({ ...doc, edges: { e: after } }, after)).toBe('uses')
  })

  it('a relation has no data flow in Basic', () => {
    const { given } = made({ concept: 'ephemeral-agent' }, { kind: 'note' })
    expect(given.style).toMatchObject({ dash: 'dotted', arrowEnd: 'none', arrowStart: 'none' })
    expect(given.flow).toEqual({ enabled: false })
  })

  it('for each of the four roles: its look over the colour and the opacity given, data flow off for a use and a relation only, no role stored, and it still reads as that role', () => {
    const look = { ...DEFAULT_EDGE_STYLE, color: '#12ab34', opacity: 0.4, width: 6, dash: 'dashed' as const, arrowStart: 'arrow' as const, arrowEnd: 'none' as const }
    const cases: Array<[role: LinkRole, from: Partial<NewNodeInput>, to: Partial<NewNodeInput>]> = [
      ['flow', { concept: 'ephemeral-agent' }, { concept: 'pull-request' }],
      ['call', { concept: 'ephemeral-agent' }, { concept: 'bedrock' }],
      ['call', { concept: 'ephemeral-agent' }, { concept: 'ask-person' }],
      ['call', { concept: 'step' }, { concept: 'inbox' }],
      ['uses', { concept: 'ephemeral-agent' }, { concept: 'computer' }],
      ['uses', { concept: 'step' }, { concept: 'local-computer' }],
      ['link', { concept: 'ephemeral-agent' }, { kind: 'note' }],
      ['link', { concept: 'ephemeral-agent' }, { concept: 'boundary' }],
    ]
    for (const [role, from, to] of cases) {
      for (const flow of [undefined, { speed: 320, weight: 2 }]) {
        const name = `${role}: ${JSON.stringify(to)} ${flow ? 'with' : 'without'} a flow`
        const { doc, edge, given: got } = made(from, to, flow ? { style: look, flow } : { style: look })
        // The role's dash, width and arrowheads over the colour and the opacity it was given; nothing else of the look.
        expect(got.style, name).toEqual({ ...look, ...LINK_ROLE_STYLE[role] })
        expect([got.style.color, got.style.opacity], name).toEqual(['#12ab34', 0.4])
        // Data flow off for a use and a relation only: what else the flow says is kept.
        if (role === 'uses' || role === 'link') expect(got.flow, name).toEqual({ ...flow, enabled: false })
        else if (flow) expect(got.flow, name).toBe(flow)
        else expect('flow' in got, name).toBe(false)
        // No role is stored, on what is given back or on the connector it was asked of.
        expect(Object.keys(got).filter((key) => key !== 'style' && key !== 'flow'), name).toEqual([])
        expect(edge.factory, name).toBeUndefined()
        expect(edge.style, name).toEqual(look)
        // The connector as it is made still reads as that role from the drawing, a use with its data flow off too.
        const after: EdgeItem = { ...edge, ...got }
        const next: ArchDocument = { ...doc, edges: { [after.id]: after } }
        expect(defaultLinkRole(next, after), name).toBe(role)
        expect(resolveEdgeFactory(next, after).role, name).toBe(role)
        // And asked a second time it is given the same again.
        expect(connectDefaults(next, after), name).toEqual(got)
      }
    }
  })

  it('the answer straight back gets the look of a call: user and agent, a connector each way', () => {
    const { doc, shape, link } = sketch()
    shape('user', { concept: 'user' })
    shape('agent', { concept: 'ephemeral-agent' })
    const ask = link('ask', 'user', 'agent')
    const answer = link('answer', 'agent', 'user')
    expect(connectDefaults(doc, ask).style).toMatchObject(LINK_ROLE_STYLE.flow)
    expect(connectDefaults(doc, answer).style).toMatchObject(LINK_ROLE_STYLE.call)
    expect('flow' in connectDefaults(doc, answer)).toBe(false)
  })

  it('a role that is stored on the connector is the one whose look it gets', () => {
    const { given } = made({ concept: 'ephemeral-agent' }, { concept: 'pull-request' }, { factory: { role: 'uses' } })
    expect(given.style).toMatchObject({ dash: 'dashed', arrowEnd: 'dot' })
    expect(given.flow).toEqual({ enabled: false })
  })
})

describe('the look of the connectors that read otherwise after an edit (the lead’s addenda 29 o and 36)', () => {
  /**
   * Shapes by concept, and connectors made one after the other as AI factory makes them: each gets its look once,
   * from `connectDefaults`, and what `relookDefaults` names is laid over the same edit.
   */
  function drawing(shapes: Record<string, string | Partial<NewNodeInput>>, flow?: EdgeItem['flow']) {
    const first = createDocument()
    const layerId = first.layers[0].id
    for (const [id, what] of Object.entries(shapes)) first.nodes[id] = createNode({ id, layerId, ...(typeof what === 'string' ? { concept: what } : what) })
    let doc: ArchDocument = first
    const draw = (id: string, source: string, target: string): string[] => {
      const edge = createEdge({ id, source, target, style: { color: '#12ab34', opacity: 0.5 }, flow })
      const before = doc
      const after: ArchDocument = { ...doc, edges: { ...doc.edges, [id]: edge } }
      after.edges[id] = { ...edge, ...connectDefaults(after, edge) }
      const others = relookDefaults(before, after)
      for (const [other, look] of Object.entries(others)) after.edges[other] = { ...after.edges[other], ...look }
      doc = after
      return Object.keys(others).sort()
    }
    const look = (id: string) => `${resolveEdgeFactory(doc, doc.edges[id]).role} ${doc.edges[id].style.dash} ${doc.edges[id].style.width}`
    return { draw, look, now: () => doc }
  }

  /** What a person does in "This is": the role is stored on one connector (`undefined`: "Use the usual" takes it off). */
  function said(doc: ArchDocument, id: string, role: LinkRole | undefined): ArchDocument {
    const { factory: _was, ...bare } = doc.edges[id]
    return { ...doc, edges: { ...doc.edges, [id]: role === undefined ? bare : { ...bare, factory: { role } } } }
  }

  /** The answer laid over the edit, as whoever made the edit does. */
  function lay(doc: ArchDocument, looks: Record<string, Pick<EdgeItem, 'style' | 'flow'>>): ArchDocument {
    const edges = { ...doc.edges }
    for (const [id, given] of Object.entries(looks)) edges[id] = { ...edges[id], ...given }
    return { ...doc, edges }
  }

  it('connectors that hang on one another change together: ticket, agent, gateway, model, then model to pull request', () => {
    const { draw, look, now } = drawing({ ticket: 'new-ticket', agent: 'ephemeral-agent', gateway: 'llm-gateway', model: 'bedrock', pr: 'pull-request' })
    expect([draw('a', 'ticket', 'agent'), draw('b', 'agent', 'gateway'), draw('c', 'gateway', 'model')]).toEqual([[], [], []])
    expect(['a', 'b', 'c'].map(look)).toEqual(['flow solid 2.5', 'call solid 1.75', 'call solid 1.75'])
    // The model is given a way on: it is handed work, so the gateway is, so the agent hands its work to the
    // gateway. The second of them is two shapes away from the new connector.
    expect(draw('d', 'model', 'pr')).toEqual(['b', 'c'])
    expect(['a', 'b', 'c', 'd'].map(look)).toEqual(['flow solid 2.5', 'flow solid 2.5', 'flow solid 2.5', 'flow solid 2.5'])
    // `connectDefaults` alone would have left the call's width: a hand-off's look names none.
    const thin: EdgeItem = { ...now().edges.b, style: { ...now().edges.b.style, width: 1.75 } }
    expect(connectDefaults(now(), thin).style.width).toBe(1.75)
    // The colour and the opacity each was given stay, its data flow is as it was, and no role is stored.
    for (const id of ['b', 'c']) {
      expect(now().edges[id].style, id).toEqual({ ...DEFAULT_EDGE_STYLE, color: '#12ab34', opacity: 0.5, ...LINK_ROLE_STYLE.flow })
      expect([now().edges[id].flow, now().edges[id].factory], id).toEqual([undefined, undefined])
    }
  })

  it('a line drawn left to right: agent, reviewer, merge; and planning, tool call, evaluator inside an agent', () => {
    const line = drawing({ ticket: 'new-ticket', agent: 'ephemeral-agent', reviewer: 'reviewer', merge: 'deploy' })
    line.draw('a', 'ticket', 'agent')
    expect(line.draw('b', 'agent', 'reviewer')).toEqual([])
    expect(line.look('b')).toBe('call solid 1.75')
    expect(line.draw('c', 'reviewer', 'merge')).toEqual(['b'])
    expect(['a', 'b', 'c'].map(line.look)).toEqual(['flow solid 2.5', 'flow solid 2.5', 'flow solid 2.5'])
    const inside = drawing({ loop: 'agent-loop', planning: 'planning', tool: 'tool-call', evaluator: 'evaluator', tools: 'mcp-server' })
    inside.draw('a', 'loop', 'planning')
    inside.draw('b', 'planning', 'tool')
    inside.draw('t', 'tool', 'tools')
    expect(['b', 't'].map(inside.look)).toEqual(['call solid 1.75', 'call solid 1.75'])
    expect(inside.draw('c', 'tool', 'evaluator')).toEqual(['b'])
    // What the tool call reaches for stays a call, with a call's look.
    expect(['a', 'b', 'c', 't'].map(inside.look)).toEqual(['flow solid 2.5', 'flow solid 2.5', 'flow solid 2.5', 'call solid 1.75'])
  })

  it('a look or a data flow a person changed stays, and so does a role that is stored', () => {
    const { draw, now } = drawing({ ticket: 'new-ticket', agent: 'ephemeral-agent', reviewer: 'reviewer', merge: 'deploy', computer: 'computer' })
    draw('a', 'ticket', 'agent')
    draw('b', 'agent', 'reviewer')
    draw('u', 'agent', 'computer')
    const doc = now()
    const next = createEdge({ id: 'c', source: 'reviewer', target: 'merge' })
    const with_ = (b: Partial<EdgeItem>): [ArchDocument, ArchDocument] => {
      const before: ArchDocument = { ...doc, edges: { ...doc.edges, b: { ...doc.edges.b, ...b } } }
      return [before, { ...before, edges: { ...before.edges, c: next } }]
    }
    // As it was made, it is named, and only it: not the use, not the hand-off, not the new connector.
    expect(Object.keys(relookDefaults(...with_({})))).toEqual(['b'])
    // A width, a dash or an arrowhead of the person's own.
    for (const style of [{ width: 4 }, { dash: 'dashed' as const }, { arrowStart: 'arrow' as const }, { arrowEnd: 'none' as const }]) {
      const [before, after] = with_({ style: { ...doc.edges.b.style, ...style } })
      expect(resolveEdgeFactory(after, after.edges.b).role).toBe('flow')
      expect(relookDefaults(before, after), JSON.stringify(style)).toEqual({})
    }
    // Another colour or opacity is not the role's look: the connector is still as it was made, and keeps them.
    const [tinted, tintedAfter] = with_({ style: { ...doc.edges.b.style, color: '#ff00aa', opacity: 0.2 } })
    expect(relookDefaults(tinted, tintedAfter).b.style).toEqual({ ...DEFAULT_EDGE_STYLE, color: '#ff00aa', opacity: 0.2, ...LINK_ROLE_STYLE.flow })
    // "Keep it a call": the role is stored, so it reads as it did, and nothing is named.
    const [kept, keptAfter] = with_({ factory: { role: 'call' } })
    expect(resolveEdgeFactory(keptAfter, keptAfter.edges.b).role).toBe('call')
    expect(relookDefaults(kept, keptAfter)).toEqual({})
    // A call a person keeps a call and whose data flow they turned off, then says is a hand-off: a call is not
    // made with its data flow off, so the connector is the person's own and keeps its look.
    const [quiet] = with_({ factory: { role: 'call' }, flow: { enabled: false } })
    expect(relookDefaults(quiet, said(quiet, 'b', 'flow'))).toEqual({})
    // Nothing between the two: nothing named. And neither diagram is touched: frozen ones answer all the same.
    expect(relookDefaults(doc, doc)).toEqual({})
    const [before, after] = with_({})
    for (const content of [before, after]) for (const edge of Object.values(content.edges)) Object.freeze(Object.freeze(edge).style)
    expect(Object.keys(relookDefaults(before, after))).toEqual(['b'])
  })

  it('the other way, when a role is changed: a hand-off into a shape that no longer hands work on becomes a call, and "Use the usual" leads back', () => {
    const { draw, look, now } = drawing({ ticket: 'new-ticket', agent: 'ephemeral-agent', reviewer: 'reviewer', merge: 'deploy' })
    draw('a', 'ticket', 'agent')
    draw('b', 'agent', 'reviewer')
    draw('c', 'reviewer', 'merge')
    expect(look('b')).toBe('flow solid 2.5')
    // A person says the reviewer's connector to merge is a relation ("This is", in Build): the reviewer hands no
    // work on any more, so the agent asks the reviewer.
    const before = now()
    const after = said(before, 'c', 'link')
    const others = relookDefaults(before, after)
    // The connector whose role was changed still looks as it was made, so it is named with the look of what it is
    // now, and its data flow is left as it is; the agent's connector takes a
    // call's look.
    expect(Object.keys(others).sort()).toEqual(['b', 'c'])
    expect(others.b.style).toMatchObject(LINK_ROLE_STYLE.call)
    expect('flow' in others.b).toBe(false)
    expect(others.c.style).toEqual({ ...DEFAULT_EDGE_STYLE, color: '#12ab34', opacity: 0.5, ...LINK_ROLE_STYLE.link })
    expect('flow' in others.c).toBe(false)
    const laid = lay(after, others)
    expect(['b', 'c'].map((id) => `${resolveEdgeFactory(laid, laid.edges[id]).role} ${laid.edges[id].style.dash} ${laid.edges[id].style.width}`)).toEqual(['call solid 1.75', 'link dotted 2.5'])
    // "Use the usual": the role is taken off again. Its data flow was never turned off, so the drawing reads the
    // connector as the hand-off it was (off, rule 3 would keep it a relation), the agent's connector is a hand-off
    // once more, and both take a hand-off's look: the drawing is what it was before the person said anything.
    const undone = said(laid, 'c', undefined)
    expect(resolveEdgeFactory(undone, undone.edges.c).role).toBe('flow')
    const back = relookDefaults(laid, undone)
    expect(Object.keys(back).sort()).toEqual(['b', 'c'])
    expect(lay(undone, back).edges).toEqual(before.edges)
    // The same when the person says it is a hand-off after all: only the stored role is more.
    const again = said(laid, 'c', 'flow')
    expect(lay(again, relookDefaults(laid, again)).edges).toEqual({ ...before.edges, c: { ...before.edges.c, factory: { role: 'flow' } } })
  })

  it('never turns a data flow off: a hand-off or a call that a person makes a use or a relation keeps its data flow, and "Use the usual" leads back to what it was (the lead’s addenda 37 a and 39 f)', () => {
    const cases: Array<[end: string, was: LinkRole, look: string]> = [['pull-request', 'flow', 'solid 2.5 arrow'], ['bedrock', 'call', 'solid 1.75 arrow']]
    for (const [end, was, look] of cases) {
      for (const role of ['uses', 'link'] as const) {
        for (const flow of [undefined, { speed: 320, weight: 2 }, { enabled: true, speed: 320 }]) {
          const name = `a ${was} made ${role}, ${flow ? JSON.stringify(flow) : 'no flow of its own'}`
          const { draw, now } = drawing({ ticket: 'new-ticket', agent: 'ephemeral-agent', end }, flow)
          draw('a', 'ticket', 'agent')
          draw('b', 'agent', 'end')
          const before = now()
          const b = before.edges.b
          expect(`${resolveEdgeFactory(before, b).role} ${b.style.dash} ${b.style.width} ${b.style.arrowEnd}`, name).toBe(`${was} ${look}`)
          // "This is: a use" or "a relation": the look of what it is now, and its data flow as it is.
          const after = said(before, 'b', role)
          const answer = relookDefaults(before, after)
          expect(Object.keys(answer), name).toEqual(['b'])
          expect(answer.b.style, name).toEqual({ ...DEFAULT_EDGE_STYLE, color: '#12ab34', opacity: 0.5, ...LINK_ROLE_STYLE[role] })
          if (flow) expect(answer.b.flow, name).toBe(b.flow)
          else expect('flow' in answer.b, name).toBe(false)
          const laid = lay(after, answer)
          expect(laid.edges.b.flow, name).toEqual(flow)
          expect(resolveEdgeFactory(laid, laid.edges.b).role, name).toBe(role)
          // With the answer laid over it there is nothing more to say.
          expect(relookDefaults(laid, laid), name).toEqual({})
          // "Use the usual": the drawing reads it as what it was, and it is given the look it had.
          const usual = said(laid, 'b', undefined)
          expect(resolveEdgeFactory(usual, usual.edges.b).role, name).toBe(was)
          expect(lay(usual, relookDefaults(laid, usual)).edges, name).toEqual(before.edges)
        }
      }
    }
  })

  it('the way up stands: a use or a relation as it was made carries data in Basic again once a person says it is a hand-off or a call (the lead’s addendum 31 c)', () => {
    const cases: Array<[end: Partial<NewNodeInput>, was: LinkRole]> = [[{ concept: 'computer' }, 'uses'], [{ kind: 'note' }, 'link']]
    for (const [end, was] of cases) {
      for (const role of ['flow', 'call'] as const) {
        const name = `a ${was} made ${role}`
        const { draw, now } = drawing({ agent: 'ephemeral-agent', end })
        draw('b', 'agent', 'end')
        const before = now()
        expect([resolveEdgeFactory(before, before.edges.b).role, before.edges.b.flow], name).toEqual([was, { enabled: false }])
        const look = { ...DEFAULT_EDGE_STYLE, color: '#12ab34', opacity: 0.5, ...LINK_ROLE_STYLE[role] }
        expect(relookDefaults(before, said(before, 'b', role)), name).toEqual({ b: { style: look, flow: { enabled: true } } })
        // What else its flow says is kept.
        const fast: ArchDocument = { ...before, edges: { b: { ...before.edges.b, flow: { enabled: false, speed: 320 } } } }
        expect(relookDefaults(fast, said(fast, 'b', role)).b.flow, name).toEqual({ enabled: true, speed: 320 })
        // A data flow a person turned on already is theirs and stays as it is; the look follows the role.
        const on: ArchDocument = { ...before, edges: { b: { ...before.edges.b, flow: { enabled: true, speed: 320 } } } }
        expect(resolveEdgeFactory(on, on.edges.b).role, name).toBe(was)
        const given = relookDefaults(on, said(on, 'b', role))
        expect(given.b.style, name).toEqual(look)
        expect(given.b.flow, name).toBe(on.edges.b.flow)
      }
    }
    // A use a person says is a relation: a relation's look, and its data flow off as it was.
    const { draw, now } = drawing({ agent: 'ephemeral-agent', computer: 'computer' })
    draw('b', 'agent', 'computer')
    const aside = relookDefaults(now(), said(now(), 'b', 'link'))
    expect(aside.b.style).toMatchObject(LINK_ROLE_STYLE.link)
    expect(aside.b.flow).toEqual({ enabled: false })
  })

  it('a drawing from before roles had looks: a call that looks like any connector is left as it is', () => {
    const doc = createDocument()
    const layerId = doc.layers[0].id
    for (const [id, concept] of [['agent', 'ephemeral-agent'], ['reviewer', 'reviewer'], ['merge', 'deploy']]) doc.nodes[id] = createNode({ id, layerId, concept })
    doc.edges.b = createEdge({ id: 'b', source: 'agent', target: 'reviewer' })
    expect(defaultLinkRole(doc, doc.edges.b)).toBe('call')
    const after: ArchDocument = { ...doc, edges: { ...doc.edges, c: createEdge({ id: 'c', source: 'reviewer', target: 'merge' }) } }
    // It reads as a hand-off now and has a hand-off's look already: it was never given a call's.
    expect(defaultLinkRole(after, after.edges.b)).toBe('flow')
    expect(relookDefaults(doc, after)).toEqual({})
  })
})

describe('a what-if’s changes written into the drawing', () => {
  it('writes each change into the shape or the connector it names, over what was stored', () => {
    const { doc, shape, link } = sketch()
    shape('agent', { concept: 'ephemeral-agent' })
    shape('reviewer', { concept: 'reviewer' }, { workers: 1, takes: 600 })
    link('e', 'agent', 'reviewer', { factory: { on: 'done' } })
    adoptChanges(doc, [
      { target: { node: 'reviewer' }, set: { workers: 2, outcomes: { approved: 0.9, changed: 0.1 } }, from: 60, until: 120, say: 'A second reviewer' },
      { target: { edge: 'e' }, set: { share: 3 } },
      { target: { node: 'agent' }, set: { hours: 'closed' } },
    ])
    expect(doc.nodes.reviewer.factory).toEqual({ workers: 2, takes: 600, outcomes: { approved: 0.9, changed: 0.1 } })
    expect(doc.edges.e.factory).toEqual({ on: 'done', share: 3 })
    expect(doc.nodes.agent.factory).toEqual({ hours: 'closed' })
  })

  it('shares nothing with the change it wrote', () => {
    const { doc, shape } = sketch()
    shape('reviewer', { concept: 'reviewer' })
    const outcomes = { approved: 1 }
    adoptChanges(doc, [{ target: { node: 'reviewer' }, set: { outcomes } }])
    expect(doc.nodes.reviewer.factory?.outcomes).toEqual(outcomes)
    expect(doc.nodes.reviewer.factory?.outcomes).not.toBe(outcomes)
  })

  it('a field set to undefined goes back to the usual, and a bag left empty goes', () => {
    const { doc, shape } = sketch()
    shape('reviewer', { concept: 'reviewer' }, { workers: 3 })
    shape('agent', { concept: 'ephemeral-agent' }, { workers: 3, takes: 30 })
    adoptChanges(doc, [
      { target: { node: 'reviewer' }, set: { workers: undefined } },
      { target: { node: 'agent' }, set: { workers: undefined } },
    ])
    expect('factory' in doc.nodes.reviewer).toBe(false)
    expect(doc.nodes.agent.factory).toEqual({ takes: 30 })
  })

  it('a change of a concept reaches every shape of it, in every diagram', () => {
    const { doc, layerId, shape } = sketch()
    shape('r1', { concept: 'reviewer' })
    shape('agent', { concept: 'ephemeral-agent' })
    inner(doc, 'g1', [createNode({ id: 'r1', layerId, concept: 'reviewer' }), createNode({ id: 'other', layerId, concept: 'step' })])
    adoptChanges(doc, [{ target: { concept: 'reviewer' }, set: { workers: 4 } }])
    expect(doc.nodes.r1.factory).toEqual({ workers: 4 })
    expect(doc.diagrams?.g1.nodes.r1.factory).toEqual({ workers: 4 })
    expect(doc.nodes.agent.factory).toBeUndefined()
    expect(doc.diagrams?.g1.nodes.other.factory).toBeUndefined()
  })

  it('a reference names the diagram it says, and the main one when it says none', () => {
    const { doc, layerId, shape } = sketch()
    shape('n', { concept: 'reviewer' })
    inner(doc, 'g1', [createNode({ id: 'n', layerId, concept: 'reviewer' })], [createEdge({ id: 'e', source: 'n', target: 'n' })])
    adoptChanges(doc, [
      { target: { node: 'n', diagram: 'g1' }, set: { workers: 5 } },
      { target: { edge: 'e', diagram: 'g1' }, set: { times: 2 } },
      { target: { node: 'n' }, set: { workers: 6 } },
    ])
    expect(doc.diagrams?.g1.nodes.n.factory).toEqual({ workers: 5 })
    expect(doc.diagrams?.g1.edges.e.factory).toEqual({ times: 2 })
    expect(doc.nodes.n.factory).toEqual({ workers: 6 })
  })

  it('finds the main diagram underneath while the diagram inside a shape is open on the stage', () => {
    const { doc, layerId, shape } = sketch()
    const outer = shape('n', { concept: 'reviewer' })
    const stale = createNode({ id: 'n', layerId, concept: 'reviewer' })
    inner(doc, 'g1', [stale])
    // The document as it is while "g1" is open: its content on top, the main diagram underneath, in the trail.
    const live = createNode({ id: 'n', layerId, concept: 'reviewer' })
    const open: ArchDocument = {
      ...doc,
      nodes: { n: live },
      edges: {},
      openDiagramId: 'g1',
      trail: [{ diagramId: null, viaNodeId: 'n', layers: doc.layers, groundLayerId: doc.groundLayerId, views: [], nodes: { n: outer }, edges: {} }],
    }
    adoptChanges(open, [
      { target: { node: 'n' }, set: { workers: 2 } },
      { target: { node: 'n', diagram: 'g1' }, set: { workers: 3 } },
      { target: { concept: 'reviewer' }, set: { takes: 60 } },
    ])
    expect(outer.factory).toEqual({ workers: 2, takes: 60 })
    expect(live.factory).toEqual({ workers: 3, takes: 60 })
    // The open diagram's own entry is out of date while it is open, and is left alone.
    expect(stale.factory).toBeUndefined()
  })

  it('a change that names nothing that is there changes nothing', () => {
    const { doc, shape } = sketch()
    shape('n', { concept: 'reviewer' })
    const before = JSON.stringify(doc)
    adoptChanges(doc, [
      { target: { node: 'gone' }, set: { workers: 2 } },
      { target: { edge: 'gone' }, set: { share: 2 } },
      { target: { node: 'n', diagram: 'nowhere' }, set: { workers: 2 } },
      { target: { concept: 'no-such-concept' }, set: { workers: 2 } },
      { target: { node: 'toString' }, set: { workers: 2 } },
    ])
    expect(JSON.stringify(doc)).toBe(before)
  })
})

describe('what is gone leaves the steps’ shows', () => {
  const factoryWith = (scenario: Scenario): FactoryDoc => ({ scenarios: [scenario], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] })

  it('takes a shape that is gone out of every step’s shows, and the list with its last shape', () => {
    const scenario = told({
      steps: [
        { id: 's1', hops: [], say: 'The gateway.', shows: [{ node: 'gateway' }, { node: 'model' }] },
        { id: 's2', hops: [], say: 'The model.', shows: [{ node: 'model' }], notes: 'Say what it costs.' },
        { id: 's3', hops: [], say: 'Inside.', shows: [{ node: 'model', diagram: 'g1' }] },
        { id: 's4', hops: [], say: 'Nothing arrives.' },
      ],
    })
    const before = factoryWith(scenario)
    const after = withoutRefs(before, { nodes: new Set(['model']), edges: new Set(), diagram: null })
    expect(after.scenarios[0].steps).toEqual([
      { id: 's1', hops: [], say: 'The gateway.', shows: [{ node: 'gateway' }] },
      { id: 's2', hops: [], say: 'The model.', notes: 'Say what it costs.' },
      { id: 's3', hops: [], say: 'Inside.', shows: [{ node: 'model', diagram: 'g1' }] },
      { id: 's4', hops: [], say: 'Nothing arrives.' },
    ])
    // The steps it did not touch are the objects they were, and so is what it was given.
    expect(after.scenarios[0].steps[2]).toBe(scenario.steps[2])
    expect(after.scenarios[0].steps[3]).toBe(scenario.steps[3])
    expect(scenario.steps[0].shows).toHaveLength(2)
  })

  it('gives back the factory part it was given when nothing in it named what is gone', () => {
    const before = factoryWith(told({ steps: [{ id: 's1', hops: [], say: 'The gateway.', shows: [{ node: 'gateway' }] }] }))
    expect(withoutRefs(before, { nodes: new Set(['model']), edges: new Set(), diagram: null })).toBe(before)
    expect(withoutRefs(before, { nodes: new Set(['gateway']), edges: new Set(), diagram: 'g1' })).toBe(before)
  })
})
