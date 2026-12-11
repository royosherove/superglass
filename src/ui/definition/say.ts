import type { DefinitionMap } from '../../definition/map'
import { FACT, slotIs } from '../../definition/words'
import type { NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { setFact } from '../factory/build/panel/shapeRows'

/**
 * What a shape says it is together with the first thing that is said on it: its kind by its shape, where it does
 * not say what it is yet. Nothing for a shape that says it, and for one that is a slot by what it says alone.
 */
export function isToSay(node: NodeItem, map: DefinitionMap): string | undefined {
  return Object.hasOwn(node.factory?.facts ?? {}, FACT.is) ? undefined : slotIs(node, map)
}

/**
 * Says one fact to slots, or takes it back with an empty text, as "About it" says a fact (`setFact`): every other
 * fact of each shape stays. A shape of the pack that does not say what it is yet says so with the first thing
 * said on it, in the same undo step: a build that does not know the shape's kind keeps that fact, and with it the
 * slot. Until the map has come nothing is known of a shape's kind, and the fact is said alone.
 */
export function sayToSlots(nodes: readonly NodeItem[], map: DefinitionMap | undefined, fact: string, text: string): void {
  const ids = nodes.map((node) => node.id)
  const unsaid =
    text === '' || map === undefined
      ? []
      : nodes.flatMap((node) => {
          const is = isToSay(node, map)
          return is === undefined ? [] : [{ id: node.id, is }]
        })
  if (unsaid.length === 0) {
    setFact(ids, fact, text)
    return
  }
  const store = useDoc.getState()
  const opened = !store.inGesture()
  if (opened) store.begin()
  try {
    for (const { id, is } of unsaid) setFact([id], FACT.is, is)
    setFact(ids, fact, text)
  } finally {
    if (opened) useDoc.getState().commit()
  }
}
