import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { checkScenario, MEASURES, readFactory, readRun, simulate } from '../../factory/engine'
import type { FactoryGraph, RunReader, SimulateOptions } from '../../factory/engine'
import { describeChange, scorecard, shapeToChange, verdict, verdictText, whatChanged } from '../../factory/simulate'
import { formatMeasure, formatMoney, runHeadline } from '../../factory/words'
import { factoryOf, hasLoad, isTour, loadWords } from '../../model/factory'
import type { ArchDocument, FactoryRun, ID, RunSpan, Scenario, ScenarioChange, ScenarioCheck, ScenarioStep, WhatIf } from '../../model/types'
import { loadSample } from '../index'

/**
 * The scenarios of "Agent platform 2027", held to the specification (docs/design/ai-factory-spec.md, 7.4, A).
 *
 * First the tables, which are 7.4's own: the six names in the specification's order and under their ids,
 * before any other; each scenario's "about", lead, start and clock; every step's hop, title and caption, word
 * for word; its own changes and its what-ifs, each with what it sets; its expectations as the specification
 * says them, number and all. A hop is read back from the drawing in the specification's own notation
 * ("Month-end -> Fetch ledgers", "=>" for a call, "[approved]" for the outcome a hand-off is taken for), so a
 * step that names another connector than its table does fails here by the names written on the shapes,
 * whatever their keys are. Whoever tunes an expectation's number (7.4's fifth rule) changes it in the table
 * too, and tells the lead, whose sentence in 7.4 it is.
 *
 * Then what must hold of each when it is played: through the lead alone (`part: 'lead'`, what Build and Story
 * play), through the load (what Simulate plays) and through a what-if (`whatIf`). Sentences, orders and
 * relations (14.2, item 3): "all forty done", "fewer than", "not met as drawn, met with the what-if"; where a
 * relation could be one roll of the dice it is asked on several seeds. These hold whatever the engine's
 * numbers are.
 *
 * The three scenarios of the reference's first drawing that stay (a crash, a budget, a kill switch) are held to
 * what their own sentences say.
 *
 * Last, the figures (14.2, item 4, the second pass): what each run comes to as it ships, pinned in the
 * sentences the strip and Simulate's card say it in, at the end of this file under "the figures".
 */

const MINUTE = 60
const HOUR = 3600
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const

const doc = loadSample('agent-platform-2027', CLASSIC_THEME) as ArchDocument
const graph: FactoryGraph = readFactory(doc)
const own: readonly Scenario[] = factoryOf(doc).scenarios

function scenario(id: ID): Scenario {
  const found = own.find((one) => one.id === id)
  if (!found) throw new Error(`The reference has no scenario "${id}"`)
  return found
}

const played = new Map<string, { run: FactoryRun; reader: RunReader }>()
/** A scenario of the reference, worked out once for each way of asking. Nothing asked: its load, as it ships. */
function play(id: ID, opts: SimulateOptions = {}): { run: FactoryRun; reader: RunReader } {
  const key = `${id}|${JSON.stringify(opts)}`
  let known = played.get(key)
  if (!known) {
    const run = simulate(graph, scenario(id), opts)
    known = { run, reader: readRun(run, graph) }
    played.set(key, known)
  }
  return known
}

/* ------------------------------------------------- reading the drawing back */

/** What is written on a shape, on one line. */
const written = (id: ID): string => (graph.stations.get(id)?.label ?? `(no shape ${id})`).replace(/\s+/g, ' ').trim()

/** A connector in the notation of 7.4: `->` a hand-off, `=>` a call, `~>` a use, `..` a relation, `[failed]` the outcome it is taken for. */
function hopWords(edge: ID): string {
  const link = graph.links.get(edge)
  if (!link) return `(no connector ${edge})`
  const arrow = link.role === 'call' ? '=>' : link.role === 'uses' ? '~>' : link.role === 'link' ? '..' : '->'
  return `${written(link.from)} ${arrow} ${written(link.to)}${link.on ? ` [${link.on}]` : ''}`
}

/** A step as a row of its table: its hop, or "(points at Shape)"; its title, null for a fold; and its caption, empty for a fold. */
function row(step: ScenarioStep): [hop: string, title: string | null, caption: string] {
  const hop = step.hops.length > 0 ? step.hops.map((one) => hopWords(one.edge)).join(', ') : `(points at ${step.at ? written(step.at.node) : 'nothing'})`
  return [hop, step.title ?? null, step.say]
}

/** A change as a row of its table: what it changes (a shape by what is written on it, a connector as a hop of 7.4) and what it sets. */
function sets(change: ScenarioChange): [on: string, set: ScenarioChange['set']] {
  const on = 'node' in change.target ? written(change.target.node) : 'edge' in change.target ? hopWords(change.target.edge) : `(every ${change.target.concept})`
  return [on, change.set]
}

/** An expectation as 7.4 says it, in the product's own words for a number: "Cost at Cloud computers: under $1". */
const expected = (check: ScenarioCheck): string => `${MEASURES[check.measure].name}${check.at ? ` at ${written(check.at.node)}` : ''}: ${check.is} ${formatMeasure(check.measure, check.value)}`

/* ------------------------------------------------------- reading a run back */

