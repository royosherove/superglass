/**
 * Turning the simple SVG elements that artwork is made of into polygons.
 *
 * Pure maths (no DOM, no three.js), so the same code serves the 3D relief, connector anchoring, hit-testing
 * and the Node-side exporters. Coordinates are artwork units: x right, y down (y becomes world Z).
 */

export interface Point {
  x: number
  y: number
}

/** One ring of a shape: a list of points. `closed` rings are polygons; open ones are polylines. */
export interface Ring {
  points: Point[]
  closed: boolean
}

/** A box in artwork units: its corner nearest the origin, its width and its height. */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Curves are approximated so that no chord is further than this from the true curve, in artwork units. Whoever draws
 * an artwork larger than its own units asks for the curves `closer`, by as many times.
 */
const TOLERANCE = 0.35
const MAX_SEGMENTS = 48

function segmentsFor(length: number): number {
  // Chord error of a circular arc ≈ L² / (8·R·n²); without the radius, scale with length and cap.
  return Math.max(2, Math.min(MAX_SEGMENTS, Math.ceil(Math.sqrt(length / TOLERANCE) * 1.2)))
}

function cubic(p0: Point, p1: Point, p2: Point, p3: Point, out: Point[], closer: number): void {
  const length =
    Math.hypot(p1.x - p0.x, p1.y - p0.y) + Math.hypot(p2.x - p1.x, p2.y - p1.y) + Math.hypot(p3.x - p2.x, p3.y - p2.y)
  const n = segmentsFor(length * closer)
  for (let i = 1; i <= n; i++) {
    const t = i / n
    const u = 1 - t
    out.push({
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    })
  }
}

function quadratic(p0: Point, p1: Point, p2: Point, out: Point[], closer: number): void {
  const length = Math.hypot(p1.x - p0.x, p1.y - p0.y) + Math.hypot(p2.x - p1.x, p2.y - p1.y)
  const n = segmentsFor(length * closer)
  for (let i = 1; i <= n; i++) {
    const t = i / n
    const u = 1 - t
    out.push({ x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x, y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y })
  }
}

/** An elliptical arc from p0 to p1 in SVG's endpoint form (rx, ry, x-axis rotation in degrees, flags). */
function arc(p0: Point, rx: number, ry: number, rotation: number, largeArc: boolean, sweep: boolean, p1: Point, out: Point[]): void {
  if (p0.x === p1.x && p0.y === p1.y) return
  rx = Math.abs(rx)
  ry = Math.abs(ry)
  if (rx === 0 || ry === 0) {
    out.push({ ...p1 })
    return
  }
  const phi = (rotation * Math.PI) / 180
  const cos = Math.cos(phi)
  const sin = Math.sin(phi)
  // Step 1 of the SVG implementation notes: the midpoint in the ellipse's own frame.
  const dx = (p0.x - p1.x) / 2
  const dy = (p0.y - p1.y) / 2
  const x1 = cos * dx + sin * dy
  const y1 = -sin * dx + cos * dy
  // Scale the radii up when they are too small to span the two points.
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
  if (lambda > 1) {
    const s = Math.sqrt(lambda)
    rx *= s
    ry *= s
  }
  // Step 2: the centre in that frame.
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1
  let coef = den === 0 ? 0 : Math.sqrt(Math.max(0, num / den))
  if (largeArc === sweep) coef = -coef
  const cxp = (coef * rx * y1) / ry
  const cyp = (-coef * ry * x1) / rx
  // Step 3: the centre in user space.
  const cx = cos * cxp - sin * cyp + (p0.x + p1.x) / 2
  const cy = sin * cxp + cos * cyp + (p0.y + p1.y) / 2
  // Step 4: start angle and sweep.
  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy)
    let a = Math.acos(Math.max(-1, Math.min(1, len === 0 ? 1 : dot / len)))
    if (ux * vy - uy * vx < 0) a = -a
    return a
  }
  const theta = angle(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry)
  let delta = angle((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry)
  if (!sweep && delta > 0) delta -= 2 * Math.PI
  else if (sweep && delta < 0) delta += 2 * Math.PI
  const n = Math.max(2, Math.min(MAX_SEGMENTS, Math.ceil(Math.abs(delta) / (Math.PI / 18)) + 1))
  for (let i = 1; i <= n; i++) {
    const a = theta + (delta * i) / n
    const ex = rx * Math.cos(a)
    const ey = ry * Math.sin(a)
    out.push({ x: cos * ex - sin * ey + cx, y: sin * ex + cos * ey + cy })
  }
  // Land exactly on the end point, whatever the rounding.
  out[out.length - 1] = { ...p1 }
}

