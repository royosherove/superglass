import { describe, expect, it } from 'vitest'
import { BUILT_IN_SCENARIOS } from '../../model/factory'
import type { ArchDocument, Scenario, ScenarioStep, StepHop } from '../../model/types'
import { linkSpec, startDiagram } from '../../samples/builder'
import { call, handOff, on, relation, uses } from '../../samples/factory/kit'
import { checkScenario, readFactory, readRun, simulate } from '../engine'
import type { Beat, FactoryGraph, RunReader } from '../engine'
import { ticketToPr, toldTicketSteps } from '../engine/testcases'
import { factoryDoc, scenario } from '../engine/testkit'
import { beatOfStep, captionFor, describeStep, hopsInWords, leadOf, readStep, sentenceFor, startCaption, withArticle } from './captions'
import type { StepContext } from './captions'
import { leadCase } from './path'

/**
 * A small factory drawn for the sentences of the design's 4.3: every shape is made from the concept the
 * sentence is about and carries the name the design's example uses.
 */
function sentencesFactory(): ArchDocument {
  const d = startDiagram('Sentences')
  d.layer('main', { name: 'Main', color: '#8a94a6' })
  let column = 0
  const shape = (key: string, concept: string, label?: string): void => {
    d.shape('main', key, { concept, at: [(column % 8) * 240, Math.floor(column / 8) * 240], ...(label === undefined ? {} : { label }) })
    column++
  }
  // The line: a request becomes a pull request, CI passes or fails, three reviewers and a join.
  shape('chat', 'chat-message')
  shape('slack', 'slack')
  shape('chief', 'chief-of-staff')
  shape('coding', 'ephemeral-agent', 'Coding agent')
  shape('bedrock', 'bedrock', 'Bedrock')
  shape('pr', 'pull-request')
  shape('ci', 'ci-pipeline')
  shape('reviewer_agent', 'reviewer-agent')
  shape('correctness', 'reviewer-agent', 'Correctness')
  shape('security', 'reviewer-agent', 'Security')
  shape('tests', 'reviewer-agent', 'Tests')
  shape('join', 'join')
  d.link('chat', 'slack', handOff)
  d.link('slack', 'chief', handOff)
  d.link('chief', 'coding', handOff)
  d.link('coding', 'bedrock', handOff)
  d.link('bedrock', 'pr', linkSpec(handOff, { factory: { carries: 'pull-request' } }))
  d.link('pr', 'ci', handOff)
  d.link('ci', 'reviewer_agent', on('passed'))
  d.link('ci', 'coding', on('failed', 'warn'))
  d.link('pr', 'correctness', handOff)
  d.link('pr', 'security', handOff)
  d.link('pr', 'tests', handOff)
  d.link('correctness', 'join', handOff)
  d.link('security', 'join', handOff)
  d.link('tests', 'join', handOff)
  // What an agent reaches for.
  shape('agent', 'agent')
  shape('inbox', 'inbox')
  shape('loop', 'agent-loop')
  shape('gateway', 'llm-gateway')
  shape('model', 'bedrock', 'Bedrock')
  shape('mail', 'agent', 'Mail agent')
  shape('folder', 'folder', 'Customer folder')
  shape('memory', 'long-term-memory')
  shape('tool_call', 'tool-call')
  shape('mcp', 'mcp-server')
  shape('conversation', 'conversation')
  shape('asks', 'inbox')
  shape('approver', 'reviewer', 'Approver')
  shape('traces', 'traces')
  shape('webhook', 'webhook')
  shape('always_on', 'agent', 'Always-on agent')
  shape('sub_agent', 'agent', 'Sub-agent')
  shape('computer', 'computer')
  d.link('agent', 'inbox', linkSpec(handOff, { factory: { carries: 'approval' } }))
  d.link('loop', 'gateway', call)
  d.link('gateway', 'model', call)
  d.link('agent', 'model', call)
  d.link('mail', 'folder', call)
  d.link('agent', 'memory', linkSpec(call, { factory: { carries: 'memory' } }))
  d.link('tool_call', 'mcp', call)
  d.link('coding', 'conversation', call)
  d.link('mail', 'asks', call)
  d.link('asks', 'approver', handOff)
  d.link('agent', 'traces', call)
  d.link('webhook', 'always_on', handOff)
  d.link('agent', 'sub_agent', call)
  d.link('agent', 'computer', uses)
  d.link('mail', 'traces', relation)
  // Inside the coding agent.
  const inner = d.diagram('inside', 'Inside an agent')
  inner.layer('main', { name: 'Agent', color: '#8a94a6' })
  inner.shape('main', 'in', { concept: 'chat-message', at: [0, 0] })
  inner.shape('main', 'guard', { concept: 'guardrail', at: [240, 0] })
  inner.link('in', 'guard', handOff)
  d.explode('coding', 'inside')
  return d.build()
}

const doc = sentencesFactory()
const graph = readFactory(doc)
const hop = (key: string): StepHop => ({ edge: `e_${key}` })
const say = (keys: string | readonly string[], context: StepContext): string => describeStep(doc, graph, (typeof keys === 'string' ? [keys] : keys).map(hop), context)
const same = (kind: string, more: Partial<StepContext> = {}): StepContext => ({ before: kind, after: kind, ...more })

