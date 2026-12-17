import { createHash } from 'node:crypto'
import { cutToBytes } from '../src/model/line'

/** The most bytes of a file's name, as UTF-8, on the file systems that an export is written to. */
const MOST_BYTES = 255
/** The most letters of a phase's word in the name of a file: an id of a phase is no longer (src/model/validate.ts). */
const MOST_OF_PHASE = 80
/** The letters of the mark. */
const MARK_LETTERS = 8

/** A word as the name of a file carries it: every run of anything but letters, digits, "-" and "_" is one "-", so that nothing in it needs quoting. */
export const folded = (word: string): string => word.replace(/[^A-Za-z0-9_-]+/g, '-')

/**
 * The name of the file that `export_diagram` names itself for a drawing as of one phase:
 * `<drawing><inner>-<the phase's id, folded>-<mark>.<ending>`. `drawing` is the id of the drawing and `inner` what
 * of it stands behind that id in the name of a file without a phase ('' for the drawing itself).
 *
 * The folded id alone names no phase: two ids fold alike (`a.b`, `a:b`), and `<drawing>-<phase>` is also the name
 * of another drawing with no phase, since the id of a drawing may hold a dash. So the mark is always there: the
 * first letters of the SHA-256 of the three together. The same drawing as of the same phase gives the same name
 * every time, so an export made again replaces its own file. Where the name would pass what a file system takes,
 * the drawing and its inner give way at a whole letter; the mark is of the whole, so two cut names still differ.
 */
export function fileNameAsOf(drawing: string, inner: string, phase: string, ending: string): string {
  const mark = createHash('sha256')
    .update(JSON.stringify([drawing, inner, phase]))
    .digest('hex')
    .slice(0, MARK_LETTERS)
  const behind = `-${folded(phase).slice(0, MOST_OF_PHASE)}-${mark}.${ending}`
  return `${cutToBytes(`${drawing}${inner}`, MOST_BYTES - behind.length)}${behind}`
}
