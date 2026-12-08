import type { ArtElement, Artwork } from '../../art'
import { flattenElement } from '../../art/flatten'
import type { Point } from '../../art/flatten'
import { parseHex } from '../../model/colors'
import type { Color } from '../../model/types'
import { bytesToBase64 } from './fonts'

/**
 * Artwork as a picture, drawn without a browser.
 *
 * PowerPoint decks show artwork shapes as pictures, and the picture has to be a PNG (see `artPicture` in
 * pptx.ts). In a browser a canvas draws it. Decks are also built where there is no canvas (the command line,
 * the local server, tests), and there this small rasteriser does: artwork is only filled and stroked outlines
 * of flat colour, which a scanline fill covers completely.
 *
 * Everything the artwork format has is drawn: both fill rules, strokes with their joins and caps, element
 * opacity, and the body elements in the shape's own colour. Edges are anti-aliased.
 */

export interface RasterImage {
  width: number
  height: number
  /** RGBA, straight (not premultiplied) alpha, row by row from the top. */
  data: Uint8ClampedArray
}

/** Rows a pixel is sampled on. Along a row coverage is exact, so upright and slanted edges are smooth anyway. */
const SUBROWS = 4
/** SVG's default: a mitred corner sharper than this many half-widths is cut off square. */
const MITER_LIMIT = 4

interface Mask {
  x: number
  y: number
  width: number
  height: number
  /** Coverage 0..1 per pixel of the box. */
  data: Float32Array
}

/** Adds the stretch from `a` to `b` of one sample row (in pixels from the mask's left edge) to the mask. */
function addSpan(data: Float32Array, row: number, a: number, b: number, width: number, weight: number): void {
  const from = Math.max(0, a)
  const to = Math.min(width, b)
  if (to <= from) return
  const first = Math.floor(from)
  const last = Math.floor(to)
  if (first === last) {
    data[row + first] += (to - from) * weight
    return
  }
  data[row + first] += (first + 1 - from) * weight
  for (let i = first + 1; i < last; i++) data[row + i] += weight
  if (last < width) data[row + last] += (to - last) * weight
}

/**
 * How much of each pixel a set of closed polygons covers under a fill rule. Polygons are in pixels; the mask
 * is the part of their bounding box that lies on a picture of `width` × `height`. Null when nothing does.
 */
function coverage(polygons: readonly Point[][], rule: 'nonzero' | 'evenodd', width: number, height: number): Mask | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  // Edges as: x at the top end, change of x per unit of y, top y, bottom y, direction (+1 running down the page).
  const edges: Array<[number, number, number, number, number]> = []
  for (const polygon of polygons) {
    if (polygon.length < 3) continue
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i]
      const b = polygon[(i + 1) % polygon.length]
      minX = Math.min(minX, a.x)
      maxX = Math.max(maxX, a.x)
      minY = Math.min(minY, a.y)
      maxY = Math.max(maxY, a.y)
      if (a.y === b.y) continue
      const down = a.y < b.y
      const top = down ? a : b
      const bottom = down ? b : a
      edges.push([top.x, (bottom.x - top.x) / (bottom.y - top.y), top.y, bottom.y, down ? 1 : -1])
    }
  }
  const x0 = Math.max(0, Math.floor(minX))
  const y0 = Math.max(0, Math.floor(minY))
  const x1 = Math.min(width, Math.ceil(maxX))
  const y1 = Math.min(height, Math.ceil(maxY))
  if (edges.length === 0 || x1 <= x0 || y1 <= y0) return null

  const mask: Mask = { x: x0, y: y0, width: x1 - x0, height: y1 - y0, data: new Float32Array((x1 - x0) * (y1 - y0)) }
  edges.sort((a, b) => a[2] - b[2])
  let next = 0
  const active: Array<[number, number, number, number, number]> = []
  const xs: number[] = []
  const turns: number[] = []
  const weight = 1 / SUBROWS
  for (let sample = y0 * SUBROWS; sample < y1 * SUBROWS; sample++) {
    const y = (sample + 0.5) / SUBROWS
    while (next < edges.length && edges[next][2] <= y) active.push(edges[next++])
    // An edge counts from its top end up to, not including, its bottom end, so a corner is never counted twice.
    let kept = 0
    for (const edge of active) if (edge[3] > y) active[kept++] = edge
    active.length = kept
    if (kept < 2) continue

    // The crossings of this row, sorted by x as they are found (there are only a handful).
    xs.length = 0
    turns.length = 0
    for (const edge of active) {
      const x = edge[0] + (y - edge[2]) * edge[1]
      let at = xs.length
      while (at > 0 && xs[at - 1] > x) at--
      xs.splice(at, 0, x)
      turns.splice(at, 0, edge[4])
    }
    const row = (Math.floor(sample / SUBROWS) - y0) * mask.width
    let winding = 0
    for (let i = 0; i < xs.length - 1; i++) {
      winding += turns[i]
      const inside = rule === 'evenodd' ? (winding & 1) !== 0 : winding !== 0
      if (inside) addSpan(mask.data, row, xs[i] - x0, xs[i + 1] - x0, mask.width, weight)
    }
  }
  return mask
}

