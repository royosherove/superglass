import { describe, expect, it } from 'vitest'
import { contrast, mix, parseHex, toHex } from '../model/colors'
import type { Color } from '../model/types'
import { THEMES, colourOf } from './testing/themes'
import type { Theme } from './testing/themes'

/**
 * `--goto`, the ONE colour of what is on the drawing in the list of commands and in the dialog "Go to"
 * (src/ui/find/find.css). It is held to two measures in each theme. READABLE: 4.5 to 1 or more on the list and
 * on the highlighted row of the list. ITS OWN: 60 degrees of hue or more from each of the four other strong
 * colours a theme has, because a command's typed letters wear the accent in the same small bold, and a
 * blue-violet beside the light theme's blue reads as one colour from the back of a room.
 */

/** What small words must stand out by to be read. */
const READABLE = 4.5
/** How far apart two hues must be to be told at a glance, in degrees of the colour wheel. */
const ITS_OWN = 60

const THE_FOUR = ['--accent', '--flow', '--ok', '--danger']

/** Where a colour stands on the colour wheel, in degrees. */
function hue(colour: Color): number {
  const { r, g, b } = parseHex(colour)
  const most = Math.max(r, g, b)
  const spread = most - Math.min(r, g, b)
  if (spread === 0) return 0
  const sixth = most === r ? ((g - b) / spread) % 6 : most === g ? (b - r) / spread + 2 : (r - g) / spread + 4
  return (sixth * 60 + 360) % 360
}

/** How far apart two colours stand on the wheel, the short way round. */
function apart(a: Color, b: Color): number {
  const turn = Math.abs(hue(a) - hue(b))
  return Math.min(turn, 360 - turn)
}

/** The list's highlighted row: the soft accent, a see-through colour, as it lies over the list. */
function highlightedRow(theme: Theme): Color {
  const [, r, g, b, alpha] = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(THEMES[theme].get('--accent-soft') ?? '') ?? []
  if (alpha === undefined) throw new Error(`--accent-soft is no rgba() colour in the ${theme} theme`)
  return mix(colourOf(theme, 'var(--bg-panel)'), toHex({ r: Number(r), g: Number(g), b: Number(b) }), Number(alpha))
}

describe.each(['dark', 'light'] as const)('the colour of what is on the drawing, in the %s theme', (theme) => {
  const goto = colourOf(theme, 'var(--goto)')

  it('is read on the list', () => {
    expect(contrast(goto, colourOf(theme, 'var(--bg-panel)'))).toBeGreaterThanOrEqual(READABLE)
  })

  it('is read on the highlighted row of the list', () => {
    expect(contrast(goto, highlightedRow(theme))).toBeGreaterThanOrEqual(READABLE)
  })

  it.each(THE_FOUR)('is told from %s at a glance', (token) => {
    expect(apart(goto, colourOf(theme, `var(${token})`))).toBeGreaterThanOrEqual(ITS_OWN)
  })
})
