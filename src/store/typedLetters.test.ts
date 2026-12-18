// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANSWERED_BY_EVERY_OBJECT } from '../testing/answeredByEveryObject'
import { blocked, storedElsewhere } from './doorTestkit'
import { startShell } from './shellChoice'
import { chooseTypedLetters, resetTypedLetters, useTypedLetters } from './typedLetters'

/*
 * What a typed letter does where a drawing is made in the simple UI, as this browser keeps a person's choice of
 * it: the plain word under `superglass.lean.letters`, kept at `find` and at `shortcuts`, read when the choice is first
 * asked in the simple UI and never in the classic UI.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.lean.letters'
/** Under which key the browser keeps that the sentence of the letters was said. */
const SAID = 'superglass.lean.lettersSaid'
/** The key of the switch of single-key shortcuts, which is the list of commands' own. */
const SINGLE_KEYS = 'superglass.singleKeys'

/** How often the browser was asked for a key, told it, or told to forget it, by a spy's calls. */
const ofKey = (calls: unknown[][], key = KEY): number => calls.filter(([asked]) => asked === key).length

/** What another window's writing tells this one. */
const heard = (key: string | null) => window.dispatchEvent(new StorageEvent('storage', { key }))

/** While a row says so, the door knows a key by other letters than the key is declared with. */
const door = vi.hoisted(() => ({ elsewhere: false }))
vi.mock('./browserMemory', async (original) =>
  (await import('./doorTestkit')).doorHearingElsewhere(await original<typeof import('./browserMemory')>(), () => door.elsewhere),
)

/** The files anew, as a page that starts in the simple UI (`lean`) or the classic one (`full`) over what the browser keeps. */
async function pageIn(shell: 'lean' | 'full') {
  vi.resetModules()
  const choice = await import('./shellChoice')
  const letters = await import('./typedLetters')
  choice.startShell(shell)
  return { ...letters, startShell: choice.startShell }
}

/** The browser's three ways with a key, each counted. */
function counted() {
  return {
    read: vi.spyOn(Storage.prototype, 'getItem').mock.calls,
    write: vi.spyOn(Storage.prototype, 'setItem').mock.calls,
    remove: vi.spyOn(Storage.prototype, 'removeItem').mock.calls,
  }
}

beforeEach(() => {
  localStorage.clear()
  door.elsewhere = false
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  document.body.replaceChildren()
})

