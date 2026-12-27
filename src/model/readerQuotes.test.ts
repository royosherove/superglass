import { describe, expect, it } from 'vitest'
import { QUOTED_TRIES } from '../testing/quotedTries'
import { createDocument } from './defaults'
import { parseDocument } from './validate'

describe('a text that the reader of a file quotes in a sentence', () => {
  it.each(QUOTED_TRIES)('stands between one pair of marks, a mark of quotation inside it as an apostrophe: $what', ({ drawing, said }) => {
    expect(parseDocument(drawing).warnings).toContain(said)
  })

  it('is said to the letter where it holds no mark of quotation but the apostrophe of a name', () => {
    const drawing = JSON.parse(JSON.stringify(createDocument('Plain')))
    drawing.layers[0].sheetGlow = "as bright as O'Hara's"
    expect(parseDocument(drawing).warnings).toContain(`Layer "${drawing.layers[0].id}": "sheetGlow" was "as bright as O'Hara's", not a usable number; ignored.`)
  })
})
