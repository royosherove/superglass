import type { NamesInFile } from './conditionValues'
import { asData, asText } from './kinds'
import type { Value } from './kinds'
import { NEED_TYPE, allowedNeeds, entryOf } from './map'
import type { DefinitionMap, Need } from './map'
import { isPlainWord, readLine } from './oneLine'
import type { Line, Pair } from './oneLine'
import { keysListed, ownCondition, ruleHeld } from './ruleByList'
import { MOST } from './said'
import type { RuleLeft, Sentences } from './said'
import { ARITY, AXIS, FACT, GATE_NEED, OPEN, SLOT, asKey, conditionOf, needOf, partOf } from './words'
import type { Axis } from './words'

/**
 * The keys of one slot as a definition file writes them, from the facts of its shape: what it is, its needs and
 * its lists. What a file cannot take is left out, and a sentence says so. A part of a slot is written by the
 * same rules, from the facts that name it.
 */

/** The facts of a shape, or those of one part of it. */
export type Facts = Readonly<Record<string, string>>

/** What the writer reads beside a slot's own facts, and where its sentences go. */
export interface Around {
  readonly map: DefinitionMap
  readonly said: Sentences
  /** What the head says for every slot, each as the file writes it. */
  readonly forAll: ReadonlyMap<string, string>
  /** The axes for which the card names a value. */
  readonly axes: ReadonlySet<Axis>
  /** Whether the slot is read as it differs for one value of an axis: there a need that is set to ~ is written, and takes the need away. */
  readonly there?: boolean
  /** Read so: the needs that the slot itself writes and that hold there as long as what differs says no other. */
  readonly holding?: ReadonlySet<string>
  /** The things of the file that a condition of a rule can name. */
  readonly inFile: () => NamesInFile
  /** The sentences about the rules that are not written, about a key or a need, and about what names a thing that is not in the file. */
  readonly rules: string[]
  readonly keys: string[]
  readonly gone: string[]
}

/** A word of the file: bare where it is a plain word, else in quotes. */
export const word = (text: string): Line => ({ kind: 'text', text, quoted: !isPlainWord(text) })

/** A sentence of a person, in quotes; a line break in it is a blank. */
export const sentence = (text: string): Line => ({ kind: 'text', text: text.trim().replace(/\s*(?:\r\n|\r|\n)\s*/g, ' '), quoted: true })

export const listOf = (items: readonly string[]): Line => ({ kind: 'list', items: items.map(word) })

/** What a fact says; nothing where it is missing or blank. */
export const told = (facts: Facts, fact: string): string | undefined => facts[fact]?.trim() || undefined

/** Whether a mapping in the line has a key that is longer than a name in a file: YAML reads a key of 1,024 letters at the most. */
const hasLongKey = (line: Line): boolean => (line.kind === 'mapping' ? line.pairs.some(([key, value]) => key.length > MOST.key || hasLongKey(value)) : line.kind === 'list' && line.items.some(hasLongKey))

/** The needs of a list by their keys. */
export const byKey = (needs: readonly Need[]): Map<string, Need> => new Map(needs.map((need): [string, Need] => [need.key, need]))

/** Why a slot or a part that says these facts is not written at all; nothing where it is. */
export function whyNotWritten(label: string, is: string | undefined, facts: Facts, { map, said }: Around): string | undefined {
  if (is === undefined) return said.noIs(label)
  if (entryOf(map, is) === undefined && !map.open.includes(is)) return said.unknownIs(label, is)
  if (is === OPEN.externalService) {
    const kind = asKey(told(facts, FACT.kind) ?? '')
    if (kind === '') return said.noKind(label)
    if (entryOf(map, kind) !== undefined || map.ids.includes(kind)) return said.kindOfTheMap(label, kind)
  }
  return is === OPEN.openStation && told(facts, FACT.about) === undefined ? said.noAbout(label) : undefined
}

