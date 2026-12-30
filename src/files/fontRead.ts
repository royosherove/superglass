import { MEASURED, WIDEST } from './fontCut'
import type { FontCut, WidthRun } from './fontCut'
import { typeOfBytes } from './kinds'
import { sha256 } from './sha256'

/**
 * Reads the font file of a brand, and judges whether the app may use it. A font comes from a stranger, and a
 * browser, the text of the 3D view and a PDF will each read the whole of it: so it is read here first, by a reader
 * that is held to counts. One that breaks them is refused, and the refusal says what would pass.
 *
 * WHAT IS READ: where each table lies, whether the font may be put into a document (`OS/2`), its name, which letter
 * stands for which character (`cmap`), how wide each is (`hmtx`), and how every letter is drawn (`loca`, `glyf`), so
 * that no letter leads out of the file, round in a ring or to more points than are drawn in a moment. The programs
 * that a font holds for small screens are stepped over and never run, and the other tables are not looked into.
 *
 * WHAT IS ANSWERED: the name that the font gives itself, and what a drawing keeps of it (./fontCut.ts).
 */

export const FONT_LIMITS = {
  /** One file. */
  bytes: 512 * 1024,
  /** The tables of a .woff file, unpacked. */
  unpacked: 2 * 1024 * 1024,
  tables: 64,
  letters: 5_000,
  /** The groups in which a font lists its characters. */
  groups: 20_000,
  /** The points of one letter, with those of the letters that it is made of. */
  pointsOfLetter: 5_000,
  /** The points of all letters as the file holds them. */
  points: 500_000,
  /** The letters that one letter is made of, with those that these are made of in their turn, and how deep that goes: whoever draws it walks each of them. */
  parts: 64,
  deep: 5,
  /** The letters of a font's name that are kept. */
  name: 80,
} as const

export interface FontRead extends FontCut {
  type: 'font/ttf' | 'font/woff'
  /** The name of its family; absent where it says none that can be read. */
  name?: string
  /** True where the font may be put into a document to be seen and printed, and not to be edited. */
  viewOnly?: true
}

/** Unpacks one table of a .woff file: it answers `length` bytes, or throws. Handed in, as a browser and Node each have their own. */
export type Inflate = (packed: Uint8Array, length: number) => Uint8Array

class Refusal extends Error {}
const refuse = (why: string): never => {
  throw new Refusal(why)
}

const GIVE_TTF = 'Give the .ttf of this font.'
const EXPORT_ANEW = 'Export it anew as .ttf from a font editor.'
const damaged = (what: string): never => refuse(`The file is damaged: ${what}. Fetch it again from where it came, or export it anew as .ttf.`)
const kilobytes = (bytes: number): string => `${Math.ceil(bytes / 1024).toLocaleString('en-US')} KB`
const counted = (count: number): string => count.toLocaleString('en-US')

/** Bytes that are read by their place; what lies outside of them is a damaged file. */
export class Bytes {
  readonly length: number
  readonly #view: DataView
  readonly #bytes: Uint8Array
  readonly #what: string

  constructor(bytes: Uint8Array, what: string) {
    this.#bytes = bytes
    this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    this.length = bytes.length
    this.#what = what
  }

  #held(at: number, length: number): number {
    return at >= 0 && at + length <= this.length ? at : damaged(`${this.#what} ends too early`)
  }

  u8(at: number): number {
    return this.#view.getUint8(this.#held(at, 1))
  }

  u16(at: number): number {
    return this.#view.getUint16(this.#held(at, 2))
  }

  i16(at: number): number {
    return this.#view.getInt16(this.#held(at, 2))
  }

  u32(at: number): number {
    return this.#view.getUint32(this.#held(at, 4))
  }

  part(at: number, length: number, what = this.#what): Bytes {
    return new Bytes(this.raw(at, length), what)
  }

  raw(at: number, length: number): Uint8Array {
    const from = this.#held(at, length)
    return this.#bytes.subarray(from, from + length)
  }

  tag(at: number): string {
    return String.fromCharCode(...this.raw(at, 4))
  }
}

/* ------------------------------------------------------------ the file and its tables */

const TRUETYPE = 0x00010000

/** What a file that is no TrueType font is, by its first four letters. */
const OTHER_KINDS: Readonly<Record<string, string>> = {
  wOF2: `This is a .woff2 file, which the 3D view and a PDF cannot read. ${GIVE_TTF}`,
  OTTO: `This font draws its letters in the way of .otf files (CFF), which a PDF of the app cannot hold. ${GIVE_TTF}`,
  ttcf: 'This file is a collection of several fonts. Give the .ttf of one of them.',
}

