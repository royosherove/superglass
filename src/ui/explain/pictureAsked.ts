import { brokenBeforeHanded } from '../../art/imageText'
import { PICTURE_MISSING, PICTURE_TOO_LARGE, PICTURE_UNSIZED } from './words'

/**
 * What the page says in the place of an embedded picture that no element is handed, or null where one may be: the
 * picture's first bytes are asked before an `img` gets its address, for the pixels that a page draws
 * (`brokenBeforeHanded`). The sentences are those of a note's picture on the stage.
 */
export function notHandedSays(src: string): string | null {
  const bound = brokenBeforeHanded(src)
  if (bound === null) return null
  if (bound === 'too-many-pixels') return PICTURE_TOO_LARGE
  return bound === 'no-size' ? PICTURE_UNSIZED : PICTURE_MISSING
}
