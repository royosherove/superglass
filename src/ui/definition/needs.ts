import { PART, entryOf, needsOf, sharedNeeds } from '../../definition/map'
import type { DefinitionMap, MapEntry, Need } from '../../definition/map'
import { FACT, GATE_NEED, MODE, isSlot, needFact, needOf, slotIs } from '../../definition/words'
import type { NodeItem } from '../../model/types'
import { common } from '../inspector/mixed'
import type { MaybeMixed } from '../inspector/mixed'

/**
 * WHAT THE PART "What it needs" SHOWS FOR THE SELECTED SLOTS: the rule alone; ./NeedsPart.tsx draws it. A need is
 * a fact of the slot's shape under the name that src/definition/words.ts gives it; its name on the screen and
 * how a value is stated are the map's. Until the map has come the part shows what the facts say, under their keys.
 */

/** One row of a need. */
export interface NeedRow {
  key: string
  /** The need's name as the map names it for the kind of these slots (of the first that lists it), else its shared name; its key as written where the map does not know it. */
  name: string
  /** How a value is stated; nothing where the map does not know the need. */
  stated?: string
  /** What the slots say: '' where none says it. */
  said: MaybeMixed<string>
}

export interface NeedsShown {
  /** Who decides, where every slot is a gate: the first row. */
  decides?: NeedRow
  /** A row a need, in the order they were said; a need that is being added stands last. */
  rows: NeedRow[]
  /** What "Add a need" lists: what these slots can be asked for and do not say yet, their own needs before the shared ones. Nothing until the map has come. */
  list?: { own: readonly Need[]; shared: readonly Need[] }
  /** How many: what each slot says or, where it says nothing, the map's usual answer for it; '' where there is neither. */
  howMany: MaybeMixed<string>
}

const factsOf = (node: NodeItem): Record<string, string> => node.factory?.facts ?? {}

/** What the shapes all say under a fact's name: '' where none says anything. */
const said = (nodes: readonly NodeItem[], fact: string): MaybeMixed<string> => common(nodes, (node) => factsOf(node)[fact] ?? '')

/** What the map says of a slot; nothing where it does not know what the slot is. */
function entryFor(node: NodeItem, map: DefinitionMap): MapEntry | undefined {
  const is = slotIs(node, map)
  return is === undefined ? undefined : entryOf(map, is)
}

/** What each slot's own kind can be asked for, slot by slot. */
function needsByKind(nodes: readonly NodeItem[], map: DefinitionMap): ReadonlyArray<readonly Need[]> {
  return nodes.map((node) => {
    const is = slotIs(node, map)
    return is === undefined ? [] : needsOf(map, is)
  })
}

/** The needs that every one of the slots lists as its own, as the first names them. */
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

/** Whether the part has a row for a fact of these shapes: for a need and for how many, where every shape is a slot. */
export function needsHasRow(nodes: readonly NodeItem[], fact: string): boolean {
  return allSlots(nodes) && (fact === FACT.arity || needOf(fact) !== undefined)
}

/**
 * What the part shows for these slots. `adding`: the key of a need that was picked from the list and has no
 * value yet. With no map: the needs under their keys, and how many as the slots say it.
 */
export function needsShown(nodes: readonly NodeItem[], map: DefinitionMap | undefined, adding?: string): NeedsShown {
  const byKind = map ? needsByKind(nodes, map) : []
  const own = inCommon(byKind)
  const shared = map ? sharedNeeds(map) : []
  const row = (key: string): NeedRow => {
    const need = [...byKind.flat(), ...shared].find((each) => each.key === key)
    return { key, name: need?.name ?? key, stated: need?.stated, said: said(nodes, needFact(key)) }
  }
  const gate = map !== undefined && nodes.every((node) => entryFor(node, map)?.part === PART.gate)
  const decides = gate ? row(GATE_NEED.mode) : undefined
  const asked = decides?.said === MODE.humanOnException ? [GATE_NEED.exceptionRule] : []
  const keys = [...new Set([...asked, ...keysSaid(nodes), ...(adding === undefined ? [] : [adding])])].filter((key) => !(gate && key === GATE_NEED.mode))
  const shown = new Set(gate ? [GATE_NEED.mode, ...keys] : keys)
  const ownKeys = new Set(own.map((need) => need.key))
  return {
    decides,
    rows: keys.map(row),
    list: map ? { own: own.filter((need) => !shown.has(need.key)), shared: shared.filter((need) => !shown.has(need.key) && !ownKeys.has(need.key)) } : undefined,
    howMany: common(nodes, (node) => factsOf(node)[FACT.arity] ?? (map ? entryFor(node, map)?.arity : undefined) ?? ''),
  }
}