/** One table as the head of the file names it. `length`: unpacked. */
interface Place {
  tag: string
  at: number
  stored: number
  length: number
}

/** The tables of a file by their names: each inside the file, behind its head, and none over another. */
function placesOf(file: Bytes, packed: boolean): Place[] {
  const count = file.u16(packed ? 12 : 4)
  if (count > FONT_LIMITS.tables) refuse(`The font has ${counted(count)} tables; ${FONT_LIMITS.tables} is the most. ${EXPORT_ANEW}`)
  const [head, step] = packed ? [44, 20] : [12, 16]
  const places = Array.from({ length: count }, (_, n): Place => {
    const entry = head + n * step
    const [at, stored, length] = packed ? [file.u32(entry + 4), file.u32(entry + 8), file.u32(entry + 12)] : [file.u32(entry + 8), file.u32(entry + 12), file.u32(entry + 12)]
    return { tag: file.tag(entry), at, stored, length }
  })
  let end = head + count * step
  for (const { at, stored, length } of [...places].sort((a, b) => a.at - b.at || a.stored - b.stored)) {
    if (stored > length) damaged('a table is longer packed than unpacked')
    if (at < end) damaged('its tables lie over one another')
    end = at + stored
    if (end > file.length) damaged('a table ends outside of the file')
  }
  if (new Set(places.map(({ tag }) => tag)).size < count) damaged('it has a table twice')
  const unpacked = places.reduce((sum, { length }) => sum + length, 0)
  if (unpacked > FONT_LIMITS.unpacked) refuse(`The font holds ${kilobytes(unpacked)} unpacked; ${kilobytes(FONT_LIMITS.unpacked)} is the most. Give one with fewer letters, such as its Latin part.`)
  return places
}

export type Tables = (tag: string) => Bytes

/** The tables of a font. Those of a .woff file are all unpacked, so that whoever reads the file later meets no table that is longer than it says. */
function tablesOf(file: Bytes, packed: boolean, inflate: Inflate): Tables {
  const tables = new Map<string, Bytes>()
  for (const { tag, at, stored, length } of placesOf(file, packed)) {
    const raw = file.raw(at, stored)
    tables.set(tag, new Bytes(stored === length ? raw : unpackedTo(raw, length, inflate), `its table "${tag.trim()}"`))
  }
  if (tables.has('CFF ') || tables.has('CFF2')) refuse(OTHER_KINDS.OTTO)
  return (tag) => tables.get(tag) ?? refuse(`The font has no table "${tag.trim()}", which every .ttf for documents has. ${EXPORT_ANEW}`)
}

function unpackedTo(raw: Uint8Array, length: number, inflate: Inflate): Uint8Array {
  let table: Uint8Array | undefined
  try {
    table = inflate(raw, length)
  } catch {
    // Said below: what cannot be unpacked is not of its length either.
  }
  return table?.length === length ? table : damaged('a table cannot be unpacked to the length that it says')
}

/* ------------------------------------------------------------ what the font allows, and its name */

const RESTRICTED = 0x2
const VIEW_AND_PRINT = 0x4
const EDITABLE = 0x8
const WHOLE_ALONE = 0x100
const BITMAPS_ALONE = 0x200

/** Whether the font may be put into a document to be seen alone; refused where it may not be put into one. An older font may set several marks: the widest of them holds. */
function seenAlone(os2: Bytes): boolean {
  const allows = os2.u16(8)
  if ((allows & (RESTRICTED | VIEW_AND_PRINT | EDITABLE)) === RESTRICTED) refuse(`This font says that it may not be put into files (fsType ${allows}). Use one that may, or ask its maker for such a licence.`)
  if (allows & WHOLE_ALONE) refuse(`This font says that it may be put into files only whole (fsType ${allows}), and the app puts in the letters that a drawing uses. Use one that may be cut down.`)
  if (allows & BITMAPS_ALONE) refuse(`This font says that only its bitmaps may be put into files (fsType ${allows}). Use one whose outlines may.`)
  return (allows & (VIEW_AND_PRINT | EDITABLE)) === VIEW_AND_PRINT
}

const MOST_NAMES = 2_000
/** The family with all its cuts, and the family as older programs know it. */
const FAMILY_NAMES = [16, 1]
/** Control characters, marks that turn or hide a line, and what stands for no character. */
const NOT_PLAIN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\u2028\u2029\ufffd]/u

