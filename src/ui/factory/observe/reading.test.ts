import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REDO_DELAY, useRun } from '../../../factory'
import { recordEnd } from '../../../factory/engine/measures'
import { factoryDoc } from '../../../factory/engine/testkit'
import type { CaseSummary } from '../../../factory/engine/types'
import { findingsOf as sharedFindingsOf } from '../../../factory/findings'
import type { RunFinding } from '../../../factory/findings'
import { findingsOf } from '../../../factory/observe/findings'
import { hold, LATER, TODAY, twoPhases } from '../../../factory/runStore.phasesTestkit'
import { LOOK_ORDER, LOOKS } from '../../../factory/observe/looks'
import { problemsOf } from '../../../factory/observe/problems'
import { listRows, placeOf, traceOf, workRowId } from '../../../factory/observe/trace'
import { workOf } from '../../../factory/observe/work'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { FactoryLens } from '../../../store/uiStore'
import {
  asOurs,
  caseInHand,
  findings,
  followInRun,
  listedWork,
  listing,
  lookContext,
  openKeyOf,
  orderCases,
  pickedRow,
  problems,
  reading,
  rowIsOpen,
  startReading,
  traceInHand,
  traceOfCase,
} from './reading'
import { observeStart } from './start'
import { useObserve } from './store'
import type { ObserveState } from './store'
import { plant } from './testkit'

/*
 * What the view reads of the run (reading.ts), on the real engine, the real stores and the real functions of
 * src/factory/observe. Those functions are wrapped only to count how often they are called.
 */

vi.mock('../../../factory/observe/work', async (original) => {
  const actual = await original<typeof import('../../../factory/observe/work')>()
  return { ...actual, workOf: vi.fn(actual.workOf) }
})
/* The shared findings (src/factory/findings) answer as they are; a test may have them say something of its own. */
vi.mock('../../../factory/findings', async (original) => {
  const actual = await original<typeof import('../../../factory/findings')>()
  return { ...actual, findingsOf: vi.fn(actual.findingsOf) }
})
vi.mock('../../../factory/observe/trace', async (original) => {
  const actual = await original<typeof import('../../../factory/observe/trace')>()
  return { ...actual, traceOf: vi.fn(actual.traceOf), listRows: vi.fn(actual.listRows) }
})
vi.mock('../../../factory/observe/findings', async (original) => {
  const actual = await original<typeof import('../../../factory/observe/findings')>()
  return { ...actual, findingsOf: vi.fn(actual.findingsOf) }
})
vi.mock('../../../factory/observe/problems', async (original) => {
  const actual = await original<typeof import('../../../factory/observe/problems')>()
  return { ...actual, problemsOf: vi.fn(actual.problemsOf) }
})

vi.setConfig({ testTimeout: 60_000 })

/** The same factory, where the memory is written to in production only: work that failed never reached it. */
function plantThatRemembersWhatShipped(): ArchDocument {
  const doc = plant()
  const { e4 } = doc.edges
  doc.edges.e4 = { ...e4, source: { ...e4.source, nodeId: 'prod' } }
  return doc
}

/** The same factory with no memory at all. */
function plantWithoutMemory(): ArchDocument {
  const doc = plant()
  delete doc.edges.e4
  delete doc.nodes.memory
  return doc
}

const observe = () => useObserve.getState()
const run = () => useRun.getState()

/** Puts the small factory on the stage with Observe open, and works a run out: an hour of tickets, or one piece of work. */
function stage(scenario: 'hour' | 'one', doc: ArchDocument = plant()): void {
  useDoc.getState().setDocument(doc)
  if (scenario === 'hour') useDoc.getState().addScenario({ name: 'An hour', load: 'stream', clock: { day: 0, hour: 9, lasts: 3600, seed: 1 } })
  // The one built-in scenario is a working day's stream: a run of one piece of work is a scenario of the document's own.
  else useDoc.getState().addScenario({ name: 'One piece of work' })
  run().rerun()
}

function calls() {
  return {
    workOf: vi.mocked(workOf).mock.calls.length,
    shared: vi.mocked(sharedFindingsOf).mock.calls.length,
    traceOf: vi.mocked(traceOf).mock.calls.length,
    listRows: vi.mocked(listRows).mock.calls.length,
    findingsOf: vi.mocked(findingsOf).mock.calls.length,
    problemsOf: vi.mocked(problemsOf).mock.calls.length,
  }
}

let stop: (() => void) | null = null

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({
    appMode: 'factory',
    factoryView: 'observe',
    scenarioId: null,
    toasts: [],
    selection: { nodeIds: [], edgeIds: [] },
    shownNodeIds: null,
    lens: { build: 'setup', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' },
  })
  useDoc.getState().setDocument(factoryDoc([], []))
  // Everything a scenario sends, as the store starts: a scenario of one piece of work leaves the lead on the stage (5.3).
  useRun.setState({ part: 'load' })
  useObserve.setState(observeStart(), true)
})

afterEach(() => {
  stop?.()
  stop = null
  vi.useRealTimers()
})

