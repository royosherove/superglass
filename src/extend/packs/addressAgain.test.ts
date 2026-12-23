import { describe, expect, it } from 'vitest'
import type { PackFrom } from './manifest'
import { addressAgain, readPackFrom } from './origin'
import { ADDRESS_MOST, readPackAddresses } from './source'

/** The commit that was read, of this file's own: it stands in no address. */
const READ = '5eed0fab'.repeat(5)
const NOTE: PackFrom = { host: 'github.com', owner: 'tidewater-labs', repo: 'lantern-shapes', folder: '', asked: null, commit: READ, at: '2026-12-18T06:45:00.000Z' }

const partsNoted = ({ owner, repo, folder, asked }: PackFrom) => ({ owner, repo, folder, asked })

/** The four parts that an address names, as the reader of an install's addresses answers them; null where it refuses the text. */
function partsRead(address: string): ReturnType<typeof partsNoted> | null {
  const read = readPackAddresses([address])
  return 'refused' in read ? null : { owner: read.owner, repo: read.repo, folder: read.folders[0] ?? '', asked: read.ref }
}

describe('the address to write again for a pack that came from GitHub', () => {
  it.each<[string, Partial<PackFrom>, string]>([
    ['a repository alone', {}, 'tidewater-labs/lantern-shapes'],
    ['a folder', { folder: 'sets/harbour' }, 'tidewater-labs/lantern-shapes/sets/harbour'],
    ['a branch', { asked: 'next' }, 'tidewater-labs/lantern-shapes@next'],
    ['a folder and a tag that holds a slash', { folder: 'sets/harbour', asked: 'release/2.4' }, 'tidewater-labs/lantern-shapes/sets/harbour@release/2.4'],
    ['a thing asked that holds an @', { asked: 'crew@next' }, 'tidewater-labs/lantern-shapes@crew@next'],
    ['a branch whose name is 39 digits', { asked: 'a11ce5ed'.repeat(5).slice(1) }, `tidewater-labs/lantern-shapes@${'a11ce5ed'.repeat(5).slice(1)}`],
  ])('of a note of %s is read back as the same repository, folder and thing asked, without the commit that was read', (_, more, address) => {
    const note = { ...NOTE, ...more }
    expect(readPackFrom(note)).toEqual(note)
    expect(addressAgain(note)).toBe(address)
    expect(partsRead(address)).toEqual(partsNoted(note))
    expect(address).not.toContain(READ.slice(0, 7))
  })

  it.each([
    ['in lower case', 'a11ce5ed'.repeat(5)],
    ['in capitals', 'A11CE5ED'.repeat(5)],
    ['in both', 'A11ce5ED'.repeat(5)],
  ])('answers nothing where a commit is what was asked for, by its 40 digits %s: the same commit would come again', (_, asked) => {
    expect(partsRead(`tidewater-labs/lantern-shapes@${asked}`)?.asked).toBe(asked.toLowerCase())
    expect(addressAgain({ ...NOTE, asked })).toBeNull()
  })

  it('answers the longest chip, 300 letters, and nothing once a branch stands after it', () => {
    const longest = { ...NOTE, owner: 't'.repeat(39), repo: 'l'.repeat(100), folder: `${'s'.repeat(79)}/${'h'.repeat(79)}` }
    expect(readPackFrom(longest)).toEqual(longest)
    expect(addressAgain(longest)).toHaveLength(ADDRESS_MOST)
    expect(readPackFrom({ ...longest, asked: 'next' })).toEqual({ ...longest, asked: 'next' })
    expect(addressAgain({ ...longest, asked: 'next' })).toBeNull()
  })

  it('answers nothing for parts that an address would not read back the same', () => {
    expect(addressAgain({ ...NOTE, folder: '../sets' })).toBeNull()
    expect(addressAgain({ ...NOTE, repo: 'lantern-shapes.git' })).toBeNull()
  })
})

/** A generator of numbers from a seed, so the rows below draw the same notes at every run. */
function drawn(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 2 ** 32) * below)
  }
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

describe('2,000 notes drawn from a seed', () => {
  const next = drawn(20261223)
  const textOf = (most: number, signs: string): string => Array.from({ length: 1 + next(most) }, () => (LETTERS + signs)[next(LETTERS.length + signs.length)]).join('')
  const askedOf = (): string | null => [null, textOf(24, '.-_/+@'), Array.from({ length: 40 }, () => '0123456789abcdef'[next(16)]).join('')][next(3)]
  const notes = Array.from({ length: 2000 }, (): PackFrom => ({ ...NOTE, owner: textOf(39, '-_'), repo: textOf(60, '.-_'), folder: Array.from({ length: next(5) }, () => textOf(80, '.-_')).join('/'), asked: askedOf() }))
  const passed = notes.filter((note) => readPackFrom(note) !== null)

  it('every address that is answered reads back as the parts of its note, and nothing is answered only past the bound of an address and where a commit’s 40 digits were asked for', () => {
    const asksACommit = (note: PackFrom): boolean => /^[0-9a-f]{40}$/.test(note.asked ?? '')
    const answered = passed.filter((note) => addressAgain(note) !== null)
    for (const note of answered) expect(partsRead(addressAgain(note)!)).toEqual(partsNoted(note))
    for (const note of passed) {
      const written = `${note.owner}/${note.repo}${note.folder === '' ? '' : `/${note.folder}`}${note.asked === null ? '' : `@${note.asked}`}`
      expect([note, addressAgain(note)]).toEqual([note, written.length > ADDRESS_MOST || asksACommit(note) ? null : written])
    }
    expect([passed.length > 1000, answered.length > 800, passed.filter(asksACommit).length > 300]).toEqual([true, true, true])
  })
})
