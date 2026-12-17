import { describe, expect, it } from 'vitest'
import { readFactory, readRun, simulate } from '../../../../factory/engine'
import { DAY, factoryDoc, HOUR } from '../../../../factory/engine/testkit'
import { formatMoney, formatSpan } from '../../../../factory/words'
import { BUILT_IN_SCENARIOS, factoryOf } from '../../../../model/factory'
import type { Scenario } from '../../../../model/types'
import { loadSample } from '../../../../samples'
import { batchWithInbox, lineWithReviewer, runOf } from './fixtures'
import { casesOf, charts, SLICES, timeAxis, waitsMostSoFar } from './series'
import type { Chart, Line } from './series'
import { itByTheClock } from '../../../../testing/time'

/**
 * The charts of "Over time" (the view's own design, 3.6: kept, they work), the axis under them, the shape that
 * waits most so far and the list of pieces of work, on runs the engine made from fixtures.ts. Every number is
 * read off the run or its reader, but in the last describe, which writes down what each line comes to (14.2, the
 * second pass).
 */

const line = lineWithReviewer()
const batch = batchWithInbox()
const week = runOf(line)
const batchWeek = runOf(batch)

const chart = (all: Chart[], id: Chart['id']): Chart => all.find((one) => one.id === id) as Chart
const lineOf = (all: Chart[], id: Chart['id'], name: string): Line => chart(all, id).lines.find((one) => one.id === name) as Line

describe('casesOf: every piece of work in one list', () => {
  it('is the reader\'s own list, one row for each piece of work that entered, and their ends add up to the totals', () => {
    for (const ran of [week, batchWeek]) {
      const rows = casesOf(ran.reader)
      // The reader's list as far as the charts read it (15.3: the view measures nothing itself).
      expect(rows).toEqual(ran.reader.cases().map((one) => ({ case: one.case, kind: one.kind, born: one.born, ended: one.ended, fate: one.fate })))
      const { totals } = ran.run
      expect(rows).toHaveLength(totals.started)
      const by = { done: 0, failed: 0, dropped: 0, open: 0 }
      for (const one of rows) by[one.fate]++
      expect(by).toEqual({ done: totals.done, failed: totals.failed, dropped: totals.dropped, open: totals.open })
      expect(rows.every((one) => (one.fate === 'open') === (one.ended === null))).toBe(true)
      expect(rows.every((one) => one.ended === null || one.ended >= one.born)).toBe(true)
    }
    expect(casesOf(week.reader)[0]).toMatchObject({ case: 0, kind: 'task' })
    expect(casesOf(batchWeek.reader)[0].kind).toBe('event')
  })

  it('work that is gathered into a batch is still one row for each piece that entered', () => {
    const gathered = factoryDoc(
      [
        { id: 'src', label: 'Source', role: 'source', by: 'system', makes: 'event', every: 600, varies: 1 },
        { id: 'batch', label: 'Batch', role: 'wait', by: 'system', gathers: 5, patience: 2 * HOUR },
        { id: 'agent', label: 'Agent', by: 'agent', workers: 1, takes: 300, outcomes: { done: 0.9, failed: 0.1 } },
        { id: 'end', label: 'End', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'batch' },
        { id: 'e2', from: 'batch', to: 'agent' },
        { id: 'e3', from: 'agent', to: 'end', on: 'done' },
      ],
    )
    const ran = runOf(gathered, { clock: { lasts: DAY } })
    const rows = casesOf(ran.reader)
    const { totals } = ran.run
    // Five become one batch, so far fewer visits were made at the agent than pieces of work entered.
    expect(totals.started).toBeGreaterThan(50)
    expect(ran.run.stations.agent.arrived).toBeLessThan(totals.started / 2)
    expect(rows).toHaveLength(totals.started)
    expect(rows.filter((one) => one.fate === 'done')).toHaveLength(totals.done)
    expect(rows.filter((one) => one.fate === 'failed')).toHaveLength(totals.failed)
    expect(rows.filter((one) => one.fate === 'open')).toHaveLength(totals.open)
    // A piece of work that became part of a batch ends when the batch ends: the five of one batch end together.
    const ends = new Map<number, number>()
    for (const one of rows) if (one.fate === 'done' && one.ended !== null) ends.set(one.ended, (ends.get(one.ended) ?? 0) + 1)
    expect(Math.max(...ends.values())).toBeGreaterThan(1)
  })
})

