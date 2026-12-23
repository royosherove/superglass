/**
 * What a file is, told by what is in it: its first bytes and its size in, one word out, nothing of the page. THE ONE
 * TELLER: a file let go on the stage and a file an agent names by its path are both asked here, so that a file is
 * the same thing by every road. A name's ending only breaks a tie: it speaks where the bytes do not.
 */
import { FIRST_ELEMENT } from '../drawio/firstElement'
import { carriesDrawing } from '../drawio/inPicture'
import { headKind } from '../factory/traces/tell'
import type { ImportFormat } from '../import/format'
import { FORMATS } from '../import/formats'
import type { ImportWord } from '../import/formats'
import { endsNeverRead, isNeverRead, NEVER_READ } from '../import/neverRead'
import type { NeverRead, NeverReadWord } from '../import/neverRead'
import { marksPattern } from '../model/formatMarks'
import { svgIsFirst } from './svgFirst'

/** How many of a file's first bytes the teller looks at. */
export const TELL_BYTES = 1024

/** The forms of a 3D model that are told: each of them is read (`plan.ts`). */
export type ModelForm = 'glb' | 'gltf' | 'stl' | 'obj' | '3mf' | 'ply' | 'amf'

/** The forms of a CAD file that are told. Superglass draws none of them: such a file is kept as a file, and told so. */
const CAD_FORMS = ['step', 'iges'] as const
export type CadForm = (typeof CAD_FORMS)[number]

/** The forms of a file of another 3D program that are told, by the ending of the name alone. Superglass reads none of them: such a file is kept as a file, and told what to export instead. */
const OTHER_PROGRAM_FORMS = ['fbx', 'collada', 'usd', 'blender'] as const
export type OtherProgramForm = (typeof OTHER_PROGRAM_FORMS)[number]

/**
 * What a file is. A word of the list of import formats: a file of another diagram tool, which is opened as a
 * diagram (`drawio`: a draw.io file in its plain form). A word of the list of files that are told and never read.
 * `svg-drawio`: an SVG picture whose own element carries a draw.io file, as far as the first bytes hold its tag.
 * `unknown`: neither its bytes nor its name tell. `no-diagram`: said of no first bytes: of the whole text of a file
 * that only its type or its name called a diagram (`noDiagram.ts`). `import-kept`: said of no first bytes either: of
 * a file of an import format that its reader did not open and that is kept as the file it is.
 */
export type Told = 'svg' | 'svg-drawio' | 'picture' | 'parts' | 'diagram' | ImportWord | NeverReadWord | ModelForm | CadForm | OtherProgramForm | 'empty' | 'unknown' | 'no-diagram' | 'import-kept'

/** The two lists that the teller asks beside what it knows itself: the formats of other diagram tools, and the files that are told and never read. */
export interface Lists {
  formats: readonly ImportFormat[]
  neverRead: readonly NeverRead[]
}

/** The lists of the app. A row of a test hands lists of its own. */
export const LISTS: Lists = { formats: FORMATS, neverRead: NEVER_READ }

/** Whether a row says yes. A row that throws says nothing, so that the teller never throws over a stranger's bytes or name. */
export function saysYes(ask: () => boolean | undefined): boolean {
  try {
    return ask() === true
  } catch {
    return false
  }
}

/** The word of the first row that says yes. A row of a test's own says a word of its own, which is handed on as it is. */
const firstOf = <Row extends { word: string }>(rows: readonly Row[], yes: (row: Row) => boolean | undefined): Told | undefined =>
  rows.find((row) => saysYes(() => yes(row)))?.word as Told | undefined

/** Whether a told file is a CAD file. */
export function isCad(told: Told | undefined): boolean {
  return told !== undefined && (CAD_FORMS as readonly Told[]).includes(told)
}

/** Whether a told file is a file of another 3D program. */
export function isOtherProgram(told: Told | undefined): told is OtherProgramForm {
  return told !== undefined && (OTHER_PROGRAM_FORMS as readonly Told[]).includes(told)
}

/** The ending of a name that says an SVG, a shape written as parts, and a 3MF whose zip tells nothing more. */
const SVG_ENDING = '.svg'
const PARTS_ENDING = '.shape.json'
const ZIPPED_MODEL_ENDING = '.3mf'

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

/** The endings of a name that say a file of another 3D program. */
const OTHER_PROGRAM_ENDINGS: ReadonlyArray<readonly [ending: string, form: OtherProgramForm]> = [
  ['.fbx', 'fbx'],
  ['.dae', 'collada'],
  ['.usd', 'usd'],
  ['.usda', 'usd'],
  ['.usdc', 'usd'],
  ['.usdz', 'usd'],
  ['.blend', 'blender'],
]