describe('describeStep: every sentence of 9.6, word for word', () => {
  it('the first hop, out of a source', () => {
    expect(say('chat_to_slack', same('request', { first: true }))).toBe('A request comes in at Chat message and goes to Slack.')
    expect(say('webhook_to_always_on', same('event', { first: true }))).toBe('An event comes in at Webhook and goes to Always-on agent.')
  })

  it('a hand-off, the kind stays', () => {
    expect(say('slack_to_chief', same('request'))).toBe('Slack hands the request to Chief of staff.')
  })

  it('a hand-off, the kind changes on it', () => {
    expect(say('bedrock_to_pr', { before: 'request', after: 'pull-request' })).toBe('Bedrock hands it on to Pull request, as a pull request.')
    expect(say('slack_to_chief', { before: 'request', after: 'incident' })).toBe('Slack hands it on to Chief of staff, as an incident.')
  })

  it('a hand-off taken on a good or plain outcome', () => {
    expect(say('ci_to_reviewer_agent', same('pull-request'))).toBe('Passed at CI pipeline. The pull request goes on to Reviewer agent.')
  })

  it('a hand-off taken on a warn or bad outcome: back to where the work has been, else just to', () => {
    expect(say('ci_to_coding', same('pull-request', { been: true }))).toBe('Failed at CI pipeline. The pull request goes back to Coding agent.')
    expect(say('ci_to_coding', same('pull-request'))).toBe('Failed at CI pipeline. The pull request goes to Coding agent.')
  })

  it('into a waiting place', () => {
    expect(say('agent_to_inbox', { before: 'task', after: 'approval' })).toBe('Agent puts the approval request in Inbox, where it waits.')
  })

  it('a call to a gateway in front of a model', () => {
    expect(say('loop_to_gateway', same('model-call'))).toBe('Agent loop asks a model, through LLM gateway.')
  })

  it('a call to a model: passed on after a call, else asked', () => {
    expect(say('gateway_to_model', same('model-call', { passedOn: true }))).toBe('LLM gateway passes the call on to Bedrock.')
    expect(say('agent_to_model', same('model-call'))).toBe('Agent asks Bedrock.')
  })

  it('a call that carries a context read', () => {
    expect(say('mail_to_folder', same('context'))).toBe('Mail agent reads from Customer folder.')
  })

  it('a call that carries a memory write', () => {
    expect(say('agent_to_memory', same('memory'))).toBe('Agent writes to Long-term memory.')
  })

  it('a call to a tool, an extension, an environment or a gate', () => {
    expect(say('tool_call_to_mcp', same('tool-call'))).toBe('Tool call uses MCP server.')
  })

  it('a call to a channel', () => {
    expect(say('coding_to_conversation', same('message'))).toBe('Coding agent posts to Conversation.')
  })

  it('a call to an inbox or a person', () => {
    expect(say('mail_to_asks', same('approval'))).toBe('Mail agent asks Inbox and waits for an answer.')
  })

  it('a hand-off out of a waiting place that holds a call', () => {
    expect(say('asks_to_approver', same('approval'))).toBe('Approver picks it up from Inbox.')
    expect(say('asks_to_approver', same('approval', { passedOn: true }))).toBe('Approver picks it up from Inbox.')
  })

  it('a call to traces or an audit log', () => {
    expect(say('agent_to_traces', same('trace'))).toBe('Agent leaves a record in Traces.')
  })

  it('a split', () => {
    expect(say(['pr_to_correctness', 'pr_to_security', 'pr_to_tests'], same('pull-request'))).toBe('Pull request goes three ways: to Correctness, Security and Tests.')
    expect(say(['pr_to_correctness', 'pr_to_tests'], same('pull-request'))).toBe('Pull request goes two ways: to Correctness and Tests.')
  })

  it('a join', () => {
    expect(say(['correctness_to_join', 'security_to_join', 'tests_to_join'], same('pull-request'))).toBe('The parts come together at Join.')
  })

  it('the first step inside a shape', () => {
    const inside: StepHop = { edge: 'e_inside_in_to_guard', diagram: 'g_inside' }
    expect(describeStep(doc, graph, [inside], same('request', { inside: 'Coding agent' }))).toBe('Inside Coding agent: Chat message hands the request to Guardrail.')
    expect(describeStep(doc, graph, [inside], same('request'))).toBe('Chat message hands the request to Guardrail.')
  })
})

describe('describeStep: what the table leaves open', () => {
  it('says nothing for no hops, a connector that is gone, and a connector nothing travels along', () => {
    expect(describeStep(doc, graph, [], same('request'))).toBe('')
    expect(say('nowhere_to_nothing', same('request'))).toBe('')
    expect(say('agent_to_computer', same('task'))).toBe('')
    expect(say('mail_to_traces', same('task'))).toBe('')
    expect(describeStep(doc, graph, [{ edge: 'e_chat_to_slack', diagram: 'g_inside' }], same('request'))).toBe('')
  })

  it('tells the hops that are still there when one of several is gone', () => {
    expect(say(['nowhere_to_nothing', 'slack_to_chief'], same('request'))).toBe('Slack hands the request to Chief of staff.')
  })

  it('a hand-off taken against its arrow leaves the shape it points at, and asks for no outcome', () => {
    expect(describeStep(doc, graph, [{ edge: 'e_ci_to_coding', back: true }], same('pull-request'))).toBe('Coding agent hands the pull request to CI pipeline.')
  })

  it('says that the kind changes and that the work waits on the first hop and on an outcome too', () => {
    expect(say('chat_to_slack', { before: 'request', after: 'task', first: true })).toBe('A request comes in at Chat message and goes to Slack, as a task.')
    expect(say('ci_to_reviewer_agent', { before: 'pull-request', after: 'release' })).toBe('Passed at CI pipeline. The pull request goes on to Reviewer agent, as a release.')
    expect(say('agent_to_inbox', { before: 'task', after: 'approval', first: true })).toBe('A task comes in at Agent and goes to Inbox, as an approval request, where it waits.')
  })

  it('goes on on a good or plain outcome also when the work has been there: going back is for what went wrong', () => {
    expect(say('ci_to_reviewer_agent', same('pull-request', { been: true }))).toBe('Passed at CI pipeline. The pull request goes on to Reviewer agent.')
    expect(say('ci_to_reviewer_agent', same('pull-request'))).toBe('Passed at CI pipeline. The pull request goes on to Reviewer agent.')
    expect(say('ci_to_coding', same('pull-request', { been: true }))).toBe('Failed at CI pipeline. The pull request goes back to Coding agent.')
    expect(say('ci_to_coding', same('pull-request'))).toBe('Failed at CI pipeline. The pull request goes to Coding agent.')
  })

  it('a hand-off out of a waiting place that work was handed to is an ordinary hand-off', () => {
    const d = startDiagram('Queue')
    d.layer('main', { name: 'Main', color: '#8a94a6' })
    d.shape('main', 'ticket', { concept: 'new-ticket', at: [0, 0] })
    d.shape('main', 'queue', { concept: 'work-queue', at: [240, 0] })
    d.shape('main', 'worker', { concept: 'agent', label: 'Worker', at: [480, 0] })
    d.link('ticket', 'queue', handOff)
    d.link('queue', 'worker', handOff)
    const queue = d.build()
    const queueGraph = readFactory(queue)
    const label = queueGraph.stations.get('n_queue')?.label
    expect(describeStep(queue, queueGraph, [{ edge: 'e_queue_to_worker' }], same('task'))).toBe(`${label} hands the task to Worker.`)
    expect(describeStep(queue, queueGraph, [{ edge: 'e_ticket_to_queue' }], same('task'))).toBe(`New ticket puts the task in ${label}, where it waits.`)
  })

  it('a call to anything else is asked, or passed on', () => {
    expect(say('agent_to_sub_agent', same('task'))).toBe('Agent asks Sub-agent.')
    expect(say('agent_to_sub_agent', same('task', { passedOn: true }))).toBe('Agent passes the call on to Sub-agent.')
  })

  it('names a kind nobody knows as a task, and a kind of the document by its name', () => {
    expect(say('slack_to_chief', same('no-such-kind'))).toBe('Slack hands the task to Chief of staff.')
    const own: ArchDocument = { ...doc, factory: { scenarios: [], kinds: [{ id: 'tax-form', name: 'tax form', color: '#ffffff', glyph: 'file' }], office: { from: 9, to: 17, weekends: false }, kept: [] } }
    expect(describeStep(own, readFactory(own), [hop('slack_to_chief')], same('tax-form'))).toBe('Slack hands the tax form to Chief of staff.')
  })
})

