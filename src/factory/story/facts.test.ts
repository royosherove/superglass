import { describe, expect, it } from 'vitest'
import { flattenToRoot } from '../../model/diagrams'
import { BUILT_IN_SCENARIOS, scenariosOf } from '../../model/factory'
import type { ArchDocument, RunSpan, RunTotals, Scenario, ScenarioStep } from '../../model/types'
import { startDiagram } from '../../samples/builder'
import { call, handOff } from '../../samples/factory/kit'
import { checkScenario, readFactory, readRun, simulate } from '../engine'
import type { Beat, FactoryGraph, RunReader } from '../engine'
import { ticketToPr, toldSplit, toldSplitSteps, toldTicketSteps } from '../engine/testcases'
import { factoryDoc, scenario } from '../engine/testkit'
import { THRESHOLDS } from '../findings'
import { WAIT_WORDS, worthTelling } from '../waits'
import { formatClock, formatMoney, formatSpan } from '../words'
import { beatOfStep, captionFor, sentenceFor } from './captions'
import { endLine, factsOf, journeyOf, lineage, restingAt, rowsOf, tellsWait, waitInWords, waitsForAnswer, waitWords } from './facts'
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

/** The spans of the piece of work the story follows, as the record has them. */
const spansOf = (t: Told): readonly RunSpan[] => t.reader.caseOf(leadCase(t.run)).spans
/** The one span of the lead's case that a step made of a kind at a shape. */
function span(t: Told, step: string, kind: RunSpan['kind'], at: string): RunSpan {
  const found = spansOf(t).filter((one) => one.step === step && one.kind === kind && one.at === at && one.via === undefined)
  expect(found).toHaveLength(1)
  return found[0]
}
/** A step as a beat of its own: the engine's beat, or its part of a beat that tells it with the step before it (4.6). */
const beatOf = (t: Told, step: string): Beat => beatOfStep(t.run, t.graph, t.beats.find((beat) => beat.steps.includes(step)) as Beat, step)
const facts = (t: Told, step: string): ReturnType<typeof factsOf> => factsOf(t.run, t.reader, t.graph, beatOf(t, step))

describe('factsOf: the ticket told step by step (6.2, field by field)', () => {
  const t = toldTicket()

  it('when: the clock at the start of the step', () => {
    for (const beat of t.beats) expect(factsOf(t.run, t.reader, t.graph, beat).clock).toBe(formatClock(t.run, beat.start))
    expect(facts(t, 's1').clock).toBe('Mon 09:00')
  })

  it('what moved, and as what: the kind in force just before the step and the one at its end', () => {
    const kinds = t.run.items[0].kinds.map(([, kind]) => kind)
    expect(kinds).toEqual(['task', 'pull-request'])
    expect(facts(t, 's1')).toMatchObject({ kindBefore: 'task', kindAfter: 'task' })
    // The agent's hand-off and the pull request's fall in one instant, and the record says the work is a pull
    // request from that instant: the kind changes on the first of the two, the one the tile turns on.
    expect(beatOf(t, 's6').start).toBe(beatOf(t, 's7').start)
    expect(t.run.items[0].kinds[1][0]).toBe(beatOf(t, 's6').start)
    expect(facts(t, 's6')).toMatchObject({ kindBefore: 'task', kindAfter: 'pull-request' })
    expect(facts(t, 's7')).toMatchObject({ kindBefore: 'pull-request', kindAfter: 'pull-request' })
    expect(facts(t, 's8')).toMatchObject({ kindBefore: 'pull-request', kindAfter: 'pull-request' })
    // What the facts say the work is at the end of a step is what the stage draws it as, at every step.
    for (const beat of t.beats) {
      const frame = t.reader.frameAt({ at: 'beat', beat, progress: 0.5 }, { scope: beat.scope })
      const tile = frame.moving.find((one) => one.item === 0)
      if (tile) expect(factsOf(t.run, t.reader, t.graph, beat).kindAfter).toBe(tile.kind)
    }
    // A call is what it carries.
    expect(facts(t, 's3')).toMatchObject({ kindBefore: 'model-call', kindAfter: 'model-call' })
    expect(facts(t, 's2')).toMatchObject({ kindBefore: 'message', kindAfter: 'message' })
  })

  it('how long it waited, and for what: the wait and hold spans before the visit', () => {
    const held = span(t, 's1', 'hold', 'agent')
    expect(held.reason).toBe('machine')
    expect(facts(t, 's1')).toMatchObject({ waited: held.end - held.start, waitedFor: 'machine' })
    expect(facts(t, 's1').waited).toBeGreaterThan(0)
    expect(facts(t, 's7')).toMatchObject({ waited: 0, waitedFor: null })
  })

  it('how long the visit took, by whom: the work span at the shape arrived at', () => {
    const cases: Array<[string, string, string]> = [
      ['s1', 'agent', 'agent'],
      ['s7', 'ci', 'code'],
      ['s12', 'reviewer', 'person'],
      ['s3', 'gateway', 'system'],
      ['s4', 'model', 'system'],
    ]
    for (const [step, at, by] of cases) {
      const work = span(t, step, 'work', at)
      expect(facts(t, step)).toMatchObject({ took: work.end - work.start, by })
      expect(work.by).toBe(by)
    }
    expect(facts(t, 's1').took).toBeGreaterThan(0)
  })

  it('the outcome it left on: what the connector of the step asks for, in its tone', () => {
    expect(facts(t, 's8')).toMatchObject({ outcome: 'failed', tone: 'bad' })
    expect(facts(t, 's11')).toMatchObject({ outcome: 'passed', tone: 'good' })
    expect(facts(t, 's12')).toMatchObject({ outcome: 'approved', tone: 'good' })
    expect(facts(t, 's6')).toMatchObject({ outcome: '', tone: 'plain' })
    expect(facts(t, 's3')).toMatchObject({ outcome: '', tone: 'plain' })
  })

  it('lap: which visit to the shape arrived at this is', () => {
    expect(facts(t, 's1').lap).toBe(1)
    expect(facts(t, 's8').lap).toBe(2) // back at the agent
    expect(facts(t, 's9').lap).toBe(2) // the pull request, again
    expect(facts(t, 's10').lap).toBe(2) // CI, again
    expect(facts(t, 's11').lap).toBe(1)
    expect(span(t, 's8', 'work', 'agent').lap).toBe(2)
  })

  it('cost and tokens so far: the totals of the run at the end of the step', () => {
    for (const beat of t.beats) {
      const totals = t.reader.totals(beat.end)
      expect(factsOf(t.run, t.reader, t.graph, beat)).toMatchObject({ cost: totals.cost, tokens: totals.tokens })
    }
    const last = factsOf(t.run, t.reader, t.graph, t.beats[t.beats.length - 1])
    expect(last.cost).toBeCloseTo(t.run.totals.cost, 9)
    expect(last.tokens).toBe(t.run.totals.tokens)
    expect(last.cost).toBeGreaterThan(0)
  })

  it('inside: nothing in the main diagram; calls: how many go out in the step', () => {
    for (const beat of t.beats) expect(factsOf(t.run, t.reader, t.graph, beat).inside).toBeNull()
    // Every call that sets out among the moves of the beat: the one the step names, and with it the calls no
    // step names and the repeats, which ride in the beat that is on the stage when they happen (4.6, T3).
    const goOut = (step: string): number => beatOf(t, step).moves.filter((id) => t.run.items[t.run.spans[id].item].call && t.run.spans[id].back !== true).length
    for (const step of toldTicketSteps) expect(facts(t, step.id).calls).toBe(goOut(step.id))
    // A step that names a call shows at least that call; a hand-off into a shape that asks nobody shows none.
    for (const step of ['s2', 's3', 's4', 's5']) expect(facts(t, step).calls).toBeGreaterThanOrEqual(1)
    expect(facts(t, 's7').calls).toBe(0)
    expect(facts(t, 's14').calls).toBe(0)
  })
})