/** The items of a list as a fact says it: in brackets, or with commas between them; nothing where the fact is no list of texts. */
export function itemsOf(text: string): readonly string[] | undefined {
  const read = readLine(text)
  if ('refused' in read) return undefined
  const line = read.line
  if (line.kind === 'nothing') return []
  if (line.kind === 'text') return line.quoted ? [line.text] : line.text.split(',').flatMap((item) => item.trim() || [])
  if (line.kind !== 'list') return undefined
  return line.items.every((item) => item.kind === 'text') ? line.items.map((item) => (item.kind === 'text' ? item.text : '')) : undefined
}

/** The needs that the facts state, each with its text; the conditions of a rule that stand a fact each are one list. */
function statedNeeds(facts: Facts): [string, string][] {
  const stated = new Map<string, string>()
  const rows = new Map<string, [number, string][]>()
  for (const [fact, text] of Object.entries(facts)) {
    const row = conditionOf(fact)
    const key = needOf(fact)
    if (row) rows.set(row.need, [...(rows.get(row.need) ?? []), [row.at, text]])
    else if (key !== undefined) stated.set(key, text)
  }
  for (const [need, list] of rows) {
    if (!stated.has(need)) stated.set(need, `[${[...list].sort(([one], [other]) => one - other).map(([, text]) => text).join(', ')}]`)
  }
  return [...stated]
}

/** What it means that the rule of a slot is not written, as the end of its sentence, and the list that takes that sentence: the one that stands in front of all others, unless the slot itself has such a rule that holds there. */
function ruleNotWritten(key: string, { said, holding, rules }: Around, into: string[]): { readonly means: string; readonly into: string[] } {
  if (holding?.has(key)) return { means: said.ownRuleHolds, into }
  return { means: key === GATE_NEED.exceptionRule ? said.noConditionLeft : said.approvalNotSaid, into: rules }
}

/**
 * The rule of a gate with the conditions that the form lists for what the slot `is`: a condition that the list
 * does not name, that is read at other gates or that says other keys or a value of another kind is left out, and one sentence a reason says
 * which. Nothing where no condition is left of a rule that said some: the need is then not written, and the first
 * of those sentences says what that means. Any other value, and a rule that says no condition, is as it came.
 */
function ruleWritten(label: string, key: string, value: Value, is: string | undefined, around: Around, into: string[]): Value | undefined {
  const { map, said } = around
  if (value.kind !== NEED_TYPE.conditions || value.rows.length === 0) return value
  const { kept, left } = ruleHeld(value.rows, is, map, around.inFile)
  const none = kept.length === 0
  const reasons: [readonly string[], (left: RuleLeft) => string][] = [
    [left.name, (names) => said.conditionsNotListed(names, ownCondition(map))],
    [left.gate, (names) => said.conditionsOfOtherGates(names, entryOf(map, is ?? '')?.name ?? is ?? '')],
    [left.keys, (names) => said.conditionsWithOtherKeys(names, (name) => keysListed(map, name))],
    [left.value.map((wrong) => wrong.when), (names) => said.conditionsWithOtherValues(names, (name) => left.value.find((wrong) => wrong.when === name) ?? left.value[0])],
  ]
  const gone = none ? ruleNotWritten(key, around, into) : undefined
  for (const [at, [names, says]] of reasons.filter(([names]) => names.length > 0).entries()) {
    const first = at === 0 ? gone : undefined
    ;(first?.into ?? into).push(says({ label, need: key, names: [...new Set(names)], none, means: first?.means }))
  }
  if (none) return undefined
  return kept.length === value.rows.length ? value : { kind: NEED_TYPE.conditions, rows: kept }
}

/**
 * The needs as the file writes them, each by the kind that the map gives it. `allowed` are the needs that may be
 * stated at this place and `clause` ends the sentence for one that may not; `into` takes the sentences. `is` is
 * what the slot is, where a slot says the needs: the rule of a gate is held against the form's list for it.
 */
