import { fileNameParts } from '../../model/fileEnds'
import { capProblems, inMarks, kindNamed, parseExtension } from '../format'
import type { Extension } from '../format'
import { kindOf, workAtHand } from '../kinds'
import { kindsWithRow } from '../ways'
import { byNumber } from './card'
import { LEFT_SAYS, MEMBER_LEFT } from './leftSays'
import { PACK_LIMITS } from './manifest'
import { EXTENSIONS } from './packPath'
import { boundedTo } from './sentence'

/**
 * The views and rules that a pack brings in its folder of extensions, as their files were read: which of them
 * is a member, and one sentence for each file that is left.
 *
 * - THE DOOR IS THE ONE DOOR OF AN EXTENSION (`parseExtension`), asked as for a file that anyone sends: no stamp
 *   of the file is read, and what a member carries is what the door made, never the text of the file.
 * - THE ID OF A MEMBER IS WHAT STANDS BEFORE THE ENDING OF ITS FILE'S NAME, under either ending that is read.
 * - ITS KIND HAS A ROW OF ITS OWN among the ways to extend the app (`kindsWithRow`), as the kinds are registered
 *   when it is asked: a kind that a pack brings in a folder of its own is left, with where it goes.
 *
 * Pure: it reads no folder and no clock. Whoever read the files hands their names and their texts, and has
 * loaded the work of the kinds (`workOf`).
 */

/** One file of the folder of extensions that counts (`extensionFilesCounted`): its name there, and its text, or null where it could not be read. */
export interface ExtensionFileRead {
  name: string
  text: string | null
}

/** A member that a pack brings: the extension as the door made it, and its kind's sentence of what it adds (`KindWork.says`). */
export interface PackMember {
  extension: Extension
  says: string
}

/** What was made of one file: a member, with a sentence for each thing in its file that the door passed over; or the sentence of why it is left. */
export type ExtensionFileJudged = { member: PackMember; notes?: string[] } | { left: string }

/** A file of the folder as a sentence names it: under its folder, whole, in quotation marks that it cannot close. */
const fileSaid = (name: string): string => inMarks(`${EXTENSIONS}/${name}`)

/** A sentence about a file, as a sentence of a pack is said: within its room, and what is drawn as nothing by its number. */
const saidOf = (sentence: string): string => boundedTo(byNumber(sentence), PACK_LIMITS.sentence)
const leftAs = (sentence: string): ExtensionFileJudged => ({ left: saidOf(sentence) })

function judged({ name, text }: ExtensionFileRead, ids: Set<string>): ExtensionFileJudged {
  const where = fileSaid(name)
  if (text === null) return leftAs(LEFT_SAYS.unread(where))
  const leftFor = (why: string): ExtensionFileJudged => leftAs(LEFT_SAYS.shapeLeft(where, why))
  const named = kindNamed(text)
  const kind = named === null ? undefined : kindOf(named)
  // Its work is not asked: what reads such a kind is not loaded for the folder of extensions.
  if (kind && !kindsWithRow().includes(kind)) return leftFor(MEMBER_LEFT.ownFolder)
  const read = parseExtension(text)
  if (!read.ok) return leftFor(read.problems[0])
  const { extension, notes } = read
  if (fileNameParts('extension', name)?.stem !== extension.id) return leftFor(MEMBER_LEFT.otherId(extension.id))
  if (ids.has(extension.id)) return leftFor(MEMBER_LEFT.secondOfId(extension.id))
  ids.add(extension.id)
  // The door took the content, so the work of its kind is at hand.
  return { member: { extension, says: workAtHand(extension.kind)!.says(extension.content) }, ...(notes.length > 0 && { notes: capProblems(notes).map((note) => saidOf(LEFT_SAYS.shapeNote(where, note))) }) }
}

/**
 * What is made of the files of a pack's folder of extensions, one answer a file and in their order. No more
 * files are judged than a pack may bring: what stands past them has no answer.
 */
export function packExtensions(files: readonly ExtensionFileRead[]): ExtensionFileJudged[] {
  const ids = new Set<string>()
  return files.slice(0, PACK_LIMITS.extensionFiles).map((file) => judged(file, ids))
}
