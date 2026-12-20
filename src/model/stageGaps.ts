import { storeyRuns } from './storey'
import type { ArchDocument, ID, Layer } from './types'

/*
 * Room under layers that a drawing on the stage may carry: a stack stands with more air under a layer, and the
 * drawing itself is not changed by it. The room is kept on the document under a key that is a Symbol, so a copy
 * of the document by spread and an edit of the store take it along, while JSON, a structured clone and a
 * written file cannot hold it. This file alone names the key: every reader and writer asks the functions here.
 */

/** The most room, in units of the drawing, that counts under one layer. */
export const GAP_MAX = 10000

/** The room under layers, by the layer's id. */
export type StageGaps = Readonly<Record<ID, number>>

/** The key under which a document carries the room under its layers. */
export const STAGE_GAPS: unique symbol = Symbol('stageGaps')

/** What the room is read of: the layers of a document, or of the diagram inside a shape. */
interface Layered {
  layers: readonly Pick<Layer, 'id' | 'beside'>[]
}

const NO_GAPS: StageGaps = Object.freeze(Object.create(null))

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const made = Object.getPrototypeOf(value)
  return made === Object.prototype || made === null
}

/** One entry as it counts: a finite number, held to 0 and `GAP_MAX`. Anything else is 0. */
function counted(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(GAP_MAX, Math.max(0, value)) : 0
}

/** The count last made of a record that cannot be written in place, with the layers it was made for. */
const counts = new WeakMap<object, { layers: Layered['layers']; gaps: StageGaps }>()

/**
 * The one reckoning of what counts under which layer: an own entry of a plain record, by the id of a layer of
 * the stack that is not of its lowest storey (./storey: the lowest layer and the layers that stand beside it),
 * as `counted` has it, and only where that is more than 0. The answer has no
 * prototype, so an id such as "constructor" finds nothing that was not laid, and it cannot be written in place.
 */
function counting(layers: Layered['layers'], laid: unknown): StageGaps {
  if (!isPlainRecord(laid)) return NO_GAPS
  const kept = counts.get(laid)
  if (kept?.layers === layers) return kept.gaps
  let found: Record<ID, number> | null = null
  for (let at = storeyRuns(layers)[0]?.length ?? 0; at < layers.length; at++) {
    const id = layers[at].id
    const gap = counted(Object.getOwnPropertyDescriptor(laid, id)?.value)
    if (gap > 0) (found ??= Object.create(null) as Record<ID, number>)[id] = gap
  }
  const gaps = found ? Object.freeze(found) : NO_GAPS
  if (Object.isFrozen(laid) && Object.isFrozen(layers)) counts.set(laid, { layers, gaps })
  return gaps
}

/**
 * The room that counts under each layer of a stack, by the layer's id; a layer with none has no entry. Whatever
 * stands under the key, every entry is a number over 0 and up to `GAP_MAX`, and no layer of the lowest storey
 * has one.
 */
export function stageGapsOf(stack: Layered): StageGaps {
  return counting(stack.layers, (stack as { [STAGE_GAPS]?: unknown })[STAGE_GAPS])
}

/** The copy without the room last made of a document that cannot be written in place. */
const drawn = new WeakMap<object, object>()

/**
 * The document without the room under its layers: the drawing as it is. The very object where it carries none;
 * else a copy that shares every other property, frozen where the document was, and for such a document the same
 * copy each time.
 */
export function asDrawn<D extends object>(doc: D): D {
  if (!Object.hasOwn(doc, STAGE_GAPS)) return doc
  const kept = drawn.get(doc)
  if (kept) return kept as D
  const { [STAGE_GAPS]: _gaps, ...rest } = doc as D & { [STAGE_GAPS]?: unknown }
  if (!Object.isFrozen(doc)) return rest as D
  drawn.set(doc, Object.freeze(rest))
  return rest as D
}

/**
 * The document with this room under its layers in place of what it carried, laid by the reckoning it is read
 * by. Where nothing counts the answer carries no key. Frozen where the document was.
 */
export function withStageGaps<D extends Layered>(doc: D, gaps: StageGaps): D {
  const bare = asDrawn(doc)
  const laid = counting(doc.layers, gaps)
  if (laid === NO_GAPS) return bare
  const out = { ...bare, [STAGE_GAPS]: laid }
  return Object.isFrozen(doc) ? Object.freeze(out) : out
}

/**
 * Whether two documents differ by the room under their layers alone: they hold the same own keys and under each
 * the very same value. It looks no deeper: equal content in other objects is not the same drawing.
 */
export function sameDrawing(a: ArchDocument, b: ArchDocument): boolean {
  if (a === b) return true
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  const [one, other] = [a, b] as unknown as Record<string, unknown>[]
  return keys.every((key) => Object.hasOwn(other, key) && Object.is(one[key], other[key]))
}

/** Whether a value is a list or a plain object: what a document is made of beside numbers, words, yes and no. */
function isListOrRecord(value: unknown): value is Record<string, unknown> {
  return Array.isArray(value) || isPlainRecord(value)
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!isListOrRecord(a) || !isListOrRecord(b) || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  const others = Object.keys(b)
  return keys.length === others.length && keys.every((key, at) => key === others[at] && sameValue(a[key], b[key]))
}

/**
 * Whether two documents say the same in every value, as a file would hold them: numbers, words, lists in their
 * order and plain objects key by key, in the order of their keys. A key that one holds and the other does not
 * is a difference, also where it holds no value. A part that is the very same object in both is not read: a
 * document is never changed in place, so the question costs what was touched and not the size of the drawing.
 * The room under the layers is not asked: its key is a Symbol.
 */
export function sameInEveryValue(a: ArchDocument, b: ArchDocument): boolean {
  return sameValue(a, b)
}