const COMMAND_LETTER = /[MmLlHhVvCcSsQqTtAaZz]/
const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y

/**
 * Splits path data into command letters and numbers. The two flags of an arc are single digits and may be
 * written without a separator before the next number ("a5 5 0 0110 0", as minifiers do), so they are read as
 * one character each rather than as the start of a number.
 */
function pathTokens(d: string): Array<string | number> {
  const tokens: Array<string | number> = []
  let arc = false
  let argument = 0
  let i = 0
  while (i < d.length) {
    const ch = d[i]
    if (COMMAND_LETTER.test(ch)) {
      tokens.push(ch)
      arc = ch === 'A' || ch === 'a'
      argument = 0
      i++
      continue
    }
    if (arc && (argument % 7 === 3 || argument % 7 === 4) && (ch === '0' || ch === '1')) {
      tokens.push(ch === '1' ? 1 : 0)
      argument++
      i++
      continue
    }
    NUMBER.lastIndex = i
    const m = NUMBER.exec(d)
    if (!m) {
      i++ // a separator, or something that is not path data: skip it
      continue
    }
    tokens.push(Number(m[0]))
    argument++
    i = NUMBER.lastIndex
  }
  return tokens
}

/** Flattens SVG path data into rings. Unknown or malformed data yields what could be read so far. */
export function flattenPath(d: string, closer = 1): Ring[] {
  const rings: Ring[] = []
  let points: Point[] = []
  let cur: Point = { x: 0, y: 0 }
  let start: Point = { x: 0, y: 0 }
  let lastCubic: Point | null = null
  let lastQuad: Point | null = null

  const tokens = pathTokens(d)
  let i = 0
  const num = (): number => {
    const t = tokens[i]
    if (typeof t !== 'number') throw new Error('number expected')
    i++
    return t
  }
  const flag = (): boolean => num() !== 0
  const finish = (closed: boolean) => {
    if (points.length >= 2) rings.push({ points, closed })
    points = []
  }

  let command = ''
  try {
    while (i < tokens.length) {
      const t = tokens[i]
      if (typeof t === 'string') {
        command = t
        i++
      } else if (command === '') {
        break
      } else if (command === 'M') command = 'L'
      else if (command === 'm') command = 'l'
      const rel = command === command.toLowerCase()
      const ox = rel ? cur.x : 0
      const oy = rel ? cur.y : 0
      switch (command.toUpperCase()) {
        case 'M': {
          finish(false)
          cur = { x: ox + num(), y: oy + num() }
          start = cur
          points.push({ ...cur })
          lastCubic = lastQuad = null
          // Further pairs after a moveto are linetos; keep the case of the command.
          break
        }
        case 'L': {
          cur = { x: ox + num(), y: oy + num() }
          points.push({ ...cur })
          lastCubic = lastQuad = null
          break
        }
        case 'H': {
          cur = { x: ox + num(), y: cur.y }
          points.push({ ...cur })
          lastCubic = lastQuad = null
          break
        }
        case 'V': {
          cur = { x: cur.x, y: oy + num() }
          points.push({ ...cur })
          lastCubic = lastQuad = null
          break
        }
        case 'C': {
          const c1 = { x: ox + num(), y: oy + num() }
          const c2 = { x: ox + num(), y: oy + num() }
          const end = { x: ox + num(), y: oy + num() }
          cubic(cur, c1, c2, end, points, closer)
          lastCubic = c2
          lastQuad = null
          cur = end
          break
        }
        case 'S': {
          const c1: Point = lastCubic ? { x: 2 * cur.x - lastCubic.x, y: 2 * cur.y - lastCubic.y } : { ...cur }
          const c2 = { x: ox + num(), y: oy + num() }
          const end = { x: ox + num(), y: oy + num() }
          cubic(cur, c1, c2, end, points, closer)
          lastCubic = c2
          lastQuad = null
          cur = end
          break
        }
        case 'Q': {
          const c = { x: ox + num(), y: oy + num() }
          const end = { x: ox + num(), y: oy + num() }
          quadratic(cur, c, end, points, closer)
          lastQuad = c
          lastCubic = null
          cur = end
          break
        }
        case 'T': {
          const c: Point = lastQuad ? { x: 2 * cur.x - lastQuad.x, y: 2 * cur.y - lastQuad.y } : { ...cur }
          const end = { x: ox + num(), y: oy + num() }
          quadratic(cur, c, end, points, closer)
          lastQuad = c
          lastCubic = null
          cur = end
          break
        }
        case 'A': {
          const rx = num()
          const ry = num()
          const rotation = num()
          const large = flag()
          const sweep = flag()
          const end = { x: ox + num(), y: oy + num() }
          arc(cur, rx, ry, rotation, large, sweep, end, points)
          cur = end
          lastCubic = lastQuad = null
          break
        }
        case 'Z': {
          // A close takes no number: a number that follows one is no path data, and the path ends there.
          if (typeof t === 'number') {
            i = tokens.length
            break
          }
          finish(true)
          cur = start
          points.push({ ...cur })
          lastCubic = lastQuad = null
          break
        }
        default:
          i = tokens.length
      }
    }
  } catch {
    /* malformed data: keep what was read */
  }
  finish(false)
  return rings.map(dedupe).filter((r) => r.points.length >= 2)
}

