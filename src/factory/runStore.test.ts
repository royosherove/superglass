import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The engine is tested where it lives; here a small stand-in works out a record that can be checked by hand.
vi.mock('./engine', async () => (await import('./testkit')).fakeEngine)

// What a lens reads and how a difference is said are tested where they live. Here each is a stand-in that counts
// what it is asked: the store's part is when it asks, and what it does with the answer.
const lenses = vi.hoisted(() => ({ asked: 0 }))
vi.mock('./lenses', async (original) => ({
  ...(await original<typeof import('./lenses')>()),
  readLens: (lens: string) => {
    lenses.asked++
    return lens === 'none' ? null : { lens, groups: [], focus: false, says: [`Read ${lenses.asked}`], found: [] }
  },
}))
const delta = vi.hoisted(() => ({ says: true, asked: [] as Array<{ before: number; after: number; cases: [number, number]; names: Record<string, string> }> }))
vi.mock('./words/delta', async (original) => ({
  ...(await original<typeof import('./words/delta')>()),
  describeDifference: (
    before: { leadTime: { typical: number } | null },
    after: { leadTime: { typical: number } | null },
    where?: { before: readonly unknown[]; after: readonly unknown[]; names: Record<string, string> },
  ) => {
    const was = before.leadTime?.typical ?? 0
    const is = after.leadTime?.typical ?? 0
    delta.asked.push({ before: was, after: is, cases: [where?.before.length ?? -1, where?.after.length ?? -1], names: where?.names ?? {} })
    return delta.says && was !== is ? `After your change: ${is} s typical, was ${was} s.` : null
  },
}))

// The way into and out of a shape's diagram is the stage's, with its veil and its camera; here it is the bare
// move, at once or, as on the real stage, after `transition.ms` of travelling.
const transition = vi.hoisted(() => ({ ms: 0, selects: false }))
vi.mock('../scene/diagramTransition', async () => {
  const { useDoc: docs } = await import('../store/docStore')
  const travel = async (): Promise<void> => {
    if (transition.ms > 0) await new Promise<void>((resolve) => setTimeout(resolve, transition.ms))
  }
  return {
    openDiagramOf: async (nodeId: string) => {
      await travel()
      return docs.getState().enterDiagram(nodeId)
    },
    closeTo: async (depth: number) => {
      await travel()
      let cameFrom: string | undefined
      while ((docs.getState().doc.trail?.length ?? 0) > depth) {
        cameFrom = docs.getState().doc.trail?.at(-1)?.viaNodeId
        docs.getState().exitDiagram()
      }
      if (transition.selects && cameFrom !== undefined) {
        // As on the real stage: a close ends by selecting the shape it came out of, when nothing is selected.
        const ui = (await import('../store/uiStore')).useUI.getState()
        if (ui.selection.nodeIds.length === 0 && ui.selection.edgeIds.length === 0) ui.select({ nodeIds: [cameFrom] })
      }
      return true
    },
  }
})

import type { Movie } from '../model/movie'
import type { ArchDocument, RunSummary, Scenario } from '../model/types'
import { docOf } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { movieOfRun } from './movie/auto'
import { advancePlayback, playbackIsAnimating } from './playback'
import {
  baselineReader,
  BEAT_REST,
  BEAT_SECONDS,
  beatRest,
  CAPTION_REST,
  editableScenario,
  ensureForAWhile,
  factoryGraph,
  lensReading,
  openScenario,
  pickScenario,
  playhead,
  REDO_DELAY,
  registerAdvice,
  restorePlayback,
  runBeats,
  runReader,
  showBeat,
  snapshotPlayback,
  stageScope,
  useRun,
} from './runStore'
import type { RunState } from './runStore'
import type { Finding } from './advice/types'
import { stagePicture } from './stage'
import { fake } from './testkit'
import { readingSeconds } from './words/reading'

const FRAME = 1 / 60

/**
 * Trigger → Agent → CI → Review. A visit takes 100 s at the agent, 200 s at CI and 300 s at review, so the
 * work hops at 0 s, 100 s and 300 s and the run ends at 600 s: three beats.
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

/** That many seconds of watching, a frame at a time. */
function watch(seconds: number): void {
  const frames = Math.round(seconds / FRAME)
  for (let i = 0; i < frames; i++) advancePlayback(FRAME, true)
}

const run = () => useRun.getState()

/** The moment after the last change of a what-if, a part or what was sent, when the run is worked out again (5.5). */
function moment(): void {
  vi.advanceTimersByTime(REDO_DELAY)
}

/**
 * Puts a what-if on the stage (or none) and waits the moment its run takes. Comparing is turned off first when
 * nothing is compared, as a person can (5.3): the tests that use this are about the run itself, and count what
 * is asked of the engine. The comparison that starts unasked has tests of its own.
 */
function putOn(id: string | null): void {
  run().setWhatIf(id)
  if (id !== null && run().comparing === null) run().compare(null)
  moment()
}

/** Opens a view that shows a run the moment it opens, as the lifecycle does: the view, then `ensure()`. */
function openView(view: 'story' | 'simulate' | 'observe'): void {
  useUI.getState().setFactoryView(view)
  useRun.getState().ensure()
}

function toasts(): string[] {
  return useUI.getState().toasts.map((toast) => toast.message)
}

beforeEach(() => {
  vi.useFakeTimers()
  fake.reset()
  transition.ms = 0
  transition.selects = false
  lenses.asked = 0
  delta.says = true
  delta.asked = []
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'build', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
  useDoc.getState().setDocument(line())
  useRun.setState({ speed: 1, motion: 'beats', lightBeats: true })
  // No view has said what it plays, and everything the scenario sends is on the stage, as before there were parts.
  useRun.getState().wantPart('keep')
  useRun.getState().setPart('load')
  fake.reset()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a run is made when it is needed', () => {
  it('is not made before anyone asks', () => {
    expect(run().run).toBeNull()
    expect(run().status).toBe('none')
    expect(fake.calls.startSimulation).toBe(0)
    expect(runReader()).toBeNull()
    expect(stagePicture()).toBeNull()
  })

  it('is made by Play', () => {
    run().play()
    expect(run().status).toBe('ready')
    expect(run().playing).toBe(true)
    expect(run().run?.ended).toBe(600)
    expect(run().beats).toBe(3)
    expect(fake.calls.startSimulation).toBe(1)
    expect(runReader()).not.toBeNull()
  })

  it('is made by a step, by a seek and by going to a beat, and only once', () => {
    run().stepForward()
    expect(run().status).toBe('ready')
    run().seek(10)
    run().seekBeat(1)
    run().stepBack()
    expect(fake.calls.startSimulation).toBe(1)
  })

  it('is made when Simulate or Observe opens, and the playhead moves in time there', () => {
    openView('simulate')
    expect(run().status).toBe('ready')
    expect(run().motion).toBe('time')
    useUI.getState().setFactoryView('story')
    expect(run().motion).toBe('beats')
    expect(fake.calls.startSimulation).toBe(1)
  })

  it('says so and stays as it was when the engine cannot work it out', () => {
    fake.broken = true
    expect(() => run().play()).not.toThrow()
    expect(run().status).toBe('none')
    expect(run().playing).toBe(false)
    expect(toasts().join(' ')).toContain('could not be worked out')
    expect(() => factoryGraph()).not.toThrow()
  })

  it('tries a run that outgrew the limits again in light detail', () => {
    fake.tooBig = true
    run().play()
    expect(fake.options.map((options) => options.detail)).toEqual([undefined, 'light'])
    expect(run().run?.stopped).toBe('finished')
    expect(run().status).toBe('ready')
  })
})

describe('the run follows the document', () => {
  it('an edit that changes the basis makes it old and works it out again 250 ms after the last change, the playhead kept', () => {
    openView('simulate')
    run().seek(150)
    run().play()
    const first = run().run
    useDoc.getState().updateNode('c', { factory: { takes: 50 } })
    expect(run().status).toBe('old')
    expect(run().run).toBe(first)
    vi.advanceTimersByTime(REDO_DELAY - 50)
    // A second change within the wait starts the wait again.
    useDoc.getState().updateNode('c', { factory: { takes: 20 } })
    vi.advanceTimersByTime(REDO_DELAY - 50)
    expect(run().status).toBe('old')
    expect(fake.calls.startSimulation).toBe(1)
    vi.advanceTimersByTime(50)
    expect(run().status).toBe('ready')
    expect(fake.calls.startSimulation).toBe(2)
    expect(run().run).not.toBe(first)
    expect(run().run?.ended).toBe(420)
    expect(playhead().time).toBe(150)
    expect(run().time).toBe(150)
    expect(run().playing).toBe(true)
  })

  it('keeps the beat when the playhead moves in beats', () => {
    run().seekBeat(2)
    useDoc.getState().updateNode('b', { factory: { takes: 10 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().beat).toBe(2)
    // The third hop now leaves 210 s in: 10 s at the agent, 200 s at CI.
    expect(playhead().time).toBe(210)
  })

  it('moving, renaming and restyling a shape redo nothing', () => {
    run().play()
    const first = run().run
    useDoc.getState().updateNode('b', { position: { x: 300, z: 40 } })
    useDoc.getState().updateNode('b', { label: 'Coding agent' })
    useDoc.getState().updateNode('c', { style: { fill: '#ff0000' } })
    expect(run().status).toBe('ready')
    vi.advanceTimersByTime(1000)
    expect(run().run).toBe(first)
    expect(fake.calls.startSimulation).toBe(1)
  })

  it('an edit taken back within the wait leaves the run as it was, with nothing worked out again', () => {
    run().play()
    useDoc.getState().updateNode('c', { factory: { takes: 50 } })
    expect(run().status).toBe('old')
    useDoc.getState().undo()
    expect(run().status).toBe('ready')
    vi.advanceTimersByTime(1000)
    expect(fake.calls.startSimulation).toBe(1)
  })

  it('an old run is worked out at once when it is played', () => {
    run().seekBeat(1)
    useDoc.getState().updateNode('c', { factory: { takes: 50 } })
    run().play()
    expect(run().status).toBe('ready')
    expect(run().run?.ended).toBe(450)
    vi.advanceTimersByTime(1000)
    expect(fake.calls.startSimulation).toBe(2)
  })

  it('an edit of the scenario in hand redoes the run and keeps the playhead', () => {
    const id = useDoc.getState().addScenario({ name: 'Ticket to pull request' })
    run().seekBeat(1)
    expect(run().run?.scenario.id).toBe(id)
    useDoc.getState().updateScenario(id, { clock: { day: 0, hour: 9, lasts: 0, seed: 7 } })
    expect(run().status).toBe('old')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run?.seed).toBe(7)
    expect(run().beat).toBe(1)
  })

  it('another scenario starts at its beginning', () => {
    const first = useDoc.getState().addScenario({ name: 'One' })
    const second = useDoc.getState().addScenario({ name: 'Two', clock: { day: 0, hour: 9, lasts: 0, seed: 5 } })
    run().seekBeat(2)
    run().follow(1)
    expect(run().run?.scenario.id).toBe(first)
    useUI.getState().setScenario(second)
    expect(run().status).toBe('old')
    expect(run().beat).toBe(-1)
    expect(run().followCase).toBeNull()
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run?.scenario.id).toBe(second)
    expect(run().run?.seed).toBe(5)
    expect(playhead().time).toBe(0)
  })

  it('keeps the problems of the factory and of the scenario in hand up to date', () => {
    expect(run().problems).toEqual([])
    useDoc.getState().updateNode('d', { factory: { facts: { broken: 'yes' } } })
    expect(run().problems.map((problem) => problem.code)).toEqual(['unreached'])
    const id = useDoc.getState().addScenario({ name: 'Empty step', steps: [{ id: 's1', hops: [], say: '' }] })
    expect(openScenario().id).toBe(id)
    expect(run().problems.map((problem) => problem.code)).toEqual(['unreached', 'stepWithoutConnector'])
    useDoc.getState().removeScenario(id)
    expect(run().problems.map((problem) => problem.code)).toEqual(['unreached'])
  })
})

describe('stepping', () => {
  it('forward goes to the next beat and glides it in over 0.9 s of watching', () => {
    run().stepForward()
    expect(run().beat).toBe(0)
    expect(playhead().cursor).toMatchObject({ at: 'beat', progress: 0 })
    expect(playbackIsAnimating()).toBe(true)
    watch(BEAT_SECONDS / 2)
    const half = playhead().cursor
    expect(half.at === 'beat' && half.progress).toBeCloseTo(0.5, 5)
    watch(BEAT_SECONDS / 2 + FRAME)
    expect(playhead().cursor).toMatchObject({ at: 'beat', progress: 1 })
    expect(playhead().cursor.at === 'beat' && playhead().cursor).toMatchObject({ beat: { index: 0, start: 0 } })
  })

  it('lands on each beat in turn, and at the end of the run starts over at the first step, as P does', () => {
    const at: number[] = []
    for (let i = 0; i < 5; i++) {
      run().stepForward()
      at.push(run().beat, playhead().time)
    }
    expect(at).toEqual([0, 0, 1, 100, 2, 300, 0, 0, 1, 100])
    // The first step glides in again, as any step does.
    run().seekBeat(2)
    run().stepForward()
    expect(run().beat).toBe(0)
    expect(playhead().cursor).toMatchObject({ at: 'beat', progress: 0 })
    expect(run().playing).toBe(false)
  })

  it('stepping back never goes round to the last step: from the first step to the start, before it, and there it stays', () => {
    run().stepForward()
    expect(run().beat).toBe(0)
    // As built: back from the first step is the start of the run, with no step told yet (where Home goes).
    run().stepBack()
    expect(run().beat).toBe(-1)
    run().stepBack()
    expect(run().beat).toBe(-1)
    expect(playhead().time).toBe(0)
    // And forward from there is the first step again.
    run().stepForward()
    expect(run().beat).toBe(0)
  })

  it('a run that is still being worked out does not start over at the last step it has so far', () => {
    fake.events = 6_000_000
    run().stepForward()
    expect(run().status).toBe('working')
    const last = run().beats - 1
    run().seekBeat(last)
    run().stepForward()
    expect(run().beat).toBe(last)
  })

  it('back goes to the beat before, at rest, down to before the first', () => {
    run().seekBeat(2)
    run().stepBack()
    expect(run().beat).toBe(1)
    expect(playhead().time).toBe(100)
    expect(playhead().cursor).toMatchObject({ at: 'beat', progress: 1 })
    run().stepBack()
    run().stepBack()
    expect(run().beat).toBe(-1)
    expect(playhead().cursor).toEqual({ at: 'time', time: 0, glide: 0 })
    run().stepBack()
    expect(run().beat).toBe(-1)
  })

  it('a faster speed shortens the glide', () => {
    run().setSpeed(2)
    run().stepForward()
    watch(BEAT_SECONDS / 2 + FRAME)
    expect(playhead().cursor).toMatchObject({ at: 'beat', progress: 1 })
  })

  it('in time goes from one thing that happens to the next, and pauses', () => {
    run().setMotion('time')
    run().play()
    run().stepForward()
    expect(run().playing).toBe(false)
    expect(playhead().time).toBe(100)
    run().stepForward()
    run().stepForward()
    expect(playhead().time).toBe(600)
    // Nothing more happens in a run that is whole: the next press starts over, as P does at the end and as a
    // step does at the last step of a run in steps (for both motions).
    run().stepForward()
    expect(playhead().time).toBe(0)
    expect(run().time).toBe(0)
    expect(run().playing).toBe(false)
    // Back at the start stays at the start.
    run().stepBack()
    expect(playhead().time).toBe(0)
    run().stepForward()
    expect(playhead().time).toBe(100)
    run().seek(600)
    run().stepBack()
    expect(playhead().time).toBe(300)
    expect(run().beat).toBe(2)
  })

  it('in time a run that is still being worked out does not start over at the end of what it has so far', () => {
    fake.events = 6_000_000
    run().setMotion('time')
    run().stepForward()
    expect(run().status).toBe('working')
    for (let i = 0; i < 8; i++) run().stepForward()
    const reached = playhead().time
    run().stepForward()
    expect(playhead().time).toBe(reached)
  })

  it('shows a step at its end, with no glide, when less motion is asked for', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    run().stepForward()
    expect(playhead().cursor).toMatchObject({ at: 'beat', progress: 1 })
    run().setMotion('time')
    run().play()
    expect(run().playing).toBe(false)
    expect(toasts().join(' ')).toContain('Motion is reduced')
  })

  it('with less motion asked for, what plays in beats does not go on playing by itself when the motion becomes time', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    run().play()
    expect(run().playing).toBe(true)
    watch(0.2)
    // Simulate opens: its motion is time.
    openView('simulate')
    expect(run().motion).toBe('time')
    expect(run().playing).toBe(false)
    const before = playhead().time
    watch(2)
    expect(playhead().time).toBe(before)
    // However it came to be playing in time, the clock itself does not move the playhead then.
    useRun.setState({ playing: true })
    watch(1)
    expect(playhead().time).toBe(before)
    expect(run().playing).toBe(false)
    // Stepping and the scrubber remain.
    run().stepForward()
    expect(playhead().time).toBeGreaterThan(before)
    run().seek(250)
    expect(playhead().time).toBe(250)
  })
})

