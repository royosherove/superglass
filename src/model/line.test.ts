import { describe, expect, it } from 'vitest'
import { cutToBytes, oneLine } from './line'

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

describe('a text cut to a count of bytes', () => {
  const bytes = (text: string): number => new TextEncoder().encode(text).length
  const face = String.fromCodePoint(0x1f600)

  it('is left as it is where it has no more', () => {
    expect(cutToBytes('plan', 4)).toBe('plan')
    expect(cutToBytes(face, 4)).toBe(face)
  })

  it('is cut at a whole letter: a letter of several bytes that does not fit is left out whole', () => {
    expect(cutToBytes(`ab${face}c`, 5)).toBe('ab')
    expect(cutToBytes(`ab${face}c`, 6)).toBe(`ab${face}`)
    expect(bytes(cutToBytes(String.fromCodePoint(0x56fe).repeat(100), 100))).toBe(99)
  })
})
