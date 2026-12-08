// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { keepRecent, listRecent, RECENT_LIMIT, setRecentStorage, takesNoPlace } from './recent'
import { diagram } from './testing/app'

/**
 * The list never gives up work that was never saved, and a diagram that is open in a tab takes
 * none of its places: a switch between tabs must never bring a message that a copy is gone.
 */

beforeEach(() => {
  localStorage.clear()
  setRecentStorage(true)
})

afterEach(() => takesNoPlace(null))

const names = (): string[] => listRecent().map((kept) => kept.name)
const many = (word: string, count: number): string[] => Array.from({ length: count }, (_, index) => `${word} ${index + 1}`)
/** Puts a diagram of that name away; `unsaved`: with work that was never saved. */
const putAway = (name: string, unsaved: boolean) => keepRecent(diagram(name), unsaved)

describe('a list whose every place holds work that was never saved', () => {
  it('grows past its places: the sixth, seventh and eighth are kept in the browser, and none of the first five leaves', () => {
    const work = many('Work', RECENT_LIMIT + 3)
    for (const name of work) expect(putAway(name, true)).toEqual({ kept: 'stored', apart: [] })

    expect(names()).toEqual([...work].reverse())
    expect(listRecent().every((kept) => kept.where === 'stored' && kept.unsaved)).toBe(true)
  })

  it('outlives the page as it grew', () => {
    const work = many('Work', RECENT_LIMIT + 2)
    for (const name of work) putAway(name, true)
    // A new page: what was in memory is forgotten, what the browser stored is read again.
    setRecentStorage(true)

    expect(names()).toEqual([...work].reverse())
  })
})

describe('what makes way when the list is over its places', () => {
  it('is what can be had again, the oldest first, and never work that was never saved, however old', () => {
    putAway('Old work', true)
    putAway('Example as it came', false)
    for (const name of many('Work', RECENT_LIMIT - 1)) putAway(name, true)

    expect(names()).toEqual([...many('Work', RECENT_LIMIT - 1).reverse(), 'Old work'])
  })
})

describe('a diagram that is open in a tab', () => {
  const inTabs = new Set<string>()
  /** Puts away a diagram that keeps its tab, as a switch between tabs does. */
  const leaveInItsTab = (name: string, unsaved: boolean): void => {
    const doc = diagram(name)
    inTabs.add(doc.id)
    keepRecent(doc, unsaved)
  }

  beforeEach(() => {
    inTabs.clear()
    takesNoPlace((id) => inTabs.has(id))
  })

  it('takes none of the places: five put-away diagrams that can be had again all stay while six tabs come and go', () => {
    const putAwayBefore = many('Looked at', RECENT_LIMIT)
    for (const name of putAwayBefore) putAway(name, false)
    for (const name of many('In a tab', 6)) leaveInItsTab(name, false)

    expect(names()).toEqual([...many('In a tab', 6).reverse(), ...[...putAwayBefore].reverse()])
  })

  it('never makes way, with or without changes, for a diagram that is put away', () => {
    for (const name of many('In a tab', 3)) leaveInItsTab(name, false)
    for (const name of many('Looked at', RECENT_LIMIT + 1)) putAway(name, false)

    expect(names().filter((name) => name.startsWith('In a tab'))).toHaveLength(3)
    // The put-away ones keep to the places: the oldest of them made way for the sixth.
    expect(names().filter((name) => name.startsWith('Looked at'))).toEqual(many('Looked at', RECENT_LIMIT + 1).slice(1).reverse())
  })

  it('takes a place once its tab is closed, and nothing leaves at the closing', () => {
    for (const name of many('Looked at', RECENT_LIMIT)) putAway(name, false)
    leaveInItsTab('In a tab', false)
    inTabs.clear()

    expect(names()).toHaveLength(RECENT_LIMIT + 1)
  })
})