/** The polygon running clockwise on the page, so that pieces laid over each other add up under the non-zero rule. */
function clockwise(points: Point[]): Point[] {
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    area += a.x * b.y - b.x * a.y
  }
  return area < 0 ? points.reverse() : points
}

function disc(centre: Point, radius: number, sides: number): Point[] {
  const points: Point[] = []
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2
    points.push({ x: centre.x + Math.cos(a) * radius, y: centre.y + Math.sin(a) * radius })
  }
  return points
}

/**
 * The outline of a stroked line as polygons that overlap freely (a box along every segment, plus what its
 * joins and caps add), in the artwork's own units: scaled to the picture afterwards, a line keeps the look
 * it has in a stretched SVG.
 */
function strokeOutline(points: readonly Point[], closed: boolean, element: ArtElement, sides: number): Point[][] {
  const half = element.strokeWidth / 2
  const out: Point[][] = []
  const count = points.length
  if (count < 2 || half <= 0) return out

  // Unit directions of the segments; a closed line has one more, from the last point back to the first.
  const segments = closed ? count : count - 1
  const directions: Point[] = []
  for (let i = 0; i < segments; i++) {
    const a = points[i]
    const b = points[(i + 1) % count]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    directions.push(length > 1e-9 ? { x: (b.x - a.x) / length, y: (b.y - a.y) / length } : { x: 0, y: 0 })
  }

  for (let i = 0; i < segments; i++) {
    const d = directions[i]
    if (d.x === 0 && d.y === 0) continue
    let a = points[i]
    let b = points[(i + 1) % count]
    if (!closed && element.lineCap === 'square') {
      if (i === 0) a = { x: a.x - d.x * half, y: a.y - d.y * half }
      if (i === segments - 1) b = { x: b.x + d.x * half, y: b.y + d.y * half }
    }
    const nx = -d.y * half
    const ny = d.x * half
    out.push(
      clockwise([
        { x: a.x + nx, y: a.y + ny },
        { x: b.x + nx, y: b.y + ny },
        { x: b.x - nx, y: b.y - ny },
        { x: a.x - nx, y: a.y - ny },
      ]),
    )
  }

  for (let i = 0; i < count; i++) {
    const p = points[i]
    const end = !closed && (i === 0 || i === count - 1)
    if (end) {
      if (element.lineCap === 'round') out.push(disc(p, half, sides))
      continue
    }
    if (element.lineJoin === 'round') {
      out.push(disc(p, half, sides))
      continue
    }
    const before = directions[(i - 1 + segments) % segments]
    const after = directions[i % segments]
    const n0 = { x: -before.y * half, y: before.x * half }
    const n1 = { x: -after.y * half, y: after.x * half }
    // 1 + the cosine of the turn: 2 for a straight run, 0 for a line that doubles back on itself.
    const spread = 1 + (n0.x * n1.x + n0.y * n1.y) / (half * half)
    const mitred = element.lineJoin === 'miter' && spread > 1e-6 && Math.sqrt(2 / spread) <= MITER_LIMIT
    // Both sides get the piece: one of them is the corner, the other lies inside the line already.
    for (const side of [1, -1]) {
      const a = { x: p.x + n0.x * side, y: p.y + n0.y * side }
      const b = { x: p.x + n1.x * side, y: p.y + n1.y * side }
      if (mitred) {
        const tip = { x: p.x + ((n0.x + n1.x) / spread) * side, y: p.y + ((n0.y + n1.y) / spread) * side }
        out.push(clockwise([p, a, tip, b]))
      } else {
        out.push(clockwise([p, a, b]))
      }
    }
  }
  return out
}

