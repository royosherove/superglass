import { conceptById } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { ownNameOfCopiedShape } from '../../ui/myShapes/copiedShapes'
import { fold, typedWords } from '../fuzzy'
import type { Command } from '../registry'
import { ROWS_AT_ONCE } from './layout'
import { whatRowIs } from './order'

/*
 * A shape whose whole name is typed is on the first screen of the list. The ranking keeps its order: such a shape
 * is never cut with the rows past the bound of a search, and where it would stand under the fold it takes one of
 * the last places above it. So a shape of a pack that a person copied in, which stands behind every row of the
 * list's own, is seen when its name is typed, however many shapes of the app hold that word.
 */

/** A name as it is held against what was typed: its words with one space between them, as the list compares letters. */
const asCompared = (text: string): string => fold(typedWords(text).join(' '))

/** The name and the label of each shape as they are compared, kept by the shape's own object: a shape that a copied pack lays anew is another object. */
const COMPARED = new WeakMap<ConceptSpec, { name: string; label: string }>()

function comparedOf(shape: ConceptSpec): { name: string; label: string } {
  let compared = COMPARED.get(shape)
  if (compared === undefined) {
    compared = { name: asCompared(shape.name), label: asCompared(shape.label) }
    COMPARED.set(shape, compared)
  }
  return compared
}

/**
 * The names that a shape's command is typed whole by, as they are compared: the shape's name and the label it is
 * laid with, and of a copied pack's shape the name of its own file, which its pack's name follows in the list. A
 * resource icon of AWS counts by its name alone: its label is a word that many share ("Rule", "Agent"), and such
 * an icon is listed only where the typing begins its own words. The list asks at every key, for every command:
 * the name and the label stand with the shape and are folded once; a copied shape's own name is read each time.
 */
function namesOf(command: Command): string[] {
  const { concept, resource } = whatRowIs(command.id)
  const shape = conceptById(concept)
  if (concept === undefined || shape === undefined) return []
  const { name, label } = comparedOf(shape)
  const own = ownNameOfCopiedShape(concept)
  return [name, ...(resource ? [] : [label]), ...(own === undefined ? [] : [asCompared(own)])]
}

/** The commands whose shape what was typed names whole. */
export function shapesNamed(commands: readonly Command[], typed: string): Set<Command> {
  const said = asCompared(typed)
  return new Set(said === '' ? [] : commands.filter((command) => namesOf(command).includes(said)))
}

/** The first `most` rows, and behind them every later row that `stays`. */
export function cutButFor<Row>(rows: readonly Row[], most: number, stays: (row: Row) => boolean): Row[] {
  return rows.filter((row, at) => at < most || stays(row))
}

/**
 * The rows with every named one among the first `atOnce`, as far as those hold them. A named row that stands
 * later takes one of their last places; the named keep the order they have, and the rows that make room stand
 * directly behind, in theirs. The first row never makes room: it is what Enter runs.
 */
export function namedAtOnce<Row>(rows: readonly Row[], isNamed: (row: Row) => boolean, atOnce = ROWS_AT_ONCE): Row[] {
  const late = new Set(rows.slice(atOnce).filter(isNamed))
  if (late.size === 0) return [...rows]
  const mayMakeRoom = rows.slice(1, atOnce).filter((row) => !isNamed(row))
  const makeRoom = new Set(mayMakeRoom.slice(Math.max(0, mayMakeRoom.length - late.size)))
  const stay = rows.slice(0, atOnce).filter((row) => !makeRoom.has(row))
  return [...stay, ...late, ...rows.filter((row, at) => makeRoom.has(row) || (at >= atOnce && !late.has(row)))]
}
