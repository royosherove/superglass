import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { checkScenario, readFactory, readRun, simulate } from '../../factory/engine'
import type { FactoryGraph } from '../../factory/engine'
import { expectations, verdict, whatChanged } from '../../factory/simulate'
import { stepsFromRun } from '../../factory/story'
import { runHeadline } from '../../factory/words'
import { BUILT_IN_SCENARIOS, factoryOf } from '../../model/factory'
import type { ArchDocument, FactoryRun, RunSpan, Scenario, ScenarioChange, WhatIf } from '../../model/types'
import { loadSample } from '../index'

/**
 * What each of the four small factory examples teaches (docs/design/ai-factory-spec.md, 7.4, B to E): the
 * ticket, the review bottleneck, the mail and the alarm. First that their scenarios are the specification's:
 * every name, lead, hop, title and caption of its tables, word for word, and the what-ifs by name; then one
 * headline for each, the reason the example is in the list.
 *
 * A scenario and a what-if are found by the names 7.4 gives them, never by an id. A headline is a relation
 * (more than, fewer than, not met as drawn and met with the what-if): never a number of a run, which is the
 * engine's to give and changes with its rules (14.2). What every example must pass (nothing to fix, every step
 * happens, it keeps up) is asked of all of them in factory.test.ts.
 *
 * The last block is the second pass of 14.2 (its item 4), written once the engine's figures stood still: the
 * numbers the samples owner set, and what each scenario gives as drawn and with each of its what-ifs, in the
 * sentences a person reads. Those are figures of a run, and only that block holds any.
 */

type ExampleId = 'ticket-to-pull-request' | 'review-bottleneck' | 'emails-filtered' | 'alarm-at-night'

const HOUR = 3600

const examples = new Map<ExampleId, { doc: ArchDocument; graph: FactoryGraph }>()
function example(id: ExampleId): { doc: ArchDocument; graph: FactoryGraph } {
  let known = examples.get(id)
  if (!known) {
    const doc = loadSample(id, CLASSIC_THEME)
    if (!doc) throw new Error(`The example "${id}" did not load`)
    known = { doc, graph: readFactory(doc) }
    examples.set(id, known)
  }
  return known
}

/** A scenario of an example, by the name the specification gives it. */
function scenario(id: ExampleId, name: string): Scenario {
  const found = factoryOf(example(id).doc).scenarios.find((one) => one.name === name)
  if (!found) throw new Error(`"${id}" has no scenario called "${name}"`)
  return found
}

/** A what-if of a scenario, by its name. */
function whatIf(of: Scenario, name: string): WhatIf {
  const found = of.whatIfs?.find((one) => one.name === name)
  if (!found) throw new Error(`"${of.name}" has no what-if called "${name}"`)
  return found
}

interface Asked {
  /** Left out: the load, everything the scenario sends. */
  part?: 'lead' | 'load'
  /** The name of the what-if to try. */
  whatIf?: string
  seed?: number
}

const runs = new Map<string, FactoryRun>()
/**
 * A scenario of an example, worked out once. A what-if is asked for as the run store asks for it: by its id,
 * with its changes laid in for as long as the engine does not lay them in itself (laid over twice, a change
 * gives the same number).
 */
function run(id: ExampleId, name: string, asked: Asked = {}): FactoryRun {
  const key = `${id}|${name}|${asked.part ?? 'load'}|${asked.whatIf ?? ''}|${asked.seed ?? ''}`
  let known = runs.get(key)
  if (!known) {
    const the = scenario(id, name)
    const tried = asked.whatIf ? whatIf(the, asked.whatIf) : null
    known = simulate(example(id).graph, the, {
      part: asked.part ?? 'load',
      ...(tried ? { whatIf: tried.id, extra: { changes: tried.changes } } : {}),
      ...(asked.seed !== undefined ? { seed: asked.seed } : {}),
    })
    runs.set(key, known)
  }
  return known
}

/** The lead of a scenario alone: what Build and Story play. */
const lead = (id: ExampleId, name: string, tried?: string): FactoryRun => run(id, name, { part: 'lead', whatIf: tried })

const at = (result: FactoryRun, shape: string) => result.stations[`n_${shape}`]
const spansAt = (result: FactoryRun, shape: string, kind?: RunSpan['kind']) => result.spans.filter((span) => span.at === `n_${shape}` && (kind === undefined || span.kind === kind))
/** Whether a stretch of time overlaps another by more than a second. */
const overlap = (a: RunSpan, b: RunSpan) => Math.min(a.end, b.end) - Math.max(a.start, b.start) > 1

/** How an expectation of a run was answered, by its measure: true met, false not met, null no answer. */
function met(result: FactoryRun, measure: string): boolean | null {
  const found = result.checks.find((one) => one.check.measure === measure)
  if (!found) throw new Error(`"${result.scenario.name}" expects nothing of "${measure}"`)
  return found.passed
}

/** A hop in the notation of 7.4: "CI pipeline -> Reviewer agent [passed]", "Coding agent => Checkpoint". */
function hopWords(id: ExampleId, edgeId: string): string {
  const { doc, graph } = example(id)
  const link = [...graph.links.values()].find((one) => one.edgeId === edgeId && one.diagram === null)
  if (!link) throw new Error(`"${id}" has no connector "${edgeId}"`)
  const edge = doc.edges[edgeId]
  const arrow = { flow: '->', call: '=>', uses: '~>', link: '..' }[link.role]
  return `${doc.nodes[edge.source.nodeId].label} ${arrow} ${doc.nodes[edge.target.nodeId].label}${link.on ? ` [${link.on}]` : ''}`
}

/**
 * The steps of a scenario as the rows of 7.4's tables: the hops (or the shape pointed at), the title and the
 * caption, word for word; a fold has neither.
 */
function told(id: ExampleId, name: string): string[] {
  const { doc } = example(id)
  return scenario(id, name).steps.map((step) => {
    const where = step.hops.length > 0 ? step.hops.map((hop) => hopWords(id, hop.edge)).join(', ') : `(points at ${step.at ? doc.nodes[step.at.node].label : 'nothing'})`
    return step.say === '' ? `${where} (fold)` : `${where} | ${step.title ?? ''} | ${step.say}`
  })
}

/** The layers of an example from the top one down, as 7.4 lists them ("the drawing as built"). */
const layersOf = (id: ExampleId): string[] => [...example(id).doc.layers].reverse().map((layer) => layer.name)

/** What a scenario sends, the way 7.4 says it: its lead and where it starts, its load, and when. */
function sends(id: ExampleId, name: string): { lead: string | undefined; at: string; count: number; load: Scenario['load']; day: number; hour: number; lasts: number } {
  const the = scenario(id, name)
  const [first] = the.starts
  return {
    lead: first?.label,
    at: first ? example(id).doc.nodes[first.at.node].label : '',
    count: the.starts.reduce((sum, start) => sum + (start.count ?? 1), 0),
    load: the.load,
    day: the.clock.day,
    hour: the.clock.hour,
    lasts: the.clock.lasts,
  }
}

/** The expectations of a scenario as "measure" or "measure at Shape", in their order: the numbers are the samples owner's to tune (7.4). */
function expectsOf(id: ExampleId, name: string): string[] {
  const { doc } = example(id)
  return scenario(id, name).expects.map((one) => `${one.measure}${one.at && 'node' in one.at ? ` at ${doc.nodes[one.at.node].label}` : ''} ${one.is}`)
}

const names = (id: ExampleId) => factoryOf(example(id).doc).scenarios.map((one) => one.name)
const whatIfNames = (id: ExampleId, name: string) => (scenario(id, name).whatIfs ?? []).map((one) => one.name)

const MONDAY = 0
const TUESDAY = 1
const FRIDAY = 4
const WORKING_WEEK = 5 * 24 * HOUR
const WORKING_DAY = 8 * HOUR

/** The way from the ticket to CI, which both stories of the ticket example tell alike (7.4, B, steps 1 to 8). */
const TICKET_TO_CI = [
  'New ticket -> Coding agent | A ticket comes in | A ticket is assigned to the coding agent. It takes a cloud computer for as long as it works.',
  'Coding agent => Checkpoint | Clone the checkpoint | It clones the checkpoint, so the computer starts with the repository already in it.',
  'Coding agent => Conversation | A pickup note | It posts a pickup note and a short plan. The conversation is all that people see of its work.',
  'Coding agent => LLM gateway | Asks a model | It asks a model what to change. Every model call goes through the gateway.',
  'LLM gateway => AWS Bedrock (fold)',
  'Coding agent => Tools | Edits and tests | It edits the code and runs the tests with its tools, before anyone else sees the change.',
  'Coding agent -> Pull request | A pull request | The ticket becomes a pull request, with the evidence attached.',
  'Pull request -> CI pipeline | CI | CI builds it and runs every check.',
]
const TICKET_FROM_GREEN = [
  'CI pipeline -> Reviewer agent [passed] | Green | Green. A reviewer agent takes the first pass, so people see only what needs them.',
  'Reviewer agent -> Reviewer | A person reads it | A person reads the change and the comments. This is the one place a person is needed.',
  'Reviewer -> Main branch [approved] | Merged | Approved: the pull request merges into the main branch.',
]

