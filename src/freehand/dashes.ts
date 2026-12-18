/**
 * A line by hand in dashes: strokes cut into the pieces that are drawn, `ink` long, each `gap` from the next,
 * measured along the stroke as seen from above. Plain numbers, no chance: the line stays the pen's own, and the
 * pattern is whoever asks.
 */

/** The most dashes one call makes of up to half as many strokes: over it the pattern is stretched, a dash to its gap as asked. */
export const DASHES_MOST = 512

/** Two ends of a dash nearer than this are one: no dash ends in a sliver. */
const SLIVER = 1e-6

/** How far two places are apart, by a square root alone: the same number on every machine. */
function between(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.sqrt((toX - fromX) * (toX - fromX) + (toZ - fromZ) * (toZ - fromZ))
}

function lengthOf(stroke: Float64Array): number {
  let length = 0
  for (let at = 2; at + 1 < stroke.length; at += 2) length += between(stroke[at - 2], stroke[at - 1], stroke[at], stroke[at + 1])
  return length
}

/**
 * The dashes of `strokes` (each a line x z x z ...): every stroke begins with a dash, and a dash keeps every
 * bend of its stroke. A last dash that the end of its stroke cuts to under a quarter of a dash is left out.
 * The strokes come back whole, as they were handed in, where the pattern is no pattern (a length that is not
 * over nought or not finite) and where the way has no finite length: who draws them then draws a whole line
 * and never nothing.
 */
export function dashedStrokes(strokes: readonly Float64Array[], ink: number, gap: number): Float64Array[] {
  const way = strokes.reduce((sum, stroke) => sum + lengthOf(stroke), 0)
  if (!(ink > 0 && gap > 0) || !Number.isFinite(ink + gap + way)) return [...strokes]
  // Every stroke begins with a dash, so each but one may end in a dash more than its share of the way: the stretch
  // leaves them room, and half the bound at the least, so that many short strokes keep a dash each.
  const room = Math.max(DASHES_MOST / 2, DASHES_MOST + 1 - strokes.length)
  const stretch = Math.max(1, way / ((ink + gap) * room))
  const dashes: Float64Array[] = []
  for (const stroke of strokes) {
    let drawing = true
    let left = ink * stretch
    let dash: number[] = stroke.length >= 2 ? [stroke[0], stroke[1]] : []
    for (let at = 2; at + 1 < stroke.length; at += 2) {
      const fromX = stroke[at - 2]
      const fromZ = stroke[at - 1]
      const side = between(fromX, fromZ, stroke[at], stroke[at + 1])
      let gone = 0
      while (side - gone > left + SLIVER) {
        gone += left
        const x = fromX + ((stroke[at] - fromX) * gone) / side
        const z = fromZ + ((stroke[at + 1] - fromZ) * gone) / side
        if (drawing) dashes.push(Float64Array.from([...dash, x, z]))
        drawing = !drawing
        dash = drawing ? [x, z] : []
        left = (drawing ? ink : gap) * stretch
      }
      left -= side - gone
      if (drawing) dash.push(stroke[at], stroke[at + 1])
    }
    // What is left of the dash that was under way: `left` of it was still to come.
    if (drawing && dash.length >= 4 && ink * stretch - left >= (ink * stretch) / 4) dashes.push(Float64Array.from(dash))
  }
  return dashes
}

/**
 * A stroke that goes once round a ring and runs past its start, as a loop of the pen does, ended where it comes
 * back nearest to its start, less `clear`. A stroke that does not come back (a side, a free line: no place of
 * its last quarter is nearer to its start than a quarter of its way) is handed back as it is.
 */
export function onceRound(stroke: Float64Array, clear = 0): Float64Array {
  const way = lengthOf(stroke)
  if (!(way > 0) || !Number.isFinite(way) || !(clear >= 0)) return stroke
  let home = Number.NaN
  let nearest = way / 4
  let gone = 0
  for (let at = 2; at + 1 < stroke.length; at += 2) {
    const side = between(stroke[at - 2], stroke[at - 1], stroke[at], stroke[at + 1])
    if (gone + side >= (way * 3) / 4 && side > 0) {
      // The place on this side nearest to the start of the stroke.
      const along = ((stroke[0] - stroke[at - 2]) * (stroke[at] - stroke[at - 2]) + (stroke[1] - stroke[at - 1]) * (stroke[at + 1] - stroke[at - 1])) / (side * side)
      const share = Math.min(1, Math.max(0, along))
      const off = between(stroke[0], stroke[1], stroke[at - 2] + (stroke[at] - stroke[at - 2]) * share, stroke[at - 1] + (stroke[at + 1] - stroke[at - 1]) * share)
      if (off < nearest && gone + side * share >= (way * 3) / 4) {
        nearest = off
        home = gone + side * share
      }
    }
    gone += side
  }
  return Number.isNaN(home) ? stroke : upTo(stroke, home - clear)
}

/** The stroke from its start as far as `end` along it; nothing where that is no way at all. */
function upTo(stroke: Float64Array, end: number): Float64Array {
  if (!(end > 0)) return new Float64Array(0)
  const kept: number[] = [stroke[0], stroke[1]]
  let gone = 0
  for (let at = 2; at + 1 < stroke.length; at += 2) {
    const side = between(stroke[at - 2], stroke[at - 1], stroke[at], stroke[at + 1])
    if (gone + side >= end) {
      const share = side > 0 ? (end - gone) / side : 0
      kept.push(stroke[at - 2] + (stroke[at] - stroke[at - 2]) * share, stroke[at - 1] + (stroke[at + 1] - stroke[at - 1]) * share)
      return Float64Array.from(kept)
    }
    kept.push(stroke[at], stroke[at + 1])
    gone += side
  }
  return stroke
}

/**
 * The dashes of a line that goes round a ring, seen `ink` long with `gap` between them: each stroke ends where
 * it began, so that no dash lies doubled, and the gap at its start is no smaller than half a gap. `cap` is how
 * much longer a dash is seen than it is cut: the width of a ribbon whose ends are half its width longer, nought
 * for a line with flat ends.
 */
export function dashesRound(strokes: readonly Float64Array[], ink: number, gap: number, cap = 0): Float64Array[] {
  return dashedStrokes(
    strokes.map((stroke) => onceRound(stroke, gap / 2 + cap)),
    ink - cap,
    gap + cap,
  )
}
