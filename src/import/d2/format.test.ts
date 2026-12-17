import { describe, expect, it } from 'vitest'
import { tell, TELL_BYTES, toldByNameAmong } from '../../drop/tell'
import type { Lists } from '../../drop/tell'
import { drawio } from '../drawio/format'
import { d2 } from './format'
import { sample } from './testing/sample'

/** A list of these rows' own: draw.io's row and D2's, whatever the app's list holds. */
const WITH_D2: Lists = { formats: [drawio, d2], neverRead: [] }
const WITHOUT_D2: Lists = { formats: [drawio], neverRead: [] }

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
const told = (text: string, name: string, lists = WITH_D2): string => {
  const bytes = bytesOf(text)
  return tell(bytes.slice(0, TELL_BYTES), bytes.length, name, lists)
}

describe('the row of D2, asked by the teller', () => {
  it('names by its endings what is a D2 file’s own alone, and offers no ending besides', () => {
    expect(d2.endings).toEqual(['.d2'])
    for (const key of ['alsoOffered', 'toldAlso', 'head']) expect(d2).not.toHaveProperty(key)
  })

  it('is told by the ending of its name, in any letter case, and by the name alone', () => {
    expect(told('a -> b', 'plan.d2')).toBe('d2')
    expect(told('a -> b', 'Plan.D2')).toBe('d2')
    expect(toldByNameAmong('Plan.D2', WITH_D2)).toBe('d2')
  })

  it('is D2 where its text begins with the word that a text STL begins with', () => {
    const head = sample.bytes.slice(0, TELL_BYTES)
    expect(new TextDecoder().decode(head).startsWith('solid')).toBe(true)
    expect(tell(head, sample.bytes.length, sample.name, WITH_D2)).toBe('d2')
    expect(tell(head, sample.bytes.length, sample.name, WITHOUT_D2)).toBe('stl')
  })

  it('is told of any text that is named .d2, and not of bytes with a zero byte among the first that the teller reads', () => {
    const zero = String.fromCodePoint(0)
    expect(told('NAME=value\nOTHER=value', 'notes.d2')).toBe('d2')
    expect(told(`a -> b${zero}`, 'plan.d2')).not.toBe('d2')
    expect(told(`${'a;'.repeat(TELL_BYTES / 2)}${zero}`, 'plan.d2')).toBe('d2')
  })

  it('leaves a file that says what it is by its first bytes what it is, though its name ends in .d2', () => {
    expect(told('{"format":"superglass","version":7,"nodes":{}}', 'x.d2')).toBe('diagram')
    expect(told('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'x.d2')).toBe('svg')
  })

  it('is not told of D2 text whose name does not end in .d2: D2 has no first words', () => {
    expect(told('a -> b: sends', 'plan')).toBe('unknown')
    expect(told('a -> b: sends', 'plan.txt')).toBe('unknown')
    expect(told('a -> b: sends', 'plan.d2.txt')).toBe('unknown')
  })
})
