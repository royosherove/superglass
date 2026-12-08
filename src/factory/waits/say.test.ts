import { describe, expect, it } from 'vitest'
import { factoryOf, scenariosOf } from '../../model/factory'
import type { Seconds } from '../../model/types'
import { readFactory, readRun, simulate, startSimulation } from '../engine'
import type { SimulateOptions } from '../engine'
import { askKeepsPlace, budgetSpent, closedByChange, heldByTimer, machineStarts, neverComes, waitForBatch, waitForParts, waitingPlace } from '../engine/testcases'
import type { WaitCase } from '../engine/testcases'
import { DAY, factory, factoryDoc, HOUR, scenario } from '../engine/testkit'
import { loadSample } from '../../samples'
import { formatSpan } from '../words'
import { waitingAt } from './chain'
import { sayHeld, sayInOne, sayLegend, sayStop, sayTie, sayWait, sayWorkCause, sayWorkWaits, waitingText } from './say'
import type { SayContext, Stop, Wait, Waiting } from './types'

/**
 * The sentences about what work waits for (ai-factory-toc.md, T6.3): what the hover's card, the line on the
 * work's card, the legend's plate and the agent's text say. Every record is made by the product's engine. The
 * waits and the stops are what the reader answers of that record at that moment (`waitingAt`, chain.ts), written
 * out here so that a test of the words does not turn with the reader: where the chapter gives a sentence with
 * its numbers ("Reviewers holds up 403"), the numbers are the chapter's, on a record with the shapes it names.
 */

/** A wait and a stop with nothing said that a test does not say. */
const wait = (at: string, part: Partial<Wait>): Wait => ({ at, cause: 'full', line: true, cases: [], since: 0, keeps: [], end: at, via: [], through: [], ends: 'open', until: null, then: null, guess: false, ...part })
const stop = (at: string, part: Partial<Stop>): Stop => ({ at, cause: 'full', cases: 0, from: [at], has: [], ends: 'open', until: null, free: null, ...part })
/** The pieces of work from one id on: their ids, the oldest first. */
const from = (first: number, count: number): number[] => Array.from({ length: count }, (_, index) => first + index)

/** The record of one of the engine's fixtures of a wait (testcases.ts), with its drawing and its reader. */
function recordOf(spec: WaitCase, opts?: SimulateOptions): SayContext {
  const graph = factory(spec.shapes, spec.connectors, spec.inner)
  const run = simulate(graph, scenario(spec.scenario), opts)
  return { run, graph, reader: readRun(run, graph) }
}

/** The pieces of work that stand in line at a shape at a moment, as the record has them: the one that came first, first. */
function inLineAt(ctx: SayContext, at: string, time: Seconds): number[] {
  const found: Array<{ id: number; since: Seconds }> = []
  for (const work of ctx.reader.cases()) {
    for (const span of ctx.reader.caseOf(work.case).spans) if (span.kind === 'wait' && span.at === at && span.start <= time && span.end > time) found.push({ id: work.case, since: span.start })
  }
  return found.sort((a, b) => a.since - b.since).map((one) => one.id)
}

/** The bar the stage hands the reader in a load (T2.1): one beat of the sign on screen at speed 1, never under the minute. */
const stageBar = (ctx: SayContext): Seconds => Math.max(60, (ctx.run.ended * 1.6) / 45)

/** A scenario of a shipped example as the engine works it out, with or without one of its what-ifs. */
function shipped(sample: string, name: string, whatIfName?: string): SayContext {
  const doc = loadSample(sample)
  if (!doc) throw new Error(`no example ${sample}`)
  const graph = readFactory(doc)
  const told = scenariosOf(doc).find((one) => one.name === name)
  if (!told) throw new Error(`no scenario "${name}" in ${sample}`)
  const whatIf = whatIfName === undefined ? undefined : (told.whatIfs ?? []).find((one) => one.name === whatIfName)?.id
  if (whatIfName !== undefined && whatIf === undefined) throw new Error(`no what-if "${whatIfName}" in "${name}"`)
  const run = simulate(graph, told, { part: 'load', ...(whatIf === undefined ? {} : { whatIf }) })
  return { run, graph, reader: readRun(run, graph) }
}

/* The moments of the chapter's examples, in seconds of a run that starts on a Monday at 09:00. */
const SAT_0845: Seconds = 4 * DAY + 23 * HOUR + 45 * 60
const SAT_0900: Seconds = 5 * DAY
const NEXT_MON_0900: Seconds = 7 * DAY

/**
 * A week of tickets, with the shapes T6.3 names: a ticket every ten minutes from Monday 09:00 to Saturday 09:00
 * for six coding agents (three hours a ticket, which becomes a pull request) and two reviewers who keep office
 * hours. Beside them stand the shapes of the owner's case (Lead agent, Ask a person, Inbox, Reviewer), of the
 * thousand agents (Swarm, Cloud computers) and of the other rows (a timer, a join, a budget), drawn and named as
 * the chapter has them: the stream does not reach them, and the reader's answers about them are written out.
 */
function busyWeek(): SayContext {
  const doc = factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'ticket', every: 600 },
      { id: 'coding', label: 'Coding agents', by: 'agent', workers: 6, takes: 3 * HOUR, makes: 'pull-request', hours: 'always' },
      { id: 'reviewers', label: 'Reviewers', by: 'person', workers: 2, takes: 1800, hours: 'office' },
      { id: 'merged', label: 'Merged', by: 'system' },
      { id: 'lead', label: 'Lead agent', by: 'agent', workers: 1, takes: 60 },
      { id: 'ask', label: 'Ask a person', by: 'system' },
      { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
      { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 300, hours: 'office' },
      { id: 'swarm', label: 'Swarm', by: 'agent', workers: 0, takes: 600 },
      { id: 'computers', label: 'Cloud computers', by: 'system', workers: 100 },
      { id: 'documents', label: 'Wait for documents', role: 'wait', by: 'system' },
      { id: 'join', label: 'Join', by: 'system', joins: true },
      { id: 'security', label: 'Security review', by: 'agent' },
      { id: 'mail', label: 'Mail agent', by: 'agent' },
      { id: 'budget', label: 'Monthly budget', role: 'none', by: 'system', budget: 500 },
    ],
    [
      { id: 'a', from: 'tickets', to: 'coding' },
      { id: 'b', from: 'coding', to: 'reviewers' },
      { id: 'c', from: 'reviewers', to: 'merged' },
      { id: 'use', from: 'swarm', to: 'computers', role: 'uses' },
      { id: 'ask-out', from: 'lead', to: 'ask', role: 'call', carries: 'approval' },
      { id: 'ask-on', from: 'ask', to: 'inbox' },
      { id: 'serve', from: 'inbox', to: 'reviewer' },
    ],
  )
  doc.factory = { ...factoryOf(doc), kinds: [{ id: 'ticket', name: 'ticket', color: '#45b6ff', glyph: 'square-check' }] }
  const graph = readFactory(doc)
  const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 5 * DAY } }))
  return { run, graph, reader: readRun(run, graph) }
}

describe('the hover of a shape that holds work up (T6.3)', () => {
  const ctx = busyWeek()

  it('is tried on a week the engine worked out: it ends on Saturday at 09:00, the first tickets became pull requests and the last are still tickets', () => {
    expect(ctx.run.ended).toBe(SAT_0900)
    const cases = ctx.reader.cases()
    expect([11, 14, 18].map((id) => cases[id].name)).toEqual(['Pull request 12', 'Pull request 15', 'Pull request 19'])
    expect([309, 311, 312].map((id) => cases[id].name)).toEqual(['Ticket 310', 'Ticket 312', 'Ticket 313'])
  })

  it('says of a closed shape until when, and who waits with the three oldest by name: "Reviewers holds up 403"', () => {
    const waiting: Waiting = {
      time: SAT_0845,
      // The count is the chapter's (the stop's `cases`); the record has some 240 pull requests by then, and these are among them.
      waits: [wait('reviewers', { cause: 'closed', cases: [11, 14, 18, ...from(20, 180)], since: SAT_0845 - 3.6 * DAY, ends: 'at', until: NEXT_MON_0900, then: 'reviewers' })],
      stops: [stop('reviewers', { cause: 'closed', cases: 403, ends: 'at', until: NEXT_MON_0900 })],
    }
    const card = sayStop(waiting.stops[0], waiting, ctx)
    expect(card).toEqual({
      title: 'Reviewers holds up 403',
      lines: ['Closed until Mon 09:00.', '403 pull requests wait in line, the first for 3.6 days: Pull request 12, Pull request 15, Pull request 19 and 400 more.'],
    })
    // The status bar says the title and the first line as one sentence.
    expect(sayInOne(card)).toBe('Reviewers holds up 403: closed until Mon 09:00.')
  })

  it('says of a full shape who has its places and when the next comes free: "Coding agents holds up 186"', () => {
    const waiting: Waiting = {
      time: SAT_0845,
      waits: [wait('coding', { cases: from(320, 186), since: SAT_0845 - DAY, ends: 'at', until: SAT_0845 + 20 * 60, then: 'coding' })],
      stops: [stop('coding', { cases: 186, has: [309, 311, 312, 313, 314, 315], ends: 'at', until: SAT_0845 + 20 * 60, free: SAT_0845 + 20 * 60 })],
    }
    expect(sayStop(waiting.stops[0], waiting, ctx)).toEqual({
      title: 'Coding agents holds up 186',
      lines: ['All 6 places are taken: Ticket 310, Ticket 312, Ticket 313 and 3 more have them. The next comes free in about 20 min.', '186 tickets wait in line, the first for 1 day.'],
    })
    // As one sentence for the status bar: a first line with a colon of its own follows the title as a sentence, never two colons in one.
    expect(sayInOne(sayStop(waiting.stops[0], waiting, ctx))).toBe(
      'Coding agents holds up 186. All 6 places are taken: Ticket 310, Ticket 312, Ticket 313 and 3 more have them. The next comes free in about 20 min.',
    )
  })

  it('says of a lender that every machine is out, who has them, and who waits for one: "Cloud computers holds up 733"', () => {
    const waiting: Waiting = {
      time: 25 * 60,
      waits: [wait('swarm', { cause: 'machine', line: false, cases: from(0, 3), since: 4 * 60, keeps: ['swarm'], end: 'computers', via: ['use'], ends: 'at', until: 29 * 60, then: 'swarm' })],
      stops: [stop('computers', { cause: 'machine', cases: 733, from: ['swarm'], ends: 'at', until: 29 * 60, free: 29 * 60 })],
    }
    expect(sayStop(waiting.stops[0], waiting, ctx)).toEqual({
      title: 'Cloud computers holds up 733',
      lines: ['All 100 machines are out; Swarm has them. The next comes free in about 4 min.', '733 tickets at Swarm wait for one, the first for 21 min.'],
    })
    expect(sayLegend(waiting.stops[0], waiting, ctx, false)).toBe('Cloud computers holds up 733: all 100 machines are out.')
  })

  it('says a timer holds work on purpose and until when, in one sentence', () => {
    const waiting: Waiting = {
      time: DAY,
      waits: [wait('documents', { cause: 'timer', line: false, cases: [0, 300], since: DAY - HOUR, ends: 'at', until: DAY + 9 * HOUR, then: 'coding' })],
      stops: [stop('documents', { cause: 'timer', cases: 40, ends: 'at', until: DAY })],
    }
    expect(sayStop(waiting.stops[0], waiting, ctx).lines).toEqual(['40 pieces of work are held at Wait for documents on purpose, the first until Tue 09:00.'])
  })

  it('says of a shape that also waits itself both: what it holds up, and what its own work is held for', () => {
    const waiting: Waiting = {
      time: 25 * 60,
      waits: [
        wait('swarm', { cases: from(10, 5), since: 20 * 60, ends: 'at', until: 30 * 60 }),
        wait('swarm', { cause: 'machine', line: false, cases: from(0, 3), since: 4 * 60, end: 'computers', via: ['use'], ends: 'at', until: 29 * 60 }),
      ],
      stops: [stop('swarm', { cases: 5, has: [0, 1, 2] }), stop('computers', { cause: 'machine', cases: 3, from: ['swarm'] })],
    }
    expect(sayStop(waiting.stops[0], waiting, ctx).lines[2]).toBe('It waits too: 3 tickets are held here for a machine.')
  })

  it('says of the shape that holds a spent budget who starts no more work, and never that work waits there', () => {
    const waiting: Waiting = {
      time: DAY,
      waits: [wait('mail', { cause: 'budget', line: false, end: 'budget', since: HOUR })],
      stops: [stop('budget', { cause: 'budget', cases: 28, from: ['mail'] })],
    }
    const card = sayStop(waiting.stops[0], waiting, ctx)
    expect(card).toEqual({ title: 'Monthly budget has spent its whole budget of $500', lines: ['Mail agent starts no more work.', '28 pieces of work ended over budget.'] })
    expect(sayInOne(card)).toBe('Monthly budget has spent its whole budget of $500: Mail agent starts no more work.')
    expect(sayLegend(waiting.stops[0], waiting, ctx, true)).toBe('Monthly budget has spent its whole budget of $500: Mail agent starts no more work.')
    // A budget that is the whole drawing's stops every shape: none is named, and the legend says that everything is stopped.
    const whole: Waiting = { time: DAY, waits: [], stops: [stop('budget', { cause: 'budget', cases: 38, from: [], whole: true })] }
    expect(sayStop(whole.stops[0], whole, ctx)).toEqual({ title: 'Monthly budget has spent its whole budget of $500', lines: ['No more work starts anywhere.', '38 pieces of work ended over budget.'] })
    expect(sayLegend(whole.stops[0], whole, ctx, false)).toBe('Monthly budget has spent its whole budget of $500: no more work starts anywhere.')
  })

  it('says one number on one screen: all the work that stands still for the shape, where the reader hands it on', () => {
    // 391 waits are told at the bar of the moment; 403 stand in line, which is what the lens Waiting counts.
    const waiting: Waiting = {
      time: SAT_0845,
      waits: [wait('reviewers', { cause: 'closed', cases: [11, 14, 18, ...from(20, 180)], since: SAT_0845 - 3.6 * DAY, ends: 'at', until: NEXT_MON_0900 })],
      stops: [stop('reviewers', { cause: 'closed', cases: 391, standing: 403, ends: 'at', until: NEXT_MON_0900 })],
    }
    const card = sayStop(waiting.stops[0], waiting, ctx)
    expect(card.title).toBe('Reviewers holds up 403')
    expect(card.lines[1]).toBe('403 pull requests wait in line, the first for 3.6 days: Pull request 12, Pull request 15, Pull request 19 and 400 more.')
    expect(sayLegend(waiting.stops[0], waiting, ctx, true)).toBe('Reviewers sets the pace: 403 wait, closed until Mon 09:00.')
    expect(waitingText(waiting, ctx, { for: 'person' }).split('\n')[1].startsWith('  - Reviewers holds up 403: closed until Mon 09:00.')).toBe(true)
  })

  it('writes the legend’s sentence: the bottleneck "sets the pace", any other shape "holds up"', () => {
    const waiting: Waiting = { time: SAT_0845, waits: [], stops: [stop('reviewers', { cause: 'closed', cases: 403, ends: 'at', until: NEXT_MON_0900 }), stop('coding', { cases: 186 })] }
    expect(sayLegend(waiting.stops[0], waiting, ctx, true)).toBe('Reviewers sets the pace: 403 wait, closed until Mon 09:00.')
    expect(sayLegend(waiting.stops[0], waiting, ctx, false)).toBe('Reviewers holds up 403: closed until Mon 09:00.')
    expect(sayLegend(waiting.stops[1], waiting, ctx, false)).toBe('Coding agents holds up 186: all 6 places are taken.')
    expect(sayLegend(stop('coding', { cases: 1 }), waiting, ctx, true)).toBe('Coding agents sets the pace: 1 waits, all 6 places are taken.')
  })
})

