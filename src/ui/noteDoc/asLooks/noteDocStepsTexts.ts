import { blocksOfMarks, marksOfBlocks, picturesOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import type { ExplanationBlock } from '../../../model/types'

/**
 * For the rows of this folder: texts as a person may type them in the Markdown field of a sticky note, each with
 * what the way to blocks and back makes of it. The texts are made up; what is not seen in a line is written by
 * its number.
 */

export const sign = (...points: number[]): string => String.fromCodePoint(...points)
export const HEBREW = sign(0x5e9, 0x5dc, 0x5d5, 0x5dd)
export const FACE = sign(0x1f600)
const FAMILY = sign(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)
const AT = sign(0x40)

/** Why a text is written back otherwise than it was typed: each is one rule of the reader or of the writer. */
export const CHANGES = {
  parted: 'A heading, a list and a paragraph are parted by a blank line.',
  dashes: 'A list with dots is written with dashes.',
  counted: 'A list with numbers counts from one, each number with a dot.',
  oneList: 'A list inside a list is one list.',
  blank: 'Blank lines between two blocks are one, and none stands before the first or after the last.',
  ends: 'The spaces at the ends of a line go.',
  oneSpace: 'Several spaces are one.',
  unseen: 'A tab or a mark that is not seen is a space.',
  lineFeed: 'A line ends with a line feed.',
  address: 'A link is written with its address as it is opened.',
  linkOutside: 'The brackets of a link stand outside the stars around it.',
  byAddress: 'A picture by its address is a link to it.',
} as const

/** A text, and where the way to blocks and back must change it: what it becomes, and why. */
export type TypedText = readonly [name: string, text: string] | readonly [name: string, text: string, becomes: string, why: keyof typeof CHANGES]

export const TYPED_TEXTS: readonly TypedText[] = [
  ['plain words', 'Buy milk'],
  ['two paragraphs', 'First thought\n\nSecond thought'],
  ['two lines of one paragraph', 'line one\nline two'],
  ['strong words', 'This is **important** today'],
  ['emphasis', 'This is *nearly* done'],
  ['code', 'Run `npm test` first'],
  ['strong inside a word', 'un**believ**able'],
  ['stars inside a word', 'snake*case*name'],
  ['a star that is no mark', '2 * 3 * 4'],
  ['two stars that are no mark', '2 ** 3 ** 4'],
  ['one star alone', 'rated 4* by guests'],
  ['strong that never ends', '**never closed'],
  ['one mark of code alone', 'a ` alone'],
  ['three stars', '***both***'],
  ['emphasis inside strong', '**Never *ever* merge**'],
  ['strong inside emphasis', '*one **two** three*'],
  ['emphasis before a full stop', '*done*.'],
  ['two emphasised words', '*a* *b*'],
  ['strong over two lines', '**two\nlines**'],
  ['strong that would end in a space', '**note: **text'],
  ['code that holds stars', '`a * b * c`'],
  ['underscores', '__not strong__ and _not emphasis_'],
  ['a backslash before a star', 'a \\*literal\\* star'],
  ['a heading', '# Plan'],
  ['a heading of the second size', '## Later'],
  ['a heading of the sixth size', '###### Small'],
  ['a hash with no space', '#hashtag'],
  ['a heading with marks', '# **Big** plan'],
  ['a heading and words on the next line', '# Plan\nfirst step', '# Plan\n\nfirst step', 'parted'],
  ['a list with dashes', '- eggs\n- flour'],
  ['a list with stars', '* eggs\n* flour', '- eggs\n- flour', 'dashes'],
  ['a list with dots', `${sign(0x2022)} eggs`, '- eggs', 'dashes'],
  ['a list with numbers', '1. mix\n2. bake'],
  ['a list that counts from three', '3. mix\n4. bake', '1. mix\n2. bake', 'counted'],
  ['numbers with a bracket', '1) mix\n2) bake', '1. mix\n2. bake', 'counted'],
  ['a number of two digits', '10. ten', '1. ten', 'counted'],
  ['a line that begins with a number and a dot', '12. December was cold', '1. December was cold', 'counted'],
  ['a number and a dot with no space', '3.14 is near enough'],
  ['a year and a dot', '2024. A good year'],
  ['an item with marks', '- `code` and *emphasis*'],
  ['an item and words on the next line', '- eggs\nand more', '- eggs\n\nand more', 'parted'],
  ['words and an item on the next line', 'Buy:\n- eggs', 'Buy:\n\n- eggs', 'parted'],
  ['words and a numbered line after them', 'Totals:\n1. is the count', 'Totals:\n\n1. is the count', 'parted'],
  ['a list inside a list', '- fruit\n  - apples', '- fruit\n- apples', 'oneList'],
  ['dashes and then numbers', '- a\n1. b', '- a\n\n1. b', 'parted'],
  ['a box to tick', '- [ ] task'],
  ['a dash with no space', '-5 degrees'],
  ['three stars apart', '* * *', '- * *', 'dashes'],
  ['three blank lines', 'one\n\n\n\ntwo', 'one\n\ntwo', 'blank'],
  ['blank lines before', '\n\none', 'one', 'blank'],
  ['a line break at the end', 'one\n', 'one', 'blank'],
  ['spaces at the end of a line', 'one  \ntwo', 'one\ntwo', 'ends'],
  ['spaces before the words', '    indented', 'indented', 'ends'],
  ['several spaces between words', 'wide   gap', 'wide gap', 'oneSpace'],
  ['a tab', 'name\tvalue', 'name value', 'unseen'],
  ['carriage returns', 'one\r\ntwo', 'one\ntwo', 'lineFeed'],
  ['a link', '[the guide](https://example.com/guide)'],
  ['a link with capitals in its host', '[Site](HTTPS://Example.COM)', '[Site](https://example.com/)', 'address'],
  ['a link that may not be opened', '[file](ftp://example.com/a)'],
  ['a link to write to someone', `[write](mailto:someone${AT}example.com)`],
  ['an address alone', 'see https://example.com/a_b'],
  ['a link with brackets in its address', '[x](https://example.com/a_(b))'],
  ['strong around a link', '**[docs](https://example.com/docs)**', '[**docs**](https://example.com/docs)', 'linkOutside'],
  ['a link around strong', '[**docs**](https://example.com/docs)'],
  ['a picture by its address', '![a cat](https://example.com/cat.png)', '[a cat](https://example.com/cat.png)', 'byAddress'],
  ['a picture that the note does not have', '![chart](picture 1)'],
  ['Hebrew', `${HEBREW} world`],
  ['Hebrew with a direction mark', `${HEBREW}${sign(0x200f)}world`, `${HEBREW} world`, 'unseen'],
  ['a direction mark beside a space', `a ${sign(0x200f)}b`, 'a b', 'unseen'],
  ['an emoji of two units', `done ${FACE}`],
  ['an emoji written with joiners', `we are ${FAMILY}`],
  ['a strong emoji', `**${FACE}**`],
  ['a space of no width', `zero${sign(0x200b)}width`, 'zero width', 'unseen'],
  ['a word joiner', `word${sign(0x2060)}joiner`, 'word joiner', 'unseen'],
  ['a byte-order mark before the words', `${sign(0xfeff)}start`, 'start', 'unseen'],
  ['a space that does not break', `a${sign(0xa0)}b`],
  ['a quote', '> said someone'],
  ['a fenced block', '```\nlet x = 1\n```'],
  ['a rule', '---'],
  ['a table', '| a | b |\n| - | - |'],
  ['tags of a web page', '<b>bold</b> <script>x</script>'],
]

/** The blocks of a note as its Markdown is read. */
export const blocksOfNote = (markdown: string): ExplanationBlock[] => blocksOfMarks(markdown, [], AS_NOTE).blocks

/** Blocks on the way back to Markdown and forward again. */
export const writtenAndRead = (blocks: readonly ExplanationBlock[]): ExplanationBlock[] => blocksOfMarks(marksOfBlocks(blocks), picturesOfBlocks(blocks), AS_NOTE).blocks

/** A number from 0 to 1, the same sequence for the same seed. */
export function numbersOf(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x1_0000_0000
  }
}
