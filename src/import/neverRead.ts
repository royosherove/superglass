import { NAME } from '../name.mjs'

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

/** The first bytes of a compound file: the old binary files of Visio begin so, and the old files of other programs too, so the name is asked with them. */
const COMPOUND_FILE: readonly number[] = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
/** The first bytes of a zip. */
const ZIP: readonly number[] = [0x50, 0x4b, 0x03, 0x04]

const begins = (head: Uint8Array, mark: readonly number[]): boolean => head.length >= mark.length && mark.every((byte, at) => head[at] === byte)
const endsAs = (lowerName: string, endings: readonly string[]): boolean => endings.some((ending) => lowerName.endsWith(ending))

/** What may stand before the first element of an XML text, with what ends each: a declaration or an instruction, and a comment. */
const BEFORE_AN_ELEMENT = [
  ['<?', '?>'],
  ['<!--', '-->'],
] as const

/**
 * Whether the first element of a text has this name: only what `BEFORE_AN_ELEMENT` names may stand before it, with
 * white space between. One walk from the left, which never starts again: every search begins where the last ended.
 */
function firstElementIs(text: string, name: string): boolean {
  let at = 0
  for (;;) {
    while (at < text.length && text[at].trim() === '') at++
    const before = BEFORE_AN_ELEMENT.find(([opens]) => text.startsWith(opens, at))
    if (before === undefined) break
    const closed = text.indexOf(before[1], at + before[0].length)
    if (closed === -1) return false
    at = closed + before[1].length
  }
  const next = text[at + 1 + name.length]
  return text.startsWith(`<${name}`, at) && next !== undefined && (next === '>' || next === '/' || next.trim() === '')
}

const VISIO_DRAWING_ENDINGS = ['.vsdx', '.vsdm', '.vstx', '.vstm'] as const
const VISIO_BINARY_ENDINGS = ['.vsd', '.vst', '.vss'] as const
const VISIO_XML_ENDINGS = ['.vdx'] as const
const LUCID_IMPORT_ENDINGS = ['.lucid'] as const
const LUCID_BACKUP_ENDINGS = ['.laf'] as const

/** What is said of both old forms of a Visio file. */
const OLD_VISIO = `is in Visio's old file format, which ${NAME.display} does not open`
/** The way that works for a diagram of Lucidchart, which is said of both files of Lucid. */
const BY_PASTE = 'copy the diagram in Lucidchart, paste it into draw.io, save it there as a .drawio file and open that'

/** Every file that is told and never read. A file adds its row here. */
export const NEVER_READ = [
  // A Visio drawing or template: a zip, which is told by its mark and its name and is not unpacked.
  {
    word: 'visioDrawing',
    bytes: (head, lowerName) => begins(head, ZIP) && endsAs(lowerName, VISIO_DRAWING_ENDINGS),
    endings: VISIO_DRAWING_ENDINGS,
    why: `is a Visio drawing, which ${NAME.display} does not open`,
    advice: `draw.io opens .vsdx files, and a .drawio file saved there opens in ${NAME.display}`,
  },
  // Visio's old binary form: a drawing, a template or a stencil.
  { word: 'visioOld', bytes: (head, lowerName) => begins(head, COMPOUND_FILE) && endsAs(lowerName, VISIO_BINARY_ENDINGS), endings: VISIO_BINARY_ENDINGS, why: OLD_VISIO },
  // Visio's old XML form: one text.
  { word: 'visioOldXml', head: (text) => firstElementIs(text, 'VisioDocument'), endings: VISIO_XML_ENDINGS, why: OLD_VISIO },
  // A file that is made to be loaded into Lucid: a zip, which is told by its mark and its name and is not unpacked.
  { word: 'lucidImport', bytes: (head, lowerName) => begins(head, ZIP) && endsAs(lowerName, LUCID_IMPORT_ENDINGS), endings: LUCID_IMPORT_ENDINGS, why: `is a Lucid import file, which ${NAME.display} does not open`, advice: BY_PASTE },
  // A backup that Lucid writes: nothing of its bytes is asked.
  { word: 'lucidBackup', name: (lowerName) => endsAs(lowerName, LUCID_BACKUP_ENDINGS), endings: LUCID_BACKUP_ENDINGS, why: `is a Lucid backup, which ${NAME.display} does not open`, advice: BY_PASTE },
] as const satisfies readonly NeverRead[]

/**
 * Whether a name ends as a file that is told and never read ends, with or without white space after the ending, as
 * `endsIn` takes a path. Under such a name no diagram is made, whatever the file holds.
 */
export const endsNeverRead = (name: string, rows: readonly NeverRead[] = NEVER_READ): boolean => rows.some((row) => endsAs(name.trim().toLowerCase(), row.endings))

/** The word of a row of the list: a union of the words as they are written. */
export type NeverReadWord = (typeof NEVER_READ)[number]['word']

/** Whether what a file was told is a file that is told and never read. */
export const isNeverRead = (told: string, rows: readonly NeverRead[] = NEVER_READ): told is NeverReadWord => rows.some((row) => row.word === told)
