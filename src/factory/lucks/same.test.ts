import { describe, expect, it } from 'vitest'
import { readRun, simulate } from '../engine'
import { batchWithInbox, lineWithReviewer } from '../engine/testcases'
import { factory, HOUR, scenario } from '../engine/testkit'
import { verdict } from '../simulate'
import { summaryFrom, summaryOf } from './one'
import type { LuckSummary, RunKey } from './types'
import { countRuns } from './work'

/**
 * The same luck, the same run (the owner's feature "lucks"): a summary worked out twice, on a copy of the graph
 * as it crosses to a worker, in slices as the worker works it out, and from the engine's own record is one
 * summary, to the last digit. Three lucks of each fixture are pinned to the last digit of the typical lead time:
 * whoever changes a rule of the engine on purpose sees it here first.
 */

const FIXTURES = [
  { name: 'a line with a reviewer', spec: lineWithReviewer(), typical: [9701.94741757037, 5429.22039469448, 5722.090215214881] },
  { name: 'a batch with a call into an inbox', spec: batchWithInbox(), typical: [439.8815247923958, 609.2384811225002, 477.92410508084095] },
]

const day = scenario({ name: 'A working day', load: 'stream', clock: { lasts: 8 * HOUR }, expects: [{ measure: 'done', is: 'over', value: 8 }] })

describe.each(FIXTURES)('one luck of $name', ({ spec, typical }) => {
  const graph = factory(spec.shapes, spec.connectors, spec.inner)

  it('is pinned for runs 1, 2 and 3 to the last digit of the typical lead time', () => {
    expect([1, 2, 3].map((seed) => summaryOf(graph, day, { seed }).totals.leadTime?.typical)).toEqual(typical)
  })

  it('is the same summary twice', () => {
    for (const seed of [1, 2, 3]) expect(summaryOf(graph, day, { seed })).toEqual(summaryOf(graph, day, { seed }))
  })

  it('is the same summary on a copy of the graph and of the scenario, as they cross to a worker', () => {
    for (const seed of [1, 7]) expect(summaryOf(structuredClone(graph), structuredClone(day), { seed })).toEqual(summaryOf(graph, day, { seed }))
  })

  it('is what the engine\'s own record carries: its id, why it stopped, its length, its totals and what each expectation got', () => {
    for (const seed of [1, 2, 3]) {
      const run = simulate(graph, day, { seed })
      const summary = summaryOf(graph, day, { seed })
      expect(summary).toEqual(summaryFrom(run, graph, readRun(run, graph)))
      expect(summary.seed).toBe(seed)
      expect(summary.id).toBe(run.id)
      expect(summary.stopped).toBe(run.stopped)
      expect(summary.ended).toBe(run.ended)
      expect(summary.detail).toBe('full')
      expect(summary.totals).toEqual(run.totals)
      expect(summary.checks).toEqual(run.checks.map(({ value, passed }) => ({ value, passed })))
    }
  })

  it('is the scenario\'s own luck when no seed is asked', () => {
    expect(summaryOf(graph, day, {}).seed).toBe(1)
    expect(summaryOf(graph, day, {})).toEqual(summaryOf(graph, day, { seed: 1 }))
  })

  it('holds ids and numbers, never a sentence and never the record: under 2 KB', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const summary = summaryOf(graph, day, { seed })
      expect(JSON.stringify(summary).length).toBeLessThan(2048)
      expect(Object.keys(summary).sort()).toEqual(['checks', 'detail', 'ended', 'id', 'seed', 'stopped', 'totals', 'verdict', 'waits'])
      // Of the verdict: which one it is, its tone, its shape, and one mark where it has a second sentence. Never its words.
      expect(Object.keys(summary.verdict).sort()).toEqual(summary.verdict.more ? ['at', 'kind', 'more', 'tone'] : ['at', 'kind', 'tone'])
      expect(JSON.stringify(summary.verdict)).not.toMatch(/ /)
    }
  })

  it('marks a verdict that has a second sentence under its first, and leaves the mark out where it has none', () => {
    const marked: number[] = []
    for (let seed = 1; seed <= 12; seed++) {
      const run = simulate(graph, day, { seed })
      const said = verdict(run, graph, readRun(run, graph))
      const summary = summaryOf(graph, day, { seed })
      expect(summary.verdict.more, `run ${seed}: "${said.say}" / ${JSON.stringify(said.more ?? null)}`).toBe(said.more === undefined ? undefined : true)
      expect('more' in summary.verdict).toBe(said.more !== undefined)
      if (summary.verdict.more) marked.push(seed)
    }
    // The line has both among its first twelve lucks ("Keeps up" is one sentence; "Falls behind at Reviewer" and
    // "Keeps up, with little to spare" have a second); the batch keeps up on all twelve.
    expect(marked).toEqual(spec === FIXTURES[0].spec ? [1, 2, 3, 4, 5, 9, 10, 12] : [])
  })

  it('says what the row "Waits most" reads: the shape, its longest line and wait, and whether any wait reached a minute', () => {
    const run = simulate(graph, day, { seed: 1 })
    const { waits } = summaryOf(graph, day, { seed: 1 })
    expect(waits.at).toBe(run.totals.bottleneck)
    const row = run.totals.bottleneck === null ? undefined : run.stations[run.totals.bottleneck]
    expect([waits.longestLine, waits.longestWait]).toEqual([row?.longestLine ?? 0, row?.longestWait ?? 0])
    expect(waits.some).toBe(Object.values(run.stations).some((station) => station.longestWait >= 60))
  })
})

