import { asData, asText } from './kinds'
import type { Taken, Value } from './kinds'
import { AMOUNT, NEED_TYPE } from './map'
import type { AmountKind, DefinitionMap, Need } from './map'
import { readLine } from './oneLine'
import type { Line, Pair } from './oneLine'
import { MOST } from './said'
import type { Say, Sentences } from './said'
import { listOf, sentence, told, word } from './slotKeys'
import type { Facts } from './slotKeys'
import { AXIS, BLOCK, BOUNDARY, CHECK, CHECK_FACT, FINDS_FILES, INVARIANT, KEPT_WORDS, MUST_SAY, ON_BREAK, asKey, withFact, withOf } from './words'
import type { Axis, SlotShape } from './words'

/**
 * The standing checks of a drawing as a definition file writes them: every shape that says which check it is,
 * with its id, its values, how often it runs, what happens when it breaks and its sentence for people. A check
 * is written whole or not at all: a check without one of its values is another check, so where the file cannot
 * take one thing of it the check is left out, and one sentence says why. A value that says nothing (`~`, null,
 * an empty text in quotes) is such a thing: the check is left out, and the sentence says which value it lacks.
 */

/** What the file writes, for the values of a check that name a thing of it. */
export interface InFile {
  /** The values that it writes for an axis. */
  readonly values: (axis: Axis) => ReadonlySet<string>
  /** The kinds of data that its slots hold. */
  readonly holds: ReadonlySet<string>
  /** The whole paths of its slots. */
  readonly paths: ReadonlySet<string>
  /** The keys of the needs that it writes, for every slot or for one. */
  readonly needs: ReadonlySet<string>
}

/** The standing checks of one drawing. */
export interface StandingChecks {
  /** Whether one of them keeps a decision for a person in every case: the binding-change gate is written with such a check. */
  readonly keepForAPerson: boolean
  /** The checks as the file writes them, in reading order, once what the file writes is known. `keys` and `gone` take the sentences for those that are left out. */
  readonly written: (file: InFile, keys: string[], gone: string[]) => Line[]
}

/** How a value is read, as a need says it to `asData`. */
type Reads = Pick<Need, 'type' | 'kind' | 'words' | 'example'>

/** The things of one sort that the file writes, and the sentence for a value that names none of them. */
interface Named {
  readonly has: (item: string) => boolean
  readonly why: (label: string, item: string) => string
}

/** One of the form's kinds of value. */
interface Kind {
  readonly reads: (map: DefinitionMap) => Reads
  /** A list, which a file writes in brackets for one item too. */
  readonly list?: true
  /** What a value of this kind names in the file, under this key of the check. */
  readonly named?: (file: InFile, key: string, said: Sentences) => Named
}

/** An amount, with the example that ends the form's sentence for its kind: `an amount of time: 90 d`. */
const amount = (kind: AmountKind): Kind => ({ reads: (map) => ({ type: NEED_TYPE.amount, kind: [kind], example: map.form.kinds[kind]?.split(': ')[1] }) })
const anyText: Kind['reads'] = () => ({ type: NEED_TYPE.text })
const wordsOf = (words: (map: DefinitionMap) => readonly string[]): Kind => ({ list: true, reads: (map) => ({ type: NEED_TYPE.list, words: words(map) }) })

