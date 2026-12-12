import type { ConnectOp } from '../api/ops'
import type { Vec2 } from '../model/types'
import { LAYERS } from './fields'
import type { LayerName } from './fields'

/**
 * Where the shapes of a factory folder's drawing stand and how its lines run, as one table of rules. It looks
 * at nothing but which shapes there are, in the order that they were made, and which shapes each line joins.
 *
 * The layers lie one under the other as bands, from the top. A band is a row from west to east in the order
 * that its shapes were made; a gate stands under its stage and a worker's skill under its worker. Every shape
 * stands on a column, so the room between two columns is free from the first band to the last.
 *
 * A line to the next shape in its row is straight. Every other line turns at right angles: it runs from west
 * to east on a lane of its own between two bands, and from north to south beside a column or over the middle of
 * a side. No line leaves or arrives by the side under a shape, where its name may stand.
 */

/** A shape to place: its layer and, for a gate or a worker's skill, the shape that it stands under. */
export interface Standing {
  id: string
  layer: LayerName
  under?: string
}

/** A line to lead, by the ids of the shapes at its ends. */
export interface Joining {
  id: string
  from: string
  to: string
}

/** How a line runs: the sides that it leaves and arrives by, where along them, and where it turns. */
export type Way = Pick<ConnectOp, 'fromSide' | 'toSide' | 'fromOffset' | 'toOffset' | 'waypoints'>

export interface Laid {
  /** The middle of each shape, by its id. */
  places: Map<string, Vec2>
  /** The way of each line, by its id. */
  ways: Map<string, Way>
}

/** From one column to the next and from one row to the next. Multiples of 40: the middle of the drawing then falls on the grid of 20. */
const STEP = { column: 320, row: 200 }

/** The lanes between two bands: how far the nearest is from the row under it, from one lane to the next, and how far the last is from the row over it. */
const LANE = { toRowUnder: 90, apart: 10, toRowOver: 120 }

/** The channels between two columns, where lines run from north to south: how far the first is from the column to its west, and from one to the next. */
const CHANNEL = { first: 120, apart: 10 }

/** How far under its middle a line leaves the east side of a shape whose middle may hold a straight line. */
const LOW_ON_SIDE = 0.6

/** How much of a north side the lines that leave it share, from its middle to either end. Its middle is kept for the lines that arrive. */
const NORTH_SIDE = 0.8

interface Cell {
  /** The place of its layer among `LAYERS`. */
  band: number
  column: number
  /** 0 in the row of its band; a shape under another counts from 1. */
  row: number
}

/** A lane of one line, among the lanes over a band. */
interface Lane {
  band: number
  /** How many columns the line passes on it, for a line over its own row. */
  span?: number
  /** Its place among the lanes over its band, counted from the row of the band. */
  place: number
}

/** Where a line turns: on a lane, or level with a row of a band. */
interface Turn {
  x: number
  on: Lane | { band: number; row: number }
}

/** A line that leaves by a north side: it stands further from the middle of the side the nearer it goes. */
interface Leaving {
  way: Way
  /** The x that it goes to on its lane. */
  toward: number
}

const columnX = (column: number): number => column * STEP.column
const channelX = (column: number, channel: number): number => columnX(column) + CHANNEL.first + CHANNEL.apart * channel
const upTo40 = (value: number): number => Math.ceil(value / 40) * 40
const hundredths = (value: number): number => Math.round(value * 100) / 100

/** The room between the last row of a band and the first row of the next, for so many lanes. */
const roomFor = (lanes: number): number => (lanes === 0 ? STEP.row : upTo40(LANE.toRowOver + LANE.apart * (lanes - 1) + LANE.toRowUnder))

function cellsOf(shapes: readonly Standing[]): Map<string, Cell> {
  const cells = new Map<string, Cell>()
  const inRow = LAYERS.map(() => 0)
  const underIt = new Map<string, number>()
  for (const { id, layer, under } of shapes) {
    const over = under === undefined ? undefined : cells.get(under)
    if (under === undefined || over === undefined) {
      const band = LAYERS.indexOf(layer)
      cells.set(id, { band, column: inRow[band]++, row: 0 })
    } else {
      const row = (underIt.get(under) ?? 0) + 1
      underIt.set(under, row)
      cells.set(id, { band: over.band, column: over.column, row })
    }
  }
  return cells
}

/**
 * The places of the shapes and the ways of the lines of one drawing. A line whose end is no shape of the drawing
 * gets no way. Every line arrives at the middle of a side, where the lines to one shape meet; a line that turns
 * leaves at a place of its own along its side.
 */
