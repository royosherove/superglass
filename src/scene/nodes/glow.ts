import { BufferGeometry, Float32BufferAttribute } from 'three'
import type { Vec2 } from '../../model/types'

/**
 * The soft glow round a picture: a band that fades outward from each of its outlines.
 *
 * A band that simply moves every point of an outline outward by the glow's width (ribbon.ts) is right for a
 * basic shape. Round a picture it folds over itself: at an inside corner (where an antenna meets a head) and
 * in the gap between two parts, the points moved out from one stretch of outline land beyond those moved out
 * from the stretch facing it, and the glow shows as lobes with seams between them.
 *
 * So the glow is built from what each piece of an outline is nearest to. Every side sends lines straight out
 * from itself, and every corner that points outward a fan of them; each line goes out only as far as it is
 * still nearer to where it started than to any other stretch of outline, and is as faint there as that
 * distance makes it. The bands from two facing stretches then meet half way, equally strong: the glow is as
 * strong at any place as the nearest outline makes it, once.
 */

/** Lines out of a side start at most this share of the glow's width apart. */
const STEP_SHARE = 0.25
/** Round a corner that points outward, the lines of the fan are at most this far apart, in radians. */
const FAN_STEP = Math.PI / 8
/** The glow begins this far inside the outline, under the edge of the shape, so that no gap shows between them. */
const LIP = 1
/** Lengths under this are nothing: a point on a line, a side of no length. */
const TINY = 1e-6
/**
 * The band is drawn straight from the end of one line to the end of the next. Where its edge is not straight
 * (it turns where a third stretch of outline comes into it, and curves where it runs between a corner and a
 * side) and a line half way between the two ends further than this from that straight edge, the line is added,
 * and so on by halves, this many times at most.
 */
const BEND = 0.02
const HALVINGS = 6

export interface GlowPoint {
  /** A point of the outline. */
  edge: Vec2
  /** The direction the glow goes out from it, of length 1: square to its side, or one of a fan round a corner. */
  out: Vec2
  /** How far the glow reaches from it, along `out`: its width, or less where other outline is in the way. */
  reach: number
}

/** The points of a ring that are finite and distinct from their neighbours. */
function distinct(ring: readonly Vec2[]): Vec2[] {
  const points: Vec2[] = []
  for (const p of ring) {
    const last = points[points.length - 1]
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 1e-6) points.push(p)
  }
  while (points.length > 1 && Math.hypot(points[0].x - points[points.length - 1].x, points[0].z - points[points.length - 1].z) <= 1e-6) points.pop()
  return points.length < 3 ? [] : points
}

/**
 * For every outline, the lines its glow is drawn along, in order round it: where each starts, which way it
 * goes and how far. Pure geometry: the outlines are closed rings in a shape's own frame, running either way
 * round; a ring of fewer than three points gives none.
 */
