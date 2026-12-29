import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EXTENSION_LIMITS, parseExtension, serializeExtension } from './format'
import type { Extension } from './format'
import { registerKind } from './kinds'
import type { Known } from './known'
import { MemoryShelf, nothingOn, Shelf } from './shelf'
import type { ShelfKeeper } from './shelf'
import { note, noteRow, noteWork } from './testKind'
import type { NoteContent } from './testKind'

/** The rules of a shelf that no page shows by itself: what a kind keeps for good, a merge, a file that is not read. */

let takeBack = () => {}
beforeEach(() => {
  takeBack = registerKind(noteRow, noteWork)
})
afterEach(() => takeBack())

const wordsOf = (extension: Extension | undefined): string | undefined => (extension?.content as NoteContent | undefined)?.words

describe('what a kind asked to be kept for good', () => {
  /** A note that keeps every wording it had, oldest first. */
  const remembering = () =>
    registerKind(noteRow, {
      ...noteWork,
      remembers: (was, before) => [...((was as string[] | undefined) ?? []), before.words],
    })

  it('is said by the kind at each change, and never taken from a caller', () => {
    takeBack()
    takeBack = remembering()
    const shelf = new MemoryShelf()
    // A first put changes nothing that was there: nothing is remembered, whatever the caller sent.
    expect(shelf.put({ ...note('x-a', 'A', 'one'), remembered: ['planted'] }, 'person', { accept: true })).toMatchObject({ ok: true })
    expect(shelf.read('x-a')).not.toHaveProperty('remembered')
    shelf.put({ ...note('x-a', 'A', 'two'), remembered: ['planted'] }, 'agent')
    shelf.put(note('x-a', 'A', 'three'), 'agent')
    expect(shelf.read('x-a')?.remembered).toEqual(['one', 'two'])
  })

  it('stays through "put back" and when the earlier states roll over', () => {
    takeBack()
    takeBack = remembering()
    const shelf = new MemoryShelf()
    for (const words of ['one', 'two', 'three', 'four', 'five', 'six']) shelf.put(note('x-a', 'A', words), 'person', { accept: true })
    // Three earlier states are kept of a note; the wordings of all five are remembered.
    expect(shelf.read('x-a')?.remembered).toEqual(['one', 'two', 'three', 'four', 'five'])
    const back = shelf.putBack('x-a')
    expect(back).toMatchObject({ ok: true, extension: { content: { words: 'five' }, remembered: ['one', 'two', 'three', 'four', 'five', 'six'] } })
    // Taken out and put back, it is what it was, with what it remembered.
    shelf.remove('x-a', 'person')
    expect(shelf.putBack('x-a')).toMatchObject({ ok: true, extension: { content: { words: 'five' }, remembered: ['one', 'two', 'three', 'four', 'five', 'six'] } })
  })

  it('is no part of an extension\'s size, is kept in its file and read back from it', () => {
    takeBack()
    takeBack = registerKind(noteRow, { ...noteWork, remembers: () => 'r'.repeat(EXTENSION_LIMITS.remembered - 2) })
    const shelf = new MemoryShelf()
    shelf.put(note('x-a', 'A', 'one'), 'person')
    expect(shelf.put(note('x-a', 'A', 'two'), 'person')).toMatchObject({ ok: true })
    const kept = shelf.read('x-a') as Extension
    expect(JSON.stringify(kept.remembered)).toHaveLength(EXTENSION_LIMITS.remembered)
    const text = serializeExtension(kept)
    expect(text.indexOf('"remembered"')).toBeGreaterThan(text.indexOf('"on"'))
    expect(text.indexOf('"remembered"')).toBeLessThan(text.indexOf('"content"'))
    expect(parseExtension(text, { kept: true })).toEqual({ ok: true, extension: kept, notes: [] })
    // What a caller sends of it is passed over without a word.
    expect(parseExtension(text)).toMatchObject({ ok: true, notes: [] })
    expect(parseExtension(text)).not.toHaveProperty('extension.remembered')
  })

  it('keeps what was remembered before where the kind answers more than may be kept, or nothing that can be written', () => {
    takeBack()
    let answer: unknown = ['first']
    takeBack = registerKind(noteRow, { ...noteWork, remembers: () => answer })
    const shelf = new MemoryShelf()
    shelf.put(note('x-a', 'A', 'one'), 'person')
    shelf.put(note('x-a', 'A', 'two'), 'person')
    answer = 'r'.repeat(EXTENSION_LIMITS.remembered)
    shelf.put(note('x-a', 'A', 'three'), 'person')
    expect(shelf.read('x-a')?.remembered).toEqual(['first'])
    answer = { self: null as unknown }
    ;(answer as { self: unknown }).self = answer
    shelf.put(note('x-a', 'A', 'four'), 'person')
    expect(shelf.read('x-a')?.remembered).toEqual(['first'])
    // A kept file that carries more than the bound does not pass the door.
    const tampered = serializeExtension({ ...(shelf.read('x-a') as Extension), remembered: 'r'.repeat(EXTENSION_LIMITS.remembered) })
    expect(parseExtension(tampered, { kept: true })).toEqual({
      ok: false,
      problems: ['"remembered" is what the kind asked to be kept for good, 20,000 characters of JSON at the most; it has 20,002.'],
    })
  })

  it('a kind that asks for nothing keeps nothing', () => {
    const shelf = new MemoryShelf()
    shelf.put(note('x-a', 'A', 'one'), 'person')
    shelf.put(note('x-a', 'A', 'two'), 'person')
    expect(shelf.read('x-a')).not.toHaveProperty('remembered')
    expect(serializeExtension(shelf.read('x-a') as Extension)).not.toContain('remembered')
  })
})

