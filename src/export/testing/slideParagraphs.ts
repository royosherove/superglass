import JSZip from 'jszip'
import type { ArchDocument } from '../../model/types'
import { buildPptx } from '../pptx'

/*
 * The paragraphs of the slides of a deck, read back from the file: for the rows that hold that no slide has a
 * paragraph which PowerPoint would refuse.
 */

/** The XML of every slide of a deck. */
export async function slidesIn(deck: ArrayBuffer): Promise<string[]> {
  const zip = await JSZip.loadAsync(deck)
  const slides = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
  return Promise.all(slides.map((name) => zip.files[name].async('string')))
}

/** The XML of every slide of the deck of a drawing. */
export const slidesOf = async (doc: ArchDocument): Promise<string[]> => slidesIn(await (await buildPptx(doc)).arrayBuffer())

const RUN = /<a:(r|fld)\b[^>]*>.*?<\/a:\1>/gs
const PROPERTIES = /<a:pPr\b[^>]*\/>|<a:pPr\b[^>]*>.*?<\/a:pPr>/gs
/** The properties of a paragraph twice with no run between them, or behind a run with no run after them. */
const PROPERTIES_WITHOUT_A_RUN = /\{P\}\{P\}|\{R\}\{P\}(?!\{R\})/
const EMPTY_TEXT = /<a:t><\/a:t>|<a:t\/>/

/**
 * How many paragraphs and runs these slides hold, and the paragraphs among them that no slide may hold: one
 * that says its properties with no run to follow them where it has runs, and one with a run of no text.
 */
export function paragraphsIn(slides: string[]): { paragraphs: number; runs: number; unsound: string[] } {
  const all = slides.flatMap((slide) => slide.match(/<a:p>.*?<\/a:p>/gs) ?? [])
  const unsound = all.filter((paragraph) => EMPTY_TEXT.test(paragraph) || PROPERTIES_WITHOUT_A_RUN.test(paragraph.replace(RUN, '{R}').replace(PROPERTIES, '{P}')))
  return { paragraphs: all.length, runs: all.reduce((sum, paragraph) => sum + (paragraph.match(RUN)?.length ?? 0), 0), unsound }
}
