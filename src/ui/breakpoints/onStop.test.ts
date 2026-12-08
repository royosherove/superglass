// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { doc, resetApp, toasts, ui } from '../../commands/defs/testkit'
import { WATCH_HINT_AT_STOP } from '../../factory/words/watch'
import type { FakeCamera } from '../../commands/defs/testkit'
import { runBeats, runReader, useRun } from '../../factory'
import { goToNextBreak, runStandsAtStop } from '../../factory/breakStop'
import { factoryDoc, scenario } from '../../factory/engine/testkit'
import { DEFAULT_FACTORY_DOC } from '../../model/factory'
import type { ArchDocument } from '../../model/types'
import { flowStopSentence, shapeInSentence } from '../../runDebug/words'
import { bridge } from '../../scene/bridge'
import { flowEngine } from '../../sim/simStore'
import { clearAllBreakpoints, putBackBreakpoints, setBreakpoints, useRunDebug } from '../../store/runDebug'
import type { RunStop } from '../../store/runDebug'
import { startShell } from '../../store/shellChoice'
import { messageLife } from '../../store/uiStore'
import { asWhereNoFolderCame, folderHasCome, placeLineStands } from '../chrome/leanStands'
import * as onStop from './onStop'
import { installBreakStops } from './onStop'

/** The stop's sentence for the simple UI's chip, as the file answers it (undefined before the export is laid). */
const stopSaysNow = (): string | null | undefined => (onStop as { stopSaysNow?: () => string | null }).stopSaysNow?.()

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * What happens when a run stops at a breakpoint (the brief's rule 5), on the commands' small document (a, b and
 * c in a row; work starts at a): the stop is written as the clock writes it, here by "Go on to the next
 * breakpoint", which plays nothing.
 */

const run = () => useRun.getState()
const stopped = (): RunStop => {
  const stop = useRunDebug.getState().stopped
  if (!stop) throw new Error('the run did not stop')
  return stop
}
/** The sentence of the stop that is up, or undefined. */
const sentence = (): string | undefined => toasts().find((message) => /^(Paused at|Passed|Ended at|Work begins at) /.test(message))

/** Two shapes in a row and a story of one step, whose work ends at the second. */
function toldToItsEnd(): ArchDocument {
  const drawing = factoryDoc(
    [
      { id: 'tickets', label: 'Tickets', role: 'source', every: 600 },
      { id: 'done', label: 'Done' },
    ],
    [{ id: 'e1', from: 'tickets', to: 'done' }],
  )
  const told = scenario({ id: 's_told', name: 'One ticket', steps: [{ id: 's1', hops: [{ edge: 'e1' }], say: 'Done.' }] })
  drawing.factory = { scenarios: [told], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
  return drawing
}

let camera: FakeCamera

function open(view: 'story' | 'simulate'): void {
  ui().setFactoryView(view)
  run().wantPart(view === 'simulate' ? 'load' : 'lead')
  run().ensure()
}

beforeAll(() => installBreakStops())

beforeEach(() => {
  vi.useFakeTimers()
  camera = resetApp()
  // A stage, as far as "bring a shape into view" and "draw a frame" ask for one.
  bridge.store = { getState: () => ({ invalidate: () => {} }) } as unknown as typeof bridge.store
  useRunDebug.setState({ kept: [], stopped: null, byStop: null })
  run().follow(null)
})

afterEach(() => {
  bridge.store = null
  vi.useRealTimers()
})

describe('at a breakpoint’s stop, in a run that goes in time', () => {
  beforeEach(() => {
    open('simulate')
    setBreakpoints(doc(), ['b'], true)
    expect(goToNextBreak()).toBe(true)
  })

  it('the piece that arrived is taken in hand as the stop’s own taking, and the camera stays the person’s', () => {
    expect(run().followCase).toBe(stopped().case)
    expect(useRunDebug.getState().byStop).toBe(stopped().case)
    expect(run().cameraHeld).toBe(false)
  })

  it('the shape comes into view by the least move', () => {
    expect(camera.calls).toContainEqual(['fit', ['b'], { least: true }])
  })

  it('the sentence names the shape and the work, as the list of all work calls it', () => {
    const name = runReader()?.cases().find((work) => work.case === stopped().case)?.name ?? ''
    expect(name).not.toBe('')
    // The values of a stop were not seen yet in this visit: the message ends with how they are found.
    expect(sentence()).toBe(`Paused at ${doc().nodes.b.label}: ${name[0].toLowerCase()}${name.slice(1)}. ${WATCH_HINT_AT_STOP}`)
  })

  it('the sentence stays for as long as the run stands there, and goes when the run goes on', () => {
    const said = sentence()
    expect(said).toBeDefined()
    vi.advanceTimersByTime(4 * messageLife(said ?? ''))
    expect(runStandsAtStop()).toBe(true)
    expect(sentence()).toBe(said)
    run().seek(stopped().time + 1)
    expect(runStandsAtStop()).toBe(false)
    expect(sentence()).toBeUndefined()
    // No timer is left behind: nothing says it again.
    vi.advanceTimersByTime(60_000)
    expect(sentence()).toBeUndefined()
  })

  it('the sentence is the run’s, of AI factory: it goes in Basic, with no timer left, and is said again on the way back while the run still stands there', () => {
    const said = sentence()
    expect(said).toBeDefined()
    ui().setAppMode('basic')
    expect(sentence()).toBeUndefined()
    vi.advanceTimersByTime(60_000)
    expect(sentence()).toBeUndefined()
    ui().setAppMode('factory')
    expect(runStandsAtStop()).toBe(true)
    expect(sentence()).toBe(said)
    vi.advanceTimersByTime(4 * messageLife(said ?? ''))
    expect(sentence()).toBe(said)
  })

  it('before a room the sentence stays: the room is told why what is presented stands, until the presenter goes on', () => {
    const said = sentence()
    ui().setPresenting(true)
    vi.advanceTimersByTime(4 * messageLife(said ?? ''))
    expect(sentence()).toBe(said)
    run().seek(stopped().time + 1)
    expect(sentence()).toBeUndefined()
    ui().setPresenting(false)
    vi.advanceTimersByTime(60_000)
    expect(sentence()).toBeUndefined()
  })

  it('the sentence goes with its sign: cleared at the stop, by either clear, it is taken down at once though the run stands there; put back or set again, it is said again', () => {
    const said = sentence()
    expect(said).toBeDefined()
    clearAllBreakpoints(doc())
    expect(runStandsAtStop()).toBe(true)
    expect(sentence()).toBeUndefined()
    // No timer is left behind: nothing says it again while the breakpoint is gone.
    vi.advanceTimersByTime(60_000)
    expect(sentence()).toBeUndefined()
    putBackBreakpoints(doc())
    expect(sentence()).toBe(said)
    vi.advanceTimersByTime(4 * messageLife(said ?? ''))
    expect(sentence()).toBe(said)
    // The one clear, on the shape the run stands at; and the breakpoint set there again.
    setBreakpoints(doc(), ['b'], false)
    expect(sentence()).toBeUndefined()
    setBreakpoints(doc(), ['b'], true)
    expect(sentence()).toBe(said)
  })

  it('a breakpoint set or cleared on another shape leaves the sentence as it is: one message, said once', () => {
    const said = sentence()
    const up = () => ui().toasts.filter((one) => one.message === said).map((one) => one.id)
    const before = up()
    expect(before).toHaveLength(1)
    setBreakpoints(doc(), ['c'], true)
    setBreakpoints(doc(), ['c'], false)
    expect(up()).toEqual(before)
  })

  it('a piece the person then follows themselves is theirs: it is no longer the stop’s taking', () => {
    const other = runReader()?.cases().find((work) => work.case !== stopped().case)?.case
    expect(other).toBeDefined()
    run().follow(other ?? null)
    expect(useRunDebug.getState().byStop).toBeNull()
  })
})

describe('at a breakpoint’s stop, in a run that goes in steps', () => {
  it('nothing is followed and the list of steps is the one before the stop', () => {
    open('story')
    setBreakpoints(doc(), ['b'], true)
    const steps = runBeats()
    expect(goToNextBreak()).toBe(true)
    expect(stopped().beat).toBe(run().beat)
    expect(run().followCase).toBeNull()
    expect(useRunDebug.getState().byStop).toBeNull()
    expect(runBeats()).toBe(steps)
    expect(sentence()).toMatch(new RegExp(`^Paused at ${doc().nodes.b.label}: `))
  })

  it('where the work ends no piece stands on the step’s picture either: the sentence says “Ended at”', () => {
    resetApp(toldToItsEnd())
    open('story')
    setBreakpoints(doc(), ['done'], true)
    expect(goToNextBreak()).toBe(true)
    expect(stopped()).toMatchObject({ shape: 'done', does: 'ends' })
    expect(sentence()).toMatch(/^Ended at Done: /)
  })
})

describe('at a breakpoint’s stop of Basic’s data flow', () => {
  it('the sentence goes with its sign too: cleared, it is taken down though the flow stands there; put back, it is said again', () => {
    ui().setAppMode('basic')
    // No stage: Basic brings a shape into view by moving the stage's own camera, which this case does not hold.
    bridge.store = null
    setBreakpoints(doc(), ['b'], true)
    // The flow paused at the shape by its own clock, and the stop is written as the clock writes it.
    useRunDebug.setState({ flowStopped: { shape: 'b', time: flowEngine.stats.time } })
    const said = flowStopSentence(shapeInSentence(doc().nodes.b.label))
    expect(toasts()).toContain(said)
    clearAllBreakpoints(doc())
    expect(toasts()).not.toContain(said)
    vi.advanceTimersByTime(60_000)
    expect(toasts()).not.toContain(said)
    putBackBreakpoints(doc())
    expect(toasts()).toContain(said)
  })
})

describe('a breakpoint that the telling will not stop at', () => {
  const warning = (): string[] => toasts().filter((message) => /will not stop this story/.test(message))

  it('is said once as the telling starts to play: the story’s work begins at “a”, no step brings it there', () => {
    open('story')
    setBreakpoints(doc(), ['a'], true)
    run().play()
    expect(warning()).toEqual([`A breakpoint on ${doc().nodes.a.label} will not stop this story: no step of it brings work there.`])
    run().pause()
    // Said once for this telling and these breakpoints: not again when it has gone and Play is pressed again.
    vi.advanceTimersByTime(60_000)
    expect(warning()).toEqual([])
    run().play()
    expect(warning()).toEqual([])
    run().pause()
  })

  it('is not said of a breakpoint a step stops at, nor in a run that goes in time', () => {
    open('story')
    setBreakpoints(doc(), ['b'], true)
    run().play()
    run().pause()
    expect(warning()).toEqual([])
    open('simulate')
    setBreakpoints(doc(), ['a'], true)
    run().play()
    run().pause()
    expect(warning()).toEqual([])
  })
})

describe('a stop for another reason', () => {
  it('is not this module’s: nothing is followed, nothing is said, the camera is left alone', () => {
    open('simulate')
    const record = run().run
    if (!record) throw new Error('no run')
    useRunDebug.setState({ stopped: { run: record, time: 5, beat: null, station: 'b', shape: 'b', scope: '', case: 0, item: 0, does: 'stays', why: 'step' as RunStop['why'] } })
    expect(run().followCase).toBeNull()
    expect(sentence()).toBeUndefined()
    expect(camera.calls.filter(([name]) => name === 'fit')).toEqual([])
  })
})

/*
 * The simple UI (UI-v2): where its place line stands, a chip of that line says where the run stands
 * (src/ui/lean/Chips.tsx) and no message is said, as where the stepping card says it: ONE PLACE SAYS IT. Each
 * case ends with the classic UI in use and no folder come.
 */
describe('the stop and the place line of the simple UI', () => {
  beforeEach(() => {
    open('simulate')
    setBreakpoints(doc(), ['b'], true)
  })

  afterEach(() => {
    startShell(null)
    asWhereNoFolderCame()
    ui().setShowUI(true)
  })

  it('says no message at a stop while the place line stands, and answers the stop’s sentence for the line’s chip; as the line goes the message is said and kept up; as the line comes back it is taken back', () => {
    startShell('lean')
    folderHasCome()
    expect(placeLineStands()).toBe(true)
    expect(goToNextBreak()).toBe(true)
    expect(sentence()).toBeUndefined()
    const name = runReader()?.cases().find((work) => work.case === stopped().case)?.name ?? ''
    const says = `Paused at ${doc().nodes.b.label}: ${name[0].toLowerCase()}${name.slice(1)}. ${WATCH_HINT_AT_STOP}`
    expect(stopSaysNow()).toBe(says)
    // The interface is hidden: no line is on the screen, and the stop is a message again, kept up for as long as the run stands there.
    ui().setShowUI(false)
    expect(sentence()).toBe(says)
    vi.advanceTimersByTime(messageLife(says) * 3)
    expect(sentence()).toBe(says)
    ui().setShowUI(true)
    expect(sentence()).toBeUndefined()
    expect(stopSaysNow()).toBe(says)
    // The breakpoint is cleared: the sentence goes with its sign, and the chip has nothing to say.
    clearAllBreakpoints(doc())
    expect(stopSaysNow()).toBeNull()
  })

  it('says the stop as a message with no place line, in the classic UI and in the simple UI until its folder has come, and answers the same sentence; hiding the interface there says nothing anew (a guard)', () => {
    startShell('lean')
    expect(placeLineStands()).toBe(false)
    expect(goToNextBreak()).toBe(true)
    const says = sentence()
    expect(says).toMatch(/^Paused at /)
    expect(stopSaysNow()).toBe(says)
    const held = ui().toasts.map((toast) => toast.id)
    ui().setShowUI(false)
    ui().setShowUI(true)
    expect(ui().toasts.map((toast) => toast.id)).toEqual(held)
  })
})
