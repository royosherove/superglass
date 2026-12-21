import { describe, expect, it } from 'vitest'
import { TRIGGER_CHOICES } from '../factory/advice/fixes'
import { readFactory } from '../factory/engine/graph'
import { PROBLEM_TITLES } from '../factory/engine/problems'
import { loadSample, SAMPLES } from '../samples'
import { AWS_CONCEPTS, CONCEPTS, conceptById, createDocument, createEdge, createNode, runsLike } from './defaults'
import { subDiagramsOf } from './diagrams'
import { resolveEdgeFactory, resolveNodeFactory } from './factory'
import { COMMON_TRIGGERS, GOES_WITH, goesWithKind, offersFor, opensList, runsAs, startedBy } from './goesWith'
import type { ItemOffer, ItemRow, ListOffer, Offer, Row } from './goesWith'
import type { ArchDocument, DiagramContent, NodeItem } from './types'

/** A drawing with one shape of each concept named, 400 units apart on one layer: none is close to another. */
function drawingOf(...concepts: string[]): { doc: ArchDocument; shapes: NodeItem[] } {
  const doc = createDocument()
  const shapes = concepts.map((concept, at) => createNode({ concept, layerId: doc.layers[0].id, x: at * 400, z: 0 }))
  for (const shape of shapes) doc.nodes[shape.id] = shape
  return { doc, shapes }
}

/** Joins two shapes with a connector that stores nothing for a run. */
function join(doc: ArchDocument, from: NodeItem, to: NodeItem): void {
  const edge = createEdge({ source: from.id, target: to.id })
  doc.edges[edge.id] = edge
}

/** What a run reads the connector as when a host and a new shape are joined a row's way with nothing stored. */
function readsAs(host: string, concept: string, way: Row['way']): string {
  const { doc, shapes } = drawingOf(host, concept)
  const [from, to] = way === 'in' ? [shapes[1], shapes[0]] : shapes
  join(doc, from, to)
  return resolveEdgeFactory(doc, Object.values(doc.edges)[0]).role
}

const said = (offers: readonly Offer[]): string[] => offers.map((offer) => offer.row.says)
const itemOf = (offers: readonly Offer[], id: string): ItemOffer => offers.find((offer): offer is ItemOffer => offer.row.id === id && !opensList(offer))!
const triggerOf = (offers: readonly Offer[]): ListOffer => offers.find(opensList)!

/** One concept for each way a shape can run as an agent: "AI agent", a harness, an agent of the family, an AWS agent, a workflow's agent step. */
const AWS_AGENT = AWS_CONCEPTS.find((concept) => concept.aws?.like === 'always-on-agent')!.id
const AGENTS = ['agent', 'claude-code', 'ephemeral-agent', AWS_AGENT, 'agent-step']
/** The two of the pack Open Factory Spec that run as agents, and the stage that one of them does. */
const FACTORY_WORKERS = ['open-factory-foreman', 'open-factory-worker']
const STAGE = 'open-factory-stage'
/** The shapes that pass a call or a question on, and an AWS shape that runs like each gateway. */
const GATEWAYS = ['llm-gateway', 'tool-gateway']
const GATE = 'approval-gate'
/** Where what waits for a person collects. */
const INBOX = 'inbox'
const AWS_GATEWAYS = GATEWAYS.map((like) => AWS_CONCEPTS.find((concept) => concept.aws?.like === like)!.id)
/** An AWS shape that runs like a model. */
const AWS_MODEL = AWS_CONCEPTS.find((concept) => concept.aws?.like === 'llm-inference')!.id
/** One shape for each kind that stands in the line of the work or is called from it: two models, an MCP server, two triggers, an event stream, a guardrail and two channels. */
const IN_THE_LINE = ['model', 'bedrock', AWS_MODEL, 'mcp-server', 'trigger', 'schedule', 'event-stream', 'guardrail', 'slack', 'web-chat']

/** Each row in short: its word, what it makes, how it is joined, what a run reads, whether it stands beside the shape. */
const how = (rows: readonly Row[]): unknown[] => rows.map((row) => ('opens' in row ? row.opens : [row.says, row.concept, row.way, row.reads, row.first]))

/** The rows of a lone shape of a concept, in the table's order. */
function rowsOf(concept: string): Row[] {
  const { doc, shapes } = drawingOf(concept)
  return offersFor(doc, shapes[0]).map((offer) => offer.row)
}