export function layOut(shapes: readonly Standing[], lines: readonly Joining[]): Laid {
  const cells = cellsOf(shapes)
  const ways = new Map<string, Way>()
  const lanes: Lane[][] = LAYERS.map(() => [])
  const turns = new Map<Way, Turn[]>()
  const leaving = new Map<string, Leaving[]>()
  const straight = new Set<string>()

  const laneOver = (band: number, span?: number): Lane => {
    const lane: Lane = { band, span, place: 0 }
    lanes[band].push(lane)
    return lane
  }
  const leavesNorth = (id: string, way: Way, toward: number): void => {
    const others = leaving.get(id)
    if (others === undefined) leaving.set(id, [{ way, toward }])
    else others.push({ way, toward })
  }

  for (const { id, from: fromId, to: toId } of lines) {
    const from = cells.get(fromId)
    const to = cells.get(toId)
    if (from === undefined || to === undefined) continue
    const inOneRow = from.band === to.band && from.row === 0 && to.row === 0
    const pair = `${fromId} ${toId}`
    if (inOneRow && to.column === from.column + 1 && !straight.has(pair)) {
      straight.add(pair)
      ways.set(id, { fromSide: 'e', toSide: 'w' })
      continue
    }
    const toX = columnX(to.column)
    let way: Way
    if (to.band === from.band && to.column === from.column && to.row > from.row) {
      // To the shape under it: down the first channel and in by the east side.
      way = { fromSide: 'e', fromOffset: LOW_ON_SIDE, toSide: 'e' }
      turns.set(way, [{ x: channelX(from.column, 0), on: to }])
    } else if (inOneRow) {
      // Over its own row: up from the north side, along a lane and down to the middle of the other north side.
      way = { fromSide: 'n', toSide: 'n' }
      leavesNorth(fromId, way, toX)
      turns.set(way, [{ x: toX, on: laneOver(from.band, Math.abs(to.column - from.column)) }])
    } else if (to.band > from.band) {
      // To a band below: out by the east side, down a channel beside its column, along a lane and in by the north side.
      // The top band has a channel for each band that it reaches; a channel nearer the shape is left lower on the side, so that no two cross.
      const fromTop = from.band === 0
      const x = channelX(from.column, fromTop ? 1 + to.band : 1)
      const lane = laneOver(to.band)
      way = { fromSide: 'e', fromOffset: fromTop ? hundredths(1 - 0.4 * to.band) : LOW_ON_SIDE / 2, toSide: 'n' }
      turns.set(way, [{ x, on: lane }, { x: toX, on: lane }])
    } else {
      // To a band above: up to a lane over its own band, up a channel west of the shape to a lane over that band, and in by the north side.
      const x = channelX(to.column - 1, 4 + to.band)
      const over = laneOver(to.band)
      way = { fromSide: 'n', toSide: 'n' }
      leavesNorth(fromId, way, x)
      turns.set(way, [{ x, on: laneOver(from.band) }, { x, on: over }, { x: toX, on: over }])
    }
    ways.set(id, way)
  }

  // The lines over a row lie nearest to it, the shortest first: a longer one passes over a shorter.
  for (const over of lanes) {
    const ordered = over.map((lane, made) => ({ lane, made })).sort((a, b) => (a.lane.span ?? Infinity) - (b.lane.span ?? Infinity) || a.made - b.made)
    ordered.forEach(({ lane }, place) => (lane.place = place))
  }

  // On a north side the lines that go west leave west of its middle and those that go east leave east of it, the furthest nearest to the middle.
  // A line to its own shape leaves at the east end of the side: its way up and its way down then stand too far apart to read as a line that doubles back.
  for (const [id, all] of leaving) {
    const x = columnX(cells.get(id)?.column ?? 0)
    for (const side of [-1, 0, 1]) {
      const going = all.filter(({ toward }) => Math.sign(toward - x) === side).sort((a, b) => Math.abs(b.toward - x) - Math.abs(a.toward - x))
      going.forEach(({ way }, place) => (way.fromOffset = side === 0 ? NORTH_SIDE : hundredths((side * NORTH_SIDE * (place + 1)) / (going.length + 1))))
    }
  }

  // The bands from the top, each as far under the last as its lanes need.
  const rows = LAYERS.map(() => 0)
  for (const { band, row } of cells.values()) rows[band] = Math.max(rows[band], row + 1)
  const bandZ: number[] = []
  let z = 0
  let first = true
  LAYERS.forEach((_, band) => {
    if (rows[band] === 0) return
    if (!first) z += roomFor(lanes[band].length)
    first = false
    bandZ[band] = z
    z += (rows[band] - 1) * STEP.row
  })

  // The middle of the whole drawing stands on the origin.
  let columns = 0
  for (const { column } of cells.values()) columns = Math.max(columns, column + 1)
  const middle = { x: columnX(columns - 1) / 2, z: z / 2 }
  const rowZ = (band: number, row: number): number => bandZ[band] + row * STEP.row - middle.z
  const turnZ = ({ on }: Turn): number => ('row' in on ? rowZ(on.band, on.row) : rowZ(on.band, 0) - LANE.toRowUnder - LANE.apart * on.place)

  for (const [way, at] of turns) way.waypoints = at.map((turn) => ({ x: turn.x - middle.x, z: turnZ(turn) }))
  const places = new Map<string, Vec2>()
  for (const [id, { band, column, row }] of cells) places.set(id, { x: columnX(column) - middle.x, z: rowZ(band, row) })
  return { places, ways }
}
