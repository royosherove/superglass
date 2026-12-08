import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument, Scenario } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { lineWithReviewer } from '../engine/testcases'
import { factoryDoc, HOUR } from '../engine/testkit'
import { REDO_DELAY, runInternals, useRun } from '../runStore'
import { askRuns, countHere, counts, resetLucks, useLucks, wantLucks } from './live'
import { summaryOf } from './one'
import { sayLucks } from './say'
import { luckOf, tallyDigest, tallyOf } from './tally'
import { LUCKS } from './types'

/**
 * The page's half of "lucks" in Node, on the page's own thread (`countHere(true)`: Node has no `Worker`, and
 * with the thread off nothing is ever asked there) and on the real engine and the real runtime: when a count is
 * asked, what proves it, what begins it again and what does not, what stands meanwhile, and that the runtime is
 * never touched.
 */

const DAY_ID = 's_day'

/** A line with a reviewer, and a working day of it as the document's own scenario, with a what-if and an expectation. */
function line(more: Partial<Scenario> = {}): ArchDocument {
  const spec = lineWithReviewer()
  const doc = factoryDoc(spec.shapes, spec.connectors)
  const day: Scenario = {
    id: DAY_ID,
    name: 'A working day',
    about: '',
    load: 'stream',
    starts: [],
    steps: [],
    changes: [],
    expects: [{ measure: 'done', is: 'over', value: 8 }],
    clock: { day: 0, hour: 9, lasts: 8 * HOUR, seed: 1 },
    whatIfs: [{ id: 'w_two', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] }],
    ...more,
  }
  const one: Scenario = { id: 's_one', name: 'One ticket', about: '', load: 'one', starts: [], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } }
  doc.factory = { scenarios: [day, one], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

const run = () => useRun.getState()
const lucks = () => useLucks.getState()

/** Lets what is asked be worked out: the page's own thread gives way on timers. */
async function settle(ms = 20_000): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
}

/** The moment after a change, when the run is worked out again, and the count after it. */
async function moment(): Promise<void> {
  await vi.advanceTimersByTimeAsync(REDO_DELAY)
  await settle()
}

let stop: () => void = () => {}

beforeEach(() => {
  vi.useFakeTimers()
  resetLucks()
  countHere(true)
  Object.assign(counts, { asks: 0, runs: 0, dropped: 0, workers: 0 })
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: null, toasts: [] })
  useDoc.getState().setDocument(line())
  useRun.getState().wantPart('keep')
  useRun.getState().setPart('load')
  useRun.getState().ensure()
})

afterEach(() => {
  stop()
  stop = () => {}
  resetLucks()
  countHere(false)
  vi.useRealTimers()
})

