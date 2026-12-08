import { describe, expect, it } from 'vitest'
import { scenariosOf } from '../../../model/factory'
import type { ArchDocument, Scenario, WhatIf } from '../../../model/types'
import { reviewBottleneck } from '../../../samples/factory/reviewBottleneck'
import { ticketToPullRequest } from '../../../samples/factory/ticketToPullRequest'
import { readFactory, readRun, simulate } from '../../engine'
import { DAY, factoryDoc, HOUR, scenario } from '../../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../engine/testkit'
import { findingsOf } from '../../findings'
import { verdict } from '../../simulate'
import type { Constraint, ConstraintKind } from '../../waits'
import { PLAYS } from '../plays'
import { proofAsks } from '../proof'
import type { Offer, PlayContext, Tried } from '../types'
import { FIND } from './find'
import { ALREADY_DRAWN, ALREADY_IN_SCENARIO, ALREADY_IN_WHAT_IF } from './reads'

/**
 * "1 Find it" (ai-factory-toc.md, T5.3, plays 1 and 2): for each thing to try a record of the product's engine
 * on which it fits, with what it makes and what to watch, and one on which it does not, with the reason it says.
 * The bottleneck is handed in as the rule of T4.1 names it for that record (`Constraint`, written out by hand:
 * the plays read it, they do not find it).
 */

/* ------------------------------------------------------------------------- the kit */

interface Drawing {
  shapes: readonly ShapeSpec[]
  connectors: readonly ConnectorSpec[]
}

/** What a play is asked with: the record the engine makes of the document and the scenario, and the bottleneck as handed in. */
function askedOf(doc: ArchDocument, sc: Scenario, at: string | null, kind: ConstraintKind | null, more: Partial<Constraint> = {}, extra: Partial<PlayContext> = {}): PlayContext {
  const graph = readFactory(doc)
  const whatIf = extra.whatIf ?? null
  const run = simulate(graph, sc, whatIf ? { whatIf: whatIf.id } : {})
  const reader = readRun(run, graph)
  const constraint: Constraint = {
    none: at === null ? 'unknown' : null,
    at,
    seenAt: null,
    kind,
    rule: false,
    limits: at === null ? 'leadTime' : 'done',
    share: 0,
    closedShare: 0,
    also: null,
    second: null,
    room: [],
    moment: run.ended,
    usual: false,
    ...more,
  }
  return { run, graph, reader, doc, scenario: sc, verdict: verdict(run, graph, reader), constraint, findings: findingsOf(run, graph, reader), tried: [], kept: [], adopted: null, ...extra, whatIf }
}

const asked = (drawing: Drawing, sc: Scenario, at: string | null, kind: ConstraintKind | null, more: Partial<Constraint> = {}, extra: Partial<PlayContext> = {}): PlayContext =>
  askedOf(factoryDoc(drawing.shapes, drawing.connectors), sc, at, kind, more, extra)

const answer = (id: string, ctx: PlayContext): Offer | { not: string } => {
  const play = FIND.find((one) => one.id === id)
  if (!play) throw new Error(`no play ${id}`)
  return play.offer(ctx)
}

/** The offer of a play that fits; the test fails with the reason when it does not. */
function offered(id: string, ctx: PlayContext): Offer {
  const got = answer(id, ctx)
  if ('not' in got) throw new Error(`${id} does not fit: ${got.not}`)
  return got
}

/** The reason of a play that does not fit. */
function reason(id: string, ctx: PlayContext): string {
  const got = answer(id, ctx)
  if (!('not' in got)) throw new Error(`${id} fits: ${got.why}`)
  return got.not
}

const stream = (lasts: number, more: Partial<Scenario> = {}): Scenario => scenario({ load: 'stream', clock: { lasts }, ...more })

/* -------------------------------------------------------------------- the drawings */

/** Six agents round the clock, two reviewers in office hours: the line stands in front of the reviewers through every night. */
const OFFICE: Drawing = {
  shapes: [
    { id: 'tickets', label: 'New ticket', role: 'source', by: 'system', makes: 'task', every: 600 },
    { id: 'agents', label: 'Coding agents', by: 'agent', workers: 6, takes: 3000 },
    { id: 'reviewers', label: 'Reviewers', by: 'person', workers: 2, takes: 1800, hours: 'office' },
    { id: 'main', label: 'Main branch' },
  ],
  connectors: [
    { id: 'to-agents', from: 'tickets', to: 'agents' },
    { id: 'to-review', from: 'agents', to: 'reviewers' },
    { id: 'to-main', from: 'reviewers', to: 'main' },
  ],
}

