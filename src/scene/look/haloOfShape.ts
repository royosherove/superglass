import { glowOf } from '../../look/glow'
import { tileInk } from '../../look/iconMode'
import { resolveStroke } from '../../model/colors'
import type { Color, NodeItem } from '../../model/types'

/** True for a shape that wears a band: one whose style says glow, of any kind but text, which has no body to go round. */
export function wearsHalo(node: Pick<NodeItem, 'kind' | 'style'>): boolean {
  return node.kind !== 'text' && glowOf(node.style) > 0
}

/** The colour a shape glows in: its line as drawn, or the colour of its mark where it is drawn in one. */
export function shapeHaloInk(node: NodeItem, background: Color): Color {
  const { markColor, iconMode } = node.style
  const marked = markColor !== undefined && markColor !== 'auto'
  return marked || iconMode !== undefined ? tileInk(node) : resolveStroke(node, background)
}
