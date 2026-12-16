import { describe, expect, it } from 'vitest'
import { readFactory } from '../../../factory/engine/graph'
import { readRun } from '../../../factory/engine/reader'
import { simulate } from '../../../factory/engine/simulate'
import { askKeepsPlace, batchWithInbox, busyLine, doorway, emails, lineWithReviewer, splitAndJoin, ticketToPr, waitForMachine, waitingPlace } from '../../../factory/engine/testcases'
import type { CaseSpec } from '../../../factory/engine/testcases'
import { DAY, factoryDoc, HOUR, scenario } from '../../../factory/engine/testkit'
import type { CaseSummary, RunFrame } from '../../../factory/engine/types'
import { HELD, traceOf, workOf } from '../../../factory/observe'
import { formatClock, formatCount, formatMoney, formatShare, formatSpan, formatTokens } from '../../../factory/words'
import type { RunSpan, Scenario } from '../../../model/types'
import { sayWorkWaits, WAIT_WORDS, waitingAt } from '../../../factory/waits'
import { aheadInLine, cardForAll, cardForWork, comparedName, longestLine, longestLineNow, shapeWords, waitCauseAt, whereWords, workedOnBy } from './card'

/*
 * The card on the stage (docs/design/ai-factory-spec.md, 11.6), line by line, on runs the engine worked out from
 * the four fixtures the views test on, and from `busyLine` for work held for a machine
 * (src/factory/engine/testcases.ts): what the card says of a piece of work is held against the engine's own list
 * (`reader.cases()`) and against the record's spans, counted by hand. The share beside the strip is held against
 * where the engine says the time went (`CaseSummary.time`) on all seven fixtures of that file.
 */

/** A fixture, run: the record, its reader, the engine's list of all work, and the card for one piece of work at a moment. */
function made(spec: CaseSpec, told: Scenario) {
  const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
  const graph = readFactory(doc)
  const run = simulate(graph, told)
  const reader = readRun(run, graph)
  const cases = reader.cases()
  const rows = workOf(run, graph, doc)
  const where = (work: CaseSummary, time: number, trace: 'read' | 'unread' = 'read') =>
    whereWords(work, trace === 'read' ? traceOf(run, graph, reader, work.case) : null, graph, run, time, (station) => aheadInLine(reader, graph, work.case, station, time))
  const card = (work: CaseSummary, time: number) => {
    const row = rows.find((one) => one.case === work.case)
    if (!row) throw new Error(`no row for ${work.name}`)
    return cardForWork({
      work,
      segments: row.segments,
      trace: traceOf(run, graph, reader, work.case),
      spans: reader.caseOf(work.case).spans,
      graph,
      run,
      time,
      count: cases.length,
      aheadAt: (station) => aheadInLine(reader, graph, work.case, station, time),
    })
  }
  /** The spans of a piece of work at a shape, of one kind, that took time. */
  const spansOf = (work: CaseSummary, kind: RunSpan['kind'], at: string): RunSpan[] => run.spans.filter((span) => span.case === work.case && span.kind === kind && span.at === at && span.end > span.start)
  /** Counted by hand from the record: the waits at the same shape that began earlier and have not ended. */
  const ahead = (mine: RunSpan, time: number): number =>
    run.spans.filter((span) => span !== mine && span.kind === 'wait' && span.at === mine.at && span.start <= time && span.end > time && (span.start < mine.start || (span.start === mine.start && span.id < mine.id))).length
  return { doc, graph, run, reader, cases, rows, where, card, spansOf, ahead }
}

const middle = (span: RunSpan): number => (span.start + span.end) / 2
const aDay = scenario({ load: 'stream', clock: { lasts: DAY } })

/* --------------------------------------------- a line with a reviewer: a working day */

