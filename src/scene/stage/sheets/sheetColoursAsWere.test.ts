import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LAYER_COLORS } from '../../../model/defaults'
import type { Color } from '../../../model/types'
import { sheetColors } from './palette'
import type { SheetColors } from './palette'

/** One sheet as the palette is asked for it: the ground, the colour of the layer, in hand, out of focus, how solid, outline only. */
type Asked = readonly [background: Color, tint: Color, active: boolean, dimmed: boolean, solid: number, outlineOnly: boolean]

/** A dark ground and a light one. */
const GROUNDS: readonly Color[] = ['#0f2440', '#f3f5f9']

/** The glass sheet, a sheet that is partly solid, a floor, and a sheet that is outline only. */
const SURFACES: readonly (readonly [solid: number, outlineOnly: boolean])[] = [
  [0, false],
  [0.6, false],
  [1, false],
  [0, true],
]

/** Every sheet of the table: each ground, each colour of a layer, in hand or not, out of focus or not, each surface. */
const ASKED: readonly Asked[] = GROUNDS.flatMap((background) =>
  LAYER_COLORS.flatMap((tint) => [true, false].flatMap((active) => [true, false].flatMap((dimmed) => SURFACES.map(([solid, outlineOnly]): Asked => [background, tint, active, dimmed, solid, outlineOnly])))),
)

/** One sheet as a line: what was asked, then every colour and number of the answer under its name, the names in the order of the letters. */
function line(asked: Asked, sheet: SheetColors): string {
  const answer = Object.entries(sheet)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, value]) => `${name}=${JSON.stringify(value)}`)
  return `${asked.join(' ')} -> ${answer.join(' ')}`
}

/** The whole table as one text, a sheet a line. */
function said(sheetOf: (asked: Asked) => SheetColors): string {
  return ASKED.map((asked) => `${line(asked, sheetOf(asked))}\n`).join('')
}

/** The table as the palette answered it before a layer could say more of its sheet than these six: the text beside this file. */
const KEPT = readFileSync(new URL('./sheetColoursAsWere.kept.txt', import.meta.url), 'utf8')

describe('the colours of a sheet that is asked for as it always was', () => {
  it('are the kept ones to the letter: every ground, colour and surface, in hand or not, out of focus or not', () => {
    expect(ASKED).toHaveLength(GROUNDS.length * LAYER_COLORS.length * 2 * 2 * SURFACES.length)
    expect(said((asked) => sheetColors(...asked))).toBe(KEPT)
  })

  it('are the kept ones to the letter where the glowing edge of the sheet is said as none', () => {
    expect(said((asked) => sheetColors(...asked, 0))).toBe(KEPT)
  })

  it.each([0.25, 0.5, 1])('of a sheet with a surface that is in hand are the kept ones whatever its glowing edge says: %s', (glow) => {
    const kept = KEPT.split('\n')
    const inHand = ASKED.filter(([, , active, , , outlineOnly]) => active && !outlineOnly)
    expect(inHand).toHaveLength(ASKED.length * (3 / 8))
    for (const asked of inHand) expect(line(asked, sheetColors(...asked, glow))).toBe(kept[ASKED.indexOf(asked)])
  })
})
