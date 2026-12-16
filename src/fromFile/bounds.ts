/**
 * How much of a file's text an agent is handed. 60,000 bytes of UTF-8 is under what Kiro, Codex and Gemini take
 * as one argument (131,071 bytes) together with the standing instructions and the block the text stands in.
 */
export const HANDED_MOST = 60_000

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
  let end = HANDED_MOST
  while (end > 0 && goesOn(head[end])) end -= 1
  return { text: text(head.subarray(0, end)), cut: { read: end, of: size, line: null } }
}
