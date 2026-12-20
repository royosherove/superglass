import { nearestFirst, sharesOf, standsAlike } from './noteDocShares'
import type { PageClaim, Shares } from './noteDocShares'

/*
 * How many pictures of sticky notes hold a texture at once on one stage. A picture is megabytes of the graphics
 * card whatever the size of its file, and a drawing may hold thousands: the stage draws the nearest, and the
 * others keep their plates until a nearer one is given back. Pure: no canvas and no scene.
 */

/** The most pictures of notes that hold a texture at once on one stage: twelve notes of four. */
export const PICTURES_ON_STAGE = 48

/** What a page asks of the stage's count of pictures. */
export interface PictureClaim extends PageClaim {
  /** How many pictures the page lays. */
  count: number
}

/**
 * A page keeps the pictures that it holds before a page takes them that is not this many times nearer: two pages
 * about as far from the reader do not take a picture from each other, to and fro, as the reader moves.
 */
export const HOLDS_BEFORE = 1.25

/**
 * How many of its pictures each page may load, from the top of the page: the note in hand first, then the
 * nearest. `held`: how many each page loads now: those it asks for as it stands, any more as a page that is
 * farther by the margin.
 */
export function sharedPictures<Page>(claims: Iterable<readonly [Page, PictureClaim]>, held: (page: Page) => number = () => 0): Map<Page, number> {
  const asks = [...claims].flatMap(([page, claim]) => {
    const keeps = Math.min(held(page), claim.count)
    return [[page, { ...claim, count: keeps }] as const, [page, { ...claim, count: claim.count - keeps, far: claim.far * HOLDS_BEFORE }] as const]
  })
  const shares = new Map<Page, number>()
  let left = PICTURES_ON_STAGE
  for (const [page, ask] of nearestFirst(asks)) {
    const more = Math.min(ask.count, left)
    shares.set(page, (shares.get(page) ?? 0) + more)
    left -= more
  }
  return shares
}

/** The stage's count of pictures. */
export type PictureShares<Page> = Shares<Page, PictureClaim>

export function pictureShares<Page>(): PictureShares<Page> {
  return sharesOf(sharedPictures, (a, b) => a.count === b.count && standsAlike(a, b))
}