describe('withArticle: "a" or "an" by how the kind is said', () => {
  const article = (noun: string): string => withArticle(noun).split(' ')[0]

  it('ordinary names', () => {
    for (const noun of ['request', 'task', 'pull request', 'model call', 'tool call', 'message', 'tax form', 'user story', 'unit test', 'one-off job', 'European order', 'usage report']) expect(`${article(noun)} ${noun}`).toBe(`a ${noun}`)
    for (const noun of ['event', 'incident', 'approval request', 'alert', 'email', 'hour log', 'honest review', 'heirloom', 'umbrella policy', 'unassigned ticket', 'unused branch', 'update']) expect(`${article(noun)} ${noun}`).toBe(`an ${noun}`)
  })

  it('letters said one by one: U is said "you"', () => {
    for (const noun of ['URL', 'UI change', 'USB stick', 'PDF', 'JSON file', 'B2B order', 'u-turn', 't-shirt']) expect(`${article(noun)} ${noun}`).toBe(`a ${noun}`)
    for (const noun of ['MCP call', 'SQL query', 'FAQ', 'NDA', 'LLM call', 'API call', 'HTTP request', 'S3 object', 'x-ray', 'X-ray', 'e-mail', 'A/B test']) expect(`${article(noun)} ${noun}`).toBe(`an ${noun}`)
  })

  it('an acronym that is said as a word goes by its first sound', () => {
    for (const noun of ['RAG query', 'REST call', 'LAN party', 'NASA order']) expect(`${article(noun)} ${noun}`).toBe(`a ${noun}`)
  })

  it('numbers: eight, eleven and eighteen take "an"', () => {
    for (const noun of ['8-hour shift', '80% job', '800-token call', '8,000-token call', '11th try', '18-month plan', '18,000-token call']) expect(`${article(noun)} ${noun}`).toBe(`an ${noun}`)
    for (const noun of ['1-hour shift', '12-hour shift', '180-day plan', '110% job', '1,800-token call', '24-hour shift', '7-day plan']) expect(`${article(noun)} ${noun}`).toBe(`a ${noun}`)
  })

  it('in a sentence: the first hop and a change of kind', () => {
    const kinds = ['URL', 'UI change', 'x-ray', '8-hour shift'].map((name, index) => ({ id: `k${index}`, name, color: '#ffffff', glyph: 'file' }))
    const own: ArchDocument = { ...doc, factory: { scenarios: [], kinds, office: { from: 9, to: 17, weekends: false }, kept: [] } }
    const g = readFactory(own)
    const first = (kind: string): string => describeStep(own, g, [hop('chat_to_slack')], { before: kind, after: kind, first: true })
    const becomes = (kind: string): string => describeStep(own, g, [hop('slack_to_chief')], { before: 'request', after: kind })
    expect(first('k0')).toBe('A URL comes in at Chat message and goes to Slack.')
    expect(first('k1')).toBe('A UI change comes in at Chat message and goes to Slack.')
    expect(first('k2')).toBe('An x-ray comes in at Chat message and goes to Slack.')
    expect(first('k3')).toBe('An 8-hour shift comes in at Chat message and goes to Slack.')
    expect(becomes('k0')).toBe('Slack hands it on to Chief of staff, as a URL.')
    expect(becomes('k2')).toBe('Slack hands it on to Chief of staff, as an x-ray.')
  })
})

/* ------------------------------------------------------------------ captions of a run */

interface Told {
  doc: ArchDocument
  graph: FactoryGraph
  scenario: Scenario
  run: ReturnType<typeof simulate>
  reader: RunReader
  beats: readonly Beat[]
}

function tell(document: ArchDocument, told: Scenario, calls: 'grouped' | 'each' = 'grouped', part?: 'lead'): Told {
  const g = readFactory(document)
  const run = simulate(g, told, part ? { part } : undefined)
  const reader = readRun(run, g)
  return { doc: document, graph: g, scenario: told, run, reader, beats: reader.beats({ calls }) }
}

/** The path the work finds by itself: the lead of the one built-in scenario, alone, as Build and Story play it (2.3). */
const walkOf = (document: ArchDocument, calls: 'grouped' | 'each' = 'grouped'): Told => tell(document, BUILT_IN_SCENARIOS[0], calls, 'lead')

function toldTicket(steps: ScenarioStep[] = toldTicketSteps): Told {
  const spec = ticketToPr()
  return tell(factoryDoc(spec.shapes, spec.connectors), scenario({ steps }))
}

const captionOf = (t: Told, beat: Beat): ReturnType<typeof captionFor> => captionFor(t.doc, t.graph, t.run, t.scenario, beat, { reader: t.reader, beats: t.beats })
/** The beat that tells a step. */
const beatFor = (t: Told, step: string): Beat => t.beats.find((beat) => beat.steps.includes(step)) as Beat
/** A step as a beat of its own, whether or not the engine told it with the step before it (4.6). */
const alone = (t: Told, step: string): Beat => beatOfStep(t.run, t.graph, beatFor(t, step), step)
const sentence = (t: Told, step: string): string => sentenceFor(t.doc, t.graph, t.run, t.reader, t.scenario, step)

/** The sentences Story writes for the fourteen steps of the told ticket, one for each step. */
const TICKET_SENTENCES = [
  'A task comes in at ticket and goes to agent.',
  'agent posts to conversation.',
  'agent asks a model, through gateway.',
  'gateway passes the call on to model.',
  'agent uses tools.',
  // The two hops through pr fall in one instant: the kind changes on the first of them, as the tile does.
  'agent hands it on to pr, as a pull request.',
  'pr hands the pull request to ci.',
  'Failed at ci. The pull request goes back to agent.',
  'agent hands the pull request to pr.',
  'pr hands the pull request to ci.',
  'Passed at ci. The pull request goes on to reviewerAgent.',
  'Approved at reviewerAgent. The pull request goes on to reviewer.',
  'Approved at reviewer. The pull request goes on to merge.',
  'merge hands the pull request to production.',
]