const at = (run: FactoryRun, shape: string) => run.stations[`n_${shape}`]
const arrivedAt = (run: FactoryRun, shape: string): number => at(run, shape)?.arrived ?? 0
const spansAt = (run: FactoryRun, shape: string, kind: RunSpan['kind']): RunSpan[] => run.spans.filter((span) => span.at === `n_${shape}` && span.kind === kind)
/** The moves along a connector, in the order they were made: out, and back when it is a call. */
const moves = (run: FactoryRun, link: string): RunSpan[] => run.spans.filter((span) => span.kind === 'move' && span.at === `e_${link}`)
/** The most of these spans that are under way at one moment. */
function mostAtOnce(spans: readonly RunSpan[]): number {
  const edges = spans.flatMap((span) => [[span.start, 1] as const, [span.end, -1] as const]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let now = 0
  let most = 0
  for (const [, step] of edges) {
    now += step
    most = Math.max(most, now)
  }
  return most
}
/**
 * What the card says of a what-if that moves no number (10.5, the first row of its second table): the sentence,
 * and after it the reason that row gives where the changed shape is not served through a waiting place. The
 * sentence is held here to the letter. The reason is Simulate's to read off the record: it is how long a close
 * has a Cloud computer (some minutes of its 2.2 days), and Simulate does not yet count a unit in use as time at
 * the shape that lends it, so today the sentence stands alone. Both are 10.5's, and nothing else is.
 */
const NOTHING_CHANGES = /^Nothing changes that can be measured\.( A piece of work spends \d[\d.]* (s|min|h) of its 2\.2 days at the shape this what-if changes\.)?$/
/** The stops of a told run, as the ids of the steps told in each. */
const stops = (reader: RunReader): string[][] => reader.beats().map((beat) => [...beat.steps])
/** The lead of a run: the one piece of work its reader marks. */
function leadOf(reader: RunReader) {
  const leads = reader.cases().filter((one) => one.lead)
  expect(leads, 'a run has one lead').toHaveLength(1)
  return leads[0]
}

/* -------------------------------------------------------------- the tables */

interface Table {
  id: string
  name: string
  about: string
  /** The lead's name and the shape it starts at; null for the tour, which has none. */
  lead: { name: string; at: string } | null
  /** How many the scenario lists at that shape. */
  count: number
  load: Scenario['load']
  /** The weekday and the hour it starts on, and how long it lasts (0: until the work is done). */
  clock: { day: (typeof WEEKDAYS)[number]; hour: number; lasts: number }
  /** The scenario's own changes: the sentence each is said in, what it changes and what it sets. */
  changes: ReadonlyArray<readonly [say: string, on: string, set: object]>
  /** Every step: its hop, or the shape it points at; its title; its caption. A fold has no title and no caption. */
  steps: ReadonlyArray<readonly [hop: string, title: string | null, caption: string]>
  /** The what-ifs: each name, what it changes and what it sets. Each is one change. */
  whatIfs: ReadonlyArray<readonly [name: string, on: string, set: object]>
  /** The expectations, as 7.4 says them. */
  expects: readonly string[]
}

/** "Is skipped" (10.6, rule 9), to the letter, for a shape whose first outcome is "approved". */
const SKIPPED = { by: 'code', workers: 0, takes: 0, varies: 0, hours: 'always', outcomes: { approved: 1 }, cost: 0, costPerHour: 0, tokens: 0, fails: 0, catches: 0 }

/** 7.4, A, "Its six scenarios", in its order. */
const SIX: readonly Table[] = [
  {
    id: 's_month_end',
    name: 'Month-end close',
    about: 'On the first of the month a durable workflow closes the books for each client: steps in code, steps by agents, a wait for the client, and one person at the gate.',
    lead: { name: 'Acme, March close', at: 'Month-end' },
    count: 40,
    load: 'one',
    clock: { day: 'Monday', hour: 9, lasts: 0 },
    changes: [],
    steps: [
      ['Month-end -> Fetch ledgers', 'Month-end', 'It is the first of the month. The workflow starts one run for this client.'],
      ['Fetch ledgers => Ledger system', 'The ledgers', 'A step in code fetches the ledgers. No model, no tokens, the same result every time.'],
      ['Fetch ledgers -> Wait for documents', 'Waits for the client', 'The run parks until the client uploads documents. It costs nothing while it waits.'],
      ['Wait for documents -> Classify documents', 'The documents are in', 'A day later the documents are in. An agent step reads and classifies them, on a cloud computer.'],
      ['Classify documents => Access policy', 'Reads the folder', "It reads the client's folder on the shared filesystem. The access policy decides what it may open."],
      ['Classify documents -> Reconcile', 'Reconciles', 'Code reconciles the books.'],
      ['Reconcile -> Explain exceptions', 'Explains', 'An agent explains the four lines that do not add up.'],
      ['Explain exceptions -> Reviewer approves', 'A gate', 'The workflow stops at a gate.'],
      ['Reviewer approves => Inbox', 'In the inbox', "The request lands in the reviewer's inbox, with the workings attached. The run holds nothing while it waits."],
      ['Inbox -> Reviewer', 'A person decides', "The reviewer opens the firm's own review app, corrects two lines and approves."],
      ['Reviewer approves -> File and notify [approved]', 'Filed', 'Approved. Code files the return and tells the client.'],
      ['File and notify => Filing system', 'On record', 'And it is on record. One person touched it, once.'],
    ],
    whatIfs: [
      ['A second reviewer', 'Reviewer', { workers: 2 }],
      ['Clients upload within the hour', 'Wait for documents', { takes: HOUR }],
      ['Half the computers', 'Cloud computers', { workers: 5 }],
      // The person is skipped, not the gate.
      ['No human review', 'Reviewer', SKIPPED],
    ],
    expects: ['Lead time of the slow ones: under 5 days', 'Cost for each one done: under $2', 'Escaped: under 6'],
  },
  {
    id: 's_parts',
    name: 'The platform, part by part',
    about: 'The eight parts of the Agent platform 2027, one at a time.',
    lead: null,
    count: 0,
    load: 'one',
    clock: { day: 'Monday', hour: 9, lasts: 0 },
    changes: [],
    steps: [
      ['(points at Lead agent)', 'Agents as actors', 'Each agent runs in a runtime of its own, with its own session, so different agent loops run safely side by side. A swarm is many copies of one agent.'],
      ['(points at Cloud computers)', 'Environments and computers', "N agents work on M computers: clones of a checkpoint in the cloud, or a person's own machine."],
      ['(points at Access policy)', 'A filesystem with rules', 'One file tree for every agent and every computer. The access rules belong to the files, not to the machine.'],
      ['(points at Conversation)', 'Session and conversation', 'People see a conversation. The session behind it is for inspecting, the way one reads code.'],
      ['(points at Inbox)', 'The inbox', "People work from a focused inbox of approvals and questions, in the firm's own review app."],
      ['(points at Listener)', 'Listeners and monitors', "Streams of events from outside become signals, by a rule in code or by a model. Batches and monitors are the tenant's to define."],
      ['(points at Month-end close)', 'Workflows', 'Durable workflows written as code: steps in code, steps by agents, a wait of days, a gate.'],
      ['(points at Traces)', 'What it stands on', "Models and tools behind gateways, the record down one side, and the business's own systems, which become databases for this layer."],
    ],
    whatIfs: [],
    expects: [],
  },
  {
    id: 's_seen',
    name: 'What people see, what the agents did',
    about: 'One question in a conversation. Behind it, a session of many steps. The person sees two posts.',
    lead: { name: 'Where are we on the Acme close?', at: 'Partner' },
    count: 1,
    load: 'one',
    clock: { day: 'Monday', hour: 10, lasts: 0 },
    changes: [],
    steps: [
      ['Partner -> Conversation', 'Someone asks', 'A partner asks in the conversation, as they would ask a colleague.'],
      ['Conversation -> Lead agent', 'The turn reaches the agent', 'The turn reaches the lead agent. Who asked travels with it.'],
      ['Lead agent => Post to conversation', 'Working on it', 'It posts that it has started. That is the first thing anyone sees.'],
      ['Post to conversation => Conversation', null, ''],
      ['Lead agent => LLM gateway', 'Behind the conversation', 'Then it works: model calls through the gateway,'],
      ['Lead agent => Tool gateway', 'Tools', 'and tool calls. None of this is shown to the person.'],
      ['Lead agent => Session', 'The session', 'All of it is in the session, for whoever needs to inspect it.'],
      ['(points at Agent console)', 'For operators', 'An operator opens the session only to find out why an answer looks wrong.'],
      ['(points at Conversation)', 'Two posts', 'The partner saw two messages, for everything behind them.'],
    ],
    whatIfs: [],
    expects: [],
  },
  {
    id: 's_approval',
    name: 'An approval that waits over a weekend',
    about: 'Friday at six a request needs a sign-off. Nobody answers until Monday. What does the agent hold meanwhile?',
    lead: { name: 'Refund for Acme', at: 'Partner' },
    count: 1,
    load: 'one',
    clock: { day: 'Friday', hour: 18, lasts: 0 },
    // Connector 33 is taken in every visit.
    changes: [['This request needs a sign-off', 'Lead agent => Ask a person', { share: 1 }]],
    steps: [
      ['Partner -> Conversation', 'Friday, 18:00', 'Friday at six in the evening a partner writes a request in the conversation.'],
      ['Conversation -> Lead agent', 'The lead agent takes it', 'The lead agent takes it, and takes a cloud computer to work on.'],
      ['Lead agent => LLM gateway', 'Works out what to do', 'It asks a model, through the gateway.'],
      ['Lead agent => Ask a person', 'Needs a sign-off', 'What it wants to do needs a sign-off, so it asks a person, with a tool call.'],
      ['Ask a person => Inbox', 'Into the inbox', 'The request waits in the inbox. Nobody is at work until Monday. What does the agent hold meanwhile?'],
      ['Inbox -> Reviewer', 'Monday, 09:00', 'On Monday at nine the reviewer picks it up and approves.'],
      ['Lead agent => Post to conversation', 'Says so', 'The agent carries on and says what it did. The partner sees a post, not the session behind it.'],
      ['Lead agent -> Task board', 'Hands out the work', 'It puts the task on the board,'],
      ['Task board -> Swarm', 'The swarm', 'and an agent of the swarm claims it.'],
    ],
    whatIfs: [['Free its place while it waits', 'Lead agent => Ask a person', { parks: true }]],
    expects: ['Cost at Cloud computers: under $1'],
  },
  {
    id: 's_mail',
    name: 'Every email, then in batches',
    about: 'A day of mail. A rule drops most of it; each mail that is kept starts an agent run and one approval. Then the same day in batches.',
    lead: { name: 'A question about an invoice', at: 'Mail stream' },
    count: 1,
    load: 'stream',
    clock: { day: 'Monday', hour: 9, lasts: 8 * HOUR },
    // So that only the mail arrives: Partner, Month-end and Monitor send only when asked.
    changes: [
      ['Nobody writes in the conversation today', 'Partner', { every: 0 }],
      ['No month-end falls on this day', 'Month-end', { every: 0 }],
      ['No monitor is set for today', 'Monitor', { every: 0 }],
    ],
    steps: [
      ['Mail stream -> Listener', 'A mail arrives', 'A mail arrives in the watched mailbox. So far it is only an event: nothing has decided whether it matters.'],
      ['Listener -> Filter', 'Worth acting on?', 'The listener makes it a signal and a rule in code looks at it. Seven in ten stop here, and that is counted.'],
      ['Filter -> Batch [kept]', 'Kept', 'This one is kept.'],
      ['Batch -> Mail agent', 'One run for one mail', 'The batch is off, so the mail goes on by itself: one agent run for this one mail.'],
      ['Mail agent => Access policy', 'Reads up', "The agent reads the client's folder, as far as the access policy lets it."],
      ['Mail agent => LLM gateway', 'Drafts', 'It drafts a reply.'],
      ['Mail agent => Ask a person', 'Asks first', 'It may not send by itself. It asks for approval and waits, holding nothing.'],
      ['Ask a person => Inbox', null, ''],
      ['Inbox -> Reviewer', 'A person decides', 'The request waits in the inbox until the reviewer opens it.'],
      ['Mail agent => Tool gateway', 'Sends once', 'Approved. The agent sends the reply, once.'],
      ['Mail agent => Post to conversation', 'Says so', 'One line in the conversation says it is done. Nobody had to read the session.'],
    ],
    whatIfs: [
      ['In batches of twenty', 'Batch', { gathers: 20, patience: HOUR }],
      ['The filter keeps half', 'Filter', { outcomes: { kept: 0.5, dropped: 0.5 } }],
      // Every 90 seconds: ten times the mail of the drawing, which sends every 15 minutes.
      ['Ten times the mail', 'Mail stream', { every: 90 }],
    ],
    // The second number is tuned to the engine (7.4's fifth rule): 7.4 printed "under $0.50". Why sixty cents is
    // said beside the number in the scenario, and held below on forty seeds.
    expects: ['Times a person was needed: under 20', 'Cost for each one done: under $0.60'],
  },
  {
    id: 's_swarm',
    name: 'A thousand agents on a hundred computers',
    about: 'The swarm of the reference: a thousand tasks, a thousand agents, a hundred machines to share.',
    lead: { name: 'Migrate service 1 of 1,000', at: 'Task board' },
    count: 1000,
    load: 'one',
    clock: { day: 'Monday', hour: 9, lasts: 0 },
    changes: [
      ['A thousand agents', 'Swarm', { workers: 1000 }],
      ['A hundred computers', 'Cloud computers', { workers: 100 }],
      ['Two thousand dollars to spend', 'Budget', { budget: 2000 }],
    ],
    steps: [
      ['(points at Task board)', 'A thousand tasks', 'A thousand tasks are on the board at once.'],
      ['Task board -> Swarm', 'Claimed', 'An agent of the swarm claims one. There are a thousand agents and a hundred computers.'],
      ['Swarm => Checkpoint', 'A clone', 'It works on a clone of the checkpoint, as soon as a computer is free.'],
    ],
    whatIfs: [
      ['A computer for each agent', 'Cloud computers', { workers: 1000 }],
      ['Sixteen agents', 'Swarm', { workers: 16 }],
    ],
    expects: ['Lead time of the slow ones: under 4 h'],
  },
]

/** The scenarios of the first drawing that stay, after the six, under the ids they had. */
const STAY = [
  ['s_crash', 'A durable workflow survives a crash'],
  ['s_budget', 'A budget runs out'],
  ['s_stop', 'A kill switch stops the swarm'],
] as const

describe('the scenarios of agent-platform-2027', () => {
  it('are the six of the specification, in its order and under these ids, and after them the three that stay', () => {
    expect(own.slice(0, SIX.length).map((one) => [one.id, one.name])).toEqual(SIX.map((table) => [table.id, table.name]))
    expect(own.slice(SIX.length).map((one) => [one.id, one.name])).toEqual(STAY.map(([id, name]) => [id, name]))
  })

  it('has "Month-end close" in hand when the reference opens: the first scenario, told step by step', () => {
    expect(own[0].name).toBe('Month-end close')
    expect(own[0].steps).toHaveLength(12)
  })

  it.each(SIX.map((table) => [table.name, table] as const))('"%s" is as its table has it: about, lead, start, every hop, title and caption, its changes, what-ifs and expectations', (_name, table) => {
    const one = scenario(table.id)
    expect(one.about).toBe(table.about)
    // The lead and where it starts. One start, so that the name is the first one's (3.1).
    expect(one.starts).toHaveLength(table.lead ? 1 : 0)
    if (table.lead) {
      expect(one.starts[0].label).toBe(table.lead.name)
      expect(written(one.starts[0].at.node)).toBe(table.lead.at)
      expect(one.starts[0].count ?? 1).toBe(table.count)
      expect(one.starts[0].when).toBe(0)
    }
    expect(one.load).toBe(table.load)
    expect({ day: WEEKDAYS[one.clock.day], hour: one.clock.hour, lasts: one.clock.lasts }).toEqual(table.clock)
    // Its own changes hold for the whole run, and each says why.
    expect(one.changes.map((change) => [change.say, ...sets(change)])).toEqual(table.changes)
    for (const change of one.changes) expect([change.from, change.until], change.say).toEqual([undefined, undefined])
    // The steps: every hop, every title and every caption, in order.
    expect(one.steps.map(row)).toEqual(table.steps)
    for (const step of one.steps) {
      // A fold has a hop, no title and no caption of its own (4.6). Every other step says something.
      if (step.title === undefined) expect([step.say, step.hops.length > 0], step.id).toEqual(['', true])
      else expect(step.say.trim().length, step.id).toBeGreaterThan(10)
      expect(step.say, step.id).toBe(step.say.trim())
      // A step moves along one connector or points at one shape, never both.
      expect([step.hops.length, step.at === undefined ? 0 : 1], step.id).toEqual(step.hops.length > 0 ? [1, 0] : [0, 1])
    }
    // The what-ifs, in 7.4's order: each is one change, which holds for the whole run (10.6).
    for (const whatIf of one.whatIfs ?? []) expect(whatIf.changes.map((change) => [change.from, change.until]), whatIf.name).toEqual([[undefined, undefined]])
    expect((one.whatIfs ?? []).map((whatIf) => [whatIf.name, ...sets(whatIf.changes[0])])).toEqual(table.whatIfs)
    expect(one.expects.map(expected)).toEqual(table.expects)
  })

  it('has no step that cannot happen, in any of the nine', () => {
    for (const one of own) expect(checkScenario(graph, one).map((problem) => `${one.id}: ${problem.say}`)).toEqual([])
  })

  it('names every what-if once, by a key of its own', () => {
    const ids = own.flatMap((one) => (one.whatIfs ?? []).map((whatIf) => whatIf.id))
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^w_[a-z_]+$/)
  })
})

