import { flattenToRoot } from '../model/diagrams'
import { newId } from '../model/ids'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'

/**
 * THE COPY OF A WHOLE DIAGRAM, as "Duplicate tab" makes it: a diagram of its own from its first moment. It has
 * an id of its own before anything keeps it, so no tab, no file, no row of the recent diagrams and no place of
 * the workspace takes it for the first. The ids inside the drawing stay: what points at them points at them in
 * the copy.
 */

/** `name` in `most` letters at the most, never cut through the middle of a sign that is written in two halves. */
function cutTo(name: string, most: number): string {
  const cut = name.slice(0, most)
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut
}

/**
 * The name of a copy of the diagram called `name`: that name with "copy" at its end, and with a number from 2 on
 * where one of `taken` is called so already. A long name is cut so that the end fits.
 */
export function copyName(name: string, taken: readonly string[]): string {
  const named = (mark: string): string => `${cutTo(name.trim(), LIMITS.name - mark.length - 1).trimEnd()} ${mark}`.trimStart()
  let copy = named('copy')
  for (let n = 2; taken.includes(copy); n++) copy = named(`copy ${n}`)
  return copy
}

/**
 * A copy of the whole document as a file of it would hold it at this moment: every diagram inside a shape,
 * whichever is open, with the top of the drawing open. `taken`: the names of the diagrams that are open.
 */
export function duplicateOf(doc: ArchDocument, taken: readonly string[]): ArchDocument {
  const whole = flattenToRoot(doc)
  return { ...whole, id: newId('d'), name: copyName(whole.name, taken) }
}
