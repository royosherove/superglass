// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { doc, resetApp, ui } from '../commands/defs/testkit'
import { useRun } from '../factory'
import { goToNextBreak } from '../factory/breakStop'
import { advancePlayback } from '../factory/playback'
import { bridge } from '../scene/bridge'
import { flowEngine } from '../sim/simStore'
import { clearAllBreakpoints, putBackBreakpoints, setBreakpoints, useRunDebug } from '../store/runDebug'
import type { RunStop } from '../store/runDebug'
import { describeView, readViewState } from '../api/view'
import { installBreakStops, stopSaidNow, stopWordsNow } from '../ui/breakpoints/onStop'
import { stopFacts } from '../ui/runWatch/facts'
import { watchRows } from '../ui/runWatch/rows'
import { currentViewState } from './uiActions'

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('../commands/defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())
vi.mock('../ui/runWatch/rows', async (original) => {
  const real = await original<typeof import('../ui/runWatch/rows')>()
  return { ...real, watchRows: vi.fn(real.watchRows) }
})

/*
 * What a tab reports of the stop at a breakpoint, on the commands' small document (a, b and c in a row; work
 * starts at a): the stop is written as the clock writes it, by the jump to the next breakpoint.
 */

const run = () => useRun.getState()
/** The rows of the watch window at this moment, as the window reads them. */
const rowsOfWindow = (): string[] => watchRows(stopFacts()!).rows.map((row) => row.words)

beforeAll(() => installBreakStops())

beforeEach(() => {
  vi.useFakeTimers()
  resetApp()
  bridge.store = { getState: () => ({ invalidate: () => {} }) } as unknown as typeof bridge.store
  useRunDebug.setState({ kept: [], stopped: null, flowStopped: null, byStop: null })
  run().follow(null)
  ui().setFactoryView('simulate')
  run().wantPart('load')
  run().ensure()
  setBreakpoints(doc(), ['b'], true)
})

afterEach(() => {
  bridge.store = null
  vi.useRealTimers()
})

describe('at a breakpoint the report of a tab', () => {
  it('holds the words of the stop with its count and the rows of the watch window in their order, to the letter', () => {
    expect(goToNextBreak()).toBe(true)
    const { stop } = currentViewState()
    expect(stop?.words).toBe(stopWordsNow())
    expect(stop?.words).toMatch(/^Paused at Route: task 1\. Breakpoint 1 of \d+\.$/)
    expect(stop?.rows).toEqual(rowsOfWindow())
    expect(stop?.rows.length).toBeGreaterThan(2)
  })

  it('follows the run to the next stop', () => {
    goToNextBreak()
    const first = currentViewState().stop
    expect(goToNextBreak()).toBe(true)
    const second = currentViewState().stop
    expect(second?.words).toBe(stopWordsNow())
    expect(second?.words).not.toBe(first?.words)
    expect(second?.rows).toEqual(rowsOfWindow())
  })

  it('holds the same in a telling in steps, whose list has no row of a run of many', () => {
    ui().setFactoryView('story')
    run().wantPart('lead')
    run().ensure()
    expect(goToNextBreak()).toBe(true)
    expect(useRunDebug.getState().stopped?.beat).not.toBeNull()
    const { stop } = currentViewState()
    expect(stop).toMatchObject({ words: stopWordsNow(), rows: rowsOfWindow() })
    expect(stop?.words).toMatch(/^Paused at Route: /)
    expect(stop?.rows.length).toBeGreaterThan(0)
    expect(watchRows(stopFacts()!).rows.map((row) => row.id)).not.toContain('run')
  })

  it('makes the list of the stop once for one report', () => {
    goToNextBreak()
    vi.mocked(watchRows).mockClear()
    currentViewState()
    expect(watchRows).toHaveBeenCalledTimes(1)
  })

  it('is read by the server as it was sent, and said in the text of the view after the line of the playback', () => {
    goToNextBreak()
    const report = currentViewState()
    const view = readViewState(JSON.parse(JSON.stringify(report)))
    expect(view.stop).toEqual(report.stop)
    const lines = describeView(view, doc()).split('\n')
    const playback = lines.findIndex((line) => line.startsWith('Playback: paused'))
    expect(lines[playback + 1]).toBe(`At a breakpoint: ${stopWordsNow()} (shape b)`)
    expect(lines.slice(playback + 3, playback + 3 + rowsOfWindow().length)).toEqual(rowsOfWindow().map((row) => `  ${row}`))
  })
})

describe('the report of a tab holds no stop', () => {
  it('before a run stops at a breakpoint, and once it goes on', () => {
    expect(Object.hasOwn(currentViewState(), 'stop')).toBe(false)
    goToNextBreak()
    expect(currentViewState().stop).toBeDefined()
    run().play()
    advancePlayback(1 / 60)
    expect(Object.hasOwn(currentViewState(), 'stop')).toBe(false)
  })

  it('once the run steps off the stop', () => {
    goToNextBreak()
    run().seek(run().time + 1)
    expect(Object.hasOwn(currentViewState(), 'stop')).toBe(false)
  })

  it('while the breakpoint of the stop is cleared, and holds it again once the breakpoint is put back', () => {
    goToNextBreak()
    const stop = currentViewState().stop
    clearAllBreakpoints(doc())
    expect(Object.hasOwn(currentViewState(), 'stop')).toBe(false)
    putBackBreakpoints(doc())
    expect(currentViewState().stop).toEqual(stop)
  })

  it('at a stop that a step made', () => {
    goToNextBreak()
    const stop = useRunDebug.getState().stopped!
    useRunDebug.setState({ stopped: { ...stop, why: 'step' as RunStop['why'] } })
    expect(stopWordsNow()).toBeNull()
    expect(Object.hasOwn(currentViewState(), 'stop')).toBe(false)
  })

  it('of a recorded run: nothing of it leaves the tab', () => {
    goToNextBreak()
    const record = run().run!
    const source = record.source
    record.source = 'recorded'
    try {
      expect(stopSaidNow()).not.toBeNull()
      const report = currentViewState()
      expect(Object.hasOwn(report, 'stop')).toBe(false)
      expect(JSON.stringify(report)).not.toContain('Route')
    } finally {
      record.source = source
    }
  })

  it('in Basic while the run of AI factory still stands at its stop, until the data flow pauses at a breakpoint: then the sentence of the flow and no rows', () => {
    goToNextBreak()
    ui().setAppMode('basic')
    bridge.store = null
    expect(Object.hasOwn(currentViewState(), 'stop')).toBe(false)
    useRunDebug.setState({ flowStopped: { shape: 'b', time: flowEngine.stats.time } })
    expect(currentViewState().stop).toMatchObject({ words: stopWordsNow(), rows: [] })
    expect(currentViewState().stop?.words).toMatch(/^Paused at Route: /)
  })
})