/** One reviewer who works at all hours; tickets every `every` seconds: every five minutes a line grows, every half hour the reviewer keeps up. */
const oneReviewer = (every: number): Drawing => ({
  shapes: [
    { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every },
    { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 1500 },
  ],
  connectors: [{ id: 'to-review', from: 'tickets', to: 'reviewer' }],
})

/** A hundred machines that one agent's shape uses: a tenth more is ten more. */
const MACHINES: Drawing = {
  shapes: [
    { id: 'tasks', label: 'Tasks', role: 'source', by: 'system', makes: 'task', every: 30 },
    { id: 'swarm', label: 'Swarm', by: 'agent', takes: 3600 },
    { id: 'computers', label: 'Cloud computers', workers: 100 },
  ],
  connectors: [
    { id: 'to-swarm', from: 'tasks', to: 'swarm' },
    { id: 'uses', from: 'swarm', to: 'computers', role: 'uses' },
  ],
}

/** A timer of half an hour before a clerk with no limit: nothing here has a number a trial could raise. */
const NO_LIMITS: Drawing = {
  shapes: [
    { id: 'clients', label: 'Clients', role: 'source', by: 'system', makes: 'task', every: 3600 },
    { id: 'docs', label: 'Wait for documents', role: 'wait', takes: 1800 },
    { id: 'clerk', label: 'Clerk', takes: 60 },
  ],
  connectors: [
    { id: 'to-docs', from: 'clients', to: 'docs' },
    { id: 'to-clerk', from: 'docs', to: 'clerk' },
  ],
}

const WATCH_PROOF = 'More at the bottleneck gets more done; more anywhere else does not. Where both gain, each holds back its own way through.'

/* ---------------------------------------------------------------------- the list */

describe('the things to try under "1 Find it"', () => {
  it('are plays 1 and 2 of T5.3, in its order, each with a name of six words at most but the one the owner worded', () => {
    expect(FIND.map((play) => [play.id, play.name])).toEqual([
      ['prove', 'Prove it'],
      ['push', 'Send more work until it no longer keeps up'],
    ])
    // T5.2 asks for six words at most; the wording that was chosen for this one title is nine.
    for (const play of FIND) expect(play.name.split(' ').length, play.id).toBeLessThanOrEqual(play.id === 'push' ? 9 : 6)
    expect(Object.isFrozen(FIND)).toBe(true)
  })

  it('each stands under the first of the five, has an id of its own, and is in the playbook', () => {
    for (const play of FIND) {
      expect(play.of, play.id).toBe(1)
      expect(PLAYS, play.id).toContain(play)
    }
    expect(new Set(FIND.map((play) => play.id)).size).toBe(FIND.length)
  })
})

/* ----------------------------------------------------------------------- 1 prove */

