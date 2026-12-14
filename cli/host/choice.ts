import { numberSaid } from './list'
import type { Thing } from './list'

/**
 * The one line that a person types under the list of agents, as a choice among the numbered things of that
 * list. A line is one of three and never more: these things are set up; a no to all of them; or no answer.
 * Any list that numbers what it shows as that one does is answered the same way: the packs of an install too.
 */

/** The most letters of a typed line that is read. A longer line is no answer, and is not walked. */
export const TYPED_MOST = 200

/**
 * `setUp`: the `chosen` things are set up, and `leftOut` are the other numbered things, to which this is a no.
 * `no`: a no to every numbered thing. `nothing`: the line is no answer, so nothing is written and nothing kept.
 */
export type Choice<T = Thing> = { is: 'setUp'; chosen: T[]; leftOut: T[] } | { is: 'no' } | { is: 'nothing' }

/** The words that answer for all things at once, in small letters. */
const WORDS: Record<string, boolean> = { y: true, yes: true, n: false, no: false }

/** A blank between two words of a line: the space and the tab. */
const BLANK = /[ \t]/

const typedIn = (word: string): boolean => word !== ''

/**
 * What a typed line chooses among the `numbered` things of the list that was shown. `y` or `yes` is all of them;
 * their numbers, apart by blanks or commas, are those; an empty line, `n` or `no` is a no to all. A number is
 * read only as the list wrote it, and one number that the list did not show makes the whole line no answer.
 */
export function choiceOf<T = Thing>(typed: string, numbered: readonly T[]): Choice<T> {
  if (typed.length > TYPED_MOST) return { is: 'nothing' }
  const words = typed.split(BLANK).filter(typedIn)
  if (words.length === 0) return { is: 'no' }
  const [word] = words
  if (words.length === 1 && Object.hasOwn(WORDS, word.toLowerCase())) return WORDS[word.toLowerCase()] ? { is: 'setUp', chosen: [...numbered], leftOut: [] } : { is: 'no' }
  const byNumber = new Map(numbered.map((thing, place) => [numberSaid(place), thing]))
  const typedNumbers = words.flatMap((written) => written.split(',')).filter(typedIn)
  const chosen = new Set(typedNumbers.map((number) => byNumber.get(number)))
  if (chosen.size === 0 || chosen.has(undefined)) return { is: 'nothing' }
  return { is: 'setUp', chosen: numbered.filter((thing) => chosen.has(thing)), leftOut: numbered.filter((thing) => !chosen.has(thing)) }
}