describe('an id that was taken out and is put anew', () => {
  /** A second kind for the tests: a note under another name. */
  const memo = (id: string, name: string, words: string) => ({ ...note(id, name, words), kind: 'memo' })
  let takeMemoBack = () => {}
  beforeEach(() => {
    takeMemoBack = registerKind({ ...noteRow, id: 'memo', name: 'Memo', plural: 'Memos' }, noteWork)
  })
  afterEach(() => takeMemoBack())

  it('begins anew when a person adds it: nothing of the earlier one is behind it, of its kind or of another', () => {
    for (const anew of [note('x-a', 'A', 'new'), memo('x-a', 'A', 'new')]) {
      const shelf = new MemoryShelf()
      shelf.put(note('x-a', 'A', 'old'), 'person', { accept: true })
      shelf.setState('x-a', { on: false }, 'person')
      shelf.remove('x-a', 'person')
      expect(shelf.takenOut().map((one) => one.id)).toEqual(['x-a'])
      expect(shelf.put(anew, 'person', { accept: true })).toMatchObject({ ok: true, what: 'accepted' })
      expect(shelf.list()).toMatchObject([{ id: 'x-a', canPutBack: false, canPutNewer: false }])
      expect(shelf.putBack('x-a')).toEqual({ ok: false, status: 409, error: 'Nothing to put back for "x-a".' })
      expect(shelf.read('x-a')).toMatchObject({ kind: anew.kind, on: true, content: { words: 'new' } })
      // From here its own changes are what it goes back to.
      shelf.put({ ...anew, content: { words: 'newer' } }, 'agent')
      expect(shelf.putBack('x-a')).toMatchObject({ ok: true, extension: { kind: anew.kind, content: { words: 'new' } } })
    }
  })

  it('an offer there takes nothing away: what was taken out is still a person\'s to put back', () => {
    const shelf = new MemoryShelf()
    shelf.put(note('x-a', 'A', 'mine'), 'person', { accept: true })
    shelf.remove('x-a', 'agent')
    expect(shelf.put(note('x-a', 'A', 'offered'), 'agent')).toMatchObject({ ok: true, what: 'offered' })
    expect(shelf.putBack('x-a')).toMatchObject({ ok: true, what: 'back', extension: { accepted: true, content: { words: 'mine' } } })
    // And the offer it replaced is one step ahead.
    expect(shelf.list()).toMatchObject([{ id: 'x-a', canPutNewer: true }])
  })
})

describe('what a greyed button of a row says', () => {
  it('is the refusal of the step without the id', () => {
    expect(nothingOn('behind')).toBe('Nothing to put back.')
    expect(nothingOn('ahead')).toBe('Nothing newer to bring back.')
    expect(nothingOn('behind', 'x-costs')).toBe('Nothing to put back for "x-costs".')
    expect(nothingOn('behind', `x\u001b[2J\n${'m'.repeat(100_000)}`)).toBe(`Nothing to put back for "x\\u001b[2J\\n${'m'.repeat(54)}…".`)
    const shelf = new MemoryShelf()
    shelf.put(note('x-a', 'A', 'one'), 'person', { accept: true })
    expect(shelf.putBack('x-a')).toMatchObject({ error: nothingOn('behind', 'x-a') })
    expect(shelf.putNewer('x-a')).toMatchObject({ error: nothingOn('ahead', 'x-a') })
  })
})

