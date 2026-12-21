/**
 * Strokes as ONE flat ribbon that lies at a height and faces up: plain numbers in, plain numbers out. A stroke
 * is a line of points on the ground, x z x z ..., and the ribbon is as wide as asked everywhere as seen from
 * above. No colour, no material and no geometry of a renderer: who draws it makes those.
 */

/** The most pieces that one ribbon draws. The pieces beyond them are counted and not drawn. */
export const RIBBON_PIECES = 65_536

/**
 * How far the corner of a bend may lie from its point: two widths, as a mitre of an SVG stroke may by default.
 * Said as the most that (corner's distance / half the width) squared may be.
 */
const CORNER_MOST = 16

export interface StrokeRibbon {
  /** The corners, x y z each: four a piece. */
  positions: Float32Array
  /** Two triangles a piece, every one facing up. */
  indices: Uint32Array
  /** How many pieces were beyond `RIBBON_PIECES`. */
  left: number
}

const nothing = (): StrokeRibbon => ({ positions: new Float32Array(0), indices: new Uint32Array(0), left: 0 })

/** The points of a stroke, x z x z ..., without those that lie where the point before them lies. */
function differentPoints(stroke: Float64Array): number[] {
  const line: number[] = []
  for (let i = 0; i + 1 < stroke.length; i += 2) {
    if (line.length > 0) {
      const dx = stroke[i] - line[line.length - 2]
      const dz = stroke[i + 1] - line[line.length - 1]
      // By the length as it is reckoned, so that no piece has a length of nought to divide by.
      if (dx * dx + dz * dz === 0) continue
    }
    line.push(stroke[i], stroke[i + 1])
  }
  return line
}

/** The direction of every piece of a line, as long as one. */
function directions(line: readonly number[]): Float64Array {
  const along = new Float64Array(line.length - 2)
  for (let i = 0; i < along.length; i += 2) {
    const dx = line[i + 2] - line[i]
    const dz = line[i + 3] - line[i + 1]
    const length = Math.sqrt(dx * dx + dz * dz)
    along[i] = dx / length
    along[i + 1] = dz / length
  }
  return along
}

/**
 * The step from the point where piece `k - 1` meets piece `k` to the corner that both share on their left:
 * along the middle of the two directions, as long as keeps each piece half a width wide to that side. Written
 * to `step`; false where that corner would lie further than two widths from the point.
 */
function sharedCorner(along: Float64Array, k: number, half: number, step: Float64Array): boolean {
  const ax = along[k * 2 - 2]
  const az = along[k * 2 - 1]
  const bx = along[k * 2]
  const bz = along[k * 2 + 1]
  // 1 + cosine of the turn: 2 for a straight line, nought where the line comes straight back.
  const open = 1 + ax * bx + az * bz
  if (!(open * CORNER_MOST >= 2)) return false
  step[0] = (-(az + bz) * half) / open
  step[1] = ((ax + bx) * half) / open
  return true
}

/** What is laid so far: the two tables and how many pieces they hold. */
interface Laid {
  positions: Float32Array
  indices: Uint32Array
  pieces: number
}

/** One triangle of the corners `a`, `b`, `c`, written so that it faces up whichever way round they lie. */
function faceUp(laid: Laid, at: number, a: number, b: number, c: number): void {
  const p = laid.positions
  const up = (p[b * 3 + 2] - p[a * 3 + 2]) * (p[c * 3] - p[a * 3]) - (p[b * 3] - p[a * 3]) * (p[c * 3 + 2] - p[a * 3 + 2])
  laid.indices[at] = a
  laid.indices[at + 1] = up < 0 ? c : b
  laid.indices[at + 2] = up < 0 ? b : c
}

/**
 * One piece: from (sx, sz) with the step (ax, az) to its left corner, to (ex, ez) with the step (bx, bz). Its
 * two triangles meet along one diagonal; a tight bend that crosses the inner corners turns one of them over,
 * and `faceUp` turns it back.
 */