/** Drops consecutive duplicate points, and a closing point that repeats the first. */
function dedupe(ring: Ring): Ring {
  const out: Point[] = []
  for (const p of ring.points) {
    const last = out[out.length - 1]
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
    if (!last || Math.abs(last.x - p.x) > 1e-6 || Math.abs(last.y - p.y) > 1e-6) out.push(p)
  }
  if (ring.closed && out.length > 1) {
    const a = out[0]
    const b = out[out.length - 1]
    if (Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6) out.pop()
  }
  return { points: out, closed: ring.closed }
}

function ellipseRing(cx: number, cy: number, rx: number, ry: number, closer: number): Ring {
  const n = Math.max(24, Math.min(72, Math.ceil(Math.sqrt(Math.max(rx, ry) * closer) * 10)))
  const points: Point[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2
    points.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry })
  }
  return { points, closed: true }
}

function rectRing(x: number, y: number, w: number, h: number, rx: number, ry: number): Ring {
  rx = Math.max(0, Math.min(rx, w / 2))
  ry = Math.max(0, Math.min(ry, h / 2))
  if (rx === 0 || ry === 0) {
    return {
      points: [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ],
      closed: true,
    }
  }
  const points: Point[] = []
  const corner = (cx: number, cy: number, from: number) => {
    const n = 6
    for (let i = 0; i <= n; i++) {
      const a = from + (i / n) * (Math.PI / 2)
      points.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry })
    }
  }
  corner(x + rx, y + ry, Math.PI)
  corner(x + w - rx, y + ry, Math.PI * 1.5)
  corner(x + w - rx, y + h - ry, 0)
  corner(x + rx, y + h - ry, Math.PI / 2)
  return { points, closed: true }
}

