import { FONT_CUTS, MEASURED } from './fontCut'
import type { FontCutName } from './fontCut'
import { FONT_LIMITS, judgeFont, PART, POINT, stepBytes } from './fontRead'
import type { Bytes, FontJudged, Inflate } from './fontRead'

/**
 * Writes the font of a brand anew, for a page and for a file: a .ttf of its own that holds the outlines and the
 * widths of some letters and nothing else. The file that a person gave is never handed on. It is read and judged
 * first (./fontRead.ts), and every table here is written from what was judged, so nothing of the font reaches a
 * browser or a document that was not looked into: no program, no spacing by pairs, no exchange of letters.
 *
 * THE LETTERS are those whose widths a drawing keeps (./fontCut.ts), or the ones of them that are asked for. A
 * character has a letter of its own, in the order of their codes; the letters that these are made of come behind.
 *
 * WHERE A LINE STANDS is the same in every font of a brand, and as in the app's label font: a font says that for
 * itself, and names would else stand higher or lower on their shapes with each brand.
 *
 * HOW LARGE it may be is what a font file may be: characters that share a letter in the file have one each here.
 */

/** How far a line reaches over and under the letters' foot, how tall small and large letters are, and where a line under them goes: in thousandths of the size of the text. */
const LINE = { above: 1000, below: -200, small: 500, large: 700, under: -100, thick: 50 } as const
const EMPTY_WIDTH = 500
/** The widest letter, as the reader holds those that are measured. */
const WIDEST_EM = 4

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff]
const u32 = (value: number): number[] => [...u16(value >>> 16), ...u16(value & 0xffff)]
const all16 = (...values: number[]): number[] => values.flatMap(u16)
const zeros = (count: number): number[] => new Array<number>(count).fill(0)
const ascii = (text: string): number[] => Array.from(text, (letter) => letter.charCodeAt(0))

const TOO_LARGE = `With a letter for each character the font is more than ${FONT_LIMITS.bytes / 1024} KB. Export it with fewer letters, or with simpler ones.`

/** A letter as it is written: its bytes, and what the head of the font says of the largest. */
interface Written {
  bytes: number[]
  points: number
  contours: number
  parts: number
  deep: number
}

const NOTHING: Written = { bytes: [], points: 0, contours: 0, parts: 0, deep: 0 }

/** The box round a letter, with its lower corner first. */
function boxOf(letter: Bytes): number[] {
  const [left, bottom, right, top] = [2, 4, 6, 8].map((at) => letter.i16(at))
  return all16(Math.min(left, right), Math.min(bottom, top), Math.max(left, right), Math.max(bottom, top))
}

/** The marks of a point that say where it is. Of the two others a browser takes one on the first point alone, and one on none. */
const POINT_MARKS = 0x3f

/** A letter that is drawn by itself: its contours, its marks and its steps, without the program that stands between them. */
function drawnAlone(letter: Bytes, contours: number): Written {
  const ends = letter.raw(10, contours * 2)
  const points = letter.u16(8 + contours * 2) + 1
  let at = 10 + contours * 2
  at += 2 + letter.u16(at)
  const marks: number[] = []
  let steps = 0
  for (let read = 0; read < points; ) {
    const mark = letter.u8(at++) & POINT_MARKS
    marks.push(mark)
    let times = 1
    if (mark & POINT.again) {
      const more = letter.u8(at++)
      marks.push(more)
      times += more
    }
    read += times
    steps += times * (stepBytes(mark, POINT.shortX, POINT.sameX) + stepBytes(mark, POINT.shortY, POINT.sameY))
  }
  return { ...NOTHING, bytes: [...u16(contours), ...boxOf(letter), ...ends, 0, 0, ...marks, ...letter.raw(at, steps)], points, contours }
}

/** What a part of a letter may say of itself, but for the program behind the last one, a width that is not the letter's own, and the bits that mean nothing. */
const PART_MARKS = 0x1cef
/** Its two numbers are a distance, and not a point of each. */
const BY_DISTANCE = 0x2

/** The letters of the font that is written, each once: which letter of the old font it is, or none for the first. */
class Letters {
  readonly written: Written[] = []
  readonly #font: FontJudged
  readonly #old: Array<number | null> = [null]
  readonly #behind = new Map<number, number>()
  /** Whether they are more than a font may hold: the rest of them is then not written. */
  readonly tooLarge: boolean = false

  constructor(font: FontJudged, asked: readonly number[]) {
    this.#font = font
    for (const code of asked) this.#old.push(font.letter(code))
    // The list grows while it is walked: a letter that is made of others asks for them.
    let size = 0
    for (let n = 0; n < this.#old.length; n++) {
      const letter = this.#write(this.#old[n])
      this.written.push(letter)
      size += letter.bytes.length
      if (size <= FONT_LIMITS.bytes) continue
      this.tooLarge = true
      return
    }
    this.#measure()
  }