describe('charts: four charts on one time axis', () => {
  const all = charts(week.run, week.reader, week.graph)

  it('are the four of 3.6, in the dock\'s order, each line with a value for every slice', () => {
    expect(SLICES).toBe(120)
    expect(all.map((one) => one.id)).toEqual(['waiting', 'arrived', 'leadTime', 'spent'])
    expect(all.map((one) => one.title)).toEqual(['Waiting in line', 'Arrived and done', 'Lead time of what finished', 'Spent'])
    expect(all.map((one) => one.unit)).toEqual(['count', 'count', 'time', 'money'])
    for (const one of all) {
      expect(one.lines.length).toBeGreaterThan(0)
      for (const each of one.lines) {
        expect(each.values).toHaveLength(SLICES)
        expect(each.values.every((value) => Number.isFinite(value) && value >= 0)).toBe(true)
        expect(each.twin).toBeUndefined()
        expect(each.twinLast).toBeUndefined()
        expect(each.last.length).toBeGreaterThan(0)
      }
    }
  })

  it('"Waiting in line": the shapes that waited most, most first, each the reader\'s series and named with its last value', () => {
    const waiting = chart(all, 'waiting')
    expect(waiting.lines.map((one) => one.id)).toEqual(
      Object.entries(week.run.stations)
        .filter(([, row]) => row.waited > 0)
        .sort((a, b) => b[1].waited - a[1].waited)
        .map(([id]) => id),
    )
    expect(waiting.lines[0].id).toBe('reviewer')
    const reviewer = waiting.lines[0]
    expect(reviewer).toMatchObject({ name: 'Reviewer', at: 'reviewer' })
    expect(reviewer.values).toEqual(week.reader.series('waiting', 'reviewer', SLICES).map((value) => (value > 1e-9 ? value : 0)))
    // The word at its end is how many wait when the run ends: here the line only grew, so it is the card's number too.
    // Counted here from the reader's picture of the last moment of the run.
    const atEnd = week.reader.frameAt({ at: 'time', time: week.run.ended, glide: 0 }).stations.get('reviewer')?.waiting ?? 0
    expect(atEnd).toBeGreaterThan(100)
    expect(reviewer.last).toBe(String(atEnd))
    expect(reviewer.last).toBe(String(week.run.stations.reviewer.longestLine))
    // The last value of the line is the average of the last hour: within a few of it.
    expect(Math.abs(reviewer.values[SLICES - 1] - atEnd)).toBeLessThan(3)
    expect(waiting.more).toBeUndefined()

    const mails = chart(charts(batchWeek.run, batchWeek.reader, batchWeek.graph), 'waiting')
    expect(mails.lines.map((one) => one.id)).toEqual(['step', 'inbox'])
    expect(batchWeek.run.stations.step.waited).toBeGreaterThan(batchWeek.run.stations.inbox.waited)
  })

  /** A working week of the software factory, worked out and read. */
  const aWorkingWeek = () => {
    const sample = loadSample('ai-software-factory')
    if (!sample) throw new Error('the sample ai-software-factory is gone')
    const graph = readFactory(sample)
    const scenario: Scenario = { ...(BUILT_IN_SCENARIOS.find((one) => one.id === 'builtin:day') as Scenario), id: 'week', name: 'A working week', clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 1 } }
    const run = simulate(graph, scenario)
    return { graph, run, reader: readRun(run, graph) }
  }

  it('"Waiting in line" draws four lines and names the rest in `more`', () => {
    const { graph, run, reader } = aWorkingWeek()
    const waited = Object.entries(run.stations).filter(([, row]) => row.waited > 0)
    expect(waited.length).toBeGreaterThan(4)

    const waiting = chart(charts(run, reader, graph), 'waiting')
    expect(waiting.lines).toHaveLength(4)
    expect(waiting.more).toBe(`and ${waited.length - 4} more`)
    const order = waiting.lines.map((one) => run.stations[one.id].waited)
    expect(order).toEqual([...order].sort((a, b) => b - a))
    expect(Math.min(...order)).toBeGreaterThanOrEqual(Math.max(...waited.filter(([id]) => !waiting.lines.some((one) => one.id === id)).map(([, row]) => row.waited)))
    // A shape inside another is named with the shape on the main diagram first.
    for (const one of waiting.lines) if (one.id.includes('/')) expect(one.name).toContain(', inside: ')
  })

  itByTheClock('the four charts of a working week are drawn in under a quarter of a second, and again', () => {
    const { graph, run, reader } = aWorkingWeek()
    // Measured on the wave's machine: 8 ms for the four charts of a week (62,000 spans). The bound leaves room.
    expect(run.spans.length).toBeGreaterThan(20_000)
    const started = performance.now()
    charts(run, reader, graph)
    expect(performance.now() - started).toBeLessThan(250)
    const again = performance.now()
    charts(run, reader, graph, { run, reader })
    expect(performance.now() - again).toBeLessThan(250)
  })

  it('"Arrived and done": cumulative, and each line ends at the number in the totals', () => {
    const { totals } = week.run
    const arrived = lineOf(all, 'arrived', 'arrived')
    const done = lineOf(all, 'arrived', 'done')
    expect(chart(all, 'arrived').lines.map((one) => one.name)).toEqual(['Arrived', 'Done'])
    for (const one of [arrived, done]) for (let i = 1; i < SLICES; i++) expect(one.values[i]).toBeGreaterThanOrEqual(one.values[i - 1])
    expect(arrived.values[SLICES - 1]).toBe(totals.started)
    expect(done.values[SLICES - 1]).toBe(totals.done)
    expect(arrived.last).toBe(String(totals.started))
    expect(done.last).toBe(String(totals.done))
    // What is inside is the gap between the two.
    expect(arrived.values[SLICES - 1] - done.values[SLICES - 1]).toBe(totals.open + totals.failed + totals.dropped)
    expect(arrived.values.every((value, i) => value >= done.values[i])).toBe(true)

    // A line for what failed only where something did.
    const mails = charts(batchWeek.run, batchWeek.reader, batchWeek.graph)
    expect(chart(mails, 'arrived').lines.map((one) => one.name)).toEqual(['Arrived', 'Done', 'Failed'])
    expect(lineOf(mails, 'arrived', 'failed')).toMatchObject({ last: String(batchWeek.run.totals.failed), tone: 'bad' })
    expect(lineOf(mails, 'arrived', 'failed').values[SLICES - 1]).toBe(batchWeek.run.totals.failed)
  })

  it('"Lead time of what finished": typical and slow of the work that finished in each slice', () => {
    const typical = lineOf(all, 'leadTime', 'typical')
    const slow = lineOf(all, 'leadTime', 'slow')
    expect(chart(all, 'leadTime').lines.map((one) => one.name)).toEqual(['Typical', 'Slow'])
    expect(typical.values.every((value, i) => value <= slow.values[i])).toBe(true)

    const width = week.run.ended / SLICES
    const finished = casesOf(week.reader).filter((one) => one.fate === 'done')
    const inSlice = (i: number): number[] =>
      finished
        .filter((one) => Math.min(SLICES - 1, Math.floor((one.ended ?? 0) / width)) === i)
        .map((one) => (one.ended ?? 0) - one.born)
        .sort((a, b) => a - b)
    // The first hour: nothing has finished yet. A slice at night: the lead time before it.
    const first = finished.reduce((min, one) => Math.min(min, Math.floor((one.ended ?? 0) / width)), SLICES)
    expect(first).toBeGreaterThanOrEqual(0)
    for (let i = 0; i < first; i++) expect(typical.values[i]).toBe(0)
    let checked = 0
    for (let i = first; i < SLICES; i++) {
      const leads = inSlice(i)
      if (leads.length === 0) {
        expect(typical.values[i]).toBe(typical.values[i - 1])
        expect(slow.values[i]).toBe(slow.values[i - 1])
        continue
      }
      checked++
      expect(typical.values[i]).toBe(leads[Math.min(leads.length - 1, Math.floor(0.5 * leads.length))])
      expect(slow.values[i]).toBe(leads[Math.min(leads.length - 1, Math.floor(0.95 * leads.length))])
    }
    expect(checked).toBeGreaterThan(30)
    // The word at the end of each line is the run's own lead time, the card's number: not the last slice's,
    // where one piece of work may have finished.
    const lead = week.run.totals.leadTime
    if (!lead) throw new Error('nothing finished')
    expect(typical.last).toBe(formatSpan(lead.typical))
    expect(slow.last).toBe(formatSpan(lead.slow))
    expect(typical.last).not.toBe(formatSpan(typical.values[SLICES - 1]))
  })

  it('"Lead time of what finished" ends with "none" when nothing finished', () => {
    const stuck = runOf(line, { clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'agent' }, set: { takes: 10 * HOUR, varies: 0 } }] })
    expect(stuck.run.totals.leadTime).toBeNull()
    const all = charts(stuck.run, stuck.reader, stuck.graph)
    expect(lineOf(all, 'leadTime', 'typical').last).toBe('none')
    expect(lineOf(all, 'leadTime', 'slow').last).toBe('none')
  })

  it('"Spent": the money so far and what each one done has cost so far, ending at the totals', () => {
    const { totals } = week.run
    const money = lineOf(all, 'spent', 'money')
    const each = lineOf(all, 'spent', 'each')
    expect(chart(all, 'spent').lines.map((one) => one.name)).toEqual(['Money', 'Each done'])
    // Two lines of one chart are told apart by more than their names: one in the colour of the text, one in a tone.
    expect(money.tone).toBeUndefined()
    expect(each.tone).toBe('plain')
    for (const one of all) expect(new Set(one.lines.map((drawn) => drawn.at ?? drawn.tone ?? 'text')).size, one.id).toBe(one.lines.length)
    for (let i = 1; i < SLICES; i++) expect(money.values[i]).toBeGreaterThanOrEqual(money.values[i - 1])
    expect(money.values[SLICES - 1]).toBeCloseTo(totals.cost, 6)
    expect(each.values[SLICES - 1]).toBeCloseTo(totals.costPerDone ?? 0, 6)
    expect(money.last).toBe(formatMoney(totals.cost))
    expect(each.last).toBe(formatMoney(totals.costPerDone ?? 0))
    expect(chart(all, 'spent').levels).toBeUndefined()
  })

  it('"Spent" has a line at each budget', () => {
    const capped = lineWithReviewer()
    capped.nodes.agent.factory = { ...capped.nodes.agent.factory, budget: 150 }
    const ran = runOf(capped)
    expect(chart(charts(ran.run, ran.reader, ran.graph), 'spent').levels).toEqual([{ value: 150, say: 'Budget of the whole diagram: $150' }])
  })

  it('a run in which nothing finished says "none" at the end of its lines, not a made-up number', () => {
    const slow = runOf(line, { clock: { lasts: 8 * HOUR }, changes: [{ target: { node: 'agent' }, set: { takes: 10 * HOUR, varies: 0 } }] })
    const drawn = charts(slow.run, slow.reader, slow.graph)
    expect(lineOf(drawn, 'leadTime', 'typical').last).toBe('none')
    expect(lineOf(drawn, 'spent', 'each').last).toBe('none')
    expect(lineOf(drawn, 'arrived', 'done').last).toBe('0')
  })

  it('with a compared run every line has its twin, on the same slices', () => {
    const second = runOf(line, {}, [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    const both = charts(second.run, second.reader, second.graph, { run: week.run, reader: week.reader })
    for (const one of both) {
      for (const each of one.lines) {
        expect(each.twin).toHaveLength(SLICES)
        expect((each.twin ?? []).every((value) => Number.isFinite(value) && value >= 0)).toBe(true)
      }
    }
    // The twin is the same line of the other run: what `charts` gives for that run by itself.
    const alone = charts(week.run, week.reader, week.graph)
    expect(lineOf(both, 'waiting', 'reviewer').twin).toEqual(lineOf(alone, 'waiting', 'reviewer').values)
    expect(lineOf(both, 'arrived', 'done').twin).toEqual(lineOf(alone, 'arrived', 'done').values)
    expect(lineOf(both, 'leadTime', 'slow').twin).toEqual(lineOf(alone, 'leadTime', 'slow').values)
    expect(lineOf(both, 'spent', 'each').twin).toEqual(lineOf(alone, 'spent', 'each').values)
    // The line's own values and its last word are of the run on the stage.
    expect(lineOf(both, 'arrived', 'done').last).toBe(String(second.run.totals.done))
    expect(lineOf(both, 'arrived', 'done').values[SLICES - 1]).toBe(second.run.totals.done)
    // The word at the twin's end is what that line ends with for the other run by itself: the card's "was".
    for (const one of both) for (const each of one.lines) expect(each.twinLast, `${one.id}, ${each.id}`).toBe(lineOf(alone, one.id, each.id).last)
    const was = week.run.totals.leadTime
    if (!was) throw new Error('nothing finished')
    expect(lineOf(both, 'leadTime', 'typical').twinLast).toBe(formatSpan(was.typical))
    expect(lineOf(both, 'leadTime', 'slow').twinLast).toBe(formatSpan(was.slow))
    expect(lineOf(both, 'arrived', 'done').twinLast).toBe(String(week.run.totals.done))
  })

  it('a compared run of another length is laid on the axis of the run on the stage', () => {
    const day = runOf(line, { clock: { lasts: 8 * HOUR } })
    const both = charts(week.run, week.reader, week.graph, { run: day.run, reader: day.reader })
    const arrived = lineOf(both, 'arrived', 'arrived').twin ?? []
    // One slice of the week is an hour: the day's work arrives in the first eight, then nothing more.
    expect(arrived[7]).toBe(day.run.totals.started)
    expect(arrived[SLICES - 1]).toBe(day.run.totals.started)
    expect((lineOf(both, 'waiting', 'reviewer').twin ?? []).slice(8).every((value) => value === 0)).toBe(true)
    expect((lineOf(both, 'spent', 'money').twin ?? [])[SLICES - 1]).toBeCloseTo(day.run.totals.cost, 6)
  })

  it('a failed line appears when only the compared run has failures', () => {
    const rejects = runOf(line, { changes: [{ target: { node: 'reviewer' }, set: { outcomes: { approved: 0.5, rejected: 0.5 } } }] })
    expect(rejects.run.totals.failed).toBeGreaterThan(0)
    const both = charts(week.run, week.reader, week.graph, { run: rejects.run, reader: rejects.reader })
    const failed = lineOf(both, 'arrived', 'failed')
    expect(failed.last).toBe('0')
    expect((failed.twin ?? [])[SLICES - 1]).toBe(rejects.run.totals.failed)
  })
})

