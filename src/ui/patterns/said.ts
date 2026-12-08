import { isRefused } from '../../patterns/answers'
import { makeFrom, whatChanged } from '../../patterns/make'
import type { Made, MakeWhat } from '../../patterns/types'

/**
 * What the questions show beside their rows: the drawing of the last answers that were offered, why the answers
 * in the rows make nothing where they do not, and what the last change of an answer changed. Pure: every
 * drawing and every sentence is the model's (`makeFrom`, `whatChanged`).
 */
export interface Told {
  /** What was asked of the maker to tell this. */
  of: MakeWhat
  /** The last drawing that could be made. Null until one was. */
  made: Made | null
  /** Why `of` makes nothing, in the maker's words; null where it makes `made`. */
  refused: string | null
  /** What the last change of an answer changed. Null until an answer has changed. */
  changed: string | null
}

/** What is told of `what`, after what was told before it. */
export function tell(was: Told | null, what: MakeWhat): Told {
  const made = makeFrom(what)
  if (isRefused(made)) return { of: what, made: was?.made ?? null, refused: made.refused, changed: was?.changed ?? null }
  if (!was?.made) return { of: what, made, refused: null, changed: null }
  // The answers that are shown already, given again (a number typed over itself): the line of the last change stands.
  const again = JSON.stringify(was.made.answers) === JSON.stringify(made.answers)
  return { of: what, made, refused: null, changed: again ? was.changed : whatChanged(was.made, made) }
}
