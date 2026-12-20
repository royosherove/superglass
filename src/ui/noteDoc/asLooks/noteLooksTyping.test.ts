import { describe, expect, it } from 'vitest'
import { blocksOfMarks, marksOfBlocks } from '../../../model/explanationMarks'
import { AS_NOTE } from '../../../model/explanationRead'
import { deleted, NOT_SAID, NOTHING_SELECTED, typed } from './noteDocSteps'
import type { Caret, Range, Stepped } from './noteDocSteps'
import { endOf, heldAfter } from './noteDocStepsTestkit'
import { blocksOfNote, FACE, HEBREW, sign } from './noteDocStepsTexts'
import { AT_THE_CARET, composed, IN_NO_WORDS, inputStep, laid, parted, pasted, pressed, rewritten, rewrittenIn, selected, shownOf, SOFT_LINES, standOfPlace, toggled } from './noteLooksTyping'

/** A paragraph, a list of two with dots, and a paragraph with a strong word. */
const NOTE = 'Count the tickets\n\n- open ones\n- closed ones\n\nThen call **Dana**.'
const blocks = blocksOfNote(NOTE)
const at = (block: number, item: number, offset: number): Caret => ({ block, item, offset })
const over = (from: Caret, to: Caret): Range => ({ from, to })

/** The Markdown after a step that was done and holds what every step holds. */
function written(stepped: Stepped | null): string {
  if (stepped === null) throw new Error('no step')
  heldAfter(stepped)
  return marksOfBlocks(stepped.blocks)
}

