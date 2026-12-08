import { describe, expect, it } from 'vitest'
import { brokenAddress, brokenBytes, isSvgAddress } from './imageText'
import { ADDRESS_FORMS, addressIn, shownForm } from './testing/addressForms'
import { HONEST, TOO_MANY } from './testing/madePictures'

describe('an address as a browser reads it', () => {
  it.each(ADDRESS_FORMS.map((form) => [shownForm(form), form] as const))('%s: told as an SVG picture or as none, as the table says', (_, form) => {
    expect(isSvgAddress(addressIn(form, HONEST))).toBe(form.told)
  })

  it('tells every form that a browser draws', () => {
    expect(ADDRESS_FORMS.filter((form) => form.drawn && !form.told)).toEqual([])
  })

  it.each(ADDRESS_FORMS.filter((form) => form.drawn).map((form) => [shownForm(form), form] as const))('%s: its picture is counted', (_, form) => {
    expect(brokenAddress(addressIn(form, TOO_MANY))).toBe('too-many')
    expect(brokenAddress(addressIn(form, HONEST))).toBeNull()
  })

  it('still counts a picture in base64 behind a broken word: the rule for addresses takes the break out', () => {
    expect(brokenAddress(`data:image/svg+xml;ba\tse64,${btoa(TOO_MANY)}`)).toBe('too-many')
    expect(brokenAddress(`data:image/svg+xml;ba\tse64,${btoa(HONEST)}`)).toBeNull()
  })

  it('refuses a picture that holds a picture written out behind a broken word: the count takes the break out before the word is read', () => {
    const holding = `<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/svg+xml;ba&#9;se64,${encodeURIComponent(TOO_MANY)}"/></svg>`
    expect(brokenBytes(new TextEncoder().encode(holding))).toBe('not-a-picture')
  })
})
