/**
 * The type of a file, told by its first bytes and by nothing a sender said. This is the list of types an ENTRY of
 * a document's table has; what a dropped file BECOMES is another question, and the drop's own.
 *
 * An SVG and an HTML page are on purpose "unknown": a stored file is only ever given back as a download, and a
 * type a browser could draw as a page is never said of one.
 */

export const UNKNOWN_TYPE = 'application/octet-stream'

export const FILE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'model/gltf-binary',
  'application/pdf',
  'application/zip',
  'font/ttf',
  'font/woff',
  'text/plain',
  UNKNOWN_TYPE,
] as const

export type FileType = (typeof FILE_TYPES)[number]

const PICTURES: readonly FileType[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']

/** How many of a file's first bytes tell its type. */
export const HEAD_BYTES = 512

export function isFileType(value: unknown): value is FileType {
  return typeof value === 'string' && (FILE_TYPES as readonly string[]).includes(value)
}

/** A picture an image shape, a background or a tile can show. */
export function isPicture(type: FileType): boolean {
  return PICTURES.includes(type)
}

const ascii = (text: string): number[] => Array.from(text, (letter) => letter.charCodeAt(0))

/** The marks a file of each type begins with: every listed run of bytes stands at its place. */
const MARKS: readonly { type: FileType; runs: readonly { at: number; bytes: readonly number[] }[] }[] = [
  { type: 'image/png', runs: [{ at: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }] },
  { type: 'image/jpeg', runs: [{ at: 0, bytes: [0xff, 0xd8, 0xff] }] },
  { type: 'image/gif', runs: [{ at: 0, bytes: ascii('GIF87a') }] },
  { type: 'image/gif', runs: [{ at: 0, bytes: ascii('GIF89a') }] },
  { type: 'image/webp', runs: [{ at: 0, bytes: ascii('RIFF') }, { at: 8, bytes: ascii('WEBP') }] },
  { type: 'model/gltf-binary', runs: [{ at: 0, bytes: ascii('glTF') }] },
  { type: 'application/pdf', runs: [{ at: 0, bytes: ascii('%PDF-') }] },
  { type: 'application/zip', runs: [{ at: 0, bytes: [0x50, 0x4b, 0x03, 0x04] }] },
  { type: 'application/zip', runs: [{ at: 0, bytes: [0x50, 0x4b, 0x05, 0x06] }] },
  // A font has fewer than 256 tables: with the byte that says so, no other file that begins alike is taken for one.
  { type: 'font/ttf', runs: [{ at: 0, bytes: [0x00, 0x01, 0x00, 0x00, 0x00] }] },
  { type: 'font/woff', runs: [{ at: 0, bytes: ascii('wOFF') }] },
]

const TAB = 0x09
const LINE_FEED = 0x0a
const RETURN = 0x0d
const SPACE = 0x20
const DELETE = 0x7f
const LESS_THAN = 0x3c
const BYTE_ORDER_MARK = [0xef, 0xbb, 0xbf]

const startsWith = (head: Uint8Array, at: number, bytes: readonly number[]): boolean =>
  head.length >= at + bytes.length && bytes.every((byte, i) => head[at + i] === byte)

/** Text a person can read: no control byte in its head, and not markup (which begins with "<"). */
function isPlainText(head: Uint8Array): boolean {
  const from = startsWith(head, 0, BYTE_ORDER_MARK) ? BYTE_ORDER_MARK.length : 0
  const end = Math.min(head.length, HEAD_BYTES)
  if (end === from) return false
  let first: number | undefined
  for (let i = from; i < end; i++) {
    const byte = head[i]
    const blank = byte === TAB || byte === LINE_FEED || byte === RETURN || byte === SPACE
    if (byte === DELETE || (byte < SPACE && !blank)) return false
    if (first === undefined && !blank) first = byte
  }
  return first !== LESS_THAN
}

/** The type of a file whose first bytes are `head` (its first `HEAD_BYTES` are enough). */
export function typeOfBytes(head: Uint8Array): FileType {
  const marked = MARKS.find((mark) => mark.runs.every((run) => startsWith(head, run.at, run.bytes)))
  if (marked) return marked.type
  return isPlainText(head) ? 'text/plain' : UNKNOWN_TYPE
}
