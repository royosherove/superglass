import { describe, expect, it } from 'vitest'
import { createDocument, createLayer } from '../model/defaults'
import { keepSheetTint } from '../model/layerSheet'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'

/** How much more of its colour the solid sheet of a layer wears (`Layer.sheetTint`), as a file says it and gives it back. */

function drawing(tint: number | undefined): ArchDocument {
  const doc = createDocument('quay')
  const layer = { ...createLayer('Deck', 0, 'deck'), solid: 1, sheetGlow: 0.4 }
  keepSheetTint(layer, tint)
  doc.layers = [layer]
  doc.groundLayerId = 'deck'
  return doc
}

type RawFile = { layers: Record<string, unknown>[] }
const written = (doc: ArchDocument) => (JSON.parse(serializeDocument(doc)) as RawFile).layers[0]

/** What the reader makes of a value under the word: the number that is kept and written again, and what is said of it. */
function read(value: unknown) {
  const raw = JSON.parse(serializeDocument(drawing(undefined))) as RawFile
  raw.layers[0].sheetTint = value
  const { doc, warnings } = parseDocument(raw)
  expect(written(doc).sheetTint).toBe(doc.layers[0].sheetTint)
  return { tint: doc.layers[0].sheetTint, said: warnings }
}

describe('a layer whose solid sheet wears more of its colour, in a file', () => {
  it.each([0.004, 0.35, 1])('%s comes back to the digit, as the last word of its layer, with nothing said', (tint) => {
    const text = serializeDocument(drawing(tint))
    const back = parseDocument(text)
    expect(back.warnings).toEqual([])
    expect(serializeDocument(back.doc)).toBe(text)
    expect(Object.keys(written(back.doc)).at(-1)).toBe('sheetTint')
    expect(back.doc.layers[0].sheetTint).toBe(tint)
  })

  it('a layer without the word writes none, and 0 and an empty value are no word', () => {
    expect(serializeDocument(drawing(undefined))).not.toContain('sheetTint')
    for (const none of [0, null]) expect(read(none)).toEqual({ tint: undefined, said: [] })
  })

  it.each([
    ['7', 7, 'was 7, not a number from 0 to 1'],
    ['minus 3', -3, 'was -3, not a number from 0 to 1'],
    ['a text past the bound', '7', 'was "7", not a number from 0 to 1'],
    ['a text that is no number', 'strong', 'was "strong", not a usable number'],
    ['true', true, 'was true, not a number'],
    ['a list', [0.4], 'was a list, not a number'],
  ])('%s is left out with one sentence that names the layer and the word', (_what, value, why) => {
    expect(read(value)).toEqual({ tint: undefined, said: [`Layer "deck": "sheetTint" ${why}; ignored.`] })
  })

  it('a number written as text is read as that number and told', () => {
    expect(read('0.5')).toEqual({ tint: 0.5, said: [expect.stringContaining('was the text "0.5", read as a number')] })
  })
})