describe('reading(): the run on the stage, read once', () => {
  it('is null while there is no run, and so is everything that hangs off it', () => {
    useUI.setState({ factoryView: 'build' })
    useDoc.getState().setDocument(plant())
    expect(run().run).toBeNull()
    expect(reading()).toBeNull()
    expect(listing()).toBeNull()
    expect(caseInHand()).toBeNull()
    expect(traceInHand()).toBeNull()
    expect(traceOfCase(0)).toBeNull()
    expect(pickedRow()).toBeNull()
    expect(lookContext()).toBeNull()
    expect(findings()).toEqual([])
    expect(problems()).toEqual([])
    expect(listedWork()).toEqual([])
  })

  it('holds the run, its graph, its reader and every piece of work, and is the same object when asked again', () => {
    stage('hour')
    const before = calls()
    const first = reading()
    expect(first).not.toBeNull()
    expect(first?.run).toBe(run().run)
    expect(first?.doc).toBe(useDoc.getState().doc)
    expect(first?.graph.stations.get('coder')?.label).toBe('Coding agent')
    expect(first?.work.length).toBe(run().run?.totals.started)
    expect(first?.work.length).toBeGreaterThan(3)
    expect(first?.work.map((work) => work.number)).toEqual(first?.work.map((_, index) => index + 1))
    expect(first?.say.workName(first.work[0].case)).toBe(first?.work[0].name)
    expect(reading()).toBe(first)
    expect(reading()).toBe(first)
    expect(calls().workOf - before.workOf).toBe(1)
  })

  it('reads nothing again while a shape is dragged', () => {
    stage('hour')
    stop = startReading()
    run().follow(reading()!.work[1].case)
    const read = reading()
    const list = listing()
    const trace = traceInHand()
    const found = findings()
    const wrong = problems()
    const context = lookContext()
    const revision = observe().revision
    const before = calls()
    for (let frame = 0; frame < 60; frame++) {
      useDoc.getState().updateNode('coder', { position: { x: 400 + frame, z: frame } })
      expect(reading()).toBe(read)
      expect(listing()).toBe(list)
      expect(traceInHand()).toBe(trace)
      expect(findings()).toBe(found)
      expect(problems()).toBe(wrong)
      expect(lookContext()).toBe(context)
    }
    expect(calls()).toEqual(before)
    expect(observe().revision).toBe(revision)
    expect(run().status).toBe('ready')
  })

  it('reads nothing again when a layer is renamed or hidden, or when another diagram of the document comes onto the stage', () => {
    stage('hour')
    stop = startReading()
    run().follow(reading()!.work[1].case)
    const read = reading()
    const list = listing()
    const trace = traceInHand()
    const found = findings()
    const wrong = problems()
    const revision = observe().revision
    const before = calls()
    const same = (): void => {
      expect(reading()).toBe(read)
      expect(listing()).toBe(list)
      expect(traceInHand()).toBe(trace)
      expect(findings()).toBe(found)
      expect(problems()).toBe(wrong)
    }
    const layer = useDoc.getState().doc.layers[0]
    useDoc.getState().updateLayer(layer.id, { name: 'Another name' })
    same()
    useDoc.getState().updateLayer(layer.id, { visible: false })
    same()
    useDoc.getState().updateLayer(layer.id, { visible: true })
    // The planner's diagram comes onto the stage. Work reaches it from outside, so the run stays the document's (the core's 4.3).
    expect(useDoc.getState().enterDiagram('planner')).toBe(true)
    expect(useDoc.getState().doc.openDiagramId).toBe('plan')
    expect(run().alone).toBe(false)
    expect(run().run).toBe(read!.run)
    same()
    useDoc.getState().exitDiagram()
    same()
    expect(calls()).toEqual(before)
    expect(observe().revision).toBe(revision)
    expect(run().status).toBe('ready')
  })

  it('reads again when a shape is renamed, and says so with a revision', () => {
    stage('hour')
    stop = startReading()
    run().follow(reading()!.work[0].case)
    const read = reading()
    const revision = observe().revision
    const before = calls()
    useDoc.getState().updateNode('ci', { label: 'Build and test' })
    const again = reading()
    expect(again).not.toBe(read)
    expect(again?.run).toBe(read?.run)
    expect(calls().workOf - before.workOf).toBe(1)
    expect(observe().revision).toBeGreaterThan(revision)
    expect([...traceInHand()!.rows.values()].some((row) => row.title === 'Build and test')).toBe(true)
  })

  it('remembers a trace for each piece of work and each way of folding', () => {
    stage('hour')
    const [first, second] = reading()!.work
    const before = calls()
    const folded = traceOfCase(first.case)
    expect(traceOfCase(first.case)).toBe(folded)
    expect(traceOfCase(second.case)).not.toBe(folded)
    expect(traceOfCase(second.case)).toBe(traceOfCase(second.case))
    expect(calls().traceOf - before.traceOf).toBe(2)
    useObserve.setState({ fold: false })
    const whole = traceOfCase(first.case)
    expect(whole).not.toBe(folded)
    expect(whole!.rows.size).toBeGreaterThan(folded!.rows.size)
    useObserve.setState({ fold: true })
    expect(traceOfCase(first.case)).toBe(folded)
    expect(calls().traceOf - before.traceOf).toBe(3)
    expect(traceOfCase(987654)).toBeNull()
  })
})

describe('a run of the open diagram alone', () => {
  it('is read on that diagram’s own graph when no work reaches it from outside', () => {
    // Nothing leads to the planner, so no work of the main diagram's run ever goes inside it.
    const doc = plant()
    delete doc.edges.e1
    doc.edges.e2 = { ...doc.edges.e2, source: { ...doc.edges.e2.source, nodeId: 'src' } }
    useDoc.getState().setDocument(doc)
    useDoc.getState().addScenario({ name: 'One piece of work' })
    run().rerun()
    expect(reading()!.graph.stations.has('planner/think')).toBe(true)
    expect([...traceOfCase(reading()!.work[0].case)!.rows.values()].some((row) => row.station === 'planner')).toBe(false)
    // The planner's diagram comes onto the stage: the runtime works it out alone, and names its shapes from there.
    useDoc.getState().enterDiagram('planner')
    expect(run().alone).toBe(true)
    const read = reading()!
    expect(read.run).toBe(run().run)
    expect([...read.graph.stations.keys()].sort()).toEqual(['think', 'write'])
    expect(read.work.length).toBe(1)
    const rows = listing()!.rows
    expect(rows.map((row) => row.station)).toEqual([null, 'think', 'write'])
    expect(rows.map((row) => row.title).slice(1)).toEqual(['Think', 'Write'])
    expect(reading()).toBe(read)
    // Back outside, the whole document's run is on the stage again, on the whole document's graph.
    useDoc.getState().exitDiagram()
    expect(run().alone).toBe(false)
    expect(reading()!.graph.stations.has('planner/think')).toBe(true)
    expect(reading()!.run).toBe(run().run)
  })
})

