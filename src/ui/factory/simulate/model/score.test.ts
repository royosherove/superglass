import { describe, expect, it } from 'vitest'
import { MEASURES, readFactory, readRun, simulate, summarize } from '../../../../factory/engine'
import type { FactoryProblem } from '../../../../factory/engine'
import { DAY, factoryDoc, HOUR } from '../../../../factory/engine/testkit'
import { findingsOf, servedBy, THRESHOLDS } from '../../../../factory/findings'
import { formatAverage, formatCount, formatMoney, formatRate, formatSpan, formatTokens, runHeadline } from '../../../../factory/words'
import { KEEP_ARRIVING_TITLE } from '../../../../factory/words/loadTitles'
import { BUILT_IN_SCENARIOS, factoryOf, hasLoad, isTour, loadWords } from '../../../../model/factory'
import type { Scenario, ScenarioChange, ScenarioStep } from '../../../../model/types'
import { loadSample } from '../../../../samples'
import { countingList } from '../../../../testing/countingList'
import { batchWithInbox, lineWithReviewer, runOf } from './fixtures'
import { scorecard, wasIsSlow } from './score'
import type { Scorecard, ScoreRow } from './score'
import { headline, resultsText } from './text'
import { keepLoadOffered, notes, shapeName, shapeToChange, thingsToTry, verdict, verdictText, whatChanged } from './verdict'
import { skipSet } from './whatIf'
import type { WhatIf } from './whatIf'

/**
 * The card as data (docs/design/ai-factory-spec.md, 10.3), part by part, on runs the engine made from
 * fixtures.ts: the states of a card with no result, every row, every "none" with its reason, and "was" beside
 * every row when two runs are compared. Each number is read off the run's totals, but in the one describe near
 * the end that writes the cards down to the figure (14.2, the second pass).
 */

const whatIf = (name: string, changes: ScenarioChange[]): WhatIf => ({ id: 'w1', name, changes })

const line = lineWithReviewer()
const batch = batchWithInbox()
const week = runOf(line)
const batchWeek = runOf(batch)

type Ran = ReturnType<typeof runOf>

function cardOf(ran: Ran, more: { whatIf?: WhatIf | null; compared?: Ran | null; problems?: readonly FactoryProblem[] } = {}): Scorecard {
  return scorecard({
    run: ran.run,
    graph: ran.graph,
    scenario: ran.scenario,
    whatIf: more.whatIf ?? null,
    // As the card hands it over: the whole record of the other run, and its name.
    compared: more.compared ? { ...more.compared.run, name: 'No what-if' } : null,
    problems: more.problems ?? [],
    reader: ran.reader,
  })
}

const row = (card: Scorecard, id: ScoreRow['id']): ScoreRow => card.rows.find((one) => one.id === id) as ScoreRow

/** Two numbers differ, as the card has it: further apart than `THRESHOLDS.differs` of the larger. */
const far = (a: number, b: number): boolean => Math.abs(a - b) > THRESHOLDS.differs * Math.max(Math.abs(a), Math.abs(b))

/** What `better` must say of a measure for which less is better. */
const lessIsBetter = (now: number, was: number): boolean | null => (far(now, was) ? now < was : null)

const FIVE = ['done', 'leadTime', 'waitsMost', 'people', 'cost']

describe('scorecard: the states of a card with no result to show (10.3)', () => {
  it('a new diagram', () => {
    const empty = runOf(factoryDoc([], []))
    const card = cardOf(empty, { problems: empty.graph.problems })
    expect(card.state).toBe('empty')
    expect(card.verdict).toEqual({ kind: 'nothingTakesPart', tone: 'plain', say: 'Nothing to simulate yet', more: 'Draw a factory, or open an example.' })
    expect(card.offers).toEqual([
      { label: 'Go to Build', action: 'build' },
      { label: 'Open an example', action: 'examples' },
    ])
    expect(card.rows).toEqual([])
    expect(card.findings).toEqual([])
    expect(card.headline).toBe('')
    expect(card.problems).toBeNull()
  })

  it('shapes, but none takes part in a run', () => {
    const zones = runOf(factoryDoc([{ id: 'z', kind: 'zone', label: 'Zone' }], []))
    const card = cardOf(zones, { problems: zones.graph.problems })
    expect(card.state).toBe('nothingTakesPart')
    expect(card.verdict.say).toBe('Nothing here takes part in a run')
    expect(card.offers).toEqual([{ label: 'Go to Build', action: 'build' }])
    expect(card.rows).toEqual([])
    // The same with no run at all.
    expect(scorecard({ run: null, graph: zones.graph, scenario: zones.scenario, whatIf: null, compared: null, problems: [] }).state).toBe('nothingTakesPart')
  })

  it('a scenario with no load: the sentence, the headline of its lead, and the one offer keeping work arriving', () => {
    const one = runOf(line, { name: 'One piece of work', load: 'one', clock: { lasts: 0 } })
    expect(hasLoad(one.scenario)).toBe(false)
    const card = cardOf(one)
    expect(card.state).toBe('onePiece')
    expect(card.verdict).toEqual({ kind: 'allDone', tone: 'plain', say: 'This scenario sends one piece of work', more: 'There is nothing to queue.' })
    expect(card.offers).toEqual([{ label: KEEP_ARRIVING_TITLE, action: 'stream' }])
    // How the lead ended is the strip's own sentence (2.5).
    expect(card.headline).toBe(runHeadline(one.run, one.graph))
    expect(card.headline).toMatch(/^Done in /)
    // The run's own verdict leads the notes; nothing is offered to try on one piece of work.
    expect(card.notes[0]).toBe(verdictText(verdict(one.run, one.graph, one.reader)))
    expect(card.tries).toEqual([])
    expect(card.rows.map((each) => each.id)).toEqual(FIVE)
    expect(row(card, 'done')).toEqual({ id: 'done', label: 'Done', value: '1 of 1' })
  })

  it('no load is said of the scenario, not of the run: one piece listed is one piece of work too', () => {
    const listed = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 1 }], clock: { lasts: 0 } })
    expect(hasLoad(listed.scenario)).toBe(false)
    expect(cardOf(listed).state).toBe('onePiece')
    // Several listed on purpose is a load.
    const forty = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }], clock: { lasts: 0 } })
    expect(hasLoad(forty.scenario)).toBe(true)
    expect(cardOf(forty).state).toBe('ready')
    // And so is a stream: "Keep work arriving for the whole run" gives the same scenario a load, and the card has a result.
    expect(cardOf(week).state).toBe('ready')
  })

  it('a lead that did not go well: the same sentence, a bar in the tone of its end, and the headline says what happened', () => {
    const stuck = runOf(line, { load: 'one', changes: [{ target: { node: 'reviewer' }, set: { hours: 'closed' } }], clock: { lasts: 0 } })
    const card = cardOf(stuck)
    const own = verdict(stuck.run, stuck.graph, stuck.reader)
    expect(own).toMatchObject({ kind: 'stalled', tone: 'bad' })
    expect(card.state).toBe('onePiece')
    expect(card.verdict).toEqual({ kind: 'allDone', tone: 'bad', say: 'This scenario sends one piece of work', more: 'There is nothing to queue.' })
    expect(card.headline).toBe(runHeadline(stuck.run, stuck.graph))
    expect(card.headline).toMatch(/^Still at Reviewer after /)
    expect(card.notes[0]).toBe(verdictText(own))
    expect(card.notes[0]).toMatch(/^Stops moving at Reviewer: /)
    expect(card.offers).toEqual([{ label: KEEP_ARRIVING_TITLE, action: 'stream' }])
  })

  it('a scenario with no load and a what-if on the stage: the same card, "was" on every row, and no line of what changed', () => {
    const one = runOf(line, { name: 'One piece of work', load: 'one', clock: { lasts: 0 } })
    // The agent takes ten times as long: the one piece of work is done later, and nothing else differs.
    const slower: WhatIf = whatIf('A slower agent', [{ target: { node: 'agent' }, set: { takes: 3000, varies: 0 } }])
    const now = runOf(line, { name: 'One piece of work', load: 'one', clock: { lasts: 0 } }, slower.changes)
    const card = cardOf(now, { whatIf: slower, compared: one })
    expect(card.state).toBe('onePiece')
    expect(card.whatIf).toBe('A slower agent')
    expect(card.verdict).toEqual({ kind: 'allDone', tone: 'plain', say: 'This scenario sends one piece of work', more: 'There is nothing to queue.' })
    expect(card.headline).toBe(runHeadline(now.run, now.graph))
    expect(card.headline).not.toBe(runHeadline(one.run, one.graph))
    for (const each of card.rows) expect(typeof each.was, each.id).toBe('string')
    expect(row(card, 'leadTime')).toMatchObject({ was: formatSpan(one.run.totals.leadTime?.typical ?? 0), better: false })
    // The card of one piece of work has no line of what changed (10.3; 12.2 gives it "for a load"), though
    // `whatChanged` has a sentence for these two runs: the rows say "was", and the results as text follow the card.
    expect(whatChanged(now.run, one.run, now.graph, { scenario: now.scenario, whatIf: slower })).not.toBeNull()
    expect(card.changed).toBeNull()
    const said = resultsText(now.run, now.graph, now.reader, { was: one.run, whatIf: slower }).split('\n\n')
    expect(said[1]).toBe('This scenario sends one piece of work. There is nothing to queue.')
    expect(said[2].split('\n')[1]).toBe(`Lead time: ${row(card, 'leadTime').value}, ${row(card, 'leadTime').detail} (was ${row(card, 'leadTime').was})`)
    expect(card.offers).toEqual([{ label: KEEP_ARRIVING_TITLE, action: 'stream' }])
    expect(card.tries).toEqual([])
    // With nothing to compare with, nothing changed.
    expect(cardOf(one).changed).toBeNull()
  })

  it('a tour: nothing travels, with a run or without, and the one offer keeping work arriving', () => {
    const steps: ScenarioStep[] = [
      { id: 't1', hops: [], say: 'Tickets come in here.', at: { node: 'tickets' } },
      { id: 't2', hops: [], say: 'A person reads every change.', at: { node: 'reviewer' } },
    ]
    const tour = runOf(line, { name: 'The line, part by part', load: 'one', steps, clock: { lasts: 0 } })
    expect(isTour(tour.scenario)).toBe(true)
    for (const card of [cardOf(tour), scorecard({ run: null, graph: tour.graph, scenario: tour.scenario, whatIf: null, compared: null, problems: [] })]) {
      expect(card.state).toBe('tour')
      expect(card.verdict).toEqual({ kind: 'nothingArrives', tone: 'plain', say: 'This scenario is a tour of the drawing: nothing travels' })
      if (card.verdict.kind === 'workingOut') throw new Error('a tour is not being worked out')
      expect(verdictText(card.verdict)).toBe('This scenario is a tour of the drawing: nothing travels.')
      expect(card.offers).toEqual([{ label: KEEP_ARRIVING_TITLE, action: 'stream' }])
      expect(card.rows).toEqual([])
      expect(card.findings).toEqual([])
      expect(card.tries).toEqual([])
    }
    // Given a stream it is a tour no more: it has a load, and the card has a result.
    const sent = runOf(line, { name: 'The line, part by part', load: 'stream', steps })
    expect(cardOf(sent).state).toBe('ready')
    expect(cardOf(sent).rows.map((each) => each.id)).toEqual(FIVE)
  })

  it('a factory whose first run is not ready yet: "Working it out…", and nothing made up', () => {
    const card = scorecard({ run: null, graph: week.graph, scenario: week.scenario, whatIf: null, compared: null, problems: [] })
    expect(card.state).toBe('ready')
    expect(card.verdict).toEqual({ kind: 'workingOut', tone: 'plain', say: 'Working it out…' })
    expect(card.rows).toEqual([])
    expect(card.findings).toEqual([])
    expect(card.headline).toBe('')
    expect(card.scenario).toBe('A working week')
    expect(card.luck).toBe('Run 1')
  })

  it('something will not run: a line over the verdict and the way to Build', () => {
    const error = (say: string): FactoryProblem => ({ level: 'error', code: 'unreached', at: { node: 'agent' }, say })
    const warning: FactoryProblem = { level: 'warning', code: 'badEndsHere', at: { node: 'agent' }, say: 'x' }
    expect(cardOf(week).problems).toBeNull()
    expect(cardOf(week, { problems: [warning] }).problems).toBeNull()
    const one = cardOf(week, { problems: [error('a'), warning] })
    expect(one.problems).toBe('1 thing will not run. See it in Build.')
    expect(one.offers).toEqual([{ label: 'Go to Build', action: 'build' }])
    expect(cardOf(week, { problems: [error('a'), error('b')] }).problems).toBe('2 things will not run. See them in Build.')
  })

  it('nothing finished: lead time and cost say "none" with the reason, and a week is offered', () => {
    const slow = runOf(line, { clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'agent' }, set: { takes: 10 * HOUR, varies: 0 } }] })
    const card = cardOf(slow)
    expect(card.state).toBe('ready')
    expect(card.verdict.kind).toBe('nothingFinished')
    expect(row(card, 'leadTime')).toEqual({ id: 'leadTime', label: 'Lead time', value: 'none', detail: 'nothing finished' })
    expect(row(card, 'cost')).toEqual({ id: 'cost', label: 'Cost', value: 'none', detail: `nothing finished, ${formatMoney(slow.run.totals.cost)} spent` })
    expect(row(card, 'done')).toEqual({ id: 'done', label: 'Done', value: `0 of ${slow.run.totals.started}` })
    expect(card.offers).toEqual([{ label: 'Run for a week', action: 'week' }])
    // A run that already lasts a week is not offered one.
    const longer = runOf(line, { changes: [{ target: { node: 'agent' }, set: { takes: 10 * DAY, varies: 0 } }] })
    expect(cardOf(longer).verdict.kind).toBe('nothingFinished')
    expect(cardOf(longer).offers).toEqual([])
  })

  it('work that stops moving: the way to Build', () => {
    const stuck = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 3 }], changes: [{ target: { node: 'reviewer' }, set: { hours: 'closed' } }], clock: { lasts: 0 } })
    const card = cardOf(stuck)
    expect(card.state).toBe('ready')
    expect(card.verdict.kind).toBe('stalled')
    expect(card.offers).toEqual([{ label: 'See it in Build', action: 'build' }])
  })
})