describe('playing', () => {
  it('in beats goes through the beats by itself, resting 1.2 s on each, and stops at the end', () => {
    run().play()
    watch(FRAME)
    expect(run().beat).toBe(0)
    watch(BEAT_SECONDS + FRAME)
    expect(playhead().cursor).toMatchObject({ at: 'beat', progress: 1 })
    watch(BEAT_REST - 4 * FRAME)
    expect(run().beat).toBe(0)
    watch(4 * FRAME)
    expect(run().beat).toBe(1)
    expect(run().playing).toBe(true)
    watch(BEAT_SECONDS + BEAT_REST + FRAME)
    expect(run().beat).toBe(2)
    watch(BEAT_SECONDS + BEAT_REST + 2 * FRAME)
    expect(run().beat).toBe(2)
    expect(run().playing).toBe(false)
    expect(playbackIsAnimating()).toBe(false)
  })

  it('in time plays a run in about 45 s of watching, however long it is', () => {
    run().setMotion('time')
    run().play()
    watch(4.5)
    // A tenth of the watching, a tenth of the 600 s.
    expect(playhead().time).toBeCloseTo(60, 3)
    // What the store has is what was published last: never more than a tenth of a second of watching behind.
    expect(60 - run().time).toBeGreaterThanOrEqual(0)
    expect(60 - run().time).toBeLessThanOrEqual((600 / 45) * 0.1 + 1e-6)
    expect(run().beat).toBe(0)
    watch(40.5 + 2 * FRAME)
    expect(playhead().time).toBe(600)
    expect(run().time).toBe(600)
    expect(run().playing).toBe(false)
  })

  it('speed multiplies the pace, and a run shorter than 45 s plays as it happened', () => {
    run().setMotion('time')
    run().setSpeed(4)
    run().play()
    watch(1.5)
    expect(playhead().time).toBeCloseTo(80, 3)
    run().pause()
    useDoc.getState().setDocument(line())
    for (const id of ['b', 'c', 'd']) useDoc.getState().updateNode(id, { factory: { takes: 10 } })
    run().setSpeed(1)
    run().play()
    watch(3)
    expect(run().run?.ended).toBe(30)
    expect(playhead().time).toBeCloseTo(3, 3)
  })

  it('the glide of what has just arrived is what 0.6 s of watching is worth', () => {
    run().setMotion('time')
    run().seek(50)
    expect(playhead().cursor).toMatchObject({ at: 'time', time: 50 })
    const { cursor } = playhead()
    expect(cursor.at === 'time' && cursor.glide).toBeCloseTo((0.6 * 600) / 45, 6)
  })

  it('offers the seven speeds and no others', () => {
    run().setSpeed(3)
    expect(run().speed).toBe(4)
    for (let i = 0; i < 5; i++) run().faster()
    expect(run().speed).toBe(16)
    for (let i = 0; i < 9; i++) run().slower()
    expect(run().speed).toBe(0.25)
    run().setSpeed(Number.NaN)
    expect(run().speed).toBe(0.25)
  })

  it('play at the end starts over, and restart pauses at the start', () => {
    run().seekBeat(2)
    run().play()
    watch(FRAME)
    expect(run().beat).toBe(0)
    run().restart()
    expect(run().playing).toBe(false)
    expect(run().beat).toBe(-1)
    expect(playhead().time).toBe(0)
  })

  it('the first frame after the scene sat idle counts as one ordinary frame', () => {
    run().setMotion('time')
    advancePlayback(FRAME)
    run().play()
    advancePlayback(5)
    expect(playhead().time).toBeCloseTo((600 / 45) * FRAME, 6)
    // The frames after it are taken at their word, up to a tenth of a second each.
    advancePlayback(5)
    expect(playhead().time).toBeCloseTo((600 / 45) * (FRAME + 0.1), 6)
  })

  it('in Basic nothing is worked out, played or stepped, and nothing starts by itself back in AI factory', () => {
    useUI.getState().setAppMode('basic')
    run().play()
    run().toggle()
    run().stepForward()
    run().stepBack()
    run().seek(100)
    run().seekBeat(1)
    run().sendOne()
    moment()
    run().rerun()
    run().compare('asDrawn')
    expect(run().run).toBeNull()
    expect(run().status).toBe('none')
    expect(run().playing).toBe(false)
    expect(run().comparing).toBeNull()
    expect(fake.calls.startSimulation).toBe(0)
    expect(toasts()).toEqual([])
    useUI.getState().setAppMode('factory')
    watch(1)
    expect(run().playing).toBe(false)
    expect(run().run).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('leaving the AI factory interface stops what is playing and keeps where it was', () => {
    run().setMotion('time')
    run().seek(120)
    run().play()
    useUI.getState().setAppMode('basic')
    expect(run().playing).toBe(false)
    advancePlayback(FRAME, true)
    expect(playhead().time).toBe(120)
    expect(playbackIsAnimating()).toBe(false)
    expect(run().run).not.toBeNull()
  })
})

describe('seek', () => {
  it('goes to a moment, within the run', () => {
    run().setMotion('time')
    run().seek(250)
    expect(playhead().time).toBe(250)
    expect(run().time).toBe(250)
    expect(run().beat).toBe(1)
    run().seek(1e9)
    expect(playhead().time).toBe(600)
    run().seek(-5)
    expect(playhead().time).toBe(0)
    run().seek(Number.NaN)
    expect(playhead().time).toBe(0)
  })

  it('goes to a beat, within the beats', () => {
    run().seekBeat(1)
    expect(run().beat).toBe(1)
    expect(playhead().time).toBe(100)
    run().seekBeat(99)
    expect(run().beat).toBe(2)
    run().seekBeat(-7)
    expect(run().beat).toBe(-1)
  })

  it('switching the motion keeps the moment', () => {
    run().setMotion('time')
    run().seek(250)
    run().setMotion('beats')
    expect(run().beat).toBe(1)
    expect(playhead().cursor).toMatchObject({ at: 'beat', progress: 1 })
    run().setMotion('time')
    expect(playhead().time).toBe(250)
  })
})

describe('following a piece of work', () => {
  it('makes the beats its hops and marks its items in the picture', () => {
    run().setMotion('time')
    run().seek(350)
    run().sendOne()
    moment()
    expect(run().run?.items.length).toBe(2)
    run().follow(2)
    expect(run().followCase).toBe(2)
    // The second piece of work left at 350 s: at that moment it is on its first hop.
    expect(run().beat).toBe(0)
    expect(run().beats).toBe(3)
    expect(stagePicture()?.moving.some((item) => item.case === 2 && item.followed)).toBe(true)
    run().follow(null)
    expect(run().beat).toBe(2)
  })
})

describe('sending work and changing things while watching', () => {
  it('send one adds a piece of work at the playhead and works the run out again, the playhead kept', () => {
    run().setMotion('time')
    run().seek(120)
    run().sendOne()
    moment()
    expect(fake.options.at(-1)?.extra?.starts).toEqual([{ at: { node: 'a' }, when: 120 }])
    expect(run().run?.items.length).toBe(2)
    expect(playhead().time).toBe(120)
    run().sendOne('c')
    moment()
    expect(fake.options.at(-1)?.extra?.starts?.map((start) => start.at.node)).toEqual(['a', 'c'])
  })

  it('send one starts at the selected source', () => {
    useDoc.getState().updateNode('c', { factory: { role: 'source' } })
    useUI.getState().select({ nodeIds: ['c'] })
    run().sendOne()
    moment()
    expect(fake.options.at(-1)?.extra?.starts).toEqual([{ at: { node: 'c' }, when: 0 }])
  })

  it('a change made now is in force from the playhead on, through an edit, until it is cleared', () => {
    run().setMotion('time')
    run().seek(40)
    run().changeNow({ target: { node: 'd' }, set: { takes: 30 }, say: 'A faster reviewer' })
    moment()
    expect(fake.options.at(-1)?.extra?.changes).toEqual([{ target: { node: 'd' }, set: { takes: 30 }, say: 'A faster reviewer', from: 40 }])
    expect(run().run?.ended).toBe(330)
    // It lives through an edit (5.3): only `clearExtra`, another scenario in hand and another document take it.
    useDoc.getState().updateNode('b', { factory: { takes: 110 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(fake.options.at(-1)?.extra?.changes?.map((change) => change.say)).toEqual(['A faster reviewer'])
    expect(run().run?.ended).toBe(340)
    run().clearExtra()
    moment()
    expect(fake.options.at(-1)?.extra).toBeUndefined()
    expect(run().run?.ended).toBe(610)
  })

  it('a change or a start the engine cannot take is not left in hand: what is asked next still works', () => {
    run().setMotion('time')
    run().seek(120)
    const before = run().run
    run().changeNow({ at: { node: 'd' } } as never)
    moment()
    expect(toasts()).toEqual(['That change could not be made: the run cannot be worked out with it.'])
    expect(run().run).toBe(before)
    expect(run().status).toBe('ready')
    useUI.setState({ toasts: [] })
    run().rerun({ reseed: true })
    expect(run().run?.seed).toBe(2)
    expect(fake.options.at(-1)?.extra).toBeUndefined()
    run().sendOne()
    moment()
    expect(run().run?.items.length).toBe(2)
    // The second piece of work set off at 120 s: 100 s, 200 s and now 30 s later it is done.
    run().changeNow({ target: { node: 'd' }, set: { takes: 30 } })
    moment()
    expect(run().run?.ended).toBe(450)
    expect(toasts()).toEqual([])
    expect(playhead().time).toBe(120)
  })

  it('other luck that cannot be worked out is not kept either', () => {
    run().play()
    fake.broken = true
    run().rerun({ reseed: true })
    expect(toasts()).toEqual(['This scenario could not be worked out.'])
    fake.broken = false
    run().rerun()
    expect(run().run?.seed).toBe(1)
  })

  it('run it again with other luck uses another seed, and keeps it through an edit', () => {
    run().play()
    expect(run().run?.seed).toBe(1)
    run().rerun({ reseed: true })
    expect(run().run?.seed).toBe(2)
    useDoc.getState().updateNode('b', { factory: { takes: 110 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run?.seed).toBe(2)
    run().rerun()
    expect(run().run?.seed).toBe(2)
  })
})

describe('comparing', () => {
  it('with the factory as drawn keeps the seed and is read at the same playhead', () => {
    const id = useDoc.getState().addScenario({ name: 'Slow review', changes: [{ target: { node: 'd' }, set: { takes: 900 } }] })
    run().play()
    run().rerun({ reseed: true })
    expect(run().run?.scenario.id).toBe(id)
    expect(run().run?.ended).toBe(1200)
    run().compare('asDrawn')
    const { comparing } = run()
    expect(comparing?.what).toBe('asDrawn')
    expect(comparing?.run?.asDrawn).toBe(true)
    expect(comparing?.run?.seed).toBe(run().run?.seed)
    expect(comparing?.run?.seed).toBe(2)
    expect(comparing?.run?.ended).toBe(600)
    expect(comparing?.summary.totals.done).toBe(1)
    expect(baselineReader()).not.toBeNull()
    run().compare(null)
    expect(run().comparing).toBeNull()
    expect(baselineReader()).toBeNull()
  })

  it('is worked out again when the run is', () => {
    run().compare('asDrawn')
    const before = run().comparing?.run
    useDoc.getState().updateNode('b', { factory: { takes: 10 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().comparing?.run).not.toBe(before)
    expect(run().comparing?.run?.ended).toBe(510)
  })

  it('keeps a run in the document without an undo step, and compares with it for as long as its factory holds', () => {
    run().play()
    const undoSteps = useDoc.getState().past.length
    run().keep('Two reviewers')
    const kept = useDoc.getState().doc.factory?.kept ?? []
    expect(kept.map((summary) => summary.name)).toEqual(['Two reviewers'])
    expect(useDoc.getState().past.length).toBe(undoSteps)
    // Keeping a run is not a change of the factory: nothing is worked out again.
    expect(run().status).toBe('ready')
    run().compare(kept[0].id)
    expect(run().comparing?.what).toBe('kept')
    expect(run().comparing?.run).not.toBeNull()
    useDoc.getState().updateNode('b', { factory: { takes: 10 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().comparing?.summary.name).toBe('Two reviewers')
    expect(run().comparing?.run).toBeNull()
    expect(baselineReader()).toBeNull()
    useDoc.getState().removeKeptRun(kept[0].id)
    expect(run().comparing).toBeNull()
  })

  it('names a kept run when nobody did', () => {
    run().play()
    run().keep()
    expect(useDoc.getState().doc.factory?.kept.map((summary) => summary.name)).toEqual(['Run 1'])
  })
})

describe('for exporters', () => {
  it('a snapshot puts the playback back as it was found', () => {
    run().seekBeat(1)
    run().setSpeed(2)
    const snapshot = snapshotPlayback()
    run().setMotion('time')
    run().setSpeed(8)
    run().play()
    watch(2)
    run().follow(1)
    restorePlayback(snapshot)
    expect(run().playing).toBe(false)
    expect(run().motion).toBe('beats')
    expect(run().speed).toBe(2)
    expect(run().followCase).toBeNull()
    expect(run().beat).toBe(1)
    expect(playhead().time).toBe(100)
    expect(playhead().cursor).toMatchObject({ at: 'beat', progress: 1 })
  })

  it('the same frames give the same playhead', () => {
    run().setMotion('time')
    run().play()
    const first: number[] = []
    for (let i = 0; i < 30; i++) {
      advancePlayback(1 / 30, true)
      first.push(playhead().time)
    }
    run().restart()
    run().play()
    const second: number[] = []
    for (let i = 0; i < 30; i++) {
      advancePlayback(1 / 30, true)
      second.push(playhead().time)
    }
    expect(second).toEqual(first)
    expect(first[29]).toBeCloseTo(600 / 45, 6)
  })
})

describe('another document, another diagram', () => {
  it('another document drops the run, what it was compared with and every timer', () => {
    run().compare('asDrawn')
    run().setSpotlight({ nodes: ['a'], edges: [] })
    run().setCallouts('story', [{ id: '1', at: { node: 'a' }, text: 'Here' }])
    run().setCaption({ text: 'It starts here.' })
    run().play()
    useDoc.getState().updateNode('c', { factory: { takes: 50 } })
    expect(vi.getTimerCount()).toBe(1)
    const workedOut = fake.calls.startSimulation
    useDoc.getState().setDocument(line())
    expect(run().run).toBeNull()
    expect(run().status).toBe('none')
    expect(run().comparing).toBeNull()
    expect(run().playing).toBe(false)
    expect(run().spotlight).toBeNull()
    expect(run().callouts).toEqual([])
    expect(run().caption).toBeNull()
    expect(runReader()).toBeNull()
    expect(baselineReader()).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(1000)
    expect(fake.calls.startSimulation).toBe(workedOut)
    expect(playbackIsAnimating()).toBe(false)
  })

  it('a view that reads a run gets one for the document that arrived', () => {
    openView('observe')
    expect(run().status).toBe('ready')
    useDoc.getState().setDocument(line())
    expect(run().status).toBe('none')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('the diagram inside a shape keeps the run and changes the scope of the picture', () => {
    const docStore = useDoc.getState()
    docStore.createSubDiagram('b')
    docStore.enterDiagram('b')
    docStore.addNode({ id: 'x', label: 'Model', layerId: useDoc.getState().doc.layers[0].id })
    docStore.exitDiagram()
    run().seekBeat(0)
    const outside = run().run
    expect(stageScope()).toBe('')
    expect([...(stagePicture()?.stations.keys() ?? [])]).toEqual(['a', 'b', 'c', 'd'])
    useDoc.getState().enterDiagram('b')
    expect(stageScope()).toBe('b')
    expect(run().run).toBe(outside)
    expect(run().alone).toBe(false)
    expect(run().beat).toBe(0)
    expect([...(stagePicture()?.stations.keys() ?? [])]).toEqual(['x'])
    expect(stagePicture()?.stations.get('x')?.working).toBe(1)
    useDoc.getState().exitDiagram()
    expect(run().run).toBe(outside)
    expect(fake.calls.startSimulation).toBe(1)
  })

  it('a beat in the diagram inside a shape opens that diagram, and the story coming out closes it again', async () => {
    const docStore = useDoc.getState()
    docStore.createSubDiagram('b')
    docStore.enterDiagram('b')
    docStore.addNode({ id: 'x', label: 'Model', layerId: useDoc.getState().doc.layers[0].id })
    docStore.exitDiagram()
    fake.beatScopes.set(1, 'b')
    run().stepForward()
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('')
    run().stepForward()
    expect(run().beat).toBe(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('b')
    // The run is the same one, seen inside the shape.
    expect(run().alone).toBe(false)
    expect(fake.calls.startSimulation).toBe(1)
    run().stepForward()
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('')
    // Going back a step goes back inside.
    run().stepBack()
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('b')
    // The person may leave by hand: the story does not pull the stage back until it moves on.
    useDoc.getState().exitDiagram()
    run().pause()
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('')
  })

  it('a story that comes out of a shape leaves nothing selected that the person did not select', async () => {
    const docStore = useDoc.getState()
    docStore.createSubDiagram('b')
    docStore.enterDiagram('b')
    docStore.addNode({ id: 'x', label: 'Model', layerId: useDoc.getState().doc.layers[0].id })
    docStore.exitDiagram()
    fake.beatScopes.set(1, 'b')
    transition.selects = true
    run().stepForward()
    await vi.advanceTimersByTimeAsync(10)
    run().stepForward()
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('b')
    // Out again: the close selects the shape it came out of, and the playback takes that back.
    run().stepForward()
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('')
    expect(useUI.getState().selection).toEqual({ nodeIds: [], edgeIds: [] })
    // What the person had selected stays selected.
    run().stepBack()
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('b')
    useUI.getState().select({ nodeIds: ['x'] })
    run().stepForward()
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('')
    useUI.getState().select({ nodeIds: ['c'] })
    run().stepBack()
    await vi.advanceTimersByTimeAsync(10)
    run().stepForward()
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('a beat that changes while the stage is on its way is not dropped: the stage ends on the diagram of the beat in hand', async () => {
    const docStore = useDoc.getState()
    docStore.createSubDiagram('b')
    docStore.enterDiagram('b')
    docStore.addNode({ id: 'x', label: 'Model', layerId: useDoc.getState().doc.layers[0].id })
    docStore.exitDiagram()
    fake.beatScopes.set(1, 'b')
    transition.ms = 300
    run().stepForward()
    await vi.advanceTimersByTimeAsync(10)
    // A step into the shape, and a step back before the stage has arrived there.
    run().stepForward()
    await vi.advanceTimersByTimeAsync(120)
    expect(stageScope()).toBe('')
    run().stepBack()
    expect(run().beat).toBe(0)
    await vi.advanceTimersByTimeAsync(200)
    expect(stageScope()).toBe('b')
    await vi.advanceTimersByTimeAsync(400)
    expect(run().beat).toBe(0)
    expect(stageScope()).toBe('')
    // A scrub across the beats, faster than the stage travels, that ends outside…
    for (const beat of [1, 2, 1, 2]) {
      run().seekBeat(beat)
      await vi.advanceTimersByTimeAsync(30)
    }
    await vi.advanceTimersByTimeAsync(1000)
    expect(run().beat).toBe(2)
    expect(stageScope()).toBe('')
    // …and one that ends inside.
    for (const beat of [1, 0, 2, 1]) {
      run().seekBeat(beat)
      await vi.advanceTimersByTimeAsync(30)
    }
    await vi.advanceTimersByTimeAsync(1000)
    expect(run().beat).toBe(1)
    expect(stageScope()).toBe('b')
    // The clock waits for the stage and for nothing else: nothing is left travelling.
    expect(vi.getTimerCount()).toBe(0)
  })

  it('work sent in a diagram that is run alone starts at that diagram’s own first source, and stays out of the whole run', () => {
    fake.goesInside = false
    const docStore = useDoc.getState()
    docStore.createSubDiagram('b')
    docStore.enterDiagram('b')
    const layerId = useDoc.getState().doc.layers[0].id
    docStore.addNode({ id: 'x', label: 'Inbox', layerId })
    docStore.addNode({ id: 'y', label: 'Clerk', layerId })
    docStore.addEdge({ id: 'xy', source: 'x', target: 'y' })
    docStore.exitDiagram()
    run().seekBeat(0)
    run().sendOne()
    moment()
    expect(run().run?.items.length).toBe(2)
    useDoc.getState().enterDiagram('b')
    expect(run().alone).toBe(true)
    expect(run().run?.items.length).toBe(1)
    run().sendOne()
    moment()
    const diagram = useDoc.getState().doc.openDiagramId
    expect(fake.options.at(-1)?.extra?.starts).toEqual([{ at: { node: 'x', diagram }, when: 0 }])
    expect(run().alone).toBe(true)
    expect(run().run?.items.length).toBe(2)
    expect(toasts()).toEqual([])
    // Back outside the whole document's run is as it was: with what was sent there, without what was sent inside.
    useDoc.getState().exitDiagram()
    expect(run().alone).toBe(false)
    expect(fake.options.at(-1)?.extra?.starts).toEqual([{ at: { node: 'a' }, when: 0 }])
    expect(run().run?.items.length).toBe(2)
    expect(run().run?.ended).toBe(600)
  })

  it('an inner diagram no work reaches is worked out alone, and the whole run is back outside', () => {
    fake.goesInside = false
    const docStore = useDoc.getState()
    docStore.createSubDiagram('b')
    docStore.enterDiagram('b')
    const layerId = useDoc.getState().doc.layers[0].id
    docStore.addNode({ id: 'x', label: 'Plan', layerId })
    docStore.addNode({ id: 'y', label: 'Write', layerId })
    docStore.addEdge({ id: 'xy', source: 'x', target: 'y' })
    docStore.exitDiagram()
    run().seekBeat(0)
    expect(run().alone).toBe(false)
    useDoc.getState().enterDiagram('b')
    expect(run().alone).toBe(true)
    expect(run().status).toBe('ready')
    expect(run().run?.spans.map((span) => span.at)).toEqual(['xy', 'y'])
    expect([...(stagePicture()?.stations.keys() ?? [])]).toEqual(['x', 'y'])
    useDoc.getState().exitDiagram()
    expect(run().alone).toBe(false)
    expect(run().run?.ended).toBe(600)
  })
})

describe('the scenario in hand', () => {
  it('is the one chosen, else the first of the document, else the built-in one', () => {
    expect(useUI.getState().scenarioId).toBeNull()
    expect(openScenario().id).toBe('builtin:day')
    const own = useDoc.getState().addScenario({ name: 'Mine' })
    // Chosen: the built-in one, though the document has a scenario of its own by now.
    useUI.getState().setScenario('builtin:day')
    expect(openScenario().id).toBe('builtin:day')
    useUI.getState().setScenario(null)
    expect(openScenario().id).toBe(own)
    useUI.setState({ scenarioId: 'gone' })
    expect(openScenario().id).toBe(own)
  })

  it('a built-in one is copied into the document to be edited, and the copy is then in hand', () => {
    run().seekBeat(1)
    const copy = editableScenario('builtin:day')
    expect(copy).not.toBe('builtin:day')
    expect(useDoc.getState().doc.factory?.scenarios.map((scenario) => scenario.id)).toEqual([copy])
    expect(useDoc.getState().doc.factory?.scenarios[0].name).toBe('A working day')
    expect(useUI.getState().scenarioId).toBe(copy)
    expect(editableScenario(copy)).toBe(copy)
    // The copy says what the built-in one said: the playhead stays where it was.
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().beat).toBe(1)
    expect(run().run?.scenario.id).toBe(copy)
  })

  describe('the copy takes the movies of the built-in scenario along', () => {
    const film = (id: string, plays: Movie['plays']): Movie => ({ ...movieOfRun(openScenario(), { id, name: id }), plays })
    const movies = () => useDoc.getState().doc.factory?.movies
    const own = () => (useDoc.getState().doc.factory?.scenarios ?? []).map((scenario) => scenario.id)

    it('a movie of the built-in scenario, of its run or of its story, plays the copy and is otherwise as it was; one undo takes the copy away and gives the movie the built-in scenario back, and a redo does both again', () => {
      useDoc.getState().setMovies([film('of-run', { run: 'builtin:day' }), film('of-story', { story: 'builtin:day' })])
      const made = movies()
      const steps = useDoc.getState().past.length
      const copy = editableScenario('builtin:day')
      expect(movies()?.map((movie) => movie.plays)).toEqual([{ run: copy }, { story: copy }])
      expect(movies()?.map((movie) => ({ ...movie, plays: null }))).toEqual(made?.map((movie) => ({ ...movie, plays: null })))
      expect(useDoc.getState().past.length).toBe(steps + 1)
      useDoc.getState().undo()
      expect(own()).toEqual([])
      expect(movies()).toEqual(made)
      useDoc.getState().redo()
      expect(own()).toEqual([copy])
      expect(movies()?.map((movie) => movie.plays)).toEqual([{ run: copy }, { story: copy }])
    })

    it('a movie of another scenario is the same object after the copy', () => {
      const mine = useDoc.getState().addScenario({ name: 'Mine' })
      useDoc.getState().setMovies([film('of-day', { run: 'builtin:day' }), film('of-mine', { run: mine })])
      const other = movies()?.[1]
      const copy = editableScenario('builtin:day')
      expect(movies()?.[0].plays).toEqual({ run: copy })
      expect(movies()?.[1]).toBe(other)
    })

    it('a drawing with no movie gets none, and its copy is one step of undo', () => {
      const steps = useDoc.getState().past.length
      const copy = editableScenario('builtin:day')
      expect(own()).toEqual([copy])
      expect(useDoc.getState().past.length).toBe(steps + 1)
      expect(Object.keys(useDoc.getState().doc.factory ?? {})).not.toContain('movies')
      expect(useDoc.getState().inGesture()).toBe(false)
    })

    it('inside a gesture that the caller opened the gesture stays open, and one undo takes the caller’s edit, the copy and the turn of its movies together', () => {
      useDoc.getState().setMovies([film('of-run', { run: 'builtin:day' })])
      const before = useDoc.getState().doc
      const steps = useDoc.getState().past.length
      useDoc.getState().begin()
      const copy = editableScenario('builtin:day')
      expect(useDoc.getState().inGesture()).toBe(true)
      useDoc.getState().updateScenario(copy, { name: 'A long day' })
      useDoc.getState().commit()
      expect(movies()?.[0].plays).toEqual({ run: copy })
      expect(useDoc.getState().past.length).toBe(steps + 1)
      useDoc.getState().undo()
      expect(useDoc.getState().doc).toBe(before)
    })

    it('a copy that a person makes by duplicating the scenario takes no movie', () => {
      useDoc.getState().setMovies([film('of-run', { run: 'builtin:day' })])
      const made = movies()
      expect(useDoc.getState().duplicateScenario('builtin:day')).not.toBeNull()
      expect(own()).toHaveLength(1)
      expect(movies()).toBe(made)
    })
  })

  it('is remembered for each document in this browser, and put back when the document returns', () => {
    const stored = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
    })
    const first = line()
    const second = line()
    useDoc.getState().setDocument(first)
    useUI.getState().setScenario('builtin:day')
    expect(JSON.parse(stored.get('superglass.scenarios') ?? '{}')).toEqual({ [first.id]: 'builtin:day' })
    useDoc.getState().setDocument(second)
    // What store/sync.ts does when another document arrives.
    useUI.setState({ scenarioId: null })
    // Nothing is remembered for this one: none is chosen, and the built-in scenario is in hand.
    expect(useUI.getState().scenarioId).toBeNull()
    expect(openScenario().id).toBe('builtin:day')
    useDoc.getState().setDocument(first)
    useUI.setState({ scenarioId: null })
    expect(useUI.getState().scenarioId).toBe('builtin:day')
    expect(JSON.parse(stored.get('superglass.scenarios') ?? '{}')).toEqual({ [first.id]: 'builtin:day' })
  })

  it('a scenario taken in hand for this load only is not remembered', () => {
    const stored = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
    })
    pickScenario('builtin:day', { remember: false })
    expect(openScenario().id).toBe('builtin:day')
    expect(stored.size).toBe(0)
    const own = useDoc.getState().addScenario({ name: 'Mine' })
    expect(stored.size).toBe(0)
    pickScenario(own)
    expect(Object.values(JSON.parse(stored.get('superglass.scenarios') ?? '{}'))).toEqual([own])
  })

  it('reads a remembered "builtin:one", the built-in scenario of before, as the working day', () => {
    const stored = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
    })
    const doc = line()
    stored.set('superglass.scenarios', JSON.stringify({ [doc.id]: 'builtin:one' }))
    useDoc.getState().setDocument(doc)
    // What store/sync.ts does when another document arrives.
    useUI.setState({ scenarioId: null })
    expect(useUI.getState().scenarioId).toBe('builtin:day')
    expect(openScenario().id).toBe('builtin:day')
    // From then on the id of now is what is remembered.
    expect(JSON.parse(stored.get('superglass.scenarios') ?? '{}')).toEqual({ [doc.id]: 'builtin:day' })
  })

  it('keeps the last 50 documents', () => {
    const stored = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
    })
    const docs = Array.from({ length: 52 }, () => line())
    for (const doc of docs) {
      useDoc.getState().setDocument(doc)
      // What store/sync.ts does when another document arrives, and then the person's choice.
      useUI.setState({ scenarioId: null })
      useUI.getState().setScenario('builtin:day')
    }
    const kept = Object.keys(JSON.parse(stored.get('superglass.scenarios') ?? '{}'))
    expect(kept.length).toBe(50)
    expect(kept).not.toContain(docs[0].id)
    expect(kept.at(-1)).toBe(docs[51].id)
  })
})

describe('a run too long to work out between two frames', () => {
  it('is worked out a slice each frame, ahead of the playhead, which never passes what is complete', () => {
    fake.events = 600_000
    run().setMotion('time')
    run().setSpeed(16)
    run().play()
    expect(run().status).toBe('working')
    expect(playbackIsAnimating()).toBe(true)
    let passed = false
    for (let i = 0; i < 400 && run().status === 'working'; i++) {
      advancePlayback(FRAME)
      if (playhead().time > (run().run?.ended ?? 0)) passed = true
    }
    expect(passed).toBe(false)
    expect(run().status).toBe('ready')
    expect(fake.calls.startSimulation).toBe(1)
    // One reader for the record, from its first slice to its last: it takes in what is new.
    expect(fake.calls.readRun).toBe(1)
  })

  it('holds the playhead at the end of what is worked out so far', () => {
    fake.events = 6_000_000
    run().setMotion('time')
    run().setSpeed(16)
    run().play()
    watch(0)
    for (let i = 0; i < 120; i++) advancePlayback(FRAME)
    expect(run().status).toBe('working')
    // 60,000 events at once and 12,000 a frame: far less than the playhead would cover at this speed.
    expect(playhead().time).toBeLessThan(600)
    expect(run().playing).toBe(true)
  })

  it('plays in beats while the rest of it is worked out: reading the record again does not start a glide or a rest over', () => {
    fake.events = 3_000_000
    run().play()
    expect(run().status).toBe('working')
    for (let i = 0; i < Math.round((BEAT_SECONDS + BEAT_REST) / FRAME) + 6; i++) advancePlayback(FRAME)
    expect(run().status).toBe('working')
    expect(run().beat).toBe(1)
    expect(run().playing).toBe(true)
  })

  it('worked out again, it takes the stage only once it reaches the playhead, which stays where it is', () => {
    fake.events = 3_000_000
    run().setMotion('time')
    run().seek(0)
    advancePlayback(FRAME, true)
    expect(run().status).toBe('ready')
    run().seek(400)
    const first = run().run
    useDoc.getState().updateNode('c', { factory: { takes: 250 } })
    vi.advanceTimersByTime(REDO_DELAY)
    // The first slice of the new run covers 13 s of its 650: the record before it stays on the stage.
    expect(run().status).toBe('working')
    expect(run().run).toBe(first)
    expect(playhead().time).toBe(400)
    let frames = 0
    while (run().run === first && frames < 1000) {
      advancePlayback(FRAME)
      frames++
      expect(playhead().time).toBe(400)
    }
    expect(run().run).not.toBe(first)
    expect(frames).toBeGreaterThan(100)
    expect(run().status).toBe('working')
    expect(playhead().time).toBe(400)
    advancePlayback(FRAME, true)
    expect(run().status).toBe('ready')
    expect(run().run?.ended).toBe(650)
    expect(playhead().time).toBe(400)
  })

  it('one that outgrows the limits is worked out again in light detail, and the playhead stays where it is', () => {
    fake.events = 600_000
    fake.tooBig = true
    run().setMotion('time')
    run().seek(0)
    expect(run().status).toBe('working')
    run().seek(50)
    expect(playhead().time).toBe(50)
    let frames = 0
    while (run().status === 'working' && frames < 1000) {
      advancePlayback(FRAME)
      frames++
      expect(playhead().time).toBe(50)
    }
    expect(run().status).toBe('ready')
    expect(run().run?.stopped).toBe('finished')
    expect(fake.options.map((options) => options.detail)).toEqual([undefined, 'light'])
  })

  it('the playhead goes as far as the record is complete after every slice, not as far as it was when last read', () => {
    fake.events = 6_000_000
    run().setMotion('time')
    run().setSpeed(16)
    run().play()
    let atTheEdge = false
    let behind = 0
    for (let i = 0; i < 200; i++) {
      advancePlayback(FRAME)
      // 12,000 events a frame is 1.2 s of this run and the playhead wants 3.6 s: once it has caught up with
      // what is complete it stands at that edge, and the edge moves with every slice.
      const complete = (600 * (60_000 + 12_000 * (i + 1))) / 6_000_000
      expect(playhead().time).toBeLessThanOrEqual(complete + 1e-9)
      if (playhead().time >= complete - 1e-9) atTheEdge = true
      else if (atTheEdge) behind++
    }
    expect(atTheEdge).toBe(true)
    expect(behind).toBe(0)
    expect(run().status).toBe('working')
    // And a seek while it is worked out goes as far as there is, too.
    run().pause()
    run().seek(1e12)
    expect(playhead().time).toBeCloseTo((600 * (60_000 + 12_000 * 200)) / 6_000_000, 9)
  })

  it('an edit taken back while it is still being worked out does not leave half a record on the stage as ready', () => {
    fake.events = 3_000_000
    run().setMotion('time')
    run().seek(0)
    expect(run().status).toBe('working')
    for (let i = 0; i < 10; i++) advancePlayback(FRAME)
    const half = run().run
    useDoc.getState().updateNode('c', { factory: { takes: 250 } })
    expect(run().status).toBe('old')
    // Half a record cannot be kept, whatever became of the rest of it.
    run().keep('Half a run')
    expect(useDoc.getState().doc.factory?.kept ?? []).toEqual([])
    expect(toasts().join(' ')).toContain('still being worked out')
    useDoc.getState().undo()
    // The factory is as it was, but the run was never worked out to its end: that is still owed.
    expect(run().status).toBe('working')
    expect(playbackIsAnimating()).toBe(true)
    expect(fake.calls.startSimulation).toBe(2)
    vi.advanceTimersByTime(60_000)
    expect(run().status).toBe('ready')
    expect(run().run).not.toBe(half)
    expect(run().run?.ended).toBe(600)
    run().seek(1e12)
    expect(playhead().time).toBe(600)
    expect(vi.getTimerCount()).toBe(0)
    run().keep('A whole run')
    expect((useDoc.getState().doc.factory?.kept ?? []).map((kept) => kept.name)).toEqual(['A whole run'])
  })

  it('an edit taken back while a run that is worked out again has not taken the stage yet works that run out', () => {
    fake.events = 3_000_000
    run().setMotion('time')
    run().seek(0)
    advancePlayback(FRAME, true)
    expect(run().status).toBe('ready')
    run().seek(400)
    const first = run().run
    // Other luck is asked for: the new record is far from the playhead, so the one before stays on the stage.
    run().rerun({ reseed: true })
    expect(run().status).toBe('working')
    expect(run().run).toBe(first)
    useDoc.getState().updateNode('c', { factory: { takes: 250 } })
    useDoc.getState().undo()
    expect(run().status).toBe('working')
    advancePlayback(FRAME, true)
    expect(run().status).toBe('ready')
    expect(run().run?.seed).toBe(2)
    expect(playhead().time).toBe(400)
  })

  it('the record a long run is compared with is worked out a slice each frame too, after the run itself', () => {
    fake.events = 600_000
    run().setMotion('time')
    run().seek(0)
    run().compare('asDrawn')
    // Asked while the run is still being worked out: the comparison is on, its record comes when it is whole.
    expect(run().status).toBe('working')
    expect(run().comparing).toMatchObject({ what: 'asDrawn', run: null })
    expect(baselineReader()).toBeNull()
    let frames = 0
    let readyAt = -1
    while (run().comparing?.run == null && frames < 1000) {
      advancePlayback(FRAME)
      frames++
      if (readyAt < 0 && run().status === 'ready') readyAt = frames
      // No frame works more than one slice: the engine is never asked for a whole record in one go.
      expect(fake.calls.simulate).toBe(0)
    }
    expect(readyAt).toBeGreaterThan(10)
    expect(frames).toBeGreaterThan(readyAt + 10)
    expect(run().comparing?.run?.asDrawn).toBe(true)
    expect(run().comparing?.run?.seed).toBe(run().run?.seed)
    expect(run().comparing?.summary.totals.done).toBe(1)
    expect(baselineReader()).not.toBeNull()
    expect(playbackIsAnimating()).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
    // Worked out again with the run: what it was compared with stays until the new record is whole.
    const before = run().comparing?.run
    useDoc.getState().updateNode('b', { factory: { takes: 10 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().comparing?.run).toBe(before)
    vi.advanceTimersByTime(60_000)
    expect(run().status).toBe('ready')
    expect(run().comparing?.run).not.toBe(before)
    expect(run().comparing?.run?.ended).toBe(510)
    expect(vi.getTimerCount()).toBe(0)
    // Stopping while it is being worked out leaves nothing running.
    useDoc.getState().updateNode('b', { factory: { takes: 20 } })
    vi.advanceTimersByTime(REDO_DELAY)
    run().compare(null)
    vi.advanceTimersByTime(60_000)
    expect(run().comparing).toBeNull()
    expect(baselineReader()).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('a kept run of a long run has its totals at once and its record a slice each frame', () => {
    fake.events = 600_000
    run().setMotion('time')
    run().seek(0)
    advancePlayback(FRAME, true)
    run().keep('Before')
    const id = useDoc.getState().doc.factory?.kept[0]?.id ?? ''
    run().compare(id)
    expect(run().comparing).toMatchObject({ what: 'kept', run: null })
    expect(run().comparing?.summary.name).toBe('Before')
    expect(run().comparing?.summary.totals.done).toBe(1)
    let frames = 0
    while (run().comparing?.run == null && frames < 1000) {
      advancePlayback(FRAME)
      frames++
    }
    expect(frames).toBeGreaterThan(10)
    expect(run().comparing?.run?.ended).toBe(600)
    expect(baselineReader()).not.toBeNull()
    // Its factory changes: the totals stay, the record goes, and nothing is worked out for it.
    useDoc.getState().updateNode('b', { factory: { takes: 10 } })
    vi.advanceTimersByTime(60_000)
    expect(run().status).toBe('ready')
    expect(run().comparing).toMatchObject({ what: 'kept', run: null })
    expect(run().comparing?.summary.totals.done).toBe(1)
    expect(baselineReader()).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cannot be kept while its record is still growing', () => {
    fake.events = 3_000_000
    run().play()
    run().keep('Too early')
    expect(useDoc.getState().doc.factory?.kept ?? []).toEqual([])
    expect(toasts().join(' ')).toContain('still being worked out')
  })

  it('is finished without any frame, for a view that only reads numbers', () => {
    fake.events = 200_000
    openView('observe')
    expect(run().status).toBe('working')
    vi.advanceTimersByTime(2000)
    expect(run().status).toBe('ready')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('an exporter gets the whole of it at its first step', () => {
    fake.events = 6_000_000
    run().setMotion('time')
    run().play()
    advancePlayback(FRAME, true)
    expect(run().status).toBe('ready')
  })
})

/** A scenario of the line with two what-ifs: a review that takes 15 minutes, and an agent that takes 10 seconds. */
function withWhatIfs(): string {
  const id = useDoc.getState().addScenario({ name: 'A week' })
  useDoc.getState().updateScenario(id, (draft) => {
    draft.whatIfs = [
      { id: 'slow', name: 'A slow review', changes: [{ target: { node: 'd' }, set: { takes: 900 }, from: 50, until: 60, say: 'Review takes longer' }] },
      { id: 'fast', name: 'A fast agent', changes: [{ target: { node: 'b' }, set: { takes: 10 } }] },
    ]
  })
  useUI.getState().setScenario(id)
  return id
}

describe('a what-if on the stage', () => {
  it('works the run out again with its changes, each for the whole run, and keeps the playhead', () => {
    const id = withWhatIfs()
    run().setMotion('time')
    run().seek(150)
    expect(run().whatIf).toBeNull()
    expect(run().run?.ended).toBe(600)
    const made = fake.calls.startSimulation
    putOn('slow')
    expect(run().whatIf).toBe('slow')
    // At once, not a quarter of a second later: it is a choice, not a drag.
    expect(fake.calls.startSimulation).toBe(made + 1)
    expect(run().status).toBe('ready')
    expect(run().run?.scenario.id).toBe(id)
    expect(run().run?.ended).toBe(1200)
    expect(playhead().time).toBe(150)
    // The engine is asked with the what-if alone (5.3): its changes are the engine's to lay in, each for the whole
    // run, and nothing of them is handed over a second time among what was dropped in by hand.
    expect(fake.options.at(-1)?.whatIf).toBe('slow')
    expect(fake.options.at(-1)?.extra).toBeUndefined()
    expect(run().run?.whatIf).toEqual({ id: 'slow', name: 'A slow review' })
    expect(fake.options.at(-1)?.asDrawn).toBeUndefined()
    // The same what-if again changes nothing.
    putOn('slow')
    expect(fake.calls.startSimulation).toBe(made + 1)
    putOn('fast')
    expect(run().run?.ended).toBe(510)
    putOn(null)
    expect(run().whatIf).toBeNull()
    expect(run().run?.ended).toBe(600)
    expect(fake.options.at(-1)?.extra).toBeUndefined()
    expect(toasts()).toEqual([])
  })

  it('takes only a what-if of the scenario in hand, and with no run on the stage works nothing out', () => {
    withWhatIfs()
    putOn('no such what-if')
    expect(run().whatIf).toBeNull()
    putOn('fast')
    expect(run().whatIf).toBe('fast')
    expect(run().run).toBeNull()
    expect(fake.calls.startSimulation).toBe(0)
    // The first run has it.
    run().play()
    expect(run().run?.ended).toBe(510)
    putOn('no such what-if')
    expect(run().whatIf).toBeNull()
    expect(run().run?.ended).toBe(600)
  })

  it('keeps what was sent and dropped in by hand, after the changes of the what-if', () => {
    withWhatIfs()
    run().setMotion('time')
    run().seek(120)
    run().sendOne()
    moment()
    run().changeNow({ target: { node: 'c' }, set: { takes: 50 }, say: 'A faster CI' })
    moment()
    putOn('fast')
    const options = fake.options.at(-1)
    expect(options?.whatIf).toBe('fast')
    expect(options?.extra?.starts).toEqual([{ at: { node: 'a' }, when: 120 }])
    // Only what was dropped in by hand: the what-if's own changes are the engine's to lay in, before these.
    expect(options?.extra?.changes).toEqual([{ target: { node: 'c' }, set: { takes: 50 }, say: 'A faster CI', from: 120 }])
    expect(run().run?.items.length).toBe(2)
    // 10 s at the agent (the what-if), 50 s at CI (dropped in by hand), 300 s at review; the second piece of work from 120 s.
    expect(run().run?.ended).toBe(480)
    // Another what-if, and none: still there.
    putOn('slow')
    expect(fake.options.at(-1)?.whatIf).toBe('slow')
    expect(fake.options.at(-1)?.extra?.starts?.length).toBe(1)
    expect(fake.options.at(-1)?.extra?.changes?.map((change) => change.say)).toEqual(['A faster CI'])
    putOn(null)
    expect(fake.options.at(-1)?.whatIf).toBeUndefined()
    expect(fake.options.at(-1)?.extra?.changes?.map((change) => change.say)).toEqual(['A faster CI'])
    expect(fake.options.at(-1)?.extra?.starts?.length).toBe(1)
    // An edit of the scenario itself leaves them too (5.3): they go with `clearExtra`.
    useDoc.getState().updateScenario(openScenario().id, (draft) => {
      draft.changes = [{ target: { node: 'd' }, set: { takes: 30 } }]
    })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(fake.options.at(-1)?.extra?.changes?.map((change) => change.say)).toEqual(['A faster CI'])
    expect(fake.options.at(-1)?.extra?.starts?.length).toBe(1)
    run().clearExtra()
    moment()
    expect(fake.options.at(-1)?.extra).toBeUndefined()
  })

  it('renaming a what-if, or editing one that is not on the stage, works nothing out again', () => {
    const id = withWhatIfs()
    run().seekBeat(1)
    putOn('slow')
    run().sendOne()
    moment()
    const record = run().run
    const made = fake.calls.startSimulation
    useDoc.getState().updateScenario(id, (draft) => {
      const other = draft.whatIfs?.find((whatIf) => whatIf.id === 'fast')
      if (other) other.name = 'A much faster agent'
    })
    useDoc.getState().updateScenario(id, (draft) => {
      const other = draft.whatIfs?.find((whatIf) => whatIf.id === 'fast')
      if (other) other.changes = [{ target: { node: 'b' }, set: { takes: 5 } }]
    })
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs?.push({ id: 'third', name: 'A third', changes: [{ target: { node: 'c' }, set: { takes: 1 } }] })
    })
    // The one on the stage, renamed and described: words only.
    useDoc.getState().updateScenario(id, (draft) => {
      const staged = draft.whatIfs?.find((whatIf) => whatIf.id === 'slow')
      if (staged) {
        staged.name = 'Review takes a quarter of an hour'
        staged.about = 'Because the reviewers are away'
        staged.changes[0].say = 'Slower'
      }
    })
    expect(run().status).toBe('ready')
    vi.advanceTimersByTime(REDO_DELAY * 4)
    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    expect(fake.calls.startSimulation).toBe(made)
    expect(run().whatIf).toBe('slow')
    expect(run().beat).toBe(1)
    // What was sent by hand is still in hand: the next run has it.
    run().rerun()
    expect(fake.options.at(-1)?.extra?.starts?.length).toBe(1)
    expect(fake.options.at(-1)?.extra?.changes).toEqual([])
    expect(fake.options.at(-1)?.whatIf).toBe('slow')
    expect(run().run?.whatIf).toEqual({ id: 'slow', name: 'Review takes a quarter of an hour' })
  })

  it('editing the what-if on the stage works the run out again a moment later, what was sent by hand kept', () => {
    const id = withWhatIfs()
    run().seekBeat(1)
    putOn('slow')
    run().sendOne()
    moment()
    const made = fake.calls.startSimulation
    useDoc.getState().updateScenario(id, (draft) => {
      const staged = draft.whatIfs?.find((whatIf) => whatIf.id === 'slow')
      if (staged) staged.changes = [{ target: { node: 'd' }, set: { takes: 1500 } }]
    })
    expect(run().status).toBe('old')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(fake.calls.startSimulation).toBe(made + 1)
    expect(run().run?.items.length).toBe(2)
    // The what-if as it says now, by its id: 100 + 200 + 1500 for the first piece of work.
    expect(fake.options.at(-1)?.whatIf).toBe('slow')
    expect(fake.options.at(-1)?.extra?.changes).toEqual([])
    expect(run().run?.items[0].ended).toBe(1800)
    expect(fake.options.at(-1)?.extra?.starts?.length).toBe(1)
    expect(run().beat).toBe(1)
    expect(run().whatIf).toBe('slow')
  })

  it('lets go of a what-if that is deleted, and of the one on the stage when another scenario or document is taken in hand', () => {
    const id = withWhatIfs()
    run().seekBeat(1)
    putOn('slow')
    expect(run().run?.ended).toBe(1200)
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = draft.whatIfs?.filter((whatIf) => whatIf.id !== 'slow')
    })
    expect(run().whatIf).toBeNull()
    expect(run().status).toBe('old')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().run?.ended).toBe(600)
    expect(fake.options.at(-1)?.extra).toBeUndefined()
    // An undo brings the what-if back, not onto the stage.
    useDoc.getState().undo()
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().whatIf).toBeNull()
    expect(run().run?.ended).toBe(600)

    // Another scenario: even one that has a what-if of the same id.
    putOn('fast')
    expect(run().run?.ended).toBe(510)
    const copy = useDoc.getState().duplicateScenario(id)
    useUI.getState().setScenario(copy)
    expect(run().whatIf).toBeNull()
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run?.ended).toBe(600)

    // Another document.
    putOn('fast')
    expect(run().whatIf).toBe('fast')
    useDoc.getState().setDocument(line())
    expect(run().whatIf).toBeNull()
    expect(run().run).toBeNull()
  })

  it('compares with the same scenario with no what-if, on the same seed, with what was dropped in by hand', () => {
    withWhatIfs()
    run().play()
    run().pause()
    run().rerun({ reseed: true })
    putOn('slow')
    run().changeNow({ target: { node: 'c' }, set: { takes: 50 } })
    moment()
    expect(run().run?.ended).toBe(1050)
    run().compare('noWhatIf')
    const { comparing } = run()
    expect(comparing).toMatchObject({ what: 'noWhatIf', whatIf: null })
    expect(comparing?.summary.name).toBe('A week, no what-if')
    expect(comparing?.run?.seed).toBe(run().run?.seed)
    expect(comparing?.run?.seed).toBe(2)
    expect(comparing?.run?.asDrawn).toBe(false)
    // The change dropped in by hand is in both; the what-if in one alone.
    expect(comparing?.run?.ended).toBe(450)
    // (The scenario lists one piece of work and has no load: the lead is on the stage, and the comparison follows the part.)
    expect(fake.options.at(-1)).toEqual({ seed: 2, part: 'lead', extra: { starts: [], changes: [{ target: { node: 'c' }, set: { takes: 50 }, from: 0 }] } })
    expect(baselineReader()).not.toBeNull()
    // Worked out again when the run is.
    const before = comparing?.run
    useDoc.getState().updateNode('b', { factory: { takes: 10 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().comparing?.what).toBe('noWhatIf')
    expect(run().comparing?.run).not.toBe(before)
    run().compare(null)
    expect(run().comparing).toBeNull()
    expect(baselineReader()).toBeNull()
  })

  it('compares with another what-if of the scenario, and stops when that what-if is deleted', () => {
    const id = withWhatIfs()
    run().play()
    run().pause()
    putOn('slow')
    run().compare({ whatIf: 'fast' })
    expect(run().comparing).toMatchObject({ what: 'whatIf', whatIf: 'fast' })
    expect(run().comparing?.summary.name).toBe('A week, A fast agent')
    expect(run().comparing?.run?.ended).toBe(510)
    expect(run().run?.ended).toBe(1200)
    // The other what-if by its id alone, on the seed and the part of the run on the stage.
    expect(fake.options.at(-1)).toEqual({ seed: 1, part: 'lead', whatIf: 'fast' })
    expect(run().comparing?.run?.whatIf).toEqual({ id: 'fast', name: 'A fast agent' })
    // A what-if the scenario does not have is nothing to compare with.
    run().compare({ whatIf: 'no such what-if' })
    expect(run().comparing).toBeNull()
    run().compare({ whatIf: 'fast' })
    // The two change places: the stage takes the other, and the comparison is worked out again for it.
    putOn('fast')
    run().compare({ whatIf: 'slow' })
    expect(run().run?.ended).toBe(510)
    expect(run().comparing?.run?.ended).toBe(1200)
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = draft.whatIfs?.filter((whatIf) => whatIf.id !== 'slow')
    })
    expect(run().comparing).toBeNull()
    expect(run().whatIf).toBe('fast')
    expect(toasts()).toEqual([])
  })

  it('"No what-if" is nothing to compare with once the stage has let go of a what-if that was deleted', () => {
    const id = withWhatIfs()
    run().play()
    run().pause()
    putOn('slow')
    run().compare('noWhatIf')
    expect(run().comparing?.what).toBe('noWhatIf')
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = []
    })
    expect(run().whatIf).toBeNull()
    expect(run().comparing).toBeNull()
  })

  it('a kept run is named by its id alone or as { kept }, and as drawn leaves the what-if out too', () => {
    withWhatIfs()
    run().play()
    run().pause()
    run().keep('Before')
    const kept = useDoc.getState().doc.factory?.kept ?? []
    run().compare({ kept: kept[0].id })
    expect(run().comparing).toMatchObject({ what: 'kept', whatIf: null })
    expect(run().comparing?.summary.id).toBe(kept[0].id)
    run().compare(kept[0].id)
    expect(run().comparing?.what).toBe('kept')
    putOn('slow')
    run().compare('asDrawn')
    expect(run().comparing).toMatchObject({ what: 'asDrawn', whatIf: null })
    expect(run().comparing?.run?.ended).toBe(600)
    expect(run().run?.ended).toBe(1200)
  })

  it('a what-if the engine cannot take is not left on the stage', () => {
    withWhatIfs()
    run().play()
    run().pause()
    const record = run().run
    fake.broken = true
    putOn('slow')
    fake.broken = false
    expect(run().whatIf).toBeNull()
    expect(run().run).toBe(record)
    expect(toasts()).toEqual(['That what-if could not be shown: the run cannot be worked out with it.'])
    putOn('slow')
    expect(run().whatIf).toBe('slow')
    expect(run().run?.ended).toBe(1200)
  })

  it('does nothing of a run in Basic: the what-if is noted and the run follows back in AI factory', () => {
    withWhatIfs()
    run().play()
    run().pause()
    const made = fake.calls.startSimulation
    useUI.getState().setAppMode('basic')
    putOn('slow')
    run().compare('noWhatIf')
    expect(fake.calls.startSimulation).toBe(made)
    expect(run().comparing).toBeNull()
    useUI.getState().setAppMode('factory')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().whatIf).toBe('slow')
    expect(run().run?.ended).toBe(1200)
  })
})

describe('what the run is compared with', () => {
  const NOT_TAKEN = 'That what-if could not be shown: the run cannot be worked out with it.'

  it('always says which what-if the other run has in: the field is not optional', () => {
    // @ts-expect-error `whatIf` has to be written: null says that the other run has no what-if in.
    const without: NonNullable<RunState['comparing']> = { what: 'asDrawn', summary: {} as RunSummary, run: null }
    expect(without.what).toBe('asDrawn')
    withWhatIfs()
    run().play()
    run().pause()
    run().compare('asDrawn')
    expect(run().comparing?.whatIf).toBeNull()
    run().keep('Kept')
    run().compare({ kept: useDoc.getState().doc.factory?.kept[0].id ?? '' })
    expect(run().comparing?.whatIf).toBeNull()
  })
  /** Gives the what-if "A fast agent" other changes. */
  const editFast = (id: string, takes: number): void =>
    useDoc.getState().updateScenario(id, (draft) => {
      const fast = draft.whatIfs?.find((whatIf) => whatIf.id === 'fast')
      if (fast) fast.changes = [{ target: { node: 'b' }, set: { takes } }]
    })

  it('a record worked out with a what-if follows an edit of that what-if, and the run on the stage stays', () => {
    const id = withWhatIfs()
    run().play()
    run().pause()
    putOn('slow')
    run().compare({ whatIf: 'fast' })
    const staged = run().run
    const compared = run().comparing?.run
    expect(compared?.ended).toBe(510)
    const made = fake.calls.startSimulation
    editFast(id, 40)
    // Not at once: a moment after the last change, as a run is after an edit.
    expect(run().comparing?.run).toBe(compared)
    expect(run().status).toBe('ready')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().comparing).toMatchObject({ what: 'whatIf', whatIf: 'fast' })
    expect(run().comparing?.run?.ended).toBe(540)
    expect(run().comparing?.summary.totals.leadTime?.typical).toBe(540)
    expect(baselineReader()).not.toBeNull()
    expect(fake.calls.startSimulation).toBe(made + 1)
    expect(fake.options.at(-1)).toEqual({ seed: 1, part: 'lead', whatIf: 'fast' })
    // The run on the stage does not depend on that what-if: the same record, ready all along.
    expect(run().run).toBe(staged)
    expect(run().status).toBe('ready')
    // Edited and edited back within the moment: nothing is worked out.
    editFast(id, 70)
    editFast(id, 40)
    vi.advanceTimersByTime(REDO_DELAY * 4)
    expect(fake.calls.startSimulation).toBe(made + 1)
    // Typing: only the last edit is worked out.
    editFast(id, 5)
    vi.advanceTimersByTime(REDO_DELAY - 50)
    editFast(id, 50)
    vi.advanceTimersByTime(REDO_DELAY - 50)
    expect(fake.calls.startSimulation).toBe(made + 1)
    vi.advanceTimersByTime(50)
    expect(fake.calls.startSimulation).toBe(made + 2)
    expect(run().comparing?.run?.ended).toBe(550)
    expect(toasts()).toEqual([])
  })

  it('the record beside a long run follows too, and one that is still being worked out is started again', () => {
    const id = withWhatIfs()
    run().play()
    run().pause()
    putOn('slow')
    fake.events = 200_000
    run().compare({ whatIf: 'fast' })
    expect(run().comparing?.run).toBeNull()
    editFast(id, 40)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().comparing?.run).toBeNull()
    vi.advanceTimersByTime(2000)
    expect(run().comparing?.run?.ended).toBe(540)
    expect(run().status).toBe('ready')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('the name of a record worked out for the run follows the scenario and the what-if, nothing worked out again', () => {
    const id = withWhatIfs()
    run().play()
    run().pause()
    run().compare({ whatIf: 'fast' })
    const compared = run().comparing?.run
    const made = fake.calls.startSimulation
    useDoc.getState().updateScenario(id, (draft) => {
      const fast = draft.whatIfs?.find((whatIf) => whatIf.id === 'fast')
      if (fast) fast.name = 'An agent in a hurry'
    })
    expect(run().comparing?.summary.name).toBe('A week, An agent in a hurry')
    useDoc.getState().updateScenario(id, { name: 'A fortnight' })
    expect(run().comparing?.summary.name).toBe('A fortnight, An agent in a hurry')
    expect(run().comparing?.summary.scenarioName).toBe('A fortnight')
    expect(run().comparing?.run).toBe(compared)
    expect(run().comparing?.run?.scenario.name).toBe('A fortnight')
    run().compare('asDrawn')
    useDoc.getState().updateScenario(id, { name: 'A month' })
    expect(run().comparing?.summary.name).toBe('A month, as drawn')
    putOn('slow')
    run().compare('noWhatIf')
    useDoc.getState().updateScenario(id, { name: 'A year' })
    expect(run().comparing?.summary.name).toBe('A year, no what-if')
    vi.advanceTimersByTime(REDO_DELAY * 4)
    // The comparisons asked for, and the run with the what-if: no rename worked anything out.
    expect(fake.calls.startSimulation).toBe(made + 4)
    // A kept run keeps the name it was given.
    run().keep('Kept under this name')
    const kept = useDoc.getState().doc.factory?.kept.at(-1)
    run().compare({ kept: kept?.id ?? '' })
    useDoc.getState().updateScenario(id, { name: 'A decade' })
    expect(run().comparing?.summary.name).toBe('Kept under this name')
  })

  it('a run kept with a what-if on is worked out again with the what-if its summary names; one kept with work sent by hand has its totals only', () => {
    const id = withWhatIfs()
    run().play()
    run().pause()
    run().keep('Plain')
    putOn('slow')
    run().keep('With a slow review')
    putOn(null)
    const [plain, slow] = useDoc.getState().doc.factory?.kept ?? []
    expect(slow.totals.leadTime?.typical).toBe(1200)
    expect(slow.whatIf).toEqual({ id: 'slow', name: 'A slow review' })
    run().compare(slow.id)
    expect(run().comparing).toMatchObject({ what: 'kept', whatIf: null })
    expect(run().comparing?.summary).toBe(slow)
    // `RunSummary.whatIf` says which what-if was on the stage: the same run again, its record beside the run.
    expect(fake.options.at(-1)?.whatIf).toBe('slow')
    expect(run().comparing?.run?.ended).toBe(1200)
    expect(run().comparing?.run?.whatIf).toEqual({ id: 'slow', name: 'A slow review' })
    expect(baselineReader()).not.toBeNull()
    // A what-if the scenario no longer has cannot be worked out again: the kept run has its totals only.
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = draft.whatIfs?.filter((whatIf) => whatIf.id !== 'slow')
    })
    run().compare(slow.id)
    expect(run().comparing).toMatchObject({ what: 'kept', run: null })
    expect(baselineReader()).toBeNull()
    // The same for one kept with work sent by hand.
    run().sendOne()
    moment()
    run().keep('With one more')
    const more = useDoc.getState().doc.factory?.kept.at(-1)
    expect(more?.totals.started).toBe(2)
    run().compare({ kept: more?.id ?? '' })
    expect(run().comparing).toMatchObject({ what: 'kept', run: null })
    // A run kept as the summary says it has its record beside it.
    run().compare({ kept: plain.id })
    expect(run().comparing?.what).toBe('kept')
    expect(run().comparing?.run?.ended).toBe(600)
    expect(baselineReader()).not.toBeNull()
    expect(toasts()).toEqual([])
  })

  it('a run is not compared with itself', () => {
    withWhatIfs()
    run().play()
    run().pause()
    const made = fake.calls.startSimulation
    // "No what-if" with none on the stage, and the what-if that is on it: nothing is asked.
    run().compare('noWhatIf')
    expect(run().comparing).toBeNull()
    putOn('slow')
    run().compare({ whatIf: 'slow' })
    expect(run().comparing).toBeNull()
    expect(fake.calls.startSimulation).toBe(made + 1)
    // What the run was compared with stays when that is asked.
    run().compare('asDrawn')
    run().compare({ whatIf: 'slow' })
    expect(run().comparing?.what).toBe('asDrawn')
    // The stage takes what the run was compared with: that comparison stops.
    run().compare('noWhatIf')
    expect(run().comparing?.what).toBe('noWhatIf')
    putOn(null)
    expect(run().comparing).toBeNull()
    expect(baselineReader()).toBeNull()
    run().compare({ whatIf: 'fast' })
    expect(run().comparing?.what).toBe('whatIf')
    putOn('fast')
    expect(run().comparing).toBeNull()
    // Another what-if on the stage leaves "No what-if" beside it, worked out again.
    run().compare('noWhatIf')
    putOn('slow')
    expect(run().comparing?.what).toBe('noWhatIf')
    expect(run().comparing?.run?.ended).toBe(600)
    expect(run().run?.ended).toBe(1200)
    expect(toasts()).toEqual([])
  })

  it('a what-if the engine cannot take, noted while no run is on the stage, does not stop the run: the stage lets go of it', () => {
    withWhatIfs()
    // The engine is asked with the what-if by its id: what that what-if sets is in the scenario it is given.
    fake.refuses = (opts, scenario) => (scenario.whatIfs?.find((whatIf) => whatIf.id === opts.whatIf)?.changes ?? []).some((change) => 'node' in change.target && change.target.node === 'd')
    putOn('slow')
    expect(run().whatIf).toBe('slow')
    expect(run().run).toBeNull()
    run().play()
    expect(run().whatIf).toBeNull()
    expect(run().status).toBe('ready')
    expect(run().playing).toBe(true)
    expect(run().run?.ended).toBe(600)
    expect(toasts()).toEqual([NOT_TAKEN])
    // With a run on the stage it is refused as before: the stage keeps the what-if and the run it had.
    run().pause()
    putOn('fast')
    const record = run().run
    putOn('slow')
    expect(run().whatIf).toBe('fast')
    expect(run().run).toBe(record)
    expect(run().status).toBe('ready')
  })

  it('the what-if on the stage is edited into one the engine cannot take: the stage lets go of it, at the end of a long run too', () => {
    const id = withWhatIfs()
    run().play()
    run().pause()
    putOn('fast')
    run().compare('noWhatIf')
    fake.refuses = (opts, scenario) => (scenario.whatIfs?.find((whatIf) => whatIf.id === opts.whatIf)?.changes ?? []).some((change) => (change.set as { takes?: number }).takes === 7)
    editFast(id, 7)
    expect(run().status).toBe('old')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().whatIf).toBeNull()
    expect(run().status).toBe('ready')
    expect(run().run?.ended).toBe(600)
    // "No what-if" is no longer another run.
    expect(run().comparing).toBeNull()
    expect(toasts()).toEqual([NOT_TAKEN])
    // A long run finds out at its end, slices later.
    useUI.setState({ toasts: [] })
    fake.events = 200_000
    fake.refusesAt = 'end'
    putOn('fast')
    expect(run().whatIf).toBe('fast')
    vi.advanceTimersByTime(4000)
    expect(run().whatIf).toBeNull()
    expect(run().status).toBe('ready')
    expect(run().run?.ended).toBe(600)
    expect(toasts()).toEqual([NOT_TAKEN])
    // When the scenario itself cannot be worked out, the what-if is not what stood in the way: it stays.
    useUI.setState({ toasts: [] })
    fake.events = 100
    fake.refuses = null
    editFast(id, 10)
    putOn('fast')
    fake.broken = true
    run().rerun()
    fake.broken = false
    expect(run().whatIf).toBe('fast')
    expect(toasts()).toEqual(['This scenario could not be worked out.'])
  })
})

