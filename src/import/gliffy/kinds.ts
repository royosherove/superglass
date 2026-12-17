import type { ShapeKind } from '../../model/types'
import { GLIFFY_LIMITS } from './limits'

/**
 * The kind that the last word of a `uid` names. The words of a box, a rounded box and a hexagon were seen in
 * files. The others are the words that such a shape is likely to go by: one that a file writes otherwise is a
 * plain box, like every word that is not here.
 */
const KIND_OF_WORD: ReadonlyMap<string, ShapeKind> = new Map([
  ['rectangle', 'box'],
  ['square', 'box'],
  ['round_rectangle', 'roundedBox'],
  ['hexagon', 'hexagon'],
  ['ellipse', 'ellipse'],
  ['circle', 'ellipse'],
  ['diamond', 'diamond'],
  ['decision', 'diamond'],
  ['cylinder', 'cylinder'],
  ['database', 'cylinder'],
  ['cloud', 'cloud'],
  ['parallelogram', 'parallelogram'],
  ['input_output', 'parallelogram'],
])

/** The `uid` of an object where it is a text that is short enough to be asked, or the empty text. */
const asked = (uid: unknown): string => (typeof uid === 'string' && uid.length <= GLIFFY_LIMITS.uid ? uid : '')

/** The kind of a shape by the last word of its `uid`: what follows its last dot. Null where the word names none. */
export function kindOf(uid: unknown): ShapeKind | null {
  const words = asked(uid)
  return KIND_OF_WORD.get(words.slice(words.lastIndexOf('.') + 1)) ?? null
}

/** Whether a `uid` names a group: several objects that are moved as one. */
export const isGroup = (uid: unknown): boolean => asked(uid).endsWith('.group')
