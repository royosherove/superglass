import { describe, expect, it } from 'vitest'
import { readingSeconds } from './index'

/** How long a caption takes to read (docs/design/ai-factory-spec.md, 5.3): the one definition. */
describe('readingSeconds: one second and one more for every 17 characters, between 1.5 s and 9 s', () => {
  it('is 1 and 1 for every 17 characters', () => {
    expect(readingSeconds('x'.repeat(17))).toBe(2)
    expect(readingSeconds('x'.repeat(34))).toBe(3)
    expect(readingSeconds('x'.repeat(51))).toBe(4)
    expect(readingSeconds('A ticket is assigned to the agent.')).toBe(3)
    expect(readingSeconds('x'.repeat(85))).toBeCloseTo(6, 9)
  })

  it('is never under 1.5 s: no caption, or a word', () => {
    expect(readingSeconds('')).toBe(1.5)
    expect(readingSeconds('   ')).toBe(1.5)
    expect(readingSeconds('  Hi  ')).toBe(1.5)
    expect(readingSeconds('x'.repeat(8))).toBe(1.5)
    expect(readingSeconds('x'.repeat(9))).toBeGreaterThan(1.5)
  })

  it('is never over 9 s, however long the caption', () => {
    expect(readingSeconds('x'.repeat(136))).toBe(9)
    expect(readingSeconds('x'.repeat(137))).toBe(9)
    expect(readingSeconds('x'.repeat(1000))).toBe(9)
  })

  it('counts characters as a reader sees them, and not the space around the caption', () => {
    expect(readingSeconds(`  ${'x'.repeat(17)}  `)).toBe(2)
    // Seventeen letters with an accent, and seventeen signs that take two code units each.
    expect(readingSeconds('é'.repeat(17))).toBe(2)
    expect(readingSeconds('😀'.repeat(17))).toBe(2)
  })

  it('answers for what is not a text', () => {
    expect(readingSeconds(undefined as unknown as string)).toBe(1.5)
    expect(readingSeconds(null as unknown as string)).toBe(1.5)
  })
})