describe('scorecard: the parts of 10.3 for a run that is ready, with nothing to compare with', () => {
  const card = cardOf(week)
  const { totals, stations } = week.run

  it('part 1: the scenario and what the numbers cover', () => {
    expect(card.scenario).toBe('A working week')
    expect(card.covers).toBe('whole run')
    expect(card.coversTip).toBe('The result of the whole run, Mon 09:00 to Sat 09:00, not of what has played so far.')
  })

  it('part 2: the load in words, as `loadWords` says it, when the document is handed over', () => {
    const withDoc = (ran: Ran): Scorecard => scorecard({ run: ran.run, graph: ran.graph, scenario: ran.scenario, whatIf: null, compared: null, problems: [], reader: ran.reader, doc: line })
    expect(withDoc(week).load).toBe(loadWords(line, week.scenario))
    expect(withDoc(week).load).toBe('a stream for 5 days')
    const forty = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }], clock: { lasts: 0 } })
    expect(withDoc(forty)).toMatchObject({ state: 'ready', load: '40 at once' })
    // The cards with no result say their load too: one piece of work, a tour, a run that is not ready yet.
    const one = runOf(line, { load: 'one', clock: { lasts: 0 } })
    expect(withDoc(one)).toMatchObject({ state: 'onePiece', load: 'one piece of work' })
    const steps: ScenarioStep[] = [{ id: 't1', hops: [], say: 'Tickets come in here.', at: { node: 'tickets' } }]
    expect(withDoc(runOf(line, { load: 'one', steps, clock: { lasts: 0 } }))).toMatchObject({ state: 'tour', load: 'a tour' })
    expect(scorecard({ run: null, graph: week.graph, scenario: week.scenario, whatIf: null, compared: null, problems: [], doc: line }).load).toBe('a stream for 5 days')
    // With no document there is no load to say, and nothing else of the card differs.
    expect(cardOf(week)).not.toHaveProperty('load')
    expect({ ...withDoc(week), load: undefined }).toEqual({ ...cardOf(week), load: undefined })
  })

  it('part 3: the what-if on the stage, or null for "No what-if"', () => {
    expect(card.whatIf).toBeNull()
    const second = whatIf('A second reviewer', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    expect(cardOf(runOf(line, {}, second.changes), { whatIf: second, compared: week }).whatIf).toBe('A second reviewer')
  })

  it('the headline is the strip\'s sentence for the run (2.5)', () => {
    expect(card.headline).toBe(runHeadline(week.run, week.graph))
    expect(card.headline).toMatch(/^[\d,]+ of [\d,]+ done, /)
  })

  it('parts 4, 5 and 10 are what verdict.ts says, with nothing added', () => {
    expect(card.verdict).toEqual(verdict(week.run, week.graph, week.reader))
    expect(card.verdict).toMatchObject({ kind: 'fallsBehind', at: 'reviewer' })
    expect(card.changed).toBeNull()
    // Asked with the card's reader (ai-factory-toc.md, T4.4): the week falls behind at the reviewer, so the things to
    // try are for the bottleneck, in the playbook's order. Asked without it, they are as built, in the table's.
    expect(card.tries).toEqual(thingsToTry(week.run, week.graph, { scenario: week.scenario, whatIf: null }, week.reader))
    expect(card.tries.map((one) => one.label)).toEqual(['Try: works all hours', 'Try: one more at once'])
    expect(thingsToTry(week.run, week.graph, { scenario: week.scenario, whatIf: null }).map((one) => one.label)).toEqual(['Try: one more at once', 'Try: works all hours'])
    expect(card.tries.every((one) => one.changes.every((change) => 'node' in change.target && change.target.node === 'reviewer'))).toBe(true)
    expect(card.notes).toEqual(notes(week.run, week.graph, false, week.reader))

    const second = whatIf('A second reviewer', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    const now = runOf(line, {}, second.changes)
    const compared = cardOf(now, { whatIf: second, compared: week })
    expect(compared.verdict).toEqual(verdict(now.run, now.graph, now.reader, week.run))
    expect(compared.verdict.say).toBe('Still falls behind at Reviewer')
    expect(compared.changed).toBe(whatChanged(now.run, week.run, now.graph, { scenario: now.scenario, whatIf: second }))
    expect(compared.changed).not.toBeNull()
    expect(compared.notes).toEqual(notes(now.run, now.graph, true, now.reader))
  })

  it('parts 6 and 8: five rows in the card\'s order, each number the number in the totals', () => {
    expect(card.rows.map((one) => one.id)).toEqual(FIVE)
    expect(card.rows.map((one) => one.label)).toEqual(['Done', 'Lead time', 'Waits most', 'People', 'Cost'])
    expect(card.rows[0].label).toBe(MEASURES.done.name)
    expect(card.rows[1].label).toBe(MEASURES.leadTime.name)

    // A stream says its rate too, in the words module's form: by the day for a week.
    expect(row(card, 'done')).toEqual({ id: 'done', label: 'Done', value: `${formatCount(totals.done)} of ${formatCount(totals.started)}`, detail: formatRate(totals.done, week.run.ended) })
    expect(row(card, 'done').detail).toMatch(/^[\d.,]+ a day$/)
    expect(row(card, 'leadTime')).toEqual({
      id: 'leadTime',
      label: 'Lead time',
      value: `${formatSpan(totals.leadTime?.typical ?? 0)} typical`,
      detail: `${formatSpan(totals.leadTime?.slow ?? 0)} slow`,
    })
    expect(totals.bottleneck).toBe('reviewer')
    // The line stands at the reviewer, who is no waiting place: the shape to change is the shape itself.
    expect(row(card, 'waitsMost')).toEqual({
      id: 'waitsMost',
      label: 'Waits most',
      value: 'Reviewer',
      detail: `${formatCount(stations.reviewer.longestLine)} in line, ${formatSpan(stations.reviewer.longestWait)}`,
      at: 'reviewer',
      toChange: 'reviewer',
    })
    expect(totals.touches).toBe(totals.done)
    expect(row(card, 'people')).toEqual({ id: 'people', label: 'People', value: formatSpan(totals.peopleTime), detail: '1 time for each one done' })
    expect(row(card, 'cost')).toEqual({
      id: 'cost',
      label: 'Cost',
      value: `${formatMoney(totals.costPerDone ?? 0)} each`,
      detail: `${formatMoney(totals.cost)}, ${formatTokens(totals.tokens)}`,
    })
    // No run to compare with: no "was" anywhere.
    expect(card.rows.every((one) => one.was === undefined && one.better === undefined)).toBe(true)
  })

  it('a day is said by the hour, as 10.5 has it for every rate', () => {
    const day = runOf(line, { clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'reviewer' }, set: { workers: 4, hours: 'always' } }] })
    expect(row(cardOf(day), 'done').detail).toBe(formatRate(day.run.totals.done, day.run.ended))
    expect(row(cardOf(day), 'done').detail).toMatch(/^[\d.]+ an hour$/)
  })

  it('"Waits most" on a line that stands in an inbox names who the line is for, and that one is the shape to change', () => {
    // The step frees its place while it asks, so the line is seen in the inbox the reviewer serves.
    const letsGo: ScenarioChange[] = [{ target: { edge: 'ask' }, set: { parks: true } }]
    const ran = runOf(batch, {}, letsGo)
    expect(ran.run.totals.bottleneck).toBe('inbox')
    expect(ran.graph.stations.get('inbox')?.role).toBe('wait')
    const { inbox } = ran.run.stations
    expect(row(cardOf(ran), 'waitsMost')).toEqual({
      id: 'waitsMost',
      label: 'Waits most',
      value: 'Inbox, for Reviewer',
      detail: `${formatCount(inbox.longestLine)} in line, ${formatSpan(inbox.longestWait)}`,
      at: 'inbox',
      toChange: 'reviewer',
    })
    // One reading of who a line is for: the findings' (`servedBy`), which is verdict.ts's shape to change too.
    expect(servedBy(ran.run, ran.graph, 'inbox')).toBe('reviewer')
    expect(row(cardOf(ran), 'waitsMost').toChange).toBe(shapeToChange(ran.run, ran.graph, ran.reader))
  })

  it('a row selects the shape it names: where most of the work fails, "Waits most" still goes to who the line is for', () => {
    // Nothing is dropped, the step frees its place while it asks, and the reviewer, busy nine minutes in ten, turns
    // down seven in ten: most of the work fails at the step, which has no way on for it, while a line stands
    // in the inbox.
    const fails: ScenarioChange[] = [
      { target: { edge: 'ask' }, set: { parks: true } },
      { target: { node: 'filter' }, set: { outcomes: { kept: 1 } } },
      { target: { node: 'reviewer' }, set: { outcomes: { approved: 0.3, rejected: 0.7 }, hours: 'always', workers: 1, takes: 540, varies: 0 } },
    ]
    const ran = runOf(batch, {}, fails)
    const said = verdict(ran.run, ran.graph, ran.reader)
    expect(said).toMatchObject({ kind: 'mostFails', tone: 'bad', at: 'step' })
    expect(ran.run.totals.bottleneck).toBe('inbox')
    const made = cardOf(ran)
    expect(made.verdict).toEqual(said)
    // Shift+Y and the things to try go to the shape the verdict names …
    expect(shapeToChange(ran.run, ran.graph, ran.reader)).toBe('step')
    // … and the row goes on naming whoever serves the line, and selects that shape.
    expect(row(made, 'waitsMost')).toMatchObject({ value: 'Inbox, for Reviewer', at: 'inbox', toChange: 'reviewer' })
  })

  it('"nothing waits" when no wait reached a minute', () => {
    const quick = runOf(line, { changes: [{ target: { node: 'reviewer' }, set: { workers: 0, hours: 'always' } }, { target: { node: 'agent' }, set: { workers: 0 } }] })
    expect(Math.max(...Object.values(quick.run.stations).map((one) => one.longestWait))).toBeLessThan(60)
    expect(row(cardOf(quick), 'waitsMost')).toEqual({ id: 'waitsMost', label: 'Waits most', value: 'nothing waits', detail: 'no wait reached a minute' })
  })

  it('"none: nobody is asked" when no shape worked by a person took part', () => {
    const noPerson = runOf(line, { changes: [{ target: { node: 'reviewer' }, set: skipSet(week.graph.stations.get('reviewer') as never) }] })
    expect(row(cardOf(noPerson), 'people')).toEqual({ id: 'people', label: 'People', value: 'none', detail: 'nobody is asked' })
  })

  it('people who are asked and have not got to it yet are not "nobody"', () => {
    const night = runOf(line, { clock: { day: 0, hour: 18, lasts: 6 * HOUR } })
    expect(night.run.totals.peopleTime).toBe(0)
    const waiting = night.run.stations.reviewer.arrived
    expect(waiting).toBeGreaterThan(1)
    expect(row(cardOf(night), 'people')).toEqual({ id: 'people', label: 'People', value: 'none yet', detail: `${waiting} wait for a person` })
  })

  it('people asked for work that never finished says how often they were asked', () => {
    const rejects = runOf(line, { clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'reviewer' }, set: { outcomes: { rejected: 1 }, hours: 'always', workers: 4 } }] })
    const { totals: all } = rejects.run
    expect(all.done).toBe(0)
    expect(row(cardOf(rejects), 'people')).toEqual({ id: 'people', label: 'People', value: formatSpan(all.peopleTime), detail: `asked ${all.touches} times` })
  })

  it('a person who is seldom needed is said as once for every so many', () => {
    // The step asks for one in twenty of what the filter keeps.
    const seldom = runOf(batch, { changes: [{ target: { edge: 'ask' }, set: { share: 0.05 } }, { target: { node: 'reviewer' }, set: { outcomes: { approved: 1 } } }] })
    const { totals: all } = seldom.run
    expect(all.touches / all.done).toBeLessThan(0.1)
    expect(row(cardOf(seldom), 'people').detail).toBe(`once for every ${Math.round(all.done / all.touches)} done`)
  })

  it('how often a person is needed is said as the words module says an average: the row rounds nothing itself', () => {
    // An average that is no whole number: one in ten asks is turned down and the step asks again.
    const mails = batchWeek.run.totals
    const each = mails.touches / mails.done
    expect(Number.isInteger(each)).toBe(false)
    expect(row(cardOf(batchWeek), 'people').detail).toBe(`${formatAverage(each)} times for each one done`)
    expect(row(cardOf(batchWeek), 'people').detail).toMatch(/^\d\.\d times for each one done$/)
    // Once for each: "1 time", in the singular.
    expect(formatAverage(totals.touches / totals.done)).toBe('1')
    expect(row(card, 'people').detail).toBe('1 time for each one done')
    // A count of a thousand and more has its thousands grouped, as every count on the card has.
    const asked = runOf(line, { changes: [{ target: { node: 'tickets' }, set: { every: 300 } }, { target: { node: 'reviewer' }, set: { outcomes: { rejected: 1 }, hours: 'always', workers: 0 } }] })
    expect(asked.run.totals.done).toBe(0)
    expect(asked.run.totals.touches).toBeGreaterThanOrEqual(1000)
    expect(row(cardOf(asked), 'people').detail).toBe(`asked ${formatAverage(asked.run.totals.touches)} times`)
    expect(row(cardOf(asked), 'people').detail).toMatch(/^asked \d,\d{3} times$/)
  })

  it('"Escaped" is no row while no flawed work escaped', () => {
    expect(totals.escaped).toBe(0)
    expect(card.rows.some((one) => one.id === 'escaped')).toBe(false)
  })

  it('part 9: the first two of the findings about the run, as the findings module says them', () => {
    for (const ran of [week, batchWeek]) {
      const all = findingsOf(ran.run, ran.graph, ran.reader)
      expect(cardOf(ran).findings).toEqual(all.slice(0, 2))
      expect(cardOf(ran).findings.length).toBeLessThanOrEqual(2)
    }
    // The batch has work that ends failed with no way on: a finding says so, at the shape it ends at.
    expect(batchWeek.run.totals.failed).toBeGreaterThan(0)
    expect(findingsOf(batchWeek.run, batchWeek.graph, batchWeek.reader).map((one) => one.code)).toContain('endedBadly')
  })

  it('what was dropped, with the shape that dropped it: no finding says it, so the card does', () => {
    const mails = cardOf(batchWeek)
    expect(batchWeek.run.totals.dropped).toBeGreaterThan(0)
    expect(mails.dropped).toBe(`${formatCount(batchWeek.run.totals.dropped)} dropped at Filter`)
    expect(card.dropped).toBeNull()
  })

  it('what failed is the findings\' to say, with no way on and after giving up told apart: the card has no line of its own for it', () => {
    // CI sends what failed back to the agent, which gives up after three laps; what it rejects has no way on.
    const doc = factoryDoc(
      [
        { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 1800, varies: 1 },
        { id: 'agent', label: 'Coding agent', by: 'agent', workers: 4, takes: 300, laps: 3 },
        { id: 'ci', label: 'CI pipeline', by: 'code', takes: 60, outcomes: { passed: 0.3, failed: 0.5, rejected: 0.2 } },
        { id: 'merged', label: 'Merged', by: 'system' },
      ],
      [
        { id: 'toAgent', from: 'tickets', to: 'agent' },
        { id: 'toCi', from: 'agent', to: 'ci' },
        { id: 'back', from: 'ci', to: 'agent', on: 'failed' },
        { id: 'ok', from: 'ci', to: 'merged', on: 'passed' },
      ],
    )
    const ran = runOf(doc, { clock: { lasts: 2 * DAY } })
    const failed = ran.reader.cases().filter((one) => one.fate === 'failed')
    const gave = failed.filter((one) => one.outcome === 'gaveUp')
    const stuck = failed.filter((one) => one.outcome !== 'gaveUp')
    expect(gave.length).toBeGreaterThan(0)
    expect(stuck.length).toBeGreaterThan(gave.length)
    const made = cardOf(ran)
    // Two findings, most work first: what was rejected at CI pipeline, then what gave up at the agent.
    expect(made.findings.map((one) => [one.code, one.at, one.cases?.length])).toEqual([
      ['endedBadly', 'ci', stuck.length],
      ['endedBadly', 'agent', gave.length],
    ])
    expect(made.findings[0].say).toMatch(/ rejected at CI pipeline\. Nothing leaves CI pipeline for rejected, so the work stops there\.$/)
    expect(made.findings[1].say).toMatch(/ gave up at Coding agent\. /)
    // "See" goes to the shape with no way on: the first finding brings Build's fix for it.
    expect(made.findings[0].advice).toEqual({ code: 'badEndsHere', at: { node: 'ci' }, outcome: 'rejected' })
    // The first wave's own line and its list of kinds are not on the card any more (the findings; the one legend, 2.7).
    expect(made).not.toHaveProperty('failed')
    expect(made).not.toHaveProperty('kinds')
  })

  it('dropped at several shapes names the one that dropped most', () => {
    // The last shape also drops one in ten of what reaches it.
    const two = runOf(batch, { changes: [{ target: { node: 'sent' }, set: { outcomes: { done: 0.9, dropped: 0.1 } } }] })
    expect(two.run.totals.dropped).toBeGreaterThan(batchWeek.run.totals.dropped)
    expect(cardOf(two).dropped).toBe(`${formatCount(two.run.totals.dropped)} dropped, most at Filter`)
  })

  it('part 11: the luck the run was drawn with', () => {
    expect(card.luck).toBe('Run 1')
    expect(cardOf(runOf(line, { clock: { seed: 7 } })).luck).toBe('Run 7')
  })

  it('makes its own reader when it is given none, and says the same', () => {
    expect(scorecard({ run: week.run, graph: week.graph, scenario: week.scenario, whatIf: null, compared: null, problems: [] })).toEqual(card)
  })
})

