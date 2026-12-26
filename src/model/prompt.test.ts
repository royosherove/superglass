import { describe, expect, it } from 'vitest'
import { isPrompt, PROMPT_IS, PROMPT_LENGTH, withPrompt } from './prompt'
import { PROMPTS_PARTLY_UNSEEN, PROMPTS_SEEN, PROMPTS_UNSEEN } from './testing/promptsUnseen'

/** The rule that keeps a prompt before the first line of a label, and what a prompt is. Every word here is of a made-up bakery. */

const SIGN = '$'
/** A character by its number: none that a person does not see is typed into this file. */
const mark = (code: number): string => String.fromCodePoint(code)

const KEPT: [what: string, label: string, kept: string][] = [
  ['lays the sign and a space before words that do not begin with it', 'bakery status', '$ bakery status'],
  ['leaves a first line that begins with the sign as typed', '$ bakery status', '$ bakery status'],
  ['leaves a sign with no space behind it as typed', '$ls', '$ls'],
  ['leaves the sign alone as it is', '$', '$'],
  ['makes an empty label the sign alone', '', '$'],
  ['makes a label of spaces and line breaks alone the sign alone', ' \n\n  ', '$'],
  ['passes over empty lines at the head, and they stay', '\n\nbakery status', '\n\n$ bakery status'],
  ['passes over a line of spaces alone at the head', '   \nbakery status', '   \n$ bakery status'],
  ['leaves every line after the first as typed', '$ bakery status\n  oven    2 trays\nbakery bake', '$ bakery status\n  oven    2 trays\nbakery bake'],
  ['lays the sign before the first line alone', 'bakery status\nbakery bake', '$ bakery status\nbakery bake'],
  ['keeps the spaces before the words, behind the sign and its space', '  bakery', '$   bakery'],
  ['reads the sign at the first character alone: spaces before a sign get a sign before them', ' $ bakery', '$  $ bakery'],
  ['takes a sign later in the first line for no sign at its head', 'loaf for $4', '$ loaf for $4'],
]

describe('a label keeps its prompt', () => {
  it.each(KEPT)('%s', (_what, label, kept) => {
    expect(withPrompt(label, SIGN)).toBe(kept)
  })

  it.each(KEPT)('and lays nothing a second time: %s', (_what, label) => {
    const once = withPrompt(label, SIGN)
    expect(withPrompt(once, SIGN)).toBe(once)
  })

  it.each(KEPT)('touches no label where no prompt is said: %s', (_what, label) => {
    expect(withPrompt(label, undefined)).toBe(label)
  })

  it('holds a prompt of several characters whole, and half of it is no prompt', () => {
    const prompt = 'quay ~ >'
    expect(withPrompt('ls', prompt)).toBe('quay ~ > ls')
    expect(withPrompt('quay ~ >ls', prompt)).toBe('quay ~ >ls')
    expect(withPrompt('quay ls', prompt)).toBe('quay ~ > quay ls')
  })
})

describe('what a prompt is', () => {
  it('is one line of 1 to 12 characters that the monospace font draws, and says so', () => {
    expect(PROMPT_LENGTH).toEqual({ least: 1, most: 12 })
    expect(PROMPT_IS).toBe('one line of 1 to 12 characters that the monospace font draws')
  })

  it.each(['$', '>', '#', '%', '>>>', 'quay ~ $', 'x'.repeat(12), mark(0x25b6), mark(0x2192), mark(0xe9)])('takes %j', (value) => {
    expect(isPrompt(value)).toBe(true)
  })

  it.each<[string, unknown]>([
    ['no character', ''],
    ['13 characters', 'x'.repeat(13)],
    ['100,000 characters', 'x'.repeat(100_000)],
    ['two lines', `$${mark(10)}>`],
    ['a line break at its end', `$${mark(10)}`],
    ['a carriage return', `$${mark(13)}`],
    ['a tab', `$${mark(9)}`],
    ['an escape', `${mark(27)}[31m$`],
    ['a delete', `$${mark(127)}`],
    ['a direction override', `${mark(0x202e)}$`],
    ['a right-to-left mark', `${mark(0x200f)}$`],
    ['an isolate', `${mark(0x2066)}$`],
    ['a space of no width', `$${mark(0x200b)}`],
    ['a separator of lines', `$${mark(0x2028)}`],
    ['a letter that the font does not draw', mark(0x4e2d)],
    ['a sign beyond the first plane', mark(0x1f600)],
    ['half of such a sign', mark(0x1f600).slice(0, 1)],
    ['a number', 7],
    ['true', true],
    ['null', null],
    ['a list that holds a prompt', ['$']],
    ['an object', { sign: '$' }],
  ])('takes no value with %s', (_what, value) => {
    expect(isPrompt(value)).toBe(false)
  })

  it.each([...PROMPTS_UNSEEN])('takes no value that nobody sees: %s', (_what, value) => {
    expect(isPrompt(value)).toBe(false)
  })

  it.each([...PROMPTS_PARTLY_UNSEEN])('takes no value with %s', (_what, value) => {
    expect(isPrompt(value)).toBe(false)
  })

  it.each([...PROMPTS_SEEN])('still takes %j, seen from its first character to its last', (value) => {
    expect(isPrompt(value)).toBe(true)
  })

  it('lays nothing unseen before a name: a value that is taken has no blank at either end and no soft hyphen', () => {
    const taken = [...PROMPTS_UNSEEN, ...PROMPTS_PARTLY_UNSEEN].map(([, value]) => value).filter(isPrompt)
    expect(taken).toEqual([])
    for (const sign of PROMPTS_SEEN) expect(withPrompt('bakery status', sign)).toBe(`${sign} bakery status`)
  })
})
