import { describe, expect, it } from 'vitest'
import { MONO_ADVANCE } from '../../look/mono'
import { bundledAdvance, estimatedAdvance, UNITS_PER_EM } from './fontMetrics'
import { needsSystemFont } from './labelText'
import { layoutText, textLines } from './textFit'
import { tableTexts } from './textTable.testkit'
import type { TableText } from './textTable.testkit'

/**
 * The lines that the layout of a text hands out, held against the block that it reckons for the same text,
 * over the table of seeded texts.
 */

const TABLE = tableTexts()
const WHITE = /\s/
const NO_BREAK_SPACE = String.fromCharCode(0xa0)
/** White space as the walk reads it: the no-break space is none. */
const isWhite = (char: string): boolean => char !== NO_BREAK_SPACE && WHITE.test(char)

const linesOf = ({ text, size, room, cut, font }: TableText): string[] => textLines(text, size, room, cut, font)
const blockOf = ({ text, size, room, cut, font }: TableText) => layoutText(text, size, room, cut, font)

/** The width of a line by the widths of its characters, as the walk takes them. */
function widthOf(line: string, { text, size, cut, font }: TableText): number {
  const mono = font === 'mono' && !needsSystemFont(text, font)
  let width = 0
  for (const char of line) {
    const code = char.codePointAt(0)!
    width += (mono ? MONO_ADVANCE : code < 32 ? 0 : (bundledAdvance(code, cut) ?? estimatedAdvance(code)) / UNITS_PER_EM) * size
  }
  return width
}

const inked = (text: string): string => Array.from(text).filter((char) => !isWhite(char)).join('')

describe('the lines that the layout of a text hands out', () => {
  it('are as many as the block counts, for every text of the table', () => {
    expect(TABLE.map((entry) => linesOf(entry).length)).toEqual(TABLE.map((entry) => blockOf(entry).lines))
  })

  it('have the widest of them as wide as the block, to a millionth, by the widths of their characters', () => {
    const apart = TABLE.map((entry) => Math.abs(Math.max(...linesOf(entry).map((line) => widthOf(line, entry))) - blockOf(entry).width))
    expect(apart.filter((gap) => !(gap < 1e-6))).toEqual([])
  })

  it('hold the inked characters of the text in their order, none lost and none twice', () => {
    expect(TABLE.filter((entry) => linesOf(entry).map(inked).join('') !== inked(entry.text))).toEqual([])
  })

  it('end in no white space, and a line holds no line feed', () => {
    const lines = TABLE.flatMap(linesOf)
    expect(lines.length).toBeGreaterThan(50_000)
    expect(lines.filter((line) => line.includes('\n') || (line !== '' && isWhite(line.at(-1)!)))).toEqual([])
  })

  it('a line feed ends a line, a word that finds no room is carried over, and a line feed at the end opens no line', () => {
    expect(textLines('Weigh the tray\nand label it \n', 10, 1000, 'regular')).toEqual(['Weigh the tray', 'and label it'])
    const room = layoutText('mm', 10, 1000, 'regular').width * 1.5
    expect(textLines('mm mm  mm', 10, room, 'regular')).toEqual(['mm', 'mm', 'mm'])
    expect(textLines('', 10, 60, 'regular')).toEqual([''])
    expect(textLines('one\n\ntwo', 10, 60, 'regular')).toEqual(['one', '', 'two'])
  })

  it('a word that does not stay whole is cut where its line ends', () => {
    const long = 'a'.repeat(70)
    const lines = textLines(long, 10, 100, 'regular')
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join('')).toBe(long)
    expect(lines.length).toBe(layoutText(long, 10, 100, 'regular').lines)
  })
})
