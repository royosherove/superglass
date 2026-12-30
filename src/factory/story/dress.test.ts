import { describe, expect, it } from 'vitest'
import { BUILT_IN_SCENARIOS, isTour, scenariosOf } from '../../model/factory'
import type { ArchDocument, RunItem, RunSpan, Scenario, ScenarioStep } from '../../model/types'
import { linkSpec, startDiagram } from '../../samples/builder'
import { call, handOff, on } from '../../samples/factory/kit'
import { readFactory, readRun, simulate } from '../engine'
import type { Beat, FactoryGraph, RunReader } from '../engine'
import { ticketToPr, toldSplit, toldSplitSteps, toldTicketSteps } from '../engine/testcases'
import { factoryDoc, scenario } from '../engine/testkit'
import { formatMoney, formatSpan, kindName } from '../words'
import { beatOfStep, captionFor, startCaption } from './captions'
import { dressFor } from './dress'
import type { Dress, DressOptions } from './dress'
import { endLine, factsOf } from './facts'
import { leadCase } from './path'

interface Told {
  doc: ArchDocument
  graph: FactoryGraph
  scenario: Scenario
  run: ReturnType<typeof simulate>
  reader: RunReader
  beats: readonly Beat[]
}

function tell(doc: ArchDocument, told: Scenario, calls: 'grouped' | 'each' = 'grouped', part?: 'lead'): Told {
  const graph = readFactory(doc)
  const run = simulate(graph, told, part ? { part } : undefined)
  const reader = readRun(run, graph)
  return { doc, graph, scenario: told, run, reader, beats: reader.beats({ calls }) }
}

/** The path the work finds by itself: the lead of the one built-in scenario, alone, as Build and Story play it (2.3). */
const walkOf = (doc: ArchDocument, calls: 'grouped' | 'each' = 'grouped'): Told => tell(doc, BUILT_IN_SCENARIOS[0], calls, 'lead')

/** The engine's fixture as a document, and a stream of it for two hours. */
const ticketDoc = (): ArchDocument => factoryDoc(ticketToPr().shapes, ticketToPr().connectors)
const streamOf = (doc: ArchDocument): Told => tell(doc, scenario({ load: 'stream', clock: { lasts: 2 * 3600 } }))

function toldTicket(steps: ScenarioStep[] = toldTicketSteps, clock: Partial<Scenario['clock']> = {}): Told {
  const spec = ticketToPr()
  return tell(factoryDoc(spec.shapes, spec.connectors), scenario({ steps, clock }))
}

/** What the stage wears at a beat of a story (null: the start), on the diagram the beat is in unless said otherwise. */
function dress(t: Told, beat: Beat | null, opts: Partial<DressOptions> = {}): Dress {
  return dressFor(t.doc, t.graph, t.run, t.reader, t.scenario, beat, { beats: t.beats, scope: beat?.scope ?? '', nameTag: true, ...opts })
}
/** The beat that tells a step. */
const beatOf = (t: Told, step: string): Beat => t.beats.find((beat) => beat.steps.includes(step)) as Beat
const lead = (t: Told): RunItem => t.run.items[leadCase(t.run)]
const tag = (worn: Dress): Dress['callouts'][number] | undefined => worn.callouts.find((callout) => 'item' in callout.at)
const plate = (worn: Dress): Dress['callouts'][number] | undefined => worn.callouts.find((callout) => !('item' in callout.at))
const leadSpans = (t: Told): readonly RunSpan[] => t.reader.caseOf(leadCase(t.run)).spans

/**
 * Walk 1 in small: a request comes in through Slack, a coding agent works on it, an evaluator passes it or
 * sends it round again, and what passes becomes a pull request on its way to production. Two stories: the
 * request goes straight through; the evaluator says try again once.
 */
function smallFactory(): ArchDocument {
  const d = startDiagram('A small factory')
  d.layer('line', { name: 'The line', color: '#2fc55e' })
  d.shape('line', 'chat', { concept: 'chat-message', at: [0, 0] })
  d.shape('line', 'slack', { concept: 'slack', at: [240, 0] })
  d.shape('line', 'agent', { concept: 'agent', label: 'Coding agent', at: [480, 0] })
  d.shape('line', 'evaluator', { concept: 'evaluator', at: [720, 0] })
  d.shape('line', 'pr', { concept: 'pull-request', at: [960, 0] })
  d.shape('line', 'production', { concept: 'production', at: [1200, 0] })
  d.link('chat', 'slack', handOff)
  d.link('slack', 'agent', handOff)
  d.link('agent', 'evaluator', handOff)
  d.link('evaluator', 'pr', linkSpec(on('passed'), { factory: { carries: 'pull-request' } }))
  d.link('evaluator', 'agent', on('failed', 'warn'))
  d.link('pr', 'production', handOff)
  const start = [
    { at: 'chat', title: 'Someone asks', say: 'Someone in product wants dark mode for the dashboard, and says so in chat.' },
    { hop: 'chat_to_slack', say: 'The message goes through Slack. A request is now in the factory.', label: 'Dark mode for the dashboard' },
    { hop: 'slack_to_agent', say: 'Slack hands it to a coding agent.' },
    { hop: 'agent_to_evaluator', title: 'Good enough?', say: 'An evaluator judges the result.' },
  ]
  d.scenario('told', {
    name: 'A chat message becomes a release',
    about: 'One request, from a chat message to production. Watch what it becomes and who touches it.',
    steps: [
      ...start,
      { hop: 'evaluator_to_pr', title: 'A pull request', say: 'Good enough. The request has become a pull request.' },
      { hop: 'pr_to_production', say: 'And production. Nobody in this story read the code.' },
    ],
  })
  d.scenario('again', {
    name: 'The evaluator says try again',
    about: 'The same request, and the evaluator sends it round once.',
    steps: [
      ...start,
      { hop: 'evaluator_to_agent', title: 'Not good enough', say: 'Not good enough. The work goes round again.' },
      { hop: 'agent_to_evaluator', say: 'The evaluator looks again.' },
      { hop: 'evaluator_to_pr', say: 'This time it passes.' },
    ],
  })
  return d.build()
}

const small = smallFactory()
const told = tell(small, scenariosOf(small)[0])
// The second story says nothing about itself: the builder asks an example for a sentence, a person need not write one.
const again = tell(small, { ...scenariosOf(small)[1], about: '' })

describe('dressFor: the start, before step 1', () => {
  it('the caption is the name of the scenario and what it is about; no callouts; everything lit as drawn', () => {
    const worn = dress(told, null)
    expect(worn).toEqual({
      caption: { title: 'A chat message becomes a release', text: 'One request, from a chat message to production. Watch what it becomes and who touches it.' },
      callouts: [],
      spotlight: null,
    })
  })

  it('a scenario that says nothing about itself counts its steps', () => {
    expect(dress(again, null).caption).toEqual({ title: 'The evaluator says try again', text: `${again.beats.length} steps. Press ' to begin.` })
    expect(dress(again, null).caption).toEqual(startCaption(again.scenario, again.beats.length))
    // The route lights nothing before the first step: everything stays as drawn.
    expect(dress(again, null, { route: true }).spotlight).toBeNull()
  })

  it('shows the opening words being typed in place of the document’s, before the first step alone', () => {
    const typed = 'One request, typed just now'
    expect(dress(told, null, { opening: typed }).caption).toEqual(startCaption({ ...told.scenario, about: typed }, told.beats.length))
    expect(dress(told, null, { opening: typed }).caption?.text).toBe(typed)
    // Typed away to nothing, the start counts the steps, as for a scenario that says nothing about itself.
    expect(dress(told, null, { opening: ' ' }).caption?.text).toBe(`${told.beats.length} steps. Press ' to begin.`)
    // Nothing typed: the document's words. And a step's caption is the step's, whatever is typed for the start.
    expect(dress(told, null, { opening: null })).toEqual(dress(told, null))
    expect(dress(told, told.beats[0], { opening: typed })).toEqual(dress(told, told.beats[0]))
  })

  it('while a capture is made the title names no key: nobody can press one in a picture, a slide or a clip', () => {
    expect(dress(again, null, { capture: true }).caption).toEqual({ title: 'The evaluator says try again', text: `${again.beats.length} steps.` })
    expect(dress(again, null, { capture: true }).caption).toEqual(startCaption(again.scenario, again.beats.length, true))
    expect(dress(again, null, { capture: false }).caption).toEqual(dress(again, null).caption)
    // A story that says what it shows says the same in a capture, and a step's caption is the step's.
    expect(dress(told, null, { capture: true })).toEqual(dress(told, null))
    for (const beat of told.beats) expect(dress(told, beat, { capture: true })).toEqual(dress(told, beat))
  })
})

