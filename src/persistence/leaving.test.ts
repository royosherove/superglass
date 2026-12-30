// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { askForTabsBehind } from './leaving'
import { askedOnLeaving } from './testing/app'

describe('asking before the page is left, for the tabs behind the one in front', () => {
  beforeEach(() => askForTabsBehind(null))
  afterEach(() => {
    askForTabsBehind(null)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('asks where the tabs answer that their changes would go with the page, and not where they answer that none would', () => {
    askForTabsBehind(() => () => undefined)
    expect(askedOnLeaving()).toBe(true)
    askForTabsBehind(() => null)
    expect(askedOnLeaving()).toBe(false)
  })

  it('has the tabs answer once, as the page is left, and never before', () => {
    const answer = vi.fn(() => () => undefined)
    askForTabsBehind(answer)
    askForTabsBehind(answer)
    expect(answer).not.toHaveBeenCalled()
    askedOnLeaving()
    expect(answer).toHaveBeenCalledTimes(1)
  })

  it('calls what the tabs answered once the person has stayed, and not while the page is being left', () => {
    vi.useFakeTimers()
    const say = vi.fn()
    askForTabsBehind(() => say)
    askedOnLeaving()
    expect(say).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(say).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('listens to nothing once no tab has a change', () => {
    const listens = vi.spyOn(window, 'removeEventListener')
    askForTabsBehind(() => () => undefined)
    askForTabsBehind(null)
    expect(listens.mock.calls.map(([kind]) => kind)).toContain('beforeunload')
    expect(askedOnLeaving()).toBe(false)
  })

  it('asks nothing in a scripted browser, where nobody is there to answer', () => {
    vi.stubGlobal('navigator', { webdriver: true })
    askForTabsBehind(() => () => undefined)
    expect(askedOnLeaving()).toBe(false)
  })
})
