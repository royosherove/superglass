import { checkShapePicture, readIconSet, ROOT_SAYS_LISTED, SET_RULES } from '../../art/check'
import type { ReadIconSet } from '../../art/check'
import { drawableConcepts, ELSE_FRAME, familyNamed, grammarFamilies } from '../../art/grammar'
import type { IconGrammar } from '../../art/grammar'
import { isOutsideSet, shapeThemes } from '../../art/registry'
import { formatCount } from '../../factory/words'
import { jsonOf } from '../../model/line'
import { canNameShapes } from '../../packs/id'
import { describe, inMarks, isRecord } from '../format'
import { lettersAlone } from './card'
import { counted } from './leftSays'
import type { PackSetFiles } from './manifest'
import { ICON_SET, SET_GRAMMAR } from './packPath'

/**
 * The icon set of a pack: the files of its folder `iconSet/`, read as the content of an icon set.
 *
 * `iconSet/grammar.json` is the set's grammar and each `iconSet/<concept id>.svg` the picture of that concept:
 * what an icon set that is added as an extension says in one file. Both come through the ONE check of an icon
 * set (`readIconSet`, src/art/check.ts), so a set is the same content whichever way it came, and no bound of a
 * set stands here a second time. A sentence of the check that would name what a file of the pack says is said
 * here in the app's own words: the card of a pack says no word of a file.
 *
 * Pure: it reads no folder. Whoever read the files, within the bounds of a pack, hands their text.
 */

/** What stands before a pack's folder's name in the id of its icon set, as before the name of every extension's id. */
const FROM_OUTSIDE = 'x-'

/**
 * The id that the icon set of a pack goes by, in a drawing and wherever sets are kept by their ids: `x-` and the
 * pack's folder's name, which is an id that an extension can have too (src/extend/id.ts). Null where the folder's
 * name cannot stand in an id.
 */
export function packSetId(folder: string): string | null {
  return canNameShapes(folder) ? `${FROM_OUTSIDE}${folder}` : null
}

/** The folder's name of the pack whose icon set goes by this id; null for an id that the set of no pack has. */
export function packOfSetId(id: string): string | null {
  const folder = id.startsWith(FROM_OUTSIDE) ? id.slice(FROM_OUTSIDE.length) : ''
  return canNameShapes(folder) ? folder : null
}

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

/** How a set keeps a picture: what the one check holds a picture to, in the app's words. */
const SET_KEEPS = `in the artwork format alone, its root saying ${ROOT_SAYS_LISTED} and nothing else, with a body, no transform, sides of ${SET_RULES.minSide} to ${SET_RULES.maxSide} units, and ${SET_RULES.maxElements} elements and ${formatCount(SET_RULES.picture)} characters at the most`

/**
 * A sentence for each picture that the one check faults by itself. The check's sentences name what the picture
 * says (an element, an attribute); here the picture is said by its file, with how a set keeps one.
 */
function picturesNotKept(pictures: PackSetFiles['pictures']): string[] {
  const faulted = pictures.filter(({ name, svg }) => checkShapePicture(name, svg).length > 0)
  return faulted.map(({ name }) => `${inMarks(`${ICON_SET}/${name}.svg`)} is not written as a set keeps a picture: ${SET_KEEPS}.`)
}

/** The fields that a grammar has: the names that the app itself writes. */
const GRAMMAR_SAYS: Readonly<Record<keyof IconGrammar, true>> = { paper: true, ink: true, pen: true, dash: true, corner: true, frames: true, sign: true }
const GRAMMAR_FIELDS = Object.keys(GRAMMAR_SAYS)

/**
 * What `grammar.json` says as the one check is asked about it: without the keys that no grammar has, and with
 * no name in "frames" that is no family of concepts. The check names each such key; here they are counted in a
 * sentence of `problems`, and a key that the app knows is named as the check names it.
 */
function grammarKnown(said: unknown, problems: string[]): unknown {
  if (!isRecord(said)) return said
  const fields = Object.entries(said).filter(([key]) => GRAMMAR_FIELDS.includes(key))
  const unknown = Object.keys(said).length - fields.length
  if (unknown > 0) problems.push(`The grammar says ${counted(unknown, 'field')} that a grammar does not have. Its fields: ${GRAMMAR_FIELDS.join(', ')}.`)
  const known = Object.fromEntries(fields)
  if (!isRecord(known.frames)) return known
  const families = Object.entries(known.frames).filter(([key]) => key === ELSE_FRAME || familyNamed(key) !== undefined)
  const strange = Object.keys(known.frames).length - families.length
  if (strange > 0) problems.push(`The grammar's "frames" says ${counted(strange, 'name')} that ${strange === 1 ? 'is' : 'are'} no family of concepts. Families: ${grammarFamilies().join(', ')}; and "${ELSE_FRAME}" for the rest.`)
  return { ...known, frames: Object.fromEntries(families) }
}

/**
 * The content of a pack's icon set as the registry takes it: each picture as the app writes it out, the grammar
 * with every field. `content` is null where the set has a fault, with a sentence for each: a set is whole or left.
 * The check of the whole set is asked once every picture is one that a set keeps.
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
  problems.push(...picturesNotKept(pictures))
  if (problems.length > 0) return { content: null, problems }
  const input = { ...(pictures.length > 0 && { pictures: Object.fromEntries(pictures.map(({ name, svg }) => [name, svg])) }), ...(said !== undefined && { grammar: grammarKnown(said, problems) }) }
  const read = readIconSet(input)
  return problems.length > 0 ? { content: null, problems: [...problems, ...read.problems] } : read
}
