import { brokenBeforeHanded } from './imageText'

/*
 * What stands in the place of an embedded picture of an explanation or a note that no element is handed: on the
 * page, on a note of the stage and in a written document alike.
 */

/** In the place of a picture that the drawing came without. */
export const PICTURE_MISSING = 'This picture is missing.'
/** In the place of a picture that is held and not drawn because its first bytes say no size: what a person can do, and why. */
export const PICTURE_UNSIZED = 'Save this picture again in a picture program: its size cannot be read.'
/** What stands in the place of a picture that is held and has more pixels than are drawn there. */
export const PICTURE_TOO_LARGE = 'This picture is too large to draw.'

/**
 * What is said in the place of an embedded picture that no element is handed, or null where one may be: the
 * picture's first bytes are asked before an `img` gets its address, for the pixels that a page draws
 * (`brokenBeforeHanded`). The sentences are those of a note's picture on the stage.
 */
export function notHandedSays(src: string): string | null {
  const bound = brokenBeforeHanded(src)
  if (bound === null) return null
  if (bound === 'too-many-pixels') return PICTURE_TOO_LARGE
  return bound === 'no-size' ? PICTURE_UNSIZED : PICTURE_MISSING
}