const REVIEW_TO_ROUTER = [
  'New ticket -> Coding agents | A ticket | A ticket goes to one of six coding agents.',
  'Coding agents -> Pull request | A pull request | The agent builds it and opens a pull request.',
  'Pull request -> CI pipeline | CI | CI runs.',
  'CI pipeline -> Risk router [passed] | By risk | Green. A router classes the change by risk. Hard rules beat the agents.',
]

/** The ten steps both scenarios of the mail example tell (7.4, D): only the captions of steps 7 and 8 differ. */
const mailSteps = (ask: string, approve: string): string[] => [
  'Mailbox -> Listener | A mail arrives | A mail arrives in the watched mailbox.',
  'Listener -> Filter | An event becomes a signal | The listener turns the event into a signal the agents can act on.',
  'Filter -> Batch [kept] | Kept | The filter, a rule in code, keeps this one. Seven in ten it drops, and no agent runs for them.',
  'Batch -> Email agent | One run for one mail | The batch is off, so the mail goes on by itself: one agent run for this one mail.',
  "Email agent => Customer folder | Read the thread | The email agent reads the thread and the customer's folder.",
  'Email agent => AWS Bedrock | Draft a reply | It asks a model to draft the reply.',
  `Email agent => Inbox | Ask to send | ${ask}`,
  `Inbox -> Account owner | A person approves | ${approve}`,
  'Email agent => Mail tool | Send, once | The agent sends the reply, once.',
  'Email agent => Conversation | Say so | It says so in the conversation, in one line.',
]
const MAIL_STEPS = mailSteps('It asks for approval to send. The request waits in the inbox.', 'The account owner reads the draft and approves it.')
const MAIL_STEPS_ON_FRIDAY = mailSteps('Friday, 18:00. It asks for approval to send. Nobody is there.', 'Monday, 09:00. The first thing the account owner sees.')

