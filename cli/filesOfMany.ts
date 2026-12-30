import path from 'node:path'
import { pathPart } from '../src/api/scaffold/pathPart'
import { withoutUnseen } from '../src/api/unseen'
import { CliError, EXIT } from './errors'
import { isPath, pathInMarks } from './pathSaid'
import { isReadAsInstructions } from './readAsInstructions'

/**
 * What the files of one command over several diagrams are called: `shop.png` for a diagram, and for a diagram
 * inside a shape `shop--g1-inside-the-till.png`, the drawing, its id and its name. A drawing may come from
 * anybody, so each part is held to what can stand in ONE file name on every system: no separator, no mark that
 * nobody sees, no name that a system keeps for a device or that agent programs read as their instructions.
 */

/** Whether a person reads a name whole: on one line, with no control and no invisible character, and no blank or dot at its end. */
export function isReadWhole(name: string): boolean {
  return isPath(name) && withoutUnseen(name) === name && !/[\s.]$/.test(name)
}

/** The most files that one command makes. */
export const MOST_FILES = 500

/** The longest id and the longest name of a diagram inside that stand in a file name, in letters. */
const LONGEST_PART = 40

/** The longest name of a drawing in a file name, in bytes: a disk takes 255 for the whole. */
const LONGEST_DRAWING = 120

/** What a disk of some system takes in no file name. */
const NEVER_IN_A_NAME = /[<>:"/\\|?*]/

/** What Windows keeps for its devices, whatever follows a dot after it. */
const DEVICE = /^(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[0-9¹²³])\s*(\.|$)/i

const cutToBytes = (text: string, most: number): string => {
  let cut = ''
  for (const letter of text) {
    if (Buffer.byteLength(cut + letter) > most) break
    cut += letter
  }
  return cut
}

/** The name of a drawing as the name of a file begins: as it is where every disk takes it, else as `pathPart` writes it. */
function drawingPart(id: string): string {
  const plain = id !== '' && isReadWhole(id) && !NEVER_IN_A_NAME.test(id) && !/^[.\s-]/.test(id) && !DEVICE.test(id)
  if (plain && Buffer.byteLength(id) <= LONGEST_DRAWING) return id
  return cutToBytes(pathPart(id, 'diagram'), LONGEST_DRAWING)
}

/** A diagram inside a shape, by its id and its name. */
export interface Inside {
  id: string
  name: string
}

const insidePart = (text: string): string => [...pathPart(text, '')].slice(0, LONGEST_PART).join('').replace(/-+$/, '')

/** The name of the file of a drawing, or of a diagram inside it. `extension` has no dot. */
export function fileNameOf(drawing: string, inside: Inside | null, extension: string): string {
  const level = inside === null ? '' : `--${[insidePart(inside.id), insidePart(inside.name)].filter((part) => part !== '').join('-')}`
  const name = `${drawingPart(drawing)}${level}`
  const kept = DEVICE.test(name) || isReadAsInstructions(`${name}.${extension}`)
  return `${name}${kept ? '-diagram' : ''}.${extension}`
}

/** A name as a disk may compare it: capitals and the way an accent is written make no difference on every one. */
const compared = (name: string): string => name.normalize('NFKC').toUpperCase().toLowerCase()

/**
 * The names that the files of a run have taken. `take` gives a name to a file, and answers the label of the file
 * that has it already, where one has: that name is then not given again, for a disk would write the second over the first.
 */
export function namesTaken(): { take: (name: string, label: string) => string | undefined } {
  const held = new Map<string, string>()
  return {
    take: (name, label) => {
      const key = compared(name)
      const other = held.get(key)
      if (other === undefined) held.set(key, label)
      return other
    },
  }
}

/** Refuses a run of more files, or of more of what else it is asked for, than one command makes. @throws CliError (exit 4) */
export function refuseTooMany(count: number, what = 'files'): void {
  if (count > MOST_FILES) throw new CliError(`That is ${count} ${what}, and one run makes ${MOST_FILES} at the most. Name fewer diagrams.`, EXIT.refused)
}

/** Where a file of the run lies: under its name in the folder, and nowhere else. */
export function inFolderOf(folder: string, name: string): string {
  const where = path.join(folder, name)
  if (path.dirname(where) !== path.resolve(folder)) throw new CliError(`${pathInMarks(name)} is not the name of a file, so nothing was written.`, EXIT.refused)
  return where
}
