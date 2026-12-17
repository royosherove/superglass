// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { doc, resetApp, toasts, ui } from '../../commands/defs/testkit'
import { WATCH_HINT_AT_STOP } from '../../factory/words/watch'
import type { FakeCamera } from '../../commands/defs/testkit'
import { runBeats, runReader, useRun } from '../../factory'
import { goToNextBreak, runStandsAtStop } from '../../factory/breakStop'
import { advancePlayback } from '../../factory/playback'
import { factoryDoc, scenario } from '../../factory/engine/testkit'
import { DEFAULT_FACTORY_DOC } from '../../model/factory'
import type { ArchDocument } from '../../model/types'
import { flowStopSentence, shapeInSentence, stopCount } from '../../runDebug/words'
import { bridge } from '../../scene/bridge'
import { flowEngine, useSim } from '../../sim/simStore'
import { clearAllBreakpoints, putBackBreakpoints, setBreakpoints, useRunDebug } from '../../store/runDebug'
import type { RunStop } from '../../store/runDebug'
import { startShell } from '../../store/shellChoice'
import { currentViewState } from '../../remote/uiActions'
import { messageLife } from '../../store/uiStore'
import { asWhereNoFolderCame, folderHasCome, placeLineStands } from '../chrome/leanStands'
import { StageStatus } from '../chrome/StageStatus'
import * as onStop from './onStop'
import { breakpointsSaidNow, installBreakStops, sentenceOf, stopCountNow } from './onStop'
import { stopFacts } from '../runWatch/facts'
import { watchRows } from '../runWatch/rows'