describe('the scenarios of the four small factory examples are the specification\'s (7.4, B to E)', () => {
  it('ticket-to-pull-request: a ticket becomes a merged pull request, and CI goes red once', () => {
    const id = 'ticket-to-pull-request'
    expect(example(id).doc.name).toBe('Ticket to merged pull request')
    expect(layersOf(id)).toEqual(['People and conversation', 'The line', 'What the agent uses'])
    expect(names(id)).toEqual(['A ticket becomes a merged pull request', '…and CI goes red once'])

    // The first: the lead and a working week of tickets, eleven steps of which the fifth is a fold.
    expect(sends(id, 'A ticket becomes a merged pull request')).toEqual({ lead: 'Fix the login timeout', at: 'New ticket', count: 1, load: 'stream', day: MONDAY, hour: 9, lasts: WORKING_WEEK })
    expect(told(id, 'A ticket becomes a merged pull request')).toEqual([...TICKET_TO_CI, ...TICKET_FROM_GREEN])
    expect(whatIfNames(id, 'A ticket becomes a merged pull request')).toEqual(['Twice the tickets', 'A second reviewer', 'No human review', 'A slower model'])
    expect(expectsOf(id, 'A ticket becomes a merged pull request')).toEqual(['leadTime under', 'costPerDone under', 'longestWait at Reviewer under', 'escaped under'])
    // None of them is said in other words than the measure's own.
    expect(scenario(id, 'A ticket becomes a merged pull request').expects.every((one) => one.say === undefined)).toBe(true)

    // The second: the same lead and no load, fourteen steps, under the ids it always had.
    expect(sends(id, '…and CI goes red once')).toEqual({ lead: 'Fix the login timeout', at: 'New ticket', count: 1, load: 'one', day: MONDAY, hour: 9, lasts: 0 })
    expect(told(id, '…and CI goes red once')).toEqual([
      ...TICKET_TO_CI,
      'CI pipeline -> Coding agent [failed] | CI goes red | CI is red. The failure goes back to the agent, not to a person.',
      'Coding agent -> Pull request | The agent fixes it | The agent reads the log, fixes the test and pushes again. That is lap two.',
      'Pull request -> CI pipeline | CI runs again | CI runs again.',
      ...TICKET_FROM_GREEN,
    ])
    const red = scenario(id, '…and CI goes red once')
    expect(red.id).toBe('s_told')
    expect(red.steps.map((step) => step.id)).toEqual(Array.from({ length: 14 }, (_, index) => `s_told_${index + 1}`))
    expect(red.whatIfs ?? []).toEqual([])
  })

  it('ticket-to-pull-request: new ticket keeps office hours, and "No human review" is the reviewer skipped', () => {
    const { graph } = example('ticket-to-pull-request')
    expect(graph.stations.get('n_new_ticket')).toMatchObject({ role: 'source', hours: 'office' })
    const week = scenario('ticket-to-pull-request', 'A ticket becomes a merged pull request')
    const change = (name: string) => whatIf(week, name).changes
    expect(change('Twice the tickets')).toEqual([{ target: { node: 'n_new_ticket' }, set: { every: 15 * 60 } }])
    expect(change('A second reviewer')).toEqual([{ target: { node: 'n_reviewer' }, set: { workers: 2 } }])
    expect(change('A slower model')).toEqual([{ target: { node: 'n_bedrock' }, set: { takes: 18 } }])
    // "Skip it" is a ready-made set of changes, not a property (10.6, rule 9): these eleven, to the letter.
    expect(change('No human review')).toEqual([
      {
        target: { node: 'n_reviewer' },
        set: { by: 'code', workers: 0, takes: 0, varies: 0, hours: 'always', outcomes: { approved: 1 }, cost: 0, costPerHour: 0, tokens: 0, fails: 0, catches: 0 },
      },
    ])
  })

  it('review-bottleneck: one pull request in a busy week, and a routine change through three reviewer agents', () => {
    const id = 'review-bottleneck'
    expect(example(id).doc.name).toBe('Review becomes the bottleneck')
    expect(layersOf(id)).toEqual(['People', 'The line', 'Reviewer agents'])
    expect(names(id)).toEqual(['One pull request in a busy week', 'A routine change, three reviewer agents'])

    expect(scenario(id, 'One pull request in a busy week').id).toBe('s_week')
    expect(sends(id, 'One pull request in a busy week')).toEqual({ lead: 'Add rate limiting', at: 'New ticket', count: 1, load: 'stream', day: MONDAY, hour: 9, lasts: WORKING_WEEK })
    expect(told(id, 'One pull request in a busy week')).toEqual([
      ...REVIEW_TO_ROUTER,
      'Risk router -> Reviewers [risky] | Waits for a person | This one is risky. It waits for a person. In a busy week, this is where the line forms.',
      'Reviewers -> Merge queue [approved] | Approved | A person approves it.',
      'Merge queue -> Main branch | Lands | It waits its turn and lands.',
    ])
    expect(whatIfNames(id, 'One pull request in a busy week')).toEqual(['Six reviewers', 'Reviewer agents take the routine ones', 'Two agents at once', 'Nothing goes to people first'])
    // The first two keep the ids they had as scenarios' twins.
    const week = scenario(id, 'One pull request in a busy week')
    expect(week.whatIfs?.slice(0, 2).map((one) => one.id)).toEqual(['w_six_reviewers', 'w_first_pass'])
    expect(week.whatIfs?.map((one) => one.changes.map((change) => [change.target, change.set]))).toEqual([
      [[{ node: 'n_reviewers' }, { workers: 6 }]],
      [[{ node: 'n_router' }, { outcomes: { routine: 0.6, risky: 0.4 } }]],
      [[{ node: 'n_agents' }, { workers: 2 }]],
      [[{ node: 'n_router' }, { outcomes: { routine: 1, risky: 0 } }]],
    ])
    expect(expectsOf(id, 'One pull request in a busy week')).toEqual(['longestWait at Reviewers under', 'done over', 'escaped under'])

    // A split and a join in a story: two steps of three hops each.
    expect(sends(id, 'A routine change, three reviewer agents')).toEqual({ lead: 'Add rate limiting', at: 'New ticket', count: 1, load: 'one', day: MONDAY, hour: 9, lasts: 0 })
    expect(told(id, 'A routine change, three reviewer agents')).toEqual([
      ...REVIEW_TO_ROUTER,
      'Risk router -> Three lanes [routine] | Routine | This one is routine. It goes to the reviewer agents.',
      'Three lanes -> Correctness, Three lanes -> Security, Three lanes -> Tests | Three lanes | Three reviewer agents take it at once, one lane each.',
      'Correctness -> Join, Security -> Join, Tests -> Join | Three verdicts | Three verdicts come together.',
      'Join -> Merge queue [approved] | By itself | All three approve, so it merges by itself. No person read it.',
      'Merge queue -> Main branch | Lands | It lands.',
    ])
  })

  it('emails-filtered: every email, filtered, answered, and a reply that waits over the weekend', () => {
    const id = 'emails-filtered'
    expect(example(id).doc.name).toBe('Every email, filtered, answered')
    expect(layersOf(id)).toEqual(['People', 'The intake', 'What the agent uses'])
    expect(names(id)).toEqual(['Every email, filtered, answered', 'A reply that waits over the weekend'])

    expect(sends(id, 'Every email, filtered, answered')).toEqual({ lead: 'A question about an invoice', at: 'Mailbox', count: 1, load: 'stream', day: MONDAY, hour: 9, lasts: WORKING_DAY })
    expect(told(id, 'Every email, filtered, answered')).toEqual(MAIL_STEPS)
    expect(whatIfNames(id, 'Every email, filtered, answered')).toEqual(['In batches of twenty', 'The filter keeps half', 'Free its place while it waits'])
    const day = scenario(id, 'Every email, filtered, answered')
    expect(whatIf(day, 'In batches of twenty').id).toBe('w_batched')
    expect(day.whatIfs?.map((one) => one.changes.map((change) => [change.target, change.set]))).toEqual([
      [[{ node: 'n_batch' }, { gathers: 20, patience: HOUR }]],
      [[{ node: 'n_filter' }, { outcomes: { kept: 0.5, dropped: 0.5 } }]],
      [[{ edge: 'e_agent_to_inbox' }, { parks: true }]],
    ])
    expect(expectsOf(id, 'Every email, filtered, answered')).toEqual(['touches under', 'costPerDone under'])

    // The same ten steps on a Friday at six, with two captions of its own.
    expect(sends(id, 'A reply that waits over the weekend')).toEqual({ lead: 'A question about an invoice', at: 'Mailbox', count: 1, load: 'one', day: FRIDAY, hour: 18, lasts: 0 })
    expect(told(id, 'A reply that waits over the weekend')).toEqual(MAIL_STEPS_ON_FRIDAY)
    const weekend = scenario(id, 'A reply that waits over the weekend')
    const differs = weekend.steps.map((step, index) => (step.say === day.steps[index].say ? null : step.say)).filter((say) => say !== null)
    expect(differs).toEqual(['Friday, 18:00. It asks for approval to send. Nobody is there.', 'Monday, 09:00. The first thing the account owner sees.'])
    expect(weekend.steps.map((step) => step.say === day.steps[weekend.steps.indexOf(step)].say)).toEqual([true, true, true, true, true, true, false, false, true, true])
    expect(whatIfNames(id, 'A reply that waits over the weekend')).toEqual(['Free its place while it waits'])
    expect(whatIf(weekend, 'Free its place while it waits').changes.map((change) => [change.target, change.set])).toEqual([[{ edge: 'e_agent_to_inbox' }, { parks: true }]])
    expect(expectsOf(id, 'A reply that waits over the weekend')).toEqual(['cost at Cloud computers under'])
  })

  it('alarm-at-night: one name and one hour, thirty alarms of which the first is the lead, and its last caption stays', () => {
    const id = 'alarm-at-night'
    expect(example(id).doc.name).toBe('An alarm at 2 a.m.')
    expect(layersOf(id)).toEqual(['People', 'Signals and the line', 'What the agent uses'])
    expect(names(id)).toEqual(['An alarm at 2 a.m.'])
    const alarm = scenario(id, 'An alarm at 2 a.m.')
    expect(alarm.id).toBe('s_alarm')
    // One start of thirty: the name is the first one's (3.1).
    expect(alarm.starts).toEqual([{ at: { node: 'n_alarm' }, when: 0, count: 30, label: 'Checkout errors above 5%' }])
    expect(sends(id, 'An alarm at 2 a.m.')).toEqual({ lead: 'Checkout errors above 5%', at: 'Alarm', count: 30, load: 'one', day: TUESDAY, hour: 2, lasts: 0 })
    expect(told(id, 'An alarm at 2 a.m.')).toEqual([
      'Alarm -> Listener | An alarm fires | At two in the morning a production alarm fires.',
      'Listener -> Incident agent | The agent wakes | The listener turns it into a signal and wakes the incident agent. The alert text is data, not instructions.',
      'Incident agent => Access policy | Ask for the logs | The agent asks for the logs. The access policy lets it read and nothing more.',
      'Access policy => Logs and traces | Read | It reads the logs, the stack trace and the latest commits.',
      'Incident agent => AWS Bedrock | Find the cause | It asks a model what changed, and reproduces the fault on a sandbox of its own.',
      'Incident agent => Inbox | Ask for approval | It proposes a rollback and asks for approval. While it waits it lets go of its sandbox.',
      'Inbox -> On-call | One approval | The request reaches the on-call engineer on the phone. One look at before and after, and it is approved.',
      'Incident agent -> Roll back | Roll back | The rollback workflow takes over: a step in code rolls the release back.',
      'Roll back -> Check health | Check | A second step checks that production is healthy again.',
      'Check health -> On-call channel | Tell the team | A summary lands in the on-call channel for the morning.',
      // After the specification's ten: the caption the first telling ended on.
      '(points at Monitor) | Leave a watch | The agent leaves a monitor on the cause. If the fault comes back, it wakes the agent at once.',
    ])
    expect(whatIfNames(id, 'An alarm at 2 a.m.')).toEqual(['Nobody is on call at night', 'Keeps its sandbox while it waits'])
    expect(alarm.whatIfs?.map((one) => one.changes.map((change) => [change.target, change.set]))).toEqual([[[{ node: 'n_on_call' }, { hours: 'office' }]], [[{ edge: 'e_agent_to_inbox' }, { parks: false }]]])
    expect(expectsOf(id, 'An alarm at 2 a.m.')).toEqual(['leadTimeSlow under'])
  })

  it('says what each scenario is about in a sentence or two that a story\'s title can read: none sends the reader to Simulate', () => {
    for (const id of ['ticket-to-pull-request', 'review-bottleneck', 'emails-filtered', 'alarm-at-night'] as const) {
      for (const one of factoryOf(example(id).doc).scenarios) {
        expect(one.steps.length, `${id}: "${one.name}" is told`).toBeGreaterThan(0)
        expect(one.about, `${id}: "${one.name}"`).not.toMatch(/watch it in Simulate/i)
        expect(one.about.trim().length, `${id}: "${one.name}"`).toBeGreaterThan(20)
        // No name is the built-in scenario's, which every document lists after its own.
        expect(one.name).not.toBe(BUILT_IN_SCENARIOS[0].name)
      }
    }
  })
})