describe('captionFor: a told step', () => {
  const t = toldTicket()

  it('says what the step says, and has a title only when the step has one', () => {
    // Every step has a caption, so every step has a beat of its own.
    expect(t.beats).toHaveLength(toldTicketSteps.length)
    t.beats.forEach((beat, index) => {
      const caption = captionOf(t, beat)
      expect(caption.text).toBe(toldTicketSteps[index].say.trim())
      expect(caption.title).toBeUndefined()
    })
    const titled = toldTicket(toldTicketSteps.map((step, index) => (index % 2 === 0 ? { ...step, title: ` Stop ${index + 1} ` } : step)))
    titled.beats.forEach((beat, index) => {
      const caption = captionOf(titled, beat)
      expect(caption.title).toBe(index % 2 === 0 ? `Stop ${index + 1}` : undefined)
      expect(caption.text).toBe(toldTicketSteps[index].say.trim())
    })
  })

  it('carries the tone of the outcome the step leaves on, plain for none', () => {
    const tone = (id: string): string => captionOf(t, beatFor(t, id)).tone
    expect(tone('s8')).toBe('bad') // CI is red: the connector asks for failed
    expect(tone('s11')).toBe('good') // passed
    expect(tone('s13')).toBe('good') // approved
    expect(tone('s1')).toBe('plain')
    expect(tone('s3')).toBe('plain')
    // Without the reader the tone is still what the connector asks for.
    expect(captionFor(t.doc, t.graph, t.run, t.scenario, t.beats[7]).tone).toBe('bad')
  })

  it('reads the words from the scenario it is given, so that what is typed shows at once', () => {
    const typed: Scenario = { ...t.scenario, steps: t.scenario.steps.map((step) => (step.id === 's7' ? { ...step, say: 'CI wakes up.', title: 'CI' } : step)) }
    const caption = captionFor(t.doc, t.graph, t.run, typed, t.beats[6], { reader: t.reader, beats: t.beats })
    expect(caption).toEqual({ title: 'CI', text: 'CI wakes up.', tone: 'plain' })
  })

  it('shows a draft of the step in place of the document, and of no other step', () => {
    const draft = { step: 's7', say: 'Typing…', title: 'Draft' }
    expect(captionFor(t.doc, t.graph, t.run, t.scenario, t.beats[6], { draft })).toEqual({ title: 'Draft', text: 'Typing…', tone: 'plain' })
    expect(captionFor(t.doc, t.graph, t.run, t.scenario, t.beats[5], { draft }).text).toBe(toldTicketSteps[5].say)
    // A caption typed away is the sentence Story writes, as the document would then have it.
    expect(captionFor(t.doc, t.graph, t.run, t.scenario, t.beats[5], { draft: { step: 's6', say: '' } }).text).toBe('agent hands it on to pr, as a pull request.')
    expect(captionFor(t.doc, t.graph, t.run, t.scenario, t.beats[6], { draft: { step: 's7', say: '' } }).text).toBe('pr hands the pull request to ci.')
  })

  it('writes the sentence itself for a step with no caption, with what the run knows about it', () => {
    const blank = toldTicket(toldTicketSteps.map((step) => ({ ...step, say: '' })))
    // One sentence for each step, however the steps are told.
    expect(toldTicketSteps.map((step) => sentence(blank, step.id))).toEqual(TICKET_SENTENCES)
    toldTicketSteps.forEach((step, index) => {
      // As a beat of its own a step shows that sentence, with the reader and the beats and without them.
      const own = alone(blank, step.id)
      expect(own.steps).toEqual([step.id])
      expect(captionOf(blank, own).text).toBe(TICKET_SENTENCES[index])
      expect(captionFor(blank.doc, blank.graph, blank.run, blank.scenario, own).text).toBe(TICKET_SENTENCES[index])
    })
    // A beat as the engine gives it shows the sentence of its first step, and no more than that.
    for (const beat of blank.beats) {
      const first = toldTicketSteps.findIndex((step) => step.id === beat.steps[0])
      expect(captionOf(blank, beat).text).toBe(TICKET_SENTENCES[first])
      expect(captionFor(blank.doc, blank.graph, blank.run, blank.scenario, beat).text).toBe(TICKET_SENTENCES[first])
    }
  })

  it('still shows the caption of a step that cannot happen, and writes one from the drawing when it has none', () => {
    const steps: ScenarioStep[] = [toldTicketSteps[0], { id: 'lost', hops: [{ edge: 'e13' }], say: '' }, { id: 'note', hops: [{ edge: 'e15' }], say: 'It ships anyway.' }]
    const broken = toldTicket(steps)
    expect(checkScenario(broken.graph, broken.scenario).map((problem) => problem.code)).toContain('stepCannotHappen')
    const lost = alone(broken, 'lost')
    expect(lost.moves).toHaveLength(0)
    expect(captionOf(broken, lost)).toEqual({ text: 'Approved at reviewer. The task goes on to merge.', tone: 'plain' })
    expect(sentence(broken, 'lost')).toBe('Approved at reviewer. The task goes on to merge.')
    expect(captionOf(broken, beatFor(broken, 'note')).text).toBe('It ships anyway.')
  })

  it('falls back on the words the run was made with when the document no longer holds the step', () => {
    const without: Scenario = { ...t.scenario, steps: t.scenario.steps.filter((step) => step.id !== 's7') }
    expect(captionFor(t.doc, t.graph, t.run, without, t.beats[6]).text).toBe(toldTicketSteps[6].say)
  })

  it('a caption with nothing moving is what it says, and nothing when it says nothing', () => {
    const steps: ScenarioStep[] = [{ id: 'c1', hops: [], say: 'Someone asks.', title: 'Before' }, toldTicketSteps[0], { id: 'c2', hops: [], say: '' }]
    const noted = toldTicket(steps)
    // A caption with no hops never folds: it has a beat of its own, also when it says nothing.
    expect(noted.beats.map((beat) => beat.steps)).toEqual([['c1'], ['s1'], ['c2']])
    expect(captionOf(noted, noted.beats[0])).toEqual({ title: 'Before', text: 'Someone asks.', tone: 'plain' })
    expect(captionOf(noted, noted.beats[2])).toEqual({ text: '', tone: 'plain' })
    expect(sentence(noted, 'c1')).toBe('')
    expect(sentence(noted, 'c2')).toBe('')
    // The first hop is still the first hop when a caption comes before it.
    const blank = toldTicket([steps[0], { ...toldTicketSteps[0], say: '' }])
    expect(sentence(blank, 's1')).toBe('A task comes in at ticket and goes to agent.')
    expect(captionOf(blank, alone(blank, 's1')).text).toBe('A task comes in at ticket and goes to agent.')
    expect(captionFor(blank.doc, blank.graph, blank.run, blank.scenario, alone(blank, 's1')).text).toBe('A task comes in at ticket and goes to agent.')
  })
})