describe('dressFor: a step with a hop', () => {
  it('the caption is the step\'s title and words, with the tone of the outcome it leaves on', () => {
    for (const beat of told.beats) {
      expect(dress(told, beat).caption).toEqual(captionFor(told.doc, told.graph, told.run, told.scenario, beat, { reader: told.reader, beats: told.beats }))
    }
    expect(dress(told, told.beats[1]).caption).toEqual({ text: 'The message goes through Slack. A request is now in the factory.', tone: 'plain' })
    expect(dress(told, told.beats[4]).caption).toEqual({ title: 'A pull request', text: 'Good enough. The request has become a pull request.', tone: 'good' })
  })

  it('the name tag travels with the work: its name, then what it is', () => {
    const worn = dress(told, told.beats[1])
    expect(worn.callouts).toEqual([{ id: 'story-name', at: { item: lead(told).id }, title: 'Dark mode for the dashboard', text: 'request' }])
    expect(worn.spotlight).toBeNull()
  })

  it('the name tag says what the work has become', () => {
    expect(tag(dress(told, told.beats[3]))?.text).toBe('request')
    expect(tag(dress(told, told.beats[4]))?.text).toBe('request, now a pull request')
    expect(tag(dress(told, told.beats[5]))).toMatchObject({ title: 'Dark mode for the dashboard', text: 'request, now a pull request' })
  })

  it('says what the tile shows: where two hops fall in one instant the kind changes on the first, as the stage draws it', () => {
    // Pull request takes no time: the hop to it and the hop on from it are one instant in the record.
    for (const story of [walkOf(ticketDoc()), walkOf(small), toldTicket()]) {
      const item = lead(story)
      const turned = item.kinds[1][0]
      const at = story.beats.filter((beat) => beat.moves.some((id) => story.run.spans[id].item === item.id && story.run.spans[id].start === turned))
      expect(at.length).toBeGreaterThan(1)
      const first = item.kinds[0][1]
      const then = item.kinds[1][1]
      expect(tag(dress(story, story.beats[at[0].index - 1]))?.text).not.toContain('now')
      for (const beat of at) expect(tag(dress(story, beat))?.text).toContain(`${kindName(story.doc, first)}, now a ${kindName(story.doc, then)}`)
      expect(factsOf(story.run, story.reader, story.graph, at[0])).toMatchObject({ kindBefore: first, kindAfter: then })
      expect(factsOf(story.run, story.reader, story.graph, at[1])).toMatchObject({ kindBefore: then, kindAfter: then })
      // At every step the tag says the kind the stage draws the work as, while it glides.
      for (const beat of story.beats) {
        const tile = story.reader.frameAt({ at: 'beat', beat, progress: 0.5 }, { scope: beat.scope }).moving.find((one) => one.item === item.id)
        if (!tile) continue
        const says = /now an? ([^,]+)/.exec(tag(dress(story, beat))?.text ?? '')?.[1] ?? kindName(story.doc, first)
        expect(says).toBe(kindName(story.doc, tile.kind))
      }
    }
    const ticket = toldTicket()
    expect(tag(dress(ticket, beatOf(ticket, 's6')))).toMatchObject({ title: 'pull request', text: 'task, now a pull request' })
  })

  it('a plate on the shape the work leaves says how the visit ended, in its tone', () => {
    expect(plate(dress(told, told.beats[4]))).toEqual({ id: 'story-plate', at: { node: 'n_evaluator' }, text: 'Passed', tone: 'good' })
    // A shape that ends in one way only gets no plate.
    expect(plate(dress(told, told.beats[2]))).toBeUndefined()
    expect(plate(dress(told, told.beats[3]))).toBeUndefined()
  })

  it('going wrong: a red plate on the shape the work leaves, the caption in the same tone, and the lap on the name tag', () => {
    const back = again.beats[4]
    const worn = dress(again, back)
    expect(plate(worn)).toEqual({ id: 'story-plate', at: { node: 'n_evaluator' }, text: 'Failed', tone: 'bad' })
    expect(worn.caption).toEqual({ title: 'Not good enough', text: 'Not good enough. The work goes round again.', tone: 'bad' })
    expect(tag(worn)).toEqual({ id: 'story-name', at: { item: lead(again).id }, title: 'Dark mode for the dashboard', text: 'request, lap 2' })
    // The second visit to the evaluator is a lap too; the first was not.
    expect(tag(dress(again, again.beats[5]))?.text).toBe('request, lap 2')
    expect(tag(dress(again, again.beats[3]))?.text).toBe('request')
  })

  it('without the name tag there is at most the plate', () => {
    expect(dress(told, told.beats[1], { nameTag: false }).callouts).toEqual([])
    expect(dress(told, told.beats[4], { nameTag: false }).callouts).toEqual([plate(dress(told, told.beats[4]))])
  })

  it('work with no name is called by its kind, and the tag does not say it twice', () => {
    const one = walkOf(small)
    expect(tag(dress(one, one.beats[0]))).toEqual({ id: 'story-name', at: { item: lead(one).id }, title: 'request', text: '' })
    const last = one.beats[one.beats.length - 1]
    expect(tag(dress(one, last))).toMatchObject({ title: 'pull request', text: 'request, now a pull request' })
    // The story writes the captions itself.
    expect(dress(one, one.beats[0]).caption).toEqual({ text: 'A request comes in at Chat message and goes to Slack.', tone: 'plain' })
  })
})

describe('dressFor: a caption with nothing moving', () => {
  it('the same caption, and the name tag where the work rests', () => {
    const worn = dress(told, told.beats[0])
    expect(worn.caption).toEqual({ title: 'Someone asks', text: 'Someone in product wants dark mode for the dashboard, and says so in chat.', tone: 'plain' })
    expect(worn.callouts).toEqual([{ id: 'story-name', at: { item: lead(told).id }, title: 'Dark mode for the dashboard', text: 'request' }])
    expect(told.beats[0].moves).toHaveLength(0)
    expect(told.beats[0].nodes).toEqual(['n_chat'])
  })

  it('in the middle of a story the tag keeps the kind, the lap and the wait of where the work is', () => {
    const steps: ScenarioStep[] = [...toldTicketSteps.slice(0, 8), { id: 'note', hops: [], say: 'Back at the agent.' }, ...toldTicketSteps.slice(8)]
    const t = toldTicket(steps)
    const worn = dress(t, beatOf(t, 'note'))
    expect(worn.caption).toEqual({ text: 'Back at the agent.', tone: 'plain' })
    expect(worn.callouts).toHaveLength(1)
    expect(tag(worn)).toMatchObject({ at: { item: lead(t).id }, title: 'pull request', text: 'task, now a pull request, lap 2' })
  })

  it('a caption that points at a shape leaves the lighting to the core; one that points at nothing lights where the work is', () => {
    // "Someone asks" points at Chat message: the beat names it, and the core lights the beat.
    expect(told.beats[0].nodes).toEqual(['n_chat'])
    expect(dress(told, told.beats[0]).spotlight).toBeNull()
    const steps: ScenarioStep[] = [...toldTicketSteps.slice(0, 8), { id: 'note', hops: [], say: 'Back at the agent.' }, ...toldTicketSteps.slice(8)]
    const t = toldTicket(steps)
    const note = beatOf(t, 'note')
    expect(note.nodes).toEqual([])
    expect(dress(t, note).spotlight).toEqual({ nodes: ['agent'], edges: [] })
    // Not while another diagram is on the stage, and with the route on it is the route.
    expect(dress(t, note, { scope: 'agent' }).spotlight).toBeNull()
    expect(dress(t, note, { route: true }).spotlight).toEqual(dress(t, beatOf(t, 's8'), { route: true }).spotlight)
  })

  it('a caption whose step names lights: one that points at a shape leaves the lighting to the core; one that points at nothing lights where the work is, with what it names', () => {
    const lights: ScenarioStep['lights'] = [{ node: 'merge' }, { edge: 'e15' }]
    const steps: ScenarioStep[] = [
      ...toldTicketSteps.slice(0, 8),
      { id: 'note', hops: [], say: 'Meanwhile the last change ships.', lights },
      { id: 'look', hops: [], say: 'The agent reads the log.', at: { node: 'agent' }, lights },
      ...toldTicketSteps.slice(8),
    ]
    const t = toldTicket(steps)
    const note = beatOf(t, 'note')
    expect([note.nodes, note.edges]).toEqual([['merge'], ['e15']])
    expect(dress(t, note).spotlight).toEqual({ nodes: ['agent', 'merge'], edges: ['e15'] })
    // The core lights the beat: the shape that the caption points at, then what the step names.
    const look = beatOf(t, 'look')
    expect([look.nodes, look.edges]).toEqual([['agent', 'merge'], ['e15']])
    expect(dress(t, look).spotlight).toBeNull()
    // Not while another diagram is on the stage; with the switch off nothing is lit, the lights too; the route holds them.
    expect(dress(t, note, { scope: 'agent' }).spotlight).toBeNull()
    for (const beat of t.beats) expect(dress(t, beat, { dim: false }).spotlight).toBeNull()
    expect(dress(t, note, { route: true }).spotlight?.nodes).toContain('merge')
    expect(dress(t, note, { route: true }).spotlight?.edges).toContain('e15')
    expect(dress(t, beatOf(t, 's8'), { route: true }).spotlight?.nodes).not.toContain('merge')
  })

  it('a light moves no work: the caption, the name tag and the plates of every step are those of the same story without lights', () => {
    const lit = toldTicketSteps.map((step, index) => (index % 3 === 0 ? { ...step, lights: [{ node: 'production' }, { edge: 'e15' }, { node: 'conversation' }] } : step))
    const [plain, t] = [toldTicket(), toldTicket(lit)]
    expect(t.beats.some((beat) => beat.lights !== undefined)).toBe(true)
    t.beats.forEach((beat, index) => {
      for (const opts of [{}, { arrived: false }, { route: true }] as const) {
        const [was, now] = [dress(plain, plain.beats[index], opts), dress(t, beat, opts)]
        expect([now.caption, now.callouts]).toEqual([was.caption, was.callouts])
      }
      expect(dress(t, beat).spotlight).toBeNull()
    })
  })

  it('with "Dim what the step does not touch" off nothing is lit for a caption either: a spotlight would dim the rest', () => {
    const steps: ScenarioStep[] = [{ id: 'open', hops: [], say: 'Before anything happens.' }, ...toldTicketSteps.slice(0, 8), { id: 'note', hops: [], say: 'Back at the agent.' }, ...toldTicketSteps.slice(8)]
    const t = toldTicket(steps)
    for (const beat of t.beats) expect(dress(t, beat, { dim: false }).spotlight).toBeNull()
    // On, or not said: where the work is, as before.
    expect(dress(t, beatOf(t, 'note'), { dim: true }).spotlight).toEqual({ nodes: ['agent'], edges: [] })
    expect(dress(t, beatOf(t, 'note')).spotlight).toEqual({ nodes: ['agent'], edges: [] })
    // The route is lit whatever the switch says: it is asked for by itself.
    expect(dress(t, beatOf(t, 'note'), { dim: false, route: true }).spotlight).toEqual(dress(t, beatOf(t, 'note'), { route: true }).spotlight)
    expect(dress(t, beatOf(t, 'note'), { dim: false, route: true }).spotlight).not.toBeNull()
  })

  it('a caption that says nothing shows nothing', () => {
    const t = toldTicket([toldTicketSteps[0], { id: 'blank', hops: [], say: '' }])
    expect(dress(t, beatOf(t, 'blank')).caption).toBeNull()
  })
})

