import { afterEach, describe, expect, it, vi } from 'vitest'
import * as declared from '../name.mjs'
import { blocked } from './doorTestkit'
import { memoryStorage } from './testkit'

/*
 * The word that a browser is on (browserMemory.ts). A key is declared with the word that the name's declaration
 * writes and stored under the word in use: the newest word of the declaration that a key of the browser's local
 * storage begins with, then that a key of the tab's own storage begins with where the local storage holds no key
 * of the app, or the word that is written where no key begins with any. Held over a made-up declaration of three
 * words in the declaration's place, its form of a key's prefix waiting or turned, so that the rows hold whatever
 * today's word is and whichever word is written. The door is loaded anew for each browser.
 */

type Door = typeof import('./browserMemory')

/** Whether the form of a key's prefix still waits (it is written with the word before today's) or has turned (with today's). */
type Form = 'waits' | 'has turned'

const declarationOf = (form: Form) => declared.techForms({ word: 'kit', earlier: ['quib', 'zed'], notYet: form === 'waits' ? ['browserPrefix'] : [] })

/** What a key begins with under today's word, under the word before it and under an older one. */
const [TODAY, BEFORE, OLDER] = declarationOf('waits').browserPrefix.read

/** The technical word that such a prefix is made of. */
function wordOfPrefix(prefix: string): string {
  const { word, earlier, browserPrefix } = declarationOf('waits')
  return [word, ...earlier][browserPrefix.read.indexOf(prefix)]
}

/** The door over the made-up declaration. */
async function doorOf(form: Form): Promise<Door> {
  vi.resetModules()
  vi.doMock('../name.mjs', () => ({ ...declared, TECH: declarationOf(form) }))
  return import('./browserMemory')
}

/** A browser that holds these keys between visits and those for one tab. A row reads in each what was kept, to the letter. */
function browser(local: Record<string, string> = {}, tab: Record<string, string> = {}) {
  const storages = { local: memoryStorage(local), tab: memoryStorage(tab) }
  vi.stubGlobal('localStorage', storages.local)
  vi.stubGlobal('sessionStorage', storages.tab)
  return storages
}

/** A theme and a dock kept under each of these words, the first word's keys laid first. */
const keptUnder = (words: string[]): Record<string, string> =>
  Object.fromEntries(words.flatMap((word) => [[`${word}theme`, `the theme under ${word}`], [`${word}dock`, `the dock under ${word}`]]))

/** A key that is not the app's: another page of the same site keeps it. */
const THEIRS = 'another-site.key'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.doUnmock('../name.mjs')
  vi.resetModules()
})

