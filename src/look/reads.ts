import { backgroundOf } from '../model/backgroundOf'
import { contrast, labelOnBackground, mix } from '../model/colors'
import { canvasRun, shapeFillRun } from '../model/fillRun'
import { drawnFill } from '../model/shapeColours'
import type { AutoColor, Color, DocSettings, NodeItem } from '../model/types'

/**
 * Whether a colour can be read where it stands: the one question of whoever lays a colour on a drawing that it
 * does not know (./brand.ts), or tells of one that cannot be read. What is asked of a line and of words, as a
 * contrast, is `READS` of ./palette.ts. A picture is no ground here: a canvas or a shape that wears one is asked
 * by the colour under it.
 *
 * Words that wear a colour already (src/api/namesRead.ts) are asked the other way about: they may lie on more than
 * one colour, a fill that runs from one into another or the floor of a zone and the canvas beside it, and are taken
 * as unread only where they read on none of them.
 */

/** True where the colour reads on every one of the grounds. The automatic ink, and no colour at all, always do. */
export function readsOn(colour: AutoColor | undefined, grounds: readonly Color[], least: number): boolean {
  return colour === undefined || colour === 'auto' || grounds.every((ground) => contrast(colour, ground) >= least)
}

/** What is read against the canvas is read against these: its colour, or both ends of its gradient. The settings are those that the diagram is drawn with (`canvasOf`, `settingsInside`). */
export function groundsOfCanvas(settings: DocSettings): Color[] {
  const run = canvasRun(settings)
  return run ? run.stops.map((stop) => stop.color) : [backgroundOf({ settings })]
}

/** What the name of a shape is read against: the canvas where it stands beside its shape, else the fill, or both ends of its gradient, as the canvas shows through it. */
export function groundsOfName(node: NodeItem, canvas: readonly Color[]): readonly Color[] {
  if (labelOnBackground(node)) return canvas
  const run = shapeFillRun(node)
  const fills = run ? run.stops.map((stop) => stop.color) : [drawnFill(node)]
  return node.style.opacity >= 1 ? fills : fills.flatMap((fill) => canvas.map((ground) => mix(ground, fill, node.style.opacity)))
}

/** The least contrast at which a name can be told from what it stands on. Under it the check says so (src/api/namesRead.ts). */
export const NAME_READS = 3

export interface Reading {
  /** The best contrast that the words have on any of the grounds. */
  contrast: number
  /** The ground on which they have it. */
  on: Color
}

/** How well `ink` reads on the best of `grounds`, of which there is one at the least. */
export function readingOf(ink: Color, grounds: readonly [Color, ...Color[]]): Reading {
  const [first, ...rest] = grounds.map((on) => ({ contrast: contrast(ink, on), on }))
  return rest.reduce((best, one) => (one.contrast > best.contrast ? one : best), first)
}

export interface Unread extends Reading {
  /** What the words would need: `NAME_READS`, or less where the ink that the app would choose does not reach it either. */
  least: number
}

/**
 * How words in `ink` fall short on `grounds`, or null where they can be read. `automatic` is the ink that the app
 * would choose there: on a middling colour neither black nor white reaches `NAME_READS`, and a colour that does as
 * well as the app's own is let stand.
 */
export function unreadOn(ink: Color, grounds: readonly [Color, ...Color[]], automatic: Color, wanted = NAME_READS): Unread | null {
  const reading = readingOf(ink, grounds)
  const least = Math.min(wanted, readingOf(automatic, grounds).contrast)
  return reading.contrast < least ? { ...reading, least } : null
}