describe('steps told together (4.6): one caption for the beat, a sentence for each step', () => {
  // The gateway's call to the model, and the way back from the agent to CI, have given their captions up.
  const GONE = ['s4', 's9', 's10']
  const steps = toldTicketSteps.map((step) => (GONE.includes(step.id) ? { ...step, say: '' } : step))
  // The beats are the engine's own: its reader folds a step that has hops and no caption into the beat of the step before it.
  const t = toldTicket(steps)

  it('eleven stops tell fourteen steps, on the beats the engine folds', () => {
    expect(t.beats).toHaveLength(11)
    expect(t.beats.map((beat) => beat.steps)).toEqual([['s1'], ['s2'], ['s3', 's4'], ['s5'], ['s6'], ['s7'], ['s8', 's9', 's10'], ['s11'], ['s12'], ['s13'], ['s14']])
    // Every move of the record that a step made is in the beat that tells the step.
    for (const beat of t.beats) {
      for (const id of beat.moves) {
        const step = t.run.spans[id].step
        if (step !== undefined) expect(beat.steps).toContain(step)
      }
    }
  })

  it('the caption of the beat is its first step\'s alone', () => {
    expect(captionOf(t, beatFor(t, 's3'))).toEqual({ text: 'It asks the model,  through the gateway.'.trim(), tone: 'plain' })
    expect(captionOf(t, beatFor(t, 's8')).text).toBe('CI is red: the failure goes back to the agent.')
    for (const beat of t.beats) {
      const first = steps.find((step) => step.id === beat.steps[0]) as ScenarioStep
      expect(captionOf(t, beat).text).toBe(first.say.trim())
      expect(captionFor(t.doc, t.graph, t.run, t.scenario, beat).text).toBe(first.say.trim())
    }
    // A title is the first step's too, never one of a step told with it.
    const titled: Scenario = { ...t.scenario, steps: steps.map((step) => (step.id === 's9' ? { ...step, title: 'A fix' } : step.id === 's3' ? { ...step, title: 'A model' } : step)) }
    expect(captionFor(t.doc, t.graph, t.run, titled, beatFor(t, 's8')).title).toBeUndefined()
    expect(captionFor(t.doc, t.graph, t.run, titled, beatFor(t, 's3')).title).toBe('A model')
  })

  it('the failure told together with the way back keeps its tone', () => {
    expect(captionOf(t, beatFor(t, 's8')).tone).toBe('bad')
    expect(captionOf(t, beatFor(t, 's3')).tone).toBe('plain')
    expect(captionFor(t.doc, t.graph, t.run, t.scenario, beatFor(t, 's8')).tone).toBe('bad')
  })

  it('sentenceFor writes the sentence of each step, its own and not the first step\'s', () => {
    expect(steps.map((step) => sentence(t, step.id))).toEqual(TICKET_SENTENCES)
    expect(sentence(t, 's4')).toBe('gateway passes the call on to model.')
    expect(sentence(t, 's4')).not.toBe(sentence(t, 's3'))
    expect(sentence(t, 's9')).toBe('agent hands the pull request to pr.')
    expect(sentence(t, 's10')).toBe('pr hands the pull request to ci.')
    // A step the scenario does not have, and one whose connector is gone, have no sentence.
    expect(sentence(t, 'no-such-step')).toBe('')
    const gone: Scenario = { ...t.scenario, steps: steps.map((step) => (step.id === 's9' ? { ...step, hops: [{ edge: 'no-such-connector' }] } : step)) }
    expect(sentenceFor(t.doc, t.graph, t.run, t.reader, gone, 's9')).toBe('')
  })

  it('sentenceFor writes a step the run does not tell from the drawing, as the work is at its end', () => {
    const more: Scenario = { ...t.scenario, steps: [...steps, { id: 'new', hops: [{ edge: 'e15' }], say: '' }] }
    expect(t.beats.some((beat) => beat.steps.includes('new'))).toBe(false)
    expect(sentenceFor(t.doc, t.graph, t.run, t.reader, more, 'new')).toBe('merge hands the pull request to production.')
  })

  it('only the first step of a beat falls back on the written sentence', () => {
    const folded = toldTicket(toldTicketSteps.map((step, index) => (index < 2 ? { ...step, say: '' } : step)))
    expect(folded.beats[0].steps).toEqual(['s1', 's2'])
    expect(captionOf(folded, folded.beats[0])).toEqual({ text: 'A task comes in at ticket and goes to agent.', tone: 'plain' })
    expect(captionFor(folded.doc, folded.graph, folded.run, folded.scenario, folded.beats[0]).text).toBe('A task comes in at ticket and goes to agent.')
  })

  it('a draft shows for the first step of the beat, and not for a step told with it', () => {
    const beat = beatFor(t, 's3')
    expect(captionFor(t.doc, t.graph, t.run, t.scenario, beat, { draft: { step: 's4', say: 'Typing in a folded step' } }).text).toBe('It asks the model,  through the gateway.'.trim())
    expect(captionFor(t.doc, t.graph, t.run, t.scenario, beat, { draft: { step: 's3', say: 'Typing' } }).text).toBe('Typing')
    // Typed away, the first step's caption is its own written sentence: not the two joined.
    expect(captionFor(t.doc, t.graph, t.run, t.scenario, beat, { draft: { step: 's3', say: '' } }).text).toBe('agent asks a model, through gateway.')
  })

  it('readStep reads such a beat as one stop: the hops of each step in order, where it ends, the outcome it leaves on', () => {
    const back = readStep(t.run, t.graph, beatFor(t, 's8'), t.reader)
    expect(back.hops.map((hop) => hop.link.edgeId)).toEqual(['e10', 'e7', 'e8'])
    expect(back.hop?.link.edgeId).toBe('e10')
    expect(back.last?.link.edgeId).toBe('e8')
    expect(back).toMatchObject({ outcome: 'failed', before: 'pull-request', after: 'pull-request' })
    expect(back.outcomeAt?.id).toBe('ci')
    const asked = readStep(t.run, t.graph, beatFor(t, 's3'), t.reader)
    expect(asked.hops.map((hop) => hop.link.edgeId)).toEqual(['e4', 'e5'])
    expect(asked.calls).toBeGreaterThanOrEqual(2)
    // A beat of one step ends on the hop it begins with.
    const one = readStep(t.run, t.graph, beatFor(t, 's6'), t.reader)
    expect(one.last).toBe(one.hop)
    expect(one.hops).toHaveLength(1)
  })

  it('beatOfStep gives the part of one step: its moves, and what they touch', () => {
    const beat = beatFor(t, 's8')
    const fix = beatOfStep(t.run, t.graph, beat, 's9')
    expect(fix).toMatchObject({ index: beat.index, step: 's9', steps: ['s9'], scope: '', nodes: ['agent', 'pr'], edges: ['e7'] })
    expect(fix.moves.length).toBeGreaterThan(0)
    for (const id of fix.moves) expect(t.run.spans[id].step).toBe('s9')
    expect(readStep(t.run, t.graph, fix, t.reader)).toMatchObject({ outcome: '', before: 'pull-request', after: 'pull-request' })
    // The beat itself when it tells that step alone; nothing of a step it does not tell.
    expect(beatOfStep(t.run, t.graph, beatFor(t, 's6'), 's6')).toBe(beatFor(t, 's6'))
    expect(beatOfStep(t.run, t.graph, beat, 's1').moves).toEqual([])
  })
})

