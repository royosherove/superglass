import { createDocument } from '../../model/defaults'
import type { ArchDocument, Color } from '../../model/types'
import { loadSample, SAMPLES } from '../index'
import type { SampleInfo } from '../index'
import { summarize, summaryText } from './summary'
import { thumbnailMarkup } from './thumbnail'
import type { SvgRenderer } from './thumbnail'

/**
 * What the examples browser shows: one card per example and one for a blank diagram, under three headings: the
 * AI factories (examples with scenarios of their own), then the rest with the blank diagram at its end, then
 * what is made with gaps, to finish.
 * Samples marked `unlisted` (the diagrams kept for tests and screenshots) are for developers only: they have no
 * card, and are opened with `?sample=<id>`.
 * The examples never change while the app runs, so the cards and their thumbnails are worked out once.
 */

/** The samples that get a card, in the order of the list. */
const LISTED = SAMPLES.filter((sample) => !sample.unlisted)

/** Id of the card that starts an empty diagram (not a sample id). */
export const BLANK = 'blank'

/**
 * The headings of the browser, in order: the AI factory examples come first, then every other example, and last
 * the examples made with gaps, to finish.
 */
export const SECTIONS = ['AI factories', 'More examples', 'To finish'] as const
export type ExampleSection = (typeof SECTIONS)[number]

/** The heading a sample's card is listed under. */
function sectionOf(sample: SampleInfo): ExampleSection {
  return sample.toFinish ? SECTIONS[2] : sample.factory ? SECTIONS[0] : SECTIONS[1]
}

export interface ExampleCard {
  /** A sample id, or `BLANK`. */
  id: string
  name: string
  description: string
  /** The heading the card is listed under. */
  section: ExampleSection
  /**
   * "3 layers, 25 shapes", plus ", 3 diagrams inside" when shapes explode into diagrams of their own.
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
function build(id: string): ArchDocument | null {
  try {
    return loadSample(id)
  } catch (error) {
    console.error(`The example "${id}" could not be built`, error)
    return null
  }
}

function cardFor(id: string, name: string, description: string, section: ExampleSection, doc: ArchDocument): ExampleCard {
  return { id, name, description, section, meta: summaryText(summarize(doc)), background: doc.settings.background }
}

let cards: ExampleCard[] | null = null

/**
 * The cards in the order they are shown: the AI factories, then the other examples and a blank diagram, then
 * the examples to finish.
 */
export function exampleCards(): readonly ExampleCard[] {
  if (cards) return cards
  const blank: ExampleCard = {
    id: BLANK,
    name: 'Blank diagram',
    description: 'An empty sheet to draw your own diagram on.',
    section: SECTIONS[1],
    meta: '',
    background: createDocument().settings.background,
  }
  const inOrder: ExampleCard[] = []
  // The registry lists the AI factories first; sorting by heading keeps them together whatever its order.
  for (const section of SECTIONS) {
    for (const sample of LISTED) {
      if (sectionOf(sample) !== section) continue
      const doc = build(sample.id)
      if (doc) inOrder.push(cardFor(sample.id, sample.name, sample.description, section, doc))
    }
    // The blank diagram is the last card under its heading, not the last card of all.
    if (section === blank.section) inOrder.push(blank)
  }
  cards = inOrder
  return cards
}

/** Thumbnail markup per sample id; an id that is missing or null has no picture and shows a placeholder. */
export type Thumbnails = ReadonlyMap<string, string | null>

function draw(render: SvgRenderer): Thumbnails {
  const out = new Map<string, string | null>()
  for (const sample of LISTED) {
    const doc = build(sample.id)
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