describe('the card for one piece of work, on "A line with a reviewer"', () => {
  const line = made(lineWithReviewer(), aDay)
  const done = line.cases.filter((work) => work.fate === 'done')
  const open = line.cases.filter((work) => work.fate === 'open')

  it('the fixture: a day of tickets, some merged, and a line at the one reviewer when the day ends', () => {
    expect(line.cases.length).toBeGreaterThan(40)
    expect(done.length).toBeGreaterThan(5)
    expect(open.length).toBeGreaterThan(5)
  })

  it('says its name as the engine’s list of all work names it', () => {
    for (const work of line.cases.slice(0, 20)) expect(line.card(work, line.run.ended).name).toBe(work.name)
    expect(line.card(line.cases[0], 0).case).toBe(line.cases[0].case)
  })

  it('says where it is worked on, and for how long so far', () => {
    const work = done[1]
    const [first] = line.spansOf(work, 'work', 'agent')
    const time = first.start + 30
    expect(line.where(work, time)).toBe('At Coding agent, worked on for 30 s')
  })

  it('says where it stands in line, since when, and how much work stands before it', () => {
    const waited = line.cases.map((work) => ({ work, wait: line.spansOf(work, 'wait', 'reviewer')[0] })).filter((one) => one.wait !== undefined && one.wait.end - one.wait.start > 600)
    expect(waited.length).toBeGreaterThan(10)
    let most = 0
    for (const { work, wait } of waited) {
      const time = middle(wait)
      const before = line.ahead(wait, time)
      most = Math.max(most, before)
      const said = `In line at Reviewer for ${formatSpan(time - wait.start)}, ${before === 0 ? 'nothing' : formatCount(before)} ahead of it`
      expect(line.where(work, time), work.name).toBe(said)
      expect(line.card(work, time).where, work.name).toBe(said)
    }
    // Far more than the twelve the picture draws at a shape.
    expect(most).toBeGreaterThan(12)
  })

  it('says the number the stage’s card says of the same work: its place in the line, whatever bar leaves the front of the line untold', () => {
    const waited = line.cases.map((work) => ({ work, wait: line.spansOf(work, 'wait', 'reviewer')[0] })).filter((one) => one.wait !== undefined && one.wait.end - one.wait.start > 600)
    const ctx = { run: line.run, graph: line.graph, reader: line.reader }
    let untold = 0
    let most = 0
    // The minute, and a bar of two hours as the stage hands one in for a load: a wait is told by its WHOLE length, so what goes on soonest is left out.
    for (const least of [60, 2 * HOUR]) {
      for (const { work, wait } of waited) {
        const time = middle(wait)
        const before = line.ahead(wait, time)
        most = Math.max(most, before)
        const waiting = waitingAt(line.run, line.graph, line.reader, time, { least, follow: work.case })
        const told = waiting.waits.find((one) => one.at === 'reviewer' && one.cases.includes(work.case))
        expect(told, work.name).toBeDefined()
        // Fewer are told than stand before it: its place among the waits that are told is not its place in the line.
        if (told !== undefined && told.cases.indexOf(work.case) !== before) untold++
        expect(aheadInLine(line.reader, line.graph, work.case, 'reviewer', time), work.name).toBe(before)
        expect(sayWorkWaits(work.case, waiting, ctx)?.startsWith(`In line at Reviewer, ${before === 0 ? 'nothing' : formatCount(before)} ahead of it.`), `${work.name} with a bar of ${least} s: ${sayWorkWaits(work.case, waiting, ctx)}`).toBe(true)
      }
    }
    expect(most).toBeGreaterThan(12)
    // The test would hold nothing if the reader told the whole line at every one of these moments.
    expect(untold).toBeGreaterThan(0)
  })

  it('leaves out how much stands before it when that cannot be told, and asks only while the work is in line', () => {
    const work = done[done.length - 1]
    const [wait] = line.spansOf(work, 'wait', 'reviewer')
    const trace = traceOf(line.run, line.graph, line.reader, work.case)
    const asked: string[] = []
    const none = (station: string) => {
      asked.push(station)
      return null
    }
    expect(whereWords(work, trace, line.graph, line.run, middle(wait), none)).toBe(`In line at Reviewer for ${formatSpan(middle(wait) - wait.start)}`)
    expect(asked).toEqual(['reviewer'])
    // Not while it is worked on, not once it has ended, not before it has entered.
    asked.length = 0
    const [agent] = line.spansOf(work, 'work', 'agent')
    for (const time of [work.born - 1, middle(agent), work.ended ?? line.run.ended, line.run.ended]) whereWords(work, trace, line.graph, line.run, time, none)
    expect(asked).toEqual([])
  })

  it('says how it ended, from the moment it did, with the shape the engine says it ended at', () => {
    for (const work of done.slice(0, 10)) {
      expect(work.at).toBe('merged')
      expect(line.where(work, work.ended ?? 0)).toBe('Done at Merged')
      expect(line.where(work, line.run.ended)).toBe('Done at Merged')
    }
  })

  it('says when it enters, before it has', () => {
    const late = line.cases[line.cases.length - 1]
    expect(late.born).toBeGreaterThan(60)
    expect(line.where(late, late.born - 60)).toBe(`Enters ${formatClock(line.run, late.born)}`)
    const early = line.card(late, late.born - 60)
    expect(early.sums).toBe('Nothing yet')
    expect(early.strip).toEqual([])
    expect(early.share).toBeNull()
    expect(early.shareOf).toBeNull()
  })

  it('still says something when its trace cannot be read', () => {
    const work = open[0]
    expect(line.where(work, line.run.ended, 'unread')).toBe('Under way, last at Reviewer')
  })

  it('counts money and tokens up with the playhead: what a span cost is spent when it ends', () => {
    const work = done[2]
    const spans = line.reader.caseOf(work.case).spans
    for (const share of [0.1, 0.35, 0.6, 0.9]) {
      const time = work.born + ((work.ended ?? line.run.ended) - work.born) * share
      const spent = spans.filter((span) => Math.max(span.start, span.end) <= time)
      const cost = spent.reduce((sum, span) => sum + (span.cost ?? 0), 0)
      const tokens = spent.reduce((sum, span) => sum + (span.tokens ?? 0), 0)
      const said = [`${formatSpan(time - work.born)} so far`]
      if (cost > 0) said.push(formatMoney(cost))
      if (tokens >= 0.5) said.push(`${formatTokens(tokens, { short: true })} tokens`)
      expect(line.card(work, time).sums, `at ${share}`).toBe(said.join(', '))
    }
  })

  it('says what it came to once it has ended: the engine’s own totals for it, and no "so far"', () => {
    for (const work of done.slice(0, 10)) {
      const card = line.card(work, line.run.ended)
      // Tokens as the tab and the dock count them: "72k", never "72,000" beside them.
      expect(card.sums).toBe(`${formatSpan((work.ended ?? 0) - work.born)}, ${formatMoney(work.cost)}, ${formatTokens(work.tokens, { short: true })} tokens`)
      expect(card.sums).not.toContain('so far')
    }
  })

  it('of a recorded run whose trace does not say the cost or the tokens, the sums say so last, where the figure would stand', () => {
    const work = done[2]
    const row = line.rows.find((one) => one.case === work.case)
    if (!row) throw new Error(`no row for ${work.name}`)
    const time = work.born + ((work.ended ?? line.run.ended) - work.born) * 0.9
    const spans = line.reader.caseOf(work.case).spans
    const tokens = spans.filter((span) => Math.max(span.start, span.end) <= time).reduce((sum, span) => sum + (span.tokens ?? 0), 0)
    expect(tokens).toBeGreaterThan(0.5)
    const sumsOf = (recorded: readonly RunSpan[], notKnown?: string): string =>
      cardForWork({ work, segments: row.segments, trace: traceOf(line.run, line.graph, line.reader, work.case), spans: recorded, graph: line.graph, run: line.run, time, count: line.cases.length, notKnown }).sums
    const so = `${formatSpan(time - work.born)} so far`
    // A trace that says tokens and no cost: the record's cost is nothing, and no "$0" stands for it.
    const noCost = spans.map((span) => ({ ...span, cost: 0 }))
    expect(sumsOf(noCost, 'cost not in the trace')).toBe(`${so}, ${formatTokens(tokens, { short: true })} tokens, cost not in the trace`)
    // Neither is in the trace.
    const neither = spans.map((span) => ({ ...span, cost: 0, tokens: 0 }))
    expect(sumsOf(neither, 'cost and tokens not in the trace')).toBe(`${so}, cost and tokens not in the trace`)
    expect(sumsOf(neither, 'cost and tokens not in the trace')).not.toContain('$')
    // Every run the engine worked out: the sums are what they were.
    expect(sumsOf(spans, '')).toBe(line.card(work, time).sums)
    expect(sumsOf(spans)).toBe(line.card(work, time).sums)
    // Before the work has entered nothing is said of it yet.
    expect(cardForWork({ work, segments: row.segments, trace: null, spans: neither, graph: line.graph, run: line.run, time: work.born - 1, count: line.cases.length, notKnown: 'cost not in the trace' }).sums).toBe('Nothing yet')
  })

  it('draws its time so far as the dock draws its bar, and says the share of it that it was worked on', () => {
    const work = done[done.length - 1]
    const [wait] = line.spansOf(work, 'wait', 'reviewer')
    const trace = traceOf(line.run, line.graph, line.reader, work.case)
    // Half-way through its wait: the strip ends hatched.
    const time = middle(wait)
    const card = line.card(work, time)
    expect(card.strip[card.strip.length - 1]).toMatchObject({ kind: 'wait', to: 1 })
    expect(card.strip[0].from).toBe(0)
    expect(card.strip.every((stretch) => stretch.from >= 0 && stretch.to <= 1 + 1e-9 && stretch.to > stretch.from)).toBe(true)
    // Under way the share is of its time so far, and standing in line adds nothing to the time it was worked on.
    const worked = workedOnBy(trace, time)
    expect(worked).toBeGreaterThan(0)
    expect(worked).toBe(workedOnBy(trace, wait.start))
    expect(card.share).toBe(`working ${formatShare(worked / (time - work.born))}`)
    expect(card.shareOf).toBe(`Worked on for ${formatSpan(worked)} of its ${formatSpan(time - work.born)} so far`)
    // Once it has ended the strip is the whole of its time, and the share is the engine's account of where its time went.
    const end = line.card(work, line.run.ended)
    expect(end.strip[end.strip.length - 1].to).toBeCloseTo(1, 9)
    const whole = Object.values(work.time).reduce((sum, part) => sum + part, 0)
    expect(whole).toBeCloseTo((work.ended ?? 0) - work.born, 3)
    expect(end.share).toBe(`working ${formatShare((work.time.working + work.time.withPeople) / whole)}`)
    expect(end.shareOf).toBe(`Worked on for ${formatSpan(work.time.working + work.time.withPeople)} of its ${formatSpan(whole)}`)
  })

  it('shows the strip and no share while the work is under way and its trace cannot be read', () => {
    const work = done[done.length - 1]
    const row = line.rows.find((one) => one.case === work.case)
    if (!row) throw new Error('no row')
    const input = { work, segments: row.segments, spans: line.reader.caseOf(work.case).spans, graph: line.graph, run: line.run, count: line.cases.length }
    const under = cardForWork({ ...input, trace: null, time: middle(line.spansOf(work, 'wait', 'reviewer')[0]) })
    expect(under.strip.length).toBeGreaterThan(0)
    expect(under.share).toBeNull()
    expect(under.shareOf).toBeNull()
    // Once it has ended the engine says where its time went, with or without a trace.
    expect(cardForWork({ ...input, trace: null, time: line.run.ended }).share).toBe(line.card(work, line.run.ended).share)
  })

  it('while the run is compared with another, says what that run was, whole, as the card for all work does', () => {
    const work = done[0]
    expect(line.card(work, line.run.ended).compared).toBeNull()
    const row = line.rows.find((one) => one.case === work.case)
    if (!row) throw new Error('no row')
    const totals = { started: 1704, done: 18, failed: 7 }
    const card = cardForWork({ work, segments: row.segments, trace: null, spans: [], graph: line.graph, run: line.run, time: line.run.ended, count: 2, compared: { name: 'Before my last change', totals } })
    expect(card.compared).toBe('Before my last change: 1,704 started, 18 done, 7 failed')
    const all = cardForAll({ run: line.run, time: 0, counts: { started: 0, done: 0, failed: 0, dropped: 0, inside: 0, cost: 0, tokens: 0 }, line: null, look: null, compared: { name: 'Before my last change', totals } })
    expect(all.last?.text).toBe(card.compared)
  })

  it('offers previous and next only when the run has more than one piece of work', () => {
    expect(line.card(done[0], 0).steps).toBe(true)
    const one = made(lineWithReviewer(), scenario())
    expect(one.cases).toHaveLength(1)
    expect(one.card(one.cases[0], one.run.ended).steps).toBe(false)
    expect(one.card(one.cases[0], one.run.ended).where).toBe('Done at Merged')
  })
})