describe('words do not make a run old', () => {
  it('typing a caption, a title, a name or why a change is made leaves the run as it is', () => {
    const id = useDoc.getState().addScenario({
      name: 'A ticket',
      about: 'From a ticket to a release',
      steps: [
        { id: 's1', hops: [{ edge: 'ab' }], say: 'The ticket arrives' },
        { id: 's2', hops: [{ edge: 'bc' }], say: 'CI runs', title: 'CI' },
      ],
      changes: [{ target: { node: 'd' }, set: { takes: 900 }, say: 'A slow review' }],
    })
    useUI.getState().setScenario(id)
    run().seekBeat(1)
    const record = run().run
    const made = fake.calls.startSimulation
    const type = (change: (draft: Scenario) => void): void => {
      useDoc.getState().updateScenario(id, change)
      expect(run().status).toBe('ready')
    }
    type((draft) => {
      draft.steps[0].say = 'A ticket arrives from the support desk'
    })
    type((draft) => {
      draft.steps[1].title = 'The build'
    })
    type((draft) => {
      delete draft.steps[1].title
    })
    type((draft) => {
      draft.name = 'A ticket becomes a release'
    })
    type((draft) => {
      draft.about = 'What happens to one ticket'
    })
    type((draft) => {
      draft.changes[0].say = 'Reviewers are away'
    })
    vi.advanceTimersByTime(REDO_DELAY * 4)
    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    expect(fake.calls.startSimulation).toBe(made)
    expect(run().beat).toBe(1)
    // The record's copy of the scenario says the words as they are now: a kept run is named after them.
    expect(run().run?.scenario.name).toBe('A ticket becomes a release')
    expect(run().run?.scenario.about).toBe('What happens to one ticket')
    expect(run().run?.scenario.steps.map((step) => step.say)).toEqual(['A ticket arrives from the support desk', 'CI runs'])
    expect(run().run?.scenario.steps[1].title).toBeUndefined()
    expect(run().run?.scenario.changes[0]).toEqual({ target: { node: 'd' }, set: { takes: 900 }, say: 'Reviewers are away' })
    run().keep()
    expect(useDoc.getState().doc.factory?.kept.at(-1)?.scenarioName).toBe('A ticket becomes a release')
  })

  it('what a change sets still makes the run old; what a hop calls its work has the record worked out again and the run never called old', () => {
    const id = useDoc.getState().addScenario({
      name: 'A ticket',
      steps: [{ id: 's1', hops: [{ edge: 'ab' }], say: 'The ticket arrives' }],
      changes: [{ target: { node: 'd' }, set: { takes: 900 }, say: 'A slow review' }],
    })
    useUI.getState().setScenario(id)
    run().seekBeat(0)
    const made = fake.calls.startSimulation
    useDoc.getState().updateScenario(id, (draft) => {
      draft.steps[0].hops[0].label = 'tax form'
    })
    // A word (4.8), but one the engine wrote onto the work, its copies and its calls: the record is worked out
    // again at once and quietly. The run is never called old and nothing is said of what the change did.
    expect(run().status).toBe('ready')
    expect(fake.calls.startSimulation).toBe(made + 1)
    expect(run().run?.scenario.steps[0].hops[0].label).toBe('tax form')
    expect(run().lastChange).toBeNull()
    expect(run().beat).toBe(0)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(fake.calls.startSimulation).toBe(made + 1)
    useDoc.getState().updateScenario(id, (draft) => {
      draft.changes[0].set = { takes: 30 }
    })
    expect(run().status).toBe('old')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(fake.calls.startSimulation).toBe(made + 2)
    expect(run().run?.ended).toBe(330)
  })

  it('that a step starts the work again is no word: laying it and taking it off each make the run old', () => {
    const id = useDoc.getState().addScenario({
      name: 'A ticket',
      steps: [
        { id: 's1', hops: [{ edge: 'ab' }], say: 'The ticket arrives' },
        { id: 's2', hops: [{ edge: 'bc' }], say: 'CI runs' },
      ],
    })
    useUI.getState().setScenario(id)
    run().seekBeat(0)
    const made = fake.calls.startSimulation
    useDoc.getState().updateScenario(id, (draft) => {
      draft.steps[1].startsAgain = true
    })
    expect(run().status).toBe('old')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(fake.calls.startSimulation).toBe(made + 1)
    expect(run().run?.scenario.steps[1].startsAgain).toBe(true)
    useDoc.getState().updateScenario(id, (draft) => {
      delete draft.steps[1].startsAgain
    })
    expect(run().status).toBe('old')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(fake.calls.startSimulation).toBe(made + 2)
  })
})

