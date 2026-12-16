import { afterEach, describe, expect, it, vi } from 'vitest'
import { TECH } from '../name.mjs'
import {
  browserKey,
  canStoreAnything,
  declaredKey,
  keepsNothingOfTheApp,
  localMemory,
  readItem,
  readStoredItem,
  readTabItem,
  removeItem,
  removeStoredItem,
  saveJson,
  saveSwitch,
  saveTabJson,
  saveText,
  savedChoice,
  savedFields,
  savedNumber,
  savedSwitch,
  savedTabJson,
  storageIsThere,
  storedKey,
  tabMemory,
  wordsNotInUse,
  writeItem,
  writeStoredItem,
  writeTabItem,
} from './browserMemory'
import { blocked } from './doorTestkit'
import { memoryStorage } from './testkit'

/*
 * The one door to what the browser remembers (browserMemory.ts): it never throws, whatever the browser does, and
 * each typed reader answers its fallback for everything that is not what it was asked for.
 */

const KEY = 'superglass.test'

/** A storage that refuses every call, with the error a browser would throw. */
function refusing(error: unknown = new Error('refused')) {
  const refuse = (): never => {
    throw error
  }
  return { getItem: refuse, setItem: refuse, removeItem: refuse }
}

const local = (storage: unknown) => vi.stubGlobal('localStorage', storage)
const tab = (storage: unknown) => vi.stubGlobal('sessionStorage', storage)

/** A key that is not the app's: another page of the same site keeps it. */
const THEIRS = 'another-site.key'

/** The three ways in which a storage cannot be used, laid for both storages. */
const CANNOT_BE_USED: ReadonlyArray<[string, () => void]> = [
  ['there is no storage', () => (local(undefined), tab(undefined))],
  ['touching the storage throws', () => (blocked('localStorage'), blocked('sessionStorage'))],
  ['the storage refuses every call', () => (local(refusing()), tab(refusing()))],
]

/** A value that holds itself. */
function ring(): unknown {
  const self: Record<string, unknown> = {}
  self.self = self
  return self
}

/** What JSON has no text for: the one it refuses, and the three it answers nothing for. */
const NOT_JSON: ReadonlyArray<[string, unknown]> = [
  ['a ring', ring()],
  ['undefined', undefined],
  ['a function', () => 1],
  ['a symbol', Symbol('s')],
]

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the door to what the browser remembers between visits', () => {
  it('reads what was written, and null where nothing was', () => {
    local(memoryStorage())
    expect(readItem(KEY)).toBeNull()
    expect(writeItem(KEY, 'kept')).toBe('ok')
    expect(readItem(KEY)).toBe('kept')
  })

  it('removes what was written', () => {
    local(memoryStorage({ [KEY]: 'kept' }))
    removeItem(KEY)
    expect(readItem(KEY)).toBeNull()
  })

  it('asks for the storage anew at every call: one put in its place later is the one that answers', () => {
    local(memoryStorage({ [KEY]: 'first' }))
    expect(readItem(KEY)).toBe('first')
    local(memoryStorage({ [KEY]: 'second' }))
    expect(readItem(KEY)).toBe('second')
  })

  it.each([
    ['there is no storage', () => local(undefined)],
    ['touching the storage throws', () => blocked('localStorage')],
    ['the storage refuses every call', () => local(refusing())],
  ])('never throws where %s: a read is empty, a write says it could not be made', (_, arrange) => {
    arrange()
    expect(readItem(KEY)).toBeNull()
    expect(writeItem(KEY, 'kept')).toBe('unavailable')
    expect(() => removeItem(KEY)).not.toThrow()
    expect(canStoreAnything()).toBe(false)
  })

  it.each([
    ['the name browsers give it', { name: 'QuotaExceededError' }],
    ['the name Firefox gives it', { name: 'NS_ERROR_DOM_QUOTA_REACHED' }],
    ['the code older engines set', { code: 22 }],
    ['the code older Firefox sets', { code: 1014 }],
  ])('tells a storage that is full from one that cannot be used, by %s', (_, error) => {
    local(refusing(error))
    expect(writeItem(KEY, 'kept')).toBe('full')
  })

  it('says whether anything can be stored, and leaves nothing behind for having asked', () => {
    const storage = memoryStorage()
    local(storage)
    expect(canStoreAnything()).toBe(true)
    expect(storage.items.size).toBe(0)
  })

  it.each([
    ['not where it is blocked for the site', () => blocked('localStorage'), false],
    ['not where it is missing', () => local(undefined), false],
    ['still where it is full', () => local(refusing({ name: 'QuotaExceededError' })), true],
    ['still where it refuses every call', () => local(refusing()), true],
    ['where it keeps what it is given', () => local(memoryStorage()), true],
  ])('says whether the storage is there: %s', (_, arrange, there) => {
    arrange()
    expect(storageIsThere()).toBe(there)
  })
})