describe('what is in hand', () => {
  it('is nothing with several pieces of work and none followed, and the one that is followed', () => {
    stage('hour')
    expect(caseInHand()).toBeNull()
    expect(traceInHand()).toBeNull()
    const work = reading()!.work[2]
    run().follow(work.case)
    expect(caseInHand()).toBe(work.case)
    expect(traceInHand()?.root).toBe(workRowId(work.case))
    run().follow(null)
    expect(caseInHand()).toBeNull()
  })

  it('is the only piece of work when the run has one, followed or not', () => {
    stage('one')
    expect(reading()?.cases.length).toBe(1)
    expect(run().followCase).toBeNull()
    expect(caseInHand()).toBe(reading()!.cases[0].case)
    expect(traceInHand()?.root).toBe(workRowId(reading()!.cases[0].case))
    expect(listing()?.scope).toBe('one')
  })

  it('finds the picked row in the trace of its piece of work, or the fold that stands for it', () => {
    stage('hour')
    const work = reading()!.work[0]
    const trace = traceOfCase(work.case)!
    const fold = [...trace.rows.values()].find((row) => row.type === 'fold')
    expect(fold?.count).toBe(4)
    useObserve.setState({ fold: false })
    const call = [...traceOfCase(work.case)!.rows.values()].find((row) => row.station === 'model')!
    useObserve.setState({ fold: true, picked: { case: work.case, row: call.id } })
    expect(pickedRow()?.id).toBe(fold?.id)
    useObserve.setState({ picked: { case: work.case, row: workRowId(work.case) } })
    expect(pickedRow()?.type).toBe('work')
    useObserve.setState({ picked: { case: work.case, row: 'v999:nowhere:1' } })
    expect(pickedRow()).toBeNull()
  })

  it('asks a look with the piece of work in hand and the playhead as published', () => {
    stage('hour')
    const work = reading()!.work[1]
    expect(lookContext()?.trace).toBeNull()
    run().follow(work.case)
    run().seek(700)
    const context = lookContext()
    expect(context?.trace).toBe(traceInHand())
    expect(context?.until).toBe(700)
    expect(context?.work).toBe(reading()?.work)
    expect(lookContext()).toBe(context)
    run().seek(900)
    expect(lookContext()?.until).toBe(900)
  })

  it('says what is worth a look of the whole run, and of the piece of work whose trace is open', () => {
    stage('hour')
    const all = findings()
    expect(all.length).toBeGreaterThan(0)
    expect(all.some((finding) => finding.code === 'endedBadly')).toBe(true)
    expect(findings()).toBe(all)
    // The shared module is asked first, about the whole run; then the view's own rules.
    const read = reading()!
    expect(vi.mocked(sharedFindingsOf).mock.lastCall).toEqual([read.run, read.graph, read.reader])
    const work = read.cases[0]
    run().follow(work.case)
    // Followed in the list: the list is still what is shown, and so the findings are the run's.
    expect(findings()).toBe(all)
    useObserve.setState({ scope: 'one' })
    const one = findings()
    expect(one).not.toBe(all)
    expect(vi.mocked(sharedFindingsOf).mock.lastCall).toEqual([read.run, read.graph, read.reader, { caseId: work.case }])
    expect(vi.mocked(findingsOf).mock.lastCall?.[3]).toMatchObject({ caseId: work.case, trace: traceInHand() })
  })

  it('lists the shared findings first, then the view’s own, each with its rule as the code and its Show', () => {
    const shared: RunFinding[] = [
      { id: 'notMet:1', code: 'notMet', level: 'bad', say: 'Expected: nothing fails. 3 failed.' },
      { id: 'escaped', code: 'escaped', level: 'warn', say: '2 flawed pieces of work ended as done.', cases: [1, 2] },
    ]
    vi.mocked(sharedFindingsOf).mockReturnValueOnce(shared)
    // One piece of work: the view's own rules always have something to say of it (who worked on it).
    stage('one')
    const list = findings()
    const read = reading()!
    const own = findingsOf(read.run, read.graph, read.reader, { doc: read.doc, caseId: read.cases[0].case, work: read.work, trace: traceInHand()! })
    expect(own.length).toBeGreaterThan(0)
    expect(own.some((finding) => finding.rule === 'whoWorked')).toBe(true)
    expect(list.slice(0, 2)).toEqual(shared)
    // Neither code is one of the view's own rules: every one of those follows, in its own order.
    expect(list.slice(2).map((finding) => finding.code)).toEqual(own.map((finding) => finding.rule))
    for (const [at, finding] of list.slice(2).entries()) {
      expect(finding.id).toBe(own[at].id)
      expect(finding.say).toBe(own[at].say)
      expect(finding.level).toBe(own[at].level)
      expect(finding.show ?? null).toEqual(own[at].show)
      // One of the view's own names no shape, no pieces of work and no finding about the drawing: only its "Show".
      expect(finding.at).toBeUndefined()
      expect(finding.cases).toBeUndefined()
      expect(finding.advice).toBeUndefined()
    }
    expect(new Set(list.map((finding) => finding.id)).size).toBe(list.length)
  })

  it('says no fact twice: a rule of the view’s own gives way to the shared finding of that name, and the longest line to where work waits most', () => {
    const mine: ReturnType<typeof findingsOf> = [
      { id: 'endedBadly:ci:failed', rule: 'endedBadly', level: 'bad', say: 'The view’s own: ended badly.', show: { select: 'ci' } },
      { id: 'longestLine:coder', rule: 'longestLine', level: 'warn', say: 'The view’s own: the longest line.', show: { select: 'coder', overlay: 'waiting' } },
      { id: 'stillOpen', rule: 'stillOpen', level: 'warn', say: 'The view’s own: still open.', show: null },
      { id: 'costliest', rule: 'costliest', level: 'hint', say: 'The view’s own: the costliest.', show: { follow: 3 } },
    ]
    const ended: RunFinding = { id: 'endedBadly:ci', code: 'endedBadly', level: 'bad', say: 'Work ended at CI, failed.', at: 'ci', advice: { code: 'badEndsHere', at: { node: 'ci' } } }
    const waits: RunFinding = { id: 'waitsMost:coder', code: 'waitsMost', level: 'warn', say: 'Work stood in line at Coding agent.', at: 'coder' }
    vi.mocked(sharedFindingsOf).mockReturnValueOnce([ended, waits])
    vi.mocked(findingsOf).mockReturnValueOnce(mine)
    stage('hour')
    expect(findings()).toEqual([
      ended,
      waits,
      { id: 'stillOpen', code: 'stillOpen', level: 'warn', say: 'The view’s own: still open.' },
      { id: 'costliest', code: 'costliest', level: 'hint', say: 'The view’s own: the costliest.', show: { follow: 3 } },
    ])
    // While the shared module says neither, nothing is lost: the view's own are all there.
    vi.mocked(sharedFindingsOf).mockReturnValueOnce([])
    vi.mocked(findingsOf).mockReturnValueOnce(mine)
    run().rerun({ reseed: true })
    expect(findings().map((finding) => finding.code)).toEqual(['endedBadly', 'longestLine', 'stillOpen', 'costliest'])
    // The shared list says where work waits most and nothing of how it ended: only the longest line gives way.
    vi.mocked(sharedFindingsOf).mockReturnValueOnce([waits])
    vi.mocked(findingsOf).mockReturnValueOnce(mine)
    run().rerun({ reseed: true })
    expect(findings().map((finding) => finding.code)).toEqual(['waitsMost', 'endedBadly', 'stillOpen', 'costliest'])
  })

  it('gives one of the view’s own another id when the shared list has taken its id', () => {
    vi.mocked(sharedFindingsOf).mockReturnValueOnce([{ id: 'costliest', code: 'notMet', level: 'bad', say: 'Expected: something else.' }])
    vi.mocked(findingsOf).mockReturnValueOnce([{ id: 'costliest', rule: 'costliest', level: 'hint', say: 'The view’s own: the costliest.', show: null }])
    stage('hour')
    expect(findings().map((finding) => [finding.id, finding.code])).toEqual([
      ['costliest', 'notMet'],
      ['own:costliest', 'costliest'],
    ])
  })

  it('lists what went wrong for the piece of work in hand, else for all work, in order of time', () => {
    stage('hour')
    const all = problems()
    expect(all.length).toBeGreaterThan(1)
    expect(all.map((problem) => problem.time)).toEqual([...all.map((problem) => problem.time)].sort((a, b) => a - b))
    const failed = reading()!.work.find((work) => work.fate === 'failed')!
    run().follow(failed.case)
    const own = problems()
    expect(own.length).toBeGreaterThan(0)
    expect(own.every((problem) => problem.case === failed.case)).toBe(true)
    expect(own.length).toBeLessThan(all.length)
    expect(problems()).toBe(own)
  })
})

