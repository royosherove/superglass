// @vitest-environment jsdom
import { jsPDF } from 'jspdf'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'
import { buildPdf } from './pdf'

/** How often a document was asked to make the list of its fonts. */
const fontLists = vi.hoisted(() => ({ made: 0 }))
vi.mock('./pdfPixels', async (original) => {
  const real = await original<typeof import('./pdfPixels')>()
  return {
    ...real,
    newPdfDocument: (...args: Parameters<typeof real.newPdfDocument>) => {
      const pdf = real.newPdfDocument(...args)
      const list = pdf.getFontList
      pdf.getFontList = () => (fontLists.made++, list())
      return pdf
    },
  }
})

/** A mark that joins the letter before it and has no width of its own. */
const MARK = String.fromCodePoint(0x301)
const WORDS = ['order', 'payment', 'warehouse', 'a', 'ledger-entry', 'of', 'customers', 'queue']

/** A name of that many letters in everyday words; `first` says with which word it begins. */
function inWords(letters: number, first = 0): string {
  let name = WORDS[first % WORDS.length]
  for (let at = first + 1; name.length < letters; at++) name += ` ${WORDS[at % WORDS.length]}`
  return name.slice(0, letters).trimEnd()
}

/** A drawing of that many boxes of the usual size, each with its name. */
function boxes(count: number, name: (at: number) => string): ArchDocument {
  const doc = createDocument('Long names')
  for (let at = 0; at < count; at++) doc.nodes[`s${at}`] = createNode({ id: `s${at}`, layerId: doc.layers[0].id, label: name(at), x: (at % 50) * 200, z: Math.floor(at / 50) * 200 })
  return doc
}

/** What one making of a PDF asks of jsPDF and hands to the converter. */
interface Making {
  /** The letters of all the texts whose width jsPDF was asked for. */
  lettersMeasuredByJsPdf: number
  /** The lines of text of every page, as the converter is handed them. */
  lines: string[]
  /** How many pages the converter was handed. */
  pages: number
  /** How often the document made the list of its fonts. */
  fontListsMade: number
}

async function making(doc: ArchDocument): Promise<Making> {
  // jsPDF keeps the methods of every document in `API`: its own type of that table names no measure.
  const widths = vi.spyOn(jsPDF.API as unknown as Pick<jsPDF, 'getTextWidth'>, 'getTextWidth')
  const pages = vi.spyOn(DOMParser.prototype, 'parseFromString')
  fontLists.made = 0
  await buildPdf(doc)
  return {
    lettersMeasuredByJsPdf: widths.mock.calls.reduce((letters, [text]) => letters + text.length, 0),
    lines: pages.mock.calls.flatMap(([svg]) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((line) => line[1])),
    pages: pages.mock.calls.length,
    fontListsMade: fontLists.made,
  }
}

describe('a PDF of a drawing with long names', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  // Held as counts, so no clock is read. jsPDF was asked for the width of about six letters for each letter of
  // such a name, and of twelve where the name is one word; a cut of the font now keeps the width of a letter.
  it('60 boxes named with 2,000 letters: jsPDF is asked for the width of no line of a name', async () => {
    const { lettersMeasuredByJsPdf, lines } = await making(boxes(60, (at) => inWords(2_000, at)))
    expect(lines.length).toBeGreaterThan(60 * 40)
    expect(lettersMeasuredByJsPdf, `${lettersMeasuredByJsPdf} letters measured by jsPDF for 60 names of 2,000 letters`).toBeLessThan((60 * 2_000) / 10)
  })

  // The converter asks for the list at every element that names a font, and each line of a name is one.
  it('60 boxes named with 2,000 letters: the document makes the list of its fonts once for a page, not once for a line', async () => {
    const { fontListsMade, lines, pages } = await making(boxes(60, (at) => inWords(2_000, at)))
    expect(lines.length).toBeGreaterThan(60 * 40)
    // Once more where the making puts its font into the document.
    expect(fontListsMade).toBe(pages + 1)
  })

  /** The letters of a text without the spaces between its words: a line ends at a space or behind a hyphen. */
  const letters = (text: string): string => text.replaceAll(' ', '')
  const names: [string, string][] = [
    ['the longest name that a file may give, in words', inWords(LIMITS.label)],
    ['a name of one long word', 'a'.repeat(2_000)],
    ['a name of letters that each carry a mark', `e${MARK}`.repeat(1_000)],
  ]
  it.each(names)('%s stands whole on its page, and jsPDF is asked for the width of none of its lines', async (_, name) => {
    const { lettersMeasuredByJsPdf, lines } = await making(boxes(1, () => name))
    expect(letters(lines.join(''))).toContain(letters(name))
    expect(lettersMeasuredByJsPdf, `${lettersMeasuredByJsPdf} letters measured by jsPDF for ${name.length} letters`).toBeLessThan(name.length / 10)
  })
})
