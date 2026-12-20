import { describe, expect, it } from 'vitest'
import { pictureSaid } from '../files/pictureSize'
import { drawnHere } from './drawn'
import { brokenAddress, brokenBeforeHanded, brokenByBytes, photoSaysNoSize } from './imageText'
import { notHandedSays, PICTURE_UNSIZED } from './notHandedSays'
import { SIZED_GIFS, UNSIZED_GIF } from './testing/madeGifs'
import { photoAddress } from './testing/madePhotos'

/** What each asker answers of a GIF whose first bytes say no size, and of GIFs that say theirs. */

/** What a drawer beside the stage is handed of an address, with what it hears. */
function drawnBesideTheStage(address: string): { handed: boolean; heard: string[] } {
  const heard: string[] = []
  const handed = drawnHere(address, (why) => heard.push(why)) === address
  return { handed, heard }
}

describe('a GIF whose first bytes say no size', () => {
  const address = photoAddress(UNSIZED_GIF, 'image/gif')

  it('says none to the reader of sizes: its frame stands behind more blocks than are stepped over', () => {
    expect(pictureSaid(UNSIZED_GIF)).toBeNull()
  })

  it('is handed to no element of a page, which says in its place that its size cannot be read', () => {
    expect([brokenAddress(address), brokenBeforeHanded(address), photoSaysNoSize(address)]).toEqual([null, 'no-size', true])
    expect(notHandedSays(address)).toBe(PICTURE_UNSIZED)
  })

  it('is refused where a file is handed in, before a browser is asked for its size', () => {
    expect(brokenByBytes(UNSIZED_GIF)).toBe('no-size')
  })

  it('is handed to no drawer beside the stage, which hears that it says no size', () => {
    expect(drawnBesideTheStage(address)).toEqual({ handed: false, heard: ['no-size'] })
  })

  it('is asked as a photo under the type of an SVG picture, and answered alike', () => {
    const named = photoAddress(UNSIZED_GIF, 'image/svg+xml')
    expect([brokenBeforeHanded(named), photoSaysNoSize(named)]).toEqual(['no-size', true])
    expect(drawnBesideTheStage(named)).toEqual({ handed: false, heard: ['no-size'] })
  })
})

describe.each(Object.entries(SIZED_GIFS))('a GIF whose first bytes say its size: %s', (_, bytes) => {
  const address = photoAddress(bytes, 'image/gif')

  it('is handed to an element of a page and to a drawer beside the stage, and nothing is said', () => {
    expect([brokenAddress(address), brokenBeforeHanded(address), photoSaysNoSize(address)]).toEqual([null, null, false])
    expect(notHandedSays(address)).toBeNull()
    expect(drawnBesideTheStage(address)).toEqual({ handed: true, heard: [] })
  })

  it('passes where a file is handed in', () => {
    expect(brokenByBytes(bytes)).toBeNull()
  })
})