describe('many runs, one at a time', () => {
  const spec = lineWithReviewer()
  const graph = factory(spec.shapes, spec.connectors, spec.inner)
  const asks = [1, 2, 3, 4].map((seed) => ({ key: seed, options: { seed } }))

  it('answers each run once, in the order asked, with the summary a whole run gives: slices change nothing', async () => {
    const got: Array<[RunKey, LuckSummary | null]> = []
    let pauses = 0
    const whole = await countRuns(graph, day, asks, { each: (key, summary) => void got.push([key, summary]), pause: () => void pauses++, slice: 50 })
    expect(whole).toBe(true)
    expect(got.map(([key]) => key)).toEqual([1, 2, 3, 4])
    for (const [key, summary] of got) expect(summary).toEqual(summaryOf(graph, day, { seed: key as number }))
    // It gave way between slices, more often than once a run.
    expect(pauses).toBeGreaterThan(asks.length)
  })

  it('ends between two slices when it is dropped, and answers nothing more', async () => {
    const got: RunKey[] = []
    let pauses = 0
    const whole = await countRuns(graph, day, asks, { each: (key) => void got.push(key), pause: () => void pauses++, dropped: () => pauses >= 3, slice: 50 })
    expect(whole).toBe(false)
    expect(got).toEqual([])
  })

  it('answers null for a run the engine cannot work out, and goes on', async () => {
    const got: Array<[RunKey, boolean]> = []
    const broken = { ...day, clock: null } as unknown as typeof day
    await countRuns(graph, broken, [{ key: 'a', options: { seed: 1 } }], { each: (key, summary) => void got.push([key, summary === null]) })
    await countRuns(graph, day, [{ key: 'b', options: { seed: 1 } }], { each: (key, summary) => void got.push([key, summary === null]) })
    expect(got[got.length - 1]).toEqual(['b', false])
    expect(got).toHaveLength(2)
  })

  it('works a what-if out as the stage asks it: by its id, with other luck', async () => {
    const withWhatIf = { ...day, whatIfs: [{ id: 'w1', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }] } as typeof day
    const got = new Map<RunKey, LuckSummary | null>()
    await countRuns(graph, withWhatIf, [{ key: 'with', options: { seed: 2, whatIf: 'w1' } }, { key: 'without', options: { seed: 2 } }], { each: (key, summary) => void got.set(key, summary) })
    expect(got.get('with')).toEqual(summaryOf(graph, withWhatIf, { seed: 2, whatIf: 'w1' }))
    expect(got.get('with')?.totals.done).toBeGreaterThan(got.get('without')?.totals.done ?? Infinity)
  })
})
