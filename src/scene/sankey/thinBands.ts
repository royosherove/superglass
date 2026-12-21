import { bandBetween, bandCuts, bandPoint, thinBandBow, type Band, type BandCourse } from '../../geometry/sankeyBand'
import { sankeyLaid, type SankeyLaid } from '../../geometry/sankeyLaid'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import type { ArchDocument, ID, Vec2, Vec3 } from '../../model/types'
import { bandsDrawn, drawnThin, type BandDrawn } from './bandArrays'

/**
 * The bands of a Sankey that are too thin to be seen as a band, as the numbers of a second mesh.
 *
 * A band above nought that the layout makes thinner than a line is A HAIRLINE: one strip as thick as a line
 * along the middle of its slot. A band of NOUGHT is a row of dots of the same thickness. Both are drawn in the
 * ink of the canvas, so they read in every style, and the mesh of the wide bands leaves their rooms empty.
 *
 * THE LAYOUT IS NOT ASKED FOR ROOM: the slot of a thin band keeps its width and its bars keep their lengths.
 * The line is only moved across its bar until its whole thickness lies on what the bands of that side of the
 * bar fill, so nothing is drawn on the bare part of a bar or past its end. Where the bands of a side are
 * together thinner than a line, the line lies at that place within the bar.
 *
 * A THIN BAND WHOSE CONNECTOR SAYS A BEND is a bent line where a band as wide as the line with the outline of a
 * picked band beside it keeps its width with that bend, else a straight one (`thinLine`).
 */

/** How thick a thin line is drawn. */
const THICK = SANKEY_PICTURE.thinBand

/** The dots of a band of nought: how long one is, how far two are apart, and how many one band has at the most (a longer band spaces them wider). */
export const THIN_DOTS = { long: 2, apart: 3, most: 128 } as const

/** A thin band as it is drawn: the middle of its line at both bars. */
export interface ThinBand {
  id: ID
  kind: 'hairline' | 'nought'
  from: Vec3
  to: Vec3
  /** The bend that its connector says, across the flow; none where it says none. */
  bow?: number
  /** The course it runs where that is not one S. */
  course?: BandCourse
}

/** The numbers of the mesh of the thin bands of one Sankey. */
export interface ThinArrays {
  points: Float32Array
  corners: Uint32Array
}

/** A stretch across the flow: of a bar, or of what the bands of one side of a bar fill. */
interface Stretch {
  top: number
  end: number
}

const NONE: readonly ThinBand[] = []

/** What was last answered for the bands of a Sankey as they are drawn. */
const answered = new WeakMap<readonly BandDrawn[], readonly ThinBand[]>()

/** What the bands of each side of each bar fill across the flow, by the bar and the edge on which the slots lie. */
function filledSides(laid: SankeyLaid): (bar: ID, slot: Vec2) => Stretch | undefined {
  const sides = new Map<string, Stretch>()
  const sideOf = (bar: ID, slot: Vec2): string => `${slot.x} ${bar}`
  for (const band of laid.bands) {
    const place = laid.layout.bands.get(band.id)
    if (!place) continue
    for (const [bar, slot] of [[band.source.nodeId, place.from], [band.target.nodeId, place.to]] as const) {
      const side = sides.get(sideOf(bar, slot))
      const top = slot.z - place.width / 2
      const end = slot.z + place.width / 2
      sides.set(sideOf(bar, slot), side ? { top: Math.min(side.top, top), end: Math.max(side.end, end) } : { top, end })
    }
  }
  return (bar, slot) => sides.get(sideOf(bar, slot))
}

/** How far the middle of a line at a slot is moved across so that its whole thickness lies on the filled side of its bar; within the bar where that side is thinner than the line. */
function moved(slot: Vec2, filled: Stretch | undefined, bar: Stretch | undefined): number {
  const room = filled && filled.end - filled.top >= THICK ? filled : bar
  if (!room) return 0
  const first = room.top + THICK / 2
  return Math.min(Math.max(slot.z, first), Math.max(first, room.end - THICK / 2)) - slot.z
}

/**
 * The thin bands of a Sankey of a drawing as they are drawn, in the order made: none where it has none, where
 * the drawing has no such Sankey, and for a band that is not seen. Asked again while the bands are drawn as
 * they were, the very same lines come back. `off` is what `bandsDrawn` takes: the bands that a view says are
 * not on the stage.
 */
