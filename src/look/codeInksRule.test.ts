import { describe, expect, it } from 'vitest'
import { contrast } from '../model/colors'
import { createNode } from '../model/defaults'
import { LIMITS } from '../model/validate'
import type { Color, NodeItem } from '../model/types'
import { CODE_INKS, codeInksOn, codeRuns, INK_RUNS_MOST, INKS_DRAWN, labelInks, SHELL_INKS, shellInksOn } from './labelInks'
import { lookGround, LOOKS, READS, shapeIntoLook } from './palette'

/**
 * The inks of a label whose style says `code`: a comment, a quoted text and a number each in one ink, by one
 * walk over the letters that knows no language. Which run starts where, the three inks by the ground, the most
 * runs of a label, and how many letters the walk looks at. Every line here is of a made-up bakery.
 */

const TEXT: Color = '#16181d'
const PALE_GROUND: Color = '#dfe5ee'
const DARK_GROUND: Color = '#1d1f24'
const { comment: COMMENT, quoted: QUOTED, number: NUMBER } = codeInksOn(PALE_GROUND, TEXT)

const runs = (text: string): Array<[number, Color]> | undefined => labelInks(text, { inks: CODE_INKS }, TEXT, PALE_GROUND)?.map((run) => [run.start, run.colour])
/** The longest label that a file keeps. */
const LABEL_MAX_LENGTH = LIMITS.label

const letters = (...codes: number[]): string => String.fromCodePoint(...codes)
const TAB = letters(9)
const BACKSLASH = letters(92)
/** A letter of two code units: a loaf. */
const LOAF = letters(0x1f35e)

describe('each kind alone', () => {
  it.each<[what: string, text: string, ink: Color]>([
    ['a comment behind two slashes', '// count the trays', COMMENT],
    ['a comment behind a hash sign and a blank', '# count the trays', COMMENT],
    ['a hash sign and an exclamation mark at the head of a line', '#!/bin/till', COMMENT],
    ['a hash sign alone on its line', '#', COMMENT],
    ['a comment between a slash with a star and a star with a slash', '/* count the trays */', COMMENT],
    ['a text between double quotes', '"rye"', QUOTED],
    ['a text between single quotes', "'rye'", QUOTED],
    ['a text between backquotes', '`rye`', QUOTED],
    ['a whole number', '42', NUMBER],
    ['a number with points between its digits', '1.25.3', NUMBER],
    ['a number of hex digits behind a zero and an x', '0x1F', NUMBER],
  ])('%s is one run of its ink', (_what, text, ink) => {
    expect(runs(text)).toEqual([[0, ink]])
  })

  it('words that are none of the three are the colour of the text', () => {
    expect(runs('bake rye')).toEqual([[0, TEXT]])
  })
})

describe('the three on one line', () => {
  const line = 'price = 12 + "rye" // each'

  it('each run starts where its kind starts, and blanks between two inks start no run', () => {
    expect(runs(line)).toEqual([[0, TEXT], [line.indexOf('12'), NUMBER], [line.indexOf(' +'), TEXT], [line.indexOf('"'), QUOTED], [line.indexOf(' //'), COMMENT]])
  })

  it('a column of numbers with blanks between them is one run', () => {
    expect(runs('12 7\n 30')).toEqual([[0, NUMBER]])
  })
})

describe('inside a comment and inside a quoted text nothing else is looked for', () => {
  it('a comment sign inside a quoted text wears the ink of the quoted text', () => {
    const text = '"no // trays # here /* yet" 7'
    expect(runs(text)).toEqual([[0, QUOTED], [text.indexOf(' 7'), NUMBER]])
  })

  it('a quote and a number inside a comment wear the ink of the comment', () => {
    expect(runs('// the baker\'s "warm" 3')).toEqual([[0, COMMENT]])
    expect(runs('/* "rye" 3 */ bake')).toEqual([[0, COMMENT], [13, TEXT]])
  })

  it('the letter behind a backslash is passed over inside a quoted text', () => {
    const text = `"a ${BACKSLASH}" b" 5`
    expect(runs(text)).toEqual([[0, QUOTED], [text.indexOf(' 5'), NUMBER]])
  })
})

describe('a comment between a slash with a star and a star with a slash', () => {
  it('runs over three lines to its end', () => {
    const text = 'bake /* one\ntwo\nthree */ sell'
    expect(runs(text)).toEqual([[0, TEXT], [text.indexOf('/*'), COMMENT], [text.indexOf(' sell'), TEXT]])
  })

  it('colours nothing where no star and slash closes it: a path with a star leaves the lines under it as they are', () => {
    const text = 'ls trays/*.csv\nbread = "rye" /* warm\ntotal = 7'
    expect(runs(text)).toEqual([[0, TEXT], [text.indexOf('"'), QUOTED], [text.indexOf(' /* warm'), TEXT], [text.indexOf('7'), NUMBER]])
  })
})

