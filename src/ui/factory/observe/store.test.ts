import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * The Observe view's own store (docs/design/ai-factory-observe.md, 6.1, 4.9 and 7.7): how it starts, and what
 * this browser remembers of it.
 */

const KEY = 'superglass.observe'

// Each test loads the store afresh, and the first load reads the files it stands on: on a busy machine that takes a while.
vi.setConfig({ testTimeout: 60_000 })

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  }
}

/** A fresh copy of the store, as a page load would make it, over the given storage. */
async function load(storage: unknown) {
  vi.resetModules()
  vi.stubGlobal('localStorage', storage)
  return await import('./store')
}

function kept(storage: ReturnType<typeof memoryStorage>): unknown {
  const text = storage.items.get(KEY)
  return text === undefined ? undefined : JSON.parse(text)
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the Observe store', () => {
  it('starts as 7.7 says, with nothing in hand', async () => {
    const { useObserve } = await load(memoryStorage())
    expect(useObserve.getState()).toEqual({
      scope: 'all',
      bars: 'time',
      look: 'all',
      order: 'failures',
      fold: true,
      captions: false,
      picked: null,
      detail: 'row',
      open: {},
      narrowed: null,
      zoom: 1,
      offset: 0,
      revision: 0,
    })
  })

  it('has no field this version does not have', async () => {
    const { useObserve } = await load(memoryStorage())
    const state = useObserve.getState() as unknown as Record<string, unknown>
    for (const later of ['rows', 'opened', 'inHand', 'before', 'besideCase']) expect(later in state).toBe(false)
  })

  it('remembers bars, look, order, fold and captions in this browser, whoever sets them', async () => {
    const storage = memoryStorage()
    const { useObserve } = await load(storage)
    expect(kept(storage)).toBeUndefined()
    useObserve.setState({ bars: 'cost' })
    expect(kept(storage)).toEqual({ bars: 'cost', look: 'all', order: 'failures', fold: true, captions: false })
    useObserve.setState({ look: 'memory', order: 'slowest', fold: false, captions: true })
    expect(kept(storage)).toEqual({ bars: 'cost', look: 'memory', order: 'slowest', fold: false, captions: true })
  })

  it('comes back after a reload as it was left, and what is the session’s starts anew', async () => {
    const storage = memoryStorage()
    const first = await load(storage)
    first.useObserve.setState({
      bars: 'cost',
      look: 'memory',
      order: 'slowest',
      fold: false,
      captions: true,
      scope: 'one',
      picked: { case: 3, row: 'c3' },
      detail: 'selection',
      open: { '4/a': true },
      narrowed: { cases: [3], say: '1 that failed', callout: null },
      zoom: 4,
      offset: 120,
      revision: 9,
    })
    const second = await load(storage)
    expect(second.useObserve.getState()).toEqual({
      scope: 'all',
      bars: 'cost',
      look: 'memory',
      order: 'slowest',
      fold: false,
      captions: true,
      picked: null,
      detail: 'row',
      open: {},
      narrowed: null,
      zoom: 1,
      offset: 0,
      revision: 0,
    })
  })

  it('writes nothing when only what is the session’s changes', async () => {
    const storage = memoryStorage()
    const { useObserve } = await load(storage)
    const setItem = vi.spyOn(storage, 'setItem')
    useObserve.setState({ scope: 'one', picked: { case: 1, row: 'c1' }, zoom: 2, offset: 30, revision: 1, open: { '1/x': false }, detail: 'selection' })
    expect(setItem).not.toHaveBeenCalled()
  })

  it('takes each remembered field by itself: what this build does not know starts as new', async () => {
    const storage = memoryStorage({ [KEY]: JSON.stringify({ bars: 'money', look: 'calls', order: 'difference', fold: 'yes', captions: true }) })
    const { useObserve } = await load(storage)
    expect(useObserve.getState()).toMatchObject({ bars: 'time', look: 'all', order: 'failures', fold: true, captions: true })
  })

  it('does not come back to what this version left out: bars by tokens, the three other orders', async () => {
    for (const order of ['arrival', 'laps', 'difference']) {
      const { useObserve } = await load(memoryStorage({ [KEY]: JSON.stringify({ bars: 'tokens', order }) }))
      expect(useObserve.getState()).toMatchObject({ bars: 'time', order: 'failures' })
    }
  })

  it('remembers each of the three orders of the list (11.3), and writes the one that is chosen', async () => {
    for (const order of ['failures', 'slowest', 'costliest'] as const) {
      const { useObserve } = await load(memoryStorage({ [KEY]: JSON.stringify({ order }) }))
      expect(useObserve.getState().order).toBe(order)
    }
    const storage = memoryStorage()
    const { useObserve } = await load(storage)
    useObserve.setState({ order: 'costliest' })
    expect(kept(storage)).toMatchObject({ order: 'costliest' })
  })

  it('remembers every look that is offered, and both bars', async () => {
    const { LOOK_ORDER } = await import('../../../factory/observe')
    for (const look of LOOK_ORDER) {
      const { useObserve } = await load(memoryStorage({ [KEY]: JSON.stringify({ look, bars: 'cost', order: 'slowest' }) }))
      expect(useObserve.getState()).toMatchObject({ look, bars: 'cost', order: 'slowest' })
    }
    const { BARS } = await load(memoryStorage())
    expect(BARS).toEqual(['time', 'cost'])
  })

  it('starts as new over storage that holds something else, or that cannot be read', async () => {
    for (const text of ['not json', 'null', '[1,2]', '"cost"']) {
      const { useObserve } = await load(memoryStorage({ [KEY]: text }))
      expect(useObserve.getState()).toMatchObject({ bars: 'time', look: 'all', order: 'failures', fold: true, captions: false })
    }
    const broken = {
      getItem: () => {
        throw new Error('no storage')
      },
      setItem: () => {
        throw new Error('no storage')
      },
    }
    const { useObserve } = await load(broken)
    expect(useObserve.getState().bars).toBe('time')
    expect(() => useObserve.setState({ bars: 'cost' })).not.toThrow()
    expect(useObserve.getState().bars).toBe('cost')
  })

  it('works where there is no storage at all', async () => {
    const { useObserve } = await load(undefined)
    expect(useObserve.getState().look).toBe('all')
    useObserve.setState({ look: 'memory' })
    expect(useObserve.getState().look).toBe('memory')
  })

  it('keeps nothing of how the dock is opened: the shell opens it from what the view registers (5.7), and what an earlier build kept of it is let go', async () => {
    // An earlier build noted here that the dock had opened by itself once.
    const storage = memoryStorage({ [KEY]: JSON.stringify({ bars: 'cost', look: 'people', order: 'slowest', fold: false, captions: true, dockShown: true }) })
    const { useObserve, ...rest } = await load(storage)
    expect(useObserve.getState()).toMatchObject({ bars: 'cost', look: 'people', order: 'slowest', fold: false, captions: true })
    expect(Object.keys(rest).sort()).toEqual(['BARS', 'initialObserve'])
    useObserve.setState({ order: 'costliest' })
    expect(kept(storage)).toEqual({ bars: 'cost', look: 'people', order: 'costliest', fold: false, captions: true })
  })
})
