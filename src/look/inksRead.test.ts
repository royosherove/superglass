import { describe, expect, it } from 'vitest'
import type { NodeStyle } from '../model/types'
import { readInks } from './fields'

/**
 * The inks of the label of one shape as an operation writes them in its style (`inks`): the word that this
 * build draws is laid as written, "none" and null are written as a word taken away, a field that was not
 * written leaves the style alone, and anything else is refused by one sentence that names the field and shows
 * nothing of what was sent.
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

function read(raw: Record<string, unknown>): { style: Pick<NodeStyle, 'inks'>; refused: string[] } {
  const style: Pick<NodeStyle, 'inks'> = {}
  const fields = written(raw)
  readInks(fields, style)
  return { style, refused: fields.refused }
}

const SENTENCE = '"style.inks" must be "shell", "code", "none" or null.'

describe('the inks of the label of one shape as an operation writes them', () => {
  it('lays the word shell as it is written', () => {
    expect(read({ inks: 'shell' })).toEqual({ style: { inks: 'shell' }, refused: [] })
  })

  it.each<[what: string, value: unknown]>([['the word none', 'none'], ['null', null]])('writes %s as a word taken away: the key is there with nothing in it, for the hand that lays the style', (_what, inks) => {
    const { style, refused } = read({ inks })
    expect(['inks' in style, style.inks, refused]).toEqual([true, undefined, []])
  })

  it('leaves a style alone where the field was not written', () => {
    expect(read({ fill: '#224466' })).toEqual({ style: {}, refused: [] })
  })

  it.each<[what: string, value: unknown]>([
    ['the word in capitals', 'SHELL'],
    ['None with a capital', 'None'],
    ['a word of a later build', 'rainbow'],
    ['no character', ''],
    ['a text of a megabyte', 'x'.repeat(1_000_000)],
    ['a number', 7],
    ['true', true],
    ['a list', ['shell']],
    ['an object', { shell: true }],
  ])('refuses %s by the one sentence, and lays nothing', (_what, inks) => {
    expect(read({ inks })).toEqual({ style: {}, refused: [SENTENCE] })
  })
})
