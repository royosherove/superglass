import { asData, asText, unitsTaken } from '../../definition/kinds'
import type { Units } from '../../definition/kinds'
import { NEED_TYPE, PART, allowedNeeds, entryOf, isOfShape, sharedNeeds } from '../../definition/map'
import type { AllowedNeeds, DefinitionMap, MapEntry, Need } from '../../definition/map'
import { AXIS, FACT, GATE_NEED, MODE, isCard, isSlot, needFact, needOf, slotIs, standsFor } from '../../definition/words'
import { flattenToRoot } from '../../model/diagrams'
import type { ArchDocument, NodeItem } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/validate'
import { common, isMixed } from '../inspector/mixed'
import { conditionsShown } from './gateConditions'
import type { ConditionsShown } from './gateConditions'
import type { MaybeMixed } from '../inspector/mixed'

/**
 * WHAT THE PART "What it needs" SHOWS FOR THE SELECTED SLOTS: the rule alone; ./NeedsPart.tsx draws it. A need is
 * a fact of the slot's shape under the name that src/definition/words.ts gives it; its name on the screen and
 * how a value is stated are the map's. Until the map has come the part shows what the facts say, under their keys.
 */

/** A flag as a definition file writes it. */
export const FLAG = { yes: 'true', no: 'false' } as const

/** The most that a count's field takes: every whole number of up to fifteen digits is kept exactly. */
export const MOST_COUNT = 999_999_999_999_999
const COUNT = /^\d{1,15}$/

/** An amount as its row enters it: a number, the unit beside it, and the words that may stand in the number's place. */
export interface AmountEntry {
  kind: 'amount'
  /** The units that the need takes, each as a file writes it. */
  units: readonly string[]
  /** The words that may stand in the number's place. */
  instead: readonly string[]
  /** The number that the slots say, as a file writes it; '' where they say a word, nothing, or amounts that differ. */
  number: string
  /** The word that the slots say in the number's place; '' where they say none. */
  word: string
  /** The unit that every slot says; nothing where they say none or differ. */
  unit?: string
  /** The unit of the map's example for the need. */
  usual: string
  /**
   * What a text handed over in the number's field is kept as, beside this unit: a whole amount, or a word in
   * the number's place, as a file writes it; a number alone with the unit. Nothing for any other text.
   */
  typed: (text: string, unit: string) => string | undefined
  /** What a slot that says `said` is kept as once this unit is picked: its number with the unit. Nothing where it says no number. */
  repicked: (said: string, unit: string) => string | undefined
}

/** A list as its row enters it: its words one by one; then the words of the map's list that are not said yet or, where the map closes none, a word that is typed. */
export interface ListEntry {
  kind: 'list'
  /** The map closes no words for the list: a word is typed. */
  open: boolean
  /** The words that every slot says, in the order said, a word that is said twice twice; none where they say nothing, or lists that differ. */
  items: readonly string[]
  /** The slots say lists that differ. */
  differ: boolean
  /** The words of the map's list that at least one slot does not say, in the map's order. */
  unsaid: readonly string[]
  /**
   * The words that a typed text says, read as a definition file reads a list: one word, or several between
   * commas or in brackets; none for an empty text. Or the reader's one sentence for a text that a list cannot hold.
   */
  typed: (text: string) => { words: readonly string[] } | { refused: string }
  /** What a slot that says `said` is kept as with these words last, each once and only those that it lacks, as a file writes a list. Nothing for a slot that says them all. */
  more: (said: string, words: readonly string[]) => string | undefined
  /** What a slot that says `said` is kept as without the word at this place: '' without its last word. Nothing where it says no word there. */
  fewer: (said: string, place: number) => string | undefined
  /** The letters of the longest fact that these words, said last, would make of what the slots say; 0 where every slot says them all. */
  longest: (words: readonly string[]) => number
}

/**
 * How a need's value is entered where it is not typed as text: a flag is picked of two, a word of the list that
 * the map closes at that place, a count is a number, with the words that may stand in its place, an amount is a
 * number with its unit, and a list is said word by word.
 */
export type NeedControl = { kind: 'flag' } | { kind: 'word'; words: readonly string[] } | { kind: 'count'; instead: readonly string[] } | AmountEntry | ListEntry

