import { describe, expect, it } from 'vitest'
import { scenariosOf } from '../../../model/factory'
import type { ArchDocument, Scenario, ScenarioChange, WhatIf } from '../../../model/types'
import { agentPlatform } from '../../../samples/factory/agentPlatform'
import { alarmAtNight } from '../../../samples/factory/alarmAtNight'
import { emailsFiltered } from '../../../samples/factory/emailsFiltered'
import { reviewBottleneck } from '../../../samples/factory/reviewBottleneck'
import { readFactory, readRun, simulate } from '../../engine'
import { DAY, factoryDoc, HOUR, scenario } from '../../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../engine/testkit'
import { findingsOf } from '../../findings'
import { verdict } from '../../simulate'
import type { Constraint, ConstraintKind } from '../../waits'
import { constraintOf, groundOf, sayKind } from '../../waits'
import { PLAYS } from '../plays'
import type { Offer, PlayContext, Tried } from '../types'
import { holdsExactly, MOST } from './most'
import { ALREADY_DRAWN, ALREADY_IN_SCENARIO, ALREADY_IN_WHAT_IF } from './reads'

/**
 * "2 Get the most out of it" (ai-factory-toc.md, T5.3, plays 3 to 13): for each thing to try a record of the
 * product's engine on which it fits, with its change and what to watch, and one on which it does not, with the
 * reason it says. The bottleneck is handed in as the rule of T4.1 names it for that record (`Constraint`, written
 * out by hand: the plays read it, they do not find it).
 */

/* ------------------------------------------------------------------------- the kit */

interface Drawing {
  shapes: readonly ShapeSpec[]
  connectors: readonly ConnectorSpec[]
  /** The concept of a shape, by its id: what a ready-made change asks a shape for. */
  concepts?: Record<string, string>
  /** Numbers nobody set, by the shape's id: taken off the shape, so that it runs on its concept's. */
  unset?: Record<string, readonly string[]>
}

/** What a play is asked with: the record the engine makes of the drawing and the scenario, and the bottleneck as handed in. */
function asked(drawing: Drawing, sc: Scenario, at: string | null, kind: ConstraintKind | null, more: Partial<Constraint> = {}, extra: Partial<PlayContext> = {}): PlayContext {
  const doc = factoryDoc(drawing.shapes, drawing.connectors)
  for (const [id, concept] of Object.entries(drawing.concepts ?? {})) doc.nodes[id].concept = concept
  for (const [id, fields] of Object.entries(drawing.unset ?? {})) for (const field of fields) delete (doc.nodes[id].factory as Record<string, unknown>)[field]
  return askedOf(doc, sc, at, kind, more, extra)
}

/** The same of a document as it is: an example that ships, with one of its scenarios. */
function askedOf(doc: ArchDocument, sc: Scenario, at: string | null, kind: ConstraintKind | null, more: Partial<Constraint> = {}, extra: Partial<PlayContext> = {}): PlayContext {
  const graph = readFactory(doc)
  const whatIf = extra.whatIf ?? null
  const run = simulate(graph, sc, whatIf ? { whatIf: whatIf.id } : {})
  const reader = readRun(run, graph)
  // Of the waiting where the line is seen, the share that fell outside the hours: what the rule hands on with the kind.
  const seen = run.stations[more.seenAt ?? at ?? '']
  const constraint: Constraint = {
    none: at === null ? 'unknown' : null,
    at,
    seenAt: null,
    kind,
    rule: false,
    limits: at === null ? 'leadTime' : 'done',
    share: 0,
    closedShare: seen && seen.waited > 0 ? seen.waitedClosed / seen.waited : 0,
    also: null,
    second: null,
    room: [],
    moment: run.ended,
    usual: false,
    ...more,
  }
  return { run, graph, reader, doc, scenario: sc, verdict: verdict(run, graph, reader), constraint, findings: findingsOf(run, graph, reader), tried: [], kept: [], adopted: null, ...extra, whatIf }
}

