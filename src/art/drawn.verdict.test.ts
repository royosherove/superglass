import { describe, expect, it } from 'vitest'
import { drawnHere } from './drawn'
import { HONEST, OVER_FULL, PNG_ADDRESS, svgAddress } from './testing/madePictures'
import { givenUpByARoom } from './testing/standInRoom'

/**
 * What a drawer of the page asks before it hands a picture to a browser itself (an export, a small picture): the
 * count's word, and the word of the rooms of this page.
 */

const SLOW = svgAddress(`${HONEST}<!-- slow -->`)
/** The same picture under another address: its text written out, where the first is written in base64. */
const SLOW_AS_TEXT = `data:image/svg+xml,${encodeURIComponent(`${HONEST}<!-- slow -->`)}`

describe('the address of a picture as a drawer of the page may hand it to a browser', () => {
  it('is the address itself in a page that switched no room on, for a picture within the bounds of the count', () => {
    expect(drawnHere(SLOW)).toBe(SLOW)
    expect(drawnHere(PNG_ADDRESS)).toBe(PNG_ADDRESS)
  })

  it('is nothing for no address, and for a picture that breaks a bound of the count', () => {
    expect(drawnHere(undefined)).toBeUndefined()
    expect(drawnHere(svgAddress(OVER_FULL['too-many']))).toBeUndefined()
  })

  it('is nothing for a picture that a room of this page gave up, under its address and under another; any other picture stays', async () => {
    await givenUpByARoom(SLOW)
    expect(drawnHere(SLOW)).toBeUndefined()
    expect(drawnHere(SLOW_AS_TEXT)).toBeUndefined()
    expect(drawnHere(svgAddress(HONEST))).toBe(svgAddress(HONEST))
    expect(drawnHere(PNG_ADDRESS)).toBe(PNG_ADDRESS)
  })
})
