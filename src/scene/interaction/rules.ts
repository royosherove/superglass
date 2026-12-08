import { layerById } from '../../model/layers'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../../model/types'

/**
 * Which content reacts to the pointer. One place for the layer rules (hidden, locked, inert) so that
 * selecting, hovering, the marquee, connecting and the connection dots all agree.
 */

/**
 * Tells whether a layer is inert: its content is dimmed because other layers are in focus, or is a ghost
 * because the camera has dived through it (ARCHITECTURE.md 4.2). The editor's answer is `isLayerInert` from
 * store/selectors.ts; the rules take it as an argument so that they stay functions of what they are given.
 */
export type InertTest = (layerId: ID) => boolean

/** Content on a layer reacts when the layer is shown, not locked and not inert. */
export function layerResponds(doc: ArchDocument, inert: InertTest, layerId: ID): boolean {
  const layer = layerById(doc, layerId)
  if (!layer || !layer.visible || layer.locked) return false
  return !inert(layerId)
}

export function nodeResponds(doc: ArchDocument, inert: InertTest, node: NodeItem): boolean {
  return layerResponds(doc, inert, node.layerId)
}

/**
 * A connector has no layer of its own: it belongs to the layers of its two ends.
 * - It is drawn whole only when both ends are on shown layers; with exactly one shown it is a half-shown line
 *   (`model/halfShown.ts`), for which this rule answers no.
 * - It is drawn as faint as its fainter end, and what is faint does not react: an end on an inert layer
 *   takes the whole connector out of reach.
 * - Otherwise it reacts when at least one end sits on a layer that is not locked: a riser from the layer you
 *   are working on stays reachable when the other end is locked away.
 */
export function edgeResponds(doc: ArchDocument, inert: InertTest, edge: EdgeItem): boolean {
  const a = doc.nodes[edge.source.nodeId]
  const b = doc.nodes[edge.target.nodeId]
  if (!a || !b) return false
  const layerA = layerById(doc, a.layerId)
  const layerB = layerById(doc, b.layerId)
  if (!layerA?.visible || !layerB?.visible) return false
  if (inert(a.layerId) || inert(b.layerId)) return false
  return !layerA.locked || !layerB.locked
}

/** What puts a refusal right, when known: shortcuts, and what the reveal switch is called. */
export interface BlockedHints {
  /** Shortcut that shows a hidden layer. */
  show?: string
  /** Shortcut that unlocks a layer. */
  unlock?: string
  /** Name of the switch that keeps lower layers out of sight until the camera has zoomed in to them. */
  reveal?: string
}

/**
 * Why a shape cannot be added to a layer right now, as a sentence for the person, or null when it can.
 * Drawing on a hidden or locked layer is the classic "nothing happens" trap, so it is said out loud, in the
 * words the keyboard commands use for the same refusal.
 *
 * `unrevealed` tells whether a layer is waiting to be revealed (ARCHITECTURE.md 4.9): the camera has not zoomed
 * in far enough for it to appear, so it is not drawn at all, and a shape added to it would not be either.
 */
export function layerBlockedReason(
  doc: ArchDocument,
  layerId: ID,
  hints: BlockedHints = {},
  unrevealed: InertTest = () => false,
): string | null {
  const layer = layerById(doc, layerId)
  if (!layer) return 'There is no layer to add the shape to.'
  const name = layer.name.trim() || 'This layer'
  const hint = (shortcut?: string) => (shortcut ? ` (${shortcut})` : '')
  if (!layer.visible) return `${name} is hidden. Show it${hint(hints.show)} to add shapes to it.`
  if (layer.locked) return `${name} is locked. Unlock it${hint(hints.unlock)} to add shapes to it.`
  if (unrevealed(layerId)) {
    const otherwise = hints.reveal ? `, or turn off "${hints.reveal}",` : ''
    return `${name} has not come into view yet. Zoom in until it appears${otherwise} to add shapes to it.`
  }
  return null
}
