import { brotliDecompressSync, deflateSync } from 'node:zlib'

/**
 * A font of a `.woff2` file as a `.woff` file, with every table of it: the outlines, the measures and the
 * hints. A page draws the two alike, letter by letter and pixel by pixel. The words in 3D are drawn by a reader
 * that knows `.woff` and not `.woff2`; so one file serves the page and the stage, and the viewer carries it once.
 *
 * It runs while the viewer is built. It follows the two formats of the W3C ("WOFF File Format 1.0" and "2.0") as
 * far as a font of outlines goes, and throws at a table that is packed in a way that it does not know.
 */

/** The names that a `.woff2` file says by a number, in the order of the format. */
const NUMBERED =
  'cmap,head,hhea,hmtx,maxp,name,OS/2,post,cvt ,fpgm,glyf,loca,prep,CFF ,VORG,EBDT,EBLC,gasp,hdmx,kern,LTSH,PCLT,VDMX,vhea,vmtx,BASE,GDEF,GPOS,GSUB,EBSC,JSTF,MATH,CBDT,CBLC,COLR,CPAL,SVG ,sbix,acnt,avar,bdat,bloc,bsln,cvar,fdsc,feat,fmtx,fvar,gvar,hsty,just,lcar,mort,morx,opbd,prop,trak,Zapf,Silf,Glat,Gloc,Feat,Sill'.split(',')
const NAMED_IN_LETTERS = 63

/** The tables of a font by their names, each as a `.ttf` file has it. */
type Tables = Map<string, Buffer>

/** Reads a run of bytes from its start to its end. */
class Stream {
  private at = 0
  private readonly bytes: Buffer
  constructor(bytes: Buffer) {
    this.bytes = bytes
  }
  take(length: number): Buffer {
    if (this.at + length > this.bytes.length) throw new Error('The font file ends too early.')
    this.at += length
    return this.bytes.subarray(this.at - length, this.at)
  }
  u8 = (): number => this.take(1)[0]
  u16 = (): number => this.take(2).readUInt16BE()
  i16 = (): number => this.take(2).readInt16BE()
  u32 = (): number => this.take(4).readUInt32BE()
  /** A length in seven bits a byte. */
  base128(): number {
    let value = 0
    for (let byte = 0x80; byte & 0x80; ) {
      byte = this.u8()
      value = value * 128 + (byte & 0x7f)
    }
    return value
  }
  /** A small number in one byte, a larger one in two or three. */
  short255(): number {
    const code = this.u8()
    if (code === 253) return this.u16()
    if (code === 255) return this.u8() + 253
    return code === 254 ? this.u8() + 506 : code
  }
}

const u16 = (...values: readonly number[]): Buffer => {
  const out = Buffer.alloc(values.length * 2)
  values.forEach((value, i) => out.writeUInt16BE(value & 0xffff, i * 2))
  return out
}
const u32 = (...values: readonly number[]): Buffer => {
  const out = Buffer.alloc(values.length * 4)
  values.forEach((value, i) => out.writeUInt32BE(value >>> 0, i * 4))
  return out
}
/** A table with zeros behind it up to the next four bytes. */
const padded = (bytes: Buffer): Buffer => Buffer.concat([bytes, Buffer.alloc(-bytes.length & 3)])

