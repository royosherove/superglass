// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { sayOnArrival } from './arrival'

/* The line an added member says when it comes in (arrival.ts): after the app's start, never at it, and in AI factory alone. */

const start = vi.hoisted(() => ({ over: false }))
vi.mock('../../extend/start', () => ({ firstTaken: () => start.over }))

const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
/** What a taker took in, for a test: it counts how often it was given back. */
const member = () => ({ giveBack: vi.fn() })
const noLine = (): string => {
  throw new Error('The drawing could not be read.')
}

beforeEach(() => {
  useUI.setState({ toasts: [], appMode: 'factory' })
})

describe('the line an added member says when it comes in', () => {
  it('is said once the first taking is over: a person added it, or switched it on', () => {
    start.over = true
    sayOnArrival(member(), () => 'Gate before production flags 2 shapes here.')
    expect(toasts()).toEqual(['Gate before production flags 2 shapes here.'])
  })

  it('is not said at the app\'s start, where what was added before is simply there', () => {
    start.over = false
    sayOnArrival(member(), () => 'Gate before production flags 2 shapes here.')
    expect(toasts()).toEqual([])
  })

  it('is not said while the interface is Basic, which has no list "To fix" and stays as it is', () => {
    start.over = true
    useUI.setState({ appMode: 'basic' })
    sayOnArrival(member(), () => 'Gate before production flags 2 shapes here.')
    expect(toasts()).toEqual([])
  })

  it('is not worked out where it is not said', () => {
    start.over = false
    const line = vi.fn(() => 'Gate before production flags 2 shapes here.')
    sayOnArrival(member(), line)
    expect(line).not.toHaveBeenCalled()
  })

  it('answers what the taker took in, for the taker to answer', () => {
    start.over = true
    const taken = member()
    expect(sayOnArrival(taken, () => 'Gate before production flags 2 shapes here.')).toBe(taken)
  })

  it('gives the member back where its line cannot be said: a taker that throws has taken nothing in', () => {
    start.over = true
    const taken = member()
    try {
      sayOnArrival(taken, noLine)
    } catch {
      // The fault itself is the next test's.
    }
    expect(taken.giveBack).toHaveBeenCalledTimes(1)
  })

  it('throws the line\'s fault on, so that the shelf says why the member is not shown', () => {
    start.over = true
    expect(() => sayOnArrival(member(), noLine)).toThrow('The drawing could not be read.')
  })
})