/* ------------------------------------------------------- 1. Month-end close */

describe('Month-end close', () => {
  const ID = 's_month_end'

  it('the lead is "Acme, March close": one piece of work, told in twelve stops, done after one visit to a person', () => {
    const { run, reader } = play(ID, { part: 'lead' })
    expect(reader.cases()).toHaveLength(1)
    expect(leadOf(reader)).toMatchObject({ name: 'Acme, March close', fate: 'done', at: 'n_file', touches: 1 })
    expect(run.stopped).toBe('finished')
    // Twelve steps and no fold: twelve stops, each its own step, in the order of the table.
    expect(stops(reader)).toEqual(scenario(ID).steps.map((step) => [step.id]))
    // The one person is the reviewer, once, who approves ("One person touched it, once.").
    expect(at(run, 'reviewer')).toMatchObject({ arrived: 1, outcomes: { approved: 1 } })
  })

  it('the request goes up to the Inbox at the ninth stop and its answer comes back at the tenth', () => {
    const { run } = play(ID, { part: 'lead' })
    expect(moves(run, 'gate_to_inbox').map((span) => [span.back ? 'back' : 'out', span.step])).toEqual([
      ['out', 's_month_end_9'],
      ['back', 's_month_end_10'],
    ])
  })

  it('told, the close takes and costs what the same close does when no step tells it', () => {
    // The story walks the main way and names no call twice, so nothing in it differs from the work itself: the
    // strip ends on one sentence in Build and in Story, and keeping the path as a story would change no sum (4.6, T3).
    const told = play(ID, { part: 'lead' }).run
    const untold = simulate(graph, { ...scenario(ID), steps: [] }, { part: 'lead' })
    expect(untold.totals).toMatchObject({ started: 1, done: 1 })
    expect(told.ended).toBeCloseTo(untold.ended, 0)
    expect(told.totals.cost).toBeCloseTo(untold.totals.cost, 2)
    // Every call of the two agent steps is in it, the ones no step names too: each asks a model, as often as
    // its connector says.
    for (const link of ['classify_to_llm_gateway', 'explain_to_llm_gateway']) {
      const times = graph.links.get(`e_${link}`)?.times as number
      expect(times, link).toBeGreaterThanOrEqual(1)
      expect(moves(told, link).filter((span) => !span.back), link).toHaveLength(times)
    }
  })

  it('the load is forty at once: all forty done, none failed, and the lead is the first of them', () => {
    const { run, reader } = play(ID)
    expect(hasLoad(scenario(ID))).toBe(true)
    expect(loadWords(doc, scenario(ID))).toBe('40 at once')
    expect(run.stopped).toBe('finished')
    expect(run.totals).toMatchObject({ started: 40, done: 40, failed: 0, dropped: 0, open: 0 })
    expect(verdict(run, graph, reader).say).toMatch(/^All 40 done in /)
    // One start of forty carries the name, and the name is the first one's (3.1).
    const names = reader.cases().map((one) => one.name)
    expect(names[0]).toBe('Acme, March close')
    expect(names.slice(1)).toEqual(Array.from({ length: 39 }, (_, i) => `Task ${i + 2}`))
    expect(leadOf(reader)).toMatchObject({ name: 'Acme, March close', number: 1, fate: 'done', at: 'n_file' })
  })

  it('what waits most is the Inbox, and the shape to change is the Reviewer it waits for', () => {
    const { run, reader } = play(ID)
    expect(run.totals.bottleneck).toBe('n_inbox')
    expect(shapeToChange(run, graph, reader)).toBe('n_reviewer')
    // Not the timer: "Wait for documents" holds each close for a day on purpose, which is a hold and no line.
    expect(at(run, 'wait').held).toBeGreaterThan(0)
    expect(at(run, 'wait').waited).toBeLessThan(at(run, 'inbox').waited / 10)
  })

  it('meets its three expectations as drawn', () => {
    const { run } = play(ID)
    expect(run.checks.map((one) => [expected(one.check), one.passed])).toEqual([
      ['Lead time of the slow ones: under 5 days', true],
      ['Cost for each one done: under $2', true],
      ['Escaped: under 6', true],
    ])
  })

  it('is "All 40 done" whatever the luck, and meets its expectations on most of it: on twenty seeds', () => {
    // All forty are done and the cost stays under its number on every seed. How much flawed work escapes and how
    // long the slow ones take is the luck of the reviews: the slow ones are over five days when the reviews run
    // over the weekend (one reviewer, office hours, twenty minutes for each).
    let met = 0
    for (let seed = 1; seed <= 20; seed++) {
      const run = simulate(graph, scenario(ID), { seed })
      expect(run.totals, `seed ${seed}`).toMatchObject({ started: 40, done: 40, failed: 0, open: 0 })
      expect(verdict(run, graph, readRun(run, graph)).say, `seed ${seed}`).toMatch(/^All 40 done in /)
      const [slow, cost, escaped] = run.checks
      expect(cost.passed, `seed ${seed}`).toBe(true)
      if (slow.passed && escaped.passed) met++
    }
    expect(met).toBeGreaterThanOrEqual(17)
  })

  it('"A second reviewer" shortens the wait in the Inbox, and all forty are still done', () => {
    const drawn = play(ID).run
    const two = play(ID, { whatIf: 'w_second_reviewer' }).run
    expect(two.whatIf).toEqual({ id: 'w_second_reviewer', name: 'A second reviewer' })
    expect(at(two, 'inbox').waited).toBeLessThan(at(drawn, 'inbox').waited)
    expect(at(two, 'inbox').longestWait).toBeLessThan(at(drawn, 'inbox').longestWait)
    expect(two.totals).toMatchObject({ started: 40, done: 40, failed: 0 })
  })

  it('"A second reviewer" makes the working week more surely: the slow ones are under five days on each of forty seeds', () => {
    // As drawn the last reviews run over the weekend on two of these forty seeds (four of two hundred), and the
    // slow ones then take seven days. That is what the expectation is there to show, not a number to tune: no
    // number short of nine days holds on every luck. With two reviewers the week is made on all forty (and on
    // 199 of two hundred).
    let drawn = 0
    for (let seed = 1; seed <= 40; seed++) {
      const two = simulate(graph, scenario(ID), { seed, whatIf: 'w_second_reviewer' })
      expect(two.totals, `seed ${seed}`).toMatchObject({ started: 40, done: 40, failed: 0, open: 0 })
      expect(two.checks[0].passed, `seed ${seed}: ${formatMeasure('leadTimeSlow', two.checks[0].value as number)}`).toBe(true)
      if (simulate(graph, scenario(ID), { seed }).checks[0].passed) drawn++
    }
    expect(drawn).toBeGreaterThanOrEqual(34)
  })

  it('"Half the computers" changes nothing: two computers are the most ever in use, so the run is the run as drawn', () => {
    // Each of the two agent steps works on one close at a time, so of the ten Cloud computers two are the most
    // that are ever wanted. With five the run is the same run, span for span, whatever the luck: the what-if
    // shows that the computers are not what a close waits for.
    const whatIf = scenario(ID).whatIfs?.find((one) => one.id === 'w_half_the_computers') as WhatIf
    expect(whatIf.changes.map(sets)).toEqual([['Cloud computers', { workers: 5 }]])
    for (let seed = 1; seed <= 10; seed++) {
      const drawn = simulate(graph, scenario(ID), { seed })
      const half = simulate(graph, scenario(ID), { seed, whatIf: whatIf.id })
      expect(spansAt(drawn, 'computers', 'work').length, `seed ${seed}`).toBeGreaterThanOrEqual(80)
      expect(mostAtOnce(spansAt(drawn, 'computers', 'work')), `seed ${seed}`).toBeLessThanOrEqual(2)
      expect([half.ended, half.totals], `seed ${seed}`).toEqual([drawn.ended, drawn.totals])
      expect(JSON.stringify(half.spans) === JSON.stringify(drawn.spans), `seed ${seed}: every span of the run with five computers is the span as drawn`).toBe(true)
    }
    // The card says so, in the first row of 10.5's second table.
    expect(whatChanged(play(ID, { whatIf: whatIf.id }).run, play(ID).run, graph, { scenario: scenario(ID), whatIf })).toMatch(NOTHING_CHANGES)
  })

  it('"No human review" lets more flawed work escape: no person sees the work any more', () => {
    const drawn = play(ID).run
    const none = play(ID, { whatIf: 'w_no_human_review' }).run
    expect(none.whatIf?.name).toBe('No human review')
    expect(none.totals).toMatchObject({ started: 40, done: 40, failed: 0, touches: 0 })
    expect(drawn.totals.touches).toBeGreaterThanOrEqual(40)
    // As drawn the reviewer catches some of it; skipped, nobody does.
    expect(at(drawn, 'reviewer').caught).toBeGreaterThan(0)
    expect(at(none, 'reviewer')?.caught ?? 0).toBe(0)
    expect(none.totals.escaped).toBeGreaterThan(drawn.totals.escaped)
    // What the card then says (10.5, 10.6): the person is skipped, not the gate, and Simulate reads it so.
    const whatIf = scenario(ID).whatIfs?.find((one) => one.id === 'w_no_human_review') as WhatIf
    expect(whatIf.changes.map((change) => describeChange(change, graph))).toEqual(['Reviewer is skipped'])
    expect(whatChanged(none, drawn, graph, { scenario: scenario(ID), whatIf })).toMatch(/^No person sees the work any more: \d+ flawed pieces? of work escaped, was \d+/)
  })

  it('lets more escape without the reviewer whatever the luck: never fewer on ten seeds, and more over them all', () => {
    let drawn = 0
    let none = 0
    for (let seed = 1; seed <= 10; seed++) {
      const asDrawn = simulate(graph, scenario(ID), { seed }).totals.escaped
      const skipped = simulate(graph, scenario(ID), { seed, whatIf: 'w_no_human_review' }).totals.escaped
      expect(skipped, `seed ${seed}`).toBeGreaterThanOrEqual(asDrawn)
      drawn += asDrawn
      none += skipped
    }
    expect(none).toBeGreaterThan(drawn)
  })
})