export function glowReach(rings: readonly (readonly Vec2[])[], width: number): GlowPoint[][] {
  if (!(width > 0)) return []
  const outlines = rings.map(distinct)
  // Every side of every outline, as ax, az, bx, bz.
  const sides: number[] = []
  for (const points of outlines) {
    for (let k = 0; k < points.length; k++) {
      const a = points[k]
      const b = points[(k + 1) % points.length]
      sides.push(a.x, a.z, b.x, b.z)
    }
  }
  /** How far (x, z) is from side `i`, squared. */
  const gap = (i: number, x: number, z: number): number => {
    const ax = sides[i]
    const az = sides[i + 1]
    const dx = sides[i + 2] - ax
    const dz = sides[i + 3] - az
    const along = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    const px = ax + dx * along - x
    const pz = az + dz * along - z
    return px * px + pz * pz
  }
  /**
   * How far a line from (ex, ez) along (ox, oz) can go before side `i` is nearer to its end than the point it
   * started from: Infinity when that side never is. Worked out, not searched for: the end of the line is as
   * far from the side's line, or from one of the side's ends, as it has come at one distance only.
   */
  const until = (i: number, ex: number, ez: number, ox: number, oz: number): number => {
    const ax = sides[i]
    const az = sides[i + 1]
    const bx = sides[i + 2]
    const bz = sides[i + 3]
    const length = Math.hypot(bx - ax, bz - az)
    const ux = (bx - ax) / length
    const uz = (bz - az) / length
    // Where the start of the line is against the side: how far off its line, and how far along it.
    let off = (ex - ax) * uz - (ez - az) * ux
    let away = ox * uz - oz * ux
    if (off < 0) {
      off = -off
      away = -away
    }
    const along = (ex - ax) * ux + (ez - az) * uz
    const drift = ox * ux + oz * uz
    let least = Infinity
    if (off > TINY) {
      // Off the side's line: the line comes as near to it as it has gone at one distance, if it is not heading away.
      if (away < 1 - TINY) {
        const t = off / (1 - away)
        const foot = along + drift * t
        if (foot >= 0 && foot <= length) least = t
      }
    } else if (Math.abs(away) < 1 - TINY) {
      // Starting on the side's line and not square to it: nearer to the side at once, where it runs over the side.
      const over = (along > TINY && along < length - TINY) || (Math.abs(along) <= TINY && drift > 0) || (Math.abs(along - length) <= TINY && drift < 0)
      if (over) return 0
    }
    // The two ends of the side.
    for (let end = 0; end < 2; end++) {
      const px = (end === 0 ? ax : bx) - ex
      const pz = (end === 0 ? az : bz) - ez
      const far = px * px + pz * pz
      const toward = ox * px + oz * pz
      if (far > TINY * TINY && toward > 0) least = Math.min(least, far / (2 * toward))
    }
    return least
  }
  /** A line out of `edge`, as far as it is still nearer to `edge` than to any of the sides in `close`. */
  const line = (edge: Vec2, out: Vec2, close: readonly number[]): GlowPoint => {
    let reach = width
    for (const i of close) reach = Math.min(reach, until(i, edge.x, edge.z, out.x, out.z))
    return { edge, out, reach: Math.max(0, reach) }
  }
  return outlines.map((points) => {
    const n = points.length
    let area = 0
    for (let k = 0; k < n; k++) area += points[k].x * points[(k + 1) % n].z - points[(k + 1) % n].x * points[k].z
    // A side turned a quarter points out of the ring or into it, depending on which way round the ring runs.
    const turn = area >= 0 ? 1 : -1
    const normals = points.map((a, k) => {
      const b = points[(k + 1) % n]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      return { x: ((b.z - a.z) / length) * turn, z: (-(b.x - a.x) / length) * turn }
    })
    const lines: GlowPoint[] = []
    /** For each line, the sides that could come in its way. */
    const ways: (readonly number[])[] = []
    for (let k = 0; k < n; k++) {
      const a = points[k]
      const b = points[(k + 1) % n]
      const out = normals[k]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      // Only sides within twice the width of where a line starts can come nearer to its end than it has gone.
      const within = width * 2 + length / 2
      const close: number[] = []
      for (let i = 0; i < sides.length; i += 4) if (gap(i, (a.x + b.x) / 2, (a.z + b.z) / 2) < within * within) close.push(i)
      const add = (edge: Vec2, toward: Vec2): void => {
        lines.push(line(edge, toward, close))
        ways.push(close)
      }
      // Straight out of the side, from one end of it to the other.
      const pieces = Math.max(1, Math.ceil(length / (width * STEP_SHARE)))
      for (let i = 0; i <= pieces; i++) add({ x: a.x + ((b.x - a.x) * i) / pieces, z: a.z + ((b.z - a.z) * i) / pieces }, out)
      // Round the corner to the next side, where it points outward. Where it points inward the two sides'
      // own lines meet in front of it.
      const next = normals[(k + 1) % n]
      const sweep = Math.atan2(out.x * next.z - out.z * next.x, out.x * next.x + out.z * next.z)
      if (sweep * turn <= 0) continue
      const steps = Math.ceil(Math.abs(sweep) / FAN_STEP)
      for (let i = 1; i < steps; i++) {
        const angle = (sweep * i) / steps
        const cos = Math.cos(angle)
        const sin = Math.sin(angle)
        add(b, { x: out.x * cos - out.z * sin, z: out.x * sin + out.z * cos })
      }
    }
    // The band is drawn straight from the end of one line to the end of the next: where that would cut a bend, more lines.
    const even: GlowPoint[] = []
    const end = (p: GlowPoint): Vec2 => ({ x: p.edge.x + p.out.x * p.reach, z: p.edge.z + p.out.z * p.reach })
    const between = (a: GlowPoint, b: GlowPoint, close: readonly number[], halvings: number): void => {
      // At its full width the glow has faded to nothing: its edge there is not seen, straight or not.
      if (halvings <= 0 || (a.reach === width && b.reach === width)) return
      const x = a.out.x + b.out.x
      const z = a.out.z + b.out.z
      const length = Math.hypot(x, z)
      if (length < TINY) return
      const middle = line({ x: (a.edge.x + b.edge.x) / 2, z: (a.edge.z + b.edge.z) / 2 }, { x: x / length, z: z / length }, close)
      const from = end(a)
      const to = end(b)
      const at = end(middle)
      const span = Math.hypot(to.x - from.x, to.z - from.z)
      const bend = span > TINY ? Math.abs((at.x - from.x) * (to.z - from.z) - (at.z - from.z) * (to.x - from.x)) / span : Math.hypot(at.x - from.x, at.z - from.z)
      if (bend <= BEND) return
      between(a, middle, close, halvings - 1)
      even.push(middle)
      between(middle, b, close, halvings - 1)
    }
    lines.forEach((a, k) => {
      even.push(a)
      const next = (k + 1) % lines.length
      // The sides that could come in the way of either line could come in the way of one between them.
      between(a, lines[next], ways[k] === ways[next] ? ways[k] : [...new Set([...ways[k], ...ways[next]])], HALVINGS)
    })
    return even
  })
}

/**
 * The glow as a flat mesh lying at height `y`: `opacity` along each outline (and a little inside it), fading
 * to nothing `width` away. Pair it with a material that has `vertexColors` and `transparent` set, as a
 * ribbon's. The caller owns the geometry and must dispose it.
 */
export function glowGeometry(rings: readonly (readonly Vec2[])[], y: number, width: number, opacity: number): BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  for (const points of glowReach(rings, width)) {
    const n = points.length
    const first = positions.length / 3
    for (const { edge, out, reach } of points) {
      // Three across the band: under the edge of the shape, on its outline, and as far out as the glow goes.
      positions.push(edge.x - out.x * LIP, y, edge.z - out.z * LIP, edge.x, y, edge.z, edge.x + out.x * reach, y, edge.z + out.z * reach)
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0)
      colors.push(1, 1, 1, opacity, 1, 1, 1, opacity, 1, 1, 1, opacity * (1 - reach / width))
    }
    for (let k = 0; k < n; k++) {
      const a = first + k * 3
      const b = first + ((k + 1) % n) * 3
      indices.push(a, a + 1, b + 1, a, b + 1, b)
      indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 4))
  geometry.setIndex(indices)
  return geometry
}
