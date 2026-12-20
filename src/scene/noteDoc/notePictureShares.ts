import { MOST_PIXELS_OF_A_SHAPE } from '../../art/drawnSize'
import { nearestFirst, sharesOf, standsAlike } from './noteDocShares'
import type { PageClaim, Shares } from './noteDocShares'

/*
 * How much the pictures of one stage hold of the graphics card at once. A picture is megabytes of the card
 * whatever the size of its file, and a drawing may hold thousands: the stage draws the nearest, and the others
 * keep their plates until a nearer one is given back. The pictures of sticky notes are counted, each as one; the
 * pictures of image shapes, which may be sixteen times as large, by their pixels, and a picture that several
 * shapes show once. Pure: no canvas and no scene.
 */

/** The most pictures of notes that hold a texture at once on one stage: twelve notes of four. */
export const PICTURES_ON_STAGE = 48

/** The most pixels that the pictures of image shapes hold as textures at once on one stage: sixteen of the largest that a shape draws. */
export const PIXELS_OF_SHAPES_ON_STAGE = 16 * MOST_PIXELS_OF_A_SHAPE

/** What a page, or an image shape, asks of what its stage holds of pictures. */
export interface PictureClaim extends PageClaim {
  /** How many pictures it lays. */
  count: number
  /** What each of them takes of what the stage holds: one of a count of pictures, its pixels of a count of pixels. */
  weight: number
  /**
   * The one picture that it lays, where others may lay the same: the stage holds its texture once, so it is
   * weighed once for all who lay it.
   */
  picture?: object
}

/**
 * A page keeps the pictures that it holds before a page takes them that is not this many times nearer: two pages
 * about as far from the reader do not take a picture from each other, to and fro, as the reader moves.
 */
export const HOLDS_BEFORE = 1.25

/**
 * How many of its pictures each page may load of the `most` that the stage holds, from the top of the page: the
 * note in hand first, then the nearest. A picture that weighs more than is left waits, and a lighter one that is
 * farther is given what is left. A picture that several lay takes its weight where the first of them asks, and
 * the others lay it for nothing; one that says it heavier owes what is more. `held`: how many each page loads
 * now: those it asks for as it stands, any more as a page that is farther by the margin.
 */
export function sharedPictures<Page>(most: number, claims: Iterable<readonly [Page, PictureClaim]>, held: (page: Page) => number = () => 0): Map<Page, number> {
  const asks = [...claims].flatMap(([page, claim]) => {
    const keeps = Math.min(held(page), claim.count)
    return [[page, { ...claim, count: keeps }] as const, [page, { ...claim, count: claim.count - keeps, far: claim.far * HOLDS_BEFORE }] as const]
  })
  const shares = new Map<Page, number>()
  const weighedAt = new Map<object, number>()
  let left = most
  for (const [page, ask] of nearestFirst(asks)) {
    const { picture } = ask
    const owes = picture === undefined ? ask.weight : Math.max(0, ask.weight - (weighedAt.get(picture) ?? 0))
    const more = picture === undefined ? Math.min(ask.count, Math.floor(left / owes)) : owes <= left ? ask.count : 0
    shares.set(page, (shares.get(page) ?? 0) + more)
    if (more === 0) continue
    if (picture === undefined) left -= more * owes
    else {
      left -= owes
      weighedAt.set(picture, Math.max(ask.weight, weighedAt.get(picture) ?? 0))
    }
  }
  return shares
}

/** What a stage holds of pictures, as those that ask are told of it. */
export type PictureShares<Page> = Shares<Page, PictureClaim>

/** The shares of a stage that holds `most`: pictures where each weighs one, pixels where each weighs its own. */
export function pictureShares<Page>(most: number): PictureShares<Page> {
  return sharesOf(
    (claims, held) => sharedPictures(most, claims, held),
    (a, b) => a.count === b.count && a.weight === b.weight && a.picture === b.picture && standsAlike(a, b),
  )
}
