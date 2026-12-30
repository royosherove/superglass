import { describe, expect, it } from 'vitest'
import { EVERY_KIND_OF_LETTER, NO_FONT_NAMES } from '../testing/deckFonts'
import { DECK_FONT, deckFont, FONT_NAME_AT_MOST, FONT_NAME_HOLDS, fontName } from './deckFont'

describe('the name of a font of a deck', () => {
  it.each(['Calibri', 'Segoe UI', 'Arial Narrow', 'Source Sans 3', 'PMingLiU-ExtB', '3Dumb', EVERY_KIND_OF_LETTER, 'a'.repeat(FONT_NAME_AT_MOST)])('"%s" is one, to the letter', (name) => {
    expect(fontName(name)).toBe(name)
  })

  it('is taken without the plain blanks at its two ends, however many they are', () => {
    expect(fontName('  Segoe UI ')).toBe('Segoe UI')
    expect(fontName(`${' '.repeat(100_000)}Calibri${' '.repeat(100_000)}`)).toBe('Calibri')
  })

  it.each(NO_FONT_NAMES)('%s is none', (_what, value) => {
    expect(fontName(value)).toBeNull()
  })

  it('says its bound in the words of what it holds', () => {
    expect(FONT_NAME_AT_MOST).toBe(64)
    expect(FONT_NAME_HOLDS).toContain('64 at the most')
  })
})

describe('the font that a deck is set in', () => {
  it('is the one asked for, without the blanks at its ends', () => {
    expect(deckFont(' Calibri ')).toBe('Calibri')
  })

  it.each([...NO_FONT_NAMES, ['nothing', undefined] as const])('is Arial Narrow for %s', (_what, value) => {
    expect(deckFont(value)).toBe(DECK_FONT)
    expect(DECK_FONT).toBe('Arial Narrow')
  })
})

describe('the font of a deck of a drawing that wears a brand', () => {
  it('is that of the brand, where nobody asked for another and it is the name of a font', () => {
    expect(deckFont(undefined, { font: { name: 'Kettle Sans' } })).toBe('Kettle Sans')
    expect(deckFont('Calibri', { font: { name: 'Kettle Sans' } })).toBe('Calibri')
    expect(deckFont(undefined, { font: { name: 'Kettle" b="' } })).toBe(DECK_FONT)
    expect(deckFont(undefined, {})).toBe(DECK_FONT)
  })
})