/** One row of a need. */
export interface NeedRow {
  key: string
  /** The need's name as the map names it for the kind of these slots (of the first that lists it), else for what they are made of, else its shared name; its key as written where the map does not know it. */
  name: string
  /** How a value is stated; nothing where the map does not know the need. */
  stated?: string
  /** What the slots say: '' where none says it. */
  said: MaybeMixed<string>
  /** How the value is entered; nothing where it is typed as text. */
  control?: NeedControl
}

export interface NeedsShown {
  /** Who decides, where every slot is a gate: the first row. A gate beside a slot that is none has no such row. */
  decides?: NeedRow
  /** A row a need, in the order they were said; a need that is being added stands last. */
  rows: NeedRow[]
  /** The conditions of the row of when a person is asked, a row each; nothing where that row is typed as text. */
  conditions?: ConditionsShown
  /**
   * What "Add a need" lists, of what these slots do not say yet: the needs that each of them lists as its own;
   * and, as more needs, every other need that each of them can be asked for (of what it is made of, and of any
   * slot), from A to Z by name. Nothing until the map has come.
   */
  list?: { own: readonly Need[]; more: readonly Need[] }
  /** How many: what each slot says or, where it says nothing, the map's usual answer for it; '' where there is neither. */
  howMany: MaybeMixed<string>
}

const factsOf = (node: NodeItem): Record<string, string> => node.factory?.facts ?? {}

/** What the shapes all say under a fact's name: '' where none says anything. */
const said = (nodes: readonly NodeItem[], fact: string): MaybeMixed<string> => common(nodes, (node) => factsOf(node)[fact] ?? '')

/** The number that a count says: what is said bare, as digits alone. Nothing for any other text. */
export function countSaid(said: string): number | undefined {
  return COUNT.test(said) ? Number(said) : undefined
}

/**
 * A pasted count as its digits: digits alone, or groups of three with a comma, a blank or a thin blank between
 * them (10,000; 1 000 000). Nothing for any other text, so that no count is read as another number than the one
 * that was copied, and nothing for more digits than the field keeps.
 */
export function countPasted(text: string): string | undefined {
  const pasted = text.trim()
  const digits = /^\d+$/.test(pasted) ? pasted : /^\d{1,3}([, \u00a0\u2009\u202f]\d{3})+$/.test(pasted) ? pasted.replace(/\D/g, '') : ''
  return COUNT.test(digits) ? digits : undefined
}

/** An amount as it is read: as a file writes it, its number, and its unit; a word in the number's place has no number and no unit. */
interface AmountRead {
  written: string
  number: string
  unit?: string
}

const NOTHING_SAID: AmountRead = { written: '', number: '' }

/** What a text says as an amount of the need, read as a definition file is read and written as one is written. Nothing for any other text. */
function amountIn(text: string, need: Need, units: Units): AmountRead | undefined {
  const taken = asData(text, need, units)
  if ('refused' in taken || (taken.value.kind !== 'amount' && taken.value.kind !== 'text')) return undefined
  const written = asText(taken.value)
  return taken.value.kind === 'text' ? { written, number: '' } : { written, number: written.slice(0, -taken.value.unit.length - 1), unit: taken.value.unit }
}

/**
 * How an amount is entered, by what each slot says of it. Nothing where the need takes no unit, and where a slot
 * says what is neither nothing, nor an amount of the need, nor a word in its place: that is typed as text.
 */
function amountEntry(need: Need, each: readonly string[], units: Units): AmountEntry | undefined {
  const taken = unitsTaken(need, units)
  const read = each.map((said) => (said === '' ? NOTHING_SAID : amountIn(said, need, units)))
  const [first] = read
  if (taken.length === 0 || first === undefined || !read.every((one) => one !== undefined)) return undefined
  const one = read.every((other) => other.written === first.written)
  /** A number with a unit of the need; nothing where the two make no amount of it in that unit. */
  const withUnit = (number: string, unit: string): string | undefined => {
    const amount = amountIn(`${number} ${unit}`, need, units)
    return amount?.unit === unit ? amount.written : undefined
  }
  return {
    kind: 'amount',
    units: taken,
    instead: need.instead ?? [],
    number: one ? first.number : '',
    word: one && first.unit === undefined ? first.written : '',
    unit: read.every((other) => other.unit === first.unit) ? first.unit : undefined,
    usual: amountIn(need.example ?? '', need, units)?.unit ?? taken[0],
    typed: (text, unit) => amountIn(text, need, units)?.written ?? withUnit(text, unit),
    repicked: (said, unit) => {
      const was = amountIn(said, need, units)
      return was?.unit === undefined ? undefined : withUnit(was.number, unit)
    },
  }
}