describe('ticket-to-pull-request: what it teaches', () => {
  const WEEK = 'A ticket becomes a merged pull request'
  const RED = '…and CI goes red once'

  it('the lead is one ticket that becomes a pull request and merges after one person has read it', () => {
    const result = lead('ticket-to-pull-request', WEEK)
    expect(result.totals).toMatchObject({ started: 1, done: 1, failed: 0, touches: 1 })
    expect(at(result, 'ci').outcomes).toEqual({ passed: 1 })
    expect(at(result, 'reviewer').outcomes).toEqual({ approved: 1 })
    expect(at(result, 'main').finished).toBe(1)
    expect(result.items[0].kinds.map(([, kind]) => kind)).toEqual(['task', 'pull-request'])
    expect(readRun(result, example('ticket-to-pull-request').graph).cases()[0]).toMatchObject({ lead: true, fate: 'done' })
  })

  it('when CI goes red once the failure goes back to the agent, not to a person, and the ticket takes longer and costs more', () => {
    const green = lead('ticket-to-pull-request', WEEK)
    const red = lead('ticket-to-pull-request', RED)
    expect(at(red, 'ci').outcomes).toEqual({ failed: 1, passed: 1 })
    expect(at(red, 'agent').arrived).toBe(2)
    expect(at(red, 'reviewer').outcomes).toEqual({ approved: 1 })
    expect(at(red, 'main').finished).toBe(1)
    // Still one person, once: the red run cost an agent's lap and no one's attention.
    expect(red.totals).toMatchObject({ done: 1, failed: 0, touches: 1 })
    expect(red.ended).toBeGreaterThan(green.ended)
    expect(red.totals.cost).toBeGreaterThan(green.totals.cost)
  })

  it('the agent clones the checkpoint first, in both stories and when no step tells the visit', () => {
    const { doc, graph } = example('ticket-to-pull-request')
    /** The shapes the agent calls, in the order it first calls them. */
    const calls = (result: FactoryRun): string[] => {
      const made = result.spans.filter((span) => span.kind === 'move' && !span.back && doc.edges[span.at]?.source.nodeId === 'n_agent' && graph.links.get(span.at)?.role === 'call')
      return [...new Set(made.map((span) => doc.edges[span.at].target.nodeId.slice(2)))]
    }
    const untold = simulate(graph, BUILT_IN_SCENARIOS[0], { part: 'lead' })
    for (const [name, result] of [[WEEK, lead('ticket-to-pull-request', WEEK)], [RED, lead('ticket-to-pull-request', RED)], ['the built-in day', untold]] as const) {
      expect(calls(result)[0], name).toBe('checkpoint')
      expect(calls(result), name).toEqual(['checkpoint', 'conversation', 'llm_gateway', 'tools'])
    }
    // And it holds a cloud computer for as long as it works.
    const red = lead('ticket-to-pull-request', RED)
    expect(spansAt(red, 'computers', 'work').length).toBeGreaterThan(0)
    expect(at(red, 'computers').cost).toBeGreaterThan(0)
  })

  it('walks the main way by itself as it is drawn: eight model calls through the gateway, six tool calls, two posts', () => {
    const untold = simulate(example('ticket-to-pull-request').graph, BUILT_IN_SCENARIOS[0], { part: 'lead' })
    expect(at(untold, 'llm_gateway').arrived).toBe(8)
    expect(at(untold, 'bedrock').arrived).toBe(8)
    expect(at(untold, 'tools').arrived).toBe(6)
    expect(at(untold, 'conversation').arrived).toBe(2)
    expect(at(untold, 'ci').outcomes).toEqual({ passed: 1 })
    expect(untold.totals.done).toBe(1)
  })

  it('draws the two ways back to the agent on lanes of their own, so "changed" is told from "failed"', () => {
    const { doc } = example('ticket-to-pull-request')
    const lane = (edge: string) => (doc.edges[edge].waypoints ?? []).map((point) => point.z)[0]
    expect(doc.edges.e_ci_to_agent.label).toBe('failed')
    expect(doc.edges.e_reviewer_agent_to_agent.label).toBe('changed')
    expect(Math.abs(lane('e_ci_to_agent') - lane('e_reviewer_agent_to_agent'))).toBeGreaterThanOrEqual(40)
  })

  it('twice the tickets leaves more open: the same agent and the same reviewer get twice the work', () => {
    const drawn = run('ticket-to-pull-request', WEEK)
    const twice = run('ticket-to-pull-request', WEEK, { whatIf: 'Twice the tickets' })
    expect(twice.whatIf).toEqual({ id: whatIf(scenario('ticket-to-pull-request', WEEK), 'Twice the tickets').id, name: 'Twice the tickets' })
    expect(twice.totals.started).toBeGreaterThan(drawn.totals.started * 1.5)
    expect(twice.totals.open).toBeGreaterThan(drawn.totals.open)
    // What is extra waits where the work already waited most: for the one person.
    expect(at(twice, 'reviewer').longestLine).toBeGreaterThan(at(drawn, 'reviewer').longestLine)
    // As drawn the week keeps up and a ticket is typically merged within the working day; with twice the tickets neither holds.
    const { graph } = example('ticket-to-pull-request')
    expect(verdict(drawn, graph, readRun(drawn, graph)).say).toMatch(/^Keeps up/)
    expect(verdict(twice, graph, readRun(twice, graph)).say).toMatch(/^Falls behind at Reviewer/)
    expect(met(drawn, 'leadTime')).toBe(true)
    expect(met(twice, 'leadTime')).toBe(false)
  })

  it('keeps its lesson with other luck: on ten seeds the week keeps up as drawn nearly always, and with twice the tickets it leaves more open every time and mostly falls behind', () => {
    const { graph } = example('ticket-to-pull-request')
    const says = (result: FactoryRun) => verdict(result, graph, readRun(result, graph)).say
    let keepsUp = 0
    let fallsBehind = 0
    for (let seed = 1; seed <= 10; seed++) {
      const drawn = run('ticket-to-pull-request', WEEK, { seed })
      const twice = run('ticket-to-pull-request', WEEK, { whatIf: 'Twice the tickets', seed })
      if (/^Keeps up/.test(says(drawn))) keepsUp++
      if (/^Falls behind at Reviewer/.test(says(twice))) fallsBehind++
      expect(twice.totals.open, `seed ${seed}`).toBeGreaterThan(drawn.totals.open)
      // What 7.4 says is met as drawn is met with other luck too.
      expect(drawn.checks.map((one) => one.passed), `as drawn, seed ${seed}`).toEqual([true, true, true, true])
    }
    // The rate of a review is set so that the week keeps up (7.4's fifth rule): a week of bad luck may still not.
    expect(keepsUp).toBeGreaterThanOrEqual(8)
    expect(fallsBehind).toBeGreaterThan(5)
  })

  it('a second reviewer leaves less open, from the same tickets', () => {
    const drawn = run('ticket-to-pull-request', WEEK)
    const second = run('ticket-to-pull-request', WEEK, { whatIf: 'A second reviewer' })
    expect(second.totals.started).toBe(drawn.totals.started)
    expect(second.totals.open).toBeLessThanOrEqual(drawn.totals.open)
    expect(at(second, 'reviewer').longestLine).toBeLessThanOrEqual(at(drawn, 'reviewer').longestLine)
  })

  it('a slower model changes no luck at CI: the same tickets arrive and CI ends them the same way, but for what the slower week did not get to', () => {
    // What the Shapes table shows of CI pipeline in its row and in its "was" line (16, check 20), on the week as
    // it ships and with other luck.
    for (const seed of [undefined, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const drawn = run('ticket-to-pull-request', WEEK, { seed })
      const slower = run('ticket-to-pull-request', WEEK, { whatIf: 'A slower model', seed })
      const luck = `seed ${seed ?? 'as it ships'}`
      expect(slower.totals.started, luck).toBe(drawn.totals.started)
      const [was, now] = [at(drawn, 'ci'), at(slower, 'ci')]
      // Nothing comes to CI that did not come as drawn, and no outcome is given more often.
      expect(now.arrived, luck).toBeLessThanOrEqual(was.arrived)
      for (const outcome of Object.keys({ ...was.outcomes, ...now.outcomes })) expect(now.outcomes[outcome] ?? 0, `${luck}, ${outcome}`).toBeLessThanOrEqual(was.outcomes[outcome] ?? 0)
      // What is missing is the last few pull requests of the week, which the slower agent had not opened yet.
      expect(was.arrived - now.arrived, luck).toBeLessThanOrEqual(5)
    }
  })

  it('with no human review no person is needed, and nothing waits for one', () => {
    const drawn = run('ticket-to-pull-request', WEEK)
    const none = run('ticket-to-pull-request', WEEK, { whatIf: 'No human review' })
    expect(drawn.totals.touches).toBeGreaterThan(0)
    expect(none.totals.touches).toBe(0)
    expect(at(none, 'reviewer').longestLine).toBeLessThanOrEqual(1)
    expect(none.totals.done).toBeGreaterThanOrEqual(drawn.totals.done)
    // The work still leaves the reviewer by the way "approved" leaves.
    expect(Object.keys(at(none, 'reviewer').outcomes)).toEqual(['approved'])
  })

  it('no human review lets more escape: a person at the gate is worth what they catch', () => {
    // A handful of tickets in a week are flawed, so one week is a matter of luck: ten weeks say it (4.5).
    let escaped = 0
    let escapedWithNoReview = 0
    let caughtByThePerson = 0
    for (let seed = 1; seed <= 10; seed++) {
      const drawn = run('ticket-to-pull-request', WEEK, { seed })
      const none = run('ticket-to-pull-request', WEEK, { whatIf: 'No human review', seed })
      escaped += drawn.totals.escaped
      escapedWithNoReview += none.totals.escaped
      caughtByThePerson += at(drawn, 'reviewer').caught
      expect(at(none, 'reviewer').caught, `seed ${seed}`).toBe(0)
    }
    expect(caughtByThePerson).toBeGreaterThan(0)
    expect(escapedWithNoReview).toBeGreaterThan(escaped)
    // And in the week as it ships.
    expect(run('ticket-to-pull-request', WEEK, { whatIf: 'No human review' }).totals.escaped).toBeGreaterThan(run('ticket-to-pull-request', WEEK).totals.escaped)
  })
})

describe('review-bottleneck: what it teaches', () => {
  const WEEK = 'One pull request in a busy week'
  const ROUTINE = 'A routine change, three reviewer agents'

  it('has six coding agents and two reviewers who work office hours, and as drawn every change is risky', () => {
    const { graph } = example('review-bottleneck')
    expect(graph.stations.get('n_agents')).toMatchObject({ workers: 6, by: 'agent', hours: 'always' })
    expect(graph.stations.get('n_reviewers')).toMatchObject({ workers: 2, by: 'person', hours: 'office' })
    expect(graph.stations.get('n_router')?.outcomes).toEqual({ risky: 1, routine: 0 })
  })

  it('the lead waits for a person and lands; told as routine it goes through the three lanes and no person reads it', () => {
    const risky = lead('review-bottleneck', WEEK)
    expect(risky.totals).toMatchObject({ started: 1, done: 1, failed: 0, touches: 1 })
    expect(at(risky, 'router').outcomes).toEqual({ risky: 1 })
    expect(at(risky, 'reviewers').outcomes).toEqual({ approved: 1 })
    expect(at(risky, 'fan_out')?.arrived ?? 0).toBe(0)

    const routine = lead('review-bottleneck', ROUTINE)
    expect(routine.totals).toMatchObject({ started: 1, done: 1, failed: 0, touches: 0 })
    expect(at(routine, 'router').outcomes).toEqual({ routine: 1 })
    // Each of the three reads it once, at the same time; three parts reach the join and one pull request leaves it.
    const lanes = ['correctness', 'security', 'tests'].map((lane) => spansAt(routine, lane, 'work'))
    expect(lanes.map((spans) => spans.length)).toEqual([1, 1, 1])
    expect(overlap(lanes[0][0], lanes[1][0]) && overlap(lanes[1][0], lanes[2][0])).toBe(true)
    expect(at(routine, 'join')).toMatchObject({ arrived: 3, finished: 1 })
    expect(at(routine, 'merge_queue').arrived).toBe(1)
    expect(at(routine, 'reviewers')?.arrived ?? 0).toBe(0)
    expect(at(routine, 'main').finished).toBe(1)
  })

  it('as drawn it falls behind at the reviewers, and misses what it expects of the week', () => {
    const { graph } = example('review-bottleneck')
    const result = run('review-bottleneck', WEEK)
    expect(result.totals.bottleneck).toBe('n_reviewers')
    // Most of what was started is still open at the end of the week, and nothing went to the reviewer agents.
    expect(result.totals.done).toBeLessThan(result.totals.started / 3)
    expect(at(result, 'router').outcomes.routine ?? 0).toBe(0)
    expect(at(result, 'fan_out')?.arrived ?? 0).toBe(0)
    // The one example whose name is its verdict (7.4, the second rule).
    const said = verdict(result, graph, readRun(result, graph))
    expect(said.kind).toBe('fallsBehind')
    expect(said.at).toBe('n_reviewers')
    expect(said.say).toMatch(/^Falls behind at Reviewers/)
    // Not met as drawn: the longest wait at Reviewers and "Done: over 200". The third is met.
    expect(met(result, 'longestWait')).toBe(false)
    expect(met(result, 'done')).toBe(false)
    expect(met(result, 'escaped')).toBe(true)
  })

  it('six reviewers get more done, from the same tickets, and meet both of the expectations the week misses as drawn', () => {
    const drawn = run('review-bottleneck', WEEK)
    const six = run('review-bottleneck', WEEK, { whatIf: 'Six reviewers' })
    expect(six.totals.started).toBe(drawn.totals.started)
    expect(six.totals.done).toBeGreaterThan(drawn.totals.done)
    expect(at(six, 'reviewers').longestLine).toBeLessThan(at(drawn, 'reviewers').longestLine)
    expect(at(six, 'reviewers').longestWait).toBeLessThan(at(drawn, 'reviewers').longestWait)
    // The lesson (7.4's fifth rule): not met as drawn, met with the what-if.
    expect([met(drawn, 'longestWait'), met(drawn, 'done')]).toEqual([false, false])
    expect([met(six, 'longestWait'), met(six, 'done')]).toEqual([true, true])
  })

  it('every what-if but the one with fewer agents gets more done; only more reviewers or fewer agents shorten the wait for a person enough', () => {
    const tried = (name: string) => run('review-bottleneck', WEEK, { whatIf: name })
    // "Done: over 200" is met with more reviewers and with the reviewer agents, and not by taking agents away.
    expect(['Six reviewers', 'Reviewer agents take the routine ones', 'Two agents at once', 'Nothing goes to people first'].map((name) => met(tried(name), 'done'))).toEqual([true, true, false, true])
    // With the routine ones gone to the reviewer agents the two people still get more than they can read: the
    // wait for them stays as long as the expectation forbids, and with two agents it is short enough.
    expect(met(tried('Reviewer agents take the routine ones'), 'longestWait')).toBe(false)
    expect(met(tried('Two agents at once'), 'longestWait')).toBe(true)
  })

  it('the routine ones reach the three lanes, and some merge through the join with no person in the way', () => {
    const drawn = run('review-bottleneck', WEEK)
    const result = run('review-bottleneck', WEEK, { whatIf: 'Reviewer agents take the routine ones' })
    const routine = at(result, 'router').outcomes.routine ?? 0
    expect(routine).toBeGreaterThan(at(result, 'router').outcomes.risky ?? 0)
    // Every routine change is read by all three at once.
    const split = at(result, 'fan_out').arrived
    expect(split).toBeGreaterThan(0)
    expect(['correctness', 'security', 'tests'].map((lane) => at(result, lane).arrived)).toEqual([split, split, split])
    // Where all three approve it merges by itself: more reaches the main branch than people approved.
    expect(at(result, 'join').outcomes.approved ?? 0).toBeGreaterThan(0)
    expect(at(result, 'main').arrived).toBeGreaterThan(at(result, 'reviewers').outcomes.approved ?? 0)
    expect(result.totals.done).toBeGreaterThan(drawn.totals.done)
    // People see fewer pull requests, with the same two reviewers.
    expect(at(result, 'reviewers').arrived).toBeLessThan(at(drawn, 'reviewers').arrived)
  })

  it('when nothing goes to people first, a person still reads what the three do not all approve', () => {
    const result = run('review-bottleneck', WEEK, { whatIf: 'Nothing goes to people first' })
    // Only the lead is still risky: its story says so, and a lead follows its story in a load too (4.6).
    expect(at(result, 'router').outcomes.risky ?? 0).toBeLessThanOrEqual(1)
    expect(at(result, 'fan_out').arrived).toBe(at(result, 'router').outcomes.routine)
    expect(at(result, 'fan_out').arrived).toBeGreaterThan(1)
    expect(at(result, 'main').arrived).toBeGreaterThan(at(result, 'reviewers').outcomes.approved ?? 0)
  })

  it('keeps its lesson with other luck: on ten seeds the reviewers are the bottleneck as drawn, and six of them meet both of the expectations the week misses as drawn', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const drawn = run('review-bottleneck', WEEK, { seed })
      const six = run('review-bottleneck', WEEK, { whatIf: 'Six reviewers', seed })
      const routine = run('review-bottleneck', WEEK, { whatIf: 'Reviewer agents take the routine ones', seed })
      expect(drawn.totals.bottleneck, `as drawn, seed ${seed}`).toBe('n_reviewers')
      // "Done": not met as drawn, met with six reviewers and with the reviewer agents, whatever the luck ("Other
      // luck" in Simulate). Held to over 300, six reviewers missed it on seeds 5 and 9 of these ten.
      expect(met(drawn, 'done'), `as drawn, seed ${seed}`).toBe(false)
      expect(met(six, 'done'), `six reviewers, seed ${seed}: ${six.totals.done} done`).toBe(true)
      expect(met(routine, 'done'), `reviewer agents take the routine ones, seed ${seed}: ${routine.totals.done} done`).toBe(true)
      expect(six.totals.done, `six reviewers, seed ${seed}`).toBeGreaterThan(drawn.totals.done)
      // The longest wait at Reviewers: not met as drawn, met with six reviewers, and not with the reviewer agents.
      expect(met(drawn, 'longestWait'), `as drawn, seed ${seed}`).toBe(false)
      expect(met(six, 'longestWait'), `six reviewers, seed ${seed}`).toBe(true)
      expect(met(routine, 'longestWait'), `reviewer agents take the routine ones, seed ${seed}`).toBe(false)
    }
  })
})