describe('factsOf: a step that waits', () => {
  it('a person outside office hours: the wait in line before the visit, and it is worth telling', () => {
    // Friday 17:00: the pull request reaches the reviewer after hours and waits for Monday morning.
    const t = toldTicket(toldTicketSteps, { day: 4, hour: 17 })
    const waiting = span(t, 's12', 'wait', 'reviewer')
    const read = facts(t, 's12')
    expect(read).toMatchObject({ waited: waiting.end - waiting.start, waitedFor: 'line', by: 'person' })
    expect(read.waited).toBeGreaterThan(86_400)
    expect(read.took).toBe(span(t, 's12', 'work', 'reviewer').end - span(t, 's12', 'work', 'reviewer').start)
    expect(tellsWait(read)).toBe(true)
  })

  it('says what work waits for in one table of words', () => {
    expect((['line', 'answer', 'machine', 'hours', 'parts', 'batch', 'budget', 'crash', 'timer'] as const).map(waitWords)).toEqual([
      'in line',
      'for an answer',
      'for a machine',
      'for opening hours',
      'for the other parts',
      'for the rest of a batch',
      'for the budget',
      'after a crash',
      'for a timer',
    ])
  })

  it('reads those words from the product’s one table of why work waits, which the hover and Observe’s card read too (ai-factory-toc.md, T6)', () => {
    for (const reason of Object.keys(WAIT_WORDS) as Array<keyof typeof WAIT_WORDS>) expect(waitWords(reason)).toBe(WAIT_WORDS[reason])
    expect(Object.keys(WAIT_WORDS)).toHaveLength(9)
  })

  it('tells the waits the stage has signs for: one rule, `worthTelling`, and the minute written once (T2.1)', () => {
    expect(THRESHOLDS.standsStill).toBe(60)
    // Around the minute, around the visit's own length, and nothing at all: the caption's answer is the rule's.
    for (const waited of [0, 0.5, 5, 29, 30, 31, 59, 59.9, 60, 61, 600, 86_400]) {
      for (const took of [0, 2, 30, 60, 600, 7200]) {
        expect(tellsWait({ waited, took }), `waited ${waited}, took ${took}`).toBe(worthTelling(waited, took))
        expect(tellsWait({ waited, took })).toBe(worthTelling(waited, took, THRESHOLDS.standsStill))
        // As Story has told waits since it was built: a minute or more, or as long as the visit it leads to.
        expect(tellsWait({ waited, took })).toBe(waited > 0 && (waited >= 60 || waited >= took))
      }
    }
    // A wait of 40 s before a visit of 30 s has its plate in Story and its sign on the stage.
    expect(tellsWait({ waited: 40, took: 30 })).toBe(true)
    expect(tellsWait({ waited: 40, took: 50 })).toBe(false)
  })

  it('waitInWords: how long and for what; at a waiting place, in line or on its timer, only how long', () => {
    const day = 86_400
    const inbox = { role: 'wait' as const }
    const desk = { role: 'work' as const }
    // An ask in an inbox waits for an answer, and says so (9.5: "Waits 2.6 days for an answer").
    expect(waitInWords({ waited: 2.6 * day, waitedFor: 'answer' }, inbox)).toBe('2.6 days for an answer')
    // Work that is handed to a waiting place: the place is its own reason.
    expect(waitInWords({ waited: day, waitedFor: 'timer' }, inbox)).toBe('1 day')
    expect(waitInWords({ waited: day, waitedFor: 'line' }, inbox)).toBe('1 day')
    // Anywhere else every reason is said.
    expect(waitInWords({ waited: 3 * 3600, waitedFor: 'line' }, desk)).toBe(`${formatSpan(3 * 3600)} in line`)
    expect(waitInWords({ waited: day, waitedFor: 'hours' }, desk)).toBe('1 day for opening hours')
    expect(waitInWords({ waited: day, waitedFor: 'hours' }, inbox)).toBe('1 day for opening hours')
    expect(waitInWords({ waited: 60, waitedFor: 'parts' }, null)).toBe(`${formatSpan(60)} for the other parts`)
    // A wait the record gives no reason at all is only how long.
    expect(waitInWords({ waited: 60, waitedFor: null }, desk)).toBe(formatSpan(60))
  })

  it('the seconds an agent takes to get a computer are a fact, not news', () => {
    const read = facts(toldTicket(), 's1')
    expect(read.waited).toBeGreaterThan(0)
    expect(read.waited).toBeLessThan(read.took)
    expect(tellsWait(read)).toBe(false)
    expect(tellsWait({ waited: 0, took: 0 })).toBe(false)
    expect(tellsWait({ waited: 5, took: 2 })).toBe(true)
    expect(tellsWait({ waited: 60, took: 600 })).toBe(true)
  })

  it('a call that waits in an inbox: how long, with no visit of its own', () => {
    const spec = toldSplit()
    const t = tell(factoryDoc(spec.shapes, spec.connectors), scenario({ steps: toldSplitSteps, clock: { day: 4, hour: 17.5 } }))
    const asked = spansOf(t).filter((one) => one.step === 't6' && one.kind === 'wait' && one.at === 'inbox')
    expect(asked).toHaveLength(1)
    const read = facts(t, 't6')
    // The record gives the wait no reason (it stands in line there); a call in an inbox waits for an answer (9.5).
    expect(asked[0].reason).toBeUndefined()
    expect(read).toMatchObject({ waited: asked[0].end - asked[0].start, waitedFor: 'answer', took: 0, by: null })
    expect(read.calls).toBeGreaterThanOrEqual(1)
    expect(tellsWait(read)).toBe(true)
    // The owner picks the call up: the visit is theirs, and how they answered is the outcome of the step.
    const answer = spansOf(t).filter((one) => one.step === 't7' && one.kind === 'work' && one.at === 'owner')
    expect(answer).toHaveLength(1)
    expect(facts(t, 't7')).toMatchObject({ took: answer[0].end - answer[0].start, by: 'person', outcome: answer[0].outcome, tone: 'good' })
    expect(answer[0].outcome).toBe('approved')
  })

  it('a call that stands in line where no person answers waits in line, not for an answer', () => {
    // Two tickets at once, two agents, one tool that takes a call at a time: the second call stands in line.
    const doc = factoryDoc(
      [
        { id: 'tickets', role: 'source', by: 'system', makes: 'task' },
        { id: 'agent', by: 'agent', workers: 2, takes: 600 },
        { id: 'tool', by: 'system', workers: 1, takes: 120 },
      ],
      [
        { id: 'in', from: 'tickets', to: 'agent' },
        { id: 'use', from: 'agent', to: 'tool', role: 'call', carries: 'tool-call' },
      ],
    )
    const t = tell(doc, scenario({ starts: [{ at: { node: 'tickets' }, when: 0, count: 2 }] }))
    const queued = t.run.spans.filter((one) => one.kind === 'wait' && one.at === 'tool')
    expect(queued).toHaveLength(1)
    expect(queued[0].end - queued[0].start).toBeGreaterThanOrEqual(60)
    const beat = t.reader.beats({ case: queued[0].case, calls: 'each' }).find((one) => one.edges.includes('use')) as Beat
    expect(factsOf(t.run, t.reader, t.graph, beat)).toMatchObject({ waited: queued[0].end - queued[0].start, waitedFor: 'line', by: 'system' })
  })

  it('waitsForAnswer: the work is held for an answer at a moment, for a minute or more', () => {
    // The release step frees its place while it asks the owner, who is in on a Monday morning and takes five minutes.
    const spec = toldSplit()
    const letsGo = spec.connectors.map((connector) => (connector.id === 'g' ? { ...connector, parks: true } : connector))
    const t = tell(factoryDoc(spec.shapes, letsGo), scenario({ steps: toldSplitSteps }))
    const lead = leadCase(t.run)
    const held = spansOf(t).filter((one) => one.item === lead && one.kind === 'hold' && one.reason === 'answer')
    expect(held).toHaveLength(1)
    const { start, end } = held[0]
    expect(end - start).toBeGreaterThanOrEqual(60)
    expect(waitsForAnswer(t.run, t.reader, lead, start)).toBe(true)
    expect(waitsForAnswer(t.run, t.reader, lead, (start + end) / 2)).toBe(true)
    // Not before the call went out, and not once the answer is back.
    expect(waitsForAnswer(t.run, t.reader, lead, start - 1)).toBe(false)
    expect(waitsForAnswer(t.run, t.reader, lead, end)).toBe(false)
    expect(waitsForAnswer(t.run, t.reader, -1, start)).toBe(false)
    expect(waitsForAnswer(t.run, t.reader, 9999, start)).toBe(false)
    // An answer that is back within the minute is not news: the same hold, a second long.
    const quick = { ...t.run, spans: t.run.spans.map((one) => (one === held[0] ? { ...one, end: one.start + 1 } : one)) }
    expect(waitsForAnswer(quick, readRun(quick, t.graph), lead, start)).toBe(false)
    // A step that keeps its place while it asks is not held at all.
    const keeps = tell(factoryDoc(spec.shapes, spec.connectors), scenario({ steps: toldSplitSteps }))
    expect(waitsForAnswer(keeps.run, keeps.reader, leadCase(keeps.run), start)).toBe(false)
  })
})