describe('the hover of a shape that waits, of the way between, and the line on the work’s card (T6.3)', () => {
  const ctx = busyWeek()
  /** The owner's case in a load: the lead agent keeps its place and a computer while its ask stands in the inbox of a reviewer who is closed. */
  const asker = wait('lead', { cause: 'answer', line: false, cases: [11], since: SAT_0845 - 2.6 * DAY, keeps: ['lead', 'computers'], end: 'reviewer', via: ['ask-out', 'ask-on', 'serve'], through: ['ask', 'inbox'], ends: 'at', until: NEXT_MON_0900, then: 'reviewer' })
  const inInbox = wait('inbox', { cause: 'closed', cases: from(11, 33), since: SAT_0845 - 2.6 * DAY, end: 'reviewer', via: ['serve'], ends: 'at', until: NEXT_MON_0900, then: 'reviewer' })
  const waiting: Waiting = { time: SAT_0845, waits: [asker, inInbox], stops: [stop('reviewer', { cause: 'closed', cases: 33, from: ['lead', 'inbox'], ends: 'at', until: NEXT_MON_0900 })] }

  it('says of a waiting place whom it is for, why they do not take the work, and who takes it then: "33 wait in Inbox"', () => {
    expect(sayWait(inInbox, ctx).title).toBe('33 wait in Inbox')
    expect(sayWait(inInbox, ctx).lines[0]).toBe('For Reviewer, which is closed until Mon 09:00, then Reviewer takes them.')
    expect(sayWait({ ...inInbox, cases: [11] }, ctx)).toEqual({ title: '1 waits in Inbox', lines: ['For Reviewer, which is closed until Mon 09:00, then Reviewer takes it.'] })
  })

  it('names who waits there, the three oldest and how many more, and since when the first (T2.5; T12, check 5)', () => {
    // With the moment: how long the first has stood.
    expect(sayWait(inInbox, ctx, waiting)).toEqual({
      title: '33 wait in Inbox',
      lines: ['For Reviewer, which is closed until Mon 09:00, then Reviewer takes them.', 'The first for 2.6 days: Pull request 12, Pull request 13, Pull request 14 and 30 more.'],
    })
    // Without it the three are named all the same.
    expect(sayWait(inInbox, ctx).lines).toEqual(['For Reviewer, which is closed until Mon 09:00, then Reviewer takes them.', 'The first: Pull request 12, Pull request 13, Pull request 14 and 30 more.'])
    // Two or three are named whole; one is the card's own and is not named again.
    expect(sayWait({ ...inInbox, cases: [11, 14] }, ctx, waiting).lines[1]).toBe('The first for 2.6 days: Pull request 12 and Pull request 15.')
    expect(sayWait({ ...inInbox, cases: [11] }, ctx, waiting).lines).toHaveLength(1)
    // Three lines at the most, in T6.3's order: the cause, who waits, what they keep meanwhile.
    expect(sayWait({ ...asker, cases: from(11, 20) }, ctx, waiting)).toEqual({
      title: '20 wait at Lead agent for an answer',
      lines: [
        'Their asks stand in Inbox, for Reviewer, which is closed until Mon 09:00.',
        'The first for 2.6 days: Pull request 12, Pull request 13, Pull request 14 and 17 more.',
        'Meanwhile they keep their places and a Cloud computer each.',
      ],
    })
    // The status bar's sentence is the title and the first line, as before; the text of a moment has all three.
    expect(sayInOne(sayWait(inInbox, ctx, waiting))).toBe('33 wait in Inbox: for Reviewer, which is closed until Mon 09:00, then Reviewer takes them.')
    expect(waitingText({ ...waiting, waits: [inInbox], stops: [] }, ctx, { for: 'person' }).split('\n')[1]).toBe(
      '  - 33 wait in Inbox: for Reviewer, which is closed until Mon 09:00, then Reviewer takes them. The first for 2.6 days: Pull request 12, Pull request 13, Pull request 14 and 30 more.',
    )
  })

  it('says one number on one screen of a shape that waits, too: all that stand there, where the reader hands it on', () => {
    // The bar of the moment tells 80 waits; 83 stand in Inbox for the reviewer, which is what the lens counts and the reviewer's own card says.
    const told = wait('inbox', { cases: from(11, 80), standing: 83, since: SAT_0845 - 6.8 * HOUR, end: 'reviewer', via: ['serve'], ends: 'open' })
    const askers = wait('lead', { cause: 'answer', line: false, cases: from(11, 80), standing: 83, since: SAT_0845 - 6.8 * HOUR, end: 'reviewer', via: ['ask-out', 'ask-on', 'serve'], through: ['ask', 'inbox'], ends: 'open' })
    const moment: Waiting = { time: SAT_0845, waits: [askers, told], stops: [stop('reviewer', { cases: 80, standing: 83, from: ['inbox', 'lead'], has: [5] })] }
    expect(sayStop(moment.stops[0], moment, ctx).lines[1]).toBe('83 pull requests wait in Inbox, the first for 6.8 h.')
    // The three that are named are the oldest whose wait is told; "more" counts the rest of all that stand there (T12, check 5 a).
    expect(sayWait(told, ctx, moment)).toEqual({
      title: '83 wait in Inbox',
      lines: ['For Reviewer, where the one place is taken. Still waiting when the run ends, Sat 09:00.', 'The first for 6.8 h: Pull request 12, Pull request 13, Pull request 14 and 80 more.'],
    })
    expect(sayWait(askers, ctx, moment).title).toBe('83 wait at Lead agent for an answer')
    // With no moment in hand the number is the same; where the reader hands none on, the waits that are told.
    expect(sayWait(told, ctx).title).toBe('83 wait in Inbox')
    expect(sayWait({ ...told, standing: undefined }, ctx, moment).title).toBe('80 wait in Inbox')
    // One piece of work whose wait is told and two more under the bar: the card speaks of three.
    expect(sayWait({ ...told, cases: [11], standing: 3 }, ctx, moment)).toEqual({
      title: '3 wait in Inbox',
      lines: ['For Reviewer, where the one place is taken. Still waiting when the run ends, Sat 09:00.', 'The first for 6.8 h: Pull request 12 and 2 more.'],
    })
    // A shape that holds work up, whose work stands at two places: how many at each, where they add up to its own number; else the places alone.
    const here = wait('reviewer', { cases: from(200, 4), standing: 4, since: SAT_0845 - HOUR, ends: 'open' })
    const two: Waiting = { time: SAT_0845, waits: [askers, told, here], stops: [stop('reviewer', { cases: 84, standing: 87, from: ['reviewer', 'inbox', 'lead'], has: [5] })] }
    expect(sayStop(two.stops[0], two, ctx).lines[1]).toBe('87 wait: 83 in Inbox and 4 in line here, the first for 6.8 h.')
    const odd: Waiting = { ...two, stops: [stop('reviewer', { cases: 84, standing: 90, from: ['reviewer', 'inbox', 'lead'], has: [5] })] }
    expect(sayStop(odd.stops[0], odd, ctx).lines[1]).toBe('90 wait, in Inbox and in line here, the first for 6.8 h.')
  })

  it('says of a shape that was just named that "the one place is taken", never "its"', () => {
    // Reviewer has one place, and it is taken: the reader's word for the shape the chain ends at.
    const full = wait('inbox', { cases: from(11, 33), since: SAT_0845 - HOUR, end: 'reviewer', via: ['serve'], ends: 'at', until: SAT_0845 + 300, then: 'reviewer' })
    const busy: Waiting = { time: SAT_0845, waits: [full, { ...asker, cases: [11], ends: 'at', until: SAT_0845 + 300 }], stops: [stop('reviewer', { cases: 33, from: ['inbox'], has: [5], ends: 'at', until: SAT_0845 + 300, free: SAT_0845 + 300 })] }
    expect(sayWait(full, ctx, busy).lines[0]).toBe('For Reviewer, where the one place is taken, then Reviewer takes them. The next comes free in about 5 min.')
    // How the wait ends is said of the asker's ask as of the inbox: when the next place comes free.
    expect(sayWait(busy.waits[1], ctx, busy).lines[0]).toBe('Its ask stands in Inbox, for Reviewer, where the one place is taken. The next comes free in about 5 min.')
    // On the shape's own card they are its own.
    expect(sayStop(busy.stops[0], busy, ctx).lines[0]).toBe('Its one place is taken: Pull request 6 has it. The next comes free in about 5 min.')
    // And of a lender with one machine.
    const pool = recordOf(machineStarts())
    const held = wait('agent', { cause: 'machine', line: false, cases: [1, 2], since: 0, end: 'computer', via: ['u'], ends: 'at', until: 100, then: 'agent' })
    expect(sayWait(held, pool, { time: 20, waits: [held], stops: [stop('computer', { cause: 'machine', cases: 2, from: ['agent'], has: [0] })] }).lines[0]).toBe('For a Computer: the one machine is out.')
    const asks = wait('agent', { cause: 'answer', line: false, cases: [1], since: 0, end: 'computer', ends: 'open' })
    expect(sayWait(asks, pool, { time: 20, waits: [asks], stops: [stop('computer', { cause: 'machine', cases: 1, from: ['agent'] })] }).lines[0]).toBe('Its ask stands in line at Computer, where the one machine is out. Still waiting when the run ends, Mon 09:07.')
  })

  it('says of an asker that keeps its place where its ask stands and what it keeps meanwhile', () => {
    // The hour its wait ends is the hour the reviewer opens (the engine's own hours): "which is closed until".
    expect(sayWait(asker, ctx)).toEqual({
      title: 'Lead agent waits for an answer',
      lines: ['Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00.', 'Meanwhile it keeps its place and a Cloud computer.'],
    })
    // Handed the reader's whole answer of the moment, the card is T6.3's to the letter:
    // how long so far, and "which is closed" from what the reader says of the shape the chain ends at.
    expect(sayWait(asker, ctx, waiting)).toEqual({
      title: 'Lead agent waits for an answer: 2.6 days so far',
      lines: ['Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00.', 'Meanwhile it keeps its place and a Cloud computer.'],
    })
    expect(sayInOne(sayWait(asker, ctx, waiting))).toBe('Lead agent waits for an answer: 2.6 days so far. Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00.')
    // The text of a moment says the same card, in one line.
    expect(waitingText({ ...waiting, stops: [] }, ctx, { for: 'person' }).split('\n')[1]).toBe(
      '  - Lead agent waits for an answer: 2.6 days so far. Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00. Meanwhile it keeps its place and a Cloud computer.',
    )
  })

  it('says of several that are held what their asks stand in', () => {
    expect(sayWait({ ...asker, cases: from(11, 20), keeps: [] }, ctx)).toEqual({
      title: '20 wait at Lead agent for an answer',
      lines: ['Their asks stand in Inbox, for Reviewer, which is closed until Mon 09:00.', 'The first: Pull request 12, Pull request 13, Pull request 14 and 17 more.'],
    })
  })

  it('says of the way between the two what it goes by, and how the wait ends: "Lead agent waits for Reviewer"', () => {
    expect(sayTie(asker, ctx)).toEqual({ title: 'Lead agent waits for Reviewer', lines: ['By way of Ask a person and Inbox. Until Mon 09:00, then Reviewer.'] })
    expect(sayInOne(sayTie(asker, ctx))).toBe('Lead agent waits for Reviewer: by way of Ask a person and Inbox. Until Mon 09:00, then Reviewer.')
    expect(sayTie({ ...asker, guess: true }, ctx).title).toBe('Lead agent probably waits for Reviewer')
    // A line at the shape itself has no way between: the hour alone, and never "then" the shape it already stands at.
    expect(sayTie(wait('coding', { ends: 'at', until: SAT_0845 + 60, then: 'coding' }), ctx)).toEqual({ title: 'Coding agents waits in line', lines: ['Until Sat 08:46.'] })
  })

  it('adds one line to the card of a piece of work that stands still: where, how many are ahead, and why', () => {
    // The line at Reviewers as the record has it on Saturday at 08:45, the oldest first.
    const standing = inLineAt(ctx, 'reviewers', SAT_0845)
    expect(standing.length).toBeGreaterThan(90)
    // The reader tells the waits past its bar, which are not the front of the line, and adds the work that is followed at their end.
    const told = standing.slice(40, 90)
    const line = wait('reviewers', { cause: 'closed', cases: [...told, standing[86]], standing: standing.length, since: SAT_0845 - DAY, ends: 'at', until: NEXT_MON_0900, then: 'reviewers' })
    const moment: Waiting = { time: SAT_0845, waits: [line], stops: [stop('reviewers', { cause: 'closed', cases: told.length, standing: standing.length, ends: 'at', until: NEXT_MON_0900 })] }
    // How many stand before it is its place in the line, not its place among the waits that are told (50 here).
    expect(sayWorkWaits(standing[86], moment, ctx)).toBe('In line at Reviewers, 86 ahead of it. Reviewers is closed until Mon 09:00.')
    expect(sayWorkCause(standing[86], moment, ctx)).toBe('Reviewers is closed until Mon 09:00.')
    expect(sayWorkWaits(standing[40], moment, ctx)).toBe('In line at Reviewers, 40 ahead of it. Reviewers is closed until Mon 09:00.')
    const first: Waiting = { ...moment, waits: [{ ...line, cases: [...told, standing[0]] }] }
    expect(sayWorkWaits(standing[0], first, ctx)).toBe('In line at Reviewers, nothing ahead of it. Reviewers is closed until Mon 09:00.')
    // A piece of work that does not stand still then: no line.
    expect(sayWorkWaits(5, moment, ctx)).toBeNull()
    expect(sayWorkCause(5, moment, ctx)).toBeNull()
    // An asker and its ask are one piece of work: its card says where it is held itself, not where its ask stands.
    expect(sayWorkWaits(11, waiting, ctx)).toBe('Held at Lead agent for an answer. Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00.')
    // Where the record has no such line (nothing of this stream reaches Inbox), the place is said and nothing is counted.
    expect(sayWorkWaits(12, waiting, ctx)).toBe('In Inbox. Reviewer is closed until Mon 09:00.')
  })

  it('says the budget’s row from the shape that is stopped: "Mail agent starts no more work"', () => {
    const stopped = wait('mail', { cause: 'budget', line: false, end: 'budget', since: HOUR })
    expect(sayWait(stopped, ctx)).toEqual({ title: 'Mail agent starts no more work', lines: ['Monthly budget has spent its whole budget of $500.'] })
    // Nothing ended at Mail agent in this record: with the moment, too, no count is said of none.
    expect(sayWait(stopped, ctx, { time: DAY, waits: [stopped], stops: [] }).lines).toEqual(['Monthly budget has spent its whole budget of $500.'])
    expect(sayInOne(sayWait(stopped, ctx))).toBe('Mail agent starts no more work: Monthly budget has spent its whole budget of $500.')
    // The way between the two says the same: nothing waits "for" a budget.
    expect(sayTie(stopped, ctx)).toEqual({ title: 'Mail agent starts no more work', lines: ['Monthly budget has spent its whole budget of $500.'] })
  })

  it('says "probably" where the chain is a guess', () => {
    expect(sayWait({ ...inInbox, guess: true }, ctx).lines[0]).toBe('Probably for Reviewer, which is closed until Mon 09:00, then Reviewer takes them.')
    expect(sayWait({ ...asker, guess: true }, ctx).lines[0]).toBe('Its ask stands in Inbox, probably for Reviewer, which is closed until Mon 09:00.')
  })
})