/** The name of the font's family in English, where it is one line of plain text. */
function familyOf(name: Bytes): string | undefined {
  const count = Math.min(name.u16(2), MOST_NAMES)
  const texts = name.u16(4)
  const found = new Map<number, string>()
  for (let n = 0; n < count; n++) {
    const at = 6 + n * 12
    const [platform, language, id, length] = [name.u16(at), name.u16(at + 4), name.u16(at + 6), name.u16(at + 8)]
    if (platform !== 3 || language !== 0x409 || !FAMILY_NAMES.includes(id) || length > FONT_LIMITS.name * 2) continue
    const text = new TextDecoder('utf-16be').decode(name.raw(texts + name.u16(at + 10), length)).trim()
    if (text !== '' && !NOT_PLAIN.test(text)) found.set(id, text)
  }
  return FAMILY_NAMES.map((id) => found.get(id)).find((text) => text !== undefined)
}

/* ------------------------------------------------------------ which letter stands for a character */

export type LetterOf = (code: number) => number

/** The table of the font that says which letter stands for which character of Unicode: the wide one where there is one. */
function letterOf(cmap: Bytes): LetterOf {
  const count = cmap.u16(2)
  const places = new Map<string, number>()
  for (let n = 0; n < Math.min(count, FONT_LIMITS.tables); n++) places.set(`${cmap.u16(4 + n * 8)} ${cmap.u16(6 + n * 8)}`, cmap.u32(8 + n * 8))
  for (const kind of ['3 10', '0 4', '3 1', '0 3']) {
    const at = places.get(kind)
    if (at === undefined) continue
    const format = cmap.u16(at)
    if (format === 12) return byGroups(cmap.part(at, cmap.u32(at + 4)))
    if (format === 4) return bySegments(cmap.part(at, cmap.u16(at + 2)))
  }
  return refuse(`The font does not say which letter stands for which character of Unicode. ${EXPORT_ANEW}`)
}

/** Format 12: groups of characters that follow one another. */
function byGroups(table: Bytes): LetterOf {
  const count = table.u32(12)
  if (count > FONT_LIMITS.groups) refuse(`The font lists its characters in ${counted(count)} groups; ${counted(FONT_LIMITS.groups)} is the most. ${EXPORT_ANEW}`)
  if (16 + count * 12 > table.length) damaged('its list of characters says more than it holds')
  return (code) => {
    for (let at = 16; at < 16 + count * 12; at += 12) if (code >= table.u32(at) && code <= table.u32(at + 4)) return table.u32(at + 8) + code - table.u32(at)
    return 0
  }
}

/** Format 4: segments of the first 65,536 characters. */
function bySegments(table: Bytes): LetterOf {
  const wide = table.u16(6)
  const [ends, starts, deltas, offsets] = [14, 16 + wide, 16 + wide * 2, 16 + wide * 3]
  if (wide % 2 === 1 || offsets + wide > table.length) damaged('its list of characters says more than it holds')
  return (code) => {
    for (let at = 0; at < wide; at += 2) {
      if (code > table.u16(ends + at)) continue
      const start = table.u16(starts + at)
      if (code < start) return 0
      const offset = table.u16(offsets + at)
      if (offset === 0) return (code + table.u16(deltas + at)) & 0xffff
      const letter = table.u16(offsets + at + offset + (code - start) * 2)
      return letter === 0 ? 0 : (letter + table.u16(deltas + at)) & 0xffff
    }
    return 0
  }
}

/* ------------------------------------------------------------ how the letters are drawn */

export const POINT = { shortX: 0x02, shortY: 0x04, again: 0x08, sameX: 0x10, sameY: 0x20 } as const
export const PART = { wideArguments: 0x1, scale: 0x8, more: 0x20, twoScales: 0x40, matrix: 0x80 } as const

/** The bytes that one direction of a point takes, by its mark. */
export const stepBytes = (mark: number, short: number, same: number): number => (mark & short ? 1 : mark & same ? 0 : 2)