describe('the table of what goes with a shape', () => {
  it('names concepts of the library alone, and each row once', () => {
    for (const row of GOES_WITH) {
      const concepts = 'opens' in row ? [...row.opens, row.picture] : [row.concept]
      for (const concept of concepts) expect(CONCEPTS.some((one) => one.id === concept), `${row.id}: ${concept}`).toBe(true)
    }
    expect(new Set(GOES_WITH.map((row) => row.id)).size).toBe(GOES_WITH.length)
  })

  it('draws a zone for a row that goes round the shape, and for no other', () => {
    for (const row of GOES_WITH) {
      if ('opens' in row) continue
      expect(conceptById(row.concept)?.kind === 'zone', row.id).toBe(row.way === 'round')
    }
  })

  it.each([...AGENTS, ...FACTORY_WORKERS, STAGE, ...GATEWAYS, GATE, INBOX, ...AWS_GATEWAYS, ...IN_THE_LINE])('is read by a run as each row says, with nothing stored on the connector: %s', (host) => {
    const rows = rowsOf(host)
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      if (row.way === 'round') continue
      const concepts = 'opens' in row ? row.opens : [row.concept]
      for (const concept of concepts) expect(readsAs(host, concept, row.way), `${row.id}: ${concept}`).toBe(row.reads)
    }
  })

  it('shows five rows beside an agent and all thirteen in the menu, in the table\'s order', () => {
    const { doc, shapes } = drawingOf('agent')
    const offers = offersFor(doc, shapes[0])

    expect(said(offers.filter((offer) => offer.row.first))).toEqual(['Memory', 'Sandbox', 'Trigger', 'Model', 'Tools'])
    expect(said(offers)).toEqual(['Memory', 'Sandbox', 'Trigger', 'Model', 'Tools', 'Knowledge base', 'Computer', 'Skill', 'Traces', 'Person to ask', 'Identity', 'Guardrail', 'Evaluator'])
  })

  it.each(AGENTS)('knows %s as an agent', (concept) => {
    const { doc, shapes } = drawingOf(concept)
    expect(offersFor(doc, shapes[0])).toHaveLength(13)
  })

  it('offers an agent an Identity in its menu alone, with what the new shape is to the agent said beside the word', () => {
    const row = rowsOf('agent').find((one) => one.says === 'Identity') as ItemRow
    expect(how([row])).toEqual([['Identity', 'identity', 'out', 'link', false]])
    expect([row.id, row.adds, row.alone]).toEqual(['identity', 'who it acts as', undefined])
  })

  it('counts an Identity that is joined to the agent, whichever way, and one that stands within 120 units on its layer, but not an access policy, a secret, a credential vault or the AgentCore Identity of AWS', () => {
    const { doc, shapes } = drawingOf('agent', 'identity', 'agent', 'identity', 'agent', 'agent', 'access-policy', 'secret', 'credential-vault', 'aws-bedrock-agentcore-identity')
    const [leadsOut, ledTo, ledInto, leadsIn, beside, withOthers, ...others] = shapes
    const near = createNode({ concept: 'identity', layerId: doc.layers[0].id, x: beside.position.x, z: 150 })
    doc.nodes[near.id] = near
    join(doc, leadsOut, ledTo)
    join(doc, leadsIn, ledInto)
    for (const other of others) join(doc, withOthers, other)

    expect(itemOf(offersFor(doc, leadsOut), 'identity').has).toEqual({ shape: ledTo, by: 'joined' })
    expect(itemOf(offersFor(doc, ledInto), 'identity').has).toEqual({ shape: leadsIn, by: 'joined' })
    expect(itemOf(offersFor(doc, beside), 'identity').has).toEqual({ shape: near, by: 'near' })
    expect(itemOf(offersFor(doc, withOthers), 'identity').has).toBeNull()
  })

  it('offers nothing to a queue, to a zone of the agents\' family, to a custom agent (a trigger into it is read as a call), or to a shape made from no concept', () => {
    const { doc, shapes } = drawingOf('queue', 'agent-runtime', 'custom-agent')
    const cloud = createNode({ kind: 'cloud', layerId: doc.layers[0].id, x: 0, z: 900 })
    doc.nodes[cloud.id] = cloud

    expect(offersFor(doc, shapes[0])).toEqual([])
    expect(offersFor(doc, shapes[1])).toEqual([])
    expect(offersFor(doc, shapes[2])).toEqual([])
    expect(readsAs('custom-agent', 'schedule', 'in')).toBe('call')
    expect(offersFor(doc, cloud)).toEqual([])
    expect(runsAs(cloud)).toBeUndefined()
  })

  it('says what a shape runs as: its concept\'s own word, else its group; an AWS shape by what it is like', () => {
    const { shapes } = drawingOf('agent', 'model', 'long-term-memory', AWS_AGENT)
    expect(shapes.map(runsAs)).toEqual(['Agents', 'Models', 'Context', 'Agents'])
  })

  it('says the rows of a kind of shape before any drawing holds one: the table\'s thirteen for an agent, none for a zone or for an outline made from no concept', () => {
    expect(goesWithKind({ concept: 'ephemeral-agent', kind: 'art' })).toEqual([...GOES_WITH.slice(0, 11), ...GOES_WITH.slice(-2)])
    expect(goesWithKind({ concept: 'agent-runtime', kind: 'zone' })).toEqual([])
    expect(goesWithKind({ kind: 'box' })).toEqual([])
  })
})

describe('what goes with a shape of the pack Open Factory Spec', () => {
  it.each(FACTORY_WORKERS)('offers %s the runner it runs on and the automation that starts it beside it, and a skill in the menu: nothing that goes with another agent', (worker) => {
    expect(how(rowsOf(worker))).toEqual([
      ['Runner', 'open-factory-runner', 'out', 'uses', true],
      ['Automation', 'open-factory-automation', 'in', 'flow', true],
      ['Skill', 'skill', 'out', 'call', false],
    ])
  })

  it('offers a stage the worker that does it and a human gate, both beside it', () => {
    expect(how(rowsOf(STAGE))).toEqual([
      ['Worker', 'open-factory-worker', 'out', 'uses', true],
      ['Human gate', 'open-factory-gate', 'out', 'call', true],
    ])
  })

  it('offers no runner to a worker that is joined to one or has one beside it, and no worker to a stage that the foreman does', () => {
    const { doc, shapes } = drawingOf('open-factory-worker', 'open-factory-runner', 'open-factory-stage', 'open-factory-foreman')
    const [worker, runner, stage, foreman] = shapes
    const lone = createNode({ concept: 'open-factory-worker', layerId: doc.layers[0].id, x: 400, z: 150 })
    doc.nodes[lone.id] = lone
    join(doc, worker, runner)
    join(doc, stage, foreman)

    expect(itemOf(offersFor(doc, worker), 'runner').has).toEqual({ shape: runner, by: 'joined' })
    expect(itemOf(offersFor(doc, lone), 'runner').has).toEqual({ shape: runner, by: 'near' })
    expect(itemOf(offersFor(doc, stage), 'stage-worker').has).toEqual({ shape: foreman, by: 'joined' })
    expect(itemOf(offersFor(doc, stage), 'gate').has).toBeNull()
  })

  it('offers every shape of the catalogue the rows of one kind of shape, whole, or nothing: thirteen kinds, and whatever runs as an agent has all thirteen rows of an agent', () => {
    const offered = CONCEPTS.filter((concept) => concept.kind !== 'zone').map((concept) => rowsOf(concept.id)).filter((rows) => rows.length > 0)
    const whole = (rows: Row[]): boolean => rows.length === GOES_WITH.filter((row) => row.host === rows[0].host).length && rows.every((row) => row.host === rows[0].host)
    const kinds = [...new Set(offered.map((rows) => rows[0].host.called))]

    expect(offered.filter((rows) => !whole(rows))).toEqual([])
    expect(kinds.toSorted()).toEqual([...new Set(GOES_WITH.map((row) => row.host.called))].toSorted())
    expect(kinds).toHaveLength(13)
    expect(offered.filter((rows) => rows[0].host.called === 'An agent').length).toBeGreaterThan(20)
    expect(rowsOf('agent')).toHaveLength(13)
  })
})