const answer = (id: string, ctx: PlayContext): Offer | { not: string } => {
  const play = MOST.find((one) => one.id === id)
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

/** One reviewer who works at all hours and takes half an hour, tickets every five minutes: too few at once, and nothing else. */
const ONE_REVIEWER: Drawing = {
  shapes: [
    { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 300 },
    { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 1800 },
  ],
  connectors: [{ id: 'to-review', from: 'tickets', to: 'reviewer' }],
}

/** A lead agent that asks a person through an inbox and keeps its place and a computer meanwhile. */
const ASKS: Drawing = {
  shapes: [
    { id: 'requests', label: 'Requests', role: 'source', by: 'system', makes: 'task', every: 1800 },
    { id: 'lead', label: 'Lead agent', by: 'agent', workers: 2, takes: 600 },
    { id: 'inbox', label: 'Inbox', role: 'wait' },
    { id: 'approver', label: 'Approver', by: 'person', workers: 1, takes: 600, hours: 'office' },
    { id: 'computers', label: 'Cloud computers', workers: 4 },
    { id: 'done', label: 'Done' },
  ],
  connectors: [
    { id: 'in', from: 'requests', to: 'lead' },
    { id: 'ask', from: 'lead', to: 'inbox', role: 'call' },
    { id: 'serve', from: 'inbox', to: 'approver' },
    { id: 'uses', from: 'lead', to: 'computers', role: 'uses' },
    { id: 'out', from: 'lead', to: 'done' },
  ],
}

/** The same lead agent asking another agent that takes two hours: no person and no waiting place is asked. */
const ASKS_AN_AGENT: Drawing = {
  shapes: [
    { id: 'requests', label: 'Requests', role: 'source', by: 'system', makes: 'task', every: 3600 },
    { id: 'lead', label: 'Lead agent', by: 'agent', workers: 2, takes: 600 },
    { id: 'research', label: 'Research agent', by: 'agent', workers: 4, takes: 2 * HOUR },
    { id: 'computers', label: 'Cloud computers', workers: 4 },
    { id: 'done', label: 'Done' },
  ],
  connectors: [
    { id: 'in', from: 'requests', to: 'lead' },
    { id: 'ask', from: 'lead', to: 'research', role: 'call' },
    { id: 'uses', from: 'lead', to: 'computers', role: 'uses' },
    { id: 'out', from: 'lead', to: 'done' },
  ],
}

/** A risk router that calls every change risky: all the work goes to the one reviewer. */
const routed = (risky: number): Drawing => ({
  shapes: [
    { id: 'tickets', label: 'New ticket', role: 'source', by: 'system', makes: 'task', every: 600 },
    { id: 'agents', label: 'Coding agents', by: 'agent', workers: 6, takes: 1800 },
    { id: 'router', label: 'Risk router', outcomes: { risky, routine: 1 - risky } },
    { id: 'reviewers', label: 'Reviewers', by: 'person', workers: 1, takes: 1800 },
    { id: 'main', label: 'Main branch' },
  ],
  connectors: [
    { id: 'to-agents', from: 'tickets', to: 'agents' },
    { id: 'to-router', from: 'agents', to: 'router' },
    { id: 'risky', from: 'router', to: 'reviewers', on: 'risky' },
    { id: 'routine', from: 'router', to: 'main', on: 'routine' },
    { id: 'to-main', from: 'reviewers', to: 'main' },
  ],
  concepts: { router: 'risk-router' },
})

/** An agent that asks the reviewer in every visit. */
const ASKED_EVERY_VISIT: Drawing = {
  shapes: [
    { id: 'tickets', label: 'New ticket', role: 'source', by: 'system', makes: 'task', every: 600 },
    { id: 'agents', label: 'Coding agents', by: 'agent', workers: 6, takes: 600 },
    { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 1800 },
    { id: 'main', label: 'Main branch' },
  ],
  connectors: [
    { id: 'to-agents', from: 'tickets', to: 'agents' },
    { id: 'ask', from: 'agents', to: 'reviewer', role: 'call' },
    { id: 'to-main', from: 'agents', to: 'main' },
  ],
}

/** Reviewers send a fifth of what they read back to the agents; CI, in front of them, catches some flawed work or none. */
const sentBack = (ciCatches: number): Drawing => ({
  shapes: [
    { id: 'tickets', label: 'New ticket', role: 'source', by: 'system', makes: 'task', every: 600 },
    { id: 'agents', label: 'Coding agents', by: 'agent', workers: 6, takes: 1800, laps: 8, flaws: 0.2 },
    { id: 'ci', label: 'CI pipeline', workers: 4, takes: 300, catches: ciCatches, outcomes: { passed: 0.9, failed: 0.1 } },
    { id: 'reviewers', label: 'Reviewers', by: 'person', workers: 2, takes: 900, outcomes: { approved: 0.8, changed: 0.2 } },
    { id: 'main', label: 'Main branch' },
  ],
  connectors: [
    { id: 'to-agents', from: 'tickets', to: 'agents' },
    { id: 'to-ci', from: 'agents', to: 'ci' },
    { id: 'green', from: 'ci', to: 'reviewers', on: 'passed' },
    { id: 'red', from: 'ci', to: 'agents', on: 'failed' },
    { id: 'approved', from: 'reviewers', to: 'main', on: 'approved' },
    { id: 'changed', from: 'reviewers', to: 'agents', on: 'changed' },
  ],
})

/** Reviewers send six in ten back, and an agent may come back `laps` times. */
const round = (laps: number): Drawing => ({
  shapes: [
    { id: 'tickets', label: 'New ticket', role: 'source', by: 'system', makes: 'task', every: 1200 },
    { id: 'agents', label: 'Coding agents', by: 'agent', workers: 6, takes: 600, laps },
    { id: 'reviewers', label: 'Reviewers', by: 'person', workers: 3, takes: 300, outcomes: { approved: 0.4, changed: 0.6 } },
    { id: 'main', label: 'Main branch' },
  ],
  connectors: [
    { id: 'to-agents', from: 'tickets', to: 'agents' },
    { id: 'to-review', from: 'agents', to: 'reviewers' },
    { id: 'approved', from: 'reviewers', to: 'main', on: 'approved' },
    { id: 'changed', from: 'reviewers', to: 'agents', on: 'changed' },
  ],
})

/** A pipeline that crashes one visit in five. */
const crashes = (more: Partial<ShapeSpec> = {}): Drawing => ({
  shapes: [
    { id: 'tickets', label: 'New ticket', role: 'source', by: 'system', makes: 'task', every: 600 },
    { id: 'ci', label: 'CI pipeline', workers: 2, takes: 900, fails: 0.2, ...more },
    { id: 'main', label: 'Main branch' },
  ],
  connectors: [
    { id: 'to-ci', from: 'tickets', to: 'ci' },
    { id: 'to-main', from: 'ci', to: 'main' },
  ],
})

/** A release train that gathers twenty, or passes on what it has after six hours, in front of the reviewers. */
const TRAIN: Drawing = {
  shapes: [
    { id: 'tickets', label: 'New ticket', role: 'source', by: 'system', makes: 'task', every: 600 },
    { id: 'train', label: 'Release train', role: 'wait', gathers: 20, patience: 6 * HOUR },
    { id: 'reviewers', label: 'Reviewers', by: 'person', workers: 1, takes: 600 },
    { id: 'main', label: 'Main branch' },
  ],
  connectors: [
    { id: 'to-train', from: 'tickets', to: 'train' },
    { id: 'to-review', from: 'train', to: 'reviewers' },
    { id: 'to-main', from: 'reviewers', to: 'main' },
  ],
}

/** An inbox in front of one reviewer; with `mail`, a second source that sends another kind of work into it. */
const inbox = (mail: boolean): Drawing => ({
  shapes: [
    { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 300 },
    ...(mail ? [{ id: 'mail', label: 'Mail', role: 'source' as const, by: 'system' as const, makes: 'message', every: 300 }] : []),
    { id: 'inbox', label: 'Inbox', role: 'wait' },
    { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 1800 },
  ],
  connectors: [
    { id: 'to-inbox', from: 'tickets', to: 'inbox' },
    ...(mail ? [{ id: 'mail-in', from: 'mail', to: 'inbox' }] : []),
    { id: 'to-review', from: 'inbox', to: 'reviewer' },
  ],
})

/** A waiting place that keeps each piece of work for a time on purpose. */
const timer = (takes: number): Drawing => ({
  shapes: [
    { id: 'clients', label: 'Clients', role: 'source', by: 'system', makes: 'task', every: 3600 },
    { id: 'docs', label: 'Wait for documents', role: 'wait', takes },
    { id: 'clerk', label: 'Clerk', takes: 60 },
  ],
  connectors: [
    { id: 'to-docs', from: 'clients', to: 'docs' },
    { id: 'to-clerk', from: 'docs', to: 'clerk' },
  ],
})

/** A reviewer who catches flawed work and turns it down, with no way back. */
const CATCHES: Drawing = {
  shapes: [
    { id: 'tickets', label: 'New ticket', role: 'source', by: 'system', makes: 'task', every: 600 },
    { id: 'agents', label: 'Coding agents', by: 'agent', workers: 6, takes: 1800, flaws: 0.3 },
    { id: 'reviewers', label: 'Reviewers', by: 'person', workers: 3, takes: 900, outcomes: { approved: 1, rejected: 0 }, catches: 0.5 },
    { id: 'main', label: 'Main branch' },
  ],
  connectors: [
    { id: 'to-agents', from: 'tickets', to: 'agents' },
    { id: 'to-review', from: 'agents', to: 'reviewers' },
    { id: 'approved', from: 'reviewers', to: 'main', on: 'approved' },
  ],
}

const NO_WHAT_IF = 'No what-if'
const tried = (whatIf: string | null, name: string, play: string | null, of: PlayContext): Tried => ({ whatIf, name, play, by: null, totals: of.run.totals, constraint: of.constraint, before: null, trial: false })

/** The shapes of a drawing with one of them changed. */
const withShape = (drawing: Drawing, id: string, set: Partial<ShapeSpec>): Drawing => ({ ...drawing, shapes: drawing.shapes.map((shape) => (shape.id === id ? { ...shape, ...set } : shape)) })
const withConnector = (drawing: Drawing, id: string, set: Partial<ConnectorSpec>): Drawing => ({ ...drawing, connectors: drawing.connectors.map((one) => (one.id === id ? { ...one, ...set } : one)) })

/** A what-if of a scenario, as a file keeps it. */
const ALL_HOURS: WhatIf = { id: 'all-hours', name: 'Open when work is waiting', play: 'allHours', changes: [{ target: { node: 'reviewers' }, set: { hours: 'always' } }] }

/* ---------------------------------------------------------------------- the list */

describe('the things to try under "2 Get the most out of it"', () => {
  it('are plays 3 to 13 of T5.3, in its order, each with a name of six words at most', () => {
    expect(MOST.map((play) => [play.id, play.name])).toEqual([
      ['allHours', 'Open when work is waiting'],
      ['coverHours', 'Cover the closed hours'],
      ['letGo', 'Free its place while it waits'],
      ['sendLess', 'Send it only what needs it'],
      ['shorter', 'Shorter visits there'],
      ['catchBefore', 'Catch flawed work before it'],
      ['capLaps', 'A cap on laps'],
      ['carryOn', 'Carry on after a crash'],
      ['oneByOne', 'One by one at it'],
      ['oneForMany', 'One visit for many'],
      ['sooner', 'Ask for it sooner'],
    ])
    for (const play of MOST) expect(play.name.split(' ').length, play.id).toBeLessThanOrEqual(6)
    expect(Object.isFrozen(MOST)).toBe(true)
  })

  it('each stands under the second of the five, has an id of its own, and is in the playbook', () => {
    for (const play of MOST) {
      expect(play.of, play.id).toBe(2)
      expect(PLAYS, play.id).toContain(play)
    }
    expect(new Set(MOST.map((play) => play.id)).size).toBe(MOST.length)
  })

  it('none fits where the run names no bottleneck, and each says so', () => {
    const none = asked(ONE_REVIEWER, stream(4 * HOUR), null, null)
    for (const play of MOST) expect(reason(play.id, none), play.id).toBe('No bottleneck is named for this run.')
    // The run keeps up and no wait is a tenth of the lead time: there is no shape most of the waiting is for.
    const keepsUp = asked(ONE_REVIEWER, stream(4 * HOUR), null, null, { none: 'keepsUp' })
    for (const play of MOST) expect(reason(play.id, keepsUp), play.id).toBe('No wait is a tenth of the lead time.')
  })

  it('an offer says why in a sentence, what to watch, where, and what its button makes', () => {
    const ctx = asked(sentBack(0.3), stream(2 * DAY), 'reviewers', 'tooFew')
    for (const play of MOST) {
      const got = answer(play.id, ctx)
      if ('not' in got) {
        expect(got.not, play.id).toMatch(/^.+\.$/)
        continue
      }
      expect(got.why, play.id).toMatch(/^.+\.$/)
      expect(got.watch, play.id).toMatch(/^.+\.$/)
      expect(got.makes === 'idea' ? got.ask : got.changes, play.id).toBeTruthy()
      expect(got.button, play.id).toMatch(got.makes === 'idea' ? /^Put this question in the chat$/ : /^Try: /)
    }
  })
})

/* -------------------------------------------------------------------- 3 allHours */

describe('3 Open when work is waiting (allHours)', () => {
  const week = stream(5 * DAY)

  it('fits where people work in office hours and most of the waiting for them fell outside: works all hours', () => {
    const ctx = asked(OFFICE, week, 'reviewers', 'hours')
    expect(ctx.verdict.kind).toBe('fallsBehind')
    const row = ctx.run.stations.reviewers
    expect(row.waitedClosed).toBeGreaterThan(row.waited / 2)
    const offer = offered('allHours', ctx)
    expect(offer.changes).toEqual([{ target: { node: 'reviewers' }, set: { hours: 'always' } }])
    expect(offer.at).toEqual({ node: 'reviewers' })
    expect(offer.makes).toBe('whatIf')
    expect(offer.button).toBe('Try: works all hours')
    expect(offer.watch).toBe("People's time and what it costs. Work that agents do at night fills the morning's line.")
    expect(offer.usual).toBe(false)
  })

  it("says why in sayKind's sentence, taken, where the bottleneck's kind is its hours; and in its own where the kind is another", () => {
    const hours = asked(OFFICE, week, 'reviewers', 'hours')
    const kind = sayKind(hours.constraint, hours.run, hours.graph, 'named')
    expect(kind).toBe('Its hours first: 71% of the waiting for Reviewers fell outside them.')
    expect(offered('allHours', hours).why).toBe(`${kind} This is what the closed hours cost, not a plan for a person.`)
    const other = asked(OFFICE, week, 'reviewers', 'tooFew')
    expect(offered('allHours', other).why).toBe('71% of the waiting for Reviewers fell outside its hours. This is what the closed hours cost, not a plan for a person.')
  })

  it('reads the waiting where the line is seen: in the inbox the reviewer serves', () => {
    const drawing: Drawing = { ...inbox(false), shapes: inbox(false).shapes.map((shape) => (shape.id === 'reviewer' ? { ...shape, hours: 'office' as const } : shape)) }
    const ctx = asked(drawing, stream(3 * DAY), 'reviewer', 'hours', { seenAt: 'inbox' })
    expect(ctx.run.stations.reviewer.waited).toBe(0)
    expect(ctx.run.stations.inbox.waitedClosed).toBeGreaterThan(ctx.run.stations.inbox.waited / 2)
    expect(offered('allHours', ctx).changes).toEqual([{ target: { node: 'reviewer' }, set: { hours: 'always' } }])
  })

  it('does not fit where it is so already, and says where that is set', () => {
    expect(reason('allHours', asked(ONE_REVIEWER, stream(4 * HOUR), 'reviewer', 'tooFew'))).toBe(ALREADY_DRAWN)
    const onStage = stream(5 * DAY, { whatIfs: [ALL_HOURS] })
    expect(reason('allHours', asked(OFFICE, onStage, 'reviewers', 'tooFew', {}, { whatIf: ALL_HOURS }))).toBe(ALREADY_IN_WHAT_IF)
    const kept = stream(5 * DAY, { changes: [{ target: { node: 'reviewers' }, set: { hours: 'always' } }] })
    expect(reason('allHours', asked(OFFICE, kept, 'reviewers', 'tooFew'))).toBe(ALREADY_IN_SCENARIO)
  })

  it('does not fit a shape no person works at, nor where the waiting fell inside the hours', () => {
    expect(reason('allHours', asked(OFFICE, week, 'agents', 'tooFew'))).toBe('Coding agents is not worked by a person.')
    // Four hours of a Monday morning: nothing waits outside the office hours.
    expect(reason('allHours', asked(OFFICE, stream(4 * HOUR), 'reviewers', 'tooFew'))).toBe('None of the waiting for Reviewers fell outside its hours.')
    // A Monday from nine to seven in the evening: two hours of ten are outside them.
    const evening = asked(OFFICE, stream(10 * HOUR), 'reviewers', 'tooFew')
    const row = evening.run.stations.reviewers
    expect(row.waitedClosed).toBeGreaterThan(0)
    expect(row.waitedClosed).toBeLessThanOrEqual(row.waited / 2)
    expect(reason('allHours', evening)).toMatch(/^\d+% of the waiting for Reviewers fell outside its hours: not over half\.$/)
  })

  it('reads usual numbers where nobody set who works there or its hours', () => {
    const usual: Drawing = { ...OFFICE, concepts: { reviewers: 'reviewer' }, unset: { reviewers: ['by', 'hours'] } }
    expect(offered('allHours', asked(usual, week, 'reviewers', 'hours')).usual).toBe(true)
  })

  it('fits for the second of two waits of about one size, where the first is no shape a person works at', () => {
    // A timer in front of an inbox that a reviewer in office hours serves: the rule names the timer, and the reviewer beside it.
    const base = inbox(false)
    const drawing: Drawing = {
      shapes: [...base.shapes.map((shape) => (shape.id === 'reviewer' ? { ...shape, hours: 'office' as const, takes: 600 } : shape.id === 'tickets' ? { ...shape, every: 3600 } : shape)), { id: 'docs', label: 'Wait for documents', role: 'wait', takes: 6 * HOUR }],
      connectors: [{ id: 'to-docs', from: 'tickets', to: 'docs' }, { id: 'docs-out', from: 'docs', to: 'inbox' }, { id: 'to-review', from: 'inbox', to: 'reviewer' }],
    }
    const both = { none: 'keepsUp' as const, limits: 'leadTime' as const, rule: true, also: { at: 'reviewer', kind: 'hours' as const, share: 0.4 } }
    const ctx = asked(drawing, stream(3 * DAY), 'docs', 'onPurpose', both)
    expect(ctx.run.stations.inbox.waitedClosed).toBeGreaterThan(ctx.run.stations.inbox.waited / 2)
    const offer = offered('allHours', ctx)
    expect(offer.at).toEqual({ node: 'reviewer' })
    expect(offer.changes).toEqual([{ target: { node: 'reviewer' }, set: { hours: 'always' } }])
    expect(offer.why).toMatch(/^\d+% of the waiting for Reviewer fell outside its hours\. This is what the closed hours cost, not a plan for a person\.$/)
    // With no second wait named, the reason is the first one's.
    expect(reason('allHours', asked(drawing, stream(3 * DAY), 'docs', 'onPurpose', { ...both, also: null }))).toBe('Wait for documents is not worked by a person.')
    // And with a second wait of another kind: the rule did not name it for its hours, and the thing is not for it.
    expect(reason('allHours', asked(drawing, stream(3 * DAY), 'docs', 'onPurpose', { ...both, also: { at: 'reviewer', kind: 'tooFew', share: 0.4 } }))).toBe('Wait for documents is not worked by a person.')
  })

  it("says the second wait's own share in its own sentence, never the first one's kind in sayKind's", () => {
    // Reviewers who work all hours, then an approver in office hours: the rule's kind, handed in, is the hours of the first.
    const two: Drawing = {
      shapes: [
        { id: 'tickets', label: 'New ticket', role: 'source', by: 'system', makes: 'task', every: 3600 },
        { id: 'reviewers', label: 'Reviewers', by: 'person', workers: 2, takes: 600, hours: 'always' },
        { id: 'approver', label: 'Approver', by: 'person', workers: 1, takes: 600, hours: 'office' },
        { id: 'main', label: 'Main branch' },
      ],
      connectors: [
        { id: 'to-review', from: 'tickets', to: 'reviewers' },
        { id: 'to-approve', from: 'reviewers', to: 'approver' },
        { id: 'to-main', from: 'approver', to: 'main' },
      ],
    }
    const ctx = asked(two, stream(3 * DAY), 'reviewers', 'hours', { none: 'keepsUp', limits: 'leadTime', also: { at: 'approver', kind: 'hours', share: 0.4 } })
    expect(ctx.run.stations.approver.waitedClosed).toBeGreaterThan(ctx.run.stations.approver.waited / 2)
    const offer = offered('allHours', ctx)
    expect(offer.at).toEqual({ node: 'approver' })
    expect(offer.why).toMatch(/^\d+% of the waiting for Approver fell outside its hours\. This is what the closed hours cost, not a plan for a person\.$/)
  })

  it('does not fit where its change only puts back what is drawn: tried alone, as this view tries, it would change nothing', () => {
    // Reviewers are drawn to work all hours; the what-if on the stage gives them office hours.
    const closes: WhatIf = { id: 'closes', name: 'Reviewers: office hours', changes: [{ target: { node: 'reviewers' }, set: { hours: 'office' } }] }
    const open = withShape(OFFICE, 'reviewers', { hours: 'always' })
    const ctx = asked(open, stream(5 * DAY, { whatIfs: [closes] }), 'reviewers', 'hours', {}, { whatIf: closes })
    expect(ctx.run.stations.reviewers.waitedClosed).toBeGreaterThan(ctx.run.stations.reviewers.waited / 2)
    expect(reason('allHours', ctx)).toBe(ALREADY_DRAWN)
    // Where the scenario's own change opened them, it says so.
    const kept = asked(OFFICE, stream(5 * DAY, { changes: ALL_HOURS.changes, whatIfs: [closes] }), 'reviewers', 'hours', {}, { whatIf: closes })
    expect(reason('allHours', kept)).toBe(ALREADY_IN_SCENARIO)
  })
})

/* ------------------------------------------------------------------ 4 coverHours */

describe('4 Cover the closed hours (coverHours)', () => {
  const week = stream(5 * DAY, { whatIfs: [ALL_HOURS] })
  const drawn = asked(OFFICE, week, 'reviewers', 'hours')
  const allHours = asked(OFFICE, week, 'reviewers', 'tooFew', {}, { whatIf: ALL_HOURS })

  it('fits once "Open when work is waiting" was tried and gained: an idea for the agent', () => {
    expect(allHours.run.totals.done).toBeGreaterThan(drawn.run.totals.done)
    const rows = [tried(null, NO_WHAT_IF, null, drawn), tried(ALL_HOURS.id, ALL_HOURS.name, 'allHours', allHours)]
    const offer = offered('coverHours', { ...drawn, tried: rows })
    expect(offer).toEqual({
      why: 'An on-call person who works all hours, or an agent that takes the routine ones at night, covers them.',
      watch: 'The line each morning: about a day of its work, not a week.',
      usual: false,
      at: { node: 'reviewers' },
      makes: 'idea',
      button: 'Put this question in the chat',
      ask: 'Draw an on-call reviewer beside Reviewers who works all hours, and try it',
    })
    expect(offer.changes).toBeUndefined()
    // A row that names no play is of the play its what-if of the scenario was made by.
    const unnamed = [tried(null, NO_WHAT_IF, null, drawn), tried(ALL_HOURS.id, ALL_HOURS.name, null, allHours)]
    expect(offered('coverHours', { ...drawn, tried: unnamed }).makes).toBe('idea')
  })

  it('fits on the ground the keep left, where it kept that thing to try, for as long as the scenario stands on it', () => {
    // What the view's store notes of a keep: the thing, the bottleneck it was kept for, and the fingerprint of the own changes it left.
    const kept = [{ play: 'allHours', for: 'reviewers', ground: groundOf({ changes: ALL_HOURS.changes }) }]
    const ground = asked(OFFICE, stream(5 * DAY, { changes: ALL_HOURS.changes }), 'reviewers', 'tooFew', {}, { kept })
    expect(offered('coverHours', ground).makes).toBe('idea')
    // Still so with a second change kept on top of it.
    const second = asked(OFFICE, stream(5 * DAY, { changes: [...ALL_HOURS.changes, { target: { node: 'agents' }, set: { workers: 4 } }] }), 'reviewers', 'tooFew', {}, { kept })
    expect(offered('coverHours', second).makes).toBe('idea')
    // The keep was undone: the store still has its entry (an undo does not reach it), the scenario is as drawn again.
    expect(reason('coverHours', asked(OFFICE, stream(5 * DAY), 'reviewers', 'hours', {}, { kept }))).toBe('"Open when work is waiting" was not tried yet.')
  })

  it('counts a what-if that holds exactly the change of "Open when work is waiting" and carries no mark of it', () => {
    // Simulate's own "Try: works all hours" makes such a what-if: the same change, no `play`.
    const bare: WhatIf = { id: 'bare', name: 'Reviewers: works all hours', changes: [{ target: { node: 'reviewers' }, set: { hours: 'always' } }] }
    const both: WhatIf = { id: 'both', name: 'All hours and a seventh agent', changes: [...bare.changes, { target: { node: 'agents' }, set: { workers: 7 } }] }
    const sc = stream(5 * DAY, { whatIfs: [bare, both] })
    const ground = asked(OFFICE, sc, 'reviewers', 'hours')
    const opened = asked(OFFICE, sc, 'reviewers', 'tooFew', {}, { whatIf: bare })
    expect(offered('coverHours', { ...ground, tried: [tried(null, NO_WHAT_IF, null, ground), tried(bare.id, bare.name, null, opened)] }).ask).toBe('Draw an on-call reviewer beside Reviewers who works all hours, and try it')
    // One that changes something else beside is another thing: not counted.
    const more = asked(OFFICE, sc, 'reviewers', 'tooFew', {}, { whatIf: both })
    expect(reason('coverHours', { ...ground, tried: [tried(null, NO_WHAT_IF, null, ground), tried(both.id, both.name, null, more)] })).toBe('"Open when work is waiting" was not tried yet.')
  })

  it('names the shape whose closed hours were tried or kept, not the shape of the run on the stage', () => {
    // With the what-if on the stage most of the waiting is for another shape: Coding agents, handed in.
    const staged = asked(OFFICE, week, 'agents', 'tooFew', {}, { whatIf: ALL_HOURS })
    const rows = [tried(null, NO_WHAT_IF, null, drawn), tried(ALL_HOURS.id, ALL_HOURS.name, 'allHours', allHours)]
    const offer = offered('coverHours', { ...staged, tried: rows })
    expect(offer.at).toEqual({ node: 'reviewers' })
    expect(offer.ask).toBe('Draw an on-call reviewer beside Reviewers who works all hours, and try it')
    // Kept: the shape of the scenario's own change that opened the hours.
    const kept = [{ play: 'allHours', for: 'reviewers', ground: groundOf({ changes: ALL_HOURS.changes }) }]
    const ground = asked(OFFICE, stream(5 * DAY, { changes: ALL_HOURS.changes }), 'agents', 'tooFew', {}, { kept })
    expect(offered('coverHours', ground).at).toEqual({ node: 'reviewers' })
    expect(offered('coverHours', ground).ask).toBe('Draw an on-call reviewer beside Reviewers who works all hours, and try it')
  })

  it('does not fit before that was tried, nor when it was tried and gained nothing', () => {
    expect(reason('coverHours', drawn)).toBe('"Open when work is waiting" was not tried yet.')
    // Tried, and the same got done: by the one rule that is no gain.
    const same = [tried(null, NO_WHAT_IF, null, drawn), tried(ALL_HOURS.id, ALL_HOURS.name, 'allHours', drawn)]
    expect(reason('coverHours', { ...drawn, tried: same })).toBe('"Open when work is waiting" was tried and gained nothing.')
    // Tried, with nothing to compare it with yet: not counted as tried.
    expect(reason('coverHours', { ...drawn, tried: [tried(ALL_HOURS.id, ALL_HOURS.name, 'allHours', allHours)] })).toBe('"Open when work is waiting" was not tried yet.')
  })
})

/* ----------------------------------------------------------------------- 5 letGo */

describe('5 Free its place while it waits (letGo)', () => {
  const days = stream(2 * DAY)
  const LET_GO = {
    why: 'Lead agent keeps its place and a Cloud computer while it asks Inbox.',
    watch: 'When the answer comes the work needs a place again and stands in line for one.',
    usual: false,
    at: { edge: 'ask' },
    makes: 'whatIf',
    button: 'Try: free its place while it waits',
    changes: [{ target: { edge: 'ask' }, set: { parks: true } }],
  }

  it('fits where the bottleneck asks a waiting place and keeps its place: that call lets go', () => {
    expect(offered('letGo', asked(ASKS, days, 'lead', 'keepsPlace'))).toEqual(LET_GO)
  })

  it('fits for a shape that uses the bottleneck: the machines are short, and the agent that has them asks and keeps one', () => {
    expect(offered('letGo', asked(ASKS, days, 'computers', 'tooFew'))).toEqual(LET_GO)
  })

  it('fits by the finding heldMachine: a call to an agent that took hours, with a machine kept meanwhile', () => {
    const ctx = asked(ASKS_AN_AGENT, stream(DAY), 'lead', 'keepsPlace')
    expect(ctx.findings.find((finding) => finding.code === 'heldMachine')?.advice).toEqual({ code: 'heldMachine', at: { edge: 'ask' } })
    expect(offered('letGo', ctx)).toEqual({ ...LET_GO, why: 'Lead agent keeps its place and a Cloud computer while it asks Research agent.' })
  })

  it('fits by that finding where the ask waits for the bottleneck: the person whose inbox it stands in', () => {
    const ctx = asked(ASKS, days, 'approver', 'hours', { seenAt: 'inbox' })
    expect(ctx.findings.some((finding) => finding.code === 'heldMachine' && finding.at === 'lead')).toBe(true)
    expect(offered('letGo', ctx)).toEqual(LET_GO)
  })

  it('fits with no machine kept and no finding: the agent whose ask stands in the inbox keeps its place', () => {
    const plain: Drawing = { shapes: ASKS.shapes.filter((shape) => shape.id !== 'computers'), connectors: ASKS.connectors.filter((one) => one.id !== 'uses') }
    const ctx = asked(plain, days, 'approver', 'hours', { seenAt: 'inbox' })
    expect(ctx.findings.some((finding) => finding.code === 'heldMachine')).toBe(false)
    expect(offered('letGo', ctx)).toEqual({ ...LET_GO, why: 'Lead agent keeps its place while it asks Inbox.' })
  })

  it('fits where the bottleneck asks through a tool that passes the ask on to the inbox: its own call lets go', () => {
    const through: Drawing = {
      shapes: [...ASKS.shapes.filter((shape) => shape.id !== 'computers'), { id: 'tool', label: 'Ask a person' }],
      connectors: [
        ...ASKS.connectors.filter((one) => one.id !== 'uses' && one.id !== 'ask'),
        { id: 'ask', from: 'lead', to: 'tool', role: 'call' },
        { id: 'pass', from: 'tool', to: 'inbox', role: 'call' },
      ],
    }
    const ctx = asked(through, days, 'lead', 'keepsPlace')
    expect(ctx.findings.some((finding) => finding.code === 'heldMachine')).toBe(false)
    expect(offered('letGo', ctx)).toEqual({ ...LET_GO, why: 'Lead agent keeps its place while it asks Inbox.' })
    // The tool has nothing to keep: where the person is the bottleneck it is still the lead agent's call.
    expect(offered('letGo', asked(through, days, 'approver', 'hours', { seenAt: 'inbox' })).changes).toEqual([{ target: { edge: 'ask' }, set: { parks: true } }])
    expect(reason('letGo', asked(withConnector(through, 'ask', { parks: true }), days, 'lead', 'keepsPlace'))).toBe(ALREADY_DRAWN)
  })

  it('does not fit where nothing asks, nor where the call lets go already', () => {
    expect(reason('letGo', asked(ONE_REVIEWER, stream(4 * HOUR), 'reviewer', 'tooFew'))).toBe('Nothing here asks a person and keeps its place.')
    expect(reason('letGo', asked(withConnector(ASKS, 'ask', { parks: true }), days, 'lead', 'tooFew'))).toBe(ALREADY_DRAWN)
    const letsGo: WhatIf = { id: 'lets-go', name: 'Free its place while it waits', changes: [{ target: { edge: 'ask' }, set: { parks: true } }] }
    expect(reason('letGo', asked(ASKS, stream(2 * DAY, { whatIfs: [letsGo] }), 'lead', 'tooFew', {}, { whatIf: letsGo }))).toBe(ALREADY_IN_WHAT_IF)
  })
})

/* -------------------------------------------------------------------- 6 sendLess */

describe('6 Send it only what needs it (sendLess)', () => {
  const day = stream(DAY)

  it('fits where a risk router sends the bottleneck all its work: one in ten to people', () => {
    const ctx = asked(routed(1), day, 'reviewers', 'tooFew')
    expect(ctx.run.stations.router.outcomes).toEqual({ risky: ctx.run.stations.router.finished })
    expect(offered('sendLess', ctx)).toEqual({
      why: 'All the work goes through Reviewers. Send it one in ten: see what gets done, and what escapes.',
      watch: 'Escaped, as a count and as a share of what was done: more done means more escaped.',
      usual: false,
      at: { node: 'router' },
      makes: 'whatIf',
      button: 'Try: sends one in ten to people',
      changes: [{ target: { node: 'router' }, set: { outcomes: { risky: 0.1, routine: 0.9 } } }],
    })
  })

  it('fits where a call to the bottleneck is made in every visit: one time in ten', () => {
    const offer = offered('sendLess', asked(ASKED_EVERY_VISIT, day, 'reviewer', 'tooFew'))
    expect(offer.changes).toEqual([{ target: { edge: 'ask' }, set: { share: 0.1 } }])
    expect(offer.button).toBe('Try: asks one time in ten')
    expect(offer.why).toBe('All the work goes through Reviewer. Send it one in ten: see what gets done, and what escapes.')
  })

  it('reads the call of the shape whose ask it is: through a tool that only passes the ask on, and never of a shape no work came to', () => {
    // The agents ask a tool, which asks the inbox the reviewer serves; an auditor that no work comes to asks that inbox too.
    const through = (share: number): Drawing => ({
      shapes: [
        ...ASKED_EVERY_VISIT.shapes,
        { id: 'inbox', label: 'Inbox', role: 'wait' },
        { id: 'tool', label: 'Ask a person' },
        { id: 'auditor', label: 'Auditor', by: 'agent', workers: 1, takes: 600 },
      ],
      connectors: [
        { id: 'to-agents', from: 'tickets', to: 'agents' },
        { id: 'audit', from: 'auditor', to: 'inbox', role: 'call' },
        { id: 'ask', from: 'agents', to: 'tool', role: 'call', share },
        { id: 'pass', from: 'tool', to: 'inbox', role: 'call' },
        { id: 'serve', from: 'inbox', to: 'reviewer' },
        { id: 'to-main', from: 'agents', to: 'main' },
      ],
    })
    const ctx = asked(through(1), day, 'reviewer', 'tooFew', { seenAt: 'inbox' })
    expect(ctx.run.stations.auditor?.arrived ?? 0).toBe(0)
    expect(ctx.run.stations.inbox.arrived).toBeGreaterThan(0)
    const offer = offered('sendLess', ctx)
    expect(offer.changes).toEqual([{ target: { edge: 'ask' }, set: { share: 0.1 } }])
    expect(offer.button).toBe('Try: asks one time in ten')
    // One time in five is not every visit; the tool's own call, which passes every ask on, is not the one to ask less often by.
    expect(reason('sendLess', asked(through(0.2), day, 'reviewer', 'tooFew', { seenAt: 'inbox' }))).toBe('No router stands just before Reviewer, and no call to it is made in every visit.')
  })

  it('says beside what to watch that what the bottleneck catches is a usual number, where nobody set it', () => {
    const drawing: Drawing = { ...routed(1), unset: { reviewers: ['catches'] } }
    expect(offered('sendLess', asked(drawing, day, 'reviewers', 'tooFew')).watch).toBe(
      'Escaped, as a count and as a share of what was done: more done means more escaped. What Reviewers catches is a usual number.',
    )
  })

  it('does not fit where the router sends it under nine in ten, where one in ten is so already, nor with no router and no call', () => {
    expect(reason('sendLess', asked(routed(0.4), day, 'reviewers', 'tooFew'))).toMatch(/^Risk router sends Reviewers \d\d% of its work: under 90%\.$/)
    expect(reason('sendLess', asked(routed(0.1), day, 'reviewers', 'tooFew'))).toBe(ALREADY_DRAWN)
    const fewer: WhatIf = { id: 'fewer', name: 'Sends one in ten to people', changes: [{ target: { node: 'router' }, set: { outcomes: { risky: 0.1, routine: 0.9 } } }] }
    expect(reason('sendLess', asked(routed(1), stream(DAY, { whatIfs: [fewer] }), 'reviewers', 'tooFew', {}, { whatIf: fewer }))).toBe(ALREADY_IN_WHAT_IF)
    expect(reason('sendLess', asked(ONE_REVIEWER, stream(4 * HOUR), 'reviewer', 'tooFew'))).toBe('No router stands just before Reviewer, and no call to it is made in every visit.')
  })

  it('says "just under 90%" of a share that reads as 90% once rounded, never "90%: under 90%"', () => {
    const near = asked(routed(0.912), day, 'reviewers', 'tooFew')
    expect([near.run.stations.router.outcomes.risky, near.run.stations.router.finished]).toEqual([128, 143])
    expect(reason('sendLess', near)).toBe('Risk router sends Reviewers just under 90% of its work.')
  })
})

/* --------------------------------------------------------------------- 7 shorter */

describe('7 Shorter visits there (shorter)', () => {
  it('fits where a person works at the bottleneck and it is too few at once: half the time, and a question', () => {
    expect(offered('shorter', asked(ONE_REVIEWER, stream(4 * HOUR), 'reviewer', 'tooFew'))).toEqual({
      why: 'Half the time at Reviewer is twice what it can take, with nobody hired. This is what the long visit costs, not a plan for a person.',
      watch: 'Reading faster catches less, and the engine does not lower Catches flawed work by itself: watch Escaped.',
      usual: false,
      at: { node: 'reviewer' },
      makes: 'whatIf',
      button: 'Try: twice as fast',
      changes: [{ target: { node: 'reviewer' }, set: { takes: 900 } }],
      ask: 'What would halve a visit at Reviewer: smaller pieces of work, a summary by an agent, the evidence attached?',
    })
  })

  it('halves the time in force, not the time that is drawn', () => {
    const faster: WhatIf = { id: 'faster', name: 'Twice as fast', changes: [{ target: { node: 'reviewer' }, set: { takes: 900 } }] }
    const ctx = asked(ONE_REVIEWER, stream(4 * HOUR, { whatIfs: [faster] }), 'reviewer', 'tooFew', {}, { whatIf: faster })
    expect(offered('shorter', ctx).changes).toEqual([{ target: { node: 'reviewer' }, set: { takes: 450 } }])
  })

  it('does not fit where the kind is another, nor a shape no person works at', () => {
    expect(reason('shorter', asked(OFFICE, stream(5 * DAY), 'reviewers', 'hours'))).toBe('Too few at once is not what holds work up at Reviewers.')
    expect(reason('shorter', asked(OFFICE, stream(5 * DAY), 'agents', 'tooFew'))).toBe('Coding agents is not worked by a person.')
  })
})

/* ----------------------------------------------------------------- 8 catchBefore */

describe('8 Catch flawed work before it (catchBefore)', () => {
  const days = stream(2 * DAY)

  it('fits where a tenth or more of what the bottleneck finished went back: twice what the check before it catches', () => {
    const ctx = asked(sentBack(0.3), days, 'reviewers', 'tooFew')
    const row = ctx.run.stations.reviewers
    expect(row.outcomes.changed / row.finished).toBeGreaterThanOrEqual(0.1)
    expect(Math.round((100 * row.outcomes.changed) / row.finished)).toBe(22)
    expect(offered('catchBefore', ctx)).toEqual({
      why: '22% of what Reviewers finish is sent back. A check in front would catch some before it costs a visit.',
      watch: 'The check needs a way back, or the catch changes nothing. Rework and cost rise at Coding agents; Escaped must not rise.',
      usual: false,
      at: { node: 'ci' },
      makes: 'whatIf',
      button: 'Try: catches twice as much',
      changes: [{ target: { node: 'ci' }, set: { catches: 0.6 } }],
    })
  })

  it('says "finish" of a name that says many and "finishes" of one that says one', () => {
    const one = withShape(sentBack(0.3), 'reviewers', { label: 'Reviewer' })
    expect(offered('catchBefore', asked(one, days, 'reviewers', 'tooFew')).why).toBe('22% of what Reviewer finishes is sent back. A check in front would catch some before it costs a visit.')
    const pipeline = withShape(sentBack(0.3), 'reviewers', { label: 'Review process' })
    expect(offered('catchBefore', asked(pipeline, days, 'reviewers', 'tooFew')).why).toBe('22% of what Review process finishes is sent back. A check in front would catch some before it costs a visit.')
  })

  it('doubles the check that work came to in this run, not a nearer one on a way no work took', () => {
    const base = sentBack(0.3)
    // An audit that catches flawed work hands on to the reviewers, and CI sends it none of its work.
    const drawing: Drawing = {
      shapes: [...base.shapes.map((shape) => (shape.id === 'ci' ? { ...shape, outcomes: { passed: 0.9, failed: 0.1, odd: 0 } } : shape)), { id: 'audit', label: 'Audit', workers: 1, takes: 300, catches: 0.4 }],
      connectors: [{ id: 'audited', from: 'audit', to: 'reviewers' }, { id: 'odd', from: 'ci', to: 'audit', on: 'odd' }, ...base.connectors],
    }
    const ctx = asked(drawing, days, 'reviewers', 'tooFew')
    expect(ctx.run.stations.audit?.arrived ?? 0).toBe(0)
    expect(offered('catchBefore', ctx).changes).toEqual([{ target: { node: 'ci' }, set: { catches: 0.6 } }])
  })

  it('does not fit where the check before it catches all flawed work already, and says where that is set', () => {
    expect(reason('catchBefore', asked(sentBack(1), days, 'reviewers', 'tooFew'))).toBe(ALREADY_DRAWN)
    // Its own what-if on the stage, after twice a half: nothing is left to double.
    const all: WhatIf = { id: 'all', name: 'Catch flawed work before it', play: 'catchBefore', changes: [{ target: { node: 'ci' }, set: { catches: 1 } }] }
    expect(reason('catchBefore', asked(sentBack(0.5), stream(2 * DAY, { whatIfs: [all] }), 'reviewers', 'tooFew', {}, { whatIf: all }))).toBe(ALREADY_IN_WHAT_IF)
  })

  it('is an idea where no check stands before it: a question for the agent, and no change', () => {
    const offer = offered('catchBefore', asked(sentBack(0), days, 'reviewers', 'tooFew'))
    expect(offer.makes).toBe('idea')
    expect(offer.button).toBe('Put this question in the chat')
    expect(offer.ask).toBe('Put a check by an agent in front of Reviewers, with what it fails handed back to Coding agents')
    expect(offer.changes).toBeUndefined()
    expect(offer.at).toEqual({ node: 'reviewers' })
  })

  it('passes over a shape whose ask the bottleneck answers and one reached only by a way back: what such a shape catches does nothing', () => {
    // An approval gate asks the reviewer through an inbox and sends what was changed back to the agents: its visit IS the ask.
    // What the agents give up on after one lap goes to the same inbox as work, and there the reviewer catches what is flawed.
    const gate: Drawing = {
      shapes: [
        { id: 'tickets', label: 'New ticket', role: 'source', by: 'system', makes: 'task', every: 1800 },
        { id: 'agents', label: 'Coding agents', by: 'agent', workers: 6, takes: 600, flaws: 0.5, laps: 1 },
        { id: 'gate', label: 'Reviewer approves', catches: 0.7, outcomes: { approved: 0.5, changed: 0.5 } },
        { id: 'inbox', label: 'Inbox', role: 'wait' },
        { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: 600, catches: 0.7, outcomes: { approved: 1, rejected: 0 } },
        { id: 'main', label: 'Main branch' },
      ],
      connectors: [
        { id: 'to-agents', from: 'tickets', to: 'agents' },
        { id: 'to-gate', from: 'agents', to: 'gate' },
        { id: 'asks', from: 'gate', to: 'inbox', role: 'call' },
        { id: 'serve', from: 'inbox', to: 'reviewer' },
        { id: 'approved', from: 'gate', to: 'main', on: 'approved' },
        { id: 'changed', from: 'gate', to: 'agents', on: 'changed' },
        { id: 'gave-up', from: 'agents', to: 'inbox', on: 'gaveUp' },
      ],
    }
    const ctx = asked(gate, days, 'reviewer', 'tooFew')
    expect(ctx.run.stations.reviewer.caught).toBeGreaterThan(0)
    expect(ctx.run.stations.gate.arrived).toBeGreaterThan(0)
    const offer = offered('catchBefore', ctx)
    expect(offer.makes).toBe('idea')
    expect(offer.changes).toBeUndefined()
    expect(offer.at).toEqual({ node: 'reviewer' })
    expect(offer.ask).toBe('Put a check by an agent in front of Reviewer, with what it fails handed back to Coding agents')
    // Each of the two by itself. A gate that asks the reviewer AND hands on to it, on the way toward done: passed
    // over as the asker it is.
    const onTheWay: Drawing = { ...gate, connectors: gate.connectors.map((one) => (one.id === 'approved' ? { ...one, to: 'reviewer' } : one)) }
    const asker = asked(onTheWay, days, 'reviewer', 'tooFew')
    expect(asker.run.stations.gate.arrived).toBeGreaterThan(0)
    expect(asker.run.stations.reviewer.caught).toBeGreaterThan(0)
    expect(offered('catchBefore', asker).makes).toBe('idea')
    // A check that asks nobody and is reached only by the hand-off for work that gave up: that is no way toward done.
    const gaveUp: Drawing = { ...gate, shapes: gate.shapes.map((shape) => (shape.id === 'agents' ? { ...shape, catches: 0.4 } : shape)) }
    const back = asked(gaveUp, days, 'reviewer', 'tooFew')
    expect(back.run.stations.reviewer.caught).toBeGreaterThan(0)
    expect(offered('catchBefore', back).makes).toBe('idea')
    expect(offered('catchBefore', back).changes).toBeUndefined()
  })

  it('fits where the bottleneck caught flawed work, though nothing went back', () => {
    const ctx = asked(CATCHES, days, 'reviewers', 'tooFew')
    const caught = ctx.run.stations.reviewers.caught
    expect(caught).toBeGreaterThan(1)
    expect(offered('catchBefore', ctx).why).toBe(`Reviewers caught ${caught} flawed pieces of work. A check in front would catch some before it costs a visit.`)
  })

  it('does not fit where nothing went back and nothing was caught', () => {
    expect(reason('catchBefore', asked(ONE_REVIEWER, stream(4 * HOUR), 'reviewer', 'tooFew'))).toBe('Under a tenth of what Reviewer finished went back, and it caught no flawed work.')
  })
})

/* --------------------------------------------------------------------- 9 capLaps */

describe('9 A cap on laps (capLaps)', () => {
  const days = stream(2 * DAY)

  it('fits where work went round and came to the bottleneck more than three times: two laps at the maker', () => {
    const ctx = asked(round(8), days, 'reviewers', 'tooFew')
    expect(ctx.findings.some((finding) => finding.code === 'wentRound')).toBe(true)
    expect(offered('capLaps', ctx)).toEqual({
      why: 'Work went round up to 8 times, and each lap passes Reviewers.',
      watch: 'Failed rises unless what gave up has a way on.',
      usual: false,
      at: { node: 'agents' },
      makes: 'whatIf',
      button: 'Try: gives up after two laps',
      changes: [{ target: { node: 'agents' }, set: { laps: 2 } }],
    })
  })

  it('does not fit where no piece of work came there more than three times, nor where little went round', () => {
    const capped = asked(round(3), days, 'reviewers', 'tooFew')
    expect(capped.findings.some((finding) => finding.code === 'wentRound')).toBe(true)
    expect(reason('capLaps', capped)).toBe('No piece of work came to Reviewers more than 3 times.')
    expect(reason('capLaps', asked(ONE_REVIEWER, stream(4 * HOUR), 'reviewer', 'tooFew'))).toBe('Under a tenth of the work went round again.')
  })
})

/* -------------------------------------------------------------------- 10 carryOn */

describe('10 Carry on after a crash (carryOn)', () => {
  const day = stream(DAY)
  const CARRY_ON = {
    why: 'A visit that starts again costs CI pipeline its time twice.',
    watch: 'Carrying on needs a checkpoint in the drawing.',
    usual: false,
    at: { node: 'ci' },
    makes: 'whatIf',
    button: 'Try: carries on after a crash',
    changes: [{ target: { node: 'ci' }, set: { resumes: true } }],
  }

  it('fits where the bottleneck crashes and starts again: it carries on where it was', () => {
    expect(offered('carryOn', asked(crashes(), day, 'ci', 'tooFew'))).toEqual(CARRY_ON)
    // An agent's shape: the ready-made change makes the same.
    expect(offered('carryOn', asked(crashes({ by: 'agent' }), day, 'ci', 'tooFew'))).toEqual(CARRY_ON)
  })

  it('fits only where the record shows a crash: a shape that only lends is drawn to crash, and no unit of it does', () => {
    // The engine crashes a visit, never a unit that is lent: with nine in ten drawn to crash at the computers the run is the same.
    const lends = asked(withShape(ASKS, 'computers', { fails: 0.9 }), stream(2 * DAY), 'lead', 'keepsPlace')
    expect(lends.run.marks.some((mark) => mark.kind === 'crash')).toBe(false)
    expect(lends.run.totals).toEqual(asked(ASKS, stream(2 * DAY), 'lead', 'keepsPlace').run.totals)
    expect(reason('carryOn', lends)).toBe('Nothing crashed at Cloud computers in this run.')
    // A mark of another kind at that shape is no crash: the scenario gives it more computers after a day.
    const more = stream(2 * DAY, { changes: [{ target: { node: 'computers' }, set: { workers: 6 }, from: DAY }] })
    const changed = asked(withShape(ASKS, 'computers', { fails: 0.9 }), more, 'lead', 'keepsPlace')
    expect(changed.run.marks.some((mark) => mark.kind === 'change' && mark.at === 'computers')).toBe(true)
    expect(reason('carryOn', changed)).toBe('Nothing crashed at Cloud computers in this run.')
    // The bottleneck itself: one visit in a million is drawn to crash, and none did in this run.
    const rare = asked(crashes({ fails: 0.000001 }), day, 'ci', 'tooFew')
    expect(rare.run.marks.some((mark) => mark.kind === 'crash')).toBe(false)
    expect(reason('carryOn', rare)).toBe('Nothing crashed at CI pipeline in this run.')
  })

  it('does not fit where nothing crashes, nor where it carries on already', () => {
    expect(reason('carryOn', asked(ONE_REVIEWER, stream(4 * HOUR), 'reviewer', 'tooFew'))).toBe('Neither Reviewer nor what it uses crashes.')
    expect(reason('carryOn', asked(crashes({ resumes: true }), day, 'ci', 'tooFew'))).toBe(ALREADY_DRAWN)
  })
})

/* ------------------------------------------------------------------- 11 oneByOne */

describe('11 One by one at it (oneByOne)', () => {
  it('fits where a shape just before the bottleneck gathers a batch and holds work a tenth of the lead time: one by one', () => {
    const ctx = asked(TRAIN, stream(2 * DAY), 'reviewers', 'tooFew')
    expect(ctx.run.stations.train.held).toBeGreaterThan(0)
    expect(offered('oneByOne', ctx)).toEqual({
      why: 'Reviewers stands still while the batch fills at Release train.',
      watch: 'A batch is right where a visit costs the same however much it carries: compare Cost.',
      usual: false,
      at: { node: 'train' },
      makes: 'whatIf',
      button: 'Try: passes on one by one',
      // One by one, and for ever: the time to gather would else be the longest a piece of work may wait there.
      changes: [{ target: { node: 'train' }, set: { gathers: 0, patience: 0 } }],
    })
  })

  it('does not fit where nothing before it gathers, nor where the batch holds work for little of the lead time', () => {
    expect(reason('oneByOne', asked(ONE_REVIEWER, stream(4 * HOUR), 'reviewer', 'tooFew'))).toBe('No shape just before Reviewer gathers a batch.')
    // A batch of one is no batch: each piece of work goes on by itself.
    expect(reason('oneByOne', asked(withShape(TRAIN, 'train', { gathers: 1 }), stream(2 * DAY), 'reviewers', 'tooFew'))).toBe('No shape just before Reviewers gathers a batch.')
    // Two at a time, a minute at the most, in front of a reviewer who takes six hours for each.
    const quick = withShape(withShape(TRAIN, 'train', { gathers: 2, patience: 60 }), 'reviewers', { takes: 6 * HOUR })
    expect(reason('oneByOne', asked(quick, stream(2 * DAY), 'reviewers', 'tooFew'))).toMatch(/^Work is held at Release train for \d% of the lead time: under a tenth\.$/)
  })

  it('says "just under a tenth" of a share that reads as 10% once rounded, never "10%: under a tenth"', () => {
    // Four at a time in front of a reviewer who takes an hour and a quarter for each batch, for eight hours.
    const near = asked(withShape(withShape(TRAIN, 'train', { gathers: 4 }), 'reviewers', { takes: 4500 }), stream(8 * HOUR), 'reviewers', 'tooFew')
    expect(near.run.stations.train.held).toBeGreaterThan(0)
    expect(reason('oneByOne', near)).toBe('Work is held at Release train for just under a tenth of the lead time.')
  })
})

/* ----------------------------------------------------------------- 12 oneForMany */

describe('12 One visit for many (oneForMany)', () => {
  it('fits where a waiting place of one kind of work stands before the bottleneck: batches of twenty, or after an hour', () => {
    expect(offered('oneForMany', asked(inbox(false), stream(4 * HOUR), 'reviewer', 'tooFew', { seenAt: 'inbox' }))).toEqual({
      why: 'One visit of Reviewer for twenty. Each waits for the batch to fill.',
      watch: 'Lead time: each piece waits for the batch. A batch that fails goes back whole.',
      usual: false,
      at: { node: 'inbox' },
      makes: 'whatIf',
      button: 'Try: passes on in batches of twenty',
      changes: [{ target: { node: 'inbox' }, set: { gathers: 20, patience: 3600 } }],
    })
  })

  it('does not fit where asks stand in the waiting place, whoever asks and whether or not it lets go: each waits for an answer of its own', () => {
    const ASKS_STAND = 'What stands in Inbox are asks, each for an answer of its own: one visit cannot take them together.'
    const keeps = asked(ASKS, stream(2 * DAY), 'approver', 'hours', { seenAt: 'inbox' })
    expect(keeps.reader.itemsAt('inbox', keeps.run.ended).some((item) => item.call)).toBe(true)
    expect(reason('oneForMany', keeps)).toBe(ASKS_STAND)
    // "Free its place while it waits" is the thing to try there; and once the call lets go, a batch still keeps every answer back.
    expect(offered('letGo', keeps).changes).toEqual([{ target: { edge: 'ask' }, set: { parks: true } }])
    const letsGo = asked(withConnector(ASKS, 'ask', { parks: true }), stream(2 * DAY), 'approver', 'hours', { seenAt: 'inbox' })
    expect(reason('oneForMany', letsGo)).toBe(ASKS_STAND)
    // Tried with the engine, the change it would have made: far less gets done.
    const batch: WhatIf = { id: 'batch', name: 'Batch', changes: [{ target: { node: 'inbox' }, set: { gathers: 20, patience: 3600 } }] }
    const tried = simulate(letsGo.graph, { ...letsGo.scenario, whatIfs: [batch] }, { whatIf: batch.id })
    expect(tried.totals.done).toBeLessThan(letsGo.run.totals.done)
  })

  it('reads asks from the record and from the drawing, each by itself', () => {
    const ASKS_STAND = 'What stands in Inbox are asks, each for an answer of its own: one visit cannot take them together.'
    // From the drawing alone: plain work stands in the inbox, and a lead agent that took part asks it one time in twenty; none of its asks stood there when the run ended.
    const base = inbox(false)
    const rarely: Drawing = {
      shapes: [...base.shapes, { id: 'requests', label: 'Requests', role: 'source', by: 'system', makes: 'task', every: 3600 }, { id: 'lead', label: 'Lead agent', by: 'agent', workers: 2, takes: 600 }],
      connectors: [...base.connectors, { id: 'in', from: 'requests', to: 'lead' }, { id: 'ask', from: 'lead', to: 'inbox', role: 'call', share: 0.05 }],
    }
    const drawn = asked(rarely, stream(4 * HOUR), 'reviewer', 'tooFew', { seenAt: 'inbox' })
    expect(drawn.run.stations.lead.arrived).toBeGreaterThan(0)
    const standing = drawn.reader.itemsAt('inbox', drawn.run.ended)
    expect(standing.length).toBeGreaterThan(0)
    expect(standing.some((item) => item.call)).toBe(false)
    expect(reason('oneForMany', drawn)).toBe(ASKS_STAND)
    // The same call by a shape no work came to in this run: nothing asks, and the plain work is offered its batch.
    const idle: Drawing = { ...rarely, connectors: rarely.connectors.filter((one) => one.id !== 'in') }
    expect(offered('oneForMany', asked(idle, stream(4 * HOUR), 'reviewer', 'tooFew', { seenAt: 'inbox' })).at).toEqual({ node: 'inbox' })
    // From the record alone: the asks are handed on from a tray to the inbox, so no call is drawn to the inbox itself.
    const handedOn: Drawing = {
      shapes: [...ASKS.shapes, { id: 'tray', label: 'Tray', role: 'wait' }],
      connectors: [...ASKS.connectors.map((one) => (one.id === 'ask' ? { ...one, to: 'tray' } : one)), { id: 'tray-out', from: 'tray', to: 'inbox' }],
    }
    const recorded = asked(handedOn, stream(2 * DAY), 'approver', 'hours', { seenAt: 'inbox' })
    expect(recorded.reader.itemsAt('inbox', recorded.run.ended).some((item) => item.call)).toBe(true)
    expect(reason('oneForMany', recorded)).toBe(ASKS_STAND)
  })

  it('does not offer a batch at a place that gathers one as drawn, while a what-if on the stage passes it on one by one', () => {
    const oneByOne: WhatIf = { id: 'one', name: 'One by one at it', play: 'oneByOne', changes: [{ target: { node: 'train' }, set: { gathers: 0, patience: 0 } }] }
    const ctx = asked(TRAIN, stream(2 * DAY, { whatIfs: [oneByOne] }), 'reviewers', 'tooFew', {}, { whatIf: oneByOne })
    expect(reason('oneForMany', ctx)).toBe('Release train gathers a batch already: only this what-if passes it on one by one.')
  })

  it('of several waiting places before the bottleneck takes the one its line is seen in, else the first in which work stood', () => {
    const base = inbox(false)
    const three: Drawing = {
      shapes: [...base.shapes, { id: 'empty', label: 'Empty tray', role: 'wait' }, { id: 'second', label: 'Second inbox', role: 'wait' }],
      connectors: [{ id: 'empty-out', from: 'empty', to: 'reviewer' }, { id: 'second-out', from: 'second', to: 'reviewer' }, { id: 'to-second', from: 'tickets', to: 'second' }, ...base.connectors],
    }
    const ctx = asked(three, stream(4 * HOUR), 'reviewer', 'tooFew')
    expect(ctx.run.stations.empty?.arrived ?? 0).toBe(0)
    expect(ctx.reader.itemsAt('second', ctx.run.ended).length).toBeGreaterThan(0)
    expect(ctx.reader.itemsAt('inbox', ctx.run.ended).length).toBeGreaterThan(0)
    // No line is named: the first in which work stood, as drawn; the empty tray before it is passed over.
    expect(offered('oneForMany', ctx).at).toEqual({ node: 'second' })
    // The line is seen in Inbox: that one, though the second inbox is drawn before it.
    expect(offered('oneForMany', asked(three, stream(4 * HOUR), 'reviewer', 'tooFew', { seenAt: 'inbox' })).at).toEqual({ node: 'inbox' })
  })

  it('does not fit with two kinds of work in the line, with no waiting place, nor where the place gathers already', () => {
    expect(reason('oneForMany', asked(inbox(true), stream(4 * HOUR), 'reviewer', 'tooFew', { seenAt: 'inbox' }))).toBe('Work of 2 kinds stands in Inbox: one visit cannot take them together.')
    expect(reason('oneForMany', asked(ONE_REVIEWER, stream(4 * HOUR), 'reviewer', 'tooFew'))).toBe('No waiting place stands in front of Reviewer.')
    expect(reason('oneForMany', asked(TRAIN, stream(2 * DAY), 'reviewers', 'tooFew'))).toBe('Release train gathers a batch already.')
    expect(reason('oneForMany', asked(withShape(TRAIN, 'train', { gathers: 20, patience: 3600 }), stream(2 * DAY), 'reviewers', 'tooFew'))).toBe(ALREADY_DRAWN)
  })
})

/* --------------------------------------------------------------------- 13 sooner */

describe('13 Ask for it sooner (sooner)', () => {
  const days = stream(3 * DAY)

  it('fits where the bottleneck is a timer that holds work on purpose: that timer at an hour, and a question', () => {
    expect(offered('sooner', asked(timer(DAY), days, 'docs', 'onPurpose'))).toEqual({
      why: 'Wait for documents keeps each piece of work 1 day. See what an hour would do.',
      watch: 'The next wait in line: what stood behind it stands somewhere else now.',
      usual: false,
      at: { node: 'docs' },
      makes: 'whatIf',
      button: 'Try: the timer at an hour',
      changes: [{ target: { node: 'docs' }, set: { takes: 3600 } }],
      ask: 'Ask for it at the start, beside the work',
    })
  })

  it('does not fit a timer of an hour or less, nor a bottleneck that is no timer', () => {
    expect(reason('sooner', asked(timer(1800), days, 'docs', 'onPurpose'))).toBe('Wait for documents keeps each piece of work 30 min: under an hour already.')
    expect(reason('sooner', asked(timer(3600), days, 'docs', 'onPurpose'))).toBe(ALREADY_DRAWN)
    expect(reason('sooner', asked(ONE_REVIEWER, stream(4 * HOUR), 'reviewer', 'tooFew'))).toBe('No timer holds work at Reviewer.')
    // A batch holds on purpose too, and is no timer.
    expect(reason('sooner', asked(TRAIN, stream(2 * DAY), 'train', 'onPurpose'))).toBe('No timer holds work at Release train.')
  })
})

/* ------------------------------------------ with the bottleneck as the rule names it */

describe('plays 9 to 11, which no scenario that ships offers, with the bottleneck as the rule of T4.1 itself names it', () => {
  /** What a thing to try is asked with in the view: the record, and the bottleneck `constraintOf` reads from it. */
  function byRule(drawing: Drawing, sc: Scenario): PlayContext {
    const doc = factoryDoc(drawing.shapes, drawing.connectors)
    const graph = readFactory(doc)
    const run = simulate(graph, sc)
    const reader = readRun(run, graph)
    const said = verdict(run, graph, reader)
    const constraint = constraintOf(run, graph, reader, said)
    return { run, graph, reader, doc, scenario: sc, whatIf: null, verdict: said, constraint, findings: findingsOf(run, graph, reader, { constraint }), tried: [], kept: [], adopted: null }
  }

  it('9 A cap on laps: one reviewer cannot keep up with what comes round again', () => {
    const ctx = byRule(withShape(withShape(round(8), 'tickets', { every: 600 }), 'reviewers', { workers: 1, takes: 900 }), stream(2 * DAY))
    expect([ctx.constraint.none, ctx.constraint.at, ctx.constraint.kind, ctx.constraint.limits]).toEqual([null, 'reviewers', 'tooFew', 'done'])
    const offer = offered('capLaps', ctx)
    expect(offer.why).toMatch(/^Work went round up to [4-8] times, and each lap passes Reviewers\.$/)
    expect(offer.changes).toEqual([{ target: { node: 'agents' }, set: { laps: 2 } }])
  })

  it('10 Carry on after a crash: one pipeline that crashes one visit in five and cannot keep up', () => {
    const ctx = byRule(withShape(withShape(crashes(), 'tickets', { every: 300 }), 'ci', { workers: 1 }), stream(DAY))
    expect([ctx.constraint.none, ctx.constraint.at, ctx.constraint.kind, ctx.constraint.limits]).toEqual([null, 'ci', 'tooFew', 'done'])
    const offer = offered('carryOn', ctx)
    expect(offer.why).toBe('A visit that starts again costs CI pipeline its time twice.')
    expect(offer.changes).toEqual([{ target: { node: 'ci' }, set: { resumes: true } }])
  })

  /** A ticket an hour, three to a batch, in front of four reviewers who take ten minutes for a batch, in office hours. */
  const ROOMY = withShape(withShape(withShape(TRAIN, 'tickets', { every: HOUR }), 'train', { gathers: 3 }), 'reviewers', { hours: 'office', workers: 4 })

  it('11 One by one at it: a batch of three in front of reviewers with room, where most of the waiting is for the reviewers', () => {
    const ctx = byRule(ROOMY, stream(5 * DAY))
    expect([ctx.constraint.none, ctx.constraint.at, ctx.constraint.limits]).toEqual(['keepsUp', 'reviewers', 'leadTime'])
    expect(ctx.run.stations.reviewers.busy ?? 1).toBeLessThan(0.85)
    const offer = offered('oneByOne', ctx)
    expect(offer.why).toBe('Reviewers stands still while the batch fills at Release train.')
    expect(offer.changes).toEqual([{ target: { node: 'train' }, set: { gathers: 0, patience: 0 } }])
    // Tried: nothing is held for a batch any more, and no work is lost by it. (Whether the typical lead time
    // falls is the trial's to show: the pieces of a batch and single pieces are not measured alike.)
    const whatIf: WhatIf = { id: 'tried', name: 'Tried', changes: offer.changes ?? [] }
    const tried = simulate(ctx.graph, { ...ctx.scenario, whatIfs: [whatIf] }, { whatIf: whatIf.id })
    expect(tried.stations.train.held).toBe(0)
    expect(tried.totals.failed).toBe(ctx.run.totals.failed)
    expect(tried.totals.done).toBeGreaterThanOrEqual(ctx.run.totals.done)
    // With the time to gather left on the shape, what arrived by night would leave as timed out after six hours.
    const lost: WhatIf = { id: 'lost', name: 'Lost', changes: [{ target: { node: 'train' }, set: { gathers: 0 } }] }
    expect(simulate(ctx.graph, { ...ctx.scenario, whatIfs: [lost] }, { whatIf: lost.id }).totals.done).toBeLessThan(ctx.run.totals.done)
  })

  it('11 does not fit where the bottleneck is busy all the time: it does not stand still, and one by one asks more visits of it', () => {
    // A batch of six in front of a reviewer who takes a hundred minutes for each: the rule names Reviewers, too few at once.
    const ctx = byRule(withShape(withShape(TRAIN, 'train', { gathers: 6 }), 'reviewers', { takes: 6000 }), stream(8 * HOUR))
    expect([ctx.constraint.none, ctx.constraint.at, ctx.constraint.seenAt, ctx.constraint.kind]).toEqual([null, 'reviewers', 'train', 'tooFew'])
    expect(reason('oneByOne', ctx)).toMatch(/^Reviewers is busy 9\d% of the time: it does not stand still while a batch fills\.$/)
  })

  it('where the batch itself holds most of the waiting the rule names the batch, and none of 9 to 13 is for it', () => {
    // As the unit tests above hand the bottleneck in by hand (Reviewers): here the rule reads the same drawing.
    const ctx = byRule(TRAIN, stream(2 * DAY))
    expect([ctx.constraint.none, ctx.constraint.at, ctx.constraint.kind]).toEqual(['keepsUp', 'train', 'onPurpose'])
    expect(reason('oneByOne', ctx)).toBe('No shape just before Release train gathers a batch.')
    expect(reason('sooner', ctx)).toBe('No timer holds work at Release train.')
  })
})

/* ------------------------------------------------- the change of each, tried once */

describe('the change of each thing to try, tried with the engine as a what-if of its own', () => {
  /** The record of the same drawing and scenario with a what-if that holds exactly the offer's changes. */
  function trial(ctx: PlayContext, id: string): PlayContext['run'] {
    const whatIf: WhatIf = { id: 'tried', name: 'Tried', changes: offered(id, ctx).changes ?? [] }
    expect(whatIf.changes.length, id).toBeGreaterThan(0)
    return simulate(ctx.graph, { ...ctx.scenario, whatIfs: [whatIf] }, { whatIf: whatIf.id })
  }

  it('3 works all hours: more gets done, and none of the waiting falls outside the hours', () => {
    const ctx = asked(OFFICE, stream(5 * DAY), 'reviewers', 'hours')
    const tried = trial(ctx, 'allHours')
    expect(ctx.run.stations.reviewers.waitedClosed).toBeGreaterThan(0)
    expect(tried.stations.reviewers.waitedClosed).toBe(0)
    expect(tried.totals.done).toBeGreaterThan(ctx.run.totals.done)
  })

  it('5 frees its place while it waits: the lead agent is busy for less of the time', () => {
    const ctx = asked(ASKS, stream(2 * DAY), 'lead', 'keepsPlace')
    const tried = trial(ctx, 'letGo')
    expect(tried.stations.lead.worked).toBeLessThan(ctx.run.stations.lead.worked)
    expect(tried.stations.lead.busy ?? 1).toBeLessThan(ctx.run.stations.lead.busy ?? 0)
  })

  it('6 sends one in ten to people, and asks one time in ten: under half the work reaches the bottleneck, and more gets done', () => {
    const byRouter = asked(routed(1), stream(DAY), 'reviewers', 'tooFew')
    const routedLess = trial(byRouter, 'sendLess')
    expect(routedLess.stations.reviewers.arrived).toBeLessThan(byRouter.run.stations.reviewers.arrived / 2)
    expect(routedLess.totals.done).toBeGreaterThan(byRouter.run.totals.done)
    // The reviewer is asked by agents that keep their place: what arrives there was held to what one reviewer answers.
    const byCall = asked(ASKED_EVERY_VISIT, stream(DAY), 'reviewer', 'tooFew')
    const askedLess = trial(byCall, 'sendLess')
    expect(askedLess.stations.reviewer.arrived).toBeLessThan(byCall.run.stations.reviewer.arrived / 2)
    expect(askedLess.totals.done).toBeGreaterThan(byCall.run.totals.done)
  })

  it('7 twice as fast: the bottleneck finishes more', () => {
    const ctx = asked(ONE_REVIEWER, stream(4 * HOUR), 'reviewer', 'tooFew')
    expect(trial(ctx, 'shorter').stations.reviewer.finished).toBeGreaterThan(ctx.run.stations.reviewer.finished)
  })

  it('8 catches twice as much: the check before the bottleneck catches more flawed work', () => {
    const ctx = asked(sentBack(0.3), stream(2 * DAY), 'reviewers', 'tooFew')
    expect(ctx.run.stations.ci.caught).toBeGreaterThan(0)
    expect(trial(ctx, 'catchBefore').stations.ci.caught).toBeGreaterThan(ctx.run.stations.ci.caught)
  })

  it('9 gives up after two laps: work comes to the bottleneck less often, and more of it fails, as the watch says', () => {
    const ctx = asked(round(8), stream(2 * DAY), 'reviewers', 'tooFew')
    const tried = trial(ctx, 'capLaps')
    expect(tried.stations.reviewers.arrived).toBeLessThan(ctx.run.stations.reviewers.arrived)
    expect(tried.totals.failed).toBeGreaterThan(ctx.run.totals.failed)
  })

  it('10 carries on after a crash: the pipeline spends less time for the same work', () => {
    const ctx = asked(crashes(), stream(DAY), 'ci', 'tooFew')
    const tried = trial(ctx, 'carryOn')
    expect(tried.stations.ci.worked / Math.max(1, tried.stations.ci.finished)).toBeLessThan(ctx.run.stations.ci.worked / Math.max(1, ctx.run.stations.ci.finished))
  })

  it('11 passes on one by one: nothing is held for a batch any more', () => {
    const ctx = asked(TRAIN, stream(2 * DAY), 'reviewers', 'tooFew')
    expect(ctx.run.stations.train.held).toBeGreaterThan(0)
    expect(trial(ctx, 'oneByOne').stations.train.held).toBe(0)
  })

  it('12 passes on in batches of twenty: one visit takes many, so more gets done', () => {
    const ctx = asked(inbox(false), stream(4 * HOUR), 'reviewer', 'tooFew', { seenAt: 'inbox' })
    const tried = trial(ctx, 'oneForMany')
    expect(tried.stations.inbox.held).toBeGreaterThan(0)
    expect(tried.totals.done).toBeGreaterThan(ctx.run.totals.done)
  })

  it('13 the timer at an hour: work is held there for far less, and the typical lead time falls', () => {
    const ctx = asked(timer(DAY), stream(3 * DAY), 'docs', 'onPurpose')
    const tried = trial(ctx, 'sooner')
    expect(tried.stations.docs.held).toBeLessThan(ctx.run.stations.docs.held)
    expect(tried.totals.leadTime?.typical ?? Infinity).toBeLessThan(ctx.run.totals.leadTime?.typical ?? 0)
  })
})

/* ---------------------------------------------------------- the examples that ship */

describe('on the examples that ship, with the bottleneck the chapter names', () => {
  const scenarioOf = (doc: ArchDocument, name: string): Scenario => {
    const found = scenariosOf(doc).find((one) => one.name === name)
    if (!found) throw new Error(`no scenario ${name}`)
    return found
  }

  it('"Review becomes the bottleneck", the busy week: what fits at Reviewers, in the chapter\'s words', () => {
    const doc = reviewBottleneck()
    const ctx = askedOf(doc, scenarioOf(doc, 'One pull request in a busy week'), 'n_reviewers', 'hours')
    const fits = MOST.filter((play) => !('not' in play.offer(ctx))).map((play) => play.id)
    expect(fits).toEqual(['allHours', 'sendLess', 'catchBefore'])
    const allHours = offered('allHours', ctx)
    expect(allHours.why).toBe('Its hours first: 72% of the waiting for Reviewers fell outside them. This is what the closed hours cost, not a plan for a person.')
    expect(allHours.changes).toEqual([{ target: { node: 'n_reviewers' }, set: { hours: 'always' } }])
    expect(allHours.usual).toBe(true)
    const sendLess = offered('sendLess', ctx)
    expect(sendLess.changes).toEqual([{ target: { node: 'n_router' }, set: { outcomes: { risky: 0.1, routine: 0.9 } } }])
    expect(sendLess.watch).toBe('Escaped, as a count and as a share of what was done: more done means more escaped. What Reviewers catches is a usual number.')
    expect(offered('catchBefore', ctx).at).toEqual({ node: 'n_ci' })
    expect(reason('letGo', ctx)).toBe('Nothing here asks a person and keeps its place.')
    expect(reason('capLaps', ctx)).toBe('No piece of work came to Reviewers more than 3 times.')
    expect(reason('shorter', ctx)).toBe('Too few at once is not what holds work up at Reviewers.')
  })

  it('the reference, "An approval that waits over a weekend": letting go is the example\'s own what-if, and said in its words', () => {
    const doc = agentPlatform()
    const sc = scenarioOf(doc, 'An approval that waits over a weekend')
    const ctx = askedOf(doc, sc, 'n_reviewer', 'hours', { none: 'keepsUp', limits: 'leadTime', seenAt: 'n_inbox' })
    const offer = offered('letGo', ctx)
    expect(offer.why).toBe('Lead agent keeps its place and a Cloud computer while it asks Inbox.')
    const own = (sc.whatIfs ?? []).find((whatIf) => whatIf.name === 'Free its place while it waits')
    expect(own).toBeDefined()
    expect(offer.changes).toEqual(own?.changes.map(({ target, set }) => ({ target, set })))
    // With that what-if on the stage it is so already.
    expect(reason('letGo', askedOf(doc, sc, 'n_reviewer', 'hours', { none: 'keepsUp', limits: 'leadTime', seenAt: 'n_inbox' }, { whatIf: own ?? null }))).toBe(ALREADY_IN_WHAT_IF)
  })

  /** What a thing to try is asked with in the view: the record of a scenario with one of its what-ifs or none, and the bottleneck `constraintOf` reads from it. */
  function byRuleOf(doc: ArchDocument, sc: Scenario, whatIf: WhatIf | null = null): PlayContext {
    const graph = readFactory(doc)
    const run = simulate(graph, sc, whatIf ? { whatIf: whatIf.id } : {})
    const reader = readRun(run, graph)
    const said = verdict(run, graph, reader)
    const constraint = constraintOf(run, graph, reader, said)
    return { run, graph, reader, doc, scenario: sc, whatIf, verdict: said, constraint, findings: findingsOf(run, graph, reader, { constraint }), tried: [], kept: [], adopted: null }
  }
  const whatIfOf = (sc: Scenario, name: string): WhatIf => {
    const found = (sc.whatIfs ?? []).find((one) => one.name === name)
    if (!found) throw new Error(`no what-if ${name}`)
    return found
  }

  it('"One visit for many" fits on no example where asks stand in the waiting place, with the bottleneck the rule itself names', () => {
    const grounds: Array<[() => ArchDocument, string, string | null]> = [
      [agentPlatform, 'Month-end close', 'Clients upload within the hour'],
      [emailsFiltered, 'Every email, filtered, answered', 'Free its place while it waits'],
      [alarmAtNight, 'An alarm at 2 a.m.', 'Nobody is on call at night'],
      [agentPlatform, 'Every email, then in batches', null],
    ]
    for (const [make, name, staged] of grounds) {
      const doc = make()
      const sc = scenarioOf(doc, name)
      const ctx = byRuleOf(doc, sc, staged === null ? null : whatIfOf(sc, staged))
      expect(reason('oneForMany', ctx), `${name} with ${staged ?? 'no what-if'}`).toMatch(/^What stands in .+ are asks, each for an answer of its own: one visit cannot take them together\.$/)
    }
  })

  it('the reference, "Month-end close" with the example\'s what-if on the stage: no change at the gate, whose visit is the ask the reviewer answers', () => {
    const doc = agentPlatform()
    const sc = scenarioOf(doc, 'Month-end close')
    const ctx = byRuleOf(doc, sc, whatIfOf(sc, 'Clients upload within the hour'))
    expect(ctx.constraint.at).toBe('n_reviewer')
    const offer = offered('catchBefore', ctx)
    expect(offer.why).toMatch(/^Reviewer caught \d+ flawed pieces of work\. A check in front would catch some before it costs a visit\.$/)
    expect(offer.makes).toBe('idea')
    expect(offer.changes).toBeUndefined()
    expect(offer.at).toEqual({ node: 'n_reviewer' })
    // The change it made there before, twice what the gate catches: the engine does nothing with it, the run is the same to the last number.
    const twice: WhatIf = { id: 'twice', name: 'Twice', changes: [{ target: { node: 'n_gate' }, set: { catches: 1 } }] }
    const asDrawn = simulate(ctx.graph, sc)
    expect(simulate(ctx.graph, { ...sc, whatIfs: [...(sc.whatIfs ?? []), twice] }, { whatIf: twice.id }).totals).toEqual(asDrawn.totals)
  })

  it('the reference, "Month-end close" as it ships: two waits of about one size, and "Open when work is waiting" is for the second, Reviewer', () => {
    const doc = agentPlatform()
    const ctx = byRuleOf(doc, scenarioOf(doc, 'Month-end close'))
    expect([ctx.constraint.at, ctx.constraint.also?.at, ctx.constraint.also?.kind]).toEqual(['n_wait', 'n_reviewer', 'hours'])
    const offer = offered('allHours', ctx)
    expect(offer.changes).toEqual([{ target: { node: 'n_reviewer' }, set: { hours: 'always' } }])
    expect(offer.why).toMatch(/^\d+% of the waiting for Reviewer fell outside its hours\. This is what the closed hours cost, not a plan for a person\.$/)
    // The timer's own thing to try stays the first wait's.
    expect(offered('sooner', ctx).at).toEqual({ node: 'n_wait' })
    // Tried, as this view's Try makes it: the typical lead time falls by about a day, and with it on the stage the thing is so already.
    const made: WhatIf = { id: 'w_all', name: 'Open when work is waiting', play: 'allHours', changes: offer.changes ?? [] }
    const sc: Scenario = { ...ctx.scenario, whatIfs: [...(ctx.scenario.whatIfs ?? []), made] }
    const staged = byRuleOf(doc, sc, made)
    expect((ctx.run.totals.leadTime?.typical ?? 0) - (staged.run.totals.leadTime?.typical ?? 0)).toBeGreaterThan(0.8 * DAY)
    expect(reason('allHours', staged)).toBe(ALREADY_IN_WHAT_IF)
    // "Cover the closed hours" is then for Reviewer, whose hours were opened, whatever the run on the stage names.
    const rows = [tried(null, NO_WHAT_IF, null, ctx), tried(made.id, made.name, 'allHours', staged)]
    expect(staged.constraint.at).toBe('n_wait')
    expect(offered('coverHours', { ...staged, tried: rows }).ask).toBe('Draw an on-call reviewer beside Reviewer who works all hours, and try it')
  })

  it('"An alarm at 2 a.m." with a what-if on the stage that only undoes what is drawn: putting it back is no thing to try', () => {
    const doc = alarmAtNight()
    const sc = scenarioOf(doc, 'An alarm at 2 a.m.')
    expect(reason('allHours', byRuleOf(doc, sc, whatIfOf(sc, 'Nobody is on call at night')))).toBe(ALREADY_DRAWN)
    expect(reason('letGo', byRuleOf(doc, sc, whatIfOf(sc, 'Keeps its sandbox while it waits')))).toBe(ALREADY_DRAWN)
  })

  it('the reference, "Month-end close": the timer at an hour', () => {
    const doc = agentPlatform()
    const ctx = askedOf(doc, scenarioOf(doc, 'Month-end close'), 'n_wait', 'onPurpose', { none: 'keepsUp', limits: 'leadTime', rule: true })
    const offer = offered('sooner', ctx)
    expect(offer.why).toBe('Wait for documents keeps each piece of work 1 day. See what an hour would do.')
    expect(offer.changes).toEqual([{ target: { node: 'n_wait' }, set: { takes: 3600 } }])
    expect(offer.usual).toBe(true)
  })
})

/* ------------------------------------------- a what-if that holds exactly a thing's changes */

describe('a what-if holds exactly the changes of a thing to try (holdsExactly, T5.4)', () => {
  const hours: ScenarioChange = { target: { node: 'reviewers' }, set: { hours: 'always' } }
  const three: ScenarioChange = { target: { node: 'reviewers' }, set: { workers: 3 } }
  const letsGo: ScenarioChange = { target: { edge: 'ask' }, set: { parks: true } }

  it('the same shapes and connectors, each with the same numbers, in any order', () => {
    expect(holdsExactly([hours], [{ target: { node: 'reviewers' }, set: { hours: 'always' } }])).toBe(true)
    expect(holdsExactly([letsGo, hours], [hours, letsGo])).toBe(true)
    // A number left unsaid is not set, and a shape of the root diagram may say so or not.
    const unsaid = { target: { node: 'reviewers', diagram: undefined }, set: { hours: 'always', workers: undefined } } as unknown as ScenarioChange
    expect(holdsExactly([unsaid], [hours])).toBe(true)
  })

  it('not the same number set otherwise, another shape, a connector of that name, one change of two, one more, or none', () => {
    // "Six reviewers" is not one more at once.
    expect(holdsExactly([{ target: { node: 'reviewers' }, set: { workers: 6 } }], [three])).toBe(false)
    expect(holdsExactly([{ target: { node: 'agents' }, set: { workers: 3 } }], [three])).toBe(false)
    expect(holdsExactly([{ target: { edge: 'reviewers' }, set: { parks: true } }], [{ target: { node: 'reviewers' }, set: { parks: true } } as unknown as ScenarioChange])).toBe(false)
    expect(holdsExactly([hours], [hours, letsGo])).toBe(false)
    expect(holdsExactly([hours, letsGo], [hours])).toBe(false)
    expect(holdsExactly([{ target: { node: 'reviewers' }, set: { hours: 'always', workers: 3 } }], [hours])).toBe(false)
    expect(holdsExactly([], [])).toBe(false)
  })
})

/* ----------------------- its own change in force, and the bottleneck moved or named no longer */

describe('a thing to try whose own change is in force says so (T5.2), whatever the run on the stage names now', () => {
  /** What a thing to try is asked with in the view: the record of a drawing and a scenario with one of its what-ifs or none, and the bottleneck `constraintOf` reads from it. */
  function ruledOf(doc: ArchDocument, sc: Scenario, whatIf: WhatIf | null = null, extra: Partial<PlayContext> = {}): PlayContext {
    const graph = readFactory(doc)
    const run = simulate(graph, sc, whatIf ? { whatIf: whatIf.id } : {})
    const reader = readRun(run, graph)
    const said = verdict(run, graph, reader)
    const constraint = constraintOf(run, graph, reader, said)
    return { run, graph, reader, doc, scenario: sc, whatIf, verdict: said, constraint, findings: findingsOf(run, graph, reader, { constraint }), tried: [], kept: [], adopted: null, ...extra }
  }
  const ruled = (drawing: Drawing, sc: Scenario, whatIf: WhatIf | null = null, extra: Partial<PlayContext> = {}): PlayContext => ruledOf(factoryDoc(drawing.shapes, drawing.connectors), sc, whatIf, extra)
  const scenarioOf = (doc: ArchDocument, name: string): Scenario => {
    const found = scenariosOf(doc).find((one) => one.name === name)
    if (!found) throw new Error(`no scenario ${name}`)
    return found
  }

  /** A clerk in office hours behind an inbox, a request every four hours: it keeps up, and most of the waiting is for the clerk's hours. */
  const CLERK: Drawing = {
    shapes: [
      { id: 'requests', label: 'Requests', role: 'source', by: 'system', makes: 'task', every: 4 * HOUR },
      { id: 'agent', label: 'Drafting agent', by: 'agent', workers: 4, takes: 600 },
      { id: 'inbox', label: 'Inbox', role: 'wait' },
      { id: 'clerk', label: 'Clerk', by: 'person', workers: 1, takes: 600, hours: 'office' },
      { id: 'done', label: 'Done' },
    ],
    connectors: [
      { id: 'a', from: 'requests', to: 'agent' },
      { id: 'b', from: 'agent', to: 'inbox' },
      { id: 'c', from: 'inbox', to: 'clerk' },
      { id: 'd', from: 'clerk', to: 'done' },
    ],
  }
  const OPEN: WhatIf = { id: 'open', name: 'Open when work is waiting', play: 'allHours', changes: [{ target: { node: 'clerk' }, set: { hours: 'always' } }] }

  it('4 Cover the closed hours fits where the opened hours leave no wait a tenth of the lead time: on the stage, back on "No what-if", and after the keep', () => {
    const sc = stream(3 * DAY, { whatIfs: [OPEN] })
    const drawn = ruled(CLERK, sc)
    expect([drawn.constraint.none, drawn.constraint.at, drawn.constraint.kind]).toEqual(['keepsUp', 'clerk', 'hours'])
    expect(offered('allHours', drawn).changes).toEqual(OPEN.changes)
    // With those hours open no wait is a tenth of the lead time: the rule names no shape at all.
    const staged = ruled(CLERK, sc, OPEN)
    expect([staged.constraint.none, staged.constraint.at]).toEqual(['keepsUp', null])
    expect((staged.run.totals.leadTime?.typical ?? 0) * 2).toBeLessThan(drawn.run.totals.leadTime?.typical ?? 0)
    const rows = [tried(null, NO_WHAT_IF, null, drawn), tried(OPEN.id, OPEN.name, 'allHours', staged)]
    const ask = 'Draw an on-call reviewer beside Clerk who works all hours, and try it'
    const onStage = offered('coverHours', { ...staged, tried: rows })
    expect(onStage.at).toEqual({ node: 'clerk' })
    expect(onStage.ask).toBe(ask)
    expect(offered('coverHours', { ...drawn, tried: rows }).ask).toBe(ask)
    // After "Keep this change and look for the next bottleneck": the change is the scenario's own, and the store noted the keep (for no shape: none was named with it on the stage).
    const kept = [{ play: 'allHours', for: null, ground: groundOf({ changes: OPEN.changes }) }]
    const round = ruled(CLERK, stream(3 * DAY, { changes: OPEN.changes }), null, { kept })
    expect(round.constraint.at).toBeNull()
    const after = offered('coverHours', round)
    expect(after.at).toEqual({ node: 'clerk' })
    expect(after.ask).toBe(ask)
    // Not tried and nothing kept, with no shape named: there is nobody to cover for.
    expect(reason('coverHours', staged)).toBe('No wait is a tenth of the lead time.')
    // A keep that opened no hours (the number of its what-if was changed before it was kept), and no shape is named: the same.
    const other = [{ target: { node: 'clerk' }, set: { workers: 2 } }]
    const odd = asked(CLERK, stream(3 * DAY, { changes: other }), null, null, { none: 'keepsUp' }, { kept: [{ play: 'allHours', for: null, ground: groundOf({ changes: other }) }] })
    expect(reason('coverHours', odd)).toBe('No wait is a tenth of the lead time.')
    // Tried, and it gained nothing: that is the reason, named or not.
    const same = [tried(null, NO_WHAT_IF, null, staged), tried(OPEN.id, OPEN.name, 'allHours', staged)]
    expect(reason('coverHours', { ...staged, tried: same })).toBe('"Open when work is waiting" was tried and gained nothing.')
  })

  it('3 Open when work is waiting: already in force where its own hours are open and no shape is named any more, in the what-if and after the keep', () => {
    const sc = stream(3 * DAY, { whatIfs: [OPEN] })
    const staged = ruled(CLERK, sc, OPEN)
    expect(staged.constraint.at).toBeNull()
    expect(reason('allHours', staged)).toBe(ALREADY_IN_WHAT_IF)
    // The same of a what-if nobody marked: Simulate's own Try makes one.
    const bare: WhatIf = { id: 'bare', name: 'Clerk: works all hours', changes: OPEN.changes }
    expect(reason('allHours', ruled(CLERK, stream(3 * DAY, { whatIfs: [bare] }), bare))).toBe(ALREADY_IN_WHAT_IF)
    // Kept: the scenario's own change, noted by the view's store.
    const kept = [{ play: 'allHours', for: null, ground: groundOf({ changes: OPEN.changes }) }]
    expect(reason('allHours', ruled(CLERK, stream(3 * DAY, { changes: OPEN.changes }), null, { kept }))).toBe(ALREADY_IN_SCENARIO)
    // A keep that was undone says nothing: the scenario is as drawn again, and the thing fits.
    expect(offered('allHours', ruled(CLERK, stream(3 * DAY), null, { kept })).changes).toEqual(OPEN.changes)
    // A reason that already says where the number is set is kept: here the what-if on the stage sets it, on top of the keep.
    const again: WhatIf = { id: 'again', name: 'Reviewers: works all hours', changes: ALL_HOURS.changes }
    const keptHours = [{ play: 'allHours', for: 'reviewers', ground: groundOf({ changes: ALL_HOURS.changes }) }]
    const both = asked(OFFICE, stream(5 * DAY, { changes: ALL_HOURS.changes, whatIfs: [again] }), 'reviewers', 'tooFew', {}, { whatIf: again, kept: keptHours })
    expect(reason('allHours', both)).toBe(ALREADY_IN_WHAT_IF)
  })

  it('13 Ask for it sooner: that its what-if already has this on "Month-end close" with "Clients upload within the hour" on the stage, where most of the waiting is for Reviewer now', () => {
    const doc = agentPlatform()
    const sc = scenarioOf(doc, 'Month-end close')
    const own = (sc.whatIfs ?? []).find((one) => one.name === 'Clients upload within the hour')
    if (!own) throw new Error('the example has no such what-if')
    expect(own.play).toBe('sooner')
    const staged = ruledOf(doc, sc, own)
    expect(staged.constraint.at).toBe('n_reviewer')
    expect(reason('sooner', staged)).toBe(ALREADY_IN_WHAT_IF)
    // The same of a what-if nobody marked that sets the timer at an hour.
    const bare: WhatIf = { id: own.id, name: own.name, changes: own.changes }
    expect(reason('sooner', { ...staged, whatIf: bare })).toBe(ALREADY_IN_WHAT_IF)
    // With no what-if on the stage and Reviewer handed in as the shape most of the waiting is for, no timer is at an hour: the run's own reason.
    const atReviewer = { none: 'keepsUp' as const, limits: 'leadTime' as const, seenAt: 'n_inbox' }
    expect(reason('sooner', askedOf(doc, sc, 'n_reviewer', 'hours', atReviewer))).toBe('No timer holds work at Reviewer.')
    // A what-if that keeps the work two hours has not set the timer at an hour.
    const twoHours: WhatIf = { id: 'two-hours', name: 'Clients upload within two hours', changes: [{ target: { node: 'n_wait' }, set: { takes: 2 * HOUR } }] }
    expect(reason('sooner', askedOf(doc, { ...sc, whatIfs: [...(sc.whatIfs ?? []), twoHours] }, 'n_reviewer', 'hours', atReviewer, { whatIf: twoHours }))).toBe('No timer holds work at Reviewer.')
    // Nor has one that shortens a timer of half an hour: that timer was never this thing's to change.
    const tenMinutes: WhatIf = { id: 'ten', name: 'Ten minutes', changes: [{ target: { node: 'docs' }, set: { takes: 600 } }] }
    expect(reason('sooner', asked(timer(1800), stream(3 * DAY, { whatIfs: [tenMinutes] }), 'clerk', 'tooFew', {}, { whatIf: tenMinutes }))).toBe('No timer holds work at Clerk.')
  })

  it('11 One by one at it: already in force where the what-if on the stage, or the scenario, passes the batch on one by one', () => {
    const set = { gathers: 0, patience: 0 }
    const marked: WhatIf = { id: 'one', name: 'One by one at it', play: 'oneByOne', changes: [{ target: { node: 'train' }, set }] }
    const bare: WhatIf = { id: 'one', name: 'Release train: one by one', changes: marked.changes }
    for (const whatIf of [marked, bare]) {
      const ctx = asked(TRAIN, stream(2 * DAY, { whatIfs: [whatIf] }), 'reviewers', 'tooFew', {}, { whatIf })
      expect(ctx.run.stations.train.held).toBe(0)
      expect(reason('oneByOne', ctx), whatIf.name).toBe(ALREADY_IN_WHAT_IF)
    }
    expect(reason('oneByOne', asked(TRAIN, stream(2 * DAY, { changes: marked.changes }), 'reviewers', 'tooFew'))).toBe(ALREADY_IN_SCENARIO)
    // A shape that never gathered a batch is not "drawn so": nothing here was this thing's to change.
    expect(reason('oneByOne', asked(withShape(TRAIN, 'train', { gathers: 0, patience: 0 }), stream(2 * DAY), 'reviewers', 'tooFew'))).toBe('No shape just before Reviewers gathers a batch.')
  })

  it('9 A cap on laps: already in force where the what-if on the stage, or the drawing, gives up after two laps', () => {
    const marked: WhatIf = { id: 'cap', name: 'A cap on laps', play: 'capLaps', changes: [{ target: { node: 'agents' }, set: { laps: 2 } }] }
    const bare: WhatIf = { id: 'cap', name: 'Coding agents: 2 laps', changes: marked.changes }
    const open = asked(round(8), stream(2 * DAY), 'reviewers', 'tooFew')
    expect(offered('capLaps', open).changes).toEqual(marked.changes)
    for (const whatIf of [marked, bare]) {
      const ctx = asked(round(8), stream(2 * DAY, { whatIfs: [whatIf] }), 'reviewers', 'tooFew', {}, { whatIf })
      expect(reason('capLaps', ctx), whatIf.name).toBe(ALREADY_IN_WHAT_IF)
    }
    expect(reason('capLaps', asked(round(8), stream(2 * DAY, { changes: marked.changes }), 'reviewers', 'tooFew'))).toBe(ALREADY_IN_SCENARIO)
    const drawn = asked(round(2), stream(2 * DAY), 'reviewers', 'tooFew')
    expect(drawn.findings.some((finding) => finding.code === 'wentRound')).toBe(true)
    expect(reason('capLaps', drawn)).toBe(ALREADY_DRAWN)
  })

  it('6 Send it only what needs it, on the busy week: with its own what-if on the stage the line stands elsewhere, and the thing says that its what-if already has this', () => {
    const doc = reviewBottleneck()
    const sc = scenarioOf(doc, 'One pull request in a busy week')
    const drawn = ruledOf(doc, sc)
    expect(drawn.constraint.at).toBe('n_reviewers')
    const changes = offered('sendLess', drawn).changes ?? []
    expect(changes).toEqual([{ target: { node: 'n_router' }, set: { outcomes: { risky: 0.1, routine: 0.9 } } }])
    const made: WhatIf = { id: 'w_less', name: 'Send it only what needs it', play: 'sendLess', changes }
    const staged = ruledOf(doc, { ...sc, whatIfs: [...(sc.whatIfs ?? []), made] }, made)
    expect(staged.constraint.at).not.toBe('n_reviewers')
    expect(reason('sendLess', staged)).toBe(ALREADY_IN_WHAT_IF)
    // A what-if another thing to try made is not this one's: the reason is the run's.
    expect(reason('sendLess', { ...staged, whatIf: { ...made, play: 'oneMore' } })).toMatch(/^No router stands just before .+, and no call to it is made in every visit\.$/)
    // Kept, and the store noted it: the scenario's own.
    const kept = [{ play: 'sendLess', for: 'n_reviewers', ground: groundOf({ changes: [...(sc.changes ?? []), ...changes] }) }]
    const round = ruledOf(doc, { ...sc, changes: [...(sc.changes ?? []), ...changes] }, null, { kept })
    expect(round.constraint.at).not.toBe('n_reviewers')
    expect(reason('sendLess', round)).toBe(ALREADY_IN_SCENARIO)
    // A thing that still fits on the stage is offered all the same: the mark changes no offer.
    expect(offered('allHours', { ...drawn, whatIf: { ...made, play: 'allHours', changes: [] } }).changes).toEqual([{ target: { node: 'n_reviewers' }, set: { hours: 'always' } }])
  })

  it('13 Ask for it sooner is for the second of two waits of about one size, where that one is the timer', () => {
    // A timer in front of an inbox that a reviewer in office hours serves: the reviewer's hours named first, the timer beside it.
    const base = inbox(false)
    const drawing: Drawing = {
      shapes: [...base.shapes.map((shape) => (shape.id === 'reviewer' ? { ...shape, hours: 'office' as const, takes: 600 } : shape.id === 'tickets' ? { ...shape, every: 3600 } : shape)), { id: 'docs', label: 'Wait for documents', role: 'wait', takes: 6 * HOUR }],
      connectors: [{ id: 'to-docs', from: 'tickets', to: 'docs' }, { id: 'docs-out', from: 'docs', to: 'inbox' }, { id: 'to-review', from: 'inbox', to: 'reviewer' }],
    }
    const both = { none: 'keepsUp' as const, limits: 'leadTime' as const, seenAt: 'inbox', also: { at: 'docs', kind: 'onPurpose' as const, share: 0.4 } }
    const ctx = asked(drawing, stream(3 * DAY), 'reviewer', 'hours', both)
    expect(offered('sooner', ctx)).toEqual({
      why: 'Wait for documents keeps each piece of work 6 h. See what an hour would do.',
      watch: 'The next wait in line: what stood behind it stands somewhere else now.',
      usual: false,
      at: { node: 'docs' },
      makes: 'whatIf',
      button: 'Try: the timer at an hour',
      changes: [{ target: { node: 'docs' }, set: { takes: 3600 } }],
      ask: 'Ask for it at the start, beside the work',
    })
    // The first wait keeps its own thing to try.
    expect(offered('allHours', ctx).at).toEqual({ node: 'reviewer' })
    // With no second wait named, with a second that is no wait on purpose, and with one that is a batch: the first one's reason.
    expect(reason('sooner', asked(drawing, stream(3 * DAY), 'reviewer', 'hours', { ...both, also: null }))).toBe('No timer holds work at Reviewer.')
    expect(reason('sooner', asked(drawing, stream(3 * DAY), 'reviewer', 'hours', { ...both, also: { at: 'docs', kind: 'tooFew', share: 0.4 } }))).toBe('No timer holds work at Reviewer.')
    const batch = withShape(drawing, 'docs', { takes: 0, gathers: 20, patience: 6 * HOUR })
    expect(reason('sooner', asked(batch, stream(3 * DAY), 'reviewer', 'hours', both))).toBe('No timer holds work at Reviewer.')
    // A second timer of an hour or less has nothing to ask sooner.
    expect(reason('sooner', asked(withShape(drawing, 'docs', { takes: 1800 }), stream(3 * DAY), 'reviewer', 'hours', both))).toBe('No timer holds work at Reviewer.')
  })

  it('13 on the reference, "Month-end close" with the timer at 20 hours: Reviewer is named first, and both waits have a thing to try', () => {
    const doc = agentPlatform()
    const sc = scenarioOf(doc, 'Month-end close')
    const shorter: Scenario = { ...sc, changes: [...(sc.changes ?? []), { target: { node: 'n_wait' }, set: { takes: 20 * HOUR } }] }
    const ctx = ruledOf(doc, shorter)
    expect([ctx.constraint.at, ctx.constraint.kind, ctx.constraint.also?.at, ctx.constraint.also?.kind]).toEqual(['n_reviewer', 'hours', 'n_wait', 'onPurpose'])
    const offer = offered('sooner', ctx)
    expect(offer.at).toEqual({ node: 'n_wait' })
    expect(offer.why).toBe('Wait for documents keeps each piece of work 20 h. See what an hour would do.')
    expect(offer.changes).toEqual([{ target: { node: 'n_wait' }, set: { takes: 3600 } }])
    expect(offered('allHours', ctx).at).toEqual({ node: 'n_reviewer' })
    // Tried as this view's Try makes it: the typical lead time falls, and with it on the stage the thing is so already.
    const made: WhatIf = { id: 'w_sooner', name: 'Ask for it sooner', play: 'sooner', changes: offer.changes ?? [] }
    const staged = ruledOf(doc, { ...shorter, whatIfs: [...(shorter.whatIfs ?? []), made] }, made)
    expect((ctx.run.totals.leadTime?.typical ?? 0) - (staged.run.totals.leadTime?.typical ?? 0)).toBeGreaterThan(8 * HOUR)
    expect(reason('sooner', staged)).toBe(ALREADY_IN_WHAT_IF)
  })
})
