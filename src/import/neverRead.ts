/**
 * A file of another diagram tool that is told and never read: it is said what it is, and what to do instead.
 * At most ONE of `bytes`, `head` and `name` tells it. No byte past the head is ever read: nothing is unpacked.
 */
export interface NeverRead {
  /** The teller's word, written as a literal. */
  word: string
  /** A signature and a name: the first bytes of the file, and the end of its name in lower case. */
  bytes?: (head: Uint8Array, lowerName: string) => boolean
  /** A first element: the first bytes as text, byte order mark and leading blanks off. */
  head?: (text: string) => boolean
  /** A name alone: its end in lower case. */
  name?: (lowerName: string) => boolean
  /** What a path that an agent names may end in, so that the tool says the sentence. */
  endings: readonly string[]
  /** The middle of its sentence, and what to do instead. */
  why: string
  advice?: string
}

/** Every file that is told and never read. A file adds its row here. */
export const NEVER_READ = [] as const satisfies readonly NeverRead[]

/** The word of a row of the list: a union of the words as they are written. */
export type NeverReadWord = (typeof NEVER_READ)[number]['word']

/** Whether what a file was told is a file that is told and never read. */
export const isNeverRead = (told: string, rows: readonly NeverRead[] = NEVER_READ): told is NeverReadWord => rows.some((row) => row.word === told)
