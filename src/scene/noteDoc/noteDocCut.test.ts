import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MONO_ADVANCE, MONO_LINE_HEIGHT } from '../../look/mono'
import { bundledAdvance, UNITS_PER_EM } from '../nodes/fontMetrics'
import { needsSystemFont } from '../nodes/labelText'
import { fontVariant, layoutText, LINE_HEIGHT } from '../nodes/textFit'
import { cutPage, DOTS, LEAST_HIGH, PICTURE_HIGH, pictureRoom, TAG_LINES, tagWords, withDots } from './noteDocCut'
import type { LaidRow } from './noteDocCut'
import { HEADING_SCALES } from '../../model/noteDoc'
import { BLOCK_GAP, CODE_SCALE, firstLineOf, noteDocRows } from './noteDocRows'
import type { NoteDocRow, NotePicture } from './noteDocRows'

/** How many letters the layout was asked to walk. */
const layout = vi.hoisted(() => ({ letters: 0 }))

vi.mock('../nodes/textFit', async (original) => {
  const real = await original<typeof import('../nodes/textFit')>()
  const counted: typeof real.layoutText = (text, ...rest) => {
    layout.letters += text.length
    return real.layoutText(text, ...rest)
  }
  return { ...real, layoutText: counted }
})

const STYLE = { fontSize: 10, bold: false, italic: false }
const WIDTH = 100
/** A line of the note's own text, and of a heading. */
const LINE = 12
const [HEADING_SCALE, SECOND_SCALE, THIRD_SCALE] = HEADING_SCALES
const HEADING_LINE = (STYLE.fontSize * HEADING_SCALE * LINE) / STYLE.fontSize
const GAP = STYLE.fontSize * BLOCK_GAP
/** A letter that the label font lacks: the system's fonts paint a block that holds it. */
const ARROW = String.fromCodePoint(0x2192)

const text = (words: string): NoteDocRow => ({ text: words, scale: 1, bold: false })
const heading = (words: string, scale: number = HEADING_SCALE): NoteDocRow => ({ text: words, scale, bold: true })
const many = (count: number): string => Array.from({ length: count }, (_, index) => `word${index}`).join(' ')
const page = (rows: readonly NoteDocRow[], height: number, said: readonly (number | undefined)[] = []): LaidRow[] =>
  cutPage(rows, { maxWidth: WIDTH, maxHeight: height }, STYLE, said)

/** The block that the tables say a row is as it is laid. */
const blockOf = (row: NoteDocRow) => layoutText(row.text, STYLE.fontSize * row.scale, WIDTH, fontVariant(row.bold, false))
const heightOf = (row: NoteDocRow): number => blockOf(row).height
/** A word of forty letters: wider than the page at any size of these rows. */
const WIDE = 'abcdefghij'.repeat(4)
const linesOf = (row: NoteDocRow): number => Math.round(heightOf(row) / (LINE * row.scale))
const texts = (laid: readonly LaidRow[]): string[] => laid.map((one) => one.row.text)

beforeEach(() => {
  layout.letters = 0
})

describe('a page that fits its note', () => {
  it('lays every row whole, one under the other by its height and the gap, and no dots', () => {
    const rows = [heading('Plan'), text('Ship it.'), text('one\ntwo')]
    expect(page(rows, 200)).toEqual([
      { row: rows[0], top: 0, whole: 0 },
      { row: rows[1], top: HEADING_LINE + GAP, whole: 1 },
      { row: rows[2], top: HEADING_LINE + GAP + LINE + GAP, whole: 2 },
    ])
  })

  it('fits to the line: a room as high as its rows cuts nothing', () => {
    const rows = [text('one'), text('two')]
    expect(texts(page(rows, LINE + GAP + LINE))).toEqual(['one', 'two'])
  })
})