/* --------------------------------------------- 2. The platform, part by part */

describe('The platform, part by part', () => {
  const ID = 's_parts'

  it('is a tour: eight captions, no hop and nothing listed, so nothing travels', () => {
    const tour = scenario(ID)
    expect(isTour(tour)).toBe(true)
    expect(hasLoad(tour)).toBe(false)
    expect(loadWords(doc, tour)).toBe('a tour')
    expect(tour.steps).toHaveLength(8)
    expect(own.filter(isTour).map((one) => one.id)).toEqual([ID])
    // Its run of the lead is empty (2.5): there is no lead to follow.
    const { run, reader } = play(ID, { part: 'lead' })
    expect(run.items).toEqual([])
    expect(run.spans).toEqual([])
    expect(run.totals.started).toBe(0)
    expect(reader.cases()).toEqual([])
  })

  it('brings each of the 51 shapes onto the stage once, in eight parts, and points at a shape of the part', () => {
    const tour = scenario(ID)
    const shown = tour.steps.flatMap((step) => (step.shows ?? []).map((ref) => ref.node))
    expect(shown).toHaveLength(51)
    expect(new Set(shown).size).toBe(51)
    expect([...shown].sort()).toEqual(Object.keys(doc.nodes).sort())
    for (const step of tour.steps) {
      expect((step.shows ?? []).length, step.id).toBeGreaterThan(0)
      expect((step.shows ?? []).map((ref) => ref.node), `${step.id} points at a shape it brings in`).toContain(step.at?.node)
    }
    // No other scenario of the reference builds the stage up: theirs is whole throughout.
    for (const one of own.filter((other) => other.id !== ID)) expect(one.steps.some((step) => step.shows !== undefined), one.id).toBe(false)
  })

  it('brings in the parts 7.4 lists, by what is written on them', () => {
    const parts = scenario(ID).steps.map((step) => (step.shows ?? []).map((ref) => written(ref.node)))
    expect(parts).toEqual([
      ['Lead agent runtime', 'Lead agent', 'Session', 'Mail agent runtime', 'Mail agent', 'Task board', 'Swarm'],
      ['Warm pool', 'Checkpoint', 'Cloud computers', 'Local computer'],
      ['Shared filesystem', 'Access policy', 'Secrets', "Acme's files", 'Client files'],
      ['Partner', 'Conversation', 'Post to conversation', 'Agent console'],
      ['Inbox', 'Reviewer', 'Ask a person', 'Apps', 'Review app', 'Client app'],
      ['Month-end', 'Mail stream', 'Listener', 'Filter', 'Batch', 'Monitor'],
      ['Month-end close', 'Fetch ledgers', 'Wait for documents', 'Classify documents', 'Reconcile', 'Explain exceptions', 'Reviewer approves', 'File and notify'],
      ['LLM gateway', 'AWS Bedrock', 'Tool gateway', 'Tools', 'Traces', 'Audit log', 'Budget', 'Kill switch', "Acme's systems", 'Ledger system', 'Filing system'],
    ])
  })
})

/* ------------------------------------ 3. What people see, what the agents did */