/** The kinds of value that a check of the form takes, each by its name there. */
export const KINDS: Readonly<Record<string, Kind>> = {
  time: amount(AMOUNT.time),
  share: amount(AMOUNT.share),
  count: { reads: () => ({ type: NEED_TYPE.count }) },
  conditions: wordsOf((map) => map.form.conditions.filter((condition) => condition.values.length === 0).map((condition) => condition.when)),
  trials: wordsOf((map) => map.form.trials),
  dimensions: wordsOf((map) => [...new Set([...map.shared, ...Object.values(map.is).flatMap((entry) => entry.needs ?? [])].map((need) => need.key))]),
  boundary: {
    reads: () => ({ type: NEED_TYPE.words, words: Object.values(BOUNDARY) }),
    named: (file, _key, said) => ({ has: (item) => file.needs.has(item), why: said.boundaryNotDrawn }),
  },
  'axis-value': {
    reads: anyText,
    named: (file, key, said) => {
      const axis = Object.values(AXIS).find((each) => each === key)
      return { has: (item) => axis !== undefined && file.values(axis).has(item), why: (label, item) => (axis === undefined ? said.noSuchKey(label, withFact(key)) : said.noSuchValue(label, item, axis)) }
    },
  },
  class: { reads: anyText, named: (file, _key, said) => ({ has: (item) => file.holds.has(item), why: said.noSuchData }) },
  slots: {
    list: true,
    reads: () => ({ type: NEED_TYPE.list }),
    named: (file, _key, said) => ({ has: (item) => file.paths.has(item) || Object.values(BLOCK).some((block) => block === item), why: said.noSuchSlot }),
  },
}

/** One value of a check as it was read: a line of the file, or the items that name things of the file. */
interface Stated {
  readonly key: string
  readonly kind: Kind
  readonly line: Line
  readonly items: readonly string[]
}

/** A check that is written unless a value of it names a thing that the file does not write. */
interface Draft {
  readonly label: string
  readonly check: string
  readonly before: readonly Pair[]
  readonly stated: readonly Stated[]
  readonly after: readonly Pair[]
}

/** The standing checks that these shapes are, in their order. */
export function standingChecks(shapes: readonly SlotShape[], map: DefinitionMap, said: Sentences): StandingChecks {
  /* An id is taken by the first check that says it, whether that check is written or not. */
  const firstOf = new Map<string, string>()
  for (const shape of shapes) {
    const id = idOf(shape)
    if (id !== undefined && !firstOf.has(id)) firstOf.set(id, shape.id)
  }
  const reads = new Map<Kind, Reads>()
  const readsOf = (kind: Kind): Reads => {
    const known = reads.get(kind) ?? kind.reads(map)
    reads.set(kind, known)
    return known
  }
  const drafts = shapes.map((shape) => drafted(shape, map, said, readsOf, (id) => firstOf.get(id) === shape.id))

  return {
    keepForAPerson: drafts.some((draft) => typeof draft !== 'string' && draft.check === CHECK.personDecides && draft.stated.every((value) => value.kind.named === undefined)),
    written: (file, keys, gone) =>
      drafts.flatMap((draft): Line[] => {
        if (typeof draft === 'string') {
          keys.push(draft)
          return []
        }
        const values: Pair[] = []
        for (const { key, kind, line, items } of draft.stated) {
          const named = kind.named?.(file, key, said)
          const found = named === undefined ? [] : items.map((item) => [item, asKey(item)].find(named.has))
          const missing = found.indexOf(undefined)
          if (named !== undefined && missing >= 0) {
            gone.push(named.why(draft.label, items[missing]))
            return []
          }
          const spelled = found.flatMap((item) => item ?? [])
          values.push([key, named === undefined ? line : kind.list ? listOf(spelled) : word(spelled[0])])
        }
        return [{ kind: 'mapping', pairs: [...draft.before, ...(values.length > 0 ? [[INVARIANT.with, { kind: 'mapping', pairs: values }] satisfies Pair] : []), ...draft.after] }]
      }),
  }
}

/** The id of a check: its fact `id`, else its label, as an id; nothing where that gives no id that a file can hold. */
function idOf(shape: SlotShape): string | undefined {
  const id = asKey(told(shape.factory?.facts ?? {}, CHECK_FACT.id) ?? '') || asKey(shape.label)
  return id === '' || id.length > MOST.key || KEPT_WORDS.has(id) ? undefined : id
}

/** A typed text as a value that is read so, by the one reader of a value; `say` says a key that its sentence names. */
const taken = (text: string, key: string, reads: Reads, map: DefinitionMap, say: Say): Taken => asData(text, { key, name: key, stated: '', ...reads }, map.form.units, say)

/** Whether what a text was taken as says nothing: `~`, null, or an empty text in quotes. */
const saysNothing = (read: Taken): boolean => 'value' in read && read.value.kind === 'nothing'