describe('dressFor: a call', () => {
  const t = toldTicket()

  it('the name tag stays on the work; the call is the small tile', () => {
    for (const step of ['s2', 's3', 's4', 's5']) {
      const worn = dress(t, beatOf(t, step))
      expect(worn.callouts).toEqual([{ id: 'story-name', at: { item: lead(t).id }, title: 'task', text: '' }])
      expect(worn.caption?.text).toBe(toldTicketSteps.find((one) => one.id === step)?.say)
    }
    const called = t.run.items.filter((item) => item.call).map((item) => item.id)
    expect(called.length).toBeGreaterThan(0)
    expect(called).not.toContain(lead(t).id)
  })

  it('an answer that a shape with several ways to end gives is a plate on that shape', () => {
    const d = startDiagram('An ask')
    d.layer('main', { name: 'Main', color: '#8a94a6' })
    d.shape('main', 'chat', { concept: 'chat-message', at: [0, 0] })
    d.shape('main', 'gate', { concept: 'agent-step', label: 'Gate', at: [240, 0] })
    d.shape('main', 'inbox', { concept: 'inbox', at: [240, 240] })
    d.shape('main', 'approver', { concept: 'reviewer', label: 'Approver', at: [480, 240] })
    d.shape('main', 'release', { concept: 'release', at: [480, 0] })
    d.link('chat', 'gate', handOff)
    d.link('gate', 'inbox', call)
    d.link('inbox', 'approver', handOff)
    d.link('gate', 'release', on('approved'))
    const built = d.build()
    // Friday 18:00: the approver is not in before Monday morning.
    const one = BUILT_IN_SCENARIOS[0]
    const walk = tell(built, { ...one, clock: { ...one.clock, day: 4, hour: 18 } }, 'each', 'lead')
    const asked = walk.beats.find((beat) => beat.edges.includes('e_gate_to_inbox') && !beat.edges.includes('e_inbox_to_approver')) as Beat
    const picked = walk.beats.find((beat) => beat.edges.includes('e_inbox_to_approver')) as Beat
    // The call waits in the inbox for a person: a plate there, with how long the record says and for what (9.5);
    // the work waits with it.
    const waited = factsOf(walk.run, walk.reader, walk.graph, asked).waited
    expect(waited).toBeGreaterThan(86_400)
    expect(dress(walk, asked).caption?.text).toBe('Gate asks Inbox and waits for an answer.')
    expect(plate(dress(walk, asked))).toEqual({ id: 'story-plate', at: { node: 'n_inbox' }, text: `Waits ${formatSpan(waited)} for an answer`, tone: 'plain' })
    expect(plate(dress(walk, asked))?.text).toBe('Waits 2.6 days for an answer')
    // The work waits for the answer to its own call: the tag says for what.
    expect(tag(dress(walk, asked))).toMatchObject({ at: { item: lead(walk).id }, title: 'request', text: 'waiting for an answer' })
    // The approver answers.
    expect(dress(walk, picked).caption).toEqual({ text: 'Approver picks it up from Inbox.', tone: 'good' })
    expect(plate(dress(walk, picked))).toEqual({ id: 'story-plate', at: { node: 'n_approver' }, text: 'Approved', tone: 'good' })
    expect(tag(dress(walk, picked))).toMatchObject({ at: { item: lead(walk).id } })
  })
})

