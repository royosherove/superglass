import { sha256 } from '../files/sha256'
import { cutToBytes } from '../model/line'
import { LONGEST_PATH_PART, pathPart } from './scaffold/pathPart'
import { isPath } from './shellWord'
import { withoutUnseen } from './unseen'

/**
 * What the files made of several diagrams are called before their extension, whoever makes them: `shop` for a
 * diagram, and for a diagram inside a shape `shop--g1-inside-the-till`, the drawing, its id and its name. A
 * drawing may come from anybody, so each part is held to what can stand in ONE file name on every system: no
 * separator, no mark that nobody sees, no name that a system keeps for a device.
 */

/** The most files that one export of several makes. */
export const MOST_FILES = 500

/** Whether a person reads a name whole: on one line, with no control and no invisible character, and no blank or dot at its end. */
export function isReadWhole(name: string): boolean {
  return isPath(name) && withoutUnseen(name) === name && !/[\s.]$/.test(name)
}

/** The longest id and the longest name of a diagram inside that stand in a file name, in letters. */
const LONGEST_PART = 40

/** The longest name of a drawing in a file name, in bytes. */
const LONGEST_DRAWING = 120

/** The longest name of a file, in bytes and with its extension: a disk takes 255, and some folders are kept by programs that take less. */
export const LONGEST_FILE_NAME = 200

/** What is kept free of a name for what may still stand behind it: a word, a number and the longest extension. */
const BEHIND = 28

/** What a disk of some system takes in no file name. */
const NEVER_IN_A_NAME = /[<>:"/\\|?*]/

/** What Windows keeps for its devices, whatever follows a dot after it. */
const DEVICE = /^(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[0-9¹²³])\s*(\.|$)/i

/** The name of a drawing as the name of a file begins: as it is where every disk takes it, else as `pathPart` writes it. `cut`: letters are missing at its end. */
function drawingPart(id: string): { part: string; cut: boolean } {
  const plain = id !== '' && isReadWhole(id) && !NEVER_IN_A_NAME.test(id) && !/^[.\s-]/.test(id) && !DEVICE.test(id)
  if (plain && cutToBytes(id, LONGEST_DRAWING) === id) return { part: id, cut: false }
  const written = pathPart(id, 'diagram')
  const part = cutToBytes(written, LONGEST_DRAWING)
  return { part, cut: part !== written || [...id].length > LONGEST_PATH_PART }
}

/** A diagram inside a shape, by its id and its name. */
export interface Inside {
  id: string
  name: string
}

const insidePart = (text: string): string => [...pathPart(text, '')].slice(0, LONGEST_PART).join('').replace(/-+$/, '')

/** Eight digits that stand for a text: another text has others. */
const markOf = (text: string): string => sha256(new TextEncoder().encode(text)).slice(0, 8)

/**
 * The name of the file of a drawing, or of a diagram inside it, without its extension. One that is cut ends in a mark
 * made of all that it stands for: two that begin alike stay apart, and the next export gives the same names.
 */
export function stemOf(drawing: string, inside: Inside | null): string {
  const level = inside === null ? '' : `--${[insidePart(inside.id), insidePart(inside.name)].filter((part) => part !== '').join('-')}`
  const { part, cut } = drawingPart(drawing)
  const name = `${part}${level}`
  if (DEVICE.test(name)) return `${name}-diagram`
  const most = LONGEST_FILE_NAME - BEHIND
  if (!cut && cutToBytes(name, most) === name) return name
  const mark = `-${markOf(JSON.stringify([drawing, inside?.id, inside?.name]))}`
  return `${cutToBytes(name, most - mark.length).replace(/-+$/, '')}${mark}`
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