describe('factsOf: a visit that asks, lets go and is held for the answer', () => {
  // The engine's split fixture, its release step letting go while the owner has the ask (`parks`). A Monday
  // morning: the owner is in and takes five minutes. The step works a minute, asks, and works a minute more
  // once the answer is back.
  const spec = toldSplit()
  const letsGo = spec.connectors.map((connector) => (connector.id === 'g' ? { ...connector, parks: true } : connector))
  const doc = factoryDoc(spec.shapes, letsGo)
  const atRelease = (t: Told): RunSpan[] => spansOf(t).filter((one) => one.item === leadCase(t.run) && one.at === 'release' && one.via === undefined)
  /** The stop that brings the work to the release step. */
  const arrives = (t: Told): Beat => t.beats.find((beat) => beat.nodes.includes('router') && beat.nodes.includes('release')) as Beat

  it('the time it is held is not time the visit took: it is the time of whoever answers', () => {
    const t = tell(doc, scenario({ steps: toldSplitSteps }))
    expect(atRelease(t).map((one) => one.kind)).toEqual(['work', 'hold', 'work'])
    const [before, hold, after] = atRelease(t)
    expect(hold.reason).toBe('answer')
    expect(hold.end - hold.start).toBe(300)
    const read = facts(t, 't5')
    expect(read).toMatchObject({ took: 120, by: 'code' })
    expect(read.took).toBe(before.end - before.start + (after.end - after.start))
    expect(read.took).toBe(after.end - before.start - (hold.end - hold.start))
    // The five minutes are said once, at the step that tells the answer.
    expect(facts(t, 't7')).toMatchObject({ took: 300, by: 'person' })
  })

  it('a step tells the ask: the wait is that stop\'s, and the stop that brings the work there says none', () => {
    const t = tell(doc, scenario({ steps: toldSplitSteps }))
    expect(arrives(t).steps).toEqual(['t5'])
    const read = factsOf(t.run, t.reader, t.graph, arrives(t))
    expect(read).toMatchObject({ waited: 0, waitedFor: null })
    expect(tellsWait(read)).toBe(false)
  })

  it('no step tells the ask: it rides with the hop that brought the work there, and that stop says the wait, for an answer', () => {
    // The path the lead finds by itself: the hand-off into the release step and the ask are one stop.
    const walk = tell(doc, scenario())
    const [, hold] = atRelease(walk)
    expect(arrives(walk).moves.length).toBeGreaterThan(1)
    const read = factsOf(walk.run, walk.reader, walk.graph, arrives(walk))
    expect(read).toMatchObject({ waited: hold.end - hold.start, waitedFor: 'answer', took: 120, by: 'code' })
    expect(read.waited).toBe(300)
    expect(tellsWait(read)).toBe(true)
    expect(waitInWords(read, walk.graph.stations.get('release'))).toBe('5 min for an answer')
    // A story whose step for the ask was taken out: the same, at the step that brings the work there.
    const without = tell(doc, scenario({ steps: toldSplitSteps.filter((step) => step.id !== 't6' && step.id !== 't7') }))
    expect(facts(without, 't5')).toMatchObject({ waited: 300, waitedFor: 'answer', took: 120, by: 'code' })
    // A stop for every call: the ask has a stop of its own, and the hand-off's says no wait.
    const each = tell(doc, scenario(), 'each')
    expect(arrives(each).moves).toHaveLength(1)
    expect(factsOf(each.run, each.reader, each.graph, arrives(each))).toMatchObject({ waited: 0, waitedFor: null, took: 120 })
  })

  it('over a weekend the stop says the whole of it; an answer that is back within the minute is not a wait', () => {
    // Friday 17:30: the owner is not in before Monday.
    const friday = tell(doc, scenario({ clock: { day: 4, hour: 17.5 } }))
    const [, hold] = atRelease(friday)
    const read = factsOf(friday.run, friday.reader, friday.graph, arrives(friday))
    expect(read).toMatchObject({ waited: hold.end - hold.start, waitedFor: 'answer', took: 120 })
    expect(read.waited).toBeGreaterThan(2 * 86_400)
    // The same record, the answer back after half a minute.
    const walk = tell(doc, scenario())
    const held = atRelease(walk)[1]
    const quick = { ...walk.run, spans: walk.run.spans.map((one) => (one === held ? { ...one, end: one.start + 30 } : one)) }
    expect(factsOf(quick, readRun(quick, walk.graph), walk.graph, arrives(walk))).toMatchObject({ waited: 0, waitedFor: null })
  })

  it('a step that keeps its place while it asks is not held: its visit takes as long as the answer does', () => {
    const keeps = tell(factoryDoc(spec.shapes, spec.connectors), scenario({ steps: toldSplitSteps }))
    expect(atRelease(keeps).some((one) => one.kind === 'hold')).toBe(false)
    const work = atRelease(keeps).filter((one) => one.kind === 'work')
    expect(facts(keeps, 't5')).toMatchObject({ took: work[work.length - 1].end - work[0].start, waited: 0, waitedFor: null })
    expect(facts(keeps, 't5').took).toBeGreaterThanOrEqual(300)
  })
})