/** The stop's sentence for the simple UI's chip, as the file answers it (undefined before the export is laid). */
const stopSaysNow = (): string | null | undefined => (onStop as { stopSaysNow?: () => string | null }).stopSaysNow?.()
/** What is said of the stop to an agent that reads the view, as the file answers it (undefined before the export is laid). */
const stopSaidNow = (): { words: string; rows: string[] } | null | undefined => (onStop as { stopSaidNow?: () => { words: string; rows: string[] } | null }).stopSaidNow?.()
/** What is said of the stop with no hint of the pointer, as the file answers it (undefined before the export is laid). */
const stopWordsNow = (): string | null | undefined => (onStop as { stopWordsNow?: () => string | null }).stopWordsNow?.()

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * What happens when a run stops at a breakpoint (the brief's rule 5), on the commands' small document (a, b and
 * c in a row; work starts at a): the stop is written as the clock writes it, here by the jump to the next
 * breakpoint, which plays nothing.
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

  it('what is said of the stop is the sentence of the flow, which has no hint of the pointer: the chip’s words to the letter, and nothing once the breakpoint is cleared', () => {
    ui().setAppMode('basic')
    bridge.store = null
    useRunDebug.setState({ flowStopped: null })
    setBreakpoints(doc(), ['b'], true)
    expect(stopWordsNow()).toBeNull()
    useRunDebug.setState({ flowStopped: { shape: 'b', time: flowEngine.stats.time } })
    expect(stopWordsNow()).toBe(flowStopSentence(shapeInSentence(doc().nodes.b.label)))
    expect(stopSaysNow()).toBe(stopWordsNow())
    clearAllBreakpoints(doc())
    expect(stopWordsNow()).toBeNull()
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

describe('at a breakpoint’s stop of a recorded run', () => {
  it('the shape comes into view as at any stop, and the report of the tab keeps the window that it said before; of a run that is not recorded it says the window as it is', () => {
    open('simulate')
    const record = run().run
    if (!record) throw new Error('no run')
    const source = record.source
    // A camera that goes somewhere when it is asked to fit a shape.
    let at = 0
    const fit: FakeCamera['fit'] = (what, options) => {
      camera.fit(what, options)
      at += 100
    }
    bridge.camera = { ...camera, fit, getPose: () => ({ ...camera.getPose(), target: [at, 0, 0] }) }
    const said = (): number | undefined => currentViewState().camera?.target[0]
    const came = (): number => camera.calls.filter(([name, what, options]) => name === 'fit' && JSON.stringify([what, options]) === JSON.stringify([['b'], { least: true }])).length
    try {
      for (const recorded of [false, true, false]) {
        useRunDebug.setState({ kept: [], stopped: null, byStop: null })
        run().follow(null)
        run().restart()
        run().pause()
        setBreakpoints(doc(), ['b'], true)
        record.source = recorded ? 'recorded' : source
        const before = said()
        const fits = came()
        expect(goToNextBreak()).toBe(true)
        // The stage moved, whatever the run is: the stop is the person's to see.
        expect([stopped().shape, came(), at]).toEqual(['b', fits + 1, (before ?? 0) + 100])
        expect([recorded, said()]).toEqual([recorded, recorded ? before : at])
        record.source = source
        expect(said()).toBe(at)
      }
    } finally {
      record.source = source
    }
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
 * (src/ui/lean/Chips.tsx) and no message is said: ONE PLACE SAYS IT TO THE EYE. Each case ends with the classic
 * UI in use and no folder come.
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

  it('says no message at a stop while the place line stands, and answers the stop’s sentence, its count and the hint for the line’s chip; as the line goes the message is said with no count and kept up; as the line comes back it is taken back', () => {
    startShell('lean')
    folderHasCome()
    expect(placeLineStands()).toBe(true)
    expect(goToNextBreak()).toBe(true)
    expect(sentence()).toBeUndefined()
    const name = runReader()?.cases().find((work) => work.case === stopped().case)?.name ?? ''
    const stop = `Paused at ${doc().nodes.b.label}: ${name[0].toLowerCase()}${name.slice(1)}.`
    const says = `${stop} ${WATCH_HINT_AT_STOP}`
    const chip = `${stop} ${stopCount(1, STOPS)} ${WATCH_HINT_AT_STOP}`
    expect(stopSaysNow()).toBe(chip)
    // The interface is hidden: no line is on the screen, and the stop is a message again, with no count, kept up for as long as the run stands there.
    ui().setShowUI(false)
    expect(sentence()).toBe(says)
    vi.advanceTimersByTime(messageLife(says) * 3)
    expect(sentence()).toBe(says)
    ui().setShowUI(true)
    expect(sentence()).toBeUndefined()
    expect(stopSaysNow()).toBe(chip)
    // The breakpoint is cleared: the sentence goes with its sign, and the chip has nothing to say.
    clearAllBreakpoints(doc())
    expect(stopSaysNow()).toBeNull()
  })

  it('says the stop as a message with no place line, in the classic UI and in the simple UI until its folder has come: the same sentence and hint, and no count; hiding the interface there says nothing anew (a guard)', () => {
    startShell('lean')
    expect(placeLineStands()).toBe(false)
    expect(goToNextBreak()).toBe(true)
    const says = sentence()
    expect(says).toBe(`${sentenceOf(stopped())} ${WATCH_HINT_AT_STOP}`)
    expect(stopSaysNow()).toBe(`${sentenceOf(stopped())} ${stopCount(1, STOPS)} ${WATCH_HINT_AT_STOP}`)
    const held = ui().toasts.map((toast) => toast.id)
    ui().setShowUI(false)
    ui().setShowUI(true)
    expect(ui().toasts.map((toast) => toast.id)).toEqual(held)
  })

  it('answers what is said of the stop with no hint of the pointer, the sentence and the count, where the chip’s words end with the hint; the same with no place line; nothing where the chip has nothing to say', () => {
    startShell('lean')
    folderHasCome()
    expect(stopWordsNow()).toBeNull()
    expect(goToNextBreak()).toBe(true)
    const name = runReader()?.cases().find((work) => work.case === stopped().case)?.name ?? ''
    const says = `Paused at ${doc().nodes.b.label}: ${name[0].toLowerCase()}${name.slice(1)}. ${stopCount(1, STOPS)}`
    expect(stopWordsNow()).toBe(says)
    expect(stopSaysNow()).toBe(`${says} ${WATCH_HINT_AT_STOP}`)
    asWhereNoFolderCame()
    expect(placeLineStands()).toBe(false)
    expect(stopWordsNow()).toBe(says)
    startShell(null)
    expect(stopWordsNow()).toBe(says)
    // The breakpoint is cleared at the stop: the sentence goes with its sign.
    clearAllBreakpoints(doc())
    expect([stopWordsNow(), stopSaysNow()]).toEqual([null, null])
    putBackBreakpoints(doc())
    expect(stopWordsNow()).toBe(says)
    // A step of the stepping card put the run there: no stop at a breakpoint.
    useRunDebug.setState({ stopped: { ...stopped(), why: 'step' } })
    expect([stopWordsNow(), stopSaysNow()]).toEqual([null, null])
    // The run goes on: no stop stands.
    useRunDebug.setState({ stopped: { ...stopped(), why: 'breakpoint' } })
    expect(stopWordsNow()).toBe(says)
    run().seek(stopped().time + 1)
    expect([stopWordsNow(), stopSaysNow()]).toEqual([null, null])
  })
})

/** The stops at the breakpoint on “b” in the whole run of the commands' small document. */
const STOPS = 48

/** Plays the run on, frame by frame as the clock does, until it stands again. */
function playToStop(): void {
  run().play()
  for (let frames = 0; run().playing && frames < 60 * 240; frames++) advancePlayback(1 / 60)
}

describe('which stop it is and how many there are, said after the sentence of a stop', () => {
  beforeEach(() => {
    open('simulate')
    setBreakpoints(doc(), ['b'], true)
    startShell('lean')
    folderHasCome()
  })

  afterEach(() => {
    startShell(null)
    asWhereNoFolderCame()
    ui().setShowUI(true)
  })

  it('counts from the stop that Play makes, stop after stop of the jump: the sentence, a blank and the count, and the hint after both', () => {
    playToStop()
    expect(sentenceOf(stopped())).toBe('Paused at Route: task 1.')
    expect([stopWordsNow(), stopCountNow(), stopSaysNow()]).toEqual([`Paused at Route: task 1. ${stopCount(1, STOPS)}`, stopCount(1, STOPS), `Paused at Route: task 1. ${stopCount(1, STOPS)} ${WATCH_HINT_AT_STOP}`])
    expect(goToNextBreak()).toBe(true)
    expect(stopWordsNow()).toBe(`Paused at Route: task 2. ${stopCount(2, STOPS)}`)
    expect(goToNextBreak()).toBe(true)
    expect([stopWordsNow(), stopCountNow()]).toEqual([`Paused at Route: task 3. ${stopCount(3, STOPS)}`, stopCount(3, STOPS)])
  })

  it('the message of a stop has no count, where no place line stands: the sentence and the hint', () => {
    playToStop()
    expect(sentence()).toBeUndefined()
    ui().setShowUI(false)
    expect(sentence()).toBe(`Paused at Route: task 1. ${WATCH_HINT_AT_STOP}`)
    expect(toasts().join(' ')).not.toContain(stopCount(1, STOPS))
  })

  it('says no count where the person follows another piece of work than the stop names, the count of that piece where they follow the piece of the stop, and the count of all once they let it go', () => {
    playToStop()
    expect(goToNextBreak()).toBe(true)
    const says = sentenceOf(stopped())
    const other = runReader()?.cases().find((work) => work.case !== stopped().case)?.case
    expect(other).toBeDefined()
    run().follow(other ?? null)
    expect([stopWordsNow(), stopCountNow(), stopSaysNow()]).toEqual([says, null, `${says} ${WATCH_HINT_AT_STOP}`])
    run().follow(stopped().case)
    expect([stopWordsNow(), stopCountNow()]).toEqual([`${says} ${stopCount(1, 1)}`, stopCount(1, 1)])
    run().follow(null)
    expect([stopWordsNow(), stopCountNow()]).toEqual([`${says} ${stopCount(2, STOPS)}`, stopCount(2, STOPS)])
  })

  it('follows the breakpoints: no count while a breakpoint on another shape would make the stop of that moment its own, the count again once that one is cleared, and none once the breakpoint of the stop is cleared', () => {
    playToStop()
    expect(goToNextBreak()).toBe(true)
    const says = sentenceOf(stopped())
    // Work comes to “b” in the moment in which it begins at “a”: with a breakpoint there too the clock would stop for “a”.
    setBreakpoints(doc(), ['a'], true)
    expect([stopWordsNow(), stopCountNow()]).toEqual([says, null])
    setBreakpoints(doc(), ['a'], false)
    expect(stopWordsNow()).toBe(`${says} ${stopCount(2, STOPS)}`)
    clearAllBreakpoints(doc())
    expect([stopWordsNow(), stopCountNow()]).toEqual([null, null])
  })

  it('says no count on a plain diagram, also while a run of AI factory still stands at its stop: a data flow keeps no record', () => {
    playToStop()
    expect(stopCountNow()).toBe(stopCount(1, STOPS))
    ui().setAppMode('basic')
    bridge.store = null
    useRunDebug.setState({ flowStopped: null })
    expect([stopWordsNow(), stopCountNow()]).toEqual([null, null])
    useRunDebug.setState({ flowStopped: { shape: 'b', time: flowEngine.stats.time } })
    expect([stopWordsNow(), stopCountNow(), stopSaysNow()]).toEqual([flowStopSentence(shapeInSentence(doc().nodes.b.label)), null, flowStopSentence(shapeInSentence(doc().nodes.b.label))])
  })
})

/** Mounts the stage's status region over the real stores and hands the road every sentence that it is told, in order, and a wait past its settle. */
function withRegion(road: (told: () => string[], settle: () => void) => void): void {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const told: string[] = []
  let shown = ''
  const settle = (): void => {
    // In small steps, so that each text the region shows on the way counts as one sentence told.
    for (let step = 0; step < 8; step++) {
      act(() => void vi.advanceTimersByTime(50))
      const text = host.querySelector('[data-testid="stage-status"]')?.textContent ?? ''
      if (text !== shown) told.push(text.trim())
      shown = text
    }
  }
  try {
    act(() => root.render(createElement(StageStatus)))
    road(() => told, settle)
  } finally {
    act(() => root.unmount())
    host.remove()
  }
}

describe('the stop and the stage’s status region, which a screen reader hears', () => {
  afterEach(() => {
    run().pause()
    useSim.setState({ playing: false })
    useRunDebug.setState({ cardAway: false })
    startShell(null)
    asWhereNoFolderCame()
  })

  /** A run in time with a breakpoint on “b”, before the region comes: the view it opens in is no news of these cases. */
  function aRunWithABreakpoint(): void {
    open('simulate')
    setBreakpoints(doc(), ['b'], true)
  }

  /** The run plays and is stopped at the breakpoint, then taken on to its next stop from that pause. */
  function toTwoStops(settle: () => void): void {
    act(() => run().play())
    settle()
    act(() => void goToNextBreak())
    settle()
    act(() => void goToNextBreak())
    settle()
  }

  it('where the place line of the simple UI stands it is told the sentence of each stop once, with no hint of the pointer, in the place of “Scenario paused”: as the run stops, and after the jump from that pause', () => {
    aRunWithABreakpoint()
    startShell('lean')
    folderHasCome()
    withRegion((told, settle) => {
      toTwoStops(settle)
      const [playing, first, second, ...more] = told()
      expect(playing).toBe('Scenario playing')
      expect(first).toMatch(/^Paused at .*\.$/)
      expect(first).not.toContain(WATCH_HINT_AT_STOP)
      expect(second).toBe(stopWordsNow())
      expect(second).not.toBe(first)
      expect(more).toEqual([])
      act(() => run().play())
      settle()
      expect(told().at(-1)).toBe('Scenario playing')
    })
  })

  it('where the place line stands it is told which stop it is with the sentence, once: a count that turns under a stop that stands is read in the chip and is not told again', () => {
    aRunWithABreakpoint()
    startShell('lean')
    folderHasCome()
    withRegion((told, settle) => {
      act(() => playToStop())
      settle()
      expect(told().at(-1)).toBe(`Paused at Route: task 1. ${stopCount(1, STOPS)}`)
      const heard = told().length
      // The person follows the piece of the stop themselves, then lets it go: the count turns twice, the stop is the same.
      act(() => run().follow(null))
      act(() => run().follow(stopped().case))
      settle()
      expect(stopCountNow()).toBe(stopCount(1, 1))
      act(() => run().follow(null))
      settle()
      expect(told()).toHaveLength(heard)
      act(() => void goToNextBreak())
      settle()
      expect(told().slice(heard)).toEqual([`Paused at Route: task 2. ${stopCount(2, STOPS)}`])
    })
  })

  it.each([
    ['in the classic UI', null],
    ['in the simple UI until its folder has come', 'lean'],
  ] as const)('%s it is told “Scenario paused” as the run stops, nothing of the stop, and nothing after the jump from that pause', (_where, shell) => {
    aRunWithABreakpoint()
    startShell(shell)
    withRegion((told, settle) => {
      toTwoStops(settle)
      expect(told()).toEqual(['Scenario playing', 'Scenario paused'])
    })
  })

  it('it is told “Scenario at the end” when a run by the clock has played out, and “Scenario paused” where the run is paused before its end', () => {
    open('simulate')
    withRegion((told, settle) => {
      act(() => run().play())
      settle()
      act(() => advancePlayback(1 / 60))
      act(() => run().pause())
      settle()
      act(() => run().play())
      settle()
      act(() => playToStop())
      settle()
      expect([run().motion, told()]).toEqual(['time', ['Scenario playing', 'Scenario paused', 'Scenario playing', 'Scenario at the end']])
    })
  })

  it('it is told “Scenario at the end” when a story has played to its last step', () => {
    open('story')
    withRegion((told, settle) => {
      act(() => run().play())
      settle()
      act(() => playToStop())
      settle()
      expect([run().motion, told()]).toEqual(['beats', ['Scenario playing', 'Scenario at the end']])
    })
  })

  it('a step of the stepping card tells it nothing, and what else the breakpoints’ store keeps does not wake it', () => {
    aRunWithABreakpoint()
    startShell('lean')
    folderHasCome()
    withRegion((told, settle) => {
      toTwoStops(settle)
      const heard = told().length
      expect(heard).toBe(3)
      const timers = vi.getTimerCount()
      act(() => useRunDebug.setState({ byStop: null }))
      act(() => useRunDebug.setState({ cardAway: true }))
      expect(vi.getTimerCount()).toBe(timers)
      act(() => useRunDebug.setState({ stopped: { ...stopped(), why: 'step' } }))
      settle()
      expect(told()).toHaveLength(heard)
    })
  })

  it('on a plain diagram it is told where the data flow paused at a breakpoint, in the place of “Data flow paused”', () => {
    ui().setAppMode('basic')
    // No stage: Basic brings a shape into view by moving the stage's own camera, which this case does not hold.
    bridge.store = null
    startShell('lean')
    folderHasCome()
    setBreakpoints(doc(), ['b'], true)
    withRegion((told, settle) => {
      act(() => useSim.setState({ playing: true }))
      settle()
      // The flow paused at the shape by its own clock, and the stop is written as the clock writes it.
      act(() => {
        useSim.setState({ playing: false })
        useRunDebug.setState({ flowStopped: { shape: 'b', time: flowEngine.stats.time } })
      })
      settle()
      expect(told()).toEqual(['Data flow playing', flowStopSentence(shapeInSentence(doc().nodes.b.label))])
    })
  })
})

describe('what is said of the stop to an agent that reads the view', () => {
  beforeEach(() => {
    open('simulate')
    setBreakpoints(doc(), ['b'], true)
  })

  afterEach(() => {
    startShell(null)
    asWhereNoFolderCame()
    ui().setShowUI(true)
  })

  it('is what is said of the stop, with its count, and the rows of the watch window in their order: the same in the simple UI and in the classic one', () => {
    playToStop()
    const classic = stopSaidNow()
    expect(classic).toEqual({ words: `Paused at Route: task 1. ${stopCount(1, STOPS)}`, rows: watchRows(stopFacts()!).rows.map((row) => row.words) })
    expect(classic?.words).toBe(stopWordsNow())
    expect(classic?.rows.length).toBeGreaterThan(2)
    startShell('lean')
    folderHasCome()
    expect(stopSaidNow()).toEqual(classic)
  })

  it('has no hint of the pointer and no row that is not of the list', () => {
    playToStop()
    expect(JSON.stringify(stopSaidNow())).not.toContain(WATCH_HINT_AT_STOP)
  })

  it('is nothing wherever nothing is said of the stop: with no stop, once the run goes on, with the breakpoint cleared at the stop, and in Basic', () => {
    expect([stopWordsNow(), stopSaidNow()]).toEqual([null, null])
    playToStop()
    expect(stopSaidNow()).not.toBeNull()
    setBreakpoints(doc(), ['b'], false)
    expect([stopWordsNow(), stopSaidNow()]).toEqual([null, null])
    setBreakpoints(doc(), ['b'], true)
    expect(stopSaidNow()).not.toBeNull()
    // Basic, whose data flow stands at no stop: the run of AI factory is not its stop.
    useRunDebug.setState({ flowStopped: null })
    ui().setAppMode('basic')
    expect([stopWordsNow(), stopSaidNow()]).toEqual([null, null])
    ui().setAppMode('factory')
    run().play()
    advancePlayback(1 / 60)
    expect([stopWordsNow(), stopSaidNow()]).toEqual([null, null])
  })

  it('of the data flow of Basic is its sentence, with no rows', () => {
    ui().setAppMode('basic')
    bridge.store = null
    useRunDebug.setState({ flowStopped: { shape: 'b', time: flowEngine.stats.time } })
    expect(stopSaidNow()).toEqual({ words: flowStopSentence(shapeInSentence(doc().nodes.b.label)), rows: [] })
  })
})

describe('what is said of the breakpoints to an agent that reads the view', () => {
  beforeEach(() => open('simulate'))

  afterEach(() => {
    startShell(null)
    asWhereNoFolderCame()
    ui().setShowUI(true)
  })

  it('is nothing with no breakpoint, and with one the shapes that have one and how many they are', () => {
    expect(breakpointsSaidNow(false)).toEqual({})
    setBreakpoints(doc(), ['b'], true)
    expect(breakpointsSaidNow(false)).toEqual({ breakpoints: { count: 1, shapes: ['b'] } })
  })

  it('at a stop is also what is said of the stop, with the id of its shape and the two numbers that its words end with', () => {
    setBreakpoints(doc(), ['b'], true)
    playToStop()
    expect(breakpointsSaidNow(false).stop).toEqual({ ...stopSaidNow(), shape: 'b', which: 1, of: STOPS })
  })

  it('of a recorded run is the breakpoints alone', () => {
    setBreakpoints(doc(), ['b'], true)
    playToStop()
    expect(breakpointsSaidNow(true)).toEqual({ breakpoints: { count: 1, shapes: ['b'] } })
  })
})
