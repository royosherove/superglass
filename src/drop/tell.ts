/**
 * What a file is, told by what is in it: its first bytes and its size in, one word out, nothing of the page. THE ONE
 * TELLER: a file let go on the stage and a file an agent names by its path are both asked here, so that a file is
 * the same thing by every road. A name's ending only breaks a tie: it speaks where the bytes do not.
 */
import { FIRST_ELEMENT } from '../drawio/firstElement'
import { headKind } from '../factory/traces/tell'
import { marksPattern } from '../model/formatMarks'
import { svgIsFirst } from './svgFirst'

/** How many of a file's first bytes the teller looks at. */
export const TELL_BYTES = 1024

/** The forms of a 3D model that are told: each of them is read (`plan.ts`). */
export type ModelForm = 'glb' | 'gltf' | 'stl' | 'obj' | '3mf' | 'ply' | 'amf'

/** The forms of a CAD file that are told. Superglass draws none of them: such a file is kept as a file, and told so. */
const CAD_FORMS = ['step', 'iges'] as const
export type CadForm = (typeof CAD_FORMS)[number]

/**
 * What a file is. `drawio`: a draw.io file in its plain form. `unknown`: neither its bytes nor its name tell. `no-diagram`: said of no first bytes: of the
 * whole text of a file that only its type or its name called a diagram (`noDiagram.ts`).
 */
export type Told = 'svg' | 'picture' | 'parts' | 'diagram' | 'drawio' | ModelForm | CadForm | 'empty' | 'unknown' | 'no-diagram'

/** Whether a told file is a CAD file. */
export function isCad(told: Told | undefined): boolean {
  return told !== undefined && (CAD_FORMS as readonly Told[]).includes(told)
}

/** The endings of a name that say a picture. */
const PICTURE_ENDINGS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.bmp', '.ico']
/** The endings of a name that say a model whose bytes say nothing. */
const MODEL_ENDINGS: ReadonlyArray<readonly [ending: string, form: ModelForm]> = [
  ['.gltf', 'gltf'],
  ['.obj', 'obj'],
  ['.stl', 'stl'],
  ['.amf', 'amf'],
]

/** The endings of a name that say a CAD file. */
const CAD_ENDINGS: ReadonlyArray<readonly [ending: string, form: CadForm]> = [
  ['.step', 'step'],
  ['.stp', 'step'],
  ['.iges', 'iges'],
  ['.igs', 'iges'],
]

/** What the ending of a name says, where the bytes say nothing. A name is a stranger's words: its end is held against the endings that are known, and no pattern is asked of it. */
export function toldByName(name: string): Told {
  const lower = name.toLowerCase()
  const ends = (ending: string): boolean => lower.endsWith(ending)
  if (ends('.svg')) return 'svg'
  if (PICTURE_ENDINGS.some(ends)) return 'picture'
  if (ends('.shape.json')) return 'parts'
  return [...CAD_ENDINGS, ...MODEL_ENDINGS].find(([ending]) => ends(ending))?.[1] ?? 'unknown'
}

function starts(head: Uint8Array, text: string, at = 0): boolean {
  if (head.length < at + text.length) return false
  for (let i = 0; i < text.length; i++) if (head[at + i] !== text.charCodeAt(i)) return false
  return true
}

/** Four bytes as one number, the least first. */
function count32(head: Uint8Array, at: number): number {
  return (head[at] | (head[at + 1] << 8) | (head[at + 2] << 16) | (head[at + 3] << 24)) >>> 0
}

/** The type of the picture that begins with these bytes, by its signature; null where they are no picture's. */
export function pictureType(head: Uint8Array): string | null {
  if (starts(head, '\x89PNG\r\n\x1a\n')) return 'image/png'
  if (starts(head, '\xff\xd8\xff')) return 'image/jpeg'
  if (starts(head, 'GIF87a') || starts(head, 'GIF89a')) return 'image/gif'
  if (starts(head, 'RIFF') && starts(head, 'WEBP', 8)) return 'image/webp'
  if (starts(head, 'ftyp', 4) && (starts(head, 'avif', 8) || starts(head, 'avis', 8))) return 'image/avif'
  // A bitmap says its two letters and keeps four bytes empty after its size.
  if (starts(head, 'BM') && head.length >= 14 && count32(head, 6) === 0) return 'image/bmp'
  // An icon file: its mark, at least one picture in it, and the empty byte of the first one's entry.
  const icon = starts(head, '\x00\x00\x01\x00') && head.length >= 22 && (head[4] | (head[5] << 8)) > 0 && head[9] === 0
  return icon ? 'image/x-icon' : null
}

/** A binary STL has no mark: it is exactly 84 bytes and 50 for each triangle it counts in bytes 80 to 83. */
function isBinaryStl(head: Uint8Array, size: number): boolean {
  return head.length >= 84 && size === 84 + 50 * count32(head, 80)
}

const OBJ_LINE = /^(v|vt|vn|vp|f|l|o|g|s|mtllib|usemtl)\s/
const OBJ_CORNER = /^v\s+-?[\d.]+(e[-+]?\d+)?\s+-?[\d.]+(e[-+]?\d+)?\s+-?[\d.]+/i

/**
 * An OBJ is lines that each begin with one of its few words, a corner (`v x y z`) among them. Its faces come after
 * all its corners, often far past the bytes that are looked at, so a face is not asked for.
 */
