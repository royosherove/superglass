import { expect, it } from 'vitest'
import { PACK_LIMITS } from './manifest'
import { artworkOf, eachReadOnce, wordedOf } from './pictureReadOnce'

/** Within one piece of work each picture is read once; what was read is kept no longer than that. */

const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text x="2" y="20" font-size="8">Kiln</text></svg>'

it('hands the same answer for the same text within one piece of work, by reader and by text', () => {
  const read = eachReadOnce(() => [artworkOf(PICTURE), artworkOf(PICTURE), wordedOf(PICTURE), wordedOf(PICTURE), wordedOf(`${PICTURE} `)])
  expect([read[0] === read[1], read[2] === read[3], read[3] === read[4]]).toEqual([true, true, false])
})

it('reads anew outside of it and in the next one, also after one that threw', () => {
  expect(artworkOf(PICTURE)).not.toBe(artworkOf(PICTURE))
  const first = eachReadOnce(() => artworkOf(PICTURE))
  expect(() => eachReadOnce(() => { throw new Error('ended early') })).toThrow('ended early')
  expect(artworkOf(PICTURE)).not.toBe(artworkOf(PICTURE))
  expect(eachReadOnce(() => artworkOf(PICTURE))).not.toBe(first)
  expect(eachReadOnce(() => artworkOf(PICTURE))).toEqual(first)
})

it('keeps no more letters than the largest pack that installs has, and reads what is past them each time', () => {
  const large = (nth: number): string => `<svg xmlns="http://www.w3.org/2000/svg"><!--${String(nth).padEnd(PACK_LIMITS.packBytes / 4)}--></svg>`
  const pictures = [1, 2, 3, 4, 5].map(large)
  const same = eachReadOnce(() => {
    const first = pictures.map(wordedOf)
    return pictures.map((text, nth) => wordedOf(text) === first[nth])
  })
  expect(same).toEqual([true, true, true, false, false])
  expect(eachReadOnce(() => wordedOf(pictures[0]) === wordedOf(pictures[0]))).toBe(true)
})
