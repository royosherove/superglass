import { describe, expect, it } from 'vitest'
import type { NodeStyle } from '../model/types'
import { TAB } from '../model/zoneWords'
import { readTitleAs } from './fields'

/**
 * The title of a zone on a tab, as an operation writes it in the style of a shape (`titleAs`): "tab" is laid as
 * written, "corner" and null are written as a word taken away, a field that was not written leaves the style
 * alone, and anything else is refused by one sentence that names the field.
 */

/** A stand-in for the reader of the fields of an operation: one written style, named under `style.`. */
function written(raw: Record<string, unknown>) {
  const refused: string[] = []
  const sent = (key: string): unknown => (Object.hasOwn(raw, key) ? raw[key] : undefined)
  return {
    refused,
    isNull: (key: string): boolean => sent(key) === null,
    path: (key: string): string => `style.${key}`,
    taken<T>(key: string, read: (value: unknown) => T | undefined, refusal: string): T | undefined {
      const value = sent(key)
      if (value === undefined || value === null) return undefined
      const made = read(value)
      if (made === undefined) refused.push(refusal)
      return made
    },
  }
}

/** What the reader leaves in a style that was empty, and what it refused. */
function read(raw: Record<string, unknown>): { style: Pick<NodeStyle, 'titleAs'>; refused: string[] } {
  const style: Pick<NodeStyle, 'titleAs'> = {}
  const fields = written(raw)
  readTitleAs(fields, style)
  return { style, refused: fields.refused }
}

const MUST_BE = '"style.titleAs" must be "tab", "corner" or null.'

/** A value that answers every question about itself with the word tab, and counts how often it was asked. */
function sayingTab(): { value: object; asked: () => number } {
  let asked = 0
  const answer = (): string => {
    asked += 1
    return TAB
  }
  return { value: { toString: answer, valueOf: answer, [Symbol.toPrimitive]: answer }, asked: () => asked }
}

describe('the title of a zone on a tab as an operation writes it', () => {
  it('lays the word tab as it is written', () => {
    expect(read({ titleAs: 'tab' })).toEqual({ style: { titleAs: TAB }, refused: [] })
  })

  it.each<[what: string, value: unknown]>([
    ['the word corner', 'corner'],
    ['null', null],
  ])('writes %s as a word taken away: the key is there with nothing in it, for the hand that lays the style', (_what, value) => {
    const { style, refused } = read({ titleAs: value })
    expect(['titleAs' in style, style.titleAs, refused]).toEqual([true, undefined, []])
  })

  it('leaves a style alone where the field was not written, also where the frame was', () => {
    expect(read({ fill: '#224466', frame: 'brackets' })).toEqual({ style: {}, refused: [] })
  })

  it.each<[what: string, value: unknown]>([
    ['another word', 'flag'],
    ['a word in capitals', 'TAB'],
    ['the word that takes brackets off', 'whole'],
    ['a number', 1],
    ['a list that holds the word', ['tab']],
  ])('refuses %s by one sentence that names the field and its three values, and lays nothing', (_what, value) => {
    expect(read({ titleAs: value })).toEqual({ style: {}, refused: [MUST_BE] })
  })

  it('asks a value that is no text nothing: it is held against the two words as it is', () => {
    const { value, asked } = sayingTab()
    expect(read({ titleAs: value })).toEqual({ style: {}, refused: [MUST_BE] })
    expect(asked()).toBe(0)
  })
})