function layPiece(laid: Laid, y: number, sx: number, sz: number, ax: number, az: number, ex: number, ez: number, bx: number, bz: number): void {
  const first = laid.pieces * 4
  laid.positions.set([sx + ax, y, sz + az, sx - ax, y, sz - az, ex - bx, y, ez - bz, ex + bx, y, ez + bz], first * 3)
  faceUp(laid, laid.pieces * 6, first, first + 2, first + 1)
  faceUp(laid, laid.pieces * 6 + 3, first, first + 3, first + 2)
  laid.pieces++
}

/** Lays the pieces of one line for which the ribbon has room, and answers how many it has not laid. */
function layLine(laid: Laid, line: readonly number[], half: number, y: number): number {
  const count = line.length / 2 - 1
  const along = directions(line)
  const step = new Float64Array(2)
  let shared = false
  let ax = 0
  let az = 0
  for (let k = 0; k < count; k++) {
    if (laid.pieces === RIBBON_PIECES) return count - k
    const ux = along[k * 2]
    const uz = along[k * 2 + 1]
    // The piece's own corner: half a width to its left.
    const nx = -uz * half
    const nz = ux * half
    let sx = line[k * 2]
    let sz = line[k * 2 + 1]
    let ex = line[k * 2 + 2]
    let ez = line[k * 2 + 3]
    if (!shared) {
      ax = nx
      az = nz
    }
    // The two ends of the line are half a width longer.
    if (k === 0) {
      sx -= ux * half
      sz -= uz * half
    }
    if (k === count - 1) {
      ex += ux * half
      ez += uz * half
    }
    shared = k < count - 1 && sharedCorner(along, k + 1, half, step)
    const bx = shared ? step[0] : nx
    const bz = shared ? step[1] : nz
    layPiece(laid, y, sx, sz, ax, az, ex, ez, bx, bz)
    ax = bx
    az = bz
  }
  return 0
}

/**
 * The ribbon of `strokes`, `width` wide, at the height `y`. Each point is moved half the width to both sides
 * along the middle of the two directions that meet there, so that the width is true as seen from above; where
 * that would reach further than two widths, each of the two pieces ends at its own corners. The two ends of a
 * stroke are half the width longer.
 *
 * Nothing comes out for a width that is not over nought, and nothing where a number that would come out is not
 * finite: the whole ribbon then, so that who draws it can draw the exact line and never a line with a gap. A
 * stroke of under two different points gives nothing of itself.
 */
export function strokeRibbon(strokes: readonly Float64Array[], width: number, y: number): StrokeRibbon {
  const half = width / 2
  if (!(half > 0) || half === Infinity) return nothing()
  let room = 0
  for (const stroke of strokes) room += Math.max(0, (stroke.length >> 1) - 1)
  room = Math.min(room, RIBBON_PIECES)
  const laid: Laid = { positions: new Float32Array(room * 12), indices: new Uint32Array(room * 6), pieces: 0 }
  let left = 0
  for (const stroke of strokes) {
    const line = differentPoints(stroke)
    if (line.length >= 4) left += layLine(laid, line, half, y)
  }
  // Equal points left room that no piece took.
  const positions = laid.pieces === room ? laid.positions : laid.positions.slice(0, laid.pieces * 12)
  const indices = laid.pieces === room ? laid.indices : laid.indices.slice(0, laid.pieces * 6)
  if (!positions.every(Number.isFinite)) return nothing()
  return { positions, indices, left }
}

/**
 * Two ribbons as one, the pieces of the first before those of the second: who draws them draws one object. The
 * one ribbon holds `RIBBON_PIECES` at the most: the second gives the pieces that there is room for, and the
 * rest are counted in `left` with what both had left.
 */
export function joinRibbons(first: StrokeRibbon, second: StrokeRibbon): StrokeRibbon {
  const before = first.indices.length / 6
  const all = second.indices.length / 6
  const taken = Math.min(all, Math.max(0, RIBBON_PIECES - before))
  const positions = new Float32Array((before + taken) * 12)
  positions.set(first.positions)
  positions.set(second.positions.subarray(0, taken * 12), before * 12)
  const indices = new Uint32Array((before + taken) * 6)
  indices.set(first.indices)
  // A corner of the second is counted on from the corners of the first: four a piece.
  for (let at = 0; at < taken * 6; at++) indices[before * 6 + at] = second.indices[at] + before * 4
  return { positions, indices, left: first.left + second.left + all - taken }
}