describe('factsOf: the outcome a step leaves on, where the drawing leaves it open', () => {
  /** A check that approves or sends back, and one connector out of it that asks for nothing. */
  const open = (): ArchDocument =>
    factoryDoc(
      [
        { id: 'ticket', role: 'source', by: 'system', makes: 'task' },
        { id: 'agent', by: 'agent', takes: 60 },
        { id: 'model', by: 'system', takes: 1 },
        { id: 'check', by: 'agent', takes: 60, outcomes: { approved: 1, changed: 0 } },
        { id: 'person', by: 'person', takes: 60 },
      ],
      [
        { id: 'a', from: 'ticket', to: 'agent' },
        { id: 'm', from: 'agent', to: 'model', role: 'call', times: 4, carries: 'model-call' },
        { id: 'b', from: 'agent', to: 'check' },
        { id: 'c', from: 'check', to: 'person' },
        { id: 'd', from: 'check', to: 'agent', on: 'changed' },
      ],
    )

  it('a connector that asks for nothing says the outcome the record holds for the visit it leaves, and no other', () => {
    const walk = walkOf(open())
    const beat = walk.beats.find((b) => b.edges.includes('c')) as Beat
    const visit = spansOf(walk).filter((s) => s.kind === 'work' && s.at === 'check')
    expect(visit).toHaveLength(1)
    expect(visit[0].outcome).toBe('approved')
    expect(factsOf(walk.run, walk.reader, walk.graph, beat)).toMatchObject({ outcome: 'approved', tone: 'good' })
    // Told, the step says what the record of the told visit holds: that outcome when it is one such a connector takes, else none.
    const told = tell(open(), scenario({ steps: [{ id: 'x1', hops: [{ edge: 'a' }], say: 'In.' }, { id: 'x2', hops: [{ edge: 'b' }], say: 'Checked.' }, { id: 'x3', hops: [{ edge: 'c' }], say: 'On.' }] }))
    const recorded = spansOf(told).find((s) => s.kind === 'work' && s.at === 'check')?.outcome ?? ''
    expect(facts(told, 'x3')).toMatchObject(recorded === 'approved' ? { outcome: 'approved', tone: 'good' } : { outcome: '', tone: 'plain' })
    // The calls a visit makes are counted in the step that led to it.
    const moves = spansOf(walk).filter((s) => s.kind === 'move' && s.back !== true && walk.run.items[s.item].call && walk.beats[0].moves.includes(s.id))
    expect(factsOf(walk.run, walk.reader, walk.graph, walk.beats[0]).calls).toBe(moves.length)
    expect(moves.length).toBeGreaterThan(3)
  })

  it('says no outcome where it would not say why the work went this way: two connectors that ask for nothing', () => {
    const t = tell(
      factoryDoc(
        [
          { id: 'ticket', role: 'source', by: 'system', makes: 'task' },
          { id: 'check', by: 'code', takes: 60, outcomes: { passed: 0.8, failed: 0.2 } },
          { id: 'left', by: 'system' },
          { id: 'right', by: 'system' },
        ],
        [
          { id: 'a', from: 'ticket', to: 'check' },
          { id: 'b', from: 'check', to: 'left' },
          { id: 'c', from: 'check', to: 'right' },
        ],
      ),
      scenario(),
    )
    const leaving = t.beats.find((beat) => beat.nodes.includes('check') && !beat.nodes.includes('ticket')) as Beat
    expect(spansOf(t).find((one) => one.kind === 'work' && one.at === 'check')?.outcome).toBe('passed')
    expect(factsOf(t.run, t.reader, t.graph, leaving)).toMatchObject({ outcome: '', tone: 'plain' })
  })

  it('a stream: the facts of the first piece of work, with the bill of the whole run so far', () => {
    const stream = streamOf(ticketDoc())
    expect(stream.run.totals.started).toBeGreaterThan(1)
    expect(stream.beats.length).toBeGreaterThan(0)
    for (const beat of stream.beats) {
      const read = factsOf(stream.run, stream.reader, stream.graph, beat)
      const totals = stream.reader.totals(beat.end)
      expect(read).toMatchObject({ clock: formatClock(stream.run, beat.start), cost: totals.cost, tokens: totals.tokens })
      expect(read.lap).toBeGreaterThanOrEqual(1)
    }
  })
})

