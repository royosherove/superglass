import { useMemo } from 'react'
import { askedOf, ELSEWHERE_IN_LIST, ITEMS_IN_LIST } from '../../commands/palette/onDrawing'
import type { FoundElsewhere, ItemsFound } from '../../commands/palette/onDrawing'
import { getCommand } from '../../commands/registry'
import { findElsewhere, findItems } from '../../find/find'
import { rowSays } from '../../find/words'
import { isInsideSubDiagram } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { BY_NAME } from '../connectTo/commands'
import { awayBy, itemsOf, reachOf, saysOf } from './drawingItems'
import type { Reach } from './drawingItems'

const NOTHING: ItemsFound = { rows: [], total: 0, named: 0, name: '', afterGoing: false }

/**
 * What a name finds in the document's other drawings; undefined where it finds nothing there, and in front of
 * a room, where nothing is highlighted and so no going enters another drawing (./goElsewhere.ts).
 * @param limit how many are listed at the most
 * @param asTypedOnly true where a name that was typed with a slip is not looked for
 */
function foundElsewhere(doc: ArchDocument, name: string, limit: number, asTypedOnly: boolean): FoundElsewhere | undefined {
  if (useUI.getState().presenting) return undefined
  const { rows, total } = findElsewhere(itemsOf(doc), name, limit, asTypedOnly)
  if (total === 0) return undefined
  return {
    rows: rows.map((found) => ({ type: 'drawing', key: `elsewhere:${found.item.where?.diagram ?? ''}:${found.item.id}`, found, says: rowSays(found) })),
    total,
    fromInside: isInsideSubDiagram(doc),
  }
}

/**
 * What a typing in the list of commands finds in the document: nothing while nothing is typed; else what the
 * finder gives for the first thing it is asked that finds something on the open drawing (`askedOf`), with what
 * the same asking finds in the other drawings; and where nothing asked is on the open drawing, what the first
 * asking that finds something finds in the others. A name that was typed with a slip (src/find/oneSlip.ts) is looked
 * for where the document holds nothing asked as it was typed.
 * @param everyElsewhere whether every item found in the other drawings is listed, not the first few
 */
export function itemsFound(doc: ArchDocument, reach: Reach, query: string, everyElsewhere = false): ItemsFound {
  if (query.trim() === '') return NOTHING
  return foundAs(doc, reach, query, everyElsewhere, true) ?? foundAs(doc, reach, query, everyElsewhere, false) ?? NOTHING
}

/** That, for one way of looking: for what was typed alone, or for a name with a slip in it too; undefined where nothing is found. */
function foundAs(doc: ArchDocument, reach: Reach, query: string, everyElsewhere: boolean, asTypedOnly: boolean): ItemsFound | undefined {
  const elsewhereListed = everyElsewhere ? Infinity : ELSEWHERE_IN_LIST
  const index = itemsOf(doc)
  const asked = askedOf(query)
  for (const { name, afterGoing } of asked) {
    const { rows, total, named } = findItems(index, name, { limit: ITEMS_IN_LIST, away: awayBy(reach), asTypedOnly })
    if (total === 0) continue
    const elsewhere = foundElsewhere(doc, name, elsewhereListed, asTypedOnly)
    return {
      rows: rows.map((found) => ({ type: 'drawing', key: `drawing:${found.item.id}`, found, says: saysOf(doc, found, reach) })),
      total,
      named,
      name,
      afterGoing,
      // The dialog of every item found is AI factory's command: where it is not registered, no row offers it.
      ...(getCommand(BY_NAME) ? { dialog: BY_NAME } : {}),
      ...(elsewhere ? { elsewhere } : {}),
    }
  }
  for (const { name, afterGoing } of asked) {
    const elsewhere = foundElsewhere(doc, name, elsewhereListed, asTypedOnly)
    if (elsewhere) return { ...NOTHING, name, afterGoing, elsewhere }
  }
  return undefined
}

/**
 * The items of the document that the list of commands shows for what is typed. What a hand reaches is asked
 * once an opening, once a change of the document and once a press on another phase; the finder once a key.
 * @param everyElsewhere whether every item found in the other drawings is listed, not the first few
 */
export function useItemsFound(query: string, everyElsewhere: boolean): ItemsFound {
  const doc = useDoc((s) => s.doc)
  const phase = useUI((s) => s.phaseHolds?.phase ?? null)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- what the phase in hand leaves out is read from the store
  const reach = useMemo(() => reachOf(doc), [doc, phase])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- what the phase in hand calls a shape is read from the store
  return useMemo(() => itemsFound(doc, reach, query, everyElsewhere), [doc, reach, query, everyElsewhere, phase])
}