function pointList(text: string): Point[] {
  const numbers = (text.match(/-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number)
  const out: Point[] = []
  for (let i = 0; i + 1 < numbers.length; i += 2) out.push({ x: numbers[i], y: numbers[i + 1] })
  return out
}

const n = (value: string | undefined, fallback = 0): number => {
  const v = Number.parseFloat(value ?? '')
  return Number.isFinite(v) ? v : fallback
}

/** The rings of one artwork element (path, rect, circle, ellipse, polygon, polyline or line). */
export function flattenElement(tag: string, attrs: Readonly<Record<string, string>>, closer = 1): Ring[] {
  switch (tag) {
    case 'path':
      return flattenPath(attrs.d ?? '', closer)
    case 'rect': {
      const w = n(attrs.width)
      const h = n(attrs.height)
      if (w <= 0 || h <= 0) return []
      const rx = attrs.rx !== undefined ? n(attrs.rx) : n(attrs.ry)
      const ry = attrs.ry !== undefined ? n(attrs.ry) : rx
      return [rectRing(n(attrs.x), n(attrs.y), w, h, rx, ry)]
    }
    case 'circle': {
      const r = n(attrs.r)
      return r > 0 ? [ellipseRing(n(attrs.cx), n(attrs.cy), r, r, closer)] : []
    }
    case 'ellipse': {
      const rx = n(attrs.rx)
      const ry = n(attrs.ry)
      return rx > 0 && ry > 0 ? [ellipseRing(n(attrs.cx), n(attrs.cy), rx, ry, closer)] : []
    }
    case 'polygon': {
      const points = pointList(attrs.points ?? '')
      return points.length >= 3 ? [dedupe({ points, closed: true })] : []
    }
    case 'polyline': {
      const points = pointList(attrs.points ?? '')
      return points.length >= 2 ? [dedupe({ points, closed: false })] : []
    }
    case 'line':
      return [
        {
          points: [
            { x: n(attrs.x1), y: n(attrs.y1) },
            { x: n(attrs.x2), y: n(attrs.y2) },
          ],
          closed: false,
        },
      ]
    default:
      return []
  }
}

function boxWithRoom(x: number, y: number, width: number, height: number): Box | null {
  return width > 0 && height > 0 ? { x, y, width, height } : null
}

/**
 * The box that a fill of an element spreads across: the box of its geometry, without the width of its line; null
 * where it has no width or no height. A rect, a circle and an ellipse say it by their own numbers. Any other
 * element is walked once over the points it flattens to: its box is that of the outline that is drawn for it,
 * which for a large curve lies a little inside the curve.
 */
export function fillBox(tag: string, attrs: Readonly<Record<string, string>>): Box | null {
  switch (tag) {
    case 'rect':
      return boxWithRoom(n(attrs.x), n(attrs.y), n(attrs.width), n(attrs.height))
    case 'circle': {
      const r = n(attrs.r)
      return boxWithRoom(n(attrs.cx) - r, n(attrs.cy) - r, 2 * r, 2 * r)
    }
    case 'ellipse': {
      const rx = n(attrs.rx)
      const ry = n(attrs.ry)
      return boxWithRoom(n(attrs.cx) - rx, n(attrs.cy) - ry, 2 * rx, 2 * ry)
    }
    default: {
      let left = Number.POSITIVE_INFINITY
      let top = Number.POSITIVE_INFINITY
      let right = Number.NEGATIVE_INFINITY
      let bottom = Number.NEGATIVE_INFINITY
      for (const ring of flattenElement(tag, attrs)) {
        for (const point of ring.points) {
          left = Math.min(left, point.x)
          top = Math.min(top, point.y)
          right = Math.max(right, point.x)
          bottom = Math.max(bottom, point.y)
        }
      }
      return boxWithRoom(left, top, right - left, bottom - top)
    }
  }
}

/** Signed area of a ring (positive when it runs clockwise on screen, y down). */
export function ringArea(points: readonly Point[]): number {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    area += a.x * b.y - b.x * a.y
  }
  return area / 2
}