describe('charts and casesOf on the examples\' own scenarios', () => {
  it('every line of every chart has a clean number for every slice, with and without a compared run', () => {
    let runs = 0
    for (const id of ['ticket-to-pull-request', 'review-bottleneck', 'emails-filtered', 'alarm-at-night', 'agent-platform-2027']) {
      const sample = loadSample(id)
      if (!sample) throw new Error(`the sample ${id} is gone`)
      const graph = readFactory(sample)
      for (const scenario of [...BUILT_IN_SCENARIOS, ...factoryOf(sample).scenarios]) {
        const run = simulate(graph, scenario)
        const other = simulate(graph, scenario, { asDrawn: true, seed: 2 })
        const reader = readRun(run, graph)
        const drawn = charts(run, reader, graph, { run: other, reader: readRun(other, graph) })
        runs++
        expect(casesOf(reader), `${id}, ${scenario.name}`).toHaveLength(run.totals.started)
        for (const one of drawn) {
          for (const each of one.lines) {
            // The reader's average of a line that is empty can come out a hair under nothing: never passed on.
            const all = [...each.values, ...(each.twin ?? [])]
            expect(all, `${id}, ${scenario.name}, ${one.id}/${each.id}`).toHaveLength(2 * SLICES)
            expect(all.every((value) => Number.isFinite(value) && value >= 0), `${id}, ${scenario.name}, ${one.id}/${each.id}`).toBe(true)
          }
        }
        expect(Number.isFinite(timeAxis(run, graph).length)).toBe(true)
      }
    }
    expect(runs).toBeGreaterThan(15)
  })
})

