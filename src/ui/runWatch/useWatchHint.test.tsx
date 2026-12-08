// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WATCH_HINT, WATCH_HINT_AT_STOP } from '../../factory/words/watch'
import { setBreakMarks } from '../../scene/breakpoints/markAt'
import { useRunDebug } from '../../store/runDebug'
import type { RunStop } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { HOVER_DELAY } from '../kit/Tooltip'
import { followPointer, seenOnCard } from './follow'
import { onValuesSeen, useWatchHint, withWatchHint } from './useWatchHint'

const page = vi.hoisted(() => ({ stands: false }))
vi.mock('../../factory/breakStop', () => ({ runStandsAtStop: () => page.stands }))
vi.mock('../../scene/interaction/stage', () => ({ isOnStage: () => true, stageOrigin: () => ({ left: 0, top: 0 }) }))

/*
 * The watch's voice of the status line: only while a run stands at a stop, and only until the values were seen
 * once in this visit of the page.
 */

/** A bar that says the voice, as the status line does. */
function Bar() {
  return createElement('output', null, useWatchHint())
}

/** The run comes to stand at a stop, or goes on: the breakpoints' store says a new stop, as src/factory/breakStop.ts writes it. */
const runStands = (stands: boolean) =>
  act(() => {
    page.stands = stands
    useRunDebug.setState({ stopped: stands ? ({ shape: 'review' } as RunStop) : null })
  })

let host: HTMLElement
let root: Root
/** What the bar says at this moment; null where it says nothing. */
const said = (): string | null => host.textContent || null
let unfollow: () => void
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  useUI.setState({ appMode: 'factory', tool: 'select', gesture: null, panHeld: false, exporting: false, waitCard: null })
  unfollow = followPointer()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(createElement(Bar)))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  unfollow()
  runStands(false)
  setBreakMarks([], null)
  vi.useRealTimers()
})

describe('the hint that says how the values of a stop are found', () => {
  it('says nothing while no run stands at a stop, the sentence while one does, and nothing again when the run goes on', () => {
    expect(said()).toBeNull()
    runStands(true)
    expect(said()).toBe(WATCH_HINT)
    expect(said()).toBe('Rest the pointer on the red stop sign or on the shape to see what the run has here.')
    runStands(false)
    expect(said()).toBeNull()
  })

  it('is not said again once the hover has come: not at this stop, and not at the next', () => {
    runStands(true)
    const mark = new Mesh()
    mark.userData.standing = { shape: 'review' }
    mark.userData.box = { x: 300, y: 200, width: 34, height: 33 }
    act(() => setBreakMarks([], mark))
    act(() => void window.dispatchEvent(new MouseEvent('pointermove', { clientX: 317, clientY: 216 })))
    expect(said()).toBe(WATCH_HINT)
    act(() => void vi.advanceTimersByTime(HOVER_DELAY))
    expect(said()).toBeNull()
    runStands(false)
    runStands(true)
    expect(said()).toBeNull()
  })

  it('the stop’s own message ends with the short form at a first stop, and is the breakpoints’ sentence to the letter once the values were seen', () => {
    const PAUSED = 'Paused at Review agent: pull request 10.'
    expect(WATCH_HINT_AT_STOP).toBe('Rest the pointer on the red stop sign to see what the run has here.')
    expect(withWatchHint(PAUSED)).toBe(`${PAUSED} Rest the pointer on the red stop sign to see what the run has here.`)
    act(seenOnCard)
    expect(withWatchHint(PAUSED)).toBe(PAUSED)
  })

  it('tells once when the values are first seen, so that a message standing with the hint is said anew without it; never again after', () => {
    const told = vi.fn<() => void>()
    const untold = onValuesSeen(told)
    expect(told).not.toHaveBeenCalled()
    seenOnCard()
    expect(told).toHaveBeenCalledTimes(1)
    expect(withWatchHint('Paused at Review agent: pull request 10.')).toBe('Paused at Review agent: pull request 10.')
    seenOnCard()
    expect(told).toHaveBeenCalledTimes(1)
    untold()
  })

  it('nor once the values were seen at the head of the stopped shape’s card', () => {
    runStands(true)
    expect(said()).toBe(WATCH_HINT)
    act(seenOnCard)
    expect(said()).toBeNull()
  })
})
