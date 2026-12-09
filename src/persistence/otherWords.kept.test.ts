// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { TECH } from '../name.mjs'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { saveDocumentToFile } from './files'
import { canReopenPrevious, forgetRecent, initPersistence, openFromFile, openRecent, shutdownPersistence, startNewDocument } from './index'
import { hasRecent, listRecent, readRecent, RECENT_LIMIT, recentPicturesId, removeRecent } from './recent'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY, browserKey, OPENED_KEY, PREVIOUS_KEY, PREVIOUS_META_KEY, RECENT_KEY, recentKey } from './storage'
import { catchDownloads, diagram, edit, fakeSamples, fillStorage, jsonFile, openDocument, otherTabWrites, recordToasts, showPage, storageContents, visit } from './testing/app'

/*
 * A browser that holds keys of two words of the declaration. The newer word is in use, and the drawings that
 * lie under the other word's keys are a person's work that the app may not touch by itself: whatever a page
 * does, each of those keys holds what it held, and the list of recent diagrams answers nothing of them. The two
 * words are taken from the declaration, so these rows hold whichever of them is written.
 */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/** What a key begins with under the word in use and under the other word: where keys of both lie, the first that is read is in use. */
const [IN_USE, OTHER] = TECH.browserPrefix.read
/** What a key begins with as it is declared. */
const DECLARED = TECH.browserPrefix.written
/** The ending that a new file of a drawing gets, and the one that only a file that is there can have. */
const END = TECH.drawing.written
const OTHER_END = TECH.drawing.read.find((end) => end !== END) ?? END

/** The key under which a word holds a key of the app. */
const under = (word: string, key: string): string => `${word}${key.slice(DECLARED.length)}`

const drawing = (name: string, id: string): ArchDocument => ({ ...diagram(name), id })
const textOf = (doc: ArchDocument): string => serializeDocument(doc, { compact: true })

/** What the other word holds of drawings: its kept drawing, the two rows of its recent diagrams and its previous drawing. */
const KEPT = drawing('Kept under the other word', 'd_other_kept')
const NEVER_SAVED = drawing('Never saved under the other word', 'd_other_unsaved')
const SAVED = drawing('Saved under the other word', 'd_other_saved')
const PREVIOUS = drawing('Previous under the other word', 'd_other_previous')
const OF_THE_OTHER_WORD = [KEPT, NEVER_SAVED, SAVED, PREVIOUS]

/** Every key of the other word, with what it holds: its drawings, and its list of opened files, which names a file of the saved one. */
const LAID: Record<string, string> = {
  [under(OTHER, AUTOSAVE_KEY)]: textOf(KEPT),
  [under(OTHER, AUTOSAVE_META_KEY)]: JSON.stringify({ dirty: true, withoutPictures: false, id: KEPT.id, rev: 'other-tab:1' }),
  [under(OTHER, RECENT_KEY)]: JSON.stringify([
    { id: NEVER_SAVED.id, name: NEVER_SAVED.name, unsaved: true, keptAt: 2000, key: under(OTHER, recentKey(NEVER_SAVED.id)) },
    { id: SAVED.id, name: SAVED.name, unsaved: false, keptAt: 1000, key: under(OTHER, recentKey(SAVED.id)) },
  ]),
  [under(OTHER, recentKey(NEVER_SAVED.id))]: textOf(NEVER_SAVED),
  [under(OTHER, recentKey(SAVED.id))]: textOf(SAVED),
  [under(OTHER, PREVIOUS_KEY)]: textOf(PREVIOUS),
  [under(OTHER, PREVIOUS_META_KEY)]: '{"unsaved":true}',
  [under(OTHER, OPENED_KEY)]: JSON.stringify([{ id: SAVED.id, name: SAVED.name, lives: 'file', place: `${SAVED.name}${OTHER_END}`, at: 1000 }]),
}

/** The keys that begin with the other word, each with what it holds now. */
const underTheOtherWord = (): Record<string, string> => Object.fromEntries(Object.entries(storageContents()).filter(([key]) => key.startsWith(OTHER)))

let toasts: ReturnType<typeof recordToasts>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  // What puts the browser on the newer word: one key of it.
  localStorage.setItem(under(IN_USE, browserKey('names')), 'on')
  for (const [key, value] of Object.entries(LAID)) localStorage.setItem(key, value)
  visit()
  fakeSamples.state = 'ok'
  toasts = recordToasts()
  initPersistence()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

const pause = () => vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)

/** "Open diagram" of a saved drawing in a browser that hands out no handle. */
const openSaved = (name: string): Promise<void> => openFromFile(jsonFile(`${name}${TECH.drawing.written}`, serializeDocument(diagram(name))))

