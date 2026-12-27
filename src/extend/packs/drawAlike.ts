import { lettersAlone } from './card'
import { drawnAsLatin } from './drawnAsLatin'

/**
 * Whether two names draw alike: a person who sees one reads the other, though the letters are not the same.
 *
 * Pure. The forms of a name are made once (`nameDrawn`), with a fixed work for each of its letters, and two names
 * are compared by their forms alone.
 */

/** The scripts, apart from Latin, whose letters are drawn as letters of Latin (./drawnAsLatin.ts). */
const SCRIPTS = {
  Cyrillic: /^\p{Script=Cyrillic}+$/u,
  Greek: /^\p{Script=Greek}+$/u,
  Armenian: /^\p{Script=Armenian}+$/u,
  Cherokee: /^\p{Script=Cherokee}+$/u,
  Lisu: /^\p{Script=Lisu}+$/u,
  Coptic: /^\p{Script=Coptic}+$/u,
} as const

type Script = keyof typeof SCRIPTS

/** What says nothing of the script of a name: a digit, and a letter that belongs to no one script. */
const OF_NO_SCRIPT = /[\p{N}\p{Script=Common}\p{Script=Inherited}]+/gu

/** The forms of a name in which it is compared with another. */
export interface NameDrawn {
  /** Its letters and digits alone (`lettersAlone`). */
  letters: string
  /** The same, with each letter turned to the Latin letter or digit that it draws as. */
  drawn: string
  /** The one script of the six that every letter of it is of, or null. */
  script: Script | null
}

function scriptOf(letters: string): Script | null {
  const ofAScript = letters.replace(OF_NO_SCRIPT, '')
  return (Object.keys(SCRIPTS) as Script[]).find((script) => SCRIPTS[script].test(ofAScript)) ?? null
}

/** The forms of a name. `table` is the one that says what a letter draws as. */
export function nameDrawn(name: string, table?: Parameters<typeof drawnAsLatin>[1]): NameDrawn {
  const letters = lettersAlone(name)
  return { letters, drawn: lettersAlone(drawnAsLatin(name, table)), script: scriptOf(letters) }
}

/**
 * Whether two names draw alike. A name with no letter that draws is alike with nothing. Two names that are
 * written wholly in one of the six scripts are told apart by their own letters: who reads that script reads two
 * names there, also where both draw as one word of Latin.
 */
export function drawAlike(one: NameDrawn, other: NameDrawn): boolean {
  if (one.drawn === '' || one.drawn !== other.drawn) return false
  return one.letters === other.letters || one.script === null || one.script !== other.script
}