describe('a put that says "merge"', () => {
  it('lays what was sent over what is kept where the kind can, through the door again', () => {
    takeBack()
    takeBack = registerKind(noteRow, { ...noteWork, merges: (kept, sent) => ({ words: `${kept.words} ${sent.words}` }) })
    const shelf = new MemoryShelf()
    shelf.put(note('x-a', 'A', 'one'), 'person', { accept: true })
    expect(shelf.put(note('x-a', 'A', 'two'), 'agent', { merge: true })).toMatchObject({ ok: true, what: 'changed', extension: { content: { words: 'one two' } } })
    // A first put has nothing to be laid over.
    expect(shelf.put(note('x-b', 'B', 'new'), 'agent', { merge: true })).toMatchObject({ ok: true, what: 'offered', extension: { content: { words: 'new' } } })
    // What the two come to must pass the door as anything does: forty characters are the most a note says.
    const long = shelf.put(note('x-a', 'A', 'w'.repeat(36)), 'agent', { merge: true })
    expect(long).toEqual({ ok: false, status: 422, error: 'This extension was not taken: it has 1 fault.', problems: ['"content.words" must be a text of 1 to 40 characters.'] })
    expect(wordsOf(shelf.read('x-a'))).toBe('one two')
  })

  it('is put whole where the kind merges nothing', () => {
    const shelf = new MemoryShelf()
    shelf.put(note('x-a', 'A', 'one'), 'person', { accept: true })
    expect(shelf.put(note('x-a', 'A', 'two'), 'agent', { merge: true })).toMatchObject({ ok: true, what: 'changed', extension: { content: { words: 'two' } } })
  })
})

describe('what the door refuses by its length', () => {
  it('is answered 413 with the faults, and anything else 422', () => {
    const shelf = new MemoryShelf()
    const tooLong = shelf.put({ ...note('x-a', 'A', 'one'), content: { words: 'w'.repeat(EXTENSION_LIMITS.other) } }, 'agent')
    expect(tooLong).toMatchObject({ ok: false, status: 413, error: 'This extension was not taken: it has 1 fault.' })
    expect((tooLong as { problems: string[] }).problems[0]).toMatch(/^This note is 20,\d{3} characters long; 20,000 is the most one may be\.$/)
    expect(shelf.put({ ...note('x-a', 'A', 'one'), name: '' }, 'agent')).toMatchObject({ ok: false, status: 422 })
    expect(shelf.list()).toEqual([])
  })
})

describe('what the door refuses with more faults than it lists', () => {
  it('is said with the number of its faults, not of the lines: twelve are listed, then how many more', () => {
    const content = Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`k${i}`, 1]))
    const refused = new MemoryShelf().put({ ...note('x-a', 'A', 'one'), content }, 'agent')
    expect(refused).toMatchObject({ ok: false, status: 422, error: 'This extension was not taken: it has 25 faults.' })
    const { problems } = refused as { problems: string[] }
    expect(problems).toHaveLength(13)
    expect(problems[12]).toBe('and 13 more.')
  })
})