describe('dressFor: a wait', () => {
  it('a plate where the work arrives and waits, and "waiting" on the name tag; it wins over the outcome', () => {
    // Friday 17:00: the pull request reaches the reviewer after hours.
    const t = toldTicket(toldTicketSteps, { day: 4, hour: 17 })
    const beat = beatOf(t, 's12')
    const facts = factsOf(t.run, t.reader, t.graph, beat)
    expect(facts.outcome).toBe('approved')
    expect(facts.waited).toBeGreaterThan(86_400)
    const worn = dress(t, beat)
    expect(plate(worn)).toEqual({ id: 'story-plate', at: { node: 'reviewer' }, text: `Waits ${formatSpan(facts.waited)} in line`, tone: 'plain' })
    expect(tag(worn)).toMatchObject({ text: 'task, now a pull request, waiting' })
    expect(worn.callouts).toHaveLength(2)
    // On a Monday morning nobody waits there: the plate is the outcome, on the shape the work leaves.
    const monday = toldTicket()
    expect(plate(dress(monday, beatOf(monday, 's12')))).toEqual({ id: 'story-plate', at: { node: 'reviewerAgent' }, text: 'Approved', tone: 'good' })
    expect(tag(dress(monday, beatOf(monday, 's12')))?.text).toBe('task, now a pull request')
  })

  it('a place that only holds the work says how long, and nothing more', () => {
    const d = startDiagram('A wait')
    d.layer('main', { name: 'Main', color: '#8a94a6' })
    d.shape('main', 'ticket', { concept: 'new-ticket', at: [0, 0] })
    d.shape('main', 'wait', { concept: 'wait', label: 'Wait for documents', at: [240, 0] })
    d.shape('main', 'agent', { concept: 'agent', at: [480, 0] })
    d.link('ticket', 'wait', handOff)
    d.link('wait', 'agent', handOff)
    d.scenario('told', { name: 'Month-end', about: 'One client, one close.', steps: [{ hop: 'ticket_to_wait', say: 'It waits for the documents.', label: 'Acme, March close' }, { hop: 'wait_to_agent', say: 'An agent classifies them.' }] })
    const built = d.build()
    const story = tell(built, scenariosOf(built)[0])
    // The time a waiting place holds work on purpose is a hold, by a timer (3.1); in line there, a wait.
    const waiting = leadSpans(story).filter((span) => (span.kind === 'wait' || span.kind === 'hold') && span.at === 'n_wait')
    expect(waiting).toHaveLength(1)
    expect(['line', 'timer']).toContain(factsOf(story.run, story.reader, story.graph, story.beats[0]).waitedFor)
    const worn = dress(story, story.beats[0])
    expect(plate(worn)).toEqual({ id: 'story-plate', at: { node: 'n_wait' }, text: `Waits ${formatSpan(waiting[0].end - waiting[0].start)}`, tone: 'plain' })
    expect(tag(worn)).toEqual({ id: 'story-name', at: { item: lead(story).id }, title: 'Acme, March close', text: 'task, waiting' })
  })

  it('says why the work waits in line when the record does: a shape that is closed', () => {
    // Friday 17:00: the reviewer is gone for the weekend, and the pull request waits in line there.
    const t = toldTicket(toldTicketSteps, { day: 4, hour: 17 })
    const beat = beatOf(t, 's12')
    const waited = factsOf(t.run, t.reader, t.graph, beat).waited
    expect(plate(dress(t, beat))?.text).toBe(`Waits ${formatSpan(waited)} in line`)
    // The engine gives a wait in line no reason today; with one, the plate says it.
    const spans = t.run.spans.map((span) => (span.kind === 'wait' && span.at === 'reviewer' && span.item === lead(t).id ? { ...span, reason: 'hours' as const } : span))
    expect(spans.some((span) => span.kind === 'wait' && span.reason === 'hours')).toBe(true)
    const run = { ...t.run, spans }
    const closed: Told = { ...t, run, reader: readRun(run, t.graph) }
    expect(factsOf(closed.run, closed.reader, closed.graph, beat)).toMatchObject({ waited, waitedFor: 'hours' })
    expect(plate(dress(closed, beat))).toEqual({ id: 'story-plate', at: { node: 'reviewer' }, text: `Waits ${formatSpan(waited)} for opening hours`, tone: 'plain' })
    expect(tag(dress(closed, beat))?.text).toBe('task, now a pull request, waiting')
  })

  it('work that is held for an answer where it arrives: the plate and the name tag both say for what', () => {
    const t = toldTicket(toldTicketSteps, { day: 4, hour: 17 })
    const beat = beatOf(t, 's12')
    const waited = factsOf(t.run, t.reader, t.graph, beat).waited
    // The record of the same run, with the wait at the reviewer a hold for an answer.
    const spans = t.run.spans.map((span) => (span.kind === 'wait' && span.at === 'reviewer' && span.item === lead(t).id ? { ...span, kind: 'hold' as const, reason: 'answer' as const } : span))
    const run = { ...t.run, spans }
    const held: Told = { ...t, run, reader: readRun(run, t.graph) }
    expect(factsOf(held.run, held.reader, held.graph, beat)).toMatchObject({ waited, waitedFor: 'answer' })
    expect(plate(dress(held, beat))).toEqual({ id: 'story-plate', at: { node: 'reviewer' }, text: `Waits ${formatSpan(waited)} for an answer`, tone: 'plain' })
    expect(tag(dress(held, beat))?.text).toBe('task, now a pull request, waiting for an answer')
  })

  it('a call that waits in an inbox for a person: the work waits for an answer', () => {
    // Friday 17:30: the release step asks the owner, who is not in before Monday.
    const spec = toldSplit()
    const t = tell(factoryDoc(spec.shapes, spec.connectors), scenario({ steps: toldSplitSteps, clock: { day: 4, hour: 17.5 } }))
    const asked = beatOf(t, 't6')
    const facts = factsOf(t.run, t.reader, t.graph, asked)
    expect(facts.waited).toBeGreaterThan(86_400)
    // The record says the call stands in line in the inbox; what it waits for there is a person's answer.
    expect(leadSpans(t).filter((span) => span.kind === 'wait' && span.at === 'inbox').map((span) => span.reason)).toEqual([undefined])
    expect(facts.waitedFor).toBe('answer')
    const worn = dress(t, asked)
    expect(tag(worn)).toMatchObject({ at: { item: lead(t).id }, title: 'pull request', text: 'task, now a pull request, waiting for an answer' })
    expect(plate(worn)).toEqual({ id: 'story-plate', at: { node: 'inbox' }, text: `Waits ${formatSpan(facts.waited)} for an answer`, tone: 'plain' })
    // Once the owner has picked it up nothing waits.
    expect(tag(dress(t, beatOf(t, 't8')))?.text).toBe('task, now a pull request')
  })

  it('a caller that lets go is held for the answer: the tag says so also when the call never stood in line (9.2)', () => {
    // Monday 09:00: the owner is in and free, so the ask is picked up at once. The owner still takes five
    // minutes to answer, and the release step, which frees its place while it waits, is held for that answer.
    const spec = toldSplit()
    const letsGo = spec.connectors.map((connector) => (connector.id === 'g' ? { ...connector, parks: true } : connector))
    const note: ScenarioStep = { id: 'note', hops: [], say: 'Nobody has answered yet.' }
    const steps = [...toldSplitSteps.slice(0, 6), note, ...toldSplitSteps.slice(6)]
    const t = tell(factoryDoc(spec.shapes, letsGo), scenario({ steps }))
    const held = leadSpans(t).filter((span) => span.item === lead(t).id && span.kind === 'hold' && span.reason === 'answer')
    expect(held).toHaveLength(1)
    expect(held[0].at).toBe('release')
    expect(held[0].end - held[0].start).toBeGreaterThanOrEqual(60)
    const asked = beatOf(t, 't6')
    expect(factsOf(t.run, t.reader, t.graph, asked)).toMatchObject({ waited: 0, waitedFor: null })
    const worn = dress(t, asked)
    expect(tag(worn)).toEqual({ id: 'story-name', at: { item: lead(t).id }, title: 'pull request', text: 'task, now a pull request, waiting for an answer' })
    // Nothing stands in line in the inbox, so no plate says a wait there.
    expect(plate(worn)).toBeUndefined()
    // A caption with nothing moving, told while the call is out, finds the work still waiting for its answer.
    expect(tag(dress(t, beatOf(t, 'note')))?.text).toBe('task, now a pull request, waiting for an answer')
    // The owner answers in the next step: when it has played the answer is back, and nothing waits.
    expect(tag(dress(t, beatOf(t, 't7')))?.text).toBe('task, now a pull request')
    expect(tag(dress(t, beatOf(t, 't8')))?.text).toBe('task, now a pull request')
    // Before the ask the work is not waiting for anything.
    expect(tag(dress(t, beatOf(t, 't5')))?.text).toBe('task, now a pull request')

    // The same ask by a step that keeps its place while it waits (the fixture as it is): the record holds no
    // such hold, and the tag says nothing of waiting while the owner is free.
    const keeps = tell(factoryDoc(spec.shapes, spec.connectors), scenario({ steps: toldSplitSteps }))
    expect(leadSpans(keeps).some((span) => span.kind === 'hold' && span.reason === 'answer')).toBe(false)
    expect(tag(dress(keeps, beatOf(keeps, 't6')))?.text).toBe('task, now a pull request')
  })

  it('a call of its own that stands in line where no person answers: the tag says it waits, as the plate says in line', () => {
    // Friday 18:00 and the tools keep office hours: the agent's tool call stands in line there until Monday.
    const spec = ticketToPr()
    for (const [closed, step] of [['tools', 's5'], ['model', 's4']] as const) {
      const shapes = spec.shapes.map((shape) => (shape.id === closed ? { ...shape, hours: 'office' as const } : shape))
      const t = tell(factoryDoc(shapes, spec.connectors), scenario({ steps: toldTicketSteps, clock: { day: 4, hour: 18 }, starts: [{ at: { node: 'ticket' }, when: 0, label: 'Ticket 7' }] }))
      const beat = beatOf(t, step)
      const facts = factsOf(t.run, t.reader, t.graph, beat)
      expect(facts.waitedFor).toBe('line')
      expect(facts.waited).toBeGreaterThan(2 * 86_400)
      const worn = dress(t, beat)
      // One wait, said one way: nobody answers at a tool or a model.
      expect(plate(worn)).toEqual({ id: 'story-plate', at: { node: closed }, text: `Waits ${formatSpan(facts.waited)} in line`, tone: 'plain' })
      expect(tag(worn)).toEqual({ id: 'story-name', at: { item: lead(t).id }, title: 'Ticket 7', text: 'task, waiting' })
    }
  })

  it('a visit that asks and lets go, with no step for the ask: the stop that brings the work there says the wait, on the tag and where it arrived', () => {
    // The release step lets go while the owner has its ask, and the owner takes five minutes.
    const spec = toldSplit()
    const letsGo = spec.connectors.map((connector) => (connector.id === 'g' ? { ...connector, parks: true } : connector))
    const doc = factoryDoc(spec.shapes, letsGo)
    const arrives = (t: Told): Beat => t.beats.find((beat) => beat.nodes.includes('router') && beat.nodes.includes('release')) as Beat
    const waits = { id: 'story-plate', at: { node: 'release' }, text: 'Waits 5 min for an answer', tone: 'plain' }
    // The path the lead finds by itself: the ask rides in the stop of the hand-off into the release step.
    const walk = tell(doc, scenario())
    expect(arrives(walk).steps).toEqual([])
    expect(tag(dress(walk, arrives(walk)))?.text).toBe('task, now a pull request, waiting for an answer')
    expect(plate(dress(walk, arrives(walk)))).toEqual(waits)
    // A story with no step for the ask: the same, at the step that brings the work there.
    const without = tell(doc, scenario({ steps: toldSplitSteps.filter((step) => step.id !== 't6' && step.id !== 't7') }))
    expect(tag(dress(without, beatOf(without, 't5')))?.text).toBe('task, now a pull request, waiting for an answer')
    expect(plate(dress(without, beatOf(without, 't5')))).toEqual(waits)
    // Over a weekend the plate says the whole of it.
    const friday = tell(doc, scenario({ clock: { day: 4, hour: 17.5 } }))
    const waited = factsOf(friday.run, friday.reader, friday.graph, arrives(friday)).waited
    expect(waited).toBeGreaterThan(2 * 86_400)
    expect(plate(dress(friday, arrives(friday)))).toEqual({ ...waits, text: `Waits ${formatSpan(waited)} for an answer` })
    // Where a step tells the ask the wait is that stop's: the stop before it wears how the work left the router.
    const told6 = tell(doc, scenario({ steps: toldSplitSteps }))
    expect(tag(dress(told6, beatOf(told6, 't5')))?.text).toBe('task, now a pull request')
    expect(plate(dress(told6, beatOf(told6, 't5')))).toMatchObject({ at: { node: 'router' }, text: 'Mixed' })
    expect(tag(dress(told6, beatOf(told6, 't6')))?.text).toBe('task, now a pull request, waiting for an answer')
  })

  it('a join: the part that came first waits for the others, and the name tag says so with the plate', () => {
    const spec = toldSplit()
    const t = tell(factoryDoc(spec.shapes, spec.connectors), scenario({ steps: toldSplitSteps, clock: { day: 4, hour: 16 } }))
    const join = beatOf(t, 't4')
    // The first hop of the step is a copy made at the split; the work itself arrives in the same step.
    expect(join.moves.length).toBeGreaterThan(1)
    expect(t.run.spans[join.moves[0]].item).not.toBe(lead(t).id)
    expect(join.moves.some((id) => t.run.spans[id].item === lead(t).id)).toBe(true)
    const worn = dress(t, join)
    const waited = factsOf(t.run, t.reader, t.graph, join).waited
    expect(waited).toBeGreaterThan(0)
    expect(plate(worn)).toEqual({ id: 'story-plate', at: { node: 'router' }, text: `Waits ${formatSpan(waited)} for the other parts`, tone: 'plain' })
    expect(tag(worn)).toMatchObject({ at: { item: lead(t).id }, title: 'pull request', text: 'task, now a pull request, waiting' })
    // The step after it does not wait.
    expect(tag(dress(t, beatOf(t, 't5')))?.text).toBe('task, now a pull request')
  })

  it('the seconds an agent takes to get a computer do not hide how CI ended', () => {
    const t = toldTicket()
    const red = beatOf(t, 's8')
    expect(factsOf(t.run, t.reader, t.graph, red).waited).toBeGreaterThan(0)
    expect(plate(dress(t, red))).toEqual({ id: 'story-plate', at: { node: 'ci' }, text: 'Failed', tone: 'bad' })
    expect(tag(dress(t, red))?.text).toBe('task, now a pull request, lap 2')
    expect(plate(dress(t, beatOf(t, 's11')))).toEqual({ id: 'story-plate', at: { node: 'ci' }, text: 'Passed', tone: 'good' })
  })
})

