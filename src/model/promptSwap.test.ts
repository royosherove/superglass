import { describe, expect, it } from 'vitest'
import { promptSwapped, withPrompt } from './prompt'

/**
 * The label of a shape as its prompt changes: the old sign goes from the head of the first line that is not
 * empty, the new one comes, and with no new one the line is left without a sign. Every word is of a made-up bakery.
 */

const NONE = undefined

describe('the sign at the head of a label follows the prompt of its shape', () => {
  it.each<[what: string, label: string, from: string | undefined, to: string | undefined, kept: string]>([
    ['a new sign takes the place of the old one', '$ bakery status', '$', '>', '> bakery status'],
    ['an old sign with no space behind it goes too', '$ls', '$', '>', '> ls'],
    ['the old sign alone becomes the new sign alone', '$', '$', '>', '>'],
    ['with no prompt before, the sign and a space are laid', 'bakery status', NONE, '$', '$ bakery status'],
    ['with no prompt before, a line that begins with the sign is left', '$ bakery status', NONE, '$', '$ bakery status'],
    ['no sign is doubled where the words begin with the new one', '$ > bakery', '$', '>', '> bakery'],
    ['a line that had lost its old sign gets the new one', 'bakery status', '$', '>', '> bakery status'],
    ['the first line alone is turned', '$ bakery status\n$ bakery bake', '$', '>', '> bakery status\n$ bakery bake'],
    ['empty lines at the head are passed over and stay', '\n  \n$ bakery status', '$', '>', '\n  \n> bakery status'],
    ['a sign alone under empty lines stays on its line', '\n$\n  oven    2 trays', '$', '>', '\n>\n  oven    2 trays'],
    ['an empty label becomes the sign alone', '', NONE, '$', '$'],
    ['a prompt of several characters goes whole', 'quay ~ > ls', 'quay ~ >', '$', '$ ls'],
    ['a new sign that begins with the old one', '$ ls', '$', '$$', '$$ ls'],
    ['a line that begins with such a new sign already is left', '$$ ls', '$', '$$', '$$ ls'],
    ['a new sign that the old one begins with', '$$ ls', '$$', '$', '$ ls'],
    ['the same sign lays itself where it is missing', 'ls', '$', '$', '$ ls'],
  ])('%s', (_what, label, from, to, kept) => {
    expect(promptSwapped(label, from, to)).toBe(kept)
  })

  it.each<[what: string, label: string, from: string | undefined, kept: string]>([
    ['no prompt takes the sign and its space off', '$ bakery status', '$', 'bakery status'],
    ['no prompt leaves the words of a sign alone empty', '$', '$', ''],
    ['no prompt leaves a line that had lost its sign', 'bakery status', '$', 'bakery status'],
    ['no prompt takes one sign off, not a second', '$ $ bakery', '$', '$ bakery'],
    ['no prompt leaves the empty lines at the head', '\n\n$ bakery', '$', '\n\nbakery'],
    ['no prompt leaves a label of spaces alone', ' \n ', '$', ' \n '],
    ['no prompt before and none after: as it came', '$ bakery', NONE, '$ bakery'],
    ['no prompt leaves a name that begins with the sign and no blank', '$5 fee', '$', '$5 fee'],
    ['no prompt leaves a word that a longer sign begins', 'quayside', 'quay', 'quayside'],
    ['no prompt takes a sign that stands alone under empty lines off', '\n$\n  oven', '$', '\n\n  oven'],
    ['no prompt takes the sign and one blank off, and the blanks behind stay', '$   indented', '$', '  indented'],
    ['no prompt takes the sign off words that began with the sign and a blank by themselves: the two look the same', '$ als', '$', 'als'],
  ])('%s', (_what, label, from, kept) => {
    expect(promptSwapped(label, from, NONE)).toBe(kept)
  })

  it('there and back: a sign laid and taken off again gives the words back as they were', () => {
    for (const label of ['Oven', 'Fresh bread\nfrom 6', '', '\n\nOven', '$5 fee', '5 fee', 'quayside', '>> more', 'quays ~ >ls']) {
      for (const sign of ['$', '>', 'quay', 'quay ~ >']) {
        expect([label, sign, promptSwapped(promptSwapped(label, NONE, sign), sign, NONE)]).toEqual([label, sign, label])
      }
    }
  })

  it('what it lays is what the rule of a typed label keeps: laid twice is laid once', () => {
    for (const label of ['', 'ls', '$ ls', '\n\nls', 'quay ~ > ls', '> $ ls']) {
      for (const [from, to] of [[NONE, '$'], ['$', '>'], ['>', 'quay ~ >'], ['quay ~ >', '$']] as const) {
        const once = promptSwapped(label, from, to)
        expect(withPrompt(once, to)).toBe(once)
        expect(promptSwapped(once, to, to)).toBe(once)
      }
    }
  })
})