describe('hopsInWords', () => {
  it('says a hop, a split and a join from the drawing', () => {
    expect(hopsInWords(graph, [hop('coding_to_conversation')])).toBe('Coding agent to Conversation')
    expect(hopsInWords(graph, [hop('pr_to_correctness'), hop('pr_to_security'), hop('pr_to_tests')])).toBe('Pull request to Correctness, Security and Tests')
    expect(hopsInWords(graph, [hop('correctness_to_join'), hop('security_to_join'), hop('tests_to_join')])).toBe('Correctness, Security and Tests to Join')
    expect(hopsInWords(graph, [hop('chat_to_slack'), hop('pr_to_ci')])).toBe('Chat message to Slack; Pull request to CI pipeline')
    expect(hopsInWords(graph, [{ edge: 'e_ci_to_coding', back: true }])).toBe('Coding agent to CI pipeline')
  })

  it('says nothing for no hops, a connector that is gone and one nothing travels along', () => {
    expect(hopsInWords(graph, [])).toBe('')
    expect(hopsInWords(graph, [hop('nowhere_to_nothing')])).toBe('')
    expect(hopsInWords(graph, [hop('agent_to_computer')])).toBe('')
    expect(hopsInWords(graph, [hop('nowhere_to_nothing'), hop('slack_to_chief')])).toBe('Slack to Chief of staff')
  })
})

describe('leadOf', () => {
  it('is the piece of work the reader marks, the first that entered where it marks none or there is no reader', () => {
    const t = toldTicket()
    const marked = t.reader.cases().find((one) => one.lead)
    expect(leadOf(t.run, t.reader)).toBe(marked ? marked.case : leadCase(t.run))
    expect(leadOf(t.run)).toBe(leadCase(t.run))
    expect(leadOf(t.run, null)).toBe(leadCase(t.run))
    // A reader that marks another piece of work is believed.
    const other = { cases: () => [{ ...t.reader.cases()[0], case: 99, lead: true }] } as unknown as RunReader
    expect(leadOf(t.run, other)).toBe(99)
    const none = { cases: () => t.reader.cases().map((one) => ({ ...one, lead: false })) } as unknown as RunReader
    expect(leadOf(t.run, none)).toBe(leadCase(t.run))
  })

  it('is nobody in a run with no work in it', () => {
    const empty = tell(factoryDoc([], []), scenario())
    expect(leadOf(empty.run, empty.reader)).toBe(-1)
  })
})

