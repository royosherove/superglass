import { describe, expect, it } from 'vitest'
import { wellFormed } from './fields'

describe('a text made well formed', () => {
  const high = String.fromCodePoint(0xd83d)
  const low = String.fromCodePoint(0xde00)
  const unreadable = String.fromCodePoint(0xfffd)

  it('keeps every letter, a pair of surrogates among them', () => {
    const text = `Pilot ${high}${low} ${String.fromCodePoint(0x5d4, 0x5d9)}`
    expect(wellFormed(text)).toBe(text)
  })

  it('turns each half that stands alone into U+FFFD, so that the text can be percent-encoded', () => {
    expect(wellFormed(`${low}a${high}`)).toBe(`${unreadable}a${unreadable}`)
    expect(wellFormed(`${high}${high}${low}`)).toBe(`${unreadable}${high}${low}`)
    expect(() => encodeURIComponent(wellFormed(`a${high}`))).not.toThrow()
  })
})