/* ------------------------------- the share beside the strip, against the engine's account */

describe('the share of its time a piece of work was worked on is the engine’s (TimeSplit), on every fixture', () => {
  const fixtures: [string, CaseSpec][] = [
    ['A ticket becomes a pull request', ticketToPr()],
    ['A busy line', busyLine()],
    ['Emails', emails()],
    ['A line with a reviewer', lineWithReviewer()],
    ['A batch with a call into an inbox', batchWithInbox()],
    ['A split and a join', splitAndJoin()],
    ['A doorway', doorway()],
  ]
  /** The parts of where the time of a piece of work went, added up: the time it was in the factory. */
  const wholeOf = (work: CaseSummary): number => Object.values(work.time).reduce((sum, part) => sum + part, 0)
  /** What the card said before: every stretch of the main line that is worked on, with a call out or without, of the time at shapes. */
  const mainLineShare = (segments: ReadonlyArray<{ kind: string; start: number; end: number }>): number => {
    let working = 0
    let all = 0
    for (const segment of segments) {
      all += segment.end - segment.start
      if (segment.kind === 'work' || segment.kind === 'out') working += segment.end - segment.start
    }
    return all > 0 ? working / all : 0
  }

  for (const [name, spec] of fixtures) {
    it(`${name}: once the work has ended the card says working and with people of the seven parts, and the stretches of its trace come to the same`, () => {
      const at = made(spec, aDay)
      let ended = 0
      for (const work of at.cases) {
        const whole = wholeOf(work)
        if (!(whole > 0)) continue
        const engine = work.time.working + work.time.withPeople
        // What the card adds up while the work is under way comes, at its end or where the record ends, to what the engine says.
        const trace = traceOf(at.run, at.graph, at.reader, work.case)
        expect(workedOnBy(trace, work.ended ?? at.run.ended), work.name).toBeCloseTo(engine, 3)
        expect(workedOnBy(traceOf(at.run, at.graph, at.reader, work.case, { fold: false }), work.ended ?? at.run.ended), work.name).toBeCloseTo(engine, 3)
        if (work.ended === null) continue
        ended++
        const card = at.card(work, at.run.ended)
        expect(card.share, work.name).toBe(`working ${formatShare(engine / whole)}`)
        expect(card.shareOf, work.name).toBe(`Worked on for ${formatSpan(engine)} of its ${formatSpan(whole)}`)
      }
      expect(ended).toBeGreaterThan(5)
    })
  }

  it('a step that keeps its place while its call stands in a person’s inbox is not said to be worked on all that time', () => {
    const batch = made(batchWithInbox(), aDay)
    // The piece of work whose share differs most from what its main line alone would say.
    let found: { work: CaseSummary; engine: number; main: number } | null = null
    for (const work of batch.cases) {
      const whole = wholeOf(work)
      const row = batch.rows.find((one) => one.case === work.case)
      if (work.ended === null || !row || !(whole > 0)) continue
      const engine = (work.time.working + work.time.withPeople) / whole
      const main = mainLineShare(row.segments)
      if (!found || main - engine > found.main - found.engine) found = { work, engine, main }
    }
    if (!found) throw new Error('nothing ended')
    // Its strip is solid or lighter nearly from end to end; the engine says under two thirds of that time was work.
    expect(found.main).toBeGreaterThan(0.9)
    expect(found.main - found.engine).toBeGreaterThan(0.3)
    expect(batch.card(found.work, batch.run.ended).share).toBe(`working ${formatShare(found.engine)}`)
    // Under way too: half-way through its longest stretch with a call out, less was worked on than that stretch has lasted.
    const row = batch.rows.find((one) => one.case === found?.work.case)
    const out = (row?.segments ?? []).filter((segment) => segment.kind === 'out').reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a))
    const time = (out.start + out.end) / 2
    const trace = traceOf(batch.run, batch.graph, batch.reader, found.work.case)
    const worked = workedOnBy(trace, time)
    expect(worked).toBeLessThan(time - found.work.born - (time - out.start) / 2)
    expect(batch.card(found.work, time).share).toBe(`working ${formatShare(worked / (time - found.work.born))}`)
  })

  it('parts that run side by side are counted once: the lanes of a split', () => {
    const lanes = made(splitAndJoin(), aDay)
    for (const work of lanes.cases.filter((one) => one.ended !== null).slice(0, 30)) {
      const whole = wholeOf(work)
      if (!(whole > 0)) continue
      const worked = workedOnBy(traceOf(lanes.run, lanes.graph, lanes.reader, work.case), work.ended ?? 0)
      expect(worked, work.name).toBeLessThanOrEqual(whole + 1e-6)
      expect(lanes.card(work, lanes.run.ended).share, work.name).toBe(`working ${formatShare((work.time.working + work.time.withPeople) / whole)}`)
    }
  })
})

