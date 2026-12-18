import type { ImportFormat } from '../format'
import { MARKDOWN_LIMITS } from './limits'

/** A fenced block whose tag a format of the list names: the row of that format, and the lines between the two fences as they stand in the file. */
export interface Block {
  row: ImportFormat
  bytes: Uint8Array
}

const LINE_FEED = 0x0a
const CARRIAGE_RETURN = 0x0d
const TAB = 0x09
const SPACE = 0x20
const BACKTICK = 0x60
const TILDE = 0x7e
/** The byte order mark of UTF-8, which may stand before the first line. */
const MARK = [0xef, 0xbb, 0xbf]
/** A fence is a run of at least so many of one mark, and stands at most so many spaces in. */
const LEAST_RUN = 3
const MOST_SPACES = 3

const isBlank = (byte: number): boolean => byte === SPACE || byte === TAB
const endsLine = (byte: number): boolean => byte === LINE_FEED || byte === CARRIAGE_RETURN

/** The row of each tag, in lower case, and the length of the longest tag. */
function rowsByTag(formats: readonly ImportFormat[]): { rows: ReadonlyMap<string, ImportFormat>; longest: number } {
  const rows = new Map<string, ImportFormat>()
  for (const row of formats) for (const tag of row.fences ?? []) if (!rows.has(tag.toLowerCase())) rows.set(tag.toLowerCase(), row)
  return { rows, longest: Math.max(0, ...[...rows.keys()].map((tag) => tag.length)) }
}

/**
 * The tag of a line that opens a fence: the first word after the run of marks, in lower case. A word longer than
 * `longest` is the tag of no row and is said as none. Undefined: the line opens nothing, since a fence of
 * backticks has no further backtick on its line.
 */
function tagOf(bytes: Uint8Array, from: number, end: number, mark: number, longest: number): string | undefined {
  if (mark === BACKTICK) for (let at = from; at < end; at++) if (bytes[at] === BACKTICK) return undefined
  let start = from
  while (start < end && isBlank(bytes[start])) start++
  let stop = start
  while (stop < end && !isBlank(bytes[stop])) stop++
  return stop - start > longest ? '' : String.fromCharCode(...bytes.subarray(start, stop)).toLowerCase()
}

/**
 * THE FENCED BLOCKS OF A MARKDOWN FILE whose tag a format of the list names, in their order: one walk over the
 * bytes, line by line, that never goes back. A fence opens on a line of at most three spaces, three or more
 * backticks or tildes, and a tag in any letter case; it closes at the next line of at most three spaces and a run
 * of the same mark that is at least as long, with nothing but blanks after it. A fence that never closes holds
 * the rest of the file. While a fence is open no line opens another. The search ends at the last block that is
 * counted.
 */
export function fencedBlocks(bytes: Uint8Array, formats: readonly ImportFormat[]): Block[] {
  const { rows, longest } = rowsByTag(formats)
  const blocks: Block[] = []
  let open: { mark: number; run: number; row: ImportFormat | undefined; from: number } | undefined
  let at = MARK.every((byte, index) => bytes[index] === byte) ? MARK.length : 0
  while (at < bytes.length && blocks.length < MARKDOWN_LIMITS.blocksCounted) {
    const line = at
    let end = line
    while (end < bytes.length && !endsLine(bytes[end])) end++
    at = end + (bytes[end] === CARRIAGE_RETURN && bytes[end + 1] === LINE_FEED ? 2 : 1)
    let first = line
    while (first < end && first - line <= MOST_SPACES && bytes[first] === SPACE) first++
    const mark = bytes[first]
    if (first - line > MOST_SPACES || first === end || (mark !== BACKTICK && mark !== TILDE)) continue
    let after = first
    while (after < end && bytes[after] === mark) after++
    const run = after - first
    if (open === undefined) {
      const tag = run < LEAST_RUN ? undefined : tagOf(bytes, after, end, mark, longest)
      if (tag !== undefined) open = { mark, run, row: rows.get(tag), from: Math.min(at, bytes.length) }
      continue
    }
    if (mark !== open.mark || run < open.run) continue
    while (after < end && isBlank(bytes[after])) after++
    if (after < end) continue
    if (open.row !== undefined) blocks.push({ row: open.row, bytes: bytes.subarray(open.from, line) })
    open = undefined
  }
  if (open?.row !== undefined && blocks.length < MARKDOWN_LIMITS.blocksCounted) blocks.push({ row: open.row, bytes: bytes.subarray(open.from) })
  return blocks
}
