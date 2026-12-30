import { freeze } from 'immer'
import { useRef, useSyncExternalStore } from 'react'
import { type LooksWorn, NOTHING_WORN } from '../factory/story/looksAt'
import { endElsewhereFrom, placeSaidFrom, shapeAsOf, withShapesAsOf } from '../model/phases'
import { type ShapeDiffers, withDiffers } from '../model/shapeDiffers'
import type { ArchDocument, EdgeItem, ID, NodeItem, Phase } from '../model/types'
import { apartOnStage } from './apartOnStage'
import { useDoc } from './docStore'
import { useUI } from './uiStore'

/*
 * A shape as the stage draws it now. A shape may say that it is another shape, or stands in another place, from
 * a later phase on; while that phase holds the stage, the stage draws it so, as an export of that phase does. The document of the store stays
 * the file: nothing here writes it, and every edit goes to the shape of the file.
 *
 * While a story is told, a shape also wears the name, the state and the fill colour that the steps told so far give it
 * (`looksAt`, src/factory/story/looksAt.ts), laid over the shape as the phase draws it: the file, then the
 * phase, then the step. A look says no place and no size, so every measure of a shape is as the phase draws it.
 *
 * Under all of it lies the flat view of a drawing that lays its layers apart there (./apartOnStage.ts): the shape
 * as the file has it, further down the page with its layer.
 *
 * Whoever draws, frames or picks a shape on the stage asks here, and nobody outside the model reads what a
 * shape says of later phases.
 */

const phaseHeld = (): ID | null => useUI.getState().phaseHolds?.phase ?? null

/** What the shapes of the open diagram wear by the story that is told; nothing while the stage does not tell. Held here alone, and never kept in the browser. */
let worn: LooksWorn = NOTHING_WORN

/** Whoever draws a shape hears when what is worn changes, as it hears the document and the interface. */
const hearers = new Set<() => void>()
const hearWorn = (hear: () => void): (() => void) => {
  hearers.add(hear)
  return () => void hearers.delete(hear)
}

/**
 * The story hands over what the shapes of the open diagram wear now (`looksAt`). A look that says what the look
 * before said of its shape stays the object that it was, and where no look changed nobody is told: a step
 * that changes the look of no shape draws no shape anew.
 */
export function wearOnStage(now: LooksWorn): void {
  const next = new Map<ID, ShapeDiffers>()
  for (const [id, look] of now) {
    const before = worn.get(id)
    next.set(id, before && before.label === look.label && before.state === look.state && before.style?.fill === look.style?.fill ? before : look)
  }
  if (next.size === worn.size && [...next].every(([id, look]) => worn.get(id) === look)) return
  worn = next.size > 0 ? next : NOTHING_WORN
  for (const hear of [...hearers]) hear()
}

/** The copy of a shape that wears a look, by the shape as the phase draws it: asked again with the same look, the same object. */
const wearers = new WeakMap<NodeItem, { look: ShapeDiffers; drawn: NodeItem }>()

/** That shape with the look that the story gives it laid over it; the shape itself where it wears none, and where its look says what it has. */
function wearing(shape: NodeItem): NodeItem {
  const look = worn.get(shape.id)
  if (!look) return shape
  const last = wearers.get(shape)
  if (last?.look === look) return last.drawn
  const drawn = withDiffers(shape, look)
  wearers.set(shape, { look, drawn })
  return drawn
}

/** That drawing with every shape that wears a look as it is worn; the drawing itself where no shape of it differs for one. */
function withLooks(doc: ArchDocument): ArchDocument {
  let nodes: Record<ID, NodeItem> | undefined
  for (const id of worn.keys()) {
    const shape = doc.nodes[id]
    const now = shape && wearing(shape)
    if (now && now !== shape) (nodes ??= { ...doc.nodes })[id] = now
  }
  return nodes ? { ...doc, nodes } : doc
}

