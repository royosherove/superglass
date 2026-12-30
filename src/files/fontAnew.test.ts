import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { fontAnew } from './fontAnew'
import { judgeFont } from './fontRead'
import type { FontJudged, Inflate } from './fontRead'
import { FONT_LIMITS } from './fontRead'
import { BOX, madeOf, madeTtf, oneHeavyLetter, u16 } from './testing/fontMade'
import type { FontAsked } from './testing/fontMade'

const inflate: Inflate = (packed, length) => inflateSync(packed, { maxOutputLength: length })
const LATIN = Array.from({ length: 95 }, (_, n) => 0x20 + n)

function anew(file: Uint8Array, only?: ReadonlySet<number>): Uint8Array {
  const made = fontAnew(file, inflate, { name: 'brand-kettle', cut: 'regular', only })
  if ('refusal' in made) throw new Error(`The font of a row must be right: ${made.refusal}`)
  return made
}

function judgedOf(file: Uint8Array): FontJudged {
  const font = judgeFont(file, inflate)
  if ('refusal' in font) throw new Error(`The font that was written must be right: ${font.refusal}`)
  return font
}

/** The tables of a .ttf by their names: where each lies and how long it is. */
function tablesOf(file: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  return new Map(
    Array.from({ length: view.getUint16(4) }, (_, n) => {
      const entry = 12 + n * 16
      return [String.fromCharCode(...file.subarray(entry, entry + 4)), file.subarray(view.getUint32(entry + 8), view.getUint32(entry + 8) + view.getUint32(entry + 12))]
    }),
  )
}

/** The bytes of the letter of a character. */
function letterOf(file: Uint8Array, code: number): number[] {
  const { tables, letter } = judgedOf(file)
  const loca = tables('loca')
  const from = loca.u32(letter(code) * 4)
  return [...tables('glyf').raw(from, loca.u32(letter(code) * 4 + 4) - from)]
}

/** A box with a program of three steps, and the same without it. */
const WITH_PROGRAM = [...u16(1, 0, 0, 500, 700), ...u16(3), ...u16(3), 0x4f, 0x4f, 0x4f, 1, 1, 1, 1, ...u16(0, 500, 0, -500), ...u16(0, 0, 700, 0), 0]
const PLAIN = [...u16(1, 0, 0, 500, 700), ...u16(3), ...u16(0), 1, 1, 1, 1, ...u16(0, 500, 0, -500), ...u16(0, 0, 700, 0)]

/** The letters of a font of a row that are given as bytes. "A" and what stands behind are said by the row. */
function withLetters(letterA: readonly number[], ...more: number[][]): Uint8Array {
  const all = [BOX, ...LATIN.map((code) => (code === 0x41 ? letterA : BOX)), ...more]
  const offsets = all.reduce<number[]>((sums, one) => [...sums, (sums.at(-1) ?? 0) + one.length], [0])
  const asked: FontAsked = { more, tables: { glyf: all.flat(), loca: offsets.flatMap((at) => [...u16(at >>> 16), ...u16(at)]) } }
  return madeTtf(asked)
}