  /** The number that a part of a letter has here. */
  #behindFor(old: number): number {
    const before = this.#behind.get(old)
    if (before !== undefined) return before
    this.#behind.set(old, this.#old.push(old) - 1)
    return this.#old.length - 1
  }

  #bytesOf(old: number): Bytes | undefined {
    const loca = this.#font.tables('loca')
    const at = (which: number): number => (this.#font.wideOffsets ? loca.u32(which * 4) : loca.u16(which * 2) * 2)
    const [from, to] = [at(old), at(old + 1)]
    return to > from ? this.#font.tables('glyf').part(from, to - from) : undefined
  }

  readonly #partsOf = new Map<number, number[]>()

  #write(old: number | null): Written {
    const letter = old === null ? undefined : this.#bytesOf(old)
    const contours = letter?.i16(0) ?? 0
    if (!letter || contours === 0) return NOTHING
    return contours > 0 ? drawnAlone(letter, contours) : this.#madeOfOthers(letter)
  }

  /** A letter that is made of others, by their numbers here. */
  #madeOfOthers(letter: Bytes): Written {
    const bytes = [...u16(-1), ...boxOf(letter)]
    const parts: number[] = []
    for (let at = 10, more = true; more; ) {
      const marks = letter.u16(at)
      const part = this.#behindFor(letter.u16(at + 2))
      parts.push(part)
      const rest = (marks & PART.wideArguments ? 4 : 2) + (marks & PART.scale ? 2 : marks & PART.twoScales ? 4 : marks & PART.matrix ? 8 : 0)
      // A part that hangs at a point of the others stands where it was drawn: nobody has counted whether they have that point.
      const byPoints = (marks & BY_DISTANCE) === 0
      const distance = marks & PART.wideArguments ? 4 : 2
      bytes.push(...u16((marks & PART_MARKS) | BY_DISTANCE), ...u16(part), ...(byPoints ? zeros(distance) : letter.raw(at + 4, distance)), ...letter.raw(at + 4 + distance, rest - distance))
      at += 4 + rest
      more = (marks & PART.more) !== 0
    }
    this.#partsOf.set(this.written.length, parts)
    return { ...NOTHING, bytes, parts: parts.length, deep: 1 }
  }

  /** Counts what a letter that is made of others is drawn with, once every part is written. The reader held it to its bounds. */
  #measure(): void {
    const counted = new Set<number>()
    const count = (which: number): Written => {
      const parts = this.#partsOf.get(which)
      if (!parts || counted.has(which)) return this.written[which]
      const drawn = parts.map(count)
      counted.add(which)
      const sum = (key: 'points' | 'contours'): number => drawn.reduce((all, part) => all + part[key], 0)
      return (this.written[which] = { ...this.written[which], points: sum('points'), contours: sum('contours'), deep: 1 + Math.max(...drawn.map(({ deep }) => deep)) })
    }
    for (const which of this.#partsOf.keys()) count(which)
  }

  /** How wide each letter is and where its left edge stands. */
  widths(): number[] {
    const { tables, unit } = this.#font
    const hmtx = tables('hmtx')
    const wide = tables('hhea').u16(34)
    return this.#old.flatMap((old) => {
      if (old === null) return all16(Math.round((EMPTY_WIDTH * unit) / 1000), 0)
      const last = Math.min(old, wide - 1)
      const edge = old < wide ? old * 4 + 2 : wide * 4 + (old - wide) * 2
      return all16(Math.min(hmtx.u16(last * 4), unit * WIDEST_EM), hmtx.i16(edge))
    })
  }
}

/** The list of characters, in segments of those that follow one another (format 4). The first character has letter 1. */
function charactersOf(asked: readonly number[]): number[] {
  const runs: Array<{ from: number; to: number; letter: number }> = []
  asked.forEach((code, n) => {
    const run = runs.at(-1)
    if (run && run.to === code - 1) run.to = code
    else runs.push({ from: code, to: code, letter: n + 1 })
  })
  const segments = [...runs, { from: 0xffff, to: 0xffff, letter: 0 }]
  const count = segments.length
  const power = Math.floor(Math.log2(count))
  const body = [
    ...all16(count * 2, 2 ** power * 2, power, (count - 2 ** power) * 2),
    ...segments.flatMap(({ to }) => u16(to)),
    0, 0,
    ...segments.flatMap(({ from }) => u16(from)),
    ...segments.flatMap(({ from, letter }) => u16(letter - from)),
    ...zeros(count * 2),
  ]
  return [...all16(0, 1, 3, 1), ...u32(12), ...all16(4, 6 + body.length, 0), ...body]
}

function nameTable(name: string, bold: boolean): number[] {
  const cut = bold ? 'Bold' : 'Regular'
  const texts: Array<[id: number, text: string]> = [[1, name], [2, cut], [3, `${name} ${cut}`], [4, `${name} ${cut}`], [6, `${name}-${cut}`]]
  let at = 0
  const heads: number[] = []
  const body: number[] = []
  for (const [id, text] of texts) {
    const bytes = ascii(text).flatMap(u16)
    heads.push(...all16(3, 1, 0x409, id, bytes.length, at))
    body.push(...bytes)
    at += bytes.length
  }
  return [...all16(0, texts.length, 6 + heads.length), ...heads, ...body]
}

