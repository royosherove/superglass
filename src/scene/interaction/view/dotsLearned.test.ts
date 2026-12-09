// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Whether this person has learned the connection dots: two pulls, counted in this browser. Each case opens the
 * module anew, as a page that is loaded does: what it knows it has read from the browser's memory.
 */
const KEY = 'superglass.dotsPulled'

async function pageOpened(): Promise<typeof import('./dotsLearned')> {
  vi.resetModules()
  return import('./dotsLearned')
}

beforeEach(() => window.localStorage.clear())

describe('a person has learned the connection dots once they have pulled one twice', () => {
  it('has not in a new browser, nor after one pull', async () => {
    const dots = await pageOpened()
    expect(dots.dotsAreLearned()).toBe(false)
    dots.dotWasPulled()
    expect(dots.dotsAreLearned()).toBe(false)
  })

  it('has after the second pull, and whoever says the dots’ sentence is told at that pull and at no other', async () => {
    const dots = await pageOpened()
    const told = vi.fn()
    const stop = dots.onDotsLearned(told)
    dots.dotWasPulled()
    expect(told).not.toHaveBeenCalled()
    dots.dotWasPulled()
    expect(dots.dotsAreLearned()).toBe(true)
    expect(told).toHaveBeenCalledTimes(1)
    dots.dotWasPulled()
    expect(told).toHaveBeenCalledTimes(1)
    stop()
  })

  it('is kept in this browser: a page opened again counts on from the pulls made before it, and has learned for good', async () => {
    const first = await pageOpened()
    first.dotWasPulled()
    expect(window.localStorage.getItem(KEY)).toBe('1')
    const second = await pageOpened()
    expect(second.dotsAreLearned()).toBe(false)
    second.dotWasPulled()
    expect(window.localStorage.getItem(KEY)).toBe('2')
    expect((await pageOpened()).dotsAreLearned()).toBe(true)
  })

  it('counts no further once learned: what the browser keeps stays as it is', async () => {
    window.localStorage.setItem(KEY, '2')
    const dots = await pageOpened()
    dots.dotWasPulled()
    expect(window.localStorage.getItem(KEY)).toBe('2')
  })

  it('reads a kept value that is no number as no pull at all', async () => {
    window.localStorage.setItem(KEY, 'many')
    expect((await pageOpened()).dotsAreLearned()).toBe(false)
  })
})
