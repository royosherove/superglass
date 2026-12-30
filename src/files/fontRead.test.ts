import { deflateSync, inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { MOST_MEASURED, readCut } from './fontCut'
import { FONT_LIMITS, readFont } from './fontRead'
import type { FontRead, Inflate } from './fontRead'
import { sha256 } from './sha256'
import { BOX, heap, listOf, madeOf, madeTtf, madeWoff, tablesMade, u16, u32 } from './testing/fontMade'
import type { FontAsked } from './testing/fontMade'

const inflate: Inflate = (packed, length) => inflateSync(packed, { maxOutputLength: length })
const LETTERS = 96

/** A font that must be taken. */
function read(file: Uint8Array): FontRead {
  const font = readFont(file, inflate)
  if ('refusal' in font) throw new Error(`The font of a row must be right: ${font.refusal}`)
  return font
}

/** Why a font is refused. */
function refusal(file: Uint8Array): string {
  const font = readFont(file, inflate)
  return 'refusal' in font ? font.refusal : 'it was taken'
}
const refused = (asked: FontAsked): string => refusal(madeTtf(asked))

/** The font of a row with some bytes of its file written over. */
function written(file: Uint8Array, at: number, bytes: readonly number[]): Uint8Array {
  const next = file.slice()
  next.set(bytes, at)
  return next
}

/** Where the head of a .ttf names a table: its entry. */
const entryOf = (key: string): number => 12 + [...tablesMade().keys()].indexOf(key) * 16

describe('a font file of a brand', () => {
  it('answers its name, its hash and the widths of its Latin letters in thousandths', () => {
    const file = madeTtf({ width: (code) => 2 * (code === 0x69 ? 220 : 550), unit: 2000, characters: [...Array.from({ length: 95 }, (_, n) => 0x20 + n), 0xe9, 0x20ac, 0x4e00] })
    const { widths, ...font } = read(file)
    expect(font).toEqual({ type: 'font/ttf', name: 'Kettle Sans', hash: sha256(file) })
    expect(widths.map(([first, run]) => [first, run.length])).toEqual([[0x20, 95], [0xe9, 1], [0x20ac, 1]])
    expect([widths[0][1][0x69 - 0x20], widths[0][1][0x6d - 0x20]]).toEqual([220, 550])
  })

  it('what it answers is what a drawing may keep of it', () => {
    const { hash, widths } = read(madeTtf())
    expect(readCut(JSON.parse(JSON.stringify({ hash, widths, more: 1 })))).toEqual({ hash, widths })
    const wrong = [null, 'x', { hash: 'x', widths }, { hash }, { hash, widths: [[0x20, []]] }, { hash, widths: [[0x20, [4_001]]] }, { hash, widths: [[0x20, [-1]]] }, { hash, widths: [[0x20, [1.5]]] }, { hash, widths: [[0x41, [500]], [0x41, [500]]] }, { hash, widths: [[0x4e00, [500]]] }, { hash, widths: [[0x7e, [500, 500]]] }, { hash, widths: Array.from({ length: MOST_MEASURED + 1 }, () => [0x20, [1]]) }]
    for (const cut of wrong) expect(readCut(cut)).toBeUndefined()
  })

  it('reads a .woff as the .ttf in it, and both lists of characters alike', () => {
    const { type, widths } = read(madeWoff(deflateSync))
    expect([type, widths]).toEqual(['font/woff', read(madeTtf()).widths])
    const characters = Array.from({ length: 95 }, (_, n) => 0x20 + n)
    expect(read(madeTtf({ tables: { cmap: listOf(characters) } })).widths).toEqual(widths)
  })

  it('a letter that is made of others is taken, with an empty one beside it', () => {
    expect(read(madeTtf({ more: [madeOf(1, 2), madeOf(LETTERS, 3), []] })).name).toBe('Kettle Sans')
  })

  it('goes without a name where the name is no line of plain text', () => {
    for (const family of [`Kettle${String.fromCodePoint(0x202e)}Sans`, `Kettle${String.fromCodePoint(0x1b)}[2J`, ' ', 'K'.repeat(FONT_LIMITS.name + 1)]) expect(read(madeTtf({ family })).name).toBeUndefined()
  })
})

describe('what a font says of its use in documents', () => {
  it.each([[0x100], [0x104], [0x108]])('fsType %i may be put into files only whole, and is refused: a file gets some letters', (allows) => {
    expect(refused({ allows })).toContain(`only whole (fsType ${allows})`)
  })

  it.each([[0x2], [0x102], [0x200], [0x208]])('fsType %i may not be put into files, and is refused', (allows) => {
    expect(refused({ allows })).toContain(`may be put into files (fsType ${allows})`.replace('may be', allows & 0x200 ? 'may be' : 'may not be'))
  })

  it('a font that may be seen and printed alone is taken and says so; of several marks the widest holds', () => {
    expect([0, 0x4, 0x8, 0xc, 0xa, 0x6].map((allows) => read(madeTtf({ allows })).viewOnly)).toEqual([undefined, true, undefined, undefined, undefined, true])
  })
})

describe('a file that is no font for a brand', () => {
  it.each([
    ['nothing', [], 'The file is empty.'],
    ['a picture', [0x89, 0x50, 0x4e, 0x47], 'This is no .ttf or .woff font.'],
    ['a .woff2', [0x77, 0x4f, 0x46, 0x32, 0, 1, 0, 0], 'Give the .ttf of this font.'],
    ['an .otf', [0x4f, 0x54, 0x54, 0x4f, 0, 12], 'Give the .ttf of this font.'],
    ['a collection', [0x74, 0x74, 0x63, 0x66, 0, 1, 0, 0], 'Give the .ttf of one of them.'],
  ])('%s: the refusal says what would pass', (_what, bytes, says) => {
    expect(refusal(Uint8Array.from(bytes))).toContain(says)
  })

  it('an .otf in a .woff, or under the mark of a .ttf, is an .otf', () => {
    expect(refusal(written(madeWoff(deflateSync), 4, [0x4f, 0x54, 0x54, 0x4f]))).toContain('(CFF)')
    expect(refused({ tables: { 'CFF ': [1, 0, 4, 1] } })).toContain('(CFF)')
  })

  it('a font without a table that is needed names the table', () => {
    for (const table of ['OS/2', 'cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name']) expect(refused({ tables: { [table]: null } })).toBe(`The font has no table "${table}", which every .ttf for documents has. Export it anew as .ttf from a font editor.`)
  })

  it('a font without the letters from A to Z names those that it lacks', () => {
    expect(refused({ characters: [0x20, 0x4e00] })).toContain('The font has no Latin letters.')
    expect(refused({ characters: Array.from({ length: 95 }, (_, n) => 0x20 + n).filter((code) => code !== 0x51) })).toContain('The font has no "Q".')
  })
})

/** Fonts that are wrong in one place, each with a word of its refusal. All of them are made here. */
const BROKEN: ReadonlyArray<readonly [what: string, make: () => Uint8Array, says: string]> = [
  ['cut off behind its mark', () => madeTtf().slice(0, 5), 'damaged'],
  ['cut off in its head', () => madeTtf().slice(0, 40), 'damaged'],
  ['cut off in a table', () => madeTtf().slice(0, 2_000), 'damaged'],
  ['cut off in a .woff', () => madeWoff(deflateSync).slice(0, 700), 'damaged'],
  ['more bytes than a font may hold', () => new Uint8Array(FONT_LIMITS.bytes + 1), 'is the most for one font'],
  ['255 tables', () => written(madeTtf(), 4, u16(255)), '255 tables'],
  ['65,535 tables in a .woff', () => written(madeWoff(deflateSync), 12, u16(65_535)), '65,535 tables'],
  ['no table', () => written(madeTtf(), 4, u16(0)), 'has no table'],
  ['a table over another', () => written(madeTtf(), entryOf('loca') + 8, u32(12 + 10 * 16)), 'lie over one another'],
  ['a table over the head', () => written(madeTtf(), entryOf('OS/2') + 8, u32(0)), 'lie over one another'],
  ['a table that starts outside', () => written(madeTtf(), entryOf('post') + 8, u32(0xffff_fff0)), 'outside of the file'],
  ['a table of 4 GB', () => written(madeTtf(), entryOf('post') + 12, u32(0xffff_ffff)), 'outside of the file'],
  ['a table twice', () => written(madeTtf(), entryOf('post'), [0x6e, 0x61, 0x6d, 0x65]), 'a table twice'],
  ['a .woff table that unpacks to more than it says', () => madeWoff(deflateSync, { tables: { glyf: Array.from({ length: 200_000 }, () => 0) } }, (key, length) => (key === 'glyf' ? 1_000 : length)), 'cannot be unpacked'],
  ['a .woff table that unpacks to less than it says', () => madeWoff(deflateSync, {}, (key, length) => (key === 'glyf' ? length + 1 : length)), 'cannot be unpacked'],
  ['a .woff of 100 MB', () => madeWoff(deflateSync, {}, (key, length) => (key === 'glyf' ? 100 * 1024 * 1024 : length)), 'unpacked'],
  ['a .woff table that is no packed bytes', () => madeWoff((table) => table.slice(0, -1)), 'cannot be unpacked'],
  ['letters of no size', () => madeTtf({ unit: 0 }), 'how large its letters are'],
  ['65,535 letters', () => madeTtf({ tables: { maxp: [...u32(0x00010000), ...u16(65_535)] } }), '65,535 letters'],
  ['more letters than are there', () => madeTtf({ tables: { maxp: [...u32(0x00010000), ...u16(4_000)] } }), 'ends too early'],
  ['fewer letters than its characters name', () => madeTtf({ tables: { maxp: [...u32(0x00010000), ...u16(20)], hhea: [...tablesMade().get('hhea')!.slice(0, 34), ...u16(20)] } }), 'which stands for a character'],
  ['no widths', () => madeTtf({ tables: { hhea: [...tablesMade().get('hhea')!.slice(0, 34), ...u16(0)] } }), 'widths do not go'],
  ['more widths than letters', () => madeTtf({ tables: { hhea: [...tablesMade().get('hhea')!.slice(0, 34), ...u16(60_000)] } }), 'widths do not go'],
  ['a letter of 60 times the size', () => madeTtf({ width: () => 60_000 }), '60.0 times as wide'],
  ['offsets that go backwards', () => madeTtf({ tables: { loca: u32(...Array.from({ length: LETTERS + 1 }, (_, n) => 10_000 - n)) } }), 'outside of its table'],
  ['a letter outside of the letters', () => madeTtf({ tables: { loca: u32(...Array.from({ length: LETTERS + 1 }, (_, n) => (n === LETTERS ? 0xffff_ffff : 0))) } }), 'outside of its table'],
  ['a letter of 65,536 points', () => madeTtf({ more: [heap(65_536)] }), '65,536 points'],
  ['a million points in small letters', () => madeTtf({ more: Array.from({ length: 220 }, () => heap(4_900)) }), '500,000 points in all'],
  ['contours that go backwards', () => madeTtf({ more: [[...u16(2, 0, 0, 0, 0), ...u16(9, 3), ...u16(0), 0x39, 9]] }), 'do not follow one another'],
  ['32,767 contours in 12 bytes', () => madeTtf({ more: [[...u16(32_767, 0, 0, 0, 0), ...u16(0)]] }), 'damaged'],
  ['a program longer than its letter', () => madeTtf({ more: [[...BOX.slice(0, 12), ...u16(65_535), ...BOX.slice(14)]] }), 'ends too early'],
  ['marks that say more points than there are', () => madeTtf({ more: [[...u16(1, 0, 0, 0, 0), ...u16(3), ...u16(0), 0x39, 200]] }), 'more points than it has'],
  ['steps that are not there', () => madeTtf({ more: [[...u16(1, 0, 0, 0, 0), ...u16(99), ...u16(0), 0x09, 99]] }), 'ends too early'],
  ['a letter that is made of itself', () => madeTtf({ more: [madeOf(LETTERS)] }), 'in a ring'],
  ['a ring of three letters', () => madeTtf({ more: [madeOf(LETTERS + 1), madeOf(LETTERS + 2), madeOf(LETTERS)] }), 'in a ring'],
  ['a chain of letters six deep', () => madeTtf({ more: [madeOf(1), ...Array.from({ length: 5 }, (_, n) => madeOf(LETTERS + n))] }), 'more than 5 deep'],
  ['letters that are 64 of the one before, five deep', () => madeTtf({ more: [madeOf(...Array.from({ length: 64 }, () => 1)), ...Array.from({ length: 4 }, (_, n) => madeOf(...Array.from({ length: 64 }, () => LETTERS + n)))] }), '16,384 points'],
  ['a letter of 65 others', () => madeTtf({ more: [madeOf(...Array.from({ length: 65 }, () => 1))] }), 'more than 64 others'],
  ['a letter of one that is not there', () => madeTtf({ more: [madeOf(60_000)] }), 'which it does not have'],
  ['letters that are 8 of the one before, two deep, and none that is drawn', () => madeTtf({ more: [[], madeOf(...Array.from({ length: 8 }, () => LETTERS)), madeOf(...Array.from({ length: 8 }, () => LETTERS + 1))] }), 'made of more than 64 others'],
  ['a letter whose parts never end', () => madeTtf({ more: [[...u16(-1, 0, 0, 0, 0), ...u16(0x22, 1), 0, 0]] }), 'ends too early'],
  ['a list of 4 thousand million characters', () => madeTtf({ tables: { cmap: [...u16(0, 1, 3, 10), ...u32(12), ...u16(12, 0), ...u32(16, 0, 0xffff_ffff)] } }), 'groups'],
  ['a list of characters that is not there', () => madeTtf({ tables: { cmap: [...u16(0, 1, 3, 10), ...u32(12), ...u16(12, 0), ...u32(16, 0, 9_000)] } }), 'says more than it holds'],
  ['a list of characters outside of its table', () => madeTtf({ tables: { cmap: [...u16(0, 1, 3, 1), ...u32(0xffff_fff0)] } }), 'ends too early'],
  ['segments that are not there', () => madeTtf({ tables: { cmap: [...u16(0, 1, 3, 1), ...u32(12), ...u16(4, 16, 0, 60_000, 0, 0, 0, 0)] } }), 'says more than it holds'],
  ['65,535 lists of characters', () => madeTtf({ tables: { cmap: u16(0, 65_535, 3, 10) } }), 'ends too early'],
  ['a list that no program of today reads', () => madeTtf({ tables: { cmap: [...u16(0, 1, 1, 0), ...u32(12), ...u16(0, 262, 0)] } }), 'which character of Unicode'],
  ['names that are not there', () => madeTtf({ tables: { name: [...u16(0, 65_535, 18), ...u16(3, 1, 0x409, 1, 40, 60_000)] } }), 'ends too early'],
]

describe('a font that breaks a bound', () => {
  it.each(BROKEN)('%s: refused, with a sentence', (_what, make, says) => {
    expect(refusal(make())).toContain(says)
  })

  it('no byte that is turned over makes the reader fail otherwise than by a refusal', () => {
    const file = madeTtf({ more: [madeOf(1, 2)] })
    let taken = 0
    for (let at = 0; at < file.length; at++) {
      const font = readFont(written(file, at, [file[at] ^ 0xff]), inflate)
      if (!('refusal' in font)) taken += font.widths.reduce((sum, [, run]) => sum + run.length, 0) <= MOST_MEASURED ? 1 : 0
    }
    expect(taken).toBeGreaterThan(0)
  })
})
