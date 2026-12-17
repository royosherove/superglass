import { showsNothing, withoutUnseen } from '../api/unseen.ts'
import { lastOf } from '../drop/words.ts'
import { fileEndsRead, fileEndWritten } from '../model/fileEnds.ts'
import { cleanerOf } from '../model/line.ts'

/** The ending that a newly saved diagram's file gets. Compound, so the file still opens as JSON everywhere. */
export const FILE_EXTENSION = fileEndWritten('drawing')

/**
 * What a browser or a file manager writes before the last ending of a second copy of a file: " (1)", " copy",
 * " copy 2", " - Copy", " 2", "-1". Each mark is read ONE way (the number of " copy 2" is the mark " 2" behind
 * the mark " copy"), so a name that repeats a mark many times is read in one pass, also where it ends as no
 * diagram's name does.
 */
const COPY_MARK = String.raw`(?: \(\d+\)| copy| - copy| \d+|-\d+)`

/** A text as a pattern reads it to the letter. */
const literally = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)

/** The end of a name under one ending of a saved diagram: the two halves of the ending, with the marks of a copy between them where it is a second copy. */
function endOfName(ending: string): RegExp {
  const last = ending.lastIndexOf('.')
  return new RegExp(`${literally(ending.slice(0, last))}${COPY_MARK}*${literally(ending.slice(last))}$`, 'i')
}

/** Every ending under which a saved diagram is read, today's first, each with the end of a name that has it. */
const DIAGRAM_NAMES = fileEndsRead('drawing').map((ending) => ({ ending, end: endOfName(ending) }))

/**
 * The ending of a saved diagram's name as the declaration spells it, whatever the name's capitals and also
 * where the name is a second copy's; nothing for any other name.
 */
export function diagramEnding(name: string): string | undefined {
  const last = lastOf(name)
  return DIAGRAM_NAMES.find(({ end }) => end.test(last))?.ending
}

/**
 * Whether a file's name is a saved diagram's, whatever its capitals, or the name that a second copy of one is
 * given: it is a diagram by its own word, and a broken one is the opener's to say. The drop asks it, and the
 * opener's advice for a file that is none.
 */
export const namedAsDiagram = (name: string): boolean => diagramEnding(name) !== undefined

/** Longest name before the extension, in characters: comfortably inside every file system's limit. */
const MAX_BASE_LENGTH = 80

/**
 * Characters that cannot be part of a file name on Windows, macOS or Linux, and the control characters. The
 * invisible ones, a direction override among them, are gone by then (`withoutUnseen`).
 */
// oxlint-disable-next-line no-control-regex -- control characters are part of what a file name must not contain
const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/g

/** A character that no file name holds is a space, and a run of them and of white space is one space: one walk over a name that may be as long as the file it came in. */
const withSpaces = cleanerOf({ blanks: new RegExp(`${FORBIDDEN.source}|\\s`) })

/** Names Windows keeps for devices, with or without an extension. */
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

/**
 * A name made safe for any file system, without an extension and without its invisible characters; `fallback`
 * when nothing that a person sees is left of it.
 * `extension` is what is taken off the end first: the extension the name will be given, in the forms it may
 * already end with.
 */
function baseName(name: string, fallback: string, extension: RegExp): string {
  // Something named after the file it was opened from must not grow a second extension.
  let base = withSpaces(withoutUnseen(name).normalize('NFC').replace(extension, ''))
  // By code point, so a character outside the basic plane is never cut in half. The characters that are kept take
  // two units each at the most: the rest is cut off first, so that no list is made of every letter of a long name.
  base = Array.from(base.slice(0, 2 * MAX_BASE_LENGTH)).slice(0, MAX_BASE_LENGTH).join('')
  // Windows drops trailing dots and spaces; a leading dot hides the file on macOS and Linux.
  base = base.replace(/^[. ]+|[. ]+$/g, '')
  if (showsNothing(base)) base = fallback
  const kind = fallback.split(' ').pop() ?? ''
  if (RESERVED.test(base)) return `${base} ${kind}`
  // Windows reads everything before the first dot as the device name, so `con.backup` is refused as well.
  if (RESERVED.test(base.split('.')[0].trim())) return `${kind.charAt(0).toUpperCase()}${kind.slice(1)} ${base}`
  return base
}

/** What a diagram's name may end with already: either ending of a saved diagram, else `.json`, each in any capitals. */
const ENDING_IN_NAME = new RegExp(`(?:${[...fileEndsRead('drawing'), '.json'].map(literally).join('|')})$`, 'i')

/**
 * The file name a diagram is saved under: its own name made safe for any file system, plus the extension.
 * "Payments: v2/draft" becomes "Payments v2 draft.superglass.json". The extension is the one of the file that the
 * diagram is known to live in, so that one file is kept for a diagram whatever ending that file has, and the
 * ending of a newly saved diagram where it lives in no file or in one whose name is no saved diagram's.
 *
 * @param livesIn the name of the file that the diagram is known to live in
 */
export function fileNameFor(diagramName: string, livesIn: string | null = null): string {
  const ending = (livesIn === null ? undefined : diagramEnding(livesIn)) ?? FILE_EXTENSION
  return baseName(diagramName, 'Untitled diagram', ENDING_IN_NAME) + ending
}

/** The ending that a newly saved run's file gets. Compound, like a diagram's, so it still opens as JSON. */
export const RUN_FILE_EXTENSION = fileEndWritten('run')

/** What a scenario's name may end with already: every ending of a run's file, else `.json`, each in any capitals. */
const RUN_ENDING_IN_NAME = new RegExp(`(?:${[...fileEndsRead('run'), '.json'].map(literally).join('|')})$`, 'i')

/** The file name a run is saved under: the name of the scenario it ran, made safe, plus the extension. */
export function runFileNameFor(scenarioName: string): string {
  return baseName(scenarioName, 'Untitled run', RUN_ENDING_IN_NAME) + RUN_FILE_EXTENSION
}
