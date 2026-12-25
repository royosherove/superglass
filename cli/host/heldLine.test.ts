import { describe, expect, it } from 'vitest'
import { builtinHarnesses, untestedNote } from '../../server/agent/harnesses'
import { MOST_NAME, MOST_NOTE, MOST_PATH, onOneLine } from './heldLine'

/** A text of a server held to one line: what goes out of it, and that an honest text stays to the letter. */

const char = (...codes: number[]): string => String.fromCodePoint(...codes)

describe('a text held to one line', () => {
  it.each([0, 9, 10, 13, 27, 127, 155, 0x61c, 0x200e, 0x200f, 0x202a, 0x202e, 0x2066, 0x2069])('loses the mark %d', (code) => {
    expect(onOneLine(`a${char(code)}b`, 10)).toBe('ab')
  })

  it('keeps an accent, a hyphen, letters of another script, the two joiners and an emoji with its mark', () => {
    const name = `d${char(233)}j${char(224)}-vu ${char(0x4e2d, 0x6587)} ${char(0x915, 0x94d, 8205, 0x937)} a${char(8204)}b ${char(0x2764, 65039)}`
    expect(onOneLine(name, MOST_NAME)).toBe(name)
  })

  it('is cut by letters: a letter outside the first plane is one', () => {
    expect(onOneLine(char(0x1f600).repeat(5), 3)).toBe(char(0x1f600).repeat(3))
  })

  it('leaves every name and every note of the built-in agents as the server says them', () => {
    const recipes = builtinHarnesses()
    expect(recipes.length).toBeGreaterThan(0)
    for (const recipe of recipes) {
      expect(onOneLine(recipe.name, MOST_NAME)).toBe(recipe.name)
      for (const note of [recipe.note, recipe.signedOut?.note, untestedNote(recipe)]) if (note !== undefined) expect(onOneLine(note, MOST_NOTE)).toBe(note)
    }
  })

  it('leaves the longest note of a server whole: the one that names a program of 1,000 letters', () => {
    const note = `"${'p'.repeat(1000)}" was not found on this machine.`
    expect(onOneLine(note, MOST_NOTE)).toBe(note)
  })

  it('leaves a folder with blanks and accents whole, as long as a path may be', () => {
    const folder = `/srv/${`dossier d${char(233)}j${char(224)} vu/`.repeat(2048)}`.slice(0, MOST_PATH)
    expect(onOneLine(folder, MOST_PATH)).toBe(folder)
  })
})
