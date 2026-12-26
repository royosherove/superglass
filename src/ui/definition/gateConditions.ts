import { asData } from '../../definition/kinds'
import type { Condition } from '../../definition/kinds'
import { NEED_TYPE, PART, entryOf } from '../../definition/map'
import type { DefinitionMap, Need } from '../../definition/map'
import { writeLine } from '../../definition/oneLine'
import type { Line } from '../../definition/oneLine'
import { itemsOf, listOf, sentence, word } from '../../definition/slotKeys'
import { FACT, GATE_NEED, conditionFact, conditionOf, needFact, needOf, slotIs } from '../../definition/words'
import type { NodeItem } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import type { ListEntry } from './needs'
import { NOT_A_LIST } from './words'

/**
 * THE CONDITIONS UNDER "When a person is asked", A ROW EACH: the rule alone; ./Conditions.tsx draws it. A gate
 * says its conditions in one fact (`needs.exception-rule`, a list) or in a fact each by number
 * (`needs.exception-rule.1`); a definition file writes the same list of both. A change of a row writes a fact
 * each and takes the one fact off. What reads as no list of conditions stays a text, as ./needs.ts shows it.
 */

/** The levels of a risk, as a file writes them, from the least. */
export const LEVELS = ['low', 'medium', 'high'] as const

/** The unit of an amount in lines, as a file writes it. */
const LINES = 'lines'

/** The key by which a condition names itself. */
const WHEN = 'when'

/** How the one value of a condition is entered. */
export type ValueEntry = 'level' | 'count' | 'amount' | 'sentence' | 'list'

/** The form's kinds of a condition's value, each by how it is entered. */
const ENTERED: Readonly<Record<string, ValueEntry>> = { level: 'level', count: 'count', lines: 'amount', size: 'amount', sentence: 'sentence', names: 'list', slots: 'list', classes: 'list', moves: 'list' }

/** The units that an amount of the form's kind takes: lines, or the form's units of data. */
const unitsOf = (kind: string, map: DefinitionMap): readonly string[] => (kind === 'lines' ? [LINES] : kind === 'size' ? map.form.units.size : [])

/** The words of a list that is said word by word: names are typed, the kinds of move are the form's. */
const wordsOf = (kind: string, map: DefinitionMap): readonly string[] | undefined => (kind === 'names' ? [] : kind === 'moves' ? map.form.moves : undefined)

/** A condition that the form reads at the selected gates. */
export interface Choice {
  /** Its name, as a file writes it. */
  when: string
  /**
   * The one value that it takes: its key, how it is entered, and the units of an amount. `words`: a list that is
   * said word by word, with the words that the form closes for it (none: any word is typed); a list without
   * them is typed on one line. Nothing where the condition takes no value.
   */
  takes?: { key: string; entry: ValueEntry; units: readonly string[]; words?: readonly string[] }
}

/** One row. */
export interface ConditionRow {
  /** The condition on one line: as its fact says it, or as a file writes it. */
  written: string
  /** The condition that it is, where the form reads it at these gates with a value of its kind; nothing for a row that is shown as written. */
  is?: Choice
  /** What its value says: a level, the digits of a count, the number of an amount, a sentence, a list as a file writes one; '' where it takes none. */
  value: string
  /** The unit of an amount. */
  unit?: string
}

/** One fact to say to one slot; an empty text takes the fact off. */
export interface Says {
  node: NodeItem
  fact: string
  text: string
}

/** One fact to say to every slot that takes it; an empty text takes the fact off. */
export interface SaidOnce {
  nodes: readonly NodeItem[]
  fact: string
  text: string
}

/**
 * What a change says, a fact and its text once for all the slots that take it: the facts that go first, then
 * the conditions in the order of their numbers. That is the order in which each slot would be said its own
 * facts alone, so its facts stand key for key as they would; and the store is asked once a fact, however many
 * slots are selected.
 */
