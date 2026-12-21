// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { selectedByGoing } from '../../../commands/selectedByGoing'
import { playhead, REDO_DELAY, useRun } from '../../../factory'
import { fixesFor } from '../../../factory/advice'
import { batchWithInbox, ticketToPr } from '../../../factory/engine/testcases'
import type { CaseSpec } from '../../../factory/engine/testcases'
import { DAY, factoryDoc, HOUR } from '../../../factory/engine/testkit'
import { findingsOf as sharedFindingsOf } from '../../../factory/findings'
import type { RunFinding } from '../../../factory/findings'
import { traceText } from '../../../factory/observe'
import { LOOK_ORDER, LOOKS } from '../../../factory/observe/looks'
import { visitsAt } from '../../../factory/observe/shape'
import type { TraceRow } from '../../../factory/observe/trace'
import { workRowId } from '../../../factory/observe/trace'
import type { ArchDocument } from '../../../model/types'
import { bridge } from '../../../scene/bridge'
import type { CameraApi } from '../../../scene/bridge'
import { useDoc } from '../../../store/docStore'
import { startShell } from '../../../store/shellChoice'
import { useUI } from '../../../store/uiStore'
import {
  allWork,
  canShow,
  clearNarrowing,
  closePicked,
  copyTrace,
  findingToFix,
  fixFinding,
  fixOf,
  focusRows,
  followVisit,
  followWork,
  goToTrace,
  movePick,
  nextBars,
  nextLook,
  openPicked,
  openTrace,
  pick,
  setBars,
  setLook,
  setOrder,
  showFinding,
  showOnDiagram,
  showProperties,
  stepProblem,
  stepWork,
  toggleCaptions,
  toggleFold,
  toggleRow,
} from './actions'
import { caseInHand, findings, listedWork, listing, orderCases, pickedRow, problems, reading, rowIsOpen, startReading, traceOfCase } from './reading'
import type { WorthALook } from './reading'
import { observeStart } from './start'
import { useObserve } from './store'
import { plant } from './testkit'

/*
 * What each command, key and click of the Observe view does (actions.ts), on the real engine, the real stores
 * and the real functions of src/factory/observe.
 */

vi.setConfig({ testTimeout: 60_000 })

/* The trace as text is the pure half's (`traceText` of src/factory/observe, 11.9): used as it is, and watched. */
vi.mock('../../../factory/observe', async (original) => {
  const actual = await original<typeof import('../../../factory/observe')>()
  return { ...actual, traceText: vi.fn(actual.traceText) }
})
/** What the trace as text was last asked for: the run, its graph, its reader, and the piece of work (null: all work). */
function lastText(): unknown[] | undefined {
  return vi.mocked(traceText).mock.lastCall as unknown[] | undefined
}
/* The shared findings (src/factory/findings) answer as they are; a test may have them say something of its own. */
vi.mock('../../../factory/findings', async (original) => {
  const actual = await original<typeof import('../../../factory/findings')>()
  return { ...actual, findingsOf: vi.fn(actual.findingsOf) }
})
/* Advice's fixes are the real ones; one test has it offer a fix of its own, inside a shape. */
vi.mock('../../../factory/advice', async (original) => {
  const actual = await original<typeof import('../../../factory/advice')>()
  return { ...actual, fixesFor: vi.fn(actual.fixesFor) }
})

const observe = () => useObserve.getState()
const run = () => useRun.getState()
const ui = () => useUI.getState()

/** Puts the small factory on the stage with Observe open, works a run out and starts the view's reading. */
function stage(scenario: 'hour' | 'one', doc: ArchDocument = plant()): void {
  useDoc.getState().setDocument(doc)
  if (scenario === 'hour') useDoc.getState().addScenario({ name: 'An hour', load: 'stream', clock: { day: 0, hour: 9, lasts: 3600, seed: 1 } })
  // The one built-in scenario is a working day's stream: a run of one piece of work is a scenario of the document's own.
  else useDoc.getState().addScenario({ name: 'One piece of work' })
  run().rerun()
  stop = startReading()
}

/** The row at a shape among those that are listed. */
function listedAt(station: string): TraceRow {
  const row = listing()!.rows.find((candidate) => candidate.station === station)
  if (!row) throw new Error(`no listed row at ${station}`)
  return row
}

const pose = { position: { x: 0, y: 10, z: 10 }, target: { x: 0, y: 0, z: 0 }, zoom: 1 }

function fakeCamera() {
  return {
    setView: vi.fn(),
    fit: vi.fn(),
    zoomBy: vi.fn(),
    panBy: vi.fn(),
    orbitBy: vi.fn(),
    getPose: vi.fn(() => pose),
    setPose: vi.fn(async () => {}),
    setInputEnabled: vi.fn(),
    getZoomPercent: vi.fn(() => 100),
  }
}

let stop: (() => void) | null = null
let camera: ReturnType<typeof fakeCamera>

/** Lets what an action started come to its end: the timers of a diagram that opens or closes are run as they are set. */
async function settled<T>(promise: Promise<T>): Promise<T> {
  let done = false
  void promise.then(
    () => (done = true),
    () => (done = true),
  )
  for (let tries = 0; !done && tries < 400; tries++) await vi.advanceTimersByTimeAsync(25)
  return promise
}

beforeAll(async () => {
  // "Show on the diagram" loads this when it first has a diagram to open: here it is loaded before the clock is faked.
  await import('../../../scene/diagramTransition')
})