/** The points of a letter that is drawn by itself: its contours, its marks and its steps are walked, and must all lie in it. */
function pointsOf(letter: Bytes, contours: number, which: number): number {
  let points = 0
  for (let n = 0; n < contours; n++) {
    const next = letter.u16(10 + n * 2) + 1
    if (next <= points) damaged(`the contours of letter ${which} do not follow one another`)
    points = next
  }
  if (points > FONT_LIMITS.pointsOfLetter) tooManyPoints(which, points)
  let at = 10 + contours * 2
  at += 2 + letter.u16(at)
  let steps = 0
  for (let read = 0; read < points; ) {
    const mark = letter.u8(at++)
    const times = mark & POINT.again ? letter.u8(at++) + 1 : 1
    read += times
    if (read > points) damaged(`letter ${which} says more points than it has`)
    steps += times * (stepBytes(mark, POINT.shortX, POINT.sameX) + stepBytes(mark, POINT.shortY, POINT.sameY))
  }
  letter.raw(at, steps)
  return points
}

const tooManyPoints = (which: number, points: number): never =>
  refuse(`Letter ${which} of the font is drawn with ${counted(points)} points; ${counted(FONT_LIMITS.pointsOfLetter)} is the most. Give a plainer cut of the font.`)

const tooManyParts = (which: number): never => refuse(`Letter ${which} of the font is made of more than ${FONT_LIMITS.parts} others. Give a plainer cut of the font.`)

/** The letters that a letter is made of. */
function partsOf(letter: Bytes, which: number): number[] {
  const parts: number[] = []
  for (let at = 10, more = true; more; ) {
    const marks = letter.u16(at)
    if (parts.push(letter.u16(at + 2)) > FONT_LIMITS.parts) tooManyParts(which)
    at += 4 + (marks & PART.wideArguments ? 4 : 2) + (marks & PART.scale ? 2 : marks & PART.twoScales ? 4 : marks & PART.matrix ? 8 : 0)
    more = (marks & PART.more) !== 0
    letter.raw(at, 0)
  }
  return parts
}

/** Walks every letter of the font: each lies in its table, and none is drawn with more than the bounds. */
function walkLetters(tables: Tables, count: number, wideOffsets: boolean): void {
  const loca = tables('loca')
  const glyf = tables('glyf')
  const offset = (which: number): number => (wideOffsets ? loca.u32(which * 4) : loca.u16(which * 2) * 2)
  const own = new Uint32Array(count)
  const madeOf = new Map<number, number[]>()
  let all = 0
  for (let which = 0; which < count; which++) {
    const [from, to] = [offset(which), offset(which + 1)]
    if (to < from || to > glyf.length) damaged(`letter ${which} lies outside of its table`)
    if (to === from) continue
    const letter = glyf.part(from, to - from, `letter ${which}`)
    const contours = letter.i16(0)
    if (contours < 0) madeOf.set(which, partsOf(letter, which))
    else if (contours > 0) all += own[which] = pointsOf(letter, contours, which)
    if (all > FONT_LIMITS.points) refuse(`The letters of the font have more than ${counted(FONT_LIMITS.points)} points in all. Give one with fewer letters, such as its Latin part.`)
  }
  walkParts(own, madeOf)
}

/** Holds the letters that are made of letters: no ring, not too deep, and not too many parts or points once each part is drawn. */
function walkParts(own: Uint32Array, madeOf: ReadonlyMap<number, readonly number[]>): void {
  const known = new Map<number, { points: number; deep: number; parts: number }>()
  const walk = (which: number, above: number): { points: number; deep: number; parts: number } => {
    const parts = madeOf.get(which)
    if (!parts) return which < own.length ? { points: own[which], deep: 0, parts: 0 } : damaged(`a letter is made of letter ${which}, which it does not have`)
    const before = known.get(which)
    const deep = before ? before.deep : 1
    // A ring goes on for ever, so it ends here too.
    if (above + deep > FONT_LIMITS.deep) refuse(`Letter ${which} of the font is made of letters that are made of others, more than ${FONT_LIMITS.deep} deep or in a ring. ${EXPORT_ANEW}`)
    if (before) return before
    const walked = parts.map((part) => walk(part, above + 1))
    const found = { points: walked.reduce((sum, { points }) => sum + points, 0), deep: 1 + Math.max(...walked.map((part) => part.deep)), parts: walked.reduce((sum, part) => sum + 1 + part.parts, 0) }
    if (found.points > FONT_LIMITS.pointsOfLetter) tooManyPoints(which, found.points)
    if (found.parts > FONT_LIMITS.parts) tooManyParts(which)
    known.set(which, found)
    return found
  }
  for (const which of madeOf.keys()) walk(which, 0)
}

/* ------------------------------------------------------------ the widths */

