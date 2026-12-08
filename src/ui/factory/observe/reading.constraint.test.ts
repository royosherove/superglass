import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerConstraint, useRun } from '../../../factory'
import { factoryDoc } from '../../../factory/engine/testkit'
import { findingsOf as sharedFindingsOf } from '../../../factory/findings'
import type { RunFinding } from '../../../factory/findings'
import { ownFindingsOf, traceText } from '../../../factory/observe'
import type { Constraint } from '../../../factory/waits'
import type { ArchDocument } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { copyTrace } from './actions'
import { findings, reading, startReading, traceInHand } from './reading'
import { observeStart } from './start'
import { useObserve } from './store'

/*
 * "Worth a look" and the bottleneck (ai-factory-toc.md, T6.2 and T9.4): where Observe puts
 * its list together it hands the bottleneck the runtime holds (`useRun.constraint`) to the one call that makes
 * the shared findings, so the five about the bottleneck stand after the eight and before the view's own, and
 * nothing is joined here. On the real stores, the real engine and the real runtime: the bottleneck is handed to
 * the runtime as a view hands it in (`registerConstraint`) and comes to `useRun.constraint` in idle time, after
 * the record stands whole. The shared findings answer as they are, and a test may have them say something of its own.
 *
 * "Copy the trace as text" beside the tab (actions.ts) hands the same bottleneck to the
 * text of the trace, so what is copied says under "Worth a look" what the tab lists of the shared findings.
 */

vi.mock('../../../factory/findings', async (original) => {
  const actual = await original<typeof import('../../../factory/findings')>()
  return { ...actual, findingsOf: vi.fn(actual.findingsOf) }
})

vi.setConfig({ testTimeout: 60_000 })

/** Tickets every ten minutes, one reviewer who takes twenty: a line grows in front of the reviewer. */
function plant(): ArchDocument {
  return factoryDoc(
    [
      { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
      { id: 'coder', label: 'Coding agents', by: 'agent', workers: 6, takes: 300, varies: 0 },
      { id: 'reviewer', label: 'Reviewers', by: 'person', workers: 1, takes: 1200, varies: 0 },
      { id: 'done', label: 'Production', by: 'system' },
    ],
    [
      { id: 'e1', from: 'src', to: 'coder' },
      { id: 'e2', from: 'coder', to: 'reviewer' },
      { id: 'e3', from: 'reviewer', to: 'done' },
    ],
  )
}

/** A bottleneck as the rule names one, written out: Reviewers, too few at once, the second line at Coding agents. */
const AT_REVIEWERS: Constraint = {
  none: null,
  at: 'reviewer',
  seenAt: null,
  kind: 'tooFew',
  rule: false,
  limits: 'done',
  share: 0.8,
  closedShare: 0,
  also: null,
  second: 'coder',
  room: [],
  moment: 3600,
  usual: false,
}

const run = () => useRun.getState()
const lastAsk = () => vi.mocked(sharedFindingsOf).mock.lastCall

/** Works the run out to its end, and lets the idle time pass in which the runtime reads its bottleneck. */
function settle(): void {
  for (let i = 0; i < 400 && run().status !== 'ready'; i++) vi.advanceTimersByTime(50)
  vi.advanceTimersByTime(500)
}

/** Puts the small factory on the stage with Observe open, and works the run of its load out: four hours of tickets. */
function stage(): void {
  useDoc.getState().setDocument(plant())
  useDoc.getState().addScenario({ name: 'Four hours', load: 'stream', clock: { day: 0, hour: 9, lasts: 4 * 3600, seed: 1 } })
  run().rerun()
  settle()
}

/** Hands the runtime a reading that names this bottleneck for every record, as Bottleneck's folder hands in the rule. */
function named(constraint: Constraint): void {
  takeBack?.()
  takeBack = registerConstraint(() => constraint)
  settle()
}

let stop: (() => void) | null = null
let takeBack: (() => void) | null = null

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
  useRun.setState({ part: 'load' })
  useObserve.setState(observeStart(), true)
  vi.mocked(sharedFindingsOf).mockClear()
})

afterEach(() => {
  stop?.()
  stop = null
  takeBack?.()
  takeBack = null
  vi.useRealTimers()
})