describe('a count of forty runs, beside the stage', () => {
  it('is asked when a component that shows it mounts, and is what the pure half counts for the stage\'s own ask', async () => {
    expect(run().status).toBe('ready')
    expect(run().run?.part).toBe('load')
    expect(lucks().state).toBe('none')
    stop = wantLucks()
    expect(lucks().state).toBe('filling')
    expect(lucks().done).toBe(0)
    expect(lucks().tally).toBeNull()
    await settle()
    expect(lucks().state).toBe('in')
    expect([lucks().done, lucks().of, lucks().stage, lucks().why]).toEqual([40, 40, 1, null])
    expect(counts).toEqual({ asks: 1, runs: 40, dropped: 0, workers: 0 })
    const graph = runInternals.graph()
    const scenario = run().run!.scenario
    const pure = tallyOf(Array.from({ length: LUCKS }, (_, index) => summaryOf(graph, scenario, { seed: 1 + index })), scenario)
    expect(tallyDigest(lucks().tally!)).toBe(tallyDigest(pure))
    expect(sayLucks(lucks().tally!, (id) => id, 1)).toBe(sayLucks(pure, (id) => id, 1))
    expect(lucks().ms).not.toBeNull()
  })

  it('is proven by what the run came to: the summary of the stage\'s luck has the record\'s own totals, length and answers', async () => {
    stop = wantLucks()
    await settle()
    const record = run().run!
    const own = luckOf(lucks().tally!, record.seed)!
    expect(own.totals).toEqual(record.totals)
    expect([own.ended, own.stopped]).toEqual([record.ended, record.stopped])
    expect(own.checks).toEqual(record.checks.map(({ value, passed }) => ({ value, passed })))
  })

  it('never touches the runtime: the record, its status and its revision stand, and nothing is being worked out there', async () => {
    const before = { run: run().run, status: run().status, revision: runInternals.revision() }
    stop = wantLucks()
    expect(runInternals.hasSlices()).toBe(false)
    await settle()
    expect(run().run).toBe(before.run)
    expect(run().status).toBe(before.status)
    expect(runInternals.revision()).toBe(before.revision)
    expect(runInternals.hasSlices()).toBe(false)
  })

  it('"Other luck" asks nothing: the counts stay, the luck on the stage moves, and the proof is held on the new record by its seed', async () => {
    stop = wantLucks()
    await settle()
    const tally = lucks().tally
    run().rerun({ reseed: true })
    await settle()
    expect(run().run?.seed).toBe(2)
    expect(lucks().state).toBe('in')
    expect(lucks().tally).toBe(tally)
    expect(lucks().stage).toBe(2)
    expect(counts.asks).toBe(1)
    expect(counts.runs).toBe(40)
  })

  it('a luck on the stage that is not one of the forty is worked out once more, for the proof alone, and is in no count', async () => {
    stop = wantLucks()
    await settle()
    const tally = lucks().tally
    // "Other luck" forty times: run 41 is on the stage.
    for (let press = 0; press < 40; press++) {
      run().rerun({ reseed: true })
      await settle(2000)
    }
    await settle()
    expect(run().run?.seed).toBe(41)
    expect(run().status).toBe('ready')
    expect(lucks().state).toBe('in')
    expect(lucks().why).toBeNull()
    expect(lucks().tally).toBe(tally)
    expect([lucks().done, lucks().of, lucks().stage]).toEqual([40, 40, 41])
    // The forty, and one run more: runs 2 to 40 were found among the forty by their seed and cost nothing.
    expect(counts.asks).toBe(2)
    expect(counts.runs).toBe(41)
    expect(sayLucks(lucks().tally!, (id) => id, lucks().stage)).toMatch(/; run 41 is not one of them\.$/)
    // The proof is of that record: it is not asked again while the record stays.
    useDoc.getState().updateScenario(DAY_ID, (draft) => {
      draft.name = 'A day in March'
    })
    await moment()
    expect(run().run?.seed).toBe(41)
    expect(counts.runs).toBe(41)
  })

  it('a rename by itself asks nothing: the runtime kept the record, so the count stands', async () => {
    stop = wantLucks()
    await settle()
    const tally = lucks().tally
    const record = run().run
    useDoc.getState().updateScenario(DAY_ID, (draft) => {
      draft.name = 'A day in March'
    })
    await moment()
    expect(run().run?.id).toBe(record?.id)
    expect(lucks().state).toBe('in')
    expect(lucks().tally).toBe(tally)
    expect(counts.asks).toBe(1)
    // …and the proof holds after the rename: the summary of the stage's luck is still the record's own.
    expect(luckOf(lucks().tally!, run().run!.seed)?.totals).toEqual(run().run!.totals)
  })

  it('an edit makes the tally the last one and the state filling; the new count replaces it, and an undo brings the first back with no run', async () => {
    stop = wantLucks()
    await settle()
    const first = lucks().tally
    useDoc.getState().updateNode('reviewer', { factory: { takes: 600 } })
    await vi.advanceTimersByTimeAsync(0)
    expect(lucks().state).toBe('filling')
    expect(lucks().tally).toBeNull()
    expect(lucks().last).toBe(first)
    expect(lucks().done).toBe(0)
    await moment()
    expect(lucks().state).toBe('in')
    expect(lucks().last).toBeNull()
    expect(tallyDigest(lucks().tally!)).not.toBe(tallyDigest(first!))
    expect(counts.asks).toBe(2)
    expect(counts.runs).toBe(80)
    useDoc.getState().undo()
    await moment()
    expect(lucks().state).toBe('in')
    expect(tallyDigest(lucks().tally!)).toBe(tallyDigest(first!))
    expect(counts.runs).toBe(80)
  })

  it('a newer ask throws the older answers away: an edit while a count fills drops it, and only the new count lands', async () => {
    stop = wantLucks()
    // Not settled: the first forty are on their way.
    useDoc.getState().updateNode('reviewer', { factory: { takes: 600 } })
    await moment()
    expect(counts.dropped).toBe(1)
    expect(lucks().state).toBe('in')
    const graph = runInternals.graph()
    const scenario = run().run!.scenario
    const pure = tallyOf(Array.from({ length: LUCKS }, (_, index) => summaryOf(graph, scenario, { seed: 1 + index })), scenario)
    expect(tallyDigest(lucks().tally!)).toBe(tallyDigest(pure))
  })

  it('with a what-if on the stage counts the forty with it, then the forty with none, and keeps both', async () => {
    stop = wantLucks()
    await settle()
    const none = lucks().tally!
    run().setWhatIf('w_two')
    await moment()
    expect(run().run?.whatIf?.id).toBe('w_two')
    expect(lucks().state).toBe('in')
    expect(tallyDigest(lucks().tally!)).not.toBe(tallyDigest(none))
    // The forty with no what-if were kept by their key: they cost no run.
    expect(tallyDigest(lucks().without!)).toBe(tallyDigest(none))
    expect(counts.runs).toBe(80)
    run().setWhatIf(null)
    await moment()
    expect(tallyDigest(lucks().tally!)).toBe(tallyDigest(none))
    expect(lucks().without).toBeNull()
    expect(counts.runs).toBe(80)
  })
})