describe('what goes with a gateway and with an approval gate', () => {
  /** The one row of a host, which makes one item. */
  const rowOf = (host: string): ItemRow => rowsOf(host)[0] as ItemRow

  /** Every drawing of the examples that ship: each example and the diagrams inside its shapes. */
  const drawn: { example: string; content: DiagramContent }[] = SAMPLES.flatMap(({ id }) => {
    const doc = loadSample(id)!
    return [doc, ...Object.values(subDiagramsOf(doc))].map((content) => ({ example: id, content }))
  })

  const oneLine = (node: NodeItem): string => node.label.replace(/\s+/g, ' ')

  /** For each shape of the examples that runs like `host`: its name and the shape that counts as its item, with how. */
  function inExamples(host: string): string[] {
    return drawn.flatMap(({ example, content }) =>
      Object.values(content.nodes)
        .filter((node) => node.concept !== undefined && runsLike(node.concept) === host)
        .map((node) => {
          const { has } = offersFor(content, node)[0] as ItemOffer
          return `${example}: ${oneLine(node)} has ${has ? `${oneLine(has.shape)}, ${has.by}` : 'none'}`
        }),
    )
  }

  it('offers an LLM gateway a model and a Tool gateway its tools, beside them, and an Approval gate an inbox in the menu alone', () => {
    expect(how(rowsOf('llm-gateway'))).toEqual([['Model', 'llm-inference', 'out', 'call', true]])
    expect(how(rowsOf('tool-gateway'))).toEqual([['Tools', 'mcp-server', 'out', 'call', true]])
    expect(how(rowsOf(GATE))).toEqual([['Inbox', 'inbox', 'out', 'call', false]])
  })

  it('offers an AWS shape that runs like a gateway what goes with that gateway', () => {
    expect(AWS_GATEWAYS.map(rowsOf)).toEqual(GATEWAYS.map(rowsOf))
  })

  it('counts every shape of the catalogue that runs as a model as a gateway\'s model, but not another gateway', () => {
    const models = CONCEPTS.filter((concept) => concept.kind !== 'zone' && runsLike(concept.id) !== 'llm-gateway' && runsAs({ concept: concept.id, kind: 'box' }) === 'Models').map((concept) => concept.id)
    expect(models).toEqual(expect.arrayContaining(['llm-inference', 'bedrock', 'openrouter', 'inference-endpoint', 'model']))
    for (const concept of models) {
      const { doc, shapes } = drawingOf('llm-gateway', concept)
      join(doc, shapes[0], shapes[1])
      expect(itemOf(offersFor(doc, shapes[0]), 'gateway-model').has, concept).toEqual({ shape: shapes[1], by: 'joined' })
    }
  })

  it('counts a model that is joined to a gateway or stands beside it; a gateway that calls a gateway is still offered a model', () => {
    const { doc, shapes } = drawingOf('llm-gateway', 'llm-gateway', 'bedrock', 'llm-gateway', 'llm-gateway')
    const [first, second, bedrock, third, lone] = shapes
    const model = createNode({ concept: 'model', layerId: doc.layers[0].id, x: third.position.x, z: 100 })
    doc.nodes[model.id] = model
    join(doc, first, second)
    join(doc, second, bedrock)

    expect(itemOf(offersFor(doc, first), 'gateway-model').has).toBeNull()
    expect(itemOf(offersFor(doc, second), 'gateway-model').has).toEqual({ shape: bedrock, by: 'joined' })
    expect(itemOf(offersFor(doc, third), 'gateway-model').has).toEqual({ shape: model, by: 'near' })
    expect(itemOf(offersFor(doc, lone), 'gateway-model').has).toBeNull()
  })

  it('counts the MCP server that a tool gateway calls and the inbox that an approval gate asks through', () => {
    const { doc, shapes } = drawingOf('tool-gateway', 'mcp-server', GATE, 'inbox')
    join(doc, shapes[0], shapes[1])
    join(doc, shapes[2], shapes[3])

    expect(itemOf(offersFor(doc, shapes[0]), 'gateway-tools').has).toEqual({ shape: shapes[1], by: 'joined' })
    expect(itemOf(offersFor(doc, shapes[2]), 'gate-inbox').has).toEqual({ shape: shapes[3], by: 'joined' })
  })

  it('greys the row at each gateway and gate of the examples that has what counts: every LLM gateway, one tool gateway of three, one approval gate of seven', () => {
    expect(inExamples('llm-gateway')).toEqual([
      'agent-platform-2027: LLM gateway has AWS Bedrock, joined',
      'ticket-to-pull-request: LLM gateway has AWS Bedrock, joined',
      'workflow-3d: LLM gateway has AWS Bedrock, joined',
      'dev-workflow: LLM gateway has AWS Bedrock, joined',
      'factory-pack: LLM gateway has Claude Platform, near',
      'factory-pack: AI Gateway has Inference endpoint, near',
      'ai-software-factory: LLM gateway has AWS Bedrock, joined',
      'ai-software-factory: LLM gateway has AWS Bedrock, joined',
      'whiteboard-workflow: LLM gateway has AWS Bedrock, joined',
      'line-to-finish: LLM gateway has AWS Bedrock, joined',
    ])
    expect(inExamples('tool-gateway')).toEqual(['agent-platform-2027: Tool gateway has Tools, joined', 'agentcore-on-aws: Tools gateway has none', 'factory-pack: Tool gateway has none'])
    expect(inExamples(GATE)).toEqual([
      'agent-platform-2027: Reviewer approves has Inbox, joined',
      'workflow-3d: Approval has none',
      'dev-workflow: Approval has none',
      'factory-pack: Approval has none',
      'ai-software-factory: Approval has none',
      'whiteboard-workflow: Approval has none',
      'five-loops: Approval has none',
    ])
  })

  it.each([...GATEWAYS, GATE])('leaves the new shape with a way in, and at %s nothing that Build did not name before', (host) => {
    const { doc, shapes } = drawingOf(host)
    const named = (id: string): string[] => readFactory(doc).problems.filter((problem) => 'node' in problem.at && problem.at.node === id).map((problem) => problem.code)
    const before = named(shapes[0].id)
    const made = createNode({ concept: rowOf(host).concept, layerId: doc.layers[0].id, x: 0, z: 200 })
    doc.nodes[made.id] = made
    join(doc, shapes[0], made)

    expect(named(made.id)).toEqual([])
    expect(named(shapes[0].id)).toEqual(before)
  })

  it('leaves the call into a new inbox as one that nobody answers yet: Build says so until a hand-off leads on from the inbox', () => {
    const { doc, shapes } = drawingOf(GATE, 'inbox', 'agent')
    const [gate, inbox, agent] = shapes
    join(doc, gate, inbox)
    const atConnectors = (): string[] => readFactory(doc).problems.filter((problem) => 'edge' in problem.at).map((problem) => PROBLEM_TITLES[problem.code])
    expect(atConnectors()).toEqual(['Calls nothing'])

    join(doc, inbox, agent)
    expect(atConnectors()).toEqual([])
  })

  it('says beside "Inbox" what the inbox is to the gate, and names beside "Model" and "Tools" the shape that each adds', () => {
    const [model, tools, inbox] = [...GATEWAYS, GATE].map(rowOf)

    expect([model.adds, tools.adds, inbox.adds]).toEqual([undefined, undefined, 'where the question waits'])
    expect([model, tools].map((row) => conceptById(row.concept)?.label)).toEqual(['LLM inference', 'MCP server'])
    for (const word of inbox.says.toLowerCase().split(' ')) expect(inbox.adds?.toLowerCase().split(/[^a-z]+/)).not.toContain(word)
  })
})

