import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { monoCovers } from './mono'

/*
 * The two files of the monospace font hold the characters that the app lets the font draw (the table COVERED of
 * mono.ts) and no other: a character that is never handed to the font would be weight in every page that loads
 * a file, and in the embedded viewer, which carries both. SUBSET.txt, beside the files, says the one command
 * that makes them from the font's release: a character added to the table needs the files made anew.
 */

const FOLDER = new URL('../assets/fonts/dejavu-sans-mono/', import.meta.url)
const CUTS = ['DejaVuSansMono.ttf', 'DejaVuSansMono-Bold.ttf']
const LAST_CODE_POINT = 0x10ffff
/** Every code point `monoCovers` passes, but for the line break, which no font draws. */
const COVERED = Array.from({ length: LAST_CODE_POINT + 1 }, (_, code) => code).filter((code) => code >= 0x20 && monoCovers(String.fromCodePoint(code)))
const hex = (code: number): string => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`
/** The first of a list of code points, and how many follow: a file of the whole font has thousands too many. */
const firstOf = (codes: number[]): string[] => [...codes.slice(0, 8).map(hex), ...(codes.length > 8 ? [`and ${codes.length - 8} more`] : [])]

/** The runs of a rising list of code points, as pyftsubset reads them: U+0020-007E,U+2026. */
function asRanges(codes: number[]): string {
  const runs: [number, number][] = []
  for (const code of codes) {
    const last = runs.at(-1)
    if (last && last[1] === code - 1) last[1] = code
    else runs.push([code, code])
  }
  return runs.map(([from, to]) => (from === to ? hex(from) : `${hex(from)}-${to.toString(16).toUpperCase().padStart(4, '0')}`)).join(',')
}

/**
 * The code points that a font file gives a sign, rising, read from its table of characters (`cmap`), and the
 * formats of that table's parts: the reader knows the segments of format 4 and the groups of format 12.
 */
function charactersOf(name: string): { drawn: number[]; formats: number[] } {
  const bytes = readFileSync(new URL(name, FOLDER))
  const file = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let cmap = 0
  for (let table = 0; table < file.getUint16(4); table++) if (bytes.toString('latin1', 12 + 16 * table, 16 + 16 * table) === 'cmap') cmap = file.getUint32(20 + 16 * table)
  const drawn = new Set<number>()
  const formats: number[] = []
  for (let part = 0; part < file.getUint16(cmap + 2); part++) {
    const at = cmap + file.getUint32(cmap + 8 + 8 * part)
    formats.push(file.getUint16(at))
    if (file.getUint16(at) === 4) {
      const count = file.getUint16(at + 6) / 2
      const [ends, starts, deltas, offsets] = [14, 16 + 2 * count, 16 + 4 * count, 16 + 6 * count].map((from) => at + from)
      for (let segment = 0; segment < count; segment++) {
        const start = file.getUint16(starts + 2 * segment)
        const delta = file.getUint16(deltas + 2 * segment)
        const offset = file.getUint16(offsets + 2 * segment)
        for (let code = start; code <= file.getUint16(ends + 2 * segment) && code < 0xffff; code++) {
          const listed = offset === 0 ? code : file.getUint16(offsets + 2 * segment + offset + 2 * (code - start))
          if ((offset === 0 || listed !== 0) && ((listed + delta) & 0xffff) !== 0) drawn.add(code)
        }
      }
    }
    if (file.getUint16(at) === 12) {
      for (let group = 0; group < file.getUint32(at + 12); group++) {
        const row = at + 16 + 12 * group
        const first = file.getUint32(row)
        for (let code = first; code <= file.getUint32(row + 4); code++) if (file.getUint32(row + 8) + code - first !== 0) drawn.add(code)
      }
    }
  }
  return { drawn: [...drawn].sort((a, b) => a - b), formats }
}

describe('the two files of the monospace font', () => {
  it.each(CUTS)('%s gives a sign to every character that the app lets the font draw, and to no other', (name) => {
    const { drawn, formats } = charactersOf(name)
    const covered = new Set(COVERED)
    const inTheFile = new Set(drawn)
    expect({
      lacking: firstOf(COVERED.filter((code) => !inTheFile.has(code))),
      tooMany: firstOf(drawn.filter((code) => !covered.has(code))),
      formatsNotRead: formats.filter((format) => format !== 4 && format !== 12),
    }).toEqual({ lacking: [], tooMany: [], formatsNotRead: [] })
  })

  it('are made by the command that SUBSET.txt says, which names both files and exactly those characters', () => {
    const said = readFileSync(new URL('SUBSET.txt', FOLDER), 'utf8')
    const commands = said.split('\n').filter((line) => line.includes('pyftsubset') && line.includes('--unicodes='))
    expect(commands).toHaveLength(1)
    expect(/--unicodes=(\S+)/.exec(commands[0])?.[1]).toBe(asRanges(COVERED))
    for (const name of CUTS) expect(commands[0].replaceAll('$cut', name.replace('.ttf', ''))).toContain(`/${name} `)
  })
})