describe('What people see, what the agents did', () => {
  const ID = 's_seen'

  it('sends one piece of work and nothing else: the lead, "Where are we on the Acme close?"', () => {
    const { run, reader } = play(ID, { part: 'lead' })
    expect(hasLoad(scenario(ID))).toBe(false)
    expect(loadWords(doc, scenario(ID))).toBe('one piece of work')
    expect(reader.cases()).toHaveLength(1)
    expect(leadOf(reader)).toMatchObject({ name: 'Where are we on the Acme close?', source: 'n_partner', fate: 'done' })
    expect(run.stopped).toBe('finished')
    // The load is the lead and nothing more: Simulate has the same one piece of work on the stage.
    expect(play(ID).run.totals).toMatchObject({ started: 1, done: 1 })
  })

  it('is told in eight stops: nine steps, the fourth folded into the third', () => {
    const steps = scenario(ID).steps.map((step) => step.id)
    expect(stops(play(ID, { part: 'lead' }).reader)).toEqual([[steps[0]], [steps[1]], [steps[2], steps[3]], [steps[4]], [steps[5]], [steps[6]], [steps[7]], [steps[8]]])
  })

  it('asks nobody: the lead agent asks a person in one visit in five, and this is not one of them', () => {
    const { run } = play(ID, { part: 'lead' })
    expect(arrivedAt(run, 'ask')).toBe(0)
    expect(arrivedAt(run, 'inbox')).toBe(0)
    expect(arrivedAt(run, 'reviewer')).toBe(0)
  })

  it('the first thing anyone sees is a post, and everything behind it is in the session', () => {
    const { run } = play(ID, { part: 'lead' })
    const out = (link: string) => moves(run, link).filter((span) => !span.back)
    // The post goes out before the first model call, and reaches the conversation in the same stop.
    expect(out('lead_to_post')[0].start).toBeLessThanOrEqual(out('lead_to_llm_gateway')[0].start)
    expect(out('post_to_conversation')[0].step).toBe('s_seen_4')
    expect(out('lead_to_tool_gateway').length).toBeGreaterThan(0)
    expect(out('lead_to_session').length).toBeGreaterThan(0)
    expect(arrivedAt(run, 'session')).toBeGreaterThan(0)
  })

  it('the partner sees two posts, as its last caption says, for everything behind them', () => {
    const { run } = play(ID, { part: 'lead' })
    const out = (link: string) => moves(run, link).filter((span) => !span.back)
    // Connector 31, Lead agent => Post to conversation, is made twice in a visit, and each post reaches the
    // conversation: a told visit makes every call its connectors ask for, as often as they say (T3, 4.6).
    expect(out('lead_to_post')).toHaveLength(2)
    expect(out('post_to_conversation')).toHaveLength(2)
    // The first is told in its own stop, before any work is seen; the second goes out once the model and the
    // tools have been called, and rides in the stop that is on the stage then.
    const [first, second] = out('lead_to_post')
    expect(first.step).toBe('s_seen_3')
    expect(second.step).not.toBe('s_seen_3')
    expect(second.start).toBeGreaterThan(out('lead_to_llm_gateway')[0].start)
    expect(second.start).toBeGreaterThan(out('lead_to_tool_gateway')[0].start)
    // "Many steps": the calls behind the conversation outnumber the posts.
    const behind = out('lead_to_llm_gateway').length + out('lead_to_tool_gateway').length + out('lead_to_session').length
    expect(behind).toBeGreaterThan(out('lead_to_post').length)
  })

  it('makes every call of the lead agent as often as its connector says, as the same question does when no step tells it', () => {
    // So the story costs at the lead agent what the question costs in every other view (T3). Untold, the same
    // question goes on to the task board and the swarm; told, it ends where the story ends.
    const told = play(ID, { part: 'lead' }).run
    const untold = simulate(graph, { ...scenario(ID), steps: [] }, { part: 'lead' })
    const calls = (run: FactoryRun, link: string) => moves(run, link).filter((span) => !span.back).length
    for (const link of ['lead_to_post', 'lead_to_llm_gateway', 'lead_to_tool_gateway', 'lead_to_session']) {
      expect(calls(told, link), link).toBe(graph.links.get(`e_${link}`)?.times)
      expect(calls(told, link), link).toBe(calls(untold, link))
    }
    for (const shape of ['lead', 'post']) expect(at(told, shape).cost, shape).toBeCloseTo(at(untold, shape).cost, 5)
    expect(arrivedAt(told, 'task_board')).toBe(0)
    expect(arrivedAt(untold, 'task_board')).toBe(1)
  })

  it('given a stream for a working day, as keeping work arriving does, its lead is the piece of work it was', () => {
    // 16, check 19: Story goes on telling the same nine steps with the same sums, whatever Simulate was given.
    const streamed: Scenario = { ...scenario(ID), load: 'stream', clock: { ...scenario(ID).clock, lasts: 8 * HOUR } }
    expect(hasLoad(streamed)).toBe(true)
    const before = play(ID, { part: 'lead' }).run
    const after = simulate(graph, streamed, { part: 'lead' })
    expect(after.spans).toEqual(before.spans)
    expect(after.totals).toEqual(before.totals)
    // And the day has the lead in it, the same question, among what the platform's sources send.
    const day = simulate(graph, streamed)
    const reader = readRun(day, graph)
    const cases = reader.cases()
    expect(cases.length).toBeGreaterThan(1)
    expect(cases.filter((one) => one.lead)).toMatchObject([{ name: 'Where are we on the Acme close?', source: 'n_partner', fate: 'done' }])
    // What that day comes to, as the engine gives it (pinned in the second pass of 14.2): the strip and the
    // verdict Simulate shows after the button, and the sentence Story goes on saying.
    expect([runHeadline(day, graph), verdictText(verdict(day, graph, reader))]).toEqual(['18 of 49 done, 33 min typical, $1.17 each', 'Keeps up.'])
    expect(runHeadline(after, graph)).toBe('Done in 11 min, $1.10')
  })
})

/* ---------------------------------- 4. An approval that waits over a weekend */

describe('An approval that waits over a weekend', () => {
  const ID = 's_approval'
  /** From the moment the lead agent asks to the moment the answer is back with it. */
  const theWait = (run: FactoryRun): { asked: number; answered: number } => {
    const [out, back] = moves(run, 'lead_to_ask')
    return { asked: out.start, answered: back.start }
  }
  /** The units of Cloud computers in use over a stretch of time: from before it begins until after it ends. */
  const heldThrough = (run: FactoryRun, from: number, to: number): RunSpan[] => spansAt(run, 'computers', 'work').filter((unit) => unit.start <= from && unit.end >= to)

  it('the lead is "Refund for Acme", asked on a Friday at six: it waits for a person until Monday and ends done at the swarm', () => {
    const { run, reader } = play(ID, { part: 'lead' })
    expect(leadOf(reader)).toMatchObject({ name: 'Refund for Acme', source: 'n_partner', fate: 'done', at: 'n_swarm' })
    expect(stops(reader)).toEqual(scenario(ID).steps.map((step) => [step.id]))
    const { asked, answered } = theWait(run)
    // Friday 18:00 to Monday 09:00 is 63 hours, and the reviewer then takes a while.
    expect(answered - asked).toBeGreaterThan(62 * HOUR)
    expect(answered - asked).toBeLessThan(72 * HOUR)
    expect(at(run, 'reviewer')).toMatchObject({ arrived: 1, outcomes: { approved: 1 } })
  })

  it('the answer comes back with the step in which the reviewer picks the request up, not a step early', () => {
    const { run } = play(ID, { part: 'lead' })
    expect(moves(run, 'lead_to_ask').map((span) => [span.back ? 'back' : 'out', span.step])).toEqual([
      ['out', 's_approval_4'],
      ['back', 's_approval_6'],
    ])
    expect(moves(run, 'ask_to_inbox').map((span) => [span.back ? 'back' : 'out', span.step])).toEqual([
      ['out', 's_approval_5'],
      ['back', 's_approval_6'],
    ])
    // No move of the story is in the record before a move of an earlier step.
    const place = new Map(scenario(ID).steps.map((step, index) => [step.id, index]))
    const told = run.spans.filter((span) => span.kind === 'move' && span.step !== undefined).sort((a, b) => a.start - b.start || a.id - b.id)
    for (let i = 1; i < told.length; i++) {
      expect(place.get(told[i].step as string) as number, `${told[i].at} at ${told[i].start} s`).toBeGreaterThanOrEqual(place.get(told[i - 1].step as string) as number)
    }
  })

  it('ships not met: as drawn the agent keeps a cloud computer all through the wait', () => {
    const { run } = play(ID, { part: 'lead' })
    expect(run.checks.map((one) => [one.check.say, expected(one.check), one.passed])).toEqual([['A computer is not held while people decide.', 'Cost at Cloud computers: under $1', false]])
    const { asked, answered } = theWait(run)
    expect(heldThrough(run, asked, answered)).toHaveLength(1)
  })

  it('is met with "Free its place while it waits": the computer goes back while people decide, and the answer is the same', () => {
    const drawn = play(ID, { part: 'lead' }).run
    const { run, reader } = play(ID, { part: 'lead', whatIf: 'w_let_go' })
    expect(run.whatIf).toEqual({ id: 'w_let_go', name: 'Free its place while it waits' })
    expect(run.checks.map((one) => one.passed)).toEqual([true])
    const { asked, answered } = theWait(run)
    expect(answered - asked).toBeGreaterThan(62 * HOUR)
    expect(heldThrough(run, asked, answered)).toEqual([])
    // No unit is in use at any moment of the weekend.
    const sunday = asked + 40 * HOUR
    expect(spansAt(run, 'computers', 'work').filter((unit) => unit.start <= sunday && unit.end > sunday)).toEqual([])
    expect(leadOf(reader)).toMatchObject({ fate: 'done', at: 'n_swarm' })
    expect(at(run, 'reviewer').outcomes).toEqual(at(drawn, 'reviewer').outcomes)
    // The lesson in money: what the computers cost is a small part of what it was.
    expect(at(run, 'computers').cost).toBeLessThan(at(drawn, 'computers').cost / 10)
  })

  it('needs its own change: as the factory is drawn a single request is not one that asks', () => {
    expect(graph.links.get('e_lead_to_ask')).toMatchObject({ share: 0.2, parks: false })
    expect(scenario(ID).changes).toMatchObject([{ target: { edge: 'e_lead_to_ask' }, set: { share: 1 } }])
  })

  it('the figure 7.4 says: as drawn the computer is held for 63 hours, which is what the expectation is not met by', () => {
    // 7.4: "It ships not met as drawn (the computer is held for 63 hours) and met with the what-if." Pinned in
    // the second pass of 14.2, to the second, as the engine gives it. The lead agent takes its computer eleven
    // seconds after the request is written, at 18:00:11 on the Friday, and gives it back at 09:23:08 on the
    // Monday, three minutes after the answer: 63 hours and 23 minutes. The answer is 63 hours and 12 minutes in
    // coming, from 18:07:33 to 09:20:02.
    const drawn = play(ID, { part: 'lead' }).run
    const { asked, answered } = theWait(drawn)
    const held = heldThrough(drawn, asked, answered).map((unit) => [Math.round(unit.start), Math.round(unit.end)])
    expect(held).toEqual([[11, 228188]])
    expect(Math.round((held[0][1] - held[0][0]) / HOUR)).toBe(63)
    expect([Math.round(asked), Math.round(answered)]).toEqual([453, 228002])
    expect(Math.round((answered - asked) / HOUR)).toBe(63)
    // What that costs at Cloud computers, and what the same request costs there once the ask lets go.
    expect(formatMoney(at(drawn, 'computers').cost)).toBe('$31.78')
    expect(formatMoney(at(play(ID, { part: 'lead', whatIf: 'w_let_go' }).run, 'computers').cost)).toBe('$0.17')
  })
})