/**
 * The words that a text says as a list of the need, read as a definition file is read: a list in brackets, the
 * texts between commas, or one word alone, which a file may write for a list of one; none for an empty text.
 * Nothing for any other text.
 */
function wordsIn(text: string, need: Need, units: Units): readonly string[] | undefined {
  if (text === '') return []
  const taken = asData(text, need, units)
  if ('refused' in taken) return undefined
  return taken.value.kind === 'list' ? taken.value.items : taken.value.kind === 'text' ? [taken.value.text] : undefined
}

/** How a list is entered, by what each slot says of it. Nothing where a slot says what is no list of the need: that is typed as text. */
function listEntry(need: Need, each: readonly string[], units: Units): ListEntry | undefined {
  const read = each.map((said) => wordsIn(said, need, units))
  const [first] = read
  if (first === undefined || !read.every((one) => one !== undefined)) return undefined
  const differ = !read.every((other) => other.length === first.length && other.every((word, place) => word === first[place]))
  const more = (said: string, last: readonly string[]): string | undefined => {
    const words = wordsIn(said, need, units)
    const lacked = words === undefined ? [] : [...new Set(last)].filter((word) => !words.includes(word))
    return words === undefined || lacked.length === 0 ? undefined : asText({ kind: 'list', items: [...words, ...lacked] })
  }
  return {
    kind: 'list',
    open: !need.words?.length,
    items: differ ? [] : first,
    differ,
    unsaid: (need.words ?? []).filter((word) => read.some((words) => !words.includes(word))),
    typed: (text) => {
      const taken = asData(text, need, units)
      if ('refused' in taken) return taken
      return { words: taken.value.kind === 'list' ? taken.value.items : taken.value.kind === 'text' ? [taken.value.text] : [] }
    },
    more,
    fewer: (said, place) => {
      const words = wordsIn(said, need, units)
      if (words === undefined || place >= words.length) return undefined
      return words.length === 1 ? '' : asText({ kind: 'list', items: words.filter((_, at) => at !== place) })
    },
    longest: (words) => Math.max(0, ...each.map((said) => more(said, words)?.length ?? 0)),
  }
}

/**
 * How a need is entered, by its kind and by what the slots say of it: `said` together, `each` slot by slot. A
 * count of which the slots say what is neither a count nor one of its words is typed as text, so that what is
 * written shows as written, and so are an amount and a list; an amount that may also be yes or no, or a bare
 * count, and an amount or a list that is said for each form, are typed as text always.
 */
function controlOf(need: Need, said: MaybeMixed<string>, each: readonly string[], units: Units): NeedControl | undefined {
  if (need.type === NEED_TYPE.flag) return { kind: 'flag' }
  if (need.type === NEED_TYPE.words) return need.words?.length ? { kind: 'word', words: need.words } : undefined
  if (need.type === NEED_TYPE.amount) return need.beside === undefined && need.each === undefined ? amountEntry(need, each, units) : undefined
  if (need.type === NEED_TYPE.list) return need.each === undefined ? listEntry(need, each, units) : undefined
  if (need.type !== NEED_TYPE.count) return undefined
  const instead = need.instead ?? []
  return isMixed(said) || said === '' || countSaid(said) !== undefined || instead.includes(said) ? { kind: 'count', instead } : undefined
}

/** What the map says of a slot; nothing where it does not know what the slot is. */
function entryFor(node: NodeItem, map: DefinitionMap): MapEntry | undefined {
  const is = slotIs(node, map)
  return is === undefined ? undefined : entryOf(map, is)
}

/** What each slot can be asked for, slot by slot; a slot of which the map does not know what it is, the shared needs alone. */
function allowedBySlot(nodes: readonly NodeItem[], map: DefinitionMap): AllowedNeeds[] {
  return nodes.map((node) => {
    const is = slotIs(node, map)
    return is === undefined ? { own: [], composed: [], shared: sharedNeeds(map) } : allowedNeeds(map, is)
  })
}

