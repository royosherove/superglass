import { describe, expect, it } from 'vitest'
import { factoryOf, hasLoad } from '../../model/factory'
import type { ArchDocument, Scenario, ScenarioChange, ScenarioCheck, StationId, WhatIf } from '../../model/types'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { alarmAtNight } from '../../samples/factory/alarmAtNight'
import { emailsFiltered } from '../../samples/factory/emailsFiltered'
import { lineToFinish } from '../../samples/factory/lineToFinish'
import { reviewBottleneck } from '../../samples/factory/reviewBottleneck'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { readFactory, readRun, simulate, summarize } from '../engine'
import type { FactoryGraph } from '../engine'
import { findingsOf } from '../findings'
import { verdict, verdictText } from '../simulate'
import { changedShape, constraintOf, groundOf } from '../waits'
import type { TriedRun } from '../waits'
import { inHand, playsFor } from './plays'
import { ADD } from './plays/add'
import { AGAIN, NO_GAIN_YET } from './plays/again'
import { PUSH_NAME } from './plays/find'
import { PUT_IN_THE_CHAT } from './plays/most'
import { PACE } from './plays/pace'
import { alreadySo } from './plays/reads'
import { gained, proofAsks, shownBy } from './proof'
import { triedRows } from './tried'
import type { Kept, Offer, PlayContext, Tried } from './types'

/**
 * Rows 14 to 30 of the playbook, `inHand`, `proofAsks` and `shownBy` on the examples as they ship, asked as the
 * view asks them: with the bottleneck the rule names (`constraintOf`, Simulate's verdict handed in) and the
 * findings of the run with that bottleneck (ai-factory-toc.md, T5.3, T5.5, T3.3 and T4.1). The tests beside each
 * list hold a thing to try to its own row on a small factory with the bottleneck written out; these hold what a
 * person meets on the drawings the product ships. Figures are the engine's, run 1: they move with an example
 * or with the engine's numbers, and with nothing else.
 */

const EXAMPLES: Record<string, () => ArchDocument> = {
  'Review becomes the bottleneck': reviewBottleneck,
  'A ticket becomes a merged pull request': ticketToPullRequest,
  'Emails filtered': emailsFiltered,
  'Alarm at night': alarmAtNight,
  'Agent platform 2027': agentPlatform,
  'The line to the finish': lineToFinish,
}

const MINE = [...PACE, ...ADD, ...AGAIN]

interface Asked {
  /** A what-if of the scenario on the stage, by its name. */
  whatIf?: string
  /** The scenario's own changes and what it expects, in place of what it ships with. */
  changes?: ScenarioChange[]
  expects?: ScenarioCheck[]
  kept?: Kept[]
  adopted?: string
  tried?: (ctx: PlayContext) => Tried[]
}

const docs = new Map<string, { doc: ArchDocument; graph: FactoryGraph }>()
const asked = new Map<string, PlayContext>()

function drawingOf(example: string): { doc: ArchDocument; graph: FactoryGraph } {
  let known = docs.get(example)
  if (!known) {
    const doc = EXAMPLES[example]()
    known = { doc, graph: readFactory(doc) }
    docs.set(example, known)
  }
  return known
}

/** What a thing to try is asked with on a ground that ships: the load's record, Simulate's verdict, the rule's bottleneck, the findings with it. */
function on(example: string, scenarioName: string, options: Asked = {}): PlayContext {
  const plain = options.changes === undefined && options.expects === undefined && options.kept === undefined && options.adopted === undefined && options.tried === undefined
  const key = `${example} | ${scenarioName} | ${options.whatIf ?? ''}`
  const known = plain ? asked.get(key) : undefined
  if (known) return known
  const { doc, graph } = drawingOf(example)
  const shipped = factoryOf(doc).scenarios.find((one) => one.name === scenarioName)
  if (!shipped) throw new Error(`"${example}" ships no scenario "${scenarioName}"`)
  const scenario: Scenario = { ...shipped, ...(options.changes ? { changes: options.changes } : {}), ...(options.expects ? { expects: options.expects } : {}) }
  const whatIf: WhatIf | null = options.whatIf === undefined ? null : ((scenario.whatIfs ?? []).find((one) => one.name === options.whatIf) ?? null)
  if (options.whatIf !== undefined && !whatIf) throw new Error(`"${scenarioName}" ships no what-if "${options.whatIf}"`)
  const run = simulate(graph, scenario, whatIf ? { part: 'load', whatIf: whatIf.id } : { part: 'load' })
  const reader = readRun(run, graph)
  const said = verdict(run, graph, reader)
  const constraint = constraintOf(run, graph, reader, said)
  const ctx: PlayContext = { run, graph, reader, doc, scenario, whatIf, verdict: said, constraint, findings: findingsOf(run, graph, reader, { constraint }), tried: [], kept: options.kept ?? [], adopted: options.adopted ?? null }
  const whole = options.tried ? { ...ctx, tried: options.tried(ctx) } : ctx
  if (plain) asked.set(key, whole)
  return whole
}

/** Every ground that ships with a load: each scenario with no what-if on the stage, and with each of its own. */
function grounds(): Array<{ title: string; ctx: PlayContext }> {
  const out: Array<{ title: string; ctx: PlayContext }> = []
  for (const example of Object.keys(EXAMPLES)) {
    for (const scenario of factoryOf(drawingOf(example).doc).scenarios) {
      if (!hasLoad(scenario)) continue
      out.push({ title: `${example} · ${scenario.name}`, ctx: on(example, scenario.name) })
      for (const whatIf of scenario.whatIfs ?? []) out.push({ title: `${example} · ${scenario.name} · ${whatIf.name}`, ctx: on(example, scenario.name, { whatIf: whatIf.name }) })
    }
  }
  return out
}

const REVIEW = 'Review becomes the bottleneck'
const WEEK = 'One pull request in a busy week'
const TICKET = 'A ticket becomes a merged pull request'
const PLATFORM = 'Agent platform 2027'
const MAIL = 'Every email, then in batches'
const THOUSAND = 'A thousand agents on a hundred computers'

const offerOf = (ctx: PlayContext, id: string): Offer | null => playsFor(ctx).find((one) => one.play.id === id)?.offer ?? null
const notOf = (ctx: PlayContext, id: string): string | null => playsFor(ctx).find((one) => one.play.id === id)?.not ?? null
const idOf = (ctx: PlayContext, label: string): StationId => {
  const found = [...ctx.graph.stations.values()].find((one) => one.label === label)
  if (!found) throw new Error(`no shape is called ${label}`)
  return found.id
}
const labelOf = (ctx: PlayContext, id: StationId | null | undefined): string | null => (id === null || id === undefined ? null : (ctx.graph.stations.get(id)?.label ?? id))

