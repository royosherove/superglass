import { describe, expect, it } from 'vitest'
import { INK_RUNS_MOST, labelInks } from '../../look/labelInks'
import { createNode } from '../../model/defaults'
import type { Color, NodeItem, ShapeKind } from '../../model/types'
import { displayText } from '../nodes/labelText'
import { fieldColours, typedInks } from './typedInks'
import type { TypedSpan } from './typedInks'

/**
 * The inks of the words in the field while they are typed: the stretches that its layer writes are the words
 * of the field to the letter, each letter in the colour that the stage draws it in when the typing ends. Where
 * the stage draws one ink the answer is nothing, and the field is the field of before.
 */

const TAB = String.fromCodePoint(9)
/** A character that neither bundled font draws. */
const NOT_IN_THE_FONT = String.fromCodePoint(0x6f06)
const BLANK = /\s/

const PALE = '#e9eef4'
const DARK = '#20232a'
const CANVAS = '#f7f7f5'
const CANVAS_AT_NIGHT = '#101216'

/** Lines of a made-up saddler, with blanks at the end of a line, two empty lines at the head, one at the foot and a line of blanks alone. */
const SADDLERY = ['', '', '// stitch the girth   ', 'hide = "calf"  ', '   ', 'buckles = 14', ''].join('\n')
/** A saddler at a shell: two commands and their answers. */
const WORKSHOP = ['', '$ count hides  ', '9 tanned', '    ', '$ wax 2', 'done', ''].join('\n')

type Look = Partial<NodeItem['style']>

function shape(label: string, style: Look, kind: ShapeKind = 'note', more: Partial<NodeItem> = {}): NodeItem {
  return { ...createNode({ layerId: 'l', kind, label, style }), ...more }
}

const lettersOf = (spans: readonly TypedSpan[]): string => spans.map((span) => span.text).join('')

/** The colour of each letter of the spans that is no blank, in their order. */
function inksWritten(spans: readonly TypedSpan[]): Color[] {
  return spans.flatMap(({ text, colour }) => Array.from(text).filter((letter) => !BLANK.test(letter)).map(() => colour))
}

/** The colour of each letter that is no blank as the stage draws the words: asked of the one place for the inks, as the stage asks it. */
function inksDrawn(node: NodeItem, ink: Color, ground: Color): Color[] {
  const words = displayText(node.label, node.style.font)
  const runs = labelInks(words, node.style, ink, ground)!
  const out: Color[] = []
  let run = -1
  let at = 0
  for (const letter of words) {
    while (run + 1 < runs.length && runs[run + 1].start <= at) run++
    if (!BLANK.test(letter)) out.push(run < 0 ? ink : runs[run].colour)
    at += letter.length
  }
  return out
}

describe('the inks of the words in the field while they are typed', () => {
  const LOOKS: Array<[string, string, Look]> = [
    ['a Code block in the monospace font', SADDLERY, { font: 'mono', inks: 'code' }],
    ['a Terminal with its sign', WORKSHOP, { font: 'mono', inks: 'shell', prompt: '$' }],
    ['a note in the usual font that says the word code', SADDLERY, { inks: 'code' }],
    ['a note in the usual font that says the word shell', WORKSHOP, { inks: 'shell', prompt: '$' }],
  ]

  for (const [what, typed, look] of LOOKS) {
    for (const fill of [PALE, DARK]) {
      for (const onTag of [false, true]) {
        it(`writes ${what} on ${fill === PALE ? 'a pale' : 'a dark'} fill, ${onTag ? 'on a tag' : 'lying'}, to the letter and in the colours of the stage`, () => {
          const node = shape(typed, { ...look, fill })
          const { ink, ground } = fieldColours(node, CANVAS, onTag)
          const spans = typedInks(node, typed, CANVAS, onTag)!
          expect(lettersOf(spans)).toBe(typed)
          expect(inksWritten(spans)).toEqual(inksDrawn(node, ink, ground))
          expect(ground).toBe(fill)
          expect(new Set(inksWritten(spans)).size).toBeGreaterThan(1)
        })
      }
    }
  }

  it('asks with the words of the field and not with the words that the shape holds', () => {
    const node = shape('// an older line', { font: 'mono', inks: 'code', fill: PALE })
    expect(lettersOf(typedInks(node, SADDLERY, CANVAS, false)!)).toBe(SADDLERY)
  })

  it('reads the canvas as the ground of a free text, and the fill of the shape on its tag', () => {
    const text = shape(SADDLERY, { font: 'mono', inks: 'code', fill: PALE }, 'text')
    const lying = fieldColours(text, CANVAS_AT_NIGHT, false)
    expect(lying.ground).toBe(CANVAS_AT_NIGHT)
    expect(inksWritten(typedInks(text, SADDLERY, CANVAS_AT_NIGHT, false)!)).toEqual(inksDrawn(text, lying.ink, CANVAS_AT_NIGHT))
    expect(inksWritten(typedInks(text, SADDLERY, CANVAS_AT_NIGHT, false)!)).not.toEqual(inksDrawn(text, lying.ink, PALE))
    expect(fieldColours(text, CANVAS_AT_NIGHT, true).ground).toBe(PALE)
  })

  it('reads a colour of the text that a person chose, lying and on a tag', () => {
    const node = shape(SADDLERY, { font: 'mono', inks: 'code', fill: PALE, textColor: '#7a1f3d' })
    expect([fieldColours(node, CANVAS, false).ink, fieldColours(node, CANVAS, true).ink]).toEqual(['#7a1f3d', '#7a1f3d'])
  })
})