describe('listing(): all work', () => {
  it('is failures first as the view opens, and every piece of work is in it', () => {
    stage('hour')
    const list = listing()!
    expect(list.scope).toBe('all')
    expect(list.rows).toEqual([])
    expect(list.left).toBe(0)
    expect(list.empty).toBeNull()
    // The list is the engine's: every piece of work of `reader.cases()`, and no other.
    const cases = reading()!.reader.cases()
    expect(reading()!.cases).toBe(cases)
    expect(list.cases.length).toBe(cases.length)
    expect(new Set(list.cases)).toEqual(new Set(cases))
    const fates = list.cases.map((work) => work.fate)
    expect(fates[0]).toBe('failed')
    const rank = { failed: 0, open: 1, done: 2, dropped: 3 }
    expect(fates.map((fate) => rank[fate])).toEqual([...fates.map((fate) => rank[fate])].sort((a, b) => a - b))
    // The strips are the pure half's rows of the same pieces of work, in the same order.
    expect(list.work.map((work) => work.case)).toEqual(list.cases.map((work) => work.case))
    expect(list.work.every((work) => reading()!.work.includes(work))).toBe(true)
    expect(listing()).toBe(list)
    expect(listedWork()).toBe(list.cases)
  })

  it('is in the order that is chosen: what orderCases makes of the work that is kept, in each of the three orders', () => {
    stage('hour')
    const all = reading()!.cases
    const end = recordEnd(reading()!.run)
    const lists = new Set<string>()
    for (const order of ['slowest', 'costliest', 'failures'] as const) {
      useObserve.setState({ order })
      const list = listing()!
      expect(list.cases).toEqual(orderCases(all, order, end))
      expect(list.cases.map((work) => work.case).sort((a, b) => a - b)).toEqual(all.map((work) => work.case).sort((a, b) => a - b))
      expect(list.work.map((work) => work.case)).toEqual(list.cases.map((work) => work.case))
      expect(listing()).toBe(list)
      lists.add(list.cases.map((work) => work.case).join(' '))
    }
    expect(lists.size).toBeGreaterThanOrEqual(2)
    useObserve.setState({ order: 'slowest' })
    const took = listing()!.cases.map((work) => (work.ended ?? end) - work.born)
    expect(took).toEqual([...took].sort((a, b) => b - a))
    useObserve.setState({ order: 'costliest' })
    const cost = listing()!.cases.map((work) => work.cost)
    expect(cost).toEqual([...cost].sort((a, b) => b - a))
  })

  it('orderCases: failed, still open, done, dropped, the longest first within each; by time; by cost; equal ones in the order of entering', () => {
    stage('hour')
    const all = reading()!.cases
    const end = recordEnd(reading()!.run)
    const took = (one: CaseSummary): number => (one.ended ?? end) - one.born
    const rank = { failed: 0, open: 1, done: 2, dropped: 3 }
    expect(new Set(all.map((one) => one.fate)).size).toBeGreaterThan(1)
    /** True when every neighbour in a list stands in the order the keys say, the number of entering last. */
    const inOrder = (list: readonly CaseSummary[], keys: Array<(one: CaseSummary) => number>): boolean =>
      list.every((one, at) => {
        if (at === 0) return true
        const before = list[at - 1]
        for (const key of keys) {
          if (key(before) !== key(one)) return key(before) < key(one)
        }
        return before.number < one.number
      })
    const before = all.slice()
    const failures = orderCases(all, 'failures', end)
    expect(inOrder(failures, [(one) => rank[one.fate], (one) => -took(one)])).toBe(true)
    expect(inOrder(orderCases(all, 'slowest', end), [(one) => -took(one)])).toBe(true)
    expect(inOrder(orderCases(all, 'costliest', end), [(one) => -one.cost])).toBe(true)
    // Never the list it was given, which stays as it was; and the same answer whatever order it is handed in.
    expect(failures).not.toBe(all)
    expect(all).toEqual(before)
    for (const order of ['failures', 'slowest', 'costliest'] as const) {
      expect(orderCases(all.slice().reverse(), order, end)).toEqual(orderCases(all, order, end))
      expect(orderCases(all, order, end).length).toBe(all.length)
    }
    // Work that is still open lasts to the end it is given. (The last piece of work of the record, taken as if it had not ended.)
    const last = all[all.length - 1]
    const open: CaseSummary = { ...last, ended: null, fate: 'open' }
    const withOpen = [...all.slice(0, -1), open]
    expect(orderCases(withOpen, 'slowest', end + 1_000_000)[0]).toBe(open)
    expect(orderCases(withOpen, 'slowest', open.born).at(-1)).toBe(open)
    const ranked = orderCases(withOpen, 'failures', end).map((one) => one.fate)
    expect(ranked.indexOf('open')).toBe(ranked.lastIndexOf('failed') + 1)
    // An order this build does not know reads as failures first.
    expect(orderCases(all, 'laps' as never, end)).toEqual(failures)
  })

  it('keeps what the look keeps, for every look that is offered', () => {
    stage('hour', plantThatRemembersWhatShipped())
    const all = reading()!.work
    for (const look of LOOK_ORDER) {
      useObserve.setState({ look })
      const kept = all.filter((work) => LOOKS[look].keepsWork(work))
      expect(listing()!.work.map((work) => work.case).sort((a, b) => a - b)).toEqual(kept.map((work) => work.case).sort((a, b) => a - b))
      expect(listing()!.empty).toBe(kept.length === 0 ? LOOKS[look].empty : null)
    }
    // Memory and context: only the work that reached production was written down.
    useObserve.setState({ look: 'memory' })
    const remembered = listing()!.work
    expect(remembered.length).toBeGreaterThan(0)
    expect(remembered.length).toBeLessThan(all.length)
    expect(remembered.every((work) => work.fate === 'done')).toBe(true)
    expect(all.filter((work) => work.fate === 'done').length).toBe(remembered.length)
  })

  it('keeps what a finding narrowed it to, in the list’s order, and on top of the look', () => {
    stage('hour', plantThatRemembersWhatShipped())
    const all = reading()!.work
    const cases = [all[3].case, all[0].case]
    useObserve.setState({ order: 'slowest', narrowed: { cases, say: '2 that were asked for', callout: null } })
    const slowest = [all[0], all[3]].sort((a, b) => b.took - a.took || a.number - b.number).map((work) => work.case)
    expect(listing()!.work.map((work) => work.case)).toEqual(slowest)
    expect(listedWork().map((work) => work.case)).toEqual(slowest)
    const done = all.find((work) => work.fate === 'done')!
    const failed = all.find((work) => work.fate === 'failed')!
    useObserve.setState({ look: 'memory', narrowed: { cases: [done.case, failed.case], say: '2', callout: null } })
    expect(listing()!.work.map((work) => work.case)).toEqual([done.case])
    expect(listing()!.empty).toBeNull()
    // The narrowing keeps none of what the look keeps: an empty list, and not the look's sentence.
    useObserve.setState({ narrowed: { cases: [failed.case], say: '1', callout: null } })
    expect(listing()).toMatchObject({ work: [], empty: null })
    useObserve.setState({ narrowed: null })
    expect(listing()!.work.length).toBe(all.filter((work) => LOOKS.memory.keepsWork(work)).length)
  })

  it('says what the look says when it keeps nothing, and nothing of the kind when no work entered', () => {
    stage('hour', plantWithoutMemory())
    expect(reading()!.work.length).toBeGreaterThan(1)
    useObserve.setState({ look: 'memory' })
    expect(listing()).toMatchObject({ scope: 'all', work: [], empty: LOOKS.memory.empty })
    expect(LOOKS.memory.empty.title).not.toBe('')
    useObserve.setState({ look: 'all' })
    expect(listing()!.empty).toBeNull()
    // No work entered: that is the dock's own state (3.9), not a look that keeps nothing.
    useDoc.getState().setDocument(factoryDoc([{ id: 'note', label: 'A note', role: 'none' }], []))
    run().rerun()
    useObserve.setState({ look: 'memory' })
    expect(run().run?.totals.started).toBe(0)
    expect(reading()?.work).toEqual([])
    expect(listing()).toMatchObject({ scope: 'all', work: [], rows: [], left: 0, empty: null })
  })
})