/** A finding as advice hands one in: a warning at a shape, with no fixes. */
const finding = (node: string, say: string): Finding => ({
  id: `releaseWithoutReview:${node}`,
  code: 'releaseWithoutReview',
  level: 'warning',
  at: { node },
  all: [{ node }],
  title: 'No review on the way',
  say,
  involves: { nodes: [], edges: [] },
  fixes: [],
  intendedAt: null,
})

describe('one list of findings', () => {
  /** Takes the advice a test registered out again. */
  let forget: () => void = () => {}

  afterEach(() => {
    forget()
    forget = () => {}
  })

  it('advice says what there is to fix, beside the engine\'s own list', () => {
    useDoc.getState().updateNode('b', { factory: { facts: { broken: 'yes' } } })
    const own = run().problems
    expect(own.length).toBeGreaterThan(0)
    // Until advice has registered: the engine's problems, each as a finding with no fixes.
    expect(run().advice.map((one) => [one.code, one.level, one.say, one.fixes])).toEqual(own.map((problem) => [problem.code, problem.level, problem.say, []]))
    expect(new Set(run().advice.map((one) => one.id)).size).toBe(own.length)
    const seen: unknown[][] = []
    forget = registerAdvice((doc, graph, scenario) => {
      seen.push([doc, graph, scenario])
      return [finding('c', 'Nothing checks the work before Review'), finding('d', 'Review has no way back')]
    })
    expect(run().advice.map((one) => one.say)).toEqual(['Nothing checks the work before Review', 'Review has no way back'])
    // The engine's own list stays beside it, the same list as before.
    expect(run().problems).toBe(own)
    expect(seen.at(-1)?.[0]).toBe(useDoc.getState().doc)
    expect(seen.at(-1)?.[1]).toBe(factoryGraph())
    expect(seen.at(-1)?.[2]).toBe(openScenario())
    // The same findings again are the same list: nothing that reads it is told of a change.
    const list = run().advice
    useDoc.getState().updateNode('b', { label: 'Coding agent' })
    expect(run().advice).toBe(list)
    expect(run().problems.map((problem) => problem.say)).toEqual(['No work can get to Coding agent.'])
    // Back to the engine's own, as it reads the document now.
    forget()
    expect(run().advice.map((one) => one.code)).toEqual(own.map((problem) => problem.code))
    expect(run().advice.map((one) => one.say)).toEqual(['No work can get to Coding agent.'])
    expect(run().advice.every((one) => one.fixes.length === 0 && one.intendedAt === null)).toBe(true)
  })

  it('follows the document and the scenario in hand', () => {
    forget = registerAdvice((doc, _graph, scenario) => [finding('b', `${Object.keys(doc.nodes).length} shapes in ${scenario.name}`)])
    expect(run().advice.map((one) => one.say)).toEqual(['4 shapes in A working day'])
    useDoc.getState().removeNodes(['d'])
    expect(run().advice.map((one) => one.say)).toEqual(['3 shapes in A working day'])
    const id = useDoc.getState().addScenario({ name: 'A busy day' })
    useUI.getState().setScenario(id)
    expect(run().advice.map((one) => one.say)).toEqual(['3 shapes in A busy day'])
  })

  it('advice that fails leaves the engine\'s own list standing, and none is asked in Basic', () => {
    useDoc.getState().updateNode('b', { factory: { facts: { broken: 'yes' } } })
    const own = run().problems
    const plain = run().advice
    forget = registerAdvice(() => {
      throw new Error('cannot read this')
    })
    expect(run().problems).toEqual(own)
    expect(run().advice).toEqual(plain)
    let asked = 0
    useUI.getState().setAppMode('basic')
    forget = registerAdvice(() => {
      asked++
      return [finding('c', 'One')]
    })
    useDoc.getState().updateNode('b', { label: 'Renamed in Basic' })
    expect(asked).toBe(0)
    useUI.getState().setAppMode('factory')
    expect(asked).toBeGreaterThan(0)
    expect(run().advice.map((one) => one.say)).toEqual(['One'])
  })

  it('the function that registering returns takes that advice out, and only that one', () => {
    const first = registerAdvice(() => [finding('b', 'The first')])
    forget = registerAdvice(() => [finding('b', 'The second')])
    expect(run().advice.map((one) => one.say)).toEqual(['The second'])
    // The first was replaced: taking it out leaves the second standing.
    first()
    expect(run().advice.map((one) => one.say)).toEqual(['The second'])
    forget()
    expect(run().advice).toEqual([])
  })
})

