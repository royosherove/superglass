import { describe, expect, it } from 'vitest'
import { atRest, AT_THE_LATEST_MS } from './atRest'

/** A window that says when it is at rest, as a test moves it: what was asked for, and what was called off. */
function pageThatRests() {
  const waits = new Map<number, { run: () => void; timeout: number | undefined }>()
  let next = 0
  const page = {
    setTimeout: (() => {
      throw new Error('a browser that says when it is at rest is asked for no timer')
    }) as unknown as Window['setTimeout'],
    clearTimeout: () => undefined,
    requestIdleCallback: ((run: () => void, options?: { timeout?: number }) => {
      waits.set(++next, { run, timeout: options?.timeout })
      return next
    }) as Window['requestIdleCallback'],
    cancelIdleCallback: (asked: number) => void waits.delete(asked),
  }
  return { page, waits, rest: () => [...waits.values()].forEach((wait) => wait.run()) }
}

/** A window that cannot say when it is at rest: it has timers alone. */
function pageWithTimers() {
  const timers = new Map<number, () => void>()
  let next = 0
  const page = {
    setTimeout: ((run: () => void) => {
      timers.set(++next, run)
      return next
    }) as unknown as Window['setTimeout'],
    clearTimeout: ((timer: number) => void timers.delete(timer)) as Window['clearTimeout'],
  }
  return { page, timers, pass: () => [...timers.values()].forEach((run) => run()) }
}

describe('what begins when the page is at rest', () => {
  it('begins nothing until the browser is at rest, then once, and waits five seconds at the most', () => {
    const { page, waits, rest } = pageThatRests()
    let begun = 0
    atRest(() => {
      begun++
      return () => undefined
    }, page)
    expect(begun).toBe(0)
    expect([...waits.values()].map((wait) => wait.timeout)).toEqual([AT_THE_LATEST_MS])
    rest()
    expect(begun).toBe(1)
  })

  it('called off before the page was at rest, nothing ever begins', () => {
    const { page, waits } = pageThatRests()
    let begun = 0
    const off = atRest(() => {
      begun++
      return () => undefined
    }, page)
    off()
    expect(waits.size).toBe(0)
    expect(begun).toBe(0)
  })

  it('called off after it began, what was begun is ended', () => {
    const { page, rest } = pageThatRests()
    let ended = 0
    const off = atRest(() => () => void ended++, page)
    rest()
    off()
    expect(ended).toBe(1)
  })

  it('a browser that cannot say when it is at rest begins after what is under way, and can be called off before', () => {
    const first = pageWithTimers()
    let begun = 0
    const begin = (): (() => void) => {
      begun++
      return () => undefined
    }
    atRest(begin, first.page)
    expect(begun).toBe(0)
    first.pass()
    expect(begun).toBe(1)

    const second = pageWithTimers()
    atRest(begin, second.page)()
    expect(second.timers.size).toBe(0)
    expect(begun).toBe(1)
  })
})
