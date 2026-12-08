// What the Slate generator (scripts/themes/slate.mjs) measures before it writes a picture: how far two colours
// are apart, to an eye with full colour sight and to one without red or green; how long a glyph's line is and
// where its ink lies; how alike two glyphs are at the squint size. Arithmetic only: nothing is read or written.

/* ------------------------------------------------------------------ colour */

const channels = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const coded = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)

/** Relative luminance (WCAG). */
export function luminance(hex) {
  const [r, g, b] = channels(hex).map(linear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Contrast ratio (WCAG): 1 to 21. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** CIELAB (D65): [L*, a*, b*]. */
export function lab(hex) {
  const [r, g, b] = channels(hex).map(linear)
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const [x, y, z] = [(0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047, 0.2126729 * r + 0.7151522 * g + 0.072175 * b, (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883].map(f)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

/** The difference between two colours as an eye sees it (CIEDE2000): 1 is just seen, 20 is another colour. */
export function difference(hexA, hexB) {
  const [L1, a1, b1] = lab(hexA)
  const [L2, a2, b2] = lab(hexB)
  const rad = Math.PI / 180
  const mean = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2
  const G = 0.5 * (1 - Math.sqrt(mean ** 7 / (mean ** 7 + 25 ** 7)))
  const [a1p, a2p] = [(1 + G) * a1, (1 + G) * a2]
  const [C1, C2] = [Math.hypot(a1p, b1), Math.hypot(a2p, b2)]
  const hue = (b, a) => {
    const v = Math.atan2(b, a) / rad
    return v < 0 ? v + 360 : v
  }
  const [h1, h2] = [hue(b1, a1p), hue(b2, a2p)]
  let dh = h2 - h1
  if (dh > 180) dh -= 360
  if (dh < -180) dh += 360
  const dL = L2 - L1
  const dC = C2 - C1
  const dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * rad)
  const Lm = (L1 + L2) / 2
  const Cm = (C1 + C2) / 2
  let hm = (h1 + h2) / 2
  if (Math.abs(h1 - h2) > 180) hm += 180
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad)
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2)
  const Sc = 1 + 0.045 * Cm
  const Sh = 1 + 0.015 * Cm * T
  const Rt = -2 * Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad)
  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh))
}

/** Colour sight without green or without red (Machado, Oliveira and Fernandes 2009, severity 1), in linear RGB. */
const SIGHT = {
  'no green': [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  'no red': [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
}
export const SIGHTS = Object.keys(SIGHT)

/** A colour as it looks to somebody who sees no green (deuteranopia) or no red (protanopia). */
export function seenWith(hex, sight) {
  const c = channels(hex).map(linear)
  const out = SIGHT[sight].map((row) => coded(Math.max(0, Math.min(1, row[0] * c[0] + row[1] * c[1] + row[2] * c[2]))))
  return `#${out.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`
}

/** Every two colours of a palette: how far apart as drawn and with each sight, nearest first. */
export function apart(palette) {
  const names = Object.keys(palette)
  const out = []
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const [a, b] = [palette[names[i]], palette[names[j]]]
      const row = { pair: `${names[i]} and ${names[j]}`, names: [names[i], names[j]], drawn: difference(a, b), grey: Math.abs(lab(a)[0] - lab(b)[0]) }
      for (const sight of SIGHTS) row[sight] = difference(seenWith(a, sight), seenWith(b, sight))
      out.push(row)
    }
  }
  return out
}

/* ------------------------------------------------------------------ path data */

/** Path data cut into commands, each with its numbers (an arc's two flags may be written without spaces). */
export function commands(d) {
  const COUNT = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }
  const out = []
  let at = 0
  let cmd = null
  const skip = () => {
    while (at < d.length && /[\s,]/.test(d[at])) at++
  }
  const number = () => {
    skip()
    const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(d.slice(at))
    if (!m) throw new Error(`no number at ${at} in "${d}"`)
    at += m[0].length
    return Number(m[0])
  }
  const flag = () => {
    skip()
    if (d[at] !== '0' && d[at] !== '1') throw new Error(`no flag at ${at} in "${d}"`)
    return Number(d[at++])
  }
  for (skip(); at < d.length; skip()) {
    if (/[A-Za-z]/.test(d[at])) cmd = d[at++]
    if (!cmd) throw new Error(`"${d}" does not start with a command`)
    const kind = cmd.toUpperCase()
    if (!(kind in COUNT)) throw new Error(`"${d}" has a command "${cmd}" this script cannot place`)
    const args = kind === 'A' ? [number(), number(), number(), flag(), flag(), number(), number()] : Array.from({ length: COUNT[kind] }, number)
    out.push({ cmd, args })
    if (kind === 'Z') cmd = null
    else if (kind === 'M') cmd = cmd === 'M' ? 'L' : 'l' // more pairs after a move are lines
  }
  return out
}

