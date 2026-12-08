import { FILE_LIMITS } from '../../files/limits'
import { base64Of, photoOfBytes, pngHead } from './madePhotos'

const HEAD = 'data:image/png;base64,'
/** The base64 of a photo of one byte more than a picture may have. */
const LARGE = base64Of(photoOfBytes(FILE_LIMITS.pictureBytes + 1))
/** The base64 of a small photo. */
const SMALL = base64Of(pngHead(64, 64))
/** A body of base64 in lines of 76 letters. */
const inLines = (body: string): string => body.replace(/(.{76})/g, '$1\n')

/**
 * Addresses of pictures that the stage shows and for which a flat drawing writes no image: the count takes each
 * and reads no picture out of it to write anew, and the writer of an attribute would change it (a line end, a
 * tab, an ampersand).
 */
export const NOT_WRITTEN_FORMS: ReadonlyArray<readonly [name: string, address: string]> = [
  ['a photo of more bytes than a picture may have, its base64 in lines of 76', `${HEAD}${inLines(LARGE)}`],
  ['such a photo in lines of 76 with one letter written as an escape', `${HEAD}${inLines(LARGE.replace('AAAA', 'AAA%41'))}`],
  ['a small photo with a tab in its head', `data:image/png;\tbase64,${SMALL}`],
  ['a small photo with letters behind its base64 and a line break in it', `${HEAD}${SMALL.slice(0, 8)}\n${SMALL.slice(8)}#x`],
  ['an address of another place with an ampersand', 'https://other-place.example/mark.png?a=1&b=2'],
]

/** What is said of one such picture, by where it is said: of a file that is no PDF once it is made, and of the export window's preview. */
export const NOT_WRITTEN = {
  file: 'A picture of the drawing is left out of this file: it cannot be written as it is stored. Replace it with a PNG or a JPEG of it.',
  preview: 'A picture of the drawing is left out of this preview: it cannot be written as it is stored. Replace it with a PNG or a JPEG of it.',
} as const