describe('where the rule doubts it colours nothing', () => {
  it.each<[what: string, text: string]>([
    ['an address with two slashes behind a colon', 'see http://shop.example/rye'],
    ['an address with three slashes behind a colon', 'open file:///srv/rye and bake'],
    ['a colour written with a hash sign', 'fill = #dfe5ee and #1d1f24'],
    ['a hash sign with a word straight behind it', 'tray #rye'],
    ['a hash sign inside a word', 'rye#x'],
    ['the mark inside a word', "the baker's dozen isn't sold"],
    ['a name that ends in a digit', 'tray2 = oven_3'],
    ['a quote that finds no partner on its line', 'say "rye\nand wheat now'],
  ])('%s is the colour of the text', (_what, text) => {
    expect(runs(text)).toEqual([[0, TEXT]])
  })

  it('a unit behind a number is the colour of the text, the number is not', () => {
    expect(runs('width: 12px')).toEqual([[0, TEXT], [7, NUMBER], [9, TEXT]])
  })

  it('a point that no digit follows ends the number before it', () => {
    expect(runs('3. bake')).toEqual([[0, NUMBER], [1, TEXT]])
  })

  it('a zero and an x with no hex digit behind them is the number zero', () => {
    expect(runs('0xyz')).toEqual([[0, NUMBER], [1, TEXT]])
  })

  it('a quote that closes on the next line opens nothing, and the next pair on that line is quoted', () => {
    const text = 'say "rye\n"wheat" now'
    expect(runs(text)).toEqual([[0, TEXT], [text.indexOf('"wheat'), QUOTED], [text.indexOf(' now'), TEXT]])
  })

  it('a letter of two code units before a digit counts as a letter', () => {
    expect(runs(`${LOAF}7`)).toEqual([[0, TEXT]])
  })
})

describe('the word that the style says', () => {
  it('is drawn by this build behind the word of a shell', () => {
    expect(INKS_DRAWN).toEqual([SHELL_INKS, CODE_INKS])
    expect(CODE_INKS).toBe('code')
  })

  it.each(['CODE', 'Code', 'codes', 'rainbow'])('a style that says %j is drawn in one ink: no run', (inks) => {
    expect(labelInks('// bake 3 "rye"', { inks }, TEXT, PALE_GROUND)).toBeUndefined()
  })

  it('a style that says shell is answered by the rule of a shell, whatever its lines hold', () => {
    const { soft } = shellInksOn(PALE_GROUND, TEXT)
    expect(labelInks('bake 3\n// "rye" 7', { inks: SHELL_INKS }, TEXT, PALE_GROUND)).toEqual([{ start: 0, colour: TEXT }, { start: 7, colour: soft }])
  })
})

describe('labels that hold little or much', () => {
  it.each<[what: string, text: string]>([
    ['an empty label', ''],
    ['a label of blanks alone', '   \n  '],
    ['a label of a tab', TAB],
  ])('%s is one run in the colour of the text', (_what, text) => {
    expect(runs(text)).toEqual([[0, TEXT]])
  })

  it('a tab stands for a blank before a hash sign and between two inks', () => {
    expect(runs(`7${TAB}# trays`)).toEqual([[0, NUMBER], [1, COMMENT]])
  })

  it('a label at its longest is answered', () => {
    const text = 'bake "rye" 12 // warm\n'.repeat(LABEL_MAX_LENGTH).slice(0, LABEL_MAX_LENGTH)
    expect(text).toHaveLength(LABEL_MAX_LENGTH)
    expect(runs(text)).toBeUndefined()
    expect(runs('x'.repeat(LABEL_MAX_LENGTH))).toEqual([[0, TEXT]])
  })

  it('no run starts between the two halves of a letter of two code units', () => {
    const text = `"${BACKSLASH}${LOAF}${LOAF}" 12${LOAF} // ${LOAF}\n'${LOAF}'${LOAF}3.5${LOAF}/* ${LOAF} */${LOAF}`
    const starts = runs(text)!.map(([start]) => start)
    expect(starts.length).toBeGreaterThan(6)
    for (const start of starts) {
      const code = text.charCodeAt(start)
      expect(code >= 0xdc00 && code <= 0xdfff, `a run starts at ${start}`).toBe(false)
    }
  })
})

describe('the bound of the runs of one label', () => {
  /** A number and a word, by turns: two runs a pair. */
  const pairs = (count: number): string => 'a 7 '.repeat(count)

  it('a label of exactly that many runs is drawn in its inks', () => {
    expect(runs(pairs(INK_RUNS_MOST / 2))).toHaveLength(INK_RUNS_MOST)
  })

  it('a label of one run more is drawn in one ink, whole', () => {
    expect(runs(`${pairs(INK_RUNS_MOST / 2)}a`)).toBeUndefined()
  })

  it('the walk ends where the bound is passed: the letters behind are not looked at', () => {
    const text = pairs(5_000)
    let looked = 0
    const said = codeRuns(text, { text: TEXT, ...codeInksOn(PALE_GROUND, TEXT) }, (index) => {
      looked += 1
      return text.charCodeAt(index)
    })
    expect(said).toBeUndefined()
    expect(looked).toBeLessThan(8 * INK_RUNS_MOST)
  })
})