/** How far a point lies from the one before it, by its flag and the bytes that follow: the 128 forms of the format. */
function stepOf(flag: number, coordinates: Stream): readonly [dx: number, dy: number] {
  const signed = (length: number, sign: number): number => (sign & 1 ? length : -length)
  if (flag < 10) return [0, signed(((flag & 14) << 7) + coordinates.u8(), flag)]
  if (flag < 20) return [signed((((flag - 10) & 14) << 7) + coordinates.u8(), flag), 0]
  if (flag < 84) {
    const form = flag - 20
    const both = coordinates.u8()
    return [signed(1 + (form & 0x30) + (both >> 4), flag), signed(1 + ((form & 0x0c) << 2) + (both & 0x0f), flag >> 1)]
  }
  if (flag < 120) {
    const form = flag - 84
    const [x, y] = coordinates.take(2)
    return [signed(1 + (Math.trunc(form / 12) << 8) + x, flag), signed(1 + (((form % 12) >> 2) << 8) + y, flag >> 1)]
  }
  if (flag < 124) {
    const [first, middle, last] = coordinates.take(3)
    return [signed((first << 4) + (middle >> 4), flag), signed(((middle & 0x0f) << 8) + last, flag >> 1)]
  }
  const [x1, x2, y1, y2] = coordinates.take(4)
  return [signed((x1 << 8) + x2, flag), signed((y1 << 8) + y2, flag >> 1)]
}

const ON_THE_LINE = 1
/** One coordinate of a point as a `.ttf` file writes it: the bits of its flag, and its bytes. */
function coordinate(step: number, isShort: number, isSameOrPositive: number): { bits: number; bytes: Buffer } {
  if (step === 0) return { bits: isSameOrPositive, bytes: Buffer.alloc(0) }
  if (Math.abs(step) < 256) return { bits: isShort | (step > 0 ? isSameOrPositive : 0), bytes: Buffer.of(Math.abs(step)) }
  return { bits: 0, bytes: u16(step) }
}

/** What the outlines of a `.woff2` file are read from: one run of bytes for each kind of number. */
type Outlines = Record<'contours' | 'points' | 'flags' | 'coordinates' | 'composites' | 'boxes' | 'hints', Stream>

/** A letter of outlines of its own. `box` is the one that the file says; without it the box is that of the points. */
function simpleGlyph(contours: number, from: Outlines, box: Buffer | undefined): Buffer {
  const ends: number[] = []
  for (let i = 0, points = 0; i < contours; i++) ends.push((points += from.points.short255()) - 1)
  const flags: number[] = []
  const xs: Buffer[] = []
  const ys: Buffer[] = []
  const reach = { left: Infinity, low: Infinity, right: -Infinity, high: -Infinity }
  for (let i = 0, x = 0, y = 0; i <= ends[contours - 1]; i++) {
    const flag = from.flags.u8()
    const [dx, dy] = stepOf(flag & 0x7f, from.coordinates)
    x += dx
    y += dy
    reach.left = Math.min(reach.left, x)
    reach.low = Math.min(reach.low, y)
    reach.right = Math.max(reach.right, x)
    reach.high = Math.max(reach.high, y)
    const across = coordinate(dx, 0x02, 0x10)
    const up = coordinate(dy, 0x04, 0x20)
    flags.push((flag & 0x80 ? 0 : ON_THE_LINE) | across.bits | up.bits)
    xs.push(across.bytes)
    ys.push(up.bytes)
  }
  const hints = from.hints.take(from.coordinates.short255())
  return Buffer.concat([u16(contours), box ?? u16(reach.left, reach.low, reach.right, reach.high), u16(...ends), u16(hints.length), hints, Buffer.from(flags), ...xs, ...ys])
}

/** A letter made of others: its parts stand in the file as a `.ttf` file has them. */
function compositeGlyph(from: Outlines, box: Buffer | undefined): Buffer {
  if (box === undefined) throw new Error('A letter made of others says no box.')
  const parts: Buffer[] = []
  let hasHints = false
  for (let more = true; more; ) {
    const flags = from.composites.u16()
    const scale = flags & 0x08 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0
    parts.push(u16(flags), from.composites.take(2 + (flags & 0x01 ? 4 : 2) + scale))
    hasHints ||= (flags & 0x100) !== 0
    more = (flags & 0x20) !== 0
  }
  const hints = hasHints ? from.hints.take(from.coordinates.short255()) : undefined
  return Buffer.concat([u16(-1), box, ...parts, ...(hints ? [u16(hints.length), hints] : [])])
}

