// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConnectFacts } from '../../api/connect'
import { connectFacts } from '../../api/testing/connectFacts'
import { useUI } from '../../store/uiStore'
import { createConnect } from './store'

/**
 * How the page asks for the server behind it: never where it may not, the quiet question first, and every four
 * seconds while the window is seen once a server has answered: also after that server stopped, so that one
 * that is started again is found with no press (the status "yes / no" is true in a tab that stays in view).
 */

const FACTS = connectFacts()

interface Page {
  may: boolean
  there: boolean
  facts: ConnectFacts | null
}

function connectOn(page: Page) {
  const mayAskServer = vi.fn(() => page.may)
  const serverIsThere = vi.fn(async () => page.there)
  const readFacts = vi.fn(async (_fresh: boolean) => (page.facts === null ? null : structuredClone(page.facts)))
  const listeners = new Set<() => void>()
  const onServerBack = (heard: () => void) => {
    listeners.add(heard)
    return () => listeners.delete(heard)
  }
  /** The page's own line to its server is back (the tab's stream said hello again). */
  const lineIsBack = (): void => listeners.forEach((heard) => heard())
  return { ...createConnect({ mayAskServer, serverIsThere, readFacts, onServerBack }), serverIsThere, readFacts, lineIsBack, listeners }
}

/** The server ends (its own timeout, a closed terminal): nothing answers. */
function stopServer(page: Page): void {
  page.there = false
  page.facts = null
}

function startServer(page: Page): void {
  page.there = true
  page.facts = FACTS
}

function show(visibility: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: visibility })
  document.dispatchEvent(new Event('visibilitychange'))
}

/** A server that answered is asked again every four seconds (the rule, not the code's own number). */
const tick = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(4000)
}

beforeEach(() => {
  vi.useFakeTimers()
  show('visible')
})

afterEach(() => {
  vi.useRealTimers()
  useUI.getState().openDialog(null)
})

describe('where the page may not ask for a server', () => {
  it('makes no request, at load or later, and says that no agent can connect', async () => {
    const connect = connectOn({ may: false, there: true, facts: FACTS })
    const stop = connect.watch()
    await tick()
    show('hidden')
    show('visible')
    connect.open()
    connect.lineIsBack()
    await tick()
    await tick()
    await tick()
    expect(connect.serverIsThere).not.toHaveBeenCalled()
    expect(connect.readFacts).not.toHaveBeenCalled()
    expect(connect.store.getState()).toMatchObject({ facts: null, known: true })
    stop()
  })

  it('"Check again" is the one press that asks, the quiet question first', async () => {
    const connect = connectOn({ may: false, there: true, facts: FACTS })
    await connect.look(true, true)
    expect(connect.serverIsThere).toHaveBeenCalledTimes(1)
    expect(connect.readFacts).toHaveBeenCalledWith(true)
    expect(connect.store.getState().facts).toEqual(FACTS)
  })
})