describe('a page that is longer than its note', () => {
  it('is cut in the row that runs over: the lines that fit, the last of them ending with the three dots', () => {
    const long = text(many(60))
    const laid = page([heading('Plan'), long], HEADING_LINE + GAP + 3.5 * LINE)
    expect(laid).toHaveLength(2)
    expect(laid[0]).toEqual({ row: heading('Plan'), top: 0, whole: 0 })
    const cut = laid[1].row
    expect(cut.text.endsWith(DOTS)).toBe(true)
    expect(linesOf(cut)).toBe(3)
    // Whole words from the beginning of the row, then the dots.
    const kept = cut.text.slice(0, -DOTS.length)
    expect(long.text.startsWith(`${kept} `)).toBe(true)
    expect(kept.startsWith('word0 word1 word2')).toBe(true)
  })

  it('counts out every row under the cut', () => {
    expect(page([text(many(60)), text('after'), heading('More')], 2 * LINE)).toHaveLength(1)
  })

  it('ends the row before with the dots where not one line of the next fits, without the mark that ended its clause', () => {
    expect(page([text('Done today.'), text(many(60))], LINE + GAP + LINE / 2)).toEqual([{ row: text(`Done today${DOTS}`), top: 0 }])
  })

  it('sets the dots on a line of their own where a line of the note fits and the heading that follows does not', () => {
    expect(page([text('one two'), heading('Next part')], LINE + GAP + LINE + 1)).toEqual([
      { row: text('one two'), top: 0, whole: 0 },
      { row: text(DOTS), top: LINE + GAP },
    ])
  })

  it('gives a row that is cut, and the dots, no place among the rows of the document: neither says a height for one', () => {
    const cut = page([text(many(60))], 2 * LINE)
    expect(cut[0].whole).toBeUndefined()
    const dots = page([text('one two'), heading('Next part')], LINE + GAP + LINE + 1)
    expect(dots[1].whole).toBeUndefined()
  })

  it('does not leave the mark of a list item alone before the dots', () => {
    // The second item begins with a word wider than a line: only its number would fit on the second line.
    const list = text(`1. a\n2. ${'abcdefghij'.repeat(3)} b`)
    expect(texts(page([list], 2 * LINE))).toEqual([`1. a${DOTS}`])
  })

  it('drops words until the lines fit where a shorter beginning stands on higher lines: a frame in the monospace font', () => {
    // Sixteen letters a line. The third line fits at the line distance of a frame, which only its last word holds.
    const frame = String.fromCodePoint(0x2500)
    const row = text(`aaaa bbbb cccc\ndddd eeee ffff\ngggg hhhh ii${frame}iiiiiii jjjj`)
    const laid = cutPage([row], { maxWidth: WIDTH, maxHeight: 35 }, { ...STYLE, font: 'mono' }, [])
    expect(texts(laid)).toEqual([`aaaa bbbb cccc\ndddd eeee ffff${DOTS}`])
  })

  it('lays nothing in a room that is lower than one line', () => {
    expect(page([text('one two')], LINE - 1)).toEqual([])
    expect(page([text(many(60))], LINE - 1)).toEqual([])
  })

  it('never lays a half line nor a text past the foot of the note, and shows the dots exactly where something is left out', () => {
    const documents = [
      [heading('Plan'), text(many(40)), text('one\ntwo\nthree'), text(many(9))],
      [text(many(3)), heading(many(6)), text(`${ARROW} ${many(12)}`), text(many(30))],
      [text(`${ARROW} first`), text(many(25))],
      [text(`see ${WIDE} now ${many(20)}`), heading(`${WIDE} ${WIDE}`), text(WIDE.repeat(9))],
      // The three sizes of a heading, each over words: each on one line, on several, and with a word wider than the page.
      [heading('Plan'), text(many(8)), heading('Later', SECOND_SCALE), text(many(8)), heading('Last', THIRD_SCALE), text(many(8))],
      [heading(many(5), THIRD_SCALE), heading(many(5), SECOND_SCALE), heading(many(5)), text(many(12))],
      [heading(`${WIDE} one`, SECOND_SCALE), text('one\ntwo'), heading(`${WIDE} two`, THIRD_SCALE), heading(many(4)), text(many(20))],
    ]
    // 61 heights, from no room at all to more than every document needs.
    expect(Array.from({ length: 61 }, (_, step) => step * 7).at(-1)).toBe(420)
    for (const rows of documents) {
      for (let height = 0; height <= 420; height += 7) {
        const laid = page(rows, height)
        for (const one of laid) {
          expect(one.top + heightOf(one.row)).toBeLessThanOrEqual(height + 1e-6)
          // The tables know the width of a row that the label font draws.
          if (!needsSystemFont(one.row.text)) expect(blockOf(one.row).width).toBeLessThanOrEqual(WIDTH + 1e-6)
        }
        const all = laid.length === rows.length && laid.every((one) => one.whole !== undefined)
        const dotted = laid.some((one) => one.row.text.endsWith(DOTS))
        if (laid.length > 0) expect(dotted).toBe(!all)
        laid.forEach((one, index) => {
          if (one.whole !== undefined) expect(one.row.text.replace(/\n/g, '')).toBe(rows[index].text.replace(/\n/g, ''))
        })
      }
    }
  })
})

