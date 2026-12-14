import { phasesOf, shapeAsOf } from '../model/phases'
import type { ArchDocument, ID, NodeItem, Phase } from '../model/types'
import { useDoc } from './docStore'
import { useUI } from './uiStore'

/*
 * A shape as the stage draws it now. A shape may say that it is another shape from a later phase on; while that
 * phase holds the stage, the stage draws it so, as an export of that phase does. The document of the store stays
 * the file: nothing here writes it, and every edit goes to the shape of the file.
 *
 * Whoever draws, frames or picks a shape on the stage asks here, and nobody outside the model reads what a
 * shape says of later phases.
 */

const phaseHeld = (): ID | null => useUI.getState().phaseHolds?.phase ?? null

/**
 * That shape as the stage draws it: the shape of the file itself, the same object, where no phase holds the
 * stage, where the shape says no later change and as of a phase before its first; else the shape as of the
 * phase that holds the stage (the model's `shapeAsOf`).
 */
export function shapeOnStage(doc: ArchDocument, shape: NodeItem): NodeItem {
  return shapeAsOf(doc, shape, phaseHeld())
}

/**
 * The phase from which on the stage draws that shape as another shape than the file's: the first phase, in
 * their order, as of which it is another. Undefined where the stage draws the shape of the file.
 */
export function anotherShapeFrom(doc: ArchDocument, shape: NodeItem): Phase | undefined {
  if (shapeOnStage(doc, shape) === shape) return undefined
  return phasesOf(doc).find((phase) => shapeAsOf(doc, shape, phase.id) !== shape)
}

/** What was last answered for a document, and the shapes that were another in it: whoever keeps what it read by the document's own object reads once. */
const answered = new WeakMap<ArchDocument, { phase: ID; another: readonly NodeItem[]; drawn: ArchDocument }>()

/**
 * The document of the store with every shape as the stage draws it, for whoever takes the drawing whole (the
 * connectors, the pointer). The document itself where no shape is another; else a copy in which those shapes
 * alone differ. Unlike `docOnStage` it leaves nothing out and lays no number of a phase: the stage hides what
 * is not there by itself.
 *
 * The same document and phase give the same object, and so does another phase in which the same shapes are the
 * same other shapes: a press that changes no shape changes nothing here. Asked of its own answer it answers
 * that: no change is laid a second time.
 */
export function withShapesOnStage(doc: ArchDocument): ArchDocument {
  const phase = phaseHeld()
  if (phase === null) return doc
  const last = answered.get(doc)
  if (last?.phase === phase) return last.drawn
  const another = Object.values(doc.nodes)
    .map((shape) => shapeAsOf(doc, shape, phase))
    .filter((shape) => shape !== doc.nodes[shape.id])
  const asLast = last !== undefined && last.another.length === another.length && another.every((shape, at) => shape === last.another[at])
  const drawn = asLast ? last.drawn : another.length === 0 ? doc : { ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(another.map((shape) => [shape.id, shape])) } }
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

/** `shapeOnStage` of the open diagram's shape `id`, for a component. Undefined where there is no such shape. */
export function useShapeOnStage(id: ID): NodeItem | undefined {
  return useAsked(() => {
    const { doc } = useDoc.getState()
    const shape = doc.nodes[id]
    return shape && shapeOnStage(doc, shape)
  })
}

/** `withShapesOnStage` of the document of the store, for a component. */
export function useDocWithShapesOnStage(): ArchDocument {
  return useAsked(() => withShapesOnStage(useDoc.getState().doc))
}
