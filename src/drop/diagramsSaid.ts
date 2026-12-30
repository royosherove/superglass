/**
 * THE ONE MESSAGE OF A DROP THAT BRINGS SEVERAL DIAGRAMS: how many were opened, and after that whatever of the
 * drop was not and why. A drop of one diagram has the sentences of the opened file and none of these. Pure.
 */
import { firstFew, firstFewSaid, saidName } from './words'

/** What became of the files of a drop that brought several diagrams. Files are given by their names. */
export interface DiagramsOpened {
  /** How many diagrams stand in tabs: a draw.io file may bring several. */
  opened: number
  /** The opened files of which there is more to say than that they were opened, each with that sentence: what was repaired in it or left out of it. */
  notes: ReadonlyArray<{ file: string; said: string }>
  /** Why each file that could not be opened was not: a sentence that names it. */
  refused: readonly string[]
  /** The files whose diagram was open in a tab before. */
  already: readonly string[]
  /** The files that hold a recorded run, which belongs to one drawing. */
  runs: readonly string[]
  /** The files that are neither. */
  left: readonly string[]
  /** How many diagram files found no free tab, and the sentence of a full row of tabs, without its full stop. */
  noTab: number
  full: string
  /** How many diagram files Esc left unopened. */
  stopped: number
}

/** Said of diagrams that are let go while those of an earlier drop are still being opened. */
export const WHILE_OPENING = 'The diagrams of the last drop are still being opened, so nothing else was opened or added. Try again when they are open.'

const counted = (files: number, one: string, several: string): string => `${files.toLocaleString('en-US')} ${files === 1 ? one : several}`

const named = (file: string): string => saidName(file, 'one file')

const openedWords = (opened: number): string =>
  opened === 0 ? 'No diagram was opened.' : opened === 1 ? 'Opened 1 diagram.' : `Opened ${counted(opened, 'diagram', 'diagrams')}, each in a tab of its own.`

/** The reasons of the first few files that could not be opened, and how many others there are. */
function whyNot(refused: readonly string[]): string[] {
  const { named: few, more } = firstFew(refused)
  return more > 0 ? [...few, `${counted(more, 'more file', 'more files')} could not be opened.`] : [...few]
}

/** One file's sentence whole; several files by their names, since a message that holds each one's sentence is read by nobody. */
const notesWords = (notes: DiagramsOpened['notes']): string[] =>
  notes.length === 1
    ? [notes[0].said]
    : ofFiles(
        notes.map(({ file }) => file),
        '',
        'were repaired or have something left out: open one by itself to read what.',
      )

/** What is said of files of one kind, named one by one and the others counted: nothing where there is none. */
function ofFiles(files: readonly string[], one: string, several: string): string[] {
  if (files.length === 0) return []
  const which = firstFewSaid(files, named)
  return [`${which} ${files.length === 1 ? one : several}`]
}

/** How many diagram files were not opened, as a sentence says it before or after why. */
const notOpened = (files: number): string => `${counted(files, 'diagram file was', 'diagram files were')} not opened`

/**
 * The one message of such a drop: what was not opened stands before what is said of the opened, since a line may show
 * its beginning alone. It is an error, which stays until it is read, where anything of the drop was not opened.
 */
export function diagramsOpenedWords(drop: DiagramsOpened): { message: string; tone: 'success' | 'info' | 'error' } {
  const { opened, notes, refused, already, runs, left, noTab, full, stopped } = drop
  const sentences = [
    openedWords(opened),
    ...whyNot(refused),
    ...(noTab > 0 ? [`${notOpened(noTab)}. ${full}.`] : []),
    ...(stopped > 0 ? [`Stopped: ${notOpened(stopped)}.`] : []),
    ...ofFiles(runs, 'is a recorded run: drop it by itself to open it.', 'are recorded runs: drop one by itself to open it.'),
    ...ofFiles(left, 'was left out: beside a diagram only diagrams are opened.', 'were left out: beside a diagram only diagrams are opened.'),
    ...ofFiles(already, 'was open in a tab already, which stays as it is.', 'were open in tabs already, which stay as they are.'),
    ...notesWords(notes),
  ]
  const missed = refused.length + noTab + runs.length + left.length > 0
  return { message: sentences.join(' '), tone: missed ? 'error' : notes.length + already.length + stopped > 0 ? 'info' : 'success' }
}
