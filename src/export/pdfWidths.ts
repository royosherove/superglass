import type { jsPDF } from 'jspdf'
import type { TextMeasurer } from './text'

/** What jsPDF keeps of a font that a document embeds: the glyph of a UTF-16 unit, and a glyph's advance in thousandths of the font size. */
interface GlyphTable {
  characterToGlyph: (unit: number) => number
  widthOfGlyph: (glyph: number) => number
}

/** The family and the style by which jsPDF selects a cut of the document's font. */
interface Cuts {
  family: (bold: boolean, italic: boolean) => string
  style: (bold: boolean, italic: boolean) => string
}

/** In a cut's kept advances: a unit that was not looked up yet. */
const NOT_READ = -1
/** In a cut's kept advances: a unit that jsPDF may reshape before it measures. */
const RESHAPED = -2

/**
 * True for a UTF-16 unit of the scripts that are written from right to left and of their presentation forms.
 * jsPDF passes every text through its parser of Arabic before it measures it: the parser replaces a letter by the
 * form that it takes beside its neighbours and joins pairs of them, and hands back every other text as it came.
 */
const reshaped = (unit: number): boolean => (unit >= 0x0590 && unit <= 0x08ff) || (unit >= 0xfb1d && unit <= 0xfeff)

/**
 * The sum of the advances of a text's units in the document's current font, each looked up in the font's table
 * the first time it is met; null for a text with a unit that jsPDF may reshape. Nothing where the current font
 * keeps no table of glyphs (a built-in font).
 */
function advancesOfCurrentFont(pdf: jsPDF): ((text: string) => number | null) | undefined {
  const table = pdf.getFont().metadata as Partial<GlyphTable> | undefined
  if (typeof table?.characterToGlyph !== 'function' || typeof table.widthOfGlyph !== 'function') return undefined
  const font = table as GlyphTable
  const kept = new Float64Array(0x10000).fill(NOT_READ)
  return (text) => {
    let sum = 0
    for (let at = 0; at < text.length; at++) {
      const unit = text.charCodeAt(at)
      let advance = kept[unit]
      if (advance === NOT_READ) advance = kept[unit] = reshaped(unit) ? RESHAPED : font.widthOfGlyph(font.characterToGlyph(unit)) || 0
      if (advance === RESHAPED) return null
      sum += advance
    }
    return sum
  }
}

/**
 * The measure of one making of a PDF: the width in points of a line set in a cut of the document's font, the
 * very number that jsPDF answers (`getTextWidth`). jsPDF walks its parser of Arabic over the text and finds the
 * glyph and the advance of every letter anew at each asking, and a long name is asked many times while it is
 * wrapped. Here a cut keeps the advance of a unit from the first asking, and a line's width is their sum in the
 * order of the line, scaled by the steps that jsPDF takes. jsPDF itself is asked for a text that it may reshape,
 * in a font without a table of glyphs, and where a space is set between letters. The document is left at the
 * cut and the size that were asked last, as jsPDF's own measure leaves it: the converter starts from them.
 */
export function pdfMeasure(pdf: jsPDF, font: Cuts): TextMeasurer {
  const cuts = new Map<string, ((text: string) => number | null) | undefined>()
  return (text, fontSize, bold, italic) => {
    const family = font.family(bold, italic)
    const style = font.style(bold, italic)
    pdf.setFont(family, style)
    pdf.setFontSize(fontSize)
    const cut = `${family}/${style}`
    if (!cuts.has(cut)) cuts.set(cut, advancesOfCurrentFont(pdf))
    const sum = pdf.getCharSpace() === 0 ? cuts.get(cut)?.(text) : undefined
    if (sum === null || sum === undefined) return pdf.getTextWidth(text)
    const size = pdf.getFontSize()
    return (((sum * (size / 1000)) / size) * size) / pdf.internal.scaleFactor
  }
}
