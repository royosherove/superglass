import { cutToBytes } from '../model/line'
import { pathPart } from './scaffold/pathPart'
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

/** The longest name of a drawing in a file name, in bytes: a disk takes 255 for the whole. */
const LONGEST_DRAWING = 120

/** What a disk of some system takes in no file name. */
const NEVER_IN_A_NAME = /[<>:"/\\|?*]/

/** What Windows keeps for its devices, whatever follows a dot after it. */
const DEVICE = /^(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[0-9¹²³])\s*(\.|$)/i

/** The name of a drawing as the name of a file begins: as it is where every disk takes it, else as `pathPart` writes it. */
function drawingPart(id: string): string {
  const plain = id !== '' && isReadWhole(id) && !NEVER_IN_A_NAME.test(id) && !/^[.\s-]/.test(id) && !DEVICE.test(id)
  return plain && cutToBytes(id, LONGEST_DRAWING) === id ? id : cutToBytes(pathPart(id, 'diagram'), LONGEST_DRAWING)
}

/** A diagram inside a shape, by its id and its name. */
export interface Inside {
  id: string
  name: string
}

const insidePart = (text: string): string => [...pathPart(text, '')].slice(0, LONGEST_PART).join('').replace(/-+$/, '')

/** The name of the file of a drawing, or of a diagram inside it, without its extension. */
export function stemOf(drawing: string, inside: Inside | null): string {
  const level = inside === null ? '' : `--${[insidePart(inside.id), insidePart(inside.name)].filter((part) => part !== '').join('-')}`
  const name = `${drawingPart(drawing)}${level}`
  return DEVICE.test(name) ? `${name}-diagram` : name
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