describe('factsOf: a caption with nothing moving, and a diagram inside a shape', () => {
  it('nothing moves: the kind the work has then, no wait, no visit, the lap it is on', () => {
    const steps: ScenarioStep[] = [...toldTicketSteps.slice(0, 8), { id: 'note', hops: [], say: 'Back at the agent.' }, ...toldTicketSteps.slice(8)]
    const t = toldTicket(steps)
    const read = facts(t, 'note')
    expect(read).toMatchObject({ kindBefore: 'pull-request', kindAfter: 'pull-request', waited: 0, waitedFor: null, took: 0, by: null, outcome: '', tone: 'plain', lap: 2, calls: 0 })
    expect(restingAt(t.run, t.reader, leadCase(t.run), beatOf(t, 'note').start)?.at).toBe('agent')
  })

  it('inside: the name of the shape whose diagram the step is in', () => {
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
    inner.shape('main', 'loop', { concept: 'agent-loop', at: [240, 0] })
    inner.link('in', 'loop', handOff)
    d.explode('agent', 'inside')
    const built = d.build()
    const walk = walkOf(built)
    expect(walk.beats.map((beat) => factsOf(walk.run, walk.reader, walk.graph, beat).inside)).toEqual([null, 'Coding agent', null])
    const rows = rowsOf(walk.doc, walk.graph, walk.run, walk.reader, walk.scenario, walk.beats, [])
    expect(rows.map((row) => row.band)).toEqual([
      { label: 'Main', color: '#8a94a6', inside: false },
      { label: 'Inside Coding agent', color: null, inside: true },
      { label: 'Main', color: '#8a94a6', inside: false },
    ])
  })
})

describe('lineage', () => {
  it('is what the work was, is and will become, each with the moment it became it', () => {
    const t = toldTicket()
    const became = t.run.items[0].kinds
    expect(lineage(t.run, leadCase(t.run))).toEqual(became.map(([from, kind]) => ({ kind, from })))
    expect(lineage(t.run, leadCase(t.run)).map((one) => one.kind)).toEqual(['task', 'pull-request'])
    expect(lineage(t.run, leadCase(t.run))[1].from).toBe(beatOf(t, 's7').start)
  })

  it('is empty for a piece of work the run does not have', () => {
    const t = toldTicket()
    expect(lineage(t.run, -1)).toEqual([])
    expect(lineage(t.run, 9999)).toEqual([])
  })
})

