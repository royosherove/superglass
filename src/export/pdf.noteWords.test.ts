// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { drawnInPdf } from './testing/pdfDrawn'

/** A drawing of one sticky note with these words: a small document, or a plain note. */
function noteDrawing(label: string, labelAs?: 'markdown'): ArchDocument {
  const doc = createDocument('A note')
  doc.nodes.note = createNode({ id: 'note', layerId: doc.layers[0].id, kind: 'note', label, size: { width: 900, depth: 600 } })
  if (labelAs) doc.nodes.note.labelAs = labelAs
  return doc
}

describe('a sticky note in a PDF', () => {
  it('that is a small document is drawn, to the letter, as a plain note that holds its words', async () => {
    const typed = '# Plan\n\nBuy **fresh** milk at [the shop](https://shop.example/milk)\n\n- call *Ada*\n- `ship` it'
    const words = 'Plan\nBuy fresh milk at the shop\n- call Ada\n- ship it'
    const drawn = await drawnInPdf(noteDrawing(typed, 'markdown'))
    expect(drawn).toBe(await drawnInPdf(noteDrawing(words)))
    expect(drawn).not.toBe(await drawnInPdf(noteDrawing(typed)))
  })

  it('that is a small document of words that would be markup is drawn as those words: text, with what no file can carry left out', async () => {
    const [lt, gt, amp, quote, bell] = [60, 62, 38, 34, 7].map((code) => String.fromCodePoint(code))
    const [turnsLeft, markLeft] = [0x202e, 0x200f].map((code) => String.fromCodePoint(code))
    const typed = `${lt}b onload=${quote}x${quote}${gt} ${amp} **co${bell}unted** ${turnsLeft}ti${markLeft}`
    const drawn = await drawnInPdf(noteDrawing(typed, 'markdown'))
    expect(drawn).toBe(await drawnInPdf(noteDrawing(`${lt}b onload=${quote}x${quote}${gt} ${amp} co unted ti`)))
  })
})