/* -------------------------------------- how it ended, on a batch with a call into an inbox */

describe('how a piece of work ended, on "A batch with a call into an inbox"', () => {
  const batch = made(batchWithInbox(), aDay)

  it('says "Dropped" of work the filter dropped, and names a bad outcome that has a word of its own', () => {
    const dropped = batch.cases.filter((work) => work.fate === 'dropped')
    const rejected = batch.cases.filter((work) => work.fate === 'failed' && work.outcome === 'rejected')
    expect(dropped.length).toBeGreaterThan(0)
    expect(rejected.length).toBeGreaterThan(0)
    for (const work of dropped.slice(0, 5)) expect(batch.where(work, batch.run.ended)).toBe('Dropped at Filter')
    for (const work of rejected) expect(batch.where(work, batch.run.ended)).toBe('Rejected at Explain the exceptions')
    const sent = batch.cases.filter((work) => work.fate === 'done')
    expect(sent.length).toBeGreaterThan(0)
    for (const work of sent.slice(0, 5)) expect(batch.where(work, batch.run.ended)).toBe('Done at Sent')
  })

  it('says a step that keeps its place while its ask stands in the inbox waits for an answer, and is worked on while the reviewer has the ask', () => {
    let waited = 0
    let answered = 0
    for (const work of batch.cases) {
      // The ask of this piece of work: where it stood in the inbox, and where the reviewer had it in hand.
      const stood = batch.run.spans.find((span) => span.case === work.case && span.kind === 'wait' && span.at === 'inbox' && span.end - span.start > 600)
      if (!stood) continue
      const time = middle(stood)
      // Nothing of it is worked on since the ask went out: lines 2 and 4 of the card agree.
      expect(batch.where(work, time), work.name).toBe(`At Explain the exceptions, waiting for an answer for ${formatSpan(time - stood.start)}`)
      const trace = traceOf(batch.run, batch.graph, batch.reader, work.case)
      expect(workedOnBy(trace, time), work.name).toBe(workedOnBy(trace, stood.start))
      waited++
      const read = batch.run.spans.find((span) => span.case === work.case && span.kind === 'work' && span.at === 'reviewer' && span.start >= stood.end && span.end - span.start > 10)
      if (!read) continue
      expect(batch.where(work, middle(read)), work.name).toMatch(/^At Explain the exceptions, worked on for /)
      answered++
    }
    expect(waited).toBeGreaterThan(5)
    // Few asks are answered inside the day: the reviewer keeps office hours.
    expect(answered).toBeGreaterThan(0)
  })

  it('draws the time a step keeps its place for an answer as worked on with a call out', () => {
    const work = batch.cases.find((one) => one.fate === 'done')
    if (!work) throw new Error('nothing was sent')
    const kinds = new Set(batch.card(work, batch.run.ended).strip.map((stretch) => stretch.kind))
    expect(kinds.has('out')).toBe(true)
  })
})