describe('what typed letters do in the simple UI, as this browser keeps the choice', () => {
  it('is `shape` where the browser keeps nothing and `shortcuts` where it keeps that word; nothing is read as the file loads, and the browser is read when the choice is first asked, once', async () => {
    expect((await pageIn('lean')).typedLetters()).toBe('shape')
    localStorage.setItem(KEY, 'shortcuts')
    const { read } = counted()
    const page = await pageIn('lean')
    expect(ofKey(read)).toBe(0)
    expect([page.typedLetters(), page.typedLetters(), ofKey(read)]).toEqual(['shortcuts', 'shortcuts', 1])
  })

  it('a kept word that is no choice reads as `shape` and is left as it is: the empty text, the words of a switch, the choice in capitals, an object, and every name that every object answers to', async () => {
    const noChoice: Array<[title: string, word: string]> = [
      ['the empty text', ''],
      ['on', 'on'],
      ['off', 'off'],
      ['in capitals', 'SHORTCUTS'],
      ['the third choice in capitals', 'FIND'],
      ['the third choice with a space after it', 'find '],
      ['an object', '{"letters":"shortcuts"}'],
      ...ANSWERED_BY_EVERY_OBJECT.map(([place, name]): [string, string] => [`name ${place} of every object`, name]),
    ]
    expect(noChoice.length).toBeGreaterThanOrEqual(20)
    for (const [title, word] of noChoice) {
      localStorage.setItem(KEY, word)
      const page = await pageIn('lean')
      expect([page.typedLetters(), localStorage.getItem(KEY)], title).toEqual(['shape', word])
    }
  })

  it('`find` is a choice of its own: kept as that word, read by a new loading of the page, and taken away by the default; the classic UI reads `shape` over it and leaves it kept', async () => {
    const page = await pageIn('lean')
    page.chooseTypedLetters('find')
    expect([page.typedLetters(), localStorage.getItem(KEY)]).toEqual(['find', 'find'])
    const again = await pageIn('lean')
    expect(again.typedLetters()).toBe('find')
    again.chooseTypedLetters('shortcuts')
    again.chooseTypedLetters('find')
    again.resetTypedLetters()
    expect([again.typedLetters(), localStorage.getItem(KEY)]).toEqual(['shape', null])

    localStorage.setItem(KEY, 'find')
    const { read, write, remove } = counted()
    const classic = await pageIn('full')
    classic.chooseTypedLetters('find')
    expect([classic.typedLetters(), ofKey(read), ofKey(write), ofKey(remove), localStorage.getItem(KEY)]).toEqual(['shape', 0, 0, 0, 'find'])
  })

  it('a choice holds at once, is kept as its one word, and whoever goes by it is told; the same choice again writes nothing and tells nobody', async () => {
    const page = await pageIn('lean')
    const told = vi.fn()
    const end = page.onTypedLettersChange(told)
    const { write } = counted()
    page.chooseTypedLetters('shortcuts')
    expect([page.typedLetters(), told.mock.calls.length, ofKey(write)]).toEqual(['shortcuts', 1, 1])
    expect(localStorage.getItem(KEY)).toBe('shortcuts')
    page.chooseTypedLetters('shortcuts')
    expect([told.mock.calls.length, ofKey(write)]).toEqual([1, 1])
    end()
    page.chooseTypedLetters('shape')
    expect([page.typedLetters(), told.mock.calls.length]).toEqual(['shape', 1])
  })

  it('the default is kept as nothing: the choice of it and the reset both take away what was kept, and where nothing is kept they write nothing', async () => {
    localStorage.setItem(KEY, 'shortcuts')
    const page = await pageIn('lean')
    const { write, remove } = counted()
    page.chooseTypedLetters('shape')
    expect([page.typedLetters(), localStorage.getItem(KEY)]).toEqual(['shape', null])
    page.chooseTypedLetters('shortcuts')
    page.resetTypedLetters()
    expect([page.typedLetters(), localStorage.getItem(KEY)]).toEqual(['shape', null])
    page.resetTypedLetters()
    page.chooseTypedLetters('shape')
    expect([ofKey(write), ofKey(remove)]).toEqual([1, 2])
  })

  it('a second window follows a choice made in the first: told by the browser that the key changed, or that all it kept was cleared, whoever goes by the choice is told and it is read anew when it is next asked', async () => {
    const page = await pageIn('lean')
    const told = vi.fn()
    page.onTypedLettersChange(told)
    expect(page.typedLetters()).toBe('shape')
    localStorage.setItem(KEY, 'shortcuts')
    const { read } = counted()

    heard('superglass.lean.bars')
    expect([told.mock.calls.length, page.typedLetters(), ofKey(read)]).toEqual([0, 'shape', 0])
    heard(KEY)
    expect([told.mock.calls.length, ofKey(read)]).toEqual([1, 0])
    expect([page.typedLetters(), page.typedLetters(), ofKey(read)]).toEqual(['shortcuts', 'shortcuts', 1])
    localStorage.clear()
    heard(null)
    expect([told.mock.calls.length, page.typedLetters(), ofKey(read)]).toEqual([2, 'shape', 2])
  })

  it('the listener hears the key by the door’s answer, not by its letters', async () => {
    door.elsewhere = true
    const page = await pageIn('lean')
    const told = vi.fn()
    page.onTypedLettersChange(told)
    // The letters that the key is declared with are nobody's to a door that knows it by others.
    heard(KEY)
    expect(told).not.toHaveBeenCalled()
    heard(storedElsewhere(KEY))
    expect(told).toHaveBeenCalledTimes(1)
  })

  it('where the browser blocks its storage a choice holds until the page closes, and nothing throws', async () => {
    blocked('localStorage')
    const page = await pageIn('lean')
    expect(page.typedLetters()).toBe('shape')
    expect(() => page.chooseTypedLetters('shortcuts')).not.toThrow()
    expect(page.typedLetters()).toBe('shortcuts')
    expect(() => page.resetTypedLetters()).not.toThrow()
    expect(page.typedLetters()).toBe('shape')
  })

  it('in the classic UI it is `shape` whatever the browser keeps, nothing is read, and the choice and the reset write nothing and tell nobody; a page that then switches to the simple UI reads what the browser keeps when the choice is next asked, once', async () => {
    localStorage.setItem(KEY, 'shortcuts')
    const { read, write, remove } = counted()
    const page = await pageIn('full')
    const told = vi.fn()
    page.onTypedLettersChange(told)
    const asked = [page.typedLetters()]
    page.chooseTypedLetters('shape')
    page.chooseTypedLetters('shortcuts')
    page.resetTypedLetters()
    asked.push(page.typedLetters())
    expect([asked, told.mock.calls.length, ofKey(read), ofKey(write), ofKey(remove)]).toEqual([['shape', 'shape'], 0, 0, 0, 0])

    page.startShell('lean')
    expect([page.typedLetters(), ofKey(read)]).toEqual(['shortcuts', 1])
    page.startShell('full')
    expect(page.typedLetters()).toBe('shape')
    page.startShell('lean')
    expect([page.typedLetters(), ofKey(read), ofKey(write), ofKey(remove)]).toEqual(['shortcuts', 1, 0, 0])
  })

  it('never reads and never writes the key of the single-key switch: a browser that keeps `on` there and nothing here is at `shape`', async () => {
    localStorage.setItem(SINGLE_KEYS, 'on')
    const { read, write, remove } = counted()
    const page = await pageIn('lean')
    expect(page.typedLetters()).toBe('shape')
    page.chooseTypedLetters('shortcuts')
    page.resetTypedLetters()
    expect([ofKey(read, SINGLE_KEYS), ofKey(write, SINGLE_KEYS), ofKey(remove, SINGLE_KEYS)]).toEqual([0, 0, 0])
    expect(localStorage.getItem(SINGLE_KEYS)).toBe('on')
  })
})