describe('listing(): one piece of work', () => {
  it('is its trace: the piece of work, then its visits in order, the shape with a diagram inside closed', () => {
    stage('one')
    const list = listing()!
    expect(list.scope).toBe('one')
    expect(list.work).toEqual([])
    expect(list.rows[0].type).toBe('work')
    const main = list.rows.filter((row) => row.depth === 1)
    expect(main.map((row) => row.station)).toEqual(['src', 'planner', 'coder', 'ci', ...(main.length === 5 ? ['prod'] : [])])
    const planner = list.rows.find((row) => row.station === 'planner')!
    expect(planner.type).toBe('inside')
    expect(planner.children.length).toBe(2)
    expect(rowIsOpen(planner)).toBe(false)
    expect(list.rows.some((row) => row.station === 'planner/think')).toBe(false)
    const coder = list.rows.find((row) => row.station === 'coder')!
    expect(rowIsOpen(coder)).toBe(true)
    expect(list.rows.filter((row) => row.parent === coder.id).length).toBe(coder.children.length)
    expect(listing()).toBe(list)
  })

  it('opens and closes a row as the store says by its place, and else as the rule says', () => {
    stage('one')
    const work = reading()!.work[0]
    const planner = listing()!.rows.find((row) => row.station === 'planner')!
    const coder = listing()!.rows.find((row) => row.station === 'coder')!
    const before = listing()!.rows.length
    const key = openKeyOf(work.case, planner.id)!
    expect(key).toBe(`${work.number}/${placeOf(traceInHand()!, planner.id)}`)
    useObserve.setState({ open: { [key]: true } })
    expect(rowIsOpen(planner)).toBe(true)
    expect(listing()!.rows.length).toBe(before + 2)
    expect(listing()!.rows.filter((row) => row.parent === planner.id).map((row) => row.station)).toEqual(['planner/think', 'planner/write'])
    useObserve.setState({ open: { [key]: true, [openKeyOf(work.case, coder.id)!]: false } })
    expect(rowIsOpen(coder)).toBe(false)
    expect(listing()!.rows.length).toBe(before + 2 - coder.children.length)
    useObserve.setState({ open: {} })
    expect(listing()!.rows.length).toBe(before)
    expect(openKeyOf(work.case, 'v999:nowhere:1')).toBeNull()
  })

  it('keeps the rows a look keeps, with the rows they are under', () => {
    stage('one')
    useObserve.setState({ look: 'memory' })
    const rows = listing()!.rows
    expect(rows.map((row) => row.station)).toEqual([null, 'coder', 'memory'])
    expect(listing()!.empty).toBeNull()
  })

  it('says what the look says when it keeps none of the rows', () => {
    stage('one', plantWithoutMemory())
    expect(listing()!.rows.length).toBeGreaterThan(3)
    useObserve.setState({ look: 'memory' })
    expect(listing()).toMatchObject({ scope: 'one', rows: [], left: 0, empty: LOOKS.memory.empty })
  })

  it('leaves out the rows that cost nothing, with all under them, when the bars show cost, and counts them', () => {
    stage('one')
    const all = listing()!.rows
    useObserve.setState({ bars: 'cost' })
    const cost = listing()!
    expect(cost.rows.length).toBeGreaterThan(0)
    expect(cost.rows.every((row) => row.costAll > 0)).toBe(true)
    expect(cost.left).toBe(all.filter((row) => row.costAll === 0).length)
    expect(cost.left).toBeGreaterThan(0)
    expect(cost.rows.length + cost.left).toBe(all.length)
    // The planner costs nothing itself; what is inside it does, so it is kept.
    const planner = cost.rows.find((row) => row.station === 'planner')
    expect(planner?.cost).toBe(0)
    expect(planner?.costAll).toBeGreaterThan(0)
    expect(cost.rows.some((row) => row.station === 'src')).toBe(false)
    expect(cost.empty).toBeNull()
    useObserve.setState({ bars: 'time' })
    expect(listing()!.rows.length).toBe(all.length)
    expect(listing()!.left).toBe(0)
  })

  it('counts every row and lists none when the whole piece of work cost nothing', () => {
    const doc = plant()
    for (const node of [doc.nodes.coder, doc.nodes.model, doc.diagrams!.plan.nodes.think]) node.factory = { ...node.factory, cost: 0 }
    stage('one', doc)
    const all = listing()!.rows.length
    useObserve.setState({ bars: 'cost' })
    expect(listing()).toMatchObject({ scope: 'one', rows: [], left: all, empty: null })
  })

  it('is the trace only while a piece of work is in hand: a store that says one with none followed lists all work', () => {
    stage('hour')
    useObserve.setState({ scope: 'one' })
    expect(listing()!.scope).toBe('all')
    run().follow(reading()!.work[1].case)
    expect(listing()!.scope).toBe('one')
    expect(listing()!.rows[0].id).toBe(workRowId(reading()!.work[1].case))
  })
})