/** How wide each measured character is, where the font has a letter for it. */
function widthsOf(tables: Tables, letter: LetterOf, letters: number, unit: number): WidthRun[] {
  const hmtx = tables('hmtx')
  const wide = tables('hhea').u16(34)
  if (wide === 0 || wide > letters || hmtx.length < wide * 4 + (letters - wide) * 2) damaged('its widths do not go with its letters')
  const runs: WidthRun[] = []
  for (const [first, last] of MEASURED) {
    let run: number[] | undefined
    for (let code = first; code <= last; code++) {
      const which = letter(code)
      if (which >= letters) damaged(`it has no letter ${which}, which stands for a character`)
      if (which === 0) {
        run = undefined
        continue
      }
      const width = Math.round((hmtx.u16(Math.min(which, wide - 1) * 4) * 1000) / unit)
      if (width > WIDEST) refuse(`Letter ${which} of the font is ${(width / 1000).toFixed(1)} times as wide as the text is high; ${WIDEST / 1000} is the most. ${EXPORT_ANEW}`)
      if (!run) runs.push([code, (run = [])])
      run.push(width)
    }
  }
  return runs
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

/** True where the widths say the character. */
const hasLetter = (widths: readonly WidthRun[], code: number): boolean => widths.some(([first, run]) => code >= first && code < first + run.length)

/** A font that was read and judged, for whoever writes one anew from it (./fontAnew.ts). */
export interface FontJudged {
  read: FontRead
  tables: Tables
  /** The letter of the font that stands for a character. */
  letter: LetterOf
  /** How many letters the font has, and how many of its units are the height of the text. */
  letters: number
  unit: number
  /** Whether the places of the letters are written in four bytes each. */
  wideOffsets: boolean
}

function judged(bytes: Uint8Array, inflate: Inflate, cutDown: boolean): FontJudged {
  if (bytes.length === 0) refuse('The file is empty.')
  if (bytes.length > FONT_LIMITS.bytes) refuse(`The file holds ${kilobytes(bytes.length)}; ${kilobytes(FONT_LIMITS.bytes)} is the most for one font. Give one with fewer letters, such as its Latin part.`)
  const file = new Bytes(bytes, 'it')
  const kind = bytes.length < 4 ? '' : file.tag(0)
  const type = typeOfBytes(bytes)
  if (Object.hasOwn(OTHER_KINDS, kind)) refuse(OTHER_KINDS[kind])
  if (type !== 'font/ttf' && type !== 'font/woff') return refuse('This is no .ttf or .woff font.')
  const packed = type === 'font/woff'
  if (packed && file.u32(4) !== TRUETYPE) refuse(OTHER_KINDS[file.tag(4)] ?? `This .woff file holds no TrueType font. ${GIVE_TTF}`)

  const tables = tablesOf(file, packed, inflate)
  const viewOnly = seenAlone(tables('OS/2'))
  const head = tables('head')
  const unit = head.u16(18)
  if (unit < 16 || unit > 16_384) damaged('it does not say how large its letters are drawn')
  const letters = tables('maxp').u16(4)
  if (letters > FONT_LIMITS.letters) refuse(`The font has ${counted(letters)} letters; ${counted(FONT_LIMITS.letters)} is the most. Give its Latin part.`)
  const wideOffsets = head.i16(50) !== 0
  walkLetters(tables, letters, wideOffsets)
  const letter = letterOf(tables('cmap'))
  const widths = widthsOf(tables, letter, letters, unit)
  const missing = [...ALPHABET].filter((one) => !hasLetter(widths, one.charCodeAt(0)))
  if (missing.length > 0 && !cutDown) refuse(`The font has no ${missing.length === ALPHABET.length ? 'Latin letters' : `"${missing.slice(0, 5).join('", "')}"`}. A brand's font has all from A to Z, large and small.`)
  const name = familyOf(tables('name'))
  return { read: { type, hash: sha256(bytes), widths, ...(name !== undefined && { name }), ...(viewOnly && { viewOnly }) }, tables, letter, letters, unit, wideOffsets }
}

/** A font file as it was judged, or why the app does not take it. `cutDown`: it may have a few letters alone, as the font of one drawing has. */
export function judgeFont(bytes: Uint8Array, inflate: Inflate, cutDown = false): FontJudged | { refusal: string } {
  try {
    return judged(bytes, inflate, cutDown)
  } catch (error) {
    if (error instanceof Refusal) return { refusal: error.message }
    throw error
  }
}

/** What a font file says, or why the app does not take it. */
export function readFont(bytes: Uint8Array, inflate: Inflate): FontRead | { refusal: string } {
  const font = judgeFont(bytes, inflate)
  return 'refusal' in font ? font : font.read
}
