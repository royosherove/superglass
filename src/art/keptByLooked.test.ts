import { describe, expect, it, vi } from 'vitest'
import { keptByLooked } from './keptByLooked'
import { unitsLookedAt } from './testing/lookedAt'

/*
 * Answers kept by the letters they were read off: which address finds a kept answer, what the table holds
 * itself, and its bounds.
 */

/** A reading for the rows: it walks from where the body begins to its first "." or to its end, and answers what it walked over. */
const toTheDot = (address: string, from: number, base64: boolean) => {
  const dot = address.indexOf('.', from)
  const to = dot < 0 ? address.length : dot + 1
  return { answer: `${base64 ? 'as base64 ' : ''}${address.slice(from, to)}`, looked: to - from }
}
/** A table of the rows. `point`: where its sums are reckoned; the table draws its own where none is named. */
function table(bounds: { addresses?: number; counted?: number; letters?: number } = {}, point?: number) {
  const read = vi.fn(toTheDot)
  return { read, of: keptByLooked(read, { addresses: 100, counted: 100_000_000, letters: 100_000_000, ...bounds }, (address) => address.length, point) }
}
const HIGH_AND_LOW = String.fromCodePoint(0x1f600)

describe('what is read off the letters of an address, kept by those letters', () => {
  it('is read once, and found again by the same text and by another text of the same letters', () => {
    const { read, of } = table()
    const address = `data:,gate.${'A'.repeat(40)}`
    expect([of(address, 6, false), of(address, 6, false), of(`${address.slice(0, 30)}${address.slice(30)}`, 6, false)]).toEqual(['gate.', 'gate.', 'gate.'])
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('two addresses of one length that differ in one letter of what was walked over are each read', () => {
    const { read, of } = table()
    expect([of('data:,gate.AAAA', 6, false), of('data:,gave.AAAA', 6, false), of('data:,gate.AAAA', 6, false)]).toEqual(['gate.', 'gave.', 'gate.'])
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('two addresses of one length that hold the same letters where the reading walked share its answer, which is what each says read alone', () => {
    const { read, of } = table()
    const [one, other] = ['data:,gate.AAAA', 'data:,gate.ZZZZ']
    expect([of(one, 6, false), of(other, 6, false)]).toEqual([toTheDot(one, 6, false).answer, toTheDot(other, 6, false).answer])
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('an address of another length, one read from another place and one read another way are each read', () => {
    const { read, of } = table()
    expect([of('data:,gate.AAAA', 6, false), of('data:,gate.AAAAA', 6, false), of('data:,gate.AAAA', 7, false), of('data:,gate.AAAA', 6, true)]).toEqual(['gate.', 'gate.', 'ate.', 'as base64 gate.'])
    expect(read).toHaveBeenCalledTimes(4)
  })

  it('an address that ends where another goes on is read itself: where it ends is its length', () => {
    const { read, of } = table()
    expect([of('data:,gate', 6, false), of('data:,gates', 6, false)]).toEqual(['gate', 'gates'])
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('holds the letters that were walked over and none that follow them', () => {
    const { of } = table()
    of(`data:,gate.${'A'.repeat(2_000_000)}`, 6, false)
    of(`data:,yard.${'B'.repeat(3_000_000)}`, 6, false)
    expect(of.holds()).toEqual({ addresses: 2, counted: 5_000_022, letters: 10 })
  })

  it('finds an answer again that was read off more letters than are written anew at once, a letter of two halves among them', () => {
    const { read, of } = table()
    const walked = `${'A'.repeat(4_095)}${HIGH_AND_LOW}${'B'.repeat(9_000)}.`
    const address = `data:,${walked}${'C'.repeat(50)}`
    expect(of(address, 6, false)).toBe(walked)
    expect(of(`data:,${walked}${'D'.repeat(50)}`, 6, false)).toBe(walked)
    expect(of(`data:,${walked.replace(HIGH_AND_LOW, String.fromCodePoint(0x1f601))}${'C'.repeat(50)}`, 6, false)).not.toBe(walked)
    expect(read).toHaveBeenCalledTimes(2)
    expect(of.holds().letters).toBe(2 * walked.length)
  })

  it('keeps an address whose body is nothing, and one that is asked from past its end', () => {
    const { read, of } = table()
    expect([of('data:,', 6, false), of('data:,', 6, false), of('data:,', 9, false), of('data:,', 9, false)]).toEqual(['', '', '', ''])
    expect(read).toHaveBeenCalledTimes(2)
    expect(of.holds().letters).toBe(0)
  })

  it('past its bound of answers the one that was asked for longest ago goes, and is read again', () => {
    const { read, of } = table({ addresses: 2, counted: 100_000_000 })
    for (const address of ['data:,a.', 'data:,b.', 'data:,a.', 'data:,c.']) of(address, 6, false)
    expect(of.holds()).toEqual({ addresses: 2, counted: 16, letters: 4 })
    of('data:,a.', 6, false)
    expect(read).toHaveBeenCalledTimes(3)
    of('data:,b.', 6, false)
    expect(read).toHaveBeenCalledTimes(4)
  })

  it('past its bound of what the addresses count together the one that was asked for longest ago goes', () => {
    const { of } = table({ addresses: 100, counted: 20 })
    for (const address of ['data:,a.', 'data:,b.', 'data:,c.']) of(address, 6, false)
    expect(of.holds()).toEqual({ addresses: 2, counted: 16, letters: 4 })
  })

  it('past its bound of letters the answer that was asked for longest ago goes, and an answer of more letters than the bound is kept by nothing', () => {
    const { read, of } = table({ letters: 10 })
    for (const address of ['data:,aaaa.', 'data:,bbbb.', 'data:,cccc.']) of(address, 6, false)
    expect(of.holds()).toEqual({ addresses: 2, counted: 22, letters: 10 })
    expect([of('data:,more than ten.', 6, false), of('data:,more than ten.', 6, false)]).toEqual(['more than ten.', 'more than ten.'])
    expect(read).toHaveBeenCalledTimes(5)
    expect(of.holds()).toEqual({ addresses: 2, counted: 22, letters: 10 })
  })

  it('counts an address once that is asked a second way', () => {
    const { of } = table()
    expect([of('data:,gate.AAAA', 6, true), of('data:,gate.AAAA', 6, false, true)]).toEqual(['as base64 gate.', 'gate.'])
    expect(of.holds()).toEqual({ addresses: 2, counted: 15, letters: 10 })
  })

  it('lets every answer go where it is emptied', () => {
    const { read, of } = table()
    of('data:,gate.', 6, false)
    of.empty()
    expect(of.holds()).toEqual({ addresses: 0, counted: 0, letters: 0 })
    of('data:,gate.', 6, false)
    expect(read).toHaveBeenCalledTimes(2)
  })
})

describe('an asking beside kept answers of its length, by the letters it looks at', () => {
  /** Where the sums of these rows are reckoned: a table draws its own point, at which two sums agree once in a great while. */
  const POINT = 48_271
  const MANY = 1_024

  it('walks the address once and compares the letters of the one answer it finds, of 1,024 that are alike but for their last letters', () => {
    const { read, of } = table({ addresses: MANY }, POINT)
    const address = (last: string): string => `data:,${'A'.repeat(300)}${last}.${'B'.repeat(20)}`
    const addresses = Array.from({ length: MANY }, (_, n) => address(String(n).padStart(4, '0')))
    for (const one of addresses) of(one, 6, false)
    const walked = 305
    // The first walk after an answer was kept sums the letters of that answer too.
    expect(unitsLookedAt(() => of(addresses[0], 6, false))).toBe(3 * walked)
    for (const n of [0, 511, MANY - 1]) expect(unitsLookedAt(() => expect(of(addresses[n], 6, false)).toBe(addresses[n].slice(6, 6 + walked)))).toBe(2 * walked)
    expect(read).toHaveBeenCalledTimes(MANY)
    // One that is new: walked once, compared with none, and read.
    expect(unitsLookedAt(() => of(address('zzzz'), 6, false))).toBe(2 * walked)
    expect(read).toHaveBeenCalledTimes(MANY + 1)
  })

  it('finds answers of one length that were read off different counts of letters in one walk of the address', () => {
    const { read, of } = table({ addresses: MANY }, POINT)
    const addresses = Array.from({ length: MANY }, (_, n) => `data:,${'A'.repeat(n + 1)}.${'B'.repeat(MANY - n)}`)
    for (const one of addresses) of(one, 6, false)
    // The first walk sums the answer that was kept last, the longest; it ends where the answer is found.
    expect(unitsLookedAt(() => of(addresses[0], 6, false))).toBe(MANY + 1 + 2 * 2)
    for (const n of [0, 511, MANY - 1]) expect(unitsLookedAt(() => expect(of(addresses[n], 6, false)).toBe(`${'A'.repeat(n + 1)}.`))).toBe(2 * (n + 2))
    expect(read).toHaveBeenCalledTimes(MANY)
  })

  it('tells answers apart by their letters where their sums agree', () => {
    // At the point one a sum is its letters added up: every order of the same letters has the same.
    const { read, of } = table({}, 1)
    const bodies = ['gate.', 'gaet.', 'teag.', 'aegt.', 'etag.', 'tega.', 'agte.']
    const addresses = bodies.map((body) => `data:,${body}AAAA`)
    expect(addresses.map((one) => of(one, 6, false))).toEqual(bodies)
    expect(addresses.map((one) => of(one, 6, false))).toEqual(bodies)
    expect(read).toHaveBeenCalledTimes(bodies.length)
  })

  it('compares a few answers of one length as they are, with no walk', () => {
    const { read, of } = table({}, POINT)
    const addresses = ['data:,gate.AAAA', 'data:,gave.AAAA', 'data:,game.AAAA', 'data:,gale.AAAA']
    for (const one of addresses) of(one, 6, false)
    expect(unitsLookedAt(() => expect(of(addresses[0], 6, false)).toBe('gate.'))).toBe(5)
    expect(read).toHaveBeenCalledTimes(4)
  })

  it('finds every answer again after the ones that were asked for longest ago went, and reads those again', () => {
    const { read, of } = table({ addresses: 8 }, POINT)
    const addresses = Array.from({ length: 12 }, (_, n) => `data:,${'A'.repeat(1 + (n % 3))}${n % 10}.${'B'.repeat(9 - (n % 3))}`)
    for (const one of addresses) of(one, 6, false)
    expect(of.holds().addresses).toBe(8)
    for (const one of addresses.slice(4)) of(one, 6, false)
    expect(read).toHaveBeenCalledTimes(12)
    expect(addresses.slice(0, 4).map((one) => of(one, 6, false))).toEqual(addresses.slice(0, 4).map((one) => toTheDot(one, 6, false).answer))
    expect(read).toHaveBeenCalledTimes(16)
    expect(of.holds()).toEqual({ addresses: 8, counted: 8 * addresses[0].length, letters: addresses.slice(8).concat(addresses.slice(0, 4)).reduce((sum, one) => sum + toTheDot(one, 6, false).looked, 0) })
  })
})