/** The points of an elliptical arc from (x1, y1) to (x2, y2), the first left out, no further apart than `step`. */
function arc(x1, y1, rx, ry, turn, large, sweep, x2, y2, step) {
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x2, y2]]
  const phi = (turn * Math.PI) / 180
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)]
  const [dx, dy] = [(x1 - x2) / 2, (y1 - y2) / 2]
  const [px, py] = [cos * dx + sin * dy, -sin * dx + cos * dy]
  let [a, b] = [Math.abs(rx), Math.abs(ry)]
  const over = (px * px) / (a * a) + (py * py) / (b * b)
  if (over > 1) [a, b] = [a * Math.sqrt(over), b * Math.sqrt(over)]
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (a * a * b * b - a * a * py * py - b * b * px * px) / (a * a * py * py + b * b * px * px)))
  const [mx, my] = [(k * a * py) / b, (-k * b * px) / a]
  const [cx, cy] = [cos * mx - sin * my + (x1 + x2) / 2, sin * mx + cos * my + (y1 + y2) / 2]
  const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
  const from = angle(1, 0, (px - mx) / a, (py - my) / b)
  let sweepBy = angle((px - mx) / a, (py - my) / b, (-px - mx) / a, (-py - my) / b)
  if (!sweep && sweepBy > 0) sweepBy -= 2 * Math.PI
  if (sweep && sweepBy < 0) sweepBy += 2 * Math.PI
  const count = Math.max(2, Math.ceil((Math.abs(sweepBy) * Math.max(a, b)) / step))
  const out = []
  for (let i = 1; i <= count; i++) {
    const t = from + (sweepBy * i) / count
    out.push([cx + a * Math.cos(t) * cos - b * Math.sin(t) * sin, cy + a * Math.cos(t) * sin + b * Math.sin(t) * cos])
  }
  out[out.length - 1] = [x2, y2]
  return out
}

/** Path data as the lines a pen would draw: one list of points for each stroke, curves cut no longer than `step`. */
export function flatten(d, step = 1) {
  const strokes = []
  let stroke = null
  let [x, y, sx, sy] = [0, 0, 0, 0]
  let control = null // the last control point of the curve before, for S and T
  const to = (nx, ny) => {
    if (!stroke) strokes.push((stroke = [[x, y]]))
    stroke.push([nx, ny])
    x = nx
    y = ny
  }
  const curve = (points) => {
    // A Bézier curve through its control points (the pen's place first), by de Casteljau.
    const span = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0)
    const count = Math.max(4, Math.ceil(span / step))
    for (let i = 1; i <= count; i++) {
      let level = points
      while (level.length > 1) level = level.slice(1).map((p, k) => [level[k][0] + ((p[0] - level[k][0]) * i) / count, level[k][1] + ((p[1] - level[k][1]) * i) / count])
      to(level[0][0], level[0][1])
    }
  }
  for (const { cmd, args } of commands(d)) {
    const kind = cmd.toUpperCase()
    const rel = cmd !== kind
    const X = (v) => (rel ? x + v : v)
    const Y = (v) => (rel ? y + v : v)
    let next = null
    if (kind === 'M') {
      ;[x, y] = [X(args[0]), Y(args[1])]
      ;[sx, sy] = [x, y]
      stroke = null
    } else if (kind === 'L') to(X(args[0]), Y(args[1]))
    else if (kind === 'H') to(X(args[0]), y)
    else if (kind === 'V') to(x, Y(args[0]))
    else if (kind === 'Z') {
      to(sx, sy)
      stroke = null
    } else if (kind === 'A') {
      for (const [nx, ny] of arc(x, y, args[0], args[1], args[2], args[3], args[4], X(args[5]), Y(args[6]), step)) to(nx, ny)
    } else {
      const given = []
      for (let k = 0; k < args.length; k += 2) given.push([X(args[k]), Y(args[k + 1])])
      const mirrored = control ? [2 * x - control[0], 2 * y - control[1]] : [x, y]
      const points = kind === 'C' || kind === 'Q' ? [[x, y], ...given] : [[x, y], mirrored, ...given]
      next = points[points.length - 2]
      curve(points)
    }
    control = next
  }
  return strokes
}

