import type { Arity, Axis, Block, Mode } from './words'

/**
 * The map: what a definition file may name. For each `is` it says which part of a factory that is, the block its
 * slot is written under, how many usually fill it, what it can be asked for, its forms, and the shape that the
 * pack "Abstract bindings" ships for it. The map's file is large and comes when it is first asked for
 * (`loadMap`); everything else here reads a map that has come.
 */

/** The kinds of part that an entry of the map can be. */
export const PART = {
  station: 'station',
  gate: 'gate',
  form: 'form',
  platformPart: 'platform-part',
  furtherPart: 'further-part',
  abstraction: 'abstraction',
  capability: 'capability',
} as const
export type Part = (typeof PART)[keyof typeof PART]

/** How the id of every shape of the pack begins. It is asked of a shape, before the map has come; the shape of an `is` is read from the map and never joined. */
export const PACK_PREFIX = 'abstract-'

/** The pack's shape for the head of a definition. It stands for no `is`, so the map's file does not name it. */
export const CARD_SHAPE = 'abstract-definition'

/** The kinds of value that a need takes. */
export const NEED_TYPE = { flag: 'flag', count: 'count', amount: 'amount', words: 'words', list: 'list', text: 'text', conditions: 'conditions' } as const
export type NeedType = (typeof NEED_TYPE)[keyof typeof NEED_TYPE]

/** What an amount is an amount of. A rate is a count over a time; each of the others has units of the form. */
export const AMOUNT = { time: 'time', money: 'money', share: 'share', size: 'size', rate: 'rate' } as const
export type AmountKind = (typeof AMOUNT)[keyof typeof AMOUNT]

/** One thing a slot can be asked for. */
export interface Need {
  readonly key: string
  /** Its name in plain words. */
  readonly name: string
  /** How a value is stated, in a few words; where the map has an example, the text begins with it. */
  readonly stated: string
  /** An amount or a gate's conditions: one value as a file writes it; nothing where the map has none. */
  readonly example?: string
  /** The kind of value, where the map says it. */
  readonly type?: NeedType
  /** An amount: what it is an amount of; two where a value may be either. */
  readonly kind?: readonly AmountKind[]
  /** An amount of money: what it may be counted over, each as it follows `per` in a file. */
  readonly over?: readonly string[]
  /** A rate: what follows its number in a file. */
  readonly counted?: string
  /** A word or a list: the only words it takes at this place; where it says none, any word. */
  readonly words?: readonly string[]
  /** A count, an amount or a gate's conditions: the words that may stand in its place. */
  readonly instead?: readonly string[]
  /** An amount: what a value may be in its place. */
  readonly beside?: 'count' | 'flag'
  /** A value may be said once for all, or for each of these by its id. */
  readonly each?: 'form' | 'lane'
}

/** A need that no definition states: its values name providers, so it stands in the provider list. */
export interface ListedNeed {
  readonly key: string
  readonly name: string
}

/** One value of a named condition or check: its key, and its kind among the form's kinds of value. */
export interface FormValue {
  readonly key: string
  readonly kind: string
}

/** What the map says of the form of a definition file, for whoever shows or checks a value. */
export interface FormWords {
  /** The units of an amount, by what it is an amount of. */
  readonly units: Readonly<Record<Exclude<AmountKind, 'rate'>, readonly string[]>>
  /** A lane's levels, from the least that is left to agents to the most, and the level that each way to decide at a gate gives. */
  readonly levels: readonly string[]
  readonly levelOfMode: Readonly<Record<Mode, string>>
  /** The kinds of value that a condition or a check takes, each with the form's sentence for it. */
  readonly kinds: Readonly<Record<string, string>>
  /** The named conditions of a gate: the gates at which each can be read (none: at every gate) and its values, in the form's order. */
  readonly conditions: ReadonlyArray<{ readonly when: string; readonly at: readonly string[]; readonly values: readonly FormValue[] }>
  /** The named checks: what each finds, and its values, in the form's order. */
  readonly checks: ReadonlyArray<{ readonly check: string; readonly finds: string; readonly with: readonly FormValue[] }>
  /** The kinds of move that a proposal can make, and the kinds of trial. */
  readonly moves: readonly string[]
  readonly trials: readonly string[]
}

