import { freeze } from 'immer'
import { useRef } from 'react'
import { anotherSortFrom, endElsewhereFrom, placeSaidFrom, shapeAsOf, withShapesAsOf } from '../model/phases'
import type { ArchDocument, EdgeItem, ID, NodeItem, Phase } from '../model/types'
import { useDoc } from './docStore'
import { useUI } from './uiStore'

/*
 * A shape as the stage draws it now. A shape may say that it is another shape, or stands in another place, from
 * a later phase on; while that phase holds the stage, the stage draws it so, as an export of that phase does. The document of the store stays
 * the file: nothing here writes it, and every edit goes to the shape of the file.
 *
 * Whoever draws, frames or picks a shape on the stage asks here, and nobody outside the model reads what a
 * shape says of later phases.
 */

const phaseHeld = (): ID | null => useUI.getState().phaseHolds?.phase ?? null

/**
 * That shape as the stage draws it: the shape of the file itself, the same object, where no phase holds the
 * stage, where the shape says nothing of later phases and as of a phase before its first entry; else the shape
 * as of the phase that holds the stage (the model's `shapeAsOf`).
 */
export function shapeOnStage(doc: ArchDocument, shape: NodeItem): NodeItem {
  return shapeAsOf(doc, shape, phaseHeld())
}

/**
 * The phase from which on the stage draws that shape as another sort of shape than the file's: the first phase,
 * in their order, as of which it is another. Undefined where the stage draws the sort of the file.
 */
export function anotherShapeFrom(doc: ArchDocument, shape: NodeItem): Phase | undefined {
  return anotherSortFrom(doc, shape, phaseHeld())
}

/**
 * The phase from which on the stage draws that shape at a place that the shape says of a later phase: the
 * first, in their order, up to the phase that holds the stage. Undefined where it stands where the file has it.
 */
export function otherPlaceFrom(doc: ArchDocument, shape: NodeItem): Phase | undefined {
  return placeSaidFrom(doc, shape, phaseHeld())
}

/**
 * The phase from which on the stage sets the bend points of that connector aside, because the shape at one of
 * its ends stands elsewhere than the file has it: the first of the phases, one after the other up to the one
 * that holds the stage, in each of which an end does. Undefined where both ends stand where the file has them,
 * also where a later phase has brought a shape back to that very place.
 */
export function bendsAsideFrom(doc: ArchDocument, connector: EdgeItem): Phase | undefined {
  return endElsewhereFrom(doc, connector, phaseHeld())
}

/** What was last answered for a document, and the shapes that were another in it: whoever keeps what it read by the document's own object reads once. */
const answered = new WeakMap<ArchDocument, { phase: ID; another: readonly NodeItem[]; drawn: ArchDocument }>()

/**
 * The document of the store with every shape as the stage draws it (the model's `withShapesAsOf` for the phase
 * that holds the stage), for whoever takes the drawing whole (the connectors, the pointer). The document itself where every shape is drawn as the file has it; else a copy in
 * which the other shapes differ, and the connectors that are without their bend points because an end stands elsewhere. Unlike `docOnStage` it leaves nothing out and lays no number of a phase: the stage hides what
 * is not there by itself.
 *
 * The same document and phase give the same object, and so does another phase in which the same shapes are the
 * same other shapes at the same places: a press that changes no shape changes nothing here. Asked of its own answer it answers
 * that: no change is laid a second time.
 *
 * The copy is frozen where the list of shapes it was made from is, as the drawing of the store is, so that a height
 * is asked without walking the list of shapes again (`walkOf`, src/model/layerRoom.ts).
 */
export function withShapesOnStage(doc: ArchDocument): ArchDocument {
  const phase = phaseHeld()
  if (phase === null) return doc
  const last = answered.get(doc)
  if (last?.phase === phase) return last.drawn
  const asOf = withShapesAsOf(doc, phase)
  const another = asOf === doc ? [] : Object.values(asOf.nodes).filter((shape) => shape !== doc.nodes[shape.id])
  const asLast = last !== undefined && last.another.length === another.length && another.every((shape, at) => shape === last.another[at])
  const drawn = asLast ? last.drawn : asOf !== doc && Object.isFrozen(doc.nodes) ? freeze(asOf, true) : asOf
  answered.set(doc, { phase, another, drawn })
  answered.set(drawn, { phase, another, drawn })
  return drawn
}

/**
 * What a component draws, asked again whenever the document changes and whenever a phase is pressed: the
 * component is drawn anew only where the answer is another object, so a press on a phase reaches the shapes
 * that change with it and no other.
 */
function useAsked<Answer>(ask: () => Answer): Answer {
  useUI(ask)
  return useDoc(ask)
}

/**
 * `shapeOnStage` of the open diagram's shape `id`, for a component. Undefined where there is no such shape.
 *
 * With `same`: while the stage draws the file's own shape and `same` says that it differs from the shape
 * answered before in nothing the component draws, the answer stays the object answered before, so the
 * component is not drawn anew. `same` is asked with the shape that the answer stands for and the shape now.
 */
export function useShapeOnStage(id: ID, same?: (before: NodeItem, now: NodeItem) => boolean): NodeItem | undefined {
  const last = useRef<{ answered: NodeItem; standsFor: NodeItem } | null>(null)
  return useAsked(() => {
    const { doc } = useDoc.getState()
    const shape = doc.nodes[id]
    const now = shape && shapeOnStage(doc, shape)
    const before = last.current
    if (before && now && now === shape && (now === before.standsFor || same?.(before.standsFor, now))) {
      before.standsFor = now
      return before.answered
    }
    last.current = now ? { answered: now, standsFor: now } : null
    return now
  })
}

/** `withShapesOnStage` of the document of the store, for a component. */
export function useDocWithShapesOnStage(): ArchDocument {
  return useAsked(() => withShapesOnStage(useDoc.getState().doc))
}