/** The same strokes as points no further apart than `step`: what is measured against an outline. */
export function sampled(strokes, step = 1) {
  const out = []
  for (const stroke of strokes) {
    out.push(stroke[0])
    for (let i = 1; i < stroke.length; i++) {
      const [a, b] = [stroke[i - 1], stroke[i]]
      const count = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step))
      for (let k = 1; k <= count; k++) out.push([a[0] + ((b[0] - a[0]) * k) / count, a[1] + ((b[1] - a[1]) * k) / count])
    }
  }
  return out
}

/** A glyph's ink: the length of its line, and the box its line takes (the middle of the line: add half its weight). */
export function inkOf(strokes) {
  let length = 0
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const stroke of strokes) {
    for (let i = 0; i < stroke.length; i++) {
      const [x, y] = stroke[i]
      ;[x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)]
      if (i) length += Math.hypot(x - stroke[i - 1][0], y - stroke[i - 1][1])
    }
  }
  return { length, x0, y0, x1, y1 }
}

/* ------------------------------------------------------------------ likeness */

const SQUINT = 0.4 // the size of the squint test: 40%
const FIELD = 52 // units drawn round the glyph's middle
const SOFT = 0.9 // pixels: the eye's own blur at that size

/**
 * A glyph as the eye has it at 40%: strokes centred on (0, 0), `weight` wide, drawn white on black on a small
 * grid and softened. Returns the grid's side and its values.
 */
export function squinted(strokes, weight) {
  const N = Math.round(FIELD * SQUINT)
  const half = (weight / 2) * SQUINT
  const segments = []
  for (const stroke of strokes) for (let i = 1; i < stroke.length; i++) segments.push([stroke[i - 1][0], stroke[i - 1][1], stroke[i][0], stroke[i][1]].map((v) => (v + FIELD / 2) * SQUINT))
  const sharp = new Float64Array(N * N)
  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      let least = Infinity
      for (const [ax, ay, bx, by] of segments) {
        const [vx, vy] = [bx - ax, by - ay]
        const span = vx * vx + vy * vy
        const t = span ? Math.max(0, Math.min(1, ((px + 0.5 - ax) * vx + (py + 0.5 - ay) * vy) / span)) : 0
        least = Math.min(least, Math.hypot(px + 0.5 - ax - t * vx, py + 0.5 - ay - t * vy))
      }
      sharp[py * N + px] = Math.max(0, Math.min(1, half + 0.5 - least))
    }
  }
  const reach = Math.ceil(SOFT * 2.5)
  const bell = []
  for (let i = -reach; i <= reach; i++) bell.push(Math.exp(-(i * i) / (2 * SOFT * SOFT)))
  const total = bell.reduce((a, b) => a + b, 0)
  const pass = (from, across) => {
    const out = new Float64Array(N * N)
    for (let py = 0; py < N; py++) {
      for (let px = 0; px < N; px++) {
        let sum = 0
        for (let i = -reach; i <= reach; i++) {
          const [qx, qy] = across ? [Math.min(N - 1, Math.max(0, px + i)), py] : [px, Math.min(N - 1, Math.max(0, py + i))]
          sum += from[qy * N + qx] * bell[i + reach]
        }
        out[py * N + px] = sum / total
      }
    }
    return out
  }
  return { N, values: pass(pass(sharp, true), false) }
}

/** How alike two squinted glyphs are: 1 is the same drawing, 0 is nothing in common (the best of small shifts). */
export function likeness(a, b) {
  const N = a.N
  let best = -1
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      let [sa, sb, count] = [0, 0, 0]
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const [X, Y] = [x + dx, y + dy]
          if (X < 0 || Y < 0 || X >= N || Y >= N) continue
          sa += a.values[y * N + x]
          sb += b.values[Y * N + X]
          count++
        }
      }
      const [ma, mb] = [sa / count, sb / count]
      let [both, da, db] = [0, 0, 0]
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const [X, Y] = [x + dx, y + dy]
          if (X < 0 || Y < 0 || X >= N || Y >= N) continue
          const [u, v] = [a.values[y * N + x] - ma, b.values[Y * N + X] - mb]
          both += u * v
          da += u * u
          db += v * v
        }
      }
      best = Math.max(best, both / Math.sqrt(da * db + 1e-12))
    }
  }
  return best
}