describe('plain text laid into a note that is typed as it looks', () => {
  it('lays one line where the caret stands', () => {
    expect(written(laid(blocks, at(0, 0, 9), ' open'))).toBe(NOTE.replace('Count the', 'Count the open'))
  })

  it('begins a line of the note at every line break, whichever way the break is written, and none for a line with no words', () => {
    expect(written(laid([], IN_NO_WORDS, 'First\r\n\r\nSecond\rThird\n'))).toBe('First\n\nSecond\n\nThird')
  })

  it('passes over a line that holds only what is not seen, as over a line with nothing in it', () => {
    const unseen = [' ', sign(0x9), sign(0xa0), sign(0x200b), sign(0x0), sign(0x85), sign(0xfeff)]
    expect(written(laid([], IN_NO_WORDS, `First\n${unseen.join('\n')}\nSecond`))).toBe('First\n\nSecond')
  })

  it('leaves a list at a line with no words, as Enter pressed twice does, and opens one line under a text that ends in line breaks', () => {
    const afterList = laid(blocks, at(1, 1, 11), '\n \n\nAfter it')
    expect(written(afterList)).toBe(NOTE.replace('closed ones', 'closed ones\n\nAfter it'))
    const inList = laid(blocks, at(1, 1, 11), '\nlater ones')
    expect(written(inList)).toBe(NOTE.replace('closed ones', 'closed ones\n- later ones'))
    expect(laid(blocks, at(0, 0, 17), `\n\n${sign(0x9)}\n`)).toMatchObject({ ok: true, blocks, caret: { block: 0, opens: 'text' } })
  })

  it('lays of a pasted text what a note holds and says that the rest was left out', () => {
    const long = pasted([], IN_NO_WORDS, `Kept\n${' \n'.repeat(6_000)}Never read`)
    expect(long.cut).toBe(true)
    expect(written(long.stepped)).toBe('Kept')
    expect(pasted([], IN_NO_WORDS, 'Kept\nwhole')).toMatchObject({ cut: false, stepped: { ok: true } })
  })

  it('does not say that the rest was left out where nothing of it is seen: line breaks, blanks and signs that draw nothing', () => {
    for (const blank of ['\n', ' \n', `${sign(0x9)}\r\n`, `${sign(0xa0)}\n`, `${sign(0x200b)}\n`, `${sign(0x85)}\n`, `${sign(0x0)}\n`]) {
      expect(pasted(blocks, at(0, 0, 17), blank.repeat(12_000)), `U+${blank.codePointAt(0)?.toString(16)}`).toMatchObject({ cut: false, stepped: { ok: true, blocks } })
      expect(pasted(blocks, at(0, 0, 17), `${blank.repeat(12_000)}seen`).cut).toBe(true)
    }
  })

  it('says that the rest was left out where it holds a sign that a note keeps as a word, though it is of no script', () => {
    // An Arabic sign of a verse and one of a number, a Kaithi sign, two of a font's own, and one that no script has yet.
    for (const kept of [0x6dd, 0x600, 0x110bd, 0xe000, 0xf8ff, 0x378].map((point) => sign(point))) {
      const said = `U+${kept.codePointAt(0)?.toString(16)}`
      expect(pasted([], IN_NO_WORDS, kept), said).toMatchObject({ cut: false, stepped: { ok: true, blocks: [{ block: 'text', runs: [{ text: kept }] }] } })
      expect(pasted(blocks, at(0, 0, 17), `${'a'.repeat(6_000)}${'\n'.repeat(4_000)}${kept.repeat(3)}`).cut, said).toBe(true)
    }
  })

  it('lays the mark of a picture in a pasted text as its letters, between backticks: the reader has no sentence for the note', () => {
    const MARK = '![shown](picture 1)'
    for (const [text, becomes] of [
      [MARK, `\`${MARK}\``],
      [`See ${MARK} and ![more](Picture 12).`, `See \`${MARK}\` and \`![more](Picture 12)\`.`],
      ['the end of one alone](picture 3)', 'the end of one alone`](picture 3)`'],
      [`First\r\n${MARK}\nLast`, `First\n\n\`${MARK}\`\n\nLast`],
      // In code already: as it was pasted.
      [`\`${MARK}\` is how a picture is written`, `\`${MARK}\` is how a picture is written`],
    ]) {
      const markdown = written(pasted([], IN_NO_WORDS, text).stepped)
      expect(markdown, text).toBe(becomes)
      expect(blocksOfMarks(markdown, [], AS_NOTE).notes, text).toEqual([])
    }
    expect(pasted(blocks, at(0, 0, 17), ` ${MARK}`).stepped).toMatchObject({ ok: true, blocks: [{ runs: [{ text: 'Count the tickets ' }, { text: MARK, code: true }] }, {}, {}] })
  })

  it('lays a mark as its letters whatever run of blanks stands before its number: a tab, two blanks, a blank and a tab, a form feed', () => {
    for (const blanks of ['\t', '  ', ' \t', '\f']) {
      const { stepped } = pasted([], IN_NO_WORDS, `Seen ![shown](picture${blanks}1) there`)
      heldAfter(stepped)
      expect(blocksOfMarks(written(stepped), [], AS_NOTE).notes, JSON.stringify(blanks)).toEqual([])
      expect(stepped.blocks, JSON.stringify(blanks)).toMatchObject([{ block: 'text', runs: [{ text: 'Seen ' }, { code: true }, { text: ' there' }] }])
    }
  })

  it('leaves the caret outside the code of a mark that ends a pasted text: what is typed or pasted next is no code, and a second mark is code of its own', () => {
    const MARK = '![shown](picture 1)'
    const first = pasted([], IN_NO_WORDS, MARK).stepped
    heldAfter(first)
    expect(first.caret).toEqual({ block: 0, item: 0, offset: MARK.length, bare: true })
    expect(written(typed(first.blocks, first.caret, 'x'))).toBe(`\`${MARK}\`x`)
    expect(written(pasted(first.blocks, first.caret, 'See ![more](picture 2) here').stepped)).toBe(`\`${MARK}\`See \`![more](picture 2)\` here`)
    // A space typed there waits for its word, and the word after it is no code either.
    const spaced = typed(first.blocks, first.caret, ' ')
    heldAfter(spaced)
    expect(written(typed(spaced.blocks, spaced.caret, 'then'))).toBe(`\`${MARK}\` then`)
    // The selection of the page at that very place is that caret; a text that ends in words leaves a caret like any other.
    const there = { line: 0, offset: MARK.length }
    expect(selected(first.blocks, first.caret, there, there)).toEqual(first.caret)
    expect(pasted([], IN_NO_WORDS, `${MARK} there`).stepped).toMatchObject({ ok: true, caret: { block: 0, item: 0, offset: MARK.length + 6 } })
    expect('bare' in (pasted([], IN_NO_WORDS, `${MARK} there`).stepped as { caret: object }).caret).toBe(false)
  })

  it('lays nothing of a pasted text that would leave a sentence of the reader in the note, and says that Markdown cannot say it', () => {
    const open = blocksOfNote('See the end of a mark ](picture')
    expect(pasted(open, endOf(open), ' 3) there')).toEqual({ stepped: { ok: false, why: NOT_SAID }, cut: false })
  })

  it('lays the text in place of the selected words', () => {
    expect(written(laid(blocks, over(at(0, 0, 0), at(0, 0, 5)), 'Close'))).toBe(NOTE.replace('Count', 'Close'))
  })

  it('takes the selected words out where the text begins with a line break, and parts the line there', () => {
    expect(written(parted(blocks, over(at(0, 0, 5), at(0, 0, 9))))).toBe(NOTE.replace('Count the tickets', 'Count\n\ntickets'))
  })

  it('keeps Hebrew and a face whole', () => {
    const stepped = laid(blocks, at(0, 0, 17), ` ${HEBREW} ${FACE}`)
    expect(written(stepped)).toBe(NOTE.replace('tickets', `tickets ${HEBREW} ${FACE}`))
  })
})