describe('1 Prove it (prove)', () => {
  const week = stream(5 * DAY)
  const atReviewers = (extra: Partial<PlayContext> = {}): PlayContext => asked(OFFICE, week, 'reviewers', 'hours', { second: 'agents' }, extra)

  it('fits where a bottleneck is named and not tried: its own lever, one more at once there, one more at the second line', () => {
    const ctx = atReviewers()
    expect(ctx.verdict.kind).toBe('fallsBehind')
    const offer = offered('prove', ctx)
    expect(offer).toEqual({
      why: 'The only test is a trial: works all hours at Reviewers, one more at once there, and one more at once at Coding agents.',
      watch: WATCH_PROOF,
      usual: false,
      at: { node: 'reviewers' },
      makes: 'whatIf',
      button: 'Prove it',
    })
    // It carries no change of its own: its trials are the first three the proof lists.
    expect(offer.changes).toBeUndefined()
    expect(proofAsks(ctx.constraint, ctx.graph, ctx.scenario, null, ctx.run.stations).slice(0, 3).map((ask) => [ask.play, ask.at])).toEqual([
      ['allHours', 'reviewers'],
      [null, 'reviewers'],
      [null, 'agents'],
    ])
  })

  it('names one trial where one more at once is the lever and nothing else has a limit; and ten more of a hundred machines', () => {
    expect(offered('prove', asked(oneReviewer(300), stream(4 * HOUR), 'reviewer', 'tooFew')).why).toBe('The only test is a trial: one more at once at Reviewer.')
    expect(offered('prove', asked(MACHINES, stream(2 * HOUR), 'computers', 'tooFew', { seenAt: 'swarm' })).why).toBe('The only test is a trial: 10 more at once at Cloud computers.')
  })

  it('reads usual numbers where nobody set the bottleneck\'s at once, takes and hours', () => {
    // A reviewer as its concept has it: nothing of the three is written on the shape.
    const doc = factoryDoc(OFFICE.shapes, OFFICE.connectors)
    doc.nodes.reviewers.concept = 'reviewer'
    const stored = doc.nodes.reviewers.factory as Record<string, unknown>
    for (const field of ['workers', 'takes', 'hours']) delete stored[field]
    expect(offered('prove', askedOf(doc, week, 'reviewers', 'hours')).usual).toBe(true)
    // Somebody wrote how many review at once.
    stored.workers = 2
    expect(offered('prove', askedOf(doc, week, 'reviewers', 'hours')).usual).toBe(false)
  })

  it('fits while one of its trials is still to be made, and no longer once each has its row', () => {
    const ctx = atReviewers()
    const asks = proofAsks(ctx.constraint, ctx.graph, ctx.scenario, null, ctx.run.stations).slice(0, 3)
    const row = (ask: (typeof asks)[number], more: Partial<Tried> = {}): Tried => ({
      whatIf: ask.play === null ? null : 'w',
      name: ask.name,
      play: ask.play,
      by: null,
      totals: ctx.run.totals,
      constraint: null,
      before: null,
      trial: ask.play === null,
      ...more,
    })
    // "Open when work is waiting" was tried by itself: the two trials at one more at once are still to be made.
    expect(offered('prove', atReviewers({ tried: [row(asks[0])] })).button).toBe('Prove it')
    expect(reason('prove', atReviewers({ tried: asks.map((ask) => row(ask)) }))).toBe('Already tried: the trials stand under Tried.')
    // The rows of an earlier round were tried on another ground.
    expect(offered('prove', atReviewers({ tried: asks.map((ask) => row(ask, { before: 'as drawn' })) })).button).toBe('Prove it')
  })

  it('counts a what-if that holds exactly the changes of its lever and carries no mark of it as that trial', () => {
    const ctx = atReviewers()
    const asks = proofAsks(ctx.constraint, ctx.graph, ctx.scenario, null, ctx.run.stations).slice(0, 3)
    expect(asks[0].play).toBe('allHours')
    // Simulate's own "Try: works all hours" makes such a what-if: the same change, no `play`.
    const bare: WhatIf = { id: 'bare', name: 'Reviewers: works all hours', changes: asks[0].changes.map(({ target, set }) => ({ target, set })) }
    const sc: Scenario = { ...week, whatIfs: [bare] }
    const row = (ask: (typeof asks)[number]): Tried => ({ whatIf: null, name: ask.name, play: null, by: null, totals: ctx.run.totals, constraint: null, before: null, trial: true })
    const lever: Tried = { whatIf: bare.id, name: bare.name, play: null, by: null, totals: ctx.run.totals, constraint: null, before: null, trial: false }
    expect(reason('prove', atReviewers({ scenario: sc, tried: [lever, row(asks[1]), row(asks[2])] }))).toBe('Already tried: the trials stand under Tried.')
    // One that changes something else beside is no trial of the lever.
    const other: WhatIf = { ...bare, changes: [...bare.changes, { target: { node: 'agents' }, set: { workers: 7 } }] }
    expect(offered('prove', atReviewers({ scenario: { ...week, whatIfs: [other] }, tried: [lever, row(asks[1]), row(asks[2])] })).button).toBe('Prove it')
  })

  it('counts a trial by its own name, and a what-if as the lever only where it sets the lever\'s number', () => {
    const ctx = atReviewers()
    const asks = proofAsks(ctx.constraint, ctx.graph, ctx.scenario, null, ctx.run.stations).slice(0, 3)
    const lever: Tried = { whatIf: 'w', name: asks[0].name, play: asks[0].play, by: null, totals: ctx.run.totals, constraint: null, before: null, trial: false }
    const trial = (name: string): Tried => ({ whatIf: null, name, play: null, by: null, totals: ctx.run.totals, constraint: null, before: null, trial: true })
    // Two trials stand under "Trials", of other shapes than the ones asked for: the two asked for are still to be made.
    expect(offered('prove', atReviewers({ tried: [lever, trial('Trial: CI pipeline 5 at once'), trial('Trial: Merge queue 2 at once')] })).button).toBe('Prove it')
    expect(reason('prove', atReviewers({ tried: [lever, trial(asks[1].name), trial(asks[2].name)] }))).toBe('Already tried: the trials stand under Tried.')
    // One reviewer, too few at once: the lever is one more at once. "Six reviewers" sets the same number otherwise and is no trial of it.
    const one = asked(oneReviewer(300), stream(4 * HOUR), 'reviewer', 'tooFew')
    const ask = proofAsks(one.constraint, one.graph, one.scenario, null, one.run.stations)[0]
    expect([ask.play, ask.changes]).toEqual(['oneMore', [{ target: { node: 'reviewer' }, set: { workers: 2 } }]])
    const six: WhatIf = { id: 'six', name: 'Six reviewers', changes: [{ target: { node: 'reviewer' }, set: { workers: 6 } }] }
    const two: WhatIf = { id: 'two', name: 'Reviewer: 2 at once', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }
    const rowOf = (whatIf: WhatIf): Tried => ({ whatIf: whatIf.id, name: whatIf.name, play: null, by: null, totals: one.run.totals, constraint: null, before: null, trial: false })
    const sc = stream(4 * HOUR, { whatIfs: [six, two] })
    expect(offered('prove', asked(oneReviewer(300), sc, 'reviewer', 'tooFew', {}, { tried: [rowOf(six)] })).button).toBe('Prove it')
    expect(reason('prove', asked(oneReviewer(300), sc, 'reviewer', 'tooFew', {}, { tried: [rowOf(two)] }))).toBe('Already tried: the trials stand under Tried.')
  })

  it('does not fit where none is named, nor where no number can be raised', () => {
    expect(reason('prove', asked(OFFICE, week, null, null))).toBe('No bottleneck is named for this run.')
    expect(reason('prove', asked(oneReviewer(1800), stream(DAY), null, null, { none: 'keepsUp' }))).toBe('No wait is a tenth of the lead time.')
    expect(reason('prove', asked(NO_LIMITS, stream(DAY), 'docs', 'onPurpose'))).toBe('No number here can be raised for a trial.')
  })

  it('on "Review becomes the bottleneck", the busy week, says the chapter\'s sentence', () => {
    const doc = reviewBottleneck()
    const sc = scenariosOf(doc).find((one) => one.name === 'One pull request in a busy week')
    if (!sc) throw new Error('the example has no busy week')
    const ctx = askedOf(doc, sc, 'n_reviewers', 'hours', { second: 'n_agents' })
    expect(offered('prove', ctx).why).toBe('The only test is a trial: works all hours at Reviewers, one more at once there, and one more at once at Coding agents.')
    expect(reason('push', ctx)).toBe('This factory does not finish what arrives as it is.')
  })
})