describe('a word that is wider than the page', () => {
  it('stands on lines of its own pieces, none wider than the page, and the row is still that row of the document', () => {
    const row = text(`see ${WIDE} now`)
    const [laid] = page([row], 200)
    expect(laid.whole).toBe(0)
    expect(laid.row.text.split('\n').length).toBeGreaterThan(1)
    expect(laid.row.text.replace(/\n/g, '')).toBe(row.text)
    expect(blockOf(laid.row)).toMatchObject({ wideWords: 0 })
    expect(blockOf(laid.row).width).toBeLessThanOrEqual(WIDTH)
  })

  it('is a word with its no-break spaces, as the layout takes it', () => {
    const joined = ['abcdefgh', 'abcdefgh', 'abcdefgh'].join(String.fromCodePoint(0xa0))
    const row = text(`${joined} now`)
    expect(blockOf(row).wideWords).toBe(1)
    const [laid] = page([row], 200)
    expect(blockOf(laid.row)).toMatchObject({ wideWords: 0 })
    expect(blockOf(laid.row).width).toBeLessThanOrEqual(WIDTH)
  })

  it('leaves a row without one as it is: the same row', () => {
    const row = text(many(12))
    expect(page([row], 200)[0].row).toBe(row)
  })

  it('is cut with the page: the pieces that fit, then the dots', () => {
    const [laid] = page([text(WIDE.repeat(9))], 3 * LINE)
    expect(laid.row.text.endsWith(DOTS)).toBe(true)
    expect(laid.row.text.split('\n')).toHaveLength(3)
    expect(blockOf(laid.row).width).toBeLessThanOrEqual(WIDTH)
  })

  it('is asked only where it has more letters than the page is sizes across: no letter of the label font is wider than its size', () => {
    for (const variant of ['regular', 'bold', 'italic', 'boldItalic'] as const) {
      for (let code = 32; code < 0x3000; code++) expect(bundledAdvance(code, variant) ?? 0).toBeLessThanOrEqual(UNITS_PER_EM)
    }
  })
})

describe('a block that the system fonts paint', () => {
  const painted = text(`${ARROW} ${many(12)}`)

  it('is one that the label font does not cover', () => {
    expect(needsSystemFont(painted.text)).toBe(true)
    expect(needsSystemFont(DOTS)).toBe(false)
  })

  it('is kept whole where it fits', () => {
    expect(page([text('one'), painted], LINE + GAP + heightOf(painted))).toEqual([
      { row: text('one'), top: 0, whole: 0 },
      { row: painted, top: LINE + GAP, whole: 1 },
    ])
  })

  it('is left out whole where it does not, and the dots stand on a line of their own', () => {
    expect(page([text('one'), painted], LINE + GAP + heightOf(painted) - 1)).toEqual([
      { row: text('one'), top: 0, whole: 0 },
      { row: text(DOTS), top: LINE + GAP },
    ])
  })

  it('gives its place to the dots where it is the last that fits and nothing fits under it', () => {
    const short = text(`${ARROW} go`)
    expect(page([short, text(many(60))], LINE + GAP + LINE / 2)).toEqual([{ row: text(DOTS), top: 0 }])
  })
})

describe('the heights that the drawn texts say', () => {
  it('stack the rows: a row that says it is higher than the tables know pushes out what follows', () => {
    const rows = [text('one'), text('two')]
    const height = LINE + GAP + LINE
    expect(texts(page(rows, height))).toEqual(['one', 'two'])
    expect(page(rows, height, [LINE + 8])).toEqual([{ row: text(`one${DOTS}`), top: 0 }])
  })

  it('stack the rows: a row that says it is lower than the tables know leaves room for more', () => {
    const rows = [text(many(8)), text('two')]
    const height = heightOf(rows[0]) + GAP + LINE - 6
    expect(page(rows, height).at(-1)?.whole).toBeUndefined()
    expect(page(rows, height, [heightOf(rows[0]) - LINE])).toEqual([
      { row: rows[0], top: 0, whole: 0 },
      { row: rows[1], top: heightOf(rows[0]) - LINE + GAP, whole: 1 },
    ])
  })
})