describe('what goes with an inbox', () => {
  const PERSON = 'human-in-the-loop'

  /** For each inbox of the examples: its name and the shape that counts as its person, with how. */
  const inExamples = (): string[] =>
    SAMPLES.flatMap(({ id }) => {
      const doc = loadSample(id)!
      return [doc, ...Object.values(subDiagramsOf(doc))].flatMap((content) =>
        Object.values(content.nodes)
          .filter((node) => node.concept !== undefined && runsLike(node.concept) === INBOX)
          .map((node) => {
            const { has } = offersFor(content, node)[0] as ItemOffer
            return `${id}: ${node.label} has ${has ? `${has.shape.label}, ${has.by}` : 'none'}`
          }),
      )
    })

  /** What Build names, each by its code and where: at a shape by the shape's name. */
  const named = (doc: ArchDocument): string[] =>
    readFactory(doc).problems.map((problem) => `${'node' in problem.at ? doc.nodes[problem.at.node].label : 'a connector'}: ${problem.code}`)

  it('offers an Inbox a person beside it, whom the inbox hands its work to: its one row; the table holds thirty rows in this order', () => {
    expect(how(rowsOf(INBOX))).toEqual([['Person', PERSON, 'out', 'flow', true]])
    expect(GOES_WITH.map((row) => row.id)).toEqual([
      'memory',
      'sandbox',
      'trigger',
      'model',
      'tools',
      'knowledge',
      'computer',
      'skill',
      'traces',
      'person',
      'identity',
      'runner',
      'automation',
      'worker-skill',
      'stage-worker',
      'gate',
      'gateway-model',
      'gateway-tools',
      'gate-inbox',
      'inbox-person',
      'model-gateway',
      'server-gateway',
      'trigger-agent',
      'trigger-guardrail',
      'stream-listener',
      'guardrail-trigger',
      'channel-user',
      'channel-agent',
      'guardrail',
      'evaluator',
    ])
  })

  it('offers the person to a lone inbox, to one that is called and to one that work is handed into, and not to one that hands its work on already: no offer makes a fork', () => {
    const { doc, shapes } = drawingOf(INBOX, 'agent', INBOX, 'webhook', INBOX, INBOX, 'agent')
    const [called, caller, ledInto, webhook, lone, handsOn, agent] = shapes
    join(doc, caller, called)
    join(doc, webhook, ledInto)
    join(doc, handsOn, agent)

    expect(offersFor(doc, lone)).toEqual([{ row: rowsOf(INBOX)[0], has: null }])
    expect(itemOf(offersFor(doc, called), 'inbox-person').has).toBeNull()
    expect(itemOf(offersFor(doc, ledInto), 'inbox-person').has).toBeNull()
    expect(itemOf(offersFor(doc, handsOn), 'inbox-person').has).toEqual({ shape: agent, by: 'inItsPlace', way: 'out', reads: 'flow' })
  })

  it('joins by a connector that a run reads every row that is offered only while its place in the line of the work is free', () => {
    const alone = GOES_WITH.filter((row) => 'alone' in row && row.alone)
    expect(alone.map((row) => row.id)).toEqual(['inbox-person', 'model-gateway', 'server-gateway', 'trigger-agent', 'trigger-guardrail', 'stream-listener', 'channel-user', 'channel-agent', 'guardrail', 'evaluator'])
    for (const row of alone) expect([row.way === 'round', row.reads === null], row.id).toEqual([false, false])
  })

  it('counts a person who is joined to the inbox, whichever way, and one who stands within 120 units on its layer', () => {
    const { doc, shapes } = drawingOf(INBOX, PERSON, INBOX, PERSON, INBOX)
    const [handsOn, handedTo, ledInto, leadsIn, beside] = shapes
    const near = createNode({ concept: PERSON, layerId: doc.layers[0].id, x: beside.position.x, z: 150 })
    doc.nodes[near.id] = near
    join(doc, handsOn, handedTo)
    join(doc, leadsIn, ledInto)

    expect(itemOf(offersFor(doc, handsOn), 'inbox-person').has).toEqual({ shape: handedTo, by: 'joined' })
    expect(itemOf(offersFor(doc, ledInto), 'inbox-person').has).toEqual({ shape: leadsIn, by: 'joined' })
    expect(itemOf(offersFor(doc, beside), 'inbox-person').has).toEqual({ shape: near, by: 'near' })
  })

  it('counts every shape of the catalogue that runs as one of the People as the person of an inbox', () => {
    const people = CONCEPTS.filter((concept) => concept.kind !== 'zone' && runsAs({ concept: concept.id, kind: 'box' }) === 'People').map((concept) => concept.id)
    expect(people).toEqual(expect.arrayContaining([PERSON, 'person', 'reviewer', 'on-call', 'user']))
    for (const concept of people) {
      const { doc, shapes } = drawingOf(INBOX, concept)
      join(doc, shapes[0], shapes[1])
      expect(itemOf(offersFor(doc, shapes[0]), 'inbox-person').has, concept).toEqual({ shape: shapes[1], by: 'joined' })
    }
  })

  it('greys the row at each inbox of the examples that has a person: five of six', () => {
    expect(inExamples()).toEqual([
      'agent-platform-2027: Inbox has Reviewer, joined',
      'emails-filtered: Inbox has Account owner, joined',
      'alarm-at-night: Inbox has On-call, joined',
      'built-the-old-way: Notes to owner has Owner, joined',
      'built-the-fast-lane: What is new has Owner, joined',
      'factory-pack: Inbox has none',
    ])
  })

  it.each([
    ['a lone inbox', [INBOX], ['Inbox: noSource'], ['Inbox: noSource', 'Human in the loop: badEndsHere']],
    ['an inbox that an agent calls', ['agent', INBOX], ['Agent: noSource', 'a connector: callIntoNothing'], ['Agent: noSource', 'Agent: badEndsHere']],
    ['an inbox that an approval gate calls', [GATE, INBOX], ['Approval: noSource', 'Approval: badEndsHere', 'a connector: callIntoNothing'], ['Approval: noSource', 'Approval: badEndsHere']],
  ])('names with Build, once a person is joined to %s with nothing stored, nothing new at the inbox and no call that nobody answers', (_where, concepts, before, after) => {
    const { doc, shapes } = drawingOf(...concepts)
    shapes.slice(1).forEach((shape, at) => join(doc, shapes[at], shape))
    expect(named(doc)).toEqual(before)

    const person = createNode({ concept: (rowsOf(INBOX)[0] as ItemRow).concept, layerId: doc.layers[0].id, x: 0, z: 400 })
    doc.nodes[person.id] = person
    join(doc, shapes.at(-1)!, person)

    expect(named(doc)).toEqual(after)
    expect(readFactory(doc).problems.filter((problem) => problem.level === 'error')).toEqual([])
  })
})

