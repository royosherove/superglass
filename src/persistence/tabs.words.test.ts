// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serializeDocument } from '../model/validate'
import { TECH } from '../name.mjs'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { initPersistence, shutdownPersistence, startNewDocument } from './index'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY, browserKey, RECENT_KEY, recentKey, TAB_KEY } from './storage'
import { edit, fakeSamples, labels, openDocument, otherTabWrites, recordToasts, showPage, visit } from './testing/app'

/*
 * A browser whose keys begin with a word of the declaration that is not the one written: a page keeps its
 * drawing under that word's keys, and follows another tab that writes them. The two words are taken from the
 * declaration, so these rows hold whichever of them is written.
 */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/** What a key of the app begins with as it is declared, and under the first other word that is read. */
const WRITTEN = TECH.browserPrefix.written
const OTHER = TECH.browserPrefix.read.find((prefix) => prefix !== WRITTEN) ?? WRITTEN

/** The key under which a browser of the other word holds a key of the app. */
const underOther = (key: string): string => `${OTHER}${key.slice(WRITTEN.length)}`

/** The keys that either storage holds under the word that is written. */
const underWritten = (): string[] => [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((key) => key.startsWith(WRITTEN))

let toasts: ReturnType<typeof recordToasts>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  // What makes it a browser of the other word: one key of that word, and none of the word that is written.
  localStorage.setItem(underOther(browserKey('names')), 'on')
  visit()
  fakeSamples.state = 'ok'
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

const pause = () => vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)

describe('a browser of the word that is not written', () => {
  it('a tab with nothing of its own to write follows a tab that writes that word’s keys, as two tabs do', () => {
    initPersistence()
    edit('TAB A one')
    pause()
    const mine = openDocument()

    // Tab B restored the same diagram and gave it another name: it writes the keys of the word that this browser is on.
    const theirs = { ...mine, name: 'Named in tab B' }
    otherTabWrites(underOther(AUTOSAVE_KEY), serializeDocument(theirs, { compact: true }))
    otherTabWrites(underOther(AUTOSAVE_META_KEY), JSON.stringify({ dirty: true, withoutPictures: false, id: theirs.id, rev: 'tab-b:1' }))

    expect(openDocument().name).toBe('Named in tab B')
    expect(labels()).toContain('TAB A one')
    expect(toasts.all).toEqual([])
    pause()
    expect(JSON.parse(localStorage.getItem(underOther(AUTOSAVE_META_KEY)) ?? '{}')).toMatchObject({ id: mine.id, rev: 'tab-b:1' })
    expect(underWritten()).toEqual([])
  })

  it('what a page keeps there lies under that word: the slot, its facts, the index and the tab’s own key', () => {
    initPersistence()
    edit('A change of mine')
    pause()
    const first = openDocument()
    startNewDocument()
    edit('Another change')
    pause()

    expect(localStorage.getItem(underOther(AUTOSAVE_KEY))).toContain('Another change')
    expect(JSON.parse(localStorage.getItem(underOther(AUTOSAVE_META_KEY)) ?? '{}')).toMatchObject({ id: openDocument().id, dirty: true })
    expect(sessionStorage.getItem(underOther(TAB_KEY))).toBe(openDocument().id)
    // The drawing that was put away: its row names the key under which its text lies.
    const rows = JSON.parse(localStorage.getItem(underOther(RECENT_KEY)) ?? '[]') as { id: string; key: string }[]
    expect(rows.map((row) => [row.id, row.key])).toEqual([[first.id, underOther(recentKey(first.id))]])
    expect(localStorage.getItem(underOther(recentKey(first.id)))).toContain('A change of mine')
    expect(underWritten()).toEqual([])
  })
})