export function saidOnce(says: readonly Says[]): SaidOnce[] {
  const once = new Map<string, { nodes: NodeItem[]; fact: string; text: string }>()
  for (const { node, fact, text } of says) {
    const key = JSON.stringify([fact, text])
    const said = once.get(key)
    if (said) said.nodes.push(node)
    else once.set(key, { nodes: [node], fact, text })
  }
  const all = [...once.values()]
  const place = ({ fact }: SaidOnce): number => conditionOf(fact)?.at ?? 0
  return [...all.filter(({ text }) => text === ''), ...all.filter(({ text }) => text !== '').sort((one, other) => place(one) - place(other))]
}

/** What a change of the rows writes; or why nothing is written: a slot has no room for the facts, or a fact would have more letters than a value holds. */
export type Change = { says: readonly Says[] } | { full: true } | { long: number }

export interface ConditionsShown {
  rows: readonly ConditionRow[]
  /** What "Add a condition" lists: the conditions that the form reads at every selected gate, in the form's order; one that takes no value and is said is not listed again. */
  list: readonly Choice[]
  /** The needs whose facts the rows took: they have no row of their own. */
  taken: ReadonlySet<string>
  /** A selected gate has no room for one condition more. */
  full: boolean
  /** What is said to the slots so that the rows read `next`, each a condition on one line. */
  change: (next: readonly string[]) => Change
}

const WHOLE = /^(?:0|[1-9][0-9]{0,14})$/
const NUMBER = /^(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,6})?$/

const bare = (text: string): Line => ({ kind: 'text', text, quoted: false })

const factsOf = (node: NodeItem): Record<string, string> => node.factory?.facts ?? {}

/** The gate's need of the rule, where the map lists it as a list of conditions. */
function ruleOf(node: NodeItem, map: DefinitionMap): { is: string; need: Need } | undefined {
  const is = slotIs(node, map)
  const entry = is === undefined ? undefined : entryOf(map, is)
  const need = entry?.part === PART.gate ? entry.needs?.find((each) => each.key === GATE_NEED.exceptionRule && each.type === NEED_TYPE.conditions) : undefined
  return is === undefined || need === undefined ? undefined : { is, need }
}

/** The conditions that the form reads at every one of these gates and whose value this panel can enter, in the form's order. */
function choicesAt(gates: readonly string[], map: DefinitionMap): Choice[] {
  return map.form.conditions.flatMap(({ when, at, values }): Choice[] => {
    if (at.length > 0 && !gates.every((gate) => at.includes(gate))) return []
    if (values.length === 0) return [{ when }]
    const [{ key, kind }, ...more] = values
    return more.length > 0 || !Object.hasOwn(ENTERED, kind) ? [] : [{ when, takes: { key, entry: ENTERED[kind], units: unitsOf(kind, map), words: wordsOf(kind, map) } }]
  })
}

/** What a value says in its row, where it is of the kind that the condition takes. */
function valueSaid(line: Line, takes: NonNullable<Choice['takes']>): { value: string; unit?: string } | undefined {
  if (line.kind === 'list') return takes.entry === 'list' && line.items.length > 0 ? { value: writeLine(line) } : undefined
  if (line.kind !== 'text') return undefined
  const { text, quoted } = line
  switch (takes.entry) {
    case 'level':
      return LEVELS.some((level) => level === text) ? { value: text } : undefined
    case 'count':
      return !quoted && WHOLE.test(text) ? { value: text } : undefined
    case 'amount': {
      const [number, unit, ...more] = text.split(' ')
      return !quoted && more.length === 0 && NUMBER.test(number) && takes.units.includes(unit) ? { value: number, unit } : undefined
    }
    case 'sentence':
      return text === '' ? undefined : { value: text }
    case 'list':
      return undefined
  }
}

/** A condition on one line, as a file writes it. */
const onOneLine = (condition: Condition): string => writeLine({ kind: 'mapping', pairs: [[WHEN, word(condition.when)], ...condition.values] })

/** The one condition that a text says on one line; nothing for any other text. */
function conditionIn(text: string, need: Need, map: DefinitionMap): Condition | undefined {
  const taken = asData(text, need, map.form.units)
  return 'value' in taken && taken.value.kind === 'conditions' && taken.value.rows.length === 1 ? taken.value.rows[0] : undefined
}