function rgb(color: Color): [number, number, number] {
  const { r, g, b } = parseHex(color)
  return [r / 255, g / 255, b / 255]
}

/** Lays one element over the picture: its fill, its line over that, and the two together at its opacity. */
function paint(
  canvas: Float32Array,
  width: number,
  fill: { mask: Mask; color: Color } | null,
  stroke: { mask: Mask; color: Color } | null,
  opacity: number,
): void {
  const masks = [fill?.mask, stroke?.mask].filter((m): m is Mask => !!m)
  if (masks.length === 0 || opacity <= 0) return
  const x0 = Math.min(...masks.map((m) => m.x))
  const y0 = Math.min(...masks.map((m) => m.y))
  const x1 = Math.max(...masks.map((m) => m.x + m.width))
  const y1 = Math.max(...masks.map((m) => m.y + m.height))
  const at = (mask: Mask | undefined, x: number, y: number): number => {
    if (!mask || x < mask.x || y < mask.y || x >= mask.x + mask.width || y >= mask.y + mask.height) return 0
    return Math.min(1, mask.data[(y - mask.y) * mask.width + (x - mask.x)])
  }
  const [fr, fg, fb] = fill ? rgb(fill.color) : [0, 0, 0]
  const [sr, sg, sb] = stroke ? rgb(stroke.color) : [0, 0, 0]
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const line = at(stroke?.mask, x, y)
      const body = at(fill?.mask, x, y) * (1 - line)
      const alpha = (line + body) * opacity
      if (alpha <= 0) continue
      const i = (y * width + x) * 4
      const under = 1 - alpha
      canvas[i] = (sr * line + fr * body) * opacity + canvas[i] * under
      canvas[i + 1] = (sg * line + fg * body) * opacity + canvas[i + 1] * under
      canvas[i + 2] = (sb * line + fb * body) * opacity + canvas[i + 2] * under
      canvas[i + 3] = alpha + canvas[i + 3] * under
    }
  }
}

/**
 * Draws artwork as a picture `pixels` on its longer side, on a transparent ground, with its body elements in
 * `bodyFill` when given: the same picture a browser draws from `artSvg(art, { fill, size })`.
 */
