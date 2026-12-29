import { currentDoc } from '../../commands/context'
import { shortcutLabel } from '../../commands/registry'
import { makesNoneIn } from '../../factory/build/movedInside'
import { subDiagramsOf } from '../../model/diagrams'
import { moveIntoRefusal, planMoveInto } from '../../model/moveInto'
import type { MoveIntoHints, MoveIntoPlan } from '../../model/moveInto'
import type { ArchDocument, ID } from '../../model/types'
import { wayOutFor } from '../../model/unwrap'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { canBeLedTo } from '../inside/ends'
import { unwrapHints } from '../wrap/commands'
import { asRead } from '../wrap/words'

/**
 * Whether shapes of the open diagram may go into the diagram inside one of its shapes, asked while a shape is
 * held over another and again at the letting go: the plan, or the sentence that refuses.
 */

/**
 * What a plan is handed. Where a connector joins a shape that goes and the target, and the target's diagram
 * holds shapes, the hints an Unwrap of the target is handed (they read the whole factory, so they are asked
 * for nothing else); everywhere else the grid alone.
 */
function hintsFor(doc: ArchDocument, ids: readonly ID[], targetId: ID): MoveIntoHints {
  const grid = doc.settings.snapToGrid ? doc.settings.gridSize : undefined
  const target = doc.nodes[targetId]
  const inner = target?.explodesTo ? subDiagramsOf(doc)[target.explodesTo] : undefined
  if (!target || !inner || Object.keys(inner.nodes).length === 0) return { grid }
  const going = new Set(ids)
  const joins = Object.values(doc.edges).some((edge) => (edge.source.nodeId === targetId && going.has(edge.target.nodeId)) || (edge.target.nodeId === targetId && going.has(edge.source.nodeId)))
  if (!joins) return { grid }
  return { ...unwrapHints(doc, target, inner), exitFor: wayOutFor(doc, inner, asRead(inner, Object.keys(inner.nodes))), grid }
}

/**
 * The one answer for the offer and for the door: what `make` makes of the hints (a plan, alone or with what a
 * carrying-out needs), else the sentence that refuses, else null where nothing is to be said. A move makes a
 * diagram only in a shape that can be led to: a text, a note or a picture takes shapes where it has one already.
 * A refusal names each shape as the stage draws it; whether there is one is asked of the document alone.
 */
export function answered<T extends { plan: MoveIntoPlan }>(doc: ArchDocument, ids: readonly ID[], targetId: ID, make: (hints: MoveIntoHints) => T | null): T | { refusal: string } | null {
  const made = make(hintsFor(doc, ids, targetId))
  if (!made) {
    const refusal = moveIntoRefusal(doc, doc, ids, targetId)
    const drawn = withShapesOnStage(doc)
    return refusal ? { refusal: (drawn !== doc && moveIntoRefusal(drawn, drawn, ids, targetId)) || refusal } : null
  }
  const target = doc.nodes[made.plan.target]
  return made.plan.makes && !canBeLedTo(target) ? { refusal: makesNoneIn(target.kind, shortcutLabel('diagram.open')) } : made
}

/**
 * Whether these shapes of the open diagram may go into the diagram inside that shape: the plan (READ ONLY: the
 * door makes its own anew), or why not in one sentence. Null where nothing is to be said: a zone, the target
 * among the shapes, no such shape.
 */
export function mayMoveInto(ids: readonly ID[], targetId: ID): { plan: MoveIntoPlan } | { refusal: string } | null {
  const doc = currentDoc()
  return answered(doc, ids, targetId, (hints) => {
    const plan = planMoveInto(doc, doc, ids, targetId, hints)
    return plan ? { plan } : null
  })
}
