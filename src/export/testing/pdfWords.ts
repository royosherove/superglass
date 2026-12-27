import { inflated } from './pdfDrawn'

/*
 * A reader of the texts of a PDF as this app writes it: the objects of the file, the fonts that its pages name
 * and each text instruction of its pages, with its words read back by the table of its font. It reads the one
 * shape of file that the writer of PDF makes and throws at an instruction that it does not read.
 */

/** One text that a PDF writes. */
export interface WrittenText {
  /** Its words: read back by the table of its font (/ToUnicode), or its bytes where the font has no table. */
  words: string
  /** False where the text is written in the mode that paints nothing. */
  painted: boolean
  /** The size that its font is set to. */
  size: number
  /** The name of its font in the file (/BaseFont). */
  font: string
}

interface PdfObject {
  /** The dictionary of the object, as written. */
  head: string
  /** Its stream as text, inflated where it is deflated; null for an object without one. */
  stream: string | null
}

/** The objects of a PDF by their numbers. */
export function objectsOf(raw: string): Map<number, PdfObject> {
  const objects = new Map<number, PdfObject>()
  for (const found of raw.matchAll(/(?:^|\n)(\d+) 0 obj\r?\n/g)) {
    const from = (found.index ?? 0) + found[0].length
    const body = raw.slice(from, raw.indexOf('\nendobj', from))
    const at = body.search(/stream\r?\n/)
    if (at < 0) {
      objects.set(Number(found[1]), { head: body, stream: null })
      continue
    }
    const stream = body.slice(body.indexOf('\n', at) + 1, body.lastIndexOf('endstream'))
    objects.set(Number(found[1]), { head: body.slice(0, at), stream: inflated(stream) ?? stream })
  }
  return objects
}

/** The table of a font from the codes of a text to the signs that they stand for. */
function tableOf(cmap: string): Map<number, string> {
  const table = new Map<number, string>()
  for (const block of cmap.matchAll(/beginbfchar([^]*?)endbfchar/g)) {
    for (const pair of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) table.set(Number.parseInt(pair[1], 16), String.fromCodePoint(Number.parseInt(pair[2], 16)))
  }
  return table
}

interface PdfFont {
  name: string
  table: Map<number, string> | null
}

/** The fonts that the pages of a PDF name, by the names of their resources. */
function fontsOf(raw: string, objects: ReadonlyMap<number, PdfObject>): Map<string, PdfFont> {
  const fonts = new Map<string, PdfFont>()
  for (const named of raw.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
    const head = objects.get(Number(named[2]))?.head ?? ''
    const table = /\/ToUnicode (\d+) 0 R/.exec(head)
    fonts.set(named[1], { name: /\/BaseFont \/([^\s/]+)/.exec(head)?.[1] ?? '', table: table ? tableOf(objects.get(Number(table[1]))?.stream ?? '') : null })
  }
  return fonts
}

/** The names of the fonts that a PDF carries or names (/BaseFont), each once, in the order of the letters. */
export function fontNamesOf(raw: string): string[] {
  return [...new Set([...raw.matchAll(/\/BaseFont \/([^\s/]+)/g)].map((found) => found[1]))].sort()
}

/** A string of a PDF in round brackets, as the signs that it stands for. */
function unescaped(literal: string): string {
  const LETTERS: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }
  return literal.replace(/\\([0-7]{1,3}|[^])/g, (_, after: string) => (/^[0-7]/.test(after) ? String.fromCharCode(Number.parseInt(after, 8)) : (LETTERS[after] ?? after)))
}

/** What stands for a code that the table of its font does not hold. */
const NOT_IN_THE_TABLE = String.fromCharCode(0xfffd)

/** A string of a PDF in hex, as the signs that it stands for: four digits a sign by the table of its font, two a byte without one. */
function ofHex(hex: string, table: Map<number, string> | null): string {
  const digits = table ? 4 : 2
  let words = ''
  for (let at = 0; at < hex.length; at += digits) {
    const code = Number.parseInt(hex.slice(at, at + digits), 16)
    words += table ? (table.get(code) ?? NOT_IN_THE_TABLE) : String.fromCharCode(code)
  }
  return words
}

/** What a page says of its text at one place of its instructions. */
interface TextState {
  font: string
  size: number
  mode: number
}

const INSTRUCTION = /\/(F\d+) ([\d.]+) Tf\n|(\d) Tr\n|(?<=^|\n)([qQ])\n|<([0-9a-fA-F]*)> Tj\n|\(((?:\\[^]|[^\\()])*)\) Tj\n|(\] TJ\n)/g
/** The mode of a text that paints nothing of it. */
const UNPAINTED = 3

/** Every text that the pages of a PDF write, in the order of the file. */
export function textsOf(raw: string): WrittenText[] {
  const objects = objectsOf(raw)
  const fonts = fontsOf(raw, objects)
  const texts: WrittenText[] = []
  for (const { stream } of objects.values()) {
    if (stream === null || !/(^|\n)BT\n/.test(stream)) continue
    let state: TextState = { font: '', size: 0, mode: 0 }
    const kept: TextState[] = []
    for (const [, font, size, mode, keeps, hex, literal, array] of stream.matchAll(INSTRUCTION)) {
      if (array) throw new Error('A text is written as a list of pieces: this reader reads no such text.')
      if (font) state = { ...state, font, size: Number(size) }
      else if (mode) state = { ...state, mode: Number(mode) }
      else if (keeps === 'q') kept.push(state)
      else if (keeps === 'Q') state = kept.pop() ?? state
      else {
        const { name = '', table = null } = fonts.get(state.font) ?? {}
        texts.push({ words: hex !== undefined ? ofHex(hex, table) : unescaped(literal), painted: state.mode !== UNPAINTED, size: state.size, font: name })
      }
    }
  }
  return texts
}

/** The words of the texts of a PDF that are painted, or of those that are not, in the order of the file. */
export const wordsOf = (raw: string, painted: boolean): string[] => textsOf(raw).filter((text) => text.painted === painted).map((text) => text.words)