/** The row of a condition on one line: by its kind where it is one of `choices` with a value of that kind, else as written. */
function rowOf(written: string, choices: readonly Choice[], need: Need, map: DefinitionMap): ConditionRow {
  const condition = conditionIn(written, need, map)
  const is = condition === undefined ? undefined : choices.find((choice) => choice.when === condition.when)
  if (condition === undefined || is === undefined) return { written, value: '' }
  if (is.takes === undefined) return condition.values.length === 0 ? { written, is, value: '' } : { written, value: '' }
  const [first, ...more] = condition.values
  const said = first !== undefined && more.length === 0 && first[0] === is.takes.key ? valueSaid(first[1], is.takes) : undefined
  // A row is by its kind only where this panel would write the condition as it reads: a change then loses no letter of it.
  return said === undefined || conditionWritten(is, said.value, said.unit) !== onOneLine(condition) ? { written, value: '' } : { written, is, ...said }
}

/** The line of a value that was entered in its row; nothing where it is not of the kind that the condition takes. */
function valueLine(entered: string, takes: NonNullable<Choice['takes']>, unit?: string): Line | undefined {
  const text = entered.trim()
  switch (takes.entry) {
    case 'level':
      return LEVELS.some((level) => level === text) ? word(text) : undefined
    case 'count':
      return WHOLE.test(text) ? bare(text) : undefined
    case 'amount':
      return NUMBER.test(text) && unit !== undefined && takes.units.includes(unit) ? bare(`${text} ${unit}`) : undefined
    case 'sentence': {
      // One line, as a file writes a sentence; a plain word of it stands bare.
      const told = sentence(text)
      return told.kind === 'text' && told.text !== '' ? word(told.text) : undefined
    }
    case 'list': {
      const items = itemsOf(text)
      return items === undefined || items.length === 0 ? undefined : listOf(items)
    }
  }
}

/**
 * A condition on one line as a file writes it, with the value that was entered in its row (and the unit beside
 * it); nothing where the value is not of the kind that the condition takes.
 */
export function conditionWritten(choice: Choice, entered = '', unit?: string): string | undefined {
  const named: readonly [string, Line] = [WHEN, word(choice.when)]
  if (choice.takes === undefined) return writeLine({ kind: 'mapping', pairs: [named] })
  const value = valueLine(entered, choice.takes, unit)
  return value === undefined ? undefined : writeLine({ kind: 'mapping', pairs: [named, [choice.takes.key, value]] })
}

/**
 * The list of a condition's value as its row enters it word by word (./ListField.tsx); nothing for a row whose
 * value is no such list. What it hands back is the list as a file writes it, for `conditionWritten`: '' once
 * its last word is taken off.
 */
export function wordsEntry(row: ConditionRow): ListEntry | undefined {
  const { is } = row
  const words = is?.takes?.words
  if (is === undefined || words === undefined) return undefined
  const said = (text: string): readonly string[] => itemsOf(text) ?? []
  const written = (items: readonly string[]): string => writeLine(listOf(items))
  const more = (text: string, last: readonly string[]): string | undefined => {
    const has = said(text)
    const lacked = [...new Set(last)].filter((word) => !has.includes(word))
    return lacked.length === 0 ? undefined : written([...has, ...lacked])
  }
  const items = said(row.value)
  return {
    kind: 'list',
    open: words.length === 0,
    items,
    differ: false,
    unsaid: words.filter((word) => !items.includes(word)),
    typed: (text) => {
      const typed = itemsOf(text)
      return typed === undefined ? { refused: NOT_A_LIST } : { words: typed }
    },
    more,
    fewer: (text, place) => {
      const has = said(text)
      return place >= has.length ? undefined : has.length === 1 ? '' : written(has.filter((_, at) => at !== place))
    },
    longest: (last) => {
      const next = more(row.value, last)
      return next === undefined ? 0 : (conditionWritten(is, next)?.length ?? 0)
    },
  }
}

/** The conditions that one gate says. `behind`: the facts by number of a gate that also says the one fact; they keep their own rows until a change. */
interface Said {
  rows: readonly string[]
  behind: readonly string[]
}

