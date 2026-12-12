/**
 * Telling an SVG picture from everything else that is pasted or picked. An SVG becomes an artwork shape, a shape
 * made of that picture (ARCHITECTURE.md section 4.13; `addArtworkFromFile` in src/art/importSvg.ts makes it);
 * other pictures become image shapes and other text becomes a text shape.
 */

/** What the file picker for artwork offers: SVG pictures, by extension and by type. */
export const SVG_FILES = '.svg,image/svg+xml'

/** SVG source longer than this is not looked at (the importer itself stops well below it). */
const MAX_SVG_TEXT = 8_000_000

/** What may come before the <svg> element of a file: a byte-order mark, an XML declaration, comments, a doctype. */
const SVG_START = /^\uFEFF?\s*(?:<\?xml[^>]*\?>\s*|<!--(?:(?!-->)[\s\S])*-->\s*|<!DOCTYPE[^>]*>\s*)*<svg[\s>]/i
const SVG_END = /<\/svg\s*>\s*$/i

/**
 * True when text is the source of an SVG picture and nothing else: it runs from the opening <svg> to the
 * closing one. A paragraph that merely mentions <svg> is text.
 */
export function isSvgText(text: string): boolean {
  return text.length <= MAX_SVG_TEXT && SVG_START.test(text) && SVG_END.test(text)
}

/** True when a file is an SVG picture, by its type or (some systems give files no type) by its name. */
export function isSvgFile(file: Blob): boolean {
  if (file.type) return file.type === 'image/svg+xml'
  return typeof File !== 'undefined' && file instanceof File && /\.svg$/i.test(file.name)
}

/** SVG source as the file it would be on disk. */
export function svgFileFromText(text: string): Blob {
  return new Blob([text], { type: 'image/svg+xml' })
}