describe('scorecard: when two runs are compared, "was" stands beside every row', () => {
  const second = whatIf('A second reviewer', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
  const now = runOf(line, {}, second.changes)
  const card = cardOf(now, { whatIf: second, compared: week })
  const a = now.run.totals
  const b = week.run.totals

  it('every row has the other run\'s number in the row\'s own words', () => {
    expect(card.rows.map((one) => one.id)).toEqual(FIVE)
    for (const one of card.rows) expect(typeof one.was, one.id).toBe('string')
    // The same load in both runs: what was done, without what started.
    expect(row(card, 'done').was).toBe(formatCount(b.done))
    expect(row(card, 'leadTime').was).toBe(formatSpan(b.leadTime?.typical ?? 0))
    // The same shape waits most in both: its longest line in the other run, as a count.
    expect(row(card, 'waitsMost')).toMatchObject({ value: 'Reviewer', at: 'reviewer', toChange: 'reviewer', was: formatCount(week.run.stations.reviewer.longestLine) })
    expect(row(card, 'people').was).toBe(formatSpan(b.peopleTime))
    expect(row(card, 'cost').was).toBe(formatMoney(b.costPerDone ?? 0))
  })

  it('better or worse as MEASURES has it, and only where the two differ by more than THRESHOLDS.differs', () => {
    // A second reviewer gets more done, sooner, with a shorter line, for more of people's time.
    expect(a.done).toBeGreaterThan(b.done)
    expect(row(card, 'done').better).toBe(true)
    expect(MEASURES.done.better).toBe('more')
    expect(row(card, 'leadTime').better).toBe(lessIsBetter(a.leadTime?.typical ?? 0, b.leadTime?.typical ?? 0))
    expect(row(card, 'leadTime').better).toBe(true)
    expect(MEASURES.leadTime.better).toBe('less')
    expect(row(card, 'waitsMost').better).toBe(lessIsBetter(now.run.stations.reviewer.longestLine, week.run.stations.reviewer.longestLine))
    expect(row(card, 'waitsMost').better).toBe(true)
    // More of people's time is worse, though more got done with it.
    expect(a.peopleTime).toBeGreaterThan(b.peopleTime)
    expect(row(card, 'people').better).toBe(false)
    expect(MEASURES.peopleTime.better).toBe('less')
    expect(row(card, 'cost').better).toBe(lessIsBetter(a.costPerDone ?? 0, b.costPerDone ?? 0))
    expect(MEASURES.costPerDone.better).toBe('less')
  })

  it('swapped, better is worse and "was" is this run\'s number', () => {
    const swapped = cardOf(week, { compared: now })
    expect(swapped.rows.map((one) => one.better)).toEqual(card.rows.map((one) => (one.better === null || one.better === undefined ? null : !one.better)))
    expect(row(swapped, 'done').was).toBe(formatCount(a.done))
    expect(row(swapped, 'people').was).toBe(formatSpan(a.peopleTime))
  })

  it('a run compared with itself: "was" on every row, reading like the number, and no row better or worse', () => {
    const same = cardOf(week, { compared: week })
    expect(same.rows.map((one) => one.better)).toEqual([null, null, null, null, null])
    expect(row(same, 'done')).toMatchObject({ value: `${formatCount(b.done)} of ${formatCount(b.started)}`, was: formatCount(b.done) })
    expect(row(same, 'leadTime')).toMatchObject({ value: `${formatSpan(b.leadTime?.typical ?? 0)} typical`, was: formatSpan(b.leadTime?.typical ?? 0) })
    expect(row(same, 'waitsMost').was).toBe(formatCount(week.run.stations.reviewer.longestLine))
    expect(row(same, 'people')).toMatchObject({ value: formatSpan(b.peopleTime), was: formatSpan(b.peopleTime) })
    expect(row(same, 'cost')).toMatchObject({ value: `${formatMoney(b.costPerDone ?? 0)} each`, was: formatMoney(b.costPerDone ?? 0) })
  })

  it('a what-if that moves nothing the card measures: "was" on every row and no triangle', () => {
    // Chance belongs to the piece of work (4.4): a model that takes three times as long changes no luck elsewhere.
    const slower = whatIf('A slower model', [{ target: { node: 'model' }, set: { takes: 18 } }])
    const slow = cardOf(runOf(line, {}, slower.changes), { whatIf: slower, compared: week })
    for (const one of slow.rows) {
      expect(typeof one.was, one.id).toBe('string')
      expect(one.better, one.id).toBeNull()
    }
    expect(slow.verdict.say).toBe('Still falls behind at Reviewer')
  })

  it('no mark beside a "was" that reads like the number beside it, though the two differ by more than THRESHOLDS.differs', () => {
    // A reviewer who takes twenty seconds less than twenty minutes: the typical lead time is over 1% shorter,
    // which "1.5 days" does not show, and the slow one reads as it did.
    const quicker = whatIf('A quicker reviewer', [{ target: { node: 'reviewer' }, set: { takes: 1180 } }])
    const ran = runOf(line, {}, quicker.changes)
    const lead = ran.run.totals.leadTime
    const before = b.leadTime
    if (!lead || !before) throw new Error('nothing finished on the line with a reviewer')
    expect(far(lead.typical, before.typical)).toBe(true)
    expect(formatSpan(lead.typical)).toBe(formatSpan(before.typical))
    expect(formatSpan(lead.slow)).toBe(formatSpan(before.slow))
    const made = cardOf(ran, { whatIf: quicker, compared: week })
    // The row says the other run's number, and no mark: a mark would be the one thing on the card to say they differ.
    expect(row(made, 'leadTime')).toMatchObject({ value: `${formatSpan(lead.typical)} typical`, was: formatSpan(before.typical), better: null })
    // Where the two read differently the mark stands, as before: a reviewer who takes twenty-one minutes gets
    // fewer done, for more each.
    const slower = whatIf('A slower reviewer', [{ target: { node: 'reviewer' }, set: { takes: 1260 } }])
    const slow = runOf(line, {}, slower.changes)
    const worse = cardOf(slow, { whatIf: slower, compared: week })
    expect(row(worse, 'done').value).not.toBe(`${row(worse, 'done').was} of ${formatCount(slow.run.totals.started)}`)
    expect(row(worse, 'done').better).toBe(false)
    expect(row(worse, 'cost').value).not.toBe(`${row(worse, 'cost').was} each`)
    expect(row(worse, 'cost').better).toBe(false)
    // And no row of either card has a mark beside a "was" that is one of the row's own numbers.
    for (const one of [...made.rows, ...worse.rows]) {
      if (one.was === one.value || `${one.was} typical` === one.value || `${one.was} each` === one.value || one.was === one.detail) expect(one.better, one.id).toBeNull()
    }
  })

  describe('the one "was" of "Lead time" is the pair a person can tell apart', () => {
    /** The row "Lead time" of the line with a reviewer under one change, beside the line as drawn, and the two runs' lead times. */
    function beside(changes: ScenarioChange[], scenario: Parameters<typeof runOf>[1] = {}): { made: ScoreRow; back: ScoreRow; text: string; lead: { typical: number; slow: number }; before: { typical: number; slow: number } } {
      const drawn = runOf(line, scenario)
      const ran = runOf(line, scenario, changes)
      const lead = ran.run.totals.leadTime
      const before = drawn.run.totals.leadTime
      if (!lead || !before) throw new Error('nothing finished on the line with a reviewer')
      const staged = whatIf('Another reviewer', changes)
      return {
        made: row(cardOf(ran, { whatIf: staged, compared: drawn }), 'leadTime'),
        back: row(cardOf(drawn, { compared: ran }), 'leadTime'),
        text: resultsText(ran.run, ran.graph, ran.reader, { was: drawn.run, whatIf: staged }),
        lead,
        before,
      }
    }
    const takes = (seconds: number): ScenarioChange[] => [{ target: { node: 'reviewer' }, set: { takes: seconds } }]
    const told = (a: number, b: number): boolean => formatSpan(a) !== formatSpan(b)

    it('the pair the rule names: the typical times read the same and the slow ones do not, so the row says the slow one, said so, with its mark', () => {
      // A reviewer who takes twenty-one minutes for twenty, a working week: the typical lead time is 2.7% longer
      // and reads "1.5 days" in both runs; the slow one reads "2.9 days" where it was "2.8 days".
      const { made, back, text, lead, before } = beside(takes(1260))
      expect(far(lead.typical, before.typical)).toBe(true)
      expect(told(lead.typical, before.typical)).toBe(false)
      expect(far(lead.slow, before.slow)).toBe(true)
      expect(told(lead.slow, before.slow)).toBe(true)
      expect(lead.slow).toBeGreaterThan(before.slow)
      // The row says in a field of its own that its "was" is the slow time: whoever draws it reads that, not the words.
      expect(made).toEqual({ id: 'leadTime', label: 'Lead time', value: `${formatSpan(lead.typical)} typical`, detail: `${formatSpan(lead.slow)} slow`, was: `${formatSpan(before.slow)} slow`, wasIsSlow: true, better: false })
      expect(MEASURES.leadTimeSlow.better).toBe('less')
      // The other way round the slow ones were slower: better, and "was" is this run's slow time.
      expect(back).toMatchObject({ value: `${formatSpan(before.typical)} typical`, detail: `${formatSpan(before.slow)} slow`, was: `${formatSpan(lead.slow)} slow`, wasIsSlow: true, better: true })
      // The results as text say the same pair.
      expect(text).toContain(`\nLead time: ${formatSpan(lead.typical)} typical, ${formatSpan(lead.slow)} slow (was ${formatSpan(before.slow)} slow)\n`)
      // And a kept run, which is compared by its summary, the same.
      const drawn = runOf(line)
      const ran = runOf(line, {}, takes(1260))
      const kept = summarize(drawn.run, 'Before', '2026-11-23T10:00:00.000Z')
      const against = scorecard({ run: ran.run, graph: ran.graph, scenario: ran.scenario, whatIf: null, compared: { totals: kept.totals, stations: kept.stations, name: kept.name }, problems: [], reader: ran.reader })
      expect(row(against, 'leadTime')).toEqual(made)
    })

    it('only the slow ones moved: typical times within 1% of each other, slow ones over 1% apart and reading differently', () => {
      const { made, lead, before } = beside(takes(1230))
      expect(far(lead.typical, before.typical)).toBe(false)
      expect(far(lead.slow, before.slow)).toBe(true)
      expect(told(lead.slow, before.slow)).toBe(true)
      expect(made).toMatchObject({ value: `${formatSpan(lead.typical)} typical`, was: `${formatSpan(before.slow)} slow`, better: false })
    })

    it('slow times that read differently within 1% of each other are said, with no mark, as on every row', () => {
      const { made, lead, before } = beside(takes(1205))
      expect(told(lead.typical, before.typical)).toBe(false)
      expect(far(lead.slow, before.slow)).toBe(false)
      expect(told(lead.slow, before.slow)).toBe(true)
      expect(made).toMatchObject({ detail: `${formatSpan(lead.slow)} slow`, was: `${formatSpan(before.slow)} slow`, better: null })
    })

    it('slow times that read the same are never said, however far apart: the typical time, and no mark', () => {
      // A working day: the slow ones are over 1% apart and both read "3.8 h"; the typical ones are within 1%.
      const { made, text, lead, before } = beside(takes(1210), { clock: { lasts: 8 * HOUR } })
      expect(far(lead.typical, before.typical)).toBe(false)
      expect(far(lead.slow, before.slow)).toBe(true)
      expect(told(lead.slow, before.slow)).toBe(false)
      expect(made).toMatchObject({ value: `${formatSpan(lead.typical)} typical`, was: formatSpan(before.typical), better: null })
      expect('wasIsSlow' in made).toBe(false)
      expect(text).toContain(`\nLead time: ${formatSpan(lead.typical)} typical, ${formatSpan(lead.slow)} slow (was ${formatSpan(before.typical)})\n`)
    })

    it('typical times that read differently and are over 1% apart: the typical time with its mark, whatever the slow ones do', () => {
      const { made, lead, before } = beside([{ target: { node: 'reviewer' }, set: { workers: 2 } }])
      expect(far(lead.typical, before.typical)).toBe(true)
      expect(told(lead.typical, before.typical)).toBe(true)
      expect(told(lead.slow, before.slow)).toBe(true)
      expect(made).toMatchObject({ was: formatSpan(before.typical), better: lead.typical < before.typical })
    })

    it('every corner of the rule, the other run\'s two lead times set by hand in a kept summary', () => {
      // The run on the stage is the engine's; only what it is compared with is made up, a little off and far
      // off either number. Forty at once has a typical time a hair from where its reading changes, the week a
      // slow one: between them every pairing but one is met (both within 1% and both reading differently).
      const forty = runOf(line, { load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }], clock: { lasts: 0 } })
      const met = new Set<string>()
      for (const ran of [week, forty]) {
        const lead = ran.run.totals.leadTime
        if (!lead) throw new Error('nothing finished on the line with a reviewer')
        const kept = summarize(ran.run, 'Kept', '2026-11-23T10:00:00.000Z')
        for (const typical of [1, 1.005, 1.02, 1.2].map((by) => lead.typical * by)) {
          for (const slow of [1, 1.005, 0.985, 1.2].map((by) => lead.slow * by)) {
            const made = row(scorecard({ run: ran.run, graph: ran.graph, scenario: ran.scenario, whatIf: null, compared: { totals: { ...kept.totals, leadTime: { typical, slow } }, stations: kept.stations, name: kept.name }, problems: [], reader: ran.reader }), 'leadTime')
            const corner: [boolean, boolean, boolean, boolean] = [far(lead.typical, typical), told(lead.typical, typical), far(lead.slow, slow), told(lead.slow, slow)]
            const [typicalFar, typicalTold, slowFar, slowTold] = corner
            met.add(corner.map((one) => (one ? 'y' : 'n')).join(''))
            // The slow one where it can be told apart and the typical one cannot, or where both can and only the slow ones are over 1% apart.
            const slowSaid = slowTold && (!typicalTold || (!typicalFar && slowFar))
            const where = `${formatSpan(lead.typical)} typical, ${formatSpan(lead.slow)} slow beside ${formatSpan(typical)}, ${formatSpan(slow)}`
            expect(made.was, where).toBe(slowSaid ? `${formatSpan(slow)} slow` : formatSpan(typical))
            // The field says which of the two "was" is, and it is there only where it is the slow one.
            expect(made.wasIsSlow, where).toBe(slowSaid ? true : undefined)
            expect(wasIsSlow(made), where).toBe(slowSaid)
            // The mark is the said pair's own: over 1% apart and reading differently, and less is better.
            expect(made.better, where).toBe(slowSaid ? (slowFar ? lead.slow < slow : null) : typicalFar && typicalTold ? lead.typical < typical : null)
          }
        }
      }
      // Typical: within 1% or over, read alike or not; then the same of the slow ones.
      expect([...met].sort()).toEqual(['nnnn', 'nnny', 'nnyn', 'nnyy', 'nynn', 'nyyn', 'nyyy', 'ynnn', 'ynny', 'ynyn', 'ynyy', 'yynn', 'yyny', 'yyyn', 'yyyy'])
    })
  })

  it('the two rows the rule names, on "Ticket to merged pull request": "People 1.2 days", was 1.2 days, and no mark', () => {
    const sample = loadSample('ticket-to-pull-request')
    if (!sample) throw new Error('the sample ticket-to-pull-request is gone')
    const graph = readFactory(sample)
    const scenario = factoryOf(sample).scenarios.find((one) => one.name === 'A ticket becomes a merged pull request')
    if (!scenario) throw new Error('the example has no scenario "A ticket becomes a merged pull request"')
    const drawn = simulate(graph, scenario)
    for (const name of ['A second reviewer', 'A slower model']) {
      const staged = (scenario.whatIfs ?? []).find((one) => one.name === name)
      if (!staged) throw new Error(`the scenario has no what-if "${name}"`)
      const run = simulate(graph, scenario, { whatIf: staged.id })
      const people = row(scorecard({ run, graph, scenario, whatIf: staged, compared: { ...drawn, name: 'No what-if' }, problems: graph.problems, reader: readRun(run, graph) }), 'people')
      // People's time is over 1% from the other run's, and reads the same to a tenth of a day.
      expect(far(run.totals.peopleTime, drawn.totals.peopleTime), name).toBe(true)
      expect(people.value, name).toBe(formatSpan(run.totals.peopleTime))
      expect(people.was, name).toBe(people.value)
      expect(people.better, name).toBeNull()
    }
  })

  it('another load: what started is said beside what was done, and the load can be kept', () => {
    const twice = whatIf('Twice the work', [{ target: { node: 'tickets' }, set: { every: 600 } }])
    const ran = runOf(line, {}, twice.changes)
    const pushed = cardOf(ran, { whatIf: twice, compared: week })
    expect(far(ran.run.totals.started, b.started)).toBe(true)
    expect(row(pushed, 'done').was).toBe(`${formatCount(b.done)} of ${formatCount(b.started)}`)
    expect(row(pushed, 'done').better).toBe(far(ran.run.totals.done, b.done) ? ran.run.totals.done > b.done : null)
    // "Keep this load and try fixes" makes no what-if: it is offered, and it is never one of the things to try.
    expect(keepLoadOffered(ran.run, ran.graph, { scenario: ran.scenario, whatIf: twice })).toBe(true)
    expect(pushed.offers).toEqual([{ label: 'Keep this load and try fixes', action: 'keepLoad' }])
    expect(pushed.tries).toEqual(thingsToTry(ran.run, ran.graph, { scenario: ran.scenario, whatIf: twice }, ran.reader))
    expect(pushed.tries.every((one) => one.changes.length > 0)).toBe(true)
    // With no load on the stage nothing is offered to keep.
    expect(card.offers).toEqual([])
  })

  it('a "none" beside a number, and a number beside a "none"', () => {
    const noReview = whatIf('No human review', [{ target: { node: 'reviewer' }, set: skipSet(week.graph.stations.get('reviewer') as never) }])
    const skipped = cardOf(runOf(line, {}, noReview.changes), { whatIf: noReview, compared: week })
    expect(row(skipped, 'people')).toEqual({ id: 'people', label: 'People', value: 'none', detail: 'nobody is asked', was: formatSpan(b.peopleTime), better: true })
    const back = cardOf(week, { compared: runOf(line, {}, noReview.changes) })
    expect(row(back, 'people')).toMatchObject({ value: formatSpan(b.peopleTime), was: 'none', better: false })

    // Nothing waits beside a line, and a line beside nothing that waited.
    const none: ScenarioChange[] = [{ target: { node: 'reviewer' }, set: { workers: 0, hours: 'always' } }, { target: { node: 'agent' }, set: { workers: 0 } }]
    const free = runOf(line, {}, none)
    expect(row(cardOf(free, { whatIf: whatIf('No limits', none), compared: week }), 'waitsMost')).toEqual({
      id: 'waitsMost',
      label: 'Waits most',
      value: 'nothing waits',
      detail: 'no wait reached a minute',
      was: `Reviewer, ${formatCount(week.run.stations.reviewer.longestLine)} in line`,
      better: true,
    })
    expect(row(cardOf(week, { compared: free }), 'waitsMost')).toMatchObject({ value: 'Reviewer', was: 'none', better: false })
    // Nothing waits in either: "none", and nothing to say of better or worse.
    expect(row(cardOf(free, { compared: free }), 'waitsMost')).toMatchObject({ value: 'nothing waits', was: 'none', better: null })

    // Nothing finished in the other run.
    const slow = runOf(line, { clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'agent' }, set: { takes: 10 * HOUR, varies: 0 } }] })
    expect(slow.run.totals.leadTime).toBeNull()
    const beside = cardOf(week, { compared: slow })
    expect(row(beside, 'leadTime')).toMatchObject({ was: 'none', better: null })
    expect(row(beside, 'cost')).toMatchObject({ was: 'none', better: null })
    // The row "Lead time" whole, all three ways round: a "was" that is "none" is no slow time, and neither is the
    // typical time beside a run that finished nothing, so the row never carries `wasIsSlow` there (the field is
    // only where "was" is the other run's slow time: a card would keep a second line that ends "was none").
    const lead = b.leadTime
    if (!lead) throw new Error('nothing finished on the line with a reviewer')
    const noneBeside = row(beside, 'leadTime')
    expect(noneBeside).toEqual({ id: 'leadTime', label: 'Lead time', value: `${formatSpan(lead.typical)} typical`, detail: `${formatSpan(lead.slow)} slow`, was: 'none', better: null })
    const besideNone = row(cardOf(slow, { compared: week }), 'leadTime')
    expect(besideNone).toEqual({ id: 'leadTime', label: 'Lead time', value: 'none', detail: 'nothing finished', was: formatSpan(lead.typical), better: null })
    const neither = row(cardOf(slow, { compared: slow }), 'leadTime')
    expect(neither).toEqual({ id: 'leadTime', label: 'Lead time', value: 'none', detail: 'nothing finished', was: 'none', better: null })
    for (const one of [noneBeside, besideNone, neither]) {
      expect('wasIsSlow' in one, `${one.value}, was ${one.was}`).toBe(false)
      expect(wasIsSlow(one), `${one.value}, was ${one.was}`).toBe(false)
    }
    // The same of a kept run that finished nothing, which is compared by its summary.
    const kept = summarize(slow.run, 'Nothing finished', '2026-11-23T10:00:00.000Z')
    const against = scorecard({ run: week.run, graph: week.graph, scenario: week.scenario, whatIf: null, compared: { totals: kept.totals, stations: kept.stations, name: kept.name }, problems: [], reader: week.reader })
    expect(row(against, 'leadTime')).toEqual(noneBeside)
    expect('wasIsSlow' in row(against, 'leadTime')).toBe(false)
  })

  it('a person who is asked and takes no time: "0 s" of this run and of the other, and "none" only where nobody was asked', () => {
    // The reviewer nods at once: every ticket comes to a person, and none of a person's time goes into it.
    const nod: ScenarioChange[] = [{ target: { node: 'reviewer' }, set: { takes: 0, varies: 0, hours: 'always' } }]
    const quick = runOf(line, {}, nod)
    expect(quick.run.totals.peopleTime).toBe(0)
    expect(quick.run.totals.touches).toBeGreaterThan(0)
    // "0 s", as the words module says no time at all: never the row's word for nobody being asked.
    const noTime = formatSpan(0)
    expect(noTime).not.toBe('none')
    // Beside itself: one number, in the same words on both sides of the row.
    expect(row(cardOf(quick, { compared: quick }), 'people')).toMatchObject({ value: noTime, was: noTime, better: null })
    // Beside a run in which people took time, and the other way round.
    expect(row(cardOf(week, { compared: quick }), 'people')).toMatchObject({ value: formatSpan(b.peopleTime), was: noTime, better: false })
    expect(row(cardOf(quick, { whatIf: whatIf('The reviewer nods', nod), compared: week }), 'people')).toMatchObject({ value: noTime, was: formatSpan(b.peopleTime), better: true })
    // The same of a kept run, which is compared by its summary.
    const kept = summarize(quick.run, 'The reviewer nods', '2026-11-23T10:00:00.000Z')
    const against = scorecard({ run: week.run, graph: week.graph, scenario: week.scenario, whatIf: null, compared: { totals: kept.totals, stations: kept.stations, name: kept.name }, problems: [], reader: week.reader })
    expect(row(against, 'people').was).toBe(noTime)
    // And in the results as text.
    expect(resultsText(quick.run, quick.graph, quick.reader, { was: quick.run })).toContain(`\nPeople: ${noTime}, ${row(cardOf(quick), 'people').detail} (was ${noTime})\n`)
  })

  it('the shape that waits most is another one: the row says which it was, and its line', () => {
    const letsGo = whatIf('Lets go while it asks Inbox', [{ target: { edge: 'ask' }, set: { parks: true } }])
    const moved = cardOf(runOf(batch, {}, letsGo.changes), { whatIf: letsGo, compared: batchWeek })
    expect(batchWeek.run.totals.bottleneck).toBe('step')
    expect(row(moved, 'waitsMost')).toMatchObject({
      value: 'Inbox, for Reviewer',
      at: 'inbox',
      toChange: 'reviewer',
      was: `Explain the exceptions, ${formatCount(batchWeek.run.stations.step.longestLine)} in line`,
    })
  })

  it('a kept run is compared by its summary', () => {
    const kept = summarize(week.run, 'Before the second reviewer', '2026-11-23T10:00:00.000Z')
    const against = scorecard({ run: now.run, graph: now.graph, scenario: now.scenario, whatIf: second, compared: { totals: kept.totals, stations: kept.stations, name: kept.name }, problems: [], reader: now.reader })
    expect(against.rows).toEqual(card.rows)
    expect(against.verdict.say).toBe('Still falls behind at Reviewer')
  })

  it('"Escaped" is the sixth row as soon as flawed work escaped in either run, with "was" like the others', () => {
    // Every visit to this agent leaves the work flawed, and nobody on its way catches any (4.5).
    const doc = lineWithReviewer()
    doc.nodes.agent.factory = { ...doc.nodes.agent.factory, flaws: 1 }
    const flawed = runOf(doc)
    const escaped = flawed.run.totals.escaped
    expect(escaped).toBeGreaterThan(0)
    const alone = cardOf(flawed)
    expect(alone.rows.map((one) => one.id)).toEqual([...FIVE, 'escaped'])
    expect(row(alone, 'escaped')).toEqual({ id: 'escaped', label: 'Escaped', value: formatCount(escaped) })
    // Beside the line as it is drawn, where none escapes: worse; and the other way round, better.
    expect(b.escaped).toBe(0)
    expect(row(cardOf(flawed, { compared: week }), 'escaped')).toEqual({ id: 'escaped', label: 'Escaped', value: formatCount(escaped), was: '0', better: false })
    const beside = cardOf(week, { compared: flawed })
    expect(beside.rows.map((one) => one.id)).toEqual([...FIVE, 'escaped'])
    expect(row(beside, 'escaped')).toEqual({ id: 'escaped', label: 'Escaped', value: '0', was: formatCount(escaped), better: true })
    expect(MEASURES.escaped.better).toBe('less')
    // Where none escaped in either run it is no row.
    expect(card.rows.some((one) => one.id === 'escaped')).toBe(false)
  })
})

