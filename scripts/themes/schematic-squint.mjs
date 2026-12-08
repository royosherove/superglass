#!/usr/bin/env node
// Schematic: how far each picture is from the one it is most easily taken for.
//
//   node scripts/themes/schematic-squint.mjs            the pack's pictures in builtin/schematic/iconSet/
//   node scripts/themes/schematic-squint.mjs <folder>   any folder of pictures
//
// Every picture is drawn twice, as the stage shows it at 40% zoom (ZOOM) and 32 px on its longer side as the
// rail and the pick list show it (ICON), on paper and on the navy, from what the app's own parser and relief
// make of the file. Each drawing is blurred by 2 px (the squint) and two drawings are as far apart as their
// pixels are in OKLab, times 100, on average over the cell. Read the order, not the decimals: 0 is one picture,
// under about 0.3 the eye needs the name, the median of the pack is about 0.9.
//
// No browser: the drawing is done here (fills by scan line, lines by their distance), so the generator can
// refuse a pack by the same measure (scripts/themes/schematic.mjs imports `squint` and `apart`).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** The two ways a picture is looked at: pixels to a unit (or pixels on the longer side), and the cell it is drawn in. */
export const ZOOM = { name: '40% zoom', scale: 0.4, cell: [88, 64] }
export const ICON = { name: '32 px', side: 32, cell: [40, 40] }
/** What the app draws on (BACKGROUNDS in src/model/defaults.ts). */
export const GROUNDS = { paper: '#f3f5f9', navy: '#0f2440' }
/** A fill is sampled on this many lines to a pixel row. */
const SUB_ROWS = 4
/** The squint: every pixel becomes the mean of the square this far around it. */
const BLUR = 2

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const rgbOf = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)

/** How much of each pixel a set of rings covers (even-odd: a ring inside another is a hole). */
function filled(rings, W, H) {
  const mask = new Float32Array(W * H)
  for (let row = 0; row < H; row++) {
    for (let k = 0; k < SUB_ROWS; k++) {
      const y = row + (k + 0.5) / SUB_ROWS
      const cuts = []
      for (const ring of rings) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [[ax, ay], [bx, by]] = [ring[i], ring[j]]
          if (ay > y !== by > y) cuts.push(ax + ((y - ay) * (bx - ax)) / (by - ay))
        }
      }
      cuts.sort((a, b) => a - b)
      for (let c = 0; c + 1 < cuts.length; c += 2) {
        const [from, to] = [clamp(cuts[c], 0, W), clamp(cuts[c + 1], 0, W)]
        for (let x = Math.floor(from); x < Math.ceil(to); x++) mask[row * W + x] += (Math.min(to, x + 1) - Math.max(from, x)) / SUB_ROWS
      }
    }
  }
  return mask
}

/** How much of each pixel a line `width` wide covers: by the distance from the pixel's middle to the line's middle. */
function stroked(lines, width, W, H) {
  const mask = new Float32Array(W * H)
  const half = width / 2
  for (const { points, closed } of lines) {
    for (let i = 0; i + 1 < points.length + (closed ? 1 : 0); i++) {
      const [[ax, ay], [bx, by]] = [points[i], points[(i + 1) % points.length]]
      const [vx, vy] = [bx - ax, by - ay]
      const long = vx * vx + vy * vy || 1
      const [x0, x1] = [Math.max(0, Math.floor(Math.min(ax, bx) - half - 1)), Math.min(W - 1, Math.ceil(Math.max(ax, bx) + half + 1))]
      const [y0, y1] = [Math.max(0, Math.floor(Math.min(ay, by) - half - 1)), Math.min(H - 1, Math.ceil(Math.max(ay, by) + half + 1))]
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const [px, py] = [x + 0.5 - ax, y + 0.5 - ay]
          const t = clamp((px * vx + py * vy) / long, 0, 1)
          const cover = clamp(half + 0.5 - Math.hypot(px - vx * t, py - vy * t), 0, 1)
          if (cover > mask[y * W + x]) mask[y * W + x] = cover
        }
      }
    }
  }
  return mask
}

/**
 * One picture (the app's relief of it, built at the artwork's own size) drawn for a way of looking: what is
 * laid down, back to front, as [mask, colour] pairs.
 */
function laid(relief, artwork, view) {
  const [W, H] = view.cell
  const scale = view.scale ?? view.side / Math.max(artwork.width, artwork.depth)
  const at = (p) => [p.x * scale + W / 2, p.z * scale + H / 2]
  const coats = []
  for (const layer of relief.layers) {
    const rings = layer.regions.flatMap((region) => [region.outer, ...region.holes].map((ring) => ring.map(at)))
    coats.push([filled(rings, W, H), layer.color])
    if (layer.outline) {
      const lines = layer.regions.flatMap((region) => [region.outer, ...region.holes].map((ring) => ({ points: ring.map(at), closed: true })))
      coats.push([stroked(lines, layer.outline.width * scale, W, H), layer.outline.color])
    }
  }
  for (const mark of relief.marks) {
    coats.push([stroked(mark.lines.map((line) => ({ points: line.points.map(at), closed: line.closed })), mark.width * scale, W, H), mark.color])
  }
  return coats
}

