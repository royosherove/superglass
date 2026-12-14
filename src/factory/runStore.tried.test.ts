import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The engine is tested where it lives; here a small stand-in works out a record that can be checked by hand.
vi.mock('./engine', async () => (await import('./testkit')).fakeEngine)

// The reader of what work waits for is tested where it lives (and is a stand-in until its seat writes it): here
// it answers what a test hands it, and says what it was asked. The store's part is when it asks, and what it
// makes of the answer.
const waits = vi.hoisted(() => ({
  held: [] as unknown[],
  stops: [] as unknown[],
  asked: { held: [] as Array<{ run: unknown; caseId: number; n: number }>, at: [] as Array<{ run: unknown; time: number; opts: unknown }> },
}))
vi.mock('./waits', async (original) => ({
  ...(await original<typeof import('./waits')>()),
  heldLongest: (run: unknown, _graph: unknown, _reader: unknown, caseId: number, n: number) => {
    waits.asked.held.push({ run, caseId, n })
    return waits.held
  },
  waitingAt: (run: unknown, _graph: unknown, _reader: unknown, time: number, opts?: unknown) => {
    waits.asked.at.push({ run, time, opts })
    return { time, waits: [], stops: waits.stops }
  },
}))

import { sameDrawing, stageGapsOf, withStageGaps } from '../model/stageGaps'
import type { ArchDocument, FactoryRun } from '../model/types'
import { docOf } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import * as runtime from './index'
import { advancePlayback } from './playback'
import { chipWaits, noteTrial, REDO_DELAY, registerConstraint, useRun } from './runStore'
import { fake } from './testkit'
import { groundOf } from './waits'
import type { Constraint, Stop, Wait } from './waits'
import { chipWords } from './words/headline'
import { KEEP_ARRIVING_TITLE, PLAY_ALL_TITLE } from './words/loadTitles'

/**
 * The run store's part of what work waits for (ai-factory-toc.md, T9.4 and T2.6): `useRun.constraint`, read once
 * a record in idle time by the reading a view hands in; `useRun.tried`, the trail of every whole record of the
 * load; and what the strip is handed for its line after the lead's headline (`chipWaits`).
 *
 * Trigger → Agent → CI → Review. A visit takes 100 s at the agent, 200 s at CI and 300 s at review: the one piece
 * of work of a record is born at 0 s and done at 600 s.
 */
