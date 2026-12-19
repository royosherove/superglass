import { THIN_ROOM, bandBetween, bandOutline } from '../../geometry/sankeyBand'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import type { Vec3 } from '../../model/types'
import type { BandEdges } from './bandAt'
import { thinLine, type ThinBand } from './thinBands'

/**
 * The dashed outline of a picked band as the numbers of one mesh: dashes along its two edges, as thick as the
 * picture says, lying in the face of the band, so on a staircase they run down its slide. A picked band is
 * told by the dashes and not by their colour alone: the colour of the selection does not show on every band.
 */

/** How thick the outline is. */
const THICK = SANKEY_PICTURE.pickedOutline

/** The dashes of the outline: how long one is and how far two are apart, before they are fitted to their edge. */
export const PICKED_DASHES = { long: 10, apart: 6 } as const

/** Under this a length is none. */
const TINY = 1e-9

/** The numbers of the mesh of an outline: four points for each piece of a dash, and the corners of its two triangles. */
export interface OutlineArrays {
  points: Float32Array
  corners: Uint32Array
}

/** The edges that the outline of a band drawn as a line runs along: beside the line as it is drawn, the thickness of the outline away from it. */
export function edgesBeside(line: ThinBand): BandEdges {
  return bandOutline(bandBetween(line.from, line.to, THIN_ROOM, thinLine(line).bow, line.course))
}

/** The dashes along one edge, laid into the numbers: a whole number of dashes and gaps, the first dash at the start of the edge. */
function dashesAlong(edge: readonly Vec3[], points: number[], corners: number[]): void {
  const whole = edge.slice(1).reduce((sum, point, at) => sum + apart(point, edge[at]), 0)
  if (whole < TINY) return
  const step = whole / Math.max(1, Math.round(whole / (PICKED_DASHES.long + PICKED_DASHES.apart)))
  const dash = (step * PICKED_DASHES.long) / (PICKED_DASHES.long + PICKED_DASHES.apart)
  let behind = 0
  for (let at = 0; at + 1 < edge.length; at++) {
    const [from, to] = [edge[at], edge[at + 1]]
    const length = apart(from, to)
    // Seen from above the piece runs this way: the dash is widened square to it, level.
    const flat = Math.hypot(to.x - from.x, to.z - from.z)
    if (flat > TINY) {
      const aside = { x: (-(to.z - from.z) / flat) * (THICK / 2), z: ((to.x - from.x) / flat) * (THICK / 2) }
      for (let nth = Math.floor(behind / step); nth * step < behind + length; nth++) {
        const start = Math.max(behind, nth * step)
        const end = Math.min(behind + length, nth * step + dash)
        if (end - start < TINY) continue
        const first = points.length / 3
        for (const share of [(start - behind) / length, (end - behind) / length]) {
          const on = { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share, z: from.z + (to.z - from.z) * share }
          points.push(on.x - aside.x, on.y, on.z - aside.z, on.x + aside.x, on.y, on.z + aside.z)
        }
        corners.push(first, first + 1, first + 2, first + 1, first + 3, first + 2)
      }
    }
    behind += length
  }
}

const apart = (one: Vec3, other: Vec3): number => Math.hypot(one.x - other.x, one.y - other.y, one.z - other.z)

/** The dashes along the two edges of a band as the numbers of one mesh. */
export function outlineArrays(edges: BandEdges): OutlineArrays {
  const points: number[] = []
  const corners: number[] = []
  dashesAlong(edges.minus, points, corners)
  dashesAlong(edges.plus, points, corners)
  return { points: new Float32Array(points), corners: new Uint32Array(corners) }
}

/**
 * Where the plate with the amount of a picked band lies: between its two edges a third of the way along them
 * (the middle of the way is where the handle of a selected connector stands), level, and as high as the
 * highest point of the band under a plate this long along the flow, so that on a slide no part of the band
 * stands in front of it: the caller says the length of the plate at its largest.
 */
export function platePlace({ minus, plus }: BandEdges, long: number): Vec3 {
  const third = Math.floor(minus.length / 3)
  const between = { x: (minus[third].x + plus[third].x) / 2, z: (minus[third].z + plus[third].z) / 2 }
  const under = [...minus, ...plus].filter((point) => Math.abs(point.x - between.x) <= long / 2)
  return { ...between, y: Math.max(minus[third].y, plus[third].y, ...under.map((point) => point.y)) }
}
