import { afterEach, describe, expect, it, vi } from 'vitest'
import { storedKey } from '../../store/browserMemory'
import { keepModeUsed, LAST_MODE_KEY, modeLastUsed } from './noteDocLastMode'
import { MODES } from './noteDocWords'

/*
 * The way a sticky note was last typed in this browser (./noteDocLastMode.ts), without a page: what is read back,
 * what a word of a stranger and a storage that cannot be used answer, and how often the storage is written.
 */

/** Where this browser stores the way: the declared key under the word in use. */
const stored = () => storedKey(LAST_MODE_KEY)

/** A storage of a browser that holds `kept` under the key of the way, with its writes counted. */
function browserKeeping(kept?: string) {
  const held = new Map<string, string>(kept === undefined ? [] : [[stored(), kept]])
  const asked = { writes: 0 }
  vi.stubGlobal('localStorage', {
    get length() {
      return held.size
    },
    key: (at: number) => [...held.keys()][at] ?? null,
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => {
      asked.writes++
      held.set(key, value)
    },
    removeItem: (key: string) => void held.delete(key),
  })
  return { held, asked }
}

/** A storage that refuses every call, with the error a browser would throw. */
function refusing() {
  const refuse = (): never => {
    throw new Error('refused')
  }
  return { getItem: refuse, setItem: refuse, removeItem: refuse, key: refuse }
}

afterEach(() => vi.unstubAllGlobals())

describe('the way a sticky note was last typed in this browser', () => {
  it('is Markdown where the browser keeps nothing', () => {
    browserKeeping()
    expect(modeLastUsed()).toBe('markdown')
  })

  it.each(MODES.map((one) => one.value))('reads `%s` back after it was kept', (way) => {
    browserKeeping()
    keepModeUsed(way)
    expect(modeLastUsed()).toBe(way)
  })

  it.each([
    ['an empty text', ''],
    ['a way in capitals', 'LOOKS'],
    ['a way with a blank before it', ' looks'],
    ['a text of 10,000 letters', 'looks'.repeat(2000)],
    ['the name of what every object has', '__proto__'],
    ['a line of JSON', '{"mode":"looks"}'],
  ])('is Markdown where the browser keeps %s, and nothing is thrown', (_, kept) => {
    browserKeeping(kept)
    expect(modeLastUsed()).toBe('markdown')
  })

  it.each([
    ['refuses every read and every write', () => vi.stubGlobal('localStorage', refusing())],
    ['is not there', () => vi.stubGlobal('localStorage', undefined)],
  ])('is Markdown where the storage %s, and keeping a way throws nothing', (_, arrange) => {
    arrange()
    expect(modeLastUsed()).toBe('markdown')
    expect(() => keepModeUsed('looks')).not.toThrow()
    expect(modeLastUsed()).toBe('markdown')
  })

  it('writes the storage once for a way that is kept and never for a way that is asked, under the word that the browser is on', () => {
    const { held, asked } = browserKeeping()
    modeLastUsed()
    modeLastUsed()
    expect(asked.writes).toBe(0)
    keepModeUsed('looks')
    expect(asked.writes).toBe(1)
    expect([...held]).toEqual([[stored(), 'looks']])
  })
})