describe('a key as it is declared', () => {
  it('makes a key of the prefix that the declaration writes and the key\'s own part, and reads nothing of the storage for it', () => {
    const asked = vi.fn()
    const watched = new Proxy({}, { get: (_storage, what) => asked(what) })
    local(watched)
    tab(watched)
    expect(browserKey('theme')).toBe(`${TECH.browserPrefix.written}theme`)
    expect(browserKey('dock.2')).toBe(`${TECH.browserPrefix.written}dock.2`)
    expect(asked).not.toHaveBeenCalled()
  })
})

describe('a key as it is stored', () => {
  it('says whose key a stored key is: the app\'s own, and null for another site\'s key and for no key', () => {
    expect(declaredKey(KEY)).toBe(KEY)
    expect(declaredKey(browserKey('theme'))).toBe(browserKey('theme'))
    for (const stranger of [THEIRS, `other.${KEY}`, '']) expect(declaredKey(stranger), stranger).toBeNull()
    expect(declaredKey(null)).toBeNull()
  })

  it('tells the word in use by the names of the keys alone: no value is read, written or removed for it', () => {
    const storage = memoryStorage({ [THEIRS]: 'theirs', [browserKey('theme')]: 'light' })
    const calls = [vi.spyOn(storage, 'getItem'), vi.spyOn(storage, 'setItem'), vi.spyOn(storage, 'removeItem')]
    local(storage)
    tab(storage)
    expect(storedKey(browserKey('names'))).toBe(browserKey('names'))
    expect(declaredKey(browserKey('theme'))).toBe(browserKey('theme'))
    expect(wordsNotInUse()).toEqual([])
    for (const call of calls) expect(call).not.toHaveBeenCalled()
  })

  it.each<[string, () => void]>([
    ...CANNOT_BE_USED,
    ['the storage does not say how many keys it holds', () => local({ ...refusing(), key: () => null })],
    ['the storage refuses to name a key', () => local({ ...refusing(), length: 1 })],
  ])('where %s the word that the declaration writes is in use', (_, arrange) => {
    arrange()
    expect(storedKey(browserKey('theme'))).toBe(browserKey('theme'))
    expect(declaredKey(browserKey('theme'))).toBe(browserKey('theme'))
    expect(wordsNotInUse()).toEqual([])
  })

  it('reads, writes and removes by a key as it is stored', () => {
    const storage = memoryStorage({ [THEIRS]: 'found' })
    local(storage)
    expect(readStoredItem(THEIRS)).toBe('found')
    expect(writeStoredItem(THEIRS, 'written')).toBe('ok')
    expect(storage.items.get(THEIRS)).toBe('written')
    removeStoredItem(THEIRS)
    expect(storage.items.has(THEIRS)).toBe(false)
  })

  it.each(CANNOT_BE_USED)('never throws where %s: a read is empty, a write says it could not be made', (_, arrange) => {
    arrange()
    expect(readStoredItem(THEIRS)).toBeNull()
    expect(writeStoredItem(THEIRS, 'kept')).toBe('unavailable')
    expect(() => removeStoredItem(THEIRS)).not.toThrow()
  })

  it('tells a storage that is full from one that cannot be used', () => {
    local(refusing({ name: 'QuotaExceededError' }))
    expect(writeStoredItem(THEIRS, 'kept')).toBe('full')
  })
})

describe('a browser that keeps nothing of the app between visits', () => {
  it('holds no key of the app in its local storage, under today\'s word or an earlier one: another site\'s key and what one tab keeps do not count', () => {
    local(memoryStorage({ [THEIRS]: 'theirs' }))
    tab(memoryStorage({ [browserKey('theme')]: 'light' }))
    expect(keepsNothingOfTheApp()).toBe(true)
    for (const prefix of TECH.browserPrefix.read) {
      local(memoryStorage({ [THEIRS]: 'theirs', [`${prefix}theme`]: 'light' }))
      expect(keepsNothingOfTheApp(), prefix).toBe(false)
    }
  })

  it('is told by the names of the keys alone: no value is read, written or removed for it', () => {
    const storage = memoryStorage({ [THEIRS]: 'theirs', [browserKey('theme')]: 'light' })
    const calls = [vi.spyOn(storage, 'getItem'), vi.spyOn(storage, 'setItem'), vi.spyOn(storage, 'removeItem')]
    local(storage)
    expect(keepsNothingOfTheApp()).toBe(false)
    for (const call of calls) expect(call).not.toHaveBeenCalled()
  })

  it.each(CANNOT_BE_USED)('where %s the browser keeps nothing, and nothing throws', (_, arrange) => {
    arrange()
    expect(keepsNothingOfTheApp()).toBe(true)
  })
})

