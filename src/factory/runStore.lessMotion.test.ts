import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isFunctionKey, keysOn, liveChord, registerCommands, shortcutLabel, unregisterCommands } from '../commands/registry'
import { useDoc } from '../store/docStore'
import { clearAllBreakpoints, setBreakpoints } from '../store/runDebug'
import { useUI } from '../store/uiStore'
import { breakpointCommands } from '../ui/breakpoints/commands'
import { TO_BREAKPOINT } from '../ui/breakpoints/ids'
import { waitInLine } from './engine/testcases'
import { factoryDoc } from './engine/testkit'
import { useRun } from './runStore'
import { lessMotionHoldsPlay } from './words/nothingPlays'

/**
 * What Play answers in a run that goes by the clock where the system asks for less motion (`play`): nothing
 * plays, and one message says the ways on. While a breakpoint is set in AI factory the jump to the next
 * breakpoint is one of them, with the key that the list of commands shows for it.
 *
 * On the engine itself: three tickets at once for a desk that takes one at a time (`waitInLine`).
 */

const run = () => useRun.getState()
const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const drawing = () => useDoc.getState().doc
const ids = () => breakpointCommands().map((command) => command.id)

/** A breakpoint on the desk, set or cleared. */
function breakpointAtDesk(on: boolean): void {
  setBreakpoints(drawing(), ['desk'], on)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  // Through Basic and back: the store forgets under which view a run was last asked for.
  useUI.setState({ appMode: 'basic' })
  useUI.setState({ appMode: 'factory', factoryView: 'observe', scenarioId: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, exporting: false })
  const spec = waitInLine()
  useDoc.getState().setDocument(factoryDoc(spec.shapes, spec.connectors))
  useRun.setState({ speed: 1, motion: 'time', lightBeats: true, cameraHeld: false })
  registerCommands(breakpointCommands())
})

afterEach(() => {
  clearAllBreakpoints(drawing())
  unregisterCommands(ids())
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Play in a run by the clock, with less motion asked for', () => {
  it('with no breakpoint set, says the two ways on and plays nothing', () => {
    run().play()
    expect(said()).toEqual([lessMotionHoldsPlay(null)])
    expect(run().playing).toBe(false)
  })

  it('with a breakpoint set, names the jump to the next breakpoint with the key that the list of commands shows, once for two presses', () => {
    breakpointAtDesk(true)
    run().play()
    run().play()
    const key = shortcutLabel(TO_BREAKPOINT)
    expect(key).toBeDefined()
    expect(said()).toEqual([lessMotionHoldsPlay({ key })])
    expect(run().playing).toBe(false)
  })

  it('names for the jump a key that is no function key, though the first key of the jump is one', () => {
    breakpointAtDesk(true)
    run().play()
    expect(said()[0]).toContain(`(${shortcutLabel(TO_BREAKPOINT)})`)
    expect(isFunctionKey(liveChord(TO_BREAKPOINT) ?? '')).toBe(false)
    expect(isFunctionKey(keysOn(TO_BREAKPOINT, 'other')[0])).toBe(true)
  })

  it('with the breakpoints cleared again, says the two ways on', () => {
    breakpointAtDesk(true)
    breakpointAtDesk(false)
    run().play()
    expect(said()).toEqual([lessMotionHoldsPlay(null)])
  })

  it('where the jump has no key to show, names it with no brackets', () => {
    unregisterCommands(ids())
    breakpointAtDesk(true)
    run().play()
    expect(said()).toEqual([lessMotionHoldsPlay({ key: undefined })])
    expect(run().playing).toBe(false)
  })
})
