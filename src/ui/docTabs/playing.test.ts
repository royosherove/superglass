// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playhead, useRun } from '../../factory'
import { advancePlayback } from '../../factory/stage'
import type { ArchDocument } from '../../model/types'
import { shutdownPersistence } from '../../persistence'
import { loadSample } from '../../samples'
import { advanceFlow, flowEngine, useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { landNext } from './openTabs'
import { givePlayed, LONGEST_BEHIND, notePlaying, takePlayed } from './playing'
import type { Played } from './playing'
import { bringToFront } from './swap'
import { freshPage, keyOf, open } from './testkit'

const initialRun = useRun.getState()

/** Ends the noting of what plays, which each row starts as the strip of tabs does. */
let stopNoting: () => void

const example = (id: string): ArchDocument => {
  const doc = loadSample(id)
  if (!doc) throw new Error(`no example ${id}`)
  return doc
}

/** Puts `doc` on the stage, as a tab that comes to the front does. */
const onStage = (doc: ArchDocument): void => useDoc.getState().setDocument(doc)

/** Lets the run of the diagram on the stage be worked out, and what waited for it be done. */
async function runStands(): Promise<void> {
  for (let turn = 0; turn < 400 && useRun.getState().status !== 'ready'; turn++) vi.advanceTimersByTime(50)
  await Promise.resolve()
}

/** Watches what plays for `seconds`, a tenth of a second a frame. */
const watch = (seconds: number, frame: (delta: number, exact: boolean) => void): void => {
  for (let left = seconds; left > 0; left -= 0.1) frame(Math.min(left, 0.1), true)
}

/** The seconds that the rows' clock has gone on since the moment `since`. */
const secondsSince = (since: number): number => performance.now() / 1000 - since

/** What the tab of `doc` would keep of its run as it leaves now: a row fails where that is no run. */
function runKeptOf(doc: ArchDocument): Played & { what: 'run' } {
  const played = takePlayed(doc.id)
  if (played?.what !== 'run') throw new Error('no run plays on that diagram')
  return played
}

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: null, presenting: false, exporting: false })
  useRun.setState(initialRun, true)
  // As Simulate sets it when it opens: its run plays in time.
  useRun.getState().setMotion('time')
  stopNoting = notePlaying()
})

afterEach(() => {
  stopNoting()
  givePlayed(null)
  if (useSim.getState().playing) useSim.getState().stop()
  vi.useRealTimers()
})

