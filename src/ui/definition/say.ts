import type { DefinitionMap } from '../../definition/map'
import { FACT, slotIs } from '../../definition/words'
import type { ID, NodeItem } from '../../model/types'
import { inOneStep } from '../../store/oneStep'
import { setFact } from '../factory/build/panel/shapeRows'
import { saidOnce } from './gateConditions'
import type { Says } from './gateConditions'

/**
 * What a shape says it is together with the first thing that is said on it: its kind by its shape, where it does
 * not say what it is yet. Nothing for a shape that says it, and for one that is a slot by what it says alone.
 */
export function isToSay(node: NodeItem, map: DefinitionMap): string | undefined {
  return Object.hasOwn(node.factory?.facts ?? {}, FACT.is) ? undefined : slotIs(node, map)
}

/** The shapes that are to say what they are with the first thing said on them (`isToSay`): their ids by what each is. */
function idsByIsToSay(nodes: readonly NodeItem[], map: DefinitionMap): Map<string, ID[]> {
  const byIs = new Map<string, ID[]>()
  for (const node of nodes) {
    const is = isToSay(node, map)
    if (is === undefined) continue
    const ids = byIs.get(is)
    if (ids) ids.push(node.id)
    else byIs.set(is, [node.id])
  }
  return byIs
}

/**
 * Says one fact to slots, or takes it back with an empty text, as "About it" says a fact (`setFact`): every other
 * fact of each shape stays. A shape of the pack that does not say what it is yet says so with the first thing
 * said on it, in the same undo step: a build that does not know the shape's kind keeps that fact, and with it the
 * slot. The store is asked once for each kind and once for the fact, however many shapes are said. Until the map
 * has come nothing is known of a shape's kind, and the fact is said alone.
 */
export function sayToSlots(nodes: readonly NodeItem[], map: DefinitionMap | undefined, fact: string, text: string): void {
  const ids = nodes.map((node) => node.id)
  const unsaid = text === '' || map === undefined ? new Map<string, ID[]>() : idsByIsToSay(nodes, map)
  if (unsaid.size === 0) {
    setFact(ids, fact, text)
    return
  }
  inOneStep(() => {
    for (const [is, of] of unsaid) setFact(of, FACT.is, is)
    setFact(ids, fact, text)
  })
}

/** Says each fact once to all the slots that take it (`saidOnce`), in one undo step; where nothing is to be said no step is opened. */
export function sayAllToSlots(says: readonly Says[], map: DefinitionMap | undefined): void {
  if (says.length === 0) return
  inOneStep(() => {
    for (const { nodes, fact, text } of saidOnce(says)) sayToSlots(nodes, map, fact, text)
  })
}