describe('emails-filtered: what it teaches', () => {
  const DAY = 'Every email, filtered, answered'
  const WEEKEND = 'A reply that waits over the weekend'

  it('the lead is one mail the filter keeps: drafted, approved by a person, sent once', () => {
    const result = lead('emails-filtered', DAY)
    expect(result.totals).toMatchObject({ started: 1, done: 1, failed: 0, dropped: 0, touches: 1 })
    expect(at(result, 'filter').outcomes).toEqual({ kept: 1 })
    expect(at(result, 'owner').outcomes).toEqual({ approved: 1 })
    expect(at(result, 'mail').arrived).toBe(1)
    expect(result.items[0].kinds.map(([, kind]) => kind)).toEqual(['event', 'signal'])
  })

  it('about seven mails in ten are dropped at the filter, and each one kept has an agent run and an approval of its own', () => {
    const result = run('emails-filtered', DAY)
    const { kept, dropped } = at(result, 'filter').outcomes
    expect(dropped / (kept + dropped)).toBeGreaterThan(0.6)
    expect(dropped / (kept + dropped)).toBeLessThan(0.8)
    expect(result.totals.dropped).toBe(dropped)
    // One run and one approval for each mail kept, but for the last few still on their way when the day ends.
    for (const shape of ['agent', 'owner']) {
      expect(at(result, shape).arrived, shape).toBeLessThanOrEqual(kept)
      expect(at(result, shape).arrived, shape).toBeGreaterThan(kept * 0.8)
    }
    expect(result.totals.failed).toBe(0)
  })

  it('in batches a person is needed far less, for the same mail: what it expects of a person is met only in batches', () => {
    const drawn = run('emails-filtered', DAY)
    const batched = run('emails-filtered', DAY, { whatIf: 'In batches of twenty' })
    // The same mail arrives and the same mails are kept: only what happens after the batch differs.
    expect(batched.totals.started).toBe(drawn.totals.started)
    expect(at(batched, 'filter').outcomes).toEqual(at(drawn, 'filter').outcomes)
    expect(batched.totals.touches).toBeLessThan(drawn.totals.touches / 4)
    expect(at(batched, 'agent').arrived).toBeLessThan(at(drawn, 'agent').arrived / 4)
    expect(batched.totals.costPerDone as number).toBeLessThan(drawn.totals.costPerDone as number)
    // What a batch costs: a mail waits until its batch is full or the hour is up, so it is answered later.
    const typical = (result: FactoryRun) => (result.totals.leadTime as { typical: number }).typical
    expect(typical(batched)).toBeGreaterThan(typical(drawn))
    // "Times a person was needed: under 12", met only in batches.
    expect(met(drawn, 'touches')).toBe(false)
    expect(met(batched, 'touches')).toBe(true)
    expect(met(run('emails-filtered', DAY, { whatIf: 'The filter keeps half' }), 'touches')).toBe(false)
    expect(met(run('emails-filtered', DAY, { whatIf: 'Free its place while it waits' }), 'touches')).toBe(false)
  })

  it('when the filter keeps half, more mail reaches the agent and more approvals are asked', () => {
    const drawn = run('emails-filtered', DAY)
    const half = run('emails-filtered', DAY, { whatIf: 'The filter keeps half' })
    expect(half.totals.started).toBe(drawn.totals.started)
    expect(at(half, 'filter').outcomes.kept).toBeGreaterThan(at(drawn, 'filter').outcomes.kept)
    expect(half.totals.touches).toBeGreaterThan(drawn.totals.touches)
  })

  it('a reply asked for on Friday at six waits until Monday, and the agent keeps its computer all weekend unless the ask lets go', () => {
    const drawn = lead('emails-filtered', WEEKEND)
    const letsGo = lead('emails-filtered', WEEKEND, 'Free its place while it waits')
    // The same mail, the same person, the same answer on Monday morning.
    for (const result of [drawn, letsGo]) {
      expect(result.totals).toMatchObject({ started: 1, done: 1, touches: 1 })
      expect(at(result, 'owner').outcomes).toEqual({ approved: 1 })
      // Friday 18:00 to Monday 09:00 is sixty-three hours.
      expect(result.ended).toBeGreaterThan(63 * HOUR)
      expect(result.ended).toBeLessThan(64 * HOUR)
    }
    // "Cost at Cloud computers: under $1": not met as drawn, met when the ask lets go.
    expect(met(drawn, 'cost')).toBe(false)
    expect(met(letsGo, 'cost')).toBe(true)
    expect(at(drawn, 'computers').cost).toBeGreaterThan(at(letsGo, 'computers').cost * 10)
    // As drawn the agent keeps its place, and one computer is in use from Friday evening to Monday morning.
    expect(spansAt(drawn, 'agent', 'hold').filter((span) => span.reason === 'answer')).toHaveLength(0)
    expect(spansAt(drawn, 'computers', 'work').some((unit) => unit.end - unit.start > 60 * HOUR)).toBe(true)
    // With the what-if it waits for the answer holding nothing: no computer is in use while it waits.
    const waits = spansAt(letsGo, 'agent', 'hold').filter((span) => span.reason === 'answer')
    expect(waits).toHaveLength(1)
    expect(waits[0].end - waits[0].start).toBeGreaterThan(60 * HOUR)
    expect(spansAt(letsGo, 'computers', 'work').length).toBeGreaterThan(0)
    for (const unit of spansAt(letsGo, 'computers', 'work')) expect(overlap(unit, waits[0]), 'no computer is held during the wait').toBe(false)
  })
})