/** Every ending that the teller knows by its own names: no row of a list may take one, or the end of one. */
export const OWN_ENDINGS: readonly string[] = [
  SVG_ENDING,
  ...PICTURE_ENDINGS,
  PARTS_ENDING,
  ZIPPED_MODEL_ENDING,
  ...[...CAD_ENDINGS, ...MODEL_ENDINGS, ...OTHER_PROGRAM_ENDINGS].map(([ending]) => ending),
]

/** How many of a name's last characters are asked: more than the longest ending that is known. */
const NAME_END = 64

/** The end of a name, in lower case: all that is ever asked of a name, however long a stranger made it. A name that is no text says nothing. */
export const lastOf = (name: string): string => (typeof name === 'string' ? name.slice(-NAME_END).toLowerCase() : '')

/** The format that the end of a name tells: a row whose name tells, by an ending that Open offers for it or one that tells it besides. */
const byEnding = (lower: string, formats: readonly ImportFormat[]): Told | undefined =>
  firstOf(formats, (row) => row.nameTells && [...row.endings, ...(row.toldAlso ?? [])].some((ending) => lower.endsWith(ending)))

/**
 * What the end of a name says where nothing else tells: the endings that the teller knows itself, then a file that
 * is never read and that its name alone tells, and last a file of another 3D program (`others`: left out for a
 * file whose bytes are the app's own).
 */
function byKnownName(lower: string, neverRead: readonly NeverRead[], others = OTHER_PROGRAM_ENDINGS): Told {
  const ends = (ending: string): boolean => lower.endsWith(ending)
  if (ends(SVG_ENDING)) return 'svg'
  if (PICTURE_ENDINGS.some(ends)) return 'picture'
  if (ends(PARTS_ENDING)) return 'parts'
  const known = [...CAD_ENDINGS, ...MODEL_ENDINGS].find(([ending]) => ends(ending))?.[1]
  return known ?? firstOf(neverRead, (row) => row.name?.(lower)) ?? others.find(([ending]) => ends(ending))?.[1] ?? 'unknown'
}

/** What a name says where no byte is at hand, among the rows of these lists: the ending of a format whose name tells, then what `byKnownName` says. */
export function toldByNameAmong(name: string, lists: Lists): Told {
  const lower = lastOf(name)
  return byEnding(lower, lists.formats) ?? byKnownName(lower, lists.neverRead)
}

/** What the ending of a name says, where the bytes say nothing. A name is a stranger's words: its end is held against the endings that are known, and no pattern is asked of it. */
export function toldByName(name: string): Told {
  return toldByNameAmong(name, LISTS)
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

/** The elements that a draw.io file begins with. */
const DRAWIO_FIRST = Object.values(FIRST_ELEMENT)

/** What a text of XML is, by its first element. `head`: the bytes of that text, which an SVG is asked with for the drawing that it may carry. */
function toldByElement(text: string, head: Uint8Array): Told | undefined {
  if (svgIsFirst(text)) return carriesDrawing(head, DRAWIO_FIRST) ? 'svg-drawio' : 'svg'
  if (isFirst(text, AMF_ELEMENT)) return 'amf'
  return isFirst(text, ...DRAWIO_FIRST) ? 'drawio' : undefined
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

/** The sure marks of text: a JSON by what its head holds, an XML by its first element, a STEP file by its first words. */
function sureText(text: string, own: ReturnType<typeof headKind>, head: Uint8Array): Told | undefined {
  if (text.startsWith('{')) {
    if (PARTS_MARK.test(text)) return 'parts'
    if (own === 'diagram') return 'diagram'
    return /"asset"\s*:/.test(text) && /"version"\s*:/.test(text) ? 'gltf' : undefined
  }
  if (text.startsWith('<')) return toldByElement(text, head)
  return text.startsWith(STEP_FIRST) ? 'step' : undefined
}

/** The weak guesses of text, which the ending of a format's name goes before: the first word of a text STL, the lines of an OBJ. */
function weakText(text: string, whole: boolean): Told | undefined {
  if (/^solid\s/.test(text)) return 'stl'
  return isObj(text, whole) ? 'obj' : undefined
}

/** What bytes with a signature are: a GLB, a PLY, a picture, a binary STL. */
function bySignature(head: Uint8Array, size: number): Told | undefined {
  if (starts(head, 'glTF') && head.length >= 8 && count32(head, 4) > 0) return 'glb'
  if (starts(head, 'ply\n') || starts(head, 'ply\r')) return 'ply'
  if (pictureType(head) !== null) return 'picture'
  return isBinaryStl(head, size) ? 'stl' : undefined
}

/**
 * The row of the files that are never read whose bytes and name say yes. Each row is handed a copy of the head:
 * what it writes there is not written into the caller's file, and no byte past the head lies behind it.
 */
const neverReadByBytes = (head: Uint8Array, lower: string, rows: readonly NeverRead[]): Told | undefined => firstOf(rows, (row) => row.bytes?.(head.slice(), lower))

/**
 * What a zip is: by its sure marks first, then a zipped format of the list, then a 3MF by the ending of its name,
 * then a file that is never read. A zip that none of them tells is left to its name.
 */
function toldByZip(head: Uint8Array, lower: string, lists: Lists): Told | undefined {
  const text = new TextDecoder('latin1').decode(head)
  // A zipped AMF is a zip whose first file is named as an AMF: that name stands after the 30 bytes of the zip's first head, which say its length.
  if (text.slice(30, 30 + (head[26] | (head[27] << 8))).toLowerCase().endsWith('.amf')) return 'amf'
  // A 3MF is a zip that holds its model under one name; where that name lies past the head, the ending says it.
  if (text.includes('3D/3dmodel.model')) return '3mf'
  return firstOf(lists.formats, (row) => row.zip?.(text, lower)) ?? (lower.endsWith(ZIPPED_MODEL_ENDING) ? '3mf' : neverReadByBytes(head, lower, lists.neverRead))
}

/** The first bytes as text, byte order mark and leading blanks off: what the head of a row is asked with. The decoder leaves a byte order mark out by itself. */
export const textOfHead = (head: Uint8Array): string => new TextDecoder().decode(head).trimStart()

/** Whether a head is text: it holds no zero byte, or it begins with a byte order mark of UTF-16, whose text holds them. */
function isText(head: Uint8Array): boolean {
  const utf16 = head.length >= 2 && ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff))
  return utf16 || !head.includes(0)
}