describe('how a wait ends: four answers (T2.1, T6.3)', () => {
  const ctx = busyWeek()
  const line = (part: Partial<Wait>): Wait => wait('inbox', { cause: 'closed', cases: from(11, 33), since: 3 * DAY, end: 'reviewer', via: ['serve'], ...part })

  it('at an hour, also when that hour lies after the end of the run', () => {
    expect(NEXT_MON_0900).toBeGreaterThan(ctx.run.ended)
    const told = line({ ends: 'at', until: NEXT_MON_0900, then: 'reviewer' })
    expect(sayTie(told, ctx).lines).toEqual(['Until Mon 09:00, then Reviewer.'])
    expect(sayWait(told, ctx).lines[0]).toBe('For Reviewer, which is closed until Mon 09:00, then Reviewer takes them.')
  })

  it('open: the record ends first and no hour says when', () => {
    const told = line({ ends: 'open' })
    expect(sayTie(told, ctx).lines).toEqual(['Still waiting when the run ends, Sat 09:00.'])
    expect(sayWait(told, ctx).lines[0]).toBe('For Reviewer, which is closed: still waiting when the run ends, Sat 09:00.')
    const waiting: Waiting = { time: SAT_0845, waits: [told], stops: [stop('reviewer', { cause: 'closed', cases: 33, from: ['inbox'], ends: 'open' })] }
    expect(sayStop(waiting.stops[0], waiting, ctx).lines[0]).toBe('Closed: still waiting when the run ends, Sat 09:00.')
    // One colon a sentence: after the legend's own colon the end follows a comma.
    expect(sayLegend(waiting.stops[0], waiting, ctx, false)).toBe('Reviewer holds up 33: closed, still waiting when the run ends, Sat 09:00.')
    expect(sayLegend(waiting.stops[0], waiting, ctx, true)).toBe('Reviewer sets the pace: 33 wait, closed, still waiting when the run ends, Sat 09:00.')
    expect(sayInOne(sayStop(waiting.stops[0], waiting, ctx))).toBe('Reviewer holds up 33. Closed: still waiting when the run ends, Sat 09:00.')
  })

  it('working: the run is still being worked out, and the next place that comes free is not said', () => {
    const told = line({ ends: 'working' })
    expect(sayTie(told, ctx).lines).toEqual(['Not worked out yet.'])
    const waiting: Waiting = { time: SAT_0845, waits: [wait('coding', { cases: from(320, 9), since: 4 * DAY, ends: 'working' })], stops: [stop('coding', { cases: 9, has: [309], ends: 'working' })] }
    expect(sayStop(waiting.stops[0], waiting, ctx).lines[0]).toBe('All 6 places are taken: Ticket 310 has it. Not worked out yet.')
  })

  it('never: the run stalled, and the card speaks in the findings’ words', () => {
    const stalled = wait('join', { cause: 'parts', line: false, cases: [0, 1, 2], since: HOUR, end: 'security', ends: 'never' })
    expect(sayWait(stalled, ctx).lines[0]).toBe('3 pieces of work are held at Join for parts that never came.')
    expect(sayTie(stalled, ctx).lines).toEqual(['3 pieces of work are held at Join for parts that never came.'])
    const waiting: Waiting = { time: SAT_0845, waits: [stalled], stops: [stop('security', { cause: 'parts', cases: 3, from: ['join'], ends: 'never' })] }
    expect(sayLegend(waiting.stops[0], waiting, ctx, false)).toBe('3 pieces of work are held at Security review for parts that never came.')
    // Work in line at a shape that never opens again is held by its hours, on the shape's card and on the line's; in a waiting place for such a shape it stands in a line that nothing takes.
    const shut = wait('reviewers', { cause: 'closed', cases: [3, 4], since: HOUR, ends: 'never' })
    expect(sayWait(shut, ctx).lines[0]).toBe('2 pieces of work are held at Reviewers, which never opened again.')
    expect(sayStop(stop('reviewers', { cause: 'closed', cases: 2, ends: 'never' }), { time: SAT_0845, waits: [shut], stops: [] }, ctx).lines[0]).toBe('2 pieces of work are held at Reviewers, which never opened again.')
    expect(sayWait(line({ ends: 'never' }), ctx).lines[0]).toBe('33 pieces of work are in line at Inbox, where nothing takes them.')
    // On the card of one of them the place is said once: the findings' sentence alone.
    expect(sayWorkWaits(1, waiting, ctx)).toBe('Held at Join for parts that never came.')
    const stuck = wait('coding', { cases: [5, 6], since: HOUR, ends: 'never' })
    expect(sayWorkWaits(6, { time: SAT_0845, waits: [stuck], stops: [] }, ctx)).toBe('In line at Coding agents, where nothing takes it.')
    // Observe's card says where itself, and gains the findings' sentence whole.
    expect(sayWorkCause(1, waiting, ctx)).toBe('It is held at Join for parts that never came.')
  })
})

describe('a card as one sentence: what begins with a name keeps its capital', () => {
  /** A drawing whose shapes are named as this file's own lines begin: "The ledger", "All hands", "No-code tool". */
  const doc = factoryDoc(
    [
      { id: 'src', label: 'Tasks', role: 'source', by: 'system', makes: 'task', every: 600 },
      { id: 'hands', label: 'All hands', by: 'agent', takes: 60 },
      { id: 'tool', label: 'No-code tool', by: 'agent', takes: 60 },
      { id: 'ledger', label: 'The ledger', role: 'none', by: 'system', budget: 1500 },
    ],
    [
      { id: 'a', from: 'src', to: 'hands' },
      { id: 'b', from: 'hands', to: 'tool' },
    ],
  )
  const graph = readFactory(doc)
  const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: HOUR } }))
  const ctx: SayContext = { run, graph, reader: readRun(run, graph) }

  it('says the budget’s two rows with the names as they are written', () => {
    const stopped = wait('hands', { cause: 'budget', line: false, end: 'ledger', since: 600 })
    expect(sayInOne(sayWait(stopped, ctx))).toBe('All hands starts no more work: The ledger has spent its whole budget of $1,500.')
    const moment: Waiting = { time: 1800, waits: [stopped], stops: [stop('ledger', { cause: 'budget', cases: 0, from: ['hands', 'tool'] })] }
    expect(sayInOne(sayStop(moment.stops[0], moment, ctx))).toBe('The ledger has spent its whole budget of $1,500: All hands and No-code tool start no more work.')
    expect(sayLegend(moment.stops[0], moment, ctx, false)).toBe('The ledger has spent its whole budget of $1,500: All hands and No-code tool start no more work.')
    // A line that begins with this file's own words is still set small after the colon.
    const whole: Waiting = { time: 1800, waits: [], stops: [stop('ledger', { cause: 'budget', cases: 0, from: [], whole: true })] }
    expect(sayInOne(sayStop(whole.stops[0], whole, ctx))).toBe('The ledger has spent its whole budget of $1,500: no more work starts anywhere.')
    expect(sayInOne({ title: 'All hands starts no more work', lines: ['The budget is spent.'] })).toBe('All hands starts no more work: the budget is spent.')
  })
})

