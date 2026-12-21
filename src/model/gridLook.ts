import { GRID_STYLES } from './choices'
import { contrast, INK_DARK, INK_LIGHT, isHexColor, mix } from './colors'
import type { Color, GridStyle } from './types'

/** The style that a grid is drawn in: the word that the drawing says where it is one of the list, else lines. */
export function gridStyleOf(word: unknown): GridStyle {
  return GRID_STYLES.find((style) => style === word) ?? 'lines'
}

/**
 * The least contrast against the canvas at which a grid is drawn in the colour that its drawing says, and the
 * least at which the strong lines of the usual grid are drawn. Paper and White stand at 1.31 with the usual grid.
 */
export const GRID_CONTRAST_FLOOR = 1.3

/** True where the colour that a drawing says for its grid is a hex colour that reads on the canvas: the grid is drawn in it. */
export function gridColourReads(background: Color, own: unknown): own is Color {
  return isHexColor(own) && contrast(own, background) >= GRID_CONTRAST_FLOOR
}

/** How much of the ink of a grid shows: on every step and on every fifth, as lines (and as scanlines, which are lines) and as dots. */
export interface GridStrengths {
  minor: number
  major: number
  dotMinor: number
  dotMajor: number
}

/** What a grid is drawn with: one ink over what it lies on, at the strength of each of its marks. */
export interface GridColors extends GridStrengths {
  ink: Color
}

/**
 * The least contrast at which each mark of the usual grid is drawn against what it lies on: a hair under where
 * the marks stand on Paper and White, the stock canvases on which the usual grid is the quietest and still reads.
 */
export const GRID_FLOORS: GridStrengths = { minor: 1.11, major: GRID_CONTRAST_FLOOR, dotMinor: 1.65, dotMajor: 2.8 }

/** The two inks of the usual grid with the strengths that they have wherever those reach the floors. */
const LIGHT_GRID: GridColors = { ink: INK_LIGHT, minor: 0.055, major: 0.12, dotMinor: 0.22, dotMajor: 0.42 }
const DARK_GRID: GridColors = { ink: INK_DARK, minor: 0.06, major: 0.13, dotMinor: 0.24, dotMajor: 0.45 }
const MARKS = ['minor', 'major', 'dotMinor', 'dotMajor'] as const

/** A strength grows by this much at a time until its mark reads. */
const STRENGTH_STEP = 0.005

/** A mark of a grid as the stage draws it: the ink over what the grid lies on, at the strength of the mark. */
export function gridMark(liesOn: Color, ink: Color, strength: number): Color {
  return mix(liesOn, ink, strength)
}

/** The least strength from `usual` on at which the ink reads at `floor` on every colour that the grid lies on; the whole ink where none does. */
function strengthThatReads(liesOn: Color[], ink: Color, usual: number, floor: number): number {
  const steps = Math.ceil((1 - usual) / STRENGTH_STEP)
  for (let step = 0; step < steps; step++) {
    const strength = Math.round((usual + step * STRENGTH_STEP) * 1000) / 1000
    if (liesOn.every((under) => contrast(gridMark(under, ink, strength), under) >= floor)) return strength
  }
  return 1
}

/**
 * The usual grid on a canvas: lighter than a dark canvas and darker than a light one, and on a canvas between
 * them the ink that tells more from it. So the ink turns over at one lightness of the canvas, where both inks
 * tell alike, and every floor is within the reach of the ink. Each mark keeps its usual strength where that
 * reads, and is otherwise as strong as its floor asks: on the canvas and on every other colour that the grid
 * lies on (`also`: the sheet of a layer in the 3D view).
 */
export function usualGrid(canvas: Color, ...also: Color[]): GridColors {
  const grid = contrast(INK_DARK, canvas) > contrast(INK_LIGHT, canvas) ? DARK_GRID : LIGHT_GRID
  const [minor, major, dotMinor, dotMajor] = MARKS.map((mark) => strengthThatReads([canvas, ...also], grid.ink, grid[mark], GRID_FLOORS[mark]))
  return { ink: grid.ink, minor, major, dotMinor, dotMajor }
}

/** The strengths of a grid in a colour of its own: every fifth step in the colour as it is said, every step at a share of it. */
const OWN_STRENGTHS: GridStrengths = { minor: 0.5, major: 1, dotMinor: 0.6, dotMajor: 1 }

/**
 * What the grid is drawn in: the colour that the drawing says where it is a hex colour that reads on the canvas,
 * else the usual grid, which reads on the canvas and on every other colour that the grid lies on. Settings laid
 * by a step of the store pass no reader of a file, so what stands under the name is asked here.
 */
export function gridColors(canvas: Color, own?: Color, ...also: Color[]): GridColors {
  return gridColourReads(canvas, own) ? { ink: own.trim(), ...OWN_STRENGTHS } : usualGrid(canvas, ...also)
}