export function needsWritten(label: string, facts: Facts, allowed: ReadonlyMap<string, Need>, clause: string, around: Around, into: string[], is?: string): Pair[] {
  const { map, said } = around
  const pairs: Pair[] = []
  /** Says that the file does not take the text of a need; of a rule, what that means as well. */
  const refuse = (need: Need, text: string, why: string): void => {
    const gone = need.type === NEED_TYPE.conditions ? ruleNotWritten(need.key, around, into) : undefined
    ;(gone?.into ?? into).push(said.notTaken(label, need.key, text, why, gone?.means))
  }
  for (const [key, text] of statedNeeds(facts)) {
    const need = allowed.get(key)
    if (need === undefined) {
      into.push(map.providerList.some((listed) => listed.key === key) ? said.statedElsewhere(label, key) : said.noSuchNeed(label, key, clause, [...allowed.keys()]))
      continue
    }
    const taken = asData(text, need, map.form.units, said.say)
    if ('refused' in taken) refuse(need, text, taken.refused)
    else if (taken.value.kind === 'nothing' && !around.there) into.push(said.noValue(label, key))
    else {
      const value = ruleWritten(label, key, taken.value, is, around, into)
      if (value === undefined) continue
      const written = asText(value)
      const forAll = around.forAll.get(key)
      const read = readLine(written)
      if (forAll !== undefined && forAll !== written) into.push(said.againstAll(label, key, text, forAll))
      else if ('line' in read && hasLongKey(read.line)) refuse(need, text, said.shortNames)
      else if ('line' in read) pairs.push([key, read.line])
    }
  }
  return pairs
}

/** The items of a slot's list that the file takes: `why` answers the sentence for an item that it does not, or an empty text where the sentence is said already. */
function listed(facts: Facts, key: string, label: string, around: Around, why: (item: string) => string | undefined): Pair[] {
  const text = told(facts, key)
  if (text === undefined) return []
  const items = itemsOf(text)
  if (items === undefined) {
    around.keys.push(around.said.notTaken(label, key, text, around.said.aList))
    return []
  }
  const kept = items.filter((item) => {
    const refused = why(item)
    if (refused) around.keys.push(refused)
    return refused === undefined
  })
  return kept.length > 0 || items.length === 0 ? [[key, listOf(kept)]] : []
}

/** The keys of a slot, in the order of the file; `isPart` for a part, which says no axes. */
export function slotPairs(label: string, is: string, facts: Facts, around: Around, isPart = false): Pair[] {
  const { map, said } = around
  const entry = entryOf(map, is)
  const allowed = allowedNeeds(map, is)
  const needs = byKey([...allowed.own, ...allowed.composed, ...allowed.shared])
  const pairs: Pair[] = [[SLOT.is, word(is)]]
  const never = (key: string): void => {
    if (told(facts, key) !== undefined) around.keys.push(said.noSuchKey(label, key))
  }

  if (is === OPEN.externalService) pairs.push([SLOT.kind, word(asKey(told(facts, FACT.kind) ?? ''))])
  else never(FACT.kind)
  const about = told(facts, FACT.about)
  if (entry === undefined && about !== undefined) pairs.push([SLOT.about, sentence(about)])
  else never(FACT.about)

  const stated = needsWritten(label, facts, needs, `which is no need of "${entry?.name ?? is}"`, around, around.keys, is)
  if (stated.length > 0) pairs.push([SLOT.needs, { kind: 'mapping', pairs: stated }])
  pairs.push(...listed(facts, FACT.prefer, label, around, (item) => (needs.has(item) ? undefined : said.noSuchNeed(label, item, `which is no need of "${entry?.name ?? is}"`, [...needs.keys()]))))

  const arity = told(facts, FACT.arity)
  const arities: readonly string[] = Object.values(ARITY)
  if (arity !== undefined && arities.includes(arity)) pairs.push([SLOT.arity, word(arity)])
  else if (arity !== undefined) around.keys.push(said.notTaken(label, FACT.arity, arity, said.oneOf(arities)))

  if (isPart) sayNoKeysOfAPart(label, facts, around)
  else pairs.push(...listed(facts, FACT.per, label, around, (item) => axisRefused(item, label, around)))

  const parts = partsWritten(label, facts, around)
  if (parts.length > 0) pairs.push([SLOT.parts, { kind: 'mapping', pairs: parts }])

  const composes = entry?.composes ?? []
  pairs.push(...listed(facts, FACT.without, label, around, (item) => (composes.includes(item) ? undefined : said.notTaken(label, FACT.without, item, composes.length > 0 ? said.oneOf(composes) : said.nothingToDoWithout))))

  const holds = listed(facts, FACT.holds, label, around, () => undefined).map(([key, line]): Pair => [key, line.kind === 'list' ? listOf(line.items.flatMap((item) => (item.kind === 'text' ? asKey(item.text) || [] : []))) : line])
  return [...pairs, ...holds]
}