describe('the sentences on the engine’s own fixtures of a wait, with what the reader answers of each', () => {
  it('a waiting place and a person’s hours: the stop names both who wait', () => {
    const spec = waitingPlace()
    const ctx = recordOf(spec)
    const inbox = wait('inbox', { cause: 'closed', cases: [6, 7], since: 0, end: 'reviewer', via: ['serve'], ends: 'at', until: 65 * HOUR, then: 'reviewer' })
    const waiting: Waiting = { time: spec.time, waits: [inbox], stops: [stop('reviewer', { cause: 'closed', cases: 2, from: ['inbox'], ends: 'at', until: 65 * HOUR })] }
    expect(sayStop(waiting.stops[0], waiting, ctx)).toEqual({ title: 'Reviewer holds up 2', lines: ['Closed until Mon 09:00.', '2 tasks wait in Inbox, the first for 20 h: Task 7 and Task 8.'] })
    expect(waitingText(waiting, ctx, { for: 'agent' })).toBe(
      'Waiting at Sat 12:00 (72,000 s in):\n  - Reviewer holds up 2: closed until Mon 09:00. 2 tasks wait in Inbox, the first for 20 h: Task 7 and Task 8.',
    )
    // For a person: the clock alone, no seconds.
    expect(waitingText(waiting, ctx, { for: 'person' }).split('\n')[0]).toBe('Waiting at Sat 12:00:')
    expect(waitingText({ time: spec.time, waits: [], stops: [] }, ctx, { for: 'person' })).toBe('Nothing waits at Sat 12:00.')
  })

  it('the lead alone: its sign and its card say the whole wait, since a step jumps it; what held it is one sentence', () => {
    const spec = askKeepsPlace()
    const ctx = recordOf(spec, { part: 'lead' })
    expect(ctx.run.part).toBe('lead')
    const asker = wait('lead', { cause: 'answer', line: false, cases: [0], since: 30, keeps: ['lead'], end: 'person', via: ['ask', 'serve'], through: ['inbox'], ends: 'at', until: 64 * HOUR, then: 'person' })
    expect(ctx.run.ended).toBeGreaterThan(64 * HOUR)
    expect(sayWait(asker, ctx)).toEqual({
      title: 'Lead agent waits for an answer: 2.7 days',
      lines: ['Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00.', 'Meanwhile it keeps its place.'],
    })
    expect(sayHeld(asker, ctx)).toBe('Held at Lead agent for an answer: 2.7 days.')
    // Once the lead has passed, its signs stay on the drawing (T2.6) and their card says what held it, with no tense: never "is closed until" of an hour that is over.
    const after: Waiting = { time: 64 * HOUR + 600, waits: [], stops: [] }
    expect(sayWait(asker, ctx, after)).toEqual({ title: 'Held at Lead agent for an answer: 2.7 days', lines: ['By way of Inbox. Until Mon 09:00, then Reviewer.'] })
    expect(sayInOne(sayWait(asker, ctx, after))).toBe('Held at Lead agent for an answer: 2.7 days. By way of Inbox. Until Mon 09:00, then Reviewer.')
    // At the hour before it ends it is still said as it stands.
    expect(sayWait(asker, ctx, { time: 64 * HOUR - 1, waits: [asker], stops: [] }).title).toBe('Lead agent waits for an answer: 2.7 days')
    // The card of the person who holds it up says the whole wait as well, at whichever moment of the step it is asked: never "for 1 s".
    const ask = wait('inbox', { cause: 'closed', cases: [0], since: 60, end: 'person', via: ['serve'], ends: 'at', until: 64 * HOUR, then: 'person' })
    const atStep: Waiting = { time: 61, waits: [asker, ask], stops: [stop('person', { cause: 'closed', cases: 1, standing: 1, from: ['inbox', 'lead'], ends: 'at', until: 64 * HOUR })] }
    expect(sayStop(atStep.stops[0], atStep, ctx)).toEqual({ title: 'Reviewer holds up 1', lines: ['Closed until Mon 09:00.', '1 task waits in Inbox for 2.7 days.'] })
    // In a load the same wait is said by how long it has stood so far, where the moment is handed in.
    const load = recordOf(spec)
    expect(load.run.part).toBe('load')
    expect(sayWait(asker, load).title).toBe('Lead agent waits for an answer')
    const line = waitingText({ time: spec.time, waits: [asker], stops: [] }, load, { for: 'person' }).split('\n')[1]
    expect(line.startsWith('  - Lead agent waits for an answer: 19 h so far. Its ask stands in Inbox, for Reviewer')).toBe(true)
  })

  it('what held one piece of work, in one sentence: a timer, a line, a waiting place; "so far" where the record ends first', () => {
    const ctx = recordOf(heldByTimer())
    expect(sayHeld(wait('pause', { cause: 'timer', line: false, cases: [0], since: 0, ends: 'at', until: 600, then: 'desk' }), ctx)).toBe('Held at Wait for documents for a timer: 10 min.')
    expect(sayHeld(wait('desk', { cases: [1], since: 600, ends: 'at', until: 615 }), ctx)).toBe('In line at Desk: 15 s.')
    const place = recordOf(waitingPlace())
    expect(sayHeld(wait('inbox', { cause: 'closed', cases: [6], since: 0, end: 'reviewer', ends: 'at', until: 65 * HOUR }), place)).toBe('In Inbox for Reviewer: 2.7 days.')
    expect(sayHeld(wait('reviewer', { cause: 'closed', cases: [6], since: 0, ends: 'open' }), place)).toBe(`In line at Reviewer for opening hours: 2.7 days so far.`)
  })

  it('a machine that only starts: nothing is in the way but time, and how long more is said where the moment is known', () => {
    const spec = machineStarts()
    const ctx = recordOf(spec)
    const starting = wait('agent', { cause: 'machine', line: false, cases: [0], since: 0, keeps: ['agent'], end: null, via: ['u'], through: ['computer'], ends: 'at', until: 40, then: 'agent' })
    expect(sayWait(starting, ctx).lines).toEqual(['A Computer is starting for Task 1.', 'Meanwhile it keeps its place.'])
    expect(sayWorkWaits(0, { time: spec.time, waits: [starting], stops: [] }, ctx)).toBe('Held at Agent for a machine. A Computer is starting for it: about 20 s more.')
    // With the reader's whole answer of the moment the card says how long more, too.
    expect(sayWait(starting, ctx, { time: spec.time, waits: [starting], stops: [] })).toEqual({
      title: 'Agent waits for a machine: 20 s so far',
      lines: ['A Computer is starting for Task 1: about 20 s more.', 'Meanwhile it keeps its place.'],
    })
    // The shape where somebody is at work on it is the last on the way: no way-point of the tie.
    expect(sayTie(starting, ctx)).toEqual({ title: 'Agent waits for a machine', lines: ['Nothing is in the way but time: until Mon 09:00.'] })
  })

  it('the other parts: how many of how many are still to come, and where; counted from the record', () => {
    const spec = waitForParts()
    const ctx = recordOf(spec)
    const second = wait('join', { cause: 'parts', line: false, cases: [3], since: 60, end: 'security', via: ['r5'], ends: 'at', until: 600, then: 'security' })
    const first = wait('join', { cause: 'parts', line: false, cases: [0], since: 60, end: null, via: ['r5'], through: ['security'], ends: 'at', until: 600 })
    const waiting: Waiting = { time: spec.time, waits: [first, second], stops: [stop('security', { cases: 1, from: ['join', 'security'], has: [0], ends: 'at', until: 600, free: 600 })] }
    expect(sayWorkWaits(3, waiting, ctx)).toBe('Held at Join for the other parts. 1 of 3 is still at Security review.')
    expect(sayWorkWaits(0, waiting, ctx)).toBe('Held at Join for the other parts. 1 of 3 is being worked on at Security review.')
    expect(waitingText({ ...waiting, stops: [] }, ctx, { for: 'person' }).split('\n')[2]).toBe(
      '  - Join waits for the other parts: 4 min so far. Pull request 2 is held at Join for the other parts: 1 of 3 is still at Security review.',
    )
    // With no moment the count is not said: more parts are missing early in a wait than late.
    expect(sayWait(second, ctx).lines[0]).toBe('Pull request 2 is held at Join for the other parts: a part is still at Security review.')
    // Where the reader hands its own numbers on (`Wait.missing` of `Wait.of`), they are said, with or without the moment, and nothing is counted here.
    expect(sayWait({ ...second, of: 3, missing: 1 }, ctx).lines[0]).toBe('Pull request 2 is held at Join for the other parts: 1 of 3 is still at Security review.')
    expect(sayWait({ ...second, of: 5, missing: 2 }, ctx, waiting).lines[0]).toBe('Pull request 2 is held at Join for the other parts: 2 of 5 are still at Security review.')
    expect(sayWorkWaits(0, { ...waiting, waits: [{ ...first, of: 5, missing: 2 }] }, ctx)).toBe('Held at Join for the other parts. 2 of 5 are being worked on at Security review.')
    // Numbers that cannot both be so are not said: the record is counted instead.
    expect(sayWorkWaits(3, { ...waiting, waits: [{ ...second, of: 1, missing: 2 }] }, ctx)).toBe('Held at Join for the other parts. 1 of 3 is still at Security review.')
  })

  it('a batch, a shape closed by a change and a budget that is spent', () => {
    const batch = recordOf(waitForBatch())
    const gathering: Waiting = { time: 300, waits: [wait('pack', { cause: 'batch', line: false, cases: [0, 1, 2], since: 0, ends: 'at', until: 600, then: 'pack' })], stops: [stop('pack', { cause: 'batch', cases: 3, ends: 'at', until: 600 })] }
    expect(sayStop(gathering.stops[0], gathering, batch).lines).toEqual(['3 of 4 are held at Packer for the rest of a batch, the first until Mon 09:10.'])
    // The size of the batch is the reader's, of that moment, where the wait carries it (`Wait.of`: a scenario may change what a shape gathers); else as the shape is drawn.
    const changed: Waiting = { ...gathering, waits: [{ ...gathering.waits[0], of: 6 }] }
    expect(sayStop(changed.stops[0], changed, batch).lines).toEqual(['3 of 6 are held at Packer for the rest of a batch, the first until Mon 09:10.'])
    expect(sayLegend(changed.stops[0], changed, batch, false)).toBe('Packer holds up 3: held for the rest of a batch of 6, the first until Mon 09:10.')
    expect(sayLegend(gathering.stops[0], gathering, batch, false)).toBe('Packer holds up 3: held for the rest of a batch of 4, the first until Mon 09:10.')
    expect(sayWait(changed.waits[0], batch).lines[0]).toBe('3 of 6 are held at Packer for the rest of a batch, until Mon 09:10.')

    const gate = recordOf(closedByChange())
    const closed: Waiting = { time: 500, waits: [wait('gate', { cause: 'closed', cases: [1, 2], since: 200, ends: 'at', until: 1000, then: 'gate' })], stops: [stop('gate', { cause: 'closed', cases: 2, ends: 'at', until: 1000 })] }
    expect(sayStop(closed.stops[0], closed, gate)).toEqual({ title: 'Gate holds up 2', lines: ['Closed until Mon 09:16.', '2 tasks wait in line, the first for 5 min: Task 2 and Task 3.'] })

    const spec = budgetSpent()
    const spent = recordOf(spec)
    const stopped = wait('agent', { cause: 'budget', line: false, since: 300, end: 'purse' })
    const moment: Waiting = { time: spec.time, waits: [stopped], stops: [stop('purse', { cause: 'budget', cases: 2, from: ['agent'] })] }
    // What ended over budget is counted up to the moment: two at 450 s, the third comes at 600 s.
    expect(waitingText(moment, spent, { for: 'person' })).toBe(
      'Waiting at Mon 09:07:\n  - Monthly budget has spent its whole budget of $5: Mail agent starts no more work. 2 pieces of work ended over budget.',
    )
    expect(waitingText({ ...moment, stops: [] }, spent, { for: 'person' }).split('\n')[1]).toBe(
      '  - Mail agent starts no more work: Monthly budget has spent its whole budget of $5. 2 tasks ended here, over budget.',
    )
  })
})

/**
 * The sentences through the real reader, where its answer is not the whole line: a bar that leaves the front of a
 * line untold, and a shape where work waits for two things. The tests above write the reader's answers out by
 * hand; these hold what a hand-written answer cannot see.
 */