/* ------------------------------------------- 5. Every email, then in batches */

describe('Every email, then in batches', () => {
  const ID = 's_mail'

  it('the lead is "A question about an invoice": told in ten stops, answered after one approval', () => {
    const { run, reader } = play(ID, { part: 'lead' })
    expect(leadOf(reader)).toMatchObject({ name: 'A question about an invoice', source: 'n_stream', fate: 'done', at: 'n_mail', touches: 1 })
    const steps = scenario(ID).steps.map((step) => step.id)
    // Eleven steps, the eighth folded into the seventh.
    expect(stops(reader)).toEqual([[steps[0]], [steps[1]], [steps[2]], [steps[3]], [steps[4]], [steps[5]], [steps[6], steps[7]], [steps[8]], [steps[9]], [steps[10]]])
    expect(at(run, 'filter').outcomes).toEqual({ kept: 1 })
    // "Sends once."
    expect(moves(run, 'mail_to_tool_gateway').filter((span) => !span.back)).toHaveLength(1)
  })

  it('the load is a stream for a working day, and only the mail arrives', () => {
    const { run, reader } = play(ID)
    expect(loadWords(doc, scenario(ID))).toBe('a stream for a working day')
    expect(new Set(reader.cases().map((one) => one.source))).toEqual(new Set(['n_stream']))
    for (const quiet of ['partner', 'lead', 'task_board', 'swarm', 'schedule', 'fetch', 'monitor']) expect(arrivedAt(run, quiet), quiet).toBe(0)
    expect(run.totals.started).toBeGreaterThan(20)
    expect(run.totals.failed).toBe(0)
    // The lead is in the day too, the same piece of work: the first mail.
    expect(leadOf(reader)).toMatchObject({ name: 'A question about an invoice', number: 1, source: 'n_stream' })
    // A rule drops most of it, and each mail that is kept is one agent run and one approval.
    const { kept, dropped } = at(run, 'filter').outcomes
    expect(dropped).toBeGreaterThan(kept)
    expect(arrivedAt(run, 'mail')).toBe(kept)
    // (The mail agent runs four at once: a run that is still under way at five o'clock may not have asked yet.)
    expect(arrivedAt(run, 'inbox')).toBeLessThanOrEqual(arrivedAt(run, 'mail'))
    expect(arrivedAt(run, 'inbox')).toBeGreaterThanOrEqual(arrivedAt(run, 'mail') - 4)
    // As drawn the other sources send too.
    expect(arrivedAt(play(ID, { asDrawn: true }).run, 'partner')).toBeGreaterThan(0)
  })

  it('meets its two expectations as drawn', () => {
    expect(play(ID).run.checks.map((one) => [expected(one.check), one.passed])).toEqual([
      ['Times a person was needed: under 20', true],
      ['Cost for each one done: under $0.60', true],
    ])
  })

  it('meets both expectations wherever the day keeps up, and never the cost with ten times the mail: on forty seeds', () => {
    // What a mail costs is the luck of the day's last hour: the mail still open at five o'clock is paid for and
    // not yet answered. The number is set so that every day that keeps up meets it (7.4's fifth rule). A day on
    // which one review takes all afternoon falls behind, and the verdict says that before any expectation does.
    let keepsUp = 0
    for (let seed = 1; seed <= 40; seed++) {
      const run = simulate(graph, scenario(ID), { seed })
      const [touches, cost] = run.checks
      expect(touches.passed, `seed ${seed}: ${String(touches.value)} times`).toBe(true)
      if (verdict(run, graph, readRun(run, graph)).say.startsWith('Keeps up')) {
        keepsUp++
        expect(cost.passed, `seed ${seed}: ${formatMoney(cost.value as number)}`).toBe(true)
      }
      // The lesson of the third what-if: ten times the mail is paid for and mostly not answered.
      const tenfold = simulate(graph, scenario(ID), { seed, whatIf: 'w_ten_times_the_mail' })
      expect(tenfold.checks[1].passed, `seed ${seed}, ten times the mail: ${formatMoney(tenfold.checks[1].value as number)}`).toBe(false)
    }
    expect(keepsUp).toBeGreaterThanOrEqual(30)
  })

  it('keeps up as drawn: a mail every fifteen minutes, and one reviewer who takes twenty for each one kept', () => {
    const { run, reader } = play(ID)
    expect(verdict(run, graph, reader).say).toMatch(/^Keeps up/)
    // The rate is the drawing's, set so that the day keeps up (7.4's fifth rule), and "Ten times the mail" is ten times it.
    const drawn = graph.stations.get('n_stream')?.every as number
    const tenfold = scenario(ID).whatIfs?.find((one) => one.id === 'w_ten_times_the_mail')
    expect(tenfold?.changes).toMatchObject([{ target: { node: 'n_stream' }, set: { every: drawn / 10 } }])
  })

  it('keeps up on most luck, not on one roll of the dice: on at least three seeds in four of twenty', () => {
    let keepsUp = 0
    for (let seed = 1; seed <= 20; seed++) {
      const run = simulate(graph, scenario(ID), { seed })
      if (verdict(run, graph, readRun(run, graph)).say.startsWith('Keeps up')) keepsUp++
    }
    expect(keepsUp).toBeGreaterThanOrEqual(15)
  })

  it('"In batches of twenty" needs a person less often and costs less for each mail answered', () => {
    const drawn = play(ID).run
    const batched = play(ID, { whatIf: 'w_batches_of_twenty' }).run
    expect(batched.whatIf?.name).toBe('In batches of twenty')
    expect(batched.totals.started).toBe(drawn.totals.started)
    expect(batched.totals.touches).toBeLessThan(drawn.totals.touches)
    expect(arrivedAt(batched, 'mail')).toBeLessThan(arrivedAt(drawn, 'mail'))
    expect(batched.totals.costPerDone as number).toBeLessThan(drawn.totals.costPerDone as number)
  })

  it('"The filter keeps half" and "Ten times the mail" each bring the mail agent more to answer', () => {
    const drawn = play(ID).run
    const half = play(ID, { whatIf: 'w_filter_keeps_half' }).run
    expect(half.totals.started).toBe(drawn.totals.started)
    expect(arrivedAt(half, 'mail')).toBeGreaterThan(arrivedAt(drawn, 'mail'))
    const tenfold = play(ID, { whatIf: 'w_ten_times_the_mail' }).run
    expect(tenfold.totals.started).toBeGreaterThan(drawn.totals.started * 5)
    expect(arrivedAt(tenfold, 'mail')).toBeGreaterThan(arrivedAt(drawn, 'mail') * 3)
  })
})

/* ------------------------------ 6. A thousand agents on a hundred computers */

describe('A thousand agents on a hundred computers', () => {
  const ID = 's_swarm'

  it('the lead is "Migrate service 1 of 1,000", a task on the board: claimed, and done on a clone of the checkpoint', () => {
    const { run, reader } = play(ID, { part: 'lead' })
    expect(leadOf(reader)).toMatchObject({ name: 'Migrate service 1 of 1,000', kind: 'task', source: 'n_task_board', fate: 'done', at: 'n_swarm' })
    expect(stops(reader)).toEqual(scenario(ID).steps.map((step) => [step.id]))
    expect(moves(run, 'swarm_to_checkpoint').filter((span) => !span.back)).toHaveLength(1)
  })

  it('all thousand are done, on a hundred computers at most, and the line is for a machine', () => {
    const { run, reader } = play(ID)
    expect(loadWords(doc, scenario(ID))).toBe('1,000 at once')
    expect(run.stopped).toBe('finished')
    expect(run.totals).toMatchObject({ started: 1000, done: 1000, failed: 0, dropped: 0, open: 0 })
    expect(verdict(run, graph, reader).say).toMatch(/^All 1,000 done in /)
    expect(mostAtOnce(spansAt(run, 'computers', 'work'))).toBe(100)
    expect(run.totals.bottleneck).toBe('n_computers')
    expect(leadOf(reader)).toMatchObject({ name: 'Migrate service 1 of 1,000', number: 1 })
    // Two thousand dollars are enough: nothing is refused for the budget.
    expect(run.spans.filter((span) => span.outcome === 'overBudget')).toEqual([])
    expect(run.checks.map((one) => [expected(one.check), one.passed])).toEqual([['Lead time of the slow ones: under 4 h', true]])
  })

  it('needs its own changes: as the factory is drawn the budget runs out before the thousand are done', () => {
    const asDrawn = play(ID, { asDrawn: true }).run
    expect(asDrawn.totals.failed).toBeGreaterThan(0)
    expect(asDrawn.spans.some((span) => span.outcome === 'overBudget')).toBe(true)
  })

  it('"A computer for each agent" is done sooner, and "Sixteen agents" later, with the line on the board', () => {
    const drawn = play(ID).run
    const each = play(ID, { whatIf: 'w_a_computer_each' }).run
    expect(each.totals).toMatchObject({ started: 1000, done: 1000, failed: 0 })
    expect(each.ended).toBeLessThan(drawn.ended)
    expect(mostAtOnce(spansAt(each, 'computers', 'work'))).toBeGreaterThan(100)
    const sixteen = play(ID, { whatIf: 'w_sixteen_agents' }).run
    expect(sixteen.totals).toMatchObject({ started: 1000, done: 1000, failed: 0 })
    expect(sixteen.ended).toBeGreaterThan(drawn.ended)
    expect(mostAtOnce(spansAt(sixteen, 'swarm', 'work'))).toBe(16)
    expect(sixteen.totals.bottleneck).toBe('n_task_board')
  })
})

