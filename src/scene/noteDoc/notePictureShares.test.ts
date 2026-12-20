import { describe, expect, it } from 'vitest'
import { HOLDS_BEFORE, PICTURES_ON_STAGE, pictureShares, sharedPictures } from './notePictureShares'
import type { PictureClaim } from './notePictureShares'

describe('the count of the pictures of notes that hold a texture at once', () => {
  const claim = (count: number, far: number, inHand = false): PictureClaim => ({ count, inHand, far })

  it('gives a stage forty-eight, the nearest pages first, and a page that is not given all of its pictures the first of them', () => {
    expect(PICTURES_ON_STAGE).toBe(48)
    const pages = Array.from({ length: 14 }, (_, at) => [at, claim(4, 14 - at)] as const)
    const shares = sharedPictures(pages)
    expect(pages.map(([page]) => shares.get(page))).toEqual([0, 0, ...Array.from({ length: 12 }, () => 4)])
    expect(sharedPictures([['near', claim(46, 1)] as const, ['far', claim(4, 2)] as const]).get('far')).toBe(2)
  })

  it('gives the note in hand its pictures before a nearer page', () => {
    const shares = sharedPictures([...Array.from({ length: 12 }, (_, at) => [`near ${at}`, claim(4, at)] as const), ['in hand', claim(3, 900, true)] as const])
    expect(shares.get('in hand')).toBe(3)
    expect(shares.get('near 11')).toBe(1)
    expect([...shares.values()].reduce((sum, share) => sum + share, 0)).toBe(48)
  })

  it('leaves its pictures with a page that holds them until a page that holds none is a quarter nearer', () => {
    const held = (page: string): number => (page === 'holds' ? 48 : 0)
    expect(HOLDS_BEFORE).toBe(1.25)
    const alike = sharedPictures([['holds', claim(48, 10)] as const, ['comes', claim(4, 8.1)] as const], held)
    expect([alike.get('holds'), alike.get('comes')]).toEqual([48, 0])
    const nearer = sharedPictures([['holds', claim(48, 10)] as const, ['comes', claim(4, 7.9)] as const], held)
    expect([nearer.get('holds'), nearer.get('comes')]).toEqual([44, 4])
  })

  it('remembers from round to round which pages hold pictures', () => {
    const shares = pictureShares<string>()
    const round = (near: number, far: number): number[] => {
      shares.claim('first', claim(48, near))
      shares.claim('second', claim(4, far))
      shares.claim('first', claim(48, near))
      shares.claim('second', claim(4, far))
      return [shares.shareOf('first'), shares.shareOf('second')]
    }
    expect(round(10, 11)).toEqual([48, 0])
    // The second comes a little nearer than the first: the first keeps what it holds.
    expect(round(10, 9)).toEqual([48, 0])
    expect(round(10, 7)).toEqual([44, 4])
    // And now the second holds: the first, a little nearer again, does not take them back.
    expect(round(6.5, 7)).toEqual([44, 4])
  })

  it('gives a farther page its pictures a round after a nearer page gave its own back', () => {
    const shares = pictureShares<string>()
    shares.claim('near', claim(48, 1))
    shares.claim('far', claim(4, 2))
    expect(shares.claim('near', claim(48, 1))).toBe(false)
    expect([shares.shareOf('near'), shares.shareOf('far')]).toEqual([48, 0])
    shares.claim('far', claim(4, 2))
    shares.release('near')
    shares.claim('far', claim(4, 2))
    expect([shares.shareOf('near'), shares.shareOf('far')]).toEqual([0, 4])
  })
})
