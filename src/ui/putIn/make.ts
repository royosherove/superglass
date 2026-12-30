import { shapeAsPicked } from '../../commands/connectedShape'
import { currentDoc, toast, transact } from '../../commands/context'
import { earliestOf } from '../../model/phases'
import { applyPutIn, planPutIn } from '../../model/putIn'
import type { PutInPick, PutInPlan } from '../../model/putIn'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { noteSaid } from '../suggest/store'
import { budgetChanges } from './budgets'
import { MEASURES } from './reach'
import { saysBudget, saysPut } from './words'

/**
 * Carrying a pick of "Put in…" out: the zone is made, or the zone that is here grows, and every zone that must
 * make room moves its edge, in ONE undo step. The shapes stay where they are and stay in hand, and no name is
 * opened: the new zone is called what its kind is called, as by every door.
 */

/** Writes a plan into the drawing as one undo step. */
function carryOut(plan: PutInPlan, made: NodeItem | null): void {
  transact(() => useDoc.getState().apply((draft) => applyPutIn(draft, plan, made), { placesOfFile: true }))
}

/**
 * Says once what a plan changed, and what that changed of what each budget limits in a run; the message keeps
 * clear of the zone and of the shape in hand for as long as it stands, as after an offer.
 */
function say(plan: PutInPlan, before: ArchDocument, shapes: readonly NodeItem[], zoneId: ID): void {
  const after = currentDoc()
  // The store kept none of it and said why.
  if (after === before) return
  const { nodes } = after
  const message = [saysPut(plan, { shapes, zone: nodes[zoneId], nodes }), ...budgetChanges(before, after).map(saysBudget)].join(' ')
  noteSaid({ nodeId: zoneId, hostId: shapes[0].id, message })
  toast(message, 'success')
}

/**
 * Puts the selected shapes in what was picked and says once what that changed. Nothing is changed and nothing
 * said where the selection cannot be put in a zone as things are.
 */
export function putIn(pick: PutInPick): void {
  const before = currentDoc()
  const ids = useUI.getState().selection.nodeIds
  const plan = planPutIn(before, ids, pick, MEASURES)
  if (!plan) return
  const shapes = ids.flatMap((id) => before.nodes[id] ?? [])
  if ('zone' in pick) {
    carryOut(plan, null)
    say(plan, before, shapes, pick.zone)
    return
  }
  // The plain "Zone" is asked for by its kind, a concept by its id: each as the drawing's theme draws it.
  const made = shapeAsPicked(pick.concept === null ? { kind: 'zone' } : { concept: pick.concept }, shapes[0].layerId)
  // The zone comes in with the earliest phase of the shapes it is drawn round: it never stands empty before them.
  const comesIn = earliestOf(before, ids)
  carryOut(plan, comesIn ? { ...made, phase: comesIn } : made)
  say(plan, before, shapes, made.id)
}