describe('the word that a browser is on', () => {
  it.each<[form: Form, held: string]>([
    ['waits', BEFORE],
    ['waits', OLDER],
    ['has turned', BEFORE],
    ['has turned', OLDER],
  ])('a browser that holds a key of an earlier word and none of a newer one goes on with that word, for a key that it has and for one that it has not: the form %s, its keys begin %s', async (form, held) => {
    const door = await doorOf(form)
    const { local } = browser({ [THEIRS]: 'theirs', [`${held}theme`]: 'light' })
    expect(door.readItem(door.browserKey('theme'))).toBe('light')
    expect(door.writeItem(door.browserKey('names'), 'on')).toBe('ok')
    expect(door.readItem(door.browserKey('names'))).toBe('on')
    expect(Object.fromEntries(local.items)).toEqual({ [THEIRS]: 'theirs', [`${held}theme`]: 'light', [`${held}names`]: 'on' })
  })

  it.each<[form: Form, written: string]>([
    ['waits', BEFORE],
    ['has turned', TODAY],
  ])('a browser that holds no key of the app writes the word that the declaration writes: the form %s, its keys begin %s', async (form, written) => {
    const door = await doorOf(form)
    const { local } = browser({ [THEIRS]: 'theirs' })
    expect(door.writeItem(door.browserKey('theme'), 'light')).toBe('ok')
    expect(door.readItem(door.browserKey('theme'))).toBe('light')
    expect(Object.fromEntries(local.items)).toEqual({ [THEIRS]: 'theirs', [`${written}theme`]: 'light' })
  })

  it.each<[form: Form, held: string[], inUse: string]>([
    ['waits', [BEFORE, TODAY], TODAY],
    ['waits', [OLDER, BEFORE], BEFORE],
    ['has turned', [BEFORE, TODAY], TODAY],
    ['has turned', [OLDER, BEFORE], BEFORE],
    ['has turned', [TODAY, OLDER], TODAY],
  ])('where keys of two words lie the newer word is in use, also while the form waits: the form %s, keys begin %j', async (form, held, inUse) => {
    const door = await doorOf(form)
    const { local } = browser(keptUnder(held))
    expect(door.readItem(door.browserKey('theme'))).toBe(`the theme under ${inUse}`)
    door.writeItem(door.browserKey('names'), 'on')
    expect(local.items.get(`${inUse}names`)).toBe('on')
  })

  it.each<[form: Form, held: string[], inUse: string]>([
    ['waits', [OLDER], OLDER],
    ['has turned', [BEFORE], BEFORE],
    ['has turned', [OLDER, BEFORE], BEFORE],
    ['waits', [OLDER, BEFORE, TODAY], TODAY],
  ])(
    'nothing is carried and nothing is removed: after a read, a write and a removal through the door the keys of the other words hold what they held, and no key lies under a word that had none: the form %s, keys begin %j',
    async (form, held, inUse) => {
      const door = await doorOf(form)
      const before = keptUnder(held)
      const { local } = browser(before)
      door.readItem(door.browserKey('theme'))
      door.writeItem(door.browserKey('theme'), 'light')
      door.writeItem(door.browserKey('names'), 'on')
      door.removeItem(door.browserKey('dock'))
      const after: Record<string, string> = { ...before, [`${inUse}theme`]: 'light', [`${inUse}names`]: 'on' }
      delete after[`${inUse}dock`]
      expect(Object.fromEntries(local.items)).toEqual(after)
    },
  )

  it.each<[form: Form, held: string[], inUse: string]>([
    ['waits', [], BEFORE],
    ['has turned', [], TODAY],
    ['waits', [OLDER], OLDER],
    ['has turned', [BEFORE], BEFORE],
    ['waits', [BEFORE, TODAY], TODAY],
  ])(
    'says whose key a stored key is by the word in use: the declared key of a key of that word, and null for a key of another word, for another site’s key and for none: the form %s, keys begin %j',
    async (form, held, inUse) => {
      const door = await doorOf(form)
      browser({ [THEIRS]: 'theirs', ...keptUnder(held) })
      expect(door.declaredKey(`${inUse}theme`)).toBe(door.browserKey('theme'))
      for (const other of [TODAY, BEFORE, OLDER].filter((word) => word !== inUse)) expect(door.declaredKey(`${other}theme`), other).toBeNull()
      for (const stranger of [THEIRS, `other.${inUse}theme`, '', null]) expect(door.declaredKey(stranger), String(stranger)).toBeNull()
      // For many keys at once: the same answers.
      const declaredOf = door.keysDeclared()
      expect(declaredOf(`${inUse}theme`)).toBe(door.browserKey('theme'))
      for (const other of [TODAY, BEFORE, OLDER].filter((word) => word !== inUse)) expect(declaredOf(`${other}theme`), other).toBeNull()
      for (const stranger of [THEIRS, `other.${inUse}theme`, '']) expect(declaredOf(stranger), stranger).toBeNull()
    },
  )

  it('for many keys at once the word is asked once, and anew at the next asking: a key of a newer word that came between the two is heard', async () => {
    const door = await doorOf('has turned')
    const { local } = browser(keptUnder([BEFORE]))
    const names = vi.spyOn(local, 'key')
    const before = door.keysDeclared()
    const asked = names.mock.calls.length
    expect(['theme', 'dock', 'names'].map((rest) => before(`${BEFORE}${rest}`))).toEqual(['theme', 'dock', 'names'].map(door.browserKey))
    expect(names).toHaveBeenCalledTimes(asked)

    local.setItem(`${TODAY}theme`, 'light')
    const after = door.keysDeclared()
    expect([after(`${BEFORE}theme`), after(`${TODAY}theme`)]).toEqual([null, door.browserKey('theme')])
  })

  it.each<[form: Form, held: string[], inUse: string]>([
    ['waits', [], BEFORE],
    ['has turned', [], TODAY],
    ['waits', [OLDER], OLDER],
    ['has turned', [OLDER, BEFORE], BEFORE],
    ['waits', [BEFORE, TODAY], TODAY],
  ])(
    'names the word that the browser is on by itself: the newest word of which it holds a key, and the word that is written where it holds none: the form %s, keys begin %j',
    async (form, held, inUse) => {
      const door = await doorOf(form)
      browser({ [THEIRS]: 'theirs', ...keptUnder(held) })
      expect(door.wordInUse()).toBe(wordOfPrefix(inUse))
    },
  )

  it.each<Form>(['waits', 'has turned'])('tells the word of a stored key by what the key begins with, and null for a key that is not the app’s: the form %s', async (form) => {
    const door = await doorOf(form)
    browser()
    for (const prefix of [TODAY, BEFORE, OLDER]) expect(door.wordOf(`${prefix}recent.d_1`), prefix).toBe(wordOfPrefix(prefix))
    for (const stranger of [THEIRS, `other.${TODAY}theme`, '']) expect(door.wordOf(stranger), stranger).toBeNull()
  })

  it('a tab’s keys are stored under the word that the local storage is on', async () => {
    const door = await doorOf('has turned')
    // The tab holds a key of today's word; the keys between visits are of the word before it alone.
    const { tab } = browser(keptUnder([BEFORE]), { [`${TODAY}file`]: 'under today’s word', [`${BEFORE}tab`]: 'd_1' })
    expect(door.readTabItem(door.browserKey('tab'))).toBe('d_1')
    door.writeTabItem(door.browserKey('file'), 'kept')
    door.writeTabItem(door.browserKey('tab'), null)
    expect(Object.fromEntries(tab.items)).toEqual({ [`${TODAY}file`]: 'under today’s word', [`${BEFORE}file`]: 'kept' })
  })

  it('asks which word is in use anew at every call: a key that comes or goes changes the next answer', async () => {
    const door = await doorOf('waits')
    const { local } = browser()
    const theme = door.browserKey('theme')
    door.writeItem(theme, 'light')
    expect(door.storedKey(theme)).toBe(`${BEFORE}theme`)
    // Another copy of the app, which writes today's word, keeps something in this browser.
    local.items.set(`${TODAY}names`, 'on')
    expect(door.storedKey(theme)).toBe(`${TODAY}theme`)
    expect(door.readItem(theme)).toBeNull()
    local.items.delete(`${TODAY}names`)
    expect(door.readItem(theme)).toBe('light')
  })

  it.each<[form: Form, held: string[], others: string[]]>([
    ['waits', [OLDER, BEFORE, TODAY], [BEFORE, OLDER]],
    ['waits', [TODAY, OLDER], [OLDER]],
    ['waits', [OLDER, BEFORE], [OLDER]],
    ['has turned', [BEFORE, TODAY], [BEFORE]],
    ['waits', [BEFORE], []],
    ['has turned', [TODAY], []],
    ['waits', [], []],
  ])(
    'names each word that is not in use and of which the browser holds a key, the newest first, with the key under which that word holds a key of the app; none in a browser of one word or of none: the form %s, keys begin %j',
    async (form, held, others) => {
      const door = await doorOf(form)
      browser({ [THEIRS]: 'theirs', ...keptUnder(held) })
      const words = door.wordsNotInUse()
      expect(words.map((word) => word.under(door.browserKey('recent')))).toEqual(others.map((word) => `${word}recent`))
      for (const word of words) expect(word.under(THEIRS)).toBe(THEIRS)
    },
  )

  it('tells which keys such a word holds by their names alone: no value is read, written or removed for it', async () => {
    const door = await doorOf('waits')
    const { local } = browser({ [THEIRS]: 'theirs', ...keptUnder([OLDER, TODAY]) })
    const calls = [vi.spyOn(local, 'getItem'), vi.spyOn(local, 'setItem'), vi.spyOn(local, 'removeItem')]
    const [older] = door.wordsNotInUse()
    expect(older.holds(`${OLDER}theme`)).toBe(true)
    // A key that the word has not, a key of the word in use and another site's key.
    for (const other of [`${OLDER}names`, `${TODAY}theme`, THEIRS]) expect(older.holds(other), other).toBe(false)
    for (const call of calls) expect(call).not.toHaveBeenCalled()
  })
})

