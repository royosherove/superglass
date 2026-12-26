import { describe, expect, it } from 'vitest'
import { isPrompt } from '../model/prompt'
import type { NodeStyle } from '../model/types'
import { readPrompt } from './fields'

/**
 * The prompt of one shape as an operation writes it in the style of the shape (`prompt`): a sign that the model
 * takes is laid as written, null is written as a word taken away, a field that was not written leaves the style
 * alone, and anything else is refused by one sentence that names the field and shows nothing of what was sent.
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

function read(raw: Record<string, unknown>): { style: Pick<NodeStyle, 'prompt'>; refused: string[] } {
  const style: Pick<NodeStyle, 'prompt'> = {}
  const fields = written(raw)
  readPrompt(fields, style)
  return { style, refused: fields.refused }
}

const SENTENCE = '"style.prompt" must be one line of 1 to 12 characters that the monospace font draws and not the word "none", "null" or "undefined" in small or capital letters, or null, which takes the prompt off.'

describe('the prompt of one shape as an operation writes it', () => {
  it.each(['$', '>', 'quay ~ >', '%', 'twelve chars', 'none >', 'nulls', 'no'])('lays the sign %s as it is written', (prompt) => {
    expect(read({ prompt })).toEqual({ style: { prompt }, refused: [] })
  })

  it('writes null as a word taken away: the key is there with nothing in it, for the hand that lays the style', () => {
    const { style, refused } = read({ prompt: null })
    expect(['prompt' in style, style.prompt, refused]).toEqual([true, undefined, []])
  })

  it('takes no word of those letters for a prompt, though a file may say a sign of them: the model takes each', () => {
    expect(['None', 'null', 'UNDEFINED'].map((word) => [isPrompt(word), read({ prompt: word }).refused.length])).toEqual([[true, 1], [true, 1], [true, 1]])
  })

  it('leaves a style alone where the field was not written', () => {
    expect(read({ fill: '#224466' })).toEqual({ style: {}, refused: [] })
  })

  it.each<[what: string, value: unknown]>([
    ['the word none, which takes nothing off', 'none'],
    ['None with a capital', 'None'],
    ['NONE in capitals', 'NONE'],
    ['nOnE in mixed letters', 'nOnE'],
    ['the word null', 'null'],
    ['NULL in capitals', 'NULL'],
    ['the word undefined', 'undefined'],
    ['Undefined with a capital', 'Undefined'],
    ['no character', ''],
    ['thirteen characters', 'thirteen char'],
    ['a text of a megabyte', 'x'.repeat(1_000_000)],
    ['two lines', '$\n>'],
    ['a tab', '$\t'],
    ['an escape', String.fromCharCode(27) + '[31m'],
    ['a mark that turns the direction', String.fromCharCode(0x202e) + '$'],
    ['a number', 4],
    ['true', true],
    ['a list that holds a sign', ['$']],
    ['an object', { sign: '$' }],
  ])('refuses %s by the one sentence, which shows nothing of it', (_what, value) => {
    expect(read({ prompt: value })).toEqual({ style: {}, refused: [SENTENCE] })
  })
})