describe('scorecard on the examples\' own scenarios', () => {
  it('gives a card for every one of them, alone, beside the factory as drawn and beside a kept run, and no sentence has a hole in it', () => {
    let cards = 0
    for (const id of ['ticket-to-pull-request', 'review-bottleneck', 'emails-filtered', 'alarm-at-night', 'agent-platform-2027']) {
      const sample = loadSample(id)
      if (!sample) throw new Error(`the sample ${id} is gone`)
      const graph = readFactory(sample)
      for (const scenario of [...BUILT_IN_SCENARIOS, ...factoryOf(sample).scenarios]) {
        const run = simulate(graph, scenario)
        const reader = readRun(run, graph)
        const other = simulate(graph, scenario, { asDrawn: true, seed: 2 })
        const kept = summarize(other, 'Kept', '2026-11-23T10:00:00.000Z')
        const input = { run, graph, scenario, whatIf: null, problems: graph.problems, reader }
        for (const compared of [null, { ...other, name: 'As drawn' }, { totals: kept.totals, stations: kept.stations, name: kept.name }]) {
          const card = scorecard({ ...input, compared })
          cards++
          const where = `${id}, ${scenario.name}`
          // The state follows the scenario: a tour, a scenario with no load, or a result.
          expect(card.state, where).toBe(!hasLoad(scenario) ? (isTour(scenario) ? 'tour' : 'onePiece') : 'ready')
          if (card.state === 'tour') {
            expect(card.rows, where).toEqual([])
            continue
          }
          expect(card.rows.slice(0, 5).map((one) => one.id), where).toEqual(FIVE)
          expect(card.rows.slice(5).map((one) => one.id), where).toEqual(run.totals.escaped > 0 || (compared !== null && compared.totals.escaped > 0) ? ['escaped'] : [])
          // "was" beside every row exactly when two runs are compared.
          for (const one of card.rows) expect(typeof one.was, `${where}, ${one.id}`).toBe(compared ? 'string' : 'undefined')
          expect(card.headline, where).toBe(runHeadline(run, graph))
          const said = [headline(card), resultsText(run, graph, reader, { was: compared === null ? null : other, doc: sample }), card.verdict.say, card.verdict.more ?? '', card.changed ?? '', ...card.notes, ...card.findings.map((one) => one.say), ...card.rows.map((one) => `${one.value} ${one.detail ?? ''} ${one.was ?? ''}`), ...card.tries.map((one) => `${one.above ?? ''} ${one.label}`)]
          for (const one of said) expect(one, where).not.toMatch(/undefined|NaN|null|Infinity|\[object/)
          // A row that says "none" says why.
          for (const one of card.rows) if (one.value.startsWith('none') || one.value === 'nothing waits') expect(one.detail, `${where}, ${one.id}`).toBeTruthy()
          // The row "Waits most" selects the shape it names: a line that is seen in a waiting place is named
          // with whoever serves it, by the findings' reading, and that one is what a click selects.
          const waits = card.rows[2]
          expect(waits.toChange === undefined, where).toBe(waits.at === undefined)
          if (waits.at !== undefined) {
            const serves = servedBy(run, graph, waits.at)
            if (serves === null) expect([waits.value, waits.toChange], where).toEqual([shapeName(graph, waits.at), waits.at])
            else if (graph.stations.get(serves)?.role !== 'wait') expect([waits.value, waits.toChange], where).toEqual([`${shapeName(graph, waits.at)}, for ${shapeName(graph, serves)}`, serves])
            else expect(waits.value.startsWith(`${shapeName(graph, waits.at)}`), where).toBe(true)
            // It is the shape to change of verdict.ts too, but where the verdict names another shape.
            if (card.verdict.kind !== 'mostFails') expect(waits.toChange, where).toBe(shapeToChange(run, graph, reader))
          }
          expect(card.tries.length, where).toBeLessThanOrEqual(2)
          expect(card.notes.length, where).toBeLessThanOrEqual(2)
          expect(card.findings.length, where).toBeLessThanOrEqual(2)
        }
      }
    }
    expect(cards).toBeGreaterThan(45)
  })

  it('the reference, the scenario that lists its work, with one more reviewer: "was" on every row, and "Inbox, for Reviewer" as drawn', () => {
    const sample = loadSample('agent-platform-2027')
    if (!sample) throw new Error('the sample agent-platform-2027 is gone')
    const graph = readFactory(sample)
    // 7.4, A: "Month-end close" lists forty. Found by what it lists, so that a new name does not lose it.
    const listed = factoryOf(sample).scenarios.find((one) => one.load !== 'stream' && one.starts.reduce((sum, start) => sum + (start.count ?? 1), 0) > 1)
    if (!listed) throw new Error('the reference has no scenario that lists its work')
    expect(listed.name).toBe('Month-end close')
    const reviewer = [...graph.stations.values()].find((one) => one.by === 'person' && one.workers > 0 && one.label === 'Reviewer')
    const inbox = [...graph.stations.values()].find((one) => one.role === 'wait' && one.label === 'Inbox')
    if (!reviewer || !inbox) throw new Error('the reference has no reviewer with a limit behind an inbox')

    // As drawn (the walk, e; check 16): the line is seen in the inbox, and the row names who it is for.
    const drawn = simulate(graph, listed)
    const drawnReader = readRun(drawn, graph)
    const alone = scorecard({ run: drawn, graph, scenario: listed, whatIf: null, compared: null, problems: graph.problems, reader: drawnReader })
    expect(alone.state).toBe('ready')
    expect(alone.verdict.kind).toBe('allDone')
    expect(alone.verdict.say).toMatch(/^All 40 done in /)
    expect(alone.headline).toMatch(/^40 of 40 done in .+, \$[\d.]+ each$/)
    expect(drawn.totals.bottleneck).toBe(inbox.id)
    expect(row(alone, 'waitsMost')).toEqual({
      id: 'waitsMost',
      label: 'Waits most',
      value: 'Inbox, for Reviewer',
      detail: `${formatCount(drawn.stations[inbox.id].longestLine)} in line, ${formatSpan(drawn.stations[inbox.id].longestWait)}`,
      at: inbox.id,
      toChange: reviewer.id,
    })
    for (const one of alone.rows) expect(one.was, one.id).toBeUndefined()
    // The first row of the Shapes table, sorted by waiting, is the shape the row is at (check 16).
    const [first] = Object.entries(drawn.stations).sort((a, b) => b[1].waited - a[1].waited)
    expect(first[0]).toBe(row(alone, 'waitsMost').at)

    // One more reviewer (the walk, e; check 17): "was" beside every row, and the line is shorter.
    const more: WhatIf = { id: 'w', name: `Reviewer: ${reviewer.workers + 1} at once`, changes: [{ target: reviewer.diagram === null ? { node: reviewer.nodeId } : { node: reviewer.nodeId, diagram: reviewer.diagram }, set: { workers: reviewer.workers + 1 } }] }
    const run = simulate(graph, listed, { extra: { changes: more.changes } })
    const reader = readRun(run, graph)
    const card = scorecard({ run, graph, scenario: listed, whatIf: more, compared: { ...drawn, name: 'No what-if' }, problems: graph.problems, reader })
    expect(card.state).toBe('ready')
    expect(card.whatIf).toBe('Reviewer: 2 at once')
    expect(card.rows.length).toBeGreaterThanOrEqual(5)
    for (const one of card.rows) expect(typeof one.was, one.id).toBe('string')
    expect(row(card, 'done').was).toBe('40')
    expect(row(card, 'waitsMost')).toMatchObject({ value: 'Inbox, for Reviewer', at: inbox.id, toChange: reviewer.id, was: formatCount(drawn.stations[inbox.id].longestLine) })
    expect(run.stations[inbox.id].longestLine).toBeLessThan(drawn.stations[inbox.id].longestLine)
    expect(row(card, 'waitsMost').better).toBe(true)
    expect(card.changed).not.toBeNull()
  })

  it('"nothing waits" only where no wait anywhere reached a minute: a shape that never waited a minute itself is still named, and Shift+Y goes to it', () => {
    // The reference, "Month-end close" with its own "No human review" (check 18): the inbox is passed by, most
    // of the waiting that is left is for a cloud computer, seconds at a time, and the one wait of over a minute
    // is at another shape.
    const sample = loadSample('agent-platform-2027')
    if (!sample) throw new Error('the sample agent-platform-2027 is gone')
    const graph = readFactory(sample)
    const listed = factoryOf(sample).scenarios.find((one) => one.name === 'Month-end close')
    const staged = (listed?.whatIfs ?? []).find((one) => one.name === 'No human review')
    if (!listed || !staged) throw new Error('the reference has no "Month-end close" with the what-if "No human review"')
    const drawn = simulate(graph, listed)
    const run = simulate(graph, listed, { whatIf: staged.id })
    const reader = readRun(run, graph)
    const most = run.totals.bottleneck
    if (most === null) throw new Error('no work waited anywhere')
    const here = run.stations[most]
    expect(here.longestWait).toBeLessThan(60)
    expect(Object.values(run.stations).some((one) => one.longestWait >= 60)).toBe(true)
    const waits = row(scorecard({ run, graph, scenario: listed, whatIf: staged, compared: { ...drawn, name: 'No what-if' }, problems: graph.problems, reader }), 'waitsMost')
    // A wait did reach a minute, so "no wait reached a minute" would not be so: the row names the shape of
    // `totals.bottleneck` with its own longest line and wait, short as it is. The row, Shift+Y and the sentence
    // beside the verdict go by one rule, `waitsMost` of verdict.ts.
    expect(graph.stations.get(most)?.role).not.toBe('wait')
    expect(waits).toMatchObject({ value: shapeName(graph, most), detail: `${formatCount(here.longestLine)} in line, ${formatSpan(here.longestWait)}`, at: most, toChange: most })
    expect(shapeToChange(run, graph, reader)).toBe(most)
    // Beside it, what waited most as drawn: the inbox, named with whoever serves it.
    expect(waits.was).toBe(`Inbox, for Reviewer, ${formatCount(drawn.stations[drawn.totals.bottleneck ?? ''].longestLine)} in line`)
    expect(waits.better).toBe(true)
  })
})

describe('the card to the figure, pinned (14.2, the second pass)', () => {
  /**
   * Every other test here takes its numbers from the run it is about. These write them down, so that a change in
   * the engine or in the words that moves what a person reads on the card shows here. The fixtures spell every
   * run property out on the shape, and their runs are a working week with run 1 unless the name says otherwise:
   * a figure there moves only when a rule of the engine does. The reference's "Month-end close" is pinned as it
   * ships, because the walk reads its card (16, e; checks 16 and 17): it moves when that drawing does too.
   * When one moves on purpose, read the difference and pin again
   * (`npx vitest run src/ui/factory/simulate/model/score.test.ts -u`).
   */

  /** The card as a person reads it, line by line: each part, and beside a row the other run's number and its mark. */
  function read(card: Scorecard): string[] {
    const mark = (one: ScoreRow): string => (one.better === true ? ', better' : one.better === false ? ', worse' : '')
    if (card.verdict.kind === 'workingOut') throw new Error('a card that is pinned has a run')
    return [
      `${card.scenario} | ${card.covers} | ${card.load ?? 'no load said'} | ${card.whatIf === null ? 'No what-if' : `What if: ${card.whatIf}`} | ${card.luck}`,
      card.coversTip,
      card.headline,
      card.changed === null ? verdictText(card.verdict) : `${verdictText(card.verdict)} ${card.changed}`,
      ...card.rows.map((one) => `${one.label}: ${one.value}${one.detail === undefined ? '' : `, ${one.detail}`}${one.was === undefined ? '' : ` | was ${one.was}${mark(one)}`}`),
      ...(card.dropped === null ? [] : [card.dropped]),
    ]
  }

  /** The card of a fixture's run with the document handed over, so that part 2 is on it too. */
  const whole = (ran: Ran, doc: typeof line, more: { whatIf?: WhatIf; compared?: Ran } = {}): string[] =>
    read(scorecard({ run: ran.run, graph: ran.graph, scenario: ran.scenario, whatIf: more.whatIf ?? null, compared: more.compared ? { ...more.compared.run, name: 'No what-if' } : null, problems: [], reader: ran.reader, doc }))

  it('the line with a reviewer: alone, beside another run, what is listed, one piece of work, and every "none"', () => {
    const second = whatIf('A second reviewer', [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    const twice = whatIf('Twice the work', [{ target: { node: 'tickets' }, set: { every: 600 } }])
    const noReview = whatIf('No human review', [{ target: { node: 'reviewer' }, set: skipSet(week.graph.stations.get('reviewer') as never) }])
    // The pair a person can tell apart: the typical lead time reads the same in both runs, the slow one does not.
    const slower = whatIf('A slower reviewer', [{ target: { node: 'reviewer' }, set: { takes: 1260 } }])
    const flawed = lineWithReviewer()
    flawed.nodes.agent.factory = { ...flawed.nodes.agent.factory, flaws: 1 }
    expect({
      'a week': whole(week, line),
      'a second reviewer': whole(runOf(line, {}, second.changes), line, { whatIf: second, compared: week }),
      'a reviewer who takes twenty-one minutes for twenty': whole(runOf(line, {}, slower.changes), line, { whatIf: slower, compared: week }),
      'twice the work': whole(runOf(line, {}, twice.changes), line, { whatIf: twice, compared: week }),
      'no human review': whole(runOf(line, {}, noReview.changes), line, { whatIf: noReview, compared: week }),
      'forty listed, until they are done': whole(runOf(line, { name: 'Forty at once', load: 'one', starts: [{ at: { node: 'tickets' }, when: 0, count: 40 }], clock: { lasts: 0 } }), line),
      'one piece of work': whole(runOf(line, { name: 'One piece of work', load: 'one', clock: { lasts: 0 } }), line),
      'an agent that takes ten hours, a day of eight': whole(runOf(line, { name: 'A working day', clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'agent' }, set: { takes: 10 * HOUR, varies: 0 } }] }), line),
      'six hours from 18:00 on a Monday': whole(runOf(line, { name: 'A Monday evening', clock: { day: 0, hour: 18, lasts: 6 * HOUR } }), line),
      'four reviewers at all hours who turn everything down, a day of eight': whole(runOf(line, { name: 'A working day', clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'reviewer' }, set: { outcomes: { rejected: 1 }, hours: 'always', workers: 4 } }] }), line),
      'every visit to the agent leaves the work flawed': whole(runOf(flawed), flawed),
    }).toMatchInlineSnapshot(`
      {
        "a reviewer who takes twenty-one minutes for twenty": [
          "A working week | whole run | a stream for 5 days | What if: A slower reviewer | Run 1",
          "The result of the whole run, Mon 09:00 to Sat 09:00, not of what has played so far.",
          "109 of 389 done, 1.5 days typical, $3.52 each",
          "Still falls behind at Reviewer: 78 a day arrive there, 22 a day leave. Done 109, was 113.",
          "Done: 109 of 389, 22 a day | was 113, worse",
          "Lead time: 1.5 days typical, 2.9 days slow | was 2.8 days slow, worse",
          "Waits most: Reviewer, 279 in line, 3.6 days | was 275, worse",
          "People: 1.7 days, 1 time for each one done | was 1.7 days",
          "Cost: $3.52 each, $384.15, 27.9M tokens | was $3.40, worse",
        ],
        "a second reviewer": [
          "A working week | whole run | a stream for 5 days | What if: A second reviewer | Run 1",
          "The result of the whole run, Mon 09:00 to Sat 09:00, not of what has played so far.",
          "202 of 389 done, 22 h typical, $1.90 each",
          "Still falls behind at Reviewer: 78 a day arrive there, 40 a day leave. People's time 3.2 days, was 1.7 days.",
          "Done: 202 of 389, 40 a day | was 113, better",
          "Lead time: 22 h typical, 1.9 days slow | was 1.5 days, better",
          "Waits most: Reviewer, 186 in line, 2.3 days | was 275, better",
          "People: 3.2 days, 1 time for each one done | was 1.7 days, worse",
          "Cost: $1.90 each, $384.15, 27.9M tokens | was $3.40, better",
        ],
        "a week": [
          "A working week | whole run | a stream for 5 days | No what-if | Run 1",
          "The result of the whole run, Mon 09:00 to Sat 09:00, not of what has played so far.",
          "113 of 389 done, 1.5 days typical, $3.40 each",
          "Falls behind at Reviewer: 78 a day arrive there, 23 a day leave.",
          "Done: 113 of 389, 23 a day",
          "Lead time: 1.5 days typical, 2.8 days slow",
          "Waits most: Reviewer, 275 in line, 3.5 days",
          "People: 1.7 days, 1 time for each one done",
          "Cost: $3.40 each, $384.15, 27.9M tokens",
        ],
        "an agent that takes ten hours, a day of eight": [
          "A working day | whole run | a stream for a working day | No what-if | Run 1",
          "The result of the whole run, Mon 09:00 to Mon 17:00, not of what has played so far.",
          "0 of 32 done, $0.36 spent",
          "Nothing finished in this run. The first piece of work is still at Coding agent after 8 h.",
          "Done: 0 of 32",
          "Lead time: none, nothing finished",
          "Waits most: Coding agent, 28 in line, 7.7 h",
          "People: none, nobody is asked",
          "Cost: none, nothing finished, $0.36 spent",
        ],
        "every visit to the agent leaves the work flawed": [
          "A working week | whole run | a stream for 5 days | No what-if | Run 1",
          "The result of the whole run, Mon 09:00 to Sat 09:00, not of what has played so far.",
          "113 of 389 done, 1.5 days typical, $3.40 each",
          "Falls behind at Reviewer: 78 a day arrive there, 23 a day leave.",
          "Done: 113 of 389, 23 a day",
          "Lead time: 1.5 days typical, 2.8 days slow",
          "Waits most: Reviewer, 275 in line, 3.5 days",
          "People: 1.7 days, 1 time for each one done",
          "Cost: $3.40 each, $384.15, 27.9M tokens",
          "Escaped: 112",
        ],
        "forty listed, until they are done": [
          "Forty at once | whole run | 40 at once | No what-if | Run 1",
          "The result of the whole run, Mon 09:00 to Tue 14:10, not of what has played so far.",
          "40 of 40 done in 1.2 days, $0.99 each",
          "All 40 done in 1.2 days.",
          "Done: 40 of 40",
          "Lead time: 6.3 h typical, 1.2 days slow",
          "Waits most: Reviewer, 35 in line, 1.1 days",
          "People: 13 h, 1 time for each one done",
          "Cost: $0.99 each, $39.60, 2.9M tokens",
        ],
        "four reviewers at all hours who turn everything down, a day of eight": [
          "A working day | whole run | a stream for a working day | No what-if | Run 1",
          "The result of the whole run, Mon 09:00 to Mon 17:00, not of what has played so far.",
          "0 of 32 done, $31.68 spent",
          "Nothing finished in this run. The oldest piece of work still open is at Reviewer after 24 min.",
          "Done: 0 of 32",
          "Lead time: none, nothing finished",
          "Waits most: nothing waits, no wait reached a minute",
          "People: 10 h, asked 32 times",
          "Cost: none, nothing finished, $31.68 spent",
        ],
        "no human review": [
          "A working week | whole run | a stream for 5 days | What if: No human review | Run 1",
          "The result of the whole run, Mon 09:00 to Sat 09:00, not of what has played so far.",
          "388 of 389 done, 10 min typical, $0.99 each",
          "Keeps up. No person sees the work any more.",
          "Done: 388 of 389, 78 a day | was 113, better",
          "Lead time: 10 min typical, 23 min slow | was 1.5 days, better",
          "Waits most: nothing waits, no wait reached a minute | was Reviewer, 275 in line, better",
          "People: none, nobody is asked | was 1.7 days, better",
          "Cost: $0.99 each, $384.15, 27.9M tokens | was $3.40, better",
        ],
        "one piece of work": [
          "One piece of work | whole run | one piece of work | No what-if | Run 1",
          "The result of the whole run, Mon 09:00 to Mon 09:30, not of what has played so far.",
          "Done in 30 min, $0.99",
          "This scenario sends one piece of work. There is nothing to queue.",
          "Done: 1 of 1",
          "Lead time: 30 min typical, 30 min slow",
          "Waits most: nothing waits, no wait reached a minute",
          "People: 20 min, 1 time for each one done",
          "Cost: $0.99 each, $0.99, 72,000 tokens",
        ],
        "six hours from 18:00 on a Monday": [
          "A Monday evening | whole run | a stream for 6 hours | No what-if | Run 1",
          "The result of the whole run, Mon 18:00 to Tue 00:00, not of what has played so far.",
          "0 of 24 done, $22.86 spent",
          "Nothing finished in this run. The first piece of work is still at Reviewer after 6 h.",
          "Done: 0 of 24",
          "Lead time: none, nothing finished",
          "Waits most: Reviewer, 23 in line, 5.8 h",
          "People: none yet, 23 wait for a person",
          "Cost: none, nothing finished, $22.86 spent",
        ],
        "twice the work": [
          "A working week | whole run | a stream for 5 days | What if: Twice the work | Run 1",
          "The result of the whole run, Mon 09:00 to Sat 09:00, not of what has played so far.",
          "113 of 752 done, 1.8 days typical, $6.59 each",
          "Still falls behind at Reviewer: 6.3 an hour arrive there, 0.94 an hour leave. Nothing more gets done: 113, was 113. What is extra waits at Reviewer: 639 in line, was 275.",
          "Done: 113 of 752, 23 a day | was 113 of 389",
          "Lead time: 1.8 days typical, 3.5 days slow | was 1.5 days, worse",
          "Waits most: Reviewer, 639 in line, 4.3 days | was 275, worse",
          "People: 1.7 days, 1 time for each one done | was 1.7 days",
          "Cost: $6.59 each, $744.48, 54.1M tokens | was $3.40, worse",
        ],
      }
    `)
  })

  it('the batch with an inbox: an average of times a person is needed, what is dropped, and a line that moves into the inbox', () => {
    const letsGo = whatIf('Lets go while it asks Inbox', [{ target: { edge: 'ask' }, set: { parks: true } }])
    const seldom: ScenarioChange[] = [{ target: { edge: 'ask' }, set: { share: 0.05 } }, { target: { node: 'reviewer' }, set: { outcomes: { approved: 1 } } }]
    const dropsToo: ScenarioChange[] = [{ target: { node: 'sent' }, set: { outcomes: { done: 0.9, dropped: 0.1 } } }]
    expect({
      'a week': whole(batchWeek, batch),
      'the call lets go': whole(runOf(batch, {}, letsGo.changes), batch, { whatIf: letsGo, compared: batchWeek }),
      'the step asks for one in twenty, and the reviewer approves every one': whole(runOf(batch, { changes: seldom }), batch),
      'the last shape drops one in ten of what reaches it': whole(runOf(batch, { changes: dropsToo }), batch),
    }).toMatchInlineSnapshot(`
      {
        "a week": [
          "A working week | whole run | a stream for 5 days | No what-if | Run 1",
          "The result of the whole run, Mon 09:00 to Sat 09:00, not of what has played so far.",
          "329 of 726 done, 6.6 h typical, $0.34 each",
          "Keeps up, with little to spare: Explain the exceptions is busy 91% of the time.",
          "Done: 329 of 726, 66 a day",
          "Lead time: 6.6 h typical, 16 h slow",
          "Waits most: Explain the exceptions, 60 in line, 18 h",
          "People: 1.4 days, 1.1 times for each one done",
          "Cost: $0.34 each, $111.60, 7.4M tokens",
          "290 dropped at Filter",
        ],
        "the call lets go": [
          "A working week | whole run | a stream for 5 days | What if: Lets go while it asks Inbox | Run 1",
          "The result of the whole run, Mon 09:00 to Sat 09:00, not of what has played so far.",
          "329 of 726 done, 6.6 h typical, $0.34 each",
          "Keeps up, with little to spare: Reviewer is busy 85% of the time. Now Inbox waits most.",
          "Done: 329 of 726, 66 a day | was 329",
          "Lead time: 6.6 h typical, 16 h slow | was 6.6 h",
          "Waits most: Inbox, for Reviewer, 64 in line, 18 h | was Explain the exceptions, 60 in line, worse",
          "People: 1.4 days, 1.1 times for each one done | was 1.4 days",
          "Cost: $0.34 each, $111.60, 7.4M tokens | was $0.34",
          "290 dropped at Filter",
        ],
        "the last shape drops one in ten of what reaches it": [
          "A working week | whole run | a stream for 5 days | No what-if | Run 1",
          "The result of the whole run, Mon 09:00 to Sat 09:00, not of what has played so far.",
          "295 of 726 done, 6.5 h typical, $0.38 each",
          "Keeps up, with little to spare: Explain the exceptions is busy 91% of the time.",
          "Done: 295 of 726, 59 a day",
          "Lead time: 6.5 h typical, 16 h slow",
          "Waits most: Explain the exceptions, 60 in line, 18 h",
          "People: 1.4 days, 1.3 times for each one done",
          "Cost: $0.38 each, $111.60, 7.4M tokens",
          "324 dropped, most at Filter",
        ],
        "the step asks for one in twenty, and the reviewer approves every one": [
          "A working week | whole run | a stream for 5 days | No what-if | Run 1",
          "The result of the whole run, Mon 09:00 to Sat 09:00, not of what has played so far.",
          "432 of 726 done, 2.1 min typical, $0.30 each",
          "Keeps up.",
          "Done: 432 of 726, 86 a day",
          "Lead time: 2.1 min typical, 6.2 min slow",
          "Waits most: Inbox, for Reviewer, 4 in line, 16 h",
          "People: 2.5 h, once for every 20 done",
          "Cost: $0.30 each, $129.60, 8.6M tokens",
          "290 dropped at Filter",
        ],
      }
    `)
  })

  it('the reference, "Month-end close": as drawn, with one more reviewer as the card\'s field makes it, and with its own what-if (the walk, e; checks 16 and 17)', () => {
    const sample = loadSample('agent-platform-2027')
    if (!sample) throw new Error('the sample agent-platform-2027 is gone')
    const graph = readFactory(sample)
    const listed = factoryOf(sample).scenarios.find((one) => one.name === 'Month-end close')
    if (!listed) throw new Error('the reference has no scenario "Month-end close"')
    const reviewer = [...graph.stations.values()].find((one) => one.by === 'person' && one.workers > 0 && one.label === 'Reviewer')
    if (!reviewer) throw new Error('the reference has no reviewer with a limit')
    const drawn = simulate(graph, listed)
    const cardFor = (run: typeof drawn, staged: WhatIf | null): Scorecard =>
      scorecard({ run, graph, scenario: listed, whatIf: staged, compared: staged === null ? null : { ...drawn, name: 'No what-if' }, problems: graph.problems, reader: readRun(run, graph), doc: sample })
    // As the walk makes it: Shift+Q puts the cursor in "At once" of Reviewer, and one press of ↑ writes this what-if.
    const more: WhatIf = { id: 'w', name: `Reviewer: ${reviewer.workers + 1} at once`, changes: [{ target: reviewer.diagram === null ? { node: reviewer.nodeId } : { node: reviewer.nodeId, diagram: reviewer.diagram }, set: { workers: reviewer.workers + 1 } }] }
    // The scenario's own what-if of the same change, as the picker runs it (7.4, A; 10.9's caption).
    const own = (listed.whatIfs ?? []).find((one) => one.name === 'A second reviewer')
    if (!own) throw new Error('"Month-end close" has no what-if "A second reviewer"')
    const withOwn = cardFor(simulate(graph, listed, { whatIf: own.id }), own)
    expect({
      'as drawn': read(cardFor(drawn, null)),
      'Reviewer: 2 at once': read(cardFor(simulate(graph, listed, { extra: { changes: more.changes } }), more)),
      'A second reviewer': read(withOwn),
      'the caption of a capture, as drawn': headline(cardFor(drawn, null)),
      'the caption of a capture, with a second reviewer': headline(withOwn),
    }).toMatchInlineSnapshot(`
      {
        "A second reviewer": [
          "Month-end close | whole run | 40 at once | What if: A second reviewer | Run 1",
          "The result of the whole run, Mon 09:00 to Thu 09:23, not of what has played so far.",
          "40 of 40 done in 3 days, $0.88 each",
          "All 40 done in 3 days. Lead time 1.3 days, was 2.2 days.",
          "Done: 40 of 40 | was 40",
          "Lead time: 1.3 days typical, 2.3 days slow | was 2.2 days, better",
          "Waits most: Inbox, for Reviewer, 17 in line, 16 h | was 24, better",
          "People: 1 day, 1.2 times for each one done | was 1 day",
          "Cost: $0.88 each, $35.29, 2.7M tokens | was $0.88",
          "Escaped: 1 | was 1",
        ],
        "Reviewer: 2 at once": [
          "Month-end close | whole run | 40 at once | What if: Reviewer: 2 at once | Run 1",
          "The result of the whole run, Mon 09:00 to Thu 09:23, not of what has played so far.",
          "40 of 40 done in 3 days, $0.88 each",
          "All 40 done in 3 days. Lead time 1.3 days, was 2.2 days.",
          "Done: 40 of 40 | was 40",
          "Lead time: 1.3 days typical, 2.3 days slow | was 2.2 days, better",
          "Waits most: Inbox, for Reviewer, 17 in line, 16 h | was 24, better",
          "People: 1 day, 1.2 times for each one done | was 1 day",
          "Cost: $0.88 each, $35.29, 2.7M tokens | was $0.88",
          "Escaped: 1 | was 1",
        ],
        "as drawn": [
          "Month-end close | whole run | 40 at once | No what-if | Run 1",
          "The result of the whole run, Mon 09:00 to Thu 16:45, not of what has played so far.",
          "40 of 40 done in 3.3 days, $0.88 each",
          "All 40 done in 3.3 days.",
          "Done: 40 of 40",
          "Lead time: 2.2 days typical, 3.3 days slow",
          "Waits most: Inbox, for Reviewer, 24 in line, 1.7 days",
          "People: 1 day, 1.2 times for each one done",
          "Cost: $0.88 each, $35.29, 2.7M tokens",
          "Escaped: 1",
        ],
        "the caption of a capture, as drawn": "Month-end close: 40 of 40 done in 3.3 days, $0.88 each. Simulated.",
        "the caption of a capture, with a second reviewer": "Month-end close, with a second reviewer: 40 of 40 done in 3 days, $0.88 each. Simulated.",
      }
    `)
  })
})

