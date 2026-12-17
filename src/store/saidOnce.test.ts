import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from './testkit'
import { messageLife } from './uiStore'

/*
 * The rule of a sentence that is said once in a browser: when it may be raised, and that it is kept as said only
 * once it has lived its life on the screen.
 */

const SENTENCE = 'Scrolling zooms here. For the other way, choose it in the list of commands.'
const OTHER = 'Letters start a name.'

/** The interface's store of the page that is loaded now. */
let ui: typeof import('./uiStore').useUI

const messages = () => ui.getState().toasts.map((toast) => toast.message)
const takeDown = () => ui.getState().toasts.forEach((toast) => ui.getState().dismissToast(toast.id))

/** A page newly loaded, nothing raised yet: its rule, a hand that says a sentence where the rule owes it, and the keys that were kept as said. */
async function page() {
  vi.resetModules()
  ui = (await import('./uiStore')).useUI
  const rule = (await import('./saidOnce')).saidOnceRule<string>()
  const kept: string[] = []
  const say = (key: string, sentence = SENTENCE) => {
    if (rule.owed(key)) rule.raise(key, sentence, () => kept.push(key))
  }
  return { rule, say, kept }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a sentence that is said once in a browser', () => {
  it('is raised as a message where it is owed, is not owed while one of it is up, and is kept as said only when it is still up 100 ms before the end of its life', async () => {
    const { rule, say, kept } = await page()
    expect(rule.owed('scroll')).toBe(true)
    say('scroll')
    say('scroll')
    expect([messages(), rule.owed('scroll')]).toEqual([[SENTENCE], false])
    vi.advanceTimersByTime(messageLife(SENTENCE) - 101)
    expect(kept).toEqual([])
    vi.advanceTimersByTime(1)
    expect(kept).toEqual(['scroll'])
  })

  it('is owed again where it was taken down before its life ended, and is not kept: three times at the most in one loading of the page, and again in the next loading', async () => {
    const { rule, say, kept } = await page()
    for (let time = 1; time <= 4; time++) {
      say('scroll')
      expect(messages(), `time ${time}`).toEqual(time <= 3 ? [SENTENCE] : [])
      takeDown()
      vi.advanceTimersByTime(messageLife(SENTENCE))
      expect([kept, rule.owed('scroll')], `time ${time}`).toEqual([[], time < 3])
    }
    expect((await page()).rule.owed('scroll')).toBe(true)
  })

  it('is not owed while the stage is presented, and is owed after it', async () => {
    const { rule, say } = await page()
    ui.setState({ presenting: true })
    say('scroll')
    expect([messages(), rule.owed('scroll')]).toEqual([[], false])
    ui.setState({ presenting: false })
    say('scroll')
    expect(messages()).toEqual([SENTENCE])
  })

  it('counts each sentence by itself: a second one is raised beside the first, and each is kept by its own life', async () => {
    const { say, kept } = await page()
    say('scroll')
    say('letters', OTHER)
    expect(messages()).toEqual([SENTENCE, OTHER])
    vi.advanceTimersByTime(messageLife(OTHER) - 100)
    expect(kept).toEqual(['letters'])
    vi.advanceTimersByTime(messageLife(SENTENCE) - messageLife(OTHER))
    expect(kept).toEqual(['letters', 'scroll'])
  })
})
