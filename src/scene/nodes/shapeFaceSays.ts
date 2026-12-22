import { nameOnOneLine } from '../../drop/words'

/** Why a picture that shapes wear on their tops is not drawn, as the end of the sentence that says so. */
const FACE_NOT_DRAWN = {
  'not-here': 'its file is not here',
  'no-picture': 'its file is not a PNG, JPEG, GIF or WebP picture',
  unread: 'it cannot be read',
  'no-share': 'the stage draws as many pixels of pictures as it holds at once',
} as const

/** The name of a file between straight quotation marks that no mark of its own closes, on one line. */
const named = (name: string): string => `"${(nameOnOneLine(name) || 'file').replaceAll('"', "'")}"`

/**
 * What the page says, once for all the shapes that wear it, of a picture that is not drawn on the tops of
 * shapes: the picture by the name of its file, why, and what the shapes show in its place.
 */
export function faceNotDrawn(name: string, why: keyof typeof FACE_NOT_DRAWN): string {
  return `The picture ${named(name)} is not drawn on its shapes: ${FACE_NOT_DRAWN[why]}. The shapes keep their colour.`
}
