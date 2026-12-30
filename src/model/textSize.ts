import type { ArchDocument, DocSettings, EdgeStyle, ID, NodeItem } from './types'

/** The least and the most that a file and an operation may say as the size of a text: of the name of a shape, of the text on a connector, of the text on the connectors of a drawing, and of the names of its layers. */
export const TEXT_SIZE_BOUNDS = { least: 1, most: 1000 } as const

/**
 * What the field of a text's size takes, wherever it stands: the least, the most, and the decimals that it keeps
 * and shows. The number that a file says for the text on the shapes of its drawing is kept by these.
 */
export const TEXT_SIZE_FIELD = { least: 6, most: 200, decimals: 1 } as const

/** A size as the field of a text's size writes it: at the decimals it shows, or undefined where the field does not take that number. */
export function asTextSizeField(size: number): number | undefined {
  const tenths = 10 ** TEXT_SIZE_FIELD.decimals
  const shown = Math.round(size * tenths) / tenths
  return shown >= TEXT_SIZE_FIELD.least && shown <= TEXT_SIZE_FIELD.most ? shown : undefined
}

/** The size of the text on a connector where neither the connector nor its drawing says one, in world units. */
export const CONNECTOR_TEXT_SIZE = 13

/** The size of the name of a layer beside its sheet where its drawing says none, in world units. */
export const LAYER_TEXT_SIZE = 14

/** The size of the name on a plain box where its drawing says no size for the text on its shapes, in world units. */
export const SHAPE_TEXT_SIZE = 15

/**
 * A size of a text carried over in proportion: what `current` becomes where the number it was reckoned from
 * changes from `was` to `becomes`. Values land on halves when they are that close, so the way back gives the
 * old size again; the rest keep two decimals.
 */
export function scaledFontSize(current: number, was: number, becomes: number): number {
  if (!(was > 0) || was === becomes) return current
  const scaled = (current * becomes) / was
  const half = Math.round(scaled * 2) / 2
  return Math.abs(scaled - half) < 0.02 ? half : Math.round(scaled * 100) / 100
}

/** The size that a drawing says for the text on its shapes, as the size of the name on a plain box: the usual one where it says none. */
export function shapeTextSize(settings: Pick<DocSettings, 'shapeFontSize'>): number {
  return settings.shapeFontSize ?? SHAPE_TEXT_SIZE
}

/** A size no smaller and no larger than a file may say. */
function withinBounds(size: number): number {
  return Math.min(TEXT_SIZE_BOUNDS.most, Math.max(TEXT_SIZE_BOUNDS.least, size))
}

/**
 * One size where the number of its drawing changes from `was` to `becomes`: its own size in that one share,
 * limited to the bounds. A size that is no finite number stays as it is: none is ever written.
 */
function resized(current: number, was: number, becomes: number): number {
  const next = withinBounds(scaledFontSize(current, was, becomes))
  return Number.isFinite(next) ? next : current
}

/** The shapes of one diagram with the size of each in the share of the two numbers; the same table where no size changes. */
function resizedShapes(nodes: Record<ID, NodeItem>, was: number, becomes: number): Record<ID, NodeItem> {
  let changed = false
  const out: Record<ID, NodeItem> = {}
  for (const [id, node] of Object.entries(nodes)) {
    const fontSize = resized(node.style.fontSize, was, becomes)
    const same = Object.is(fontSize, node.style.fontSize)
    if (!same) changed = true
    out[id] = same ? node : { ...node, style: { ...node.style, fontSize } }
  }
  return changed ? out : nodes
}

/**
 * The whole document with the text on its shapes at another size. `size` is the size of the name on a plain
 * box (limited to the bounds). Every shape of the open diagram, of each diagram inside a shape and of each
 * diagram under the open one says its own size times `size` over the number that the drawing said before: one
 * share for all, so a heading stays larger than a name. The drawing then says `size`, and nothing at the usual
 * one. Nothing else is touched. Pure: the same document where the drawing says that number already, or where
 * `size` is no finite number.
 */
export function withShapeTextSize(doc: ArchDocument, size: number): ArchDocument {
  if (!Number.isFinite(size)) return doc
  const was = shapeTextSize(doc.settings)
  const becomes = withinBounds(size)
  if (becomes === was) return doc
  const settings = { ...doc.settings }
  if (becomes === SHAPE_TEXT_SIZE) delete settings.shapeFontSize
  else settings.shapeFontSize = becomes
  const next: ArchDocument = { ...doc, settings, nodes: resizedShapes(doc.nodes, was, becomes) }
  if (doc.diagrams) next.diagrams = Object.fromEntries(Object.entries(doc.diagrams).map(([id, sub]) => [id, { ...sub, nodes: resizedShapes(sub.nodes, was, becomes) }]))
  if (doc.trail) next.trail = doc.trail.map((frame) => ({ ...frame, nodes: resizedShapes(frame.nodes, was, becomes) }))
  return next
}

/** One of the two bounds of a text size, by its name. */
export type TextSizeBound = keyof typeof TEXT_SIZE_BOUNDS

/**
 * The bound that a text on a shape would come to where the number of its drawing changes to `size`, or null
 * where none would: asked of every text that stands inside the bounds now, in each diagram as it stands (the
 * entry of a diagram that is open is out of date until the diagram is left, and is not asked). At a bound a
 * text is no longer in its share to the others, and no number gives that share back: the store asks here
 * before it writes.
 */
export function boundMetBy(doc: ArchDocument, size: number): TextSizeBound | null {
  if (!Number.isFinite(size)) return null
  const was = shapeTextSize(doc.settings)
  const becomes = withinBounds(size)
  if (becomes === was) return null
  const { least, most } = TEXT_SIZE_BOUNDS
  const trail = doc.trail ?? []
  const open = new Set<ID | null | undefined>([doc.openDiagramId, ...trail.map((frame) => frame.diagramId)])
  const inside = Object.entries(doc.diagrams ?? {}).filter(([id]) => !open.has(id))
  for (const nodes of [doc.nodes, ...trail.map((frame) => frame.nodes), ...inside.map(([, sub]) => sub.nodes)]) {
    for (const node of Object.values(nodes)) {
      const current = node.style.fontSize
      if (!(current > least && current < most)) continue
      const next = resized(current, was, becomes)
      if (next <= least) return 'least'
      if (next >= most) return 'most'
    }
  }
  return null
}

/**
 * The size of the text on a new shape of a drawing: the usual size of its kind in the share of what the drawing
 * says over the usual size of the name on a plain box.
 */
export function newShapeTextSize(usualOfItsKind: number, settings: Pick<DocSettings, 'shapeFontSize'>): number {
  return resized(usualOfItsKind, SHAPE_TEXT_SIZE, shapeTextSize(settings))
}

/** A connector as far as the size of its text goes: one with no style says none. */
export interface SaysTextSize {
  style?: Pick<EdgeStyle, 'fontSize'>
}

/**
 * The size of the text on a connector, in world units: the one the connector says, else the one its drawing says
 * for every connector, else the usual one. Whatever draws, measures, exports or checks that text asks here.
 */
export function connectorTextSize(edge: SaysTextSize | undefined, settings: Pick<DocSettings, 'connectorFontSize'>): number {
  return edge?.style?.fontSize ?? settings.connectorFontSize ?? CONNECTOR_TEXT_SIZE
}

/** The size of the names of the layers of a drawing in the 3D view, in world units: the one it says, else the usual one. */
export function layerTextSize(settings: Pick<DocSettings, 'layerFontSize'>): number {
  return settings.layerFontSize ?? LAYER_TEXT_SIZE
}