describe('a mark pressed over selected words', () => {
  const dana = over(at(2, 0, 10), at(2, 0, 14))

  it('is put on words that do not wear it and taken off words that all wear it', () => {
    const count = over(at(0, 0, 0), at(0, 0, 5))
    const on = toggled(blocks, count, 'em')
    expect(written(on)).toBe(NOTE.replace('Count', '*Count*'))
    expect(written(toggled(blocksOfNote(written(on)), count, 'em'))).toBe(NOTE)
    expect(written(toggled(blocks, dana, 'strong'))).toBe(NOTE.replace('**Dana**', 'Dana'))
  })

  it('says what to do first where nothing is selected', () => {
    expect(pressed(blocks, at(0, 0, 3), 'strong')).toEqual({ ok: false, why: NOTHING_SELECTED })
    expect(written(pressed(blocks, dana, 'em'))).toBe(NOTE.replace('**Dana**', '***Dana***'))
  })
})

describe('what a change of the browser means as a step', () => {
  it('lays the word of a spell check in place of the range that the browser names, never at the caret', () => {
    expect(AT_THE_CARET.has('insertReplacementText')).toBe(false)
    expect(written(inputStep(blocks, over(at(0, 0, 6), at(0, 0, 9)), 'insertReplacementText', 'these'))).toBe(NOTE.replace('Count the', 'Count these'))
  })

  it('types, parts a line and deletes where the caret stands', () => {
    expect(written(inputStep(blocks, at(0, 0, 5), 'insertText', 's'))).toBe(NOTE.replace('Count', 'Counts'))
    expect(written(inputStep(blocks, at(0, 0, 5), 'insertParagraph', ''))).toBe(NOTE.replace('Count the', 'Count\n\nthe'))
    expect(written(inputStep(blocks, at(0, 0, 5), 'insertLineBreak', ''))).toBe(NOTE.replace('Count the', 'Count\n\nthe'))
    expect(written(inputStep(blocks, at(0, 0, 5), 'deleteContentBackward', ''))).toBe(NOTE.replace('Count', 'Coun'))
    expect(written(inputStep(blocks, at(0, 0, 5), 'deleteContentForward', ''))).toBe(NOTE.replace('Count the', 'Countthe'))
  })

  it('takes the word beside a caret away with the blanks between them, where the browser names no range for it', () => {
    expect(written(inputStep(blocks, at(0, 0, 9), 'deleteWordBackward', ''))).toBe(NOTE.replace('Count the', 'Count'))
    expect(written(inputStep(blocks, at(0, 0, 5), 'deleteWordForward', ''))).toBe(NOTE.replace('Count the', 'Count'))
    expect(written(inputStep(blocks, at(0, 0, 8), 'deleteWordBackward', ''))).toBe(NOTE.replace('Count the', 'Count e'))
    expect(written(inputStep(blocks, at(2, 0, 15), 'deleteWordBackward', ''))).toBe(NOTE.replace('**Dana**.', '**Dana**'))
    expect(written(inputStep(blocks, at(2, 0, 14), 'deleteWordBackward', ''))).toBe(NOTE.replace('**Dana**.', '.'))
  })

  it('takes the words from the caret to the start or the end of its line away by the chords of a line, soft and hard', () => {
    for (const kind of ['Soft', 'Hard']) {
      expect(written(inputStep(blocks, at(0, 0, 9), `delete${kind}LineBackward`, '')), kind).toBe(NOTE.replace('Count the tickets', 'tickets'))
      expect(written(inputStep(blocks, at(0, 0, 9), `delete${kind}LineForward`, '')), kind).toBe(NOTE.replace('Count the tickets', 'Count the'))
      expect(written(inputStep(blocks, at(1, 1, 6), `delete${kind}LineBackward`, '')), kind).toBe(NOTE.replace('closed ones', 'ones'))
      // At that end of the line already, the chord is Backspace or Delete: two lines are one.
      expect(inputStep(blocks, at(1, 1, 0), `delete${kind}LineBackward`, ''), kind).toEqual(deleted(blocks, at(1, 1, 0), 'back'))
      expect(inputStep(blocks, at(0, 0, 17), `delete${kind}LineForward`, ''), kind).toEqual(deleted(blocks, at(0, 0, 17), 'forward'))
      // Over selected words it takes those away, as every deletion does.
      expect(written(inputStep(blocks, over(at(0, 0, 6), at(0, 0, 10)), `delete${kind}LineBackward`, '')), kind).toBe(NOTE.replace('Count the tickets', 'Count tickets'))
    }
    expect(inputStep(blocks, { block: 0, item: 0, offset: 17, opens: 'text' }, 'deleteSoftLineBackward', '')).toEqual(deleted(blocks, { block: 0, item: 0, offset: 17, opens: 'text' }, 'back'))
    expect([...SOFT_LINES]).toEqual([['deleteSoftLineBackward', 'backward'], ['deleteSoftLineForward', 'forward']])
  })

  it('takes a word of Hebrew and a face away whole', () => {
    const note = blocksOfNote(`one ${HEBREW} ${FACE}`)
    const end = `one ${HEBREW} ${FACE}`.length
    expect(written(inputStep(note, at(0, 0, end), 'deleteWordBackward', ''))).toBe(`one ${HEBREW}`)
    expect(written(inputStep(note, at(0, 0, 3), 'deleteWordForward', ''))).toBe(`one ${FACE}`)
  })

  it('takes a sign of several joined signs away whole, where one of them is written with a sign of its form', () => {
    // A heart, the sign of its coloured form, a joiner and a fire: one sign on the page.
    const joined = sign(0x2764, 0xfe0f, 0x200d, 0x1f525)
    const note = blocksOfNote(`one ${joined} two`)
    expect(written(inputStep(note, at(0, 0, 4 + joined.length), 'deleteWordBackward', ''))).toBe('one two')
    expect(written(inputStep(note, at(0, 0, 3), 'deleteWordForward', ''))).toBe('one two')
  })

  it('is Backspace or Delete where the line has no word that way: two lines are joined', () => {
    expect(inputStep(blocks, at(1, 1, 0), 'deleteWordBackward', '')).toEqual(deleted(blocks, at(1, 1, 0), 'back'))
    expect(inputStep(blocks, at(0, 0, 17), 'deleteWordForward', '')).toEqual(deleted(blocks, at(0, 0, 17), 'forward'))
    expect(written(inputStep(blocks, at(1, 1, 0), 'deleteWordBackward', ''))).toBe(NOTE.replace('open ones\n- closed', 'open onesclosed'))
  })

  it('deletes the range that a word or a line names, and nothing for a deletion that it does not know', () => {
    expect(written(inputStep(blocks, over(at(0, 0, 0), at(0, 0, 6)), 'deleteWordBackward', ''))).toBe(NOTE.replace('Count the', 'the'))
    expect(inputStep(blocks, at(0, 0, 5), 'deleteEntireSoftLine', '')).toBeNull()
  })

  it('puts a mark on by the format changes of a browser', () => {
    expect(written(inputStep(blocks, over(at(0, 0, 0), at(0, 0, 5)), 'formatBold', ''))).toBe(NOTE.replace('Count', '**Count**'))
    expect(written(inputStep(blocks, over(at(0, 0, 0), at(0, 0, 5)), 'formatItalic', ''))).toBe(NOTE.replace('Count', '*Count*'))
  })

  it.each(['insertFromPaste', 'insertFromDrop', 'insertFromYank', 'insertLink', 'insertOrderedList', 'insertHorizontalRule', 'formatUnderline', 'formatFontName', 'historyUndo', 'historyRedo', 'somethingNew', 'constructor', 'toString'])(
    'makes no step of %s, with words in hand or without',
    (inputType) => {
      expect(inputStep(blocks, at(0, 0, 5), inputType, 'words')).toBeNull()
      expect(inputStep(blocks, over(at(0, 0, 0), at(0, 0, 5)), inputType, '')).toBeNull()
    },
  )

  it('makes no step of typing that brings no words', () => {
    expect(inputStep(blocks, at(0, 0, 5), 'insertText', '')).toBeNull()
  })
})