/*
 * The same door over the declaration itself, with no made-up one in its place: what today's declaration means
 * for a browser that holds keys of the word before today's, and for one that holds no key of the app. Each row
 * takes its prefixes from the declaration: the first holds while the form of a key's prefix waits and once it
 * has turned, the second once it has turned.
 */
describe('the word that a browser is on, by the declaration itself', () => {
  /** What a key begins with under today's word and under the word before it, as the declaration reads them. */
  const [NEWEST, ONE_BEFORE] = declared.TECH.browserPrefix.read

  it('by today’s declaration a browser that holds keys of the word before today’s and none of today’s goes on with that word: between visits and for a tab it reads what it has and lays what it has not beside it, a stored key of that word is the app’s, and no key of today’s word comes to lie', async () => {
    vi.resetModules()
    const door: Door = await import('./browserMemory')
    const { local, tab } = browser({ [THEIRS]: 'theirs', [`${ONE_BEFORE}theme`]: 'light' }, { [`${ONE_BEFORE}tab`]: 'd_1' })
    const theme = door.browserKey('theme')

    expect(door.readItem(theme)).toBe('light')
    expect(door.writeItem(door.browserKey('names'), 'on')).toBe('ok')
    expect(door.readTabItem(door.browserKey('tab'))).toBe('d_1')
    door.writeTabItem(door.browserKey('file'), 'kept')
    expect(Object.fromEntries(local.items)).toEqual({ [THEIRS]: 'theirs', [`${ONE_BEFORE}theme`]: 'light', [`${ONE_BEFORE}names`]: 'on' })
    expect(Object.fromEntries(tab.items)).toEqual({ [`${ONE_BEFORE}tab`]: 'd_1', [`${ONE_BEFORE}file`]: 'kept' })

    expect(door.declaredKey(`${ONE_BEFORE}theme`)).toBe(theme)
    expect([...local.items.keys(), ...tab.items.keys()].filter((name) => name.startsWith(NEWEST))).toEqual([])
  })

  it('by today’s declaration a browser of the word before today’s has the names of its keys read as often, for each key it holds, at a reading of a list of 50 recent diagrams as at one of 5', async () => {
    vi.resetModules()
    const { listRecent } = await import('../persistence/recent')
    /** How often one reading of a list of so many rows reads the name of a key, for each key that the browser holds. */
    const readsForEachKey = (rows: number): number => {
      const texts = Array.from({ length: rows }, (_, nth) => `${ONE_BEFORE}recent.v1.d_${nth}`)
      const list = texts.map((key, nth) => ({ id: `d_${nth}`, name: `Plan ${nth}`, unsaved: true, keptAt: nth, key }))
      const { local } = browser({ ...Object.fromEntries(texts.map((key) => [key, '{}'])), [`${ONE_BEFORE}recent.v1`]: JSON.stringify(list) })
      const names = vi.spyOn(local, 'key')
      expect(listRecent()).toHaveLength(rows)
      return names.mock.calls.length / local.length
    }
    const few = readsForEachKey(5)
    expect(few).toBeGreaterThan(0)
    expect(readsForEachKey(50)).toBe(few)
  })

  it('by today’s declaration a browser that holds no key of the app lays its first key under today’s word, and every asking after it answers today’s word: a tab’s key that was laid before the first key between visits, a key between visits and whose key a stored key is; nothing is left behind for asking whether anything can be stored, and no word is named as not in use', async () => {
    vi.resetModules()
    const door: Door = await import('./browserMemory')
    // Another page of the same site keeps a key of its own in each storage.
    const { local, tab } = browser({ [THEIRS]: 'theirs' }, { [THEIRS]: 'theirs' })
    const theme = door.browserKey('theme')

    // Before the first key between visits: the tab keeps a key, and the app asks whether anything can be stored.
    expect(door.storedKey(theme)).toBe(`${NEWEST}theme`)
    door.writeTabItem(door.browserKey('tab'), 'd_1')
    expect(door.canStoreAnything()).toBe(true)
    expect(Object.fromEntries(local.items)).toEqual({ [THEIRS]: 'theirs' })

    // Two keys between visits, and one of them goes again.
    expect(door.writeItem(theme, 'light')).toBe('ok')
    expect(door.writeItem(door.browserKey('names'), 'on')).toBe('ok')
    door.removeItem(door.browserKey('names'))

    expect(door.wordInUse()).toBe(declared.TECH.word)
    expect(door.storedKey(theme)).toBe(`${NEWEST}theme`)
    expect(door.readTabItem(door.browserKey('tab'))).toBe('d_1')
    expect(door.readItem(theme)).toBe('light')
    expect(door.declaredKey(`${NEWEST}theme`)).toBe(theme)
    expect(Object.fromEntries(local.items)).toEqual({ [THEIRS]: 'theirs', [`${NEWEST}theme`]: 'light' })
    expect(Object.fromEntries(tab.items)).toEqual({ [THEIRS]: 'theirs', [`${NEWEST}tab`]: 'd_1' })
    expect(door.wordsNotInUse()).toEqual([])
  })
})

