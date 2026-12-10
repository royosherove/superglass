import type { Arity, Axis, Block } from './words'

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

/** One thing a slot can be asked for. */
export interface Need {
  readonly key: string
  /** Its name in plain words. */
  readonly name: string
  /** How a value is stated, in a few words. */
  readonly stated: string
  /** The kind of value, where the map says it. */
  readonly type?: string
  /** The words a value may be. */
  readonly words?: readonly string[]
  /** The unit of an amount. */
  readonly unit?: string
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
  /** The needs that any slot can be asked for. */
  readonly shared: readonly Need[]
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
