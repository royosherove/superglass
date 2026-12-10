import { oneLine } from '../../api/labelSaid'
import { subDiagramsOf } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { CATEGORIES } from '../categories'
import type { Category } from '../categories'
import { BLANK, buildExample, exampleCards, sayingKind } from './catalog'
import type { ExampleCard } from './catalog'

/**
 * The search of the examples browser. An example is found when every typed word begins a word of its name, of
 * its sentence, of its kind's name, of its facts ("phases", "stories") or of the name of a shape in its
 * drawing; capitals make no difference. It looks through the examples of every tab.
 */

/** The label of the field, and the grey text in it while it is empty. */
export const SEARCH_EXAMPLES = 'Search examples'

/** The words to try that the browser offers where nothing is found. Each of them finds an example. */
export const TO_TRY = ['aws', 'phases', 'review'] as const

/** The words of a text as the search compares them: its runs of letters and digits, in lower case. */
function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

/** What a card's line of facts says that tells examples apart, by the word a person types for it. */
const FACTS: Readonly<Record<string, string>> = { phase: 'phases', phases: 'phases', story: 'stories', stories: 'stories' }

/** A card as the search reads it. */
export interface Searched {
  card: ExampleCard
  /** The words of its name and of its sentence: what the card itself shows. */
  shown: readonly string[]
  /** The words of its kind's name, of its facts and of the names of its shapes. */
  behind: readonly string[]
}

/** What the search reads of a card: `kind` is the name of its category, `shapes` the names of the shapes of its drawing. */
export function searchedOf(card: ExampleCard, kind: string, shapes: readonly string[]): Searched {
  const facts = wordsOf(card.meta).flatMap((word) => FACTS[word] ?? [])
  return {
    card,
    shown: wordsOf(`${card.name} ${card.description}`),
    behind: [...new Set([...wordsOf(kind), ...facts, ...shapes.flatMap(wordsOf)])],
  }
}

/**
 * The cards that the typing finds among these: those found by their name or their sentence alone first, then
 * the others, each group in the order it came in. A typing with no letter or digit in it finds nothing.
 */
export function foundAmong(typed: string, among: readonly Searched[]): ExampleCard[] {
  const asked = wordsOf(typed)
  if (asked.length === 0) return []
  const everyBegins = (words: readonly string[]) => asked.every((word) => words.some((one) => one.startsWith(word)))
  const byWhatItShows = among.filter((one) => everyBegins(one.shown))
  const byTheRest = among.filter((one) => !byWhatItShows.includes(one) && everyBegins([...one.shown, ...one.behind]))
  return [...byWhatItShows, ...byTheRest].map((one) => one.card)
}

/** The names of the shapes of a drawing, with those of the diagrams inside its shapes. */
function shapeNames(doc: ArchDocument): string[] {
  return [doc, ...Object.values(subDiagramsOf(doc))].flatMap((diagram) => Object.values(diagram.nodes).map((node) => node.label))
}

/** A card as the search reads it and shows it: a card of a kind says its kind before its facts, the tab that holds more like it. */
function searchedCard(card: ExampleCard, kinds: readonly Category[]): Searched {
  const kind = kinds.find((one) => one.id === card.category)
  const doc = card.id === BLANK ? null : buildExample(card.id)
  return searchedOf(kind ? sayingKind(card, kind) : card, kind?.name ?? '', doc ? shapeNames(doc) : [])
}

let searched: readonly Searched[] | null = null

/**
 * The cards that the typing finds among the examples of every tab and the blank diagram.
 * The names of the shapes are read from the examples' drawings, which are built for it once, by the first
 * search: the browser opens without them.
 */
export function findExamples(typed: string): ExampleCard[] {
  searched ??= exampleCards().map((card) => searchedCard(card, CATEGORIES))
  return foundAmong(typed, searched)
}

/** What stands in the place of the tabs while a word is typed: how many examples it finds, or what to try where it finds none. */
export function foundSays(count: number, typed: string): string {
  const [first, second, third] = TO_TRY
  if (count === 0) return `No example matches "${oneLine(typed)}". Try "${first}", "${second}" or "${third}".`
  return count === 1 ? '1 example matches' : `${count} examples match`
}