describe('dressFor: the last step', () => {
  /** The line of totals an ending prints for the one piece of work a story follows, from the record. */
  function lineOf(t: Told, people: number, touches: number): string {
    const item = lead(t)
    const elapsed = (item.ended as number) - item.born
    const cost = t.reader.caseOf(item.case).items.reduce((sum, one) => sum + one.cost, 0)
    return endLine({ ...t.run.totals, leadTime: { typical: elapsed, slow: elapsed }, cost, touches }, item.fate, people)
  }

  it('the end plate on the shape the journey ends at: "Done" and one line of totals', () => {
    const last = told.beats[told.beats.length - 1]
    const worn = dress(told, last)
    expect(plate(worn)).toEqual({ id: 'story-plate', at: { node: 'n_production' }, title: 'Done', text: lineOf(told, 0, 0), tone: 'good' })
    expect(plate(worn)?.text).toBe(`${formatSpan(told.run.ended)}, ${formatMoney(told.run.totals.cost)}, no person touched it`)
    expect(worn.caption).toEqual({ text: 'And production. Nobody in this story read the code.', tone: 'plain' })
    expect(worn.callouts).toHaveLength(2)
    // Only the last step has it.
    for (const beat of told.beats.slice(0, -1)) expect(plate(dress(told, beat))?.title).toBeUndefined()
  })

  it('counts the people who touched it', () => {
    const t = toldTicket()
    const worn = dress(t, t.beats[t.beats.length - 1])
    expect(plate(worn)).toEqual({ id: 'story-plate', at: { node: 'production' }, title: 'Done', text: lineOf(t, 1, 1), tone: 'good' })
    expect(plate(worn)?.text.endsWith(', one person, once')).toBe(true)
  })

  it('a journey that ends badly says so, in its tone', () => {
    const ending = (outcomes: Record<string, number>): Told =>
      tell(
        factoryDoc(
          [
            { id: 'ticket', role: 'source', by: 'system', makes: 'task' },
            { id: 'tests', by: 'code', takes: 60, outcomes },
          ],
          [{ id: 'a', from: 'ticket', to: 'tests' }],
        ),
        scenario(),
      )
    const failed = ending({ failed: 1 })
    expect(lead(failed).fate).toBe('failed')
    expect(plate(dress(failed, failed.beats[failed.beats.length - 1]))).toEqual({ id: 'story-plate', at: { node: 'tests' }, title: 'Failed here', text: lineOf(failed, 0, 0), tone: 'bad' })
    const dropped = ending({ dropped: 1 })
    expect(lead(dropped).fate).toBe('dropped')
    expect(plate(dress(dropped, dropped.beats[dropped.beats.length - 1]))).toMatchObject({ at: { node: 'tests' }, title: 'Dropped here', tone: 'plain' })
  })

  it('comes once the last step has arrived (9.5): while it still glides, the step wears what any other would', () => {
    const last = told.beats[told.beats.length - 1]
    expect(last.moves.length).toBeGreaterThan(0)
    // On its way to production: the name tag, and no "Done" on a shape the work has not reached.
    const gliding = dress(told, last, { arrived: false })
    expect(plate(gliding)).toBeUndefined()
    expect(tag(gliding)).toEqual(tag(dress(told, last)))
    expect(gliding.caption).toEqual(dress(told, last).caption)
    // Arrived, and when nothing is said (a stop at rest, as a slide shows it): the end plate.
    expect(plate(dress(told, last, { arrived: true }))).toEqual(plate(dress(told, last)))
    expect(plate(dress(told, last))?.title).toBe('Done')
    // A last step that leaves on an outcome wears that outcome while it glides, like any step with a hop.
    const passes = again.beats[again.beats.length - 1]
    expect(plate(dress(again, passes, { arrived: false }))).toEqual({ id: 'story-plate', at: { node: 'n_evaluator' }, text: 'Passed', tone: 'good' })
    expect(plate(dress(again, passes))?.at).toEqual({ node: 'n_pr' })
    expect(plate(dress(again, passes))?.title).toBeDefined()
    // No other step is touched by it.
    for (const beat of told.beats.slice(0, -1)) expect(dress(told, beat, { arrived: false })).toEqual(dress(told, beat))
  })

  it('a last step in which nothing moves has nothing to wait for: the end plate is there at once', () => {
    const closing: ScenarioStep = { id: 'closing', hops: [], say: 'That is the whole of it.' }
    const t = toldTicket([...toldTicketSteps, closing])
    const last = t.beats[t.beats.length - 1]
    expect(last.steps).toEqual(['closing'])
    expect(last.moves).toEqual([])
    expect(plate(dress(t, last, { arrived: false }))).toEqual(plate(dress(t, last)))
    expect(plate(dress(t, last, { arrived: false }))).toMatchObject({ at: { node: 'production' }, title: 'Done' })
  })
})

describe('dressFor: the route', () => {
  const t = toldTicket()

  it('lights every shape and connector of the steps so far, and nothing of the steps to come', () => {
    expect(dress(t, t.beats[0], { route: true }).spotlight).toEqual({ nodes: ['ticket', 'agent'], edges: ['e1'] })
    const at = 6
    const worn = dress(t, t.beats[at], { route: true })
    const nodes = new Set(t.beats.slice(0, at + 1).flatMap((beat) => [...beat.nodes]))
    const edges = new Set(t.beats.slice(0, at + 1).flatMap((beat) => [...beat.edges]))
    expect(new Set(worn.spotlight?.nodes)).toEqual(nodes)
    expect(new Set(worn.spotlight?.edges)).toEqual(edges)
    expect(worn.spotlight?.nodes).toHaveLength(nodes.size)
    expect(worn.spotlight?.nodes).not.toContain('reviewer')
    expect(worn.spotlight?.edges).not.toContain('e9')
    // The caption and the plates are unchanged by it.
    expect(worn.caption).toEqual(dress(t, t.beats[at]).caption)
    expect(worn.callouts).toEqual(dress(t, t.beats[at]).callouts)
  })

  it('without it the core lights the step by itself', () => {
    for (const beat of t.beats) expect(dress(t, beat).spotlight).toBeNull()
  })
})

