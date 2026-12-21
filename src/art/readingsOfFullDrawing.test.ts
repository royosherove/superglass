import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FILE_LIMITS } from '../files/limits'
import { brokenAddress } from './imageText'
import { forgetPhotoHeads, KEPT_HEADS, photoHeadsKept, photoLettersKept } from './photoSize'
import { readerAsked } from './testing/readerAsked'

vi.mock('../files/pictureSize', async () => (await import('./testing/readerAsked')).countedReader())

/*
 * The readings of the largest drawing that a file holds, each address asked both ways and read to its end both
 * ways: the table keeps them all together, and no more letters than its bound. The rows count the readings.
 */

/** A word of base64 that a tab breaks: the body behind it is asked as base64 and, where that says no size, as it is written out. */
const BROKEN_WORD = `data:image/avif;ba${String.fromCodePoint(9)}se64,`
/** Four blanks before the kind of a first box: a file of boxes as it is written out, whose first box says more bytes than follow. */
const BOXES_AS_WRITTEN = '    ftyp'
/** The same kind once more behind it, in base64: with the blanks passed over, a file of boxes as base64 too, its first box as long. */
const BOXES_AS_BASE64 = btoa('Aft') + btoa('ypA')

/** An address of so many letters whose body reads as a file of boxes both ways and says no size either way; `n` tells it from the others. */
const askedBothWays = (n: number, letters: number): string => {
  const begins = `${BROKEN_WORD}${BOXES_AS_WRITTEN}${BOXES_AS_BASE64}${String(n).padStart(8, 'A')}`
  return `${begins}${'QUJD'.repeat(Math.ceil((letters - begins.length) / 4)).slice(0, letters - begins.length)}`
}

/** As many such pictures of one length as have together the letters that a file may hold in bytes. */
const FILL = 32
const picturesOfOneLength = (many: number): string[] => Array.from({ length: many }, (_, n) => askedBothWays(n, FILE_LIMITS.file / FILL))

beforeEach(() => {
  forgetPhotoHeads()
  readerAsked.times = 0
})

describe('the readings of a drawing whose pictures fill a file', () => {
  it('are all found again in a second round, where every address is asked both ways and read to its end both ways', () => {
    const pictures = picturesOfOneLength(FILL)
    expect(pictures.reduce((sum, address) => sum + address.length, 0)).toBe(FILE_LIMITS.file)
    expect(pictures.map(brokenAddress)).toEqual(pictures.map(() => null))
    expect(readerAsked.times).toBe(2 * FILL)
    // Both ways were read far: the table holds more letters than the file does.
    expect(photoLettersKept()).toBeGreaterThan(FILE_LIMITS.file)
    expect(photoHeadsKept().addresses).toBe(2 * FILL)
    expect(pictures.map(brokenAddress)).toEqual(pictures.map(() => null))
    expect(readerAsked.times).toBe(2 * FILL)
  })

  it('hold no more letters than their bound: with one picture more than fills a file, both readings of the one asked longest ago have gone', () => {
    const pictures = picturesOfOneLength(FILL + 1)
    pictures.forEach(brokenAddress)
    expect(photoHeadsKept().addresses).toBe(2 * FILL)
    expect(photoLettersKept()).toBeLessThanOrEqual(KEPT_HEADS.letters)
    expect(photoLettersKept()).toBeGreaterThan(KEPT_HEADS.letters - pictures[0].length)
    // The last is found again; the first is read again both ways, and takes the room of the second.
    brokenAddress(pictures[FILL])
    expect(readerAsked.times).toBe(2 * (FILL + 1))
    brokenAddress(pictures[0])
    expect([readerAsked.times, photoHeadsKept().addresses]).toEqual([2 * (FILL + 2), 2 * FILL])
  })

  it('have room for twice the letters that a file may hold', () => {
    expect(KEPT_HEADS.letters).toBe(2 * FILE_LIMITS.file)
  })
})
