import { leftOutSaid } from '../../api/insertDiagram'
import { currentDoc, toast } from '../../commands/context'
import { layDrawing } from '../../commands/layDrawing'
import { shortcutLabel } from '../../commands/registry'
import { flattenToRoot, subDiagramsOf } from '../../model/diagrams'
import { layInsideCopy } from '../../model/insideCopy'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { shapeName } from '../wrap/words'
import { NOT_PUT, noLongerThere, putSaid, SHAPE_IS_GONE, unreadableNow } from './putCopySaid'
import { originalNow, originalsOf } from './workspaceToCopy'
import type { DiagramToCopy } from './workspaceToCopy'

/**
 * Puts a copy of a diagram of the workspace inside a shape, by the operation insertDiagram, as one step of Undo.
 * What it would do is asked first of the function that the operation lays by, on a drawing that is thrown away: it
 * answers what stays behind in numbers, and whether a diagram that the shape has would have to give way.
 */

/** The shape that was in hand when the window opened. */
export interface PutAt {
  drawing: ID
  diagram: ID | null
  shape: ID
}

export const putAt = (doc: ArchDocument, shape: NodeItem): PutAt => ({ drawing: doc.id, diagram: doc.openDiagramId ?? null, shape: shape.id })

/** The shape, where the diagram that it is in is still the one on the stage. */
export const shapeAt = (doc: ArchDocument, at: PutAt): NodeItem | undefined =>
  doc.id === at.drawing && (doc.openDiagramId ?? null) === at.diagram && Object.hasOwn(doc.nodes, at.shape) ? doc.nodes[at.shape] : undefined

export type PutAnswer =
  | { did: 'put' }
  /** The shape has a diagram that holds something, and nobody said yet that it may go. */
  | InsideNow
  | { did: 'nothing'; says: string }

/** What a shape has inside, as the question before it gives way says it. `shapes`: of all that goes, further in too. */
export interface InsideNow {
  did: 'holds'
  diagram: ID
  name: string
  shapes: number
  others: number
  /** All that goes, as text: another hand may put as much in the place of what the person was told of. */
  goes: string
}

const nothing = (says: string): PutAnswer => ({ did: 'nothing', says })

/** How many other shapes of the whole drawing open the diagram that this one opens. */
function othersThatOpen(flat: ArchDocument, inside: ID): number {
  return [flat, ...Object.values(subDiagramsOf(flat))].reduce((sum, { nodes }) => sum + Object.values(nodes).filter(({ explodesTo }) => explodesTo === inside).length, 0) - 1
}

/** What stands inside a shape and has to give way to a copy; undefined where nothing does. */
function insideNow(flat: ArchDocument, at: PutAt, original: ArchDocument): InsideNow | undefined {
  const asks = layInsideCopy(structuredClone(flat), at, original)
  if (asks.ok || asks.why !== 'holds') return undefined
  const { diagram, name, shapes } = asks
  const would = layInsideCopy(structuredClone(flat), at, original, { replace: true })
  const freed = would.ok ? (would.freed ?? []).map((id) => subDiagramsOf(flat)[id]) : []
  const all = freed.reduce((sum, { nodes }) => sum + Object.keys(nodes).length, 0)
  return { did: 'holds', diagram, name, shapes: Math.max(shapes, all), others: othersThatOpen(flat, diagram), goes: JSON.stringify(freed) }
}

const sameInside = (one: InsideNow, other: InsideNow): boolean =>
  one.diagram === other.diagram && one.name === other.name && one.shapes === other.shapes && one.others === other.others && one.goes === other.goes

/**
 * `agreed`: what the person was told is inside, and said may give way; where something else stands there now, the
 * answer asks anew. `wanted`: asked once the original is here; a window that was closed meanwhile puts nothing in.
 */
export async function putCopyHere(at: PutAt, from: Pick<DiagramToCopy, 'id' | 'name'>, agreed: InsideNow | null, wanted: () => boolean = () => true): Promise<PutAnswer> {
  const [{ applyOps }, original] = await Promise.all([import('../../api/ops'), originalNow(from.id)])
  if (!wanted()) return nothing('')
  if (original === 'gone') return nothing(noLongerThere(from.name))
  if (original === null) return nothing(unreadableNow(from.name))
  // From here on nothing is waited for: the drawing that is read is the one that is written.
  const drawing = currentDoc()
  const shape = shapeAt(drawing, at)
  if (!shape) return nothing(SHAPE_IS_GONE)
  const flat = flattenToRoot(drawing)
  const inside = insideNow(flat, at, original)
  if (inside && !(agreed && sameInside(agreed, inside))) return inside
  const replace = inside !== undefined
  const would = layInsideCopy(structuredClone(flat), at, original, { replace })
  if (!would.ok) return nothing(would.why === 'tooMany' ? `Nothing was changed: ${would.say}` : NOT_PUT)
  let answer: ArchDocument
  try {
    answer = applyOps(drawing, [{ op: 'insertDiagram', from: from.id, shape: at.shape, ...(at.diagram !== null && { diagram: at.diagram }), ...(replace && { replace }) }], { originals: originalsOf(from.id, original) }).doc
  } catch {
    return nothing(NOT_PUT)
  }
  // A drawing that takes no change says so itself.
  if (layDrawing(answer)) {
    const { shapes, connectors, inside: further, phase, filesLeft, picturesLeft } = would
    toast(putSaid({ original: original.name, shape: shapeName(shape), shapes, connectors, further: further.length, leftOut: leftOutSaid(would), phase: phase?.name, filesLeft, picturesLeft, undo: shortcutLabel('edit.undo') }), 'success')
  }
  return { did: 'put' }
}
