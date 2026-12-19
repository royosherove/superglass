import { cutName } from '../drop/words'
import { sankeysAmong } from './index'
import type { DrawioPage, DrawioRead } from './index'
import { DRAWIO_LIMITS } from './limits'
import { asSankeyBy, asShapesBy, leftOutLine, noPageSays, pageNotReadSays, pagePastSays, pageReadSays, pageRefusedSays, pagesPastSays, pagesReadSays, readSays, sankeysSay } from './words'

/** A file that was read into diagrams. */
export type DrawioPages = Exclude<DrawioRead, { refused: unknown }>

/** A page of which a command or a tool makes a diagram, with what its answer says of the page, a sentence a line. */
export interface PageAnswered {
  page: DrawioPage
  /** What was read of the page, that it is a Sankey where it is one, then each kind that was left out. */
  lines: string[]
}

/** WHAT A COMMAND OR A TOOL ANSWERS ABOUT A FILE THAT WAS READ: the pages of which it makes a diagram, in the order of the file, and what it says around them. */
export interface FileAnswered {
  pages: PageAnswered[]
  /** What is said before the lines of the pages, and after them of the pages that were not read: nothing where one page is read. Last after them, where a page opened as a Sankey: how to open it as shapes; and where one was turned down as a Sankey: how to open it as one. */
  before: string[]
  after: string[]
}

/**
 * The page that a caller names: by its number where what it gave is a whole number, else by the name of its
 * diagram. Where there is no such page, or it is no diagram, the one sentence of the refusal. `file`: the name
 * of the file as a sentence says it. `by`: what the caller named the page with, as a sentence names it.
 */
export function pageWanted(read: DrawioPages, wanted: string | number, file: string, by: string): DrawioPage | { refused: string } {
  const typed = String(wanted).trim()
  const number = /^\d{1,6}$/.test(typed) ? Number(typed) : undefined
  const page = read.pages.find((one) => (number === undefined ? read.inFile > 1 && one.doc.name === typed : one.number === number))
  if (page) return page
  const not = read.notOpened.find((one) => one.number === number)
  if (not) return { refused: pageRefusedSays(file, not) }
  if (number !== undefined && number > DRAWIO_LIMITS.pages && number <= read.inFile) return { refused: pagePastSays(file, number) }
  return { refused: noPageSays(file, cutName(typed, DRAWIO_LIMITS.name), read.inFile, by) }
}

/**
 * What is answered about a file. Of a file of one page, and of the one page `chosen`, the answer is about that
 * page alone; of a file of several it says how many pages the file has, each page that is a diagram in a line of
 * its own, and then each page that was not read. `insteadBy`: what the caller adds or sends to have every page
 * as shapes, and to have a Sankey of the pages that were turned down, as its door writes each: the first is said
 * where a page of the answer opened as a Sankey, the second where one was turned down and is nearly a Sankey.
 */
export function answerOf(read: DrawioPages, file: string, insteadBy: { shapes: string; sankey: string }, chosen?: DrawioPage): FileAnswered {
  const one = chosen !== undefined || read.inFile === 1
  const answered = chosen ? [chosen] : read.pages
  const instead = [...(answered.some(({ sankey }) => sankey) ? [asShapesBy(insteadBy.shapes)] : []), ...(answered.some(({ nearly }) => nearly) ? [asSankeyBy(insteadBy.sankey)] : [])]
  const lineOf = ({ number, counts }: DrawioPage): string => (one ? readSays(file, { page: number, pages: read.inFile, ...counts }) : pageReadSays(number, counts))
  return {
    pages: answered.map((page) => ({ page, lines: [lineOf(page), ...sankeysSay(sankeysAmong([page])), ...page.leftOut.map(leftOutLine)] })),
    before: one ? [] : [pagesReadSays(file, read.inFile)],
    after: [...(one ? [] : [...read.notOpened.map(pageNotReadSays), ...pagesPastSays(read.inFile)]), ...instead],
  }
}
