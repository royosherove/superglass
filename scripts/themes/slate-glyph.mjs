// A lucide icon as the Slate generator (scripts/themes/slate.mjs) draws it: one path, GLYPH units across, placed
// with no transform (the artwork format has none), and what it measures. Reads node_modules/lucide-react only.
// The icons are the lucide set's (ISC License, © Lucide Contributors), which the app depends on.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { commands, flatten, inkOf, squinted } from './slate-measure.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const LUCIDE = path.join(ROOT, 'node_modules/lucide-react/dist/esm/icons')

export const LINE = 4 // the one line weight: the edge and every glyph
export const GLYPH = 48 // the one glyph size: lucide's 24 grid, doubled, so its own line weight is LINE

/** A lucide icon drawn upwards that must read the way a diagram flows: turned a quarter clockwise. */
const TURNED = new Set(['split', 'merge'])

const n = (v) => Number(v.toFixed(2)).toString()

/** Path data scaled by `s` and moved to (ox, oy). */
function placed(d, s, ox, oy) {
  return commands(d)
    .map(({ cmd, args }, index) => {
      if (index === 0 && cmd === 'm') cmd = 'M' // a path starts where it says, whatever was drawn before it
      const kind = cmd.toUpperCase()
      const abs = cmd === kind
      const X = (v) => (abs ? ox + s * v : s * v)
      const Y = (v) => (abs ? oy + s * v : s * v)
      if (kind === 'Z') return 'Z'
      if (kind === 'H') return cmd + n(X(args[0]))
      if (kind === 'V') return cmd + n(Y(args[0]))
      if (kind === 'A') return cmd + [n(s * args[0]), n(s * args[1]), args[2], args[3], args[4], n(X(args[5])), n(Y(args[6]))].join(' ')
      return cmd + args.map((v, k) => n(k % 2 === 0 ? X(v) : Y(v))).join(' ')
    })
    .join('')
}

/** Path data on lucide's 24 grid, turned a quarter clockwise about the middle of the grid. */
function quarterTurn(d) {
  return commands(d)
    .map(({ cmd, args }, index) => {
      if (index === 0 && cmd === 'm') cmd = 'M'
      const kind = cmd.toUpperCase()
      const abs = cmd === kind
      const P = (x, y) => (abs ? [24 - y, x] : [-y, x])
      if (kind === 'Z') return 'Z'
      if (kind === 'H') return (abs ? 'V' : 'v') + args[0]
      if (kind === 'V') return (abs ? 'H' : 'h') + (abs ? 24 - args[0] : -args[0])
      if (kind === 'A') return cmd + [args[0], args[1], args[2] + 90, args[3], args[4], ...P(args[5], args[6])].join(' ')
      const out = []
      for (let k = 0; k < args.length; k += 2) out.push(...P(args[k], args[k + 1]))
      return cmd + out.join(' ')
    })
    .join('')
}

/** One element of a lucide icon as path data on its own 24 grid. */
function asPath(tag, a) {
  const v = (name) => Number(a[name] ?? 0)
  if (tag === 'path') return a.d
  if (tag === 'line') return `M${v('x1')} ${v('y1')}L${v('x2')} ${v('y2')}`
  if (tag === 'polyline' || tag === 'polygon') {
    const p = String(a.points).trim().split(/[\s,]+/)
    let d = `M${p[0]} ${p[1]}`
    for (let k = 2; k + 1 < p.length; k += 2) d += `L${p[k]} ${p[k + 1]}`
    return tag === 'polygon' ? `${d}Z` : d
  }
  if (tag === 'circle' || tag === 'ellipse') {
    const [cx, cy] = [v('cx'), v('cy')]
    const [rx, ry] = tag === 'circle' ? [v('r'), v('r')] : [v('rx'), v('ry')]
    return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`
  }
  if (tag === 'rect') {
    const [x, y, w, h] = [v('x'), v('y'), v('width'), v('height')]
    const rx = Math.min(a.rx !== undefined ? v('rx') : v('ry'), w / 2)
    const ry = Math.min(a.ry !== undefined ? v('ry') : rx, h / 2)
    if (!(rx > 0 && ry > 0)) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`
    const arc = (px, py) => `A${rx} ${ry} 0 0 1 ${px} ${py}`
    return `M${x + rx} ${y}H${x + w - rx}${arc(x + w, y + ry)}V${y + h - ry}${arc(x + w - rx, y + h)}H${x + rx}${arc(x, y + h - ry)}V${y + ry}${arc(x + rx, y)}Z`
  }
  throw new Error(`a lucide icon has a <${tag}>, which this script cannot place`)
}

const known = new Map()

/**
 * A lucide icon by name:
 *   at(cx, cy)  its path data, GLYPH units across, centred there
 *   strokes     the lines a pen would draw, centred on (0, 0)
 *   ink         the length of its line and the box the middle of its line takes, centred on (0, 0)
 *   squint      what the eye has of it at 40% (for `likeness` of slate-measure.mjs)
 * Throws when lucide has no such icon, or the name is only another icon's old name.
 */
export async function glyph(name) {
  if (known.has(name)) return known.get(name)
  const file = path.join(LUCIDE, `${name}.mjs`)
  if (!fs.existsSync(file)) throw new Error(`lucide has no icon called "${name}"`)
  const nodes = (await import(pathToFileURL(file).href)).__iconData?.node
  if (!Array.isArray(nodes) || nodes.length === 0) throw new Error(`lucide's "${name}" does not load as icon data (another icon's old name?): use its real name`)
  const turned = (d) => (TURNED.has(name) ? quarterTurn(d) : d)
  const at = (cx, cy) => nodes.map(([tag, attrs]) => placed(turned(asPath(tag, attrs)), GLYPH / 24, cx - GLYPH / 2, cy - GLYPH / 2)).join('')
  const strokes = flatten(at(0, 0))
  const made = { name, at, strokes, ink: inkOf(strokes), squint: squinted(strokes, LINE) }
  known.set(name, made)
  return made
}