describe('captionFor: a path the work finds by itself', () => {
  it('writes the two sentences of a factory of three shapes, word for word', () => {
    const d = startDiagram('From nothing')
    d.layer('main', { name: 'Main', color: '#8a94a6' })
    d.shape('main', 'chat', { concept: 'chat-message', at: [0, 0] })
    d.shape('main', 'agent', { concept: 'agent', at: [240, 0] })
    d.shape('main', 'ci', { concept: 'ci-pipeline', at: [480, 0] })
    d.link('chat', 'agent', handOff)
    d.link('agent', 'ci', handOff)
    const three = d.build()
    const walk = walkOf(three)
    // The one built-in scenario, and its lead alone: one piece of work.
    expect(walk.scenario.id).toBe('builtin:day')
    expect(walk.run.items.filter((item) => item.parent === null)).toHaveLength(1)
    expect(walk.beats.map((beat) => captionOf(walk, beat))).toEqual([
      { text: 'A request comes in at Chat message and goes to Agent.', tone: 'plain' },
      { text: 'Agent hands the request to CI pipeline.', tone: 'plain' },
    ])
    expect(walk.beats.map((beat) => captionFor(walk.doc, walk.graph, walk.run, walk.scenario, beat).text)).toEqual([
      'A request comes in at Chat message and goes to Agent.',
      'Agent hands the request to CI pipeline.',
    ])
  })

  it('"comes in at" is said of the first hop out of a source (9.6): a lead that starts elsewhere tells its first hop as the hop it is', () => {
    const spec = ticketToPr()
    const drawn = factoryDoc(spec.shapes, spec.connectors)
    const startingAt = (node: string): Told => tell(drawn, scenario({ starts: [{ at: { node }, when: 0 }] }))
    const firstOf = (t: Told): string => captionOf(t, t.beats[0]).text
    // Out of the source: the table's first row, as ever.
    expect(firstOf(startingAt('ticket'))).toBe('A task comes in at ticket and goes to agent.')
    // At a shape work passes through: who hands it on, as a kept path says it.
    const atPr = startingAt('pr')
    expect(atPr.graph.stations.get('pr')?.role).not.toBe('source')
    expect(firstOf(atPr)).toBe('pr hands the pull request to ci.')
    // At a shape that can end in several ways: the outcome its first hop is taken on is said.
    const atCi = startingAt('ci')
    expect(firstOf(atCi)).toMatch(/^(Passed at ci\. The task goes on to reviewerAgent|Failed at ci\. The task goes to agent)\.$/)
    expect(firstOf(atCi)).not.toMatch(/comes in at/)
    // Without the reader the same: the words do not depend on who asks.
    expect(captionFor(atPr.doc, atPr.graph, atPr.run, atPr.scenario, atPr.beats[0]).text).toBe('pr hands the pull request to ci.')
  })

  it('never uses the engine\'s own words for a hop, and every sentence is one of 9.6 with the names as drawn', () => {
    const spec = ticketToPr()
    const drawn = factoryDoc(spec.shapes, spec.connectors)
    const grouped = walkOf(drawn)
    const texts = grouped.beats.map((beat) => captionOf(grouped, beat).text)
    expect(texts[0]).toBe('A task comes in at ticket and goes to agent.')
    expect(texts[1]).toBe('agent hands it on to pr, as a pull request.')
    expect(texts[2]).toBe('pr hands the pull request to ci.')
    expect(texts[3]).toMatch(/^(Passed at ci\. The pull request goes on to reviewerAgent|Failed at ci\. The pull request goes back to agent)\.$/)
    for (const beat of grouped.beats) {
      expect(captionOf(grouped, beat).text).not.toBe(beat.say)
      expect(captionOf(grouped, beat).text).toMatch(/\.$/)
    }

    const each = walkOf(drawn, 'each')
    const calls = new Set(each.beats.map((beat) => captionOf(each, beat).text))
    expect(calls).toContain('agent posts to conversation.')
    expect(calls).toContain('agent asks a model, through gateway.')
    expect(calls).toContain('gateway passes the call on to model.')
    expect(calls).toContain('agent uses tools.')
  })

  it('says "Inside …" once, on the first step in the diagram inside a shape, and tells a call picked up from an inbox', () => {
    const d = startDiagram('Inside and waiting')
    d.layer('main', { name: 'Main', color: '#8a94a6' })
    d.shape('main', 'chat', { concept: 'chat-message', at: [0, 0] })
    d.shape('main', 'agent', { concept: 'ephemeral-agent', label: 'Coding agent', at: [240, 0] })
    d.shape('main', 'gate', { concept: 'agent-step', label: 'Gate', at: [480, 0] })
    d.shape('main', 'inbox', { concept: 'inbox', at: [480, 240] })
    d.shape('main', 'approver', { concept: 'reviewer', label: 'Approver', at: [720, 240] })
    d.shape('main', 'release', { concept: 'release', at: [720, 0] })
    d.link('chat', 'agent', handOff)
    d.link('agent', 'gate', handOff)
    d.link('gate', 'inbox', call)
    d.link('inbox', 'approver', handOff)
    d.link('gate', 'release', on('approved'))
    const inner = d.diagram('inside', 'Inside an agent')
    inner.layer('main', { name: 'Agent', color: '#8a94a6' })
    inner.shape('main', 'in', { concept: 'chat-message', at: [0, 0] })
    inner.shape('main', 'guard', { concept: 'guardrail', at: [240, 0] })
    inner.shape('main', 'loop', { concept: 'agent-loop', at: [480, 0] })
    inner.link('in', 'guard', handOff)
    inner.link('guard', 'loop', handOff)
    d.explode('agent', 'inside')
    const built = d.build()
    const walk = walkOf(built, 'each')
    const texts = walk.beats.map((beat) => captionOf(walk, beat).text)
    expect(texts).toEqual([
      'A request comes in at Chat message and goes to Coding agent.',
      'Inside Coding agent: Chat message hands the request to Guardrail.',
      'Guardrail hands the request to Agent loop.',
      'Coding agent hands the request to Gate.',
      'Gate asks Inbox and waits for an answer.',
      'Approver picks it up from Inbox.',
      'Approved at Gate. The request goes on to Release.',
    ])
    // Without the beats the first step inside is found from the drawing: the hop out of the shape work goes in at.
    expect(captionFor(walk.doc, walk.graph, walk.run, walk.scenario, walk.beats[1]).text).toBe(texts[1])
    expect(captionFor(walk.doc, walk.graph, walk.run, walk.scenario, walk.beats[2]).text).toBe(texts[2])
    // The answer a person gave is the outcome the step leaves on, by the record.
    expect(captionOf(walk, walk.beats[5]).tone).toBe('good')
  })

  /** Two levels of diagrams: the main one, the one inside Outer agent, and the one inside Inner agent, which stands in that. */
  function nested(): ArchDocument {
    const d = startDiagram('Nested')
    d.layer('main', { name: 'Main', color: '#8a94a6' })
    d.shape('main', 'chat', { concept: 'chat-message', at: [0, 0] })
    d.shape('main', 'outer', { concept: 'orchestrator', label: 'Outer agent', at: [240, 0] })
    d.shape('main', 'end', { concept: 'production', at: [480, 0] })
    d.link('chat', 'outer', handOff)
    d.link('outer', 'end', handOff)
    const mid = d.diagram('mid', 'Inside outer')
    mid.layer('main', { name: 'Mid', color: '#8a94a6' })
    mid.shape('main', 'in', { concept: 'chat-message', at: [0, 0] })
    mid.shape('main', 'inner', { concept: 'ephemeral-agent', label: 'Inner agent', at: [240, 0] })
    mid.shape('main', 'check', { concept: 'evaluator', at: [480, 0] })
    mid.link('in', 'inner', handOff)
    mid.link('inner', 'check', handOff)
    const deep = d.diagram('deep', 'Inside inner')
    deep.layer('main', { name: 'Deep', color: '#8a94a6' })
    deep.shape('main', 'in', { concept: 'chat-message', at: [0, 0] })
    deep.shape('main', 'guard', { concept: 'guardrail', at: [240, 0] })
    deep.shape('main', 'loop', { concept: 'agent-loop', at: [480, 0] })
    deep.link('in', 'guard', handOff)
    deep.link('guard', 'loop', handOff)
    mid.explode('inner', 'deep')
    d.explode('outer', 'mid')
    return d.build()
  }

  it('does not say "Inside …" again when the story comes back out of a diagram deeper inside', () => {
    const built = nested()
    const walk = walkOf(built)
    const expected = [
      'A request comes in at Chat message and goes to Outer agent.',
      'Inside Outer agent: Chat message hands the request to Inner agent.',
      'Inside Inner agent: Chat message hands the request to Guardrail.',
      'Guardrail hands the request to Agent loop.',
      'Inner agent hands the request to Evaluator.',
      'Outer agent hands the request to Production.',
    ]
    expect(walk.beats.map((beat) => beat.scope)).toEqual(['', 'n_outer', 'n_outer/n_mid_inner', 'n_outer/n_mid_inner', 'n_outer', ''])
    expect(walk.beats.map((beat) => captionOf(walk, beat).text)).toEqual(expected)
    // The same words without the reader and the beats, as a sentence that is kept is written.
    expect(walk.beats.map((beat) => captionFor(walk.doc, walk.graph, walk.run, walk.scenario, beat).text)).toEqual(expected)

    // And told: the same path kept as steps, every caption left to Story. Each step has its own sentence,
    // however the steps are told, and as a beat of its own shows it.
    const steps: ScenarioStep[] = [
      { id: 'n1', hops: [{ edge: 'e_chat_to_outer' }], say: '' },
      { id: 'n2', hops: [{ edge: 'e_mid_in_to_inner', diagram: 'g_mid' }], say: '' },
      { id: 'n3', hops: [{ edge: 'e_deep_in_to_guard', diagram: 'g_deep' }], say: '' },
      { id: 'n4', hops: [{ edge: 'e_deep_guard_to_loop', diagram: 'g_deep' }], say: '' },
      { id: 'n5', hops: [{ edge: 'e_mid_inner_to_check', diagram: 'g_mid' }], say: '' },
      { id: 'n6', hops: [{ edge: 'e_outer_to_end' }], say: '' },
    ]
    const story = tell(built, scenario({ steps }))
    expect(checkScenario(story.graph, story.scenario)).toEqual([])
    expect(steps.map((step) => sentence(story, step.id))).toEqual(expected)
    expect(steps.map((step) => captionFor(story.doc, story.graph, story.run, story.scenario, alone(story, step.id)).text)).toEqual(expected)
    expect(steps.map((step) => alone(story, step.id).scope)).toEqual(['', 'n_outer', 'n_outer/n_mid_inner', 'n_outer/n_mid_inner', 'n_outer', ''])
  })

  it('says "Inside …" again when the work comes into the shape a second time', () => {
    const d = startDiagram('Twice inside')
    d.layer('main', { name: 'Main', color: '#8a94a6' })
    d.shape('main', 'chat', { concept: 'chat-message', at: [0, 0] })
    d.shape('main', 'agent', { concept: 'ephemeral-agent', label: 'Coding agent', at: [240, 0] })
    d.shape('main', 'ci', { concept: 'ci-pipeline', at: [480, 0] })
    d.link('chat', 'agent', handOff)
    d.link('agent', 'ci', handOff)
    d.link('ci', 'agent', on('failed', 'warn'))
    const inner = d.diagram('inside', 'Inside an agent')
    inner.layer('main', { name: 'Agent', color: '#8a94a6' })
    inner.shape('main', 'in', { concept: 'chat-message', at: [0, 0] })
    inner.shape('main', 'guard', { concept: 'guardrail', at: [240, 0] })
    inner.link('in', 'guard', handOff)
    d.explode('agent', 'inside')
    const built = d.build()
    const inside = { edge: 'e_inside_in_to_guard', diagram: 'g_inside' }
    const steps: ScenarioStep[] = [
      { id: 'a1', hops: [{ edge: 'e_chat_to_agent' }], say: '' },
      { id: 'a2', hops: [inside], say: '' },
      { id: 'a3', hops: [{ edge: 'e_agent_to_ci' }], say: '' },
      { id: 'a4', hops: [{ edge: 'e_ci_to_agent' }], say: '' },
      { id: 'a5', hops: [inside], say: '' },
    ]
    const story = tell(built, scenario({ steps }))
    expect(checkScenario(story.graph, story.scenario)).toEqual([])
    const texts = steps.map((step) => sentence(story, step.id))
    expect(texts[1]).toBe('Inside Coding agent: Chat message hands the request to Guardrail.')
    expect(texts[4]).toBe('Inside Coding agent: Chat message hands the request to Guardrail.')
    expect(steps.map((step) => captionFor(story.doc, story.graph, story.run, story.scenario, alone(story, step.id)).text)).toEqual(texts)
  })
})

