import type { Color } from '../model/types'
import type { ArtElement, Artwork } from './parse'
import { artFit } from './relief'

/** Artwork as SVG markup, for the 2D exporters, thumbnails and the icons in the concept library. */

const GEOMETRY_ORDER = ['d', 'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'points', 'x1', 'y1', 'x2', 'y2']

const f = (n: number) => Number(n.toFixed(3)).toString()

function element(e: ArtElement, bodyFill: Color | undefined): string {
  const parts: string[] = []
  for (const name of GEOMETRY_ORDER) if (e.geometry[name] !== undefined) parts.push(`${name}="${e.geometry[name]}"`)
  const fill = e.fill === null ? 'none' : e.role === 'body' && bodyFill ? bodyFill : e.fill
  parts.push(`fill="${fill}"`)
  if (e.stroke) {
    parts.push(`stroke="${e.stroke}"`, `stroke-width="${f(e.strokeWidth)}"`, `stroke-linecap="${e.lineCap}"`, `stroke-linejoin="${e.lineJoin}"`)
  }
  if (e.fillRule === 'evenodd') parts.push('fill-rule="evenodd"')
  if (e.opacity < 1) parts.push(`opacity="${f(e.opacity)}"`)
  return `<${e.tag} ${parts.join(' ')}/>`
}

/** The artwork's elements as markup (no wrapper), with body elements in `bodyFill` when given. */
export function artElementsMarkup(art: Artwork, bodyFill?: Color): string {
  return art.elements.map((e) => element(e, bodyFill)).join('')
}

/** A standalone SVG document of the artwork, `size` pixels on its longer side (default: its own size). */
export function artSvg(art: Artwork, opts: { fill?: Color; size?: number } = {}): string {
  const scale = opts.size ? opts.size / Math.max(art.width, art.depth) : 1
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(art.width * scale)}" height="${f(art.depth * scale)}" ` +
    `viewBox="0 0 ${f(art.width)} ${f(art.depth)}">${artElementsMarkup(art, opts.fill)}</svg>`
  )
}

export interface ArtPlacement {
  /** Centre of the shape in the target drawing. */
  cx: number
  cy: number
  /** Size of the shape in the target drawing. */
  width: number
  depth: number
  /** Degrees clockwise. */
  rotation?: number
  fill?: Color
  opacity?: number
}

/**
 * An SVG <g> that draws the artwork at a place and size inside a larger drawing. Like the stage, it fits the
 * picture into the shape's size without stretching it (see `artFit`).
 */
export function artGroup(art: Artwork, at: ArtPlacement): string {
  const fit = artFit(art, at.width, at.depth)
  const transform =
    (at.rotation ? `rotate(${f(at.rotation)} ${f(at.cx)} ${f(at.cy)}) ` : '') +
    `translate(${f(at.cx - fit.width / 2)} ${f(at.cy - fit.depth / 2)}) scale(${f(fit.scale)})`
  const opacity = at.opacity !== undefined && at.opacity < 1 ? ` opacity="${f(at.opacity)}"` : ''
  return `<g transform="${transform}"${opacity}>${artElementsMarkup(art, at.fill)}</g>`
}

/** A data: URL of the artwork as an SVG image (for <img>, PowerPoint pictures and textures). */
export function artDataUrl(art: Artwork, opts: { fill?: Color; size?: number } = {}): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(artSvg(art, opts))}`
}