describe('endLine', () => {
  const totals = (over: Partial<RunTotals>): RunTotals => ({
    started: 1,
    done: 1,
    failed: 0,
    dropped: 0,
    open: 0,
    leadTime: { typical: 33 * 60, slow: 33 * 60 },
    time: { working: 0, withPeople: 0, forPeople: 0, closed: 0, inLine: 0, forMachines: 0, held: 0 },
    escaped: 0,
    cost: 0.54,
    tokens: 0,
    costPerDone: 0.54,
    peopleTime: 0,
    touches: 0,
    laps: 0,
    bottleneck: null,
    ...over,
  })

  it('reads as the design has it', () => {
    expect(endLine(totals({}), 'done')).toBe('33 min, $0.54, no person touched it')
    expect(endLine(totals({ leadTime: { typical: 3.1 * 86_400, slow: 0 }, cost: 0.72, touches: 1 }), 'done', 1)).toBe('3.1 days, $0.72, one person, once')
    expect(endLine(totals({ touches: 3 }), 'done', 2)).toBe('33 min, $0.54, 2 people, 3 times')
  })

  it('writes every time and sum with words.ts', () => {
    const t = toldTicket()
    const said = endLine(t.run.totals, 'done', 1)
    expect(said).toBe(`${formatSpan((t.run.totals.leadTime as { typical: number }).typical)}, ${formatMoney(t.run.totals.cost)}, one person, once`)
    expect(t.run.totals.touches).toBe(1)
  })

  it('says how often when it is not told how many people', () => {
    expect(endLine(totals({ touches: 1 }), 'done')).toBe('33 min, $0.54, one person, once')
    expect(endLine(totals({ touches: 2 }), 'done')).toBe('33 min, $0.54, people touched it twice')
    expect(endLine(totals({ touches: 2 }), 'done', 1)).toBe('33 min, $0.54, one person, twice')
    expect(endLine(totals({ touches: 4 }), 'done', 9)).toBe('33 min, $0.54, 4 people, 4 times')
  })

  it('leaves out a time the totals do not have and money that reads as nothing, and says "so far" for work that has not ended', () => {
    expect(endLine(totals({ leadTime: null, done: 0, failed: 1 }), 'failed')).toBe('$0.54, no person touched it')
    expect(endLine(totals({ cost: 0 }), 'dropped')).toBe('33 min, no person touched it')
    expect(endLine(totals({ leadTime: null, cost: 0 }), 'failed')).toBe('no person touched it')
    expect(endLine(totals({}), 'open')).toBe('33 min so far, $0.54, no person touched it')
  })
})

describe('journeyOf', () => {
  it('one piece of work: how long it was in the factory, what it and its calls cost, who touched it', () => {
    const t = toldTicket()
    const item = t.run.items[leadCase(t.run)]
    const journey = journeyOf(t.run, t.reader, leadCase(t.run))
    expect(journey.fate).toBe('done')
    expect(journey.people).toBe(1)
    expect(journey.totals.touches).toBe(1)
    expect(journey.totals.leadTime).toEqual({ typical: (item.ended as number) - item.born, slow: (item.ended as number) - item.born })
    // The only piece of work of the run: its bill is the run's.
    expect(journey.totals.cost).toBeCloseTo(t.run.totals.cost, 9)
    expect(journey.totals.tokens).toBe(t.run.totals.tokens)
    expect(endLine(journey.totals, journey.fate, journey.people)).toBe(`${formatSpan(t.run.ended)}, ${formatMoney(t.run.totals.cost)}, one person, once`)
  })

  it('in a stream it is that piece of work\'s own, not the day\'s', () => {
    const stream = streamOf(ticketDoc())
    expect(stream.run.totals.started).toBeGreaterThan(1)
    const first = leadCase(stream.run)
    const items = stream.reader.caseOf(first).items
    const journey = journeyOf(stream.run, stream.reader, first)
    expect(journey.totals.cost).toBeCloseTo(items.reduce((sum, item) => sum + item.cost, 0), 9)
    expect(journey.totals.cost).toBeLessThan(stream.run.totals.cost)
    const item = stream.run.items[first]
    expect(journey.fate).toBe(item.fate)
    expect(journey.totals.leadTime?.typical).toBe((item.ended ?? stream.run.ended) - item.born)
  })

  it('a piece of work the run does not have: the totals of the run, nobody, still open', () => {
    const t = toldTicket()
    expect(journeyOf(t.run, t.reader, -1)).toEqual({ totals: t.reader.totals(), people: 0, fate: 'open' })
    // A call is not a piece of work.
    const called = t.run.items.find((item) => item.call) as { id: number }
    expect(journeyOf(t.run, t.reader, called.id).fate).toBe('open')
  })
})

describe('factsOf: a second piece of work steps in', () => {
  it('reads the step from the spans of the work that moves in it, not from the lead\'s', () => {
    const steps: ScenarioStep[] = [toldTicketSteps[0], { id: 'second', hops: [{ edge: 'e1' }], say: '' }, toldTicketSteps[5]]
    const t = toldTicket(steps)
    // The step has no caption, so it is told with the step before it (4.6): read here as a beat of its own.
    const beat = beatOf(t, 'second')
    expect(beat.steps).toEqual(['second'])
    const moved = t.run.spans[beat.moves[0]]
    expect(moved.case).not.toBe(leadCase(t.run))
    // The agent works on one ticket at a time: the second waits in line, then for a computer, for as long as the record says.
    const before = t.reader.caseOf(moved.case).spans.filter((one) => (one.kind === 'wait' || one.kind === 'hold') && one.at === 'agent')
    expect(before.map((one) => one.reason ?? 'line')).toEqual(['line', 'machine'])
    const waited = before.reduce((sum, one) => sum + (one.end - one.start), 0)
    expect(before[0].end - before[0].start).toBeGreaterThan(before[1].end - before[1].start)
    // What it waited for is what it waited for longest.
    expect(factsOf(t.run, t.reader, t.graph, beat)).toMatchObject({ kindBefore: 'task', kindAfter: 'task', waited, waitedFor: 'line', lap: 1, by: 'agent' })
    expect(captionFor(t.doc, t.graph, t.run, t.scenario, beat, { reader: t.reader, beats: t.beats }).text).toBe('A task comes in at ticket and goes to agent.')
    expect(sentenceFor(t.doc, t.graph, t.run, t.reader, t.scenario, 'second')).toBe('A task comes in at ticket and goes to agent.')
  })
})

