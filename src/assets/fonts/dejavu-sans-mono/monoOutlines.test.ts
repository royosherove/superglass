import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { flattenPath, toRegions } from '../../../art/flatten'
import { MONO_ADVANCE } from '../../../look/mono'
import { MONO_OUTLINES } from './monoOutlines'

const TABLE = fileURLToPath(new URL('./monoOutlines.ts', import.meta.url))
const SCRIPT = fileURLToPath(new URL('../../../../scripts/gen-mono-outlines.mjs', import.meta.url))
const CUTS = [
  ['regular', MONO_OUTLINES.regular],
  ['bold', MONO_OUTLINES.bold],
] as const
const SIGNS = Array.from({ length: 0x7e - 0x20 + 1 }, (_, index) => String.fromCharCode(0x20 + index))

/** The size of each cut: the characters of its path data, and the most bytes that they pack to. */
const SIZES = {
  regular: { characters: 20_162, packedAtMost: 8_400 },
  bold: { characters: 19_843, packedAtMost: 8_300 },
} as const

/** The path data of a cut, one sign after the other: what a reader of the table carries. */
const pathsOf = (cut: (typeof CUTS)[number][1]): string => Object.values(cut.signs).join('')

/** How many holes each filled area of a sign has, as the relief of a shape's artwork cuts them: by the direction of the rings. */
const holesOf = (data: string): number[] => toRegions(flattenPath(data), 'nonzero').map((region) => region.holes.length)

describe('the table of the outlines of the monospace font', () => {
  it('is what the script writes from the two font files, byte for byte', () => {
    const again = spawnSync(process.execPath, [SCRIPT, '--print'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
    expect(again.stderr).toBe('')
    expect(again.stdout === readFileSync(TABLE, 'utf8'), 'The table is not what the font files give: run node scripts/gen-mono-outlines.mjs').toBe(true)
  })

  it('is drawn in the units of the font files, 2048 to the size of the font', () => {
    expect(MONO_OUTLINES.unitsPerEm).toBe(2048)
  })

  describe.each(CUTS)('the %s cut', (name, cut) => {
    it('holds every sign from U+0020 to U+007E and no other', () => {
      expect(Object.keys(cut.signs).sort()).toEqual(SIGNS)
    })

    it('sets its signs as far apart as the app reckons a column of the font', () => {
      expect(cut.advance / MONO_OUTLINES.unitsPerEm).toBe(MONO_ADVANCE)
    })

    it('draws nothing for the space and something for every other sign', () => {
      expect(SIGNS.filter((sign) => cut.signs[sign] === '')).toEqual([' '])
    })

    it('writes closed rings of M, L, Q and Z, every number whole or a half', () => {
      const number = '-?\\d+(?:\\.5)?'
      const ring = new RegExp(`^(?:M${number} ${number}(?:L${number} ${number}|Q${number} ${number} ${number} ${number})+Z)*$`)
      expect(SIGNS.filter((sign) => !ring.test(cut.signs[sign]))).toEqual([])
    })

    it.each([
      ['O', [1]],
      ['A', [1]],
      ['P', [1]],
      ['8', [2]],
      ['i', [0, 0]],
      ['l', [0]],
    ])('keeps the direction of the rings of %s, so that the relief cuts its holes', (sign, holes) => {
      expect(holesOf(cut.signs[sign]).sort()).toEqual(holes)
    })

    it('stays within its size', () => {
      const paths = pathsOf(cut)
      expect({ characters: paths.length, packedWithin: gzipSync(paths, { level: 9 }).length <= SIZES[name].packedAtMost }).toEqual({ characters: SIZES[name].characters, packedWithin: true })
    })
  })
})