describe('what goes with a model, an MCP server, a trigger, an event stream, a guardrail and a channel', () => {
  /** The rows that came with these kinds, the two of an agent among them: each but the list of a guardrail makes one item and is offered only while its place is free. */
  const rows = GOES_WITH.slice(20)
  const items = rows.filter((row): row is ItemRow => !('opens' in row))
  /** A host for each of those rows, and a shape that is not the row's item and that a run reads, joined the row's way, as the row reads. */
  const TRIED: Record<string, { host: string; other: string }> = {
    'model-gateway': { host: 'model', other: 'agent' },
    'server-gateway': { host: 'mcp-server', other: 'agent' },
    'trigger-agent': { host: 'schedule', other: 'queue' },
    'trigger-guardrail': { host: 'schedule', other: 'queue' },
    'stream-listener': { host: 'event-stream', other: 'queue' },
    'channel-user': { host: 'slack', other: 'webhook' },
    'channel-agent': { host: 'slack', other: 'queue' },
    guardrail: { host: 'agent', other: 'webhook' },
    evaluator: { host: 'agent', other: 'queue' },
  }
  /** Joins two shapes a row's way: out of the host, or into it. */
  const joinTheWay = (doc: ArchDocument, row: Row, host: NodeItem, other: NodeItem): void => (row.way === 'in' ? join(doc, other, host) : join(doc, host, other))
  /** What Build names, each by its code and where: at a shape by the shape's name. */
  const named = (doc: ArchDocument): string[] =>
    readFactory(doc).problems.map((problem) => `${'node' in problem.at ? doc.nodes[problem.at.node].label : 'a connector'}: ${problem.code}`)

  it('offers each kind its rows beside it, in the table\'s order, and an agent a guardrail in front and an evaluator after it in its menu alone', () => {
    expect(how(rowsOf('model'))).toEqual([['Gateway in front', 'llm-gateway', 'in', 'call', true]])
    expect(how(rowsOf('mcp-server'))).toEqual([['Tool gateway in front', 'tool-gateway', 'in', 'call', true]])
    expect(how(rowsOf('schedule'))).toEqual([
      ['Agent', 'agent', 'out', 'flow', true],
      ['Guardrail', 'guardrail', 'out', 'flow', true],
    ])
    expect(how(rowsOf('event-stream'))).toEqual([['Listener', 'listener', 'out', 'flow', true]])
    expect(how(rowsOf('guardrail'))).toEqual([COMMON_TRIGGERS])
    expect(rowsOf('guardrail').map((row) => [row.says, row.way, row.reads, row.first])).toEqual([['Trigger', 'in', 'flow', true]])
    expect(how(rowsOf('slack'))).toEqual([
      ['User', 'user', 'in', 'flow', true],
      ['Agent', 'agent', 'out', 'flow', true],
    ])
    expect(how(rowsOf('agent').slice(-2))).toEqual([
      ['Guardrail', 'guardrail', 'in', 'flow', false],
      ['Evaluator', 'evaluator', 'out', 'flow', false],
    ])
  })

  it('offers every model but a gateway and an embedding model the same, an AWS shape that runs like one too, every trigger but a listener, an event stream and the two of the pack Open Factory Spec, and every channel but the inbox', () => {
    for (const model of ['llm-inference', 'bedrock', 'openrouter', 'ollama', AWS_MODEL]) expect(rowsOf(model), model).toEqual(rowsOf('model'))
    for (const trigger of COMMON_TRIGGERS) expect(rowsOf(trigger), trigger).toEqual(rowsOf('trigger'))
    for (const channel of ['teams', 'email', 'web-chat', 'voice']) expect(rowsOf(channel), channel).toEqual(rowsOf('slack'))
    expect(rowsOf('trigger')).toHaveLength(2)
  })

  it('offers none of these rows to a queue, a zone, a custom agent, a listener, an embedding model, a RAG DB, an LLM gateway, an inbox or an automation of the pack Open Factory Spec', () => {
    for (const none of ['queue', 'custom-agent', 'listener', 'embedding-model', 'rag-db', 'open-factory-automation', 'open-factory-webhook']) expect(rowsOf(none), none).toEqual([])
    expect(goesWithKind({ concept: 'app-container', kind: 'zone' })).toEqual([])
    expect(rowsOf('llm-gateway').map((row) => row.id)).toEqual(['gateway-model'])
    expect(rowsOf(INBOX).map((row) => row.id)).toEqual(['inbox-person'])
  })

  it.each(items)('offers $says to a lone shape and greys it once a connector of its own way and reading touches the shape: $id', (row) => {
    const { doc, shapes } = drawingOf(TRIED[row.id].host, TRIED[row.id].host, TRIED[row.id].other)
    const [lone, taken, other] = shapes
    joinTheWay(doc, row, taken, other)

    expect(row.alone).toBe(true)
    expect(itemOf(offersFor(doc, lone), row.id).has).toBeNull()
    expect(itemOf(offersFor(doc, taken), row.id).has).toEqual({ shape: other, by: 'inItsPlace', way: row.way, reads: row.reads })
  })

  it('leaves one of the two rows of a trigger greyed once the other was taken, in both orders', () => {
    const { doc, shapes } = drawingOf('schedule', 'agent', 'schedule', 'guardrail')
    const [first, agent, second, guardrail] = shapes
    join(doc, first, agent)
    join(doc, second, guardrail)

    expect(offersFor(doc, first).map((offer) => (offer as ItemOffer).has)).toEqual([
      { shape: agent, by: 'joined' },
      { shape: agent, by: 'inItsPlace', way: 'out', reads: 'flow' },
    ])
    expect(offersFor(doc, second).map((offer) => (offer as ItemOffer).has)).toEqual([
      { shape: guardrail, by: 'inItsPlace', way: 'out', reads: 'flow' },
      { shape: guardrail, by: 'joined' },
    ])
  })

  it('counts whatever runs as an agent as the agent of a trigger and of a channel, and whoever runs as one of the People as the user of a channel; a zone that the shape stands in is neither', () => {
    const { doc, shapes } = drawingOf('schedule', 'claude-code', 'slack', 'reviewer', 'schedule', 'agent-runtime')
    const [trigger, harness, channel, reviewer, inZone, runtime] = shapes
    runtime.position = { ...inZone.position }
    join(doc, trigger, harness)
    join(doc, reviewer, channel)

    expect(itemOf(offersFor(doc, trigger), 'trigger-agent').has).toEqual({ shape: harness, by: 'joined' })
    expect(itemOf(offersFor(doc, channel), 'channel-user').has).toEqual({ shape: reviewer, by: 'joined' })
    expect(itemOf(offersFor(doc, inZone), 'trigger-agent').has).toBeNull()
  })

  it('takes one of a guardrail and a trigger in front of an agent, in either order, and an evaluator before or after either', () => {
    const { doc, shapes } = drawingOf('agent', 'guardrail', 'agent', 'schedule', 'agent', 'evaluator')
    const [guarded, guardrail, started, schedule, judged, evaluator] = shapes
    const greyedTriggers = (agent: NodeItem): number => triggerOf(offersFor(doc, agent)).choices.filter((choice) => choice.has?.by === 'noWayIn').length
    expect([guarded, started].map((agent) => itemOf(offersFor(doc, agent), 'evaluator').has)).toEqual([null, null])

    join(doc, guardrail, guarded)
    join(doc, schedule, started)
    join(doc, judged, evaluator)

    expect([itemOf(offersFor(doc, guarded), 'guardrail').has, greyedTriggers(guarded), triggerOf(offersFor(doc, guarded)).wanted]).toEqual([{ shape: guardrail, by: 'joined' }, 15, false])
    expect([itemOf(offersFor(doc, started), 'guardrail').has, greyedTriggers(started)]).toEqual([{ shape: schedule, by: 'inItsPlace', way: 'in', reads: 'flow' }, 0])
    expect([guarded, started].map((agent) => itemOf(offersFor(doc, agent), 'evaluator').has)).toEqual([null, null])
    expect([itemOf(offersFor(doc, judged), 'evaluator').has, itemOf(offersFor(doc, judged), 'guardrail').has, greyedTriggers(judged)]).toEqual([{ shape: evaluator, by: 'joined' }, null, 0])
  })

  it('offers a guardrail that was taken in front of an agent what starts work, the list of fifteen, each free', () => {
    const { doc, shapes } = drawingOf('agent', 'guardrail')
    join(doc, shapes[1], shapes[0])
    const { wanted, choices } = triggerOf(offersFor(doc, shapes[1]))

    expect([wanted, choices.map((choice) => choice.concept), choices.filter((choice) => choice.has !== null)]).toEqual([true, COMMON_TRIGGERS, []])
  })

  it.each([
    ['model-gateway', ['Model: noSource'], ['LLM gateway: noSource']],
    ['server-gateway', ['MCP server: noSource'], ['Tool gateway: noSource']],
    ['trigger-agent', ['Schedule: noSource', 'Schedule: sourceGoesNowhere'], []],
    ['trigger-guardrail', ['Schedule: noSource', 'Schedule: sourceGoesNowhere'], ['Guardrail: badEndsHere']],
    ['stream-listener', ['Event stream: noSource', 'Event stream: sourceGoesNowhere'], []],
    ['channel-user', ['Slack: noSource'], []],
    ['channel-agent', ['Slack: noSource'], ['Slack: noSource']],
    ['guardrail', ['Agent: noSource'], ['Guardrail: noSource', 'Guardrail: badEndsHere']],
    ['evaluator', ['Agent: noSource'], ['Agent: noSource', 'Evaluator: badEndsHere']],
  ])('leaves no shape without a way in once the item of %s is joined to a lone shape with nothing stored, and Build names what is still to draw', (id, before, after) => {
    const row = items.find((one) => one.id === id)!
    const { doc, shapes } = drawingOf(TRIED[id].host)
    expect(named(doc)).toEqual(before)

    const made = createNode({ concept: row.concept, layerId: doc.layers[0].id, x: 0, z: 400 })
    doc.nodes[made.id] = made
    joinTheWay(doc, row, shapes[0], made)

    expect(named(doc)).toEqual(after)
    expect(readFactory(doc).problems.filter((problem) => problem.code === 'unreached')).toEqual([])
  })

  it('leaves no shape without a way in after a guardrail in front of an agent and a trigger then added at the guardrail: Build names only where denied work goes', () => {
    const { doc, shapes } = drawingOf('agent', 'guardrail', 'schedule')
    const [agent, guardrail, schedule] = shapes
    join(doc, guardrail, agent)
    join(doc, schedule, guardrail)

    expect(named(doc)).toEqual(['Guardrail: badEndsHere'])
  })

  it('leaves the trigger that is added at a guardrail as what starts the work there', () => {
    const { doc, shapes } = drawingOf('guardrail')
    expect(named(doc)).toEqual(['Guardrail: noSource', 'Guardrail: badEndsHere'])
    const schedule = createNode({ concept: 'schedule', layerId: doc.layers[0].id, x: -400, z: 0 })
    doc.nodes[schedule.id] = schedule
    join(doc, schedule, shapes[0])

    expect(named(doc)).toEqual(['Guardrail: badEndsHere'])
  })

  it('says beside the word of each of these rows what the new shape is to the one in hand, and never the row\'s own word again', () => {
    expect(items.map((row) => [row.says, row.adds])).toEqual([
      ['Gateway in front', 'passes calls on to it'],
      ['Tool gateway in front', 'passes calls on to it'],
      ['Agent', 'does the work'],
      ['Guardrail', 'checks the work first'],
      ['Listener', 'picks its events up'],
      ['User', 'who writes there'],
      ['Agent', 'answers there'],
      ['Guardrail', 'checks what comes in'],
      ['Evaluator', 'judges what it made'],
    ])
    for (const row of items) for (const word of row.says.toLowerCase().split(' ')) expect(row.adds?.toLowerCase().split(/[^a-z]+/), row.id).not.toContain(word)
  })

  it('names each kind by the words that begin its sentence on the page of a pack', () => {
    expect([...new Set(rows.map((row) => row.host.called))]).toEqual(['A model', 'An MCP server', 'A trigger', 'An Event stream', 'A Guardrail', 'A channel', 'An agent'])
  })
})