describe('where a server may be asked for', () => {
  it('asks the quiet question first and the route only after a yes', async () => {
    const connect = connectOn({ may: true, there: false, facts: FACTS })
    const stop = connect.watch()
    await tick()
    expect(connect.serverIsThere).toHaveBeenCalledTimes(1)
    expect(connect.readFacts).not.toHaveBeenCalled()
    expect(connect.store.getState()).toMatchObject({ facts: null, known: true })
    stop()
  })

  it('a page that never had a server asks at no beat: one look, and no more while it is left alone', async () => {
    const connect = connectOn({ may: true, there: false, facts: FACTS })
    const stop = connect.watch()
    await tick()
    await tick()
    await tick()
    expect(connect.serverIsThere).toHaveBeenCalledTimes(1)
    expect(connect.readFacts).not.toHaveBeenCalled()
    stop()
  })

  it('says nothing before the first answer is in', () => {
    const connect = connectOn({ may: true, there: true, facts: FACTS })
    const stop = connect.watch()
    expect(connect.store.getState().known).toBe(false)
    stop()
  })

  it('asks the route again every four seconds while the window is seen, never afresh, and not while it is hidden', async () => {
    const connect = connectOn({ may: true, there: true, facts: FACTS })
    const stop = connect.watch()
    await vi.advanceTimersByTimeAsync(0)
    expect(connect.readFacts).toHaveBeenCalledTimes(1)
    await tick()
    await tick()
    expect(connect.readFacts).toHaveBeenCalledTimes(3)
    expect(connect.readFacts).toHaveBeenLastCalledWith(false)
    expect(connect.serverIsThere).toHaveBeenCalledTimes(1)
    show('hidden')
    await tick()
    expect(connect.readFacts).toHaveBeenCalledTimes(3)
    stop()
  })

  it('keeps the answer it has while the server says the same, so nothing is drawn again', async () => {
    const connect = connectOn({ may: true, there: true, facts: FACTS })
    const stop = connect.watch()
    await vi.advanceTimersByTimeAsync(0)
    const first = connect.store.getState().facts
    await tick()
    expect(connect.store.getState().facts).toBe(first)
    stop()
  })

  it('a status that leaves is counted once, however often its ending is called: the other status keeps the beat', async () => {
    const connect = connectOn({ may: true, there: true, facts: FACTS })
    const first = connect.watch()
    const second = connect.watch()
    await vi.advanceTimersByTimeAsync(0)
    first()
    first()
    const asked = connect.readFacts.mock.calls.length
    await tick()
    await tick()
    expect(connect.readFacts).toHaveBeenCalledTimes(asked + 2)
    second()
    await tick()
    expect(connect.readFacts).toHaveBeenCalledTimes(asked + 2)
  })

  it('a server that stops answering turns the state to "cannot" within one beat', async () => {
    const page: Page = { may: true, there: true, facts: FACTS }
    const connect = connectOn(page)
    const stop = connect.watch()
    await vi.advanceTimersByTimeAsync(0)
    stopServer(page)
    await tick()
    expect(connect.store.getState().facts).toBeNull()
    stop()
  })

  it('a tab that had a server goes on asking after the failure, and says "can" again within one beat of the server being back, with no press: three rounds', async () => {
    const page: Page = { may: true, there: true, facts: FACTS }
    const connect = connectOn(page)
    const stop = connect.watch()
    await vi.advanceTimersByTimeAsync(0)
    for (const _round of [1, 2, 3]) {
      stopServer(page)
      await tick()
      expect(connect.store.getState().facts).toBeNull()
      // Left alone and in view for a while: it asks at every beat.
      const asked = connect.readFacts.mock.calls.length
      await tick()
      await tick()
      expect(connect.readFacts).toHaveBeenCalledTimes(asked + 2)
      startServer(page)
      await tick()
      expect(connect.store.getState().facts).toEqual(FACTS)
    }
    stop()
  })

  it('asks nothing after a failure while the window is hidden, and at once when it is seen again', async () => {
    const page: Page = { may: true, there: true, facts: FACTS }
    const connect = connectOn(page)
    const stop = connect.watch()
    await vi.advanceTimersByTimeAsync(0)
    stopServer(page)
    await tick()
    show('hidden')
    const asked = connect.readFacts.mock.calls.length + connect.serverIsThere.mock.calls.length
    await tick()
    await tick()
    expect(connect.readFacts.mock.calls.length + connect.serverIsThere.mock.calls.length).toBe(asked)
    startServer(page)
    show('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(connect.store.getState().facts).toEqual(FACTS)
    stop()
  })

  it('asks at once when the page\'s own line to its server is back, before the next beat', async () => {
    const page: Page = { may: true, there: true, facts: FACTS }
    const connect = connectOn(page)
    const stop = connect.watch()
    await vi.advanceTimersByTimeAsync(0)
    stopServer(page)
    await tick()
    expect(connect.store.getState().facts).toBeNull()
    startServer(page)
    connect.lineIsBack()
    await vi.advanceTimersByTimeAsync(0)
    expect(connect.store.getState().facts).toEqual(FACTS)
    stop()
    expect(connect.listeners.size).toBe(0)
  })

  it('while the server answers, the line being back asks for nothing more', async () => {
    const connect = connectOn({ may: true, there: true, facts: FACTS })
    const stop = connect.watch()
    await vi.advanceTimersByTimeAsync(0)
    const asked = connect.readFacts.mock.calls.length
    connect.lineIsBack()
    await vi.advanceTimersByTimeAsync(0)
    expect(connect.readFacts).toHaveBeenCalledTimes(asked)
    stop()
  })

  it('the dialog\'s opening asks too, the quiet question first', async () => {
    const page: Page = { may: true, there: true, facts: FACTS }
    const connect = connectOn(page)
    const stop = connect.watch()
    await vi.advanceTimersByTimeAsync(0)
    stopServer(page)
    await tick()
    connect.open()
    await vi.advanceTimersByTimeAsync(0)
    expect(connect.serverIsThere).toHaveBeenCalledTimes(2)
    stop()
  })

  it('a Superglass server that has no such route is "cannot", asked once', async () => {
    const connect = connectOn({ may: true, there: true, facts: null })
    const stop = connect.watch()
    await tick()
    await tick()
    expect(connect.readFacts).toHaveBeenCalledTimes(1)
    expect(connect.store.getState()).toMatchObject({ facts: null, known: true })
    stop()
  })
})

describe('opening the dialog', () => {
  it('opens it on the part asked for, and has the server read its installation afresh', async () => {
    const connect = connectOn({ may: true, there: true, facts: FACTS })
    connect.open('live')
    await vi.advanceTimersByTimeAsync(0)
    expect(useUI.getState().dialog).toBe('connect')
    expect(connect.store.getState().part).toBe('live')
    expect(connect.readFacts).toHaveBeenCalledWith(true)
    connect.open()
    expect(connect.store.getState().part).toBe('agent')
  })

  it('says "Checking" while a look the person asked for is under way', async () => {
    const connect = connectOn({ may: true, there: true, facts: FACTS })
    const looking = connect.look(true, true)
    expect(connect.store.getState().checking).toBe(true)
    await looking
    expect(connect.store.getState().checking).toBe(false)
  })
})

describe('the asking at a beat belongs to the status on the bar', () => {
  it('a look that no status asked for asks the route once, however long the page stays', async () => {
    const connect = connectOn({ may: true, there: true, facts: FACTS })
    await connect.look(false)
    expect(connect.store.getState().facts).toEqual(FACTS)
    await tick()
    await tick()
    await tick()
    expect(connect.readFacts).toHaveBeenCalledTimes(1)
  })

  it('ends with the status: a look after the status is gone begins no beat', async () => {
    const connect = connectOn({ may: true, there: true, facts: FACTS })
    const stop = connect.watch()
    await vi.advanceTimersByTimeAsync(0)
    await tick()
    expect(connect.readFacts).toHaveBeenCalledTimes(2)
    stop()
    await connect.look(false)
    expect(connect.readFacts).toHaveBeenCalledTimes(3)
    await tick()
    await tick()
    expect(connect.readFacts).toHaveBeenCalledTimes(3)
  })

  it('an answer that comes after the status is gone begins no beat', async () => {
    const connect = connectOn({ may: true, there: true, facts: FACTS })
    connect.watch()()
    await vi.advanceTimersByTimeAsync(0)
    expect(connect.store.getState().facts).toEqual(FACTS)
    await tick()
    await tick()
    expect(connect.readFacts).toHaveBeenCalledTimes(1)
  })

  it('goes on while one status of two stays, and ends with the last', async () => {
    const connect = connectOn({ may: true, there: true, facts: FACTS })
    const [first, second] = [connect.watch(), connect.watch()]
    await vi.advanceTimersByTimeAsync(0)
    first()
    await tick()
    expect(connect.readFacts).toHaveBeenCalledTimes(2)
    second()
    await tick()
    expect(connect.readFacts).toHaveBeenCalledTimes(2)
  })
})
