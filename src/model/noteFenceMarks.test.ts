import { describe, expect, it } from 'vitest'
import { blocksOfMarks } from './explanationMarks'
import { AS_EXPLANATION, AS_NOTE, tooLong } from './explanationRead'
import { PNG } from './testing/pictures'
import type { ExplanationBlock } from './types'

/** The lines between two fences of a note's text, as the reader of marks reads them. Every line of code here is a made-up tally of crates. */

const TICKS = '```'
const TILDES = '~~~'
const of = (...codes: number[]): string => String.fromCharCode(...codes)
const asNote = (text: string, pictures: string[] = []) => blocksOfMarks(text, pictures, AS_NOTE)
const code = (text: string): ExplanationBlock => ({ block: 'code', text })
const words = (text: string): ExplanationBlock => ({ block: 'text', runs: [{ text }] })
const fenced = (lines: readonly string[], fence = TICKS): string => [fence, ...lines, fence].join('\n')

/** Three lines, each a mark where no fence stands around it: a dash with stars, a hash after two blanks, a number and a dot. */
const TALLY = ['- crate **7** of *plums*', '  # shelf 3', '2. tally `x`']
const UNSEEN_READ = 'A line break or a mark that is not seen was read as a space.'

describe('the lines between two fences, read as a note', () => {
  it('are one block of code: three lines to the letter, their stars, dash, hash and number read as no mark', () => {
    expect(asNote(fenced(TALLY))).toEqual({ blocks: [code(TALLY.join('\n'))], notes: [], unknown: [] })
  })

  it('are the blocks of before where an explanation is read: the fences are words and every line its mark', () => {
    expect(blocksOfMarks(fenced(TALLY), [], AS_EXPLANATION)).toEqual({
      blocks: [
        words(TICKS),
        { block: 'list', ordered: false, items: [[{ text: 'crate ' }, { text: '7', strong: true }, { text: ' of ' }, { text: 'plums', em: true }]] },
        { block: 'heading', runs: [{ text: 'shelf 3' }] },
        { block: 'list', ordered: true, items: [[{ text: 'tally ' }, { text: 'x', code: true }]] },
        words(TICKS),
      ],
      notes: [],
      unknown: [],
    })
  })

  it('stand between tildes as between backticks', () => {
    expect(asNote(fenced(['pears  12', '   figs 3'], TILDES)).blocks).toEqual([code('pears  12\n   figs 3')])
  })

  it('open after three blanks at the most, and close after three at the most', () => {
    expect(asNote(`   ${TICKS}\nplums 4\n   ${TICKS}`).blocks).toEqual([code('plums 4')])
    expect(asNote(`    ${TICKS}\nplums 4`).blocks).toEqual([words(`${TICKS}\nplums 4`)])
    expect(asNote(`${TICKS}\nplums 4\n    ${TICKS}\nfigs`).blocks).toEqual([code(`plums 4\n    ${TICKS}\nfigs`)])
  })

  it('hold a line of three backticks inside a longer fence', () => {
    expect(asNote(fenced([TICKS, 'quinces 2', TICKS], '````')).blocks).toEqual([code(`${TICKS}\nquinces 2\n${TICKS}`)])
  })

  it('are not closed by signs with words after them, by fewer signs or by the other sign', () => {
    const inside = [`${TICKS} not the end`, 'limes 9', '``', TILDES, `${TICKS}~`]
    expect(asNote(fenced(inside)).blocks).toEqual([code(inside.join('\n'))])
    expect(asNote(['````', 'limes 9', TICKS, 'still inside'].join('\n')).blocks).toEqual([code(`limes 9\n${TICKS}\nstill inside`)])
  })

  it('are closed by more signs than opened them, with blanks after the signs', () => {
    expect(asNote([TICKS, 'limes 9', '`````  \t', 'after'].join('\n')).blocks).toEqual([code('limes 9'), words('after')])
  })

  it('end the paragraph before them, and part a list in two', () => {
    expect(asNote(`one\n${fenced(['dates 5'])}\nthree`).blocks).toEqual([words('one'), code('dates 5'), words('three')])
    expect(asNote(`- first\n${fenced(['dates 5'])}\n- second`).blocks).toEqual([
      { block: 'list', ordered: false, items: [[{ text: 'first' }]] },
      code('dates 5'),
      { block: 'list', ordered: false, items: [[{ text: 'second' }]] },
    ])
  })

  it('run to the end of the text where no line closes them, and nothing is said', () => {
    expect(asNote(`${TICKS}\nmelons 1\n\n# not a heading`)).toEqual({ blocks: [code('melons 1\n\n# not a heading')], notes: [], unknown: [] })
  })

  it('lay no block and say nothing where no letter stands between the fences, or the opening fence ends the text', () => {
    expect(asNote(fenced([]))).toEqual({ blocks: [], notes: [], unknown: [] })
    expect(asNote(fenced(['', '   ', '\t']))).toEqual({ blocks: [], notes: [], unknown: [] })
    expect(asNote(`kiwis\n${TICKS}`)).toEqual({ blocks: [words('kiwis')], notes: [], unknown: [] })
    expect(asNote(`kiwis\n${TILDES}crates\n`)).toEqual({ blocks: [words('kiwis')], notes: [], unknown: [] })
  })

  it('name no picture: a line that names one is its letters, and so is a line that nearly does', () => {
    const lines = ['![a chart](picture 1)', '![a chart](picture 7)', 'see ![a chart](picture 1) here']
    expect(asNote(fenced(lines), [PNG])).toEqual({ blocks: [code(lines.join('\n'))], notes: [], unknown: [] })
  })

  it('leave out the word after the opening signs', () => {
    expect(asNote(`${TICKS}ledger of crates\nplums 4\n${TICKS}`).blocks).toEqual([code('plums 4')])
    expect(asNote(`${TILDES} ledger\nplums 4\n${TILDES}`).blocks).toEqual([code('plums 4')])
  })

  it('end their lines with line feeds where carriage returns were typed', () => {
    expect(asNote(`${TICKS}\r\nplums 4\r\n  figs 3\r${TICKS}\r\n`)).toEqual({ blocks: [code('plums 4\n  figs 3')], notes: [], unknown: [] })
  })

  it('keep a tab, the blanks before a line, every run of blanks and the blanks at the end of a line', () => {
    const lines = ['\tplums\t4', '    figs    3   ', '', ' x']
    expect(asNote(fenced(lines))).toEqual({ blocks: [code(lines.join('\n'))], notes: [], unknown: [] })
  })

  it('hold one blank for each mark that turns the direction of a text, and say so once', () => {
    const turn = of(0x202e)
    expect(asNote(fenced([`plums${turn}4${turn}${turn}x`, `figs${of(0x200b)}3`]))).toEqual({ blocks: [code('plums 4  x\nfigs 3')], notes: [UNSEEN_READ], unknown: [] })
  })

  it('are cut at the bound of a note, at a whole letter, with the one sentence', () => {
    const typed = `${TICKS}\n${'x'.repeat(9_995)}${of(0xd83d, 0xde00)}tail`
    expect(asNote(typed)).toEqual({ blocks: [code('x'.repeat(9_995))], notes: [tooLong(AS_NOTE)], unknown: [] })
  })
})