/** What the reader of traces tells of a head of JSON: a drawing, a recorded run, a trace or none of them. */
const ownKind = (text: string): ReturnType<typeof headKind> => (text.startsWith('{') ? headKind(text) : 'unknown')

/** Whether a kind of head is of a recorded run or of a trace: the app's own, whatever such a file quotes and however it is named. */
const isRecord = (own: ReturnType<typeof headKind>): boolean => own === 'run' || own === 'trace'

/**
 * What the first bytes tell, each step asked only where the one before told nothing: a signature; a zip; an IGES
 * file; a file that is never read, by its bytes with its name; the sure marks of text; the head of a format, in
 * the order of the list (none where the head is of a recorded run or of a trace); the head of a file that is never read; the ending of a format whose name tells, where
 * the head is text; the weak guesses of text. So a diagram or an SVG that carries the ending of a format stays
 * what it is, and a text that only begins with the word of an STL is the format that its name says.
 */
function toldByBytes(head: Uint8Array, size: number, lower: string, lists: Lists): Told | undefined {
  const signed = bySignature(head, size)
  if (signed !== undefined) return signed
  if (starts(head, 'PK\x03\x04')) return toldByZip(head, lower, lists)
  if (isIges(head)) return 'iges'
  const text = textOfHead(head)
  const whole = size <= head.length
  const own = ownKind(text)
  // No format is asked of a recorded run or of a trace, by its head or by its ending.
  const formats = isRecord(own) ? [] : lists.formats
  return (
    neverReadByBytes(head, lower, lists.neverRead) ??
    sureText(text, own, head) ??
    firstOf(formats, (row) => row.head?.(text, whole)) ??
    firstOf(lists.neverRead, (row) => row.head?.(text)) ??
    (isText(head) ? byEnding(lower, formats) : undefined) ??
    weakText(text, whole)
  )
}

/**
 * Tells a file. `head`: its first bytes (`TELL_BYTES` of them are enough; fewer where the file is shorter);
 * `size`: all its bytes; `name`: its name, of which only the end is asked: by a zipped format, by a file that is
 * never read, and where the bytes do not tell. `lists`: the formats and the files that are never read. A name that
 * ends as a file that is never read ends is told as such a file or not at all, never as a format or a drawing.
 * A recorded run and a trace are never a file of another 3D program, whatever their name ends in.
 */
export function tell(head: Uint8Array, size: number, name = '', lists: Lists = LISTS): Told {
  if (size === 0) return 'empty'
  const lower = lastOf(name)
  const first = head.subarray(0, TELL_BYTES)
  const told = toldByBytes(first, size, lower, lists) ?? byKnownName(lower, lists.neverRead, isRecord(ownKind(textOfHead(first))) ? [] : OTHER_PROGRAM_ENDINGS)
  // Under the ending of a file that is never read a file is told as such a file, as empty, or not at all: no door makes anything else of such a name.
  return endsNeverRead(lower, lists.neverRead) && told !== 'empty' && !isNeverRead(told, lists.neverRead) ? 'unknown' : told
}