describe('findings(): the bottleneck is handed to the one call', () => {
  it('asks exactly as it always did while the runtime holds no bottleneck', () => {
    stage()
    expect(run().constraint).toBeNull()
    const list = findings()
    const read = reading()!
    expect(read.run.part).toBe('load')
    expect(lastAsk()).toEqual([read.run, read.graph, read.reader])
    expect(findings()).toBe(list)
  })

  it('hands useRun.constraint in with a record of the load, for the whole run and beside the piece of work whose trace is open', () => {
    stage()
    named(AT_REVIEWERS)
    expect(run().constraint).toBe(AT_REVIEWERS)
    findings()
    const read = reading()!
    expect(lastAsk()).toEqual([read.run, read.graph, read.reader, { constraint: AT_REVIEWERS }])
    expect(lastAsk()?.[3]?.constraint).toBe(AT_REVIEWERS)
    // A trace is open: about that piece of work, and the bottleneck still goes to the same call, which decides what to say of it.
    const work = read.cases[0]
    run().follow(work.case)
    useObserve.setState({ scope: 'one' })
    expect(run().constraint).toBe(AT_REVIEWERS)
    expect(reading()?.run).toBe(read.run)
    const asked = vi.mocked(sharedFindingsOf).mock.calls.length
    findings()
    // The call that puts the list together is the first; the view's own rules ask the shared findings of that piece of work once more.
    expect(vi.mocked(sharedFindingsOf).mock.calls[asked]).toEqual([read.run, read.graph, read.reader, { caseId: work.case, constraint: AT_REVIEWERS }])
  })

  it('lists what that call makes of it among the shared findings: after the eight, before the view’s own, each with the thing to try it names', () => {
    stage()
    named(AT_REVIEWERS)
    const read = reading()!
    // The eight as they are for this run, then two of the five as their rules will say them (T6.2).
    const eight = sharedFindingsOf(read.run, read.graph, read.reader)
    expect(eight.length).toBeGreaterThan(0)
    const five: RunFinding[] = [
      { id: 'secondLine:coder', code: 'secondLine', level: 'hint', say: 'A second line grows at Coding agents: 3 in line at the end.', at: 'coder', play: 'startLess' },
      { id: 'hourWorth', code: 'hourWorth', level: 'hint', say: 'The factory got 2.7 tasks done for each hour Reviewers was open.', at: 'reviewer', play: 'oneMore' },
    ]
    // The list is put together in one call: this once it answers as it will when the five are written.
    vi.mocked(sharedFindingsOf).mockImplementationOnce((...asked) => (asked[3]?.constraint ? [...eight, ...five] : eight))
    const list = findings()
    const own = ownFindingsOf(read.run, read.graph, read.reader, { doc: read.doc, work: read.work })
    const shared = list.slice(0, eight.length + five.length)
    expect(shared).toEqual([...eight, ...five])
    expect(shared.slice(eight.length).map((finding) => [finding.code, finding.play])).toEqual([
      ['secondLine', 'startLess'],
      ['hourWorth', 'oneMore'],
    ])
    // Then the view's own, but for one whose fact the shared list already says: none of them comes before the five.
    const rest = list.slice(eight.length + five.length)
    const said = new Set<string>(shared.map((finding) => finding.code))
    expect(rest.map((finding) => finding.code)).toEqual(own.filter((finding) => !said.has(finding.rule) && !(finding.rule === 'longestLine' && said.has('waitsMost'))).map((finding) => finding.rule))
    for (const finding of rest) expect(finding.play).toBeUndefined()
  })

  it('puts the list together again when the bottleneck comes, changes or goes, and is the same list while it stays', () => {
    stage()
    const before = findings()
    expect(findings()).toBe(before)
    named(AT_REVIEWERS)
    const withIt = findings()
    expect(withIt).not.toBe(before)
    expect(findings()).toBe(withIt)
    expect(lastAsk()?.[3]).toEqual({ constraint: AT_REVIEWERS })
    const moved: Constraint = { ...AT_REVIEWERS, at: 'coder', second: 'reviewer' }
    named(moved)
    expect(run().constraint).toBe(moved)
    const after = findings()
    expect(after).not.toBe(withIt)
    expect(lastAsk()?.[3]?.constraint).toBe(moved)
    // The reading is taken back: no bottleneck is held, and the list is asked for as it always was.
    takeBack?.()
    takeBack = null
    expect(run().constraint).toBeNull()
    expect(findings()).not.toBe(after)
    expect(lastAsk()).toHaveLength(3)
  })

  it('draws the tab again when the bottleneck comes after the run: the store’s revision goes up, once', () => {
    stage()
    stop = startReading()
    const revision = useObserve.getState().revision
    expect(run().constraint).toBeNull()
    named(AT_REVIEWERS)
    expect(run().constraint).toBe(AT_REVIEWERS)
    expect(useObserve.getState().revision).toBe(revision + 1)
    // Time passes and nothing else changes: the tab is not drawn again.
    vi.advanceTimersByTime(2000)
    expect(useObserve.getState().revision).toBe(revision + 1)
    findings()
    expect(lastAsk()?.[3]).toEqual({ constraint: AT_REVIEWERS })
  })

  it('does not hand it in with the lead’s record: one piece of work shows what holds it, not what holds the factory back', () => {
    stage()
    named(AT_REVIEWERS)
    // The lead goes on the stage; the runtime still holds the load's record, and its bottleneck (T9.4: "whichever part is on the stage").
    run().setPart('lead')
    settle()
    const read = reading()!
    expect(read.run.part).toBe('lead')
    expect(read.cases).toHaveLength(1)
    expect(run().constraint).toBe(AT_REVIEWERS)
    vi.mocked(sharedFindingsOf).mockClear()
    findings()
    expect(traceInHand()).not.toBeNull()
    expect(lastAsk()).toEqual([read.run, read.graph, read.reader, { caseId: read.cases[0].case }])
  })
})