/** From A to Z by the names shown, capitals not counted: the order in which the map lists its shared needs. */
function fromAToZ(needs: readonly Need[]): Need[] {
  const letters = (need: Need) => need.name.toLowerCase()
  return [...needs].sort((a, b) => (letters(a) < letters(b) ? -1 : letters(a) > letters(b) ? 1 : 0))
}

/** The needs that every one of the slots has in its list, as the first names them. */
function inCommon([first = [], ...others]: ReadonlyArray<readonly Need[]>): readonly Need[] {
  return first.filter((need) => others.every((theirs) => theirs.some((each) => each.key === need.key)))
}

/** The keys of the needs that the slots say, in the order they were said. */
function keysSaid(nodes: readonly NodeItem[]): string[] {
  const keys: string[] = []
  for (const node of nodes) {
    for (const fact of Object.keys(factsOf(node))) {
      const key = needOf(fact)
      if (key !== undefined && !keys.includes(key)) keys.push(key)
    }
  }
  return keys
}

/** Every selected shape is a slot: where the part is there. */
export function allSlots(nodes: readonly NodeItem[]): boolean {
  return nodes.length > 0 && nodes.every(isSlot)
}

/** The drawings whose shapes were walked for the card, by their list of shapes: a list is walked once, however often a part is drawn. */
const cardAmong = new WeakMap<ArchDocument['nodes'], boolean>()

/** The main diagram is in sight and holds the card of a definition: there a slot has the row of what it is. */
export function holdsCard(doc: ArchDocument): boolean {
  if (flattenToRoot(doc) !== doc) return false
  const known = cardAmong.get(doc.nodes)
  if (known !== undefined) return known
  const held = Object.values(doc.nodes).some(isCard)
  cardAmong.set(doc.nodes, held)
  return held
}

/** Whether a shape says what it is by its fact. */
const saysIs = (node: NodeItem): boolean => (factsOf(node)[FACT.is] ?? '').trim() !== ''

/** Where the row of what a shape is stands: first in the part, or behind the word that opens the rarer rows. */
export const IT_IS_PLACE = { first: 'first', behind: 'behind' } as const
export type ItIsPlace = (typeof IT_IS_PLACE)[keyof typeof IT_IS_PLACE]

/**
 * Where the row of what these slots are stands, while the drawing holds the card (`held`): first where none of
 * them says it, behind the word where one says it by its fact. Nothing where a shape of the pack stands for one
 * thing and says no fact: its shape says it. Nothing until the map has come for a slot that says no fact, and
 * nothing on a drawing with no card.
 */
export function itIsPlace(nodes: readonly NodeItem[], map: DefinitionMap | undefined, held: boolean): ItIsPlace | undefined {
  if (!held || nodes.length === 0) return undefined
  const saidByShape = (node: NodeItem): boolean => !saysIs(node) && (map === undefined || isOfShape(map, standsFor(node)) !== undefined)
  if (nodes.some(saidByShape)) return undefined
  return nodes.some(saysIs) ? IT_IS_PLACE.behind : IT_IS_PLACE.first
}

/** What the shapes say they are, by their fact: '' where none says it. */
export const isSaid = (nodes: readonly NodeItem[]): MaybeMixed<string> => said(nodes, FACT.is)

/** The order of the parts in the list of what a shape can be. */
const PART_ORDER: readonly string[] = Object.values(PART)

/** Every entry of the map once under its name: by part in the order of a definition, from A to Z inside a part. */
export function itIsNames(map: DefinitionMap): Array<{ value: string; label: string }> {
  const letters = (name: string) => name.toLowerCase()
  return Object.entries(map.is)
    .map(([is, entry]) => ({ value: is, label: entry.name, part: PART_ORDER.indexOf(entry.part) }))
    .sort((a, b) => a.part - b.part || (letters(a.label) < letters(b.label) ? -1 : letters(a.label) > letters(b.label) ? 1 : 0))
    .map(({ value, label }) => ({ value, label }))
}

/** The entries of a list that picks a word of the file: the list's own, and one more for a word that is none of them, as written. */
export function entriesWith(words: ReadonlyArray<{ value: string; label: string }>, saidNow: MaybeMixed<string>): Array<{ value: string; label: string }> {
  const other = isMixed(saidNow) || saidNow === '' || words.some((each) => each.value === saidNow) ? [] : [{ value: saidNow, label: saidNow }]
  return [...words, ...other]
}

