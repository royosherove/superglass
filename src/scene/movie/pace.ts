import { secondsThatDo } from '../../factory/movie/pace'
import type { Fastest } from '../../factory/movie/pace'
import { viewBasis, viewProjector } from '../stage/math'
import type { View, Viewport } from '../stage/math'

/**
 * How fast a film's picture moves, measured on the picture itself: the shapes that
 * are in the picture are followed from one moment to the next, and the line of sight with them. `tooFast` of
 * ./path.ts names a way in by this measure, so that what an agent is told is what an eye would meet.
 */

/** How often a second a way in is looked at. */
const LOOKS = 30

/** The room a way in whose length nobody set is given under the eye's pace: a curve through several camera marks bends a little off the way measured alone. */
const ROOM = 1.05

/** A point of a diagram, as the rig's maths takes it. */
type Point = View['target']

/** What a film is drawn on: its picture, and the tan of half its lens's angle (null for a flat picture). */
export interface Drawn {
  picture: Viewport
  tanHalf: number | null
}

/**
 * How far the picture moves between two views, in its own widths: the middle value over the points that were in
 * the picture; with none in it, how far the point that was looked at has moved from the picture's middle.
 */
function moved(points: readonly Point[], from: View, to: View, { picture, tanHalf }: Drawn): number {
  const { width, height } = picture
  const was = viewProjector(from, picture, tanHalf)
  const is = viewProjector(to, picture, tanHalf)
  const pixels = (point: Point, inPicture: boolean): number[] => {
    const [a, b] = [was(point), is(point)]
    return a && b && (!inPicture || (a.x >= 0 && a.x <= width && a.y >= 0 && a.y <= height)) ? [Math.hypot(b.x - a.x, b.y - a.y)] : []
  }
  const shapes = points.flatMap((point) => pixels(point, true)).sort((a, b) => a - b)
  return (shapes.length > 0 ? shapes[Math.floor(shapes.length / 2)] : (pixels(from.target, false)[0] ?? 0)) / width
}

/** How far the line of sight turns between two views, in degrees. */
function turned(from: View, to: View): number {
  return (viewBasis(from.azimuth, from.polar).forward.angleTo(viewBasis(to.azimuth, to.polar).forward) * 180) / Math.PI
}

/** The fastest the picture moves and the sight turns between two seconds of a path, looked at `LOOKS` times a second. */
export function fastestBetween(viewAt: (second: number) => View, begins: number, ends: number, points: readonly Point[], drawn: Drawn): Fastest {
  const looks = Math.max(1, Math.ceil((ends - begins) * LOOKS))
  const step = (ends - begins) / looks
  const fastest: Fastest = { widths: 0, degrees: 0 }
  if (step <= 0) return fastest
  let before = viewAt(begins)
  for (let look = 1; look <= looks; look++) {
    const view = viewAt(begins + step * look)
    fastest.widths = Math.max(fastest.widths, moved(points, before, view, drawn) / step)
    fastest.degrees = Math.max(fastest.degrees, turned(before, view) / step)
    before = view
  }
  return fastest
}

/**
 * How long a way in must take for the eye to follow it on the picture: `seconds` where the way, taken alone
 * (`viewAt` from 0 to `seconds`), stays under the eye's pace with `ROOM` to spare, and as much longer as that
 * asks for where it does not. The app gives a way in this length when nobody set one, so that it plans no way
 * it would then name too fast.
 */
export function secondsFollowed(seconds: number, viewAt: (second: number) => View, points: readonly Point[], drawn: Drawn): number {
  return Math.max(seconds, secondsThatDo(seconds, fastestBetween(viewAt, 0, seconds, points, drawn)) * ROOM)
}
