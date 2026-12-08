import type { ArchDocument } from '../../model/types'

/**
 * Thumbnails for the examples browser: the flat SVG export of a diagram, made safe to put inline in the page.
 */

/** The part of `renderSvg` (src/export/svg.ts) the thumbnails rely on. */
export type SvgRenderer = (doc: ArchDocument, opts?: { padding?: number }) => { svg: string }

/** Space around the drawing, in diagram units: enough that shapes do not touch the edge of the card. */
const PADDING = 40

/**
 * Gets an exported SVG ready to sit inline next to others:
 * - every id gets `scope` as a prefix (and references to it are rewritten), so two thumbnails with a layer of the
 *   same name do not put duplicate ids in the page;
 * - the `<title>` goes, because inline it would pop up as a tooltip repeating the card's name;
 * - it is hidden from assistive technology: the card's text already says what it is.
 * Returns null for anything that is not an SVG document.
 */
export function prepareInlineSvg(svg: string, scope: string): string | null {
  const start = svg.indexOf('<svg')
  const end = svg.lastIndexOf('</svg>')
  if (start < 0 || end < start) return null
  let out = svg.slice(start, end + '</svg>'.length)

  out = out.replace(/<title>[\s\S]*?<\/title>\s*/, '')

  const ids = new Set<string>()
  for (const match of out.matchAll(/\sid="([^"]+)"/g)) ids.add(match[1])
  if (ids.size > 0) {
    const scoped = (id: string) => `${scope}-${id}`
    out = out
      .replace(/\sid="([^"]+)"/g, (_, id: string) => ` id="${scoped(id)}"`)
      .replace(/url\(#([^)"]+)\)/g, (whole, id: string) => (ids.has(id) ? `url(#${scoped(id)})` : whole))
      .replace(/\s((?:xlink:)?href)="#([^"]+)"/g, (whole, attr: string, id: string) =>
        ids.has(id) ? ` ${attr}="#${scoped(id)}"` : whole,
      )
  }

  return out.replace('<svg', '<svg aria-hidden="true" focusable="false"')
}

/**
 * Inline SVG markup picturing a diagram, or null when it cannot be drawn. A diagram that fails to render must
 * not take the browser down with it: the card then shows a neutral placeholder instead.
 */
export function thumbnailMarkup(doc: ArchDocument, render: SvgRenderer, scope: string): string | null {
  try {
    return prepareInlineSvg(render(doc, { padding: PADDING }).svg, scope)
  } catch (error) {
    console.error(`Could not draw a thumbnail for "${doc.name}"`, error)
    return null
  }
}