describe('over a keeper that lists something the door does not read', () => {
  /** A keeper for the test: one file that a person laid by hand and that is no extension, and what the shelf writes. */
  function keeperWithAnUnreadFile(): ShelfKeeper & { mosts: number[] } {
    const present = new Map<string, Extension>()
    const mosts: number[] = []
    const unread: Known = { id: 'x-broken', extension: null, fault: 'This is not an extension: the text is not JSON.' }
    return {
      mosts,
      during: (_id, step) => step(),
      entries: () => [...[...present.values()].map((extension) => ({ id: extension.id, extension })), unread],
      read: (id) => present.get(id),
      write: (extension) => {
        present.set(extension.id, extension)
        return null
      },
      remove: (id) => {
        present.delete(id)
        return null
      },
      stillHolds: () => true,
      remember: () => ({ name: 'kept' }),
      liesBefore: () => false,
      trim: (_pile, _id, most) => void mosts.push(most),
      newest: () => ({ state: undefined, names: [] }),
      drop: () => {},
      remembered: () => [],
      forget: () => {},
    }
  }

  it('lists it with its fault, never replaces it, and counts it as no extension', () => {
    const keeper = keeperWithAnUnreadFile()
    const shelf = new Shelf(keeper, 'workspace')
    expect(shelf.list()).toEqual([{ id: 'x-broken', extension: null, fault: 'This is not an extension: the text is not JSON.' }])
    expect(shelf.put(note('x-broken', 'Mended', 'one'), 'agent')).toEqual({
      ok: false,
      status: 409,
      error: '"x-broken" is kept here as a file that this app does not read: This is not an extension: the text is not JSON. Mend that file or remove it, then send this again.',
    })
    expect(shelf.remove('x-broken', 'person')).toEqual({ ok: false, status: 404, error: 'There is no extension "x-broken". Extensions: none.' })
    // Forty that are read are the most; the one that is not read takes no place among them.
    for (let i = 0; i < EXTENSION_LIMITS.extensions; i += 1) expect(shelf.put(note(`x-n${i}`, `N${i}`, 'w'), 'agent').ok).toBe(true)
    expect(shelf.put(note('x-one-more', 'More', 'w'), 'agent')).toEqual({ ok: false, status: 409, error: 'This workspace holds 40 extensions, the most there can be. Take one out first.' })
  })

  it('tells its keeper to keep as many earlier states as the kind says', () => {
    const keeper = keeperWithAnUnreadFile()
    const shelf = new Shelf(keeper, 'workspace')
    shelf.put(note('x-a', 'A', 'one'), 'person', { accept: true })
    shelf.put(note('x-a', 'A', 'two'), 'person')
    shelf.setState('x-a', { on: false }, 'person')
    shelf.remove('x-a', 'person')
    expect(noteRow.keeps).toBe(3)
    expect(keeper.mosts).toEqual([3, 3, 3])
  })
})

describe('an id that is taken outside the shelf', () => {
  it('is asked before a state becomes the present one by a put or a switch, and what is refused leaves the state and both piles as they were; a put back and a newer are not asked', () => {
    let taken: string | null = null
    const asked: string[] = []
    const shelf = new MemoryShelf({
      elsewhere: (next) => {
        asked.push(wordsOf(next) ?? '')
        return taken
      },
    })
    shelf.put(note('x-a', 'A', 'one'), 'person', { accept: true })
    shelf.put(note('x-a', 'A', 'two'), 'person')
    taken = 'Something else goes by "x-a". Choose another id.'
    const refused = { ok: false, status: 422, error: 'This extension was not taken: it has 1 fault.', problems: [taken] }
    expect(shelf.put(note('x-a', 'A', 'three'), 'agent')).toEqual(refused)
    expect(shelf.put(note('x-a', 'A', 'three'), 'agent', { merge: true })).toEqual(refused)
    expect(shelf.setState('x-a', { on: false }, 'person')).toEqual(refused)
    expect(shelf.read('x-a')).toMatchObject({ on: true, content: { words: 'two' } })
    // The id was the shelf's own while the states lay on its piles.
    expect(shelf.putBack('x-a')).toMatchObject({ ok: true, what: 'back' })
    expect(wordsOf(shelf.read('x-a'))).toBe('one')
    expect(shelf.putNewer('x-a')).toMatchObject({ ok: true, what: 'newer' })
    expect(wordsOf(shelf.read('x-a'))).toBe('two')
    expect(asked).toEqual(['one', 'two', 'three', 'three', 'two'])
  })

  it('is not asked of a new id that the shelf has no room for, nor of what does not pass the door', () => {
    const asked: string[] = []
    const shelf = new MemoryShelf({
      elsewhere: (next) => {
        asked.push(next.id)
        return null
      },
    })
    for (let i = 0; i < EXTENSION_LIMITS.extensions; i += 1) shelf.put(note(`x-n${i}`, `N${i}`, 'w'), 'agent')
    asked.length = 0
    expect(shelf.put(note('x-one-more', 'More', 'w'), 'agent')).toMatchObject({ ok: false, status: 409 })
    expect(shelf.put({ ...note('x-n0', 'N0', 'w'), kind: 'no such kind' }, 'agent')).toMatchObject({ ok: false, status: 422 })
    expect(asked).toEqual([])
  })
})
