// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serializeDocument } from '../model/validate'
import { storedElsewhere } from '../store/doorTestkit'
import { keepRecent, listRecent, readRecent, removeRecent, setRecentStorage } from './recent'
import { PREVIOUS_KEY, PREVIOUS_META_KEY, RECENT_KEY, recentKey } from './storage'
import { diagram, fillStorage } from './testing/app'

/*
 * A row of the recent list names the key that its text lies under, as that key is stored. Held with a door that
 * stores every key under other letters than the key is declared with: a row's text is found, written back and
 * removed by the key that the row names, and a row is the app's by the door's answer.
 */

vi.mock('../store/browserMemory', async (original) => {
  const door = await original<typeof import('../store/browserMemory')>()
  const { doorHearingElsewhere, storedElsewhere: stored } = await import('../store/doorTestkit')
  return {
    ...doorHearingElsewhere(door, () => true),
    readItem: (key: string) => door.readItem(stored(key)),
    writeItem: (key: string, value: string) => door.writeItem(stored(key), value),
    removeItem: (key: string) => door.removeItem(stored(key)),
    storedKey: (key: string) => stored(key),
  }
})

const INDEX = storedElsewhere(RECENT_KEY)

/** Lays rows at the head of the index, as the browser holds it. */
function index(...rows: object[]): void {
  localStorage.setItem(INDEX, JSON.stringify([...rows, ...JSON.parse(localStorage.getItem(INDEX) ?? '[]')]))
}

/** A diagram that was saved and put away: its text under the key that this door stores it under, its row naming that key. */
function putAway(name: string) {
  const doc = diagram(name)
  const key = storedElsewhere(recentKey(doc.id))
  const text = serializeDocument(doc, { compact: true })
  localStorage.setItem(key, text)
  index({ id: doc.id, name, unsaved: false, keptAt: 1, key })
  return { id: doc.id, key, text }
}

const listedIds = (): string[] => listRecent().map((kept) => kept.id)

/** The key that each row of the index names, as the browser holds the index. */
const keysNamed = (): string[] => (JSON.parse(localStorage.getItem(INDEX) ?? '[]') as { key: string }[]).map((row) => row.key)

beforeEach(() => {
  localStorage.clear()
  setRecentStorage(true)
})

afterEach(() => vi.restoreAllMocks())

describe('the key that a row of the recent list names', () => {
  it('a row\'s text is read by the key that the row names', () => {
    const { id, text } = putAway('Payments')
    expect(readRecent(id)).toBe(text)
  })

  it('a row\'s text is removed by the key that the row names', () => {
    const { id, key } = putAway('Payments')
    removeRecent(id)
    expect(localStorage.getItem(key)).toBeNull()
    expect(listedIds()).toEqual([])
  })

  it('a row is given the key under which its text is stored: a drawing that is put away under a door that stores elsewhere is listed and read again', () => {
    const doc = diagram('Payments')
    keepRecent(doc, true)
    expect(keysNamed()).toEqual([storedElsewhere(recentKey(doc.id))])
    expect(listedIds()).toEqual([doc.id])
    expect(readRecent(doc.id)).toBe(serializeDocument(doc, { compact: true }))
  })

  it('a version that is set apart is given the key under which its text is stored: both versions are listed and read again', () => {
    const first = diagram('Payments')
    keepRecent(first, true)
    // The same diagram with other changes that were never saved: the listed version stays, as a diagram of its own.
    const second = { ...diagram('Payments, changed'), id: first.id }
    keepRecent(second, true)
    const apart = listedIds().filter((id) => id !== first.id)
    expect(apart).toHaveLength(1)
    expect(keysNamed().toSorted()).toEqual([first.id, apart[0]].map((id) => storedElsewhere(recentKey(id))).toSorted())
    expect(readRecent(first.id)).toBe(serializeDocument(second, { compact: true }))
    expect(readRecent(apart[0])).toContain('"Payments')
  })

  it('a version that is set apart without its picture, where the browser has no room for all of it, is given the key under which its text is stored', () => {
    const bare = diagram('Payments')
    const picture = `data:image/png;base64,${'A'.repeat(400)}`
    const first = { ...bare, nodes: { ...bare.nodes, n_api: { ...bare.nodes.n_api, kind: 'image' as const, imageSrc: picture } } }
    // The browser has room for a drawing without its picture, and for none with it.
    fillStorage((_key, value) => value.includes(picture))
    keepRecent(first, true, { slimmer: () => serializeDocument(bare, { compact: true }) })
    keepRecent({ ...diagram('Payments, changed'), id: first.id }, true)
    const apart = listedIds().filter((id) => id !== first.id)
    expect(apart).toHaveLength(1)
    expect(keysNamed()).toContain(storedElsewhere(recentKey(apart[0])))
    expect(localStorage.getItem(storedElsewhere(recentKey(apart[0])))).toContain('"Payments')
  })

  it('the slot that an older build kept is read by the key under which it is stored', () => {
    const text = serializeDocument(diagram('Old drawing'), { compact: true })
    localStorage.setItem(storedElsewhere(PREVIOUS_KEY), text)
    const [id] = listedIds()
    expect(readRecent(id)).toBe(text)
  })

  it('a row\'s text that made way for nothing is written back under the key that the row names', () => {
    const { id, key, text } = putAway('Payments')
    const incoming = diagram('Orders')
    // The browser has no room for the incoming drawing, whatever makes way for it.
    const writes = fillStorage((written) => written === storedElsewhere(recentKey(incoming.id)))
    keepRecent(incoming, true)
    expect(writes.mock.calls.filter(([written]) => written === key)).toEqual([[key, text]])
    expect(localStorage.getItem(key)).toBe(text)
    expect(listedIds()).toEqual([incoming.id, id])
  })

  it('a row that is listed again is overwritten where it lies: nothing is removed first', () => {
    const { id, key } = putAway('Payments')
    const removals = vi.spyOn(Storage.prototype, 'removeItem')
    keepRecent({ ...diagram('Payments, changed'), id }, true)
    expect(removals.mock.calls.filter(([removed]) => removed === key)).toEqual([])
    expect(localStorage.getItem(key)).toContain('Payments, changed')
  })

  it('a row whose key the door does not call the app\'s is not listed', () => {
    const { id } = putAway('Payments')
    // A row that names a key by the letters that it is declared with: nobody's, to this door.
    const theirs = diagram('Orders')
    index({ id: theirs.id, name: 'Orders', unsaved: true, keptAt: 2, key: recentKey(theirs.id) })
    expect(listedIds()).toEqual([id])
  })

  it('a row of the slot that an older build kept is known by the door\'s answer: it is listed once, and the slot\'s note goes with it', () => {
    localStorage.setItem(storedElsewhere(PREVIOUS_KEY), serializeDocument(diagram('Old drawing'), { compact: true }))
    localStorage.setItem(storedElsewhere(PREVIOUS_META_KEY), '{"unsaved":false}')
    // The index names the slot under another id than its text says: by the ids alone it would be listed twice.
    index({ id: 'd_listed', name: 'Old drawing', unsaved: false, keptAt: 1, key: storedElsewhere(PREVIOUS_KEY) })
    expect(listedIds()).toEqual(['d_listed'])
    removeRecent('d_listed')
    expect(localStorage.getItem(storedElsewhere(PREVIOUS_META_KEY))).toBeNull()
  })
})