describe('a block of code on a page of the label font', () => {
  /** The size of a letter of code, how wide every one of them is, and how many stand on a line of the page. */
  const SIZE = STYLE.fontSize * CODE_SCALE
  const ADVANCE = MONO_ADVANCE * SIZE
  const ACROSS = Math.floor(WIDTH / ADVANCE)
  const code = (lines: string): NoteDocRow => ({ text: lines, scale: CODE_SCALE, bold: false, mono: true })
  const tally = (count: number): string[] => Array.from({ length: count }, (_, index) => `crate ${index}`)

  it('sets every letter one advance wide: a line of narrow letters and a line of wide ones fill the page at the same count', () => {
    const narrow = 'i'.repeat(ACROSS)
    const wide = 'M'.repeat(ACROSS)
    // The font of the note says two widths for them.
    const inLabelFont = (line: string): number => layoutText(line, SIZE, Infinity, 'regular').width
    expect(inLabelFont(narrow)).toBeLessThan(WIDTH)
    expect(inLabelFont(wide)).toBeGreaterThan(WIDTH)
    expect(ACROSS * ADVANCE).toBeLessThanOrEqual(WIDTH)
    expect(texts(page([code(`${narrow}\n${wide}`)], 200))).toEqual([`${narrow}\n${wide}`])
    expect(texts(page([code(`${narrow}i\n${wide}M`)], 200))).toEqual([`${narrow}\ni\n${wide}\nM`])
  })

  it('is cut at a whole line with the dots, in its own font: as many lines as the room holds at the size of code', () => {
    const room = 55
    const held = Math.floor(room / (LINE_HEIGHT * SIZE))
    // A line of the words of the note is higher: one line fewer of them stands in this room.
    expect(held).toBe(Math.floor(room / LINE) + 1)
    const lines = tally(30)
    expect(page([code(lines.join('\n'))], room)).toEqual([{ row: code(`${lines.slice(0, held).join('\n')}${DOTS}`), top: 0 }])
  })

  it('stands a word of code that is wider than the page on lines of its own pieces, none wider than the page', () => {
    const word = 'x'.repeat(2 * ACROSS + 5)
    const [laid] = page([code(`crates ${word}`)], 200)
    // The first piece goes under the word before it where the text is drawn: a line may break at the blank.
    expect(laid.row.text).toBe(`crates ${'x'.repeat(ACROSS)}\n${'x'.repeat(ACROSS)}\nxxxxx`)
    expect(layoutText(laid.row.text, SIZE, WIDTH, 'regular', 'mono')).toMatchObject({ lines: 4, wideWords: 0 })
  })

  it('stands at the line distance of the font itself where it holds a box character', () => {
    const frame = String.fromCodePoint(0x2500).repeat(4)
    const room = 63
    const held = Math.floor(room / (MONO_LINE_HEIGHT * SIZE))
    expect(held).toBe(Math.floor(room / (LINE_HEIGHT * SIZE)) + 1)
    const lines = Array.from({ length: 30 }, () => frame)
    expect(texts(page([code(lines.join('\n'))], room))).toEqual([`${lines.slice(0, held).join('\n')}${DOTS}`])
  })

  it('is cut at a whole line where it holds an arrow: the monospace font draws one', () => {
    const lines = tally(30).map((line) => `${line} ${ARROW}`)
    expect(texts(page([code(lines.join('\n'))], 2 * LINE_HEIGHT * SIZE))).toEqual([`${lines[0]}\n${lines[1]}${DOTS}`])
  })

  it('is kept whole or left out whole where it holds a letter that the monospace font lacks, never cut inside', () => {
    const painted = code(`crates ${String.fromCodePoint(0x05d0)}\n${tally(4).join('\n')}`)
    expect(needsSystemFont(painted.text, 'mono')).toBe(true)
    expect(page([painted], 200)).toEqual([{ row: painted, top: 0, whole: 0 }])
    expect(texts(page([text('one'), painted], LINE + GAP + LINE))).toEqual(['one', DOTS])
  })
})

describe('the cost of a cut', () => {
  it('is of what fits, not of what the document holds: the layout walks a small part of a very long row', () => {
    const long = text(many(20_000))
    expect(long.text.length).toBeGreaterThan(100_000)
    const laid = page([long, text(many(20_000))], 10 * LINE)
    expect(linesOf(laid[0].row)).toBe(10)
    // `linesOf` above asked once more, of the cut row alone.
    expect(layout.letters).toBeLessThan(long.text.length / 5)
  })
})

