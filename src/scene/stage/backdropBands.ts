import { Color as ThreeColor } from 'three'
import { middleOf, runInBox, sameColour } from '../../art/run'
import { runBands } from '../../geometry/runBands'
import { canvasRun } from '../../model/fillRun'
import type { CanvasSaid, RunInSeat } from '../../model/fillRun'
import type { Vec2 } from '../../model/types'

/**
 * A canvas that runs from one colour into another, as the stage draws it: one backdrop that fills the picture
 * behind everything (Backdrop.tsx). This file holds what needs no stage: the run that the backdrop draws, its
 * corners with the colour at each, and the one question of a frame.
 */

/** What the mesh of the backdrop is called on the stage. */
export const BACKDROP = 'canvas-backdrop'

/** The triangles of the backdrop: the two of its box, cut along the eleven lines between the twelve bands of a run. */
export const BACKDROP_TRIANGLES = 46

/**
 * Where the backdrop lies between the near and the far plane, in the units of the picture. It tests and writes
 * no depth, so the number only keeps it inside both planes.
 */
const DEPTH = 0.5

/** The box of the picture in shares: x from its left edge to its right, y from its upper edge to its lower. */
const PICTURE = { x: 0, y: 0, width: 1, height: 1 } as const

/** The four corners of that box, and its two triangles: upper left, lower left, lower right, upper right. */
const CORNERS: readonly Vec2[] = [
  { x: 0, z: 0 },
  { x: 0, z: 1 },
  { x: 1, z: 1 },
  { x: 1, z: 0 },
]
const HALVES: readonly (readonly number[])[] = [
  [0, 1, 2],
  [0, 2, 3],
]

/** The three numbers of a colour as a scene holds them. */
export interface Rgb {
  r: number
  g: number
  b: number
}

/** The backdrop as a painter of triangles takes it. */
export interface BackdropBands {
  /** Three numbers a corner, in the units of the picture: x from -1 at its left edge to 1 at its right, y from 1 at its upper edge to -1 at its lower. */
  positions: number[]
  /** Three numbers a corner: the colour of the run at its place, as a scene holds a colour. */
  colours: number[]
  /** Three corners a triangle. */
  faces: number[]
  /** The colour at the middle of the run: the one colour of the canvas. */
  middle: Rgb
}

/**
 * The run that the backdrop of these settings draws: the run of the canvas, or nothing where the canvas shows
 * one colour (see `canvasRun`) and where both ends are one colour.
 */
export function backdropRun(settings: CanvasSaid): RunInSeat | undefined {
  const run = canvasRun(settings)
  return run && !sameColour(run.stops[0].color, run.stops[1].color) ? run : undefined
}

/** Whether two runs make one backdrop: the same direction between the same two colours. */
export function sameBackdrop(a: RunInSeat, b: RunInSeat): boolean {
  return a.direction === b.direction && a.stops[0].color === b.stops[0].color && a.stops[1].color === b.stops[1].color
}

/**
 * The backdrop of a run: the box of the picture as two triangles, cut along the lines of one colour, each corner
 * bearing the colour of the run at its place. Null where the run cannot be laid into the box.
 */
export function backdropBands(run: RunInSeat): BackdropBands | null {
  const laid = runInBox(run, PICTURE)
  const cut = laid && runBands(CORNERS, HALVES, laid, BACKDROP_TRIANGLES)
  if (!laid || !cut) return null
  const colour = new ThreeColor()
  const { r, g, b } = colour.set(middleOf(laid))
  return {
    positions: cut.points.flatMap((corner) => [corner.x * 2 - 1, 1 - corner.z * 2, DEPTH]),
    colours: cut.colors.flatMap((said) => colour.set(said).toArray()),
    faces: cut.faces.flat(),
    middle: { r, g, b },
  }
}

/**
 * THE ONE QUESTION OF A FRAME: whether the backdrop is drawn over this background of a scene. Only while the
 * background is a colour and the very middle of the run: under a look, in a picture over another colour and in a
 * see-through picture the scene shows what was chosen there, in one colour or in none.
 */
export function backdropShows(behind: unknown, middle: Rgb): boolean {
  const colour = behind as (Partial<Rgb> & { isColor?: boolean }) | null | undefined
  return colour?.isColor === true && colour.r === middle.r && colour.g === middle.g && colour.b === middle.b
}