describe('asked of the runtime after the second check', () => {
  it('says how far a run that is being worked out has come, when its length is known', () => {
    const day = useDoc.getState().addScenario({ name: 'A day', load: 'stream', clock: { day: 0, hour: 9, lasts: 1200, seed: 1 } })
    const one = useDoc.getState().addScenario({ name: 'One ticket' })
    useUI.getState().setScenario(day)
    expect(run().progress).toBeNull()
    fake.events = 600_000
    run().play()
    // The first slice is 60,000 of 600,000 events: 60 s of the record, of the scenario's 1,200 s.
    expect(run().status).toBe('working')
    expect(run().progress).toBe(0.05)
    advancePlayback(FRAME)
    expect(run().progress).toBe(0.06)
    vi.advanceTimersByTime(5000)
    expect(run().status).toBe('ready')
    expect(run().progress).toBeNull()
    // One piece of work with no length set goes on until the work has ended: nobody can say how far that is.
    useUI.getState().setScenario(one)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('working')
    expect(run().progress).toBeNull()
    // An edit drops what was being worked out, and another document everything.
    useUI.getState().setScenario(day)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().progress).toBe(0.05)
    useDoc.getState().updateNode('b', { factory: { takes: 10 } })
    expect(run().status).toBe('old')
    expect(run().progress).toBeNull()
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().progress).not.toBeNull()
    useDoc.getState().setDocument(line())
    expect(run().progress).toBeNull()
  })

  it('asks the adviser once more when a gesture ends, which keeps the same document', () => {
    let asked = 0
    const forget = registerAdvice(() => {
      asked++
      return [finding('b', `Read ${asked}`)]
    })
    expect(asked).toBe(1)
    // A drag asks nothing (5.5): where a shape stands is not what advice is asked about.
    useDoc.getState().begin()
    for (let i = 0; i < 120; i++) useDoc.getState().updateNode('b', { position: { x: 300 + i, z: 40 } })
    expect(asked).toBe(1)
    expect(run().advice.map((one) => one.say)).toEqual(['Read 1'])
    // Once when the gesture ends: the order of the list follows where the shapes stand.
    useDoc.getState().commit()
    expect(asked).toBe(2)
    expect(run().advice.map((one) => one.say)).toEqual(['Read 2'])
    // Shapes moved with no gesture (an undo, an alignment, the agent) are read once, where they stand now; what a
    // shape looks like is nothing advice is asked about.
    useDoc.getState().updateNode('c', { position: { x: 10, z: 400 } })
    expect(asked).toBe(3)
    useDoc.getState().undo()
    expect(asked).toBe(4)
    useDoc.getState().updateNode('c', { style: { ...useDoc.getState().doc.nodes.c.style, opacity: 0.5 } })
    useDoc.getState().updateNode('c', { size: { ...useDoc.getState().doc.nodes.c.size, width: 150 } })
    expect(asked).toBe(4)
    // With no advice registered the engine's own list does not depend on where a gesture stands: nothing is asked.
    forget()
    const made = fake.calls.readFactory
    useDoc.getState().begin()
    useDoc.getState().updateNode('b', { position: { x: 320, z: 40 } })
    const read = fake.calls.readFactory
    useDoc.getState().commit()
    expect(fake.calls.readFactory).toBe(read)
    expect(read).toBeGreaterThanOrEqual(made)
  })

  it('asks the adviser again when another diagram comes onto the stage, also when a run is made for that diagram (I7)', () => {
    // No work goes inside CI in this run, so its diagram is run alone when it is opened.
    fake.goesInside = false
    const docStore = useDoc.getState()
    docStore.createSubDiagram('c')
    docStore.enterDiagram('c')
    docStore.addNode({ id: 'x', label: 'Build', layerId: useDoc.getState().doc.layers[0].id })
    docStore.exitDiagram()
    const seen: Array<string | null> = []
    const inside = (): string | null => useDoc.getState().doc.openDiagramId ?? null
    const forget = registerAdvice((doc) => {
      seen.push(doc.openDiagramId ?? null)
      return [finding('b', doc.openDiagramId ? 'Inside CI' : 'The main diagram')]
    })
    try {
      // With no run on the stage: once for each diagram that comes onto it.
      expect(run().run).toBeNull()
      seen.length = 0
      useDoc.getState().enterDiagram('c')
      const diagram = inside()
      expect(diagram).not.toBeNull()
      expect(seen).toEqual([diagram])
      expect(run().advice.map((one) => one.say)).toEqual(['Inside CI'])
      useDoc.getState().exitDiagram()
      expect(seen).toEqual([diagram, null])
      expect(run().advice.map((one) => one.say)).toEqual(['The main diagram'])
      // With a run on the stage a run of the inner diagram alone is made when it opens, and the whole
      // document's again when it closes: the list is asked of the diagram that is open each time, once.
      run().seekBeat(0)
      expect(run().status).toBe('ready')
      seen.length = 0
      useDoc.getState().enterDiagram('c')
      expect(run().alone).toBe(true)
      expect(seen).toEqual([diagram])
      expect(run().advice.map((one) => one.say)).toEqual(['Inside CI'])
      useDoc.getState().exitDiagram()
      expect(run().alone).toBe(false)
      expect(seen).toEqual([diagram, null])
      expect(run().advice.map((one) => one.say)).toEqual(['The main diagram'])
    } finally {
      forget()
    }
  })
})

describe('a piece of work in hand, with and without the camera', () => {
  it('follow holds the camera on it unless asked not to; holding and letting go change nothing that is in hand', () => {
    run().setMotion('time')
    run().seek(350)
    run().sendOne()
    moment()
    expect(run().cameraHeld).toBe(false)
    // In hand without the camera: everything else of following is as ever.
    run().follow(2, { camera: false })
    expect(run()).toMatchObject({ followCase: 2, cameraHeld: false })
    expect(run().beat).toBe(0)
    expect(run().beats).toBe(3)
    expect(stagePicture()?.moving.some((item) => item.case === 2 && item.followed)).toBe(true)
    run().follow(1)
    expect(run()).toMatchObject({ followCase: 1, cameraHeld: true })
    run().follow(1, { camera: false })
    expect(run()).toMatchObject({ followCase: 1, cameraHeld: false })
    // Key 8: hold, and a second press lets go. What is in hand stays.
    run().holdCamera()
    expect(run()).toMatchObject({ followCase: 1, cameraHeld: true })
    run().holdCamera()
    expect(run()).toMatchObject({ followCase: 1, cameraHeld: false })
    run().holdCamera(true)
    run().holdCamera(true)
    expect(run().cameraHeld).toBe(true)
    run().holdCamera(false)
    expect(run()).toMatchObject({ followCase: 1, cameraHeld: false })
    // The same piece of work again, without the option: the camera is held on it.
    run().follow(1)
    expect(run().cameraHeld).toBe(true)
    run().follow(1, { camera: false })
    expect(run().cameraHeld).toBe(false)
    run().follow(1, { camera: true })
    expect(run().cameraHeld).toBe(true)
    // Nothing followed: nothing to hold.
    run().follow(null)
    expect(run()).toMatchObject({ followCase: null, cameraHeld: false })
    run().holdCamera(true)
    run().holdCamera()
    expect(run().cameraHeld).toBe(false)
  })

  it('a snapshot puts the held camera back, and another document lets go', () => {
    run().seekBeat(1)
    run().follow(1)
    const snapshot = snapshotPlayback()
    run().follow(null)
    restorePlayback(snapshot)
    expect(run()).toMatchObject({ followCase: 1, cameraHeld: true })
    useDoc.getState().setDocument(line())
    expect(run()).toMatchObject({ followCase: null, cameraHeld: false })
  })
})

describe('the rest on a beat', () => {
  const words = (count: number): string => Array.from({ length: count }, () => 'words').join(' ')

  it('is 1.2 s with no caption, and as long as a caption takes to read with one', () => {
    expect(beatRest(null)).toBe(BEAT_REST)
    expect(beatRest({ text: '' })).toBe(BEAT_REST)
    expect(beatRest({ text: '   ' })).toBe(BEAT_REST)
    // A second, and a second for every 17 characters: never under a second and a half, never over nine.
    expect(beatRest({ text: 'Merged.' })).toBe(CAPTION_REST.least)
    expect(beatRest({ text: 'x'.repeat(34) })).toBeCloseTo(3, 6)
    expect(beatRest({ text: 'x'.repeat(85) })).toBeCloseTo(6, 6)
    expect(beatRest({ text: words(20) })).toBeCloseTo(1 + 119 / 17, 6)
    expect(beatRest({ text: words(200) })).toBe(CAPTION_REST.most)
    // The title is not counted: it is the text that takes the time.
    expect(beatRest({ title: words(50), text: 'x'.repeat(34) })).toBeCloseTo(3, 6)
    // Speed divides it, down to the rest of a beat with no caption.
    expect(beatRest({ text: 'x'.repeat(85) }, 2)).toBeCloseTo(3, 6)
    expect(beatRest({ text: 'x'.repeat(85) }, 0.5)).toBeCloseTo(12, 6)
    expect(beatRest({ text: 'x'.repeat(85) }, 16)).toBe(BEAT_REST)
    expect(beatRest(null, 4)).toBe(BEAT_REST)
  })

  /** Seconds of watching the playback stays on the beat in hand before it leaves for the next. */
  function restOn(beat: number): number {
    let frames = 0
    while (playhead().cursor.at === 'beat' && run().beat === beat && (playhead().cursor as { progress: number }).progress < 1 && frames < 10_000) {
      advancePlayback(FRAME, true)
      frames++
    }
    let rested = 0
    while (run().playing && runInternalsBeat() === beat && rested < 100_000) {
      advancePlayback(FRAME, true)
      rested++
    }
    return rested * FRAME
  }
  const runInternalsBeat = (): number => {
    const { cursor } = playhead()
    return cursor.at === 'beat' ? cursor.beat.index : -1
  }

  it('playing in beats rests on a beat for as long as the caption on the stage takes to read', () => {
    run().setCaption({ text: 'x'.repeat(34) })
    run().play()
    // The first step leaves at once: the rest comes after a beat, not before the first.
    advancePlayback(FRAME, true)
    expect(runInternalsBeat()).toBe(0)
    expect(restOn(0)).toBeCloseTo(3, 1)
    // A view sets the caption of a beat when the beat comes: the rest is asked for each frame.
    run().setCaption({ text: words(200), size: 'large', tone: 'warn' })
    expect(restOn(1)).toBeCloseTo(9, 1)
    expect(run().playing).toBe(true)
  })

  it('speed divides the rest, and with no caption it is 1.2 s as before', () => {
    run().setSpeed(2)
    run().setCaption({ text: 'x'.repeat(85) })
    run().play()
    advancePlayback(FRAME, true)
    expect(restOn(0)).toBeCloseTo(3, 1)
    run().setCaption(null)
    expect(restOn(1)).toBeCloseTo(BEAT_REST, 1)
  })

  it('play on a beat that was read while it stood still leaves at once', () => {
    run().seekBeat(0)
    run().setCaption({ text: words(200) })
    run().play()
    advancePlayback(FRAME, true)
    expect(runInternalsBeat()).toBe(1)
  })
})

describe('the beats of the run on the stage', () => {
  it('are the list the playback counts in, remembered', () => {
    expect(runBeats()).toEqual([])
    run().seekBeat(1)
    const beats = runBeats()
    expect(beats.length).toBe(run().beats)
    expect(beats).toBe(runBeats())
    expect(beats).toEqual(runReader()?.beats())
    expect(beats.map((beat) => beat.start)).toEqual([0, 100, 300])
    const { cursor } = playhead()
    expect(cursor.at === 'beat' && cursor.beat).toBe(beats[1])
    // The hops of the piece of work that is followed, when one is.
    run().setMotion('time')
    run().seek(350)
    run().sendOne()
    moment()
    run().follow(2)
    expect(runBeats()).toEqual(runReader()?.beats({ case: 2 }))
    expect(runBeats().length).toBe(run().beats)
    // Another document: none.
    useDoc.getState().setDocument(line())
    expect(runBeats()).toEqual([])
  })
})

describe('the caption', () => {
  it('carries a size and a tone for whoever draws it', () => {
    run().setCaption({ title: 'CI goes red', text: 'The build fails on the new test.', size: 'large', tone: 'bad' })
    expect(run().caption).toEqual({ title: 'CI goes red', text: 'The build fails on the new test.', size: 'large', tone: 'bad' })
    run().setCaption({ text: 'Merged.' })
    expect(run().caption).toEqual({ text: 'Merged.' })
    run().setCaption(null)
    expect(run().caption).toBeNull()
  })
})

describe('asked of the runtime while the views were being built', () => {
  /** The agent has a diagram inside, and the second beat is in it. */
  function withInside(): void {
    const docStore = useDoc.getState()
    docStore.createSubDiagram('b')
    docStore.enterDiagram('b')
    docStore.addNode({ id: 'x', label: 'Model', layerId: useDoc.getState().doc.layers[0].id })
    docStore.exitDiagram()
    fake.beatScopes.set(1, 'b')
  }

  it('a change of motion lands on the beat of the moment without taking the stage into its diagram', async () => {
    withInside()
    openView('simulate')
    expect(run().motion).toBe('time')
    run().seek(150)
    useUI.getState().select({ nodeIds: ['c'] })
    // Another view, whose playhead moves in beats: nobody stepped or played.
    useUI.getState().setFactoryView('build')
    await vi.advanceTimersByTimeAsync(50)
    expect(run().motion).toBe('beats')
    expect(run().beat).toBe(1)
    expect(stageScope()).toBe('')
    expect(playhead().time).toBe(150)
    expect(useUI.getState().selection.nodeIds).toEqual(['c'])
    // A step is another matter: the story goes where its beat is.
    run().stepForward()
    await vi.advanceTimersByTimeAsync(50)
    expect(stageScope()).toBe('')
    run().stepBack()
    await vi.advanceTimersByTimeAsync(50)
    expect(run().beat).toBe(1)
    expect(stageScope()).toBe('b')
  })

  it('a view that tells the beat in hand can ask the stage to go to its diagram', async () => {
    withInside()
    openView('simulate')
    run().seek(150)
    useUI.getState().setFactoryView('story')
    await vi.advanceTimersByTimeAsync(50)
    expect(run().beat).toBe(1)
    expect(stageScope()).toBe('')
    showBeat()
    await vi.advanceTimersByTimeAsync(50)
    expect(stageScope()).toBe('b')
    // A person closes the diagram: the stage stays out until it is asked again, and asking twice is asking once.
    useDoc.getState().exitDiagram()
    await vi.advanceTimersByTimeAsync(50)
    expect(stageScope()).toBe('')
    showBeat()
    showBeat()
    await vi.advanceTimersByTimeAsync(50)
    expect(stageScope()).toBe('b')
    expect(run().beat).toBe(1)
    // With no beat in hand there is nowhere to go.
    run().restart()
    await vi.advanceTimersByTimeAsync(50)
    const scope = stageScope()
    showBeat()
    await vi.advanceTimersByTimeAsync(50)
    expect(stageScope()).toBe(scope)
  })

  it('a scenario copied by its first edit keeps what was sent and dropped in by hand', () => {
    useUI.getState().setScenario('builtin:day')
    run().setMotion('time')
    run().seek(120)
    run().sendOne()
    moment()
    run().changeNow({ target: { node: 'c' }, set: { takes: 50 }, say: 'A faster CI' })
    moment()
    expect(fake.options.at(-1)?.extra?.changes?.length).toBe(1)
    const copy = editableScenario('builtin:day')
    expect(copy).not.toBe('builtin:day')
    expect(openScenario().id).toBe(copy)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().run?.scenario.id).toBe(copy)
    expect(fake.options.at(-1)?.extra?.starts?.length).toBe(1)
    expect(fake.options.at(-1)?.extra?.changes?.map((change) => change.say)).toEqual(['A faster CI'])
    expect(playhead().time).toBe(120)
    // The first what-if on it: still there.
    useDoc.getState().updateScenario(copy, (draft) => {
      draft.whatIfs = [{ id: 'w', name: 'A slow review', changes: [{ target: { node: 'd' }, set: { takes: 900 } }] }]
    })
    putOn('w')
    expect(fake.options.at(-1)?.whatIf).toBe('w')
    expect(fake.options.at(-1)?.extra?.changes?.map((change) => change.say)).toEqual(['A faster CI'])
    expect(fake.options.at(-1)?.extra?.starts?.length).toBe(1)
    // A scenario that says something else is another one: nothing sent by hand goes with it.
    const other = useDoc.getState().addScenario({ name: 'Another', changes: [{ target: { node: 'b' }, set: { takes: 20 } }] })
    useUI.getState().setScenario(other)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(fake.options.at(-1)?.extra).toBeUndefined()
  })

  it('only the copy a first edit makes is the scenario it was copied from, an undo of it too; a duplicate that reads the same is another scenario in hand (5.3)', () => {
    useUI.getState().setScenario('builtin:day')
    run().setMotion('time')
    run().seek(120)
    run().sendOne()
    moment()
    expect(fake.options.at(-1)?.extra?.starts?.length).toBe(1)
    // The copy of a first edit, and an undo that takes it away again: the same scenario both times.
    const copy = editableScenario('builtin:day')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run?.scenario.id).toBe(copy)
    expect(fake.options.at(-1)?.extra?.starts?.length).toBe(1)
    expect(playhead().time).toBe(120)
    useDoc.getState().undo()
    expect(openScenario().id).toBe('builtin:day')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().run?.scenario.id).toBe('builtin:day')
    expect(fake.options.at(-1)?.extra?.starts?.length).toBe(1)
    expect(playhead().time).toBe(120)
    // A duplicate a person makes says the same under another id: another scenario in hand, from its beginning,
    // and what was sent by hand stays behind with the one before.
    const { id: _id, ...rest } = structuredClone(openScenario())
    const twin = useDoc.getState().addScenario({ ...rest, name: 'A working day, a copy' })
    useUI.getState().setScenario(twin)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().run?.scenario.id).toBe(twin)
    expect(fake.options.at(-1)?.extra).toBeUndefined()
    expect(playhead().time).toBe(0)
  })
})


