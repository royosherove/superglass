import { shapesPastFirstSets } from '../model/arrivals'
import { conceptById, SHIPPED_PACKS } from '../model/defaults'

/**
 * The walk of the shapes that came to a pack after the first set of that pack (`FIRST_SETS` of src/model/arrivals.ts): what a person or an agent
 * may type on the way to each of them, short of its whole name, of its whole label and of the word of its pack. The Library, the list of commands
 * and the search of the catalogue each hold the walk against their own first place, so the three rows walk the same typings.
 */
export interface Walked {
  shape: string
  /** The folder of its pack: typed as a word, it frees the shape. */
  pack: string
  name: string
  label: string
  /** Every typing of the walk, in small letters, each once. */
  typings: readonly string[]
  /**
   * Those of the typings that are letters from inside a word of the name and nothing else that is typed on the way to any of the shapes: letters
   * that begin a word, a word of a hint and a search word are none of them.
   */
  inside: readonly string[]
}

const wordsOf = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
/** Every beginning of a text, in small letters and without a blank at its end. */
const beginningsOf = (text: string): string[] => Array.from(text, (_letter, at) => text.slice(0, at + 1).toLowerCase().trim())
/** Every run of three letters and more that begins a word. */
const beginningRunsOf = (word: string): string[] => beginningsOf(word).slice(2)
/** Every run of three letters and more from inside a word, past its first letter. */
const insideRunsOf = (word: string): string[] => Array.from(word.slice(1), (_letter, at) => beginningRunsOf(word.slice(1 + at))).flat()

/**
 * The walk of one shape: every beginning of its name and of its label, every word of its hint, every one of its search words, every word of its id
 * and every run of three letters and more inside a word of its name; but its whole name, its whole label and a typing that says its pack.
 */
export function walkOf(shape: string, pack: string): Walked {
  const spec = conceptById(shape)
  if (spec === undefined) throw new Error(`"${shape}" is no shape of the catalogue`)
  const whole = [spec.name, spec.label].map((said) => said.toLowerCase())
  const words = wordsOf(spec.name)
  const notInside = new Set([...beginningsOf(spec.name), ...beginningsOf(spec.label), ...wordsOf(spec.hint), ...wordsOf(spec.words ?? ''), ...wordsOf(shape), ...words.flatMap(beginningRunsOf)])
  const typings = [...new Set([...notInside, ...words.flatMap(insideRunsOf)])].filter((typed) => typed !== '' && !whole.includes(typed) && !wordsOf(typed).includes(pack))
  return { shape, pack, name: spec.name, label: spec.label, typings, inside: typings.filter((typed) => !notInside.has(typed)) }
}

/**
 * The walk of every shape of the app that stands past the first set of its pack, in the order of the pack. A typing that is the whole name or the
 * whole label of one of them is that shape's own, and in the walk of no other; letters from inside a word of one that another walk types as
 * something else are not from inside in either.
 */
export function walksPastFirstSets(): Walked[] {
  const walks = [...shapesPastFirstSets()].map(([shape, pack]) => walkOf(shape, pack))
  const whole = new Set(walks.flatMap((walked) => [walked.name, walked.label].map((said) => said.toLowerCase())))
  const notInside = new Set(walks.flatMap((walked) => walked.typings.filter((typed) => !walked.inside.includes(typed))))
  return walks.map((walked) => ({
    ...walked,
    typings: walked.typings.filter((typed) => !whole.has(typed)),
    inside: walked.inside.filter((typed) => !whole.has(typed) && !notInside.has(typed)),
  }))
}

/** The letters from inside a word of all the walks, each once, dealt out in turn into so many shares. */
export function insideDealt(walks: readonly Walked[], shares: number): string[][] {
  const inside = [...new Set(walks.flatMap((walked) => walked.inside))]
  return Array.from({ length: shares }, (_, share) => inside.filter((_typed, at) => at % shares === share))
}

/** The whole name and the whole label of a shape as a person may type them: in small letters and in capitals, each once. */
export const namedWhole = (walked: Walked): string[] => [...new Set([walked.name, walked.label].flatMap((said) => [said.toLowerCase(), said.toUpperCase()]))]

/** Whether too few of the typings of a walk stood beside another shape for the walk to say anything: ten at the most, or for a short name half of them. */
export const metTooFew = (walked: Walked, besideAnother: number): boolean => besideAnother <= Math.min(10, walked.typings.length / 2)

/**
 * The packs of these walks whose folder is one word, each once: that word asks for the pack in the Library and in the list of commands, which read a
 * folder of several words ("business-apps") as those words.
 */
export const packsWithAWord = (walks: readonly Walked[]): string[] => [...new Set(walks.map((walked) => walked.pack))].filter((pack) => wordsOf(pack).length === 1)

/** The ids of the shapes of a pack of the app, in the order of the pack. */
export const shapesOfPack = (pack: string): string[] => (SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes ?? []).map((shape) => shape.id)