describe('the words of the rows of the pack Open Factory Spec', () => {
  const rows = GOES_WITH.filter((row) => row.host.concepts.some((concept) => concept.startsWith('open-factory-')))

  it('say beside each row what the new shape is to the one in hand, and never the row\'s own word again', () => {
    expect(rows.map((row) => [row.says, row.adds])).toEqual([
      ['Runner', 'its sandbox'],
      ['Automation', 'sends it work'],
      ['Skill', 'what it can do'],
      ['Worker', 'does this stage'],
      ['Human gate', 'a person must answer'],
    ])
    for (const row of rows) for (const word of row.says.toLowerCase().split(' ')) expect(row.adds?.toLowerCase().split(/[^a-z]+/)).not.toContain(word)
  })

  it('name an automation as what starts a blueprint\'s Start, a foreman, a worker or a stage, and a trigger as what starts every other shape', () => {
    expect(['open-factory-start', 'open-factory-foreman', 'open-factory-worker', 'open-factory-stage'].map(startedBy)).toEqual(['an automation', 'an automation', 'an automation', 'an automation'])
    expect(['open-factory-gate', 'open-factory-runner', 'agent', undefined].map(startedBy)).toEqual(['a trigger', 'a trigger', 'a trigger', 'a trigger'])
  })
})