/* ------------------------------------------------------------------------ 2 push */

describe('2 the push (push)', () => {
  const day = stream(DAY)
  const keepsUp: Partial<Constraint> = { none: 'keepsUp', limits: 'leadTime' }

  it('fits where the run keeps up and a source sends: twice the work', () => {
    const ctx = asked(oneReviewer(1800), day, null, null, keepsUp)
    expect(ctx.verdict.kind).toBe('littleToSpare')
    expect(offered('push', ctx)).toEqual({
      why: 'This factory finishes what arrives. Twice the work shows which shape fills first.',
      watch: 'A what-if cannot change what a scenario lists: change how many under Load.',
      usual: false,
      at: { node: 'tickets' },
      makes: 'whatIf',
      button: 'Try: twice the work',
      changes: [{ target: { node: 'tickets' }, set: { every: 900 } }],
    })
  })

  it('doubles the number in force: a second push sends four times the work', () => {
    const twice: WhatIf = { id: 'twice', name: 'Twice the work', changes: [{ target: { node: 'tickets' }, set: { every: 3600 } }] }
    const ctx = asked(oneReviewer(7200), stream(DAY, { whatIfs: [twice] }), null, null, keepsUp, { whatIf: twice })
    expect(offered('push', ctx).changes).toEqual([{ target: { node: 'tickets' }, set: { every: 1800 } }])
  })

  it('tried with the engine as a what-if of its own: twice the work starts', () => {
    const ctx = asked(oneReviewer(1800), day, null, null, keepsUp)
    const whatIf: WhatIf = { id: 'tried', name: 'Tried', changes: offered('push', ctx).changes ?? [] }
    const tried = simulate(ctx.graph, { ...ctx.scenario, whatIfs: [whatIf] }, { whatIf: whatIf.id })
    expect(ctx.run.totals.started).toBeGreaterThan(10)
    expect(Math.abs(tried.totals.started - 2 * ctx.run.totals.started)).toBeLessThanOrEqual(1)
  })

  it('on "A ticket becomes a merged pull request" its change is the example\'s own "Twice the tickets"', () => {
    const doc = ticketToPullRequest()
    const sc = scenariosOf(doc).find((one) => one.name === 'A ticket becomes a merged pull request')
    if (!sc) throw new Error('the example has no such scenario')
    // As the rule of T4.1 names it there: it keeps up, and most of the waiting is for Reviewer.
    const offer = offered('push', askedOf(doc, sc, 'n_reviewer', 'hours', keepsUp))
    expect(offer.why).toBe('This factory finishes what arrives. Twice the work shows which shape fills first.')
    const own = (sc.whatIfs ?? []).find((whatIf) => whatIf.name === 'Twice the tickets')
    expect(own).toBeDefined()
    expect(offer.changes).toEqual(own?.changes.map(({ target, set }) => ({ target, set })))
  })

  it('does not say that the factory finishes what arrives of a run the rule does not know', () => {
    expect(offered('push', asked(oneReviewer(1800), day, null, null)).why).toBe('Twice the work shows which shape fills first.')
  })

  it('does not fit where a bottleneck limits what gets done', () => {
    expect(reason('push', asked(oneReviewer(300), stream(4 * HOUR), 'reviewer', 'tooFew'))).toBe('This factory does not finish what arrives as it is.')
  })

  it('does not fit where no source sends, and says so in the ready-made change\'s own words', () => {
    // A scenario that only lists its work.
    expect(reason('push', asked(oneReviewer(1800), scenario({ load: 'one' }), null, null, keepsUp))).toBe('This scenario lists its work. Change how many under Load.')
    // A source that sends only when asked.
    expect(reason('push', asked(oneReviewer(0), stream(DAY, { starts: [{ at: { node: 'tickets' }, when: 0, count: 3 }] }), null, null, keepsUp))).toBe('No source here sends work by itself.')
  })
})

