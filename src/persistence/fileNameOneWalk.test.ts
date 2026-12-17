import { afterEach, describe, expect, it, vi } from 'vitest'
import { OBEYED } from '../api/fields'
import { showsNothing } from '../api/unseen'
import { everyText, inNumbers } from '../model/testing/everyText'
import { FILE_EXTENSION, fileNameFor } from './fileName'

const units = (...codes: number[]): string => String.fromCharCode(...codes)

describe('the name of a file, made in one walk and held against one replace after another', () => {
  // A letter, a space, a tab, a sign that no file name holds, a full stop, a mark that nobody sees, the space that does not break,
  // an accent that joins the letter before it, and the two halves of a face.
  const ALPHABET = ['x', ' ', '\t', ':', '.', units(0x200b), units(0xa0), units(0x301), units(0xd83d), units(0xde00)]

  /** The name of a diagram's file as the replaces made it, for a name that ends with no ending of a file and is no name of a device. */
  function nameAsItWas(name: string): string {
    const seen = name.replace(/\p{Cs}/gu, '').replace(OBEYED, '').replace(/(?<!\p{Extended_Pictographic})\p{Variation_Selector}+/gu, '')
    // oxlint-disable-next-line no-control-regex -- the control characters are part of what a file name must not hold
    const spaced = seen.normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ')
    const base = Array.from(spaced).slice(0, 80).join('').replace(/^[. ]+|[. ]+$/g, '')
    return `${showsNothing(base) ? 'Untitled diagram' : base}${FILE_EXTENSION}`
  }

  it('names every text of up to five letters of an alphabet of ten as the replaces did: 111,111 texts', () => {
    const otherwise: string[] = []
    const texts = everyText(ALPHABET, 5, (text) => {
      if (fileNameFor(text) !== nameAsItWas(text) && otherwise.length < 3) otherwise.push(inNumbers(text))
    })
    expect({ texts, otherwise }).toEqual({ texts: 111_111, otherwise: [] })
  }, 120_000)

  it('cuts a name at eighty characters as the replaces did, where a face stands at the cut', () => {
    const face = units(0xd83d, 0xde00)
    const otherwise: string[] = []
    for (let letters = 76; letters <= 82; letters += 1) {
      for (const name of [`${'x'.repeat(letters)}${face.repeat(4)}`, `${face.repeat(letters)}xx`, `${'x'.repeat(letters)} ${face}  ${face}`]) {
        if (fileNameFor(name) !== nameAsItWas(name)) otherwise.push(`${letters}: ${inNumbers(name)}`)
      }
    }
    expect(otherwise).toEqual([])
  })
})

describe('what a long name costs where the name of a file is made of it', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('reads a name of 200,000 units with one replace of a text that long, which takes its ending off, and makes no list of all its letters', () => {
    const name = units(0x78, 0x09, 0x78, 0x200b, 0x3a).repeat(40_000)
    const replaced = vi.spyOn(String.prototype, 'replace')
    const listed = vi.spyOn(Array, 'from')
    expect(fileNameFor(name)).toBe(`${'x x '.repeat(20).trim()}${FILE_EXTENSION}`)
    const long = (text: unknown): boolean => typeof text === 'string' && text.length >= name.length / 4
    expect({ replaced: replaced.mock.contexts.filter(long).length, listed: listed.mock.calls.filter(([letters]) => long(letters)).length }).toEqual({ replaced: 1, listed: 0 })
  })
})