describe('dressFor: a draft', () => {
  const t = toldTicket()

  it('what is being typed for the step on the stage is shown in place of the document', () => {
    expect(dress(t, beatOf(t, 's7'), { draft: { step: 's7', say: 'CI wak', title: 'CI' } }).caption).toEqual({ title: 'CI', text: 'CI wak', tone: 'plain' })
    expect(dress(t, beatOf(t, 's7'), { draft: { step: 's7', title: 'Only a title' } }).caption).toEqual({ title: 'Only a title', text: 'CI runs.', tone: 'plain' })
  })

  it('a draft of another step, or none, leaves the document\'s words', () => {
    expect(dress(t, beatOf(t, 's7'), { draft: { step: 's8', say: 'Typing elsewhere' } }).caption).toEqual({ text: 'CI runs.', tone: 'plain' })
    expect(dress(t, beatOf(t, 's7'), { draft: null }).caption).toEqual({ text: 'CI runs.', tone: 'plain' })
  })
})

describe('dressFor: which shapes are on the stage is the playback\'s (6.6)', () => {
  it('says nothing about it: a caption, callouts and a spotlight, at the start and at every step', () => {
    const t = toldTicket()
    for (const beat of [null, ...t.beats]) expect(Object.keys(dress(t, beat, { route: true })).sort()).toEqual(['callouts', 'caption', 'spotlight'])
  })
})

describe('dressFor: a diagram inside a shape', () => {
  const d = startDiagram('Inside')
  d.layer('main', { name: 'Main', color: '#8a94a6' })
  d.shape('main', 'chat', { concept: 'chat-message', at: [0, 0] })
  d.shape('main', 'agent', { concept: 'ephemeral-agent', label: 'Coding agent', at: [240, 0] })
  d.shape('main', 'release', { concept: 'release', at: [480, 0] })
  d.link('chat', 'agent', handOff)
  d.link('agent', 'release', handOff)
  const inner = d.diagram('inside', 'Inside an agent')
  inner.layer('main', { name: 'Agent', color: '#8a94a6' })
  inner.shape('main', 'in', { concept: 'chat-message', at: [0, 0] })
  inner.shape('main', 'guard', { concept: 'guardrail', at: [240, 0] })
  inner.shape('main', 'loop', { concept: 'agent-loop', at: [480, 0] })
  inner.shape('main', 'evaluator', { concept: 'evaluator', at: [720, 0] })
  inner.shape('main', 'handoff', { concept: 'handoff', at: [960, 0] })
  inner.link('in', 'guard', handOff)
  inner.link('guard', 'loop', handOff)
  inner.link('loop', 'evaluator', handOff)
  inner.link('evaluator', 'handoff', on('passed'))
  inner.link('evaluator', 'loop', on('failed', 'warn'))
  d.explode('agent', 'inside')
  const built = d.build()
  const walk = walkOf(built)
  const passed = walk.beats.find((beat) => beat.edges.includes('e_inside_evaluator_to_handoff')) as Beat

  it('a plate is on a shape of the diagram the step is in, when that diagram is on the stage', () => {
    expect(passed.scope).toBe('n_agent')
    expect(plate(dress(walk, passed))).toEqual({ id: 'story-plate', at: { node: 'n_inside_evaluator' }, text: 'Passed', tone: 'good' })
    expect(dress(walk, walk.beats[1]).caption?.text).toBe('Inside Coding agent: Chat message hands the request to Guardrail.')
  })

  it('no plate is given for a shape of a diagram that is not the one on the stage', () => {
    for (const beat of walk.beats) {
      for (const scope of ['', 'n_agent', 'n_release']) {
        const worn = dress(walk, beat, { scope })
        if (scope !== beat.scope) expect(plate(worn)).toBeUndefined()
        // The name tag is pinned to the work itself: the stage draws it where the work is in the picture.
        expect(tag(worn)).toMatchObject({ at: { item: lead(walk).id } })
      }
    }
    // The story ends in the main diagram: with the inner one on the stage there is no end plate.
    const last = walk.beats[walk.beats.length - 1]
    expect(plate(dress(walk, last))).toMatchObject({ at: { node: 'n_release' }, title: 'Done' })
    expect(plate(dress(walk, last, { scope: 'n_agent' }))).toBeUndefined()
  })

  it('the route is that of the diagram on the stage', () => {
    const outer = dress(walk, passed, { scope: '', route: true })
    expect(outer.spotlight).toEqual({ nodes: ['n_chat', 'n_agent'], edges: ['e_chat_to_agent'] })
    const within = dress(walk, passed, { route: true })
    expect(within.spotlight?.nodes).toEqual(['n_inside_in', 'n_inside_guard', 'n_inside_loop', 'n_inside_evaluator', 'n_inside_handoff'])
    // A diagram the story never enters has no route.
    expect(dress(walk, passed, { scope: 'n_release', route: true }).spotlight).toBeNull()
  })
})

describe('dressFor: whatever the run', () => {
  const all = (t: Told): Dress[] => [null, ...t.beats].map((beat) => dress(t, beat, { route: true }))

  it('never gives more than two callouts, and at most one of them on a shape', () => {
    const silent = toldTicket(toldTicketSteps.map((step) => (['s4', 's9', 's10'].includes(step.id) ? { ...step, say: '' } : step)))
    const runs = [
      told,
      again,
      toldTicket(),
      toldTicket(toldTicketSteps, { day: 4, hour: 17 }),
      silent,
      walkOf(ticketDoc()),
      walkOf(ticketDoc(), 'each'),
      streamOf(ticketDoc()),
    ]
    for (const t of runs) {
      for (const worn of all(t)) {
        expect(worn.callouts.length).toBeLessThanOrEqual(2)
        expect(worn.callouts.filter((callout) => 'node' in callout.at).length).toBeLessThanOrEqual(1)
        expect(worn.callouts.filter((callout) => 'item' in callout.at).length).toBeLessThanOrEqual(1)
        expect(new Set(worn.callouts.map((callout) => callout.id)).size).toBe(worn.callouts.length)
      }
    }
  })

  it('a stream of work: the story follows the first piece, and its ending is that piece\'s own', () => {
    const stream = streamOf(ticketDoc())
    expect(stream.run.totals.started).toBeGreaterThan(1)
    const worn = all(stream)
    expect(worn[0].caption?.title).toBe(stream.scenario.name)
    for (const one of worn.slice(1)) expect(tag(one)).toMatchObject({ at: { item: lead(stream).id } })
    const end = plate(worn[worn.length - 1])
    const item = lead(stream)
    if (item.ended !== null) {
      // One piece of work of many: its own time and bill, not the day's.
      expect(end?.text.startsWith(`${formatSpan(item.ended - item.born)}, `)).toBe(true)
      expect(end?.text).not.toContain(formatMoney(stream.run.totals.cost))
    } else expect(end?.title).toBe('Still here when the run stopped')
  })

  it('another piece of work followed: the name tag and the ending are that piece\'s', () => {
    const stream = streamOf(ticketDoc())
    const second = stream.run.items.filter((item) => item.parent === null)[1]
    expect(second.id).not.toBe(lead(stream).id)
    const beats = stream.reader.beats({ case: second.case })
    expect(beats.length).toBeGreaterThan(0)
    const followed: Told = { ...stream, beats }
    for (const beat of beats) expect(tag(dress(followed, beat))).toMatchObject({ at: { item: second.id } })
    const end = plate(dress(followed, beats[beats.length - 1]))
    if (second.ended !== null) expect(end?.text.startsWith(`${formatSpan(second.ended - second.born)}`)).toBe(true)
    // It is called by its own name, or by its kind when it has none: never by the name the story gives its lead.
    const named = scenario({ load: 'stream', clock: { lasts: 2 * 3600 }, starts: [{ at: { node: 'ticket' }, when: 0, label: 'Fix the login bug' }] })
    const busy = tell(ticketDoc(), named)
    expect(tag(dress(busy, busy.beats[0]))).toMatchObject({ at: { item: lead(busy).id }, title: 'Fix the login bug' })
    const other = busy.run.items.filter((item) => item.parent === null && item.case !== leadCase(busy.run))[1]
    expect(other.label).toBeUndefined()
    const others = busy.reader.beats({ case: other.case })
    expect(others.length).toBeGreaterThan(0)
    for (const beat of others) {
      const worn = tag(dress({ ...busy, beats: others }, beat))
      expect(worn).toMatchObject({ at: { item: other.id } })
      expect(worn?.title).not.toBe('Fix the login bug')
      expect(['task', 'pull request']).toContain(worn?.title)
    }
    // A piece of the stream with a label of its own wears that.
    const labelled = { ...busy, run: { ...busy.run, items: busy.run.items.map((item) => (item.id === other.id ? { ...item, label: 'Rotate the keys' } : item)) } }
    expect(tag(dress({ ...labelled, beats: others }, others[0]))).toMatchObject({ at: { item: other.id }, title: 'Rotate the keys' })
    // The lead is the piece of work the reader marks (4.2): the story's name for its work goes where the mark is.
    const marks = Object.assign(Object.create(busy.reader) as RunReader, { cases: () => busy.reader.cases().map((one) => ({ ...one, lead: one.case === other.case })) })
    expect(tag(dressFor(busy.doc, busy.graph, busy.run, marks, busy.scenario, others[0], { beats: others, scope: others[0].scope, nameTag: true }))).toMatchObject({ at: { item: other.id }, title: 'Fix the login bug' })
  })

  it('a second piece of work that steps into a told story does not take the name tag', () => {
    const steps: ScenarioStep[] = [toldTicketSteps[0], { id: 'second', hops: [{ edge: 'e1' }], say: 'Another ticket comes in.' }, toldTicketSteps[5]]
    const t = toldTicket(steps)
    const beat = beatOf(t, 'second')
    expect(t.run.spans[beat.moves[0]].case).not.toBe(leadCase(t.run))
    const worn = dress(t, beat)
    // The lead is at work on the agent; the newcomer waits in line there, which the plate says.
    expect(tag(worn)).toEqual({ id: 'story-name', at: { item: lead(t).id }, title: 'task', text: '' })
    const waited = factsOf(t.run, t.reader, t.graph, beat).waited
    expect(plate(worn)).toEqual({ id: 'story-plate', at: { node: 'agent' }, text: `Waits ${formatSpan(waited)} in line`, tone: 'plain' })
  })

  it('a run with no beats has a start and nothing else', () => {
    const empty = tell(factoryDoc([], []), scenario({ name: 'Nothing yet' }))
    expect(empty.beats).toHaveLength(0)
    expect(dress(empty, null, { route: true })).toEqual({ caption: { title: 'Nothing yet', text: 'No steps yet.' }, callouts: [], spotlight: null })
  })

  it('a story whose connectors are gone keeps its captions and puts nothing on shapes the work never reached', () => {
    const spec = ticketToPr()
    const t = tell(factoryDoc(spec.shapes, []), scenario({ steps: toldTicketSteps }))
    const worn = all(t)
    t.beats.forEach((beat, index) => {
      const one = worn[index + 1]
      expect(one.caption).toEqual({ text: toldTicketSteps[index].say.trim(), tone: 'plain' })
      expect(one.spotlight).toBeNull()
      expect(one.callouts.filter((callout) => 'node' in callout.at && callout.at.node !== 'ticket')).toEqual([])
      expect(beat.moves).toHaveLength(0)
    })
  })
})

