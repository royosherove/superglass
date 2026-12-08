import type { Color } from '../model/types'
import { linkSpec } from '../samples/builder'
import type { ContentBuilder, LinkSpec, Point, ShapeSpec } from '../samples/builder'
import { columns, HALF, PITCH } from '../samples/factory/kit'

/**
 * Where everything a pattern draws stands and how its connectors run: THE ONE PLACE that writes a coordinate or
 * a bend. No part and no pattern does.
 *
 * A row is its stops, west to east in the order they are laid, each a shape on a band. Every stop takes a column
 * of its own (`columns` of the examples' kit, so the row is centred however many stops the answers leave: a part
 * that is left out takes no column and leaves no hole), and every band that holds a stop is a layer, the bands
 * a pitch apart and centred too. So no two shapes stand over each other when the 2D view lays the layers flat.
 * Where a way on with a word on it joins two neighbours of one band, the two stand half a pitch further apart:
 * in a shape theme of wide pictures a pitch leaves the word no room between them, and it would lie on a shape.
 *
 * A connector that goes ON runs straight along its band; to a band south of it, east and then down into the
 * west half of the north side; to a band north of it, up from the east half of the north side and then east
 * into the west side. Each turns one corner, which the router lays under the end (a corner written here would be
 * right in one shape theme only: `LinkSpec.fromOffset`). A connector that goes BACK leaves by the middle of the
 * north side, runs west along a lane of its own north of every band, comes down the street west of the stop it
 * returns to and enters by its west side, where work comes in. So a way back shares no line with a way on, two
 * ways back share none before the street, and nothing ever touches a south side, where a shape's name hangs.
 */

/** A band of the row, north to south in the order a pattern lists them: a layer once a stop stands on it. */
export interface Band {
  key: string
  name: string
  color: Color
}

/** A shape as a part lays it: everything but its place. */
type StopSpec = Omit<ShapeSpec, 'at'>

/** A connector as a part lays it: what it is and how it looks, never where it runs. */
export type Look = Omit<LinkSpec, 'from' | 'to' | 'fromOffset' | 'toOffset' | 'via'>

export interface Street {
  /** The next stop of the row: a shape on a band, by the key the connectors and the steps name it with. */
  stop: (band: string, key: string, shape: StopSpec) => void
  /** Work goes on from a stop to a later one. Its key is `<from>_to_<to>`. */
  join: (from: string, to: string, look: Look) => void
  /** Work goes back from a stop to an earlier one. Its key is `<from>_to_<to>`. */
  back: (from: string, to: string, look: Look) => void
  /** Lays the bands that hold a stop as layers, then every stop and every connector. Once. */
  draw: (d: ContentBuilder) => void
}

/** How far two lanes of ways back are apart. */
const LANE_GAP = 40
/** How far from the middle of a north side a way on leaves or arrives, of half the side: the middle is a way back's. */
const ASIDE = 0.5

interface Placed {
  column: number
  /** The band's place among the bands that hold a stop, 0 the northmost. */
  row: number
  at: Point
}

export function startStreet(bands: readonly Band[]): Street {
  const stops: Array<{ band: string; key: string; shape: StopSpec }> = []
  const lines: Array<{ from: string; to: string; look: Look; back: boolean }> = []

  const fail = (message: string): never => {
    throw new Error(`The street: ${message}`)
  }

  /** Whether a way on with a word on it runs straight from the stop before this one: the word needs room between the two. */
  const wordBefore = (column: number): boolean => {
    const [before, stop] = [stops[column - 1], stops[column]]
    return before !== undefined && before.band === stop.band && lines.some((line) => !line.back && line.from === before.key && line.to === stop.key && (line.look.label ?? '').trim() !== '')
  }

  /** Where each stop stands, by its key. */
  const places = (): Map<string, Placed> => {
    const used = bands.filter((band) => stops.some((stop) => stop.band === band.key))
    const xs = columns(stops.length)
    // How many half pitches of room for a word lie west of each stop; half of them all keeps the row centred.
    const room = stops.map((_, column) => stops.slice(0, column + 1).filter((_stop, index) => wordBefore(index)).length)
    const all = room.at(-1) ?? 0
    return new Map(
      stops.map((stop, column) => {
        const row = used.findIndex((band) => band.key === stop.band)
        return [stop.key, { column, row, at: [xs[column] + (room[column] - all / 2) * HALF, (row - (used.length - 1) / 2) * PITCH] }]
      }),
    )
  }

  /** The sides a way on leaves and arrives by. It turns one corner at the most, and passes no stop on its way. */
  const onward = (placed: Map<string, Placed>, from: string, to: string): LinkSpec => {
    const [a, b] = [placed.get(from) as Placed, placed.get(to) as Placed]
    if (b.column <= a.column) fail(`"${from}" to "${to}" does not go on: lay it as a way back`)
    // A way on runs along one band: its own, or the band of the stop it goes up to.
    const along = b.row < a.row ? b.row : a.row
    const passed = stops.find((stop) => {
      const at = placed.get(stop.key) as Placed
      return at.column > a.column && at.column < b.column && at.row === along
    })
    if (passed) fail(`"${from}" to "${to}" would run through "${passed.key}"`)
    if (b.row === a.row) return { from: 'e', to: 'w' }
    return b.row > a.row ? { from: 'e', to: 'n', toOffset: -ASIDE } : { from: 'n', fromOffset: ASIDE, to: 'w' }
  }

  return {
    stop(band, key, shape) {
      if (!bands.some((one) => one.key === band)) fail(`"${key}" is on the unknown band "${band}"`)
      stops.push({ band, key, shape })
    },

    join(from, to, look) {
      lines.push({ from, to, look, back: false })
    },

    back(from, to, look) {
      lines.push({ from, to, look, back: true })
    },

    draw(d) {
      // The first layer added is the bottom of the stack, and the southmost band is the bottom.
      for (const band of bands.filter((one) => stops.some((stop) => stop.band === one.key)).reverse()) d.layer(band.key, { name: band.name, color: band.color })
      const placed = places()
      for (const stop of stops) d.shape(stop.band, stop.key, { ...stop.shape, at: (placed.get(stop.key) as Placed).at })
      for (const line of lines) {
        for (const end of [line.from, line.to]) if (!placed.has(end)) fail(`a connector names the unknown stop "${end}"`)
      }
      // The lane nearest the row is the way back that starts furthest west: no way back crosses another.
      const column = (key: string): number => (placed.get(key) as Placed).column
      const backs = lines.filter((line) => line.back).sort((a, b) => column(a.from) - column(b.from))
      const north = Math.min(...[...placed.values()].map((one) => one.at[1])) - HALF
      for (const line of lines) {
        if (!line.back) {
          d.link(line.from, line.to, linkSpec(line.look, onward(placed, line.from, line.to)))
          continue
        }
        const [a, b] = [placed.get(line.from) as Placed, placed.get(line.to) as Placed]
        if (b.column >= a.column) fail(`"${line.from}" to "${line.to}" does not go back: lay it as a way on`)
        const lane = north - LANE_GAP * backs.indexOf(line)
        const street = b.at[0] - HALF
        d.link(line.from, line.to, linkSpec(line.look, { from: 'n', to: 'w', via: [[a.at[0], lane], [street, lane], [street, b.at[1]]] }))
      }
    },
  }
}
