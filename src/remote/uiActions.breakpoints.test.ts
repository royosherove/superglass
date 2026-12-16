// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { doc, resetApp, ui } from '../commands/defs/testkit'
import { useRun } from '../factory'
import { breakNumber, goToNextBreak } from '../factory/breakStop'
import { stopCount } from '../runDebug/words'
import { bridge } from '../scene/bridge'
import { flowEngine } from '../sim/simStore'
import { clearAllBreakpoints, MOST_BREAKPOINTS, putBackBreakpoints, setBreakpoints, useRunDebug } from '../store/runDebug'
import { quoted } from '../api/labelSaid'
import { describeView, MOST_BREAKPOINTS_SAID, readViewState } from '../api/view'
import { installBreakStops } from '../ui/breakpoints/onStop'
import { currentViewState } from './uiActions'

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('../commands/defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

/*
 * What a tab reports of its breakpoints, on the commands' small document (a, b and c in a row; work starts at
 * a): which shapes have one and, at a stop that the clock wrote, the shape of the stop and its count as numbers.
 */

const run = () => useRun.getState()
/** The shapes that the report names, in the order of the alphabet. */
const reported = (): string[] | undefined => currentViewState().breakpoints?.shapes.toSorted()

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
})

afterEach(() => {
  bridge.store = null
  vi.useRealTimers()
})

describe('the report of a tab says which shapes have a breakpoint', () => {
  it('with no field where none has one', () => {
    expect(Object.hasOwn(currentViewState(), 'breakpoints')).toBe(false)
  })

  it('by their ids, with how many they are, as breakpoints are set and cleared', () => {
    setBreakpoints(doc(), ['b'], true)
    expect(currentViewState().breakpoints).toEqual({ count: 1, shapes: ['b'] })
    setBreakpoints(doc(), ['c'], true)
    expect([currentViewState().breakpoints?.count, reported()]).toEqual([2, ['b', 'c']])
    setBreakpoints(doc(), ['b'], false)
    expect(currentViewState().breakpoints).toEqual({ count: 1, shapes: ['c'] })
  })

  it('none once all are cleared, and the same again once they are put back', () => {
    setBreakpoints(doc(), ['b', 'c'], true)
    const before = currentViewState().breakpoints
    clearAllBreakpoints(doc())
    expect(Object.hasOwn(currentViewState(), 'breakpoints')).toBe(false)
    putBackBreakpoints(doc())
    expect(currentViewState().breakpoints).toEqual(before)
  })

  it('in Basic too', () => {
    setBreakpoints(doc(), ['b'], true)
    ui().setAppMode('basic')
    bridge.store = null
    expect(currentViewState().breakpoints).toEqual({ count: 1, shapes: ['b'] })
  })

  it('and the server reads as many as a drawing takes', () => {
    expect(MOST_BREAKPOINTS_SAID).toBeGreaterThanOrEqual(MOST_BREAKPOINTS)
  })

  it('of a drawing whose run is a recorded one: the breakpoints are of the drawing, and nothing of the run leaves the tab', () => {
    setBreakpoints(doc(), ['b'], true)
    goToNextBreak()
    const record = run().run!
    const source = record.source
    record.source = 'recorded'
    try {
      const report = currentViewState()
      expect(report.breakpoints).toEqual({ count: 1, shapes: ['b'] })
      expect(Object.hasOwn(report, 'stop')).toBe(false)
      expect(JSON.stringify(report)).not.toContain(doc().nodes.b.label)
    } finally {
      record.source = source
    }
  })
})

describe('at a breakpoint the report of a tab', () => {
  beforeEach(() => setBreakpoints(doc(), ['b'], true))

  it('holds the id of the shape of the stop, and which stop it is of how many as the clock counts them', () => {
    expect(goToNextBreak()).toBe(true)
    const number = breakNumber()
    expect(number?.which).toBe(1)
    expect(currentViewState().stop).toMatchObject({ shape: 'b', which: number?.which, of: number?.of })
  })

  it('says one count in its numbers and in its words, stop after stop', () => {
    for (const which of [1, 2]) {
      expect(goToNextBreak()).toBe(true)
      const stop = currentViewState().stop
      expect(stop?.which).toBe(which)
      expect(stop?.words.endsWith(` ${stopCount(stop.which ?? 0, stop.of ?? null)}`)).toBe(true)
    }
  })

  it('holds the shape and no number in Basic, whose data flow keeps no record', () => {
    goToNextBreak()
    ui().setAppMode('basic')
    bridge.store = null
    useRunDebug.setState({ flowStopped: { shape: 'b', time: flowEngine.stats.time } })
    const stop = currentViewState().stop
    expect(stop?.shape).toBe('b')
    expect([Object.hasOwn(stop ?? {}, 'which'), Object.hasOwn(stop ?? {}, 'of')]).toEqual([false, false])
  })

  it('is read by the server as it was sent, and the text names the shapes with a breakpoint and the shape of the stop', () => {
    goToNextBreak()
    const report = currentViewState()
    const view = readViewState(JSON.parse(JSON.stringify(report)))
    expect([view.breakpoints, view.stop]).toEqual([report.breakpoints, report.stop])
    const lines = describeView(view, doc()).split('\n')
    expect(lines).toContain(`Breakpoints: on 1 shape: b ${quoted(doc().nodes.b.label)}`)
    expect(lines.find((line) => line.startsWith('At a breakpoint: '))?.endsWith(`${stopCount(report.stop?.which ?? 0, report.stop?.of ?? null)} (shape b)`)).toBe(true)
  })
})
