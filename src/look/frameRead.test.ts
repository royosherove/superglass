import { describe, expect, it } from 'vitest'
import type { NodeStyle } from '../model/types'
import { BRACKETS } from '../model/zoneWords'
import { readFrame } from './fields'

/**
 * The frame of a zone, as an operation writes it in the style of a shape (`frame`): "brackets" is laid as
 * written, "whole" and null are written as a word taken away, a field that was not written leaves the style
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
function read(raw: Record<string, unknown>): { style: Pick<NodeStyle, 'frame'>; refused: string[] } {
  const style: Pick<NodeStyle, 'frame'> = {}
  const fields = written(raw)
  readFrame(fields, style)
  return { style, refused: fields.refused }
}

/** A value that answers every question about itself with the word brackets, and counts how often it was asked. */
function sayingBrackets(): { value: object; asked: () => number } {
  let asked = 0
  const answer = (): string => {
    asked += 1
    return BRACKETS
  }
  return { value: { toString: answer, valueOf: answer, [Symbol.toPrimitive]: answer }, asked: () => asked }
}

describe('the frame of a zone as an operation writes it', () => {
  it('lays the word brackets as it is written', () => {
    expect(read({ frame: 'brackets' })).toEqual({ style: { frame: BRACKETS }, refused: [] })
  })

  it.each<[what: string, value: unknown]>([
    ['the word whole', 'whole'],
    ['null', null],
  ])('writes %s as a word taken away: the key is there with nothing in it, for the hand that lays the style', (_what, value) => {
    const { style, refused } = read({ frame: value })
    expect(['frame' in style, style.frame, refused]).toEqual([true, undefined, []])
  })

  it('leaves a style alone where the field was not written', () => {
    expect(read({ fill: '#224466', dash: 'dashed' })).toEqual({ style: {}, refused: [] })
  })

  it.each<[what: string, value: unknown]>([
    ['another word', 'ribbon'],
    ['a word in capitals', 'BRACKETS'],
    ['a number', 1],
    ['a list that holds the word', ['brackets']],
  ])('refuses %s by one sentence that names the field and its three values, and lays nothing', (_what, value) => {
    expect(read({ frame: value })).toEqual({ style: {}, refused: ['"style.frame" must be "brackets", "whole" or null.'] })
  })

  it('asks a value that is no text nothing: it is held against the two words as it is', () => {
    const { value, asked } = sayingBrackets()
    expect(read({ frame: value })).toEqual({ style: {}, refused: ['"style.frame" must be "brackets", "whole" or null.'] })
    expect(asked()).toBe(0)
  })
})