describe('the first line on a tag', () => {
  const tag = (line: string): string => tagWords(line, STYLE, WIDTH)

  it('is carried whole where it stands on the lines of a tag', () => {
    expect(tag('Launch plan')).toBe('Launch plan')
    const two = many(4)
    expect(linesOf(text(two))).toBe(TAG_LINES)
    expect(tag(two)).toBe(two)
  })

  it('is cut at the last line of a tag with the dots where it is longer', () => {
    const cut = tag(many(60))
    expect(cut.endsWith(DOTS)).toBe(true)
    expect(linesOf(text(cut))).toBe(TAG_LINES)
    expect(many(60).startsWith(`${cut.slice(0, -DOTS.length)} `)).toBe(true)
  })

  it('is carried whole where the system fonts paint it: nobody knows its lines', () => {
    const painted = `${ARROW} ${many(60)}`
    expect(tag(painted)).toBe(painted)
  })
})

/** A picture of so many pixels; only its measure sets its room. */
const pictureOf = (width: number, height: number): NotePicture => ({ src: 'data:image/png;base64,iVBORw0KGgo', measure: { width, height } })
const picture = (width: number, height: number): NoteDocRow => ({ text: '(picture)', scale: 1, bold: false, picture: pictureOf(width, height) })

describe('the room of a picture on a page', () => {
  const MOST = PICTURE_HIGH * STYLE.fontSize

  it('is its own measure where that is within the page, a unit a pixel', () => {
    expect(pictureRoom(pictureOf(40, 30), STYLE.fontSize, WIDTH)).toEqual({ width: 40, height: 30 })
  })

  it('is never wider than the page, in the proportion of the picture', () => {
    expect(pictureRoom(pictureOf(400, 300), STYLE.fontSize, WIDTH)).toEqual({ width: WIDTH, height: 75 })
    expect(pictureRoom(pictureOf(4_000, 10), STYLE.fontSize, WIDTH)).toEqual({ width: WIDTH, height: 0.25 })
  })

  it('is never higher than twelve sizes of the text of the note, in the proportion of the picture', () => {
    expect(pictureRoom(pictureOf(100, 1_000), STYLE.fontSize, WIDTH)).toEqual({ width: MOST / 10, height: MOST })
  })

  it.each([
    ['says no measure', null],
    ['says a measure of nothing', { width: 0, height: 0 }],
    ['says a measure that is no number', { width: Number.NaN, height: 30 }],
  ])('is as wide as the page and four to three where the picture %s', (_, measure) => {
    expect(pictureRoom({ src: '', measure }, STYLE.fontSize, WIDTH)).toEqual({ width: WIDTH, height: 75 })
  })
})

describe('a picture in a page', () => {
  it('has its room whole between the rows, whatever a drawn text said of its place', () => {
    expect(page([text('one'), picture(40, 30), text('two')], 200, [undefined, 999])).toEqual([
      { row: text('one'), top: 0, whole: 0 },
      { row: picture(40, 30), top: LINE + GAP, whole: 1 },
      { row: text('two'), top: LINE + GAP + 30 + GAP, whole: 2 },
    ])
  })

  it('is never laid in part: where it does not fit whole it is left out, the dots stand where it would begin, and nothing after it is laid', () => {
    expect(page([text('one'), picture(40, 30), text('two')], LINE + GAP + 29)).toEqual([
      { row: text('one'), top: 0, whole: 0 },
      { row: text(DOTS), top: LINE + GAP },
    ])
  })

  it('ends the row before it with the dots where they have no line of their own', () => {
    expect(texts(page([text(many(6)), picture(40, 30)], heightOf(text(many(6))) + GAP + LINE / 2))).toEqual([expect.stringMatching(new RegExp(`^word0.*${DOTS}$`))])
  })

  it('gives its place to the dots where it is the last that fits and nothing fits under it', () => {
    expect(page([picture(40, 30), text(many(60))], 30 + GAP + LINE / 2)).toEqual([{ row: text(DOTS), top: 0 }])
  })

  it('lays four where four fit and cuts before the one that does not', () => {
    const four = [picture(40, 30), picture(40, 30), picture(40, 30), picture(40, 30)]
    expect(page(four, 4 * 30 + 3 * GAP).map((one) => one.top)).toEqual([0, 30 + GAP, 2 * (30 + GAP), 3 * (30 + GAP)])
    expect(page(four, 4 * 30 + 3 * GAP - 1)).toEqual([
      { row: four[0], top: 0, whole: 0 },
      { row: four[1], top: 30 + GAP, whole: 1 },
      { row: four[2], top: 2 * (30 + GAP), whole: 2 },
      { row: text(DOTS), top: 3 * (30 + GAP) },
    ])
  })

  it('costs the layout nothing: no letter is walked for a picture', () => {
    page([picture(40, 30), picture(40, 30)], 200)
    expect(layout.letters).toBe(0)
  })
})