/** A value on one line as the file writes it. */
function lineOf(value: Value): Line {
  const read = readLine(asText(value))
  return 'line' in read ? read.line : { kind: 'nothing' }
}

/** What a check's shape says, read without the file; or the sentence for the first thing of it that no file takes. */
function drafted(shape: SlotShape, map: DefinitionMap, said: Sentences, readsOf: (kind: Kind) => Reads, isFirst: (id: string) => boolean): Draft | string {
  const label = shape.label
  const facts: Facts = shape.factory?.facts ?? {}
  const id = idOf(shape)
  if (id === undefined) return said.noCheckId(label, CHECK_FACT.id)
  if (!isFirst(id)) return said.twoChecksAlike(id)
  const nothing = (text: string, fact: string): boolean => saysNothing(taken(text, fact, anyText(map), map, said.say))
  const name = told(facts, CHECK_FACT.check) ?? ''
  if (nothing(name, CHECK_FACT.check)) return said.noValue(label, CHECK_FACT.check)
  const check = map.form.checks.find((each) => each.check === name)
  if (check === undefined) return said.unknownCheck(label, name)

  const ends: readonly string[] = Object.values(ON_BREAK)
  const typedEnd = told(facts, CHECK_FACT.onBreak)
  if (typedEnd === undefined) return said.noOnBreak(label)
  if (nothing(typedEnd, CHECK_FACT.onBreak)) return said.noValue(label, CHECK_FACT.onBreak)
  const onBreak = ends.find((end) => end === asKey(typedEnd))
  if (onBreak === undefined) return said.notTaken(label, CHECK_FACT.onBreak, typedEnd, said.oneOf(ends))
  if (onBreak === ON_BREAK.refuse && check.finds !== FINDS_FILES) return said.cannotRefuse(label, said.oneOf(ends.filter((end) => end !== ON_BREAK.refuse)))

  const noSuch = Object.keys(facts).find((fact) => told(facts, fact) !== undefined && withOf(fact) !== undefined && !check.with.some((value) => value.key === withOf(fact)))
  if (noSuch !== undefined) return said.noSuchKey(label, noSuch)
  const stated: Stated[] = []
  for (const { key, kind: kindName } of check.with) {
    const fact = withFact(key)
    const text = told(facts, fact)
    if (text === undefined) {
      if (MUST_SAY.get(check.check)?.includes(key)) return said.noValue(label, fact)
      continue
    }
    const kind = Object.hasOwn(KINDS, kindName) ? KINDS[kindName] : undefined
    if (kind === undefined) return said.noSuchKey(label, fact)
    const read = taken(text, key, readsOf(kind), map, said.say)
    if (saysNothing(read)) return said.noValue(label, fact)
    if ('refused' in read) return said.notTaken(label, fact, text, read.refused)
    const items = read.value.kind === 'list' ? read.value.items : read.value.kind === 'text' ? [read.value.text] : []
    stated.push({ key, kind, items, line: kind.list ? listOf(items) : lineOf(read.value) })
  }

  const every = told(facts, CHECK_FACT.every)
  const often = every === undefined ? undefined : taken(every, CHECK_FACT.every, readsOf(KINDS.time), map, said.say)
  if (often !== undefined && saysNothing(often)) return said.noValue(label, CHECK_FACT.every)
  if (every !== undefined && often !== undefined && 'refused' in often) return said.notTaken(label, CHECK_FACT.every, every, often.refused)
  const about = told(facts, CHECK_FACT.about)
  return {
    label,
    check: check.check,
    before: [
      [INVARIANT.id, word(id)],
      [INVARIANT.check, word(check.check)],
    ],
    stated,
    after: [
      ...(often !== undefined && 'value' in often ? [[INVARIANT.every, lineOf(often.value)] satisfies Pair] : []),
      [INVARIANT.onBreak, word(onBreak)],
      ...(about === undefined ? [] : [[INVARIANT.about, sentence(about)] satisfies Pair]),
    ],
  }
}
