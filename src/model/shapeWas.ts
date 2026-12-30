import type { KindChoice, ShapeWas, WasSort } from './types'

/**
 * What a shape of a notation was before its drawing was turned (`NodeItem.was`): the word, read and compared.
 * A shape is turned and turned back in ./become.ts.
 */

/** What a shape was, without the values that somebody had set: a ready-made shape by its id, or a plain outline. */
export function wasSort(was: ShapeWas): WasSort {
  if (typeof was === 'string') return was
  return 'concept' in was ? was.concept : { kind: was.kind }
}

/** The choice that makes a shape what one was. */
export function wasChoice(was: ShapeWas): KindChoice {
  const sort = wasSort(was)
  return typeof sort === 'string' ? { concept: sort } : sort
}