describe('timeAxis: what stands under every chart', () => {
  it('a week: a tick for each day, and the nights when a shape that keeps office hours takes part', () => {
    const axis = timeAxis(week.run, week.graph)
    expect(axis.length).toBe(5 * DAY)
    expect(axis.ticks).toEqual([0, 1, 2, 3, 4, 5].map((day) => ({ at: day * DAY, label: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day] })))
    // People work 9 to 17: from Monday 09:00 the first night starts 8 hours in and lasts until 24 hours in.
    expect(axis.nights).toEqual([0, 1, 2, 3, 4].map((day) => [day * DAY + 8 * HOUR, (day + 1) * DAY]))
    expect(axis.marks).toEqual([])
  })

  it('no nights when no shape that takes part keeps office hours', () => {
    const allHours = lineWithReviewer()
    allHours.nodes.reviewer.factory = { ...allHours.nodes.reviewer.factory, hours: 'always' }
    const ran = runOf(allHours)
    expect(timeAxis(ran.run, ran.graph).nights).toEqual([])
  })

  it('a weekend is one night from Friday evening to Monday morning', () => {
    const two = runOf(line, { clock: { day: 3, hour: 9, lasts: 5 * DAY } })
    const axis = timeAxis(two.run, two.graph)
    expect(axis.ticks.map((tick) => tick.label)).toEqual(['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue'])
    expect(axis.nights).toEqual([
      [8 * HOUR, DAY],
      [DAY + 8 * HOUR, 4 * DAY],
      [4 * DAY + 8 * HOUR, 5 * DAY],
    ])
  })

  it('a day: a tick for each hour of the clock', () => {
    const day = runOf(line, { clock: { lasts: 8 * HOUR } })
    const axis = timeAxis(day.run, day.graph)
    expect(axis.ticks.map((tick) => tick.label)).toEqual(['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00'])
    expect(axis.ticks.map((tick) => tick.at)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map((hour) => hour * HOUR))
    // Monday 09:00 to 17:00 is all office hours.
    expect(axis.nights).toEqual([])
  })

  it('a clock that names no hour is read as the engine reads it, from 09:00: the nights and the ticks stand where the run’s own hours do', () => {
    // Only a scenario made by hand lacks the hour; the engine works such a run out from 09:00.
    const nine = runOf(line, { clock: { lasts: DAY } })
    const bare = runOf(line, { clock: { lasts: DAY, hour: undefined } })
    expect(bare.run.scenario.clock.hour).toBeUndefined()
    expect(bare.run.totals).toEqual(nine.run.totals)
    const axis = timeAxis(bare.run, bare.graph)
    // Monday 09:00 to 17:00 is open; the night lasts from 17:00 to the end of the run, Tuesday 09:00.
    expect(axis.nights).toEqual([[8 * HOUR, DAY]])
    expect(axis.nights).toEqual(timeAxis(nine.run, nine.graph).nights)
    // A tick every two hours, on the even hours of the clock: the first at 10:00, an hour in.
    expect(axis.ticks.map((tick) => tick.at)).toEqual([1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23].map((hour) => hour * HOUR))
    expect(axis.ticks.map((tick) => tick.at)).toEqual(timeAxis(nine.run, nine.graph).ticks.map((tick) => tick.at))
  })

  it('a month: a tick for each week, by the day of the run', () => {
    const month = runOf(line, { clock: { lasts: 30 * DAY } })
    expect(timeAxis(month.run, month.graph).ticks).toEqual([0, 7, 14, 21, 28].map((day) => ({ at: day * DAY, label: `Day ${day + 1}` })))
  })

  it('a tick for the marks of the run, one at most for each slice', () => {
    const changed = runOf(line, { changes: [{ target: { node: 'reviewer' }, set: { workers: 3 }, from: 2 * DAY, say: 'Two more reviewers from Wednesday' }] })
    expect(changed.run.marks).toHaveLength(1)
    expect(timeAxis(changed.run, changed.graph).marks).toEqual([{ at: 2 * DAY, say: 'Two more reviewers from Wednesday' }])

    const crashes = runOf(line, { changes: [{ target: { node: 'agent' }, set: { fails: 0.5, resumes: true } }] })
    const axis = timeAxis(crashes.run, crashes.graph)
    expect(crashes.run.marks.length).toBeGreaterThan(SLICES / 2)
    expect(axis.marks.length).toBeLessThanOrEqual(SLICES)
    expect(axis.marks.length).toBeLessThan(crashes.run.marks.length)
    // Every mark is counted once: the ones that share a slice are folded into the first.
    const folded = axis.marks.reduce((sum, mark) => sum + 1 + Number(/\(and (\d+) more\)$/.exec(mark.say)?.[1] ?? 0), 0)
    expect(folded).toBe(crashes.run.marks.length)
  })
})

