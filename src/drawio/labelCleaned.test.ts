import { describe, expect, it } from 'vitest'
import { cleanText } from '../model/line'
import { markOf, MARKS_THAT_GO } from '../model/testing/unseenMarks'
import { labelOf } from './label'

describe('a label of a draw.io file, cleaned as every label of a diagram is', () => {
  it.each([
    ['plain', false],
    ['written as HTML', true],
  ])('%s keeps none of the marks that the cleaning of a label takes out, and of the others what that cleaning keeps', (_form, html) => {
    for (const gone of MARKS_THAT_GO) expect(labelOf(`North${gone}wind`, html)).toBe('Northwind')
    // The overrides and an isolate of direction, the space and the joiner of no width, a separator of lines and the control that ends a line.
    for (const code of [0x202d, 0x202e, 0x2066, 0x2069, 0x200b, 0x200d, 0x2028, 0x85]) {
      const text = `North${markOf(code)}wind`
      expect(labelOf(text, html)).toBe(cleanText(text, 'label'))
    }
  })
})
