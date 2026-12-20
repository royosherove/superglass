import { readIconSet } from '../../art/check'
import type { ReadIconSet } from '../../art/check'
import { drawableConcepts } from '../../art/grammar'
import { isOutsideSet, shapeThemes } from '../../art/registry'
import { jsonOf } from '../../model/line'
import { describe } from '../format'
import { lettersAlone } from './card'
import type { PackSetFiles } from './manifest'
import { ICON_SET, SET_GRAMMAR } from './packPath'

/**
 * The icon set of a pack: the files of its folder `iconSet/`, read as the content of an icon set.
 *
 * `iconSet/grammar.json` is the set's grammar and each `iconSet/<concept id>.svg` the picture of that concept:
 * what an icon set that is added as an extension says in one file. Both come through the ONE check of an icon
 * set (`readIconSet`, src/art/check.ts), so a set is the same content whichever way it came, and no bound of a
 * set stands here a second time.
 *
 * Pure: it reads no folder. Whoever read the files, within the bounds of a pack, hands their text.
 */

/** How many files the folder of a set holds at the most: a picture for each concept that a set can draw, and the grammar. */
export function setFilesMost(): number {
  return drawableConcepts().length + 1
}

/**
 * Whether an icon set that comes with the app, or Classic shapes, goes by this name: a chooser lists a set by
 * its name alone. The names are held by their letters and digits, as the app's own name is (`lettersAlone`).
 */
export function setNameTaken(name: string): boolean {
  const said = lettersAlone(name)
  return shapeThemes().some((theme) => !isOutsideSet(theme.id) && lettersAlone(theme.name) === said)
}

/**
 * The content of a pack's icon set as the registry takes it: each picture as the app writes it out, the grammar
 * with every field. `content` is null where the set has a fault, with a sentence for each: a set is whole or left.
 */
export function packIconSet({ grammar, pictures }: PackSetFiles): ReadIconSet {
  const problems: string[] = []
  const names = new Set<string>()
  for (const { name } of pictures) {
    if (names.has(name)) problems.push(`Two files of the set are named ${describe(name)}: a concept has one picture.`)
    names.add(name)
  }
  let said: unknown
  try {
    said = grammar === null ? undefined : jsonOf(grammar)
  } catch {
    problems.push(`"${ICON_SET}/${SET_GRAMMAR}" is not JSON.`)
  }
  if (problems.length > 0) return { content: null, problems }
  const input = { ...(pictures.length > 0 && { pictures: Object.fromEntries(pictures.map(({ name, svg }) => [name, svg])) }), ...(said !== undefined && { grammar: said }) }
  return readIconSet(input)
}