describe('the selection of the page as the steps see it', () => {
  it('is a caret where its two ends are one place and a range where they are two, in the order they were made', () => {
    expect(selected(blocks, null, { line: 2, offset: 3 }, { line: 2, offset: 3 })).toEqual(at(1, 1, 3))
    expect(selected(blocks, null, { line: 3, offset: 4 }, { line: 0, offset: 1 })).toEqual(over(at(2, 0, 4), at(0, 0, 1)))
  })

  it('is nothing where an end is outside the note or in no line of it', () => {
    expect(selected(blocks, null, null, { line: 0, offset: 1 })).toBeNull()
    expect(selected(blocks, null, { line: 9, offset: 0 }, { line: 9, offset: 0 })).toBeNull()
  })

  it('is the caret that the last step left in the line with no words yet', () => {
    const open: Caret = { ...at(0, 0, 17), opens: 'text' }
    expect(selected(blocks, open, 'open', 'open')).toBe(open)
    expect(selected(blocks, null, 'open', 'open')).toBeNull()
    expect(selected([], null, 'open', 'open')).toBe(IN_NO_WORDS)
  })

  it('is the caret that waits with its space after the space that is drawn, and a caret with none before it', () => {
    const waits: Caret = { ...at(0, 0, 17), space: true }
    expect(selected(blocks, waits, { line: 0, offset: 18 }, { line: 0, offset: 18 })).toBe(waits)
    expect(selected(blocks, waits, { line: 0, offset: 17 }, { line: 0, offset: 17 })).toEqual(at(0, 0, 17))
    expect(selected(blocks, waits, { line: 1, offset: 4 }, { line: 1, offset: 4 })).toEqual(at(1, 0, 4))
  })

  it('stands on the page where a place of the note is drawn', () => {
    expect(standOfPlace(blocks, at(1, 1, 3))).toEqual({ line: 2, offset: 3 })
    expect(standOfPlace(blocks, { ...at(0, 0, 17), space: true })).toEqual({ line: 0, offset: 18 })
    expect(standOfPlace(blocks, { ...at(0, 0, 17), opens: 'text' })).toBe('open')
    expect(standOfPlace(blocks, at(7, 0, 0))).toBeNull()
  })
})

