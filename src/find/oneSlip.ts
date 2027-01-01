/**
 * A word of a name that was typed with one slip of the finger: a letter of it left out, typed twice, typed for another, or changed in place with the one
 * beside it ("balancr", "ballancer", "balamcer" and "balacner" are "balancer"). Read for the names on a drawing (./find.ts). Pure, no state.
 */

/** A word of a name of fewer letters is a slip away from too many others. A letter left out of one of five leaves four typed. */
const FEWEST_LETTERS = 5

/** A digit that differs is another name ("server 1", "server 2"), and so is a mark: a slip is of a letter. */
const LETTER = /\p{L}/u
const BETWEEN_WORDS = /[^\p{L}\p{N}]+/u

/** Whether `typed` is `word` with one slip in it; false where the two are the same. Both as they are compared. */
export function isOneSlipOf(typed: string, word: string): boolean {
  const missing = word.length - typed.length
  if (missing < -1 || missing > 1 || word.length < FEWEST_LETTERS || typed === word) return false
  let at = 0
  while (at < typed.length && typed[at] === word[at]) at++
  if (missing === 1) return LETTER.test(word[at]) && typed.slice(at) === word.slice(at + 1)
  if (missing === -1) return LETTER.test(typed[at]) && typed[at] === typed[at - 1] && typed.slice(at + 1) === word.slice(at)
  if (!LETTER.test(typed[at]) || !LETTER.test(word[at])) return false
  if (typed.slice(at + 1) === word.slice(at + 1)) return true
  return typed[at] === word[at + 1] && typed[at + 1] === word[at] && LETTER.test(typed[at + 1]) && typed.slice(at + 2) === word.slice(at + 2)
}

/**
 * The first word of a name that a typed word is with one slip in it; undefined where it is none. A word of a name is what stands between two blanks, and each
 * part of it between its marks.
 * @param key the name as it is compared
 */
export function wordSlippedFrom(key: string, typed: string): string | undefined {
  if (typed.length < FEWEST_LETTERS - 1) return undefined
  for (const word of key.split(' ')) {
    if (word.length < FEWEST_LETTERS) continue
    if (isOneSlipOf(typed, word)) return word
    const part = BETWEEN_WORDS.test(word) ? word.split(BETWEEN_WORDS).find((one) => isOneSlipOf(typed, one)) : undefined
    if (part !== undefined) return part
  }
  return undefined
}
