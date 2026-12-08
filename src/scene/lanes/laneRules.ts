import type { Standing } from '../../lanes'
import { alsoHolds } from '../../lanes/words'
import type { Rect2 } from '../../model/geometry'
import type { Color, ID } from '../../model/types'
import type { StagePart } from '../stage/math'

/**
 * What the stage draws of the lanes, and how large: ONE title a lane and a hair line between two lanes. The
 * lines lie on the lowest sheet that is shown. A title stands on the sheet that holds most of its lane's
 * shapes (`sheetOfMost`), so that in 3D the eye joins it to them, at that sheet's left edge where the line
 * parts its lane from the one before (the first lane's as far above its strip): it never lies on a shape of
 * its lane. It
 * is of the drawing (it grows with the zoom) and never smaller on the screen than `titleFloor`.
 */

/** The height of a title's first line and of its second, smaller one, in the drawing's units. */
export const TITLE_UNITS = 44
export const SECOND_UNITS = 26
/** A title's first line is never lower than this on the screen, in pixels: its letters are then 19 px high. */
export const TITLE_FLOOR = 28
/** On a large stage the floor is this share of the stage's height: a room reads a wall, not a laptop. */
const TITLE_OF_STAGE = 0.044
/** How many times its own size a title may grow to stay at its floor. */
export const TITLE_GROWS = 80
/** The room between two titles that are drawn under each other, in pixels. */
const TITLES_APART = 4

export interface DrawnLane {
  key: string
  title: string
  color: Color
  /** The second line: the shapes of other teams in this lane's zones. Null with none. */
  also: string | null
  /** The layer on whose sheet the title stands. */
  sheet: ID
  /** Where the title's left middle stands on the sheet. */
  at: { x: number; z: number }
  /** How far the sheet runs along the flow from there: the hair line is as long. */
  width: number
  /** Where the hair line above the lane runs across the flow: null for the first lane. */
  line: number | null
}

/** The least height of a title's first line on a stage this high, in pixels. */
export function titleFloor(stageHeight: number): number {
  return Math.max(TITLE_FLOOR, Math.round(stageHeight * TITLE_OF_STAGE))
}

/**
 * The layer on whose sheet a lane's title stands: the one that holds most of the lane's shapes, and of two
 * that hold as many, the lower. `lowestFirst` is the sheets that are shown, from the lowest up.
 */
export function sheetOfMost(onLayer: Readonly<Record<ID, number>>, lowestFirst: readonly ID[]): ID {
  return lowestFirst.reduce((most, layer) => ((onLayer[layer] ?? 0) > (onLayer[most] ?? 0) ? layer : most))
}

/**
 * The lanes to draw: none unless the strips are apart, so the stage never claims lanes a drawing does not
 * have. `nameOf` says the name of another lane by its key, or null for one that is not said (no team).
 */
export function lanesToDraw(standing: Standing, sheet: Rect2, lowestFirst: readonly ID[], nameOf: (key: string) => string | null): DrawnLane[] {
  if (!standing.apart) return []
  const { lanes } = standing
  return lanes.map((lane, i) => {
    const line = i === 0 ? null : (lanes[i - 1].to + lane.from) / 2
    const others = lane.others.flatMap((other) => {
      const team = nameOf(other.key)
      return team === null ? [] : [{ shapes: other.shapes, team }]
    })
    return {
      key: lane.key,
      title: lane.title,
      color: lane.color,
      also: others.length === 0 ? null : alsoHolds(others),
      sheet: sheetOfMost(lane.onLayer, lowestFirst),
      at: { x: sheet.minX, z: line ?? lane.from - (lanes[1].from - lane.to) / 2 },
      width: sheet.maxX - sheet.minX,
      line,
    }
  })
}

/**
 * How far to the right of its place a title is drawn, in pixels, so that the legend does not cover it: the
 * legend stands in a corner of the stage, at the left where the titles are. `at` is the title's left middle
 * and `high` its height, in pixels of the stage. Nothing where no legend stands or the title is clear of it.
 */
export function clearOf(legend: StagePart | null, at: { x: number; y: number }, high: number): number {
  if (!legend) return 0
  const beside = at.y + high / 2 > legend.y && at.y - high / 2 < legend.y + legend.height
  return beside && at.x < legend.x + legend.width ? legend.x + legend.width - at.x : 0
}

/**
 * How far below its place a title is drawn, in pixels, so that it lies on no title drawn before it: in 3D
 * the titles of two lanes stand on two sheets and may meet on the screen. The lanes follow each other down
 * the page, so the later title gives way downwards. `box` is the title where it would stand.
 */
export function belowTitles(box: StagePart, drawn: readonly StagePart[]): number {
  let down = 0
  const lainOn = (): StagePart | undefined =>
    drawn.find((other) => box.x < other.x + other.width && box.x + box.width > other.x && box.y + down < other.y + other.height && box.y + down + box.height > other.y)
  for (let other = lainOn(); other; other = lainOn()) down = other.y + other.height + TITLES_APART - box.y
  return down
}
