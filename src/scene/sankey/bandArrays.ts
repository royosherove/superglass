import { Color as Paint } from 'three'
import { bandBetween, bandOutline } from '../../geometry/sankeyBand'
import { sankeyLaid, type SankeyLaid } from '../../geometry/sankeyLaid'
import { nodeBaseY } from '../../model/geometry'
import { sankeyColours } from '../../model/sankeyColours'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import type { ArchDocument, Color, ID, Vec2, Vec3 } from '../../model/types'

/**
 * The bands of one Sankey as the numbers of one mesh: a point for each corner of each piece of each band, a
 * colour for each point, and the order in which the pieces are painted.
 *
 * EVERY BAND HAS THE SAME ROOM, in the order in which the bands were made: as many pieces as the longest band
 * may have. A band of fewer pieces fills its room from the start and ends it with its last two points, which
 * are pieces of no area. So a band that changes writes its own room and moves no other, and a band that is
 * not seen (a bar of it stands on a layer that is not shown) keeps its room empty. So does a band that is too
 * thin to be seen as a band: it is drawn as a line by ./thinBands.ts.
 *
 * THE BANDS ARE PAINTED WIDEST FIRST, two of one width in the order made: the order names the rooms, so a
 * band that grows wider than another changes the order and no point.
 *
 * A band lies where the layout of its Sankey puts its two slots (../../geometry/sankeyLaid.ts), each end as
 * far above the base of its bar as the picture says, at the height at which that bar stands now.
 */

/** The room of one band: its pieces, its points (two for each cut across it) and its corners (two triangles a piece). */
const PIECES = SANKEY_PICTURE.mesh.most
export const BAND_ROOM = { pieces: PIECES, points: (PIECES + 1) * 2, corners: PIECES * 6 } as const

/** How many numbers the points, and the colours, of one room are. */
const NUMBERS = BAND_ROOM.points * 3

/** A band as it is drawn. */
export interface BandDrawn {
  id: ID
  /** The middles of its two slots in the drawing, each above the base of its bar; none while it is not seen. */
  ends?: { from: Vec3; to: Vec3 }
  /** How wide the layout makes it. */
  width: number
  /** The colour of each of its ends, before the strength of its style thins it. */
  colour: { from: Color; to: Color }
}

/** The numbers of the mesh of one Sankey. */
export interface BandArrays {
  /** How many bands have a room. */
  bands: number
  points: Float32Array
  colours: Float32Array
  corners: Uint32Array
  /** What the room of each band was last written for, and the rooms in the order in which they are painted. */
  said: string[]
  order: number[]
}

/** What a writing of the bands did: the arrays (those handed in where they had the room), how many rooms were written, and which arrays hold something new. */
export interface BandsWritten {
  arrays: BandArrays
  rooms: number
  points: boolean
  colours: boolean
  corners: boolean
}

/** What was last answered for a laid Sankey, and what it was answered for beside the layout: the canvas and how high and whether each bar is seen. */
const answered = new WeakMap<SankeyLaid, { stands: string; bands: readonly BandDrawn[] }>()

/**
 * The bands of a Sankey of a drawing as they are drawn, in the order made; none where the drawing has no such
 * Sankey. Asked again while the Sankey lies as it did, on the same canvas and with every bar as high and as
 * seen as before, the very same bands come back.
 */
export function bandsDrawn(doc: ArchDocument, id: ID): readonly BandDrawn[] {
  const laid = sankeyLaid(doc, id)
  if (!laid) return []
  const canvas = doc.settings.background
  const shown = new Set(doc.layers.filter((layer) => layer.visible).map((layer) => layer.id))
  const bases = new Map(laid.bars.map((bar) => [bar.id, shown.has(bar.layerId) ? nodeBaseY(doc, bar) : null]))
  const stands = `${canvas} ${laid.bars.map((bar) => `${bases.get(bar.id)} ${bar.style.fill}`).join(' ')}`
  const before = answered.get(laid)
  if (before?.stands === stands) return before.bands

  const { sankey, layout } = laid
  /** The middle of a slot in the drawing, above the base of its bar. */
  const end = (slot: Vec2, base: number): Vec3 => ({ x: sankey.at.x + slot.x, y: base + SANKEY_PICTURE.bandAbove, z: sankey.at.z + slot.z })
  /** Until a band blends the colours of its two ends, both ends wear the colour of the bar it leaves. */
  const colours = new Map(laid.bars.map((bar) => [bar.id, sankeyColours({ theme: sankey.theme, style: sankey.style, fill: bar.style.fill, canvas }).band]))
  const bands = laid.bands.map((band): BandDrawn => {
    const colour = colours.get(band.source.nodeId) ?? canvas
    const place = layout.bands.get(band.id)
    const drawn: BandDrawn = { id: band.id, width: place?.width ?? 0, colour: { from: colour, to: colour } }
    const from = bases.get(band.source.nodeId)
    const to = bases.get(band.target.nodeId)
    if (place && typeof from === 'number' && typeof to === 'number') drawn.ends = { from: end(place.from, from), to: end(place.to, to) }
    return drawn
  })
  answered.set(laid, { stands, bands })
  return bands
}