/* ------------------------------------------------- with a what-if on the stage */

describe('plays 1 and 2 with a what-if on the stage (T5.2, T5.4)', () => {
  const keepsUp: Partial<Constraint> = { none: 'keepsUp', limits: 'leadTime' }

  it('2 Send more work: that its what-if already has this where its own what-if is on the stage and the factory no longer finishes what arrives', () => {
    // Twice the work of a ticket every half hour: a ticket every quarter of an hour, more than the one reviewer takes.
    const pushed: WhatIf = { id: 'pushed', name: 'Send more work until it no longer keeps up', play: 'push', changes: [{ target: { node: 'tickets' }, set: { every: 900 } }] }
    const ctx = asked(oneReviewer(1800), stream(DAY, { whatIfs: [pushed] }), 'reviewer', 'tooFew', {}, { whatIf: pushed })
    expect(ctx.verdict.kind).toBe('fallsBehind')
    expect(reason('push', ctx)).toBe(ALREADY_IN_WHAT_IF)
    // A what-if nobody marked as this thing's says the run's own reason.
    expect(reason('push', { ...ctx, whatIf: { ...pushed, play: undefined } })).toBe('This factory does not finish what arrives as it is.')
    // Where the pushed run still keeps up the thing is offered again, on top of the number in force.
    const light: WhatIf = { id: 'light', name: 'Send more work until it no longer keeps up', play: 'push', changes: [{ target: { node: 'tickets' }, set: { every: 3600 } }] }
    expect(offered('push', asked(oneReviewer(7200), stream(DAY, { whatIfs: [light] }), null, null, keepsUp, { whatIf: light })).changes).toEqual([{ target: { node: 'tickets' }, set: { every: 1800 } }])
  })

  it('2 Send more work is not offered where it would only put back what is drawn: tried alone, as this view tries, it would change nothing', () => {
    // The what-if on the stage sends half the work; twice that is the drawn number.
    const half: WhatIf = { id: 'half', name: 'Half the tickets', changes: [{ target: { node: 'tickets' }, set: { every: 3600 } }] }
    const ctx = asked(oneReviewer(1800), stream(DAY, { whatIfs: [half] }), null, null, keepsUp, { whatIf: half })
    expect(reason('push', ctx)).toBe(ALREADY_DRAWN)
    // And where the scenario's own change has that number.
    const own = asked(oneReviewer(7200), stream(DAY, { changes: [{ target: { node: 'tickets' }, set: { every: 1800 } }], whatIfs: [half] }), null, null, keepsUp, { whatIf: half })
    expect(reason('push', own)).toBe(ALREADY_IN_SCENARIO)
  })
})