/* ------------------------------------------------ held, on a split and a join */

describe('work that is held, on "A split and a join"', () => {
  const lanes = made(splitAndJoin(), aDay)

  it('says what it is held for, and for how long', () => {
    let seen = 0
    for (const work of lanes.cases.slice(0, 30)) {
      // The part that came to the router last and had to wait there for the others.
      const holds = lanes.run.spans.filter((span) => span.case === work.case && span.kind === 'hold' && span.at === 'router' && span.reason === 'parts' && span.end - span.start > 1)
      if (holds.length === 0) continue
      const last = holds.reduce((a, b) => (b.start > a.start ? b : a))
      const time = middle(last)
      expect(lanes.where(work, time), work.name).toBe(`Held at router for the other parts, ${formatSpan(time - last.start)}`)
      seen++
    }
    expect(seen).toBeGreaterThan(5)
  })

  it('says why in the words of the view’s one table, which the tab and the caption say too', () => {
    // Held for the other parts, as above; and held for a machine, on `busyLine`, where six agents share ten computers.
    expect(HELD.parts).toBe('for the other parts')
    const busy = made(busyLine(), aDay)
    const name = busy.graph.stations.get('agent')?.label ?? ''
    let seen = 0
    for (const work of busy.cases) {
      const holds = busy.run.spans.filter((span) => span.case === work.case && span.kind === 'hold' && span.at === 'agent' && span.reason === 'machine' && span.end - span.start > 1)
      if (holds.length === 0) continue
      const [first] = holds
      const time = middle(first)
      expect(busy.where(work, time), work.name).toBe(`Held at ${name} ${HELD.machine}, ${formatSpan(time - first.start)}`)
      if (++seen === 20) break
    }
    expect(seen).toBeGreaterThan(5)
  })
})

/* ------------------------------------------------ what it waits for (T2.6) */

describe('the card’s second line gains what the work waits for (ai-factory-toc.md, T2.6), on the engine’s fixtures of a wait', () => {
  /** A fixture of a wait, run, with the card's second line as the component is to ask for it: the cause handed in beside the place in line. */
  function waiting(spec: ReturnType<typeof waitingPlace>) {
    const fixture = made(spec, scenario(spec.scenario))
    const where = (work: CaseSummary, time: number) =>
      whereWords(
        work,
        traceOf(fixture.run, fixture.graph, fixture.reader, work.case),
        fixture.graph,
        fixture.run,
        time,
        (station) => aheadInLine(fixture.reader, fixture.graph, work.case, station, time),
        () => waitCauseAt(fixture.reader, fixture.graph, fixture.run, work.case, time),
      )
    return { ...fixture, where }
  }

  it('in a waiting place for a person who is closed: where, for how long, how many ahead, and until when the person is closed', () => {
    const spec = waitingPlace()
    const inbox = waiting(spec)
    // Saturday noon: two of the eight requests are left in the inbox, and the reviewer opens on Monday at 09:00.
    const [first, second] = inbox.cases.filter((work) => inbox.spansOf(work, 'wait', 'inbox').some((span) => span.start <= spec.time && span.end > spec.time))
    expect(inbox.where(first, spec.time)).toBe('In line at Inbox for 20 h, nothing ahead of it. Reviewer is closed until Mon 09:00.')
    expect(inbox.where(second, spec.time)).toBe('In line at Inbox for 20 h, 1 ahead of it. Reviewer is closed until Mon 09:00.')
    expect(waitCauseAt(inbox.reader, inbox.graph, inbox.run, first.case, spec.time)).toBe('Reviewer is closed until Mon 09:00.')
    // The card says the same line, and the same as before where no cause is handed in.
    const row = inbox.rows.find((one) => one.case === first.case)
    const input = { work: first, segments: row?.segments ?? [], trace: traceOf(inbox.run, inbox.graph, inbox.reader, first.case), spans: inbox.reader.caseOf(first.case).spans, graph: inbox.graph, run: inbox.run, time: spec.time, count: inbox.cases.length }
    expect(cardForWork({ ...input, cause: () => waitCauseAt(inbox.reader, inbox.graph, inbox.run, first.case, spec.time) }).where).toBe('In line at Inbox for 20 h. Reviewer is closed until Mon 09:00.')
    expect(cardForWork(input).where).toBe('In line at Inbox for 20 h')
    // A record that cannot be read gives no cause, and the card stands as it did before: it never goes down with its cause.
    const broken = { ...inbox.reader, cases: () => { throw new Error('no list of work') }, caseOf: () => { throw new Error('no such work') } } as unknown as typeof inbox.reader
    const lost = { ...inbox.run, spans: [], items: [] }
    expect(() => waitCauseAt(broken, inbox.graph, lost, first.case, spec.time)).not.toThrow()
    expect(cardForWork({ ...input, cause: () => waitCauseAt(broken, inbox.graph, lost, first.case, spec.time) }).where).toBe('In line at Inbox for 20 h')
  })

  it('held for a machine: which shape lends it, and that every one is out', () => {
    const spec = waitForMachine()
    const agent = waiting(spec)
    const held = agent.cases.filter((work) => agent.spansOf(work, 'hold', 'agent').some((span) => span.start <= spec.time && span.end > spec.time))
    expect(held).toHaveLength(2)
    expect(agent.where(held[0], spec.time)).toBe(`Held at Agent ${WAIT_WORDS.machine}, 50 s. The one machine at Computer is out. The next comes free in about 50 s.`)
  })

  it('keeping its place for an answer: where its ask stands, and why nobody takes it', () => {
    const spec = askKeepsPlace()
    const lead = waiting(spec)
    expect(lead.where(lead.cases[0], spec.time)).toBe(`At Lead agent, waiting for an answer for ${formatSpan(spec.time - 30)}. Its ask stands in Inbox, for Reviewer, which is closed until Mon 09:00.`)
    // The second task stands in line behind it: the one place is kept by work that itself waits.
    expect(lead.where(lead.cases[1], spec.time)).toBe(`In line at Lead agent for ${formatSpan(spec.time)}, nothing ahead of it. Every place here is kept by work that waits for Reviewer, which is closed until Mon 09:00.`)
  })

  it('says no cause while the work is worked on or done, and is not asked for one then', () => {
    const spec = waitingPlace()
    const inbox = waiting(spec)
    let asked = 0
    const cause = () => {
      asked++
      return 'Never said.'
    }
    const work = inbox.cases[0]
    const trace = traceOf(inbox.run, inbox.graph, inbox.reader, work.case)
    const worked = inbox.spansOf(work, 'work', 'reviewer')[0]
    expect(whereWords(work, trace, inbox.graph, inbox.run, middle(worked), undefined, cause)).toBe(`At Reviewer, worked on for ${formatSpan(middle(worked) - worked.start)}`)
    expect(whereWords(work, trace, inbox.graph, inbox.run, inbox.run.ended + HOUR, undefined, cause)).toMatch(/^Done at /)
    expect(asked).toBe(0)
    // A cause that cannot be said adds nothing.
    const left = inbox.cases[7]
    expect(whereWords(left, traceOf(inbox.run, inbox.graph, inbox.reader, left.case), inbox.graph, inbox.run, spec.time, undefined, () => null)).toBe('In line at Inbox for 20 h')
  })
})

