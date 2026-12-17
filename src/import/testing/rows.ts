import { TELL_BYTES, textOfHead } from '../../drop/tell'
import type { ImportFormat } from '../format'

/** A row of a test's own make: a format of plain text that its ending tells and that has no reader. */
export const formatRow = (word: string, over: Partial<ImportFormat> = {}): ImportFormat => ({
  word,
  name: 'Chart',
  article: 'a',
  thing: 'diagram',
  counted: 'shapes and zones together',
  endings: [`.${word}`],
  nameTells: true,
  type: 'text/plain',
  fileBytes: 1024 * 1024,
  part: ['page', 'pages'],
  plainText: true,
  keywords: word,
  ...over,
})

/** The words of the rows whose head says yes to a file, asked as the teller asks them. The rule of the list: no file has two. */
export function headsOf(bytes: Uint8Array, formats: readonly ImportFormat[]): string[] {
  const text = textOfHead(bytes.subarray(0, TELL_BYTES))
  return formats.filter((row) => row.head?.(text, bytes.length <= TELL_BYTES)).map((row) => row.word)
}