/** The coats on a ground, blurred, as OKLab: three numbers a pixel. */
function seen(coats, ground, [W, H]) {
  const image = new Float32Array(W * H * 3)
  const paper = rgbOf(ground)
  for (let i = 0; i < W * H; i++) image.set(paper, i * 3)
  for (const [mask, colour] of coats) {
    const rgb = rgbOf(colour)
    for (let i = 0; i < W * H; i++) {
      const a = Math.min(1, mask[i])
      if (a <= 0) continue
      for (let k = 0; k < 3; k++) image[i * 3 + k] += (rgb[k] - image[i * 3 + k]) * a
    }
  }
  const lab = new Float32Array(W * H * 3)
  for (let i = 0; i < W * H; i++) {
    const [R, G, B] = [toLinear(image[i * 3]), toLinear(image[i * 3 + 1]), toLinear(image[i * 3 + 2])]
    const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
    const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
    const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
    lab[i * 3] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
    lab[i * 3 + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
    lab[i * 3 + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  }
  const out = new Float32Array(lab.length)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const sum = [0, 0, 0]
      let n = 0
      for (let yy = Math.max(0, y - BLUR); yy <= Math.min(H - 1, y + BLUR); yy++) {
        for (let xx = Math.max(0, x - BLUR); xx <= Math.min(W - 1, x + BLUR); xx++) {
          for (let k = 0; k < 3; k++) sum[k] += lab[(yy * W + xx) * 3 + k]
          n++
        }
      }
      for (let k = 0; k < 3; k++) out[(y * W + x) * 3 + k] = sum[k] / n
    }
  }
  return out
}

/** A picture as the squinting eye has it: for each way of looking and each ground, its blurred drawing. */
export function squint(relief, artwork) {
  const out = {}
  for (const [name, view] of Object.entries({ zoom: ZOOM, icon: ICON })) {
    const coats = laid(relief, artwork, view)
    out[name] = Object.fromEntries(Object.entries(GROUNDS).map(([ground, colour]) => [ground, seen(coats, colour, view.cell)]))
  }
  return out
}

/** How far apart two blurred drawings are: the mean distance of their pixels in OKLab, times 100. */
export function apart(a, b) {
  let sum = 0
  for (let i = 0; i < a.length; i += 3) sum += Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2])
  return (sum / (a.length / 3)) * 100
}

/** How far apart two pictures are for a way of looking: on the ground where they are nearer. */
export function apartIn(a, b, view) {
  return Math.min(...Object.keys(GROUNDS).map((ground) => apart(a[view][ground], b[view][ground])))
}

/** Every picture's nearest neighbour for a way of looking, nearest first: [{ id, to, by }]. `same` (two ids) says which pairs are left out. */
export function nearest(items, view, same = () => false) {
  const out = []
  for (const a of items) {
    let best = { id: a.id, to: null, by: Infinity }
    for (const b of items) {
      if (a === b || same(a.id, b.id)) continue
      const by = apartIn(a.seen, b.seen, view)
      if (by < best.by) best = { id: a.id, to: b.id, by }
    }
    out.push(best)
  }
  return out.sort((a, b) => a.by - b.by)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const folder = path.resolve(process.argv[2] ?? path.join(root, 'builtin/schematic/iconSet'))
  const { loadArt } = await import('../lib/art.mjs')
  const art = await loadArt()
  const items = []
  /** Files with the same bytes are one picture: the first stands for the rest. (Schematic has none: a pack that has them is told so.) */
  const same = new Map()
  for (const file of fs.readdirSync(folder).filter((name) => name.endsWith('.svg')).sort()) {
    const text = fs.readFileSync(path.join(folder, file), 'utf8')
    const id = file.replace(/\.svg$/, '')
    if (same.has(text)) {
      same.get(text).push(id)
      continue
    }
    same.set(text, [id])
    const { artwork, problems } = art.parse.parseArtwork(text)
    if (!artwork || problems.length) throw new Error(`${file} is not artwork: ${problems.join('; ')}`)
    const relief = art.relief.buildRelief(artwork, { width: artwork.width, depth: artwork.depth, height: artwork.height })
    items.push({ id, seen: squint(relief, artwork) })
  }
  await art.close()
  const groups = [...same.values()].filter((ids) => ids.length > 1)
  console.log(`${[...same.values()].flat().length} files of ${path.relative(root, folder)}, ${items.length} pictures`)
  for (const ids of groups) console.log(`  one picture: ${ids.join(', ')}`)
  for (const [view, { name }] of Object.entries({ zoom: ZOOM, icon: ICON })) {
    const list = nearest(items, view)
    const pairs = new Map()
    for (const { id, to, by } of list) pairs.set([id, to].sort().join(' ~ '), by)
    console.log(`\n${name}: nearest neighbour least ${list[0].by.toFixed(2)}, median ${list[Math.floor(list.length / 2)].by.toFixed(2)}; the closest pairs:`)
    for (const [pair, by] of [...pairs].slice(0, 16)) console.log(`  ${by.toFixed(2).padStart(5)}  ${pair}`)
  }
}
