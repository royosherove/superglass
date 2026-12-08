import { CUSTOM_GLYPHS } from './custom'
import { GLYPH_DATA } from './data'
import type { GlyphNode } from './data'

/**
 * Glyphs: small line icons that can be printed on a shape's top face and drawn by every exporter.
 *
 * Pure data and strings (no DOM, no three.js), so it runs in the browser, in tests and on the Node-side server.
 * `data.ts` is generated from the lucide icon set by scripts/gen-glyphs.mjs; `custom.ts` holds our own.
 * A glyph id is a lucide name ("bot", "git-pull-request") or "custom:<name>".
 */

export type { GlyphNode } from './data'

/** Glyphs are drawn on a square grid of this size. */
export const GLYPH_GRID = 24

/**
 * The elements of a glyph, or null when the id is unknown. Only a glyph's own name answers: "constructor" and
 * the like are names of every plain object and no glyph.
 */
export function glyphNodes(id: string): readonly GlyphNode[] | null {
  if (Object.hasOwn(CUSTOM_GLYPHS, id)) return CUSTOM_GLYPHS[id]
  if (Object.hasOwn(GLYPH_DATA, id)) return GLYPH_DATA[id]
  return null
}

export function hasGlyph(id: string | undefined | null): boolean {
  return !!id && glyphNodes(id) !== null
}

/** Every glyph id, lucide names first (alphabetical), then the custom ones. */
export function glyphIds(): string[] {
  return [...Object.keys(GLYPH_DATA), ...Object.keys(CUSTOM_GLYPHS)]
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * The glyph's elements as SVG markup, without an <svg> wrapper and without stroke attributes:
 * put it inside a <g> that sets stroke, stroke-width, fill="none" and a transform from the 24 × 24 grid.
 * Empty string for an unknown id.
 */
export function glyphMarkup(id: string): string {
  const nodes = glyphNodes(id)
  if (!nodes) return ''
  return nodes
    .map(([tag, attrs]) => {
      const text = Object.entries(attrs)
        .map(([k, v]) => `${k}="${escapeAttr(v)}"`)
        .join(' ')
      return `<${tag} ${text}/>`
    })
    .join('')
}

export interface GlyphSvgOptions {
  /** Stroke colour (default black). */
  color?: string
  /** Stroke width on the 24-unit grid (default 2). */
  strokeWidth?: number
  /** Pixel size of the square image (default 24). */
  size?: number
}

/** A complete, standalone SVG document for a glyph, or null when the id is unknown. */
export function glyphSvg(id: string, opts: GlyphSvgOptions = {}): string | null {
  const inner = glyphMarkup(id)
  if (!inner) return null
  const { color = '#000000', strokeWidth = 2, size = GLYPH_GRID } = opts
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${GLYPH_GRID} ${GLYPH_GRID}" ` +
    `fill="none" stroke="${escapeAttr(color)}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">` +
    `${inner}</svg>`
  )
}

/**
 * An SVG <g> that draws the glyph centred on (cx, cy) at the given size, for embedding in a larger SVG
 * (the 2D exporters). Empty string for an unknown id.
 */
export function glyphGroup(id: string, cx: number, cy: number, size: number, color: string, strokeWidth = 2): string {
  const inner = glyphMarkup(id)
  if (!inner) return ''
  const scale = size / GLYPH_GRID
  const f = (n: number) => Number(n.toFixed(3)).toString()
  return (
    `<g transform="translate(${f(cx - size / 2)} ${f(cy - size / 2)}) scale(${f(scale)})" fill="none" ` +
    `stroke="${escapeAttr(color)}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`
  )
}

/** A data: URL of the glyph as an SVG image (for <img>, textures and PowerPoint pictures), or null. */
export function glyphDataUrl(id: string, opts: GlyphSvgOptions = {}): string | null {
  const svg = glyphSvg(id, opts)
  return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null
}