/*
 * A moment at which the local storage holds no key of the app: the app took the browser's last key off by itself.
 * The tab's own keys then tell the word, and where the tab holds none either the browser is a new one. Held over
 * the declaration whose written word is the newest.
 */
describe('the word that a browser is on while its local storage holds no key of the app', () => {
  it.each([BEFORE, OLDER])(
    'a browser of an earlier word goes on with that word through a moment at which its local storage holds no key of the app: what the page lays next lies under that word: its keys begin %s',
    async (held) => {
      const door = await doorOf('has turned')
      const { local, tab } = browser({ [THEIRS]: 'theirs', [`${held}theme`]: 'light' }, { [THEIRS]: 'theirs' })
      // The tab keeps something of its own while the browser holds a key: it lies under the browser's word.
      door.writeTabItem(door.browserKey('tab'), 'd_1')
      // The browser's last key goes.
      door.removeItem(door.browserKey('theme'))
      expect(door.wordInUse()).toBe(wordOfPrefix(held))
      expect(door.writeItem(door.browserKey('recent'), 'kept')).toBe('ok')
      door.writeTabItem(door.browserKey('file'), 'named')
      expect(Object.fromEntries(local.items)).toEqual({ [THEIRS]: 'theirs', [`${held}recent`]: 'kept' })
      expect(Object.fromEntries(tab.items)).toEqual({ [THEIRS]: 'theirs', [`${held}tab`]: 'd_1', [`${held}file`]: 'named' })
    },
  )

  it('where the tab holds keys of two words through such a moment, the newer word is in use, as between visits', async () => {
    const door = await doorOf('has turned')
    const { local } = browser({ [THEIRS]: 'theirs' }, { [`${OLDER}tab`]: 'd_1', [`${BEFORE}file`]: 'named' })
    door.writeItem(door.browserKey('recent'), 'kept')
    expect(Object.fromEntries(local.items)).toEqual({ [THEIRS]: 'theirs', [`${BEFORE}recent`]: 'kept' })
  })

  it.each<[form: Form, written: string]>([
    ['waits', BEFORE],
    ['has turned', TODAY],
  ])('a browser that holds no key in either storage keeps its work under the word that is written: the form %s, its keys begin %s', async (form, written) => {
    const door = await doorOf(form)
    // Another page of the same site keeps a key of its own in each storage.
    const { local, tab } = browser({ [THEIRS]: 'theirs' }, { [THEIRS]: 'theirs' })
    expect(door.wordInUse()).toBe(wordOfPrefix(written))
    door.writeItem(door.browserKey('theme'), 'light')
    door.writeTabItem(door.browserKey('tab'), 'd_1')
    expect(Object.fromEntries(local.items)).toEqual({ [THEIRS]: 'theirs', [`${written}theme`]: 'light' })
    expect(Object.fromEntries(tab.items)).toEqual({ [THEIRS]: 'theirs', [`${written}tab`]: 'd_1' })
  })

  it('a browser that holds no key between visits and blocks the tab’s storage for the site keeps its work under the word that is written', async () => {
    const door = await doorOf('has turned')
    const { local } = browser({ [THEIRS]: 'theirs' })
    blocked('sessionStorage')
    door.writeItem(door.browserKey('theme'), 'light')
    expect(Object.fromEntries(local.items)).toEqual({ [THEIRS]: 'theirs', [`${TODAY}theme`]: 'light' })
  })

  it('where the local storage holds a key of the app the tab’s own keys are not asked: no name of the session storage is read', async () => {
    const door = await doorOf('has turned')
    // The tab holds a key of today's word; the keys between visits are of the word before it alone.
    const { tab } = browser(keptUnder([BEFORE]), { [`${TODAY}file`]: 'under today’s word' })
    const names = [vi.spyOn(tab, 'length', 'get'), vi.spyOn(tab, 'key')]
    expect(door.wordInUse()).toBe(wordOfPrefix(BEFORE))
    door.readItem(door.browserKey('theme'))
    door.writeItem(door.browserKey('names'), 'on')
    door.removeItem(door.browserKey('dock'))
    door.readTabItem(door.browserKey('file'))
    door.writeTabItem(door.browserKey('tab'), 'd_1')
    door.declaredKey(`${BEFORE}theme`)
    door.wordsNotInUse()
    for (const name of names) expect(name).not.toHaveBeenCalled()
  })
})