/** The texts of the facts by number, in the order of their numbers. */
function byNumber(facts: Record<string, string>): string[] {
  return Object.entries(facts)
    .flatMap(([fact, text]): [number, string][] => {
      const row = conditionOf(fact)
      return row?.need === GATE_NEED.exceptionRule ? [[row.at, text]] : []
    })
    .sort(([one], [other]) => one - other)
    .map(([, text]) => text)
}

/** What a gate says; nothing where its one fact reads as no list of conditions, or as a list of none: that stays a text. */
function saidBy(node: NodeItem, need: Need, map: DefinitionMap): Said | undefined {
  const facts = factsOf(node)
  const numbered = byNumber(facts)
  if (!Object.hasOwn(facts, needFact(GATE_NEED.exceptionRule))) return { rows: numbered, behind: [] }
  const taken = asData(facts[needFact(GATE_NEED.exceptionRule)], need, map.form.units)
  if (!('value' in taken) || taken.value.kind !== 'conditions' || taken.value.rows.length === 0) return undefined
  return { rows: taken.value.rows.map(onOneLine), behind: numbered }
}

const same = (one: readonly string[], other: readonly string[]): boolean => one.length === other.length && one.every((text, at) => text === other[at])

/** What is said to a gate so that its rule reads `next`: what goes first, then a fact each from 1; and the facts of the rule that the gate has room for. */
function saysTo(node: NodeItem, next: readonly string[]): { room: number; says: Says[] } {
  const facts = factsOf(node)
  const mine = Object.keys(facts).filter((fact) => fact === needFact(GATE_NEED.exceptionRule) || conditionOf(fact)?.need === GATE_NEED.exceptionRule)
  const kept = new Map(next.map((text, at): [string, string] => [conditionFact(GATE_NEED.exceptionRule, at + 1), text]))
  const gone = mine.filter((fact) => !kept.has(fact)).map((fact): Says => ({ node, fact, text: '' }))
  const said = [...kept].filter(([fact, text]) => !Object.hasOwn(facts, fact) || facts[fact] !== text).map(([fact, text]): Says => ({ node, fact, text }))
  // A shape of the pack that does not say what it is yet says so with the first fact that is said on it.
  const saysIs = said.length > 0 && !Object.hasOwn(facts, FACT.is) ? 1 : 0
  return { room: FACTORY_LIMITS.facts - (Object.keys(facts).length - mine.length) - saysIs, says: [...gone, ...said] }
}

/**
 * The rows of the conditions of these slots. Nothing where the map has not come, where a slot is no gate with
 * such a rule, where a gate's one fact reads as no list of conditions, and where the gates say lists that
 * differ: the part then shows what the facts say, as text.
 */
export function conditionsShown(nodes: readonly NodeItem[], map: DefinitionMap | undefined): ConditionsShown | undefined {
  if (map === undefined || nodes.length === 0) return undefined
  const rules = nodes.map((node) => ruleOf(node, map))
  const [rule] = rules
  if (rule === undefined || !rules.every((each) => each !== undefined)) return undefined
  const said = nodes.map((node) => saidBy(node, rule.need, map))
  const [first] = said
  if (first === undefined || !said.every((each) => each !== undefined && same(each.rows, first.rows) && same(each.behind, first.behind))) return undefined
  const choices = choicesAt(rules.map((each) => each.is), map)
  const rows = first.rows.map((written) => rowOf(written, choices, rule.need, map))
  const change = (next: readonly string[]): Change => {
    const all = [...next, ...first.behind]
    const long = Math.max(0, ...all.map((text) => text.length))
    if (long > FACTORY_LIMITS.factValue) return { long }
    const each = nodes.map((node) => saysTo(node, all))
    return each.some((one) => all.length > one.room) ? { full: true } : { says: each.flatMap((one) => one.says) }
  }
  return {
    rows,
    list: choices.filter((choice) => choice.takes !== undefined || !rows.some((row) => row.is === choice)),
    taken: new Set(first.behind.length > 0 ? [] : nodes.flatMap((node) => Object.keys(factsOf(node)).flatMap((fact) => (conditionOf(fact)?.need === GATE_NEED.exceptionRule ? [needOf(fact) ?? ''] : [])))),
    full: 'full' in change([...first.rows, '']),
    change,
  }
}