describe('what an input method wrote into the page', () => {
  const drawn = ['Count the tickets', 'open ones', 'closed ones', 'Then call Dana.']

  it('is read as the words of one line that became others', () => {
    const now = ['Count the tickets', `open ${HEBREW} ones`, 'closed ones', 'Then call Dana.']
    expect(rewrittenIn(drawn, now)).toEqual({ line: 1, from: 5, to: 5, words: `${HEBREW} ` })
    expect(rewrittenIn(drawn, drawn)).toBeNull()
  })

  it('is never cut between the two halves of one character', () => {
    const other = String.fromCodePoint(0x1f601)
    expect(rewrittenIn([`a${FACE}b`], [`a${other}b`])).toEqual({ line: 0, from: 1, to: 3, words: other })
  })

  it('is no typing where two lines differ, a line came or went, or a picture is in it', () => {
    expect(rewrittenIn(drawn, ['Count', 'open', 'closed ones', 'Then call Dana.'])).toBeNull()
    expect(rewrittenIn(drawn, drawn.slice(1))).toBeNull()
    expect(rewrittenIn([null, 'a'], ['b', 'a'])).toBeNull()
  })

  it('is typed as a step, in place of what it wrote over', () => {
    expect(written(rewritten(blocks, null, { line: 1, from: 5, to: 5, words: `${HEBREW} ` }))).toBe(NOTE.replace('open ones', `open ${HEBREW} ones`))
    expect(written(rewritten(blocks, null, { line: 0, from: 0, to: 5, words: 'Close' }))).toBe(NOTE.replace('Count', 'Close'))
    expect(written(rewritten(blocks, null, { line: 0, from: 0, to: 6, words: '' }))).toBe(NOTE.replace('Count the', 'the'))
    expect(rewritten(blocks, null, { line: 0, from: 3, to: 3, words: '' })).toBeNull()
    expect(rewritten(blocks, null, { line: 8, from: 0, to: 0, words: 'x' })).toBeNull()
  })

  it('is typed into the line with no words yet where it wrote there, and is nothing where it wrote nothing', () => {
    const open: Caret = { ...at(0, 0, 17), opens: 'text' }
    expect(written(composed(blocks, open, HEBREW, null))).toBe(NOTE.replace('tickets', `tickets\n\n${HEBREW}`))
    expect(written(composed([], null, 'First', null))).toBe('First')
    expect(written(composed(blocks, null, '', { line: 0, from: 0, to: 5, words: 'Close' }))).toBe(NOTE.replace('Count', 'Close'))
    expect(composed(blocks, open, '', null)).toBeNull()
    expect(composed(blocks, null, 'stray', null)).toBeNull()
  })

  it('is typed after the space that waits at the end of the line of the caret', () => {
    const waits: Caret = { ...at(0, 0, 17), space: true }
    expect(written(rewritten(blocks, waits, { line: 0, from: 18, to: 18, words: 'now' }))).toBe(NOTE.replace('tickets', 'tickets now'))
  })
})