describe('waitsMostSoFar: the shape work has waited at longest up to a moment', () => {
  const { reader, graph, run } = batchWeek

  it('is the bottleneck of the totals up to that moment, and null while nothing has waited', () => {
    expect(waitsMostSoFar(reader, graph, 0)).toBeNull()
    expect(waitsMostSoFar(reader, graph, run.ended)).toBe(run.totals.bottleneck)
    expect(waitsMostSoFar(reader, graph, 6 * HOUR)).toBe(reader.totals(6 * HOUR).bottleneck)
    expect(waitsMostSoFar(reader, graph, 6 * HOUR)).toBe('inbox')
    expect(waitsMostSoFar(reader, graph, run.ended)).toBe('step')
  })

  it('gives way to another shape only when that one leads by a fifth', () => {
    // On Monday the inbox leads; in the evening the step overtakes it. Find the moment it has just done so.
    let overtaken = -1
    for (let time = 6 * HOUR; time <= 2 * DAY; time += 5 * 60) {
      if (reader.totals(time).bottleneck === 'step') {
        overtaken = time
        break
      }
    }
    expect(overtaken).toBeGreaterThan(0)
    const step = reader.station('step', overtaken).waited
    const inbox = reader.station('inbox', overtaken).waited
    expect(step).toBeGreaterThan(inbox)
    expect(step).toBeLessThan(inbox * 1.2)
    // With no shape held it is the new leader at once; the shape that held the plate keeps it for now.
    expect(waitsMostSoFar(reader, graph, overtaken)).toBe('step')
    expect(waitsMostSoFar(reader, graph, overtaken, null)).toBe('step')
    expect(waitsMostSoFar(reader, graph, overtaken, 'inbox')).toBe('inbox')
    expect(waitsMostSoFar(reader, graph, overtaken, 'step')).toBe('step')
    // A day later the step leads by far more than a fifth.
    expect(waitsMostSoFar(reader, graph, overtaken + DAY, 'inbox')).toBe('step')
    // A shape that is not in the diagram any more holds nothing.
    expect(waitsMostSoFar(reader, graph, overtaken, 'gone')).toBe('step')
  })
})