export function pointInRing(points: readonly Point[], p: Point): boolean {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i]
    const b = points[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/** A corner this near to the line of another ring says nothing of which side of that line its own ring lies on. */
const ON_THE_LINE = 0.01
/** Corners of a ring that are asked at the most. */
const CORNERS_ASKED = 12

/** Whether a point lies on the line of a ring, or as good as on it. */
function onTheLine(points: readonly Point[], p: Point): boolean {
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i]
    const b = points[j]
    // Beside the box of the stretch it is not on it: nearly every stretch is done with here.
    if (p.y > Math.max(a.y, b.y) + ON_THE_LINE || p.y < Math.min(a.y, b.y) - ON_THE_LINE) continue
    if (p.x > Math.max(a.x, b.x) + ON_THE_LINE || p.x < Math.min(a.x, b.x) - ON_THE_LINE) continue
    const dx = b.x - a.x
    const dy = b.y - a.y
    if (Math.abs(dx * (p.y - a.y) - dy * (p.x - a.x)) <= ON_THE_LINE * (Math.abs(dx) + Math.abs(dy) + ON_THE_LINE)) return true
  }
  return false
}

/**
 * Whether one ring lies inside another, asked of its first corner that is not on the line of the other: a door that
 * stands on the bottom edge of a house lies in the house.
 */
function liesIn(points: readonly Point[], around: readonly Point[]): boolean {
  const clear = onTheLine(around, points[0]) ? points.slice(1, CORNERS_ASKED).find((p) => !onTheLine(around, p)) : undefined
  return pointInRing(around, clear ?? points[0])
}

/** A filled region: one outer ring and the holes cut out of it. */
export interface Region {
  outer: Point[]
  holes: Point[][]
}

/**
 * Groups the closed rings of one filled element into regions with holes, by the element's fill rule, so that the
 * relief has material exactly where the SVG has paint.
 *
 * Even-odd: a ring that lies inside an odd number of the others bounds a hole. Non-zero (SVG's default): what
 * counts is the direction the rings run in, so a ring inside another that runs the same way bounds nothing
 * (it is painted on both sides) and one that runs the other way bounds a hole.
 * A hole belongs to the smallest ring around it that bounds a painted area.
 */
export function toRegions(rings: readonly Ring[], rule: 'evenodd' | 'nonzero' = 'evenodd'): Region[] {
  const closed = rings.filter((r) => r.points.length >= 3).map((r) => r.points)
  const signed = closed.map((points) => ringArea(points))
  const info = closed.map((points, index) => {
    const containers: number[] = []
    for (let j = 0; j < closed.length; j++) if (j !== index && liesIn(points, closed[j])) containers.push(j)
    let paintedOutside: boolean
    let paintedInside: boolean
    if (rule === 'nonzero') {
      const outside = containers.reduce((sum, j) => sum + Math.sign(signed[j]), 0)
      paintedOutside = outside !== 0
      paintedInside = outside + Math.sign(signed[index]) !== 0
    } else {
      paintedOutside = containers.length % 2 === 1
      paintedInside = !paintedOutside
    }
    return { points, containers, area: Math.abs(signed[index]), outer: paintedInside && !paintedOutside, hole: paintedOutside && !paintedInside }
  })
  const regions = new Map<number, Region>()
  info.forEach((ring, index) => {
    if (ring.outer) regions.set(index, { outer: ring.points, holes: [] })
  })
  info.forEach((ring) => {
    if (!ring.hole) return
    // Found in one pass over the rings around it: of two that are the same size, the first.
    let owner: Region | undefined
    let smallest = Number.POSITIVE_INFINITY
    for (const j of ring.containers) {
      const region = regions.get(j)
      if (!region || (owner && !(info[j].area < smallest))) continue
      owner = region
      smallest = info[j].area
    }
    owner?.holes.push(ring.points)
  })
  return [...regions.values()]
}

/** Convex hull (Andrew's monotone chain), returned clockwise on screen (y down). */
export function convexHull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  if (sorted.length < 3) return sorted
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: Point[] = []
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: Point[] = []
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
    upper.push(p)
  }
  const hull = [...lower.slice(0, -1), ...upper.slice(0, -1)]
  return ringArea(hull) < 0 ? hull.reverse() : hull
}