describe('what a shape has already', () => {
  it('names the item that is joined, and what counts beside the row\'s own concept', () => {
    const { doc, shapes } = drawingOf('agent', 'short-term-memory', 'llm-gateway', 'tool-gateway')
    const [agent, memory, gateway, tools] = shapes
    join(doc, agent, memory)
    join(doc, agent, gateway)
    join(doc, tools, agent)
    const offers = offersFor(doc, agent)

    expect(itemOf(offers, 'memory').has).toEqual({ shape: memory, by: 'joined' })
    expect(itemOf(offers, 'model').has).toEqual({ shape: gateway, by: 'joined' })
    expect(itemOf(offers, 'tools').has).toEqual({ shape: tools, by: 'joined' })
    expect(itemOf(offers, 'knowledge').has).toBeNull()
  })

  it('counts a sandbox or an agent runtime the shape stands in', () => {
    const { doc, shapes } = drawingOf('agent', 'agent-runtime')
    shapes[1].position = { ...shapes[0].position }

    expect(itemOf(offersFor(doc, shapes[0]), 'sandbox').has).toEqual({ shape: shapes[1], by: 'zone' })
  })
})

describe('what starts an agent', () => {
  it('is one list of fifteen that begins with the five of Build\'s fix, in its order', () => {
    expect(COMMON_TRIGGERS).toHaveLength(15)
    expect(new Set(COMMON_TRIGGERS).size).toBe(15)
    expect(COMMON_TRIGGERS.slice(0, TRIGGER_CHOICES.length)).toEqual(TRIGGER_CHOICES)
  })

  it('holds sources of work alone', () => {
    const { doc, shapes } = drawingOf(...COMMON_TRIGGERS)
    expect(shapes.map((shape) => resolveNodeFactory(doc, shape).role)).toEqual(COMMON_TRIGGERS.map(() => 'source'))
  })

  it('says each by its concept\'s label', () => {
    const { doc, shapes } = drawingOf('agent')
    expect(triggerOf(offersFor(doc, shapes[0])).choices.map((choice) => choice.says)).toEqual([
      'Chat message',
      'New ticket',
      'Schedule',
      'Webhook',
      'Alarm',
      'PR event',
      'Code push',
      'Failed build',
      'Monitor',
      'Event',
      'Incoming email',
      'File change',
      'API call',
      'Manual run',
      'Agent handoff',
    ])
  })

  it('is wanted only while nothing hands work into the shape; what the shape calls does not count', () => {
    const { doc, shapes } = drawingOf('agent', 'long-term-memory', 'schedule')
    const [agent, memory, schedule] = shapes
    join(doc, agent, memory)
    expect(triggerOf(offersFor(doc, agent)).wanted).toBe(true)

    join(doc, schedule, agent)
    expect(triggerOf(offersFor(doc, agent)).wanted).toBe(false)
  })

  it('greys the trigger that leads into the shape already, and no other', () => {
    const { doc, shapes } = drawingOf('agent', 'schedule')
    join(doc, shapes[1], shapes[0])
    const greyed = triggerOf(offersFor(doc, shapes[0])).choices.filter((choice) => choice.has)

    expect(greyed).toEqual([{ concept: 'schedule', says: 'Schedule', has: { shape: shapes[1], by: 'same' } }])
  })

  it('greys every trigger where a shape that nothing starts hands work into the shape: it would be left with no way in', () => {
    const { doc, shapes } = drawingOf('agent', 'guardrail')
    join(doc, shapes[1], shapes[0])
    const { choices } = triggerOf(offersFor(doc, shapes[0]))

    expect(choices.every((choice) => choice.has?.by === 'noWayIn' && choice.has.shape === shapes[1])).toBe(true)
  })

  it('greys none where what hands work in is reached itself', () => {
    const { doc, shapes } = drawingOf('agent', 'guardrail', 'webhook')
    join(doc, shapes[2], shapes[1])
    join(doc, shapes[1], shapes[0])

    expect(triggerOf(offersFor(doc, shapes[0])).choices.every((choice) => choice.has === null)).toBe(true)
  })
})