describe('through the reader, on records where its answer is not the whole line', () => {
  it('says how many stand before a piece of work as the line has them, with the front of the line under the bar', () => {
    const ctx = busyWeek()
    const least = stageBar(ctx)
    // Monday, 15:00: the line at Coding agents is young, and what goes on soonest has the shortest wait.
    const time = 6 * HOUR
    const standing = inLineAt(ctx, 'coding', time)
    const plain = waitingAt(ctx.run, ctx.graph, ctx.reader, time, { least })
    const told = plain.waits.find((one) => one.at === 'coding' && one.line)
    expect(standing.length).toBeGreaterThan(8)
    // The premise: fewer waits are told than stand there, and the first in line is not among them.
    expect(told?.cases.length ?? 0).toBeLessThan(standing.length)
    expect(told?.cases ?? []).not.toContain(standing[0])
    for (const place of [0, 1, Math.floor(standing.length / 2), standing.length - 2, standing.length - 1]) {
      const followed = waitingAt(ctx.run, ctx.graph, ctx.reader, time, { least, follow: standing[place] })
      const said = sayWorkWaits(standing[place], followed, ctx)
      expect(said, `place ${place}`).toMatch(place === 0 ? /^In line at Coding agents, nothing ahead of it\. / : new RegExp(`^In line at Coding agents, ${place} ahead of it\\. `))
    }
  })

  it('says it on the example as it ships: nine in line at Reviewers on Monday at 15:00, the four at the front under the stage’s bar', () => {
    const ctx = shipped('review-bottleneck', 'One pull request in a busy week')
    const least = stageBar(ctx)
    for (const [time, at, name] of [[21_600, 'n_reviewers', 'Reviewers'], [21_600, 'n_agents', 'Coding agents'], [431_100, 'n_reviewers', 'Reviewers']] as const) {
      const standing = inLineAt(ctx, at, time)
      expect(standing.length).toBeGreaterThan(3)
      for (const place of [0, 1, Math.floor(standing.length / 2), standing.length - 1]) {
        const followed = waitingAt(ctx.run, ctx.graph, ctx.reader, time, { least, follow: standing[place] })
        const ahead = place === 0 ? 'nothing' : place.toLocaleString('en-US')
        expect(sayWorkWaits(standing[place], followed, ctx)?.startsWith(`In line at ${name}, ${ahead} ahead of it. `), `${name} at ${time}, place ${place}`).toBe(true)
      }
    }
  })

  it('says one number on the card of a shape where work waits for two things, and one line of the other', () => {
    // A thousand agents on a hundred computers, 25 minutes in: at Swarm most wait for a machine, and one is starting for a few.
    const ctx = shipped('agent-platform-2027', 'A thousand agents on a hundred computers')
    const waiting = waitingAt(ctx.run, ctx.graph, ctx.reader, 1500, { least: stageBar(ctx) })
    const here = waiting.waits.filter((one) => one.at === 'n_swarm')
    expect(here.length).toBe(2)
    // What the sign beside the shape counts: every wait there, the work under the bar with it.
    const all = here.reduce((sum, one) => sum + Math.max(one.standing ?? 0, one.cases.length), 0)
    const cards = here.map((one) => sayWait(one, ctx, waiting))
    // The same card whichever of the two the stage hands in.
    expect(cards[1]).toEqual(cards[0])
    expect(cards[0].title).toBe(`${all.toLocaleString('en-US')} wait at Swarm for a machine`)
    expect(cards[0].lines.length).toBe(3)
    expect(cards[0].lines[0]).toMatch(/^For a Cloud computer: all 100 machines are out\./)
    expect(cards[0].lines[1]).toMatch(/^The first for .+: Task \d+, Task \d+, Task \d+ and [\d,]+ more\.$/)
    // T6.3, the lender's row, for the work whose machine only starts.
    expect(cards[0].lines[2]).toMatch(/^A Cloud computer is starting for Task \d+( and Task \d+)?: about .+ more\.$/)
    // The text of a moment still says each wait by itself.
    expect(sayWait(here[0], ctx).title).not.toBe(cards[0].title)
  })

  it('says how the wait ends where the record ends first, and counts an ask that is being answered with the asks that stand (T12, check 5 a)', () => {
    const ctx = shipped('agent-platform-2027', 'Every email, then in batches', 'Ten times the mail')
    const waiting = waitingAt(ctx.run, ctx.graph, ctx.reader, 28_320, { least: stageBar(ctx) })
    const inbox = waiting.waits.find((one) => one.at === 'n_inbox')
    const mail = waiting.waits.filter((one) => one.at === 'n_mail')
    expect(inbox).toBeDefined()
    expect(mail.length).toBe(2)
    if (!inbox) return
    const card = sayWait(inbox, ctx, waiting)
    expect(card.title).toBe(`${inbox.standing} wait in Inbox`)
    expect(card.lines[0]).toBe('For Reviewer, where the one place is taken. Still waiting when the run ends, Mon 17:00.')
    expect(card.lines[1]).toMatch(/^The first for .+: Signal \d+, Signal \d+, Signal \d+ and \d+ more\.$/)
    const all = mail.reduce((sum, one) => sum + Math.max(one.standing ?? 0, one.cases.length), 0)
    const asks = sayWait(mail[0], ctx, waiting)
    expect(asks.title).toBe(`${all} wait at Mail agent for an answer`)
    expect(asks.lines[0]).toBe('Their asks stand in Inbox, for Reviewer, where the one place is taken. Still waiting when the run ends, Mon 17:00.')
    // The person who answers is named, not the tool the ask went through (T2.3: the end of the ask's own chain): Reviewer has that work.
    expect(asks.lines[2]).toMatch(/^Signal \d+ waits too: its ask is being answered at Reviewer\.$/)
    const reviewer = waiting.stops.find((one) => one.at === 'n_reviewer')
    expect(reviewer && sayStop(reviewer, waiting, ctx).lines[0]).toContain(`${asks.lines[2].split(' waits too')[0]} has it`)
    expect(sayWait(mail[1], ctx, waiting)).toEqual(asks)
  })

  it('says a closed shape whose opening is not worked out yet with one colon a sentence, in the legend too', () => {
    // A record taken half way: the wait reaches the edge of what is worked out.
    const spec = waitingPlace()
    const graph = factory(spec.shapes, spec.connectors, spec.inner)
    const working = startSimulation(graph, scenario(spec.scenario))
    working.advance(spec.time)
    const ctx: SayContext = { run: working.run, graph, reader: readRun(working.run, graph) }
    const waiting = waitingAt(ctx.run, graph, ctx.reader, spec.time, { least: 1 })
    const closed = waiting.stops.find((one) => one.cause === 'closed')
    expect(closed?.ends).toBe('working')
    if (!closed) return
    const count = closed.standing ?? closed.cases
    expect(sayLegend(closed, waiting, ctx, false)).toBe(`Reviewer holds up ${count}: closed, not worked out yet.`)
    expect(sayLegend(closed, waiting, ctx, true)).toBe(`Reviewer sets the pace: ${count} wait, closed, not worked out yet.`)
    expect(sayInOne(sayStop(closed, waiting, ctx))).toBe(`Reviewer holds up ${count}. Closed: not worked out yet.`)
    for (const one of waiting.stops) for (const pace of [false, true]) expect(sayLegend(one, waiting, ctx, pace).split(': ').length).toBeLessThanOrEqual(2)
  })
})

describe('what the checker of the sentences found, on answers written out', () => {
  const ctx = busyWeek()

  it('says "1 of 20 is held" of a batch that has one, on its card, on the wait’s and in the legend', () => {
    const one = wait('coding', { cause: 'batch', line: false, cases: [320], standing: 1, of: 20, since: SAT_0845 - HOUR, ends: 'at', until: SAT_0845 + 60, then: 'reviewers' })
    const moment: Waiting = { time: SAT_0845, waits: [one], stops: [stop('coding', { cause: 'batch', cases: 1, standing: 1, ends: 'at', until: SAT_0845 + 60 })] }
    expect(sayStop(moment.stops[0], moment, ctx).lines[0]).toBe('1 of 20 is held at Coding agents for the rest of a batch, until Sat 08:46.')
    expect(sayWait(one, ctx, moment).lines[0]).toBe('1 of 20 is held at Coding agents for the rest of a batch, until Sat 08:46, then Reviewers.')
    // The legend says the count once (T6), as the status bar does: the size of the batch goes with the batch.
    expect(sayLegend(moment.stops[0], moment, ctx, false)).toBe('Coding agents holds up 1: held for the rest of a batch of 20, until Sat 08:46.')
    const two: Waiting = { time: SAT_0845, waits: [{ ...one, cases: [320, 321], standing: 2 }], stops: [stop('coding', { cause: 'batch', cases: 2, standing: 2, ends: 'at', until: SAT_0845 + 60 })] }
    expect(sayStop(two.stops[0], two, ctx).lines[0]).toBe('2 of 20 are held at Coding agents for the rest of a batch, the first until Sat 08:46.')
    expect(sayLegend(two.stops[0], two, ctx, false)).toBe('Coding agents holds up 2: held for the rest of a batch of 20, the first until Sat 08:46.')
    expect(sayLegend(two.stops[0], two, ctx, false)).toBe(sayInOne(sayStop(two.stops[0], two, ctx)))
    expect(sayLegend(two.stops[0], two, ctx, true)).toBe('Coding agents sets the pace: 2 wait, held for the rest of a batch of 20, the first until Sat 08:46.')
    // No hour says when, and a shape drawn with no batch: the same words, shorter.
    const open: Waiting = { time: SAT_0845, waits: [wait('coding', { cause: 'batch', line: false, cases: [320, 321], standing: 2, since: SAT_0845 - HOUR })], stops: [stop('coding', { cause: 'batch', cases: 2, standing: 2 })] }
    expect(sayLegend(open.stops[0], open, ctx, false)).toBe('Coding agents holds up 2: held for the rest of a batch.')
  })

  it('says the count and the shape once in the status bar of a timer, a batch and a crash (T6: nothing is said twice)', () => {
    const held = (cause: 'timer' | 'batch' | 'crash', count: number, part: Partial<Wait> = {}, ends: Partial<Stop> = { ends: 'at', until: SAT_0845 + 60 }): string => {
      const one = wait('coding', { cause, line: false, cases: from(320, count), standing: count, since: SAT_0845 - HOUR, ends: 'at', until: SAT_0845 + 60, ...part })
      const moment: Waiting = { time: SAT_0845, waits: [one], stops: [stop('coding', { cause, cases: count, standing: count, ...ends })] }
      return sayInOne(sayStop(moment.stops[0], moment, ctx))
    }
    // The card keeps T6.3's sentence; the one sentence of the bar is the title, then why and until when.
    expect(held('timer', 40)).toBe('Coding agents holds up 40: held on purpose, the first until Sat 08:46.')
    expect(held('timer', 1)).toBe('Coding agents holds up 1: held on purpose, until Sat 08:46.')
    expect(held('crash', 1)).toBe('Coding agents holds up 1: held after a crash, until Sat 08:46.')
    expect(held('batch', 12, { of: 20 })).toBe('Coding agents holds up 12: held for the rest of a batch of 20, the first until Sat 08:46.')
    expect(held('batch', 12)).toBe('Coding agents holds up 12: held for the rest of a batch, the first until Sat 08:46.')
    // One colon a sentence, where no hour says when.
    expect(held('batch', 1, { of: 20 }, { ends: 'open' })).toBe('Coding agents holds up 1: held for the rest of a batch of 20, still waiting when the run ends, Sat 09:00.')
    // The text of a moment says it so, too.
    const one = wait('coding', { cause: 'timer', line: false, cases: from(320, 40), standing: 40, since: SAT_0845 - HOUR, ends: 'at', until: SAT_0845 + 60 })
    const moment: Waiting = { time: SAT_0845, waits: [one], stops: [stop('coding', { cause: 'timer', cases: 40, standing: 40, ends: 'at', until: SAT_0845 + 60 })] }
    expect(waitingText(moment, ctx, { for: 'person' }).split('\n')[1]).toBe('  - Coding agents holds up 40: held on purpose, the first until Sat 08:46.')
    // Every other card is joined as before.
    expect(sayInOne({ title: 'Reviewers holds up 403', lines: ['Closed until Mon 09:00.'] })).toBe('Reviewers holds up 403: closed until Mon 09:00.')
    // Behind the "Inside:" of a doorway's card too: the title is read past that word, and what follows it follows a comma (one colon a sentence).
    expect(sayInOne({ title: 'Inside: Coding agents holds up 40', lines: ['40 tickets are held at Coding agents on purpose.'] })).toBe('Inside: Coding agents holds up 40, held on purpose.')
    expect(sayInOne({ title: 'Inside: Coding agents holds up 2', lines: ['2 of 20 are held at Coding agents for the rest of a batch, the first until Sat 08:46.'] })).toBe('Inside: Coding agents holds up 2, held for the rest of a batch of 20, the first until Sat 08:46.')
  })

  it('makes one card of the waits at one shape: the title counts all of them, a line says the other, and what is kept gives way', () => {
    const forOne = wait('swarm', { cause: 'machine', line: false, cases: from(20, 5), standing: 7, since: SAT_0845 - 600, keeps: ['swarm'], end: 'computers', via: ['use'], ends: 'open' })
    const starting = wait('swarm', { cause: 'machine', line: false, cases: [12], standing: 2, since: SAT_0845 - 30, keeps: ['swarm'], end: null, via: ['use'], through: ['computers'], ends: 'at', until: SAT_0845 + 40, then: 'swarm' })
    const moment: Waiting = { time: SAT_0845, waits: [forOne, starting], stops: [stop('computers', { cause: 'machine', cases: 5, standing: 7, from: ['swarm'], has: [1, 2] })] }
    const card = sayWait(forOne, ctx, moment)
    expect(card).toEqual({
      title: '9 wait at Swarm for a machine',
      lines: [
        'For a Cloud computer: all 100 machines are out. Still waiting when the run ends, Sat 09:00.',
        'The first for 10 min: Pull request 21, Pull request 22, Pull request 23 and 4 more.',
        // As many as that wait counts: the one that is told by name, and the one under the bar.
        'A Cloud computer is starting for Pull request 13 and 1 more: about 40 s more.',
      ],
    })
    expect(sayWait(starting, ctx, moment)).toEqual(card)
    expect(sayInOne(card)).toBe('9 wait at Swarm for a machine. For a Cloud computer: all 100 machines are out. Still waiting when the run ends, Sat 09:00.')
    // The starting wait by itself names as many as its title counts.
    expect(sayWait(starting, ctx, { ...moment, waits: [starting] })).toEqual({
      title: '2 wait at Swarm for a machine',
      lines: ['A Cloud computer is starting for Pull request 13 and 1 more: about 40 s more.', 'Meanwhile they keep their places.'],
    })
    // Two waits of two kinds: the title says how many, and the line of the other says what it is.
    const inLine = wait('swarm', { cause: 'full', cases: from(40, 3), standing: 3, since: SAT_0845 - 300, end: 'reviewer', ends: 'open' })
    const mixed: Waiting = { ...moment, waits: [forOne, inLine] }
    const both = sayWait(forOne, ctx, mixed)
    expect(both.title).toBe('10 wait at Swarm')
    expect(both.lines[2]).toBe('Pull request 41, Pull request 42 and Pull request 43 wait too, in line, for Reviewer.')
    // Three: the rest is counted.
    expect(sayWait(forOne, ctx, { ...moment, waits: [forOne, starting, inLine] }).lines[2]).toBe('5 more wait here, each for something else.')
    // A line at the shape that holds it up is that shape's own, and a wait the reader did not answer at that moment is said alone.
    expect(sayWait({ ...forOne }, ctx, moment).title).toBe('7 wait at Swarm for a machine')
  })
})

