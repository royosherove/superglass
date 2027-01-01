/**
 * What the words of a shape's name say to a search. A leaf that imports nothing, so that the Library, the list of commands and the search of
 * the catalogue read a name the same way.
 */

/** A word of a name that is written as one with a capital inside: GitHub, and not Git or CI. */
const JOINED = /[a-z0-9][A-Z]/

/** Whether a word of a name ends with one of a shape's everyday words that it writes with a capital: "hub" of GitHub, and not "view" of Preview. */
function endsWithIt(one: string, everyday: string): boolean {
  const at = one.length - everyday.length
  return at > 0 && one.toLowerCase().endsWith(everyday) && /[A-Z]/.test(one[at])
}

/**
 * The names that people call a shape by for short, in small letters: each of its everyday words that is the end of its name where that is written as
 * one word with a capital inside. "hub" is GitHub so, and "lab" GitLab. Such a name typed whole counts as the name of the shape, wherever shapes are
 * searched: a shape gets one by an everyday word in its file, and no other everyday word is a name.
 */
export function shortNamesOf({ name, words = '' }: Readonly<{ name: string; words?: string }>): string[] {
  if (words === '' || !JOINED.test(name)) return []
  const joined = name.split(/[^A-Za-z0-9]+/).filter((one) => JOINED.test(one))
  return words.toLowerCase().split(/[^a-z0-9]+/).filter((everyday) => everyday !== '' && joined.some((one) => endsWithIt(one, everyday)))
}

/** Whether a typed word is the plural of the last word of a name, which says what the thing is: “calls” of Tool call, and not “payments” of Payment Cryptography. */
export const isPluralOfAName = (name: string, typed: string): boolean => typed.endsWith('s') && name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).at(-1) === typed.slice(0, -1)
