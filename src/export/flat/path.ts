/**
 * A tiny vector-path model shared by the flat exporters.
 *
 * Coordinates are "plan" coordinates: x to the right, y down the page (the document's world Z).
 * The same command list is written out as SVG path data and as PowerPoint freeform geometry, so a symbol is
 * described once and looks the same in every format.
 */

export interface Pt {
  x: number
  y: number
}

export type PathCommand =
  | { op: 'M'; x: number; y: number }
  | { op: 'L'; x: number; y: number }
  | { op: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { op: 'Z' }

export interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** Number as short as it can be at the given precision ("12", "0.5", never "-0"). */
export function fmt(value: number, precision = 2): string {
  const n = Number(value.toFixed(precision))
  return Object.is(n, -0) ? '0' : n.toString()
}

export function polygon(points: readonly Pt[], close = true): PathCommand[] {
  const out: PathCommand[] = points.map((p, i) => ({ op: i === 0 ? 'M' : 'L', x: p.x, y: p.y }))
  if (close && out.length) out.push({ op: 'Z' })
  return out
}

/**
 * Cubic segments for an elliptical arc from angle `from` to angle `to` (radians; 0 = east, positive = clockwise
 * on the page), without the leading move. Split so that no segment spans more than a quarter turn.
 */
export function arc(cx: number, cy: number, rx: number, ry: number, from: number, to: number): PathCommand[] {
  const out: PathCommand[] = []
  const pieces = Math.max(1, Math.ceil(Math.abs(to - from) / (Math.PI / 2) - 1e-9))
  const step = (to - from) / pieces
  const k = (4 / 3) * Math.tan(step / 4)
  for (let i = 0; i < pieces; i++) {
    const a0 = from + i * step
    const a1 = a0 + step
    const c0 = Math.cos(a0)
    const s0 = Math.sin(a0)
    const c1 = Math.cos(a1)
    const s1 = Math.sin(a1)
    out.push({
      op: 'C',
      x1: cx + rx * (c0 - k * s0),
      y1: cy + ry * (s0 + k * c0),
      x2: cx + rx * (c1 + k * s1),
      y2: cy + ry * (s1 - k * c1),
      x: cx + rx * c1,
      y: cy + ry * s1,
    })
  }
  return out
}

/** A closed ellipse, drawn clockwise from its east point. */
export function ellipse(cx: number, cy: number, rx: number, ry: number): PathCommand[] {
  return [{ op: 'M', x: cx + rx, y: cy }, ...arc(cx, cy, rx, ry, 0, Math.PI * 2), { op: 'Z' }]
}

/** A closed rectangle centred on the origin, with corners rounded by `radius` (0 = sharp). */
export function roundedRect(halfWidth: number, halfHeight: number, radius: number): PathCommand[] {
  const hw = halfWidth
  const hh = halfHeight
  const r = Math.max(0, Math.min(radius, hw, hh))
  if (r < 0.01) {
    return polygon([
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh },
    ])
  }
  const q = Math.PI / 2
  return [
    { op: 'M', x: -hw + r, y: -hh },
    { op: 'L', x: hw - r, y: -hh },
    ...arc(hw - r, -hh + r, r, r, -q, 0),
    { op: 'L', x: hw, y: hh - r },
    ...arc(hw - r, hh - r, r, r, 0, q),
    { op: 'L', x: -hw + r, y: hh },
    ...arc(-hw + r, hh - r, r, r, q, 2 * q),
    { op: 'L', x: -hw, y: -hh + r },
    ...arc(-hw + r, -hh + r, r, r, 2 * q, 3 * q),
    { op: 'Z' },
  ]
}

/** SVG path data for a command list. */
export function toSvgPath(commands: readonly PathCommand[], precision = 2): string {
  const f = (n: number) => fmt(n, precision)
  const parts: string[] = []
  for (const c of commands) {
    if (c.op === 'Z') parts.push('Z')
    else if (c.op === 'C') parts.push(`C ${f(c.x1)} ${f(c.y1)} ${f(c.x2)} ${f(c.y2)} ${f(c.x)} ${f(c.y)}`)
    else parts.push(`${c.op} ${f(c.x)} ${f(c.y)}`)
  }
  return parts.join(' ')
}

/** Bounds of a path. Curves are bounded by their control points, which is exact enough for layout. */
export function pathBox(commands: readonly PathCommand[]): Box | null {
  let box: Box | null = null
  const add = (x: number, y: number) => {
    box = box
      ? { minX: Math.min(box.minX, x), minY: Math.min(box.minY, y), maxX: Math.max(box.maxX, x), maxY: Math.max(box.maxY, y) }
      : { minX: x, minY: y, maxX: x, maxY: y }
  }
  for (const c of commands) {
    if (c.op === 'Z') continue
    if (c.op === 'C') {
      add(c.x1, c.y1)
      add(c.x2, c.y2)
    }
    add(c.x, c.y)
  }
  return box
}

/** The path as polylines, one per sub-path, with every curve cut into `curveSteps` straight pieces. */
export function flatten(commands: readonly PathCommand[], curveSteps = 8): Pt[][] {
  const out: Pt[][] = []
  let current: Pt[] = []
  let last: Pt = { x: 0, y: 0 }
  for (const c of commands) {
    if (c.op === 'M') {
      if (current.length) out.push(current)
      last = { x: c.x, y: c.y }
      current = [last]
    } else if (c.op === 'L') {
      last = { x: c.x, y: c.y }
      current.push(last)
    } else if (c.op === 'C') {
      const p0 = last
      for (let i = 1; i <= curveSteps; i++) {
        const t = i / curveSteps
        const u = 1 - t
        current.push({
          x: u * u * u * p0.x + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x,
          y: u * u * u * p0.y + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y,
        })
      }
      last = { x: c.x, y: c.y }
    }
  }
  if (current.length) out.push(current)
  return out
}

export function unionBox(a: Box | null, b: Box | null): Box | null {
  if (!a) return b ? { ...b } : null
  if (!b) return { ...a }
  return { minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) }
}

export function growBox(box: Box, by: number): Box {
  return { minX: box.minX - by, minY: box.minY - by, maxX: box.maxX + by, maxY: box.maxY + by }
}

/** Rotates a point about the origin by `degrees`, clockwise on the page (the document's rotation sense). */
export function rotatePoint(p: Pt, degrees: number): Pt {
  if (!degrees) return { x: p.x, y: p.y }
  // Within one full turn, so that no turn is too large to reckon with.
  const a = ((degrees % 360) * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }
}
