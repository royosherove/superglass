import { CLASSIC_THEME, isFormerFill, isOfficialArt, isOutsideSet, isShapeTheme, isUnknownSet } from '../art/registry'
import { labelOnBackground } from './colors'
import { conceptById, conceptLook } from './defaults'
import type { ArchDocument, ID, NodeItem, NodeStyle } from './types'

/**
 * Shape themes: the same diagram drawn with a different set of pictures.
 *
 * A diagram has one shape theme (`doc.settings.shapeTheme`). Shapes made from concepts are drawn the way that
 * theme draws the concept (see `conceptLook` in defaults.ts). Switching theme rewrites those shapes' look and
 * nothing else: positions, labels, connectors, layers and inner diagrams stay exactly as they are.
 */

/** The diagram's shape theme (documents that do not say are drawn with the classic basic shapes). */
export function shapeThemeOf(doc: ArchDocument): string {
  const theme = doc.settings.shapeTheme
  return isShapeTheme(theme) || isOutsideSet(theme) ? theme : CLASSIC_THEME
}

const STYLE_KEYS: Array<keyof NodeStyle> = ['fill', 'stroke', 'strokeWidth', 'textColor', 'bold', 'italic', 'opacity']

/**
 * The size of a name carries over in proportion, like the size of the shape: a look whose names are set
 * larger (captions under pictures) enlarges a name the user made bigger by the same factor, and the way back
 * gives the old size again. Values land on halves when they are that close, so a round trip is exact.
 */
function scaledFontSize(current: number, was: number, becomes: number): number {
  if (!(was > 0) || was === becomes) return current
  const scaled = (current * becomes) / was
  const half = Math.round(scaled * 2) / 2
  return Math.abs(scaled - half) < 0.02 ? half : Math.round(scaled * 100) / 100
}

function sameValue(a: unknown, b: unknown): boolean {
  return typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b
}

/**
 * One shape as it should look after a switch from one theme to another.
 * Only shapes made from a concept change, and only what the user has not made their own: a style value or a
 * proportion that still equals the old theme's default becomes the new theme's default, anything else is kept
 * (sizes keep the factor by which the user scaled them). Returns the same object when nothing changes.
 */
export function restyleNode(node: NodeItem, from: string, to: string): NodeItem {
  const concept = conceptById(node.concept)
  // Shapes with artwork of their own, and shapes the user turned into a different basic shape, are theirs.
  if (!concept || node.artSvg || from === to) return node
  const before = conceptLook(concept, from)
  const after = conceptLook(concept, to)
  if (node.kind !== before.kind || (node.art ?? null) !== (before.art ?? null)) return node
  if (before.kind === after.kind && (before.art ?? null) === (after.art ?? null)) return node

  // Of a set this app does not have nothing is known: nothing is scaled by what stands in for it, and no
  // colour of such a set is taken for the person's own (the shape takes the new theme's).
  const strange = isUnknownSet(from)
  const keepsSize = strange || isUnknownSet(to)
  const scale = (current: number, was: number, becomes: number) => (keepsSize ? current : was > 0 ? Math.round(becomes * (current / was) * 100) / 100 : becomes)
  const style = { ...node.style }
  for (const key of STYLE_KEYS) {
    // A paper the set had before is the set's colour still, not one a person chose.
    const setsOwn = key === 'fill' && (strange || isFormerFill(from, style.fill))
    if (setsOwn || sameValue(style[key], before.style[key])) (style as Record<string, unknown>)[key] = after.style[key]
  }
  style.fontSize = scaledFontSize(node.style.fontSize, before.style.fontSize, after.style.fontSize)
  const next: NodeItem = {
    ...node,
    kind: after.kind,
    size: {
      width: scale(node.size.width, before.size.width, after.size.width),
      depth: scale(node.size.depth, before.size.depth, after.size.depth),
      height: scale(node.size.height, before.size.height, after.size.height),
    },
    style,
  }
  if (after.art) next.art = after.art
  else delete next.art
  // What is written or drawn ON a shape is the text of a person's pair (./shapeColours.ts). Where the name moves
  // between under the shape and on it, the mark's colour and the name's change places: a white star becomes a
  // white name, and the way back gives the tile it was.
  if (style.markColor !== undefined && labelOnBackground(node) !== labelOnBackground(next)) [style.textColor, style.markColor] = [style.markColor, style.textColor]
  // An official picture is not turned (AWS, of its icons: "DON'T: Flip or rotate icons."): a shape that BECOMES
  // one here arrives upright. One that was one already keeps its turn until a person straightens it.
  if (isOfficialArt(after.art) && !isOfficialArt(before.art)) next.rotation = 0
  return next
}

function restyleAll(nodes: Record<ID, NodeItem>, from: string, to: string): Record<ID, NodeItem> {
  let changed = false
  const out: Record<ID, NodeItem> = {}
  for (const [id, node] of Object.entries(nodes)) {
    const next = restyleNode(node, from, to)
    if (next !== node) changed = true
    out[id] = next
  }
  return changed ? out : nodes
}

/**
 * The document drawn in another shape theme: every diagram in it (the open one, the ones underneath it, and all
 * inner diagrams) has its concept shapes restyled, and the setting is updated. Pure: returns a new document, or
 * the same one when it is already in that theme.
 */
export function applyShapeTheme(doc: ArchDocument, themeId: string): ArchDocument {
  const to = isShapeTheme(themeId) || isOutsideSet(themeId) ? themeId : CLASSIC_THEME
  const from = shapeThemeOf(doc)
  if (from === to && doc.settings.shapeTheme === to) return doc
  const next: ArchDocument = { ...doc, settings: { ...doc.settings, shapeTheme: to }, nodes: restyleAll(doc.nodes, from, to) }
  if (doc.diagrams) {
    next.diagrams = Object.fromEntries(
      Object.entries(doc.diagrams).map(([id, sub]) => [id, { ...sub, nodes: restyleAll(sub.nodes, from, to) }]),
    )
  }
  if (doc.trail) next.trail = doc.trail.map((frame) => ({ ...frame, nodes: restyleAll(frame.nodes, from, to) }))
  return next
}