/* ----------------------------------------- inside a closed shape, on a doorway */

describe('work inside a closed shape, on "A doorway"', () => {
  // Twelve changes at once. As the fixture has it, Build lets one in at a time, so the line is at Build itself.
  const twelve = scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 12 }] })
  const narrow = made(doorway(), twelve)
  // With no limit on Build, all twelve go in at once and the line is inside it, at Compile, which works on two.
  const wide = made({ ...doorway(), shapes: doorway().shapes.map((shape) => (shape.id === 'first' ? { ...shape, workers: 0 } : shape)) }, twelve)

  it('names the shape with the one it is inside', () => {
    expect(shapeWords(wide.graph, 'first/build')).toBe('Compile inside Build')
    expect(shapeWords(wide.graph, 'second/test')).toBe('Test inside Build again')
    expect(shapeWords(wide.graph, 'first')).toBe('Build')
    expect(shapeWords(wide.graph, 'nowhere')).toBe('a shape that is no longer in the drawing')
  })

  it('names a shape that the phase in hand lacks as it is handed, and a shape that is there by the drawing', () => {
    const notThere = new Map([
      ['later', 'Deploy pipeline (not there yet in “Today”)'],
      ['first', 'never said'],
    ])
    expect(shapeWords(wide.graph, 'later', notThere)).toBe('Deploy pipeline (not there yet in “Today”)')
    expect(shapeWords(wide.graph, 'first', notThere)).toBe('Build')
    expect(shapeWords(wide.graph, 'nowhere', notThere)).toBe('a shape that is no longer in the drawing')
  })

  it('in line at the closed shape itself: said of that shape', () => {
    const waits = narrow.cases.map((work) => ({ work, wait: narrow.spansOf(work, 'wait', 'first')[0] })).filter((one) => one.wait !== undefined)
    expect(waits.length).toBeGreaterThan(5)
    for (const { work, wait } of waits) {
      const time = middle(wait)
      const before = narrow.ahead(wait, time)
      expect(narrow.where(work, time), work.name).toBe(`In line at Build for ${formatSpan(time - wait.start)}, ${before === 0 ? 'nothing' : formatCount(before)} ahead of it`)
    }
  })

  it('in line inside the closed shape: it is said to stand in that line, where its strip is hatched, and not to be worked on', () => {
    const waits = wide.cases.map((work) => ({ work, wait: wide.spansOf(work, 'wait', 'first/build')[0] })).filter((one) => one.wait !== undefined)
    expect(waits.length).toBeGreaterThan(5)
    let most = 0
    for (const { work, wait } of waits) {
      const time = middle(wait)
      const before = wide.ahead(wait, time)
      most = Math.max(most, before)
      const card = wide.card(work, time)
      expect(card.where, work.name).toBe(`In line at Compile inside Build for ${formatSpan(time - wait.start)}, ${before === 0 ? 'nothing' : formatCount(before)} ahead of it`)
      // Lines 2 and 4 of one card agree: the strip ends in line too.
      expect(card.strip[card.strip.length - 1].kind, work.name).toBe('wait')
    }
    expect(most).toBeGreaterThan(3)
  })

  it('worked on inside the closed shape: said of the shape inside, for the time worked on there', () => {
    const work = wide.cases[wide.cases.length - 1]
    const [compile] = wide.spansOf(work, 'work', 'first/build')
    const time = compile.start + 10
    expect(wide.where(work, time)).toBe('At Compile inside Build, worked on for 10 s')
    const [test] = wide.spansOf(work, 'work', 'first/test')
    expect(wide.where(work, test.start + 5)).toBe('At Test inside Build, worked on for 5 s')
  })

  it('what failed inside comes out and ends where the engine says it ended', () => {
    const looked = wide.cases.filter((work) => work.at === 'bad')
    expect(looked.length).toBeGreaterThan(0)
    for (const work of looked) expect(wide.where(work, wide.run.ended)).toBe('Done at Someone looks')
  })
})