describe('what the specification adds to the store (5.2), in its simplest form', () => {
  const lensAtFirst = useUI.getState().lens

  afterEach(() => {
    // The part, the wish and the groups outlive a test: back to what a test starts on.
    run().wantPart('keep')
    useRun.setState({ part: 'load', lensGroups: null })
    useUI.setState({ lens: lensAtFirst })
  })

  it('starts on everything the scenario sends, and asks the engine for a part only when it is the lead', () => {
    expect(run().part).toBe('load')
    run().play()
    run().pause()
    expect(fake.options.at(-1)?.part).toBeUndefined()
    expect(run().run?.part).toBe('load')
    const load = run().run
    const made = fake.calls.startSimulation
    run().setPart('lead')
    moment()
    // The run on the stage is worked out again as the other part.
    expect(run().part).toBe('lead')
    expect(fake.calls.startSimulation).toBe(made + 1)
    expect(fake.options.at(-1)?.part).toBe('lead')
    expect(run().run?.part).toBe('lead')
    // The same part again asks nothing.
    run().setPart('lead')
    moment()
    expect(fake.calls.startSimulation).toBe(made + 1)
    // The record of the load was kept aside: it comes back at once, the same record, and nothing is asked of the engine.
    run().setPart('load')
    expect(run().run).toBe(load)
    expect(run().status).toBe('ready')
    expect(fake.calls.startSimulation).toBe(made + 1)
  })

  it('with no run yet a part is only noted: the next run is of it', () => {
    run().setPart('lead')
    moment()
    expect(fake.calls.startSimulation).toBe(0)
    expect(run().run).toBeNull()
    run().play()
    expect(fake.options.at(-1)?.part).toBe('lead')
  })

  it('a part the engine cannot work out is not left on the stage', () => {
    run().play()
    run().pause()
    const before = run().run
    fake.refuses = (options) => options.part === 'lead'
    run().setPart('lead')
    moment()
    expect(run().part).toBe('load')
    expect(run().run).toBe(before)
    expect(toasts()).toEqual(['This scenario could not be worked out.'])
  })

  it('a view says what it plays: the load only where the scenario has one, and again when another is taken in hand', () => {
    const one = useDoc.getState().addScenario({ name: 'One ticket' })
    const day = useDoc.getState().addScenario({ name: 'A day', load: 'stream', clock: { day: 0, hour: 9, lasts: 1200, seed: 1 } })
    useUI.getState().setScenario(one)
    run().wantPart('load')
    // One ticket has no load: the lead stays.
    expect(run().part).toBe('lead')
    useUI.getState().setScenario(day)
    expect(run().part).toBe('load')
    useUI.getState().setScenario(one)
    expect(run().part).toBe('lead')
    // The scenario in hand gains a load, and loses it.
    useDoc.getState().updateScenario(one, (draft) => {
      draft.load = 'stream'
    })
    expect(run().part).toBe('load')
    useDoc.getState().updateScenario(one, (draft) => {
      draft.load = 'one'
    })
    expect(run().part).toBe('lead')
    // A view that plays the lead plays it whatever the scenario sends.
    useUI.getState().setScenario(day)
    expect(run().part).toBe('load')
    run().wantPart('lead')
    expect(run().part).toBe('lead')
    // 'keep' leaves the part as it is, but the load is on the stage only while the scenario in hand has one.
    run().wantPart('keep')
    run().setPart('load')
    moment()
    expect(run().part).toBe('load')
    useUI.getState().setScenario(one)
    expect(run().part).toBe('lead')
    // Asking for the load of a scenario that has none leaves the lead.
    run().setPart('load')
    expect(run().part).toBe('lead')
    // And back with a scenario that has one, what was on the stage last stays.
    useUI.getState().setScenario(day)
    expect(run().part).toBe('lead')
  })

  it('ensure makes the first run and nothing else, and nothing in Basic', () => {
    useUI.getState().setAppMode('basic')
    run().ensure()
    expect(run().run).toBeNull()
    expect(fake.calls.startSimulation).toBe(0)
    useUI.getState().setAppMode('factory')
    run().ensure()
    expect(run().status).toBe('ready')
    expect(run().playing).toBe(false)
    const made = fake.calls.startSimulation
    // A run is there, also one that is old (it is worked out again by itself): nothing is asked.
    run().ensure()
    useDoc.getState().updateNode('b', { factory: { takes: 10 } })
    expect(run().status).toBe('old')
    run().ensure()
    expect(fake.calls.startSimulation).toBe(made)
  })

  it('compares with a record in hand as it is given, and keeps it beside the run when the run is made again', () => {
    run().play()
    run().pause()
    const before = run().run!
    useDoc.getState().updateNode('b', { factory: { takes: 50 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run).not.toBe(before)
    const asked = fake.calls.startSimulation
    run().compare({ run: before, name: 'Before my last change' })
    // Nothing is worked out for it.
    expect(fake.calls.startSimulation).toBe(asked)
    expect(run().comparing).toMatchObject({ what: 'run', name: 'Before my last change', run: before })
    expect(run().comparing?.summary.name).toBe('Before my last change')
    expect(baselineReader()).not.toBeNull()
    run().rerun()
    expect(run().comparing).toMatchObject({ what: 'run', name: 'Before my last change', run: before })
    run().compare(null)
    expect(run().comparing).toBeNull()
    expect(baselineReader()).toBeNull()
  })

  it('says what the other run is called, and follows a what-if that is renamed', () => {
    const id = withWhatIfs()
    run().play()
    run().pause()
    putOn('slow')
    run().compare('noWhatIf')
    expect(run().comparing?.name).toBe('No what-if')
    run().compare({ whatIf: 'fast' })
    expect(run().comparing?.name).toBe('A fast agent')
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs![1].name = 'An agent in a hurry'
    })
    expect(run().comparing?.name).toBe('An agent in a hurry')
    run().compare('asDrawn')
    expect(run().comparing?.name).toBe('As drawn')
    run().keep('The first try')
    const kept = useDoc.getState().doc.factory!.kept.at(-1)!
    run().compare({ kept: kept.id })
    expect(run().comparing).toMatchObject({ what: 'kept', name: 'The first try' })
  })

  it('asks the run with the what-if alone: its changes are not handed over among what was dropped in by hand (5.3)', () => {
    withWhatIfs()
    run().play()
    run().pause()
    expect(fake.options.at(-1)?.whatIf).toBeUndefined()
    putOn('fast')
    expect(fake.options.at(-1)).toEqual({ whatIf: 'fast', part: 'lead' })
    expect(run().run?.whatIf).toEqual({ id: 'fast', name: 'A fast agent' })
    // The record's own copy of the scenario lists the scenario's changes and what was dropped in, never the what-if's.
    expect(run().run?.scenario.changes).toEqual([])
    expect(run().run?.ended).toBe(510)
    // A kept run names its what-if, and is worked out again by that name alone.
    run().keep('With a fast agent')
    putOn(null)
    const kept = useDoc.getState().doc.factory?.kept.at(-1)
    run().compare({ kept: kept?.id ?? '' })
    expect(fake.options.at(-1)).toEqual({ seed: 1, asDrawn: false, part: 'lead', whatIf: 'fast' })
    expect(run().comparing?.run?.ended).toBe(510)
  })

  it('clearExtra takes out what was sent and dropped in, and works the run out again', () => {
    run().play()
    run().pause()
    run().sendOne()
    moment()
    run().changeNow({ target: { node: 'c' }, set: { takes: 50 } })
    moment()
    expect(fake.options.at(-1)?.extra?.starts?.length).toBe(1)
    expect(fake.options.at(-1)?.extra?.changes?.length).toBe(1)
    const made = fake.calls.startSimulation
    run().clearExtra()
    moment()
    expect(fake.calls.startSimulation).toBe(made + 1)
    expect(fake.options.at(-1)?.extra).toBeUndefined()
    expect(run().status).toBe('ready')
    // Nothing was added: nothing to do.
    run().clearExtra()
    moment()
    expect(fake.calls.startSimulation).toBe(made + 1)
  })

  it('the groups of a lens that are lit alone go back to all of them when the lens in use is another', () => {
    expect(run().lensGroups).toBeNull()
    run().setLensGroups(['agents', 'people'])
    expect(run().lensGroups).toEqual(['agents', 'people'])
    // The same groups again are the same list.
    const list = run().lensGroups
    run().setLensGroups(['agents', 'people'])
    expect(run().lensGroups).toBe(list)
    run().setLensGroups([])
    expect(run().lensGroups).toBeNull()
    run().setLensGroups(['agents'])
    useUI.getState().setLens('memory')
    expect(run().lensGroups).toBeNull()
    // Another view has a lens of its own.
    useUI.setState({ lens: { build: 'by', story: 'none', simulate: 'waiting', observe: 'time', bottleneck: 'waiting', movie: 'none', phases: 'none' } })
    run().setLensGroups(['agents'])
    useUI.getState().setFactoryView('story')
    expect(run().lensGroups).toBeNull()
  })

  it('what the lens reads is asked of the lenses and remembered by lens, basis, run and open diagram; a drag asks nothing, and nothing is asked in Basic (5.5)', () => {
    useUI.getState().setLens('by')
    const first = lensReading()
    expect(first).toMatchObject({ lens: 'by' })
    expect(lenses.asked).toBe(1)
    // The same answer, the same object, for as long as nothing it depends on changes.
    expect(lensReading()).toBe(first)
    useDoc.getState().begin()
    for (let i = 0; i < 120; i++) {
      useDoc.getState().updateNode('b', { position: { x: 300 + i, z: 40 } })
      expect(lensReading()).toBe(first)
    }
    expect(lenses.asked).toBe(1)
    // Once when the drag ends: its sentences name the shapes in reading order, which follows where they stand.
    useDoc.getState().commit()
    const dropped = lensReading()
    expect(dropped).not.toBe(first)
    expect(lensReading()).toBe(dropped)
    expect(lenses.asked).toBe(2)
    // A gesture that moves nothing asks nothing.
    useDoc.getState().begin()
    useDoc.getState().commit()
    expect(lensReading()).toBe(dropped)
    expect(lenses.asked).toBe(2)
    // A run on the stage is something else to read.
    run().play()
    run().pause()
    const withRun = lensReading()
    expect(withRun).not.toBe(dropped)
    expect(lenses.asked).toBe(3)
    // The basis: an edit, and then the run that follows it.
    useDoc.getState().updateNode('b', { factory: { takes: 50 } })
    lensReading()
    expect(lenses.asked).toBe(4)
    vi.advanceTimersByTime(REDO_DELAY)
    lensReading()
    lensReading()
    expect(lenses.asked).toBe(5)
    // What a shape is called is in its sentences.
    useDoc.getState().updateNode('b', { label: 'Coding agent' })
    lensReading()
    expect(lenses.asked).toBe(6)
    // What a shape is (a lens tells a memory from a record by its concept), which no run depends on by itself.
    useDoc.getState().updateNode('b', { concept: 'vector-store' })
    lensReading()
    lensReading()
    expect(lenses.asked).toBe(7)
    // Shapes moved with no gesture (an undo, an alignment, the agent): read once, where they stand now.
    useDoc.getState().updateNode('c', { position: { x: 10, z: 400 } })
    lensReading()
    lensReading()
    expect(lenses.asked).toBe(8)
    // A colour and a size are nothing a lens reads.
    useDoc.getState().updateNode('c', { style: { ...useDoc.getState().doc.nodes.c.style, opacity: 0.5 } })
    useDoc.getState().updateNode('c', { size: { ...useDoc.getState().doc.nodes.c.size, width: 150 } })
    lensReading()
    expect(lenses.asked).toBe(8)
    // But the size of a zone is: which shapes stand in it follows its size, and a lens reads what a zone is connected to.
    useDoc.getState().updateNode('c', { kind: 'zone' })
    lensReading()
    const asZone = lenses.asked
    useDoc.getState().updateNode('c', { size: { ...useDoc.getState().doc.nodes.c.size, width: 400 } })
    lensReading()
    lensReading()
    expect(lenses.asked).toBe(asZone + 1)
    lenses.asked = 8
    // Another lens, and the open diagram.
    useUI.getState().setLens('memory')
    expect(lensReading()).toMatchObject({ lens: 'memory' })
    expect(lenses.asked).toBe(9)
    useDoc.getState().createSubDiagram('b')
    lensReading()
    const outside = lenses.asked
    useDoc.getState().enterDiagram('b')
    lensReading()
    expect(lenses.asked).toBe(outside + 1)
    useDoc.getState().exitDiagram()
    // A lens that only prints on shapes reads nothing; nothing is asked in Basic.
    useUI.getState().setLens('none')
    expect(lensReading()).toBeNull()
    const asked = lenses.asked
    useUI.getState().setAppMode('basic')
    expect(lensReading()).toBeNull()
    expect(lenses.asked).toBe(asked)
  })

  it('an edit that changes nothing worth saying leaves nothing said', () => {
    delta.says = false
    run().play()
    run().pause()
    useDoc.getState().updateNode('b', { factory: { takes: 50 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(delta.asked.length).toBe(1)
    expect(run().lastChange).toBeNull()
  })
})

describe('"What did my change do?" (5.4)', () => {
  it('says what an edit did once the run stands again, with the record that stood before; a drag says nothing', () => {
    run().play()
    run().pause()
    const before = run().run
    useDoc.getState().updateNode('b', { factory: { takes: 50 } })
    // Not before the run stands whole again.
    expect(run().lastChange).toBeNull()
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().lastChange?.say).toBe('After your change: 550 s typical, was 600 s.')
    expect(run().lastChange?.before).toBe(before)
    expect(typeof run().lastChange?.at).toBe('number')
    // Both records' pieces of work and what the shapes are called go to the sentence.
    expect(delta.asked.at(-1)?.cases).toEqual([1, 1])
    expect(delta.asked.at(-1)?.names).toMatchObject(before?.names ?? {})
    // A drag changes no run: nothing is asked and what was said stays.
    const said = run().lastChange
    useDoc.getState().begin()
    useDoc.getState().updateNode('b', { position: { x: 300, z: 40 } })
    useDoc.getState().commit()
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().lastChange).toBe(said)
    expect(delta.asked.length).toBe(1)
    // "Compare" in Observe's tab: the record before the change, read on the graph it was made on.
    run().compare({ run: said!.before, name: 'Before my last change' })
    expect(run().comparing).toMatchObject({ what: 'run', name: 'Before my last change', run: before })
    expect(baselineReader()?.totals().leadTime?.typical).toBe(600)
  })

  it('the next edit replaces it; a row of edits is said against the record that stood before the first of them', () => {
    run().play()
    run().pause()
    const first = run().run
    useDoc.getState().updateNode('b', { factory: { takes: 50 } })
    useDoc.getState().updateNode('b', { factory: { takes: 40 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().lastChange?.say).toBe('After your change: 540 s typical, was 600 s.')
    expect(run().lastChange?.before).toBe(first)
    const second = run().run
    useDoc.getState().updateNode('c', { factory: { takes: 100 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().lastChange?.say).toBe('After your change: 440 s typical, was 540 s.')
    expect(run().lastChange?.before).toBe(second)
    // Changed and changed back: nothing was changed, and what was said stays.
    const said = run().lastChange
    useDoc.getState().updateNode('c', { factory: { takes: 300 } })
    useDoc.getState().undo()
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().lastChange).toBe(said)
  })

  it('another scenario, part or what-if clears it, and so does another document', () => {
    const id = withWhatIfs()
    run().play()
    run().pause()
    const edit = (takes: number): void => {
      useDoc.getState().updateNode('b', { factory: { takes } })
      vi.advanceTimersByTime(REDO_DELAY)
      expect(run().lastChange).not.toBeNull()
    }
    edit(50)
    putOn('slow')
    expect(run().lastChange).toBeNull()
    edit(60)
    // The what-if is deleted under it.
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = draft.whatIfs?.filter((whatIf) => whatIf.id !== 'slow')
    })
    expect(run().lastChange).toBeNull()
    vi.advanceTimersByTime(REDO_DELAY)
    edit(70)
    run().setPart('load')
    expect(run().part).toBe('lead')
    const day = useDoc.getState().addScenario({ name: 'A day', load: 'stream', clock: { day: 0, hour: 9, lasts: 1200, seed: 1 } })
    vi.advanceTimersByTime(REDO_DELAY)
    edit(80)
    useUI.getState().setScenario(day)
    expect(run().lastChange).toBeNull()
    vi.advanceTimersByTime(REDO_DELAY)
    edit(90)
    run().setPart('load')
    expect(run().lastChange).toBeNull()
    moment()
    edit(95)
    useDoc.getState().setDocument(line())
    expect(run().lastChange).toBeNull()
  })

  it('sending work, a fault dropped in, another run, a what-if and a part never set it', () => {
    withWhatIfs()
    run().setMotion('time')
    run().play()
    run().pause()
    run().sendOne()
    moment()
    run().changeNow({ target: { node: 'd' }, set: { takes: 30 } })
    moment()
    run().rerun()
    run().rerun({ reseed: true })
    putOn('fast')
    run().clearExtra()
    moment()
    expect(delta.asked).toEqual([])
    // An edit and, before its run is made, another run asked for by hand: that run is not what the edit did.
    useDoc.getState().updateNode('c', { factory: { takes: 60 } })
    run().rerun()
    expect(run().lastChange).toBeNull()
    expect(delta.asked).toEqual([])
  })

  it('a run of an inner diagram alone (I7) is another run than the whole document\'s: nothing is said across the two, and what was said of one is not left beside the other', () => {
    fake.goesInside = false
    const docStore = useDoc.getState()
    docStore.createSubDiagram('b')
    docStore.enterDiagram('b')
    const layerId = useDoc.getState().doc.layers[0].id
    docStore.addNode({ id: 'x', label: 'Plan', layerId })
    docStore.addNode({ id: 'y', label: 'Write', layerId })
    docStore.addEdge({ id: 'xy', source: 'x', target: 'y' })
    docStore.exitDiagram()
    run().seekBeat(0)
    // An edit outside says what it did to the whole document's run…
    useDoc.getState().updateNode('c', { factory: { takes: 100 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().lastChange?.say).toBe('After your change: 500 s typical, was 600 s.')
    // …and that is not left standing beside the run of the diagram inside Agent, which no work reaches.
    useDoc.getState().enterDiagram('b')
    expect(run().alone).toBe(true)
    expect(run().lastChange).toBeNull()
    // An edit inside is said against the run of that diagram alone, as it stood before.
    const inner = run().run
    useDoc.getState().updateNode('y', { factory: { takes: 40 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().alone).toBe(true)
    expect(run().lastChange?.say).toMatch(/^After your change: \d+ s typical, was \d+ s\.$/)
    expect(run().lastChange?.before).toBe(inner)
    // Back outside the whole document's run stands, and the sentence about the inner one is gone.
    useDoc.getState().exitDiagram()
    expect(run().alone).toBe(false)
    expect(run().lastChange).toBeNull()
    // An edit inside and straight out, in one breath: the run that follows is the whole document's, and the
    // record that stood before the edit was of the inner diagram alone. Nothing is said of the two.
    useDoc.getState().enterDiagram('b')
    expect(run().alone).toBe(true)
    const asked = delta.asked.length
    useDoc.getState().updateNode('y', { factory: { takes: 90 } })
    useDoc.getState().exitDiagram()
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().alone).toBe(false)
    expect(run().lastChange).toBeNull()
    expect(delta.asked.length).toBe(asked)
    // The other way: an edit outside, then straight into the diagram no work reaches.
    useDoc.getState().updateNode('c', { factory: { takes: 150 } })
    useDoc.getState().enterDiagram('b')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().alone).toBe(true)
    expect(run().lastChange).toBeNull()
    expect(delta.asked.length).toBe(asked)
    // And an edit outside with the stage staying outside says what it did, as ever.
    useDoc.getState().exitDiagram()
    useDoc.getState().updateNode('c', { factory: { takes: 200 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().lastChange?.say).toBe('After your change: 600 s typical, was 550 s.')
  })
})

describe('two parts of a scenario, each with its record and its playhead (2.3, 5.3)', () => {
  const stream = (): string => {
    const day = useDoc.getState().addScenario({ name: 'A day', load: 'stream', clock: { day: 0, hour: 9, lasts: 1200, seed: 1 } })
    useUI.getState().setScenario(day)
    return day
  }

  it('a run of an inner diagram alone (I7) is never kept aside: its part is worked out again', () => {
    stream()
    fake.goesInside = false
    const docStore = useDoc.getState()
    docStore.createSubDiagram('b')
    docStore.enterDiagram('b')
    const layerId = useDoc.getState().doc.layers[0].id
    docStore.addNode({ id: 'x', label: 'Plan', layerId })
    docStore.addNode({ id: 'y', label: 'Write', layerId })
    docStore.addEdge({ id: 'xy', source: 'x', target: 'y' })
    docStore.exitDiagram()
    run().seekBeat(0)
    useDoc.getState().enterDiagram('b')
    expect(run().alone).toBe(true)
    const alone = run().run
    expect(run().part).toBe('load')
    run().setPart('lead')
    moment()
    expect(run().run?.part).toBe('lead')
    expect(run().alone).toBe(true)
    const lead = run().run
    const made = fake.calls.startSimulation
    // Back on the load: not the record that left (it was of this diagram alone), but one worked out for it.
    run().setPart('load')
    expect(run().run).toBe(lead)
    expect(run().status).toBe('old')
    moment()
    expect(run().run).not.toBe(alone)
    expect(run().run?.part).toBe('load')
    expect(run().alone).toBe(true)
    expect(fake.calls.startSimulation).toBeGreaterThan(made)
    expect(toasts()).toEqual([])
  })

  it('a swap pauses, and so does a change of view', () => {
    stream()
    run().setMotion('time')
    run().play()
    expect(run().playing).toBe(true)
    run().setPart('lead')
    expect(run().playing).toBe(false)
    moment()
    run().play()
    run().setPart('load')
    expect(run().playing).toBe(false)
    run().play()
    useUI.getState().setFactoryView('story')
    expect(run().playing).toBe(false)
  })

  it('an edit drops the record of the part that is off the stage; other luck, what was sent and another what-if do too', () => {
    const id = stream()
    run().setMotion('time')
    run().seek(150)
    const load = run().run
    const back = (): void => {
      run().setPart('lead')
      moment()
      run().setPart('load')
    }
    back()
    expect(run().run).toBe(load)
    const made = fake.calls.startSimulation
    // An edit while the lead is on the stage: the load's record is of the factory as it was.
    run().setPart('lead')
    useDoc.getState().updateNode('b', { factory: { takes: 50 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(fake.calls.startSimulation).toBe(made + 1)
    run().setPart('load')
    expect(run().status).toBe('old')
    moment()
    expect(run().run).not.toBe(load)
    expect(run().run?.part).toBe('load')
    expect(fake.calls.startSimulation).toBe(made + 2)
    // From its start: the playhead it had went with the record.
    expect(playhead().time).toBe(0)
    for (const change of [() => run().rerun({ reseed: true }), () => run().sendOne(), () => run().clearExtra()]) {
      back()
      const kept = run().run
      run().setPart('lead')
      change()
      moment()
      run().setPart('load')
      moment()
      expect(run().run).not.toBe(kept)
    }
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = [{ id: 'fast', name: 'A fast agent', changes: [{ target: { node: 'b' }, set: { takes: 10 } }] }]
    })
    vi.advanceTimersByTime(REDO_DELAY)
    back()
    const plain = run().run
    run().setPart('lead')
    putOn('fast')
    run().setPart('load')
    moment()
    expect(run().run).not.toBe(plain)
    expect(run().run?.whatIf?.id).toBe('fast')
  })

  it('words leave the record that is aside as it is: it comes back the same record, saying the words as they are now', () => {
    const id = stream()
    run().play()
    run().pause()
    const load = run().run
    run().setPart('lead')
    moment()
    useDoc.getState().updateScenario(id, (draft) => {
      draft.name = 'A busy day'
    })
    run().setPart('load')
    expect(run().run).toBe(load)
    expect(run().run?.scenario.name).toBe('A busy day')
    expect(run().status).toBe('ready')
  })

  it('the comparison follows the part; a record in hand of the other part is let go', () => {
    const id = stream()
    useDoc.getState().updateScenario(id, (draft) => {
      draft.changes = [{ target: { node: 'd' }, set: { takes: 900 } }]
    })
    run().play()
    run().pause()
    run().compare('asDrawn')
    expect(fake.options.at(-1)?.part).toBeUndefined()
    expect(run().comparing?.run?.part).toBe('load')
    run().setPart('lead')
    moment()
    expect(run().comparing?.what).toBe('asDrawn')
    expect(fake.options.at(-1)).toMatchObject({ asDrawn: true, part: 'lead' })
    expect(run().comparing?.run?.part).toBe('lead')
    run().setPart('load')
    expect(run().comparing?.run?.part).toBe('load')
    // A record in hand is of the part it was made of.
    const lead = run().comparing!.run!
    run().compare({ run: run().run!, name: 'The load as it stood' })
    expect(run().comparing?.what).toBe('run')
    run().setPart('lead')
    expect(run().comparing).toBeNull()
    expect(lead.part).toBe('load')
  })

  it('a swap is not a step: the record that comes back does not take the stage into the diagram of its beat', async () => {
    stream()
    const docStore = useDoc.getState()
    docStore.createSubDiagram('b')
    docStore.enterDiagram('b')
    docStore.addNode({ id: 'x', label: 'Model', layerId: useDoc.getState().doc.layers[0].id })
    docStore.exitDiagram()
    fake.beatScopes.set(1, 'b')
    run().wantPart('lead')
    run().seekBeat(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('b')
    // The person leaves the diagram by hand, and the views are gone through: Simulate, and Build again.
    useDoc.getState().exitDiagram()
    const lead = run().run
    run().wantPart('load')
    await vi.advanceTimersByTimeAsync(REDO_DELAY)
    expect(run().run?.part).toBe('load')
    run().wantPart('lead')
    expect(run().run).toBe(lead)
    expect(run().beat).toBe(1)
    watch(0.5)
    await vi.advanceTimersByTimeAsync(500)
    expect(stageScope()).toBe('')
    // The next step back and forward tells it inside again.
    run().stepBack()
    await vi.advanceTimersByTimeAsync(10)
    run().stepForward()
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('b')
  })

  it('a scenario that gains a load is played as the view wished, from the start, and one that loses it goes back to the lead', () => {
    const one = useDoc.getState().addScenario({ name: 'One ticket' })
    useUI.getState().setScenario(one)
    run().wantPart('load')
    run().setMotion('time')
    run().play()
    run().pause()
    run().seek(150)
    expect(run().run?.part).toBe('lead')
    // "Keep work arriving for the whole run": the load, a moment later, from its start.
    useDoc.getState().updateScenario(one, (draft) => {
      draft.load = 'stream'
      draft.clock.lasts = 1200
    })
    expect(run().part).toBe('load')
    expect(run().playing).toBe(false)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run?.part).toBe('load')
    expect(playhead().time).toBe(0)
    // Taken away while it plays.
    run().play()
    useDoc.getState().updateScenario(one, (draft) => {
      draft.load = 'one'
    })
    expect(run().part).toBe('lead')
    expect(run().playing).toBe(false)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run?.part).toBe('lead')
    expect(toasts()).toEqual([])
  })

  it('a view that needs a run asks for it with ensure: a change of view makes none by itself, and nothing is made twice', () => {
    stream()
    useUI.getState().setFactoryView('simulate')
    expect(run().status).toBe('none')
    expect(fake.calls.startSimulation).toBe(0)
    // As the lifecycle does: the part first, then the run.
    run().wantPart('load')
    run().ensure()
    expect(fake.calls.startSimulation).toBe(1)
    expect(run().run?.part).toBe('load')
    run().ensure()
    expect(fake.calls.startSimulation).toBe(1)
    // A long run that is still being worked out is not started again.
    useDoc.getState().setDocument(line())
    fake.events = 6_000_000
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('working')
    const made = fake.calls.startSimulation
    run().ensure()
    expect(fake.calls.startSimulation).toBe(made)
  })

  it('a document that arrives under a view that asked for its run gets one; under a view that did not, none', () => {
    openView('story')
    expect(run().status).toBe('ready')
    useDoc.getState().setDocument(line())
    expect(run().status).toBe('none')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    // Build waits for the first press of P.
    useUI.getState().setFactoryView('build')
    useDoc.getState().setDocument(line())
    vi.advanceTimersByTime(REDO_DELAY * 2)
    expect(run().status).toBe('none')
  })

  it('a run asked for a while under a view that shows none by itself is taken off again, and the document that arrives next gets none; a view’s own run is not taken', () => {
    // Build, before the first P: presenting asks, and for as long as it lasts a document that arrives gets its run.
    const giveBack = ensureForAWhile()
    expect(run().status).toBe('ready')
    useDoc.getState().setDocument(line())
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    giveBack()
    expect(run().status).toBe('none')
    useDoc.getState().setDocument(line())
    vi.advanceTimersByTime(REDO_DELAY * 2)
    expect(run().status).toBe('none')
    // Story shows a run the moment it opens: that run is the view's, and so is the next document's.
    openView('story')
    ensureForAWhile()()
    expect(run().status).toBe('ready')
    useDoc.getState().setDocument(line())
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
  })
})

describe('a what-if beside no what-if, and the one compare contract (5.3)', () => {
  it('a what-if put on the stage is compared with no what-if unasked; taking it off ends that comparison', () => {
    withWhatIfs()
    run().play()
    run().pause()
    run().setWhatIf('slow')
    expect(run().comparing).toBeNull()
    moment()
    expect(run().run?.ended).toBe(1200)
    expect(run().comparing).toMatchObject({ what: 'noWhatIf', name: 'No what-if' })
    expect(run().comparing?.run?.ended).toBe(600)
    // Another what-if: still beside the run with none.
    run().setWhatIf('fast')
    moment()
    expect(run().run?.ended).toBe(510)
    expect(run().comparing).toMatchObject({ what: 'noWhatIf' })
    expect(run().comparing?.run?.ended).toBe(600)
    run().setWhatIf(null)
    expect(run().comparing).toBeNull()
    moment()
    expect(run().comparing).toBeNull()
    expect(toasts()).toEqual([])
  })

  it('not when another comparison is on, and not after the person turned comparing off, until another scenario is in hand', () => {
    const id = withWhatIfs()
    run().play()
    run().pause()
    run().compare('asDrawn')
    run().setWhatIf('slow')
    moment()
    expect(run().comparing?.what).toBe('asDrawn')
    // Turned off with a what-if on the stage: remembered.
    run().compare(null)
    run().setWhatIf('fast')
    moment()
    expect(run().comparing).toBeNull()
    run().setWhatIf(null)
    moment()
    run().setWhatIf('slow')
    moment()
    expect(run().comparing).toBeNull()
    // Asked for by hand, it is on again.
    run().compare('noWhatIf')
    expect(run().comparing?.what).toBe('noWhatIf')
    run().compare(null)
    // Another scenario in hand, and back: comparing is no longer off.
    const other = useDoc.getState().addScenario({ name: 'Another', changes: [{ target: { node: 'b' }, set: { takes: 20 } }] })
    useUI.getState().setScenario(other)
    vi.advanceTimersByTime(REDO_DELAY)
    useUI.getState().setScenario(id)
    vi.advanceTimersByTime(REDO_DELAY)
    run().setWhatIf('slow')
    moment()
    expect(run().comparing).toMatchObject({ what: 'noWhatIf', name: 'No what-if' })
  })

  it('five what-ifs gone through in a row cost one run (5.5)', () => {
    const id = withWhatIfs()
    useDoc.getState().updateScenario(id, (draft) => {
      for (const n of [3, 4, 5]) draft.whatIfs?.push({ id: `w${n}`, name: `What-if ${n}`, changes: [{ target: { node: 'c' }, set: { takes: n } }] })
    })
    run().play()
    run().pause()
    run().compare('asDrawn')
    const made = fake.calls.startSimulation
    for (const next of ['slow', 'fast', 'w3', 'w4', 'w5']) {
      run().setWhatIf(next)
      vi.advanceTimersByTime(REDO_DELAY - 50)
    }
    expect(fake.calls.startSimulation).toBe(made)
    expect(run().status).toBe('old')
    moment()
    // The run, and the record it is compared with for it.
    expect(fake.calls.startSimulation).toBe(made + 2)
    expect(run().run?.whatIf?.id).toBe('w5')
    expect(run().status).toBe('ready')
  })

  it('a what-if the engine cannot take, among several gone through, is taken back to the last one it can', () => {
    withWhatIfs()
    run().play()
    run().pause()
    fake.refuses = (options) => options.whatIf === 'fast'
    run().setWhatIf('slow')
    run().setWhatIf('fast')
    moment()
    expect(run().whatIf).toBe('slow')
    expect(run().run?.ended).toBe(1200)
    expect(run().status).toBe('ready')
    expect(toasts()).toEqual(['That what-if could not be shown: the run cannot be worked out with it.'])
  })

  it('a record in hand is read on the graph it was made on, also after a shape of it was deleted', () => {
    run().play()
    run().pause()
    const before = run().run!
    useDoc.getState().removeNodes(['d'])
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run).not.toBe(before)
    run().compare({ run: before, name: 'Before my last change' })
    expect(run().comparing).toMatchObject({ what: 'run', name: 'Before my last change', run: before })
    // Its last hop still ends at Review, which the drawing no longer has.
    expect(baselineReader()?.beats().at(-1)?.title).toBe('To Review')
    expect(runReader()?.beats().some((beat) => beat.title === 'To Review')).toBe(false)
  })

  it('an undo that takes the what-if on the stage away leaves "No what-if" on the stage, and that comparison ends', () => {
    const id = useDoc.getState().addScenario({ name: 'A week' })
    useUI.getState().setScenario(id)
    run().play()
    run().pause()
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = [{ id: 'slow', name: 'A slow review', changes: [{ target: { node: 'd' }, set: { takes: 900 } }] }]
    })
    run().setWhatIf('slow')
    moment()
    expect(run().comparing?.what).toBe('noWhatIf')
    useDoc.getState().undo()
    expect(run().whatIf).toBeNull()
    expect(run().comparing).toBeNull()
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run?.ended).toBe(600)
    expect(run().run?.whatIf).toBeUndefined()
    // A change from another tab arrives as the document without it.
    useDoc.getState().redo()
    run().setWhatIf('slow')
    moment()
    const without = structuredClone(useDoc.getState().doc)
    without.factory!.scenarios.find((scenario) => scenario.id === id)!.whatIfs = []
    useDoc.getState().setDocument(without)
    expect(run().whatIf).toBeNull()
    // "No what-if" is on the stage (5.6): that comparison ends, the scenario stays in hand, and its run is worked
    // out again without the what-if.
    expect(run().comparing).toBeNull()
    expect(openScenario().id).toBe(id)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().run?.whatIf).toBeUndefined()
    expect(run().run?.ended).toBe(600)
    // A change from another tab that leaves the what-if where it is: it stays on the stage, kept by its id, and
    // the run follows the change with it.
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = [{ id: 'slow', name: 'A slow review', changes: [{ target: { node: 'd' }, set: { takes: 900 } }] }]
    })
    run().setWhatIf('slow')
    moment()
    const edited = structuredClone(useDoc.getState().doc)
    edited.nodes.b.factory = { takes: 50 }
    useDoc.getState().setDocument(edited)
    expect(run().whatIf).toBe('slow')
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().run?.whatIf).toEqual({ id: 'slow', name: 'A slow review' })
    expect(run().run?.ended).toBe(50 + 200 + 900)
    expect(run().comparing?.what).toBe('noWhatIf')
    // And one that takes the scenario in hand away: the first scenario is in hand, with no what-if on the stage.
    const gone = structuredClone(useDoc.getState().doc)
    gone.factory!.scenarios = gone.factory!.scenarios.filter((scenario) => scenario.id !== id)
    useDoc.getState().setDocument(gone)
    expect(openScenario().id).not.toBe(id)
    expect(run().whatIf).toBeNull()
    expect(run().comparing).toBeNull()
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().run?.whatIf).toBeUndefined()
    expect(toasts()).toEqual([])
  })

  it('a change from outside that comes with another diagram on the stage is looked at whole: a what-if that is gone leaves the stage, and what was sent from a shape that is gone goes (5.6)', () => {
    // No work goes inside CI in this run, so its diagram is run alone when it comes onto the stage (I7).
    fake.goesInside = false
    const docStore = useDoc.getState()
    docStore.createSubDiagram('c')
    docStore.enterDiagram('c')
    docStore.addNode({ id: 'x', label: 'Build', layerId: useDoc.getState().doc.layers[0].id })
    docStore.exitDiagram()
    const id = useDoc.getState().addScenario({ name: 'A week', whatIfs: [{ id: 'slow', name: 'A slow review', changes: [{ target: { node: 'd' }, set: { takes: 900 } }] }] })
    useUI.getState().setScenario(id)
    run().play()
    run().pause()
    run().setWhatIf('slow')
    run().sendOne('b')
    moment()
    expect(run().status).toBe('ready')
    expect(run().run?.whatIf).toEqual({ id: 'slow', name: 'A slow review' })
    expect(fake.options.at(-1)?.extra?.starts?.map((start) => start.at.node)).toEqual(['b'])
    expect(run().comparing?.what).toBe('noWhatIf')
    // Another tab, the agent, an undo: the same document with the diagram inside CI on the stage, without the
    // what-if and without the shape the work was sent from. One change of the document.
    useDoc.getState().enterDiagram('c')
    const other = structuredClone(useDoc.getState().doc)
    useDoc.getState().exitDiagram()
    moment()
    expect(run().alone).toBe(false)
    expect(run().whatIf).toBe('slow')
    other.factory!.scenarios.find((scenario) => scenario.id === id)!.whatIfs = []
    const main = other.trail![0]
    delete main.nodes.b
    for (const edge of Object.keys(main.edges)) if (main.edges[edge].source.nodeId === 'b' || main.edges[edge].target.nodeId === 'b') delete main.edges[edge]
    useDoc.getState().setDocument(other)
    expect(stageScope()).toBe('c')
    // "No what-if" is on the stage, nothing is compared, and the run is of what the document says now.
    expect(run().whatIf).toBeNull()
    expect(run().comparing).toBeNull()
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().alone).toBe(true)
    expect(run().run?.whatIf).toBeUndefined()
    // Back outside: the whole document's run, without the work that was sent from the shape that is gone.
    useDoc.getState().exitDiagram()
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().alone).toBe(false)
    expect(run().status).toBe('ready')
    expect(fake.options.at(-1)?.whatIf).toBeUndefined()
    expect(fake.options.at(-1)?.extra).toBeUndefined()
    expect(toasts()).toEqual([])
  })

  it('a change from outside that takes the scenario in hand away and comes with another diagram on the stage: the first scenario is in hand from its start, and what was sent stays behind (5.3, 5.6)', () => {
    fake.goesInside = false
    const docStore = useDoc.getState()
    docStore.createSubDiagram('c')
    docStore.enterDiagram('c')
    docStore.addNode({ id: 'x', label: 'Build', layerId: useDoc.getState().doc.layers[0].id })
    docStore.exitDiagram()
    const id = useDoc.getState().addScenario({ name: 'A week', changes: [{ target: { node: 'b' }, set: { takes: 20 } }] })
    useUI.getState().setScenario(id)
    run().play()
    run().pause()
    run().sendOne('a')
    moment()
    run().seekBeat(1)
    run().follow(1, { camera: false })
    expect(fake.options.at(-1)?.extra?.starts?.map((start) => start.at.node)).toEqual(['a'])
    // The same document from outside, with the diagram inside CI on the stage and without that scenario.
    useDoc.getState().enterDiagram('c')
    const other = structuredClone(useDoc.getState().doc)
    useDoc.getState().exitDiagram()
    moment()
    expect(openScenario().id).toBe(id)
    expect(run().followCase).toBe(1)
    other.factory!.scenarios = other.factory!.scenarios.filter((scenario) => scenario.id !== id)
    useDoc.getState().setDocument(other)
    expect(stageScope()).toBe('c')
    // Another scenario in hand: from its start, nothing followed, and what was sent belonged to the one before.
    expect(openScenario().id).not.toBe(id)
    expect(run().followCase).toBeNull()
    expect(run().beat).toBe(-1)
    expect(run().playing).toBe(false)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().alone).toBe(true)
    expect(run().run?.scenario.id).toBe(openScenario().id)
    expect(fake.options.at(-1)?.extra).toBeUndefined()
    expect(toasts()).toEqual([])
  })
})

