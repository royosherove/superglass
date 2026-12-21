import { beforeEach, describe, expect, it } from 'vitest'
import { sizeSaid } from './imageText'
import { forgetPhotoHeads, photoHeadsKept, photoLettersKept, photoRead } from './photoSize'
import { jpegHead, PHOTO_HEADS, photoAddress } from './testing/madePhotos'
import { random } from '../persistence/testing/documents'

/*
 * What the first bytes of a photograph say, kept by the letters it was read off: the table holds none of an
 * address beyond them, and an address is never answered otherwise than it says read alone.
 */

const from = (address: string): number => address.indexOf(',') + 1
/** A photograph of this kind and size whose address is so many letters long: its head, then letters that say nothing of its size. */
const photoOf = (head: Uint8Array, letters: number, filler = 'A'): string => {
  const address = photoAddress(head)
  return `${address}${filler.repeat(letters - address.length)}`
}
const jpeg = (width: number, height: number, letters: number, filler = 'A'): string => photoOf(jpegHead(width, height), letters, filler)
const sizeOf = (address: string) => photoRead(address, from(address), true).said?.size ?? null
/** What an address says where nothing is kept: read alone. */
const alone = (address: string) => {
  forgetPhotoHeads()
  return sizeOf(address)
}

beforeEach(forgetPhotoHeads)

describe('the readings of photographs, kept by the letters they were read off', () => {
  it('hold a few hundred letters for each of 25 photographs of 1,300,000 letters that came and went', () => {
    for (let n = 0; n < 25; n++) expect(sizeOf(jpeg(1600 + n, 1200, 1_300_000))).toEqual({ width: 1600 + n, height: 1200 })
    expect(photoHeadsKept().addresses).toBe(25)
    expect(photoLettersKept()).toBeLessThan(25 * 400)
  })

  it('answer a heavy photograph by its own first bytes after a light one of the same length was asked, and the light one after the heavy', () => {
    const [light, heavy] = [jpeg(40, 30, 500_000), jpeg(16_000, 12_000, 500_000)]
    expect([sizeOf(light), sizeOf(heavy), sizeOf(light)]).toEqual([{ width: 40, height: 30 }, { width: 16_000, height: 12_000 }, { width: 40, height: 30 }])
  })

  it('read two addresses apart that differ in one letter of their first bytes, and answer two alike that differ in their last letter as each says read alone', () => {
    const [one, wider] = [jpeg(640, 480, 9_000), jpeg(641, 480, 9_000)]
    const sameHead = `${one.slice(0, -1)}B`
    expect([sizeOf(one), sizeOf(wider), sizeOf(sameHead)]).toEqual([{ width: 640, height: 480 }, { width: 641, height: 480 }, { width: 640, height: 480 }])
    expect(photoHeadsKept().addresses).toBe(2)
    expect([alone(one), alone(wider), alone(sameHead)]).toEqual([{ width: 640, height: 480 }, { width: 641, height: 480 }, { width: 640, height: 480 }])
  })

  it('answer every address of two thousand, of few lengths and few sizes so that many meet, as it says read alone', () => {
    const { pick } = random(2262)
    const addresses = Array.from({ length: 2_000 }, () => {
      const [, head] = pick(PHOTO_HEADS)
      const address = photoOf(head(pick([8, 9, 300]), pick([8, 600])), pick([400, 401, 2_000]), pick(['A', 'B', '=']))
      // Some are cut inside their first bytes, some are read as they are written out: each is its own reading.
      return pick([address, address, address.slice(0, pick([30, 44, 60, 90]))])
    })
    const warm = addresses.map(sizeOf)
    expect(photoHeadsKept().addresses).toBeLessThan(addresses.length / 4)
    expect(warm).toEqual(addresses.map(alone))
  })

  it('count an address once that is asked as base64 and, behind a broken word, as it is written out', () => {
    // No photograph as base64, and none as it is written out: both ways are asked.
    const address = `data:image/png;base${String.fromCodePoint(10)}64,${'A'.repeat(1_000)}`
    expect(sizeSaid(address)).toBeNull()
    expect(photoHeadsKept()).toEqual({ addresses: 2, counted: 2 * address.length })
  })
})