describe('startReading(): the store kept in step', () => {
  it('starts with all work when the run has several pieces of work, and with the one when it has one', () => {
    stage('hour')
    stop = startReading()
    expect(observe().scope).toBe('all')
    stop()
    stage('one')
    stop = startReading()
    expect(observe().scope).toBe('one')
  })

  it('starts with the trace of the piece of work that is followed as the view opens', () => {
    stage('hour')
    run().follow(reading()!.work[2].case)
    stop = startReading()
    expect(observe().scope).toBe('one')
    expect(listing()!.rows[0].id).toBe(workRowId(reading()!.work[2].case))
  })

  it('settles the scope when a run arrives while the view is open', () => {
    useDoc.getState().setDocument(plant())
    useDoc.getState().addScenario({ name: 'One piece of work' })
    stop = startReading()
    expect(observe().scope).toBe('all')
    run().rerun()
    expect(run().status).toBe('ready')
    expect(reading()!.cases.length).toBe(1)
    expect(observe().scope).toBe('one')
    // Another scenario, and everything it sends: the list of all work.
    useUI.getState().setScenario('builtin:day')
    run().setPart('load')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(reading()!.cases.length).toBeGreaterThan(1)
    expect(observe().scope).toBe('all')
  })

  it('is one however often it is started, and stops when the last one stops', () => {
    stage('hour')
    const first = startReading()
    const second = startReading()
    const revision = observe().revision
    useObserve.setState({ look: LOOK_ORDER[1] })
    expect(observe().revision).toBe(revision + 1)
    first()
    first()
    useObserve.setState({ look: 'all' })
    expect(observe().revision).toBe(revision + 2)
    second()
    useObserve.setState({ look: LOOK_ORDER[1] })
    expect(observe().revision).toBe(revision + 2)
  })

  it('raises the revision when a field that changes what is listed is set from outside, and not for the zoom', () => {
    stage('hour')
    stop = startReading()
    let revision = observe().revision
    const patches: Array<Partial<ObserveState>> = [
      { look: LOOK_ORDER[1] },
      { order: 'slowest' },
      { bars: 'cost' },
      { fold: false },
      { open: { '1/x': true } },
      { narrowed: { cases: [], say: 'none', callout: null } },
      { scope: 'one' },
      { picked: { case: reading()!.work[0].case, row: workRowId(reading()!.work[0].case) } },
    ]
    for (const patch of patches) {
      useObserve.setState(patch)
      expect(observe().revision).toBe(revision + 1)
      revision = observe().revision
    }
    useObserve.setState({ zoom: 3, offset: 40 })
    useObserve.setState({ captions: true })
    useObserve.setState({ detail: 'selection' })
    expect(observe().revision).toBe(revision)
  })

  it('raises the revision when the piece of work in hand changes', () => {
    stage('hour')
    stop = startReading()
    const revision = observe().revision
    run().follow(reading()!.work[0].case)
    expect(observe().revision).toBeGreaterThan(revision)
  })

  it('does not raise it as the playhead moves', () => {
    stage('hour')
    stop = startReading()
    const revision = observe().revision
    run().seek(300)
    run().seek(900)
    run().play()
    run().pause()
    expect(observe().revision).toBe(revision)
  })

  it('shows the selection in the tab when something is selected on the stage, and keeps that when it is cleared', () => {
    stage('hour')
    stop = startReading()
    expect(observe().detail).toBe('row')
    useUI.getState().select({ nodeIds: ['ci'] })
    expect(observe().detail).toBe('selection')
    useObserve.setState({ detail: 'row' })
    useUI.getState().clearSelection()
    expect(observe().detail).toBe('row')
    useUI.getState().select({ edgeIds: ['e5'] })
    expect(observe().detail).toBe('selection')
  })

  it('opens the trace of a piece of work that is followed from the stage, and goes back to all work when that stops', () => {
    stage('hour')
    stop = startReading()
    const [first, second] = reading()!.work
    run().follow(first.case)
    expect(observe().scope).toBe('one')
    expect(listing()!.rows[0].id).toBe(workRowId(first.case))
    const visit = listing()!.rows.find((row) => row.station === 'ci')!
    useObserve.setState({ picked: { case: first.case, row: visit.id }, zoom: 4, offset: 100 })
    // Another piece of work from the stage: its trace, and the row of the other one is let go.
    run().follow(second.case)
    expect(observe()).toMatchObject({ scope: 'one', picked: null, zoom: 1, offset: 0 })
    expect(listing()!.rows[0].id).toBe(workRowId(second.case))
    useObserve.setState({ picked: { case: second.case, row: listing()!.rows[2].id } })
    run().follow(null)
    expect(observe().scope).toBe('all')
    // The list keeps its place: the piece of work whose trace was open.
    expect(observe().picked).toEqual({ case: second.case, row: workRowId(second.case) })
    expect(listing()!.scope).toBe('all')
  })

  it('opens the trace of the piece of work that is picked in the list when that one is followed from the stage', () => {
    stage('hour')
    stop = startReading()
    const work = reading()!.work[1]
    // Picked in the list: the view follows it itself, without the camera, and the list stays.
    followInRun(work.case)
    useObserve.setState({ picked: { case: work.case, row: workRowId(work.case) }, zoom: 4, offset: 100 })
    expect(observe().scope).toBe('all')
    expect(run()).toMatchObject({ followCase: work.case, cameraHeld: false })
    // A click on its tile (the core's 5.4). The runtime has no other piece of work to follow: it holds the camera on this one.
    run().follow(work.case)
    expect(run()).toMatchObject({ followCase: work.case, cameraHeld: true })
    expect(observe()).toMatchObject({ scope: 'one', picked: { case: work.case, row: workRowId(work.case) }, zoom: 1, offset: 0 })
    expect(listing()!.scope).toBe('one')
    expect(listing()!.rows[0].id).toBe(workRowId(work.case))
  })

  it('opens it for key 8 as well, which holds the camera on the piece of work in hand, and leaves an open trace as it is', () => {
    stage('hour')
    stop = startReading()
    const work = reading()!.work[1]
    followInRun(work.case)
    expect(observe().scope).toBe('all')
    run().holdCamera()
    expect(run().cameraHeld).toBe(true)
    expect(observe().scope).toBe('one')
    // Let go and held again while the trace is open: nothing else is listed, so the bars stay where they are.
    useObserve.setState({ zoom: 3, offset: 20 })
    const revision = observe().revision
    run().holdCamera(false)
    run().holdCamera(true)
    run().follow(work.case)
    expect(observe()).toMatchObject({ scope: 'one', zoom: 3, offset: 20, revision })
  })

  it('keeps the list when it is the view itself that holds the camera on the piece of work in hand', () => {
    stage('hour')
    stop = startReading()
    const work = reading()!.work[1]
    followInRun(work.case)
    asOurs(() => run().follow(work.case))
    expect(run().cameraHeld).toBe(true)
    expect(observe().scope).toBe('all')
  })

  /** Every call of the runtime's `follow` from here on, with what it was asked. */
  function watchFollow(): { calls: unknown[][]; stop: () => void } {
    const real = run().follow
    const calls: unknown[][] = []
    useRun.setState({
      follow: (caseId, opts) => {
        calls.push([caseId, opts])
        real(caseId, opts)
      },
    })
    return { calls, stop: () => useRun.setState({ follow: real }) }
  }

  it('follows the piece of work in hand under its new id without asking for the camera, when the run is worked out again', () => {
    stage('hour')
    stop = startReading()
    const third = reading()!.work.find((work) => work.number === 3)!
    // As the view opens a trace: the piece of work in hand, the camera where it is.
    followInRun(third.case)
    useObserve.setState({ scope: 'one' })
    expect(run()).toMatchObject({ followCase: third.case, cameraHeld: false })
    const asked = watchFollow()
    try {
      // Fewer calls of the model for every piece of work: every item made after the first piece of work gets another id.
      useDoc.getState().updateEdge('e3', { factory: { times: 2 } })
      vi.advanceTimersByTime(REDO_DELAY)
      expect(run().status).toBe('ready')
      const again = reading()!.work.find((work) => work.number === 3)!
      expect(again.case).not.toBe(third.case)
      expect(asked.calls.at(-1)).toEqual([again.case, { camera: false }])
      expect(run()).toMatchObject({ followCase: again.case, cameraHeld: false })
      expect(observe().scope).toBe('one')
      expect(listing()!.rows[0].id).toBe(workRowId(again.case))
    } finally {
      asked.stop()
    }
  })

  it('keeps the camera on it when it was followed from the stage, and lets go without the camera of one the new run does not have', () => {
    stage('hour')
    stop = startReading()
    const third = reading()!.work.find((work) => work.number === 3)!
    // A click on its tile: the camera is held on it.
    run().follow(third.case)
    expect(run()).toMatchObject({ followCase: third.case, cameraHeld: true })
    expect(observe().scope).toBe('one')
    const asked = watchFollow()
    try {
      useDoc.getState().updateEdge('e3', { factory: { times: 2 } })
      vi.advanceTimersByTime(REDO_DELAY)
      const again = reading()!.work.find((work) => work.number === 3)!
      expect(again.case).not.toBe(third.case)
      expect(asked.calls.at(-1)).toEqual([again.case, { camera: true }])
      expect(run()).toMatchObject({ followCase: again.case, cameraHeld: true })
      // The last piece of work, followed from the stage; then tickets come half as often, and the run has no such number.
      const last = reading()!.work.at(-1)!
      run().follow(last.case)
      expect(run()).toMatchObject({ followCase: last.case, cameraHeld: true })
      useDoc.getState().updateNode('src', { factory: { every: 1200 } })
      vi.advanceTimersByTime(REDO_DELAY)
      expect(reading()!.work.length).toBeLessThan(last.number)
      expect(asked.calls.at(-1)).toEqual([null, { camera: false }])
      expect(run()).toMatchObject({ followCase: null, cameraHeld: false })
      expect(observe().scope).toBe('all')
    } finally {
      asked.stop()
    }
  })

  it('finds the piece of work in hand by its number and the picked row by its place when the run is worked out again', () => {
    stage('hour')
    stop = startReading()
    const work = reading()!.work[2]
    run().follow(work.case)
    const picked = listing()!.rows.find((row) => row.station === 'ci')!
    useObserve.setState({ picked: { case: work.case, row: picked.id }, narrowed: { cases: [work.case], say: '1 of the old run', callout: null } })
    const key = openKeyOf(work.case, listing()!.rows.find((row) => row.station === 'planner')!.id)!
    useObserve.setState({ open: { [key]: true } })
    const first = run().run
    const revision = observe().revision
    // A number changes: the run is old, and 250 ms later it has been worked out again.
    useDoc.getState().updateNode('coder', { factory: { takes: 200 } })
    expect(run().status).toBe('old')
    expect(pickedRow()?.station).toBe('ci')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().run).not.toBe(first)
    const again = reading()!.work.find((candidate) => candidate.number === work.number)!
    expect(run().followCase).toBe(again.case)
    expect(caseInHand()).toBe(again.case)
    expect(observe().scope).toBe('one')
    expect(observe().picked?.case).toBe(again.case)
    expect(pickedRow()?.station).toBe('ci')
    expect(pickedRow()?.lap).toBe(picked.lap)
    expect(pickedRow()!.start).not.toBe(picked.start)
    expect(observe().revision).toBeGreaterThan(revision)
    // What was opened by hand is open in the new run too; what a finding said of the old run is let go.
    expect(rowIsOpen(listing()!.rows.find((row) => row.station === 'planner')!)).toBe(true)
    expect(observe().narrowed).toBeNull()
  })

  it('lets go of a picked row that the new run does not have, and keeps the piece of work', () => {
    stage('hour')
    stop = startReading()
    const work = reading()!.work[1]
    run().follow(work.case)
    const memory = listing()!.rows.find((row) => row.station === 'memory')!
    useObserve.setState({ picked: { case: work.case, row: memory.id } })
    expect(pickedRow()?.station).toBe('memory')
    useDoc.getState().removeEdges(['e4'])
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(observe().picked).toBeNull()
    expect(observe().scope).toBe('one')
    expect(caseInHand()).toBe(reading()!.work.find((candidate) => candidate.number === work.number)!.case)
  })

  it('lets go of a piece of work that the new run does not have', () => {
    stage('hour')
    stop = startReading()
    const last = reading()!.work.at(-1)!
    run().follow(last.case)
    useObserve.setState({ picked: { case: last.case, row: workRowId(last.case) } })
    expect(observe().scope).toBe('one')
    // Tickets come half as often: the run has fewer pieces of work, and the last one's number is gone.
    useDoc.getState().updateNode('src', { factory: { every: 1200 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(reading()!.work.length).toBeLessThan(last.number)
    expect(run().followCase).toBeNull()
    expect(observe()).toMatchObject({ scope: 'all', picked: null })
  })

  it('lets go of everything when another scenario is taken in hand', () => {
    stage('hour')
    stop = startReading()
    const work = reading()!.work[1]
    run().follow(work.case)
    useObserve.setState({ picked: { case: work.case, row: workRowId(work.case) }, open: { '2/[]': false }, narrowed: { cases: [work.case], say: '1', callout: null } })
    useUI.getState().setScenario('builtin:day')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run?.scenario.id).toBe('builtin:day')
    expect(run().followCase).toBeNull()
    expect(observe()).toMatchObject({ scope: 'all', picked: null, narrowed: null, open: {} })
  })

  it('lets go of everything when the run goes with its document', () => {
    stage('hour')
    stop = startReading()
    const work = reading()!.work[1]
    run().follow(work.case)
    useObserve.setState({ picked: { case: work.case, row: workRowId(work.case) }, open: { '2/[]': false }, zoom: 3 })
    useUI.setState({ factoryView: 'build' })
    useDoc.getState().setDocument(plant())
    expect(run().run).toBeNull()
    expect(observe()).toMatchObject({ scope: 'all', picked: null, narrowed: null, open: {}, zoom: 1 })
    expect(listing()).toBeNull()
  })

  it('finds what was in hand again when the run was worked out while the view was closed', () => {
    stage('hour')
    stop = startReading()
    const work = reading()!.work[3]
    run().follow(work.case)
    const picked = listing()!.rows.find((row) => row.station === 'coder')!
    useObserve.setState({ picked: { case: work.case, row: picked.id } })
    stop()
    stop = null
    useDoc.getState().updateNode('ci', { factory: { takes: 60 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    stop = startReading()
    const again = reading()!.work.find((candidate) => candidate.number === work.number)!
    expect(caseInHand()).toBe(again.case)
    expect(observe().scope).toBe('one')
    expect(observe().picked?.case).toBe(again.case)
    expect(pickedRow()?.station).toBe('coder')
  })

  it('reads a run that is still being worked out once a second, and once more when it is done', () => {
    // Ten days of a ticket every twenty seconds down a line of ten shapes: too long to work out between two frames.
    const steps = Array.from({ length: 10 }, (_, index) => `s${index + 1}`)
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 20, varies: 0 },
        ...steps.map((id) => ({ id, label: `Step ${id}`, by: 'code' as const, workers: 50, takes: 15, varies: 0 })),
      ],
      steps.map((id, index) => ({ id: `e${index}`, from: index === 0 ? 'src' : steps[index - 1], to: id })),
    )
    useDoc.getState().setDocument(doc)
    useDoc.getState().addScenario({ name: 'Ten busy days', load: 'stream', clock: { day: 0, hour: 9, lasts: 10 * 86_400, seed: 1 } })
    stop = startReading()
    run().rerun()
    expect(run().status).toBe('working')
    const record = run().run
    const before = calls().workOf
    let reads = 0
    let seconds = 0
    let last = reading()
    while (run().status === 'working' && seconds < 600) {
      const revision = observe().revision
      vi.advanceTimersByTime(1000)
      seconds++
      const read = reading()
      if (read !== last) {
        reads++
        expect(observe().revision).toBeGreaterThan(revision)
        expect(read!.work.length).toBeGreaterThanOrEqual(last?.work.length ?? 0)
      }
      last = read
    }
    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    expect(seconds).toBeGreaterThan(1)
    expect(reads).toBeGreaterThan(1)
    // Once a second at the most, however often it is asked for, and the last word is the finished record's.
    expect(calls().workOf - before).toBeLessThanOrEqual(seconds + 2)
    expect(reading()!.work.length).toBe(run().run!.totals.started)
    expect(reading()!.work.length).toBeGreaterThan(1000)
    expect(listing()!.work.length).toBe(reading()!.work.length)
  })
})

describe('startReading(): what the shapes show when the view first opens after the page is loaded', () => {
  /**
   * The view's files as a page that has just been loaded has them, in a browser that remembers `kept` under
   * `superglass.observe`, with Observe the open view. The stores are the fresh ones: nothing of the tests above is in them.
   */
  async function loaded(kept: Record<string, unknown> | null, shapes: FactoryLens = 'time') {
    vi.useRealTimers()
    vi.resetModules()
    vi.stubGlobal('localStorage', { getItem: () => (kept ? JSON.stringify(kept) : null), setItem: () => {} })
    const ui = (await import('../../../store/uiStore')).useUI
    const store = (await import('./store')).useObserve
    const fresh = await import('./reading')
    ui.setState({ appMode: 'factory', factoryView: 'observe', lens: { build: 'setup', story: 'none', simulate: 'waiting', observe: shapes, bottleneck: 'waiting', movie: 'none', phases: 'none' } })
    return { ui, store, startReading: fresh.startReading, shown: () => ui.getState().lens.observe }
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('gives them what the remembered look sets, and cost for remembered bars by cost (3.8, 4.9)', async () => {
    const people = await loaded({ look: 'people', bars: 'cost' })
    expect(people.store.getState()).toMatchObject({ look: 'people', bars: 'cost' })
    expect(people.shown()).toBe('time')
    people.startReading()()
    expect(LOOKS.people.overlay).not.toBe('time')
    expect(people.shown()).toBe(LOOKS.people.overlay)

    const cost = await loaded({ bars: 'cost' })
    expect(cost.store.getState()).toMatchObject({ look: 'all', bars: 'cost' })
    cost.startReading()()
    expect(cost.shown()).toBe('cost')

    const nothing = await loaded(null)
    nothing.startReading()()
    expect(nothing.shown()).toBe('time')
  })

  it('does so once: what the person chooses with 9 afterwards stays when the view is left and come back to', async () => {
    const page = await loaded({ look: 'people' })
    page.startReading()()
    expect(page.shown()).toBe(LOOKS.people.overlay)
    page.ui.getState().setLens('time')
    page.startReading()()
    expect(page.shown()).toBe('time')
  })

  it('leaves what the address asked the shapes to show, and gives nothing while another view is the open one', async () => {
    const asked = await loaded({ look: 'people' }, 'waiting')
    asked.startReading()()
    expect(asked.shown()).toBe('waiting')

    const elsewhere = await loaded({ look: 'people' })
    elsewhere.ui.setState({ factoryView: 'build' })
    elsewhere.startReading()()
    expect(elsewhere.ui.getState().lens).toMatchObject({ build: 'setup', observe: 'time' })
    // Observe opens later in the same page: that is the first time.
    elsewhere.ui.setState({ factoryView: 'observe' })
    elsewhere.startReading()()
    expect(elsewhere.shown()).toBe(LOOKS.people.overlay)
  })
})

describe('the run as Observe reads it where a phase holds the stage', () => {
  it('names its shapes in a graph of the phase: no shape and no connector that comes in later, for the whole drawing and for the open diagram run alone', () => {
    // Through Basic and back: the store forgets under which view a run was last asked for.
    useUI.setState({ appMode: 'basic' })
    useUI.setState({ appMode: 'factory', factoryView: 'observe' })
    useDoc.getState().setDocument(twoPhases())
    const named = (): string[] => {
      const graph = reading()!.graph
      return [...graph.stations.keys(), ...graph.links.keys()]
    }
    hold(TODAY)
    useRun.getState().play()
    expect(named()).toContain('w/in1')
    expect(named().filter((id) => LATER.includes(id))).toEqual([])
    hold(null)
    useDoc.getState().apply((doc) => {
      delete doc.edges.toW
    })
    useDoc.getState().enterDiagram('w')
    useRun.getState().play()
    hold(TODAY)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(useRun.getState().alone).toBe(true)
    expect(named()).toContain('in1')
    expect(named().filter((id) => ['in2', 'i1'].includes(id))).toEqual([])
    hold(null)
  })
})
