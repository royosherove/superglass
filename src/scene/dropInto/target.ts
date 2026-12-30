import { footprintBounds } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import type { MoveIntoPlan } from '../../model/moveInto'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { apartOnStage } from '../../store/apartOnStage'
import { getDoc } from '../../store/docStore'
import { isLayerInert, isShapeAtHand } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { mayMoveInto } from '../../ui/moveInto/may'
import { pickNode } from '../interaction/pick'
import type { Ray3 } from '../interaction/pick'
import { rayAt, screenHull } from '../interaction/pointer'
import type { Point } from './hold'

/**
 * Which shape a dragged shape that rests is held over, and what that shape answers. THE POINTER names it (it is
 * what a person aims with, and it holds for several shapes in hand); the shape in hand must also LIE ON it in
 * plan, so that a ray that passes through a neighbour standing behind the shape in hand names nothing.
 */

/** A shape under this many px on its shorter side on the screen is too small to aim at: it says so and offers nothing. */
export const TARGET_MIN_PX = 12

/** How the stage is seen at the pointer. */
export interface Sight {
  ray: Ray3
  /** The flat view: the ray is upright, so a shape of any layer may lie under the shape in hand. */
  flat: boolean
  /** Whether "show only" has left this shape on the stage. */
  shown(nodeId: ID): boolean
  /** Whether this layer is out of focus or a ghost. */
  inert(layerId: ID): boolean
}

/**
 * Whether one footprint lies on the other. Not the model's `rectsIntersect`, which also answers yes for two that
 * only touch: a shape laid edge to edge with its neighbour does not lie on it.
 */
function liesOn(a: Rect2, b: Rect2): boolean {
  return a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ
}

/**
 * The shape the shape in hand is held over, or null. In 3D the ray goes through the shape in hand and through
 * every sheet that is not solid to whatever stands behind, and a shape of another layer is above or under the
 * sheet the shape in hand lies on, never under the shape itself: there only its own layer's shapes are asked.
 * The pick does not ask whether a shape reacts: it must stop at a shape of a locked layer, never offer the one
 * behind it.
 */
export function candidateFor(doc: ArchDocument, sight: Sight, moving: readonly ID[], inHandId: ID): NodeItem | null {
  const inHand = doc.nodes[inHandId]
  if (!inHand) return null
  const under = pickNode(doc, sight.ray, (node) => !moving.includes(node.id) && sight.shown(node.id) && (sight.flat || node.layerId === inHand.layerId))
  if (!under || under.kind === 'zone' || sight.inert(under.layerId)) return null
  return liesOn(footprintBounds(inHand), footprintBounds(under)) ? under : null
}

/** What a shape that is held over answers: an offer's plan, the sentence that refuses, or that it is too small to aim at. */
export type Answer = { targetId: ID } & ({ plan: MoveIntoPlan } | { refusal: string } | { tooSmall: true })

/** The shorter side, in px, of the upright box round a shape as it is drawn; null where it cannot be outlined. */
function shorterSide(doc: ArchDocument, node: NodeItem): number | null {
  const hull = screenHull(doc, node)
  if (!hull || hull.length === 0) return null
  const xs = hull.map((p) => p.x)
  const ys = hull.map((p) => p.y)
  return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
}

/**
 * What the shape held over answers to the shapes in hand; null where nothing is to be said. `px`: its shorter
 * side on the screen; `may`: the rule's one answer.
 */
export function answerOf(target: NodeItem, moving: readonly ID[], px: number | null, may: typeof mayMoveInto): Answer | null {
  if (px === null) return null
  if (px < TARGET_MIN_PX) return { targetId: target.id, tooSmall: true }
  const answer = may(moving, target.id)
  return answer && { targetId: target.id, ...answer }
}

/** The shape under the pointer that the shape in hand is held over on the stage as it stands, or null. */
export function candidateAt(at: Point, moving: readonly ID[], inHandId: ID): NodeItem | null {
  const ray = rayAt(at.x, at.y)
  if (!ray) return null
  return candidateFor(apartOnStage(getDoc()), { ray, flat: useUI.getState().viewMode === '2d', shown: isShapeAtHand, inert: isLayerInert }, moving, inHandId)
}

/** What the shape under the pointer answers to the shapes in hand, on the stage as it stands; null where nothing is to be said. */
export function answerAt(at: Point, moving: readonly ID[], inHandId: ID): Answer | null {
  const target = candidateAt(at, moving, inHandId)
  return target && answerOf(target, moving, shorterSide(getDoc(), target), mayMoveInto)
}