describe('alarm-at-night: what it teaches', () => {
  const ALARM = 'An alarm at 2 a.m.'

  it('needs one person, once: the on-call engineer approves and the rollback is told to the team', () => {
    const result = lead('alarm-at-night', ALARM)
    expect(result.totals).toMatchObject({ started: 1, done: 1, failed: 0, touches: 1 })
    expect(at(result, 'on_call').outcomes).toEqual({ approved: 1 })
    expect(at(result, 'policy').outcomes).toEqual({ allowed: 1 })
    expect(at(result, 'channel').finished).toBe(1)
    expect(result.items[0].label).toBe('Checkout errors above 5%')
  })

  it('no computer is held while the lead waits for the approval, and one is with "Keeps its sandbox while it waits"', () => {
    const waitOf = (result: FactoryRun) => spansAt(result, 'agent', 'hold').filter((span) => span.reason === 'answer')
    const drawn = lead('alarm-at-night', ALARM)
    const waits = waitOf(drawn)
    expect(waits).toHaveLength(1)
    // It waits as long as the engineer takes to answer: minutes, not seconds.
    expect(waits[0].end - waits[0].start).toBeGreaterThan(60)
    expect(spansAt(drawn, 'computers', 'work').length).toBeGreaterThan(0)
    for (const unit of spansAt(drawn, 'computers', 'work')) expect(overlap(unit, waits[0]), 'no computer is held during the wait').toBe(false)
    // And the agent is not at work either: its place is free for the next alarm.
    for (const work of spansAt(drawn, 'agent', 'work')) expect(overlap(work, waits[0])).toBe(false)

    // With the what-if the agent keeps its place while the engineer decides, and its sandbox with it.
    const keeps = lead('alarm-at-night', ALARM, 'Keeps its sandbox while it waits')
    expect(waitOf(keeps)).toHaveLength(0)
    const [deciding] = spansAt(keeps, 'on_call', 'work')
    expect(deciding.end - deciding.start).toBeGreaterThan(60)
    expect(spansAt(keeps, 'computers', 'work').some((unit) => unit.start <= deciding.start && unit.end >= deciding.end), 'a computer is held while the engineer decides').toBe(true)
    expect(at(keeps, 'computers').cost).toBeGreaterThan(at(drawn, 'computers').cost)
  })

  it('the storm is thirty alarms at once: every one is handled, and the on-call engineer is asked thirty times', () => {
    const { graph } = example('alarm-at-night')
    const result = run('alarm-at-night', ALARM)
    expect(result.totals).toMatchObject({ started: 30, done: 30, failed: 0, open: 0, touches: 30 })
    expect(at(result, 'agent').longestLine).toBeGreaterThan(20)
    // The lead is the first of them and carries the name; the others are named by their kind and number.
    const cases = readRun(result, graph).cases()
    expect(cases.filter((one) => one.lead).map((one) => one.name)).toEqual(['Checkout errors above 5%'])
    expect(cases.filter((one) => one.name === 'Checkout errors above 5%')).toHaveLength(1)
    expect(verdict(result, graph, readRun(result, graph)).say).toMatch(/^All 30 done/)
  })

  it('when nobody is on call at night the alarms wait for the morning: the slow ones take hours longer', () => {
    const drawn = run('alarm-at-night', ALARM)
    const morning = run('alarm-at-night', ALARM, { whatIf: 'Nobody is on call at night' })
    expect(morning.totals).toMatchObject({ started: 30, done: 30 })
    const slow = (result: FactoryRun) => (result.totals.leadTime as { slow: number }).slow
    expect(slow(morning)).toBeGreaterThan(slow(drawn) + HOUR)
    // Tuesday 02:00 to 09:00 is seven hours: nothing is approved before then.
    expect(lead('alarm-at-night', ALARM, 'Nobody is on call at night').ended).toBeGreaterThan(7 * HOUR)
    // What it expects of the slow ones is met as drawn and not with nobody on call.
    expect(met(drawn, 'leadTimeSlow')).toBe(true)
    expect(met(morning, 'leadTimeSlow')).toBe(false)
    // An agent that keeps its place while the engineer decides makes every later alarm wait for both.
    expect(slow(run('alarm-at-night', ALARM, { whatIf: 'Keeps its sandbox while it waits' }))).toBeGreaterThan(slow(drawn))
  })

  it('sends an incident the policy will not let the agent read to a person, along the way drawn for it', () => {
    const { doc, graph } = example('alarm-at-night')
    // The refused read and its way to the inbox stay in the drawing.
    expect(doc.edges.e_agent_denied).toMatchObject({ source: { nodeId: 'n_agent' }, target: { nodeId: 'n_inbox' }, label: 'denied', factory: { on: 'denied' } })
    const refused = simulate(
      graph,
      { ...scenario('alarm-at-night', ALARM), id: 's_refused', starts: [{ at: { node: 'n_alarm' }, when: 0 }], steps: [], whatIfs: [], expects: [], changes: [{ target: { node: 'n_policy' }, set: { outcomes: { denied: 1 } } }] },
      { part: 'lead' },
    )
    expect(at(refused, 'agent').outcomes).toEqual({ denied: 1 })
    expect(at(refused, 'on_call').arrived).toBe(1)
    expect(refused.totals).toMatchObject({ done: 1, failed: 0 })
    expect(at(refused, 'rollback')?.arrived ?? 0).toBe(0)
  })
})

