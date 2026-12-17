/**
 * How much of a file's text an agent is handed. 60,000 bytes of UTF-8 is under what Kiro, Codex and Gemini take
 * as one argument (131,071 bytes) together with the standing instructions and the block the text stands in.
 */
export const HANDED_MOST = 60_000

/**
 * How much of a file of a chat message is checked for a secret: 2 MB, counted in bytes of the file. The rule
 * for a secret counts units of a text, and a text has no more units than the bytes it was made of.
 */
export const CHECKED_MOST = 2 * 1024 * 1024

/** How a text was cut: the bytes read, of how many, and the last whole line read where it was cut at a line's end. */
export interface Cut {
  read: number
  of: number
  line: number | null
}

/** A file's text as it is handed over, and how it was cut where it was longer than the bound. */
export interface Handed {
  text: string
  cut: Cut | null
}

const LINE_FEED = 0x0a

/** Every control character but the tab and the line's end: none has a place in a text an agent reads. */
const NOT_TEXT = /[^\P{Cc}\t\n]/gu

/**
 * A text as it is screened for a secret and handed over: every line ends in a line feed, and no other control
 * stands in it. Its one pattern is a class, asked once of a text that `cutAtBound` has bound.
 */
export const plainLines = (text: string): string => text.replaceAll('\r\n', '\n').replaceAll('\r', '\n').replace(NOT_TEXT, '')

/** A byte that goes on a character begun before it: a text is never cut in front of one. */
const goesOn = (byte: number | undefined): boolean => byte !== undefined && (byte & 0xc0) === 0x80

/** The last edge of a character at byte `at` of the bytes or before it. */
function edgeAt(head: Uint8Array, at: number): number {
  let end = at
  while (end > 0 && goesOn(head[end])) end -= 1
  return end
}

/** How many lines end in the bytes. */
export function linesIn(bytes: Uint8Array): number {
  let lines = 0
  for (const byte of bytes) if (byte === LINE_FEED) lines += 1
  return lines
}

/**
 * The text of a file whose first bytes are `head` (the bound and one byte more are enough) and whose size is
 * `size`. A longer file is cut at the last line's end within the bound, and where no line ends there (a file of
 * one long line) at the bound, on a character's edge.
 */
export function cutAtBound(head: Uint8Array, size: number): Handed {
  const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes)
  if (size <= HANDED_MOST) return { text: text(head.subarray(0, size)), cut: null }
  const lineEnd = head.subarray(0, HANDED_MOST).lastIndexOf(LINE_FEED)
  if (lineEnd >= 0) {
    const read = head.subarray(0, lineEnd + 1)
    return { text: text(read), cut: { read: read.length, of: size, line: linesIn(read) } }
  }
  const end = edgeAt(head, HANDED_MOST)
  return { text: text(head.subarray(0, end)), cut: { read: end, of: size, line: null } }
}

/**
 * The beginning of the line that the bound cuts, where a text was cut at a line's end (`cut`, as `cutAtBound`
 * says it of the same bytes): the bytes behind that end, up to the bound on a character's edge. They are
 * checked for a secret with the lines above them and are not handed over. No byte where the text was not cut
 * at a line's end.
 */
export function cutLine(head: Uint8Array, cut: Cut | null): Uint8Array {
  if (cut === null || cut.line === null) return head.subarray(0, 0)
  return head.subarray(cut.read, Math.max(cut.read, edgeAt(head, Math.min(head.length, HANDED_MOST))))
}