/** The facts of a part that a rule of a slot reads, beside its needs and its own parts. */
const OF_A_PART: ReadonlySet<string> = new Set([FACT.is, FACT.kind, FACT.about, FACT.prefer, FACT.arity, FACT.without, FACT.holds])

/** Says each fact of a part that no rule reads, as a key that a part does not have: every fact of a part is meant for the file, and none of these is written. Needs and parts that are no mapping where the slot differs say what they take. */
function sayNoKeysOfAPart(label: string, facts: Facts, { said, there, keys }: Around): void {
  for (const fact of Object.keys(facts)) {
    const text = told(facts, fact)
    if (text === undefined || OF_A_PART.has(fact) || needOf(fact) !== undefined || partOf(fact) !== undefined) continue
    keys.push(there && (fact === SLOT.needs || fact === SLOT.parts) ? said.notTaken(label, fact, text, said.keysInBraces) : said.noSuchKey(label, fact))
  }
}

/** Why an axis of `per` is not written: it is none, or the card names no value for it. The second is said among what names a thing that is not in the file. */
function axisRefused(item: string, label: string, { said, axes, gone }: Around): string | undefined {
  const axis = Object.values(AXIS).find((each) => each === item)
  if (axis === undefined) return said.notTaken(label, FACT.per, item, said.oneOf(Object.values(AXIS)))
  if (axes.has(axis)) return undefined
  gone.push(said.noScope(label, axis))
  return ''
}

/** Why no part is written under this name: a file names a part by small letters, digits and hyphens. Nothing where the name is so. `label` names what holds the part. */
export const partNameRefused = (label: string, part: string, said: Sentences): string | undefined => (part !== '' && asKey(part) === part ? undefined : said.partName(label, part, asKey(part)))

/** The parts of a slot, each by a slot's rules from the facts that name it. Where the slot differs, its parts there stand for all of its own: no need of those holds. */
function partsWritten(label: string, facts: Facts, slot: Around): Pair[] {
  const around: Around = { ...slot, holding: undefined }
  const byPart = new Map<string, Record<string, string>>()
  for (const [fact, text] of Object.entries(facts)) {
    const part = partOf(fact)
    if (part) byPart.set(part.part, { ...byPart.get(part.part), [part.fact]: text })
  }
  const pairs: Pair[] = []
  for (const [part, own] of byPart) {
    const name = `${label}: ${part}`
    const is = told(own, FACT.is)
    const why = partNameRefused(label, part, around.said) ?? (part.length > MOST.key ? around.said.longKey(name, part.length) : whyNotWritten(name, is, own, around))
    if (why !== undefined || is === undefined) around.keys.push(why ?? around.said.noIs(name))
    else pairs.push([part, { kind: 'mapping', pairs: slotPairs(name, is, own, around, true) }])
  }
  return pairs
}