describe('where nothing is asked', () => {
  it('nothing is asked while no component is mounted', async () => {
    await settle()
    expect(lucks().state).toBe('none')
    expect(counts.asks).toBe(0)
  })

  it('nothing is asked in a realm with no Worker unless a test has turned the page\'s own thread on', async () => {
    countHere(false)
    stop = wantLucks()
    await settle()
    expect(lucks().state).toBe('none')
    expect(lucks().why).toBeNull()
    expect(counts).toEqual({ asks: 0, runs: 0, dropped: 0, workers: 0 })
  })

  it('a mount where nothing can be worked out is nothing at all: no timer is set, when it comes or when it goes', async () => {
    countHere(false)
    const timers = vi.getTimerCount()
    const gone = wantLucks()
    expect(vi.getTimerCount()).toBe(timers)
    gone()
    expect(vi.getTimerCount()).toBe(timers)
    expect(lucks().state).toBe('none')
  })

  it('nothing is asked in Basic', async () => {
    useUI.setState({ appMode: 'basic' })
    stop = wantLucks()
    await settle()
    expect(lucks().state).toBe('none')
    expect(counts.asks).toBe(0)
  })

  it('nothing is asked where chance plays no part: one piece of work, and the lead\'s part of a load', async () => {
    stop = wantLucks()
    await settle()
    expect(lucks().state).toBe('in')
    run().setPart('lead')
    await moment()
    expect(lucks().state).toBe('none')
    expect(lucks().why).toBeNull()
    expect(lucks().last).toBeNull()
    run().setPart('load')
    await moment()
    expect(lucks().state).toBe('in')
    const asks = counts.asks
    useUI.getState().setScenario('s_one')
    await moment()
    expect(run().run?.scenario.id).toBe('s_one')
    expect(lucks().state).toBe('none')
    expect(lucks().why).toBeNull()
    expect(counts.asks).toBe(asks)
  })

  it('nothing is asked for a recorded run: a record of the load that was not simulated says nothing, when it comes onto the stage and at a mount', async () => {
    stop = wantLucks()
    await settle()
    expect(lucks().state).toBe('in')
    const asks = counts.asks
    const simulated = run().run!
    // A run brought in from a file (the owner's feature "traces"): the same record, but for where it came from.
    useRun.setState({ run: { ...simulated, source: 'recorded' } })
    await settle()
    expect(run().run?.part).toBe('load')
    expect(lucks().state).toBe('none')
    expect([lucks().why, lucks().tally, lucks().last]).toEqual([null, null, null])
    expect(counts.asks).toBe(asks)
    // A component that mounts while it is there asks nothing either.
    stop()
    stop = wantLucks()
    await settle()
    expect(lucks().state).toBe('none')
    expect(counts.asks).toBe(asks)
    // The scenario's own run is back: its count is there with no run more (it was kept by its key).
    useRun.setState({ run: simulated })
    await settle()
    expect(lucks().state).toBe('in')
    expect(counts.runs).toBe(40)
  })

  it('says why where a fault was dropped in by hand, and asks nothing', async () => {
    stop = wantLucks()
    await settle()
    const asks = counts.asks
    run().changeNow({ target: { node: 'reviewer' }, set: { workers: 0 } })
    await moment()
    expect(lucks().state).toBe('none')
    expect(lucks().why).toBe('fault')
    expect(counts.asks).toBe(asks)
  })

  it('says why for the diagram inside, run by itself: known before anything is asked, and not asked', async () => {
    await settle()
    // The runtime's own word for it: the run on the stage is of the open inner diagram alone.
    useRun.setState({ alone: true })
    stop = wantLucks()
    await settle()
    expect(lucks().state).toBe('none')
    expect(lucks().why).toBe('alone')
    expect(lucks().tally).toBeNull()
    expect(counts).toEqual({ asks: 0, runs: 0, dropped: 0, workers: 0 })
    // The whole document's run again: the forty are asked.
    useRun.setState({ alone: false })
    await settle()
    expect([lucks().state, lucks().why]).toEqual(['in', null])
    expect(counts.runs).toBe(40)
  })

  it('says why where the proof fails: the ask is dropped after that one run, nothing is counted, and it is not asked again while that record stands', async () => {
    await settle()
    const record = run().run!
    // The record on the stage carries totals no run of this drawing comes to: it cannot be worked out again as it stands.
    useRun.setState({ run: { ...record, totals: { ...record.totals, done: record.totals.done + 1 } } })
    stop = wantLucks()
    await settle()
    expect(lucks().state).toBe('none')
    expect(lucks().why).toBe('unproven')
    expect(lucks().tally).toBeNull()
    expect(lucks().last).toBeNull()
    // One run, the stage's own luck, and no more of the forty.
    expect(counts.asks).toBe(1)
    expect(counts.runs).toBe(1)
    await settle(60_000)
    expect(counts.asks).toBe(1)
    expect(counts.runs).toBe(1)
    // Another record comes onto the stage (other luck: the runtime's own run): its proof holds, and the forty are counted.
    run().rerun({ reseed: true })
    await moment()
    const next = run().run!
    expect(next.id).not.toBe(record.id)
    expect([lucks().state, lucks().why]).toEqual(['in', null])
    expect(luckOf(lucks().tally!, next.seed)?.totals).toEqual(next.totals)
    expect(counts.asks).toBe(2)
  })

  it('nothing is asked while every mounted component says it shows no count, and the count is asked the moment one does', async () => {
    let shows = false
    stop = wantLucks(() => shows)
    await settle()
    expect(lucks().state).toBe('none')
    expect(counts.asks).toBe(0)
    // Another component that shows one: the count is asked, for both.
    const other = wantLucks()
    await settle()
    expect(lucks().state).toBe('in')
    expect(counts).toEqual({ asks: 1, runs: 40, dropped: 0, workers: 0 })
    other()
    // Alone again and showing nothing: a what-if's run lands and nothing is asked for it.
    run().setWhatIf('w_two')
    await moment()
    expect(run().run?.whatIf?.id).toBe('w_two')
    expect(counts.asks).toBe(1)
    shows = true
    run().rerun({ reseed: true })
    await settle()
    expect(lucks().state).toBe('in')
    expect(counts.asks).toBe(2)
  })

  it('stops when the last component has gone, and is there at once when one comes back', async () => {
    stop = wantLucks()
    await settle()
    const tally = lucks().tally
    stop()
    stop = () => {}
    await settle(40_000)
    expect(counts.runs).toBe(40)
    stop = wantLucks()
    expect(lucks().state).toBe('in')
    expect(lucks().tally).toBe(tally)
    expect(counts.asks).toBe(1)
  })
})