describe('what each line of the charts comes to, to the figure, pinned (14.2, the second pass)', () => {
  /**
   * Every other test here takes its numbers from the run it is about. This one writes down the word at the end
   * of every line, the same number the card has, on the two fixtures alone (every run property is spelled out on
   * their shapes; a working week with run 1): it moves only when a rule of the engine does. When one changes on
   * purpose, read the difference and pin again (`npx vitest run src/ui/factory/simulate/model/series.test.ts -u`).
   */
  const ends = (all: Chart[]): Record<string, string[]> =>
    Object.fromEntries(all.map((one) => [one.title, one.lines.map((each) => `${each.name}: ${each.last}${each.twinLast === undefined ? '' : ` (was ${each.twinLast})`}`)]))

  it('the line with a reviewer, alone and beside a second reviewer; the batch with an inbox', () => {
    const second = runOf(line, {}, [{ target: { node: 'reviewer' }, set: { workers: 2 } }])
    expect({
      'the line, a week': ends(charts(week.run, week.reader, week.graph)),
      'the line, a second reviewer beside the week': ends(charts(second.run, second.reader, second.graph, { run: week.run, reader: week.reader })),
      'the batch, a week': ends(charts(batchWeek.run, batchWeek.reader, batchWeek.graph)),
    }).toMatchInlineSnapshot(`
      {
        "the batch, a week": {
          "Arrived and done": [
            "Arrived: 726",
            "Done: 329",
            "Failed: 43",
          ],
          "Lead time of what finished": [
            "Typical: 6.6 h",
            "Slow: 16 h",
          ],
          "Spent": [
            "Money: $111.60",
            "Each done: $0.34",
          ],
          "Waiting in line": [
            "Explain the exceptions: 60",
            "Inbox: 4",
          ],
        },
        "the line, a second reviewer beside the week": {
          "Arrived and done": [
            "Arrived: 389 (was 389)",
            "Done: 202 (was 113)",
          ],
          "Lead time of what finished": [
            "Typical: 22 h (was 1.5 days)",
            "Slow: 1.9 days (was 2.8 days)",
          ],
          "Spent": [
            "Money: $384.15 (was $384.15)",
            "Each done: $1.90 (was $3.40)",
          ],
          "Waiting in line": [
            "Reviewer: 186 (was 275)",
          ],
        },
        "the line, a week": {
          "Arrived and done": [
            "Arrived: 389",
            "Done: 113",
          ],
          "Lead time of what finished": [
            "Typical: 1.5 days",
            "Slow: 2.8 days",
          ],
          "Spent": [
            "Money: $384.15",
            "Each done: $3.40",
          ],
          "Waiting in line": [
            "Reviewer: 275",
          ],
        },
      }
    `)
  })
})
