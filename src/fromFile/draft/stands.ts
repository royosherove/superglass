import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, NodeItem } from '../../model/types'
import { drawnFrom, NOT_KEPT, readNote, USUAL_FIGURES } from '../note'
import type { NoteRead } from '../note'
import { fileNamed } from '../words'
import { factOf, MADE_FROM, NOT_KNOWN } from './facts'
import { NO_GUIDE_YET } from './tail'

/**
 * WHAT STANDS in a drawing made from a file, counted by the app: the agent is not sent back to look, and its
 * words are not taken for it. Read from the document alone.
 */
export interface Stands {
  /** Shapes that say they were made from this file. */
  madeFrom: number
  /** Of those, the ones that say what is not known of them. */
  notKnown: number
  /** Shapes that say nothing of where they came from (the note and the file's own shape are not counted). */
  unsaid: number
  /** The file is in the drawing's table of files. */
  kept: boolean
  /** The drawing is marked as not meant to run. */
  marked: boolean
  /** The note that names the file; null where none stands. */
  note: NoteRead | null
  /** "Left out" begins with the words for a kind of file that has no guide yet. */
  noGuide: boolean
  /** The app's own lines of the note that do not stand to the letter. */
  changed: string[]
}

const isNoteOf = (node: NodeItem, file: string): boolean => node.kind === 'note' && node.label.includes(file)

export function whatStands(doc: Pick<ArchDocument, 'nodes' | 'files' | 'factory'>, file: string): Stands {
  const nodes = Object.values(doc.nodes)
  const isFileOf = (node: NodeItem): boolean => node.file !== undefined && doc.files?.[node.file]?.name === file
  const drawn = nodes.filter((node) => !isNoteOf(node, file) && !isFileOf(node))
  const made = drawn.filter((node) => factOf(node, MADE_FROM).includes(file))
  const note = readNote(doc, file)
  const noteHas = (line: string): boolean => nodes.some((node) => isNoteOf(node, file) && node.label.split('\n').some((own) => own.trim() === line))
  return {
    madeFrom: made.length,
    notKnown: made.filter((node) => factOf(node, NOT_KNOWN) !== '').length,
    unsaid: drawn.filter((node) => factOf(node, MADE_FROM) === '').length,
    kept: Object.values(doc.files ?? {}).some((entry) => entry.name === file),
    marked: notMeantToRun(doc),
    note,
    noGuide: note?.leftOut?.startsWith(NO_GUIDE_YET) ?? false,
    changed: note === null ? [] : [...(note.own.drawnFrom ? [] : [drawnFrom(file)]), ...(noteHas(USUAL_FIGURES) ? [] : [USUAL_FIGURES])],
  }
}

/** With nothing that keeps it from running, a drawing's usual figures would be judged as the company's own. */
export const NOT_MARKED = "Nothing marks the drawing as not meant to run: its times and rates would be judged as this company's."
export const NO_NOTE = 'No note stands on the drawing.'

const shapes = (n: number): string => `${n.toLocaleString('en-US')} shape${n === 1 ? '' : 's'}`

/** Not "drawn from": the message says that of every shape that stands, the note and the file's own among them, and two counts of one thing would have to be explained. */
const saysWhere = (file: string, n: number): string => `${shapes(n)} ${n === 1 ? 'says' : 'say'} where in ${fileNamed(file)} ${n === 1 ? 'it' : 'they'} came from`

/** THE ONE LINE of what stands: the last line of the page's message and of the command line's answer. */
export function standsSays(file: string, stands: Stands): string {
  const { madeFrom, notKnown, unsaid } = stands
  return [
    madeFrom > 0 ? `${saysWhere(file, madeFrom)}; ${notKnown === 1 ? '1 says' : `${notKnown === 0 ? 'none' : notKnown.toLocaleString('en-US')} say`} what is not known.` : '',
    madeFrom === 0 && unsaid === 0 ? `No shape was drawn from ${fileNamed(file)}.` : '',
    unsaid === 1 ? '1 shape does not say where it came from.' : unsaid > 1 ? `${shapes(unsaid)} do not say where they came from.` : '',
    stands.note === null ? NO_NOTE : '',
    ...stands.changed.map((line) => `The note no longer says, to the letter: ${fileNamed(line)}`),
    stands.kept ? '' : NOT_KEPT,
    stands.marked ? '' : NOT_MARKED,
  ]
    .filter((part) => part !== '')
    .join(' ')
}
