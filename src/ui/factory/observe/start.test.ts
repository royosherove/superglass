import { afterEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../../store/testkit'
import type { ObserveState } from './store'

/*
 * How the Observe view starts and what of it this browser remembers (start.ts), held on the store that reads it:
 * the list of remembered fields is what the store writes, and the start is the store of a browser that keeps nothing.
 */

// Each test loads the store afresh, and the first load reads the files it stands on: on a busy machine that takes a while.
vi.setConfig({ testTimeout: 60_000 })

/** A fresh copy of the store and of its start, as a page load would make them, over the given storage. */
async function load(storage: ReturnType<typeof memoryStorage>) {
  vi.resetModules()
  vi.stubGlobal('localStorage', storage)
  return { ...(await import('./start')), ...(await import('./store')) }
}

/** For each remembered field, a value that is not the one the view starts with. */
const OTHER = { bars: 'cost', look: 'memory', order: 'slowest', fold: false, captions: true } satisfies Partial<ObserveState>

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('what the Observe view remembers', () => {
  it('lists the five fields the view starts with', async () => {
    const { REMEMBERED_FIELDS, REMEMBERED_STARTS } = await load(memoryStorage())
    expect([...REMEMBERED_FIELDS]).toEqual(Object.keys(OTHER))
    expect(Object.keys(REMEMBERED_STARTS)).toEqual(Object.keys(OTHER))
  })

  it.each(Object.keys(OTHER) as Array<keyof typeof OTHER>)('is written, all five fields, when %s alone changes', async (field) => {
    const storage = memoryStorage()
    const { OBSERVE_KEY, REMEMBERED_STARTS, useObserve } = await load(storage)
    useObserve.setState({ [field]: OTHER[field] })
    expect(JSON.parse(storage.items.get(OBSERVE_KEY) ?? 'null')).toEqual({ ...REMEMBERED_STARTS, [field]: OTHER[field] })
  })

  it('is not written when something that is not remembered changes', async () => {
    const storage = memoryStorage()
    const { OBSERVE_KEY, useObserve } = await load(storage)
    useObserve.setState({ scope: 'one', zoom: 2, revision: 1 })
    expect(storage.items.has(OBSERVE_KEY)).toBe(false)
  })
})

describe('the start of the Observe view with nothing remembered', () => {
  it('is the store of a browser that keeps nothing', async () => {
    const { observeStart, useObserve } = await load(memoryStorage())
    expect(useObserve.getState()).toEqual(observeStart())
  })

  it('stays the start in a browser that remembers: what was kept is laid over it in the store alone', async () => {
    const { OBSERVE_KEY, REMEMBERED_STARTS } = await load(memoryStorage())
    const { observeStart, useObserve } = await load(memoryStorage({ [OBSERVE_KEY]: JSON.stringify(OTHER) }))
    expect(useObserve.getState()).toMatchObject(OTHER)
    expect(observeStart()).toMatchObject(REMEMBERED_STARTS)
  })

  it('is a new object each time, so that one test cannot hand another what it opened', async () => {
    const { observeStart } = await load(memoryStorage())
    expect(observeStart().open).not.toBe(observeStart().open)
  })
})