describe('the run of a tab that goes behind while it plays', () => {
  const first = example('review-bottleneck')
  const other = example('agent-platform-2027')

  /** The first diagram on the stage with its run playing, one second in. */
  async function playing(): Promise<void> {
    onStage(first)
    useRun.getState().seek(0)
    await runStands()
    useRun.getState().play()
    watch(1, advancePlayback)
  }

  it('plays on when the tab comes back, where watching it for the time behind would have brought it', async () => {
    await playing()
    const left = runKeptOf(first)
    onStage(other)
    expect(useRun.getState().playing).toBe(false)
    vi.advanceTimersByTime(3000)

    onStage(first)
    givePlayed(left)
    await runStands()
    const back = playhead().time
    const behind = secondsSince(left.seenAt)

    expect(useRun.getState().playing).toBe(true)
    expect(behind).toBeGreaterThanOrEqual(3)
    expect(back).toBeGreaterThan(left.time)
    useRun.getState().seek(left.time)
    watch(behind, advancePlayback)
    expect(back).toBeCloseTo(playhead().time, 3)
  })

  it('rests at its end where it came to its end behind, however long the tab was away', async () => {
    await playing()
    const left = runKeptOf(first)
    onStage(other)
    vi.advanceTimersByTime(10 * LONGEST_BEHIND * 1000)
    onStage(first)
    givePlayed(left)
    await runStands()

    expect(useRun.getState().playing).toBe(false)
    expect(playhead().time).toBeGreaterThan(left.time)
  })

  it('comes back at its speed', async () => {
    await playing()
    useRun.getState().setSpeed(4)
    const left = runKeptOf(first)
    onStage(other)
    useRun.getState().setSpeed(1)
    onStage(first)
    givePlayed(left)
    await runStands()

    expect(useRun.getState()).toMatchObject({ playing: true, speed: 4 })
  })

  it('plays on from its step where it is told in steps', async () => {
    useRun.getState().setMotion('beats')
    await playing()
    const left = runKeptOf(first)
    expect(left.beat).toBe(useRun.getState().beat)
    onStage(other)
    vi.advanceTimersByTime(60_000)
    onStage(first)
    useRun.getState().setMotion('beats')
    givePlayed(left)
    await runStands()

    expect(useRun.getState()).toMatchObject({ playing: true, beat: left.beat })
  })

  it('stays as the stage has it under another view than the tab left under', async () => {
    await playing()
    const left = runKeptOf(first)
    onStage(other)
    onStage(first)
    useUI.setState({ factoryView: 'build' })
    givePlayed(left)
    await runStands()

    expect(useRun.getState().playing).toBe(false)
  })

  it('is not played on a diagram that took the stage before the run stood', async () => {
    await playing()
    const left = runKeptOf(first)
    onStage(other)
    onStage(first)
    givePlayed(left)
    onStage(other)
    await runStands()

    expect(useRun.getState().playing).toBe(false)
  })

  it('is still to be taken the moment another diagram has the stage, and of that diagram alone', async () => {
    await playing()
    onStage(other)
    expect(takePlayed(first.id)).toMatchObject({ what: 'run', view: 'simulate' })
    expect(takePlayed(other.id)).toBeNull()
  })

  it('is forgotten once its diagram has come back to the stage by another road', async () => {
    await playing()
    onStage(other)
    onStage(first)
    expect(takePlayed(first.id)).toBeNull()
  })

  it('keeps nothing of a run that was paused, nor of one that plays while the app presents or makes a picture', async () => {
    await playing()
    useRun.getState().pause()
    expect(takePlayed(first.id)).toBeNull()
    for (const held of [{ presenting: true }, { exporting: true }]) {
      useUI.setState(held)
      useRun.getState().play()
      watch(0.2, advancePlayback)
      expect(useRun.getState().playing).toBe(true)
      expect(takePlayed(first.id)).toBeNull()
      useRun.getState().pause()
      useUI.setState({ presenting: false, exporting: false })
    }
  })
})

describe("Basic's data flow of a tab that goes behind while it plays", () => {
  const first = example('dev-workflow')
  const other = example('tiny')

  beforeEach(() => {
    useUI.setState({ appMode: 'basic' })
    onStage(first)
    useSim.getState().play()
    watch(1, advanceFlow)
  })

  it('plays on when the tab comes back, with its clock further by the two seconds behind', () => {
    expect(useSim.getState().playing).toBe(true)
    const left = takePlayed(first.id)
    const stood = flowEngine.stats.time
    onStage(other)
    expect(useSim.getState().playing).toBe(false)
    vi.advanceTimersByTime(2000)

    onStage(first)
    givePlayed(left)

    expect(useSim.getState().playing).toBe(true)
    // The flow speaks four times a second: what the tab took is that much behind the stage at the most.
    expect(flowEngine.stats.time).toBeGreaterThan(stood + 1.7)
    expect(flowEngine.stats.time).toBeLessThanOrEqual(stood + 2.001)
  })

  it('comes back with the work that was on its lines', () => {
    watch(4, advanceFlow)
    const left = takePlayed(first.id)
    expect(flowEngine.stats.inFlight).toBeGreaterThan(0)
    onStage(other)
    onStage(first)
    expect(flowEngine.stats.inFlight).toBe(0)
    givePlayed(left)

    expect(flowEngine.stats.inFlight).toBeGreaterThan(0)
    expect(flowEngine.stats.emitted).toBeGreaterThan(0)
  })

  it('keeps nothing of a flow that is paused', () => {
    useSim.getState().pause()
    expect(takePlayed(first.id)).toBeNull()
  })
})

