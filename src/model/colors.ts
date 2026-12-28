import { backgroundOf } from './backgroundOf'
import { KINDS, nodeLabelPlacement } from './defaults'
import type { ArchDocument, AutoColor, Color, EdgeItem, NodeItem, ShapeKind } from './types'

export interface RGB {
  r: number
  g: number
  b: number
}

/** Parses `#rgb` / `#rrggbb` (alpha, if present, is ignored). Falls back to mid grey on garbage. */
export function parseHex(hex: string): RGB {
  let h = hex.trim().replace(/^#/, '')
  if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('')
  const n = Number.parseInt(h.slice(0, 6), 16)
  if (h.length < 6 || Number.isNaN(n)) return { r: 128, g: 128, b: 128 }
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

export function toHex({ r, g, b }: RGB): Color {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}

/** True for strings that look like `#rgb` or `#rrggbb`. */
export function isHexColor(value: unknown): value is Color {
  return typeof value === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim())
}

/** WCAG relative luminance, 0 (black) .. 1 (white). */
export function luminance(hex: string): number {
  const { r, g, b } = parseHex(hex)
  const lin = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** WCAG contrast ratio of two colours, from 1 (the same lightness) to 21 (black on white). */
export function contrast(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (lighter + 0.05) / (darker + 0.05)
}

export function isDark(hex: string): boolean {
  return luminance(hex) < 0.36
}

/** Mixes `a` toward `b` by `t` (0..1). */
export function mix(a: string, b: string, t: number): Color {
  const A = parseHex(a)
  const B = parseHex(b)
  return toHex({ r: A.r + (B.r - A.r) * t, g: A.g + (B.g - A.g) * t, b: A.b + (B.b - A.b) * t })
}

export const INK_DARK: Color = '#16181d'
export const INK_LIGHT: Color = '#f5f7fb'

/** Readable ink (near-black or near-white) for content drawn directly on `background`. */
export function inkFor(background: string): Color {
  return isDark(background) ? INK_LIGHT : INK_DARK
}

/** The quieter automatic ink of what is drawn directly on `background`: the outline of a zone. */
export function quietInkFor(background: string): Color {
  return mix(inkFor(background), background, 0.35)
}

/** Colour for selection outlines and handles drawn in the scene: amber on dark backgrounds, drafting blue on light ones. */
export function selectionColor(background: string): Color {
  return isDark(background) ? '#ffb627' : '#1f55e0'
}

/** Colour for hover outlines in the scene (a quieter relative of the selection colour). */
export function hoverColor(background: string): Color {
  return isDark(background) ? '#ffd98a' : '#6f93ee'
}

/**
 * True for kinds whose label is drawn on the layer sheet rather than on a filled top face.
 * By kind only: for a particular shape use `labelOnBackground(node)`, which knows that artwork may carry its
 * name on its face.
 */
export function labelSitsOnBackground(kind: ShapeKind): boolean {
  return kind === 'text' || KINDS[kind].labelPlacement !== 'face'
}

/** True when this shape's label is drawn on the layer sheet (a caption, a text shape) rather than on its own filled face. */
export function labelOnBackground(node: Pick<NodeItem, 'kind' | 'art' | 'artSvg'>): boolean {
  return node.kind === 'text' || nodeLabelPlacement(node) !== 'face'
}

/** Concrete label colour for a node: ink for whatever the label is drawn on. */
export function resolveTextColor(node: NodeItem, background: string): Color {
  if (node.style.textColor !== 'auto') return node.style.textColor
  return labelOnBackground(node) ? inkFor(background) : inkFor(node.style.fill)
}

/** Concrete outline colour for a node. */
export function resolveStroke(node: NodeItem, background: string): Color {
  if (node.style.stroke !== 'auto') return node.style.stroke
  if (node.kind === 'zone' || node.kind === 'text') return quietInkFor(background)
  const fill = node.style.fill
  // Darken light fills, lighten very dark fills, so the outline always reads.
  return luminance(fill) < 0.08 ? mix(fill, '#ffffff', 0.38) : mix(fill, '#000000', 0.42)
}

/** Concrete line colour for an edge. */
export function resolveEdgeColor(edge: EdgeItem, background: string): Color {
  return edge.style.color === 'auto' ? inkFor(background) : edge.style.color
}

/** The word of `textPlate` by which a connector says that no plate is drawn under its text. */
export const NO_TEXT_PLATE = 'none' satisfies EdgeItem['style']['textPlate']

/** What a style of an earlier form says of the plate: there the word stood where the colour of the plate stands. */
export function earlierTextPlate(textBackground: unknown): typeof NO_TEXT_PLATE | undefined {
  return textBackground === NO_TEXT_PLATE ? NO_TEXT_PLATE : undefined
}

/** The colours of the text of a connector and of the plate under that text. */
export interface EdgeTextColors {
  text: Color
  plate: Color
  /** The connector says the colour of the plate itself: the plate does not follow the ground. */
  ownPlate: boolean
  /** The connector says that no plate is drawn under its text. Absent on every other connector. */
  noPlate?: true
}

/**
 * The colour of the text of a connector and of the plate under it, on a ground. The text is in its own colour
 * where the connector says one; else, on a plate of its own colour, in the ink that reads on that plate; else in
 * the colour of the line. The plate is in its own colour, else in the colour of the ground. The text of a
 * see-through connector is mixed toward the ground, as its line is (scene/edges/look.ts); its plate never is.
 * A connector that says that no plate is drawn answers as one that says nothing for the plate, and says so: the
 * colour of the plate that it may say beside the word is kept and not drawn.
 */
export function edgeTextColors(edge: EdgeItem, background: string): EdgeTextColors {
  const { textColor, textBackground, textPlate } = edge.style
  const noPlate = textPlate === NO_TEXT_PLATE
  const ownPlate = textBackground !== undefined && !noPlate
  const said = textColor ?? (ownPlate ? inkFor(textBackground) : resolveEdgeColor(edge, background))
  const opacity = Math.max(0, Math.min(1, edge.style.opacity))
  const text = opacity >= 1 ? said : mix(background, said, opacity)
  return { text, plate: ownPlate ? textBackground : background, ownPlate, ...(noPlate && { noPlate }) }
}

export function resolveAuto(color: AutoColor, fallback: Color): Color {
  return color === 'auto' ? fallback : color
}

/** Colour of packets travelling along an edge. */
export function resolvePacketColor(edge: EdgeItem, doc: ArchDocument): Color {
  const c = edge.flow?.color
  if (c && c !== 'auto') return c
  return resolveEdgeColor(edge, backgroundOf(doc))
}