describe('what was sent lives longer, the hold, and whose a plate is (5.3, 6.7)', () => {
  it('what was sent survives a change of part and of what-if, and goes with a shape that is gone', () => {
    const day = useDoc.getState().addScenario({ name: 'A day', load: 'stream', clock: { day: 0, hour: 9, lasts: 1200, seed: 1 } })
    useUI.getState().setScenario(day)
    useDoc.getState().updateNode('c', { factory: { role: 'source' } })
    run().setMotion('time')
    run().play()
    run().pause()
    run().sendOne('c')
    run().sendOne('a')
    moment()
    expect(fake.options.at(-1)?.extra?.starts?.map((start) => start.at.node)).toEqual(['c', 'a'])
    run().setPart('lead')
    moment()
    expect(fake.options.at(-1)?.part).toBe('lead')
    expect(fake.options.at(-1)?.extra?.starts?.map((start) => start.at.node)).toEqual(['c', 'a'])
    // The shape it was sent from is deleted: that piece of work goes with it, the other stays.
    useDoc.getState().removeNodes(['c'])
    vi.advanceTimersByTime(REDO_DELAY)
    expect(fake.options.at(-1)?.extra?.starts?.map((start) => start.at.node)).toEqual(['a'])
    run().clearExtra()
    moment()
    expect(fake.options.at(-1)?.extra).toBeUndefined()
  })

  it('the camera can be held with nothing followed; another scenario in hand lets go of what is followed and not of the hold', () => {
    run().play()
    run().pause()
    expect(run().followCase).toBeNull()
    run().holdCamera(true)
    expect(run().cameraHeld).toBe(true)
    run().holdCamera()
    expect(run().cameraHeld).toBe(false)
    run().holdCamera()
    expect(run().cameraHeld).toBe(true)
    // An exporter leaves it as it found it.
    const snapshot = snapshotPlayback()
    run().holdCamera(false)
    restorePlayback(snapshot)
    expect(run().cameraHeld).toBe(true)
    expect(run().followCase).toBeNull()
    run().follow(1, { camera: false })
    run().holdCamera(true)
    const other = useDoc.getState().addScenario({ name: 'Another', changes: [{ target: { node: 'b' }, set: { takes: 20 } }] })
    useUI.getState().setScenario(other)
    expect(run().followCase).toBeNull()
    expect(run().cameraHeld).toBe(true)
  })

  it('a plate says whose it is: the store fills the owner in, whatever a caller wrote', () => {
    run().setCallouts('story', [{ id: 'one', at: { node: 'b' }, text: 'The agent' }])
    run().setCallouts('simulate', [{ id: 'two', at: { node: 'c' }, text: 'Waits most', owner: 'somebody else' }])
    expect(run().callouts.map((callout) => [callout.id, callout.owner])).toEqual([
      ['one', 'story'],
      ['two', 'simulate'],
    ])
    run().setCallouts('story', [])
    expect(run().callouts.map((callout) => callout.owner)).toEqual(['simulate'])
    run().setCallouts('simulate', [])
  })

  it('a clip that had to make a run leaves the stage with none, and everything else as it was', () => {
    const id = withWhatIfs()
    run().setCaption({ text: 'A caption' })
    run().setCallouts('story', [{ id: 'one', at: { node: 'b' }, text: 'The agent' }])
    const snapshot = snapshotPlayback()
    run().rerun()
    run().play()
    expect(run().run).not.toBeNull()
    restorePlayback(snapshot)
    expect(run()).toMatchObject({ run: null, status: 'none', beats: 0, beat: -1, time: 0, alone: false, playing: false, comparing: null })
    expect(runReader()).toBeNull()
    expect(runBeats()).toEqual([])
    expect(stagePicture()).toBeNull()
    expect(openScenario().id).toBe(id)
    expect(run().caption?.text).toBe('A caption')
    expect(run().callouts.length).toBe(1)
    // Nothing is owed: no run comes back by itself, and the next one is made when it is asked for.
    vi.advanceTimersByTime(REDO_DELAY * 4)
    expect(run().status).toBe('none')
    run().play()
    expect(run().status).toBe('ready')
    // A snapshot of a stage that had a run leaves it there.
    const withRun = snapshotPlayback()
    restorePlayback(withRun)
    expect(run().run).not.toBeNull()
    run().setCallouts('story', [])
    run().setCaption(null)
  })

  it('a run made because another diagram came onto the stage does not move the stage again', async () => {
    fake.goesInside = false
    const docStore = useDoc.getState()
    docStore.createSubDiagram('b')
    docStore.enterDiagram('b')
    docStore.addNode({ id: 'm', label: 'Model', layerId: useDoc.getState().doc.layers[0].id })
    docStore.exitDiagram()
    docStore.createSubDiagram('c')
    docStore.enterDiagram('c')
    const layerId = useDoc.getState().doc.layers[0].id
    docStore.addNode({ id: 'x', label: 'Build', layerId })
    docStore.addNode({ id: 'y', label: 'Unit tests', layerId })
    docStore.addNode({ id: 'z', label: 'Evals', layerId })
    docStore.addEdge({ id: 'xy', source: 'x', target: 'y' })
    docStore.addEdge({ id: 'yz', source: 'y', target: 'z' })
    docStore.exitDiagram()
    // The second step of the whole run is told inside b.
    fake.beatScopes.set(1, 'b')
    run().seekBeat(0)
    await vi.advanceTimersByTimeAsync(10)
    // Inside c, which no work reaches: that diagram alone (I7), on its second step.
    useDoc.getState().enterDiagram('c')
    expect(run().alone).toBe(true)
    run().seekBeat(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('c')
    // The person (or a view going to a finding) leaves for the main diagram: the whole run is made for it, and
    // its beat in hand, which is inside b, does not take the stage there.
    useDoc.getState().exitDiagram()
    expect(run().alone).toBe(false)
    expect(run().beat).toBe(1)
    watch(0.5)
    await vi.advanceTimersByTimeAsync(500)
    expect(stageScope()).toBe('')
    // A step moves the stage again, as a story does.
    run().stepBack()
    await vi.advanceTimersByTimeAsync(10)
    run().stepForward()
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('b')
  })

  it('nor does a run that was old when the other diagram came onto the stage: a fix inside a shape, then straight out to the main diagram', async () => {
    fake.goesInside = false
    const docStore = useDoc.getState()
    docStore.createSubDiagram('b')
    docStore.enterDiagram('b')
    docStore.addNode({ id: 'm', label: 'Model', layerId: useDoc.getState().doc.layers[0].id })
    docStore.exitDiagram()
    docStore.createSubDiagram('c')
    docStore.enterDiagram('c')
    const layerId = useDoc.getState().doc.layers[0].id
    docStore.addNode({ id: 'x', label: 'Build', layerId })
    docStore.addNode({ id: 'y', label: 'Unit tests', layerId })
    docStore.addNode({ id: 'z', label: 'Evals', layerId })
    docStore.addEdge({ id: 'xy', source: 'x', target: 'y' })
    docStore.addEdge({ id: 'yz', source: 'y', target: 'z' })
    docStore.exitDiagram()
    // The second step of the whole run is told inside b.
    fake.beatScopes.set(1, 'b')
    run().seekBeat(0)
    await vi.advanceTimersByTimeAsync(10)
    useDoc.getState().enterDiagram('c')
    expect(run().alone).toBe(true)
    run().seekBeat(1)
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('c')
    // A number is changed inside c (a fix, an edit), and before the run has followed the person goes out to the
    // main diagram (the next finding): the run is old at that moment, and is worked out a moment later.
    useDoc.getState().updateNode('x', { factory: { takes: 50 } })
    expect(run().status).toBe('old')
    useDoc.getState().exitDiagram()
    await vi.advanceTimersByTimeAsync(REDO_DELAY)
    expect(run().status).toBe('ready')
    expect(run().alone).toBe(false)
    expect(run().beat).toBe(1)
    // Its beat in hand is inside b: the stage stays where the person put it.
    watch(0.5)
    await vi.advanceTimersByTimeAsync(500)
    expect(stageScope()).toBe('')
    // A step moves the stage again, as a story does.
    run().stepBack()
    await vi.advanceTimersByTimeAsync(10)
    run().stepForward()
    await vi.advanceTimersByTimeAsync(10)
    expect(stageScope()).toBe('b')
  })
})

describe('words that make no run old (4.8)', () => {
  it("a step's notes, shot and what it shows, and what a what-if is about, are carried into the record and work nothing out", () => {
    const id = useDoc.getState().addScenario({
      name: 'A ticket',
      steps: [{ id: 's1', hops: [{ edge: 'ab' }], say: 'The ticket arrives' }],
    })
    useDoc.getState().updateScenario(id, (draft) => {
      draft.whatIfs = [{ id: 'slow', name: 'A slow review', changes: [{ target: { node: 'd' }, set: { takes: 900 } }] }]
    })
    useUI.getState().setScenario(id)
    run().seekBeat(0)
    const record = run().run
    const made = fake.calls.startSimulation
    useDoc.getState().updateScenario(id, (draft) => {
      draft.steps[0].notes = 'Say where the ticket comes from'
      draft.steps[0].shot = 'whole'
      draft.steps[0].shows = [{ node: 'b' }]
      if (draft.whatIfs) draft.whatIfs[0].about = 'The reviewers are away'
    })
    expect(run().status).toBe('ready')
    vi.advanceTimersByTime(REDO_DELAY * 2)
    expect(run().run).toBe(record)
    expect(fake.calls.startSimulation).toBe(made)
    expect(run().run?.scenario.steps[0]).toMatchObject({ notes: 'Say where the ticket comes from', shot: 'whole', shows: [{ node: 'b' }] })
    expect(run().run?.scenario.whatIfs?.[0].about).toBe('The reviewers are away')
    expect(run().beat).toBe(0)
    // Taken away again, they are gone from the copy too.
    useDoc.getState().updateScenario(id, (draft) => {
      delete draft.steps[0].notes
      delete draft.steps[0].shows
    })
    expect(run().run?.scenario.steps[0].notes).toBeUndefined()
    expect(run().run?.scenario.steps[0].shows).toBeUndefined()
    expect(fake.calls.startSimulation).toBe(made)
  })

  it("what a start calls its work is a word: the record is worked out again with the name, the run never called old", () => {
    const id = useDoc.getState().addScenario({ name: 'One close', starts: [{ at: { node: 'a' }, when: 0 }] })
    useUI.getState().setScenario(id)
    run().seekBeat(1)
    const made = fake.calls.startSimulation
    const statuses: string[] = []
    const stop = useRun.subscribe((state) => statuses.push(state.status))
    useDoc.getState().updateScenario(id, (draft) => {
      draft.starts[0].label = 'Acme, March close'
    })
    stop()
    expect(statuses).not.toContain('old')
    expect(run().status).toBe('ready')
    expect(fake.calls.startSimulation).toBe(made + 1)
    expect(run().run?.scenario.starts[0].label).toBe('Acme, March close')
    expect(run().beat).toBe(1)
    expect(run().lastChange).toBeNull()
    expect(delta.asked).toEqual([])
  })

  it('the rest on a beat is as long as its caption takes to read, by the one function of the words folder', () => {
    const text = 'The agent opens a pull request and asks for a review.'
    expect(beatRest({ text })).toBe(readingSeconds(text))
    expect(beatRest({ text }, 2)).toBe(Math.max(BEAT_REST, readingSeconds(text) / 2))
    expect(beatRest(null)).toBe(BEAT_REST)
  })
})

describe('what a view plays, with a run on the stage', () => {
  afterEach(() => {
    run().wantPart('keep')
    useRun.setState({ part: 'load' })
  })

  it('another scenario in hand that has no load is played as the lead, from its beginning, a moment later', () => {
    const one = useDoc.getState().addScenario({ name: 'One ticket' })
    const day = useDoc.getState().addScenario({ name: 'A day', load: 'stream', clock: { day: 0, hour: 9, lasts: 1200, seed: 1 } })
    useUI.getState().setScenario(day)
    run().wantPart('load')
    run().setMotion('time')
    run().seek(150)
    expect(run().time).toBe(150)
    expect(fake.options.at(-1)?.part).toBeUndefined()
    const made = fake.calls.startSimulation
    useUI.getState().setScenario(one)
    // The part follows at once. The run is of another scenario and another part: it is old, and nothing is worked out yet.
    expect(run().part).toBe('lead')
    expect(run().status).toBe('old')
    expect(run().time).toBe(0)
    expect(fake.calls.startSimulation).toBe(made)
    vi.advanceTimersByTime(REDO_DELAY)
    expect(fake.calls.startSimulation).toBe(made + 1)
    expect(fake.options.at(-1)?.part).toBe('lead')
    expect(run().status).toBe('ready')
    expect(run().run?.part).toBe('lead')
  })

  it('a view that opens on the other part has its run a moment later, from the start; back, the same record on its own playhead', () => {
    const day = useDoc.getState().addScenario({ name: 'A day', load: 'stream', clock: { day: 0, hour: 9, lasts: 1200, seed: 1 } })
    useUI.getState().setScenario(day)
    run().setMotion('time')
    run().seek(150)
    const load = run().run
    const made = fake.calls.startSimulation
    run().wantPart('lead')
    expect(run().part).toBe('lead')
    // A part with no record is worked out a moment after the last such change (5.5), from its start.
    expect(fake.calls.startSimulation).toBe(made)
    expect(run().status).toBe('old')
    moment()
    expect(fake.calls.startSimulation).toBe(made + 1)
    expect(fake.options.at(-1)?.part).toBe('lead')
    expect(run().status).toBe('ready')
    expect(run().time).toBe(0)
    const lead = run().run
    expect(lead?.part).toBe('lead')
    run().seek(90)
    // Back and forth: each part's record comes back at once, the same object, on its own playhead (2.3).
    run().wantPart('load')
    expect(run().run).toBe(load)
    expect(run().status).toBe('ready')
    expect(playhead().time).toBe(150)
    expect(run().time).toBe(150)
    run().wantPart('lead')
    expect(run().run).toBe(lead)
    expect(playhead().time).toBe(90)
    expect(fake.calls.startSimulation).toBe(made + 1)
  })

  it('before the first step stays before the first step through a view that moves in time, with the part swapped and with the part kept (2.3)', () => {
    const day = useDoc.getState().addScenario({ name: 'A day', load: 'stream', clock: { day: 0, hour: 9, lasts: 1200, seed: 1 } })
    useUI.getState().setScenario(day)
    // Story opens: the lead, in steps, before its first step.
    useUI.getState().setFactoryView('story')
    run().wantPart('lead')
    run().ensure()
    const lead = run().run
    expect(lead?.part).toBe('lead')
    expect(run().motion).toBe('beats')
    expect(run().beat).toBe(-1)
    // Simulate opens: the store sets the motion at the change of view, then the lifecycle says the part.
    useUI.getState().setFactoryView('simulate')
    expect(run().motion).toBe('time')
    run().wantPart('load')
    run().ensure()
    moment()
    expect(run().run?.part).toBe('load')
    // Story again: the same record, before its first step as it was left, not on the step that begins at 0 s too.
    useUI.getState().setFactoryView('story')
    run().wantPart('lead')
    run().ensure()
    expect(run().run).toBe(lead)
    expect(run().beat).toBe(-1)
    expect(playhead().time).toBe(0)
    expect(playhead().cursor.at).toBe('time')
    // A step that was taken is kept the same way.
    run().stepForward()
    watch(BEAT_SECONDS + 0.1)
    expect(run().beat).toBe(0)
    useUI.getState().setFactoryView('simulate')
    run().wantPart('load')
    useUI.getState().setFactoryView('story')
    run().wantPart('lead')
    expect(run().run).toBe(lead)
    expect(run().beat).toBe(0)
    // With the part kept (Observe plays what is on the stage): back at the start in Build, Observe, Build again.
    useUI.getState().setFactoryView('build')
    run().wantPart('lead')
    run().restart()
    expect(run().beat).toBe(-1)
    useUI.getState().setFactoryView('observe')
    run().wantPart('keep')
    // In time the playhead is a moment: 0 s is in the first beat.
    expect(run().beat).toBe(0)
    useUI.getState().setFactoryView('build')
    run().wantPart('lead')
    expect(run().run).toBe(lead)
    expect(run().beat).toBe(-1)
    // A playhead that was moved in time lands on the beat of its moment, as before.
    useUI.getState().setFactoryView('observe')
    run().seek(250)
    useUI.getState().setFactoryView('build')
    expect(run().beat).toBe(1)
    run().seekBeat(-1)
    useUI.getState().setFactoryView('observe')
    run().seek(250)
    run().seek(0)
    useUI.getState().setFactoryView('build')
    // Moved and brought back to the same moment: the beat it stood on.
    expect(run().beat).toBe(-1)
  })
})

describe('what is held, and what it costs (5.5)', () => {
  afterEach(() => {
    run().wantPart('keep')
    useRun.setState({ part: 'load' })
  })

  /** The records the store shows it holds: the one on the stage, the one beside it, the one before the last change. */
  const shown = (): Set<unknown> => new Set([run().run, run().comparing?.run ?? null, run().lastChange?.before ?? null].filter((record) => record !== null))

  it('four records at most: each part\'s, the one beside the run and the one before the last change; nothing piles up', () => {
    const day = useDoc.getState().addScenario({ name: 'A day', load: 'stream', clock: { day: 0, hour: 9, lasts: 1200, seed: 1 } })
    useUI.getState().setScenario(day)
    run().wantPart('lead')
    run().stepForward()
    const first = run().run
    expect(shown().size).toBe(1)
    // An edit: the record that stood is the one before the last change.
    useDoc.getState().updateNode('b', { factory: { takes: 50 } })
    vi.advanceTimersByTime(REDO_DELAY)
    const second = run().run
    expect(second).not.toBe(first)
    expect(run().lastChange?.before).toBe(first)
    // Compared: a third.
    run().compare('asDrawn')
    expect(run().comparing?.run).not.toBeNull()
    expect(shown().size).toBe(3)
    // The other part: the lead's record goes aside (the fourth), what the last change did is no longer held, and
    // the record beside the run is the load's.
    run().setPart('load')
    moment()
    const load = run().run
    expect(load?.part).toBe('load')
    expect(run().lastChange).toBeNull()
    expect(run().comparing?.run?.part).toBe('load')
    expect(shown().size).toBe(2)
    const made = fake.calls.startSimulation
    run().setPart('lead')
    // The one that was aside, the same record: nothing is worked out for it (the record beside it is, for the lead).
    expect(run().run).toBe(second)
    expect(fake.options.slice(made).every((options) => options.asDrawn === true)).toBe(true)
    expect(shown().size).toBe(2)
    // The next edit: the record before it takes the place of the one before the last change, and the load's
    // record, which was aside, is let go: back on the load it is worked out anew.
    useDoc.getState().updateNode('b', { factory: { takes: 60 } })
    vi.advanceTimersByTime(REDO_DELAY)
    expect(run().lastChange?.before).toBe(second)
    expect(shown().has(first)).toBe(false)
    expect(shown().size).toBe(3)
    run().setPart('load')
    expect(run().status).toBe('old')
    moment()
    expect(run().run).not.toBe(load)
    expect(run().run?.part).toBe('load')
    // Stopping the comparison lets go of the record beside the run.
    run().compare(null)
    expect(shown().size).toBe(1)
    expect(baselineReader()).toBeNull()
  })

  it('what-ifs gone through and back to the one that was on the stage, and work sent and cleared, cost no run', () => {
    const id = withWhatIfs()
    run().seekBeat(1)
    const record = run().run
    const made = fake.calls.startSimulation
    run().compare(null)
    for (const next of ['slow', 'fast', null]) run().setWhatIf(next)
    expect(run().status).toBe('old')
    moment()
    // Nothing changed: the same record, ready, on its beat.
    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    expect(run().beat).toBe(1)
    expect(fake.calls.startSimulation).toBe(made)
    run().sendOne()
    run().clearExtra()
    moment()
    expect(run().status).toBe('ready')
    expect(run().run).toBe(record)
    expect(fake.calls.startSimulation).toBe(made)
    // With a what-if on the stage and "No what-if" beside it: there and back leaves both records where they are.
    putOn('slow')
    run().compare('noWhatIf')
    const withSlow = run().run
    const beside = run().comparing?.run
    const then = fake.calls.startSimulation
    run().setWhatIf('fast')
    run().setWhatIf('slow')
    moment()
    expect(run().run).toBe(withSlow)
    expect(run().comparing?.run).toBe(beside)
    expect(fake.calls.startSimulation).toBe(then)
    // Taken off and put back: the comparison ended with "No what-if" on the stage, and is on again unasked
    // (nobody turned it off); the run itself is the record it was.
    run().setWhatIf(null)
    expect(run().comparing).toBeNull()
    run().setWhatIf('slow')
    moment()
    expect(run().run).toBe(withSlow)
    expect(run().status).toBe('ready')
    expect(run().comparing).toMatchObject({ what: 'noWhatIf', name: 'No what-if' })
    expect(run().comparing?.run?.ended).toBe(600)
    expect(fake.calls.startSimulation).toBe(then + 1)
    expect(fake.options.at(-1)?.whatIf).toBeUndefined()
    // What comes after is worked out as ever.
    run().setWhatIf('fast')
    moment()
    expect(run().run?.ended).toBe(510)
    expect(openScenario().id).toBe(id)
    expect(toasts()).toEqual([])
  })

  it('a comparison asked for with each what-if of a row, as Simulate asks, still costs one run: the record beside it is there from the first moment', () => {
    const id = withWhatIfs()
    useDoc.getState().updateScenario(id, (draft) => {
      for (const n of [3, 4, 5]) draft.whatIfs?.push({ id: `w${n}`, name: `What-if ${n}`, changes: [{ target: { node: 'c' }, set: { takes: n } }] })
    })
    run().seekBeat(1)
    const before = run().run
    fake.options = []
    for (const next of ['slow', 'fast', 'w3', 'w4', 'w5']) {
      run().setWhatIf(next)
      if (run().comparing === null) run().compare('noWhatIf')
      vi.advanceTimersByTime(40)
    }
    // Beside the run from the first press on, and the run itself not worked out yet: it is still the record before.
    expect(run().comparing).toMatchObject({ what: 'noWhatIf', name: 'No what-if' })
    expect(run().comparing?.run?.ended).toBe(600)
    expect(run().run).toBe(before)
    expect(run().status).toBe('old')
    expect(fake.options.filter((options) => options.whatIf !== undefined)).toEqual([])
    // The record beside an old run answers to its name: the scenario is renamed meanwhile.
    useDoc.getState().updateScenario(id, { name: 'A fortnight' })
    expect(run().comparing?.summary.name).toBe('A fortnight, no what-if')
    moment()
    // One run with a what-if, the last of the row; the record beside it is worked out for it again.
    expect(run().status).toBe('ready')
    expect(fake.options.filter((options) => options.whatIf !== undefined).map((options) => options.whatIf)).toEqual(['w5'])
    expect(run().run?.whatIf?.id).toBe('w5')
    expect(run().comparing?.run?.ended).toBe(600)
    expect(run().beat).toBe(1)
    // A what-if the engine cannot take, asked to be compared in the same breath: the stage keeps the one it had,
    // and with none on the stage "No what-if" is nothing to compare with.
    run().setWhatIf(null)
    moment()
    expect(run().comparing).toBeNull()
    fake.refuses = (options) => options.whatIf === 'fast'
    run().setWhatIf('fast')
    run().compare('noWhatIf')
    expect(run().comparing?.what).toBe('noWhatIf')
    moment()
    expect(run().whatIf).toBeNull()
    expect(run().status).toBe('ready')
    expect(run().comparing).toBeNull()
    expect(toasts()).toEqual(['That what-if could not be shown: the run cannot be worked out with it.'])
  })

  it('work sent three times in a row, a fault dropped in and a part with no record cost one run, 250 ms after the last of them', () => {
    const day = useDoc.getState().addScenario({ name: 'A day', load: 'stream', clock: { day: 0, hour: 9, lasts: 1200, seed: 1 } })
    useUI.getState().setScenario(day)
    run().wantPart('lead')
    run().stepForward()
    const made = fake.calls.startSimulation
    run().sendOne()
    vi.advanceTimersByTime(REDO_DELAY - 50)
    run().sendOne()
    run().sendOne()
    vi.advanceTimersByTime(REDO_DELAY - 50)
    run().changeNow({ target: { node: 'c' }, set: { takes: 50 }, say: 'A faster CI' })
    vi.advanceTimersByTime(REDO_DELAY - 50)
    run().setPart('load')
    // Nothing yet: each such change starts the wait again.
    vi.advanceTimersByTime(REDO_DELAY - 1)
    expect(fake.calls.startSimulation).toBe(made)
    expect(run().status).toBe('old')
    vi.advanceTimersByTime(1)
    expect(fake.calls.startSimulation).toBe(made + 1)
    expect(run().status).toBe('ready')
    expect(fake.options.at(-1)?.part).toBeUndefined()
    expect(fake.options.at(-1)?.extra?.starts?.length).toBe(3)
    expect(fake.options.at(-1)?.extra?.changes?.length).toBe(1)
    expect(toasts()).toEqual([])
  })
})