describe('dressFor: steps told together (4.6)', () => {
  // The gateway's call to the model, and the way back from the agent to CI, are told with the step before them.
  const steps = toldTicketSteps.map((step) => (['s4', 's9', 's10'].includes(step.id) ? { ...step, say: '' } : step))
  const t = toldTicket(steps)

  it('one caption, the first step\'s; the tag and the plate are about where the beat ends and what it leaves on', () => {
    const back = beatOf(t, 's8')
    expect(back.steps).toEqual(['s8', 's9', 's10'])
    const worn = dress(t, back)
    expect(worn.caption).toEqual({ text: 'CI is red: the failure goes back to the agent.', tone: 'bad' })
    // The failure keeps its plate, though the beat goes on to the agent and back to CI.
    expect(plate(worn)).toEqual({ id: 'story-plate', at: { node: 'ci' }, text: 'Failed', tone: 'bad' })
    // The work ends the beat at CI, a second time.
    expect(tag(worn)).toEqual({ id: 'story-name', at: { item: lead(t).id }, title: 'pull request', text: 'task, now a pull request, lap 2' })
    expect(worn.callouts).toHaveLength(2)
    expect(worn.spotlight).toBeNull()
  })

  it('two calls told together leave the tag on the work, which does not wait', () => {
    const asked = beatOf(t, 's3')
    expect(asked.steps).toEqual(['s3', 's4'])
    const worn = dress(t, asked)
    expect(worn.caption).toEqual({ text: toldTicketSteps[2].say.trim(), tone: 'plain' })
    expect(worn.callouts).toEqual([{ id: 'story-name', at: { item: lead(t).id }, title: 'task', text: '' }])
  })

  it('a step of such a beat can be dressed by itself: its own caption and plate', () => {
    const fix = beatOfStep(t.run, t.graph, beatOf(t, 's8'), 's9')
    const worn = dress(t, fix)
    expect(worn.caption).toEqual({ text: 'agent hands the pull request to pr.', tone: 'plain' })
    expect(plate(worn)).toBeUndefined()
    expect(tag(worn)?.text).toBe('task, now a pull request, lap 2')
  })
})