describe('a page that the browser hid while something played on its stage', () => {
  /** The browser hides the page, or shows it again, and tells it so. */
  const pageIs = (visibility: 'hidden' | 'visible'): void => {
    Object.defineProperty(document, 'visibilityState', { value: visibility, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }

  afterEach(() => pageIs('visible'))

  it('has its run, seen again, where watching it for the time hidden would have brought it', async () => {
    const first = example('review-bottleneck')
    onStage(first)
    useRun.getState().seek(0)
    await runStands()
    useRun.getState().play()
    watch(1, advancePlayback)
    const hidden = runKeptOf(first)

    pageIs('hidden')
    vi.advanceTimersByTime(5000)
    pageIs('visible')
    const seenAgain = playhead().time

    expect(useRun.getState().playing).toBe(true)
    useRun.getState().seek(hidden.time)
    watch(5, advancePlayback)
    expect(seenAgain).toBeCloseTo(playhead().time, 3)
  })

  it('leaves a run that is told in steps at its step, playing', async () => {
    const first = example('review-bottleneck')
    useRun.getState().setMotion('beats')
    onStage(first)
    useRun.getState().seekBeat(0)
    await runStands()
    useRun.getState().play()
    watch(0.3, advancePlayback)
    const { beat } = useRun.getState()

    pageIs('hidden')
    vi.advanceTimersByTime(60_000)
    pageIs('visible')

    expect(useRun.getState()).toMatchObject({ playing: true, beat })
  })

  it('leaves a run that was paused where it is', async () => {
    const first = example('review-bottleneck')
    onStage(first)
    useRun.getState().seek(0)
    await runStands()
    useRun.getState().play()
    watch(1, advancePlayback)
    useRun.getState().pause()
    const stood = playhead().time

    pageIs('hidden')
    vi.advanceTimersByTime(5000)
    pageIs('visible')

    expect(playhead().time).toBe(stood)
  })

  it("has Basic's data flow, seen again, further by the time hidden", () => {
    useUI.setState({ appMode: 'basic' })
    onStage(example('dev-workflow'))
    useSim.getState().play()
    watch(1, advanceFlow)
    const stood = flowEngine.stats.time

    pageIs('hidden')
    vi.advanceTimersByTime(5000)
    pageIs('visible')

    expect(useSim.getState().playing).toBe(true)
    // The flow speaks four times a second: it was last seen to move that long before it was hidden, at the most.
    expect(flowEngine.stats.time).toBeGreaterThan(stood + 4.99)
    expect(flowEngine.stats.time).toBeLessThanOrEqual(stood + 5.3)
  })
})

describe('a switch between two tabs', () => {
  const first = example('review-bottleneck')
  const other = example('agent-platform-2027')

  beforeEach(() => {
    freshPage()
    useUI.setState({ appMode: 'factory', factoryView: 'simulate' })
  })

  afterEach(() => shutdownPersistence())

  /** The first diagram in its tab with its run playing, and where the run stood. */
  async function playingInItsTab(): Promise<number> {
    open(first)
    useRun.getState().seek(0)
    await runStands()
    useRun.getState().play()
    watch(1, advancePlayback)
    return playhead().time
  }

  it('leaves the run of a tab playing while another diagram is opened in a new tab: back in front it plays, further than it stood', async () => {
    const stood = await playingInItsTab()
    landNext('tab')
    open(other)
    expect(useRun.getState().playing).toBe(false)
    vi.advanceTimersByTime(2000)

    await bringToFront(keyOf(first.name))
    await runStands()

    expect(useRun.getState().playing).toBe(true)
    expect(playhead().time).toBeGreaterThan(stood)
  })

  it('leaves the run of each of two tabs playing through a switch to the other and back', async () => {
    await playingInItsTab()
    landNext('tab')
    open(other)
    useRun.getState().seek(0)
    await runStands()
    useRun.getState().play()
    watch(1, advancePlayback)
    const otherStood = playhead().time

    await bringToFront(keyOf(first.name))
    await runStands()
    expect(useRun.getState().playing).toBe(true)
    vi.advanceTimersByTime(1000)
    await bringToFront(keyOf(other.name))
    await runStands()

    expect(useRun.getState().playing).toBe(true)
    expect(playhead().time).toBeGreaterThan(otherStood)
  })
})

describe('a page whose strip of tabs does not stand', () => {
  it('notes nothing of what plays: a diagram that leaves its stage keeps no run', async () => {
    stopNoting()
    const first = example('review-bottleneck')
    onStage(first)
    useRun.getState().seek(0)
    await runStands()
    useRun.getState().play()
    watch(1, advancePlayback)

    expect(takePlayed(first.id)).toBeNull()
  })
})
