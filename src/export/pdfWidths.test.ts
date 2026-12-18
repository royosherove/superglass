import { jsPDF } from 'jspdf'
import { describe, expect, it, vi } from 'vitest'
import { registerFont } from './pdf'
import { newPdfDocument } from './pdfPixels'
import { pdfMeasure } from './pdfWidths'

const cp = String.fromCodePoint
type Cut = [bold: boolean, italic: boolean]
const CUTS: Cut[] = [
  [false, false],
  [true, false],
  [false, true],
  [true, true],
]

/** Whole numbers by chance, the same at every run. */
function chance(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 0x1_0000_0000) * below)
  }
}

/** A document with the label font in it, the measure of this file and jsPDF's own answer for the same line. */
async function measures() {
  const pdf = newPdfDocument(jsPDF, 960, 540)
  const font = await registerFont(pdf)
  // The embedded font, which keeps a table of glyphs: without it the rows below would hold nothing.
  expect(font.familyPerCut).toBe(true)
  const ofJsPdf = (text: string, size: number, bold: boolean, italic: boolean): number => {
    pdf.setFont(font.family(bold, italic), font.style(bold, italic))
    pdf.setFontSize(size)
    return pdf.getTextWidth(text)
  }
  return { pdf, font, measure: pdfMeasure(pdf, font), ofJsPdf }
}

/** UTF-16 units from which the texts by chance are drawn: letters of several scripts, marks, halves of pairs, the scripts that jsPDF reshapes and their neighbours. */
const RANGES: [from: number, to: number][] = [
  [0x20, 0x7e],
  [0x20, 0x7e],
  [0xa0, 0x17f],
  [0x300, 0x36f],
  [0x370, 0x58f],
  [0x590, 0x8ff],
  [0x900, 0x97f],
  [0x2000, 0x206f],
  [0x4e00, 0x4e7f],
  [0xd800, 0xdfff],
  [0xfb00, 0xff0f],
  [0, 0xffff],
]

function textsByChance(count: number, longest: number, seed: number): string[] {
  const next = chance(seed)
  return Array.from({ length: count }, () => {
    const [from, to] = RANGES[next(RANGES.length)]
    const other = RANGES[next(RANGES.length)]
    return Array.from({ length: next(longest + 1) }, () => (next(4) === 0 ? String.fromCharCode(other[0] + next(other[1] - other[0] + 1)) : String.fromCharCode(from + next(to - from + 1)))).join('')
  })
}

describe('the width of a line in a PDF', () => {
  it('is the number that jsPDF answers, to the last bit, in every cut and at every size', async () => {
    const { measure, ofJsPdf } = await measures()
    const texts = [
      '',
      ' ',
      'Order service',
      'ledger-entry of customers, 2026: 100% (paid)',
      `e${cp(0x301)}`.repeat(40),
      `${cp(0x3b1)}${cp(0x3b2)} ${cp(0x436)}${cp(0x434)} ${cp(0x4e2d)}${cp(0x6587)}`,
      `${cp(0x1f600)}${cp(0x1d11e)} pair`,
      `${cp(0x644)}${cp(0x627)} ${cp(0x633)}${cp(0x644)}${cp(0x627)}${cp(0x645)}`,
      `${cp(0x5e9)}${cp(0x5dc)}${cp(0x5d5)}${cp(0x5dd)} and Latin`,
      `${cp(0xfedf)}${cp(0xfe8e)}`,
      'a'.repeat(2_000),
      ...textsByChance(300, 120, 7),
    ]
    const differ: string[] = []
    for (const [bold, italic] of CUTS) {
      for (const size of [0, 0.1, 6, 9.5, 11, 40 / 3, 24, 1000]) {
        for (const text of texts) {
          const [here, there] = [measure(text, size, bold, italic), ofJsPdf(text, size, bold, italic)]
          if (!Object.is(here, there)) differ.push(`${here} against ${there} at ${size}: ${Array.from(text.slice(0, 12), (unit) => unit.charCodeAt(0).toString(16)).join(' ')}`)
        }
      }
    }
    expect(differ.slice(0, 5)).toEqual([])
  })

  it('looks a letter up in the font once, however long the lines and however often they are asked', async () => {
    const { pdf, font, measure } = await measures()
    const line = 'order payment warehouse a ledger-entry of customers queue '.repeat(35)
    pdf.setFont(font.family(false, false), font.style(false, false))
    const lookedUp = vi.spyOn(pdf.getFont().metadata as { characterToGlyph: (unit: number) => number }, 'characterToGlyph')
    const askedOfJsPdf = vi.spyOn(pdf, 'getTextWidth')
    for (let times = 0; times < 200; times++) measure(line.slice(0, line.length - times), 6 + (times % 5), false, false)
    expect(lookedUp).toHaveBeenCalledTimes(new Set(line).size)
    expect(askedOfJsPdf).not.toHaveBeenCalled()
  })

  it('asks jsPDF itself wherever jsPDF would reshape the text before it measures it', async () => {
    const { pdf, measure } = await measures()
    const askedOfJsPdf = vi.spyOn(pdf, 'getTextWidth')
    const texts = [...Array.from({ length: 0x10000 }, (_, unit) => String.fromCharCode(unit)), ...textsByChance(4_000, 24, 11)]
    const reshapedUnasked: string[] = []
    let reshaped = 0
    for (const text of texts) {
      if (pdf.processArabic(text) === text) continue
      reshaped++
      askedOfJsPdf.mockClear()
      measure(text, 11, false, false)
      if (askedOfJsPdf.mock.calls.length !== 1) reshapedUnasked.push(Array.from(text, (unit) => unit.charCodeAt(0).toString(16)).join(' '))
    }
    expect(reshaped).toBeGreaterThan(100)
    expect(reshapedUnasked.slice(0, 5)).toEqual([])
  })

  it('asks jsPDF itself in a built-in font, which keeps no table of glyphs, and where a space is set between letters', async () => {
    const { pdf, font, measure, ofJsPdf } = await measures()
    const builtIn = pdfMeasure(pdf, { family: () => 'helvetica', style: () => 'normal' })
    const askedOfJsPdf = vi.spyOn(pdf, 'getTextWidth')
    const width = builtIn('Order service', 11, false, false)
    expect(askedOfJsPdf).toHaveBeenCalledTimes(1)
    pdf.setFont('helvetica', 'normal')
    expect(width).toBe(pdf.getTextWidth('Order service'))

    askedOfJsPdf.mockClear()
    pdf.setCharSpace(2)
    const spaced = measure('Order service', 11, false, false)
    expect(askedOfJsPdf).toHaveBeenCalledTimes(1)
    expect(spaced).toBe(ofJsPdf('Order service', 11, false, false))
    expect(pdf.getFont().fontName).toBe(font.family(false, false))
  })

  it('leaves the document at the cut and the size that were asked last, as the measure of jsPDF does', async () => {
    const { pdf, font, measure } = await measures()
    for (const [bold, italic] of CUTS) {
      measure('Order', 9.5 + (bold ? 1 : 0), bold, italic)
      expect([pdf.getFont().fontName, pdf.getFont().fontStyle, pdf.getFontSize()]).toEqual([font.family(bold, italic), font.style(bold, italic), 9.5 + (bold ? 1 : 0)])
    }
  })
})
