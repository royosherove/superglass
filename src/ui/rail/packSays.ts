import type { Family } from './families'
import type { PackGroup } from './packGroups'

/**
 * What a pack says of itself where a person meets it: on its name in the Library's index, on its title over its
 * shapes and on its icon of the left bar. Only a pack that ships has a sentence; a category says nothing.
 */

/** The pack's own sentence, or undefined for a category. */
export function packSentence(group: Family | PackGroup): string | undefined {
  return 'about' in group ? group.about : undefined
}

/** The pack's sentence and how many shapes it has: "The C4 model as shapes, ... 10 shapes.", or "1 shape." for a pack of one; undefined for a category. */
export function packSentenceWithCount(group: Family | PackGroup): string | undefined {
  const sentence = packSentence(group)
  const count = group.concepts.length
  return sentence === undefined ? undefined : `${sentence} ${count} ${count === 1 ? 'shape' : 'shapes'}.`
}
