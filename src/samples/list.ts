import type { ArchDocument } from '../model/types'
import { summarize } from './browser/summary'
import type { DiagramSummary } from './browser/summary'
import { CATEGORIES } from './categories'
import { loadSample, SAMPLES } from './index'

/**
 * The examples that come with the app, as a list for a door that is not the page (the command line). They are
 * the examples that have a card in the examples browser, in its order, each with the name and the sentence of
 * its card: nothing is worded or counted here a second time.
 */

/** One example of the list. */
export interface Example {
  /** The word that names it: an example is found by this text, to the letter. */
  id: string
  name: string
  /** Its kind: the name of the tab of the examples browser that holds its card. */
  category: string
  /** What its card says: one sentence, two for an example to finish. */
  description: string
}

const KIND_NAMES: ReadonlyMap<string | undefined, string> = new Map(CATEGORIES.map((kind) => [kind.id, kind.name]))

/** Every example that has a card in the examples browser, in the browser's order. */
export function examples(): Example[] {
  return SAMPLES.filter((sample) => !sample.unlisted).map(({ id, name, category, description }) => ({ id, name, category: KIND_NAMES.get(category) ?? '', description }))
}

/** The example that this text names: its id, to the letter. Any other text names none. */
export function exampleCalled(id: string): Example | undefined {
  return examples().find((example) => example.id === id)
}

/** A fresh document of an example of the list, as the app opens it. */
export function exampleDocument(example: Example): ArchDocument {
  const listed = exampleCalled(example.id)
  const doc = listed && loadSample(listed.id)
  if (!doc) throw new Error(`"${example.id}" is not an example of the list.`)
  return doc
}

/** What an example holds, counted as its card counts it. */
export function exampleHolds(example: Example): DiagramSummary {
  return summarize(exampleDocument(example))
}