/* ---------------------------------------- the three of the first drawing */

describe('A durable workflow survives a crash', () => {
  const ID = 's_crash'

  it('the step that crashed is paid for once, and the run carries on to the end of the close', () => {
    const { run, reader } = play(ID)
    const crashes = run.marks.filter((mark) => mark.kind === 'crash')
    expect(crashes.map((mark) => mark.at)).toEqual(['n_classify'])
    // It waits a minute and carries on where it was.
    const pauses = spansAt(run, 'classify', 'hold').filter((span) => span.reason === 'crash')
    expect(pauses).toHaveLength(1)
    expect(pauses[0].end - pauses[0].start).toBeCloseTo(MINUTE, 3)
    expect(at(run, 'classify')).toMatchObject({ arrived: 1, finished: 1, outcomes: { done: 1 } })
    // Paid once: what the step cost is what it costs when nothing crashes.
    const asDrawn = play(ID, { asDrawn: true }).run
    expect(asDrawn.marks).toEqual([])
    expect(at(run, 'classify').cost).toBeCloseTo(at(asDrawn, 'classify').cost, 5)
    expect(at(run, 'classify').cost).toBeGreaterThan(0)
    // The whole close goes through: the gate, one person, the filing system and its audit log.
    expect(leadOf(reader)).toMatchObject({ fate: 'done', at: 'n_file', touches: 1 })
    expect(arrivedAt(run, 'filing')).toBe(1)
    expect(arrivedAt(run, 'audit_log')).toBe(1)
    expect(run.totals).toMatchObject({ started: 1, done: 1, failed: 0 })
  })
})

describe('A budget runs out', () => {
  const ID = 's_budget'

  it('says so at half, at four fifths and when it is gone, and after that no work starts', () => {
    const { run } = play(ID)
    const said = run.marks.filter((mark) => mark.kind === 'budget')
    expect(said.map((mark) => mark.say)).toEqual([expect.stringContaining('50%'), expect.stringContaining('80%'), expect.stringContaining('whole budget')])
    const gone = said[2].time
    expect(gone).toBeLessThan(8 * HOUR)
    // What would start after the money is gone leaves as over budget: it fails, in plain sight. (Work that was
    // in line before then is refused when its turn comes, so it is the end of its wait that is after.)
    const refused = run.spans.filter((span) => span.outcome === 'overBudget')
    expect(refused.length).toBeGreaterThan(0)
    for (const span of refused) expect(span.end).toBeGreaterThanOrEqual(gone)
    expect(run.totals.failed).toBeGreaterThan(0)
    // As drawn the day is well within the budget: nothing is said and nothing fails.
    const asDrawn = play(ID, { asDrawn: true }).run
    expect(asDrawn.marks.filter((mark) => mark.kind === 'budget')).toEqual([])
    expect(asDrawn.totals.failed).toBe(0)
  })

  it('is the one load of the reference that does not keep up, and its verdict says why: most of the work fails', () => {
    // 7.4's second rule holds of the six; this scenario is told for the day the money runs out. Over half of
    // what started is refused, and the card says so in the bad tone, not "Keeps up".
    const { run, reader } = play(ID)
    expect(run.totals.failed).toBeGreaterThan(run.totals.started / 2)
    const said = verdict(run, graph, reader)
    expect([said.kind, said.tone]).toEqual(['mostFails', 'bad'])
    expect(said.say).toMatch(/^Most of the work fails/)
    // As drawn, with its five hundred dollars, nothing of the same day fails, and the card does not say so.
    const asDrawn = play(ID, { asDrawn: true })
    expect(verdict(asDrawn.run, graph, asDrawn.reader).kind).not.toBe('mostFails')
    // Every other load of the reference ends as 7.4 wants: "Keeps up" or "All … done".
    for (const one of own.filter((other) => other.id !== ID && hasLoad(other))) {
      const load = play(one.id)
      expect(verdict(load.run, graph, load.reader).say, one.name).toMatch(/^(Keeps up|All [\d,]+ done in )/)
    }
  })

  it('runs out whatever the luck: on twenty seeds it says so three times and then refuses work', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const run = simulate(graph, scenario(ID), { seed })
      expect(run.marks.filter((mark) => mark.kind === 'budget'), `seed ${seed}`).toHaveLength(3)
      expect(run.spans.some((span) => span.outcome === 'overBudget'), `seed ${seed}`).toBe(true)
    }
  })
})

describe('A kill switch stops the swarm', () => {
  const ID = 's_stop'
  const claims = (run: FactoryRun): number[] => moves(run, 'task_board_to_swarm').map((span) => span.start)

  it('nothing is claimed while the swarm is closed; what was claimed is finished, and every task is done in the end', () => {
    const { run } = play(ID)
    expect(run.marks.filter((mark) => mark.kind === 'change').map((mark) => mark.time)).toEqual([10 * MINUTE])
    expect(claims(run).filter((when) => when > 10 * MINUTE && when < 30 * MINUTE)).toEqual([])
    expect(claims(run).filter((when) => when >= 30 * MINUTE).length).toBeGreaterThan(0)
    // Agents are still at work while the switch is on.
    const during = (span: RunSpan) => span.start <= 20 * MINUTE && span.end > 20 * MINUTE
    expect(spansAt(run, 'swarm', 'work').filter(during).length).toBeGreaterThan(0)
    expect(run.totals).toMatchObject({ started: 40, done: 40, failed: 0 })
  })

  it('claims nothing while it is closed and carries on the moment the switch is let go, whatever the luck: on twenty seeds', () => {
    const whileClosed = (run: FactoryRun): number[] => claims(run).filter((when) => when > 10 * MINUTE && when < 30 * MINUTE)
    let later = 0
    for (let seed = 1; seed <= 20; seed++) {
      const stopped = simulate(graph, scenario(ID), { seed })
      const usual = simulate(graph, scenario(ID), { seed, asDrawn: true })
      // Without the stop the swarm claims tasks all through those twenty minutes. With it, none: they are
      // claimed the moment the swarm opens again.
      expect(whileClosed(usual).length, `seed ${seed}`).toBeGreaterThan(0)
      expect(whileClosed(stopped), `seed ${seed}`).toEqual([])
      expect(claims(stopped).filter((when) => Math.abs(when - 30 * MINUTE) < 1).length, `seed ${seed}`).toBeGreaterThan(0)
      expect(stopped.totals, `seed ${seed}`).toMatchObject({ started: 40, done: 40, failed: 0 })
      // The stop never brings the end forward. It need not put it off either: one long task that was claimed
      // before the switch was pressed can outlast the stop.
      expect(stopped.ended, `seed ${seed}`).toBeGreaterThanOrEqual(usual.ended - 1)
      if (stopped.ended > usual.ended + MINUTE) later++
    }
    expect(later).toBeGreaterThanOrEqual(15)
  })
})

/* -------------------------------------------------------------- the figures */

/**
 * THE FIGURES OF THE REFERENCE'S RUNS, as the engine gives them: the second pass of 14.2 (item 4). Read from
 * the engine on 23 November between 16:42 and 16:52, after its last change of what a run comes to
 * (ENGINE_VERSION 2), never from a note or a table. For each scenario that sends work: what its lead comes to,
 * what Simulate plays comes to, and the same with each what-if, in the sentences the strip and the card say
 * them in.
 *
 * Nothing here is tuned. It is what the drawing, the scenarios and the engine's rules give on the luck they
 * ship with, so a line that turns red says that one of the three changed what a run comes to. Read the new
 * sentence from the failure, write it here, and tell the lead and the walk: 7.4 says one of these figures
 * itself (how long the computer is held over the weekend), and the walk (16, check 1) and checks 10, 16, 18,
 * 19 and 29 put others on the screen. The row "People" of the card is not here: its words are Simulate's.
 */