/** Whole numbers that are the same at every run: a made text is the same text each time. */
function numbers(seed: number): (under: number) => number {
  let state = seed
  return (under) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 2 ** 32) * under)
  }
}

describe('the pictures of a page that would leave one out at their own sizes', () => {
  const LEAST = LEAST_HIGH * STYLE.fontSize
  /** The rooms of the pictures that are laid, down the page. */
  const roomsOf = (laid: readonly LaidRow[]): { width: number; height: number }[] =>
    laid.flatMap(({ row, by }) => (row.picture ? [pictureRoom(row.picture, STYLE.fontSize, WIDTH, by)] : []))
  const two = [text('one'), picture(80, 60), picture(40, 40)]

  it('are drawn smaller by one measure, each in its own proportion, and the last of them stands whole at the foot of the room', () => {
    const height = LINE + 2 * GAP + 80
    const laid = page(two, height)
    expect(laid.map(({ row, whole }) => [row, whole])).toEqual(two.map((row, whole) => [row, whole]))
    const [first, second] = roomsOf(laid)
    expect(first).toEqual({ width: expect.closeTo(64), height: expect.closeTo(48) })
    expect(second).toEqual({ width: expect.closeTo(32), height: expect.closeTo(32) })
    expect(laid[1].top).toBe(LINE + GAP)
    expect(laid[2].top + second.height).toBeCloseTo(height)
  })

  it('leave a line for what follows the last of them, which is cut as any row', () => {
    const height = LINE + 3 * GAP + 80 + LINE
    const cut = page([...two, text(many(60))], height)
    expect(roomsOf(cut).map((room) => room.height)).toEqual([expect.closeTo(48), expect.closeTo(32)])
    expect(cut).toHaveLength(4)
    expect(cut[3].row.text).toMatch(new RegExp(`^word0.*${DOTS}$`))
    expect(cut[3].top + LINE).toBeCloseTo(height)
    expect(texts(page([...two, text('two')], height)).at(-1)).toBe('two')
  })

  it('are never drawn lower than three sizes of the text: where that leaves one out the page is cut with its pictures at their own sizes', () => {
    const lowest = LINE + 2 * GAP + (LEAST / 40) * 100
    expect(roomsOf(page(two, lowest)).at(-1)?.height).toBeCloseTo(LEAST)
    expect(page(two, lowest - 1)).toEqual([
      { row: two[0], top: 0, whole: 0 },
      { row: two[1], top: LINE + GAP, whole: 1 },
      { row: text(DOTS), top: LINE + GAP + 60 + GAP },
    ])
  })

  it('keep the size of one that is lower than three sizes of the text as it is, and make the others smaller', () => {
    const [banner, photo] = roomsOf(page([picture(90, 9), picture(80, 60)], 9 + GAP + 45))
    expect(banner).toEqual({ width: 90, height: 9 })
    expect(photo).toEqual({ width: expect.closeTo(60), height: expect.closeTo(45) })
  })

  it('are not made smaller where words alone leave no room for them', () => {
    const rows = [picture(80, 60), text(many(200)), picture(80, 60)]
    expect(page(rows, 100).some((one) => one.by !== undefined)).toBe(false)
    expect(roomsOf(page(rows, 100))).toEqual([{ width: 80, height: 60 }])
  })
})

