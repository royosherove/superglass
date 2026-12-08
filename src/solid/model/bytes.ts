/** The bytes of plain text that the readers of this folder tell apart, and the walk of a file by slices. A file's text is walked as bytes and never made into a string. */
import { SLICE_BYTES } from './limits'

export const LINE_FEED = 0x0a
const CARRIAGE_RETURN = 0x0d
export const SPACE = 0x20
const TAB = 0x09
/** The one bit by which a capital letter differs from its small one. */
const SMALL = 0x20

/** A space or a tab. */
export const isBlank = (byte: number): boolean => byte === SPACE || byte === TAB

/** A line ends with a line feed, a carriage return, or both. */
export const isLineEnd = (byte: number): boolean => byte === LINE_FEED || byte === CARRIAGE_RETURN

/** A letter as its small letter, whichever case it came in. */
export const small = (byte: number): number => byte | SMALL

/** Whether these bytes hold the word from `at`, in either case of letters; `word` is its small letters. */
export function holdsWord(bytes: Uint8Array, at: number, word: readonly number[]): boolean {
  return word.every((letter, n) => small(bytes[at + n]) === letter)
}

/** The bytes of a word of this folder's own writing, as `holdsWord` holds a file's bytes against them: each made small as a file's are, so that a word may hold a sign that is no letter (`shadow_obj`). */
export const wordOf = (letters: string): number[] => Array.from(letters, (letter) => small(letter.charCodeAt(0)))

/** What walks a file's bytes as they come, a slice at a time. Each says why where the bytes refuse the walk; `end` is told that the file is over. */
export interface Walk<Why> {
  take(bytes: Uint8Array): Why | null
  end(): Why | null
}

/** One walk of a whole file by slices: why it stopped, or null where it came to the file's end. */
export async function walked<Why>(file: Blob, walk: Walk<Why>): Promise<Why | null> {
  for (let from = 0; from < file.size; from += SLICE_BYTES) {
    const stopped = walk.take(new Uint8Array(await file.slice(from, Math.min(file.size, from + SLICE_BYTES)).arrayBuffer()))
    if (stopped !== null) return stopped
  }
  return walk.end()
}
