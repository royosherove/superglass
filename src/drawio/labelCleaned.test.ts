import { describe, expect, it } from 'vitest'
import { cleanText } from '../model/line'
import { markOf, MARKS_THAT_GO } from '../model/testing/unseenMarks'
import { labelOf } from './label'

describe('a label of a draw.io file, cleaned as every label of a diagram is', () => {
  it.each([
    ['plain', false],
    ['written as HTML', true],
  ])('%s keeps none of the marks that the cleaning of a label takes out, none that turns a line and no letter of no width; a separator of lines breaks the line', (_form, html) => {
    for (const gone of MARKS_THAT_GO) expect(labelOf(`North${gone}wind`, html)).toBe('Northwind')
    // The overrides and the isolates of direction, the space and the joiner of no width.
    for (const code of [0x202d, 0x202e, 0x2066, 0x2069, 0x200b, 0x200d]) expect(labelOf(`North${markOf(code)}wind`, html)).toBe('Northwind')
    // A separator of lines, and the control that ends a line as the cleaning of every label reads it.
    expect(labelOf(`North${markOf(0x2028)}wind`, html)).toBe('North\nwind')
    const ended = `North${markOf(0x85)}wind`
    expect(labelOf(ended, html)).toBe(cleanText(ended, 'label'))
  })
})
