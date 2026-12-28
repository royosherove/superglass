import type { DefinitionMap } from './map'
import type { Line, Pair } from './oneLine'
import { BLOCK, KEPT_WORDS, SLOT } from './words'

/**
 * The kinds of value that a condition of a gate's rule takes, and whether a value is of its kind as the check of
 * a definition file reads it. A value is held as the file writes it: a number and a flag that stand bare are no
 * text there, and the words that some readers take for yes or no are no value at all. The words for a kind are
 * those of the writer's sentences (./said.ts). Whoever lets a person enter such a value reads the kinds, their levels
 * and their units here, so that what is entered is what a save takes.
 */

/** The things of a file that a value can name: the whole paths of its slots and of their parts, and the kinds of data that these hold. */
export interface NamesInFile {
  readonly paths: ReadonlySet<string>
  readonly holds: ReadonlySet<string>
}

/** A number and its unit, with what it is counted over where it says that: the unit is the first group. */
const AMOUNT = /^[0-9]+(?:\.[0-9]+)? ([A-Za-z]+)(?: per [A-Za-z][A-Za-z0-9 -]*)?$/
const COUNT = /^(?:0|[1-9][0-9]*)$/
const FLAG = /^(?:true|false)$/
/** The levels of a risk, as a file writes them, from the least. */
export const LEVELS = ['low', 'medium', 'high'] as const
const BLOCKS: readonly string[] = Object.values(BLOCK)

/** The text of a line where every reader of the file takes it for a text that says something. */
function textOf(line: Line): string | undefined {
  if (line.kind !== 'text' || line.text.trim() === '' || KEPT_WORDS.has(line.text.trim().toLowerCase())) return undefined
  return !line.quoted && (COUNT.test(line.text) || FLAG.test(line.text)) ? undefined : line.text
}

type Holds = (line: Line, map: DefinitionMap, inFile: () => NamesInFile) => boolean

/** A list of one text or more, each of which `has` takes. */
const listOf =
  (has: (item: string, map: DefinitionMap, inFile: () => NamesInFile) => boolean): Holds =>
  (line, map, inFile) =>
    line.kind === 'list' &&
    line.items.length > 0 &&
    line.items.every((each) => {
      const item = textOf(each)
      return item !== undefined && has(item, map, inFile)
    })

/** The kinds that are an amount, each with its units: lines, or the form's units of data. */
const UNITS = {
  lines: () => ['lines'],
  size: (map) => map.form.units.size,
} as const satisfies Readonly<Record<string, (map: DefinitionMap) => readonly string[]>>

/** An amount in one of the units of its kind. */
const amountIn =
  (kind: keyof typeof UNITS): Holds =>
  (line, map) =>
    UNITS[kind](map).includes(AMOUNT.exec(textOf(line) ?? '')?.[1] ?? '')

const KINDS = {
  level: (line) => LEVELS.some((level) => level === textOf(line)),
  names: listOf(() => true),
  lines: amountIn('lines'),
  count: (line) => line.kind === 'text' && !line.quoted && COUNT.test(line.text),
  slots: listOf((item, _map, inFile) => BLOCKS.includes(item) || inFile().paths.has(item)),
  classes: listOf((item, _map, inFile) => inFile().holds.has(item)),
  moves: listOf((item, map) => map.form.moves.includes(item)),
  size: amountIn('size'),
  sentence: (line) => textOf(line) !== undefined,
} as const satisfies Readonly<Record<string, Holds>>

export type ValueKind = keyof typeof KINDS
export const VALUE_KINDS = Object.keys(KINDS) as readonly ValueKind[]

/** The kind of that name; nothing for a kind of the form that is not held here. */
export const valueKindOf = (kind: string): ValueKind | undefined => VALUE_KINDS.find((each) => each === kind)

/** The units that an amount of this kind takes; none for a kind that is no amount. */
export const unitsOf = (kind: ValueKind, map: DefinitionMap): readonly string[] => (kind === 'lines' || kind === 'size' ? UNITS[kind](map) : [])

/** Whether a line is a value of this kind. `inFile` is asked only for a value that names a thing of the file. */
export const takesValue = (kind: ValueKind, line: Line, map: DefinitionMap, inFile: () => NamesInFile): boolean => KINDS[kind](line, map, inFile)

/** What these slots give a value to name, each slot by its path with its keys as the file writes them. */
export function namesInFile(slots: Iterable<readonly [path: string, pairs: readonly Pair[]]>): NamesInFile {
  const paths = new Set<string>()
  const holds = new Set<string>()
  const take = (path: string, pairs: readonly Pair[]): void => {
    paths.add(path)
    for (const [key, line] of pairs) {
      if (key === SLOT.holds && line.kind === 'list') for (const item of line.items) if (item.kind === 'text') holds.add(item.text)
      if (key === SLOT.parts && line.kind === 'mapping') for (const [part, own] of line.pairs) take(`${path}.${part}`, own.kind === 'mapping' ? own.pairs : [])
    }
  }
  for (const [path, pairs] of slots) take(path, pairs)
  return { paths, holds }
}