describe('what the second checker of the sentences found', () => {
  const nameOf = (ctx: SayContext, id: number): string => ctx.reader.cases().find((one) => one.case === id)?.name ?? ''
  /** Since when a piece of work has stood in line at a shape at a moment, as the record has it. */
  const inLineSince = (ctx: SayContext, id: number, at: string, time: Seconds): Seconds => ctx.reader.caseOf(id).spans.find((span) => span.kind === 'wait' && span.at === at && span.start <= time && span.end > time)?.start ?? Number.NaN

  it('says "the first" of all that the card counts, where the front of the line is under the stage’s bar (T6.3, T2.5)', () => {
    // The busy week as it ships, Monday 15:00: nine in line at Reviewers, the four at the front under the bar. And with
    // "Two agents at once" at 12:00: eleven in line at Coding agents, two of them told.
    for (const [whatIf, time, at, where] of [[undefined, 21_600, 'n_reviewers', 'Reviewers'], ['Two agents at once', 10_800, 'n_agents', 'Coding agents']] as const) {
      const ctx = shipped('review-bottleneck', 'One pull request in a busy week', whatIf)
      const least = stageBar(ctx)
      const standing = inLineAt(ctx, at, time)
      const waiting = waitingAt(ctx.run, ctx.graph, ctx.reader, time, { least })
      const told = waiting.waits.find((one) => one.at === at && one.line)
      const held = waiting.stops.find((one) => one.at === at)
      expect(told && held, where).toBeTruthy()
      if (!told || !held) continue
      // The premise: the card counts all that stand there, and the first in line is not among the waits that are told.
      expect(told.standing).toBe(standing.length)
      expect(told.cases).not.toContain(standing[0])
      const long = formatSpan(time - inLineSince(ctx, standing[0], at, time))
      expect(formatSpan(time - told.since)).not.toBe(long)
      const who = `The first for ${long}: ${standing.slice(0, 3).map((id) => nameOf(ctx, id)).join(', ')} and ${standing.length - 3} more.`
      expect(sayWait(told, ctx, waiting).lines[1]).toBe(who)
      expect(sayStop(held, waiting, ctx).lines[1]).toMatch(new RegExp(`^${standing.length} [a-z ]+ wait in line, the first for ${long}\\.$`))
      // One card, one length, whatever work is followed (Observe's card says of the first "nothing ahead of it").
      for (const follow of [standing[0], standing[standing.length - 1]]) {
        const followed = waitingAt(ctx.run, ctx.graph, ctx.reader, time, { least, follow })
        const again = followed.waits.find((one) => one.at === at && one.line)
        expect(again && sayWait(again, ctx, followed).lines[1], `${where}, ${follow} followed`).toBe(who)
      }
    }
  })

  it('says the first in line on every card of a line of the busy week, at forty moments', () => {
    const ctx = shipped('review-bottleneck', 'One pull request in a busy week')
    const least = stageBar(ctx)
    let cards = 0
    // Every fortieth of the run but its last moment, where the record has no span that is still open.
    for (let n = 1; n < 40; n++) {
      const time = Math.round((ctx.run.ended * n) / 40)
      const waiting = waitingAt(ctx.run, ctx.graph, ctx.reader, time, { least })
      for (const one of waiting.waits) {
        if (!one.line || one.end !== one.at || (one.standing ?? 0) < 2) continue
        const standing = inLineAt(ctx, one.at, time)
        const said = sayWait(one, ctx, waiting).lines[1]
        expect(said.startsWith(`The first for ${formatSpan(time - inLineSince(ctx, standing[0], one.at, time))}: ${nameOf(ctx, standing[0])}`), `${one.at} at ${time}: ${said}`).toBe(true)
        cards++
      }
    }
    expect(cards).toBeGreaterThan(40)
  })

  it('says the count and the shape once in the status bar of a run that stalled, of what holds work up and of what waits (T6)', () => {
    const spec = neverComes()
    const stalled = recordOf(spec)
    const waiting = waitingAt(stalled.run, stalled.graph, stalled.reader, spec.time, { least: 1 })
    const cards = [...waiting.stops.map((one) => sayStop(one, waiting, stalled)), ...waiting.waits.map((one) => sayWait(one, stalled, waiting))]
    expect(cards.map(sayInOne)).toEqual(['Audit holds up 3: it never opened again.', '3 wait in line at Audit: it never opened again.', '3 wait at Join for the other parts: held for parts that never came.'])
    // The card keeps the findings' sentence whole.
    expect(cards[0].lines[0]).toBe('3 pieces of work are held at Audit, which never opened again.')
    // The other ways the findings say it.
    expect(sayInOne({ title: '3 wait in Inbox', lines: ['3 pieces of work are in line at Inbox, where nothing takes them.'] })).toBe('3 wait in Inbox: nothing takes them.')
    expect(sayInOne({ title: 'Mail agent holds up 2', lines: ['2 pieces of work are held at Mail agent, where the budget ran out.'] })).toBe('Mail agent holds up 2: the budget ran out.')
    expect(sayInOne({ title: 'Join holds up 1', lines: ['1 piece of work is still at Join.'] })).toBe('Join holds up 1: still there.')
    // A first line that counts something else is joined as before.
    expect(sayInOne({ title: 'Join holds up 3', lines: ['2 pieces of work are held at Join for parts that never came.'] })).toBe('Join holds up 3: 2 pieces of work are held at Join for parts that never came.')
  })

  it('makes the same card whichever wait is handed in where two count the same and began together, and names the work of a leading wait of one', () => {
    const ctx = busyWeek()
    const answered = wait('lead', { cause: 'answer', line: false, cases: [22], standing: 1, since: SAT_0845 - 600, keeps: ['lead'], end: null, via: ['ask-out'], through: ['ask', 'reviewer'], ends: 'open' })
    const stands = wait('lead', { cause: 'answer', line: false, cases: [21], standing: 1, since: SAT_0845 - 600, keeps: ['lead'], end: 'reviewer', via: ['ask-out', 'ask-on', 'serve'], through: ['ask', 'inbox'], ends: 'open' })
    const cards = [[answered, stands], [stands, answered]].flatMap((waits) => {
      const moment: Waiting = { time: SAT_0845, waits, stops: [] }
      return waits.map((one) => sayWait(one, ctx, moment))
    })
    for (const card of cards) expect(card).toEqual(cards[0])
    // The one whose first piece of work entered first leads; under a title that counts two it is said by name, and "it keeps" is nobody's.
    expect(cards[0]).toEqual({
      title: '2 wait at Lead agent for an answer',
      lines: [`The ask of ${nameOf(ctx, 21)} stands in Inbox, for Reviewer, still waiting when the run ends, Sat 09:00.`, `${nameOf(ctx, 22)} waits too: its ask is being answered at Reviewer.`],
    })
    expect(sayInOne(cards[0])).toBe(`2 wait at Lead agent for an answer: the ask of ${nameOf(ctx, 21)} stands in Inbox, for Reviewer, still waiting when the run ends, Sat 09:00.`)
    // The wait by itself keeps "Its ask", under its own title.
    expect(sayWait(answered, ctx, { time: SAT_0845, waits: [answered], stops: [] }).lines[0]).toBe('Its ask is being answered at Reviewer: nothing is in the way but time.')
    // On the example as it ships: an alarm at 2 a.m., a quarter of the run in, two asks out at Incident agent.
    const alarm = shipped('alarm-at-night', 'An alarm at 2 a.m.')
    const time = Math.round(alarm.run.ended / 4)
    const waiting = waitingAt(alarm.run, alarm.graph, alarm.reader, time, { least: stageBar(alarm) })
    const asks = waiting.waits.filter((one) => one.at === 'n_agent' && !one.line)
    expect(asks.length).toBe(2)
    const both = asks.map((one) => sayWait(one, alarm, waiting))
    expect(both[1]).toEqual(both[0])
    expect(both[0].title).toBe('2 wait at Incident agent for an answer')
    expect(both[0].lines[0]).toMatch(/^The ask of Signal \d+ is being answered at On-call: nothing is in the way but time\.$/)
    expect(both[0].lines[1]).toMatch(/^Signal \d+ waits too, for an answer, for On-call\.$/)
  })

  it('says of a budget that is spent inside a closed shape which shape inside holds it, and its sum (the doorway holds none)', () => {
    const ctx = busyWeek()
    // As the reader answers at a doorway with the outer diagram on the stage: no shape there waits for it.
    const door = stop('reviewers', { cause: 'budget', cases: 2, from: [], inner: 'budget' })
    const moment: Waiting = { time: SAT_0845, waits: [], stops: [door] }
    expect(sayStop(door, moment, ctx)).toEqual({ title: 'Inside Reviewers: Monthly budget has spent its whole budget of $500', lines: ['2 pieces of work ended over budget.'] })
    expect(sayLegend(door, moment, ctx, false)).toBe('Inside Reviewers: Monthly budget has spent its whole budget of $500. 2 pieces of work ended over budget.')
    // The shape that holds the budget, answered for itself, is said as before.
    expect(sayStop(stop('budget', { cause: 'budget', cases: 2, from: ['mail'] }), moment, ctx).title).toBe('Monthly budget has spent its whole budget of $500')
  })
})