describe('Copy the trace as text: the bottleneck goes with it', () => {
  function clipboard() {
    const writeText = vi.fn(async (_text: string) => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    return writeText
  }

  /** The lines under "Worth a look" in a text of a trace, without their dashes. */
  function worthALook(text: string): string[] {
    const part = text.split('\n\n').find((one) => one.startsWith('Worth a look\n'))
    return part ? part.split('\n').slice(1).map((line) => line.replace(/^- /, '')) : []
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('copies under "Worth a look" what the tab lists of the shared findings: the eight, then the five', async () => {
    stage()
    named(AT_REVIEWERS)
    const read = reading()!
    const eight = sharedFindingsOf(read.run, read.graph, read.reader)
    const five: RunFinding[] = [
      { id: 'secondLine:coder', code: 'secondLine', level: 'hint', say: 'A second line grows at Coding agents: 3 in line at the end.', at: 'coder', play: 'startLess' },
      { id: 'hourWorth', code: 'hourWorth', level: 'hint', say: 'The factory got 2.7 tasks done for each hour Reviewers was open.', at: 'reviewer', play: 'oneMore' },
    ]
    const answer = (...asked: Parameters<typeof sharedFindingsOf>) => (asked[3]?.constraint ? [...eight, ...five] : eight)
    // The tab's list and the copied text are each put together in one call of the shared findings: both answer as they will.
    vi.mocked(sharedFindingsOf).mockImplementationOnce(answer)
    const listed = findings()
    const writeText = clipboard()
    vi.mocked(sharedFindingsOf).mockImplementationOnce(answer)
    await copyTrace()
    expect(lastAsk()).toEqual([read.run, read.graph, read.reader, { constraint: AT_REVIEWERS }])
    expect(lastAsk()?.[3]?.constraint).toBe(AT_REVIEWERS)
    expect(writeText).toHaveBeenCalledTimes(1)
    const said = [...eight, ...five].map((finding) => finding.say)
    expect(worthALook(writeText.mock.calls[0][0])).toEqual(said)
    expect(listed.slice(0, said.length).map((finding) => finding.say)).toEqual(said)
    // The text is the pure half's, with the bottleneck handed in: nothing is joined in the view.
    vi.mocked(sharedFindingsOf).mockImplementationOnce(answer)
    expect(writeText.mock.calls[0][0]).toBe(traceText(read.run, read.graph, read.reader, null, { constraint: AT_REVIEWERS }))
  })

  it('hands it in beside the piece of work whose trace is listed', async () => {
    stage()
    named(AT_REVIEWERS)
    const read = reading()!
    const work = read.cases[0]
    run().follow(work.case)
    useObserve.setState({ scope: 'one' })
    const writeText = clipboard()
    vi.mocked(sharedFindingsOf).mockClear()
    await copyTrace()
    expect(vi.mocked(sharedFindingsOf).mock.calls).toEqual([[read.run, read.graph, read.reader, { caseId: work.case, constraint: AT_REVIEWERS }]])
    expect(writeText.mock.calls[0][0]).toBe(traceText(read.run, read.graph, read.reader, work.case, { constraint: AT_REVIEWERS }))
  })

  it('asks for the text as it always did while no bottleneck is held, and with the lead’s record', async () => {
    stage()
    expect(run().constraint).toBeNull()
    const writeText = clipboard()
    await copyTrace()
    const read = reading()!
    expect(lastAsk()).toEqual([read.run, read.graph, read.reader])
    expect(writeText.mock.calls[0][0]).toBe(traceText(read.run, read.graph, read.reader, null))
    // The lead goes on the stage and the runtime still holds the load's bottleneck: it is not the lead's.
    named(AT_REVIEWERS)
    run().setPart('lead')
    settle()
    const lead = reading()!
    expect(lead.run.part).toBe('lead')
    expect(run().constraint).toBe(AT_REVIEWERS)
    vi.mocked(sharedFindingsOf).mockClear()
    await copyTrace()
    expect(vi.mocked(sharedFindingsOf).mock.calls).toEqual([[lead.run, lead.graph, lead.reader, { caseId: lead.cases[0].case }]])
    expect(writeText.mock.calls[1][0]).toBe(traceText(lead.run, lead.graph, lead.reader, lead.cases[0].case))
  })
})
