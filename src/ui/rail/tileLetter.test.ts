import { describe, expect, it } from 'vitest'
import { tileLetter } from './tileLetter'

/** Every letter is 0.6 of its size wide. */
const widthOf = (text: string, letter: number): number => text.length * 0.6 * letter

describe('the letters of a name on a tile', () => {
  it('are what the text of the interface gives them while every word has room', () => {
    expect(tileLetter('Short-term memory', 88, 12, 12, widthOf)).toBe(12)
    expect(tileLetter('Human gate', 88, 18, 12, widthOf)).toBe(18)
  })

  it('get smaller by half a px until the widest word has room', () => {
    // Twelve letters at 18 px are 129.6 px wide; at 12 px they are 86.4.
    expect(tileLetter('Orchestrator', 88, 18, 12, widthOf)).toBe(12)
    // Ten letters: 88 / 6 = 14.67, so 14.5 px.
    expect(tileLetter('Checkpoint', 88, 18, 12, widthOf)).toBe(14.5)
    expect(tileLetter('Production action gate', 88, 18, 12, widthOf)).toBe(14.5)
  })

  it('are never smaller than the least, also where a word is wider even then', () => {
    expect(tileLetter('a'.repeat(40), 88, 18, 12, widthOf)).toBe(12)
    expect(tileLetter('a'.repeat(40), 88, 12, 12, widthOf)).toBe(12)
  })

  it('count a word up to the hyphen that ends it: the page may break after a hyphen', () => {
    // "Binding-" is eight letters, "change" six: each has room at 18 px; the fourteen together would not.
    expect(tileLetter('Binding-change gate', 88, 18, 12, widthOf)).toBe(18)
    // Thirteen letters after the hyphen: wider than the tile even at the least.
    expect(tileLetter(`sub${String.fromCodePoint(0x2010)}orchestrators`, 88, 18, 12, widthOf)).toBe(12)
  })

  it('leave a name with no letters as it is', () => {
    expect(tileLetter('', 88, 18, 12, widthOf)).toBe(18)
    expect(tileLetter('   ', 88, 18, 12, widthOf)).toBe(18)
  })
})