/** One line of text as a fact keeps it, by the reckoning of "About it" (../factory/build/panel/AboutSection.tsx). */
export const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, FACTORY_LIMITS.factValue)

/** The axes along which what fills a slot may differ, as a list that a row enters: each axis as a file writes it. */
const FOR_EACH: Need = { key: FACT.per, name: FACT.per, stated: '', type: NEED_TYPE.list, words: Object.values(AXIS) }

/** How the axes of these slots are entered, by what each says of them. Nothing where a slot says what is no list of axes: that shows as written. */
export function forEachEntry(nodes: readonly NodeItem[], map: DefinitionMap): ListEntry | undefined {
  return listEntry(FOR_EACH, nodes.map((node) => factsOf(node)[FACT.per] ?? ''), map.form.units)
}

/** Whether the row of a slot's name in the file stands: for one slot alone, since no two slots bear one name. */
export const hasNameInFile = (nodes: readonly NodeItem[]): boolean => nodes.length === 1

/** Whether these slots say a fact whose row stands behind the word that opens the rarer rows: what they are is none. */
export function saysRarer(nodes: readonly NodeItem[]): boolean {
  const says = (fact: string): boolean => nodes.some((node) => Object.hasOwn(factsOf(node), fact))
  return says(FACT.per) || (hasNameInFile(nodes) && says(FACT.key))
}

/** Whether the part has a row for a fact of these shapes, where every shape is a slot: for a need, for how many, for each of which axes, and for one slot its name in the file. */
export function needsHasRow(nodes: readonly NodeItem[], fact: string): boolean {
  return allSlots(nodes) && (fact === FACT.arity || fact === FACT.per || (fact === FACT.key && hasNameInFile(nodes)) || needOf(fact) !== undefined)
}

/**
 * What the part shows for these slots. `adding`: the key of a need that was picked from the list and has no
 * value yet. With no map: the needs under their keys, and how many as the slots say it.
 */
export function needsShown(nodes: readonly NodeItem[], map: DefinitionMap | undefined, adding?: string): NeedsShown {
  const allowed = map ? allowedBySlot(nodes, map) : []
  const own = inCommon(allowed.map((each) => each.own))
  const all = inCommon(allowed.map((each) => [...each.own, ...each.composed, ...each.shared]))
  const known = [...allowed.flatMap((each) => each.own), ...allowed.flatMap((each) => each.composed), ...allowed.flatMap((each) => each.shared)]
  const row = (key: string): NeedRow => {
    const need = known.find((each) => each.key === key)
    const fact = needFact(key)
    const says = said(nodes, fact)
    const control = need && map ? controlOf(need, says, nodes.map((node) => factsOf(node)[fact] ?? ''), map.form.units) : undefined
    return { key, name: need?.name ?? key, stated: need?.stated, said: says, control }
  }
  const gates = map ? nodes.filter((node) => entryFor(node, map)?.part === PART.gate).length : 0
  const gate = map !== undefined && gates === nodes.length
  // Who decides is drawn with answers of its own: it carries no control.
  const decides = gate ? { ...row(GATE_NEED.mode), control: undefined } : undefined
  const asked = decides?.said === MODE.humanOnException ? [GATE_NEED.exceptionRule] : []
  const conditions = gate ? conditionsShown(nodes, map) : undefined
  // A condition that is a fact of its own stands in the row of the rule, in the place where the first was said.
  const saidKeys = keysSaid(nodes).map((key) => (conditions?.taken.has(key) ? GATE_NEED.exceptionRule : key))
  // Who decides is a gate's own row, or none: beside a slot that is no gate it would be a field that reads "Mixed" and takes none of its answers.
  const keys = [...new Set([...asked, ...saidKeys, ...(adding === undefined ? [] : [adding])])].filter((key) => !(gates > 0 && key === GATE_NEED.mode))
  const shown = new Set(gate ? [GATE_NEED.mode, ...keys] : keys)
  const ownKeys = new Set(own.map((need) => need.key))
  return {
    decides,
    rows: keys.map(row),
    conditions,
    list: map ? { own: own.filter((need) => !shown.has(need.key)), more: fromAToZ(all.filter((need) => !shown.has(need.key) && !ownKeys.has(need.key))) } : undefined,
    howMany: common(nodes, (node) => factsOf(node)[FACT.arity] ?? (map ? entryFor(node, map)?.arity : undefined) ?? ''),
  }
}
