// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../store/docStore'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { initPersistence, openRecent, shutdownPersistence, startNewDocument } from './index'
import { keepRecentText, removeRecent } from './recent'
import { slotVersionOf } from './slot'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY } from './storage'
import { autosaved, diagram, edit, labels, openDocument, otherTabWrites, recentlyKept, recordToasts, storedRecent, visit } from './testing/app'

/**
 * Two tabs of one browser when its whole room is taken: five drawings that are in no file in the five places of
 * the recent diagrams and a sixth in the slot. Each tab's drawing needs a home, and no other drawing pays for it.
 * And one tab: a copy leaves the list as an older version of the drawing on the stage only where it is one.
 */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

let toasts: ReturnType<typeof recordToasts>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  visit()
  initPersistence()
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  vi.useRealTimers()
})

/** Long enough for this tab's autosave to write. */
const pause = (): void => void vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)

const DRAWINGS = ['Own 1', 'Own 2', 'Own 3', 'Own 4', 'Own 5', 'Shared']

/** Six drawings that are in no file, made one after the other: five in the places, "Shared" on the stage and in the slot. */
function sixDrawings(): void {
  for (const name of DRAWINGS) {
    startNewDocument()
    useDoc.getState().renameDocument(name)
    edit(`Drawn on ${name}`)
    pause()
  }
}

const listed = (name: string) => storedRecent().find((entry) => entry.name === name)!

/**
 * The other tab, which showed "Shared" too, chooses a drawing from its list. Its autosave then finds this tab's
 * drawing in the slot, moves it among the recent diagrams (a copy that is from the slot) and writes its own there.
 */
function otherTabGoesTo(name: string): void {
  otherTabTakesSlot(name, { fromSlot: true })
}

/**
 * The other tab, which showed "Shared" too, chooses a drawing from its list while this tab stays on "Shared": it
 * puts "Shared" away as the slot holds it, which says of the copy which version of the slot it is (`putAway` of
 * replace.ts), and writes its own drawing there.
 */
function otherTabLeavesSharedFor(name: string): void {
  otherTabTakesSlot(name, { slotVersion: slotVersionOf })
}

/** The other tab takes a drawing off the list, keeps the slot's copy of this tab's drawing among the recent diagrams and writes its own into the slot. */
function otherTabTakesSlot(name: string, keptAs: Parameters<typeof keepRecentText>[2]): void {
  const chosen = listed(name)
  const text = localStorage.getItem(chosen.key)!
  removeRecent(chosen.id)
  const mine = openDocument()
  keepRecentText(localStorage.getItem(AUTOSAVE_KEY)!, { id: mine.id, name: mine.name, unsaved: true }, keptAs)
  otherTabWrites(AUTOSAVE_KEY, text)
  otherTabWrites(AUTOSAVE_META_KEY, JSON.stringify({ dirty: true, withoutPictures: false, id: chosen.id, rev: 'tab-other:1' }))
}

describe('two tabs and six drawings that are in no file', () => {
  it('keeps all six when each tab went to another drawing through the list: the place of this tab’s own older copy is free before the other tab’s drawing takes one', () => {
    sixDrawings()
    openRecent(listed('Own 1').id)
    pause()
    otherTabGoesTo('Own 2')
    expect(storedRecent().map((entry) => entry.name).sort()).toEqual(['Own 1', 'Own 3', 'Own 4', 'Own 5', 'Shared'])

    edit('More on Own 1')
    pause()
    expect(toasts.matching(/had to make way|no room left/)).toEqual([])
    expect(storedRecent().map((entry) => entry.name).sort()).toEqual(['Own 2', 'Own 3', 'Own 4', 'Own 5', 'Shared'])
    expect(labels(autosaved()!)).toEqual(['Drawn on Own 1', 'More on Own 1'])
  })

  it('keeps all six when one tab went on through the list and the other draws on the drawing both showed: the copy the first put away is the very version this drawing was made from', () => {
    sixDrawings()
    otherTabLeavesSharedFor('Own 1')
    expect(storedRecent().map((entry) => entry.name).sort()).toEqual(['Own 2', 'Own 3', 'Own 4', 'Own 5', 'Shared'])

    edit('More on Shared')
    pause()
    expect(toasts.matching(/had to make way|no room left/)).toEqual([])
    expect(storedRecent().map((entry) => entry.name).sort()).toEqual(['Own 1', 'Own 2', 'Own 3', 'Own 4', 'Own 5'])
    expect(labels(autosaved()!)).toEqual(['Drawn on Shared', 'More on Shared'])
  })
})

describe('one tab, and a diagram that is loaded under the id of a copy on the list', () => {
  it('keeps the copy that was put away as the slot held it: what was loaded was made from no version of the slot', () => {
    startNewDocument()
    useDoc.getState().renameDocument('Mine')
    edit('An hour of work')
    pause()
    const mine = openDocument()
    // Another diagram and, before anything is written, the diagram this one began as: each put on the stage as the
    // examples are, with nobody asked first.
    useDoc.getState().setDocument(diagram('Another'))
    useDoc.getState().setDocument({ ...diagram('Mine'), id: mine.id })
    pause()
    expect(labels(recentlyKept('Mine')!)).toContain('An hour of work')
    expect(labels(autosaved()!)).not.toContain('An hour of work')
  })
})