/* ------------------------------------------------------------------------ all work */

describe('the card for all work', () => {
  const line = made(lineWithReviewer(), aDay)
  const frameAt = (time: number): RunFrame => line.reader.frameAt({ at: 'time', time, glide: 0 })
  const nameOf = (nodeId: string): string => line.graph.stations.get(nodeId)?.label ?? ''
  const cardAt = (time: number, more: Partial<Parameters<typeof cardForAll>[0]> = {}) => {
    const frame = frameAt(time)
    const longest = longestLine(frame.stations)
    return cardForAll({
      run: line.run,
      time,
      counts: frame.counts,
      line: longest ? { name: nameOf(longest.nodeId), waiting: longest.waiting } : null,
      look: null,
      compared: null,
      ...more,
    })
  }
  /** By hand, from the engine's list: how the run stands at a moment. */
  const byHand = (time: number) => {
    const started = line.cases.filter((work) => work.born <= time)
    const done = started.filter((work) => work.fate === 'done' && work.ended !== null && work.ended <= time)
    const failed = started.filter((work) => work.fate === 'failed' && work.ended !== null && work.ended <= time)
    return { started: started.length, done: done.length, failed: failed.length, inside: started.length - done.length - failed.length }
  }
  /** By hand, from the record: how many stand in line at a shape at a moment. */
  const waitingAt = (station: string, time: number): number => line.run.spans.filter((span) => span.kind === 'wait' && span.at === station && span.start <= time && span.end > time).length

  it('is "All work," and the clock; started, done, failed, inside; money so far', () => {
    for (const hours of [2.25, 6, 13.5, 24]) {
      const time = hours * 3600
      const card = cardAt(time)
      const { started, done, failed, inside } = byHand(time)
      expect(card.title).toBe(`All work, ${formatClock(line.run, time)}`)
      expect(card.counts, `at ${hours} h`).toBe(`${started} started, ${done} done, ${failed} failed, ${inside} inside`)
      expect(card.money).toBe(`${formatMoney(frameAt(time).counts.cost)} so far`)
    }
    expect(cardAt(0).title).toBe('All work, Mon 09:00')
  })

  it('says how many were dropped when some were, groups thousands, and says so when nothing was spent yet', () => {
    const counts: RunFrame['counts'] = { started: 1704, done: 9, failed: 12, dropped: 3, inside: 1680, cost: 0, tokens: 0 }
    const card = cardForAll({ run: line.run, time: 0, counts, line: null, look: null, compared: null })
    expect(card.counts).toBe('1,704 started, 9 done, 12 failed, 3 dropped, 1,680 inside')
    expect(card.money).toBe('Nothing spent so far')
    expect(card.last).toBeNull()
  })

  it('of a recorded run whose trace says no cost, the money line says so in place of a sum; as before where nothing is handed in', () => {
    const counts: RunFrame['counts'] = { started: 12, done: 9, failed: 1, dropped: 0, inside: 2, cost: 0, tokens: 7040 }
    const moneyWith = (notKnown?: string): string => cardForAll({ run: line.run, time: 0, counts, line: null, look: null, compared: null, notKnown }).money
    expect(moneyWith('cost not in the trace')).toBe('Cost not in the trace')
    expect(moneyWith('cost and tokens not in the trace')).toBe('Cost and tokens not in the trace')
    // Neither "$0" nor "Nothing spent" is said of a cost nobody recorded.
    for (const said of [moneyWith('cost not in the trace'), moneyWith('cost and tokens not in the trace')]) expect(said).not.toMatch(/\$0|Nothing spent/)
    expect(moneyWith('')).toBe('Nothing spent so far')
    expect(moneyWith()).toBe('Nothing spent so far')
    // Every run the engine worked out: the card is what it was.
    for (const hours of [2.25, 13.5]) expect(cardAt(hours * 3600, { notKnown: '' })).toEqual(cardAt(hours * 3600))
  })

  it('line 4 is the longest line at this moment: the shape of the picture with most work in line', () => {
    let seen = 0
    for (const hours of [3, 6, 12, 20]) {
      const time = hours * 3600
      const waiting = waitingAt('reviewer', time)
      if (waiting === 0) continue
      seen++
      expect(longestLine(frameAt(time).stations)).toEqual({ nodeId: 'reviewer', waiting })
      expect(cardAt(time).last, `at ${hours} h`).toEqual({ says: 'line', text: `Longest line now: Reviewer, ${formatCount(waiting)} waiting` })
    }
    expect(seen).toBeGreaterThan(2)
  })

  it('finds the longest line inside a closed shape, and names it with the shape it is inside (on "A doorway")', () => {
    // Twelve changes at once; Build lets everything in, so the line is inside it, at Compile, which works on two.
    const twelve = scenario({ starts: [{ at: { node: 'src' }, when: 0, count: 12 }] })
    const wide = made({ ...doorway(), shapes: doorway().shapes.map((shape) => (shape.id === 'first' ? { ...shape, workers: 0 } : shape)) }, twelve)
    const picture = (time: number, scope = ''): RunFrame => wide.reader.frameAt({ at: 'time', time, glide: 0 }, { scope })
    /** By hand, from the record: the waits that hold a moment, by shape, and the most of them. */
    const lines = (time: number) => {
      const by = new Map<string, number>()
      for (const span of wide.run.spans) if (span.kind === 'wait' && span.start <= time && time < span.end) by.set(span.at, (by.get(span.at) ?? 0) + 1)
      const most = Math.max(0, ...by.values())
      return { by, most }
    }
    const waits = wide.run.spans.filter((span) => span.kind === 'wait' && span.at === 'first/build' && span.end - span.start > 1)
    expect(waits.length).toBeGreaterThan(5)
    let inside = 0
    for (const wait of waits) {
      const time = middle(wait)
      const { by, most } = lines(time)
      const longest = longestLineNow(wide.reader, wide.graph, time, picture(time), '')
      expect(longest?.waiting, `at ${time}`).toBe(most)
      expect(by.get(longest?.station ?? ''), `at ${time}`).toBe(most)
      if (longest?.station !== 'first/build') continue
      inside++
      // The picture of the main diagram alone counts that line as work inside Build, and knows only shorter ones.
      expect(picture(time).stations.get('first')?.waiting).toBe(0)
      expect(longestLine(picture(time).stations)?.nodeId).not.toBe('first')
      expect(longest.name).toBe('Compile inside Build')
      const card = cardForAll({ run: wide.run, time, counts: picture(time).counts, line: longest, look: null, compared: null })
      expect(card.last).toEqual({ says: 'line', text: `Longest line now: Compile inside Build, ${formatCount(most)} waiting` })
      // With the diagram inside Build on the stage the same line is found, by the name written on the shape.
      expect(longestLineNow(wide.reader, wide.graph, time, picture(time, 'first'), 'first')).toEqual({ station: 'first/build', name: 'Compile', waiting: most })
    }
    expect(inside).toBeGreaterThan(3)
    // The checker's moment: six in line at Compile inside Build, two at Build again.
    const last = waits[waits.length - 1]
    expect(lines(middle(last)).by.get('first/build')).toBeGreaterThan(lines(middle(last)).by.get('second') ?? 0)
    // Nothing waits once everything is through.
    expect(longestLineNow(wide.reader, wide.graph, wide.run.ended, picture(wide.run.ended), '')).toBeNull()
  })

  it('a line at a shape of the picture itself is named as it is written on it, as before', () => {
    for (const hours of [6, 12, 20]) {
      const time = hours * 3600
      const waiting = waitingAt('reviewer', time)
      if (waiting === 0) continue
      expect(longestLineNow(line.reader, line.graph, time, frameAt(time), '')).toEqual({ station: 'reviewer', name: 'Reviewer', waiting })
    }
    // A picture whose shapes the graph does not know names nothing.
    expect(longestLineNow(line.reader, line.graph, 12 * 3600, frameAt(12 * 3600), 'nowhere')).toBeNull()
  })

  it('has no fourth line while nothing waits anywhere', () => {
    expect(waitingAt('reviewer', 0)).toBe(0)
    expect(longestLine(frameAt(0).stations)).toBeNull()
    expect(cardAt(0).last).toBeNull()
  })

  it('while a look other than Everything is on, line 4 is its name and what it has counted so far', () => {
    const time = 12 * 3600
    expect(cardAt(time, { look: { name: 'Memory and context', count: ' 361 reads, 66 writes ' } }).last).toEqual({ says: 'look', text: 'Memory and context: 361 reads, 66 writes' })
    // A look that counts nothing leaves the line to the longest line.
    expect(cardAt(time, { look: { name: 'People', count: '  ' } }).last?.says).toBe('line')
  })

  it('while the run is compared with another, line 4 says what that run was, whole', () => {
    // The other run: the same day with a second reviewer, as the engine works it out.
    const two = made({ ...lineWithReviewer(), shapes: lineWithReviewer().shapes.map((shape) => (shape.id === 'reviewer' ? { ...shape, workers: 2 } : shape)) }, aDay)
    const totals = two.run.totals
    expect(totals.done).toBeGreaterThan(line.run.totals.done)
    const said = `Before my last change: ${totals.started} started, ${totals.done} done, ${totals.failed} failed`
    const time = 12 * 3600
    expect(cardAt(time, { compared: { name: 'Before my last change', totals } }).last).toEqual({ says: 'compared', text: said })
    // It comes before the look's count and the longest line, and is not up to the playhead.
    expect(cardAt(0, { compared: { name: 'Before my last change', totals }, look: { name: 'People', count: '3 people' } }).last?.text).toBe(said)
    // Lines 1 to 3 stay this run's.
    expect(cardAt(time, { compared: { name: 'Before my last change', totals } }).counts).toBe(cardAt(time).counts)
  })

  it('calls the record an edit set aside "Before my last change" until the next edit, and from then on what the tab calls it', () => {
    // The tab's two names for it (panel/RunSection.tsx), as the card is given them.
    const names = { last: 'Before my last change', earlier: 'the run before an earlier change' }
    // Three records the engine made: the day as drawn, with a second reviewer, and with a third.
    const reviewers = (count: number) => made({ ...lineWithReviewer(), shapes: lineWithReviewer().shapes.map((shape) => (shape.id === 'reviewer' ? { ...shape, workers: count } : shape)) }, aDay).run
    const [before, older] = [reviewers(2), reviewers(3)]
    const compared = { what: 'run', name: names.last, run: before }
    // The record beside the run is the one the last edit set aside.
    expect(comparedName(compared, before, names)).toBe('Before my last change')
    // Another edit has set another record aside, or one that changed nothing has left none: the one beside the run is older.
    expect(comparedName(compared, older, names)).toBe('The run before an earlier change')
    expect(comparedName(compared, null, names)).toBe('The run before an earlier change')
    // Anything else keeps the name the store gives it: a what-if, the scenario with none, a record in hand by another name.
    expect(comparedName({ what: 'whatIf', name: 'A second reviewer', run: before }, older, names)).toBe('A second reviewer')
    expect(comparedName({ what: 'noWhatIf', name: 'No what-if', run: before }, null, names)).toBe('No what-if')
    expect(comparedName({ what: 'run', name: 'Friday’s run', run: before }, older, names)).toBe('Friday’s run')
    // The line it begins, whole.
    const said = cardAt(12 * 3600, { compared: { name: comparedName(compared, older, names), totals: before.totals } }).last
    expect(said).toEqual({ says: 'compared', text: `The run before an earlier change: ${before.totals.started} started, ${before.totals.done} done, ${before.totals.failed} failed` })
  })
})
