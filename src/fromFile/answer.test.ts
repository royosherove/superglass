import { describe, expect, it } from 'vitest'
import { readAnswer } from './answer'
import { unitsAsked } from './testing/asked'
import { CANNOT_TELL } from './words'

describe("what is read of an agent's words", () => {
  it('reads the first sentence, with a file name inside it kept whole', () => {
    expect(readAnswer('This is ci.yml, a GitHub Actions workflow that builds on every push.  I drew it.\nMore.')).toEqual({
      sentence: 'This is ci.yml, a GitHub Actions workflow that builds on every push.',
      cannotTell: false,
    })
  })

  it('knows the sentence that says it cannot tell, to the letter and in an agent’s own words', () => {
    expect(readAnswer(`${CANNOT_TELL} It looks like notes.`).cannotTell).toBe(true)
    expect(readAnswer("Sorry, I can't tell what this file is.").cannotTell).toBe(true)
    expect(readAnswer('This file cannot be told apart from a workflow, so I drew it.').cannotTell).toBe(false)
  })

  it('takes words with no full stop whole, and cuts a page', () => {
    expect(readAnswer('  A Terraform plan ').sentence).toBe('A Terraform plan')
    expect(readAnswer('x'.repeat(900)).sentence).toHaveLength(300)
    expect(readAnswer('')).toEqual({ sentence: '', cannotTell: false })
  })

  it("cuts a page on a character's edge: no half of a character is left", () => {
    expect(readAnswer(`${'x'.repeat(298)}${String.fromCodePoint(0x1f600)}${'y'.repeat(20)}`).sentence).toBe(`${'x'.repeat(298)}…`)
  })

  it('cuts a page before a flag written in several signs: no part of the flag is left', () => {
    const flag = String.fromCodePoint(0x1f3f4, 0xe0067, 0xe0062, 0xe0073, 0xe0063, 0xe0074, 0xe007f)
    expect(readAnswer(`${'x'.repeat(295)}${flag}${'y'.repeat(20)}`).sentence).toBe(`${'x'.repeat(295)}…`)
  })

  it('reads the first 3,000 units of what an agent said, and asks no pattern of more', () => {
    const page = 'word '.repeat(200_000)
    expect(readAnswer(page).sentence).toHaveLength(300)
    // The white space and the sentence's end are looked for in 2,999 units (the 3,000 less the space at their end), "cannot tell" in the 300 that are shown.
    expect(unitsAsked(() => readAnswer(page))).toBe(2 * 2999 + 300)
  })
})