function line(): ArchDocument {
  const doc = docOf(
    [
      { id: 'a', x: 0, label: 'Trigger' },
      { id: 'b', x: 240, label: 'Agent' },
      { id: 'c', x: 480, label: 'CI' },
      { id: 'd', x: 720, label: 'Review' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
      { id: 'cd', source: 'c', target: 'd' },
    ],
  )
  doc.nodes.b.factory = { takes: 100 }
  doc.nodes.c.factory = { takes: 200 }
  doc.nodes.d.factory = { takes: 300 }
  return doc
}

const FRAME = 1 / 60
const run = () => useRun.getState()
const tried = () => useRun.getState().tried

/** The moment after the last change of a what-if, a part or what was sent, when the run is worked out again (5.5). */
function moment(): void {
  vi.advanceTimersByTime(REDO_DELAY)
}

/** The idle time the store asked the browser for, in order: what to do then, and the latest moment it gave. */
let idleAsked: Array<{ id: number; work: () => void; timeout: number | undefined }> = []
let idleIds = 0

/** One idle period: the first thing that was booked for it is done. */
function idleOnce(): void {
  idleAsked.shift()?.work()
}

/** Idle time, for as long as anything is booked for it. */
function idle(): void {
  for (let i = 0; i < 100 && idleAsked.length > 0; i++) idleOnce()
}

/** Opens a view that shows a run the moment it opens, as the lifecycle does: the view, what it plays, then `ensure()`. */
function openView(view: 'simulate' | 'bottleneck' | 'build'): void {
  useUI.getState().setFactoryView(view)
  useRun.getState().wantPart(view === 'build' ? 'lead' : 'load')
  if (view !== 'build') useRun.getState().ensure()
}

/**
 * A scenario of the line that sends a stream, with two what-ifs: a review that takes 15 minutes and an agent that
 * takes 10 seconds. Taken in hand.
 */
function stream(): string {
  const id = useDoc.getState().addScenario({ name: 'A week', load: 'stream' })
  useDoc.getState().updateScenario(id, (draft) => {
    draft.whatIfs = [
      { id: 'slow', name: 'A slow review', changes: [{ target: { node: 'd' }, set: { takes: 900 } }] },
      { id: 'fast', name: 'A fast agent', changes: [{ target: { node: 'b' }, set: { takes: 10 } }] },
    ]
  })
  useUI.getState().setScenario(id)
  return id
}

/** A bottleneck named at a shape, as the rule of T4.1 answers; `at` null: none is named. */
function named(at: string | null, momentOf = 0): Constraint {
  return { none: at === null ? 'unknown' : null, at, seenAt: null, kind: at === null ? null : 'tooFew', rule: false, limits: at === null ? 'leadTime' : 'done', share: 0, closedShare: 0, also: null, second: null, room: [], moment: momentOf, usual: false }
}

/** A reading that names the last shape of the line for every record, and says what it was asked. */
function reading(at: string | null = 'd') {
  return vi.fn((_run: FactoryRun): Constraint => named(at))
}

function waitAt(at: string, end: string | null, since: number, until: number | null): Wait {
  return { at, cause: 'full', line: true, cases: [1], since, keeps: [], end, via: [], through: [], ends: until === null ? 'open' : 'at', until, then: null, guess: false }
}

function stopAt(at: string, cases: number, standing?: number): Stop {
  return { at, cause: 'full', cases, from: [], has: [], ends: 'open', until: null, free: null, ...(standing === undefined ? {} : { standing }) }
}

let takeBack: Array<() => void> = []
/** Hands a reading in, and takes it out again when the test is over. */
function handIn(read: (run: FactoryRun) => Constraint): () => void {
  const back = registerConstraint(read)
  takeBack.push(back)
  return back
}

beforeEach(() => {
  vi.useFakeTimers()
  // The browser's idle time, by hand: a test says when it comes.
  idleAsked = []
  vi.stubGlobal('requestIdleCallback', (work: () => void, opts?: { timeout?: number }) => {
    idleAsked.push({ id: ++idleIds, work, timeout: opts?.timeout })
    return idleIds
  })
  vi.stubGlobal('cancelIdleCallback', (id: number) => {
    idleAsked = idleAsked.filter((one) => one.id !== id)
  })
  fake.reset()
  waits.held = []
  waits.stops = []
  waits.asked.held = []
  waits.asked.at = []
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
  useDoc.getState().setDocument(line())
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
  useRun.getState().wantPart('keep')
  useRun.getState().setPart('load')
  fake.reset()
})

afterEach(() => {
  for (const back of takeBack) back()
  takeBack = []
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the bottleneck of the load (useRun.constraint)', () => {
  it('is null and nothing is booked while no view has handed a reading in', () => {
    stream()
    openView('simulate')
    expect(run().status).toBe('ready')
    expect(run().constraint).toBeNull()
    expect(idleAsked).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
    idle()
    vi.advanceTimersByTime(1000)
    expect(run().constraint).toBeNull()
    expect(tried().map((row) => row.constraint)).toEqual([null])
  })

  it('comes in idle time after the record stands whole: null first, then the reading, asked once a record', () => {
    stream()
    const read = reading()
    handIn(read)
    expect(runtime.registerConstraint).toBe(registerConstraint)
    expect(read).not.toHaveBeenCalled()
    openView('simulate')
    // The record is whole and on the stage (the verdict can be said), and the bottleneck has not come yet.
    expect(run().status).toBe('ready')
    expect(run().constraint).toBeNull()
    expect(read).not.toHaveBeenCalled()
    // Idle time is booked for it, with a latest moment: a stage that draws every frame still gets its bottleneck.
    expect(idleAsked).toHaveLength(1)
    expect(idleAsked[0].timeout).toBeGreaterThan(0)
    expect(idleAsked[0].timeout).toBeLessThanOrEqual(500)
    expect(vi.getTimerCount()).toBe(0)
    idle()
    expect(read).toHaveBeenCalledTimes(1)
    expect(read.mock.calls[0][0]).toBe(run().run)
    // With the graph the record was worked out on and the record's own reader.
    const asked = read.mock.calls[0] as unknown as [FactoryRun, { basis: string }, { cases: () => unknown[] }]
    expect(asked[1].basis).toBe(run().run?.basis)
    expect(asked[2]).toBe(runtime.runReader())
    expect(run().constraint).toEqual(named('d'))
    expect(idleAsked).toEqual([])
    // Playing, seeking and stepping ask nothing again.
    run().seek(100)
    run().play()
    for (let i = 0; i < 30; i++) advancePlayback(FRAME)
    run().pause()
    idle()
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('is null again from the moment another record is the load’s, and the record before keeps its own until then', () => {
    stream()
    const read = reading()
    handIn(read)
    openView('simulate')
    idle()
    const first = run().constraint
    expect(first).not.toBeNull()
    useDoc.getState().updateNode('c', { factory: { takes: 50 } })
    // The run is old and still on the stage: what is said of it is still of it.
    expect(run().status).toBe('old')
    expect(run().constraint).toBe(first)
    moment()
    expect(run().status).toBe('ready')
    expect(run().constraint).toBeNull()
    idle()
    expect(read).toHaveBeenCalledTimes(2)
    expect(read.mock.calls[1][0]).toBe(run().run)
    expect(run().constraint).not.toBeNull()
    expect(run().constraint).not.toBe(first)
  })

  it('is of the load whichever part is on the stage: its record put aside keeps it, and a lead is never asked', () => {
    stream()
    const read = reading()
    handIn(read)
    openView('simulate')
    idle()
    const load = run().run
    const ofLoad = run().constraint
    expect(ofLoad).not.toBeNull()
    openView('build')
    moment()
    idle()
    expect(run().part).toBe('lead')
    expect(run().run?.part).toBe('lead')
    expect(run().run).not.toBe(load)
    // The load's record is held aside (5.3): its bottleneck stands, and the lead's record was not read.
    expect(run().constraint).toBe(ofLoad)
    expect(read).toHaveBeenCalledTimes(1)
    // Back to the load: the same record, its bottleneck at once, nothing read again.
    openView('simulate')
    expect(run().run).toBe(load)
    expect(run().constraint).toBe(ofLoad)
    idle()
    expect(read).toHaveBeenCalledTimes(1)
    // With the lead on the stage, an edit drops the record that was put aside: no load is held, none is named.
    openView('build')
    moment()
    useDoc.getState().updateNode('c', { factory: { takes: 50 } })
    expect(run().constraint).toBeNull()
    moment()
    idle()
    expect(run().constraint).toBeNull()
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('no listener ever sees a record on the stage with the bottleneck of another: the two change in one write of the store', () => {
    const id = stream()
    // A reading that says whose record it read: the bottleneck "at" a record's own id.
    handIn((record) => named(record.id))
    /** Every write of the store, as a listener sees it: the record on the stage, and whose bottleneck is named. */
    const seen: Array<{ status: string; part: string | null; run: string | null; of: string | null }> = []
    let lastLoad: string | null = null
    const stop = useRun.subscribe((state) => {
      if (state.run?.part === 'load') lastLoad = state.run.id
      seen.push({ status: state.status, part: state.run?.part ?? null, run: state.run?.id ?? null, of: state.constraint?.at ?? null })
    })
    /** With the load on the stage the bottleneck is that record's own or none; with the lead there, the last load's or none. */
    const wrong = () => seen.filter((one) => one.of !== null && one.of !== (one.part === 'load' ? one.run : lastLoad))
    openView('simulate')
    idle()
    const first = run().run!.id
    expect(run().constraint?.at).toBe(first)
    // A what-if: the new record takes the stage with no bottleneck named, in the very write that puts it there.
    seen.length = 0
    run().setWhatIf('slow')
    moment()
    const second = run().run!.id
    expect(second).not.toBe(first)
    const took = seen.find((one) => one.run === second)
    expect(took).toEqual({ status: 'ready', part: 'load', run: second, of: null })
    expect(seen.filter((one) => one.run === first).every((one) => one.of === first)).toBe(true)
    expect(wrong()).toEqual([])
    idle()
    expect(run().constraint?.at).toBe(second)
    // An edit of the drawing, a run that is long (it takes the stage while it grows), and the what-if off again.
    fake.events = 300_000
    useDoc.getState().updateNode('c', { factory: { takes: 50 } })
    moment()
    for (let i = 0; i < 400 && run().status === 'working'; i++) advancePlayback(FRAME)
    fake.events = 100
    idle()
    run().setWhatIf(null)
    moment()
    idle()
    // The lead and back, with other luck, an edit while the lead is on the stage, another scenario.
    openView('build')
    moment()
    idle()
    const aside = run().constraint?.at
    expect(aside).toBe(lastLoad)
    seen.length = 0
    useDoc.getState().updateNode('c', { factory: { takes: 70 } })
    // The record of the load that was put aside is dropped by the edit: no write of the store names its bottleneck after that.
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((one) => one.of === null)).toBe(true)
    moment()
    openView('simulate')
    moment()
    idle()
    run().rerun({ reseed: true })
    idle()
    run().sendOne('a')
    moment()
    idle()
    useDoc.getState().updateScenario(id, (draft) => {
      draft.changes = [{ target: { node: 'd' }, set: { takes: 30 } }]
    })
    moment()
    idle()
    const other = useDoc.getState().addScenario({ name: 'Another week', load: 'stream' })
    useUI.getState().setScenario(other)
    moment()
    idle()
    useDoc.getState().setDocument(line())
    stop()
    expect(wrong()).toEqual([])
    expect(seen.length).toBeGreaterThan(20)
  })

  it('names none with a lead alone on the stage and no record of the load held', () => {
    stream()
    const read = reading()
    handIn(read)
    openView('build')
    run().play()
    idle()
    expect(run().run?.part).toBe('lead')
    expect(run().constraint).toBeNull()
    expect(read).not.toHaveBeenCalled()
    expect(tried()).toEqual([])
  })

  it('is not read of a record that is still being worked out, and is read when it stands whole', () => {
    stream()
    const read = reading()
    handIn(read)
    fake.events = 300_000
    openView('simulate')
    expect(run().status).toBe('working')
    idle()
    expect(read).not.toHaveBeenCalled()
    expect(run().constraint).toBeNull()
    expect(tried()).toEqual([])
    for (let i = 0; i < 400 && run().status === 'working'; i++) advancePlayback(FRAME)
    expect(run().status).toBe('ready')
    expect(run().constraint).toBeNull()
    expect(tried()).toHaveLength(1)
    idle()
    expect(read).toHaveBeenCalledTimes(1)
    expect(run().constraint).toEqual(named('d'))
  })

  it('is read at once in an exporter’s step: a picture does not wait for idle time', () => {
    stream()
    const read = reading()
    handIn(read)
    openView('simulate')
    expect(run().constraint).toBeNull()
    advancePlayback(FRAME, true)
    expect(read).toHaveBeenCalledTimes(1)
    expect(run().constraint).toEqual(named('d'))
    expect(idleAsked).toEqual([])
  })

  it('where the browser has no idle time to give, a timer stands in for it', () => {
    vi.unstubAllGlobals()
    stream()
    const read = reading()
    handIn(read)
    openView('simulate')
    expect(run().constraint).toBeNull()
    expect(read).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(1)
    expect(read).toHaveBeenCalledTimes(1)
    expect(run().constraint).toEqual(named('d'))
    expect(vi.getTimerCount()).toBe(0)
  })

  it('a reading handed in after the record stands is asked of it; taken back, none is named', () => {
    stream()
    openView('simulate')
    expect(run().constraint).toBeNull()
    const read = reading()
    const back = handIn(read)
    expect(run().constraint).toBeNull()
    idle()
    expect(read).toHaveBeenCalledTimes(1)
    expect(run().constraint).toEqual(named('d'))
    expect(tried()[0].constraint).toEqual(named('d'))
    back()
    expect(run().constraint).toBeNull()
    // The row keeps what was read of its record.
    expect(tried()[0].constraint).toEqual(named('d'))
    // Taking it out twice, or after another view handed its own in, changes nothing.
    const other = reading('b')
    handIn(other)
    back()
    idle()
    expect(other).toHaveBeenCalledTimes(1)
    expect(run().constraint).toEqual(named('b'))
    expect(tried()[0].constraint).toEqual(named('b'))
  })

  it('a reading that cannot read a record names none for it and is not asked again', () => {
    stream()
    const read = vi.fn((): Constraint => {
      throw new Error('cannot read')
    })
    handIn(read)
    openView('simulate')
    expect(() => idle()).not.toThrow()
    expect(read).toHaveBeenCalledTimes(1)
    expect(run().constraint).toBeNull()
    run().seek(10)
    idle()
    expect(read).toHaveBeenCalledTimes(1)
    // The store looks at the same record again when its part goes off the stage and when it comes back: it is
    // held all the while, and is still not asked a second time.
    const record = run().run
    run().setPart('lead')
    moment()
    idle()
    expect(run().run?.part).toBe('lead')
    expect(read).toHaveBeenCalledTimes(1)
    run().setPart('load')
    idle()
    expect(run().run).toBe(record)
    expect(read).toHaveBeenCalledTimes(1)
    expect(run().constraint).toBeNull()
    expect(useUI.getState().toasts).toEqual([])
  })

  it('another document leaves nothing held, nothing tried and no idle time booked', () => {
    stream()
    const read = reading()
    handIn(read)
    openView('simulate')
    expect(idleAsked).toHaveLength(1)
    useUI.getState().setFactoryView('build')
    useDoc.getState().setDocument(line())
    expect(run().constraint).toBeNull()
    expect(tried()).toEqual([])
    expect(idleAsked).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
    idle()
    expect(read).not.toHaveBeenCalled()
  })
})

describe('what was tried (useRun.tried)', () => {
  it('a whole record of the load writes a row: no what-if, the ground, its summary', () => {
    const id = stream()
    expect(tried()).toEqual([])
    openView('simulate')
    expect(tried()).toHaveLength(1)
    const [row] = tried()
    expect(row.whatIf).toBeNull()
    expect(row.name).toBe('No what-if')
    expect(row.ground).toBe('')
    expect(row.constraint).toBeNull()
    expect(row.summary.scenarioId).toBe(id)
    expect(row.summary.part).toBe('load')
    expect(row.summary.name).toBe('A week, no what-if')
    expect(row.summary.totals).toEqual(run().run?.totals)
    // The same record on the stage again writes nothing more.
    run().seek(100)
    run().play()
    run().pause()
    expect(tried()).toHaveLength(1)
    expect(tried()[0]).toBe(row)
  })

  it('a what-if on the stage has its row, and so has the record it is compared with, which was never on the stage', () => {
    stream()
    openView('simulate')
    run().setWhatIf('slow')
    // Not before its record stands whole.
    expect(tried().map((row) => row.name)).toEqual(['No what-if'])
    moment()
    expect(run().run?.whatIf?.id).toBe('slow')
    expect(run().comparing?.what).toBe('noWhatIf')
    expect(run().comparing?.run).not.toBe(run().run)
    // The newest last: the what-if's record stood whole first, then the one worked out beside it.
    expect(tried().map((row) => [row.whatIf, row.name])).toEqual([
      ['slow', 'A slow review'],
      [null, 'No what-if'],
    ])
    expect(tried()[0].summary.whatIf).toEqual({ id: 'slow', name: 'A slow review' })
    expect(tried()[0].summary.totals.leadTime?.typical).toBe(1200)
    // "was": the card's, the dock's row and the comparison are one row.
    expect(tried()[1].summary.totals).toEqual(run().comparing?.summary.totals)
    expect(tried()[1].summary.totals.leadTime?.typical).toBe(600)
  })

  it('a what-if staged before the first run: both rows are there with the first run', () => {
    stream()
    run().setWhatIf('fast')
    expect(tried()).toEqual([])
    openView('simulate')
    expect(tried().map((row) => row.name)).toEqual(['A fast agent', 'No what-if'])
  })

  it('holds one row for each what-if: the same one run again takes its row’s place and stands last', () => {
    stream()
    openView('simulate')
    run().setWhatIf('slow')
    moment()
    run().setWhatIf('fast')
    moment()
    expect(tried().map((row) => row.name)).toEqual(['A slow review', 'A fast agent', 'No what-if'])
    run().setWhatIf('slow')
    moment()
    expect(tried().map((row) => row.name)).toEqual(['A fast agent', 'A slow review', 'No what-if'])
    run().setWhatIf(null)
    moment()
    expect(tried().map((row) => row.name)).toEqual(['A fast agent', 'A slow review', 'No what-if'])
    expect(tried()).toHaveLength(3)
  })

  it('a what-if that is gone from the scenario keeps its row (a trial of “Prove it”)', () => {
    const id = stream()
    openView('simulate')
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs?.push({ id: 'trial', name: 'Trial: Review 3 at once', changes: [{ target: { node: 'd' }, set: { takes: 100 } }] })
    })
    // As "Prove it" does where it puts a trial on the stage that is to leave the scenario again.
    noteTrial('trial')
    run().setWhatIf('trial')
    moment()
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = draft.whatIfs?.filter((whatIf) => whatIf.id !== 'trial')
    })
    moment()
    expect(run().whatIf).toBeNull()
    const trial = tried().find((row) => row.whatIf === 'trial')
    expect(trial?.name).toBe('Trial: Review 3 at once')
    expect(trial?.summary.totals.leadTime?.typical).toBe(400)
    expect(tried().map((row) => row.name).sort()).toEqual(['No what-if', 'Trial: Review 3 at once'])
    // The row says that it was a trial; the run it is compared with says nothing of the kind.
    expect(trial?.trial).toBe(true)
    expect(tried().filter((row) => 'trial' in row).map((row) => row.whatIf)).toEqual(['trial'])
  })

  it('a trial is told by what put it on the stage, never by its name', () => {
    const id = stream()
    openView('simulate')
    // A what-if a person called "Trial: …" is no trial: nobody said that it is one.
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs?.push({ id: 'named', name: 'Trial: Review 3 at once', changes: [{ target: { node: 'd' }, set: { takes: 100 } }] })
    })
    run().setWhatIf('named')
    moment()
    expect(tried().map((row) => row.name)).toEqual(['Trial: Review 3 at once', 'No what-if'])
    expect(tried().some((row) => 'trial' in row)).toBe(false)
    // One that was said is a trial whatever it is called, in every row that is written of it.
    noteTrial('fast')
    run().setWhatIf('fast')
    moment()
    expect(tried().map((row) => [row.name, row.trial])).toEqual([
      ['Trial: Review 3 at once', undefined],
      ['A fast agent', true],
      ['No what-if', undefined],
    ])
    // Renamed, read and run again on another ground, it still says so: the field is the row's, not the name's.
    handIn(reading())
    idle()
    useDoc.getState().updateScenario(id, (draft) => {
      const fast = draft.whatIfs?.find((whatIf) => whatIf.id === 'fast')
      if (fast) fast.name = 'Agents in a hurry'
    })
    expect(tried().find((row) => row.whatIf === 'fast')).toMatchObject({ name: 'Agents in a hurry', trial: true, constraint: named('d') })
    useDoc.getState().updateScenario(id, (draft) => {
      draft.changes = [{ target: { node: 'c' }, set: { takes: 50 } }]
    })
    moment()
    const rows = tried().filter((row) => row.whatIf === 'fast')
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.trial)).toEqual([true, true])
    expect(rows[0].ground).not.toBe(rows[1].ground)
  })

  it('a trial that is said after its row was written: the row that stands says so from then on, in one write, and no other row changes', () => {
    stream()
    openView('simulate')
    run().setWhatIf('slow')
    moment()
    const before = tried()
    expect(before.map((row) => [row.whatIf, row.trial])).toEqual([
      ['slow', undefined],
      [null, undefined],
    ])
    let writes = 0
    const stop = useRun.subscribe(() => {
      writes++
    })
    noteTrial('slow')
    expect(writes).toBe(1)
    expect(tried()[0]).toEqual({ ...before[0], trial: true })
    expect(tried()[1]).toBe(before[1])
    // Said again, and said of a what-if that has no row: nothing is written.
    noteTrial('slow')
    noteTrial('nobody')
    expect(writes).toBe(1)
    stop()
  })

  it('a trial that comes onto the stage again was not taken out of the scenario: it is a what-if like any other from then on, and the row that stands says so in that write', () => {
    const id = stream()
    openView('simulate')
    // As "Prove it" does: on the stage, then said. Then the stage lets go of it and nothing takes it out.
    run().setWhatIf('slow')
    noteTrial('slow')
    moment()
    expect(tried().find((row) => row.whatIf === 'slow')?.trial).toBe(true)
    run().setWhatIf(null)
    moment()
    // Off the stage its row keeps what it says: a trial that has left the scenario never comes back.
    expect(tried().find((row) => row.whatIf === 'slow')?.trial).toBe(true)
    const others = tried().filter((row) => row.whatIf !== 'slow')
    const seen: boolean[] = []
    let first: ReturnType<typeof tried> | null = null
    const stop = useRun.subscribe((state) => {
      if (state.whatIf !== 'slow') return
      first ??= state.tried
      seen.push(state.tried.some((row) => 'trial' in row))
    })
    run().setWhatIf('slow')
    // No listener ever sees it on the stage beside a row that calls it a trial, and that write changes no other row.
    expect(seen.length).toBeGreaterThan(0)
    expect(seen).not.toContain(true)
    expect(others.length).toBeGreaterThan(0)
    for (const other of others) expect(first).toContain(other)
    moment()
    stop()
    expect(tried().map((row) => row.whatIf).sort()).toEqual([null, 'slow'].sort())
    expect(tried().some((row) => 'trial' in row)).toBe(false)
    // Run again on another ground, taken off and put back: it stays a what-if like any other.
    useDoc.getState().updateScenario(id, (draft) => {
      draft.changes = [{ target: { node: 'c' }, set: { takes: 50 } }]
    })
    moment()
    run().setWhatIf(null)
    run().setWhatIf('slow')
    moment()
    expect(tried().filter((row) => row.whatIf === 'slow')).toHaveLength(2)
    expect(tried().some((row) => 'trial' in row)).toBe(false)
  })

  it('a trial that is said before it goes on the stage, as after: its first time on the stage is its trial, the second is not', () => {
    stream()
    openView('simulate')
    noteTrial('fast')
    run().setWhatIf('fast')
    moment()
    expect(tried().find((row) => row.whatIf === 'fast')?.trial).toBe(true)
    // Another what-if takes the stage, as the next trial does, and then the first comes back: nobody took it out.
    run().setWhatIf('slow')
    moment()
    expect(tried().find((row) => row.whatIf === 'fast')?.trial).toBe(true)
    run().setWhatIf('fast')
    expect(tried().find((row) => row.whatIf === 'fast')).toBeDefined()
    expect(tried().some((row) => 'trial' in row)).toBe(false)
    // Said again, as a second "Prove it" would of a trial of its own, it is a trial again.
    noteTrial('fast')
    expect(tried().find((row) => row.whatIf === 'fast')?.trial).toBe(true)
  })

  it('another scenario taken in hand while a trial is on the stage: the what-if that stayed behind is no trial when it is put on the stage again', () => {
    const id = stream()
    const other = useDoc.getState().addScenario({ name: 'Another day', load: 'stream', clock: { day: 0, hour: 9, lasts: 3600, seed: 2 } })
    openView('simulate')
    run().setWhatIf('slow')
    noteTrial('slow')
    // The person takes the other scenario in hand before the trial's run stands: "Prove it" cannot take it out there.
    useUI.getState().setScenario(other)
    moment()
    expect(run().whatIf).toBeNull()
    expect(tried().some((row) => 'trial' in row)).toBe(false)
    useUI.getState().setScenario(id)
    moment()
    run().setWhatIf('slow')
    moment()
    expect(tried().map((row) => [row.whatIf, row.trial])).toEqual([
      ['slow', undefined],
      [null, undefined],
    ])
  })

  it('remembers the newest sixty-four trials that were said: an older one is a what-if like any other', () => {
    stream()
    openView('simulate')
    noteTrial('slow')
    for (let i = 0; i < 63; i++) noteTrial(`trial-${i}`)
    run().setWhatIf('slow')
    moment()
    expect(tried().find((row) => row.whatIf === 'slow')?.trial).toBe(true)
    // Sixty-four said after it, and "A fast agent" before them all.
    noteTrial('fast')
    for (let i = 0; i < 64; i++) noteTrial(`later-${i}`)
    run().setWhatIf('fast')
    moment()
    expect(tried().find((row) => row.whatIf === 'fast')).toBeDefined()
    expect(tried().find((row) => row.whatIf === 'fast')?.trial).toBeUndefined()
    // The row that was written while it was remembered keeps what it says.
    expect(tried().find((row) => row.whatIf === 'slow')?.trial).toBe(true)
  })

  it('another document forgets which what-ifs were trials: they were that document’s', () => {
    stream()
    openView('simulate')
    noteTrial('slow')
    useUI.getState().setFactoryView('build')
    useDoc.getState().setDocument(line())
    stream()
    openView('simulate')
    run().setWhatIf('slow')
    moment()
    expect(tried().map((row) => [row.whatIf, row.trial])).toEqual([
      ['slow', undefined],
      [null, undefined],
    ])
  })

  it('the scenario’s own changes are a row’s ground: the rows of the ground before stay', () => {
    const id = stream()
    openView('simulate')
    run().setWhatIf('slow')
    moment()
    expect(tried().map((row) => row.ground)).toEqual(['', ''])
    // "Keep this change and look for the next bottleneck": the what-if's changes become the scenario's own, and no what-if is on the stage.
    run().setWhatIf(null)
    useDoc.getState().updateScenario(id, (draft) => {
      draft.changes = [{ target: { node: 'd' }, set: { takes: 900 }, say: 'Review takes longer' }]
    })
    moment()
    const ground = groundOf(runtime.openScenario())
    expect(ground).toBe('[{"set":{"takes":900},"target":{"node":"d"}}]')
    expect(tried().map((row) => [row.name, row.ground])).toEqual([
      ['A slow review', ''],
      ['No what-if', ''],
      ['No what-if', ground],
    ])
    expect(tried()[2].summary.totals.leadTime?.typical).toBe(1200)
    // Compared with the factory as drawn: that record is "No what-if" on the ground as drawn, and takes that row's place.
    run().compare('asDrawn')
    expect(run().comparing?.run?.asDrawn).toBe(true)
    expect(tried().map((row) => [row.name, row.ground])).toEqual([
      ['A slow review', ''],
      ['No what-if', ground],
      ['No what-if', ''],
    ])
    expect(tried()[2].summary.asDrawn).toBe(true)
  })

  it('starts again the moment the drawing changes', () => {
    stream()
    openView('simulate')
    run().setWhatIf('slow')
    moment()
    expect(tried()).toHaveLength(2)
    useDoc.getState().updateNode('c', { factory: { takes: 50 } })
    expect(tried()).toEqual([])
    moment()
    expect(tried().map((row) => row.name)).toEqual(['A slow review', 'No what-if'])
    expect(tried()[0].summary.totals.leadTime?.typical).toBe(1050)
    // A shape that is only moved or renamed is no change of what a run depends on: the trail stays.
    const before = tried()
    useDoc.getState().updateNode('c', { label: 'Checks' })
    moment()
    expect(tried()).toBe(before)
  })

  it('a change and its undo are two changes: the trail begins again with the record that stands', () => {
    stream()
    openView('simulate')
    run().setWhatIf('slow')
    moment()
    run().setWhatIf(null)
    moment()
    const record = run().run
    expect(tried()).toHaveLength(2)
    useDoc.getState().updateNode('c', { factory: { takes: 50 } })
    expect(tried()).toEqual([])
    useDoc.getState().undo()
    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    expect(tried().map((row) => row.name)).toEqual(['No what-if'])
  })

  it('a change and its undo with a what-if on the stage: both records that are still held write their rows again (T9.4)', () => {
    stream()
    const read = vi.fn((record: FactoryRun): Constraint => named(record.whatIf ? 'b' : 'd'))
    handIn(read)
    openView('simulate')
    run().setWhatIf('slow')
    moment()
    idle()
    expect(tried().map((row) => [row.name, row.constraint?.at])).toEqual([
      ['A slow review', 'b'],
      ['No what-if', 'd'],
    ])
    const record = run().run
    const beside = run().comparing?.run
    const made = fake.calls.startSimulation
    const readings = read.mock.calls.length
    // What a person does in the Design tab, and Mod+Z before the run was worked out again.
    useDoc.getState().updateNode('c', { factory: { takes: 50 } })
    expect(tried()).toEqual([])
    useDoc.getState().undo()
    // Both records stand as they stood, and nothing was worked out or read for it…
    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    expect(run().comparing?.run).toBe(beside)
    expect(fake.calls.startSimulation).toBe(made)
    // …so both are rows again, the run's first, each with where its bottleneck was: the card's "was", the dock's
    // row "No what-if" and the comparison are one row.
    expect(tried().map((row) => [row.whatIf, row.name, row.summary.totals.leadTime?.typical, row.constraint?.at])).toEqual([
      ['slow', 'A slow review', 1200, 'b'],
      [null, 'No what-if', 600, 'd'],
    ])
    expect(tried()[1].summary.totals).toEqual(run().comparing?.summary.totals)
    moment()
    idle()
    expect(tried().map((row) => row.name)).toEqual(['A slow review', 'No what-if'])
    expect(fake.calls.startSimulation).toBe(made)
    expect(read).toHaveBeenCalledTimes(readings)
  })

  it('work sent by hand and taken back before the run is worked out again: both rows again, when the run stands again', () => {
    stream()
    openView('simulate')
    run().setWhatIf('fast')
    moment()
    const record = run().run
    const beside = run().comparing?.run
    const made = fake.calls.startSimulation
    run().sendOne('a')
    expect(run().status).toBe('old')
    expect(tried()).toEqual([])
    run().clearExtra()
    moment()
    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    expect(run().comparing?.run).toBe(beside)
    expect(fake.calls.startSimulation).toBe(made)
    expect(tried().map((row) => [row.whatIf, row.name])).toEqual([
      ['fast', 'A fast agent'],
      [null, 'No what-if'],
    ])
  })

  it('a record beside the run that is of what its what-if said before writes no row when the run stands again', () => {
    const id = stream()
    openView('simulate')
    run().setWhatIf('slow')
    moment()
    run().compare({ whatIf: 'fast' })
    expect(tried().map((row) => [row.name, row.summary.totals.leadTime?.typical])).toEqual([
      ['A slow review', 1200],
      ['No what-if', 600],
      ['A fast agent', 510],
    ])
    const stale = run().comparing?.run
    // The what-if the run is compared with is edited: the record beside the run is worked out again a moment from now.
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs![1].changes = [{ target: { node: 'b' }, set: { takes: 20 } }]
    })
    expect(run().comparing?.run).toBe(stale)
    // Before that moment the drawing is changed and the change taken back: the trail starts again, the run stands again.
    useDoc.getState().updateNode('c', { factory: { takes: 50 } })
    useDoc.getState().undo()
    expect(run().status).toBe('ready')
    expect(run().comparing?.run).toBe(stale)
    // The record beside the run is still the one of 10 s: it is no run of this what-if now, and writes no row.
    expect(tried().map((row) => row.name)).toEqual(['A slow review'])
    moment()
    expect(run().comparing?.run).not.toBe(stale)
    expect(tried().map((row) => [row.name, row.summary.totals.leadTime?.typical])).toEqual([
      ['A slow review', 1200],
      ['A fast agent', 520],
    ])
  })

  it('starts again with another scenario in hand, with other luck and when work is sent by hand; not when words change', () => {
    const id = stream()
    openView('simulate')
    run().setWhatIf('slow')
    moment()
    expect(tried()).toHaveLength(2)
    // Words: a what-if renamed, the scenario renamed. No run is made again, the rows stay, and say the name as it is.
    const made = fake.calls.startSimulation
    useDoc.getState().updateScenario(id, (draft) => {
      draft.name = 'A busy week'
      draft.whatIfs![0].name = 'A very slow review'
    })
    moment()
    expect(fake.calls.startSimulation).toBe(made)
    expect(tried().map((row) => row.name)).toEqual(['A very slow review', 'No what-if'])
    // What the scenario expects changes no number of a run: the rows of before stay until their runs are made again.
    useDoc.getState().updateScenario(id, (draft) => {
      draft.expects = [{ measure: 'done', is: 'over', value: 1 }]
    })
    expect(tried()).toHaveLength(2)
    moment()
    expect(tried().map((row) => row.name)).toEqual(['A very slow review', 'No what-if'])
    // Other luck: the rows before were of another run of the dice.
    run().rerun({ reseed: true })
    expect(tried().map((row) => row.name)).toEqual(['A very slow review', 'No what-if'])
    expect(new Set(tried().map((row) => row.summary.seed))).toEqual(new Set([run().run?.seed]))
    // Work sent by hand: the load is another.
    run().setWhatIf(null)
    moment()
    run().sendOne('a')
    expect(tried()).toEqual([])
    moment()
    expect(tried().map((row) => row.name)).toEqual(['No what-if'])
    expect(tried()[0].summary.totals.started).toBe(2)
    // Another scenario in hand.
    const other = useDoc.getState().addScenario({ name: 'Another week', load: 'stream' })
    useUI.getState().setScenario(other)
    expect(tried()).toEqual([])
    moment()
    expect(tried().map((row) => row.summary.scenarioId)).toEqual([other])
  })

  it('holds thirty-two rows at the most: the oldest goes', () => {
    const id = stream()
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = Array.from({ length: 24 }, (_, n) => ({ id: `w${n}`, name: `What-if ${n}`, changes: [{ target: { node: 'c' as const }, set: { takes: n + 1 } }] }))
    })
    openView('simulate')
    run().compare(null)
    for (let n = 0; n < 24; n++) {
      run().setWhatIf(`w${n}`)
      moment()
    }
    expect(tried()).toHaveLength(25)
    // A second ground: twenty-four more rows would make forty-nine.
    useDoc.getState().updateScenario(id, (draft) => {
      draft.changes = [{ target: { node: 'd' }, set: { takes: 30 } }]
    })
    moment()
    for (let n = 0; n < 24; n++) {
      run().setWhatIf(`w${n}`)
      moment()
    }
    expect(tried()).toHaveLength(32)
    // The newest last: the last what-if that was run, then the record that was worked out beside it.
    expect(tried().at(-2)?.whatIf).toBe('w23')
    expect(tried().at(-1)?.whatIf).toBeNull()
    expect(tried().at(-1)?.ground).not.toBe('')
    // The oldest gone: of the first ground the seven newest rows are left.
    expect(tried().filter((row) => row.ground !== '')).toHaveLength(25)
    expect(tried().filter((row) => row.ground === '').map((row) => row.whatIf)).toEqual(['w18', 'w19', 'w20', 'w21', 'w22', 'w23', null])
  })

  it('a row gets the bottleneck of its record in idle time, also when the record has left the stage meanwhile', () => {
    stream()
    const read = vi.fn((record: FactoryRun): Constraint => named(record.whatIf ? 'b' : 'd'))
    handIn(read)
    openView('simulate')
    run().setWhatIf('slow')
    moment()
    // Three whole records were held: no what-if on the stage, the what-if, and no what-if beside it.
    expect(tried().map((row) => row.constraint)).toEqual([null, null])
    const withWhatIf = run().run
    // The what-if goes off again before any idle time came: its record leaves the stage.
    run().setWhatIf(null)
    moment()
    expect(run().run).not.toBe(withWhatIf)
    expect(read).not.toHaveBeenCalled()
    // The record the stage reads first, in one idle period: the card waits for it.
    idleOnce()
    expect(read).toHaveBeenCalledTimes(1)
    expect(read.mock.calls[0][0]).toBe(run().run)
    expect(run().constraint?.at).toBe('d')
    expect(tried().map((row) => [row.name, row.constraint?.at])).toEqual([
      ['A slow review', undefined],
      ['No what-if', 'd'],
    ])
    idle()
    // Then the what-if's record, which is on no stage any more. The two records of "No what-if" whose row a newer
    // record took are nobody's to read: two readings in all for four records.
    expect(read.mock.calls.map(([record]) => record.whatIf?.id ?? null)).toEqual([null, 'slow'])
    expect(read.mock.calls[1][0]).toBe(withWhatIf)
    expect(tried().map((row) => [row.name, row.constraint?.at])).toEqual([
      ['A slow review', 'b'],
      ['No what-if', 'd'],
    ])
    expect(run().constraint?.at).toBe('d')
    expect(idleAsked).toEqual([])
  })

  it('"No what-if" beside a what-if that was just added to the scenario (a Try, a trial) is the same run: its row keeps where its bottleneck was, and it is not read again', () => {
    const id = stream()
    const read = vi.fn((record: FactoryRun): Constraint => named(record.whatIf ? 'b' : 'd'))
    handIn(read)
    openView('simulate')
    idle()
    const first = run().run
    const none = tried()[0]
    expect(none.constraint?.at).toBe('d')
    // The row "No what-if" at every write of the store from here on.
    const seen: Array<Constraint | null | undefined> = []
    const stop = useRun.subscribe((now) => {
      seen.push(now.tried.find((row) => row.whatIf === null)?.constraint)
    })
    // What a Try does: a what-if of its own in the scenario, and on the stage.
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs?.push({ id: 'tried', name: 'Open when work is waiting', changes: [{ target: { node: 'd' }, set: { takes: 100 } }] })
    })
    run().setWhatIf('tried')
    moment()
    stop()
    // The record beside the what-if is another record with another id (for the engine, the scenario is another)…
    const beside = run().comparing?.run
    expect(beside).not.toBe(first)
    expect(beside?.id).not.toBe(first?.id)
    expect(tried().map((row) => row.name)).toEqual(['Open when work is waiting', 'No what-if'])
    // …and the same run: at no write was its row without where the bottleneck was in that run.
    expect(seen.length).toBeGreaterThan(1)
    expect(seen.every((constraint) => constraint === none.constraint)).toBe(true)
    idle()
    // Only the what-if's record is read: two readings for three records.
    expect(read.mock.calls.map(([record]) => record.whatIf?.id ?? null)).toEqual([null, 'tried'])
    // The Try undone: "No what-if" is on the stage again, a third record of the same run, and its bottleneck comes
    // with it in the same write, before any idle time.
    useDoc.getState().undo()
    moment()
    expect(run().whatIf).toBeNull()
    expect(run().run).not.toBe(first)
    expect(run().run).not.toBe(beside)
    expect(run().constraint).toBe(none.constraint)
    expect(idleAsked).toEqual([])
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('a what-if whose changes are edited is another run: its row is written unread and read again', () => {
    const id = stream()
    const read = vi.fn((record: FactoryRun): Constraint => named(record.whatIf ? 'b' : 'd'))
    handIn(read)
    openView('simulate')
    run().setWhatIf('slow')
    moment()
    idle()
    expect(read).toHaveBeenCalledTimes(2)
    const before = tried().find((row) => row.whatIf === 'slow')
    expect(before?.constraint?.at).toBe('b')
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs![0].changes = [{ target: { node: 'd' }, set: { takes: 1200 } }]
    })
    moment()
    const after = tried().find((row) => row.whatIf === 'slow')
    expect(after?.summary.totals.leadTime?.typical).toBe(1500)
    expect(after?.constraint).toBeNull()
    expect(run().constraint).toBeNull()
    idle()
    // The what-if's new record is read; "No what-if" beside it is the run it was, and is not.
    expect(read).toHaveBeenCalledTimes(3)
    expect(read.mock.calls[2][0]).toBe(run().run)
    expect(tried().find((row) => row.whatIf === 'slow')?.constraint?.at).toBe('b')
    expect(tried().find((row) => row.whatIf === null)?.constraint?.at).toBe('d')
  })

  it('a row says the one shape its what-if changes, where it changes exactly one', () => {
    const id = stream()
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs?.push(
        { id: 'twice', name: 'Review twice', changes: [{ target: { node: 'd' }, set: { takes: 100 } }, { target: { node: 'd' }, set: { takes: 150 }, say: 'And once more' }] },
        { id: 'both', name: 'Agent and review', changes: [{ target: { node: 'b' }, set: { takes: 10 } }, { target: { node: 'd' }, set: { takes: 100 } }] },
        { id: 'edge', name: 'A connector', changes: [{ target: { edge: 'cd' }, set: {} }] },
        { id: 'kind', name: 'Every agent', changes: [{ target: { concept: 'agent' }, set: { takes: 10 } }] },
        { id: 'gone', name: 'A shape that is not there', changes: [{ target: { node: 'nowhere' }, set: { takes: 10 } }] },
        { id: 'empty', name: 'Nothing', changes: [] },
      )
    })
    openView('simulate')
    for (const whatIf of ['slow', 'fast', 'twice', 'both', 'edge', 'kind', 'gone', 'empty']) {
      run().setWhatIf(whatIf)
      moment()
    }
    const at = Object.fromEntries(tried().map((row) => [row.name, row.at]))
    expect(at).toEqual({
      'A slow review': 'd',
      'A fast agent': 'b',
      'Review twice': 'd',
      'Agent and review': undefined,
      'A connector': undefined,
      'Every agent': undefined,
      'A shape that is not there': undefined,
      Nothing: undefined,
      'No what-if': undefined,
    })
    // Absent, not undefined: a row is plain data.
    expect(Object.keys(tried().find((row) => row.whatIf === null) ?? {})).not.toContain('at')
    expect(Object.keys(tried().find((row) => row.whatIf === 'slow') ?? {})).toContain('at')
  })

  it('a run of an inner diagram alone writes no row, and its bottleneck is read on its own graph', () => {
    // No work reaches the diagram inside the agent: opened, it is run alone, as if it were the main one (I7).
    fake.goesInside = false
    const docStore = useDoc.getState()
    docStore.createSubDiagram('b')
    docStore.enterDiagram('b')
    const layerId = useDoc.getState().doc.layers[0].id
    docStore.addNode({ id: 'x', label: 'Inbox', layerId })
    docStore.addNode({ id: 'y', label: 'Clerk', layerId })
    docStore.addEdge({ id: 'xy', source: 'x', target: 'y' })
    docStore.exitDiagram()
    stream()
    const read = vi.fn((_record: FactoryRun, graph: { stations: ReadonlyMap<string, unknown> }): Constraint => named([...graph.stations.keys()].sort().join(',')))
    handIn(read as unknown as (run: FactoryRun) => Constraint)
    openView('simulate')
    idle()
    const whole = run().run
    expect(run().alone).toBe(false)
    expect(tried().map((row) => row.name)).toEqual(['No what-if'])
    const rows = tried()
    const ofWhole = run().constraint
    expect(ofWhole?.at).toContain('a,')
    useDoc.getState().enterDiagram('b')
    expect(run().alone).toBe(true)
    expect(run().run).not.toBe(whole)
    expect(run().run?.part).toBe('load')
    // Another run than the whole document's (2.5): it is no row of the trail, and the rows that are there stay.
    expect(tried()).toBe(rows)
    // The verdict and the card speak of this run: its bottleneck is read, of this record, on the diagram's own graph.
    expect(run().constraint).toBeNull()
    idle()
    expect(read).toHaveBeenCalledTimes(2)
    expect(read.mock.calls[1][0]).toBe(run().run)
    expect(run().constraint?.at).toBe('x,y')
    expect(tried()).toBe(rows)
    // Back outside the whole document's run is made again, and takes its row's place.
    useDoc.getState().exitDiagram()
    expect(run().alone).toBe(false)
    idle()
    expect(tried().map((row) => row.name)).toEqual(['No what-if'])
    expect(run().constraint?.at).toBe(ofWhole?.at)
  })

  it('a kept run the run is compared with writes no row: it is a run of another time', () => {
    stream()
    openView('simulate')
    run().keep('Before')
    const kept = useDoc.getState().doc.factory?.kept ?? []
    expect(kept).toHaveLength(1)
    run().setWhatIf('slow')
    moment()
    const rows = tried()
    expect(rows.map((row) => row.name)).toEqual(['A slow review', 'No what-if'])
    run().compare({ kept: kept[0].id })
    for (let i = 0; i < 200 && run().comparing?.run === null; i++) advancePlayback(FRAME)
    // The kept run is worked out again and stands whole beside the run on the stage…
    expect(run().comparing).toMatchObject({ what: 'kept' })
    expect(run().comparing?.summary.id).toBe(kept[0].id)
    expect(run().comparing?.run?.part).toBe('load')
    // …and the trail is as it was: the row "No what-if" is still the record's that was worked out for this session.
    expect(tried()).toBe(rows)
    expect(tried().some((row) => row.summary.id === kept[0].id)).toBe(false)
  })

  it('a lead writes no row, whatever is on the stage beside it', () => {
    stream()
    openView('build')
    run().play()
    expect(run().run?.part).toBe('lead')
    run().setWhatIf('slow')
    moment()
    expect(run().comparing?.run?.part).toBe('lead')
    expect(tried()).toEqual([])
  })

  it('keeps the record on the stage and the trail as they are when room is laid under a layer of the drawing', () => {
    useDoc.getState().addLayer()
    const upper = useDoc.getState().doc.layers[1].id
    stream()
    openView('simulate')
    idle()
    const [record, trail] = [run().run, tried()]
    expect(run().status).toBe('ready')
    expect(trail).toHaveLength(1)

    for (let gap = 10; gap <= 100; gap += 10) {
      const before = useDoc.getState().doc
      const laid = withStageGaps(before, { [upper]: gap })
      expect(laid).not.toBe(before)
      expect(stageGapsOf(laid)[upper]).toBe(gap)
      expect(sameDrawing(laid, before)).toBe(true)
      useDoc.getState().setLayerGap(upper, gap)
      moment()
      idle()
    }

    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    expect(tried()).toBe(trail)
  })
})

