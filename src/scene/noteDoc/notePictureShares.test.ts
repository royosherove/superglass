import { describe, expect, it } from 'vitest'
import { HOLDS_BEFORE, PICTURES_ON_STAGE, PIXELS_OF_SHAPES_ON_STAGE, pictureShares, sharedPictures } from './notePictureShares'
import type { PictureClaim } from './notePictureShares'

describe('the count of the pictures of notes that hold a texture at once', () => {
  const claim = (count: number, far: number, inHand = false): PictureClaim => ({ count, weight: 1, inHand, far })

  it('gives a stage forty-eight, the nearest pages first, and a page that is not given all of its pictures the first of them', () => {
    expect(PICTURES_ON_STAGE).toBe(48)
    const pages = Array.from({ length: 14 }, (_, at) => [at, claim(4, 14 - at)] as const)
    const shares = sharedPictures(PICTURES_ON_STAGE, pages)
    expect(pages.map(([page]) => shares.get(page))).toEqual([0, 0, ...Array.from({ length: 12 }, () => 4)])
    expect(sharedPictures(PICTURES_ON_STAGE, [['near', claim(46, 1)] as const, ['far', claim(4, 2)] as const]).get('far')).toBe(2)
  })

  it('gives the note in hand its pictures before a nearer page', () => {
    const shares = sharedPictures(PICTURES_ON_STAGE, [...Array.from({ length: 12 }, (_, at) => [`near ${at}`, claim(4, at)] as const), ['in hand', claim(3, 900, true)] as const])
    expect(shares.get('in hand')).toBe(3)
    expect(shares.get('near 11')).toBe(1)
    expect([...shares.values()].reduce((sum, share) => sum + share, 0)).toBe(48)
  })

  it('leaves its pictures with a page that holds them until a page that holds none is a quarter nearer', () => {
    const held = (page: string): number => (page === 'holds' ? 48 : 0)
    expect(HOLDS_BEFORE).toBe(1.25)
    const alike = sharedPictures(PICTURES_ON_STAGE, [['holds', claim(48, 10)] as const, ['comes', claim(4, 8.1)] as const], held)
    expect([alike.get('holds'), alike.get('comes')]).toEqual([48, 0])
    const nearer = sharedPictures(PICTURES_ON_STAGE, [['holds', claim(48, 10)] as const, ['comes', claim(4, 7.9)] as const], held)
    expect([nearer.get('holds'), nearer.get('comes')]).toEqual([44, 4])
  })

  it('remembers from round to round which pages hold pictures', () => {
    const shares = pictureShares<string>(PICTURES_ON_STAGE)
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
    const shares = pictureShares<string>(PICTURES_ON_STAGE)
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

describe('the pixels of the pictures of image shapes that hold a texture at once', () => {
  const LARGEST = 4096 * 4096
  const shape = (weight: number, far: number, inHand = false): PictureClaim => ({ count: 1, weight, inHand, far })
  const drawn = (shares: Map<number, number>): number => [...shares.values()].filter((share) => share === 1).length

  it('gives a stage the pixels of sixteen of the largest pictures that a shape draws, the nearest shapes first', () => {
    expect(PIXELS_OF_SHAPES_ON_STAGE).toBe(16 * LARGEST)
    const shares = sharedPictures(PIXELS_OF_SHAPES_ON_STAGE, Array.from({ length: 60 }, (_, at) => [at, shape(LARGEST, at)] as const))
    expect(Array.from({ length: 60 }, (_, at) => shares.get(at))).toEqual([...Array.from({ length: 16 }, () => 1), ...Array.from({ length: 44 }, () => 0)])
  })

  it('gives every one of five hundred pictures of 256 by 256 its share', () => {
    const shares = sharedPictures(PIXELS_OF_SHAPES_ON_STAGE, Array.from({ length: 500 }, (_, at) => [at, shape(256 * 256, at)] as const))
    expect(drawn(shares)).toBe(500)
  })

  it('gives the shape in hand its share before a nearer one, and a small picture what a larger nearer one could not take', () => {
    const near = Array.from({ length: 16 }, (_, at) => [at, shape(LARGEST, at)] as const)
    const shares = sharedPictures(PIXELS_OF_SHAPES_ON_STAGE, [...near, [900, shape(LARGEST - 65_536, 900, true)] as const, [901, shape(65_536, 901)] as const])
    expect([shares.get(900), shares.get(14), shares.get(15), shares.get(901)]).toEqual([1, 1, 0, 1])
  })

  it('leaves its share with a shape that holds it until a shape that holds none is a quarter nearer', () => {
    const held = (page: number): number => (page < 16 ? 1 : 0)
    const holders = Array.from({ length: 16 }, (_, at) => [at, shape(LARGEST, 10)] as const)
    const alike = sharedPictures(PIXELS_OF_SHAPES_ON_STAGE, [...holders, [16, shape(LARGEST, 8.1)] as const], held)
    expect([drawn(alike), alike.get(16)]).toEqual([16, 0])
    const nearer = sharedPictures(PIXELS_OF_SHAPES_ON_STAGE, [...holders, [16, shape(LARGEST, 7.9)] as const], held)
    expect([drawn(nearer), nearer.get(16)]).toEqual([16, 1])
  })

  const copy = (picture: object, weight: number, far: number, inHand = false): PictureClaim => ({ ...shape(weight, far, inHand), picture })

  it('weighs one picture once however many shapes show it: seventeen shapes of one of the largest all draw', () => {
    const one = {}
    const shares = sharedPictures(PIXELS_OF_SHAPES_ON_STAGE, Array.from({ length: 17 }, (_, at) => [at, copy(one, LARGEST, at)] as const))
    expect(drawn(shares)).toBe(17)
  })

  it('weighs two hundred copies of one picture of 1,024 by 1,024 as that one: fifteen of the largest draw behind them', () => {
    const logo = {}
    const copies = Array.from({ length: 200 }, (_, at) => [at, copy(logo, 1024 * 1024, at)] as const)
    const large = Array.from({ length: 16 }, (_, at) => [200 + at, shape(LARGEST, 200 + at)] as const)
    const shares = sharedPictures(PIXELS_OF_SHAPES_ON_STAGE, [...copies, ...large])
    expect([drawn(shares), shares.get(214), shares.get(215)]).toEqual([215, 1, 0])
  })

  it('gives a picture its place by the nearest shape that shows it, and by the one of them that is in hand', () => {
    const one = {}
    const others = Array.from({ length: 16 }, (_, at) => [at, shape(LARGEST, at + 1)] as const)
    const nearest = sharedPictures(PIXELS_OF_SHAPES_ON_STAGE, [...others, [100, copy(one, LARGEST, 100)] as const, [101, copy(one, LARGEST, 0.5)] as const])
    expect([nearest.get(100), nearest.get(101), nearest.get(14), nearest.get(15)]).toEqual([1, 1, 1, 0])
    const inHand = sharedPictures(PIXELS_OF_SHAPES_ON_STAGE, [...others, [100, copy(one, LARGEST, 100, true)] as const, [101, copy(one, LARGEST, 200)] as const])
    expect([inHand.get(100), inHand.get(101), inHand.get(15)]).toEqual([1, 1, 0])
  })

  it('draws no copy of a picture for which the stage has no room', () => {
    const one = {}
    const others = Array.from({ length: 16 }, (_, at) => [at, shape(LARGEST, at + 1)] as const)
    const shares = sharedPictures(PIXELS_OF_SHAPES_ON_STAGE, [...others, [100, copy(one, LARGEST, 20)] as const, [101, copy(one, LARGEST, 21)] as const])
    expect([drawn(shares), shares.get(100), shares.get(101)]).toEqual([16, 0, 0])
  })

  it('weighs a picture at the heaviest that a shape says of it: a farther shape that says more owes what is more', () => {
    const one = {}
    // Fifteen of the largest between them: what is left is one of the largest less what the nearer shape said.
    const between = (dot: number) =>
      sharedPictures(PIXELS_OF_SHAPES_ON_STAGE, [
        [0, copy(one, 65_536, 0)] as const,
        ...Array.from({ length: 15 }, (_, at) => [1 + at, shape(LARGEST, 1 + at)] as const),
        ...Array.from({ length: dot }, () => [50, shape(1, 50)] as const),
        [100, copy(one, LARGEST, 100)] as const,
      ])
    expect([between(0).get(0), between(0).get(15), between(0).get(100)]).toEqual([1, 1, 1])
    expect([between(1).get(0), between(1).get(50), between(1).get(100)]).toEqual([1, 1, 0])
  })

  it('leaves a picture with the shapes that hold it until another picture is a quarter nearer than the nearest of them', () => {
    const one = {}
    const held = (page: number): number => (page < 17 ? 1 : 0)
    const holders = [...Array.from({ length: 15 }, (_, at) => [at, shape(LARGEST, 10)] as const), [15, copy(one, LARGEST, 10)] as const, [16, copy(one, LARGEST, 30)] as const]
    const alike = sharedPictures(PIXELS_OF_SHAPES_ON_STAGE, [...holders, [17, shape(LARGEST, 8.1)] as const], held)
    expect([drawn(alike), alike.get(17)]).toEqual([17, 0])
    const nearer = sharedPictures(PIXELS_OF_SHAPES_ON_STAGE, [...holders, [17, shape(LARGEST, 7.9)] as const], held)
    expect([nearer.get(17), drawn(nearer)]).toEqual([1, 16])
  })

  it('tells two asks of other pictures apart, so a shape that shows another picture is answered anew', () => {
    const shares = pictureShares<string>(PIXELS_OF_SHAPES_ON_STAGE)
    const [one, other] = [{}, {}]
    expect(shares.claim('one', copy(one, 65_536, 1))).toBe(true)
    expect(shares.claim('one', copy(one, 65_536, 1))).toBe(false)
    expect(shares.claim('one', copy(other, 65_536, 1))).toBe(true)
  })

  it('tells two asks of other weights apart, so a shape that says its true weight is answered anew', () => {
    const shares = pictureShares<string>(PIXELS_OF_SHAPES_ON_STAGE)
    expect(shares.claim('one', shape(65_536, 1))).toBe(true)
    expect(shares.claim('one', shape(65_536, 1))).toBe(false)
    expect(shares.claim('one', shape(LARGEST, 1))).toBe(true)
  })
})

describe('the count of a stage when a page goes', () => {
  const claim = (far: number): PictureClaim => ({ count: 4, weight: 1, inHand: false, far })
  /** Two frames in which each living page says where it stands: the shares stand after them. */
  const atRest = (shares: ReturnType<typeof pictureShares<number>>, living: readonly number[], moved = 0): number[] => {
    for (let frame = 0; frame < 2; frame++) for (const page of living) shares.claim(page, claim(page + 1 + moved))
    return living.map((page) => shares.shareOf(page))
  }
  const sum = (held: readonly number[]): number => held.reduce((all, share) => all + share, 0)

  it('gives back the share of one page that goes after a frame in which the view moved', () => {
    const shares = pictureShares<number>(PICTURES_ON_STAGE)
    const pages = Array.from({ length: 13 }, (_, page) => page)
    expect(atRest(shares, pages)[12]).toBe(0)
    // Every page says another distance, and in that frame the nearest page goes.
    for (const page of pages) shares.claim(page, claim(page + 1.5))
    shares.release(0)
    expect(atRest(shares, pages.slice(1), 0.5)).toEqual(Array.from({ length: 12 }, () => 4))
  })

  it('gives back the shares of twelve pages that go in one turn', () => {
    const shares = pictureShares<number>(PICTURES_ON_STAGE)
    const pages = Array.from({ length: 24 }, (_, page) => page)
    expect(sum(atRest(shares, pages).slice(12))).toBe(0)
    for (const page of pages.slice(0, 12)) shares.release(page)
    expect(atRest(shares, pages.slice(12))).toEqual(Array.from({ length: 12 }, () => 4))
  })

  it('never leaves the living pages less than their due at rest, in four thousand rounds of pages that come, move and go', () => {
    let seed = 20_261_220
    const random = (below: number): number => {
      seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0
      return seed % below
    }
    const shares = pictureShares<number>(PICTURES_ON_STAGE)
    const far = new Map<number, number>()
    let next = 0
    let short = 0
    for (let round = 0; round < 4_000; round++) {
      // A frame in which some pages move, then some go and some come.
      for (const page of far.keys()) {
        if (random(3) === 0) far.set(page, 1 + random(40))
        shares.claim(page, claim(far.get(page)!))
      }
      for (const page of [...far.keys()]) {
        if (random(5) !== 0) continue
        far.delete(page)
        shares.release(page)
      }
      for (let comes = random(4); comes > 0 && far.size < 20; comes--) far.set(next++, 1 + random(40))
      for (let frame = 0; frame < 2; frame++) for (const [page, at] of far) shares.claim(page, claim(at))
      const held = sum([...far.keys()].map((page) => shares.shareOf(page)))
      expect(held).toBeLessThanOrEqual(PICTURES_ON_STAGE)
      if (held < Math.min(PICTURES_ON_STAGE, far.size * 4)) short++
    }
    expect(short).toBe(0)
  })
})