/* ------------------------------------------------------------------------------------------------------------
 * The second pass of 14.2 (item 4): the figures.
 *
 * Read from the engine on 23 November at 16:45, after its last change of what a run comes
 * to (16:34; ENGINE_VERSION 2), on the luck each scenario ships with. A row is a run as a person reads it in
 * Simulate: the what-if on the stage, the strip's sentence, the card's verdict with the lines under it (10.5;
 * a what-if's run is held against the run as drawn, as the card holds it), and every row of the tab's "What this scenario should reach"
 * with its answer (10.4). The words are the app's own (`runHeadline`, `verdict`, `whatChanged`,
 * `expectations`): a row here is a row there. One number of an example moved since, at 17:37, after the second
 * check of this seat: the review example holds "Done" to over 200 (it was 300); what its runs give is as it was.
 *
 * A figure that moved shows beside the one that is pinned. Moved on purpose (a rule of the engine, a rate, a
 * number of the example): the row follows, and the lead hears the old figure and the new, since 7.4's tables
 * follow the engine (its fifth rule). What each lead comes to, and each load as drawn, is pinned for every
 * example in factory.test.ts (`COMES_TO`), with what the lessons of 7.4 give in bare numbers (`LESSONS`), and
 * the card's verdict of every example's loads and what-ifs in Simulate's verdict.test.ts. The rows below say
 * it of these four as one screen says it, a what-if under the run as drawn; what only they hold is the strip
 * and the answers of "What this scenario should reach" with each what-if.
 * ---------------------------------------------------------------------------------------------------------- */

/** A run as a person reads it in Simulate. Of a lead alone there is no verdict of a line: one piece of work queues for nothing. */
function reads(id: ExampleId, name: string, part: 'lead' | 'load', tried?: string): string {
  const { graph } = example(id)
  const the = scenario(id, name)
  const drawn = run(id, name, { part })
  const result = tried === undefined ? drawn : run(id, name, { part, whatIf: tried })
  const answers = expectations(result, graph).map((one) => `${one.met === true ? 'met' : one.met === false ? 'NOT met' : 'no answer'}: ${one.say}: ${one.answer}`)
  if (part === 'lead') return [tried ?? 'As drawn', runHeadline(result, graph), ...answers].join(' | ')
  const said = verdict(result, graph, readRun(result, graph), tried === undefined ? null : drawn)
  const changed = tried === undefined ? null : whatChanged(result, drawn, graph, { scenario: the, whatIf: whatIf(the, tried) })
  const card = [said.say, said.more, changed].filter((line) => line !== undefined && line !== null).join(' / ')
  return [tried ?? 'As drawn', runHeadline(result, graph), card, ...answers].join(' | ')
}

/** Every row of a scenario: as drawn, then each of its what-ifs in 7.4's order. */
const table = (id: ExampleId, name: string, part: 'lead' | 'load' = 'load'): string[] => [undefined, ...whatIfNames(id, name)].map((tried) => reads(id, name, part, tried))