/**
 * That shape as the stage draws it: the shape of the file itself, the same object, where the flat view does not lay
 * its layer apart, where no phase holds the stage, where the shape says nothing of later phases and as of a phase before its first entry; else the shape
 * as of the phase that holds the stage (the model's `shapeAsOf`). Over either, the look that the story gives the
 * shape while it is told: asked again while the look says the same, the same object.
 */
export function shapeOnStage(doc: ArchDocument, shape: NodeItem): NodeItem {
  const laid = apartOnStage(doc)
  return wearing(shapeAsOf(doc, laid !== doc && doc.nodes[shape.id] === shape ? laid.nodes[shape.id] : shape, phaseHeld()))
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

/** What was last answered for a document, for which phase and which looks, and the shapes that were another in it: whoever keeps what it read by the document's own object reads once. */
const answered = new WeakMap<ArchDocument, { phase: ID | null; worn: LooksWorn; another: readonly NodeItem[]; drawn: ArchDocument }>()

/**
 * The document of the store with every shape as the stage draws it (the model's `withShapesAsOf` for the phase
 * that holds the stage, and over it what the story has the shapes wear), for whoever takes the drawing whole (the connectors, the pointer, the readable names). The document itself where every shape is drawn as the file has it; else a copy in
 * which the other shapes differ, and the connectors that are without their bend points because an end stands elsewhere. Unlike `docOnStage` it leaves nothing out and lays no number of a phase: the stage hides what
 * is not there by itself. In the flat view of a drawing that lays its layers apart it begins from that copy.
 *
 * The same document, phase and looks give the same object, and so does another phase in which the same shapes are the
 * same other shapes at the same places: a press that changes no shape changes nothing here. Asked of its own answer it answers
 * that: no change is laid a second time.
 *
 * The copy is frozen where the list of shapes it was made from is, as the drawing of the store is, so that a height
 * is asked without walking the list of shapes again (`walkOf`, src/model/layerRoom.ts).
 */
export function withShapesOnStage(doc: ArchDocument): ArchDocument {
  const laid = apartOnStage(doc)
  if (laid !== doc) return withShapesOnStage(laid)
  const phase = phaseHeld()
  if (phase === null && worn === NOTHING_WORN) return doc
  const last = answered.get(doc)
  if (last?.phase === phase && last.worn === worn) return last.drawn
  const asOf = withLooks(phase === null ? doc : withShapesAsOf(doc, phase))
  const another = asOf === doc ? [] : Object.values(asOf.nodes).filter((shape) => shape !== doc.nodes[shape.id])
  const asLast = last !== undefined && last.another.length === another.length && another.every((shape, at) => shape === last.another[at])
  const drawn = asLast ? last.drawn : asOf !== doc && Object.isFrozen(doc.nodes) ? freeze(asOf, true) : asOf
  answered.set(doc, { phase, worn, another, drawn })
  answered.set(drawn, { phase, worn, another, drawn })
  return drawn
}

/**
 * What a component draws, asked again whenever the document changes, whenever a phase is pressed and whenever
 * a step of a story changes what is worn: the component is drawn anew only where the answer is another object,
 * so a press on a phase or a step reaches the shapes that change with it and no other.
 */
function useAsked<Answer>(ask: () => Answer): Answer {
  useUI(ask)
  useSyncExternalStore(hearWorn, ask)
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

/**
 * A part of `withShapesOnStage` of the document of the store, for a component that draws by that part alone: it
 * is drawn anew only where `part` answers another object. So `part` answers the same object for as long as what
 * it reads is the same: a list goes through `useShallow`.
 */
export function usePartOnStage<Part>(part: (drawn: ArchDocument) => Part): Part {
  return useAsked(() => part(withShapesOnStage(useDoc.getState().doc)))
}

/**
 * The drawing of the store with its layers where the view shows them (`apartOnStage`), for a component that draws
 * what no phase moves: a Sankey, the lanes. The document itself in the 3D view and without the setting.
 */
export function useDocApart(): ArchDocument {
  useUI((ui) => ui.viewMode)
  return apartOnStage(useDoc((s) => s.doc))
}
