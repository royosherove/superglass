import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { importsOf } from '../../testing/imports'
import { SHARED_FONTS, sharedFont } from './sharedFonts.ts'
import { woffOfWoff2 } from './woffOfWoff2.ts'

const TOP = resolve(import.meta.dirname, '../../..')
const read = (file: string): Buffer => readFileSync(resolve(TOP, file))

/** The tables of a `.woff` file by their names, unpacked. */
function tablesIn(file: Buffer): Map<string, Buffer> {
  return new Map(
    Array.from({ length: file.readUInt16BE(12) }, (_, i) => {
      const row = file.subarray(44 + i * 20, 64 + i * 20)
      const [at, packed, whole] = [4, 8, 12].map((place) => row.readUInt32BE(place))
      const body = file.subarray(at, at + packed)
      return [row.toString('latin1', 0, 4), packed < whole ? inflateSync(body) : body]
    }),
  )
}

interface Letter {
  box: number[]
  /** The points of its outlines, or the bytes of the parts that it is made of. */
  drawn: unknown
}

/** What each letter of a font is drawn as, without its hints. */
function lettersOf(tables: ReadonlyMap<string, Buffer>): Letter[] {
  const [glyf, loca, head, maxp] = ['glyf', 'loca', 'head', 'maxp'].map((name) => tables.get(name)!)
  const long = head.readInt16BE(50) === 1
  const placeOf = (i: number): number => (long ? loca.readUInt32BE(i * 4) : loca.readUInt16BE(i * 2) * 2)
  return Array.from({ length: maxp.readUInt16BE(4) }, (_, i) => {
    const bytes = glyf.subarray(placeOf(i), placeOf(i + 1))
    if (bytes.length === 0) return { box: [], drawn: [] }
    const contours = bytes.readInt16BE(0)
    const box = [2, 4, 6, 8].map((at) => bytes.readInt16BE(at))
    return { box, drawn: contours < 0 ? partsOf(bytes) : pointsOf(bytes, contours) }
  })
}

/** The parts of a letter made of others: which letter, and the bytes that place it. */
function partsOf(bytes: Buffer): string[] {
  const parts: string[] = []
  for (let at = 10, more = true; more; ) {
    const flags = bytes.readUInt16BE(at)
    const length = 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0)
    // The bit of the hints says nothing of what is drawn.
    parts.push(`${flags & ~0x100} ${bytes.toString('hex', at + 2, at + length)}`)
    at += length
    more = (flags & 0x20) !== 0
  }
  return parts
}

/** The points of a letter: where each stands, whether it lies on the line, and where each outline ends. */
function pointsOf(bytes: Buffer, contours: number): unknown {
  const ends = Array.from({ length: contours }, (_, i) => bytes.readUInt16BE(10 + i * 2))
  let at = 10 + contours * 2
  at += 2 + bytes.readUInt16BE(at)
  const flags: number[] = []
  while (flags.length <= ends[contours - 1]) {
    const flag = bytes[at++]
    const times = flag & 8 ? bytes[at++] + 1 : 1
    for (let i = 0; i < times; i++) flags.push(flag)
  }
  const along = (short: number, same: number): number[] => {
    let place = 0
    return flags.map((flag) => {
      if (flag & short) place += flag & same ? bytes[at++] : -bytes[at++]
      else if (!(flag & same)) {
        place += bytes.readInt16BE(at)
        at += 2
      }
      return place
    })
  }
  const [x, y] = [along(2, 16), along(4, 32)]
  return { ends, points: flags.map((flag, i) => [x[i], y[i], flag & 1]) }
}

/** The tables that turn the outlines to the pixels of a screen: the package keeps them in its `.woff2` files alone. */
const HINTS = ['cvt ', 'fpgm', 'prep']

describe.each(SHARED_FONTS)('the one file of %s', (font) => {
  const made = tablesIn(woffOfWoff2(read(`${font}.woff2`)))
  const plain = tablesIn(read(`${font}.woff`))

  it('draws every letter with the points of the .woff file of the package', () => {
    const letters = lettersOf(made)
    expect(letters.length).toBeGreaterThan(200)
    expect(letters).toEqual(lettersOf(plain))
  })

  it('holds the hints beside the tables of that file, and the measures and the pairs of letters to the byte', () => {
    expect([...made.keys()].sort()).toEqual([...plain.keys(), ...HINTS].sort())
    for (const name of ['cmap', 'hhea', 'hmtx', 'GDEF', 'GPOS', 'GSUB', 'OS/2']) expect(made.get(name), name).toEqual(plain.get(name))
  })
})

describe('the shared fonts', () => {
  it('are the four that the words in 3D are drawn with, and the page asks for each of them', () => {
    const asked = importsOf('src/scene/fonts.ts').flatMap(({ from }) => (from.includes('barlow') ? [`node_modules/${from.replace('?url', '')}`] : []))
    expect(asked.map(sharedFont).sort()).toEqual([...SHARED_FONTS].sort())
    const sheets = ['500', '500-italic', '700', '700-italic'].map((cut) => read(`node_modules/@fontsource/barlow-semi-condensed/${cut}.css`).toString('utf8'))
    expect(SHARED_FONTS.filter((font) => !sheets.some((sheet) => sheet.includes(`${font.split('/').at(-1)}.woff2`)))).toEqual([])
  })

  it('are no file of another ending and no other cut', () => {
    expect(sharedFont(`${SHARED_FONTS[0]}.ttf`)).toBeUndefined()
    expect(sharedFont(SHARED_FONTS[0].replace('500', '600') + '.woff2')).toBeUndefined()
  })
})

describe('a file that is no .woff2 file', () => {
  it('stops the build with a sentence', () => {
    expect(() => woffOfWoff2(read(`${SHARED_FONTS[0]}.woff`))).toThrow('The font is no .woff2 file.')
    expect(() => woffOfWoff2(read(`${SHARED_FONTS[0]}.woff2`).subarray(0, 60))).toThrow('The font file ends too early.')
  })
})