describe('work whose chain ends inside the closed shape it stands in: the card begins "Inside:" (`Wait.inner`)', () => {
  // A closed CI pipeline with a fan-out, Lint (60 s), Tests (600 s, one at a time) and a join inside; two pull requests at once.
  const graph = factory(
    [
      { id: 'src', label: 'Pull requests', role: 'source', by: 'system', makes: 'pull-request' },
      { id: 'ci', label: 'CI pipeline', by: 'code', workers: 0, inside: 'in' },
      { id: 'out', label: 'Merged', by: 'system' },
    ],
    [
      { id: 'a', from: 'src', to: 'ci' },
      { id: 'b', from: 'ci', to: 'out' },
    ],
    {
      in: {
        shapes: [
          { id: 'fan', label: 'Fan out', by: 'code', sends: 'all' },
          { id: 'lint', label: 'Lint', by: 'code', takes: 60 },
          { id: 'tests', label: 'Tests', by: 'code', workers: 1, takes: 600 },
          { id: 'join', label: 'Join', by: 'code', joins: true },
        ],
        connectors: [
          { id: 'f1', from: 'fan', to: 'lint' },
          { id: 'f2', from: 'fan', to: 'tests' },
          { id: 'j1', from: 'lint', to: 'join' },
          { id: 'j2', from: 'tests', to: 'join' },
        ],
      },
    },
  )
  const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 2 }] }), { part: 'load' })
  const ctx: SayContext = { run, graph, reader: readRun(run, graph) }
  /** The one wait for the other parts at a shape whose chain ends as said: with nothing in the way but time, or at a shape that holds it up. */
  const partsWait = (waiting: Waiting, at: string, end: 'time' | 'held'): Wait => {
    const found = waiting.waits.filter((one) => one.at === at && one.cause === 'parts' && (one.end === null) === (end === 'time'))
    expect(found, `a wait for the other parts at ${at}, ${end}`).toHaveLength(1)
    return found[0]
  }

  it('through the reader, with the outer diagram on the stage: the doorway’s card begins "Inside:" and names the shape inside where the missing part is', () => {
    // At 300 s the join inside holds the Lint part of both; Tests is at work on the first's and the second's stands in line there.
    const outer = waitingAt(run, graph, ctx.reader, 300, { scope: '' })
    const worked = partsWait(outer, 'ci', 'time')
    expect(worked.inner).toBe('ci/tests')
    expect(sayWait(worked, ctx, outer)).toEqual({
      title: 'Inside: CI pipeline waits for the other parts, 4 min so far',
      lines: ['Pull request 1 is held at CI pipeline for the other parts: 1 of 2 is being worked on at Tests.'],
    })
    // One colon a sentence, as the status bar says it.
    expect(sayInOne(sayWait(worked, ctx, outer))).toBe('Inside: CI pipeline waits for the other parts, 4 min so far. Pull request 1 is held at CI pipeline for the other parts: 1 of 2 is being worked on at Tests.')
    // The second's part stands in line inside: the shape inside that holds it up is named, not the doorway again.
    const held = partsWait(outer, 'ci', 'held')
    expect(held).toMatchObject({ end: 'ci', inner: 'ci/tests' })
    expect(sayWait(held, ctx, outer)).toEqual({
      title: 'Inside: CI pipeline waits for the other parts, 4 min so far',
      lines: ['Pull request 2 is held at CI pipeline for the other parts: 1 of 2 is still at Tests.'],
    })
    expect(sayWorkWaits(held.cases[0], outer, ctx)).toBe('Held at CI pipeline for the other parts. 1 of 2 is still at Tests.')
    expect(sayWorkWaits(worked.cases[0], outer, ctx)).toBe('Held at CI pipeline for the other parts. 1 of 2 is being worked on at Tests.')
    // At 700 s nothing holds work up: the doorway has no stop, and its one card is the wait's.
    const later = waitingAt(run, graph, ctx.reader, 700, { scope: '' })
    expect(later.stops).toEqual([])
    expect(later.waits.map((one) => sayWait(one, ctx, later))).toEqual([
      { title: 'Inside: CI pipeline waits for the other parts, 11 min so far', lines: ['Pull request 2 is held at CI pipeline for the other parts: 1 of 2 is being worked on at Tests.'] },
    ])
    expect(waitingText(later, ctx, { for: 'person' })).toBe(
      'Waiting at Mon 09:11:\n  - Inside: CI pipeline waits for the other parts, 11 min so far. Pull request 2 is held at CI pipeline for the other parts: 1 of 2 is being worked on at Tests.',
    )
  })

  it('with no stage, and with the inner diagram on the stage, the join answers for itself and its card is what it was', () => {
    for (const opts of [{}, { scope: 'ci' }]) {
      const inside = waitingAt(run, graph, ctx.reader, 300, opts)
      for (const one of inside.waits) {
        expect(one.inner, `${one.at}, ${one.cause}`).toBeUndefined()
        expect(sayWait(one, ctx, inside).title).not.toMatch(/^Inside/)
      }
      expect(sayWait(partsWait(inside, 'ci/join', 'time'), ctx, inside)).toEqual({
        title: '2 wait at Join for the other parts',
        lines: ['Pull request 1 is held at Join for the other parts: 1 of 2 is being worked on at Tests.', 'Pull request 2 waits too, for the other parts, for Tests.'],
      })
      const later = waitingAt(run, graph, ctx.reader, 700, opts)
      expect(later.waits.map((one) => sayWait(one, ctx, later))).toEqual([
        { title: 'Join waits for the other parts: 11 min so far', lines: ['Pull request 2 is held at Join for the other parts: 1 of 2 is being worked on at Tests.'] },
      ])
    }
  })

  it('on answers written out: an ask answered inside, an ask that stands in line inside, a wait that is over; and each as before with no shape inside said', () => {
    const [first] = ctx.reader.cases().map((one) => one.case)
    const moment = (time: Seconds, waits: Wait[], stops: Stop[] = []): Waiting => ({ time, waits, stops })
    // An ask that is being answered inside the same closed shape: who answers is the shape inside.
    const answered = wait('ci', { cause: 'answer', line: false, cases: [first], since: 60, end: null, ends: 'at', until: 600, then: 'ci' })
    expect(sayWait({ ...answered, inner: 'ci/tests' }, ctx, moment(300, [{ ...answered, inner: 'ci/tests' }]))).toEqual({
      title: 'Inside: CI pipeline waits for an answer, 4 min so far',
      lines: ['Its ask is being answered at Tests: nothing is in the way but time.'],
    })
    expect(sayWait(answered, ctx, moment(300, [answered]))).toEqual({ title: 'CI pipeline waits for an answer: 4 min so far', lines: ['Its ask is being answered: nothing is in the way but time.'] })
    // An ask that stands in line inside: the shape inside is named, with its own places (the doorway has none).
    const asked = wait('ci', { cause: 'answer', line: false, cases: [first], since: 60, end: 'ci', ends: 'at', until: 600, then: 'ci' })
    const full = stop('ci', { cause: 'full', cases: 1, standing: 1, from: ['ci'], ends: 'at', until: 600, inner: 'ci/tests' })
    expect(sayWait({ ...asked, inner: 'ci/tests' }, ctx, moment(300, [{ ...asked, inner: 'ci/tests' }], [full])).lines[0]).toBe('Its ask stands in line at Tests, where the one place is taken.')
    expect(sayWait(asked, ctx, moment(300, [asked], [full])).lines[0]).toBe('Its ask stands in line at CI pipeline, where every place is taken.')
    // A wait that is over at the moment in hand (a sign the lead left behind): what held the work, with no tense.
    const over = wait('ci', { cause: 'parts', line: false, cases: [first], since: 60, end: null, ends: 'at', until: 600, then: 'ci' })
    expect(sayWait({ ...over, inner: 'ci/tests' }, ctx, moment(900, [{ ...over, inner: 'ci/tests' }])).title).toBe('Inside: held at CI pipeline for the other parts, 9 min')
    expect(sayWait(over, ctx, moment(900, [over])).title).toBe('Held at CI pipeline for the other parts: 9 min')
    // Several pieces of work: the title counts them, and has no colon of its own.
    const two = wait('ci', { cause: 'parts', line: false, cases: ctx.reader.cases().map((one) => one.case), since: 60, end: null, ends: 'at', until: 600, then: 'ci', of: 2, missing: 1, standing: 2, inner: 'ci/tests' })
    expect(sayWait(two, ctx, moment(300, [two]))).toMatchObject({ title: 'Inside: 2 wait at CI pipeline for the other parts', lines: ['2 pull requests are held at CI pipeline for the other parts: 1 of 2 is being worked on at Tests.', 'The first for 4 min: Pull request 1 and Pull request 2.'] })
  })

  it('a doorway whose own name has a colon keeps it: only how long follows a comma', () => {
    const drawing = factory(
      [
        { id: 'src', label: 'Desk', role: 'source', by: 'system' },
        // A record of a quarter of an hour, so that a wait written out to end at 600 s is over within it.
        { id: 'door', label: 'Stage: build', by: 'code', takes: 900 },
      ],
      [{ id: 'a', from: 'src', to: 'door' }],
    )
    const made = simulate(drawing, scenario({ starts: [{ at: { node: 'src' }, when: 0 }] }), { part: 'load' })
    const own: SayContext = { run: made, graph: drawing, reader: readRun(made, drawing) }
    const [first] = own.reader.cases().map((one) => one.case)
    const asked = wait('door', { cause: 'answer', line: false, cases: [first], since: 0, end: null, ends: 'at', until: 600, then: 'door', inner: 'src' })
    expect(sayWait(asked, own, { time: 300, waits: [asked], stops: [] }).title).toBe('Inside: Stage: build waits for an answer, 5 min so far')
    expect(sayWait(asked, own).title).toBe('Inside: Stage: build waits for an answer')
    expect(sayWait(asked, own, { time: 900, waits: [asked], stops: [] }).title).toBe('Inside: held at Stage: build for an answer, 10 min')
    const many = { ...asked, cases: [first, first + 1], standing: 2 }
    expect(sayWait(many, own, { time: 300, waits: [many], stops: [] }).title).toBe('Inside: 2 wait at Stage: build for an answer')
  })

  it('on what ships: the lead of "A chat message becomes a release" waits inside the closed CI pipeline for a part that is being worked on there', () => {
    const doc = loadSample('ai-software-factory')
    if (!doc) throw new Error('no example ai-software-factory')
    const drawing = readFactory(doc)
    const told = scenariosOf(doc).find((one) => one.name === 'A chat message becomes a release')
    if (!told) throw new Error('no scenario "A chat message becomes a release"')
    const lead = simulate(drawing, told, { part: 'lead' })
    const own: SayContext = { run: lead, graph: drawing, reader: readRun(lead, drawing) }
    const waiting = waitingAt(lead, drawing, own.reader, 620, { scope: '' })
    const inside = waiting.waits.filter((one) => one.inner !== undefined)
    expect(inside).toHaveLength(1)
    expect(sayWait(inside[0], own, waiting)).toEqual({
      title: 'Inside: CI pipeline waits for the other parts, 6 min',
      lines: ['Dark mode for the dashboard is held at CI pipeline for the other parts: 1 of 3 is being worked on at Unit tests.'],
    })
  })
})

