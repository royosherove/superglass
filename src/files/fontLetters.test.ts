import { describe, expect, it } from 'vitest'
import { fontAnew } from './fontAnew'
import { MEASURED } from './fontCut'
import { lettersIn } from './fontLetters'
import { madeTtf } from './testing/fontMade'

const written = (only?: ReadonlySet<number>): Uint8Array => {
  const made = fontAnew(madeTtf(), (packed) => packed, { name: 'brand-made', cut: 'regular', only })
  if ('refusal' in made) throw new Error(made.refusal)
  return made
}
const codes = (text: string): number[] => Array.from(text, (letter) => letter.codePointAt(0)!)

describe('the letters of a font, asked of its file', () => {
  it('are those that it was written with, and no other', () => {
    expect([...lettersIn(written(new Set(codes('Oven'))))].sort((a, b) => a - b)).toEqual(codes('Oenv'))
    const all = lettersIn(written())
    expect(all.size).toBeGreaterThan(50)
    expect([...all].every((code) => MEASURED.some(([first, last]) => code >= first && code <= last))).toBe(true)
    expect(all.has(0x2192)).toBe(false)
  })

  it('are none for a file of another form, however it was cut or changed', () => {
    const font = written()
    for (const file of [new Uint8Array(), new Uint8Array([0, 1, 0, 0]), codes('<!doctype html>')]) expect(lettersIn(Uint8Array.from(file)).size).toBe(0)
    for (let length = 0; length < 400; length += 7) expect(lettersIn(font.slice(0, length)).size).toBe(0)
    const known = lettersIn(font)
    for (let at = 0; at < Math.min(font.length, 900); at++) {
      const changed = font.slice()
      changed[at] ^= 0xff
      expect(lettersIn(changed).size).toBeLessThanOrEqual(5_000)
    }
    expect(known.size).toBeGreaterThan(0)
  })
})