describe('dressFor: a tour (2.3, 9.5)', () => {
  const STOPS: Array<[title: string, at: string, shows: string[]]> = [
    ['The agent', 'agent', ['ticket', 'agent']],
    ['Its computers', 'computers', ['computers']],
    ['Behind a gateway', 'gateway', ['gateway', 'model']],
    ['Tools', 'tools', ['tools']],
    ['What people see', 'conversation', ['conversation']],
    ['A pull request', 'pr', ['pr', 'ci']],
    ['Two reviewers', 'reviewer', ['reviewerAgent', 'reviewer']],
    ['Out', 'production', ['merge', 'production']],
  ]
  const steps: ScenarioStep[] = STOPS.map(([title, at, shows], index) => ({
    id: `p${index + 1}`,
    hops: [],
    title,
    say: `Part ${index + 1} of the line.`,
    at: { node: at },
    shows: shows.map((node) => ({ node })),
  }))
  // Eight captions, a part brought in with each, and nothing listed: it tells the drawing and sends nothing.
  const tour = scenario({ name: 'The line, part by part', about: '', steps })
  const t = tell(ticketDoc(), tour, 'grouped', 'lead')

  it('is a tour, and its run has no work in it', () => {
    expect(isTour(tour)).toBe(true)
    expect(t.run.items).toEqual([])
    expect(t.beats.map((beat) => beat.steps)).toEqual(steps.map((step) => [step.id]))
  })

  it('at the title: the name, and how many steps there are; nothing worn, everything lit', () => {
    expect(dress(t, null)).toEqual({ caption: { title: 'The line, part by part', text: "8 steps. Press ' to begin." }, callouts: [], spotlight: null })
    expect(dress({ ...t, scenario: { ...tour, about: 'Eight parts, one at a time.' } }, null).caption?.text).toBe('Eight parts, one at a time.')
  })

  it('at every step: the caption is the step\'s, and there is no name tag and no end plate', () => {
    t.beats.forEach((beat, index) => {
      const worn = dress(t, beat)
      expect(worn.caption).toEqual({ title: STOPS[index][0], text: `Part ${index + 1} of the line.`, tone: 'plain' })
      expect(worn.callouts).toEqual([])
    })
  })

  it('lights the shape the step points at and the parts it brought in, with the connectors between them', () => {
    expect(t.beats.map((beat) => dress(t, beat).spotlight)).toEqual([
      { nodes: ['agent', 'ticket'], edges: ['e1'] },
      { nodes: ['computers'], edges: [] },
      { nodes: ['gateway', 'model'], edges: ['e5'] },
      { nodes: ['tools'], edges: [] },
      { nodes: ['conversation'], edges: [] },
      { nodes: ['pr', 'ci'], edges: ['e8'] },
      { nodes: ['reviewer', 'reviewerAgent'], edges: ['e11'] },
      { nodes: ['production', 'merge'], edges: ['e15'] },
    ])
    // The core alone would light only the shape the caption points at.
    expect(t.beats.map((beat) => [...beat.nodes])).toEqual(STOPS.map(([, at]) => [at]))
  })

  it('lights what a step names under lights with them, and a step that names lights and nothing else lights those, not the whole drawing', () => {
    const lights: ScenarioStep['lights'] = [{ node: 'production' }, { edge: 'e15' }, { node: 'agent' }, { edge: 'e15' }, { node: 'nowhere' }, { node: 'ci', diagram: 'inner' }]
    const lit = tell(ticketDoc(), { ...tour, steps: [{ ...steps[0], lights }, { id: 'only', hops: [], say: 'Meanwhile a change ships.', lights }, { id: 'whole', hops: [], say: 'The whole line.' }, ...steps.slice(1)] }, 'grouped', 'lead')
    expect(isTour(lit.scenario)).toBe(true)
    // The agent and its ticket as before, then the lit shape and the lit connector; the ends of the connector are not lit by it.
    expect(dress(lit, lit.beats[0]).spotlight).toEqual({ nodes: ['agent', 'ticket', 'production'], edges: ['e1', 'e15'] })
    expect(dress(lit, lit.beats[1]).spotlight).toEqual({ nodes: ['production', 'agent'], edges: ['e15'] })
    // A step that names nothing at all is about the whole drawing, as before.
    expect(dress(lit, lit.beats[2]).spotlight?.nodes).toHaveLength(ticketToPr().shapes.length)
    // Of that step alone, and not with the switch off.
    expect(dress(lit, lit.beats[3]).spotlight).toEqual(dress(t, t.beats[1]).spotlight)
    expect(dress(lit, lit.beats[0], { dim: false }).spotlight).toBeNull()
    expect(dress(lit, lit.beats[1], { dim: false }).spotlight).toBeNull()
    // The route so far holds the lights of the steps so far.
    expect(dress(lit, lit.beats[3], { route: true }).spotlight?.nodes).toEqual(expect.arrayContaining(['agent', 'ticket', 'computers', 'production']))
    expect(dress(lit, lit.beats[3], { route: true }).spotlight?.edges).toContain('e15')
  })

  it('with "Dim what the step does not touch" off nothing steps back; another diagram on the stage is left alone', () => {
    for (const beat of t.beats) {
      expect(dress(t, beat, { dim: false }).spotlight).toBeNull()
      expect(dress(t, beat, { scope: 'agent' }).spotlight).toBeNull()
      expect(dress(t, beat, { dim: false }).callouts).toEqual([])
    }
  })

  it('the route of a tour, when a person asks for it, is every part told so far, this step\'s with them', () => {
    // After three steps: the agent and its ticket, the computers, the gateway and the model, and what connects them.
    expect(dress(t, t.beats[2], { route: true }).spotlight).toEqual({ nodes: ['agent', 'ticket', 'computers', 'gateway', 'model'], edges: ['e1', 'e3', 'e4', 'e5'] })
    t.beats.forEach((beat, index) => {
      const route = dress(t, beat, { route: true }).spotlight
      const own = dress(t, beat).spotlight
      // Asking for the route never puts out what the step itself lights, and nothing of a step still to come is lit.
      for (const node of own?.nodes ?? []) expect(route?.nodes).toContain(node)
      for (const edge of own?.edges ?? []) expect(route?.edges).toContain(edge)
      const told = new Set(STOPS.slice(0, index + 1).flatMap(([, at, shows]) => [at, ...shows]))
      expect(new Set(route?.nodes)).toEqual(told)
      // It is lit whatever "Dim what the step does not touch" says: it is asked for by itself.
      expect(dress(t, beat, { route: true, dim: false }).spotlight).toEqual(route)
    })
    // At the last step the whole line is lit, connector by connector between the parts.
    const last = dress(t, t.beats[7], { route: true }).spotlight
    expect(new Set(last?.nodes)).toEqual(new Set(ticketToPr().shapes.map((shape) => shape.id)))
    expect(new Set(last?.edges)).toEqual(new Set(ticketToPr().connectors.map((connector) => connector.id)))
    // Put out, only the step.
    expect(dress(t, t.beats[7]).spotlight).toEqual({ nodes: ['production', 'merge'], edges: ['e15'] })
    // Before the first step nothing is lit, with the route or without.
    expect(dress(t, null, { route: true }).spotlight).toBeNull()
  })

  it('has no name tag and no plate whatever the run holds: a tour that is given a stream', () => {
    const busy = tell(ticketDoc(), { ...tour, load: 'stream', clock: { ...tour.clock, lasts: 2 * 3600 } })
    expect(isTour(busy.scenario)).toBe(true)
    expect(busy.run.items.length).toBeGreaterThan(0)
    expect(busy.beats).toHaveLength(8)
    for (const beat of busy.beats) {
      const worn = dress(busy, beat)
      expect(worn.callouts).toEqual([])
      expect(worn.caption?.title).toBe(STOPS[beat.index][0])
    }
  })

  it('a step that points at nothing and brings nothing in is about the whole drawing: nothing steps back', () => {
    const words = tell(ticketDoc(), scenario({ name: 'Words', steps: [steps[0], { id: 'all', hops: [], say: 'That is the whole line.' }] }), 'grouped', 'lead')
    const worn = dress(words, words.beats[1])
    expect(worn.caption).toEqual({ text: 'That is the whole line.', tone: 'plain' })
    expect(new Set(worn.spotlight?.nodes)).toEqual(new Set(ticketToPr().shapes.map((shape) => shape.id)))
    expect(new Set(worn.spotlight?.edges)).toEqual(new Set(ticketToPr().connectors.map((connector) => connector.id)))
    expect(dress(words, words.beats[1], { dim: false }).spotlight).toBeNull()
  })

  it('a part named in another diagram is not this one\'s; a zone comes with what stands in it', () => {
    const elsewhere = tell(ticketDoc(), scenario({ steps: [{ id: 'far', hops: [], say: 'Inside.', shows: [{ node: 'agent', diagram: 'g_inside' }] }] }), 'grouped', 'lead')
    expect(dress(elsewhere, elsewhere.beats[0]).spotlight).toBeNull()
    const doc = factoryDoc(
      [
        { id: 'ticket', role: 'source', by: 'system', makes: 'task', x: 0 },
        { id: 'agent', by: 'agent', takes: 60, x: 400 },
        { id: 'tools', by: 'system', takes: 1, x: 600 },
        { id: 'sandbox', kind: 'zone', x: 500, width: 500, depth: 300 },
        { id: 'far', by: 'system', x: 2000 },
      ],
      [
        { id: 'a', from: 'ticket', to: 'agent' },
        { id: 'b', from: 'agent', to: 'far' },
        { id: 'c', from: 'agent', to: 'tools', role: 'call' },
      ],
    )
    const zoned = tell(doc, scenario({ steps: [{ id: 'zone', hops: [], say: 'Each of these agents lives for one job and is gone.', at: { node: 'sandbox' } }] }), 'grouped', 'lead')
    expect(zoned.graph.zones.get('sandbox')).toEqual(expect.arrayContaining(['agent', 'tools']))
    const lit = dress(zoned, zoned.beats[0]).spotlight
    expect(new Set(lit?.nodes)).toEqual(new Set(['sandbox', 'agent', 'tools']))
    expect(lit?.edges).toEqual(['c'])
  })
})

describe('dressFor: a film that leaves its captions out', () => {
  const first = told.beats[0]
  const last = told.beats[told.beats.length - 1]

  it('keeps the words of the title and of a step, which a rest is reckoned on, with the name tag and what is lit', () => {
    expect(dress(told, null, { captions: false })).toEqual(dress(told, null))
    expect(dress(told, first).caption).not.toBeNull()
    expect(dress(told, first, { captions: false })).toEqual(dress(told, first))
  })

  it('wears no end plate at the last step', () => {
    expect(plate(dress(told, last))?.title).toBe('Done')
    const bare = dress(told, last, { captions: false })
    expect(bare.caption).toEqual(dress(told, last).caption)
    expect(bare.callouts.map((callout) => callout.title)).not.toContain('Done')
    expect(tag(bare)).toEqual(tag(dress(told, last)))
  })
})

describe('dressFor: a story that says no number of its run', () => {
  const quiet = { numbers: false } as const
  it('wears no end plate and no plate of a wait, and keeps what the drawing names: the outcome and the caption', () => {
    const last = told.beats[told.beats.length - 1]
    expect(plate(dress(told, last))).toBeDefined()
    expect(plate(dress(told, last, quiet))?.text ?? '').not.toMatch(/\d/)
    expect(plate(dress(told, told.beats[4], quiet))).toEqual(plate(dress(told, told.beats[4])))
    const friday = toldTicket(toldTicketSteps, { day: 4, hour: 18 })
    const waits = friday.beats.filter((beat) => plate(dress(friday, beat))?.text.startsWith('Waits'))
    expect(waits.length).toBeGreaterThan(0)
    for (const beat of waits) {
      expect(plate(dress(friday, beat, quiet))?.text ?? '').not.toContain('Waits')
      expect(dress(friday, beat, quiet).caption).toEqual(dress(friday, beat).caption)
    }
  })

  it('the name tag says a name that was given, and no usual kind of the app', () => {
    const named = toldTicket(toldTicketSteps.map((step, i) => (i === 0 ? { ...step, hops: step.hops.map((hop) => ({ ...hop, label: 'Ticket 4711' })) } : step)))
    const worn = named.beats.map((beat) => tag(dress(named, beat, quiet)))
    expect(worn.some((one) => one?.title === 'Ticket 4711' && one.text === '')).toBe(true)
    const nameless = walkOf(ticketDoc())
    expect(tag(dress(nameless, nameless.beats[0]))).toBeDefined()
    expect(tag(dress(nameless, nameless.beats[0], quiet))).toBeUndefined()
  })
})