describe('a page of made notes with pictures', () => {
  interface Made {
    rows: NoteDocRow[]
    height: number
  }

  /** So many made notes of words, a heading, code and one to four pictures, in rooms from low to high. */
  function notes(count: number): Made[] {
    const next = numbers(3277)
    return Array.from({ length: count }, () => {
      const pictures = Array.from({ length: 1 + next(4) }, () => picture(10 + next(300), 4 + next(200)))
      const words = Array.from({ length: next(5) }, () => [text(many(1 + next(12))), heading(many(1 + next(3))), text(`${ARROW} ${many(1 + next(6))}`), text(WIDE)][next(4)])
      const rows: NoteDocRow[] = [...words]
      for (const one of pictures) rows.splice(next(rows.length + 1), 0, one)
      return { rows, height: 20 + next(500) }
    })
  }
  const roomOf = ({ row, by }: LaidRow) => pictureRoom(row.picture!, STYLE.fontSize, WIDTH, by)

  it('is laid to the number as it was where every picture stands at its own size: the digest of six thousand notes is kept', () => {
    let digest = 0x811c9dc5
    let stand = 0
    for (const { rows, height } of notes(6_000)) {
      const laid = page(rows, height)
      if (laid.some((one) => 'by' in one) || laid.filter((one) => one.row.picture).length < rows.filter((one) => one.picture).length) continue
      stand++
      const said = JSON.stringify(laid.map((one) => [one.row.text, one.top, one.whole ?? -1, one.row.picture ? roomOf(one) : 0]))
      for (let at = 0; at < said.length; at++) digest = Math.imul(digest ^ said.charCodeAt(at), 0x01000193) >>> 0
    }
    expect({ stand, digest: digest.toString(16) }).toEqual({ stand: 3_686, digest: 'db346548' })
  })

  it('shows every picture within the room by one measure, or is cut at the full sizes where the least size leaves one out', () => {
    let smaller = 0
    let cut = 0
    for (const { rows, height } of notes(6_000)) {
      const laid = page(rows, height)
      const measures = new Set(laid.filter((one) => one.row.picture).map((one) => one.by))
      const all = laid.filter((one) => one.row.picture).length === rows.filter((one) => one.picture).length
      expect(measures.size).toBeLessThanOrEqual(1)
      for (const one of laid) {
        if (!one.row.picture) continue
        expect(one.top + roomOf(one).height).toBeLessThanOrEqual(height + 1e-5)
        expect(roomOf(one).height).toBeGreaterThanOrEqual(Math.min(LEAST_HIGH * STYLE.fontSize, roomOf({ ...one, by: undefined }).height) - 1e-5)
      }
      if (measures.has(undefined) && !all) cut++
      if (![...measures].every((by) => by === undefined)) {
        smaller++
        expect(all).toBe(true)
        // The largest measure: the last picture ends at the foot of the room, or a line above it where rows follow.
        const last = laid.findLast((one) => one.row.picture)!
        expect(last.top + roomOf(last).height).toBeCloseTo(height - (last.whole === rows.length - 1 ? 0 : GAP + LINE))
      }
    }
    expect(smaller).toBeGreaterThan(600)
    expect(cut).toBeGreaterThan(600)
  })

  it('never makes its pictures smaller while the drawn texts say one after another that they are lower than the tables know, and stands still once all have', () => {
    let grew = 0
    for (const { rows, height } of notes(1_500)) {
      const said: (number | undefined)[] = []
      const measure = (): number => {
        const laid = page(rows, height, said)
        const all = laid.filter((one) => one.row.picture).length === rows.filter((one) => one.picture).length
        return all ? (laid.find((one) => one.row.picture)?.by ?? 1) : 0
      }
      const measures = [measure()]
      // The texts that are laid say their heights from the foot up, each a line lower than the tables where it has two or more.
      for (let at = rows.length - 1; at >= 0; at--) {
        if (rows[at].picture) continue
        said[at] = heightOf(rows[at]) - (linesOf(rows[at]) > 1 ? LINE * rows[at].scale : 0)
        measures.push(measure())
      }
      for (let at = 1; at < measures.length; at++) expect(measures[at]).toBeGreaterThanOrEqual(measures[at - 1] - 1e-9)
      if (measures.at(-1)! > measures[0]) grew++
      expect(measure()).toBe(measures.at(-1))
    }
    expect(grew).toBeGreaterThan(50)
  })
})

