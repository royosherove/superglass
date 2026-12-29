import { inFactory } from '../../commands/interface'
import { warnings } from '../../factory/build/movedInside'
import { moveIntoRefusal } from '../../model/moveInto'
import type { ArchDocument, ID } from '../../model/types'
import type { Listing } from '../connectTo/choices'
import type { Barred } from '../connectTo/words'
import { asPhaseDraws, itemsOf } from '../find/drawingItems'
import { shapeName } from '../wrap/words'
import { mayMoveInto } from './may'
import { HAS_DIAGRAM, WILL_MAKE } from './words'

/**
 * The shapes of the open diagram that the dialog "Move into the diagram inside…" lists for the shapes in hand:
 * every shape `mayMoveInto` has an answer for. One that can take them says whether it has a diagram inside or
 * gets one; one that cannot is listed all the same, greyed, with the sentence that refuses, so that a shape that
 * exists is never said not to. A sentence calls a shape by the name that the phase in hand draws, as its row
 * does. A zone and the shapes in hand are not listed: nothing is to be said of them.
 */
export function targetsFor(doc: ArchDocument, going: readonly ID[]): Listing {
  const barred = new Map<ID, Barred>()
  const reasons = new Map<ID, string>()
  const drawn = asPhaseDraws(doc)
  const items = itemsOf(doc).items.filter(({ id }) => {
    const may = doc.nodes[id] ? mayMoveInto(going, id) : null
    if (!may) return false
    if ('refusal' in may) {
      // The same refusal of the same shapes, by the names that are drawn; one that names no shape is said as it is.
      const why = (drawn !== doc && moveIntoRefusal(drawn, drawn, going, id)) || may.refusal
      barred.set(id, { row: why, why })
    }
    else reasons.set(id, may.plan.makes ? WILL_MAKE : HAS_DIAGRAM)
    return true
  })
  return { index: { items }, barred, reasons }
}

/**
 * What moving the shapes in hand into that shape warns of, said before Enter as the offer over a shape says it
 * before the letting go: the sentences of the one plan for that shape, made when its row is highlighted. Empty
 * where the plan warns of nothing and where the shape takes nothing.
 */
export function warningFor(doc: ArchDocument, going: readonly ID[], id: ID | null): string {
  const target = id === null ? undefined : doc.nodes[id]
  if (!target) return ''
  const may = mayMoveInto(going, target.id)
  return may && 'plan' in may ? warnings(may.plan, shapeName(asPhaseDraws(doc).nodes[target.id]), inFactory(), 'will').join(' ') : ''
}
