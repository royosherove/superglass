import { LABEL_FONT_NAME, LABEL_WEIGHT_BOLD, LABEL_WEIGHT_REGULAR } from '../text'

/**
 * The label font for exports that carry their own copy of it: `@font-face` rules for a self-contained SVG,
 * TrueType data for the PDF.
 */

export type FontCut = 'regular' | 'bold' | 'italic' | 'boldItalic'

/** WOFF data URL per cut. */
export type LabelFonts = Readonly<Record<FontCut, string>>

export const FONT_CUTS: readonly FontCut[] = ['regular', 'bold', 'italic', 'boldItalic']

export function cutOf(bold: boolean, italic: boolean): FontCut {
  if (bold) return italic ? 'boldItalic' : 'bold'
  return italic ? 'italic' : 'regular'
}

let loaded: LabelFonts | null = null
let loading: Promise<LabelFonts> | null = null

/** Loads the font files (once; later calls share the result). */
export function loadLabelFonts(): Promise<LabelFonts> {
  loading ??= import('./fontData').then((module) => {
    loaded = module.LABEL_FONT_DATA
    return loaded
  })
  return loading
}

/** The font files when `loadLabelFonts()` has finished, else null. */
export function loadedLabelFonts(): LabelFonts | null {
  return loaded
}

/** `@font-face` rules that make an SVG carry the label font inside itself. */
export function fontFaceCss(fonts: LabelFonts, cuts: Iterable<FontCut>): string {
  const rules: string[] = []
  for (const cut of new Set(cuts)) {
    const italic = cut === 'italic' || cut === 'boldItalic'
    const weight = cut === 'bold' || cut === 'boldItalic' ? LABEL_WEIGHT_BOLD : LABEL_WEIGHT_REGULAR
    rules.push(
      `@font-face{font-family:"${LABEL_FONT_NAME}";font-style:${italic ? 'italic' : 'normal'};font-weight:${weight};` +
        `src:url(${fonts[cut]}) format("woff")}`,
    )
  }
  return rules.join('\n')
}

/** The bytes of a base64 data URL. */
export function dataUrlBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',')
  const binary = atob(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(binary)
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new Error('This environment cannot decompress font data')
  const stream = new DecompressionStream('deflate')
  const writer = stream.writable.getWriter()
  // The writes settle as the reader below drains the stream; a failure surfaces through the reader.
  void writer.write(data as BufferSource).catch(() => undefined)
  void writer.close().catch(() => undefined)
  const reader = stream.readable.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value as Uint8Array)
    size += value.length
  }
  const out = new Uint8Array(size)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

const WOFF_SIGNATURE = 0x774f4646 // "wOFF"

/**
 * Unwraps a WOFF file into the TrueType / OpenType file inside it (jsPDF embeds TrueType only).
 * WOFF is the original font with each table compressed separately, so this just inflates the tables and
 * writes them back out behind a plain sfnt directory.
 */
export async function woffToSfnt(woff: Uint8Array): Promise<Uint8Array> {
  const view = new DataView(woff.buffer, woff.byteOffset, woff.byteLength)
  if (woff.byteLength < 44 || view.getUint32(0) !== WOFF_SIGNATURE) throw new Error('Not a WOFF font')
  const flavor = view.getUint32(4)
  const count = view.getUint16(12)
  const tables: Array<{ tag: number; checksum: number; data: Uint8Array }> = []
  for (let i = 0; i < count; i++) {
    const entry = 44 + i * 20
    const offset = view.getUint32(entry + 4)
    const compressedLength = view.getUint32(entry + 8)
    const length = view.getUint32(entry + 12)
    const raw = woff.subarray(offset, offset + compressedLength)
    const data = compressedLength < length ? await inflate(raw) : raw
    if (data.length !== length) throw new Error('Corrupt WOFF font')
    tables.push({ tag: view.getUint32(entry), checksum: view.getUint32(entry + 16), data })
  }

  const pad = (n: number) => (n + 3) & ~3
  const directory = 12 + count * 16
  const out = new Uint8Array(directory + tables.reduce((sum, t) => sum + pad(t.data.length), 0))
  const o = new DataView(out.buffer)
  const power = Math.floor(Math.log2(count))
  o.setUint32(0, flavor)
  o.setUint16(4, count)
  o.setUint16(6, 2 ** power * 16)
  o.setUint16(8, power)
  o.setUint16(10, count * 16 - 2 ** power * 16)
  let offset = directory
  tables.forEach((table, i) => {
    const record = 12 + i * 16
    o.setUint32(record, table.tag)
    o.setUint32(record + 4, table.checksum)
    o.setUint32(record + 8, offset)
    o.setUint32(record + 12, table.data.length)
    out.set(table.data, offset)
    offset += pad(table.data.length)
  })
  return out
}
