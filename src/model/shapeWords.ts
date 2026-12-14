import { conceptById, KINDS } from './defaults'
import type { NodeItem, ShapeKind } from './types'

/**
 * What a shape is, in words: the name of its kind and the one sentence about it. The one place for both. The
 * side panel's header says the sentence of the concept the selected shape was made from; the card that answers
 * "what is that?" (src/ui/whatIs) is headed by the shape's own name and says the kind and its sentence under it
 * for a shape that was made from a shape of the Library.
 */

/** A shape as far as its kind goes: what it was made from. */
export type Made = Pick<NodeItem, 'concept' | 'kind'>

/**
 * The outlines a person writes or puts on a drawing to say something of their own: a text, a sticky note, a
 * picture. One of them is what it says or shows, so no sentence about its outline explains it.
 */
const SPEAKS_FOR_ITSELF: ReadonlySet<ShapeKind> = new Set<ShapeKind>(['text', 'note', 'image', 'art'])

/** A line of the catalogue as a sentence: its white space folded, and a full stop where it ends in none. '' for no words. */
export function asSentence(line: string): string {
  const words = line.replace(/\s+/g, ' ').trim()
  if (words === '') return ''
  return /[.!?…]$/.test(words) ? words : `${words}.`
}

/** True for a shape that was made from a shape of the Library: the catalogue has its concept. Every other shape is a plain outline. */
export const fromLibrary = (node: Pick<NodeItem, 'concept'>): boolean => conceptById(node.concept) !== undefined

/** What a shape is called as a kind: the name of the concept it was made from, else the name of its outline. */
export function kindName(node: Made): string {
  return conceptById(node.concept)?.name ?? KINDS[node.kind].name
}

/** True where a name, said on one line, says no more than the kind of its shape, capitals aside ("webhook" on a Webhook). */
export const namesItsKind = (nameOnOneLine: string, node: Made): boolean => nameOnOneLine.toLowerCase() === kindName(node).toLowerCase()

/**
 * The one sentence the catalogue says of the concept a shape was made from ("Spins up for one task, then goes
 * away."). '' for a shape made from no concept, from one the catalogue does not have, or from one with no sentence.
 */
export function conceptSentence(node: Pick<NodeItem, 'concept'>): string {
  return asSentence(conceptById(node.concept)?.hint ?? '')
}

/** What an outline is for, as a sentence ("A decision or branch point."). '' for an outline that speaks for itself. */
function outlineSentence(kind: ShapeKind): string {
  return SPEAKS_FOR_ITSELF.has(kind) ? '' : asSentence(KINDS[kind].hint)
}

/**
 * What a shape is in one sentence, whatever it was made from: its concept's sentence; for a service of AWS
 * that nobody has written one for, where AWS shelves it ("Management Tools"); else what its outline is for.
 * '' for a text, a sticky note and a picture that were made from no concept.
 */
export function kindSentence(node: Made): string {
  return conceptSentence(node) || conceptById(node.concept)?.aws?.category || outlineSentence(node.kind)
}