export function thinBands(doc: ArchDocument, id: ID, off?: ReadonlySet<ID>): readonly ThinBand[] {
  const bands = bandsDrawn(doc, id, off)
  const before = answered.get(bands)
  if (before) return before
  const laid = sankeyLaid(doc, id)
  const thin = bands.filter(drawnThin)
  const lines = laid && thin.length > 0 ? linesOf(laid, thin) : NONE
  answered.set(bands, lines)
  return lines
}

/** The thin bands of a laid Sankey, each as the line that is drawn for it. */
function linesOf(laid: SankeyLaid, thin: readonly BandDrawn[]): readonly ThinBand[] {
  const filled = filledSides(laid)
  const barAcross = (bar: ID): Stretch | undefined => {
    const place = laid.layout.bars.get(bar)
    return place && { top: place.z - place.length / 2, end: place.z + place.length / 2 }
  }
  const ends = new Map(laid.bands.map((band) => [band.id, { from: band.source.nodeId, to: band.target.nodeId, bow: band.bow }]))
  return thin.flatMap((band): ThinBand[] => {
    const place = laid.layout.bands.get(band.id)
    const bars = ends.get(band.id)
    if (!band.ends || !place || !bars) return []
    const at = (end: Vec3, slot: Vec2, bar: ID): Vec3 => ({ ...end, z: end.z + moved(slot, filled(bar, slot), barAcross(bar)) })
    const line: ThinBand = { id: band.id, kind: band.width > 0 ? 'hairline' : 'nought', from: at(band.ends.from, place.from, bars.from), to: at(band.ends.to, place.to, bars.to) }
    if (bars.bow !== undefined) line.bow = bars.bow
    if (band.course !== undefined) line.course = band.course
    return [line]
  })
}

/** The line of each thin band as it is drawn: a line is measured once, however many ask where it lies. */
const drawn = new WeakMap<ThinBand, Band>()

/** A thin band as the strip that is drawn for it: as thick as a line, with the bend that a band drawn as a line takes of the one its connector says. */
export function thinLine(line: ThinBand): Band {
  let band = drawn.get(line)
  if (!band) {
    band = bandBetween(line.from, line.to, THICK, thinBandBow(line.from, line.to, line.bow), line.course)
    drawn.set(line, band)
  }
  return band
}

/** The count for the status line: how many bands are drawn as a hairline and how many as dots. */
export function thinCount(lines: readonly ThinBand[]): { hairlines: number; noughts: number } {
  const noughts = lines.filter((line) => line.kind === 'nought').length
  return { hairlines: lines.length - noughts, noughts }
}

/** The strips of a thin line, each as the shares of the way at which it is cut: one strip from end to end for a hairline, one short strip for each dot of a band of nought. */
function stripsOf(kind: ThinBand['kind'], band: Band): number[][] {
  if (kind === 'hairline') return [bandCuts(band)]
  const { length } = band.middle
  const dots = Math.max(1, Math.min(THIN_DOTS.most, Math.floor(length / (THIN_DOTS.long + THIN_DOTS.apart))))
  const between = length / dots
  return Array.from({ length: dots }, (_, dot) => {
    const middle = (dot + 0.5) * between
    return length > 0 ? [Math.max(0, (middle - THIN_DOTS.long / 2) / length), Math.min(1, (middle + THIN_DOTS.long / 2) / length)] : [0, 1]
  })
}

/** The thin lines as the points of their strips (at each cut the edge toward -z, then the edge toward +z) and the corners of their pieces. */
export function thinArrays(lines: readonly ThinBand[]): ThinArrays {
  const points: number[] = []
  const corners: number[] = []
  for (const line of lines) {
    const band = thinLine(line)
    for (const strip of stripsOf(line.kind, band)) {
      strip.forEach((share, cut) => {
        const first = points.length / 3
        for (const across of [-1, 1]) {
          const { x, y, z } = bandPoint(band, share, across)
          points.push(x, y, z)
        }
        if (cut > 0) corners.push(first - 2, first - 1, first, first - 1, first + 1, first)
      })
    }
  }
  return { points: new Float32Array(points), corners: new Uint32Array(corners) }
}