describe('that the sentence of the letters was said, as this browser keeps it', () => {
  it('keeps under a key of its own that the sentence of the letters was said, as `on`: nothing is read as the file loads, the browser is read when it is first asked, once, and what is kept holds in a new loading of the page; the key of the choice is neither read nor written by it', async () => {
    const { read, write } = counted()
    const page = await pageIn('lean')
    expect(ofKey(read, SAID)).toBe(0)
    expect([page.lettersWereSaid(), page.lettersWereSaid(), ofKey(read, SAID)]).toEqual([false, false, 1])
    page.keepLettersSaid()
    expect([page.lettersWereSaid(), localStorage.getItem(SAID), ofKey(write, SAID), ofKey(read), ofKey(write)]).toEqual([true, 'on', 1, 0, 0])
    expect((await pageIn('lean')).lettersWereSaid()).toBe(true)
  })

  it('a second window follows what was said in the first: told by the browser that the key changed, or that all it kept was cleared, it is read anew when it is next asked', async () => {
    const page = await pageIn('lean')
    expect(page.lettersWereSaid()).toBe(false)
    localStorage.setItem(SAID, 'on')
    heard('superglass.lean.bars')
    expect(page.lettersWereSaid()).toBe(false)
    heard(SAID)
    expect(page.lettersWereSaid()).toBe(true)
    localStorage.clear()
    heard(null)
    expect(page.lettersWereSaid()).toBe(false)
  })

  it('where the browser blocks its storage the sentence counts as said until the page closes, and nothing throws', async () => {
    blocked('localStorage')
    const page = await pageIn('lean')
    expect(page.lettersWereSaid()).toBe(false)
    expect(() => page.keepLettersSaid()).not.toThrow()
    expect(page.lettersWereSaid()).toBe(true)
  })

  it('in the classic UI the sentence is not owed: nothing is read and nothing is kept', async () => {
    const { read, write } = counted()
    const page = await pageIn('full')
    page.keepLettersSaid()
    expect([page.lettersWereSaid(), ofKey(read, SAID), ofKey(write, SAID), localStorage.getItem(SAID)]).toEqual([true, 0, 0, null])
  })
})

describe('a component that draws by the choice', () => {
  afterEach(() => {
    resetTypedLetters()
    startShell('full')
  })

  it('is drawn again by `useTypedLetters` when the choice changes, and not at the same choice again', () => {
    startShell('lean')
    let draws = 0
    const Reader = () => {
      draws += 1
      return createElement('p', null, useTypedLetters())
    }
    const host = document.body.appendChild(document.createElement('div'))
    act(() => createRoot(host).render(createElement(Reader)))
    expect([host.textContent, draws]).toEqual(['shape', 1])
    act(() => chooseTypedLetters('shortcuts'))
    expect([host.textContent, draws]).toEqual(['shortcuts', 2])
    act(() => chooseTypedLetters('shortcuts'))
    expect(draws).toBe(2)
    act(() => resetTypedLetters())
    expect([host.textContent, draws]).toEqual(['shape', 3])
  })
})
