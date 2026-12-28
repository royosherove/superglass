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
}

const wordsOf = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
/** Every beginning of a text, in small letters and without a blank at its end. */
const beginningsOf = (text: string): string[] => Array.from(text, (_letter, at) => text.slice(0, at + 1).toLowerCase().trim())
/** Every run of three letters and more of a word. */
const runsOf = (word: string): string[] => Array.from(word, (_letter, from) => Array.from({ length: Math.max(0, word.length - from - 2) }, (_, more) => word.slice(from, from + 3 + more))).flat()

/**
 * The walk of one shape: every beginning of its name and of its label, every word of its hint, every one of its search words, every word of its id
 * and every run of three letters and more inside a word of its name; but its whole name, its whole label and a typing that says its pack.
 */
export function walkOf(shape: string, pack: string): Walked {
  const spec = conceptById(shape)
  if (spec === undefined) throw new Error(`"${shape}" is no shape of the catalogue`)
  const whole = [spec.name, spec.label].map((said) => said.toLowerCase())
  const tried = [...beginningsOf(spec.name), ...beginningsOf(spec.label), ...wordsOf(spec.hint), ...wordsOf(spec.words ?? ''), ...wordsOf(shape), ...wordsOf(spec.name).flatMap(runsOf)]
  const typings = [...new Set(tried)].filter((typed) => typed !== '' && !whole.includes(typed) && !wordsOf(typed).includes(pack))
  return { shape, pack, name: spec.name, label: spec.label, typings }
}

/**
 * The walk of every shape of the app that stands past the first set of its pack, in the order of the pack. A typing that is the whole name or the
 * whole label of one of them is that shape's own, and in the walk of no other.
 */
export function walksPastFirstSets(): Walked[] {
  const walks = [...shapesPastFirstSets()].map(([shape, pack]) => walkOf(shape, pack))
  const whole = new Set(walks.flatMap((walked) => [walked.name, walked.label].map((said) => said.toLowerCase())))
  return walks.map((walked) => ({ ...walked, typings: walked.typings.filter((typed) => !whole.has(typed)) }))
}

/** The whole name and the whole label of a shape as a person may type them: in small letters and in capitals, each once. */
export const namedWhole = (walked: Walked): string[] => [...new Set([walked.name, walked.label].flatMap((said) => [said.toLowerCase(), said.toUpperCase()]))]

/** The ids of the shapes of a pack of the app, in the order of the pack. */
export const shapesOfPack = (pack: string): string[] => (SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes ?? []).map((shape) => shape.id)