describe('rowsOf', () => {
  it('is one row a beat: the number, the title, the caption, the tone and the facts the stage and the card share', () => {
    const steps = toldTicketSteps.map((step, index) => ({ ...step, title: `Stop ${index + 1}` }))
    const story = toldTicket(steps)
    const rows = rowsOf(story.doc, story.graph, story.run, story.reader, story.scenario, story.beats, [])
    expect(rows).toHaveLength(story.beats.length)
    expect(rows).toHaveLength(steps.length)
    rows.forEach((row, index) => {
      const beat = story.beats[index]
      const caption = captionFor(story.doc, story.graph, story.run, story.scenario, beat, { reader: story.reader, beats: story.beats })
      expect(row.index).toBe(beat.index)
      expect(row.number).toBe(index + 1)
      expect(row.steps).toEqual([steps[index].id])
      expect(row.folded).toEqual([])
      expect(row.title).toBe(steps[index].title)
      expect(row.say).toBe(caption.text)
      expect(row.tone).toBe(caption.tone)
      expect(row.facts).toEqual(factsOf(story.run, story.reader, story.graph, beat))
      expect(row.problem).toBeNull()
    })
    expect(rows.find((row) => row.title === 'Stop 8')).toMatchObject({ tone: 'bad', facts: { outcome: 'failed', lap: 2 } })
  })

  it('a beat that tells several steps is one row: its first step\'s title and caption, the steps told with it under it (4.6)', () => {
    const steps = toldTicketSteps.map((step) => (['s4', 's9', 's10'].includes(step.id) ? { ...step, say: '', ...(step.id === 's9' ? { title: ' A fix ' } : {}) } : step))
    const t = toldTicket(steps)
    const rows = rowsOf(t.doc, t.graph, t.run, t.reader, t.scenario, t.beats, [])
    expect(rows).toHaveLength(11)
    expect(rows.map((row) => row.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    expect(rows.map((row) => row.steps)).toEqual([['s1'], ['s2'], ['s3', 's4'], ['s5'], ['s6'], ['s7'], ['s8', 's9', 's10'], ['s11'], ['s12'], ['s13'], ['s14']])
    // The row says the first step; a step told with it has its title, else its hops in words.
    expect(rows[2]).toMatchObject({ say: toldTicketSteps[2].say.trim(), title: 'It asks the model, through the…', folded: [{ id: 's4', title: 'gateway to model' }] })
    expect(rows[6]).toMatchObject({ say: 'CI is red: the failure goes back to the agent.', tone: 'bad' })
    expect(rows[6].folded).toEqual([
      { id: 's9', title: 'A fix' },
      { id: 's10', title: 'pr to ci' },
    ])
    for (const row of rows) if (row.steps.length === 1) expect(row.folded).toEqual([])
    // The facts are the stop's: it leaves on the failure, and ends where its last step leads: CI, a second time.
    const ci = span(t, 's10', 'work', 'ci')
    expect(rows[6].facts).toMatchObject({ outcome: 'failed', tone: 'bad', kindBefore: 'pull-request', kindAfter: 'pull-request', lap: 2, took: ci.end - ci.start, by: 'code' })
    expect(rows[6].facts.clock).toBe(formatClock(t.run, t.beats[6].start))
    expect(rows[2].facts.calls).toBeGreaterThanOrEqual(2)
    // One step of such a beat has facts of its own: the fix arrives at the pull request, which takes no time.
    expect(factsOf(t.run, t.reader, t.graph, beatOf(t, 's9'))).toMatchObject({ outcome: '', lap: 2, took: 0 })
    // A step told with another whose connector is gone still has a name in the list.
    const gone: Scenario = { ...t.scenario, steps: steps.map((step) => (step.id === 's10' ? { ...step, hops: [{ edge: 'no-such-connector' }] } : step)) }
    expect(rowsOf(t.doc, t.graph, t.run, t.reader, gone, t.beats, [])[6].folded[1]).toEqual({ id: 's10', title: 'A step with no connector' })
  })

  it('the band is the name and colour of the layer the step arrives on', () => {
    const d = startDiagram('Two layers')
    d.layer('line', { name: 'The line', color: '#2fc55e' })
    d.layer('people', { name: 'People and conversation', color: '#ff9f43' })
    d.shape('line', 'ticket', { concept: 'new-ticket', at: [0, 0] })
    d.shape('line', 'agent', { concept: 'agent', label: 'Coding agent', at: [240, 0] })
    d.shape('people', 'conversation', { concept: 'conversation', at: [240, 0] })
    d.shape('people', 'reviewer', { concept: 'reviewer', at: [480, 0] })
    d.link('ticket', 'agent', handOff)
    d.link('agent', 'conversation', call)
    d.link('agent', 'reviewer', handOff)
    d.scenario('told', {
      name: 'Across two layers',
      about: 'A ticket, a note, a person.',
      steps: [
        { hop: 'ticket_to_agent', title: 'A ticket comes in', say: 'A ticket is assigned to the coding agent.' },
        { hop: 'agent_to_conversation', title: 'A pickup note', say: 'It posts a pickup note.' },
        { hop: 'agent_to_reviewer', title: 'A person reads it', say: 'A person reads the change.' },
      ],
    })
    const doc = d.build()
    const story = tell(doc, scenariosOf(doc)[0])
    const rows = rowsOf(story.doc, story.graph, story.run, story.reader, story.scenario, story.beats, [])
    const root = flattenToRoot(doc)
    const layerOf = (key: string): { label: string; color: string; inside: boolean } => {
      const layer = root.layers.find((one) => one.id === root.nodes[key].layerId)
      return { label: layer?.name ?? '', color: layer?.color ?? '', inside: false }
    }
    expect(rows.map((row) => row.title)).toEqual(['A ticket comes in', 'A pickup note', 'A person reads it'])
    expect(rows[0].band).toEqual(layerOf('n_agent'))
    expect(rows[0].band.label).toBe('The line')
    expect(rows[1].band).toEqual(layerOf('n_conversation'))
    expect(rows[1].band.label).toBe('People and conversation')
    expect(rows[2].band.label).toBe('People and conversation')
  })

  it('what a step lights beside the work moves no band: a caption that points at nothing stays on the band of the step before it, and one that points at a shape is on the band of that shape', () => {
    const d = startDiagram('Two layers')
    d.layer('line', { name: 'The line', color: '#2fc55e' })
    d.layer('people', { name: 'People and conversation', color: '#ff9f43' })
    d.shape('line', 'ticket', { concept: 'new-ticket', at: [0, 0] })
    d.shape('line', 'agent', { concept: 'agent', label: 'Coding agent', at: [240, 0] })
    d.shape('people', 'reviewer', { concept: 'reviewer', at: [480, 0] })
    d.link('ticket', 'agent', handOff)
    d.link('agent', 'reviewer', handOff)
    d.scenario('told', { name: 'Across two layers', about: 'A ticket and a person.', steps: [{ hop: 'ticket_to_agent', say: 'A ticket is assigned to the coding agent.' }] })
    const doc = d.build()
    const [first] = scenariosOf(doc)[0].steps
    const lights: ScenarioStep['lights'] = [{ node: 'n_reviewer' }, { edge: 'e_agent_to_reviewer' }]
    const steps: ScenarioStep[] = [
      first,
      { id: 'note', hops: [], say: 'Meanwhile a person is asked.', lights },
      { id: 'look', hops: [], say: 'The agent is still at it.', at: { node: 'n_agent' }, lights },
    ]
    const story = tell(doc, { ...scenariosOf(doc)[0], steps })
    expect(story.beats.map((beat) => beat.lights?.nodes)).toEqual([undefined, ['n_reviewer'], ['n_reviewer']])
    const rows = rowsOf(story.doc, story.graph, story.run, story.reader, story.scenario, story.beats, [])
    expect(rows.map((row) => row.band.label)).toEqual(['The line', 'The line', 'The line'])
  })

  it('the title of a step with none is the first words of its caption', () => {
    const t = toldTicket()
    const rows = rowsOf(t.doc, t.graph, t.run, t.reader, t.scenario, t.beats, [])
    expect(rows[0].title).toBe('A ticket is assigned to the…')
    expect(rows[6].title).toBe('CI runs.')
    expect(rows[7].title).toBe('CI is red: the failure goes…')
    expect(rows[7].say).toBe('CI is red: the failure goes back to the agent.')
  })

  it('a step that cannot happen has its sentence; its caption and its place in the list stay', () => {
    const steps: ScenarioStep[] = [
      toldTicketSteps[0],
      { id: 'lost', hops: [{ edge: 'e13' }], say: 'A person approves.', title: 'Too early' },
      { id: 'gone', hops: [{ edge: 'no-such-connector' }], say: 'Something else.' },
      toldTicketSteps[5],
    ]
    const t = toldTicket(steps)
    const problems = checkScenario(t.graph, t.scenario)
    const cannot = problems.find((problem) => problem.code === 'stepCannotHappen')
    const without = problems.find((problem) => problem.code === 'stepWithoutConnector')
    expect(cannot && without).toBeTruthy()
    const rows = rowsOf(t.doc, t.graph, t.run, t.reader, t.scenario, t.beats, problems)
    // Both have a caption, so both keep a beat and a row of their own.
    expect(rows.map((row) => row.steps)).toEqual([['s1'], ['lost'], ['gone'], ['s6']])
    expect(rows.map((row) => row.number)).toEqual([1, 2, 3, 4])
    expect(rows.map((row) => row.problem)).toEqual([null, cannot?.say, without?.say, null])
    expect(rows[1]).toMatchObject({ title: 'Too early', say: 'A person approves.' })
    expect(rows[2].say).toBe('Something else.')
    // Problems of another scenario, and problems that are not about a step, are not this list's.
    const others = [{ ...(cannot as (typeof problems)[number]), at: { scenario: 'another', step: 'lost' } }, { level: 'error' as const, code: 'noSource' as const, at: { node: 'ticket' }, say: 'Nothing starts work.' }]
    expect(rowsOf(t.doc, t.graph, t.run, t.reader, t.scenario, t.beats, others).every((row) => row.problem === null)).toBe(true)
  })

  it('a path the work finds by itself: no steps of the document, titles from the sentences', () => {
    const walk = walkOf(ticketDoc())
    const rows = rowsOf(walk.doc, walk.graph, walk.run, walk.reader, walk.scenario, walk.beats, [])
    expect(rows.length).toBeGreaterThan(3)
    expect(rows.every((row) => row.steps.length === 0 && row.folded.length === 0)).toBe(true)
    expect(rows[0]).toMatchObject({ number: 1, title: 'A task comes in at ticket…', say: 'A task comes in at ticket and goes to agent.' })
  })

  it('a story whose connectors are gone keeps its captions, each with why it cannot be told', () => {
    const spec = ticketToPr()
    const t = tell(factoryDoc(spec.shapes, []), scenario({ steps: toldTicketSteps }))
    const problems = checkScenario(t.graph, t.scenario)
    const rows = rowsOf(t.doc, t.graph, t.run, t.reader, t.scenario, t.beats, problems)
    expect(rows).toHaveLength(toldTicketSteps.length)
    rows.forEach((row, index) => {
      expect(row.say).toBe(toldTicketSteps[index].say.trim())
      expect(row.problem).toBe(problems.find((problem) => 'scenario' in problem.at && problem.at.step === toldTicketSteps[index].id)?.say)
      expect(row.problem).not.toBeNull()
      expect(row.facts).toMatchObject({ waited: 0, took: 0, outcome: '', calls: 0 })
    })
  })

  it('a run with no beats has no rows', () => {
    const doc = factoryDoc([], [])
    const t = tell(doc, scenario())
    expect(t.beats).toHaveLength(0)
    expect(rowsOf(t.doc, t.graph, t.run, t.reader, t.scenario, t.beats, [])).toEqual([])
    expect(lineage(t.run, leadCase(t.run))).toEqual([])
    expect(restingAt(t.run, t.reader, leadCase(t.run), 0)).toBeUndefined()
  })
})