/** What the map says of one `is`. A form says its station and what lets its work in; every other entry says its block, how many, and its needs. */
export interface MapEntry {
  readonly name: string
  readonly part: Part
  /** The pack's shape for it, where the pack ships one, with that shape's label. */
  readonly shape?: string
  readonly label?: string
  readonly block?: Block
  /** How many usually fill it, and the axes along which what fills it usually differs. */
  readonly arity?: Arity
  readonly per?: readonly Axis[]
  readonly needs?: readonly Need[]
  /** A station: the ids of its forms. */
  readonly forms?: readonly string[]
  /** What it is made of, as ids of the map. */
  readonly composes?: readonly string[]
  /** A form: its station, and what must hold before its work is taken in. */
  readonly of?: string
  readonly admit?: string
}

export interface DefinitionMap {
  /** The map's own name, as the head of a definition says it. */
  readonly map: string
  /** The day it was made. */
  readonly made: string
  /** The ids for what the map does not name. */
  readonly open: readonly string[]
  readonly form: FormWords
  /** The needs that any slot can be asked for. */
  readonly shared: readonly Need[]
  /** The needs that no slot can be asked for: each is stated in the provider list alone. */
  readonly providerList: readonly ListedNeed[]
  /** The ids of the map that it names nowhere else: no key and no kind of one's own may be one of them. */
  readonly ids: readonly string[]
  readonly is: Readonly<Record<string, MapEntry>>
}

/** The map, fetched when it is first asked for: no first download carries its file. */
export function loadMap(): Promise<DefinitionMap> {
  return import('./map.json').then((file) => file.default as DefinitionMap)
}

/** What the map says of an `is`; nothing where it does not know it. */
export function entryOf(map: DefinitionMap, is: string): MapEntry | undefined {
  return Object.hasOwn(map.is, is) ? map.is[is] : undefined
}

/** The `is` that a shape of the pack stands for; nothing for any other shape. */
export function isOfShape(map: DefinitionMap, concept: string | undefined): string | undefined {
  if (concept === undefined) return undefined
  return Object.entries(map.is).find(([, entry]) => entry.shape === concept)?.[0]
}

/** What a slot that `is` this can be asked for, as the map lists it for that `is` alone. */
export function needsOf(map: DefinitionMap, is: string): readonly Need[] {
  return entryOf(map, is)?.needs ?? []
}

/** The ids of a station's forms; none for what has no forms. */
export function formsOf(map: DefinitionMap, is: string): readonly string[] {
  return entryOf(map, is)?.forms ?? []
}

/** The needs that any slot can be asked for. */
export function sharedNeeds(map: DefinitionMap): readonly Need[] {
  return map.shared
}

/** What a slot may be asked for, each need once. */
export interface AllowedNeeds {
  readonly own: readonly Need[]
  readonly composed: readonly Need[]
  readonly shared: readonly Need[]
}

/**
 * What a slot that `is` this may be asked for in a definition: its own needs, then the needs of what it is made
 * of, then the shared ones. A need that two of them name stands once, under the first.
 */
export function allowedNeeds(map: DefinitionMap, is: string): AllowedNeeds {
  const taken = new Set<string>()
  const notYet = (needs: readonly Need[]): Need[] =>
    needs.filter((need) => {
      const first = !taken.has(need.key)
      taken.add(need.key)
      return first
    })
  const own = notYet(needsOf(map, is))
  const composed = notYet((entryOf(map, is)?.composes ?? []).flatMap((part) => needsOf(map, part)))
  return { own, composed, shared: notYet(sharedNeeds(map)) }
}