describe('the count in the store is the count of the run on the stage, or there is none', () => {
  /** The line with a second scenario that has a load of its own, on the stage as every test here begins. */
  async function twoLoads(): Promise<void> {
    const doc = line()
    doc.factory!.scenarios.push({ ...doc.factory!.scenarios[0], id: 's_long', name: 'A long day', clock: { day: 0, hour: 9, lasts: 12 * HOUR, seed: 1 }, whatIfs: [] })
    useDoc.getState().setDocument(doc)
    useRun.getState().wantPart('keep')
    useRun.getState().setPart('load')
    useRun.getState().ensure()
    await moment()
    expect([run().status, run().run?.scenario.id, run().run?.part]).toEqual(['ready', DAY_ID, 'load'])
  }

  it('goes from the store once the last component has gone, whatever comes onto the stage after it, and is back at once with no run', async () => {
    await twoLoads()
    stop = wantLucks()
    await settle()
    const tally = lucks().tally
    expect(lucks().state).toBe('in')
    stop()
    stop = () => {}
    // A mount that goes and comes back at once is not that: for that moment the count stands.
    expect(lucks().state).toBe('in')
    await vi.advanceTimersByTimeAsync(250)
    expect([lucks().state, lucks().tally, lucks().last, lucks().without, lucks().stage, lucks().why]).toEqual(['none', null, null, null, null, null])
    // A what-if, and then another scenario, with nothing that shows a count: no count of an earlier run stands, and none is asked.
    run().setWhatIf('w_two')
    await moment()
    expect(run().run?.whatIf?.id).toBe('w_two')
    expect(lucks().state).toBe('none')
    useUI.getState().setScenario('s_long')
    await moment()
    expect([run().status, run().run?.scenario.id, run().run?.part]).toEqual(['ready', 's_long', 'load'])
    expect(lucks().state).toBe('none')
    expect(counts).toEqual({ asks: 1, runs: 40, dropped: 0, workers: 0 })
    // Back on the first run, with a component that shows its count: kept by its key, there at once.
    useUI.getState().setScenario(DAY_ID)
    await moment()
    run().setWhatIf(null)
    await moment()
    expect([run().status, run().run?.scenario.id, run().run?.whatIf]).toEqual(['ready', DAY_ID, undefined])
    stop = wantLucks()
    expect(lucks().state).toBe('in')
    expect(lucks().tally).toBe(tally)
    expect(counts.runs).toBe(40)
  })

  it.each([
    ['a what-if', () => run().setWhatIf('w_two')],
    ['another scenario', () => useUI.getState().setScenario('s_long')],
    ['an edit', () => useDoc.getState().updateNode('reviewer', { factory: { takes: 600 } })],
  ] as const)('goes at once where the stage changes in the moment after the last component went: %s', async (_what, change) => {
    await twoLoads()
    stop = wantLucks()
    await settle()
    expect(lucks().state).toBe('in')
    stop()
    stop = () => {}
    expect(lucks().state).toBe('in')
    change()
    expect([lucks().state, lucks().tally, lucks().last]).toEqual(['none', null, null])
    await moment()
    expect(lucks().state).toBe('none')
    expect(counts.asks).toBe(1)
  })

  it('goes where a component is mounted and shows no count while another run comes onto the stage, and the count of that run is asked the moment one shows it', async () => {
    let shows = true
    stop = wantLucks(() => shows)
    await settle()
    const none = lucks().tally!
    shows = false
    // Nothing has changed: what stands is still the count of the run on the stage.
    run().seek(60)
    expect(lucks().tally).toBe(none)
    run().setWhatIf('w_two')
    await moment()
    expect(run().run?.whatIf?.id).toBe('w_two')
    expect([lucks().state, lucks().tally, lucks().last]).toEqual(['none', null, null])
    expect(counts.asks).toBe(1)
    shows = true
    run().seek(120)
    await settle()
    expect(lucks().state).toBe('in')
    expect(tallyDigest(lucks().tally!)).not.toBe(tallyDigest(none))
    // The forty with no what-if were kept by their key.
    expect(tallyDigest(lucks().without!)).toBe(tallyDigest(none))
    expect(counts.runs).toBe(80)
  })
})

describe('any list of runs, for whoever needs a gain before a button is pressed', () => {
  it('answers a summary for each key and drops nothing of a count', async () => {
    stop = wantLucks()
    const graph = runInternals.graph()
    const scenario = run().run!.scenario
    const asked = askRuns(graph, scenario, [{ key: 'with', options: { seed: 3, whatIf: 'w_two' } }, { key: 'none', options: { seed: 3 } }])
    await settle()
    const answers = await asked.done
    expect(answers?.get('with')).toEqual(summaryOf(graph, scenario, { seed: 3, whatIf: 'w_two' }))
    expect(answers?.get('none')).toEqual(summaryOf(graph, scenario, { seed: 3 }))
    expect(lucks().state).toBe('in')
    expect(counts.dropped).toBe(0)
  })
})
