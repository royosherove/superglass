import { documentBackground } from '../../model/backgroundOf'
import { createDocument } from '../../model/defaults'
import type { ArchDocument, Color } from '../../model/types'
import { CATEGORIES } from '../categories'
import type { Category } from '../categories'
import { loadSample, SAMPLES } from '../index'
import type { SampleInfo } from '../index'
import { summarize, summaryText } from './summary'
import { thumbnailMarkup } from './thumbnail'
import type { SvgRenderer } from './thumbnail'

/**
 * What the examples browser shows: one card per example and one for a blank diagram, in tabs. "Start here" holds
 * the first example of each category that says `startHere` and the blank diagram; after it comes a tab for each
 * category that an example names, with that category's cards.
 * Samples marked `unlisted` (the diagrams kept for tests and screenshots) are for developers only: they have no
 * card, and are opened with `?sample=<id>`.
 * The examples never change while the app runs, so the cards, the tabs and the thumbnails are worked out once.
 */

/** The samples that get a card, in the order of the list. */
const LISTED = SAMPLES.filter((sample) => !sample.unlisted)

/** Id of the card that starts an empty diagram (not a sample id). */
export const BLANK = 'blank'

/** Id of the tab the browser opens on (not a category's id). */
export const START = 'start'

export interface ExampleCard {
  /** A sample id, or `BLANK`. */
  id: string
  name: string
  description: string
  /** The id of the category whose tab holds the card. Null for the blank diagram: it is of no kind, and stands on "Start here". */
  category: string | null
  /**
   * "3 layers, 25 shapes", plus ", 3 diagrams inside" when shapes explode into diagrams of their own. On
   * "Start here" the category's name stands before it: "Process. 3 layers, 25 shapes".
   * Empty for the blank diagram: there is nothing to count on an empty sheet.
   */
  meta: string
  /**
   * The diagram's own background, shown behind its thumbnail. For the blank diagram, the one a new document has
   * before the interface theme is taken into account: its card asks for the real one when it is drawn
   * (ExampleCardView), since that depends on the theme at the time.
   */
  background: Color
}

/** A sample's document, or null when it cannot be built: one broken example must not take the browser down. */
export function buildExample(id: string): ArchDocument | null {
  try {
    return loadSample(id)
  } catch (error) {
    console.error(`The example "${id}" could not be built`, error)
    return null
  }
}

function cardFor({ id, name, description, category }: SampleInfo, doc: ArchDocument): ExampleCard {
  return { id, name, description, category: category ?? null, meta: summaryText(summarize(doc)), background: documentBackground(doc) }
}

let cards: ExampleCard[] | null = null

/** Every card once: the examples in the order of the list, then a blank diagram. */
export function exampleCards(): readonly ExampleCard[] {
  if (cards) return cards
  const inOrder: ExampleCard[] = []
  for (const sample of LISTED) {
    const doc = buildExample(sample.id)
    if (doc) inOrder.push(cardFor(sample, doc))
  }
  inOrder.push({
    id: BLANK,
    name: 'Blank diagram',
    description: 'An empty sheet to draw your own diagram on.',
    category: null,
    meta: '',
    background: documentBackground(createDocument()),
  })
  cards = inOrder
  return cards
}

/** A tab of the browser, with its cards in the order they are shown. */
export interface ExamplesTab {
  /** `START`, or a category's id. */
  id: string
  name: string
  cards: readonly ExampleCard[]
}

/** A card where cards of several kinds stand together: it says its category before its facts, the tab that holds more of its kind. */
export function sayingKind(card: ExampleCard, kind: Category): ExampleCard {
  return { ...card, meta: `${kind.name}. ${card.meta}` }
}

/**
 * The tabs for these cards, in order: "Start here", then each category that holds a card, with its cards in the
 * order they came in. A category that holds none has no tab.
 * "Start here" is a rule and no list: the first card of each category that says `startHere`, which says its
 * category before its facts (`sayingKind`), then the cards of no category. A category that does not say it has
 * its tab alone.
 */
export function tabsOf(categories: readonly Category[], all: readonly ExampleCard[]): ExamplesTab[] {
  const kinds = categories.map((category) => ({ ...category, cards: all.filter((card) => card.category === category.id) })).filter((kind) => kind.cards.length > 0)
  const firsts = kinds.filter((kind) => kind.startHere).map((kind) => sayingKind(kind.cards[0], kind))
  return [{ id: START, name: 'Start here', cards: [...firsts, ...all.filter((card) => card.category === null)] }, ...kinds]
}

let tabs: ExamplesTab[] | null = null

/** The tabs of the browser, in the order of its strip. */
export function exampleTabs(): readonly ExamplesTab[] {
  tabs ??= tabsOf(CATEGORIES, exampleCards())
  return tabs
}

/** Thumbnail markup per sample id; an id that is missing or null has no picture and shows a placeholder. */
export type Thumbnails = ReadonlyMap<string, string | null>

function draw(render: SvgRenderer): Thumbnails {
  const out = new Map<string, string | null>()
  for (const sample of LISTED) {
    const doc = buildExample(sample.id)
    out.set(sample.id, doc ? thumbnailMarkup(doc, render, `ex-${sample.id}`) : null)
  }
  return out
}

let thumbnails: Promise<Thumbnails> | null = null

/**
 * Draws the thumbnails with the SVG exporter, which is loaded only now: nobody pays for it until the browser is
 * first opened. Never rejects. When the exporter cannot be loaded the cards simply have no pictures, and the next
 * time the browser opens it tries again.
 */
export function loadThumbnails(): Promise<Thumbnails> {
  thumbnails ??= import('../../export/svg')
    .then(({ renderSvg }) => draw(renderSvg))
    .catch((error: unknown) => {
      console.error('The examples have no thumbnails: the SVG exporter could not be loaded', error)
      thumbnails = null
      return new Map<string, string | null>()
    })
  return thumbnails
}