describe('what the strip is handed for the lead’s waits (chipWaits)', () => {
  /** The chip's words with what the store holds and what `chipWaits` hands in, as the shell's `RunChip` asks them. */
  function chip() {
    const state = run()
    return chipWords({ run: state.run, status: state.status, graph: runtime.factoryGraph(), scenario: runtime.openScenario(), part: state.part, advice: [], whatIf: null, alone: state.alone, lastChange: null, now: 0, ...chipWaits() })
  }

  it('hands nothing in unless a whole run of the lead is on the stage', () => {
    stream()
    expect(chipWaits()).toEqual({})
    openView('simulate')
    expect(run().run?.part).toBe('load')
    expect(chipWaits()).toEqual({})
    expect(waits.asked.held).toEqual([])
    expect(runtime.chipWaits).toBe(chipWaits)
  })

  it('the lead met waits: how long it stood still in all, of its whole time, and the shape it waited for longest', () => {
    stream()
    // In line at CI for Review from 100 s to 350 s; held at the agent on a timer from 0 s to 60 s; and a part of
    // it at CI again from 300 s to 400 s, for Review too: 60 s + 300 s, the overlap counted once.
    waits.held = [waitAt('c', 'd', 100, 350), waitAt('c', 'd', 300, 400), waitAt('b', null, 0, 60)]
    openView('build')
    run().play()
    const says = chipWaits()
    expect(says).toEqual({ waited: { time: 360, of: 600, longest: 'Review' } })
    // Every wait of the lead's own piece of work was asked for, of the record on the stage.
    expect(waits.asked.held).toHaveLength(1)
    expect(waits.asked.held[0].run).toBe(run().run)
    expect(waits.asked.held[0].caseId).toBe(1)
    expect(waits.asked.held[0].n).toBeGreaterThanOrEqual(100)
    // The same answer, and nothing asked again, while the record is the same.
    expect(chipWaits()).toBe(says)
    run().stepForward()
    expect(chipWaits()).toBe(says)
    expect(waits.asked.held).toHaveLength(1)
    expect(chip().waits).toBe('It waited 6 min of its 10, longest for Review.')
    expect(chip().button).toBeUndefined()
  })

  it('“longest for” is the shape the lead waited for longest in all, not the one of its longest single wait', () => {
    stream()
    // The longest first, as the reader lists them: 200 s held at the agent (for nobody: where it stood), then
    // twice 150 s in line at CI for Review. For Review it waited 300 s in all.
    waits.held = [waitAt('b', null, 0, 200), waitAt('c', 'd', 200, 350), waitAt('c', 'd', 400, 550)]
    openView('build')
    run().play()
    expect(chipWaits()).toEqual({ waited: { time: 500, of: 600, longest: 'Review' } })
    expect(chip().waits).toBe('It waited 8.3 min of its 10, longest for Review.')
  })

  it('a wait that is still open when the run ends lasts to the end of the piece of work; one with no end names where it stood', () => {
    stream()
    waits.held = [waitAt('b', null, 500, null)]
    openView('build')
    run().play()
    expect(chipWaits()).toEqual({ waited: { time: 100, of: 600, longest: 'Agent' } })
  })

  it('the lead met no wait and the scenario has no load: nothing held it, and no stream is said', () => {
    const id = useDoc.getState().addScenario({ name: 'One piece of work' })
    useUI.getState().setScenario(id)
    openView('build')
    run().play()
    expect(run().run?.part).toBe('lead')
    expect(chipWaits()).toEqual({ waited: { time: 0, of: 600, longest: '' } })
    expect(waits.asked.at).toEqual([])
    expect(chip().waits).toBe('Nothing held this piece of work up.')
    expect(chip().button?.label).toBe(KEEP_ARRIVING_TITLE)
  })

  it('the lead met no wait and no record of the load is held: "notRun", and no run is worked out for it', () => {
    stream()
    openView('build')
    run().play()
    const made = fake.calls.startSimulation
    expect(chipWaits()).toEqual({ waited: { time: 0, of: 600, longest: '' }, stream: 'notRun' })
    expect(fake.calls.startSimulation).toBe(made)
    expect(waits.asked.at).toEqual([])
    expect(chip().waits).toBe('Nothing held this piece of work up.')
    expect(chip().button).toEqual({ label: PLAY_ALL_TITLE, command: 'factory.stream' })
  })

  it('the lead met no wait and the load’s record is held: where the whole stream waits, read at the end of that record', () => {
    stream()
    openView('simulate')
    const load = run().run
    openView('build')
    moment()
    expect(run().run?.part).toBe('lead')
    waits.stops = [stopAt('b', 186), stopAt('d', 403), stopAt('c', 0)]
    const made = fake.calls.startSimulation
    expect(chipWaits()).toEqual({ waited: { time: 0, of: 600, longest: '' }, stream: { waits: 403, at: 'Review' } })
    expect(fake.calls.startSimulation).toBe(made)
    // Asked of the load's record, at its end, for the main diagram (no bottleneck is named: nothing was handed in).
    expect(waits.asked.at).toHaveLength(1)
    expect(waits.asked.at[0].run).toBe(load)
    expect(waits.asked.at[0].time).toBe(load?.ended)
    expect(waits.asked.at[0].opts).toBeUndefined()
    expect(chip().waits).toBe('With all the work 403 wait at Review.')
    expect(chip().button).toEqual({ label: PLAY_ALL_TITLE, command: 'factory.stream' })
    // An edit drops the record that was put aside: no record of the load is held, and none is worked out for it.
    useDoc.getState().updateNode('c', { factory: { takes: 50 } })
    moment()
    expect(run().run?.part).toBe('lead')
    expect(chipWaits().stream).toBe('notRun')
    expect(waits.asked.at).toHaveLength(1)
  })

  it('says the number the sign and the legend say: all the work that stands still for the shape, where the reader hands it on', () => {
    stream()
    openView('simulate')
    openView('build')
    moment()
    // Reviewers: 391 have waited long enough to be told, 403 stand still. The agent: 395 told and standing.
    waits.stops = [stopAt('b', 395), stopAt('d', 391, 403)]
    expect(chipWaits().stream).toEqual({ waits: 403, at: 'Review' })
    expect(chip().waits).toBe('With all the work 403 wait at Review.')
  })

  it('the load’s record is held and nothing waits in it at that moment: only what is true of this piece of work is said', () => {
    stream()
    openView('simulate')
    openView('build')
    moment()
    waits.stops = [stopAt('c', 0)]
    expect(chipWaits()).toEqual({ waited: { time: 0, of: 600, longest: '' }, stream: 'notRun' })
    expect(waits.asked.at).toHaveLength(1)
    expect(chip().waits).toBe('Nothing held this piece of work up.')
  })

  it('where a bottleneck is named the stream is read at its worst moment and at its shape; until it is read, "notRun"', () => {
    stream()
    handIn(() => named('b', 250))
    openView('simulate')
    const load = run().run
    openView('build')
    moment()
    waits.stops = [stopAt('b', 186), stopAt('d', 403)]
    // The load's record is held and its bottleneck has not been read yet.
    expect(run().constraint).toBeNull()
    expect(chipWaits().stream).toBe('notRun')
    expect(waits.asked.at).toEqual([])
    idle()
    expect(run().constraint?.at).toBe('b')
    expect(chipWaits()).toEqual({ waited: { time: 0, of: 600, longest: '' }, stream: { waits: 186, at: 'Agent' } })
    expect(waits.asked.at).toHaveLength(1)
    expect(waits.asked.at[0].run).toBe(load)
    expect(waits.asked.at[0].time).toBe(250)
    // The bottleneck holds nothing up at that moment: the shape that holds most.
    waits.stops = [stopAt('d', 12)]
    handIn(() => named('b', 100))
    idle()
    expect(chipWaits().stream).toEqual({ waits: 12, at: 'Review' })
    expect(waits.asked.at.at(-1)?.time).toBe(100)
  })

  it('a budget that is spent holds nothing: the strip never says that work waits at the shape that holds it (T2.1, T2.3)', () => {
    stream()
    // The bottleneck is the shape that holds the budget (row 4 of T4.1). Its stop counts the work that ended over
    // budget, 38 pieces of it: none of them stands still.
    const spent: Stop = { ...stopAt('d', 38, 38), cause: 'budget' }
    handIn(() => named('d', 250))
    openView('simulate')
    openView('build')
    moment()
    idle()
    expect(run().constraint?.at).toBe('d')
    // What does stand still at that moment is said instead: here one piece of work at CI.
    waits.stops = [spent, stopAt('c', 1)]
    expect(chipWaits().stream).toEqual({ waits: 1, at: 'CI' })
    expect(chip().waits).toBe('With all the work 1 waits at CI.')
    expect(waits.asked.at.at(-1)?.time).toBe(250)
    // Nothing else stands still: only what is true of this piece of work is said, and the button stays.
    waits.stops = [spent]
    handIn(() => named('d', 100))
    idle()
    expect(chipWaits().stream).toBe('notRun')
    expect(chip().waits).toBe('Nothing held this piece of work up.')
    expect(chip().button).toEqual({ label: PLAY_ALL_TITLE, command: 'factory.stream' })
  })

  it('names a shape as the drawing calls it now: a rename after the run is said at once, by the same record', () => {
    stream()
    waits.held = [waitAt('c', 'd', 100, 350)]
    openView('build')
    run().play()
    const record = run().run
    const says = chipWaits()
    expect(says.waited?.longest).toBe('Review')
    // Words alone: the record stays, and the strip names the shape as it is called beside it.
    useDoc.getState().updateNode('d', { label: 'Night review' })
    expect(run().run).toBe(record)
    const renamed = chipWaits()
    expect(renamed).toEqual({ waited: { time: 250, of: 600, longest: 'Night review' } })
    expect(chip().waits).toBe('It waited 4.2 min of its 10, longest for Night review.')
    // Another shape renamed: asked again, it says the same, and is the same object.
    useDoc.getState().updateNode('b', { label: 'Coder' })
    expect(chipWaits()).toBe(renamed)
    // The stream's shape too, from the load's record that is put aside (worked out a moment after Simulate opens).
    waits.held = []
    openView('simulate')
    moment()
    expect(run().run?.part).toBe('load')
    openView('build')
    moment()
    expect(run().run).toBe(record)
    waits.stops = [stopAt('d', 403)]
    expect(chipWaits().stream).toEqual({ waits: 403, at: 'Night review' })
    useDoc.getState().updateNode('d', { label: 'Reviewers' })
    expect(chipWaits().stream).toEqual({ waits: 403, at: 'Reviewers' })
    expect(chip().waits).toBe('With all the work 403 wait at Reviewers.')
  })

  it('with no bottleneck named, the shape that holds most is never a budget’s either', () => {
    stream()
    openView('simulate')
    openView('build')
    moment()
    waits.stops = [{ ...stopAt('d', 38), cause: 'budget' }, stopAt('b', 3)]
    expect(chipWaits().stream).toEqual({ waits: 3, at: 'Agent' })
  })
})