describe('the letters that the walk looks at', () => {
  /** How many times the walk looks at a letter for each letter of the label, at the most. */
  const TIMES_A_LETTER = 6

  const made: Array<[what: string, text: string]> = [
    ['quotes, each behind a backslash', `${BACKSLASH}"`.repeat(LABEL_MAX_LENGTH / 2)],
    ['openers of a block comment', '/*'.repeat(LABEL_MAX_LENGTH / 2)],
    ['openers of a block comment that nothing closes', '/* '.repeat(LABEL_MAX_LENGTH / 3)],
    ['one line of the three quotes, an opener that nothing closes, then slashes, zeros and letters', `"'\`/*${'/x0xg'.repeat(LABEL_MAX_LENGTH / 5)}`.slice(0, LABEL_MAX_LENGTH)],
    ['digits and points', '7.'.repeat(LABEL_MAX_LENGTH / 2)],
    ['points and digits, two points a digit', '7..'.repeat(LABEL_MAX_LENGTH / 3)],
    ['one line with one quote of each kind that never closes', `"'\`${'rye '.repeat(LABEL_MAX_LENGTH / 4)}`.slice(0, LABEL_MAX_LENGTH)],
    ['one line of a zero, an x and a letter that is no hex digit, with the three quotes', `"'\`${'0xg'.repeat(LABEL_MAX_LENGTH / 3)}`.slice(0, LABEL_MAX_LENGTH)],
    ['lines of four', 'a"7\n'.repeat(LABEL_MAX_LENGTH / 4)],
    ['slashes, each before a letter', '/x'.repeat(LABEL_MAX_LENGTH / 2)],
    ['quotes behind backslashes between closed block comments, on one line', `"${`/**/${BACKSLASH}"`.repeat(LABEL_MAX_LENGTH / 6)}`.slice(0, LABEL_MAX_LENGTH)],
    ['one line of hash signs and zeros with the three quotes', `"'\`${'0x#'.repeat(LABEL_MAX_LENGTH / 3)}`.slice(0, LABEL_MAX_LENGTH)],
  ]

  it(
    'are in proportion to the length of the label, for every made label at its longest',
    () => {
      for (const [what, text] of made) {
        let looked = 0
        codeRuns(text, { text: TEXT, ...codeInksOn(PALE_GROUND, TEXT) }, (index) => {
          looked += 1
          return text.charCodeAt(index)
        })
        expect(looked, what).toBeLessThanOrEqual(TIMES_A_LETTER * text.length)
        expect(looked, what).toBeGreaterThan(0)
      }
    },
    60_000,
  )
})

describe('the three inks by the ground that the words lie on', () => {
  const code = createNode({ concept: 'text-blocks-code-block', layerId: 'l' })
  const terminal = createNode({ concept: 'text-blocks-terminal', layerId: 'l' })
  const inLook = (node: NodeItem): Array<[string, Color]> => [
    ['as drawn', node.style.fill],
    ...LOOKS.map((look): [string, Color] => [`in the look ${look}`, shapeIntoLook(node, { palette: look, background: lookGround(look) }).style.fill]),
  ]
  const grounds: Array<[string, Color]> = [
    ...inLook(code).map(([where, fill]): [string, Color] => [`a Code block ${where}`, fill]),
    ...inLook(terminal).map(([where, fill]): [string, Color] => [`a Terminal ${where}`, fill]),
    ...LOOKS.map((look): [string, Color] => [`the canvas of the look ${look}`, lookGround(look)]),
    ['white', '#ffffff'],
    ['black', '#000000'],
  ]

  it.each(grounds)('on %s (%s) the three inks read as words do', (_where, ground) => {
    const { comment, quoted, number } = codeInksOn(ground, '#808080')
    for (const ink of [comment, quoted, number]) expect(contrast(ink, ground)).toBeGreaterThanOrEqual(READS.words)
  })

  it('a comment is the grey of an answer, a quoted text the green of the sign, a number amber', () => {
    expect(codeInksOn(DARK_GROUND, '#f5f7fb')).toEqual({ comment: '#a4aebb', quoted: '#6ee7a0', number: '#f2b56b' })
    expect(codeInksOn(PALE_GROUND, TEXT)).toEqual({ comment: '#566170', quoted: '#12703f', number: '#8a4a06' })
  })

  it('on a ground of the middle, where an ink of the table would not read, that ink is the colour of the text', () => {
    expect(codeInksOn('#8a94a3', '#000000')).toEqual({ comment: '#000000', quoted: '#000000', number: '#000000' })
  })
})