describe('captionFor: whatever the run', () => {
  it('a stream: a sentence for every hop of the first piece of work', () => {
    const spec = ticketToPr()
    const stream = tell(factoryDoc(spec.shapes, spec.connectors), scenario({ load: 'stream', clock: { lasts: 2 * 3600 } }))
    expect(stream.run.items.filter((item) => item.parent === null).length).toBeGreaterThan(1)
    expect(stream.beats.length).toBeGreaterThan(0)
    for (const beat of stream.beats) {
      const caption = captionOf(stream, beat)
      expect(caption.text).toMatch(/\.$/)
      expect(caption.title).toBeUndefined()
      expect(captionFor(stream.doc, stream.graph, stream.run, stream.scenario, beat).text).toBe(caption.text)
    }
    expect(captionOf(stream, stream.beats[0]).text).toBe('A task comes in at ticket and goes to agent.')
  })

  it('a story whose connectors are gone keeps its captions, and has no sentence for a step that had none', () => {
    const spec = ticketToPr()
    const steps = toldTicketSteps.map((step, index) => (index === 3 ? { ...step, say: '' } : step))
    const gone = tell(factoryDoc(spec.shapes, []), scenario({ steps }))
    for (const step of steps) {
      expect(captionOf(gone, alone(gone, step.id))).toEqual({ text: step.say.trim(), tone: 'plain' })
      expect(sentence(gone, step.id)).toBe('')
    }
  })

  it('a beat of another run, and a scenario somebody made by hand, do not break it', () => {
    const t = toldTicket()
    // A beat that names no step and whose moves this record does not have.
    const stray: Beat = { ...t.beats[0], moves: [999_999], step: undefined, steps: [] }
    expect(captionFor(t.doc, t.graph, t.run, t.scenario, stray, { reader: t.reader })).toEqual({ text: '', tone: 'plain' })
    // A beat from before beats listed their steps still finds its caption by the step it shows.
    const older = { ...t.beats[0], steps: undefined } as unknown as Beat
    expect(captionFor(t.doc, t.graph, t.run, t.scenario, older, { reader: t.reader }).text).toBe(toldTicketSteps[0].say)
    const bare = { id: 'x', name: 'By hand' } as unknown as Scenario
    expect(captionFor(t.doc, t.graph, t.run, bare, t.beats[0]).text).toBe(toldTicketSteps[0].say)
    expect(sentenceFor(t.doc, t.graph, t.run, t.reader, bare, 's1')).toBe('')
    expect(startCaption(bare, 3)).toEqual({ title: 'By hand', text: "3 stops. Press ' to begin." })
  })
})

describe('startCaption', () => {
  const base = scenario({ name: 'A chat message becomes a release', about: 'One request, from a chat message to production.', steps: [{ id: 's1', hops: [], say: 'It begins.' }] })

  it('is the name of the scenario and what it is about', () => {
    expect(startCaption(base, 27)).toEqual({ title: 'A chat message becomes a release', text: 'One request, from a chat message to production.' })
  })

  it('counts the steps when the scenario says nothing about itself', () => {
    expect(startCaption({ ...base, about: '  ' }, 2)).toEqual({ title: 'A chat message becomes a release', text: "2 steps. Press ' to begin." })
    expect(startCaption({ ...base, about: '' }, 1).text).toBe("1 step. Press ' to begin.")
    expect(startCaption({ ...base, about: '' }, 0).text).toBe('No steps yet.')
  })

  it('in a capture nobody can press a key: a story that says nothing about itself counts its steps alone', () => {
    // A picture, a slide or a clip of the title.
    expect(startCaption({ ...base, about: '  ' }, 12, true)).toEqual({ title: 'A chat message becomes a release', text: '12 steps.' })
    expect(startCaption({ ...base, about: '' }, 1, true).text).toBe('1 step.')
    expect(startCaption({ ...base, about: '' }, 0, true).text).toBe('No steps yet.')
    // What a story says about itself is said in a capture as on the stage.
    expect(startCaption(base, 27, true)).toEqual(startCaption(base, 27))
    // On the stage unless a capture is said.
    expect(startCaption({ ...base, about: '' }, 12, false)).toEqual(startCaption({ ...base, about: '' }, 12))
    expect(startCaption({ ...base, about: '' }, 12).text).toBe("12 steps. Press ' to begin.")
  })

  it('for a scenario with no steps of its own counts the stops of the work\'s own path, never "steps": nobody told one', () => {
    const untold = { ...base, about: '', steps: [] }
    expect(startCaption(untold, 52)).toEqual({ title: 'A chat message becomes a release', text: "52 stops. Press ' to begin." })
    expect(startCaption(untold, 1).text).toBe("1 stop. Press ' to begin.")
    // In a picture, a slide and a clip nobody can press a key.
    expect(startCaption(untold, 52, true).text).toBe('52 stops.')
    // The plate under the drawing is as wide as its words: it says its stops in no more letters than a story says its steps.
    expect(startCaption(untold, 52).text.length).toBeLessThanOrEqual(startCaption({ ...base, about: '' }, 52).text.length)
    // With nothing to step through it says so, as a story does; and what it says about itself comes first.
    expect(startCaption(untold, 0).text).toBe('No steps yet.')
    expect(startCaption({ ...untold, about: 'A day of requests.' }, 52).text).toBe('A day of requests.')
  })
})