interface Figures {
  /** The strip's sentence for the lead (2.5): what Build and Story end on, in the same words. */
  lead: string
  /** The lead's run to the second and to the cent: how long it took, and what it cost. */
  exactly: readonly [seconds: number, dollars: number]
  /** The same piece of work with the scenario's steps taken out: what its path comes to when no step tells it. Absent where the scenario has no steps. */
  untold?: string
  /** The strip's sentence for what Simulate plays: the load, or the one piece of work where the scenario has none. */
  load: string
  /** That run's verdict, whole (10.5): the card's verdict for a load, the first of its notes for one piece of work (10.3). */
  verdict: string
  /** The card's row "Waits most" (10.3): what it names, then the longest line and the longest wait there. */
  waitsMost: readonly [names: string, detail: string]
  /** What that run answers each expectation of the scenario, in order, and "not met" where it is not. */
  answers: readonly string[]
  /** Each what-if, on what Simulate plays: the strip's sentence, the verdict, what the card says changed (10.5; nothing for one piece of work), the answers. */
  whatIfs: ReadonlyArray<readonly [name: string, strip: string, verdict: string, changed: string | null, answers: readonly string[]]>
}

const FIGURES: Readonly<Record<string, Figures>> = {
  s_month_end: {
    lead: 'Done in 1 day, $0.79',
    exactly: [87909, 0.79],
    untold: 'Done in 1 day, $0.79',
    load: '40 of 40 done in 3.3 days, $0.88 each',
    verdict: 'All 40 done in 3.3 days.',
    waitsMost: ['Inbox, for Reviewer', '24 in line, 1.7 days'],
    answers: ['3.3 days', '$0.88', '1'],
    whatIfs: [
      ['A second reviewer', '40 of 40 done in 3 days, $0.88 each', 'All 40 done in 3 days.', 'Lead time 1.3 days, was 2.2 days.', ['2.3 days', '$0.88', '1']],
      ['Clients upload within the hour', '40 of 40 done in 3 days, $0.88 each', 'All 40 done in 3 days.', 'Lead time 1.3 days, was 2.2 days.', ['3 days', '$0.88', '1']],
      // The run is the run as drawn (held above on ten seeds). What the card says of it: the sentence, with or without 10.5's reason.
      ['Half the computers', '40 of 40 done in 3.3 days, $0.88 each', 'All 40 done in 3.3 days.', expect.stringMatching(NOTHING_CHANGES), ['3.3 days', '$0.88', '1']],
      ['No human review', '40 of 40 done in 2.5 days, $0.79 each', 'All 40 done in 2.5 days.', 'No person sees the work any more: 4 flawed pieces of work escaped, was 1.', ['2.3 days', '$0.79', '4']],
    ],
  },
  s_seen: {
    lead: 'Done in 11 min, $1.10',
    exactly: [639, 1.1],
    // Untold the same question goes on to the task board and the swarm; told, it ends where the story ends.
    untold: 'Done in 21 min, $2.11',
    load: 'Done in 11 min, $1.10',
    verdict: 'Done in 11 min.',
    waitsMost: ['nothing waits', 'no wait reached a minute'],
    answers: [],
    whatIfs: [],
  },
  s_approval: {
    lead: 'Done in 2.6 days, $33.73',
    exactly: [228808, 33.73],
    // Two minutes and two cents less: the story tells the post after the approval, and the drawing asks for it before.
    untold: 'Done in 2.6 days, $33.71',
    load: 'Done in 2.6 days, $33.73',
    verdict: 'Done in 2.6 days.',
    waitsMost: ['Inbox, for Reviewer', '1 in line, 2.6 days'],
    answers: ['$31.78, not met'],
    whatIfs: [['Free its place while it waits', 'Done in 2.6 days, $2.12', 'Done in 2.6 days.', null, ['$0.17']]],
  },
  s_mail: {
    lead: 'Done in 23 min, $0.40',
    exactly: [1360, 0.4],
    untold: 'Done in 23 min, $0.40',
    load: '12 of 41 done, 27 min typical, $0.41 each',
    verdict: 'Keeps up.',
    waitsMost: ['Inbox, for Reviewer', '2 in line, 30 min'],
    answers: ['13', '$0.41'],
    whatIfs: [
      ['In batches of twenty', '11 of 41 done, 1 h typical, $0.19 each', 'Keeps up.', 'Now nothing waits.', ['5', '$0.19']],
      ['The filter keeps half', '17 of 41 done, 1.3 h typical, $0.44 each', 'Falls behind at Inbox: 3.1 an hour arrive there, 2.3 an hour leave.', '3 flawed pieces of work escaped, was 1.', ['18', '$0.44']],
      ['Ten times the mail', '17 of 350 done, 2.1 h typical, $0.76 each', 'Falls behind at Inbox: 13 an hour arrive there, 2.3 an hour leave.', 'Lead time of the slow ones 6.6 h, was 1.3 h.', ['18', '$0.76, not met']],
    ],
  },
  s_swarm: {
    lead: 'Done in 10 min, $1.01',
    exactly: [620, 1.01],
    untold: 'Done in 10 min, $1.01',
    load: '1,000 of 1,000 done in 2.4 h, $1.03 each',
    verdict: 'All 1,000 done in 2.4 h.',
    waitsMost: ['Cloud computers', '1,000 in line, 1.9 h'],
    answers: ['2 h'],
    whatIfs: [
      ['A computer for each agent', '1,000 of 1,000 done in 57 min, $1.06 each', 'All 1,000 done in 57 min.', 'Now AWS Bedrock waits most.', ['32 min']],
      ['Sixteen agents', '1,000 of 1,000 done in 13 h, $1.03 each', 'All 1,000 done in 13 h.', 'Now Task board waits most.', ['12 h, not met']],
    ],
  },
  s_crash: {
    lead: 'Done in 1 day, $0.80',
    exactly: [87969, 0.8],
    load: 'Done in 1 day, $0.80',
    verdict: 'Done in 1 day.',
    waitsMost: ['nothing waits', 'no wait reached a minute'],
    answers: [],
    whatIfs: [],
  },
  s_budget: {
    lead: 'Done in 21 min, $2.11',
    exactly: [1259, 2.11],
    load: '6 of 51 done, 30 min typical, $1.12 each',
    verdict: 'Most of the work fails: 38 of 51 failed, most of them at Mail stream.',
    waitsMost: ['Inbox, for Reviewer', '2 in line, 30 min'],
    answers: [],
    whatIfs: [],
  },
  s_stop: {
    lead: 'Done in 10 min, $1.01',
    exactly: [620, 1.01],
    load: '40 of 40 done in 1.3 h, $1.04 each',
    verdict: 'All 40 done in 1.3 h.',
    waitsMost: ['Task board, for Swarm', '24 in line, 42 min'],
    answers: [],
    whatIfs: [],
  },
}

describe('the figures of the reference, as the engine gives them (the second pass of 14.2)', () => {
  /** What a run answers each expectation, in the words of a number: "3.3 days", and "$31.78, not met". */
  const answers = (run: FactoryRun): string[] => run.checks.map((one) => `${one.value === null ? 'cannot be said' : formatMeasure(one.check.measure, one.value)}${one.passed ? '' : ', not met'}`)
  /** Simulate's card for what it plays of a scenario (10.3): as drawn, or with a what-if beside the run as drawn. */
  function cardOf(id: ID, whatIf: WhatIf | null = null) {
    const drawn = play(id)
    const { run, reader } = whatIf ? play(id, { whatIf: whatIf.id }) : drawn
    const card = scorecard({ run, graph, scenario: scenario(id), whatIf, compared: whatIf ? { ...drawn.run, name: 'No what-if' } : null, problems: [], reader, doc })
    const waits = card.rows.find((row) => row.id === 'waitsMost')
    return {
      run,
      strip: card.headline,
      // The run's own verdict: the card's for a load, and the first of its notes for one piece of work.
      verdict: card.state === 'onePiece' ? card.notes[0] : verdictText(card.verdict),
      waitsMost: [waits?.value, waits?.detail],
      changed: card.changed,
    }
  }

  it('pins every scenario of the reference that sends work: only the tour, which sends none, has no figures', () => {
    expect(Object.keys(FIGURES)).toEqual(own.filter((one) => !isTour(one)).map((one) => one.id))
  })

  it.each(Object.entries(FIGURES).map(([id, figures]) => [scenario(id).name, id, figures] as const))('"%s": its lead, what Simulate plays of it and each what-if come to what is pinned', (_name, id, figures) => {
    const one = scenario(id)
    // The lead: one sentence, in Build and in Story (16, check 1, c and d), and to the second and the cent.
    const lead = play(id, { part: 'lead' }).run
    expect(runHeadline(lead, graph)).toBe(figures.lead)
    expect([Math.round(lead.ended), Math.round(lead.totals.cost * 100) / 100]).toEqual(figures.exactly)
    // The same piece of work when no step tells it.
    expect(one.steps.length > 0 ? runHeadline(simulate(graph, { ...one, steps: [] }, { part: 'lead' }), graph) : undefined).toBe(figures.untold)
    // What Simulate plays: the strip, the verdict, what waits most, and what the run answers each expectation.
    const drawn = cardOf(id)
    expect([drawn.strip, drawn.verdict, drawn.waitsMost, answers(drawn.run)]).toEqual([figures.load, figures.verdict, figures.waitsMost, figures.answers])
    // Each what-if, in the scenario's order, beside the run as drawn.
    const tried = (one.whatIfs ?? []).map((whatIf) => {
      const now = cardOf(id, whatIf)
      return [whatIf.name, now.strip, now.verdict, now.changed, answers(now.run)]
    })
    expect(tried).toEqual(figures.whatIfs)
  })
})