describe('on every ground that ships, with the bottleneck the rule names', () => {
  const all = grounds()

  it('there are grounds to ask: every example, each scenario with a load, with no what-if and with each of its own', () => {
    expect(all.length).toBeGreaterThanOrEqual(30)
    expect(new Set(all.map((one) => one.title.split(' · ')[0])).size).toBeGreaterThanOrEqual(5)
  })

  it('answers each of rows 14 to 30 with an offer or one sentence of why not, and an offer has what its button makes', () => {
    const banned = /\b(play|plays|constraint|throughput|utili[sz]ation|idle|station|queue)\b/i
    for (const { title, ctx } of all) {
      const rows = playsFor(ctx)
      expect(rows, title).toHaveLength(30)
      for (const row of rows.filter((one) => MINE.includes(one.play))) {
        const where = `${title} · ${row.play.id}`
        expect(row.offer === null, where).toBe(row.not !== null)
        if (row.not !== null) {
          expect(row.not, where).toMatch(/^[A-Z“"].*\.$/s)
          expect(row.not, where).not.toMatch(banned)
          continue
        }
        const offer = row.offer as Offer
        expect(offer.why, where).toMatch(/^[A-Z0-9].*\.$/s)
        expect([offer.why, offer.watch, offer.button, offer.ask ?? ''].join(' | '), where).not.toMatch(banned)
        expect(offer.why, where).not.toMatch(/NaN|undefined|Infinity/)
        // What it is offered at is a shape or a connector of this drawing.
        const at = offer.at
        expect('node' in at ? [...ctx.graph.stations.values()].some((one) => one.nodeId === at.node) : [...ctx.graph.links.values()].some((one) => one.edgeId === at.edge), where).toBe(true)
        if (offer.makes === 'whatIf') {
          expect(offer.button, where).toMatch(/^Try: /)
          expect(offer.changes?.length ?? 0, where).toBeGreaterThan(0)
          // T5.2: it is not offered when its change is in force already.
          expect(alreadySo(ctx, offer.changes ?? []), where).toBeNull()
        } else if (offer.makes === 'expectation') {
          expect(offer.button, where).toBe('Expect it')
          expect(offer.check, where).toBeDefined()
          expect(ctx.scenario.expects.some((check) => check.measure === offer.check?.measure && JSON.stringify(check.at) === JSON.stringify(offer.check?.at)), where).toBe(false)
        } else {
          expect(offer.makes, where).toBe('idea')
          expect(offer.button, where).toBe(PUT_IN_THE_CHAT)
          expect((offer.ask ?? '').length, where).toBeGreaterThan(10)
        }
      }
    }
  })

  it('has in hand a thing to try that fits there and was not tried, under its own heading; the push first where it fits', () => {
    for (const { title, ctx } of all) {
      const hand = inHand(ctx, [])
      const rows = playsFor(ctx)
      if (hand.play === null) {
        // Nothing in hand: no shape is named, or nothing fits under 2 to 5.
        expect(ctx.constraint.at === null || rows.every((one) => one.play.of === 1 || one.offer === null), title).toBe(true)
        continue
      }
      const row = rows.find((one) => one.play.id === hand.play)
      expect(row?.offer, title).not.toBeNull()
      expect(row?.play.of, title).toBe(hand.of)
      const push = rows.find((one) => one.play.id === 'push')
      if (push?.offer) expect(hand, title).toEqual({ of: 1, play: 'push' })
      // Where "Prove it" has nothing to try, the thing of the bottleneck's kind comes first: a budget's.
      else if (ctx.constraint.none === null && proofAsks(ctx.constraint, ctx.graph, ctx.scenario, ctx.whatIf).length === 0 && hand.play === 'budget') expect(ctx.constraint.kind, title).toBe('budget')
      // Nothing under an earlier heading of 2 to 4 fits: 4, which costs money, comes after 2 and 3.
      else expect(rows.filter((one) => one.play.of > 1 && one.play.of < hand.of && one.offer !== null).map((one) => one.play.id), title).toEqual([])
    }
  })

  it('lists eight trials at most, each one change on top of the number in force, the bottleneck’s own first, no shape twice but the bottleneck', () => {
    for (const { title, ctx } of all) {
      const c = ctx.constraint
      const asks = proofAsks(c, ctx.graph, ctx.scenario, ctx.whatIf, ctx.run.stations)
      expect(asks.length, title).toBeLessThanOrEqual(8)
      if (c.at === null) expect(asks, title).toEqual([])
      // The bottleneck's own lever comes first and is a thing to try's what-if; the only other one that is, is the
      // lever of the second of two waits of about one size, another thing to try, at that shape.
      const levers = asks.filter((ask) => ask.play !== null)
      if (asks.length > 0) expect(asks[0].play, title).not.toBeNull()
      expect(levers.length, title).toBeLessThanOrEqual(c.also === null ? 1 : 2)
      if (levers.length === 2) expect([levers[1].at, levers[1].play === levers[0].play], title).toEqual([c.also?.at, false])
      expect(new Set(asks.map((ask) => ask.name)).size, title).toBe(asks.length)
      const others = asks.filter((ask) => ask.play === null)
      expect(new Set(others.map((ask) => ask.at)).size, title).toBe(others.length)
      for (const ask of asks) {
        expect(ask.changes, `${title} · ${ask.name}`).toHaveLength(1)
        expect(alreadySo(ctx, ask.changes), `${title} · ${ask.name}`).toBeNull()
        if (ask.play === null) expect(ask.name, title).toMatch(/^Trial: /)
      }
      // Its own lever and one more at once there come before every other shape; then the second line.
      const first = asks.findIndex((ask) => ask.at !== c.at)
      if (first >= 0) expect(asks.slice(first).every((ask) => ask.at !== c.at), title).toBe(true)
      if (first >= 0 && c.second !== null && asks.some((ask) => ask.at === c.second)) expect(asks[first].at, title).toBe(c.second)
    }
  })

  it('fits nowhere on what ships: a batch or a timer after the bottleneck, a join, and a shape that takes several kinds with a long tail', () => {
    // The three are held on small factories beside their lists. When an example gains a ground where one of them
    // fits, this turns: pin that offer below, word for word, and take the id out of this list.
    const fits = (id: string): string[] => all.filter(({ ctx }) => offerOf(ctx, id) !== null).map((one) => one.title)
    for (const id of ['passOn', 'slowestPart', 'fastLane']) expect(fits(id), id).toEqual([])
    // "Guard the gain" fits on none as it ships either, for another reason: nothing was kept yet (it is pinned below, after a keep).
    expect(fits('guard')).toEqual([])
    // Each of the other thirteen fits on a ground that ships (they are pinned below).
    for (const play of MINE) if (!['passOn', 'slowestPart', 'fastLane', 'guard'].includes(play.id)) expect(fits(play.id).length, play.id).toBeGreaterThan(0)
  })
})

describe('"Review becomes the bottleneck", the busy week, with the rule as it stands', () => {
  it('says of rows 14 to 30 what it says with the bottleneck of T4.1’s table written out: the rule names that one', () => {
    const ctx = on(REVIEW, WEEK)
    expect(verdictText(ctx.verdict)).toBe('Falls behind at Reviewers: 4.6 an hour arrive there, 1.2 an hour leave.')
    expect([ctx.constraint.none, labelOf(ctx, ctx.constraint.at), ctx.constraint.kind, labelOf(ctx, ctx.constraint.second), ctx.constraint.limits]).toEqual([null, 'Reviewers', 'hours', 'Coding agents', 'done'])
    const mine = playsFor(ctx).filter((one) => MINE.includes(one.play))
    expect(mine.map((one) => [one.play.id, one.offer ? one.offer.button : one.not])).toEqual([
      ['startLess', 'Try: 2 at once at Coding agents'],
      ['takeIn', 'Try: New ticket sends every 38 min'],
      ['passOn', 'No batch and no timer after Reviewers holds work for 10% of the lead time.'],
      ['spendLess', 'No shape that costs by the hour has room here.'],
      ['gauge', 'This scenario already expects Longest wait at Reviewers under 2 days.'],
      ['machinesFirst', 'Reviewers uses no machines.'],
      ['oldestFirst', 'The slow lead time is under 3 times the typical one.'],
      ['oneMore', 'Try: one more at once'],
      ['slowestPart', 'Reviewers waits for no parts, and no join waits for a part from it.'],
      ['machines', 'Reviewers lends no machines and was never held for one.'],
      ['modelLimit', 'Reviewers is no model.'],
      ['buyTime', 'Reviewers is not worked by an agent.'],
      ['budget', 'Most of the work does not fail over a budget in this run.'],
      ['takeOut', 'Reviewers caught 13 of 145: 5% or more.'],
      ['fastLane', 'Reviewers takes one kind of work.'],
      ['oldRules', 'No change of this scenario lowers a number where the factory is held back now.'],
      ['guard', 'This scenario already expects Done over 200.'],
    ])
    expect(inHand(ctx, [])).toEqual({ of: 2, play: 'allHours' })
    // The two rates of "Start no more than it finishes" and of "Take in what it can finish" are the verdict's own.
    expect(offerOf(ctx, 'startLess')?.why).toBe('Coding agents sends Reviewers 4.6 an hour; 1.2 an hour leave. Fewer at once saves cost and rework. It gets no more done: the line moves.')
    expect(offerOf(ctx, 'takeIn')?.why).toBe('4.6 an hour arrive and 1.2 an hour leave. What is not taken in waits outside the drawing.')
    expect(offerOf(ctx, 'startLess')?.changes).toEqual((ctx.scenario.whatIfs ?? []).find((one) => one.name === 'Two agents at once')?.changes)
  })

  it('"Prove it" lists the hours, one more reviewer, one more coding agent, then the other shapes the busiest first', () => {
    const ctx = on(REVIEW, WEEK)
    const asks = proofAsks(ctx.constraint, ctx.graph, ctx.scenario, null, ctx.run.stations)
    expect(asks.map((ask) => [ask.name, ask.play, labelOf(ctx, ask.at)])).toEqual([
      ['Open when work is waiting', 'allHours', 'Reviewers'],
      ['Trial: Reviewers 3 at once', null, 'Reviewers'],
      ['Trial: Coding agents 7 at once', null, 'Coding agents'],
      ['Trial: CI pipeline 5 at once', null, 'CI pipeline'],
      ['Trial: Merge queue 2 at once', null, 'Merge queue'],
      ['Trial: Correctness 2 at once', null, 'Correctness'],
      ['Trial: Security 2 at once', null, 'Security'],
      ['Trial: Tests 2 at once', null, 'Tests'],
    ])
    // The busiest first: CI pipeline before Merge queue, and both before the three lanes, which stand still as drawn.
    const busy = (label: string): number => ctx.run.stations[idOf(ctx, label)]?.busy ?? -1
    expect(busy('CI pipeline')).toBeGreaterThan(busy('Merge queue'))
    expect(busy('Merge queue')).toBeGreaterThan(busy('Correctness'))
    expect([busy('Correctness'), busy('Security'), busy('Tests')]).toEqual([busy('Correctness'), busy('Correctness'), busy('Correctness')])
  })

  it('with "Reviewer agents take the routine ones" on the stage, the second line’s finding has the button of "Start no more than it finishes" (check 12)', () => {
    const ctx = on(REVIEW, WEEK, { whatIf: 'Reviewer agents take the routine ones' })
    expect([labelOf(ctx, ctx.constraint.at), labelOf(ctx, ctx.constraint.second)]).toEqual(['Reviewers', 'Coding agents'])
    const second = ctx.findings.find((finding) => finding.code === 'secondLine')
    expect(second?.play).toBe('startLess')
    expect(offerOf(ctx, 'startLess')).toMatchObject({
      why: 'Coding agents sends Reviewers 67 a day; 25 a day leave. Fewer at once saves cost and rework. It gets no more done: the line moves.',
      button: 'Try: 3 at once at Coding agents',
      changes: [{ target: { node: 'n_agents' }, set: { workers: 3 } }],
    })
  })

  it('with "Nothing goes to people first" on the stage the bottleneck is Coding agents: time is bought there, and its line is the gauge', () => {
    const ctx = on(REVIEW, WEEK, { whatIf: 'Nothing goes to people first' })
    expect([labelOf(ctx, ctx.constraint.at), ctx.constraint.kind, labelOf(ctx, ctx.constraint.second)]).toEqual(['Coding agents', 'tooFew', 'Reviewers'])
    expect(offerOf(ctx, 'buyTime')).toMatchObject({
      why: 'At the bottleneck, time is worth what the whole factory gets done in it.',
      watch: 'The same at any other shape only adds cost.',
      button: 'Try: twice the price, half the time',
      changes: [{ target: { node: 'n_agents' }, set: { cost: 1.8, takes: 1500 } }],
    })
    expect(offerOf(ctx, 'oneMore')).toMatchObject({ why: 'More at the bottleneck is the only more that gets more done.', changes: [{ target: { node: 'n_agents' }, set: { workers: 7 } }] })
    expect(offerOf(ctx, 'gauge')).toMatchObject({ why: 'The line in front of Coding agents says whether the rest does too little or too much.', check: { measure: 'longestWait', at: { node: 'n_agents' }, is: 'under', value: 86_400 } })
    expect(notOf(ctx, 'startLess')).toBe('No shape with a limit feeds Coding agents.')
    expect(inHand(ctx, [])).toEqual({ of: 3, play: 'takeIn' })
  })
})

describe('the things to try under 3 and 4 that fit on other examples, word for word', () => {
  it('14 and 15 say the verdict’s two rates where the line is seen in a waiting place: one number for what leaves', () => {
    const ctx = on(PLATFORM, MAIL, { whatIf: 'Ten times the mail' })
    expect(verdictText(ctx.verdict)).toBe('Falls behind at Inbox: 13 an hour arrive there, 2.3 an hour leave.')
    expect([labelOf(ctx, ctx.constraint.at), labelOf(ctx, ctx.constraint.seenAt)]).toEqual(['Reviewer', 'Inbox'])
    const takeIn = offerOf(ctx, 'takeIn')
    expect(takeIn?.why).toBe('13 an hour arrive and 2.3 an hour leave. What is not taken in waits outside the drawing.')
    // The source's "Every" at that pace: the 90 s in force times the 101 that arrive in the line over the 18 that leave it.
    const inbox = ctx.run.stations[idOf(ctx, 'Inbox')]
    expect([inbox.arrived, inbox.finished, ctx.run.stations[idOf(ctx, 'Reviewer')].finished]).toEqual([101, 18, 17])
    expect(takeIn?.changes).toEqual([{ target: { node: 'n_stream' }, set: { every: 505 } }])
    expect(takeIn?.button).toBe('Try: Mail stream sends every 8.4 min')
    // The expectation is asked where the line stands.
    expect(offerOf(ctx, 'gauge')).toMatchObject({ why: 'The line in front of Reviewer says whether the rest does too little or too much.', usual: true, at: { node: 'n_reviewer' }, check: { measure: 'longestWait', at: { node: 'n_inbox' }, is: 'under', value: 86_400 } })
    expect(notOf(ctx, 'startLess')).toBe('Mail agent is not busy over 85% of the time with more than one at once.')
    // The scenario ships with three sources that send only when asked ("Nobody writes in the conversation today"): that
    // is its situation, no rule somebody kept. Turning one back on is not offered to a run that falls behind, beside
    // "Take in what it can finish", which says the opposite.
    expect(ctx.scenario.changes.map((change) => change.set)).toEqual([{ every: 0 }, { every: 0 }, { every: 0 }])
    expect(notOf(ctx, 'oldRules')).toBe('No change of this scenario lowers a number where the factory is held back now.')
    expect(notOf(on(PLATFORM, MAIL, { whatIf: 'The filter keeps half' }), 'oldRules')).toBe('No change of this scenario lowers a number where the factory is held back now.')
  })

  it('17 "Spend less where there is room", on usual numbers: the reference’s "Month-end close"', () => {
    const ctx = on(PLATFORM, 'Month-end close')
    expect(ctx.constraint.none).toBe('keepsUp')
    expect(offerOf(ctx, 'spendLess')).toEqual({
      why: 'Cloud computers is busy 0% of the time. Half as many: see whether anything changes.',
      watch: 'Leave room: under 85% busy after the change. A shape that is not the bottleneck needs room to catch up after a bad hour.',
      usual: true,
      at: { node: 'n_computers' },
      makes: 'whatIf',
      button: 'Try: half the machines',
      changes: [{ target: { node: 'n_computers' }, set: { workers: 5 } }],
    })
  })

  it('19 and 23, the machines: "A kill switch stops the swarm" and "A thousand agents on a hundred computers"', () => {
    const swarm = on(PLATFORM, 'A kill switch stops the swarm')
    expect(offerOf(swarm, 'machinesFirst')).toMatchObject({
      why: 'Swarm is held 4.6 min of its 18 min for Cloud computers, which Classify documents and 3 more use too.',
      watch: 'What the machines cost by the hour.',
      makes: 'idea',
      button: PUT_IN_THE_CHAT,
      ask: 'Give Swarm computers of its own',
    })
    // T5.3's own figures: 54 min of 1.1 h. Most of the waiting is for the computers; the line is seen at Swarm.
    const thousand = on(PLATFORM, THOUSAND)
    expect([labelOf(thousand, thousand.constraint.at), labelOf(thousand, thousand.constraint.seenAt)]).toEqual(['Cloud computers', 'Swarm'])
    // Row 19 on the ground T5.3 words it with: the rule names the computers, and "it" is Swarm, where their line is seen.
    expect(offerOf(thousand, 'machinesFirst')).toEqual({
      why: 'Swarm is held 54 min of its 1.1 h for Cloud computers, which Classify documents and 3 more use too.',
      watch: 'What the machines cost by the hour.',
      usual: false,
      at: { node: 'n_swarm' },
      makes: 'idea',
      button: PUT_IN_THE_CHAT,
      ask: 'Give Swarm computers of its own',
    })
    expect(offerOf(thousand, 'machines')).toMatchObject({
      why: 'Work is held 54 min of its 1.1 h for Cloud computers.',
      watch: 'What the machines cost by the hour. The line may move to the model.',
      button: 'Try: twice the machines',
      changes: [{ target: { node: 'n_computers' }, set: { workers: 200 } }],
    })
    // 3 comes before 4, which costs money (T5.1): computers of its own are asked before more are bought.
    expect(inHand(thousand, [])).toEqual({ of: 3, play: 'machinesFirst' })
    expect(inHand(thousand, ['machinesFirst'])).toEqual({ of: 4, play: 'machines' })
    // A hold no longer than a machine takes to start is the start: half of that.
    expect(offerOf(on(PLATFORM, THOUSAND, { whatIf: 'Sixteen agents' }), 'machines')).toMatchObject({ why: 'Work is held 10 s of its 12 min for Cloud computers.', button: 'Try: half the time to get one', changes: [{ target: { node: 'n_computers' }, set: { takes: 5 } }] })
  })

  it('20, 21 and 27 where the run keeps up: "A ticket becomes a merged pull request" and "Alarm at night"', () => {
    const ticket = on(TICKET, TICKET)
    expect([ticket.constraint.none, labelOf(ticket, ticket.constraint.at)]).toEqual(['keepsUp', 'Reviewer'])
    expect(inHand(ticket, [])).toEqual({ of: 1, play: 'push' })
    expect(offerOf(ticket, 'oldestFirst')).toMatchObject({
      why: 'The order of a line decides which work is late. Every line here is first come, first served: this cannot be tried here.',
      watch: '',
      makes: 'idea',
      ask: 'Which work is late at Reviewer, and what would taking the oldest first, or rework first, change there?',
    })
    const takeOut = offerOf(ticket, 'takeOut')
    expect(takeOut).toMatchObject({
      why: 'Reviewer caught 3 of 97. Without it: see what escapes.',
      watch: 'Escaped, as a count and as a share: what Reviewer caught ends as done without it. What it catches is a usual number.',
      usual: true,
      button: 'Try: skip it',
    })
    // It is the example's own "No human review", change for change.
    expect(takeOut?.changes).toEqual((ticket.scenario.whatIfs ?? []).find((one) => one.name === 'No human review')?.changes)
    // No bottleneck there, so the sentence names none (T4.3).
    const alarm = on('Alarm at night', 'An alarm at 2 a.m.')
    expect(offerOf(alarm, 'oneMore')).toMatchObject({
      why: 'See what one more at once at Incident agent takes off the lead time.',
      watch: "The waiting may move to another shape. People's time rises; cost does not, unless Costs an hour is set.",
      usual: true,
      button: 'Try: one more at once',
      changes: [{ target: { node: 'n_agent' }, set: { workers: 2 } }],
    })
    expect(notOf(alarm, 'buyTime')).toBe('This run keeps up: nothing limits what gets done.')
  })

  it('24 "A higher limit at the model": the thousand agents with a computer for each', () => {
    const ctx = on(PLATFORM, THOUSAND, { whatIf: 'A computer for each agent' })
    expect(labelOf(ctx, ctx.constraint.at)).toBe('AWS Bedrock')
    expect(offerOf(ctx, 'modelLimit')).toEqual({
      why: 'Every agent behind AWS Bedrock shares its 8 calls at once. Look at the busy hour, not the average.',
      watch: 'Cost.',
      usual: true,
      at: { node: 'n_bedrock' },
      makes: 'whatIf',
      button: 'Try: twice the calls at once',
      changes: [{ target: { node: 'n_bedrock' }, set: { workers: 16 } }],
    })
  })

  it('26 "A bigger budget, or a cheaper way": the reference’s "A budget runs out"', () => {
    const ctx = on(PLATFORM, 'A budget runs out')
    expect(verdictText(ctx.verdict)).toBe('Most of the work fails: 38 of 51 failed, most of them at Mail stream.')
    expect([labelOf(ctx, ctx.constraint.at), ctx.constraint.kind, ctx.constraint.rule]).toEqual(['Budget', 'budget', true])
    expect(offerOf(ctx, 'budget')).toMatchObject({
      why: '38 of 51 ended over the budget of Budget. Say what it stopped before raising it.',
      watch: 'The budget may be doing its job: look at what it stopped.',
      button: 'Try: twice the budget',
      changes: [{ target: { node: 'n_budget' }, set: { budget: 12 } }],
    })
    // A rule fails the work there and holds none: nothing is cured by sending it less.
    for (const id of ['startLess', 'takeIn', 'gauge']) expect(notOf(ctx, id), id).toBe('This run does not fall behind: sending the bottleneck less would change nothing.')
    // The scenario ships with a change of its own (six dollars are left): that is the story, not a gain somebody kept,
    // so no expectation of a run in which most of the work fails is offered. Taking the
    // change back is apt there, and is offered.
    expect(ctx.scenario.changes).toHaveLength(1)
    expect(ctx.scenario.expects.some((check) => check.measure === 'done')).toBe(false)
    expect(notOf(ctx, 'guard')).toBe(NO_GAIN_YET)
    expect(offerOf(ctx, 'oldRules')).toMatchObject({ why: 'Budget: may spend $6 in a run is a change of this scenario, where the factory is held back now.', button: 'Try: Budget back to may spend $500 in a run' })
    // The budget's shape has neither a lever of its own nor a number of its own to raise: "Prove it" has nothing to try
    // and says so, and the thing in hand is the first thing to try of that kind: the budget's
    // own, under 4, before "Spend less where there is room" under 3 (half the machines changes nothing there).
    expect(proofAsks(ctx.constraint, ctx.graph, ctx.scenario, null, ctx.run.stations)).toEqual([])
    expect(notOf(ctx, 'prove')).toBe('No number here can be raised for a trial.')
    expect(inHand(ctx, [])).toEqual({ of: 4, play: 'budget' })
    // Put aside, the rule of T3.3 is asked as everywhere: the lowest of 2 to 4.
    expect(inHand(ctx, ['budget'])).toEqual({ of: 3, play: 'spendLess' })
    // Tried, twice the budget gets more done: the five go to 5.
    const twice: WhatIf = { id: 'w_twice', name: 'A bigger budget, or a cheaper way', play: 'budget', changes: offerOf(ctx, 'budget')?.changes ?? [] }
    const scenario: Scenario = { ...ctx.scenario, whatIfs: [...(ctx.scenario.whatIfs ?? []), twice] }
    const run = simulate(ctx.graph, scenario, { part: 'load', whatIf: twice.id })
    const reader = readRun(run, ctx.graph)
    expect([ctx.run.totals.done, run.totals.done]).toEqual([6, 13])
    const tried: Tried[] = [
      { whatIf: null, name: 'No what-if', play: null, by: null, totals: ctx.run.totals, constraint: ctx.constraint, before: null, trial: false },
      { whatIf: twice.id, name: twice.name, play: 'budget', by: null, totals: run.totals, constraint: constraintOf(run, ctx.graph, reader, verdict(run, ctx.graph, reader)), before: null, trial: false },
    ]
    expect(inHand({ ...ctx, scenario, tried }, []).of).toBe(5)
  })

  it('a what-if after which the mail falls behind where it kept up is no gain, though more is done in less time: run 11', () => {
    const { doc, graph } = drawingOf(PLATFORM)
    const scenario = factoryOf(doc).scenarios.find((one) => one.name === MAIL)
    const half = scenario?.whatIfs?.find((one) => one.name === 'The filter keeps half')
    if (!scenario || !half) throw new Error('the reference ships neither')
    const record = (whatIf: WhatIf | null): Pick<PlayContext, 'run' | 'reader' | 'verdict' | 'constraint'> => {
      const run = simulate(graph, scenario, whatIf ? { part: 'load', whatIf: whatIf.id, seed: 11 } : { part: 'load', seed: 11 })
      const reader = readRun(run, graph)
      const said = verdict(run, graph, reader)
      return { run, reader, verdict: said, constraint: constraintOf(run, graph, reader, said) }
    }
    const ground = record(null)
    const tried = record(half)
    expect([verdictText(ground.verdict), ground.constraint.limits]).toEqual(['Keeps up.', 'leadTime'])
    expect(verdictText(tried.verdict)).toMatch(/^Falls behind at Inbox/)
    expect([tried.constraint.none, tried.constraint.limits]).toEqual([null, 'done'])
    // The filter drops less, so a larger share is done and what finished took less time, while the line grows.
    const [now, was] = [tried.run.totals, ground.run.totals]
    expect([was.done, was.open, was.dropped, now.done, now.open, now.dropped]).toEqual([12, 4, 33, 14, 11, 24])
    expect(now.leadTime?.typical ?? 0).toBeLessThan(was.leadTime?.typical ?? 0)
    // The counts alone cannot say that it falls behind; the run's own bottleneck can.
    expect(gained(now, was, ground.constraint.limits)).toBe('more')
    expect(gained(now, was, ground.constraint.limits, tried.constraint)).toBe('less')
    // So it does not bring the five to 5 (with "Send more work until it no longer keeps up" put aside, which comes first where a run keeps up).
    const ctx: PlayContext = { ...ground, graph, doc, scenario, whatIf: null, findings: findingsOf(ground.run, graph, ground.reader, { constraint: ground.constraint }), tried: [], kept: [], adopted: null }
    const rows = (constraint: Tried['constraint']): Tried[] => [
      { whatIf: null, name: 'No what-if', play: null, by: null, totals: was, constraint: ground.constraint, before: null, trial: false },
      { whatIf: half.id, name: half.name, play: half.play ?? 'sendLess', by: null, totals: now, constraint, before: null, trial: false },
    ]
    expect(inHand({ ...ctx, tried: rows(tried.constraint) }, ['push']).of).not.toBe(5)
    // A row that does not say where its bottleneck was is judged by its counts, as before.
    expect(inHand({ ...ctx, tried: rows(null) }, ['push']).of).toBe(5)
  })

  it('"Prove it" on "Month-end close" tries both of the two waits of about one size: the timer at an hour, then works all hours at Reviewer', () => {
    const ctx = on(PLATFORM, 'Month-end close')
    const c = ctx.constraint
    expect([c.none, labelOf(ctx, c.at), c.kind, labelOf(ctx, c.also?.at), c.also?.kind, c.second]).toEqual(['keepsUp', 'Wait for documents', 'onPurpose', 'Reviewer', 'hours', null])
    const asks = proofAsks(c, ctx.graph, ctx.scenario, null, ctx.run.stations)
    expect(asks.slice(0, 3)).toEqual([
      { name: 'Ask for it sooner', at: c.at, changes: [{ target: { node: 'n_wait' }, set: { takes: 3600 } }], play: 'sooner' },
      { name: 'Open when work is waiting', at: c.also?.at, changes: [{ target: { node: 'n_reviewer' }, set: { hours: 'always' } }], play: 'allHours' },
      { name: 'Trial: Reviewer 2 at once', at: c.also?.at, changes: [{ target: { node: 'n_reviewer' }, set: { workers: 2 } }], play: null },
    ])
    expect(asks).toHaveLength(8)
    expect(offerOf(ctx, 'prove')?.why).toBe('The only test is a trial: the timer at an hour at Wait for documents, works all hours at Reviewer, and one more at once there.')
    // The trial T5.5's last sentence quotes: works all hours at Reviewer takes a day off the lead time (1.2 days, was 2.2).
    const opened: WhatIf = { id: 'w_opened', name: asks[1].name, play: 'allHours', changes: asks[1].changes }
    const run = simulate(ctx.graph, { ...ctx.scenario, whatIfs: [...(ctx.scenario.whatIfs ?? []), opened] }, { part: 'load', whatIf: opened.id })
    const reader = readRun(run, ctx.graph)
    expect([Math.round((ctx.run.totals.leadTime?.typical ?? 0) / 8640) / 10, Math.round((run.totals.leadTime?.typical ?? 0) / 8640) / 10]).toEqual([2.2, 1.2])
    expect(gained(run.totals, ctx.run.totals, c.limits, constraintOf(run, ctx.graph, reader, verdict(run, ctx.graph, reader)))).toBe('more')
  })

  it('a pushed run that falls behind is judged by the ground’s kind of limit, not its own: the push on the ticket is no gain', () => {
    const ground = on(TICKET, TICKET)
    const push = offerOf(ground, 'push')
    const pushed: WhatIf = { id: 'w_push', name: PUSH_NAME, play: 'push', changes: push?.changes ?? [] }
    const scenario: Scenario = { ...ground.scenario, whatIfs: [...(ground.scenario.whatIfs ?? []), pushed] }
    const run = simulate(ground.graph, scenario, { part: 'load', whatIf: pushed.id })
    const reader = readRun(run, ground.graph)
    const said = verdict(run, ground.graph, reader)
    const constraint = constraintOf(run, ground.graph, reader, said)
    expect([ground.run.totals.done, ground.run.totals.started, ground.constraint.limits]).toEqual([83, 90, 'leadTime'])
    expect([run.totals.done, run.totals.started, said.kind, constraint.limits]).toEqual([128, 175, 'fallsBehind', 'done'])
    const tried: Tried[] = [
      { whatIf: null, name: 'No what-if', play: null, by: null, totals: ground.run.totals, constraint: ground.constraint, before: null, trial: false },
      { whatIf: pushed.id, name: pushed.name, play: 'push', by: null, totals: run.totals, constraint, before: null, trial: false },
    ]
    // On the stage the pushed run has a bottleneck of its own that limits what gets done, and by Done it would read as
    // more (128, was 83). It is compared with the ground, which kept up: no gain, and the five do not go to 5.
    const staged: PlayContext = { ...ground, run, reader, scenario, whatIf: pushed, verdict: said, constraint, findings: findingsOf(run, ground.graph, reader, { constraint }), tried }
    expect(gained(run.totals, ground.run.totals, constraint.limits)).toBe('more')
    expect(inHand(staged, [])).toEqual({ of: 2, play: 'allHours' })
    expect(inHand({ ...ground, scenario, tried }, [])).toEqual({ of: 2, play: 'allHours' })
    // And a row that does not say where its bottleneck was is still judged by the ground's: by the share that was done.
    expect(inHand({ ...staged, tried: tried.map((row) => ({ ...row, constraint: row.whatIf === null ? row.constraint : null })) }, [])).toEqual({ of: 2, play: 'allHours' })
  })

  it('a what-if after which "Month-end close" stops moving is no gain, though the 19 that finished took less time', () => {
    const ground = on(PLATFORM, 'Month-end close')
    expect([ground.constraint.none, ground.constraint.limits]).toEqual(['keepsUp', 'leadTime'])
    // The inbox passes on in batches of twenty: the gate's asks never fill a second batch, and 21 of 40 stay open.
    const batches: WhatIf = { id: 'w_batches', name: 'In batches of twenty', changes: [{ target: { node: 'n_inbox' }, set: { gathers: 20, patience: 3600 } }] }
    const scenario: Scenario = { ...ground.scenario, whatIfs: [...(ground.scenario.whatIfs ?? []), batches] }
    const run = simulate(ground.graph, scenario, { part: 'load', whatIf: batches.id })
    expect(verdictText(verdict(run, ground.graph, readRun(run, ground.graph)))).toMatch(/^Stops moving at Reviewer approves/)
    expect([ground.run.totals.done, run.totals.done, run.totals.open]).toEqual([40, 19, 21])
    expect(run.totals.leadTime?.typical ?? 0).toBeLessThan(ground.run.totals.leadTime?.typical ?? 0)
    expect(gained(run.totals, ground.run.totals, ground.constraint.limits)).toBe('less')
    // So it does not bring the five to 5, and nothing is offered to be kept.
    const tried: Tried[] = [
      { whatIf: null, name: 'No what-if', play: null, by: null, totals: ground.run.totals, constraint: ground.constraint, before: null, trial: false },
      { whatIf: batches.id, name: batches.name, play: 'oneForMany', by: null, totals: run.totals, constraint: null, before: null, trial: false },
    ]
    expect(inHand({ ...ground, scenario, tried }, []).of).not.toBe(5)
  })
})

describe('after the keep on the busy week (T5.6, T3.3 part 6, the walk’s (d) and (f))', () => {
  /** The rows of the dock as the view makes them: a trail the runtime would write, read by `triedRows`. */
  function rowsOf(ctx: PlayContext, scenario: Scenario, tried: WhatIf[]): Tried[] {
    const record = (whatIf: WhatIf | null): TriedRun => {
      const run = whatIf ? simulate(ctx.graph, scenario, { part: 'load', whatIf: whatIf.id }) : simulate(ctx.graph, scenario, { part: 'load' })
      const reader = readRun(run, ctx.graph)
      const at = changedShape(whatIf, ctx.graph)
      return {
        whatIf: whatIf?.id ?? null,
        name: whatIf?.name ?? 'No what-if',
        ground: groundOf(scenario),
        summary: summarize(run, whatIf?.name ?? 'No what-if', '2026-11-23T18:00:00.000Z'),
        constraint: constraintOf(run, ctx.graph, reader, verdict(run, ctx.graph, reader)),
        ...(at === undefined ? {} : { at }),
      }
    }
    return triedRows(scenario, [record(null), ...tried.map(record)])
  }

  it('the five go to 5 once "Open when work is waiting" was tried and gained, and nothing else is in hand: it is kept, or not', () => {
    const drawn = on(REVIEW, WEEK)
    const lever = proofAsks(drawn.constraint, drawn.graph, drawn.scenario, null, drawn.run.stations)[0]
    const made: WhatIf = { id: 'w_open', name: lever.name, play: lever.play ?? undefined, changes: lever.changes }
    const scenario: Scenario = { ...drawn.scenario, whatIfs: [...(drawn.scenario.whatIfs ?? []), made] }
    const tried = rowsOf(drawn, scenario, [made])
    expect(tried.filter((row) => row.totals !== null).map((row) => [row.name, row.totals?.done, row.play, labelOf(drawn, row.at)])).toEqual([
      ['No what-if', 108, null, null],
      ['Open when work is waiting', 308, 'allHours', 'Reviewers'],
    ])
    // With "No what-if" back on the stage: something that was tried gained, so the five are at 5.
    expect(inHand({ ...drawn, scenario, tried }, [])).toEqual({ of: 5, play: null })
    const rows = playsFor({ ...drawn, scenario, tried })
    expect(rows.find((one) => one.play.id === 'allHours')?.tried?.totals?.done).toBe(308)
    expect(gained(tried[1].totals ?? drawn.run.totals, drawn.run.totals, drawn.constraint.limits)).toBe('more')
  })

  it('on the ground it leaves, the bottleneck is still Reviewers, too few at once now, and the five are at 2 again', () => {
    const drawn = on(REVIEW, WEEK)
    const kept: ScenarioChange[] = [{ target: { node: 'n_reviewers' }, set: { hours: 'always' } }]
    const ground = groundOf({ changes: kept })
    const ctx = on(REVIEW, WEEK, { changes: kept, kept: [{ play: 'allHours', for: idOf(drawn, 'Reviewers'), ground }] })
    expect(ctx.run.totals.done).toBe(308)
    expect([labelOf(ctx, ctx.constraint.at), ctx.constraint.kind, labelOf(ctx, ctx.constraint.second)]).toEqual(['Reviewers', 'tooFew', 'Coding agents'])
    expect(inHand(ctx, [])).toEqual({ of: 2, play: 'coverHours' })
    // Its own lever is one more at once now: the trial is that thing to try's what-if; then the second line.
    expect(proofAsks(ctx.constraint, ctx.graph, ctx.scenario, null, ctx.run.stations).slice(0, 2).map((ask) => [ask.name, ask.play, ask.changes])).toEqual([
      ['One more at once', 'oneMore', [{ target: { node: 'n_reviewers' }, set: { workers: 3 } }]],
      ['Trial: Coding agents 7 at once', null, [{ target: { node: 'n_agents' }, set: { workers: 7 } }]],
    ])
    // The rule that was kept was set for this bottleneck, and it lowers no number: nothing to take back.
    expect(notOf(ctx, 'oldRules')).toBe('No change of this scenario lowers a number where the factory is held back now.')
    expect(notOf(ctx, 'guard')).toBe('This scenario already expects Done over 200.')
  })

  it('"Guard the gain" expects nine tenths of what the kept ground gets done, once the scenario expects nothing of Done (check 11)', () => {
    const kept: ScenarioChange[] = [{ target: { node: 'n_reviewers' }, set: { hours: 'always' } }]
    const shipped = on(REVIEW, WEEK).scenario.expects
    const store: Kept[] = [{ play: 'allHours', for: 'n_reviewers', ground: groundOf({ changes: kept }) }]
    const ctx = on(REVIEW, WEEK, { changes: kept, expects: shipped.filter((check) => check.measure !== 'done'), kept: store })
    // The same change with nothing of it in the view's store is no gain of this session.
    expect(notOf(on(REVIEW, WEEK, { changes: kept, expects: shipped.filter((check) => check.measure !== 'done') }), 'guard')).toBe(NO_GAIN_YET)
    expect(offerOf(ctx, 'guard')).toEqual({
      why: 'Keep it, and expect it: this fails if the factory slips back.',
      watch: 'An expectation is asked at the end of a run only.',
      usual: false,
      at: { node: 'n_reviewers' },
      makes: 'expectation',
      button: 'Expect it',
      check: { measure: 'done', is: 'over', value: 277 },
    })
    // With a what-if on the stage (a third reviewer: 430 done) what is guarded is still what was kept: 277 of the 308 in
    // the trail, never 387 of the what-if's 430, which the scenario would fail the moment "No what-if" is back.
    const more: WhatIf = { id: 'w_more', name: 'One more at once', play: 'oneMore', changes: [{ target: { node: 'n_reviewers' }, set: { workers: 3 } }] }
    const scenario: Scenario = { ...ctx.scenario, whatIfs: [...(ctx.scenario.whatIfs ?? []), more] }
    const staged = simulate(ctx.graph, scenario, { part: 'load', whatIf: more.id })
    expect([ctx.run.totals.done, staged.totals.done]).toEqual([308, 430])
    const onStage: PlayContext = { ...ctx, scenario, whatIf: more, run: staged, reader: readRun(staged, ctx.graph), tried: rowsOf(ctx, scenario, [more]) }
    expect(inHand(onStage, [])).toEqual({ of: 5, play: 'guard' })
    expect(offerOf(onStage, 'guard')?.check).toEqual({ measure: 'done', is: 'over', value: 277 })
    expect(notOf({ ...onStage, tried: [] }, 'guard')).toBe('The run with no what-if has no numbers yet: what is guarded is what the scenario gets done without this what-if.')
    // Made the drawing's own in this session, with nothing kept in the scenario: the same offer on what is drawn.
    const adopted = on(REVIEW, WEEK, { expects: shipped.filter((check) => check.measure !== 'done'), adopted: 'allHours' })
    expect(offerOf(adopted, 'guard')?.check).toEqual({ measure: 'done', is: 'over', value: 97 })
    expect(notOf(on(REVIEW, WEEK, { expects: shipped.filter((check) => check.measure !== 'done') }), 'guard')).toBe(NO_GAIN_YET)
  })

  it('"Take back the old rules": two agents at once, kept for Reviewers, once the bottleneck is Coding agents', () => {
    const drawn = on(REVIEW, WEEK)
    const kept: ScenarioChange[] = [{ target: { node: 'n_agents' }, set: { workers: 2 } }]
    const store: Kept[] = [{ play: 'startLess', for: idOf(drawn, 'Reviewers'), ground: groundOf({ changes: kept }) }]
    // On the ground itself the rule still names Reviewers: the rule that was kept for it stays.
    const same = on(REVIEW, WEEK, { changes: kept, kept: store })
    expect(labelOf(same, same.constraint.at)).toBe('Reviewers')
    expect(notOf(same, 'oldRules')).toBe('Coding agents: 2 at once was set for Reviewers, which still holds the factory back.')
    // With "Nothing goes to people first" on the stage the bottleneck is Coding agents: the old rule holds it back now.
    const moved = on(REVIEW, WEEK, { changes: kept, kept: store, whatIf: 'Nothing goes to people first' })
    expect(labelOf(moved, moved.constraint.at)).toBe('Coding agents')
    expect(offerOf(moved, 'oldRules')).toEqual({
      why: 'Coding agents: 2 at once was set for Reviewers, which no longer holds the factory back.',
      watch: 'One at a time, or nobody knows which one mattered.',
      usual: false,
      at: { node: 'n_agents' },
      makes: 'whatIf',
      button: 'Try: Coding agents back to 6 at once',
      changes: [{ target: { node: 'n_agents' }, set: { workers: 6 } }],
    })
    // Where the view's store does not know what it was kept for: the chapter's second sentence.
    expect(offerOf(on(REVIEW, WEEK, { changes: kept, whatIf: 'Nothing goes to people first' }), 'oldRules')?.why).toBe('Coding agents: 2 at once is a change of this scenario, where the factory is held back now.')
  })
})

describe('the six grounds of T4.1’s table: the trials "Prove it" lists, worked out by the engine, and what they show', () => {
  /**
   * Each ground as the scenario's own changes (what "Keep this change and look for the next bottleneck" leaves), "No what-if" on the stage:
   * the trials `proofAsks` lists there, each as a what-if of its own, run by the engine, written into a trail as
   * the runtime writes it (with the shape each changed) and read back by `triedRows`.
   */
  function proved(changes: ScenarioChange[], most = 3): { ctx: PlayContext; rows: Tried[]; done: Record<string, number>; shown: ReturnType<typeof shownBy> } {
    const ctx = on(REVIEW, WEEK, { changes })
    const asks = proofAsks(ctx.constraint, ctx.graph, ctx.scenario, null, ctx.run.stations).slice(0, most)
    const whatIfs: WhatIf[] = asks.map((ask, index) => ({ id: `trial-${index}`, name: ask.name, ...(ask.play === null ? {} : { play: ask.play }), changes: ask.changes }))
    const ground = groundOf(ctx.scenario)
    const trail: TriedRun[] = [{ whatIf: null, name: 'No what-if', ground, summary: summarize(ctx.run, 'No what-if', '2026-11-23T18:00:00.000Z'), constraint: ctx.constraint }]
    for (const whatIf of whatIfs) {
      const scenario: Scenario = { ...ctx.scenario, whatIfs: [...(ctx.scenario.whatIfs ?? []), whatIf] }
      const run = simulate(ctx.graph, scenario, { part: 'load', whatIf: whatIf.id })
      const reader = readRun(run, ctx.graph)
      const at = changedShape(whatIf, ctx.graph)
      trail.push({ whatIf: whatIf.id, name: whatIf.name, ground, summary: summarize(run, whatIf.name, '2026-11-23T18:00:00.000Z'), constraint: constraintOf(run, ctx.graph, reader, verdict(run, ctx.graph, reader)), ...(at === undefined ? {} : { at }) })
    }
    // The lever's what-if stays in the scenario as a Try keeps it; the others are in no file.
    const kept: Scenario = { ...ctx.scenario, whatIfs: [...(ctx.scenario.whatIfs ?? []), ...whatIfs.filter((one) => one.play !== undefined)] }
    const rows = triedRows(kept, trail)
    const done: Record<string, number> = {}
    for (const row of rows) if (row.totals && row.before === null) done[row.name] = row.totals.done
    return { ctx, rows, done, shown: shownBy(ctx.constraint, rows) }
  }
  const whatIf = (name: string): ScenarioChange[] => (on(REVIEW, WEEK).scenario.whatIfs ?? []).find((one) => one.name === name)?.changes ?? []

  it('as drawn: the hours 308, a third reviewer 149, a seventh coding agent 107, was 108: a shortage as well, so no "rule" is shown', () => {
    const { done, shown, rows } = proved([])
    expect(done).toEqual({ 'No what-if': 108, 'Open when work is waiting': 308, 'Trial: Reviewers 3 at once': 149, 'Trial: Coding agents 7 at once': 107 })
    expect(shown).toEqual({})
    // Every trial row says which shape it changed: nothing is read from the order of the rows.
    expect(rows.filter((row) => row.trial).every((row) => row.at !== undefined)).toBe(true)
    expect(shownBy(on(REVIEW, WEEK).constraint, [...rows].reverse())).toEqual({})
  })

  it('as drawn, all eight, as the server works them out: more anywhere else gets no more done (T5.5’s table: 108 each)', () => {
    const { done, shown } = proved([], 8)
    expect(done).toEqual({
      'No what-if': 108,
      'Open when work is waiting': 308,
      'Trial: Reviewers 3 at once': 149,
      'Trial: Coding agents 7 at once': 107,
      'Trial: CI pipeline 5 at once': 108,
      'Trial: Merge queue 2 at once': 108,
      'Trial: Correctness 2 at once': 108,
      'Trial: Security 2 at once': 108,
      'Trial: Tests 2 at once': 108,
    })
    expect(shown).toEqual({})
  })

  it('six reviewers (318): a seventh 354, a seventh coding agent 318', () => {
    const { ctx, done, shown } = proved(whatIf('Six reviewers'))
    expect([labelOf(ctx, ctx.constraint.at), ctx.constraint.kind, labelOf(ctx, ctx.constraint.second)]).toEqual(['Reviewers', 'hours', 'Coding agents'])
    expect(done).toMatchObject({ 'No what-if': 318, 'Trial: Reviewers 7 at once': 354, 'Trial: Coding agents 7 at once': 318 })
    expect(shown).toEqual({})
  })

  it('reviewers on all hours (308): too few at once now, its own lever is one more at once: 430; a seventh coding agent 302', () => {
    const { ctx, done, shown, rows } = proved([{ target: { node: 'n_reviewers' }, set: { hours: 'always' } }])
    expect([labelOf(ctx, ctx.constraint.at), ctx.constraint.kind]).toEqual(['Reviewers', 'tooFew'])
    // The third of the three is a shape with room: more there gets nothing more done.
    expect(done).toEqual({ 'No what-if': 308, 'One more at once': 430, 'Trial: Coding agents 7 at once': 302, 'Trial: Merge queue 2 at once': 308 })
    expect(rows.find((row) => row.name === 'One more at once')).toMatchObject({ play: 'oneMore', trial: false })
    expect(shown).toEqual({})
  })

  it('reviewer agents take the routine ones (306): 365 and 345: both gain, and the other shape is named', () => {
    const { ctx, done, shown } = proved(whatIf('Reviewer agents take the routine ones'))
    expect(done).toMatchObject({ 'No what-if': 306, 'Trial: Reviewers 3 at once': 365, 'Trial: Coding agents 7 at once': 345 })
    expect(shown).toEqual({ both: idOf(ctx, 'Coding agents') })
  })

  it('nothing goes to people first (433): the bottleneck is Coding agents; a seventh 498, a third reviewer 480: both gain', () => {
    const { ctx, done, shown } = proved(whatIf('Nothing goes to people first'))
    expect([labelOf(ctx, ctx.constraint.at), labelOf(ctx, ctx.constraint.second)]).toEqual(['Coding agents', 'Reviewers'])
    expect(done).toEqual({ 'No what-if': 433, 'One more at once': 498, 'Trial: Reviewers 3 at once': 480, 'Trial: Merge queue 2 at once': 433 })
    expect(shown).toEqual({ both: idOf(ctx, 'Reviewers') })
  })

  it('two agents at once (97): a third reviewer 117, a third coding agent 101: by the one rule of a gain both gained there too', () => {
    const { ctx, done, shown } = proved(whatIf('Two agents at once'))
    expect(done).toMatchObject({ 'No what-if': 97, 'Trial: Reviewers 3 at once': 117, 'Trial: Coding agents 3 at once': 101 })
    // 101, was 97, is more than a hundredth apart: `gained` says more, so the two are named, never ranked.
    expect(shown).toEqual({ both: idOf(ctx, 'Coding agents') })
  })
})