/** What a page does by itself and at a person's act on a drawing of the word in use, each begun at a page's start. */
const MOMENTS: Array<[moment: string, comes: () => void | Promise<void>]> = [
  [
    'a page’s start',
    () => {
      expect(openDocument().name).toBe('Welcome example')
      expect(canReopenPrevious()).toBe(false)
    },
  ],
  [
    'a save',
    () => {
      edit('A change of mine')
      pause()
      expect(localStorage.getItem(under(IN_USE, AUTOSAVE_KEY))).toContain('A change of mine')
    },
  ],
  [
    'a new diagram',
    () => {
      edit('A change of mine')
      pause()
      startNewDocument()
      expect(listRecent().map((row) => row.name)).toEqual(['Welcome example'])
    },
  ],
  [
    'the list at its bound',
    async () => {
      // Each file puts the drawing before it away: the example, then six saved drawings, for five places.
      for (let nth = 1; nth <= RECENT_LIMIT + 2; nth++) await openSaved(`Saved ${nth}`)
      expect(listRecent().map((row) => row.name)).toEqual(['Saved 6', 'Saved 5', 'Saved 4', 'Saved 3', 'Saved 2'])
    },
  ],
  [
    'a browser that is full',
    () => {
      edit('Work from before the browser was full')
      pause()
      startNewDocument()
      edit('Work that was in hand as the browser filled')
      pause()
      fillStorage()
      startNewDocument()
      edit('Work in a full browser')
      pause()
      expect(listRecent()).toHaveLength(2)
    },
  ],
  [
    'two tabs',
    () => {
      edit('A change in this tab')
      pause()
      // Another tab has the same drawing under another name and writes the keys of the word in use.
      const theirs = { ...openDocument(), name: 'Named in the other tab' }
      otherTabWrites(under(IN_USE, AUTOSAVE_KEY), textOf(theirs))
      otherTabWrites(under(IN_USE, AUTOSAVE_META_KEY), JSON.stringify({ dirty: true, withoutPictures: false, id: theirs.id, rev: 'second-tab:1' }))
      // And the page is told of keys of the other word, each with the value that it has.
      for (const key of [AUTOSAVE_KEY, AUTOSAVE_META_KEY, RECENT_KEY]) otherTabWrites(under(OTHER, key), LAID[under(OTHER, key)])
      pause()
      expect(openDocument().name).toBe('Named in the other tab')
    },
  ],
  [
    'a removal of a row of this word',
    () => {
      edit('First drawing')
      pause()
      const first = openDocument().id
      startNewDocument()
      edit('Second drawing')
      pause()
      const second = openDocument().id
      startNewDocument()
      forgetRecent(first)
      openRecent(second)
      expect(openDocument().id).toBe(second)
      expect(listRecent()).toEqual([])
    },
  ],
  [
    'a Save to a file',
    async () => {
      const downloads = catchDownloads()
      edit('A change of mine')
      expect(await saveDocumentToFile()).toBe('downloaded')
      expect(downloads.map((download) => download.name)).toEqual([`${openDocument().name}${END}`])
    },
  ],
  [
    'a kept drawing that is put away with no room for two copies, where the word in use holds its two keys and no other',
    () => {
      edit('A change of mine')
      pause()
      const mine = openDocument().id
      // The one other key of the word in use goes: a choice that is the usual again.
      localStorage.removeItem(under(IN_USE, browserKey('names')))
      const size = storageContents()[under(IN_USE, AUTOSAVE_KEY)].length
      // Room for the drawing once more, not twice: the browser takes half of it more than it holds.
      const used = () => Object.values(storageContents()).reduce((sum, value) => sum + value.length, 0)
      const room = used() + size / 2
      fillStorage((key, value) => used() - (localStorage.getItem(key)?.length ?? 0) + value.length > room)
      startNewDocument()
      // The kept copy was moved: the word in use holds the drawing and its list, and its two keys are gone.
      const ofTheWordInUse = Object.keys(storageContents()).filter((key) => key.startsWith(IN_USE))
      expect(ofTheWordInUse.sort()).toEqual([under(IN_USE, RECENT_KEY), under(IN_USE, recentKey(mine))].sort())
    },
  ],
]

describe('a browser that holds keys of two words', () => {
  it.each(MOMENTS)('after %s every key of the other word holds what it held, and no answer of the list’s own names a drawing of it', async (_, comes) => {
    await comes()
    const ofTheOtherWord = (row: { id: string; name: string }): boolean => OF_THE_OTHER_WORD.some((doc) => doc.id === row.id || doc.name === row.name)
    expect(listRecent().filter(ofTheOtherWord)).toEqual([])
    for (const { id } of OF_THE_OTHER_WORD) {
      expect(hasRecent(id), id).toBe(false)
      expect(readRecent(id), id).toBeNull()
      expect(recentPicturesId(id), id).toBeNull()
      removeRecent(id)
    }
    expect(underTheOtherWord()).toEqual(LAID)
  })
})
