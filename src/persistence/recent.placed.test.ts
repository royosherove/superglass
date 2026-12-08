// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { noteFile, noteWorkspaceDiagram, noteWorkspaceLeft } from './opened'
import { keepRecent, listRecent, RECENT_LIMIT, setRecentStorage } from './recent'
import { diagram } from './testing/app'

/**
 * Who makes way among the recent diagrams when one of them is a copy of a diagram that a place still holds (the
 * workspace, a file the browser can read again): a person's only copy of a diagram is the last thing the list
 * gives up, and never for such a copy.
 */

beforeEach(() => {
  localStorage.clear()
  setRecentStorage(true)
})

const OWN = ['One of mine', 'Two of mine', 'Three of mine', 'Four of mine', 'Five of mine']

/** A drawing that is in no file, put away with work that was never saved. */
const putAwayOwn = (name: string): void => void keepRecent(diagram(name), true)

const names = (): string[] => listRecent().map((kept) => kept.name)

/** Says where a diagram lives, as the app does when it is opened there. */
type Holds = (doc: ArchDocument) => void

const inTheWorkspace: Holds = (doc) => {
  noteWorkspaceDiagram(doc.id, doc.name, 'plan', () => undefined)
  noteWorkspaceLeft()
}
const inAFileWithAHandle: Holds = (doc) => noteFile(doc.id, doc.name, 'plan.superglass.json', true)

describe.each([
  ['the workspace', inTheWorkspace],
  ['a file the browser can read again', inAFileWithAHandle],
])('a copy of a diagram that %s still holds', (_place, holds) => {
  /** A diagram that lives in the place, as it is about to be put away. */
  function held(): ArchDocument {
    const doc = diagram('Held in a place')
    holds(doc)
    return doc
  }

  it('stays, with the change its place never took, when one more drawing that is in no file is put away: the list grows', () => {
    putAwayOwn(OWN[0])
    keepRecent(held(), true)
    for (const name of OWN.slice(1, 4)) putAwayOwn(name)
    expect(listRecent()).toHaveLength(RECENT_LIMIT)

    expect(keepRecent(diagram(OWN[4]), true)).toEqual({ kept: 'stored', apart: [] })
    expect(names()).toHaveLength(RECENT_LIMIT + 1)
    expect(names()).toEqual(expect.arrayContaining([...OWN, 'Held in a place']))
  })

  it('takes no place from a drawing that is in no file: with every place taken it is kept beyond them, in the browser, and nothing is given up', () => {
    for (const name of OWN) putAwayOwn(name)
    const copy = held()

    expect(keepRecent(copy, true)).toEqual({ kept: 'stored', apart: [] })
    expect(names()).toEqual(expect.arrayContaining(OWN))
    expect(listRecent().find((kept) => kept.id === copy.id)?.where).toBe('stored')
  })

  it('is left off the list, with nothing unsaved in it, when every place holds a drawing that is in no file', () => {
    for (const name of OWN) putAwayOwn(name)

    expect(keepRecent(held(), false)).toEqual({ kept: null, apart: [] })
    expect(names()).toEqual([...OWN].reverse())
  })
})
