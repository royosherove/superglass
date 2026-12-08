import type { CasePage } from '../../factory/case'
import type { Color } from '../../model/types'
import { parseHex } from '../../model/colors'
import { NAME } from '../../name.mjs'
import { drawLine, PDF_MIME, registerFont } from '../pdf'
import { newPdfDocument } from '../pdfPixels'
import { measureText } from '../text'
import type { TextMeasurer } from '../text'
import { CASE_PAGE, caseInks, caseLayout } from './layout'

/**
 * The business case as ONE landscape PDF page of 960 x 540, its words text that can be selected and searched.
 * Made in the page: it needs no server.
 */
export async function buildCasePdf(page: CasePage, background: Color): Promise<Blob> {
  const { jsPDF: JsPdf } = await import('jspdf')
  const pdf = newPdfDocument(JsPdf, CASE_PAGE.width, CASE_PAGE.height)
  pdf.setProperties({ title: page.title, subject: 'Business case', creator: NAME.display })
  const font = await registerFont(pdf)
  // A line the page's font cannot draw is measured as the browser will draw it.
  const measure: TextMeasurer = (text, fontSize, bold, italic) => {
    if (!font.covers(text)) return measureText(text, fontSize, bold, italic)
    pdf.setFont(font.family(bold, italic), font.style(bold, italic))
    pdf.setFontSize(fontSize)
    return pdf.getTextWidth(text)
  }
  const layout = caseLayout(page, caseInks(background), measure)
  const rgb = (color: Color): [number, number, number] => {
    const { r, g, b } = parseHex(color)
    return [r, g, b]
  }
  pdf.setFillColor(...rgb(layout.background))
  pdf.rect(0, 0, CASE_PAGE.width, CASE_PAGE.height, 'F')
  pdf.setLineWidth(0.5)
  for (const rule of layout.rules) {
    pdf.setDrawColor(...rgb(rule.color))
    pdf.line(rule.x1, rule.y, rule.x2, rule.y)
  }
  const sheet = { pdf, width: CASE_PAGE.width, font }
  for (const line of layout.lines) {
    const x = line.right ? line.x - measure(line.text, line.size, line.bold, false) : line.x
    drawLine(sheet, line.text, x, line.baseline, line.size, line.bold, line.color)
  }
  return new Blob([pdf.output('arraybuffer')], { type: PDF_MIME })
}