beforeEach(() => {
  vi.useFakeTimers()
  camera = fakeCamera()
  bridge.camera = camera as unknown as CameraApi
  useUI.setState({
    appMode: 'factory',
    factoryView: 'observe',
    scenarioId: null,
    toasts: [],
    selection: { nodeIds: [], edgeIds: [] },
    shownNodeIds: null,
    sidePanel: 'view',
    diagramTransition: null,
    lens: { build: 'setup', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' },
    dock: { build: { open: false, height: 240 }, story: { open: false, height: 240 }, simulate: { open: false, height: 240 }, observe: { open: false, height: 240 }, bottleneck: { open: false, height: 240 }, movie: { open: false, height: 240 }, phases: { open: false, height: 240 } },
  })
  useDoc.getState().setDocument(factoryDoc([], []))
  // Everything a scenario sends, as the store starts: a scenario of one piece of work leaves the lead on the stage (5.3).
  useRun.setState({ part: 'load' })
  useObserve.setState(observeStart(), true)
})

afterEach(() => {
  stop?.()
  stop = null
  bridge.camera = null
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('pick', () => {
  it('pauses a run that plays, follows the piece of work, sends the playhead to where the row begins, and leaves the selection and the camera alone', () => {
    stage('hour')
    const work = reading()!.work[2]
    run().follow(work.case)
    ui().select({ nodeIds: ['prod'] })
    const selection = ui().selection
    const ci = listedAt('ci')
    run().seek(10)
    run().play()
    expect(run().playing).toBe(true)
    useObserve.setState({ detail: 'selection' })
    pick({ case: work.case, row: ci.id })
    expect(run().playing).toBe(false)
    expect(run().followCase).toBe(work.case)
    expect(run().time).toBe(ci.start)
    expect(playhead().time).toBe(ci.start)
    expect(observe().picked).toEqual({ case: work.case, row: ci.id })
    expect(observe().detail).toBe('row')
    expect(pickedRow()).toBe(ci)
    expect(ui().selection).toBe(selection)
    for (const call of Object.values(camera)) expect(call).not.toHaveBeenCalled()
  })

  it('in the list picks the piece of work’s own row, follows it, and the list stays', () => {
    stage('hour')
    const work = listing()!.work[1]
    pick({ case: work.case, row: workRowId(work.case) })
    expect(observe()).toMatchObject({ scope: 'all', picked: { case: work.case, row: workRowId(work.case) }, detail: 'row' })
    expect(run().followCase).toBe(work.case)
    expect(caseInHand()).toBe(work.case)
    expect(run().time).toBe(work.born)
    expect(listing()!.scope).toBe('all')
    // A row of its trace picked while the list is shown is still the piece of work in the list.
    const visit = [...traceOfCase(work.case)!.rows.values()].find((row) => row.station === 'coder')!
    pick({ case: work.case, row: visit.id })
    expect(observe().picked).toEqual({ case: work.case, row: workRowId(work.case) })
    expect(run().time).toBe(visit.start)
  })

  it('picks nothing with null, and changes nothing for a row the run does not have', () => {
    stage('hour')
    const work = listing()!.work[0]
    pick({ case: work.case, row: workRowId(work.case) })
    const before = observe()
    pick({ case: work.case, row: 'v999:nowhere:1' })
    pick({ case: 987654, row: 'c987654' })
    expect(observe()).toBe(before)
    pick(null)
    expect(observe().picked).toBeNull()
    expect(run().followCase).toBe(work.case)
  })

  it('finds the row again when the pick itself makes an old run be worked out', () => {
    stage('hour')
    const work = reading()!.work[1]
    openTrace(work.case)
    const ci = listedAt('ci')
    const first = run().run
    useDoc.getState().updateNode('coder', { factory: { takes: 200 } })
    expect(run().status).toBe('old')
    // The seek of a pick works the run out there and then, before the 250 ms are over.
    pick({ case: work.case, row: ci.id })
    expect(run().run).not.toBe(first)
    expect(run().status).toBe('ready')
    const again = reading()!.work.find((candidate) => candidate.number === work.number)!
    expect(observe().picked?.case).toBe(again.case)
    expect(pickedRow()?.station).toBe('ci')
    expect(run().time).toBe(pickedRow()!.start)
    // The coding agent now takes 100 s less, so CI begins that much sooner.
    expect(pickedRow()!.start).toBeCloseTo(ci.start - 100, 6)
    expect(run().followCase).toBe(again.case)
  })
})

describe('followWork', () => {
  it('is the one place that follows, and asks the runtime not to hold the camera on the work', () => {
    stage('hour')
    const follow = vi.fn(run().follow)
    useRun.setState({ follow })
    const work = reading()!.work[3]
    followWork(work.case)
    expect(follow).toHaveBeenCalledTimes(1)
    expect(follow).toHaveBeenLastCalledWith(work.case, { camera: false })
    expect(run().followCase).toBe(work.case)
    // In the list the picked row goes with it, and the list stays.
    expect(observe()).toMatchObject({ scope: 'all', picked: { case: work.case, row: workRowId(work.case) } })
    followWork(work.case)
    expect(follow).toHaveBeenCalledTimes(1)
    followWork(null)
    expect(follow).toHaveBeenLastCalledWith(null, { camera: false })
    expect(run().followCase).toBeNull()
    expect(observe()).toMatchObject({ scope: 'all', picked: { case: work.case, row: workRowId(work.case) } })
    followWork(987654)
    expect(follow).toHaveBeenCalledTimes(2)
    for (const call of Object.values(camera)) expect(call).not.toHaveBeenCalled()
  })

  it('in a trace shows the trace of the piece of work now followed, and lets go of a row of the other one', () => {
    stage('hour')
    const [first, second] = reading()!.work
    openTrace(first.case)
    pick({ case: first.case, row: listedAt('ci').id })
    useObserve.setState({ zoom: 3, offset: 50 })
    followWork(second.case)
    expect(observe()).toMatchObject({ scope: 'one', picked: null, zoom: 1, offset: 0 })
    expect(listing()!.rows[0].id).toBe(workRowId(second.case))
    followWork(null)
    expect(observe().scope).toBe('all')
    expect(observe().picked).toEqual({ case: second.case, row: workRowId(second.case) })
  })

  it('a click on the tile of the piece of work that is picked in the list opens its trace', () => {
    stage('hour')
    const work = listing()!.work[1]
    pick({ case: work.case, row: workRowId(work.case) })
    expect(observe().scope).toBe('all')
    expect(run()).toMatchObject({ followCase: work.case, cameraHeld: false })
    // What the stage does for a click on a tile (the core's 5.4): it is the piece of work the view follows already.
    run().follow(work.case)
    expect(observe()).toMatchObject({ scope: 'one', picked: { case: work.case, row: workRowId(work.case) } })
    expect(listing()!.rows[0].id).toBe(workRowId(work.case))
    expect(run().cameraHeld).toBe(true)
    // Back to all work lets go of the camera with the work; picking it again holds nothing.
    allWork()
    expect(run()).toMatchObject({ followCase: null, cameraHeld: false })
    pick({ case: work.case, row: workRowId(work.case) })
    expect(observe().scope).toBe('all')
    expect(run().cameraHeld).toBe(false)
  })

  it('follows the piece of work of an open trace under its new id, still without the camera, when the run is worked out again', () => {
    stage('hour')
    const third = reading()!.work.find((work) => work.number === 3)!
    openTrace(third.case)
    const follow = vi.fn(run().follow)
    useRun.setState({ follow })
    const asked = follow.mock.calls.length
    // Fewer calls of the model for every piece of work: every item made after the first piece of work gets another id.
    useDoc.getState().updateEdge('e3', { factory: { times: 2 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    const again = reading()!.work.find((work) => work.number === 3)!
    expect(again.case).not.toBe(third.case)
    // Asked once, by the view, for the same piece of work under the id the new run gives it.
    expect(follow.mock.calls.slice(asked)).toEqual([[again.case, { camera: false }]])
    expect(run()).toMatchObject({ followCase: again.case, cameraHeld: false })
    expect(observe()).toMatchObject({ scope: 'one', picked: { case: again.case, row: workRowId(again.case) } })
    for (const call of Object.values(camera)) expect(call).not.toHaveBeenCalled()
  })
})

describe('on the rows', () => {
  it('moves the pick down, up, to the first and to the last row, and stops at the ends', () => {
    stage('one')
    const rows = listing()!.rows
    expect(observe().picked).toBeNull()
    movePick(1)
    expect(pickedRow()).toBe(rows[0])
    movePick(1)
    movePick(1)
    expect(pickedRow()).toBe(rows[2])
    expect(run().time).toBe(rows[2].start)
    movePick(-1)
    expect(pickedRow()).toBe(rows[1])
    movePick('last')
    expect(pickedRow()).toBe(rows.at(-1))
    movePick(1)
    expect(pickedRow()).toBe(rows.at(-1))
    movePick('first')
    expect(pickedRow()).toBe(rows[0])
    movePick(-1)
    expect(pickedRow()).toBe(rows[0])
  })

  it('with nothing picked starts at the row the playhead is in', () => {
    stage('one')
    const coder = listedAt('coder')
    run().seek(coder.start + 1)
    movePick(1)
    // The deepest row that holds the moment is under the coding agent; whichever it is, it is listed and it began by then.
    const row = pickedRow()!
    expect(row.start).toBeLessThanOrEqual(coder.start + 1)
    expect(row.id === coder.id || row.parent === coder.id).toBe(true)
  })

  it('starts on the top row when the playhead stands at the end of the piece of work, as when the view opens', () => {
    stage('one')
    const rows = listing()!.rows
    // The view opens on a run that has not been watched with the playhead at its end.
    run().seek(run().run!.ended)
    expect(run().time).toBe(rows[0].end)
    movePick(1)
    expect(pickedRow()).toBe(rows[0])
    // Walk 1, step 2: Down three times from the top row is the third visit.
    movePick(1)
    movePick(1)
    movePick(1)
    expect(pickedRow()).toBe(rows[3])
    expect(run().time).toBe(rows[3].start)
    pick(null)
    run().seek(run().run!.ended)
    goToTrace()
    expect(pickedRow()).toBe(rows[0])
  })

  it('moves through the list of all work in the list’s order, following each', () => {
    stage('hour')
    const list = listing()!.work
    movePick(1)
    expect(observe().picked).toEqual({ case: list[0].case, row: workRowId(list[0].case) })
    movePick(1)
    expect(observe().picked?.case).toBe(list[1].case)
    expect(run().followCase).toBe(list[1].case)
    expect(run().time).toBe(list[1].born)
    movePick('last')
    expect(observe().picked?.case).toBe(list.at(-1)!.case)
    movePick(-1)
    expect(observe().picked?.case).toBe(list.at(-2)!.case)
    expect(observe().scope).toBe('all')
  })

  it('right arrow: in the list opens the trace; in a trace opens the row, then goes to the first row under it', () => {
    stage('hour')
    const work = listing()!.work[0]
    movePick(1)
    openPicked()
    expect(observe().scope).toBe('one')
    expect(listing()!.rows[0].id).toBe(workRowId(work.case))
    expect(pickedRow()?.type).toBe('work')
    // Walk 1, step 3: a shape with a diagram inside is closed; → opens it, → again goes to the first row inside.
    const planner = listedAt('planner')
    pick({ case: work.case, row: planner.id })
    expect(rowIsOpen(planner)).toBe(false)
    const before = listing()!.rows.length
    openPicked()
    expect(rowIsOpen(planner)).toBe(true)
    expect(listing()!.rows.length).toBe(before + 2)
    expect(pickedRow()?.id).toBe(planner.id)
    openPicked()
    expect(pickedRow()?.station).toBe('planner/think')
    expect(run().time).toBe(pickedRow()!.start)
    // A row with nothing under it: nothing happens.
    const picked = observe().picked
    openPicked()
    expect(observe().picked).toBe(picked)
  })

  it('left arrow: closes an open row, then goes to the row it is under, and on the top row goes back to all work', () => {
    stage('hour')
    const work = listing()!.work[0]
    openTrace(work.case)
    const coder = listedAt('coder')
    const call = listing()!.rows.find((row) => row.parent === coder.id)!
    pick({ case: work.case, row: call.id })
    closePicked()
    expect(pickedRow()?.id).toBe(coder.id)
    expect(rowIsOpen(coder)).toBe(true)
    closePicked()
    expect(rowIsOpen(coder)).toBe(false)
    expect(listing()!.rows.some((row) => row.parent === coder.id)).toBe(false)
    expect(pickedRow()?.id).toBe(coder.id)
    closePicked()
    expect(pickedRow()?.type).toBe('work')
    closePicked()
    expect(observe().scope).toBe('all')
    expect(run().followCase).toBeNull()
    expect(observe().picked).toEqual({ case: work.case, row: workRowId(work.case) })
    // In the list it does nothing.
    const state = observe()
    closePicked()
    expect(observe()).toBe(state)
  })

  it('opens and closes a row by its triangle, and leaves a row with nothing under it alone', () => {
    stage('one')
    const planner = listedAt('planner')
    const before = listing()!.rows.length
    toggleRow(planner.id)
    expect(rowIsOpen(planner)).toBe(true)
    expect(listing()!.rows.length).toBe(before + 2)
    toggleRow(planner.id)
    expect(rowIsOpen(planner)).toBe(false)
    expect(listing()!.rows.length).toBe(before)
    const state = observe()
    toggleRow(listedAt('src').id)
    toggleRow('v999:nowhere:1')
    expect(observe()).toBe(state)
    expect(observe().picked).toBeNull()
  })
})

describe('one piece of work, and all work', () => {
  it('opens the trace of a piece of work with its own row picked, and goes back to the list at that piece of work', () => {
    stage('hour')
    const work = listing()!.work[2]
    useObserve.setState({ zoom: 3, offset: 20 })
    openTrace(work.case)
    expect(observe()).toMatchObject({ scope: 'one', picked: { case: work.case, row: workRowId(work.case) }, detail: 'row', zoom: 1, offset: 0 })
    expect(run().followCase).toBe(work.case)
    expect(run().time).toBe(work.born)
    expect(listing()!.scope).toBe('one')
    pick({ case: work.case, row: listedAt('ci').id })
    allWork()
    expect(observe()).toMatchObject({ scope: 'all', picked: { case: work.case, row: workRowId(work.case) } })
    expect(run().followCase).toBeNull()
    expect(caseInHand()).toBeNull()
    expect(listing()!.scope).toBe('all')
    openTrace(987654)
    expect(observe().scope).toBe('all')
  })

  it('a run of one piece of work is always its trace', () => {
    stage('one')
    const work = reading()!.work[0]
    expect(observe().scope).toBe('one')
    allWork()
    expect(observe().scope).toBe('one')
    expect(listing()!.scope).toBe('one')
    stepWork(1)
    stepWork(-1)
    expect(caseInHand()).toBe(work.case)
    expect(observe().scope).toBe('one')
  })

  it('goes to the next and the previous piece of work in the list’s order, in both orders, and stops at the ends', () => {
    stage('hour')
    const orders = new Set<string>()
    for (const order of ['failures', 'slowest'] as const) {
      setOrder(order)
      expect(observe().order).toBe(order)
      // Nothing in hand and nothing picked: the first step goes to an end of the list.
      followWork(null)
      pick(null)
      const list = listedWork().map((work) => work.case)
      orders.add(list.join(' '))
      const went: number[] = []
      for (let step = 0; step < list.length + 2; step++) {
        stepWork(1)
        went.push(run().followCase!)
      }
      expect(went).toEqual([...list, list.at(-1), list.at(-1)])
      const back: number[] = []
      for (let step = 0; step < list.length + 1; step++) {
        stepWork(-1)
        back.push(run().followCase!)
      }
      expect(back).toEqual([...list.slice(0, -1).reverse(), list[0], list[0]])
      // In the list the picked row goes with the piece of work in hand.
      expect(observe()).toMatchObject({ scope: 'all', picked: { case: list[0], row: workRowId(list[0]) } })
    }
    // The two orders are two orders: the walk through the work is not the same in both.
    expect(orders.size).toBe(2)
  })

  it('goes through the pieces of work while a trace is open, and with nothing in hand starts at an end of the list', () => {
    stage('hour')
    const list = listedWork().map((work) => work.case)
    stepWork(-1)
    expect(run().followCase).toBe(list.at(-1))
    // Following stops and the list keeps its place: previous goes on from there.
    followWork(null)
    stepWork(-1)
    expect(run().followCase).toBe(list.at(-2))
    followWork(null)
    pick(null)
    stepWork(1)
    expect(run().followCase).toBe(list[0])
    openTrace(list[0])
    pick({ case: list[0], row: listedAt('coder').id })
    stepWork(1)
    expect(run().followCase).toBe(list[1])
    expect(observe()).toMatchObject({ scope: 'one', picked: null })
    expect(listing()!.rows[0].id).toBe(workRowId(list[1]))
  })
})

describe('previous and next problem', () => {
  it('picks the row of the next thing that went wrong after the playhead, in its trace, and says so at the end', () => {
    stage('hour')
    const all = problems()
    expect(all.length).toBeGreaterThan(1)
    expect(all.every((problem) => problem.row !== null)).toBe(true)
    stepProblem(1)
    expect(observe().scope).toBe('one')
    expect(observe().picked?.case).toBe(all[0].case)
    expect(pickedRow()?.station).toBe('ci')
    expect(pickedRow()?.outcome).toBe('failed')
    expect(run().time).toBe(all[0].time)
    expect(run().followCase).toBe(all[0].case)
    // That piece of work is in hand now: its own problems are the ones to step through, and it has one.
    expect(problems().length).toBe(1)
    expect(ui().toasts).toEqual([])
    stepProblem(1)
    expect(ui().toasts.map((toast) => toast.message)).toEqual(['Nothing else went wrong for this piece of work.'])
    expect(observe().picked?.case).toBe(all[0].case)
    stepProblem(-1)
    expect(ui().toasts.length).toBe(1)
    expect(observe().picked?.case).toBe(all[0].case)
  })

  it('goes through all work both ways from the list, each time from the playhead, and starts over at the ends', () => {
    stage('hour')
    const all = problems()
    const forward: number[] = []
    for (let step = 0; step < all.length; step++) {
      stepProblem(1)
      forward.push(observe().picked!.case)
      // Back to all work: the playhead stays where the problem was, so the next one is the one after it.
      allWork()
    }
    expect(forward).toEqual(all.map((problem) => problem.case))
    // In the list no problem is in hand, and none comes after the playhead: the step starts over at the first.
    stepProblem(1)
    expect(observe().picked?.case).toBe(all[0].case)
    expect(run().time).toBe(all[0].time)
    allWork()
    // And going back from the first, at the last; then each one before it.
    const back: number[] = []
    for (let step = 0; step < all.length; step++) {
      stepProblem(-1)
      back.push(observe().picked!.case)
      allWork()
    }
    expect(back).toEqual(all.map((problem) => problem.case).reverse())
    expect(ui().toasts).toEqual([])
  })

  it('goes to the first thing that went wrong when the playhead stands at the end of the run, as it does when the view opens', () => {
    stage('hour')
    const all = problems()
    expect(all.length).toBeGreaterThan(1)
    // Walk 2, steps 1 and 4: a run that has not been watched is read from its end, with nothing picked.
    run().seek(run().run!.ended)
    expect(playhead().time).toBe(run().run!.ended)
    expect(observe().picked).toBeNull()
    stepProblem(1)
    expect(ui().toasts).toEqual([])
    expect(observe()).toMatchObject({ scope: 'one', picked: { case: all[0].case } })
    expect(pickedRow()?.outcome).toBe('failed')
    expect(run().followCase).toBe(all[0].case)
    expect(run().time).toBe(all[0].time)
  })

  it('goes to the last thing that went wrong when going back from the very beginning of the run', () => {
    stage('hour')
    const all = problems()
    expect(playhead().time).toBe(0)
    stepProblem(-1)
    expect(ui().toasts).toEqual([])
    expect(observe()).toMatchObject({ scope: 'one', picked: { case: all[all.length - 1].case } })
    expect(run().time).toBe(all[all.length - 1].time)
  })

  it('finds the problem of a piece of work whose failing was watched to its end, and only then says that there is no other', () => {
    stage('hour')
    const failed = problems()[0]
    openTrace(failed.case)
    expect(problems().length).toBe(1)
    // The top row is picked, and the playhead has gone on past the visit that failed: no problem is in hand.
    run().seek(run().run!.ended)
    expect(pickedRow()?.id).toBe(workRowId(failed.case))
    stepProblem(1)
    expect(ui().toasts).toEqual([])
    expect(pickedRow()?.outcome).toBe('failed')
    expect(run().time).toBe(failed.time)
    // That problem is in hand now, and this piece of work has no other.
    stepProblem(1)
    expect(ui().toasts.map((toast) => toast.message)).toEqual(['Nothing else went wrong for this piece of work.'])
    expect(pickedRow()?.outcome).toBe('failed')
  })

  it('says the same when nothing went wrong at all', () => {
    const doc = plant()
    doc.nodes.ci.factory = { ...doc.nodes.ci.factory, outcomes: { passed: 1 } }
    stage('hour', doc)
    expect(problems()).toEqual([])
    stepProblem(1)
    stepProblem(-1)
    expect(ui().toasts.map((toast) => toast.message)).toEqual(['Nothing else went wrong in this run.'])
    expect(observe().picked).toBeNull()
  })

  it('opens the rows above a problem that is inside a closed row', () => {
    const doc = plant()
    doc.nodes.ci.factory = { ...doc.nodes.ci.factory, outcomes: { passed: 1 } }
    doc.diagrams!.plan.nodes.write.factory = { ...doc.diagrams!.plan.nodes.write.factory, outcomes: { done: 0.5, failed: 0.5 } }
    stage('hour', doc)
    const inside = problems().find((problem) => problem.station === 'planner/write')
    expect(inside).toBeDefined()
    run().seek(Math.max(0, inside!.time - 1))
    stepProblem(1)
    expect(pickedRow()?.station).toBe('planner/write')
    expect(listing()!.rows.some((row) => row.id === pickedRow()!.id)).toBe(true)
    expect(rowIsOpen(listedAt('planner'))).toBe(true)
  })
})

describe('ways of looking', () => {
  it('goes round the looks and has the shapes show what goes with each', () => {
    stage('hour')
    expect(LOOK_ORDER[0]).toBe('all')
    expect(LOOK_ORDER.length).toBeGreaterThan(2)
    const seen: string[] = []
    for (let step = 0; step < LOOK_ORDER.length; step++) {
      nextLook()
      seen.push(observe().look)
      expect(ui().lens.observe).toBe(LOOKS[observe().look].overlay)
    }
    expect(seen).toEqual([...LOOK_ORDER.slice(1), LOOK_ORDER[0]])
    const other = LOOK_ORDER[1]
    setLook(other)
    expect(observe().look).toBe(other)
    expect(ui().lens.observe).toBe(LOOKS[other].overlay)
    // The person may choose another with 9; choosing the look again puts its own back, and nothing else changes.
    const elsewhere = LOOKS[other].overlay === 'load' ? 'waiting' : 'load'
    ui().setLens(elsewhere)
    const revision = observe().revision
    setLook(other)
    expect(ui().lens.observe).toBe(LOOKS[other].overlay)
    expect(observe().revision).toBe(revision)
    setLook('nonsense' as never)
    expect(observe().look).toBe(other)
  })

  it('goes between time and cost, has the shapes show the same, and fits the bars again', () => {
    stage('one')
    const all = listing()!.rows.length
    useObserve.setState({ zoom: 5, offset: 60 })
    nextBars()
    expect(observe()).toMatchObject({ bars: 'cost', zoom: 1, offset: 0 })
    expect(ui().lens.observe).toBe('cost')
    // Walk 1, step 8: the rows that cost nothing are counted, not listed.
    expect(listing()!.left).toBeGreaterThan(0)
    expect(listing()!.rows.length + listing()!.left).toBe(all)
    expect(listing()!.rows.every((row) => row.costAll > 0)).toBe(true)
    useObserve.setState({ zoom: 2, offset: 0.1 })
    nextBars()
    expect(observe()).toMatchObject({ bars: 'time', zoom: 1, offset: 0 })
    expect(ui().lens.observe).toBe('time')
    expect(listing()!.left).toBe(0)
    expect(listing()!.rows.length).toBe(all)
    setBars('cost')
    expect(observe().bars).toBe('cost')
    // Setting what is already set changes nothing but puts the shapes' own back.
    ui().setLens('load')
    useObserve.setState({ zoom: 3 })
    setBars('cost')
    expect(ui().lens.observe).toBe('cost')
    expect(observe().zoom).toBe(3)
    // Bars by tokens are not in this version.
    setBars('tokens' as never)
    expect(observe().bars).toBe('cost')
  })

  it('leaves what the shapes show alone while another view is open', () => {
    stage('hour')
    useUI.setState({ factoryView: 'simulate' })
    setLook(LOOK_ORDER[1])
    setBars('cost')
    expect(ui().lens).toMatchObject({ simulate: 'waiting', observe: 'time' })
    expect(observe()).toMatchObject({ look: LOOK_ORDER[1], bars: 'cost' })
  })

  it('sets the order of the list, folds and unfolds with the pick kept, and turns the caption on and off', () => {
    stage('hour')
    setOrder('slowest')
    expect(observe().order).toBe('slowest')
    const end = reading()!.run.ended
    expect(listing()!.cases).toEqual(orderCases(reading()!.cases, 'slowest', end))
    const took = listing()!.cases.map((work) => (work.ended ?? end) - work.born)
    expect(took).toEqual([...took].sort((a, b) => b - a))
    setOrder('costliest')
    expect(observe().order).toBe('costliest')
    const cost = listing()!.cases.map((work) => work.cost)
    expect(cost).toEqual([...cost].sort((a, b) => b - a))
    expect(listedWork()).toBe(listing()!.cases)
    setOrder('slowest')
    const work = reading()!.work[0]
    openTrace(work.case)
    const fold = listing()!.rows.find((row) => row.type === 'fold')!
    expect(fold.station).toBe('model')
    pick({ case: work.case, row: fold.id })
    toggleFold()
    expect(observe().fold).toBe(false)
    // The fold is taken apart: the first of its calls is picked.
    expect(pickedRow()?.type).toBe('visit')
    expect(pickedRow()?.station).toBe('model')
    expect(pickedRow()?.start).toBe(fold.start)
    expect(listing()!.rows.filter((row) => row.station === 'model').length).toBe(4)
    toggleFold()
    expect(observe().fold).toBe(true)
    expect(pickedRow()?.id).toBe(fold.id)
    expect(observe().captions).toBe(false)
    toggleCaptions()
    expect(observe().captions).toBe(true)
    toggleCaptions()
    expect(observe().captions).toBe(false)
  })
})

describe('on the diagram', () => {
  it('opens the diagram a row’s shape is in and frames the shape', async () => {
    stage('one')
    const work = reading()!.work[0]
    toggleRow(listedAt('planner').id)
    pick({ case: work.case, row: listedAt('planner/think').id })
    expect(useDoc.getState().doc.openDiagramId ?? null).toBeNull()
    await settled(showOnDiagram())
    expect(useDoc.getState().doc.openDiagramId).toBe('plan')
    expect(useDoc.getState().doc.nodes.think).toBeDefined()
    expect(camera.fit).toHaveBeenLastCalledWith(['think'])
    // And out again for a row of the main diagram.
    pick({ case: reading()!.work[0].case, row: listedAt('ci').id })
    await settled(showOnDiagram())
    expect(useDoc.getState().doc.openDiagramId ?? null).toBeNull()
    expect(useDoc.getState().doc.nodes.ci).toBeDefined()
    expect(camera.fit).toHaveBeenLastCalledWith(['ci'])
    // Coming out of a diagram selects the shape it was inside: not here, where the row is what is in hand.
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(observe().detail).toBe('row')
    expect(pickedRow()?.station).toBe('ci')
  })

  it('shows the layer the shape is on and adds the shape to what show only shows', async () => {
    stage('one')
    const work = reading()!.work[0]
    const layerId = useDoc.getState().doc.nodes.ci.layerId
    useDoc.getState().updateLayer(layerId, { visible: false })
    ui().showOnly(['src', 'planner'])
    expect(run().status).toBe('ready')
    pick({ case: work.case, row: listedAt('ci').id })
    await showOnDiagram()
    expect(useDoc.getState().doc.layers.find((layer) => layer.id === layerId)?.visible).toBe(true)
    expect(ui().shownNodeIds).toEqual(['src', 'planner', 'ci'])
    expect(camera.fit).toHaveBeenLastCalledWith(['ci'])
    expect(camera.fit).toHaveBeenCalledTimes(1)
  })

  it('frames everything a piece of work visited when its own row is picked, and nothing when nothing is', async () => {
    stage('one')
    await showOnDiagram()
    expect(camera.fit).not.toHaveBeenCalled()
    const work = reading()!.work[0]
    pick({ case: work.case, row: workRowId(work.case) })
    await showOnDiagram()
    expect(camera.fit).toHaveBeenCalledTimes(1)
    const framed = camera.fit.mock.calls[0][0] as string[]
    expect([...framed].sort()).toEqual([...new Set(listing()!.rows.map((row) => row.station?.split('/')[0]).filter((id) => id !== undefined))].sort())
    expect(framed).toContain('planner')
    expect(framed).not.toContain('think')
  })

  it('selects the picked row’s shape and shows Design', async () => {
    stage('one')
    const work = reading()!.work[0]
    pick({ case: work.case, row: listedAt('coder').id })
    showProperties()
    expect(ui().selection).toEqual({ nodeIds: ['coder'], edgeIds: [] })
    expect(ui().sidePanel).toBe('design')
    expect(observe().detail).toBe('selection')
    expect(camera.fit).not.toHaveBeenCalled()
    // A shape inside a closed shape: its diagram is opened first.
    useUI.setState({ sidePanel: 'view' })
    toggleRow(listedAt('planner').id)
    pick({ case: work.case, row: listedAt('planner/write').id })
    showProperties()
    for (let tries = 0; useDoc.getState().doc.openDiagramId !== 'plan' && tries < 400; tries++) await vi.advanceTimersByTimeAsync(25)
    await vi.advanceTimersByTimeAsync(1000)
    expect(useDoc.getState().doc.openDiagramId).toBe('plan')
    expect(ui().selection).toEqual({ nodeIds: ['write'], edgeIds: [] })
    expect(ui().sidePanel).toBe('design')
  })

  it('frames a shape of a diagram that is run alone where it is: in the diagram on the stage', async () => {
    // Nothing leads to the planner, so with its diagram on the stage the runtime works that diagram out alone.
    const doc = plant()
    delete doc.edges.e1
    doc.edges.e2 = { ...doc.edges.e2, source: { ...doc.edges.e2.source, nodeId: 'src' } }
    stage('one', doc)
    useDoc.getState().enterDiagram('planner')
    expect(run().alone).toBe(true)
    const think = listedAt('think')
    pick({ case: think.case, row: think.id })
    await showOnDiagram()
    expect(useDoc.getState().doc.openDiagramId).toBe('plan')
    expect(camera.fit).toHaveBeenCalledTimes(1)
    expect(camera.fit).toHaveBeenLastCalledWith(['think'])
    showProperties()
    expect(ui().selection).toEqual({ nodeIds: ['think'], edgeIds: [] })
    expect(ui().sidePanel).toBe('design')
  })

  it('says so when the shape has gone from the drawing', async () => {
    stage('one')
    const work = reading()!.work[0]
    pick({ case: work.case, row: listedAt('prod').id })
    useDoc.getState().removeNodes(['prod'])
    expect(run().status).toBe('old')
    await showOnDiagram()
    showProperties()
    expect(ui().toasts.map((toast) => toast.message)).toEqual(['That shape is no longer in the drawing.'])
    expect(camera.fit).not.toHaveBeenCalled()
  })
})

describe('go to the trace', () => {
  /** A dock as the page has it: a toolbar, and the rows as a whole with one row in them. */
  function dock(): { rows: HTMLElement; row: HTMLElement; button: HTMLElement } {
    document.body.innerHTML =
      '<div data-observe-dock><button id="tool">Look at</button><div data-observe-rows tabindex="-1"><div data-row="r" tabindex="0"></div></div></div><button id="stage">Stage</button>'
    return {
      rows: document.querySelector<HTMLElement>('[data-observe-rows]')!,
      row: document.querySelector<HTMLElement>('[data-row]')!,
      button: document.querySelector<HTMLElement>('#tool')!,
    }
  }

  it('opens the dock, picks the first row of the list and puts the keyboard on the rows', () => {
    stage('hour')
    const { rows } = dock()
    expect(ui().dock.observe.open).toBe(false)
    goToTrace()
    expect(ui().dock.observe.open).toBe(true)
    // The keyboard is on the first row, which is picked; its piece of work is followed.
    const first = listing()!.cases[0]
    expect(observe().picked).toEqual({ case: first.case, row: workRowId(first.case) })
    expect(run().followCase).toBe(first.case)
    // The keyboard goes there one tick later, when the dock has drawn the pick.
    expect(document.activeElement).toBe(document.body)
    vi.advanceTimersByTime(1)
    expect(document.activeElement).toBe(rows)
  })

  it('gives the keyboard back to the stage when it is on a row, and keeps what is picked', () => {
    stage('hour')
    const { rows, row } = dock()
    goToTrace()
    vi.advanceTimersByTime(1)
    expect(document.activeElement).toBe(rows)
    const picked = observe().picked
    // The dock hands the keyboard on to the picked row; from a row, Shift+Q is the way back to the stage.
    row.focus()
    goToTrace()
    vi.advanceTimersByTime(1)
    expect(document.activeElement).toBe(document.body)
    expect(observe().picked).toBe(picked)
    expect(ui().dock.observe.open).toBe(true)
  })

  it('goes to a row from anywhere else: from the dock’s toolbar, and from the rows as a whole, which are told again', () => {
    stage('hour')
    const { rows, button } = dock()
    button.focus()
    goToTrace()
    vi.advanceTimersByTime(1)
    expect(document.activeElement).toBe(rows)
    const picked = observe().picked
    expect(picked).not.toBeNull()
    // The rows as a whole have the keyboard, as when the view opens: they are given it again, so that the dock hears of it.
    let heard = 0
    rows.addEventListener('focus', () => heard++)
    goToTrace()
    vi.advanceTimersByTime(1)
    expect(document.activeElement).toBe(rows)
    expect(heard).toBe(1)
    expect(observe().picked).toBe(picked)
  })

  it('goes to the picked row when there is one, else to the row the playhead is in', () => {
    stage('one')
    dock()
    const ci = listedAt('ci')
    run().seek(ci.start + 1)
    goToTrace()
    expect(pickedRow()?.id).toBe(ci.id)
    document.querySelector<HTMLElement>('#stage')!.focus()
    const coder = listedAt('coder')
    pick({ case: coder.case, row: coder.id })
    goToTrace()
    expect(pickedRow()?.id).toBe(coder.id)
  })

  it('waits for a dock that is not in the page yet', () => {
    stage('hour')
    goToTrace()
    expect(document.activeElement).toBe(document.body)
    const { rows } = dock()
    vi.advanceTimersByTime(64)
    expect(document.activeElement).toBe(rows)
  })
})

describe('the keyboard on the rows as the view opens', () => {
  function dock(): HTMLElement {
    document.body.innerHTML = '<div data-observe-dock><div data-observe-rows tabindex="-1"><div data-row="r" tabindex="0"></div></div></div><input id="field" />'
    return document.querySelector<HTMLElement>('[data-observe-rows]')!
  }

  it('puts the keyboard on the rows as a whole: nothing is picked, nothing is followed, the playhead and the dock stay as they are', () => {
    stage('hour')
    const rows = dock()
    run().seek(700)
    const before = observe()
    focusRows()
    expect(document.activeElement).toBe(rows)
    expect(observe()).toBe(before)
    expect(observe().picked).toBeNull()
    expect(run().followCase).toBeNull()
    expect(run().time).toBe(700)
    // A dock the person closed stays closed.
    expect(ui().dock.observe.open).toBe(false)
    for (const call of Object.values(camera)) expect(call).not.toHaveBeenCalled()
  })

  it('leaves the keyboard on a row that has it', () => {
    stage('hour')
    const rows = dock()
    const row = rows.querySelector<HTMLElement>('[data-row]')!
    row.focus()
    focusRows()
    expect(document.activeElement).toBe(row)
  })

  it('waits for rows that are still being drawn, and for no longer than three seconds', () => {
    stage('hour')
    focusRows()
    vi.advanceTimersByTime(900)
    expect(document.activeElement).toBe(document.body)
    const rows = dock()
    vi.advanceTimersByTime(32)
    expect(document.activeElement).toBe(rows)
    rows.blur()
    document.body.innerHTML = ''
    focusRows()
    vi.advanceTimersByTime(3100)
    const late = dock()
    vi.advanceTimersByTime(100)
    expect(document.activeElement).not.toBe(late)
  })

  it('gives up when the keyboard has gone to another control meanwhile, and when another view is open', () => {
    stage('hour')
    focusRows()
    const rows = dock()
    document.querySelector<HTMLElement>('#field')!.focus()
    vi.advanceTimersByTime(100)
    expect(document.activeElement).toBe(document.querySelector('#field'))
    document.querySelector<HTMLElement>('#field')!.blur()
    document.body.innerHTML = ''
    focusRows()
    useUI.setState({ factoryView: 'build' })
    dock()
    vi.advanceTimersByTime(100)
    expect(document.activeElement).toBe(document.body)
    expect(rows.isConnected).toBe(false)
  })
})

describe('copy the trace as text', () => {
  function clipboard() {
    const writeText = vi.fn(async (_text: string) => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    return writeText
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('copies what the pure half writes of all work while the list is shown, and says so', async () => {
    stage('hour')
    const writeText = clipboard()
    await copyTrace()
    const read = reading()!
    expect(lastText()).toEqual([read.run, read.graph, read.reader, null])
    expect(writeText).toHaveBeenCalledTimes(1)
    const text = writeText.mock.calls[0][0]
    expect(text).toBe(vi.mocked(traceText).mock.results.at(-1)?.value)
    // One line a piece of work, under the run's sentence.
    expect(text).toContain('Work')
    for (const one of read.cases) expect(text).toContain(one.name)
    expect(ui().toasts.map((toast) => [toast.message, toast.tone])).toEqual([['Copied the trace as text.', 'success']])
    // A piece of work picked in the list is followed, and the list is still what is shown: the list is what is copied.
    const work = listing()!.cases[1]
    pick({ case: work.case, row: workRowId(work.case) })
    expect(caseInHand()).toBe(work.case)
    await copyTrace()
    expect(lastText()?.[3]).toBeNull()
  })

  it('copies the trace of the piece of work in hand while its trace is listed', async () => {
    stage('hour')
    const writeText = clipboard()
    const work = reading()!.cases[2]
    openTrace(work.case)
    await copyTrace()
    const read = reading()!
    expect(lastText()).toEqual([read.run, read.graph, read.reader, work.case])
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0][0]).toBe(vi.mocked(traceText).mock.results.at(-1)?.value)
  })

  it('a run of one piece of work is copied as its trace', async () => {
    stage('one')
    const writeText = clipboard()
    await copyTrace()
    expect(lastText()?.[3]).toBe(reading()!.cases[0].case)
    expect(writeText).toHaveBeenCalledTimes(1)
  })

  it('writes nothing to the clipboard when there is no text, and says so', async () => {
    stage('hour')
    const writeText = clipboard()
    vi.mocked(traceText).mockReturnValueOnce('')
    await copyTrace()
    expect(writeText).not.toHaveBeenCalled()
    expect(ui().toasts.map((toast) => [toast.message, toast.tone])).toEqual([['There is nothing to copy: this run has no trace.', 'info']])
  })

  it('says so when the browser does not let the page write to the clipboard, and does nothing without a run', async () => {
    stage('hour')
    vi.stubGlobal('navigator', {})
    await copyTrace()
    expect(ui().toasts.length).toBe(1)
    expect(ui().toasts[0].tone).toBe('error')
    expect(ui().toasts[0].message).toContain('could not be copied')
    useUI.setState({ toasts: [], factoryView: 'build' })
    useDoc.getState().setDocument(plant())
    const writeText = clipboard()
    await copyTrace()
    expect(writeText).not.toHaveBeenCalled()
    expect(ui().toasts).toEqual([])
  })
})

describe('worth a look', () => {
  it('carries out the Show of work that ended badly, as the shared module says it: selects the shape, narrows the list and says so; the cross takes it off', () => {
    stage('hour')
    expect(findings()).toBe(findings())
    // The run's own finding, as src/factory/findings says it of this run: where the work ended, and which pieces of work.
    const finding = findings().find((candidate) => candidate.code === 'endedBadly')!
    expect(finding.show).toBeUndefined()
    expect(finding.at).toBe('ci')
    const all = reading()!.cases
    const failed = all.filter((work) => work.fate === 'failed')
    expect(failed.length).toBeGreaterThan(0)
    expect([...finding.cases!].sort()).toEqual(failed.map((work) => work.case).sort())
    followWork(all.find((work) => work.fate === 'done')!.case)
    showFinding(finding)
    expect(ui().selection).toEqual({ nodeIds: ['ci'], edgeIds: [] })
    expect(observe().detail).toBe('selection')
    // The header of the list: how many of how many, and the finding's first sentence.
    const said = observe().narrowed!.say
    expect(said.startsWith(`${failed.length} of ${all.length}: `)).toBe(true)
    expect(finding.say.startsWith(said.slice(`${failed.length} of ${all.length}: `.length))).toBe(true)
    expect(said.endsWith('failed.')).toBe(true)
    // The shape carries a plate for as long as the list is narrowed: its name, and the finding's first sentence.
    expect(observe().narrowed?.callout).toEqual({ station: 'ci', title: 'CI', lines: [said.slice(`${failed.length} of ${all.length}: `.length)], tone: 'bad' })
    expect([...observe().narrowed!.cases].sort()).toEqual(failed.map((work) => work.case).sort())
    expect(listing()!.scope).toBe('all')
    expect(listing()!.cases.map((work) => work.case).sort()).toEqual(failed.map((work) => work.case).sort())
    expect(listing()!.work.map((work) => work.case)).toEqual(listing()!.cases.map((work) => work.case))
    // The piece of work that was followed is not one of them: it is let go.
    expect(run().followCase).toBeNull()
    expect(observe().picked).toBeNull()
    for (const call of Object.values(camera)) expect(call).not.toHaveBeenCalled()
    clearNarrowing()
    expect(observe().narrowed).toBeNull()
    expect(listing()!.cases.length).toBe(all.length)
  })

  it('carries out each field of a Show', () => {
    stage('hour')
    const work = reading()!.work[1]
    const ci = [...traceOfCase(work.case)!.rows.values()].find((row) => row.station === 'ci')!
    const finding = (show?: WorthALook['show']): WorthALook => ({ id: 'test', code: 'costliest', level: 'hint', say: 'A sentence.', ...(show ? { show } : {}) })
    const before = observe()
    // Nothing to show: no "Show" of its own, no shape and no pieces of work.
    showFinding(finding())
    showFinding(finding({}))
    expect(observe()).toBe(before)
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    // A way of looking sets what the shapes show; what the finding itself asks them to show is what stays.
    const look = LOOK_ORDER.at(-1)!
    showFinding(finding({ look }))
    expect(observe().look).toBe(look)
    expect(ui().lens.observe).toBe(LOOKS[look].overlay)
    const asked = LOOKS[look].overlay === 'waiting' ? 'load' : 'waiting'
    showFinding(finding({ look, overlay: asked }))
    expect(ui().lens.observe).toBe(asked)
    setLook('all')
    showFinding(finding({ follow: work.case }))
    expect(run().followCase).toBe(work.case)
    expect(observe()).toMatchObject({ scope: 'one', picked: null })
    showFinding(finding({ follow: 987654 }))
    expect(run().followCase).toBe(work.case)
    allWork()
    showFinding(finding({ pick: { case: work.case, row: ci.id } }))
    expect(observe()).toMatchObject({ scope: 'one', picked: { case: work.case, row: ci.id }, detail: 'row' })
    expect(run().time).toBe(ci.start)
    // A callout comes with a narrowing, and is kept with it for the stage to stand on its shape.
    const callout = { station: 'ci', title: 'CI', lines: ['2 of 5 failed'], tone: 'bad' as const }
    showFinding(finding({ narrow: { cases: [work.case], say: '1 that was asked for' }, callout }))
    expect(observe().narrowed).toEqual({ cases: [work.case], say: '1 that was asked for', callout })
    expect(listing()!.work.map((listed) => listed.case)).toEqual([work.case])
    // The piece of work in hand is one of them: it stays in hand, and is the row picked in the list.
    expect(run().followCase).toBe(work.case)
    expect(observe()).toMatchObject({ scope: 'all', picked: { case: work.case, row: workRowId(work.case) } })
    showFinding(finding({ scenario: 'builtin:day' }))
    expect(ui().scenarioId).toBe('builtin:day')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run?.scenario.id).toBe('builtin:day')
    expect(observe()).toMatchObject({ scope: 'all', picked: null, narrowed: null })
  })

  it('a Show that takes a scenario in hand reads everything it sends: from the lead of one piece of work to the working day’s load', () => {
    // The lead of a scenario that sends one piece of work is on the stage, as after Build or Story.
    useRun.setState({ part: 'lead' })
    stage('one')
    expect(run().part).toBe('lead')
    expect(reading()!.cases.length).toBe(1)
    showFinding({ id: 'nothingWaited', code: 'nothingWaited', level: 'hint', say: 'Nothing waited. With one piece of work there are no lines: run a working day to see them.', show: { scenario: 'builtin:day' } })
    expect(ui().scenarioId).toBe('builtin:day')
    expect(run().part).toBe('load')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run?.scenario.id).toBe('builtin:day')
    expect(run().run?.part).toBe('load')
    // The day's work, where the lines are: the list, and not one trace.
    expect(reading()!.cases.length).toBeGreaterThan(1)
    expect(listing()!.scope).toBe('all')
  })

  it('a Show that selects a shape inside a closed shape opens that diagram first, then selects it', async () => {
    stage('hour')
    const finding: WorthALook = { id: 'test', code: 'endedBadly', level: 'bad', say: 'A sentence.', show: { select: 'planner/write' } }
    showFinding(finding)
    // Nothing is selected until the diagram is on the stage.
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    for (let tries = 0; ui().selection.nodeIds.length === 0 && tries < 400; tries++) await vi.advanceTimersByTimeAsync(25)
    expect(useDoc.getState().doc.openDiagramId).toBe('plan')
    expect(ui().selection).toEqual({ nodeIds: ['write'], edgeIds: [] })
    expect(observe().detail).toBe('selection')
    // A shape that is no longer in the drawing: said, and nothing selected.
    useUI.setState({ toasts: [] })
    showFinding({ ...finding, show: { select: 'nowhere' } })
    expect(ui().toasts.map((toast) => toast.message)).toEqual(['That shape is no longer in the drawing.'])
    expect(ui().selection).toEqual({ nodeIds: ['write'], edgeIds: [] })
  })

  it('a Show and "Show the shape’s properties" are goings: what they select is selected by a going until the store selects, also where a diagram was opened first; a shape that is gone selects nothing', async () => {
    stage('hour')
    const byGoing = (): boolean => selectedByGoing(ui().selection)
    const work = reading()!.work[2]
    run().follow(work.case)
    pick({ case: work.case, row: listedAt('ci').id })
    showProperties()
    expect(ui().selection.nodeIds).toEqual(['ci'])
    expect(byGoing()).toBe(true)
    ui().select({ nodeIds: ['coder'], edgeIds: [] })
    expect(byGoing()).toBe(false)
    showFinding(findings().find((candidate) => candidate.code === 'endedBadly')!)
    expect(ui().selection.nodeIds).toEqual(['ci'])
    expect(byGoing()).toBe(true)
    // A shape inside a closed shape: the fact is said when the diagram has landed and the shape is selected.
    const inside: WorthALook = { id: 'test', code: 'endedBadly', level: 'bad', say: 'A sentence.', show: { select: 'planner/write' } }
    showFinding(inside)
    for (let tries = 0; ui().selection.nodeIds[0] !== 'write' && tries < 400; tries++) await vi.advanceTimersByTimeAsync(25)
    expect(ui().selection.nodeIds).toEqual(['write'])
    expect(byGoing()).toBe(true)
    // A shape that is gone: what the store selected stays in hand, and no going is said of it.
    ui().select({ nodeIds: ['write'], edgeIds: [] })
    showFinding({ ...inside, show: { select: 'nowhere' } })
    expect(ui().selection.nodeIds).toEqual(['write'])
    expect(byGoing()).toBe(false)
  })

  it('a shared finding’s Show selects its shape, narrows the list to its pieces of work and says so, or both; the cross takes it off', () => {
    stage('hour')
    const all = reading()!.cases
    const failed = all.filter((work) => work.fate === 'failed').map((work) => work.case)
    expect(failed.length).toBeGreaterThan(0)
    const say = `${failed.length} tasks ended at CI, failed. Nothing leaves CI for failed, so the work stops there. It cost $1.50 in all.`
    // The shape alone: selected, and the list stays whole.
    showFinding({ id: 'waitsMost:coder', code: 'waitsMost', level: 'warn', say: 'Work stood in line at Coding agent.', at: 'coder' })
    expect(ui().selection).toEqual({ nodeIds: ['coder'], edgeIds: [] })
    expect(observe().narrowed).toBeNull()
    // The pieces of work alone: the list is narrowed, and its header says how many of how many and the first sentence.
    ui().clearSelection()
    showFinding({ id: 'endedBadly:ci', code: 'endedBadly', level: 'bad', say, cases: failed })
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [] })
    expect(observe().narrowed).toEqual({ cases: failed, say: `${failed.length} of ${all.length}: ${failed.length} tasks ended at CI, failed.`, callout: null })
    expect(listing()!.scope).toBe('all')
    expect(listing()!.cases.map((work) => work.case).sort()).toEqual([...failed].sort())
    expect(listing()!.work.map((work) => work.case)).toEqual(listing()!.cases.map((work) => work.case))
    clearNarrowing()
    expect(observe().narrowed).toBeNull()
    expect(listing()!.cases.length).toBe(all.length)
    // Both: a piece of work that is followed and is not one of them is let go; nothing moves the camera.
    followWork(all.find((work) => work.fate === 'done')!.case)
    showFinding({ id: 'endedBadly:ci', code: 'endedBadly', level: 'bad', say, at: 'ci', cases: [...failed, 987654] })
    expect(ui().selection).toEqual({ nodeIds: ['ci'], edgeIds: [] })
    // A piece of work the run does not have is not counted.
    expect(observe().narrowed?.say).toBe(`${failed.length} of ${all.length}: ${failed.length} tasks ended at CI, failed.`)
    // Work that ended badly at a shape: the plate on it says that sentence, under the shape's name.
    expect(observe().narrowed?.callout).toEqual({ station: 'ci', title: 'CI', lines: [`${failed.length} tasks ended at CI, failed.`], tone: 'bad' })
    expect(run().followCase).toBeNull()
    for (const call of Object.values(camera)) expect(call).not.toHaveBeenCalled()
    // No plate for any other finding that names a shape and pieces of work, nor on a shape the drawing has lost.
    showFinding({ id: 'wentRound', code: 'wentRound', level: 'warn', say: `${failed.length} tasks went round again, from CI back to Coding agent.`, at: 'ci', cases: failed })
    expect(observe().narrowed).toEqual({ cases: failed, say: `${failed.length} of ${all.length}: ${failed.length} tasks went round again, from CI back to Coding agent.`, callout: null })
    showFinding({ id: 'endedBadly:gone', code: 'endedBadly', level: 'bad', say, at: 'nowhere', cases: failed })
    expect(observe().narrowed?.callout).toBeNull()
    expect(ui().toasts.map((toast) => toast.message)).toEqual(['That shape is no longer in the drawing.'])
    useUI.setState({ toasts: [] })
    // A sum of money or a time ends no sentence; a finding of one sentence is said whole.
    showFinding({ id: 'notMet:1', code: 'notMet', level: 'bad', say: 'Cost at Cloud computers was $31.52, over $1.00. And more.', cases: failed.slice(0, 1) })
    expect(observe().narrowed?.say).toBe(`1 of ${all.length}: Cost at Cloud computers was $31.52, over $1.00.`)
    // No pieces of work named: the narrowing that is there stays.
    const kept = observe().narrowed
    showFinding({ id: 'stopped', code: 'stopped', level: 'bad', say: 'The run stopped.', cases: [] })
    expect(observe().narrowed).toBe(kept)
  })

  it('a finding about the piece of work whose trace is listed, and no other, leaves the trace as it is: its shape is selected and nothing is narrowed', () => {
    stage('hour')
    const failed = reading()!.cases.find((work) => work.fate === 'failed')!
    openTrace(failed.case)
    // What the shared module says of that piece of work alone, as the tab lists it while its trace is open.
    const ended = findings().find((candidate) => candidate.code === 'endedBadly')!
    expect(ended.cases).toEqual([failed.case])
    expect(ended.at).toBe('ci')
    expect(canShow(ended)).toBe(true)
    const picked = observe().picked
    showFinding(ended)
    expect(ui().selection).toEqual({ nodeIds: ['ci'], edgeIds: [] })
    expect(observe().narrowed).toBeNull()
    expect(listing()!.scope).toBe('one')
    expect(run().followCase).toBe(failed.case)
    expect(observe().picked).toBe(picked)
    // With no shape to select there is nothing to show of it there, and "Show" does nothing.
    const bare: WorthALook = { id: 'escaped', code: 'escaped', level: 'warn', say: 'It ended as done, flawed. Nothing on its way could catch it.', cases: [failed.case] }
    expect(canShow(bare)).toBe(false)
    const before = observe()
    showFinding(bare)
    expect(observe()).toBe(before)
    // One that names another piece of work as well is about a list: it is narrowed, and the trace gives way to it.
    const other = reading()!.cases.find((work) => work.case !== failed.case)!
    expect(canShow({ ...bare, cases: [failed.case, other.case] })).toBe(true)
    showFinding({ ...bare, cases: [failed.case, other.case] })
    expect(observe().narrowed?.cases).toEqual([failed.case, other.case])
    expect(listing()!.scope).toBe('all')
    // From the list, the finding about one piece of work narrows the list to it, as any other.
    clearNarrowing()
    expect(canShow(bare)).toBe(true)
    showFinding(bare)
    expect(observe().narrowed).toEqual({ cases: [failed.case], say: `1 of ${reading()!.cases.length}: It ended as done, flawed.`, callout: null })
    expect(listing()!.cases.map((work) => work.case)).toEqual([failed.case])
    // What a finding says it shows, a shape, or pieces of work: "Show" has something to do. None of the three: nothing.
    expect(canShow({ id: 'own', code: 'costliest', level: 'hint', say: 'A sentence.', show: { follow: other.case } })).toBe(true)
    expect(canShow({ id: 'waitsMost:coder', code: 'waitsMost', level: 'warn', say: 'A sentence.', at: 'coder' })).toBe(true)
    expect(canShow({ id: 'notMet:1', code: 'notMet', level: 'bad', say: 'A sentence.' })).toBe(false)
    expect(canShow({ id: 'stopped', code: 'stopped', level: 'bad', say: 'A sentence.', cases: [] })).toBe(false)
  })

  it('in a run of one piece of work, which is always its trace, a finding about it selects its shape and narrows nothing', () => {
    stage('one')
    const only = reading()!.cases[0]
    showFinding({ id: 'waitsMost:coder', code: 'waitsMost', level: 'warn', say: 'It stood in line at Coding agent.', at: 'coder', cases: [only.case] })
    expect(ui().selection).toEqual({ nodeIds: ['coder'], edgeIds: [] })
    expect(observe().narrowed).toBeNull()
    expect(listing()!.scope).toBe('one')
  })

  it('a line of a shape’s log follows that piece of work, opens its trace and picks the visit, also inside a closed row', () => {
    stage('hour')
    const { run: record, graph } = reading()!
    const visits = visitsAt(record, graph, 'planner/write')
    expect(visits.length).toBe(reading()!.work.length)
    const visit = visits[2]
    followVisit(visit)
    expect(run().followCase).toBe(visit.case)
    expect(observe()).toMatchObject({ scope: 'one', picked: { case: visit.case, row: visit.row }, detail: 'row' })
    expect(pickedRow()?.station).toBe('planner/write')
    expect(run().time).toBe(visit.start)
    // The row is inside the planner, which is closed to begin with: it is opened so that the row is listed.
    expect(listing()!.rows.some((row) => row.id === visit.row)).toBe(true)
    // A call that is folded away: the fold that stands for it is picked.
    const call = visitsAt(record, graph, 'model')[5]
    followVisit(call)
    expect(run().followCase).toBe(call.case)
    expect(pickedRow()?.type).toBe('fold')
    expect(observe().picked?.row).toBe(pickedRow()!.id)
  })
})

describe('the header of a narrowed list and the plate, where a name carries a mark of its own', () => {
  /**
   * One of the fixtures of src/factory/engine/testcases.ts on the stage (15.3), some of its shapes under another
   * name, with a stream for so long: the record is the product's engine's, the findings the shared module's.
   */
  function fixture(spec: CaseSpec, names: Record<string, string>, lasts: number): void {
    for (const shape of spec.shapes) if (names[shape.id] !== undefined) shape.label = names[shape.id]
    useDoc.getState().setDocument(factoryDoc(spec.shapes, spec.connectors, spec.inner))
    useDoc.getState().addScenario({ name: 'A stream', load: 'stream', clock: { day: 0, hour: 9, lasts, seed: 1 } })
    run().rerun()
    stop = startReading()
  }

  /** What the header says after "{n} of {all}: ", when it begins so. */
  function sentenceOf(finding: WorthALook): string {
    const lead = `${finding.cases!.length} of ${reading()!.cases.length}: `
    const header = observe().narrowed!.say
    expect(header.startsWith(lead)).toBe(true)
    return header.slice(lead.length)
  }

  it('says the first sentence whole when the shapes it names end in a mark or have one inside: "All green?", "Dr. Review" (ticket to pull request)', () => {
    // Every shape that sends work back is named as a question, and the agent it comes back to has a stop in its name.
    fixture(ticketToPr(), { ci: 'All green?', reviewerAgent: 'Looks fine?', reviewer: 'Ship it?', agent: 'Dr. Review' }, 8 * HOUR)
    const round = findings().find((one) => one.code === 'wentRound')!
    expect(round.show).toBeUndefined()
    expect(round.cases!.length).toBeGreaterThan(0)
    expect(round.say).toMatch(/ from (All green|Looks fine|Ship it)\? back to Dr\. Review\./)
    showFinding(round)
    const sentence = sentenceOf(round)
    // Neither "…from All green?" nor "…back to Dr.": the sentence ends where the shared module ends it.
    expect(sentence).toMatch(/went round again,.* from (All green|Looks fine|Ship it)\? back to Dr\. Review\.$/)
    expect(round.say.startsWith(sentence)).toBe(true)
    expect(sentence).not.toContain('The most laps')
    // Work that went round has no plate: only work that ended badly stands one on its shape.
    expect(observe().narrowed!.callout).toBeNull()
    expect(listing()!.cases.map((work) => work.case).sort()).toEqual([...round.cases!].sort())
  })

  it('stands the plate of work that ended badly on a shape named "Dr. Review", in that whole sentence; the cross takes both away (a batch with a call into an inbox)', () => {
    fixture(batchWithInbox(), { step: 'Dr. Review' }, 2 * DAY)
    const ended = findings().find((one) => one.code === 'endedBadly')!
    expect(ended.at).toBe('step')
    // Two sentences: where the work ended, and that nothing leaves the shape for that outcome.
    expect(ended.say).toMatch(/ at Dr\. Review\. Nothing leaves Dr\. Review for /)
    showFinding(ended)
    const sentence = sentenceOf(ended)
    expect(sentence).toMatch(/ at Dr\. Review\.$/)
    expect(ended.say.startsWith(`${sentence} Nothing leaves`)).toBe(true)
    expect(observe().narrowed!.callout).toEqual({ station: 'step', title: 'Dr. Review', lines: [sentence], tone: 'bad' })
    expect(ui().selection).toEqual({ nodeIds: ['step'], edgeIds: [] })
    for (const call of Object.values(camera)) expect(call).not.toHaveBeenCalled()
    clearNarrowing()
    expect(observe().narrowed).toBeNull()
  })

  it('a kind of work and a piece of work whose names carry a mark end no sentence either; a mark that is no part of a name still does', () => {
    // The document's own kind of work, "Q. item", and a piece of work a start names as a question.
    const doc = plant()
    doc.factory = { scenarios: [], kinds: [{ id: 'q-item', name: 'Q. item', color: '#ffffff', glyph: 'file' }], office: { from: 9, to: 17, weekends: false }, kept: [] }
    doc.nodes.src.factory = { ...doc.nodes.src.factory!, makes: 'q-item' }
    useDoc.getState().setDocument(doc)
    useDoc.getState().addScenario({
      name: 'Named work',
      starts: [
        { at: { node: 'src' }, when: 0, label: 'Where are we on the Acme close?' },
        { at: { node: 'src' }, when: 60, count: 5 },
      ],
    })
    run().rerun()
    stop = startReading()
    const all = reading()!.cases
    expect(all.length).toBe(6)
    const named = all.find((work) => work.name === 'Where are we on the Acme close?')!
    expect(named).toBeDefined()
    // The shared module's own sentence of the work that ended at CI, with the kind's name in it.
    const ended = findings().find((one) => one.code === 'endedBadly')!
    expect(ended.say).toMatch(/^\d+ Q\. items? ended at CI, failed\. /)
    showFinding(ended)
    expect(sentenceOf(ended)).toMatch(/^\d+ Q\. items? ended at CI, failed\.$/)
    // A piece of work by its name, as the shared module says one that waited: the name's mark is not the end.
    const waited: WorthALook = { id: 'waitsMost:coder', code: 'waitsMost', level: 'warn', say: `${named.name} stood in line at Coding agent for 2 min, 40% of its 5 min. And more.`, cases: [named.case, all[1].case] }
    showFinding(waited)
    expect(sentenceOf(waited)).toBe('Where are we on the Acme close? stood in line at Coding agent for 2 min, 40% of its 5 min.')
    // A question that is nobody's name ends the sentence, though a shape's name stands in it.
    showFinding({ ...waited, say: 'Is the CI green? Nobody said. And more.' })
    expect(sentenceOf(waited)).toBe('Is the CI green?')
  })
})

describe('a finding’s fix', () => {
  /** A line with two places where failed work has no way on, each behind an agent of its own: CI and the reviewer. */
  function twoBadEnds(): ArchDocument {
    return factoryDoc(
      [
        { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
        { id: 'coder', label: 'Coding agent', by: 'agent', workers: 2, takes: 60, varies: 0 },
        { id: 'ci', label: 'CI', by: 'code', workers: 4, takes: 60, varies: 0, outcomes: { passed: 0.5, failed: 0.5 } },
        { id: 'tester', label: 'Test agent', by: 'agent', workers: 2, takes: 60, varies: 0 },
        { id: 'review', label: 'Reviewer', by: 'code', workers: 4, takes: 60, varies: 0, outcomes: { passed: 0.5, failed: 0.5 } },
        { id: 'prod', label: 'Production', by: 'system' },
      ],
      [
        { id: 'e1', from: 'src', to: 'coder' },
        { id: 'e2', from: 'coder', to: 'ci' },
        { id: 'e3', from: 'ci', to: 'tester', on: 'passed' },
        { id: 'e4', from: 'tester', to: 'review' },
        { id: 'e5', from: 'review', to: 'prod', on: 'passed' },
      ],
    )
  }

  const endedAt = (node: string): RunFinding => ({
    id: `endedBadly:${node}`,
    code: 'endedBadly',
    level: 'bad',
    say: `Work ended at ${node}, failed.`,
    at: node,
    advice: { code: 'badEndsHere', at: { node } },
  })
  const waits: RunFinding = { id: 'waitsMost:coder', code: 'waitsMost', level: 'warn', say: 'Work stood in line at Coding agent.', at: 'coder' }

  it('is the first fix advice has for the finding about the drawing, read once for a document; none without one', () => {
    stage('hour')
    const { doc } = useDoc.getState()
    const offered = fixesFor('badEndsHere', { node: 'ci' }, doc, reading()!.graph)
    expect(offered.length).toBeGreaterThan(0)
    const first = offered[0].choices?.[0] ?? offered[0]
    const asked = vi.mocked(fixesFor).mock.calls.length
    const fix = fixOf(endedAt('ci'))
    expect(fix).not.toBeNull()
    expect(fix?.label).toBe(first.label)
    expect(fix?.say).toBe(first.say)
    expect(fix?.go).toBeUndefined()
    expect(fixOf(endedAt('ci'))).toBe(fix)
    expect(vi.mocked(fixesFor).mock.calls.length).toBe(asked + 1)
    // No finding about the drawing behind it; one the drawing does not have.
    expect(fixOf(waits)).toBeNull()
    expect(fixOf({ id: 'own', code: 'costliest', level: 'hint', say: 'A sentence.', show: { follow: 1 } })).toBeNull()
    expect(fixOf(endedAt('prod'))).toBeNull()
    // A fix that is a place to go is not offered here; of a menu, its first choice is.
    const apply = () => ({ nodes: [], edges: [] })
    vi.mocked(fixesFor).mockReturnValueOnce([{ id: 'open', label: 'Open it', say: '', apply, go: { inside: { node: 'planner' } } }, { id: 'other', label: 'Other', say: 'Other.', apply }])
    expect(fixOf({ ...endedAt('planner'), advice: { code: 'innerWithoutEntry', at: { node: 'planner' } } })).toBeNull()
    const choice = { id: 'chat', label: 'Chat message', say: 'Added a chat message.', apply }
    vi.mocked(fixesFor).mockReturnValueOnce([{ id: 'trigger', label: 'Add a trigger', say: '', apply, choices: [choice, { id: 'ticket', label: 'New ticket', say: '', apply }] }])
    expect(fixOf({ ...endedAt('coder'), advice: { code: 'noSource', at: { node: 'coder' } } })).toBe(choice)
  })

  it('at a shape with two bad outcomes and no way on for either, each row offers the fix of its own outcome', async () => {
    // An agent before the check, so that advice offers "Send … back to Coding agent" for each of the two.
    stage(
      'hour',
      factoryDoc(
        [
          { id: 'src', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 600, varies: 0 },
          { id: 'coder', label: 'Coding agent', by: 'agent', workers: 2, takes: 60, varies: 0 },
          { id: 'ci', label: 'CI', by: 'code', workers: 4, takes: 60, varies: 0, outcomes: { passed: 0.2, failed: 0.4, rejected: 0.4 } },
          { id: 'prod', label: 'Production', by: 'system' },
        ],
        [
          { id: 'e1', from: 'src', to: 'coder' },
          { id: 'e2', from: 'coder', to: 'ci' },
          { id: 'e3', from: 'ci', to: 'prod', on: 'passed' },
        ],
      ),
    )
    // The run's own rows, as the shared findings say them: one for the failed work, one for the rejected, both at CI.
    const rows = findings().filter((one) => one.code === 'endedBadly' && one.at === 'ci')
    expect(rows.map((one) => one.advice?.outcome).sort()).toEqual(['failed', 'rejected'])
    const [failed, rejected] = ['failed', 'rejected'].map((outcome) => rows.find((one) => one.advice?.outcome === outcome)!)
    expect(fixOf(failed)?.label).toBe('Send failed work back to Coding agent')
    const fix = fixOf(rejected)
    expect(fix?.label).toBe('Send rejected work back to Coding agent')
    // Each is remembered for its own row.
    expect(fixOf(rejected)).toBe(fix)
    expect(fixOf(failed)?.label).toBe('Send failed work back to Coding agent')
    // Pressed beside the rejected work, it draws the way on for rejected work, and the failed work keeps its row's fix.
    await fixFinding(rejected)
    expect(ui().toasts.map((toast) => toast.message)).toEqual([fix?.say])
    const drawn = Object.values(useDoc.getState().doc.edges).filter((edge) => edge.source.nodeId === 'ci' && edge.target.nodeId === 'coder')
    expect(drawn.map((edge) => edge.factory?.on)).toEqual(['rejected'])
    expect(fixOf(rejected)).toBeNull()
    expect(fixOf(failed)?.label).toBe('Send failed work back to Coding agent')
  })

  it('changes the drawing in one undo step, selects what it made and says what it did; one undo takes it away', async () => {
    stage('hour')
    const before = useDoc.getState().doc
    const fix = fixOf(endedAt('ci'))!
    await fixFinding(endedAt('ci'))
    const after = useDoc.getState().doc
    expect(after).not.toBe(before)
    const made = [...Object.keys(after.nodes).filter((id) => !before.nodes[id]), ...Object.keys(after.edges).filter((id) => !before.edges[id])]
    expect(made.length).toBeGreaterThan(0)
    // What it made is selected: its shapes, else its connectors. Never both.
    const { nodeIds, edgeIds } = ui().selection
    expect(nodeIds.length + edgeIds.length).toBeGreaterThan(0)
    expect(nodeIds.length === 0 || edgeIds.length === 0).toBe(true)
    for (const id of [...nodeIds, ...edgeIds]) expect(after.nodes[id] ?? after.edges[id]).toBeDefined()
    expect(ui().toasts.map((toast) => toast.message)).toEqual([fix.say])
    // The drawing no longer has that finding: nothing more is offered for it.
    expect(fixOf(endedAt('ci'))).toBeNull()
    useDoc.getState().undo()
    expect(useDoc.getState().doc.nodes).toEqual(before.nodes)
    expect(useDoc.getState().doc.edges).toEqual(before.edges)
    expect(fixOf(endedAt('ci'))).not.toBeNull()
  })

  it('what a fix made is selected by the store: no going, though the Show before it was one', async () => {
    stage('hour')
    showFinding(findings().find((candidate) => candidate.code === 'endedBadly')!)
    expect(selectedByGoing(ui().selection)).toBe(true)
    await fixFinding(endedAt('ci'))
    expect(ui().selection.nodeIds.length + ui().selection.edgeIds.length).toBeGreaterThan(0)
    expect(selectedByGoing(ui().selection)).toBe(false)
  })

  it('with no finding given: of the one whose Show was pressed last when it brings a fix, else of the first that does', async () => {
    vi.mocked(sharedFindingsOf).mockReturnValueOnce([waits, endedAt('ci'), endedAt('review')])
    stage('hour', twoBadEnds())
    const [, ci, review] = findings()
    expect(fixOf(ci)).not.toBeNull()
    expect(fixOf(review)).not.toBeNull()
    const said = fixOf(review)!.say
    expect(said).not.toBe(fixOf(ci)!.say)
    // The reviewer's was shown last: it is the one that is fixed, though CI's comes first in the list.
    showFinding(review)
    // Which finding that is can be asked: the tab prints the chord of "Fix it" on that row's button.
    expect(findingToFix()).toBe(review)
    await fixFinding()
    expect(ui().toasts.map((toast) => toast.message)).toEqual([said])
    expect(fixOf(endedAt('review'))).toBeNull()
    expect(fixOf(endedAt('ci'))).not.toBeNull()
    // The reviewer's no longer brings one: "Fix it" is about the first that does, in the list of the run as it is now.
    expect(findingToFix()?.at).toBe('ci')
    expect(findingToFix()).toBe(findings().find((one) => fixOf(one) !== null))
  })

  it('a Show of a finding that brings no fix leaves "Fix it" with the first that does; with no fix anywhere nothing happens', async () => {
    vi.mocked(sharedFindingsOf).mockReturnValueOnce([waits, endedAt('ci')])
    stage('hour')
    const [first, ci] = findings()
    showFinding(first)
    const said = fixOf(ci)!.say
    await fixFinding()
    expect(ui().toasts.map((toast) => toast.message)).toEqual([said])
    // Nothing offers a fix: the drawing, the selection and the toasts stay as they are.
    vi.mocked(sharedFindingsOf).mockReturnValueOnce([waits])
    run().rerun({ reseed: true })
    expect(findings().every((finding) => fixOf(finding) === null)).toBe(true)
    expect(findingToFix()).toBeNull()
    const doc = useDoc.getState().doc
    const selection = ui().selection
    useUI.setState({ toasts: [] })
    await fixFinding()
    await fixFinding(waits)
    expect(useDoc.getState().doc).toBe(doc)
    expect(ui().selection).toBe(selection)
    expect(ui().toasts).toEqual([])
  })

  it('puts the finding’s diagram on the stage first when it is inside a shape, and changes it there', async () => {
    stage('hour')
    const inside: WorthALook = { ...endedAt('planner/write'), advice: { code: 'badEndsHere', at: { node: 'write', diagram: 'plan' } } }
    vi.mocked(fixesFor).mockReturnValueOnce([
      {
        id: 'rename',
        label: 'Call it Written',
        say: 'Called it Written.',
        apply: (draft) => {
          draft.nodes.write.label = 'Written'
          return { nodes: ['write'], edges: [] }
        },
      },
    ])
    expect(useDoc.getState().doc.openDiagramId ?? null).toBeNull()
    await settled(fixFinding(inside))
    const doc = useDoc.getState().doc
    expect(doc.openDiagramId).toBe('plan')
    expect(doc.nodes.write.label).toBe('Written')
    expect(ui().selection).toEqual({ nodeIds: ['write'], edgeIds: [] })
    expect(ui().toasts.map((toast) => toast.message)).toEqual(['Called it Written.'])
    // One step: undone, the shape has its name back.
    useDoc.getState().undo()
    expect(useDoc.getState().doc.nodes.write.label).toBe('Write')
  })
})

describe('“Show the shape’s properties” where the side panel’s two parts are closed', () => {
  const CLOSED = { layers: false, inspector: false }
  /** The deed on the row of the coder, with the panel closed as a person's hide or the simple UI leaves it. */
  function shown(): unknown[] {
    useUI.setState({ panels: CLOSED, sidePanel: 'design' })
    stage('one')
    pick({ case: reading()!.work[0].case, row: listedAt('coder').id })
    showProperties()
    return [ui().selection.nodeIds, ui().sidePanel, ui().panels]
  }
  afterEach(() => {
    startShell(null)
    useUI.setState({ panels: { layers: true, inspector: true } })
  })

  it('in the simple UI (UI-v2) lays Design with the properties on', () => {
    startShell('lean')
    expect(shown()).toEqual([['coder'], 'design', { layers: false, inspector: true }])
  })

  it('in the classic UI lays Design and switches no part on, as it always did (a guard)', () => {
    expect(shown()).toEqual([['coder'], 'design', CLOSED])
  })
})
