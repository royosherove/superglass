import { showBare, showWhole } from '../../api/fields'
import { conceptById } from '../../model/defaults'
import type { ShapeFilter } from '../../model/shapeFilter'

/**
 * A filter of shapes in a person's words, where it is simple enough to be said in a few: the concepts it names,
 * as the catalogue names them ("Production, Deploy or Release"), or the name it asks for. Null for any other
 * filter: a sentence is then said without. For a filter as read (./check.ts), whose concepts are ids. A name
 * and an id that the catalogue does not have are said on one line, their marks written out.
 */
export function shapesSaid(filter: ShapeFilter): string | null {
  if (Object.keys(filter).length !== 1) return null
  if (filter.concept !== undefined) return anyOf([filter.concept].flat().map((id) => conceptById(id)?.name ?? showBare(id)))
  if (filter.label !== undefined) return `shape named ${showWhole(filter.label)}`
  return null
}

/** "A", "A or B", "A, B or C". */
function anyOf(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`
}