function isObj(text: string, whole: boolean): boolean {
  const lines = text.split(/\r?\n/)
  // The last line of a head that was cut may be half a line.
  if (!whole) lines.pop()
  // A line of one of an OBJ's words that ends in a backslash goes on in the lines after it, which are no lines of
  // their own; no other line goes on. The reader's own telling has the same rule (`beginsObj` of
  // src/solid/model/obj.ts), and one table of first lines holds the two to one answer (tell.test.ts).
  const said: string[] = []
  let goesOn = false
  for (const line of lines) {
    const words = line.trim()
    if (!goesOn && words !== '' && !words.startsWith('#')) said.push(words)
    goesOn = line.endsWith('\\') && (goesOn || OBJ_LINE.test(words))
  }
  return said.some((line) => OBJ_CORNER.test(line)) && said.every((line) => OBJ_LINE.test(line))
}

/** The word of an AMF's own element. */
const AMF_ELEMENT = 'amf'

/**
 * Whether the element of one of these words is the first of a text: only XML's declaration, instructions and
 * comments may stand before it, with white space between them. One walk from the left, which never starts again.
 */
function isFirst(text: string, ...words: string[]): boolean {
  let at = 0
  for (;;) {
    while (at < text.length && text[at].trim() === '') at++
    const closes = text.startsWith('<?', at) ? '?>' : text.startsWith('<!--', at) ? '-->' : null
    if (closes === null) break
    const closed = text.indexOf(closes, at + 2)
    if (closed === -1) return false
    at = closed + closes.length
  }
  return words.some((word) => {
    const next = text[at + 1 + word.length]
    return text.startsWith(`<${word}`, at) && (next === '>' || next === '/' || (next !== undefined && next.trim() === ''))
  })
}

/** What a text of XML is, by its first element. */
function toldByElement(text: string): Told {
  if (svgIsFirst(text)) return 'svg'
  if (isFirst(text, AMF_ELEMENT)) return 'amf'
  return isFirst(text, FIRST_ELEMENT.file, FIRST_ELEMENT.page) ? 'drawio' : 'unknown'
}

/** The first words of a STEP file: the name of its standard, and a semicolon. */
const STEP_FIRST = 'ISO-10303-21;'

/** How long every line of an IGES file is. */
const IGES_LINE = 80

/**
 * An IGES file is lines of 80 characters. Its first is of its start section: an S in column 73, then that line's
 * number, 1, set to the right of the seven columns after it, behind spaces or noughts.
 */
function isIges(head: Uint8Array): boolean {
  if (head.length <= IGES_LINE) return false
  const first = new TextDecoder('latin1').decode(head.subarray(0, IGES_LINE + 1))
  const isLineEnd = (letter: string): boolean => letter === '\n' || letter === '\r'
  const oneLine = isLineEnd(first[IGES_LINE]) && !Array.from(first.slice(0, IGES_LINE)).some(isLineEnd)
  const numbered = Array.from(first.slice(73, 79)).every((letter) => letter === ' ' || letter === '0') && first[79] === '1'
  return oneLine && first[72] === 'S' && numbered
}

/** The key of a shape written as parts with the form that it says, under every word that the key is read with. */
const PARTS_MARK = new RegExp(`"${marksPattern('parts')}"\\s*:\\s*"shape/1"`)

function toldByText(text: string, whole: boolean): Told {
  if (text.startsWith('{')) {
    if (PARTS_MARK.test(text)) return 'parts'
    if (headKind(text) === 'diagram') return 'diagram'
    return /"asset"\s*:/.test(text) && /"version"\s*:/.test(text) ? 'gltf' : 'unknown'
  }
  if (text.startsWith('<')) return toldByElement(text)
  if (text.startsWith(STEP_FIRST)) return 'step'
  if (/^solid\s/.test(text)) return 'stl'
  return isObj(text, whole) ? 'obj' : 'unknown'
}

function toldByBytes(head: Uint8Array, size: number, name: string): Told {
  if (starts(head, 'glTF') && head.length >= 8 && count32(head, 4) > 0) return 'glb'
  if (starts(head, 'ply\n') || starts(head, 'ply\r')) return 'ply'
  if (pictureType(head) !== null) return 'picture'
  if (isBinaryStl(head, size)) return 'stl'
  if (starts(head, 'PK\x03\x04')) {
    // A 3MF is a zip that holds its model under one name; where that name lies past the head, the ending says it.
    const text = new TextDecoder('latin1').decode(head)
    // A zipped AMF is a zip whose first file is named as an AMF: that name stands after the 30 bytes of the zip's first head, which say its length.
    if (text.slice(30, 30 + (head[26] | (head[27] << 8))).toLowerCase().endsWith('.amf')) return 'amf'
    return text.includes('3D/3dmodel.model') || name.toLowerCase().endsWith('.3mf') ? '3mf' : 'unknown'
  }
  if (isIges(head)) return 'iges'
  // The decoder leaves a byte order mark out by itself.
  const text = new TextDecoder().decode(head).trimStart()
  return toldByText(text, size <= head.length)
}

/**
 * Tells a file. `head`: its first bytes (`TELL_BYTES` of them are enough; fewer where the file is shorter);
 * `size`: all its bytes; `name`: its name, asked only where the bytes do not tell.
 */
export function tell(head: Uint8Array, size: number, name = ''): Told {
  if (size === 0) return 'empty'
  const told = toldByBytes(head.subarray(0, TELL_BYTES), size, name)
  return told === 'unknown' ? toldByName(name) : told
}