describe('the two storages, as a store that takes a storage is handed them', () => {
  it('hands a store the two storages in a storage\'s shape: what one writes the door reads', () => {
    local(memoryStorage())
    tab(memoryStorage())
    localMemory.setItem(KEY, 'for every tab')
    tabMemory.setItem(KEY, 'for this tab')
    expect([localMemory.getItem(KEY), readItem(KEY)]).toEqual(['for every tab', 'for every tab'])
    expect([tabMemory.getItem(KEY), readTabItem(KEY)]).toEqual(['for this tab', 'for this tab'])
    localMemory.removeItem(KEY)
    tabMemory.removeItem(KEY)
    expect([readItem(KEY), readTabItem(KEY)]).toEqual([null, null])
  })

  it.each(CANNOT_BE_USED)('nothing in them throws where %s', (_, arrange) => {
    arrange()
    for (const memory of [localMemory, tabMemory]) {
      expect(memory.getItem(KEY)).toBeNull()
      expect(() => memory.setItem(KEY, 'kept')).not.toThrow()
      expect(() => memory.removeItem(KEY)).not.toThrow()
    }
  })
})

describe('the door to what one tab remembers', () => {
  it('reads what was written, and null where nothing was', () => {
    tab(memoryStorage())
    expect(readTabItem(KEY)).toBeNull()
    writeTabItem(KEY, 'kept')
    expect(readTabItem(KEY)).toBe('kept')
  })

  it('removes what was written when it is given null', () => {
    tab(memoryStorage({ [KEY]: 'kept' }))
    writeTabItem(KEY, null)
    expect(readTabItem(KEY)).toBeNull()
  })

  it('is not the storage the visits share', () => {
    local(memoryStorage({ [KEY]: 'for every tab' }))
    tab(memoryStorage())
    expect(readTabItem(KEY)).toBeNull()
  })

  it.each([
    ['there is no storage', () => tab(undefined)],
    ['touching the storage throws', () => blocked('sessionStorage')],
    ['the storage refuses every call', () => tab(refusing())],
  ])('never throws where %s', (_, arrange) => {
    arrange()
    expect(readTabItem(KEY)).toBeNull()
    expect(() => writeTabItem(KEY, 'kept')).not.toThrow()
    expect(() => writeTabItem(KEY, null)).not.toThrow()
  })
})

describe('a switch that is remembered', () => {
  it('is kept as the words on and off', () => {
    const storage = memoryStorage()
    local(storage)
    saveSwitch(KEY, true)
    expect(storage.items.get(KEY)).toBe('on')
    expect(savedSwitch(KEY, false)).toBe(true)
    saveSwitch(KEY, false)
    expect(storage.items.get(KEY)).toBe('off')
    expect(savedSwitch(KEY, true)).toBe(false)
  })

  it.each([true, false])('is the fallback (%s) where neither word is kept', (fallback) => {
    local(memoryStorage())
    expect(savedSwitch(KEY, fallback)).toBe(fallback)
    local(memoryStorage({ [KEY]: 'true' }))
    expect(savedSwitch(KEY, fallback)).toBe(fallback)
    local(refusing())
    expect(savedSwitch(KEY, fallback)).toBe(fallback)
  })

  it('switches in silence where it cannot be kept', () => {
    local(refusing())
    expect(() => saveSwitch(KEY, true)).not.toThrow()
  })
})

describe('one of a list of words that is remembered', () => {
  const WORDS = ['dark', 'light'] as const

  it('is the word that was kept', () => {
    local(memoryStorage())
    saveText(KEY, 'light')
    expect(savedChoice(KEY, WORDS, 'dark')).toBe('light')
  })

  it('is the fallback where what is kept is not one of the list, or nothing is kept, or it cannot be read', () => {
    local(memoryStorage({ [KEY]: 'sepia' }))
    expect(savedChoice(KEY, WORDS, 'dark')).toBe('dark')
    local(memoryStorage())
    expect(savedChoice(KEY, WORDS, 'light')).toBe('light')
    local(refusing())
    expect(savedChoice(KEY, WORDS, 'dark')).toBe('dark')
  })

  it('is written in silence where it cannot be kept', () => {
    local(refusing())
    expect(() => saveText(KEY, 'light')).not.toThrow()
  })
})