describe('the end of a beginning that does not stand before the dots', () => {
  /** As one pattern took it off: white space, the marks that end a clause and first halves, to the end of the text. */
  const byPattern = (beginning: string): string => beginning.replace(/[\s.,;:\uD800-\uDBFF]+$/, '') + DOTS
  /** Every kind of white space, the four marks, the two halves of a letter of two, and what stays. */
  const LETTERS = [0x20, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0xa0, 0x1680, 0x2003, 0x2028, 0x2029, 0x202f, 0x3000, 0xfeff]
    .concat([0x2e, 0x2c, 0x3b, 0x3a, 0xd83d, 0xdbff, 0xde00, 0x61, 0x62, 0x2026, 0x200b, 0x85, 0x21, 0xd7ff, 0xdc00])
    .map((code) => String.fromCharCode(code))

  it('is taken off by a walk from the end as the pattern took it off: every text of three letters and forty thousand made texts', () => {
    let differ = 0
    let texts = 0
    const same = (made: string): void => {
      texts++
      if (withDots(made) !== byPattern(made)) differ++
    }
    same('')
    for (const first of LETTERS) {
      same(first)
      for (const second of LETTERS) {
        same(first + second)
        for (const third of LETTERS) same(first + second + third)
      }
    }
    const next = numbers(7)
    for (let made = 0; made < 40_000; made++) {
      const length = 4 + next(60)
      same(Array.from({ length }, () => LETTERS[next(LETTERS.length)].repeat(1 + next(3))).join(''))
    }
    expect(texts).toBe(1 + 29 + 29 ** 2 + 29 ** 3 + 40_000)
    expect(differ).toBe(0)
  })

  it('leaves the dots alone where nothing stands before them', () => {
    expect(withDots('')).toBe(DOTS)
    expect(withDots(` ${String.fromCodePoint(0xa0)}\t.,;:\n`)).toBe(DOTS)
    expect(withDots(`a.${String.fromCodePoint(0xa0).repeat(3)}`)).toBe(`a${DOTS}`)
  })
})

describe('a page of made notes of code', () => {
  const BLANK = String.fromCodePoint(0xa0)
  const FRAME = [0x2500, 0x2502, 0x250c, 0x2588].map((code) => String.fromCodePoint(code))
  const WORDS = ['const', 'x', '=', '}', '{', 'name:', 'if', 'return', '0;', 'a.b,', 'end.', 'longerNameOfAThing']

  /** One made piece of a block: a word, a run of white space, of marks, of no-break blanks, a frame or a line feed. */
  function piece(next: (under: number) => number): string {
    const long = next(12) === 0 ? 40 + next(560) : 1 + next(6)
    switch (next(9)) {
      case 0:
        return '\t'.repeat(long)
      case 1:
        return ' '.repeat(long)
      case 2:
        return BLANK.repeat(long)
      case 3:
        return ['.', ',', ';', ':'][next(4)].repeat(long)
      case 4:
        return '\n'.repeat(Math.min(long, 1 + next(40)))
      case 5:
        return FRAME[next(FRAME.length)].repeat(1 + next(12))
      default:
        return WORDS[next(WORDS.length)]
    }
  }

  /** What `notes` made notes lay and what their tags carry, as one text. */
  function laidOf(notes: number): { letters: number; cut: number; digest: string } {
    const next = numbers(2614)
    let digest = 0x811c9dc5
    let letters = 0
    let cut = 0
    for (let note = 0; note < notes; note++) {
      const font = next(2) === 0 ? undefined : ('mono' as const)
      const style = { ...STYLE, font }
      const room = { maxWidth: 30 + next(111), maxHeight: 14 + next(67) }
      const code = Array.from({ length: 1 + next(24) }, () => piece(next)).join(next(3) === 0 ? '' : ' ')
      const rows = [
        ...(next(3) === 0 ? [text('Head of a note')] : []),
        ...(next(4) === 0 ? [text(code)] : noteDocRows([{ block: 'code', text: code }], font)),
        ...(next(3) === 0 ? [text('Foot.')] : []),
      ].filter((row) => !needsSystemFont(row.text, row.mono ? 'mono' : font))
      const laid = cutPage(rows, room, style, [])
      const tag = tagWords(firstLineOf(rows), style, room.maxWidth)
      const said = JSON.stringify([laid.map(({ row, top, whole }) => [row.text, top, whole ?? -1]), tag])
      if (said.includes(DOTS)) cut++
      letters += said.length
      for (let at = 0; at < said.length; at++) digest = Math.imul(digest ^ said.charCodeAt(at), 0x01000193) >>> 0
    }
    return { letters, cut, digest: digest.toString(16) }
  }

  it('lays six hundred of them, cut or whole, to the letter as it laid them: the digest of their rows and tags is kept', () => {
    expect(laidOf(600)).toEqual({ letters: 54_808, cut: 409, digest: 'eaff99b7' })
  })
})
