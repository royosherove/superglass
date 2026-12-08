import { describe, expect, it } from 'vitest'
import { oneLine } from './line'

describe('a text as one line', () => {
  it('reads a separator of lines or of paragraphs as a line break: a run of them with line breaks and tabs is one blank', () => {
    expect(oneLine('first\u2028second\u2029third')).toBe('first second third')
    expect(oneLine('first\r\n\u2028\t\u2029second')).toBe('first second')
  })

  it('keeps no blank of a separator at its ends', () => {
    expect(oneLine('\u2028first\u2029')).toBe('first')
  })

  it('loses the marks that turn the direction of the words after them, and the control characters', () => {
    expect(oneLine('in\u202Evoice\u0007 \u200Fone')).toBe('invoice one')
  })
})