describe('scorecard: the cost of a card (5.5: the verdict and the findings of a run, 2 ms; 20 ms for a week\'s run)', () => {
  /** The first card of a run of the example the owner knows, and a card asked again: how often each read an entry of the record, its spans and its items. */
  function cardReads(told: Scenario): { spans: number; entries: number; rows: number; first: number; again: number } {
    const sample = loadSample('ai-software-factory')
    if (!sample) throw new Error('the sample ai-software-factory is gone')
    const graph = readFactory(sample)
    const whole = simulate(graph, told)
    let reads = 0
    const run = { ...whole, spans: countingList(whole.spans, () => reads++), items: countingList(whole.items, () => reads++) }
    const input = { run, graph, scenario: told, whatIf: null, compared: null, problems: graph.problems, reader: readRun(run, graph) }
    const rows = scorecard(input).rows.length
    const first = reads
    scorecard(input)
    return { spans: whole.spans.length, entries: whole.spans.length + whole.items.length, rows, first, again: reads - first }
  }
  const day = BUILT_IN_SCENARIOS.find((one) => one.id === 'builtin:day') as Scenario

  it('a week of the example the owner knows is read once: at most 15 reads an entry for the first card, none for a card asked again', () => {
    const week = cardReads({ ...day, id: 'week', name: 'A working week', clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 1 } })
    expect(week.spans).toBeGreaterThan(20_000)
    expect(week.rows).toBeGreaterThanOrEqual(5)
    // Measured: 11.8 reads an entry. The first card also reads the record for the reader's lists.
    expect(week.first / week.entries, `the first card read the ${week.entries} entries of a week's run ${week.first} times`).toBeLessThanOrEqual(15)
    expect(week.again).toBe(0)
  })

  it('a working day of the same example is read once: at most 15 reads an entry for the first card, none for a card asked again', () => {
    const { entries, rows, first, again } = cardReads(day)
    expect(rows).toBeGreaterThanOrEqual(5)
    expect(first / entries, `the first card read the ${entries} entries of a working day ${first} times`).toBeLessThanOrEqual(15)
    expect(again).toBe(0)
  })
})
