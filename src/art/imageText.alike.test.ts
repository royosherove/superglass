import { describe, expect, it } from 'vitest'
import { FILE_LIMITS } from '../files/limits'
import { isPlainAddress, pictureDrawnOf } from './imageText'
import { photoAddress, photoOfBytes } from './testing/madePhotos'
import { HONEST } from './testing/madePictures'

const text = new TextEncoder().encode(HONEST)
const plain = `data:image/svg+xml;base64,${btoa(HONEST)}`
/** A PNG of two pixels a side. */
const PHOTO = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4GBgYGJAQoAHxcCAk+Uzr4AAAAASUVORK5CYII='
const photo = Uint8Array.from(atob(PHOTO), (byte) => byte.charCodeAt(0))

describe('an address as the app itself writes one, to the letter', () => {
  it.each([
    ['an SVG picture in base64', plain],
    ['with the charset', `data:image/svg+xml;charset=utf-8;base64,${btoa(HONEST)}`],
    ['written out', `data:image/svg+xml,${encodeURIComponent(HONEST)}`],
    ['written out with a letter past ASCII', `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><desc>é</desc></svg>')}`],
    ['a photo', `data:image/png;base64,${PHOTO}`],
    ['base64 without the marks at its end', `data:image/png;base64,${PHOTO.replace('=', '')}`],
  ])('is one: %s', (_, address) => {
    expect(isPlainAddress(address)).toBe(true)
  })

  it.each([
    ['capital letters in the head', plain.replace('data:', 'DATA:')],
    ['two words in the head', plain.replace(';base64', ';a=b;c=d;base64')],
    ['a blank before it', ` ${plain}`],
    ['base64 broken into lines: every reader reads it alike, and the app writes no blank', `data:image/png;base64,${PHOTO.slice(0, 40)}\n ${PHOTO.slice(40)}`],
    ['a text written out with a mark that the app writes as an escape', 'data:image/svg+xml,<svg/>'],
    ['base64 of a length that no reader decodes', 'data:image/png;base64,AAAAA'],
    ['a body of no letters', 'data:image/png;base64,'],
    ['a body of marks alone', 'data:image/png;base64,=='],
    ['a mark too many behind base64', `data:image/png;base64,${PHOTO}=`],
    ['a letter behind the marks of base64', `data:image/png;base64,${PHOTO}A`],
    ['a blank in base64 that is none to a browser', `data:image/png;base64,${PHOTO.slice(0, 40)} ${PHOTO.slice(40)}`],
    ['a "%" in base64', `${plain.slice(0, 60)}%20${plain.slice(60)}`],
    ['a text written out with a "%" that begins no escape', 'data:image/svg+xml,<svg width="100%"/>'],
    ['a text written out with an escape that is no UTF-8', 'data:image/svg+xml,%3Csvg%FF/%3E'],
    ['a text written out with a "#" in it', `data:image/svg+xml,${encodeURIComponent(HONEST)}#top`],
    ['a text written out with a tab in it', `data:image/svg+xml,%3Csvg\t/%3E`],
    ['a photo written out', 'data:image/png,%89PNG'],
  ])('is none: %s', (_, address) => {
    expect(isPlainAddress(address)).toBe(false)
  })
})

describe('the picture that the whole Chromium draws out of an address', () => {
  it.each([
    ['capital letters', plain.replace('data:image/svg+xml', 'DATA:IMAGE/SVG+XML')],
    ['a control character before it and a blank behind it', `\u0001${plain} `],
    ['base64 broken into lines', `${plain.slice(0, 60)}\n${plain.slice(60)}`],
    ['written out behind a broken word', `data:image/svg+xml;ba\tse64,${encodeURIComponent(HONEST)}`],
  ])('is the SVG picture that the count read, under the type as the app writes it (%s)', (_, address) => {
    expect(pictureDrawnOf(address)).toEqual({ type: 'image/svg+xml', bytes: text })
  })

  it('is a photo under its type in small letters, with the bytes that its body holds', () => {
    expect(pictureDrawnOf(`DATA:IMAGE/PNG;a=b;c=d;BASE64,${PHOTO.slice(0, 40)}\n${PHOTO.slice(40)}`)).toEqual({ type: 'image/png', bytes: photo })
  })

  it('is a photo of as many bytes as a picture may have, and none of a photo of one byte more, however its base64 is written: the count reads no larger photo out of an address', () => {
    // Whole groups of three bytes: base64 then writes no mark behind them, and the count reckons a photo's bytes by its letters.
    const most = FILE_LIMITS.pictureBytes - (FILE_LIMITS.pictureBytes % 3)
    const inCapitals = (bytes: number): string => photoAddress(photoOfBytes(bytes)).replace('data:image/png', 'DATA:IMAGE/PNG')
    const larger = inCapitals(FILE_LIMITS.pictureBytes + 1)
    expect(pictureDrawnOf(inCapitals(most))?.bytes).toHaveLength(most)
    expect(pictureDrawnOf(larger)).toBeNull()
    // An escape among the letters: a body with one may hold a third of the bytes that its letters say, and is read to its end.
    expect(pictureDrawnOf(larger.replace('AAAA', 'AAA%41'))).toBeNull()
  })

  it('reads base64 behind a broken word as Chromium does: as a text that is written out', () => {
    expect(pictureDrawnOf(`data:image/svg+xml;ba\tse64,${btoa(HONEST)}`)).toEqual({ type: 'image/svg+xml', bytes: new TextEncoder().encode(btoa(HONEST)) })
  })

  it.each([
    ['a blank before the scheme that is none to a browser', ` ${plain}`],
    ['a tab in the type', plain.replace('svg+xml', 'svg+xml\t')],
    ['base64 that no reader decodes', 'data:image/png;base64,AAAAA'],
    ['a text under a photo’s type', `DATA:image/png;base64,${btoa(HONEST)}`],
    ['a type that begins as an SVG picture’s and is none', `data:image/svg;base64,${btoa(HONEST)}`],
    ['no data address', 'https://other-place.example/mark.png'],
  ])('is none where Chromium draws none: %s', (_, address) => {
    expect(pictureDrawnOf(address)).toBeNull()
  })
})
