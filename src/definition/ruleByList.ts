import { takesValue, valueKindOf } from './conditionValues'
import type { NamesInFile, ValueKind } from './conditionValues'
import type { Condition } from './kinds'
import { PART, entryOf } from './map'
import type { DefinitionMap, FormWords } from './map'

/**
 * The rule of a gate as a definition file takes it. The form lists the conditions that a rule can name: for each
 * its name, the gates at which it is read (none named: at every gate) and the keys of its values, each with the
 * kind of value that it takes. Of the conditions that a rule says, a file takes those that the list names, at
 * that gate, with the keys of the list and no other, and with values of those kinds. This file asks the list, and
 * what a file holds where a value names a thing of it: it reads no drawing and says no sentence.
 */

type Listed = FormWords['conditions'][number]

/** A value that is not of its kind: the condition that says it, its key, and the kind that the key takes. */
export interface WrongValue {
  readonly when: string
  readonly key: string
  readonly kind: ValueKind
}

/** A rule as it was held against the list. */
export interface RuleHeld {
  /** The conditions that a file takes, in their order. */
  readonly kept: readonly Condition[]
  /** The others, in their order: the names of those that the list does not name, of those that are read at other gates, and of those that say other keys than the list gives them; and those that say a value of another kind. */
  readonly left: { readonly name: readonly string[]; readonly gate: readonly string[]; readonly keys: readonly string[]; readonly value: readonly WrongValue[] }
}

/** The conditions of a list by their names: a table of the names of the list alone, made once for a list. */
const tables = new WeakMap<FormWords['conditions'], ReadonlyMap<string, Listed>>()
function byName(map: DefinitionMap): ReadonlyMap<string, Listed> {
  const made = tables.get(map.form.conditions) ?? new Map(map.form.conditions.map((listed): [string, Listed] => [listed.when, listed]))
  if (!tables.has(map.form.conditions)) tables.set(map.form.conditions, made)
  return made
}

/** Whether a condition says each key that the list gives it, once, and no other. */
const saysItsKeys = (row: Condition, listed: Listed): boolean => row.values.length === listed.values.length && listed.values.every((value) => row.values.some(([key]) => key === value.key))

/** The first value of a condition that is not of the kind that the list gives its key; nothing where each is, and for a kind that is not held. */
function wrongValue(row: Condition, listed: Listed, map: DefinitionMap, inFile: () => NamesInFile): WrongValue | undefined {
  for (const { key, kind: name } of listed.values) {
    const kind = valueKindOf(name)
    const line = row.values.find(([each]) => each === key)?.[1]
    if (kind !== undefined && line !== undefined && !takesValue(kind, line, map, inFile)) return { when: row.when, key, kind }
  }
  return undefined
}

/**
 * The conditions of a rule held against the list, for a slot that `is` this. The gate is asked only where the
 * slot is a gate of the map: any other thing that says such a rule is held by the names, the keys and the values alone.
 */
export function ruleHeld(rows: readonly Condition[], is: string | undefined, map: DefinitionMap, inFile: () => NamesInFile): RuleHeld {
  const list = byName(map)
  const gate = is !== undefined && entryOf(map, is)?.part === PART.gate ? is : undefined
  const kept: Condition[] = []
  const left = { name: [] as string[], gate: [] as string[], keys: [] as string[], value: [] as WrongValue[] }
  for (const row of rows) {
    const listed = list.get(row.when)
    if (listed === undefined) left.name.push(row.when)
    else if (gate !== undefined && listed.at.length > 0 && !listed.at.includes(gate)) left.gate.push(row.when)
    else if (!saysItsKeys(row, listed)) left.keys.push(row.when)
    else {
      const wrong = wrongValue(row, listed, map, inFile)
      if (wrong) left.value.push(wrong)
      else kept.push(row)
    }
  }
  return { kept, left }
}

/** The keys that the list gives a condition; none where it does not name it. */
export const keysListed = (map: DefinitionMap, when: string): readonly string[] => byName(map).get(when)?.values.map((value) => value.key) ?? []

/** The kind of a value that is a sentence of a person. */
const SENTENCE = 'sentence'

/** The condition of the list for a reason of one's own: the one that every gate reads and that takes one sentence, with the key of that sentence; nothing where the list has none. */
export function ownCondition(map: DefinitionMap): { readonly when: string; readonly key: string } | undefined {
  const own = map.form.conditions.find((listed) => listed.at.length === 0 && listed.values.length === 1 && listed.values[0].kind === SENTENCE)
  return own && { when: own.when, key: own.values[0].key }
}