describe('what the third check found: a doorway says the shape inside, each thing once (the last round)', () => {
  /** A closed shape with a fan-out, Lint (10 s), one more shape and a join inside. */
  const joinInside = (label: string, other: { label: string; by: 'code' | 'person'; takes: number; hours?: 'closed' }) =>
    factory(
      [
        { id: 'src', label: 'Pull requests', role: 'source', by: 'system', makes: 'pull-request' },
        { id: 'rc', label, by: 'code', workers: 0, inside: 'in' },
        { id: 'out', label: 'Merged', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'rc' },
        { id: 'b', from: 'rc', to: 'out' },
      ],
      {
        in: {
          shapes: [
            { id: 'fan', label: 'Fan out', by: 'code', sends: 'all' },
            { id: 'lint', label: 'Lint', by: 'code', takes: 10 },
            { id: 'other', workers: 1, ...other },
            { id: 'join', label: 'Join', by: 'code', joins: true },
          ],
          connectors: [
            { id: 'f1', from: 'fan', to: 'lint' },
            { id: 'f2', from: 'fan', to: 'other' },
            { id: 'j1', from: 'lint', to: 'join' },
            { id: 'j2', from: 'other', to: 'join' },
          ],
        },
      },
    )
  /** The record of so many pieces of work that start at once. */
  const recordOfLoad = (graph: ReturnType<typeof factory>, count: number): SayContext => {
    const run = simulate(graph, scenario({ starts: [{ at: { node: 'src' }, when: 0, count }] }), { part: 'load' })
    return { run, graph, reader: readRun(run, graph) }
  }
  /** As the stage titles the card of a doorway that holds work up (`waitCard` of stage.ts). */
  const staged = (card: { title: string; lines: readonly string[] }) => ({ title: `Inside: ${card.title}`, lines: card.lines })

  it('a run that stalls inside a closed shape: the status bar says the count and the shape once, and it is the shape inside that never opened', () => {
    const ctx = recordOfLoad(joinInside('Release checks', { label: 'Audit', by: 'person', takes: 100, hours: 'closed' }), 3)
    expect(ctx.run.stopped).toBe('stalled')
    const end = waitingAt(ctx.run, ctx.graph, ctx.reader, ctx.run.ended, { scope: '', least: 0 })
    expect(end.stops).toHaveLength(1)
    const [door] = end.stops
    expect(door).toMatchObject({ at: 'rc', cause: 'closed', inner: 'rc/audit'.replace('audit', 'other'), ends: 'never' })
    const card = sayStop(door, end, ctx)
    expect(card).toEqual({
      title: 'Release checks holds up 3',
      lines: ['3 pieces of work are held at Audit, which never opened again.', '3 pull requests wait in line, the first for 10 s: Pull request 1, Pull request 2 and Pull request 3.'],
    })
    expect(sayInOne(staged(card))).toBe('Inside: Release checks holds up 3, held at Audit, which never opened again.')
    // The text of a moment and the legend's plate have no "Inside:": the doorway first, then the shape inside.
    expect(sayInOne(card)).toBe('Release checks holds up 3: held at Audit, which never opened again.')
    expect(sayLegend(door, end, ctx, false)).toBe('Release checks holds up 3: held at Audit, which never opened again.')
    // The doorway's waits: held for parts at the doorway, and in line at the shape inside.
    const parts = end.waits.filter((one) => one.cause === 'parts')
    expect(parts).toHaveLength(1)
    expect(sayWait(parts[0], ctx, end)).toMatchObject({ title: 'Inside: 3 wait at Release checks for the other parts', lines: ['3 pieces of work are held at Release checks for parts that never came.', 'The first: Pull request 1, Pull request 2 and Pull request 3.'] })
    expect(sayInOne(sayWait(parts[0], ctx, end))).toBe('Inside: 3 wait at Release checks for the other parts, held for parts that never came.')
    const line = end.waits.filter((one) => one.line)
    expect(line).toHaveLength(1)
    expect(sayInOne(sayWait(line[0], ctx, end))).toBe('Inside: 3 wait in line at Release checks, held at Audit, which never opened again.')
    // With no stage every shape answers for itself, and each sentence is what it was.
    const bare = waitingAt(ctx.run, ctx.graph, ctx.reader, ctx.run.ended, { least: 0 })
    expect(bare.stops.map((one) => sayInOne(sayStop(one, bare, ctx)))).toEqual(['Audit holds up 3: it never opened again.'])
    expect(bare.stops.map((one) => sayLegend(one, bare, ctx, false))).toEqual(['3 pieces of work are held at Audit, which never opened again.'])
    expect(bare.waits.filter((one) => one.cause === 'parts').map((one) => sayInOne(sayWait(one, ctx, bare)))).toEqual(['3 wait at Join for the other parts: held for parts that never came.'])
  })

  it('a doorway whose own name begins with "Inside" is begun "Inside:" like any other', () => {
    for (const label of ['Inside sales', 'Insider desk', 'Sales']) {
      const ctx = recordOfLoad(joinInside(label, { label: 'Legal', by: 'code', takes: 500 }), 1)
      const outer = waitingAt(ctx.run, ctx.graph, ctx.reader, 300, { scope: '', least: 1 })
      expect(outer.waits).toHaveLength(1)
      expect(outer.waits[0].inner).toBe('rc/other')
      expect(sayWait(outer.waits[0], ctx, outer)).toEqual({
        title: `Inside: ${label} waits for the other parts, 4.8 min so far`,
        lines: [`Pull request 1 is held at ${label} for the other parts: 1 of 2 is being worked on at Legal.`],
      })
      // Once it is over, too.
      expect(sayWait(outer.waits[0], ctx, { ...outer, time: (outer.waits[0].until ?? 300) + 50 }).title).toBe(`Inside: held at ${label} for the other parts, 8.2 min`)
    }
  })

  it('a doorway that holds work up counts the places of the shape inside and names it, on its card, on the line’s and in the legend', () => {
    const ctx = recordOfLoad(joinInside('Release checks', { label: 'Slow tests', by: 'code', takes: 500 }), 3)
    const at700 = waitingAt(ctx.run, ctx.graph, ctx.reader, 700, { scope: '', least: 1 })
    expect(at700.stops).toHaveLength(1)
    const [door] = at700.stops
    expect(door).toMatchObject({ at: 'rc', cause: 'full', inner: 'rc/other' })
    expect(sayStop(door, at700, ctx)).toEqual({
      title: 'Release checks holds up 1',
      lines: ['The one place at Slow tests is taken: Pull request 2 has it. The next comes free in about 5 min.', '1 pull request waits in line for 12 min.', 'It waits too: 1 pull request is held here for the other parts.'],
    })
    expect(sayInOne(staged(sayStop(door, at700, ctx)))).toBe('Inside: Release checks holds up 1. The one place at Slow tests is taken: Pull request 2 has it. The next comes free in about 5 min.')
    expect(sayLegend(door, at700, ctx, false)).toBe('Release checks holds up 1: the one place at Slow tests is taken.')
    expect(sayLegend(door, at700, ctx, true)).toBe('Release checks sets the pace: 1 waits, the one place at Slow tests is taken.')
    // The line inside, on its own card and on the card of a piece of work in it.
    const at100 = waitingAt(ctx.run, ctx.graph, ctx.reader, 100, { scope: '', least: 1 })
    const line = at100.waits.filter((one) => one.line)
    expect(line).toHaveLength(1)
    expect(sayWait(line[0], ctx, at100)).toEqual({
      title: 'Inside: 2 wait in line at Release checks',
      lines: ['The one place at Slow tests is taken. The next comes free in about 6.7 min.', 'The first for 1.7 min: Pull request 2 and Pull request 3.'],
    })
    expect(sayWorkCause(line[0].cases[0], { ...at100, waits: line }, ctx)).toBe('The one place at Slow tests is taken. The next comes free in about 6.7 min.')
    // Two that wait for the other parts: the title's own why is said once in the status bar.
    const parts = at100.waits.filter((one) => one.cause === 'parts' && one.end !== null)
    expect(parts).toHaveLength(1)
    expect(sayInOne(sayWait(parts[0], ctx, at100))).toBe('Inside: 2 wait at Release checks for the other parts, 1 of 2 is still at Slow tests.')
    // With the inner diagram on the stage the shape answers for itself: "its" one place, as before.
    const inner = waitingAt(ctx.run, ctx.graph, ctx.reader, 700, { scope: 'rc', least: 1 })
    expect(inner.stops.map((one) => sayStop(one, inner, ctx).lines[0])).toEqual(['Its one place is taken: Pull request 2 has it. The next comes free in about 5 min.'])
    expect(inner.stops.map((one) => sayLegend(one, inner, ctx, false))).toEqual(['Slow tests holds up 1: its one place is taken.'])
  })

  it('a machine lent inside a closed shape: the lender inside is named on the doorway’s card and on the work’s, and held work is not said to stand in line', () => {
    const graph = factory(
      [
        { id: 'src', label: 'Tasks', role: 'source', by: 'system', makes: 'task' },
        { id: 'swarm', label: 'Swarm', by: 'agent', workers: 0, inside: 'cell' },
        { id: 'out', label: 'Done', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'swarm' },
        { id: 'b', from: 'swarm', to: 'out' },
      ],
      {
        cell: {
          shapes: [
            { id: 'step', label: 'Step', by: 'agent', workers: 0, takes: 200 },
            { id: 'pool', label: 'Cloud computers', by: 'system', workers: 1, takes: 20 },
          ],
          connectors: [{ id: 'u', from: 'step', to: 'pool', role: 'uses' }],
        },
      },
    )
    const ctx = recordOfLoad(graph, 3)
    const outer = waitingAt(ctx.run, ctx.graph, ctx.reader, 150, { scope: '', least: 1 })
    expect(outer.stops).toHaveLength(1)
    const [door] = outer.stops
    expect(door).toMatchObject({ at: 'swarm', cause: 'machine', inner: 'swarm/pool' })
    expect(sayStop(door, outer, ctx)).toEqual({
      title: 'Swarm holds up 2',
      lines: ['The one machine at Cloud computers is out; Step has it. The next comes free in about 1.2 min.', '2 tasks at Swarm wait for one, the first for 2.5 min.'],
    })
    expect(sayLegend(door, outer, ctx, false)).toBe('Swarm holds up 2: the one machine at Cloud computers is out.')
    const [held] = outer.waits
    expect(held).toMatchObject({ at: 'swarm', cause: 'machine', line: false, end: 'swarm', inner: 'swarm/pool' })
    expect(sayWait(held, ctx, outer).lines[0]).toBe('For a Cloud computer: the one machine is out. The next comes free in about 1.2 min.')
    for (const id of held.cases) expect(sayWorkWaits(id, outer, ctx)).toBe('Held at Swarm for a machine. The one machine at Cloud computers is out. The next comes free in about 1.2 min.')
    // With the inner diagram on the stage the lender answers for itself, as T6.3 has it.
    const inner = waitingAt(ctx.run, ctx.graph, ctx.reader, 150, { scope: 'swarm', least: 1 })
    expect(inner.stops.map((one) => sayStop(one, inner, ctx))).toEqual([
      { title: 'Cloud computers holds up 2', lines: ['Its one machine is out; Step has it. The next comes free in about 1.2 min.', '2 tasks at Step wait for one, the first for 2.5 min.'] },
    ])
    for (const id of held.cases) expect(sayWorkWaits(id, inner, ctx)).toBe('Held at Step for a machine. The one machine at Cloud computers is out. The next comes free in about 1.2 min.')
  })

  it('a wait of under a second says no length: a hold that begins as the run stalls is not titled "… 0 s so far"', () => {
    const graph = factory(
      [
        { id: 'src', label: 'Pull requests', role: 'source', by: 'system', makes: 'pull-request' },
        { id: 'fan', label: 'Fan out', by: 'code', sends: 'all' },
        { id: 'lint', label: 'Lint', by: 'code', takes: 10 },
        { id: 'audit', label: 'Audit', by: 'person', workers: 1, takes: 100, hours: 'closed' },
        { id: 'join', label: 'Join of two', by: 'code', joins: true },
        { id: 'out', label: 'Merged', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'fan' },
        { id: 'f1', from: 'fan', to: 'lint' },
        { id: 'f2', from: 'fan', to: 'audit' },
        { id: 'j1', from: 'lint', to: 'join' },
        { id: 'j2', from: 'audit', to: 'join' },
        { id: 'b', from: 'join', to: 'out' },
      ],
    )
    const ctx = recordOfLoad(graph, 1)
    const end = waitingAt(ctx.run, ctx.graph, ctx.reader, ctx.run.ended, { least: 0 })
    const parts = end.waits.filter((one) => one.cause === 'parts')
    expect(parts).toHaveLength(1)
    expect(parts[0].since).toBe(ctx.run.ended)
    expect(sayWait(parts[0], ctx, end)).toEqual({ title: 'Join of two waits for the other parts', lines: ['1 piece of work is held at Join of two for parts that never came.'] })
    // From a second on the length is said, in a load and of the lead alone; and "the first" of several likewise.
    const [first] = ctx.reader.cases().map((one) => one.case)
    const held = wait('join', { cause: 'parts', line: false, cases: [first], since: 9.4, end: null, ends: 'open' })
    expect(sayWait(held, ctx, { time: 10, waits: [held], stops: [] }).title).toBe('Join of two waits for the other parts')
    expect(sayWait({ ...held, since: 9 }, ctx, { time: 10, waits: [{ ...held, since: 9 }], stops: [] }).title).toBe('Join of two waits for the other parts: 1 s so far')
    const lead: SayContext = { ...ctx, run: { ...ctx.run, part: 'lead' } }
    expect(sayWait({ ...held, ends: 'at', until: 9.9 }, lead, { time: 9.5, waits: [{ ...held, ends: 'at', until: 9.9 }], stops: [] }).title).toBe('Join of two waits for the other parts')
    const two = wait('audit', { cases: [first, first + 1], standing: 2, since: 9.6 })
    expect(sayWait(two, ctx, { time: 10, waits: [two], stops: [] }).lines[1]).toMatch(/^The first: /)
  })

  it('reads the front of all that stand there from the reader’s own `Wait.first`, and asks the reader nothing more', () => {
    const ctx = busyWeek()
    const all = ctx.reader.cases().map((one) => one.case)
    const named = (id: number): string => ctx.reader.cases().find((one) => one.case === id)?.name ?? '?'
    // A wait written out, which the record does not have: nine stand in line, five are told, and the reader hands the front of all nine on.
    const front = all.slice(2, 5)
    const told = all.slice(10, 15)
    const line = wait('reviewers', { cause: 'closed', cases: told, standing: 9, since: SAT_0845 - 2 * HOUR, ends: 'at', until: NEXT_MON_0900, then: 'reviewers', first: { since: SAT_0845 - 5 * HOUR, cases: front } })
    const closed = stop('reviewers', { cause: 'closed', cases: 5, standing: 9, ends: 'at', until: NEXT_MON_0900 })
    const moment: Waiting = { time: SAT_0845, waits: [line], stops: [closed] }
    const names = `${named(front[0])}, ${named(front[1])}, ${named(front[2])} and 6 more`
    expect(sayWait(line, ctx, moment).lines[1]).toBe(`The first for 5 h: ${names}.`)
    expect(sayStop(closed, moment, ctx).lines[1]).toMatch(new RegExp(`^9 .+ wait in line, the first for 5 h: ${names}\\.$`))
    // With no moment the names are still the first of all; how long is not said.
    expect(sayWait(line, ctx).lines[1]).toBe(`The first: ${names}.`)
    // Where nothing stands under the bar the reader hands no front on: the wait's own.
    const whole = { ...line, standing: 5, first: undefined }
    expect(sayWait(whole, ctx, { ...moment, waits: [whole] }).lines[1]).toBe(`The first for 2 h: ${named(told[0])}, ${named(told[1])}, ${named(told[2])} and 2 more.`)
  })
})