describe('a number that is remembered', () => {
  it.each([
    ['420', 420],
    ['350.5', 350.5],
    ['420px', 420],
    ['-12', -12],
  ])('reads %s by its leading digits', (kept, number) => {
    local(memoryStorage({ [KEY]: kept }))
    expect(savedNumber(KEY, 7)).toBe(number)
  })

  it.each(['', 'wide', 'NaN', 'Infinity', '-Infinity'])('is the fallback where what is kept (%j) is no finite number', (kept) => {
    local(memoryStorage({ [KEY]: kept }))
    expect(savedNumber(KEY, 7)).toBe(7)
  })

  it('is the fallback where nothing is kept or it cannot be read', () => {
    local(memoryStorage())
    expect(savedNumber(KEY, 7)).toBe(7)
    local(refusing())
    expect(savedNumber(KEY, 7)).toBe(7)
  })
})

describe('fields that are remembered as one JSON object', () => {
  it('come back as they were kept, also the ones the reader does not know', () => {
    local(memoryStorage())
    saveJson(KEY, { fold: true, look: 'memory', more: [1, 2] })
    expect(savedFields(KEY)).toEqual({ fold: true, look: 'memory', more: [1, 2] })
  })

  it('are written as JSON text', () => {
    const storage = memoryStorage()
    local(storage)
    saveJson(KEY, { fold: true, look: 'memory' })
    expect(storage.items.get(KEY)).toBe('{"fold":true,"look":"memory"}')
  })

  it('are a list where a list was kept: it is the reader that tells', () => {
    local(memoryStorage({ [KEY]: '[1,2]' }))
    expect(savedFields(KEY)).toEqual([1, 2])
  })

  it.each(['null', '3', '"word"', 'true', '{broken', ''])('are null where what is kept (%j) is no object', (kept) => {
    local(memoryStorage({ [KEY]: kept }))
    expect(savedFields(KEY)).toBeNull()
  })

  it('are null where nothing is kept or it cannot be read', () => {
    local(memoryStorage())
    expect(savedFields(KEY)).toBeNull()
    local(refusing())
    expect(savedFields(KEY)).toBeNull()
    local(undefined)
    expect(savedFields(KEY)).toBeNull()
  })

  it.each(NOT_JSON)('are not kept, in silence, where JSON cannot write them (%s): what was kept before stays', (_, value) => {
    const storage = memoryStorage({ [KEY]: '{"fold":true}' })
    local(storage)
    expect(() => saveJson(KEY, value)).not.toThrow()
    expect(storage.items.get(KEY)).toBe('{"fold":true}')
  })

  it('are not kept, in silence, where the browser refuses', () => {
    local(refusing())
    expect(() => saveJson(KEY, { fold: true })).not.toThrow()
  })
})

describe('JSON that one tab remembers', () => {
  it('comes back as it was kept, whatever JSON it is', () => {
    const storage = memoryStorage()
    tab(storage)
    saveTabJson(KEY, ['agent', 'queue'])
    expect(storage.items.get(KEY)).toBe('["agent","queue"]')
    expect(savedTabJson(KEY)).toEqual(['agent', 'queue'])
  })

  it('is null where nothing is kept, what is kept is not JSON, or it cannot be read', () => {
    tab(memoryStorage())
    expect(savedTabJson(KEY)).toBeNull()
    tab(memoryStorage({ [KEY]: '[broken' }))
    expect(savedTabJson(KEY)).toBeNull()
    tab(refusing())
    expect(savedTabJson(KEY)).toBeNull()
  })

  it.each(NOT_JSON)('is not kept, in silence, where JSON cannot write it (%s): what the tab kept before stays', (_, value) => {
    const storage = memoryStorage({ [KEY]: '["agent"]' })
    tab(storage)
    expect(() => saveTabJson(KEY, value)).not.toThrow()
    expect(storage.items.get(KEY)).toBe('["agent"]')
  })

  it('is not kept, in silence, where the browser refuses', () => {
    tab(refusing())
    expect(() => saveTabJson(KEY, ['agent'])).not.toThrow()
  })
})