describe('words that the stage draws in one ink', () => {
  const MONO: Look = { font: 'mono', inks: 'code', fill: PALE }
  const pairs = (count: number): string => Array.from({ length: count }, (_, index) => `${index + 1} awl`).join(' ')

  const ONE_INK: Array<[string, NodeItem]> = [
    ['no word', shape(SADDLERY, { font: 'mono', fill: PALE })],
    ['the word none', shape(SADDLERY, { ...MONO, inks: 'none' })],
    ['a word that this build does not draw', shape(SADDLERY, { ...MONO, inks: 'harness' })],
    ['a tab in the monospace font', shape(`girths = 4${TAB}// oiled`, MONO)],
    ['a letter that the monospace font lacks', shape(`hide = "${NOT_IN_THE_FONT}"`, MONO)],
    ['a letter that the usual font lacks', shape(`hide = "${NOT_IN_THE_FONT}"`, { inks: 'code', fill: PALE })],
    ['a note that is a small document', shape(SADDLERY, { inks: 'code', fill: PALE }, 'note', { labelAs: 'markdown' })],
    ['201 pairs of a number and a word', shape(pairs(201), MONO)],
    ['no letter at all', shape('', MONO)],
    ['blanks alone', shape('  \n ', MONO)],
    ['words without a comment, a quoted text or a number', shape('stitch the girth', MONO)],
  ]

  for (const [what, node] of ONE_INK) {
    it(`answers nothing for ${what}`, () => {
      expect(typedInks(node, node.label, CANVAS, false)).toBeNull()
      expect(typedInks(node, node.label, CANVAS, true)).toBeNull()
    })
  }

  it('answers for 200 pairs of a number and a word, the most runs that are drawn', () => {
    const node = shape(pairs(200), MONO)
    const spans = typedInks(node, node.label, CANVAS, false)!
    expect(lettersOf(spans)).toBe(node.label)
    expect(spans.length).toBeLessThanOrEqual(INK_RUNS_MOST + 1)
    expect(spans.length).toBeGreaterThan(INK_RUNS_MOST / 2)
  })
})

describe('the count of the spans', () => {
  const MONO: Look = { font: 'mono', inks: 'code', fill: PALE }

  it('writes a comment of 1,000 lines between its two signs as one span, an empty line and a line of blanks among them', () => {
    const lines = Array.from({ length: 998 }, (_, index) => (index === 400 ? '' : index === 700 ? '   ' : `  strap ${index}`))
    const typed = ['/* the ledger of straps', ...lines, 'ends here */'].join('\n')
    const spans = typedInks(shape(typed, MONO), typed, CANVAS, false)!
    expect(spans).toHaveLength(1)
    expect(spans[0].text).toBe(typed)
  })

  it('joins an empty line and a line of blanks to the span before them, and those at the head to the span behind them', () => {
    const spans = typedInks(shape(SADDLERY, MONO), SADDLERY, CANVAS, false)!
    expect(spans[0].text).toBe('\n\n// stitch the girth   ')
    expect(spans.find((span) => span.text.includes('"calf"'))!.text).toBe('"calf"  \n   ')
    expect(spans.every((span) => /\S/.test(span.text))).toBe(true)
    expect(spans.at(-1)!.text.endsWith('14\n')).toBe(true)
  })

  it('writes a line without inks in the colour of the text', () => {
    const typed = '// cut\nstitch the girth\n// wax'
    const node = shape(typed, MONO)
    const spans = typedInks(node, typed, CANVAS, false)!
    expect(spans.map((span) => span.text)).toEqual(['// cut', '\nstitch the girth', '\n// wax'])
    expect(spans[1].colour).toBe(fieldColours(node, CANVAS, false).ink)
    expect(spans[0].colour).toBe(spans[2].colour)
  })

  it('never writes two spans of one colour side by side', () => {
    for (const typed of [SADDLERY, WORKSHOP]) {
      const spans = typedInks(shape(typed, { ...MONO, inks: typed === WORKSHOP ? 'shell' : 'code', prompt: '$' }), typed, CANVAS, false)!
      expect(spans.filter((span, index) => index > 0 && span.colour === spans[index - 1].colour)).toEqual([])
    }
  })

  it('holds 10,000 letters and 20,000 pasted lines within the bound of the spans, or answers nothing', () => {
    const long = Array.from({ length: 1000 }, () => '// 345 "x"').join('\n').slice(0, 10000)
    const many = Array.from({ length: 20000 }, (_, index) => (index % 2 ? '"calf"' : '// hide')).join('\n')
    for (const typed of [long, many]) {
      const spans = typedInks(shape(typed, MONO), typed, CANVAS, false)
      expect(spans === null || spans.length <= INK_RUNS_MOST + 1).toBe(true)
      if (spans) expect(lettersOf(spans)).toBe(typed)
    }
  })
})