export function rasteriseArtwork(art: Artwork, bodyFill: Color | undefined, pixels: number): RasterImage {
  const scale = Math.max(1, pixels) / Math.max(art.width, art.depth)
  const width = Math.max(1, Math.round(art.width * scale))
  const height = Math.max(1, Math.round(art.depth * scale))
  const sx = width / art.width
  const sy = height / art.depth
  const toPixels = (polygon: readonly Point[]): Point[] => polygon.map((p) => ({ x: p.x * sx, y: p.y * sy }))
  // Premultiplied while the elements are laid over each other.
  const canvas = new Float32Array(width * height * 4)

  for (const element of art.elements) {
    const rings = flattenElement(element.tag, element.geometry)
    let fill: { mask: Mask; color: Color } | null = null
    if (element.fill !== null) {
      // A filled outline that was left open is filled as if it were closed.
      const mask = coverage(rings.filter((r) => r.points.length >= 3).map((r) => toPixels(r.points)), element.fillRule, width, height)
      if (mask) fill = { mask, color: element.role === 'body' && bodyFill ? bodyFill : element.fill }
    }
    let stroke: { mask: Mask; color: Color } | null = null
    if (element.stroke !== null && element.strokeWidth > 0) {
      const radius = (element.strokeWidth / 2) * Math.max(sx, sy)
      const sides = Math.max(8, Math.min(40, Math.round(6 + radius * 1.5)))
      const outline = rings.flatMap((r) => strokeOutline(r.points, r.closed, element, sides)).map(toPixels)
      const mask = coverage(outline, 'nonzero', width, height)
      if (mask) stroke = { mask, color: element.stroke }
    }
    paint(canvas, width, fill, stroke, element.opacity)
  }

  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < canvas.length; i += 4) {
    const alpha = Math.min(1, canvas[i + 3])
    if (alpha <= 0) continue
    data[i] = Math.round((canvas[i] / alpha) * 255)
    data[i + 1] = Math.round((canvas[i + 1] / alpha) * 255)
    data[i + 2] = Math.round((canvas[i + 2] / alpha) * 255)
    data[i + 3] = Math.round(alpha * 255)
  }
  return { width, height, data }
}

/* ---------------------------------------------------------------------- PNG */

let crcTable: Uint32Array | null = null

function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      crcTable[n] = c >>> 0
    }
  }
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function adler32(bytes: Uint8Array): number {
  let a = 1
  let b = 0
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521
    b = (b + a) % 65521
  }
  return ((b << 16) | a) >>> 0
}

function joined(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function bigEndian(value: number): Uint8Array {
  return new Uint8Array([(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff])
}

/** The bytes as a zlib stream without compression: valid everywhere, for where there is no compressor. */
function zlibStored(bytes: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [new Uint8Array([0x78, 0x01])]
  const block = 0xffff
  for (let offset = 0; offset < bytes.length || offset === 0; offset += block) {
    const piece = bytes.subarray(offset, offset + block)
    const last = offset + block >= bytes.length
    parts.push(new Uint8Array([last ? 1 : 0, piece.length & 0xff, piece.length >>> 8, ~piece.length & 0xff, (~piece.length >>> 8) & 0xff]), piece)
  }
  parts.push(bigEndian(adler32(bytes)))
  return joined(parts)
}

async function zlib(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') return zlibStored(bytes)
  try {
    const stream = new CompressionStream('deflate')
    const writer = stream.writable.getWriter()
    // The writes settle as the reader below drains the stream; a failure surfaces through the reader.
    void writer.write(bytes as BufferSource).catch(() => undefined)
    void writer.close().catch(() => undefined)
    const reader = stream.readable.getReader()
    const chunks: Uint8Array[] = []
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value as Uint8Array)
    }
    return joined(chunks)
  } catch {
    return zlibStored(bytes)
  }
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = joined([Uint8Array.from(type, (ch) => ch.charCodeAt(0)), data])
  return joined([bigEndian(data.length), body, bigEndian(crc32(body))])
}

/** The picture as a PNG file (8-bit RGBA). */
export async function encodePng(image: RasterImage): Promise<Uint8Array> {
  const { width, height, data } = image
  const stride = width * 4
  // Every row starts with its filter type; 0 leaves the bytes as they are, which flat colour compresses well as.
  const rows = new Uint8Array((stride + 1) * height)
  for (let y = 0; y < height; y++) rows.set(data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1)
  const header = joined([bigEndian(width), bigEndian(height), new Uint8Array([8, 6, 0, 0, 0])])
  return joined([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', await zlib(rows)),
    chunk('IEND', new Uint8Array(0)),
  ])
}

/** Artwork as a `data:image/png` URL, `pixels` on its longer side, drawn here rather than by a browser. */
export async function artworkPngUrl(art: Artwork, bodyFill: Color | undefined, pixels: number): Promise<string> {
  return `data:image/png;base64,${bytesToBase64(await encodePng(rasteriseArtwork(art, bodyFill, pixels)))}`
}
