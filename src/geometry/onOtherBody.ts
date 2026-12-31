/** A place in the picture, y down, and a box in it. */
interface Pt {
  x: number
  y: number
}
interface Box extends Pt {
  width: number
  height: number
}

/**
 * How much of a name lies on the body of a shape in the 3D view, by the outline of the body as the eye sees it:
 * the box round a shape that is seen from a corner is half empty, and a name in the empty part is on no shape.
 */

/** A name with more of itself than this on the body of another shape is read as the name of that shape. */
export const NAME_ON_BODY = 0.5

/** The share of a box that lies in a figure that bulges nowhere inward, given by its corners going round either way. */
export function shareInside(box: Box, outline: readonly Pt[]): number {
  if (outline.length < 3 || !(box.width > 0) || !(box.height > 0)) return 0
  let left: Pt[] = [{ x: box.x, y: box.y }, { x: box.x + box.width, y: box.y }, { x: box.x + box.width, y: box.y + box.height }, { x: box.x, y: box.y + box.height }]
  const turn = Math.sign(area(outline))
  for (let i = 0; i < outline.length && left.length > 0; i++) {
    const from = outline[i]
    const to = outline[(i + 1) % outline.length]
    /** How far a place is on the inner side of this edge. */
    const within = (at: Pt): number => ((to.x - from.x) * (at.y - from.y) - (to.y - from.y) * (at.x - from.x)) * turn
    const kept: Pt[] = []
    left.forEach((at, n) => {
      const next = left[(n + 1) % left.length]
      const [here, there] = [within(at), within(next)]
      if (here >= 0) kept.push(at)
      if (here >= 0 !== there >= 0) kept.push({ x: at.x + ((next.x - at.x) * here) / (here - there), y: at.y + ((next.y - at.y) * here) / (here - there) })
    })
    left = kept
  }
  return Math.abs(area(left)) / (box.width * box.height)
}

/** The area of a figure, with a sign that says which way its corners go round. */
function area(corners: readonly Pt[]): number {
  return corners.reduce((sum, at, i) => {
    const next = corners[(i + 1) % corners.length]
    return sum + at.x * next.y - next.x * at.y
  }, 0) / 2
}