describe('how a note is drawn around its caret', () => {
  it('is its blocks where no line stands open, and one open paragraph where it has no words', () => {
    expect(shownOf(blocks, null)).toEqual({ before: blocks, openNumber: 1, after: [] })
    expect(shownOf([], null)).toEqual({ before: [], open: 'text', openNumber: 1, after: [] })
  })

  it('draws the space that waits at the end of the line of the caret', () => {
    const { before } = shownOf(blocks, { ...at(1, 0, 9), space: true })
    expect(before[1]).toEqual({ block: 'list', ordered: false, items: [[{ text: 'open ones ' }], [{ text: 'closed ones' }]] })
  })

  it('parts a list round an item with no words yet, and says the numbers of both parts', () => {
    const numbered = blocksOfNote('1. one\n2. two\n3. three\n\nAfter them.')
    const shown = shownOf(numbered, { ...at(0, 0, 3), opens: 'number' })
    expect(shown.open).toBe('number')
    expect(shown.openNumber).toBe(2)
    expect(shown.afterCounts).toBe(2)
    expect(marksOfBlocks(shown.before)).toBe('1. one')
    expect(marksOfBlocks(shown.after)).toBe('1. two\n2. three\n\nAfter them.')
    const last = shownOf(numbered, { ...at(0, 2, 5), opens: 'number' })
    expect([last.openNumber, last.afterCounts, last.after.length]).toEqual([4, undefined, 1])
  })

  it('opens a paragraph after the block of the caret', () => {
    const shown = shownOf(blocks, { ...at(0, 0, 17), opens: 'text' })
    expect([shown.before.length, shown.open, shown.after.length]).toEqual([1, 'text', 2])
  })
})
