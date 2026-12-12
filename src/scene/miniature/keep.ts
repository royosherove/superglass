import { GONE_MS, KEPT_GROW } from './measures'
import type { ScreenBox } from './place'

/** A place on the canvas, in pixels. */
export interface Point {
  x: number
  y: number
}

const cornersOf = (box: ScreenBox): Point[] => [box.x, box.x + box.width].flatMap((x) => [box.y, box.y + box.height].map((y) => ({ x, y })))

/** Twice the area of the triangle a, b, c: over zero where c lies on the one side of the way from a to b, under zero on the other. */
const turn = (a: Point, b: Point, c: Point): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)

/** The smallest convex outline round the points, each corner once, every turn the same way. */
function outlineRound(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const half = (row: readonly Point[]): Point[] => {
    const chain: Point[] = []
    for (const point of row) {
      while (chain.length >= 2 && turn(chain[chain.length - 2], chain[chain.length - 1], point) <= 0) chain.pop()
      chain.push(point)
    }
    return chain.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

/**
 * The area a small model is kept in while the pointer is in it: the smallest convex outline round the shape's
 * box and the model's box on the screen. A hand that goes from the shape to its model, straight or aslant, stays inside.
 */
export function keptArea(shape: ScreenBox, model: ScreenBox): Point[] {
  return outlineRound([...cornersOf(shape), ...cornersOf(model)])
}

/** Whether a place lies in the area with every side moved `KEPT_GROW` pixels out. */
export function inKept(area: readonly Point[], at: Point): boolean {
  return area.every((from, i) => {
    const to = area[(i + 1) % area.length]
    return -turn(from, to, at) <= KEPT_GROW * Math.hypot(to.x - from.x, to.y - from.y)
  })
}

/** The clock of a standing model. Times are milliseconds of one clock. */
export interface Keep {
  /** The hand moved the pointer: it is in the kept area, or not. */
  points: (inside: boolean, now: number) => void
  /** A press that began on the model went down, or was let go. */
  holds: (down: boolean, now: number) => void
  /** When the model goes if nothing more happens; null while something keeps it. */
  due: () => number | null
  /** Whether the model has gone at `now`. */
  gone: (now: number) => boolean
}

/**
 * A model stays while the pointer is in its kept area or a press that began on it is down, and goes `GONE_MS`
 * after neither holds: a hand that slips over the edge and comes back keeps it. It comes with the pointer on its shape.
 */
export function createKeep(): Keep {
  let inside = true
  let held = false
  let since: number | null = null
  const settle = (now: number) => {
    since = inside || held ? null : (since ?? now)
  }
  const due = (): number | null => (since === null ? null : since + GONE_MS)
  return {
    points(isInside, now) {
      inside = isInside
      settle(now)
    },
    holds(down, now) {
      held = down
      settle(now)
    },
    due,
    gone: (now) => since !== null && now >= since + GONE_MS,
  }
}