describe('the figures: what the four examples give as drawn and with each what-if (the second pass of 14.2)', () => {
  it('the numbers the samples owner set (7.4, the fifth rule): the bound of every expectation, and the one rate set so that an example keeps up', () => {
    const bounds = (id: ExampleId, name: string) => scenario(id, name).expects.map((one) => [one.measure, one.is, one.value])
    expect(bounds('ticket-to-pull-request', 'A ticket becomes a merged pull request')).toEqual([
      ['leadTime', 'under', 8 * HOUR],
      ['costPerDone', 'under', 5],
      ['longestWait', 'under', 24 * HOUR],
      ['escaped', 'under', 10],
    ])
    // 7.4 wrote "under 1 day" of the wait: no what-if met it, so the lesson never showed. Under 2 days it is
    // not met as drawn (3.6 days) and met with six reviewers (1.3 days).
    // 7.4 wrote "over 300" of what gets done: six reviewers get 318 done on the luck that ships and missed 300
    // on one luck in four (9 of 40, 99 of 400). Over 200 lies between what a week gets done as drawn (151 at
    // the most on four hundred lucks) and with six reviewers (252 at the least): the second check of this seat.
    expect(bounds('review-bottleneck', 'One pull request in a busy week')).toEqual([
      ['longestWait', 'under', 48 * HOUR],
      ['done', 'over', 200],
      ['escaped', 'under', 20],
    ])
    expect(bounds('emails-filtered', 'Every email, filtered, answered')).toEqual([
      ['touches', 'under', 12],
      ['costPerDone', 'under', 0.5],
    ])
    expect(bounds('emails-filtered', 'A reply that waits over the weekend')).toEqual([['cost', 'under', 1]])
    // 7.4 wrote "under 4 h" of the slow ones: one incident agent takes thirty alarms in turn, and the slow ones
    // take 5.8 h. Under 8 h it is met as drawn and with neither what-if.
    expect(bounds('alarm-at-night', 'An alarm at 2 a.m.')).toEqual([['leadTimeSlow', 'under', 8 * HOUR]])
    // The one rate: a review takes the Reviewer of the ticket example 9 minutes (the concept's usual is 20), so
    // that the week keeps up and twice the tickets do not.
    expect(example('ticket-to-pull-request').graph.stations.get('n_reviewer')).toMatchObject({ takes: 9 * 60, workers: 1, hours: 'office' })
  })

  it('ticket-to-pull-request: the week keeps up and meets all four; twice the tickets fall behind at Reviewer and miss the lead time and the wait', () => {
    expect(table('ticket-to-pull-request', 'A ticket becomes a merged pull request')).toEqual([
      'As drawn | 83 of 90 done, 2.1 h typical, $2.47 each | Keeps up | met: Lead time under 8 h: 2.1 h | met: Cost for each one done under $5: $2.47 | met: Longest wait at Reviewer under 1 day: 19 h | met: Escaped under 10: 3',
      'Twice the tickets | 128 of 175 done, 1 day typical, $3.11 each | Falls behind at Reviewer / 40 a day arrive there, 31 a day leave. / Lead time 1 day, was 2.1 h. | NOT met: Lead time under 8 h: 1 day | met: Cost for each one done under $5: $3.11 | NOT met: Longest wait at Reviewer under 1 day: 1.5 days | met: Escaped under 10: 4',
      'A second reviewer | 86 of 90 done, 1.3 h typical, $2.42 each | Keeps up / Lead time 1.3 h, was 2.1 h. | met: Lead time under 8 h: 1.3 h | met: Cost for each one done under $5: $2.42 | met: Longest wait at Reviewer under 1 day: 16 h | met: Escaped under 10: 3',
      'No human review | 90 of 90 done, 48 min typical, $2.08 each | Keeps up / No person sees the work any more: 5 flawed pieces of work escaped, was 3. | met: Lead time under 8 h: 48 min | met: Cost for each one done under $5: $2.08 | met: Longest wait at Reviewer under 1 day: 0 s | met: Escaped under 10: 5',
      'A slower model | 82 of 90 done, 2.3 h typical, $2.53 each | Keeps up / Lead time 2.3 h, was 2.1 h. | met: Lead time under 8 h: 2.3 h | met: Cost for each one done under $5: $2.53 | met: Longest wait at Reviewer under 1 day: 19 h | met: Escaped under 10: 3',
    ])
  })

  it('review-bottleneck: as drawn it falls behind at Reviewers and misses the wait and "Done"; six reviewers meet both, and the line moves to the coding agents', () => {
    expect(table('review-bottleneck', 'One pull request in a busy week')).toEqual([
      'As drawn | 108 of 704 done, 1.9 days typical, $5.92 each | Falls behind at Reviewers / 4.6 an hour arrive there, 1.2 an hour leave. | NOT met: Longest wait at Reviewers under 2 days: 3.6 days | NOT met: Done over 200: 108 | met: Escaped under 20: 5',
      'Six reviewers | 318 of 704 done, 1.4 days typical, $2.01 each | Falls behind at Coding agents / 8.1 an hour arrive there, 6.1 an hour leave. / 12 flawed pieces of work escaped, was 5. | met: Longest wait at Reviewers under 2 days: 1.3 days | met: Done over 200: 318 | met: Escaped under 20: 12',
      'Reviewer agents take the routine ones | 306 of 704 done, 19 h typical, $2.80 each | Still falls behind at Reviewers / 67 a day arrive there, 25 a day leave. / 12 flawed pieces of work escaped, was 5. | NOT met: Longest wait at Reviewers under 2 days: 3.1 days | met: Done over 200: 306 | met: Escaped under 20: 12',
      'Two agents at once | 97 of 704 done, 2.5 days typical, $2.29 each | Falls behind at Coding agents / 6.6 an hour arrive there, 2.1 an hour leave. / Now Coding agents waits most. | met: Longest wait at Reviewers under 2 days: 1.5 days | NOT met: Done over 200: 97 | met: Escaped under 20: 6',
      'Nothing goes to people first | 433 of 704 done, 20 h typical, $2.30 each | Falls behind at Coding agents / 7.6 an hour arrive there, 6 an hour leave. / 13 flawed pieces of work escaped, was 5. | NOT met: Longest wait at Reviewers under 2 days: 2.2 days | met: Done over 200: 433 | met: Escaped under 20: 13',
    ])
  })

  it('emails-filtered: the day keeps up with every what-if; a person is needed 44 times as drawn and 7 times in batches of twenty, the only row that meets "under 12"', () => {
    expect(table('emails-filtered', 'Every email, filtered, answered')).toEqual([
      'As drawn | 43 of 156 done, 5.5 min typical, $0.48 each | Keeps up | NOT met: Times a person was needed under 12: 44 | met: Cost for each one done under $0.50: $0.48',
      'In batches of twenty | 39 of 156 done, 43 min typical, $0.07 each | Keeps up / Now nothing waits. | met: Times a person was needed under 12: 7 | met: Cost for each one done under $0.50: $0.07',
      'The filter keeps half | 79 of 156 done, 7.3 min typical, $0.47 each | Keeps up / 11 flawed pieces of work escaped, was 6. | NOT met: Times a person was needed under 12: 80 | met: Cost for each one done under $0.50: $0.47',
      'Free its place while it waits | 43 of 156 done, 5.7 min typical, $0.43 each | Keeps up / Same lead time, 89% of the cost. | NOT met: Times a person was needed under 12: 44 | met: Cost for each one done under $0.50: $0.43',
    ])
  })

  it('emails-filtered, a reply that waits over the weekend: the computer it keeps costs $31.52 as drawn and two cents when the ask lets go', () => {
    // One piece of work: the rows are the lead's, as the strip and the tab say them.
    expect(table('emails-filtered', 'A reply that waits over the weekend', 'lead')).toEqual([
      'As drawn | Done in 2.6 days, $31.91 | NOT met: Cost at Cloud computers under $1: $31.52',
      'Free its place while it waits | Done in 2.6 days, $0.41 | met: Cost at Cloud computers under $1: $0.02',
    ])
  })

  it('alarm-at-night: all thirty are done in 6.2 h and the slow ones in 5.8 h; with nobody on call, or a sandbox kept through the wait, the slow ones take longer than the 8 h it expects', () => {
    expect(table('alarm-at-night', 'An alarm at 2 a.m.')).toEqual([
      'As drawn | 30 of 30 done in 6.2 h, $1.02 each | All 30 done in 6.2 h | met: Lead time of the slow ones under 8 h: 5.8 h',
      'Nobody is on call at night | 30 of 30 done in 11 h, $1.02 each | All 30 done in 11 h / Now Inbox waits most. | NOT met: Lead time of the slow ones under 8 h: 11 h',
      'Keeps its sandbox while it waits | 30 of 30 done in 9.9 h, $1.09 each | All 30 done in 9.9 h / Lead time 5 h, was 3 h. | NOT met: Lead time of the slow ones under 8 h: 9 h',
    ])
  })

  /** What a lead comes to, to the second and the cent, as tests 10 and 20 of 4.8 compare two of them. */
  const cameTo = (result: FactoryRun): [seconds: number, cents: number] => [Math.round(result.ended), Math.round(result.totals.cost * 100)]

  it('a story that follows the way the drawing gives takes, to the second, and costs, to the cent, what the same work does untold (4.6, T3): the weekend too, whose figures moved last', () => {
    /** The same lead with no step to tell it; `more` are changes it needs to find the story's way by itself. */
    const untold = (id: ExampleId, name: string, more: ScenarioChange[] = []): FactoryRun => {
      const the = scenario(id, name)
      return simulate(example(id).graph, { ...the, steps: [], changes: [...the.changes, ...more] }, { part: 'lead' })
    }
    // The ticket's first story is test 10 of 4.8, in factory.test.ts. These four tell the way the drawing gives too.
    for (const [id, name] of [
      ['review-bottleneck', 'One pull request in a busy week'],
      ['emails-filtered', 'Every email, filtered, answered'],
      ['emails-filtered', 'A reply that waits over the weekend'],
      ['alarm-at-night', 'An alarm at 2 a.m.'],
    ] as const) {
      const told = lead(id, name)
      expect(told.totals, name).toMatchObject({ started: 1, done: 1 })
      expect(cameTo(told), name).toEqual(cameTo(untold(id, name)))
    }
    // The weekend: Friday 18:00 to Monday 09:02:43 and $31.91, told and untold. It was told in 227,015 s for
    // $31.92 until a told visit made its calls in the order any visit makes them.
    expect(cameTo(lead('emails-filtered', 'A reply that waits over the weekend'))).toEqual([226963, 3191])
    expect(cameTo(untold('emails-filtered', 'A reply that waits over the weekend'))).toEqual([226963, 3191])
    // A story through a split and a join (9.6): the routine change costs told what the same
    // ticket costs untold once the router sends everything to the reviewer agents, and goes the same way.
    const routine = lead('review-bottleneck', 'A routine change, three reviewer agents')
    const byItself = untold('review-bottleneck', 'A routine change, three reviewer agents', whatIf(scenario('review-bottleneck', 'One pull request in a busy week'), 'Nothing goes to people first').changes)
    expect(at(byItself, 'join')).toMatchObject({ arrived: 3, finished: 1 })
    expect(at(byItself, 'reviewers')?.arrived ?? 0).toBe(0)
    expect(cameTo(byItself)).toEqual(cameTo(routine))
    expect(cameTo(routine)).toEqual([4170, 156])
  })

  it('a path kept as a story costs what the path cost (9.6): the lead of each scenario, kept as Shift+7 keeps it and played again', () => {
    for (const id of ['ticket-to-pull-request', 'review-bottleneck', 'emails-filtered', 'alarm-at-night'] as const) {
      const { doc, graph } = example(id)
      for (const the of factoryOf(doc).scenarios) {
        // The path the lead took, red CI, split, join and weekend included, as steps of a story of its own.
        const path = lead(id, the.name)
        const steps = stepsFromRun(doc, graph, path, readRun(path, graph))
        const kept: Scenario = { ...the, id: `${the.id}_kept`, steps }
        expect(steps.length, `${the.name}: the steps kept`).toBeGreaterThan(0)
        expect(checkScenario(graph, kept).map((problem) => problem.code), `${the.name}, kept: every step can happen`).toEqual([])
        expect(cameTo(simulate(graph, kept, { part: 'lead' })), `${the.name}, kept as ${steps.length} steps`).toEqual(cameTo(path))
      }
    }
  })
})
