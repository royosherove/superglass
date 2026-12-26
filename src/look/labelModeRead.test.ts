import { describe, expect, it } from 'vitest'
import { LABEL_MODES } from '../model/choices'
import type { NodeStyle } from '../model/types'
import { readLabelMode } from './fields'

/**
 * How the name of one shape is shown, as an operation writes it in the style of the shape (`labelMode`): one of
 * the two words of the model is laid as written, null is written as a word taken away, a field that was not
 * written leaves the style alone, and anything else is refused by one sentence that names the field.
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
function read(raw: Record<string, unknown>): { style: Pick<NodeStyle, 'labelMode'>; refused: string[] } {
  const style: Pick<NodeStyle, 'labelMode'> = {}
  const fields = written(raw)
  readLabelMode(fields, style)
  return { style, refused: fields.refused }
}

describe('the label mode of one shape as an operation writes it', () => {
  it('reads the two words of the model and no third', () => {
    expect([...LABEL_MODES]).toEqual(['flat', 'billboard'])
  })

  it.each([...LABEL_MODES])('lays the word %s as it is written', (mode) => {
    expect(read({ labelMode: mode })).toEqual({ style: { labelMode: mode }, refused: [] })
  })

  it('writes null as a word taken away: the key is there with nothing in it, for the hand that lays the style', () => {
    const { style, refused } = read({ labelMode: null })
    expect(['labelMode' in style, style.labelMode, refused]).toEqual([true, undefined, []])
  })

  it('leaves a style alone where the field was not written', () => {
    expect(read({ fill: '#224466' })).toEqual({ style: {}, refused: [] })
  })

  it.each<[what: string, value: unknown]>([
    ['another word', 'none'],
    ['a word in capitals', 'FLAT'],
    ['a number', 1],
    ['a list that holds a word', ['flat']],
  ])('refuses %s by one sentence that names the field and its three values, and lays nothing', (_what, value) => {
    expect(read({ labelMode: value })).toEqual({ style: {}, refused: ['"style.labelMode" must be "flat", "billboard" or null.'] })
  })
})
