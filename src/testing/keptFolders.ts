import { createDocument } from '../model/defaults'
import { bytesOfKept, keepFolder, keptFilesOf } from '../model/factoryFolder'
import type { ArchDocument } from '../model/types'
import type { OpenedFile } from '../openFactory/model'
import { fixtureFiles } from './factoryFolders'

/** Drawings that keep the files of a made-up factory folder (src/openFactory/fixtures), for the tests. */

/** The file of the made-up folders that may be run as a program. */
const PROGRAMS: readonly string[] = ['skills/ticket-reply/scripts/draft-reply']

/** The files of a made-up folder as a door opens them: the one that may be run carries its mark. */
export const openedFiles = (name: string): OpenedFile[] => fixtureFiles(name).map((file) => (PROGRAMS.includes(file.path) ? { ...file, program: true } : file))

/** A file that holds nothing: no made-up folder has one. */
export const EMPTY_FILE: OpenedFile = { path: 'stages/empty.md', bytes: new Uint8Array() }

/** The files of "odd" (one that is no text, one that begins with a byte order mark), of "ticket-line" under names of their own, and an empty one. */
export const MIXED_FILES: OpenedFile[] = [...openedFiles('odd'), ...openedFiles('ticket-line').filter((file) => file.path.startsWith('skills/')), EMPTY_FILE]

/** A drawing with one shape that keeps these files. */
export function drawingKeeping(files: readonly OpenedFile[] = MIXED_FILES): ArchDocument {
  const doc = createDocument('Kept')
  doc.factoryFolder = keepFolder(files)
  return doc
}

interface Compared {
  path: string
  program: boolean
  bytes: string
}

const compared = (path: string, program: true | undefined, bytes: Uint8Array): Compared => ({ path, program: program === true, bytes: Buffer.from(bytes).toString('hex') })

/** Files as a door opened them, in a form that two lists are held against each other in: every byte and every mark. */
export const asOpened = (files: readonly OpenedFile[]): Compared[] => files.map((file) => compared(file.path, file.program, file.bytes))

/** The files that a drawing keeps, in the same form. */
export const asKept = (doc: ArchDocument): Compared[] => keptFilesOf(doc).map((file) => compared(file.path, file.program, bytesOfKept(file)))
