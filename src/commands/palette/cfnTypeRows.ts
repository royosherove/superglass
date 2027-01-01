import { CFN_TYPES_GROUP, cfnTypesByName, cfnTypesByWords, namesCfnType } from '../../model/cfnFind'
import { readingsOf } from '../../find/asOneWord'
import { cfnTypeCommands } from '../defs/insertCfn'
import { paletteRows } from './model'
import type { PaletteItem, PaletteRow } from './model'
import { withoutQuestion } from './order'

/**
 * AWS CloudFormation's resource types in the list of commands. Their commands are hidden from the list
 * (../defs/insertCfn.ts), so the list's own rows are made as if there were no type. Here the few types that what
 * was typed finds are laid behind the whole list, what the drawing holds among it (./onDrawing.ts): no row of the
 * list turns for a type, and a name on the drawing keeps its place. AWS's own name of a type
 * ("AWS::Lambda::Function", or the beginning of one) can mean nothing else: there the types lead. With nothing
 * typed, and for one or two letters, there is none. Which types a typing finds is the model's to say
 * (model/cfnFind.ts), as for the Library.
 */

/** How many types one search lists. */
export const TYPES_SHOWN = 8

/** A shorter typing finds no type by its words: here every key is a search of the whole list of commands. */
const FEWEST_LETTERS = 3

const isItem = (row: PaletteRow): row is PaletteItem => row.type === 'command'

/**
 * The rows of the list, whatever they are, with the types that what was typed finds around them. Typed by name,
 * the types stand as the list of types has them; typed by words, in the order the list's own rules give those
 * few among themselves.
 */
export function withCfnTypes<Row>(rows: Row[], query: string): Array<Row | PaletteItem> {
  const typed = withoutQuestion(query).trim().toLowerCase()
  const named = namesCfnType(typed)
  // By name the first of them are known before a row is made; by words the list's rules say which are the best.
  const found = named ? cfnTypesByName(cfnTypeCommands(), typed).slice(0, TYPES_SHOWN) : cfnTypesByWords(cfnTypeCommands(), readingsOf(typed).at(-1) ?? typed, FEWEST_LETTERS)
  if (found.length === 0) return rows
  const types = paletteRows(
    found.map((type) => type.command),
    named ? '' : query,
  )
    .filter(isItem)
    .slice(0, TYPES_SHOWN)
    .map((row) => ({ ...row, showGroup: true, groupName: CFN_TYPES_GROUP }))
  return named ? [...types, ...rows] : [...rows, ...types]
}
