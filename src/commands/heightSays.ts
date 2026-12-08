import { nodeStandingTopY } from '../model/geometry'
import { layerElevation, layerIndex } from '../model/layers'
import type { ArchDocument, Layer, NodeItem } from '../model/types'
import { formatUnits, heightText, liftText } from '../scene/handles/readoutText'
import { named } from './layerSend'
import { shortcutLabel } from './registry'

/**
 * Every sentence the app says about a shape's height, each written once: the plates of the handle and of the
 * lift arrow on the stage (scene/handles), the two commands "Make taller" and "Make shorter" (defs/arrange.ts)
 * and the Design tab's field read them here. And the one fact behind one of them: which layer a tall shape
 * stands through.
 */

/**
 * The class of the Design tab's row "Height" (ui/inspector/ShapeSections.tsx), by which a double click on the
 * handle finds it (scene/overlay/showProperties.ts `showPropertiesRow`).
 */
export const HEIGHT_ROW = 'insp-height-row'

/** Why the two commands are greyed with only text selected; the field and the lift arrow say it of a text too. */
export const TEXT_HAS_NO_HEIGHT = 'Text lies flat: it has no height to change'

/**
 * Why the two commands are greyed while something of the selection may be changed: that is text, which lies
 * flat, and none of the selected shapes that have a height (`tall`, one at the least) may be. Said of those
 * shapes, so that a person reads what would help. It names no key, where the sentence for a selection that may
 * not be changed at all does (defs/style.ts): beside a text that is not locked the key of "Lock" locks the text
 * first.
 */
export function heightKeptSays(tall: readonly Pick<NodeItem, 'locked'>[]): string {
  const one = tall.length === 1
  if (tall.every((node) => node.locked)) {
    return one ? 'The shape that has a height is locked. Unlock it first' : 'The shapes that have a height are locked. Unlock them first'
  }
  return one ? 'The shape that has a height is on a hidden or locked layer' : 'The shapes that have a height are locked, or on a hidden or locked layer'
}

/** What the list of commands adds to the two commands: where the height is changed by hand. */
export const HANDLE_HINT = 'Or drag the up-and-down handle beside it, in 3D'

/**
 * Where a change of height is not seen, so that the two commands say what they did: the flat view, and the 3D
 * view from above. A height runs along the line of sight in both, and no handle for it stands on the stage.
 */
export type HeightUnseen = 'flat' | 'above'

/** What is added there to what a key or a row did: where the change does show. */
const SHOWS: Record<HeightUnseen, string> = {
  flat: 'It shows in the 3D view.',
  above: 'It shows when the view is turned.',
}

/**
 * The layer a shape stands through: the nearest shown layer above its own whose sheet the shape's top passes.
 * None where the layers lie in one plane (Spread 0): nothing stands through anything there.
 */
export function layerReached(doc: ArchDocument, node: NodeItem): Layer | null {
  if (doc.settings.layerSpacing <= 0) return null
  const top = nodeStandingTopY(doc, node)
  const own = layerIndex(doc, node.layerId)
  return doc.layers.find((layer, index) => index > own && layer.visible && top > layerElevation(doc, layer.id)) ?? null
}

export function standsThrough(layer: Pick<Layer, 'name'>): string {
  return `It stands through ${named(layer)}.`
}

/** How a height is changed from where the handle stands: by a drag, or by the two commands' keys. */
function dragOrPress(): string {
  const taller = shortcutLabel('arrange.taller')
  const shorter = shortcutLabel('arrange.shorter')
  return taller && shorter ? `Drag it, or press ${taller} and ${shorter}.` : 'Drag it.'
}

/**
 * The handle's plate under a resting pointer: the height, then the layer it stands through, else how to change
 * it; and last what a double click on the handle does.
 */
export function heightUnderPointer(height: number, through: Pick<Layer, 'name'> | null): string {
  return `${heightText(height)}. ${through ? standsThrough(through) : dragOrPress()} Double-click to type it.`
}

/** Several shapes under one handle: by how much each has changed since the press, and how many they are. */
export interface ChangedTogether {
  by: number
  shapes: number
}

/**
 * The handle's plate while it is dragged: the height of the shape it stands at, by how much several shapes have
 * changed together, and the layer that shape stands through by now.
 */
export function heightWhileDragged(height: number, through: Pick<Layer, 'name'> | null, together: ChangedTogether | null): string {
  const change = together && together.by !== 0 ? ` · ${together.by > 0 ? '+' : '−'}${formatUnits(Math.abs(together.by))} for ${together.shapes} shapes` : ''
  return through ? `${heightText(height)}${change}. ${standsThrough(through)}` : `${heightText(height)}${change}`
}

/**
 * The lift arrow's plate under a resting pointer. The arrow that points up is the natural guess for "taller",
 * and it lifts: so it says where the height is changed, or that the shape has none.
 */
export function liftUnderPointer(lift: number, hasHeight: boolean): string {
  return `${liftText(lift)}. ${hasHeight ? 'To make it taller, drag the handle on the right.' : `${TEXT_HAS_NO_HEIGHT}.`}`
}

/**
 * What a key or a row did to the heights of the shapes it changed, for a view in which nothing of it is seen:
 * the new height of one shape, or how many became taller or shorter, with the amount where it is one amount (a
 * shape at its least or its greatest changes by less). Null where no height changed.
 */
export function heightChangeSays(before: readonly number[], after: readonly number[], unseen: HeightUnseen): string | null {
  const changed = after.map((to, i) => ({ to, by: Math.round((to - before[i]) * 10) / 10 })).filter((change) => change.by !== 0)
  if (changed.length === 0) return null
  if (changed.length === 1) return `${heightText(changed[0].to)}. ${SHOWS[unseen]}`
  const [{ by }] = changed
  const amount = changed.every((change) => change.by === by) ? `${formatUnits(Math.abs(by))} ` : ''
  return `${changed.length} shapes are ${amount}${by > 0 ? 'taller' : 'shorter'}. ${SHOWS[unseen]}`
}

/** True for a message `heightChangeSays` wrote: the next one takes its place, so they never pile up. */
export function saysAHeightChange(message: string): boolean {
  return Object.values(SHOWS).some((where) => message.endsWith(where))
}