/** Whether a band that is seen is too thin to be seen as a band: thinner than a line, or of nought. */
export const drawnThin = (band: BandDrawn): boolean => band.ends !== undefined && band.width < SANKEY_PICTURE.thinBand

/** The points of a band's room: at each cut the edge toward -z, then the edge toward +z. */
function pointsOf(band: BandDrawn): Float32Array {
  const points = new Float32Array(NUMBERS)
  if (!band.ends || drawnThin(band)) return points
  const { minus, plus } = bandOutline(bandBetween(band.ends.from, band.ends.to, band.width))
  for (let cut = 0; cut <= BAND_ROOM.pieces; cut++) {
    const at = Math.min(cut, minus.length - 1)
    points.set([minus[at].x, minus[at].y, minus[at].z, plus[at].x, plus[at].y, plus[at].z], cut * 6)
  }
  return points
}

const paint = new Paint()

/** The colours of a band's room, as the card counts them: from the colour of one end to that of the other, even along the room. */
function coloursOf(band: BandDrawn): Float32Array {
  const colours = new Float32Array(NUMBERS)
  const from = paint.set(band.colour.from).toArray()
  const to = paint.set(band.colour.to).toArray()
  for (let cut = 0; cut <= BAND_ROOM.pieces; cut++) {
    const share = cut / BAND_ROOM.pieces
    const here = from.map((value, at) => value + (to[at] - value) * share)
    colours.set([...here, ...here], cut * 6)
  }
  return colours
}

/** How wide a band is drawn: nought for one that is not seen. */
const widthOf = (band: BandDrawn): number => (band.ends ? band.width : 0)

/** The rooms in the order in which they are painted: the widest band first and two of one width in the order made. */
function widestFirst(bands: readonly BandDrawn[]): number[] {
  return bands.map((_, room) => room).sort((a, b) => widthOf(bands[b]) - widthOf(bands[a]) || a - b)
}

/** The corners of every piece of the rooms, in the order of the rooms. */
function cornersOf(rooms: readonly number[]): Uint32Array {
  const corners = new Uint32Array(rooms.length * BAND_ROOM.corners)
  rooms.forEach((room, nth) => {
    for (let piece = 0; piece < BAND_ROOM.pieces; piece++) {
      const cut = room * BAND_ROOM.points + piece * 2
      corners.set([cut, cut + 1, cut + 2, cut + 1, cut + 3, cut + 2], nth * BAND_ROOM.corners + piece * 6)
    }
  })
  return corners
}

/** The corners of every piece of every band, the widest band first and two of one width in the order made. */
export function paintOrder(bands: readonly BandDrawn[]): Uint32Array {
  return cornersOf(widestFirst(bands))
}

/** Lays `now` into `held` at `at` where the two differ, and says whether it did. */
function laidInto(held: Float32Array, now: Float32Array, at: number): boolean {
  if (now.every((value, nth) => held[at + nth] === value)) return false
  held.set(now, at)
  return true
}

/**
 * The bands written into the numbers of their mesh. Into the arrays handed in, where they have a room for
 * each band: then a band that is drawn as it was last written costs nothing, a room is written only where it
 * differs, and the order only where it changed. Else into new arrays.
 */
export function bandArrays(bands: readonly BandDrawn[], held?: BandArrays): BandsWritten {
  const kept = held?.bands === bands.length
  const arrays: BandArrays = kept
    ? held
    : { bands: bands.length, points: new Float32Array(bands.length * NUMBERS), colours: new Float32Array(bands.length * NUMBERS), corners: new Uint32Array(bands.length * BAND_ROOM.corners), said: [], order: [] }
  const written: BandsWritten = { arrays, rooms: kept ? 0 : bands.length, points: !kept, colours: !kept, corners: !kept }
  bands.forEach((band, room) => {
    const says = JSON.stringify([band.ends, band.width, band.colour])
    if (arrays.said[room] === says) return
    arrays.said[room] = says
    const points = laidInto(arrays.points, pointsOf(band), room * NUMBERS)
    const colours = laidInto(arrays.colours, coloursOf(band), room * NUMBERS)
    if (kept && (points || colours)) written.rooms++
    written.points ||= points
    written.colours ||= colours
  })
  const order = widestFirst(bands)
  if (order.some((room, nth) => arrays.order[nth] !== room)) {
    arrays.order = order
    arrays.corners.set(cornersOf(order))
    written.corners = true
  }
  return written
}