describe('the font of a brand written anew', () => {
  it('has the widths that the file has, and is a font that the reader takes', () => {
    const file = madeTtf({ width: (code) => 300 + (code % 97), characters: [...LATIN, 0xe9, 0x20ac] })
    expect(judgedOf(anew(file)).read.widths).toEqual(judgedOf(file).read.widths)
  })

  it('has the ten tables that it writes itself and none of the file', () => {
    const other = [1, 2, 3, 4]
    const file = madeTtf({ tables: { fpgm: other, prep: other, 'cvt ': other, GPOS: other, GSUB: other, kern: other, 'SVG ': other } })
    expect([...tablesOf(anew(file)).keys()]).toEqual(['OS/2', 'cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name', 'post'])
  })

  it('draws a letter as the file does, without its program', () => {
    expect(letterOf(anew(withLetters(WITH_PROGRAM)), 0x41).slice(0, PLAIN.length)).toEqual(PLAIN)
  })

  it('brings the letters that a letter is made of, and leaves out the program behind them', () => {
    const made = [...u16(-1, 0, 0, 0, 0), ...u16(0x102, 96), 5, 6, ...u16(2), 0x4f, 0x4f]
    const file = anew(withLetters(made, WITH_PROGRAM), new Set([0x41]))
    expect(tablesOf(file).get('maxp')?.slice(4, 6)).toEqual(Uint8Array.from(u16(3)))
    const glyf = tablesOf(file).get('glyf')!
    expect([...glyf.slice(0, 16)]).toEqual([...u16(-1, 0, 0, 0, 0), ...u16(0x2, 2), 5, 6])
    expect([...glyf.slice(16, 16 + PLAIN.length)]).toEqual(PLAIN)
  })

  it('lays a part that hangs at a point where it was drawn', () => {
    const file = withLetters([...madeOf(1)].map((byte, n) => (n === 11 ? 0 : n === 14 ? 9 : byte)))
    expect(letterOf(anew(file), 0x41).slice(10, 16)).toEqual([...u16(0x2), ...letterOf(anew(file), 0x41).slice(12, 14), 0, 0])
  })

  it('holds the letters that are asked for alone', () => {
    const { letter } = judgedOf(anew(madeTtf()))
    const some = tablesOf(anew(madeTtf(), new Set([0x41, 0x43])))
    expect(some.get('maxp')?.slice(4, 6)).toEqual(Uint8Array.from(u16(3)))
    expect(letter(0x42)).toBeGreaterThan(0)
  })

  it('says nothing of the names in the file, and keeps what the file allows', () => {
    const made = anew(madeTtf({ family: 'Kettle Sans', allows: 4 }))
    expect(judgedOf(made).read).toMatchObject({ name: 'brand-kettle', viewOnly: true })
  })

  it('stands on its line as every other font of a brand does, whatever the file says', () => {
    const tall = madeTtf({ tables: { hhea: [...u16(1, 0, 30_000, -30_000, 9_000, 1000), ...Array.from({ length: 22 }, () => 0), ...u16(96)] } })
    expect(tablesOf(anew(tall)).get('hhea')?.slice(4, 10)).toEqual(tablesOf(anew(madeTtf())).get('hhea')?.slice(4, 10))
  })

  it('has the sum that a font says of itself', () => {
    const file = anew(madeTtf())
    const view = new DataView(file.buffer)
    let sum = 0
    for (let at = 0; at < file.length; at += 4) sum = (sum + view.getUint32(at)) >>> 0
    expect(sum).toBe(0xb1b0afba)
  })

  it('is no larger than a font file may be, also where many characters share a letter in the file', () => {
    const file = oneHeavyLetter()
    expect(file.length).toBeLessThan(30_000)
    expect('refusal' in judgeFont(file, inflate)).toBe(false)
    const of = (only?: ReadonlySet<number>) => fontAnew(file, inflate, { name: 'brand-kettle', cut: 'regular', only })
    expect(of()).toEqual({ refusal: 'With a letter for each character the font is more than 512 KB. Export it with fewer letters, or with simpler ones.' })
    const few = of(new Set([0x41, 0x42]))
    expect((few as Uint8Array).length).toBeGreaterThan(50_000)
    expect((few as Uint8Array).length).toBeLessThan(FONT_LIMITS.bytes)
  })

  it('leaves the marks of a point out that do not say where it is', () => {
    const marked = [...PLAIN]
    for (let at = 14; at < 18; at++) marked[at] |= 0xc0
    expect(letterOf(anew(withLetters([...marked, 0])), 0x41).slice(0, PLAIN.length)).toEqual(PLAIN)
  })

  it('is not written of a file that the reader refuses', () => {
    expect(fontAnew(madeTtf({ allows: 2 }), inflate, { name: 'brand-kettle', cut: 'regular' })).toMatchObject({ refusal: expect.stringContaining('may not be put into files') })
  })
})