function sumOf(bytes: ArrayLike<number>): number {
  let sum = 0
  for (let at = 0; at < bytes.length; at += 4) sum = (sum + (((bytes[at] << 24) | ((bytes[at + 1] ?? 0) << 16) | ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0)) >>> 0)) >>> 0
  return sum
}

/** The file of these tables, each at a multiple of four, in the order of their names. */
function fileOf(tables: Readonly<Record<string, number[]>>): Uint8Array {
  const entries = Object.entries(tables).sort(([a], [b]) => (a < b ? -1 : 1))
  const power = Math.floor(Math.log2(entries.length))
  const padded = (length: number): number => (length + 3) & ~3
  const head = 12 + entries.length * 16
  const out = new Uint8Array(head + entries.reduce((sum, [, table]) => sum + padded(table.length), 0))
  out.set([...u32(0x00010000), ...all16(entries.length, 2 ** power * 16, power, (entries.length - 2 ** power) * 16)])
  let at = head
  let headAt = 0
  entries.forEach(([tag, table], n) => {
    out.set([...ascii(tag), ...u32(sumOf(table)), ...u32(at), ...u32(table.length)], 12 + n * 16)
    out.set(table, at)
    if (tag === 'head') headAt = at
    at += padded(table.length)
  })
  out.set(u32((0xb1b0afba - sumOf(out)) >>> 0), headAt + 8)
  return out
}

export interface AnewAsked {
  /** What the font is called in the file. A page and a document name it by this alone. */
  name: string
  cut: FontCutName
  /** The characters that are wanted. Absent: all whose widths a drawing keeps. */
  only?: ReadonlySet<number>
  /** The font may have a few letters alone: it was cut down for one drawing. */
  cutDown?: true
}

/** The font written anew as a .ttf, or why the file is not taken. */
export function fontAnew(bytes: Uint8Array, inflate: Inflate, { name, cut, only, cutDown }: AnewAsked): Uint8Array | { refusal: string } {
  const font = judgeFont(bytes, inflate, cutDown)
  if ('refusal' in font) return font
  const { unit, tables } = font
  const asked = MEASURED.flatMap(([first, last]) => Array.from({ length: last - first + 1 }, (_, n) => first + n)).filter((code) => (!only || only.has(code)) && font.letter(code) !== 0)
  const drawn = new Letters(font, asked)
  if (drawn.tooLarge) return { refusal: TOO_LARGE }
  const of = (thousandths: number): number => Math.round((thousandths * unit) / 1000)
  const bold = cut === FONT_CUTS[1]
  const most = (key: 'points' | 'contours' | 'parts' | 'deep'): number => drawn.written.reduce((found, letter) => Math.max(found, letter[key]), 0)
  const widths = drawn.widths()
  const places: number[] = []
  const glyf: number[] = []
  for (const { bytes: letter } of drawn.written) {
    places.push(...u32(glyf.length))
    for (const byte of letter) glyf.push(byte)
    while (glyf.length % 4 !== 0) glyf.push(0)
  }
  places.push(...u32(glyf.length))
  const file = fileOf({
    'OS/2': [
      ...all16(3, of(EMPTY_WIDTH), bold ? 700 : 400, 5, tables('OS/2').u16(8)),
      ...zeros(48), // where small figures and a line through the words go, and the kind of the font: not said
      ...ascii('    '),
      ...all16(bold ? 0x20 : 0x40, asked[0] ?? 0, asked.at(-1) ?? 0, of(LINE.above), of(LINE.below), 0, of(LINE.above), -of(LINE.below)),
      ...zeros(8),
      ...all16(of(LINE.small), of(LINE.large), 0, 0x20, 0),
    ],
    cmap: charactersOf(asked),
    glyf,
    head: [...u32(0x00010000), ...u32(0x00010000), ...zeros(4), ...u32(0x5f0f3cf5), ...all16(0, unit), ...zeros(16), ...all16(0, of(LINE.below), of(1000), of(LINE.above), bold ? 1 : 0, 8, 2, 1, 0)],
    hhea: [...u32(0x00010000), ...all16(of(LINE.above), of(LINE.below), 0, Math.min(unit * WIDEST_EM, 0xffff)), ...zeros(22), ...u16(drawn.written.length)],
    hmtx: widths,
    loca: places,
    maxp: [...u32(0x00010000), ...all16(drawn.written.length, most('points'), most('contours'), most('points'), most('contours'), 1, 0, 0, 0, 0, 0, 0, most('parts'), most('deep'))],
    name: nameTable(name, bold),
    post: [...u32(0x00030000), ...zeros(4), ...all16(of(LINE.under), of(LINE.thick)), ...zeros(20)],
  })
  return file.length > FONT_LIMITS.bytes ? { refusal: TOO_LARGE } : file
}