/** The outlines and the table of their places, as a `.ttf` file has them. */
function outlinesOf(turned: Buffer): { glyf: Buffer; loca: Buffer } {
  const head = new Stream(turned)
  head.u16()
  const options = head.u16()
  const glyphs = head.u16()
  const longPlaces = head.u16() === 1
  if (options !== 0) throw new Error('The outlines of the font are packed with an option that is not read here.')
  const lengths = Array.from({ length: 7 }, () => head.u32())
  const [contours, points, flags, coordinates, composites, boxes, hints] = lengths.map((length) => new Stream(head.take(length)))
  const from: Outlines = { contours, points, flags, coordinates, composites, boxes, hints }
  const saysABox = boxes.take(((glyphs + 31) >> 5) * 4)
  const places = [0]
  const letters: Buffer[] = []
  for (let i = 0; i < glyphs; i++) {
    const count = contours.i16()
    const box = saysABox[i >> 3] & (0x80 >> (i & 7)) ? boxes.take(8) : undefined
    const letter = count === 0 ? Buffer.alloc(0) : padded(count > 0 ? simpleGlyph(count, from, box) : compositeGlyph(from, box))
    letters.push(letter)
    places.push(places[i] + letter.length)
  }
  return { glyf: Buffer.concat(letters), loca: longPlaces ? u32(...places) : u16(...places.map((place) => place / 2)) }
}

/** The kind of the font and its tables. */
function tablesOf(file: Buffer): { flavour: number; tables: Tables } {
  const head = new Stream(file)
  if (head.take(4).toString('latin1') !== 'wOF2') throw new Error('The font is no .woff2 file.')
  const flavour = head.u32()
  head.u32()
  const count = head.u16()
  head.take(6)
  const packed = head.u32()
  head.take(24)
  const listed = Array.from({ length: count }, () => {
    const flags = head.u8()
    const name = (flags & 63) === NAMED_IN_LETTERS ? head.take(4).toString('latin1') : NUMBERED[flags & 63]
    const whole = head.base128()
    // The first way is the one that nearly every file goes: the outlines turned for packing, each other table as it is.
    if (flags >> 6 !== 0) throw new Error(`The table ${name} of the font is packed in a way that is not read here.`)
    return { name, length: name === 'glyf' || name === 'loca' ? head.base128() : whole }
  })
  const data = new Stream(brotliDecompressSync(head.take(packed)))
  const tables: Tables = new Map(listed.map(({ name, length }) => [name, data.take(length)]))
  const turned = tables.get('glyf')
  if (turned) for (const [name, table] of Object.entries(outlinesOf(turned))) tables.set(name, table)
  return { flavour, tables }
}

/** The sum that a font file keeps of a table. */
function sumOf(table: Buffer): number {
  const whole = padded(table)
  let sum = 0
  for (let at = 0; at < whole.length; at += 4) sum = (sum + whole.readUInt32BE(at)) >>> 0
  return sum
}

/** The bytes of a `.woff2` file as those of a `.woff` file of the same font. */
export function woffOfWoff2(file: Buffer): Buffer {
  const { flavour, tables } = tablesOf(file)
  const byName = [...tables].sort(([a], [b]) => (a < b ? -1 : 1))
  let at = 44 + byName.length * 20
  const rows: Buffer[] = []
  const bodies: Buffer[] = []
  for (const [name, table] of byName) {
    const packed = deflateSync(table, { level: 9 })
    const body = packed.length < table.length ? packed : table
    rows.push(Buffer.from(name, 'latin1'), u32(at, body.length, table.length, sumOf(table)))
    bodies.push(padded(body))
    at += padded(body).length
  }
  const unpacked = 12 + byName.length * 16 + byName.reduce((sum, [, table]) => sum + padded(table).length, 0)
  // The version of the font and the places of what the file does not bring (more words about it) are left at none.
  return Buffer.concat([Buffer.from('wOFF', 'latin1'), u32(flavour, at), u16(byName.length, 0), u32(unpacked, 0, 0, 0, 0, 0, 0), ...rows, ...bodies])
}
