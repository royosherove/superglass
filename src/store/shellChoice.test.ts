// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chooseShell, leanInUse, startShell, useLeanInUse } from './shellChoice'

/*
 * Which of the window's two interfaces is in use, the classic UI or the simple one (UI-v2): the person's own
 * choice, kept in this browser under one key, laid for one load by the page's start, and read from the browser
 * at that start alone. A first run starts in the simple one and keeps that at once.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.shell'
const kept = () => localStorage.getItem(KEY)

beforeEach(() => {
  localStorage.clear()
  startShell(null)
})

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

describe('the interface in use as the page starts', () => {
  it('is the classic UI where this browser keeps no choice or a word that is neither, and UI-v2 where it keeps `lean`', () => {
    expect(leanInUse()).toBe(false)
    for (const [word, lean] of [['lean', true], ['LEAN', false], ['on', false], ['full', false]] as const) {
      localStorage.setItem(KEY, word)
      startShell(null)
      expect(leanInUse(), word).toBe(lean)
    }
  })

  it('is what the address asks for, for this load: nothing is written, and a word that is neither leaves what is kept', () => {
    startShell('lean')
    expect([leanInUse(), kept()]).toEqual([true, null])
    localStorage.setItem(KEY, 'lean')
    startShell('full')
    expect([leanInUse(), kept()]).toEqual([false, 'lean'])
    startShell('other')
    expect([leanInUse(), kept()]).toEqual([true, 'lean'])
  })

  it('reads nothing as the file loads, and nothing before the start asks', async () => {
    localStorage.setItem(KEY, 'lean')
    const reads = vi.spyOn(Storage.prototype, 'getItem')
    vi.resetModules()
    const fresh = await import('./shellChoice')
    expect(fresh.leanInUse()).toBe(false)
    expect(reads).not.toHaveBeenCalled()
    fresh.startShell(null)
    expect(reads.mock.calls).toEqual([[KEY]])
    expect(fresh.leanInUse()).toBe(true)
  })
})

describe('the interface a first run starts in', () => {
  it('is UI-v2, kept at once: the next start finds the choice beside whatever the app has kept meanwhile', () => {
    startShell(null, true)
    expect([leanInUse(), kept()]).toEqual([true, 'lean'])
    localStorage.setItem('superglass.theme', 'dark')
    startShell(null)
    expect([leanInUse(), kept()]).toEqual([true, 'lean'])
  })

  it('is what the address asks for, for this load: the address is not kept, UI-v2 is', () => {
    startShell('full', true)
    expect([leanInUse(), kept()]).toEqual([false, 'lean'])
    localStorage.clear()
    startShell('lean', true)
    expect([leanInUse(), kept()]).toEqual([true, 'lean'])
  })

  it('is UI-v2 where the browser refuses to keep the choice, and nothing throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('refused')
    })
    startShell(null, true)
    expect([leanInUse(), kept()]).toEqual([true, null])
  })
})

describe('a choice of the interface', () => {
  /** A component that draws by the choice: what it shows, and how many times it was drawn. */
  function drawn(): { says: () => string | null; draws: () => number } {
    let draws = 0
    const Reader = () => {
      draws += 1
      return createElement('p', null, useLeanInUse() ? 'lean' : 'full')
    }
    const host = document.body.appendChild(document.createElement('div'))
    act(() => createRoot(host).render(createElement(Reader)))
    return { says: () => host.textContent, draws: () => draws }
  }

  it('is kept under `superglass.shell` and told to a reader once; the same choice again tells nobody', () => {
    const reader = drawn()
    expect(reader.draws()).toBe(1)
    act(() => chooseShell('lean'))
    expect([kept(), leanInUse(), reader.draws()]).toEqual(['lean', true, 2])
    act(() => chooseShell('lean'))
    expect([kept(), reader.draws()]).toEqual(['lean', 2])
    act(() => chooseShell('full'))
    expect([kept(), leanInUse(), reader.draws()]).toEqual(['full', false, 3])
  })

  it('draws a component that reads it by `useLeanInUse` again at a change', () => {
    const reader = drawn()
    expect(reader.says()).toBe('full')
    act(() => chooseShell('lean'))
    expect(reader.says()).toBe('lean')
    act(() => chooseShell('full'))
    expect(reader.says()).toBe('full')
  })
})
