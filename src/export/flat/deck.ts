import { backgroundOf } from '../../model/backgroundOf'
import { isHexColor, parseHex, toHex } from '../../model/colors'
import { BACKGROUNDS } from '../../model/defaults'
import { openDiagramName } from '../../model/diagrams'
import type { ArchDocument, Color, ID } from '../../model/types'

/** What the paged exports (PowerPoint, PDF) and the SVG share: page colours, fitting, counts and their wording. */

/** A rendered picture of the view on the stage, supplied by the caller: the picture a deck or a PDF opens with. */
export interface HeroImage {
  /** `data:image/png;base64,…` (JPEG works too). */
  dataUrl: string
  /** Pixel size, used for the aspect ratio. */
  width: number
  height: number
  /** Which view the picture shows. Default `'3d'`; a picture of the 2D view is not called "3D view" in the file. */
  view?: '2d' | '3d'
}

/** What the opening picture is called in a file: "3D view" when it is one, else "Picture of the view". */
export function heroName(hero: Pick<HeroImage, 'view'>): string {
  return hero.view === '2d' ? 'Picture of the view' : '3D view'
}

/**
 * Page colour for an export.
 * - `'document'` (default): the document's own background, so the export matches the app
 * - `'light'` / `'dark'`: white, or the app's blueprint navy
 * - `'transparent'` or `null`: no page colour; `'auto'` inks are resolved as if on white
 * - a `#rgb` / `#rrggbb` colour
 */
export type PageBackground = 'document' | 'light' | 'dark' | 'transparent' | Color | null

export const LIGHT_PAGE: Color = '#ffffff'
export const DARK_PAGE: Color = BACKGROUNDS.find((b) => b.id === 'blueprint')?.color ?? '#0f2440'

/** The page colour as `#rrggbb`, or null for a transparent page. Anything unrecognised means `'document'`. */
export function resolvePageBackground(doc: ArchDocument, value: unknown): Color | null {
  if (value === null || value === 'transparent') return null
  if (value === 'light') return LIGHT_PAGE
  if (value === 'dark') return DARK_PAGE
  if (typeof value === 'string' && isHexColor(value)) return toHex(parseHex(value))
  const seen = backgroundOf(doc)
  return isHexColor(seen) ? toHex(parseHex(seen)) : LIGHT_PAGE
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The largest rectangle with the given aspect that fits in `box`, centred. `scale` = output units per content
 * unit; with `maxScale`, the content is drawn no larger than that even where the box has room for more.
 */
export function fitInside(contentWidth: number, contentHeight: number, box: Rect, maxScale = Infinity): Rect & { scale: number } {
  const w = Math.max(1e-6, contentWidth)
  const h = Math.max(1e-6, contentHeight)
  const scale = Math.min(box.width / w, box.height / h, maxScale > 0 ? maxScale : Infinity)
  const width = w * scale
  const height = h * scale
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height, scale }
}

export interface LayerCount {
  id: ID
  name: string
  shapes: number
  /** Connectors with both ends on this layer. */
  connectors: number
}

export interface DiagramCounts {
  /** Bottom to top. */
  layers: LayerCount[]
  shapes: number
  connectors: number
  /** Connectors that join two different layers (counted in `connectors` too). */
  betweenLayers: number
}

/**
 * Counts what is in the given layers of the document (connectors count when both ends are among them).
 * `shown` is the "show only" set: with it, only those shapes and the connectors between them count, and
 * only the layers that have some of them on.
 */
export function countDiagram(doc: ArchDocument, layerIds: readonly ID[], shown: ReadonlySet<ID> | null = null): DiagramCounts {
  const wanted = new Set(layerIds)
  const layers: LayerCount[] = doc.layers.filter((l) => wanted.has(l.id)).map((l) => ({ id: l.id, name: l.name, shapes: 0, connectors: 0 }))
  const byId = new Map(layers.map((l) => [l.id, l]))
  let shapes = 0
  for (const node of Object.values(doc.nodes)) {
    const layer = byId.get(node.layerId)
    if (!layer || (shown && !shown.has(node.id))) continue
    layer.shapes++
    shapes++
  }
  let connectors = 0
  let betweenLayers = 0
  for (const edge of Object.values(doc.edges)) {
    const a = doc.nodes[edge.source.nodeId]
    const b = doc.nodes[edge.target.nodeId]
    if (!a || !b) continue
    if (shown && !(shown.has(a.id) && shown.has(b.id))) continue
    const la = byId.get(a.layerId)
    const lb = byId.get(b.layerId)
    if (!la || !lb) continue
    connectors++
    if (la === lb) la.connectors++
    else betweenLayers++
  }
  return { layers: shown ? layers.filter((layer) => layer.shapes > 0) : layers, shapes, connectors, betweenLayers }
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

/** "3 layers, 18 shapes, 13 connectors", and ", 2 diagrams inside" when the export has sub-diagrams. */
export function summaryLine(counts: DiagramCounts, diagramsInside = 0): string {
  const parts = [plural(counts.layers.length, 'layer'), plural(counts.shapes, 'shape'), plural(counts.connectors, 'connector')]
  if (diagramsInside > 0) parts.push(`${plural(diagramsInside, 'diagram')} inside`)
  return parts.join(', ')
}

/**
 * Name of the diagram the document shows: the document's own, or the open sub-diagram's while one is open
 * (an export shows what is on the stage, under that diagram's name).
 */
export function shownDiagramName(doc: ArchDocument): string {
  const name: unknown = openDiagramName(doc)
  return typeof name === 'string' ? name : ''
}

/**
 * Title of the pages that show a sub-diagram: "Inside: Checkout". A sub-diagram is called "Inside <shape>"
 * until somebody renames it, and such a name is not announced twice.
 */
export function insideTitle(name: string): string {
  const plain = name.replace(/\s+/g, ' ').trim() || 'Diagram'
  return /^inside\b/i.test(plain) ? plain : `Inside: ${plain}`
}

/** Speaker notes for the slide that shows the whole diagram: the layers, top first, with what each holds. */
export function diagramNotes(name: string, counts: DiagramCounts): string {
  const lines = [`${name}: ${summaryLine(counts)}.`]
  if (counts.layers.length > 0) {
    lines.push(counts.layers.length > 1 ? 'Layers, from the top down:' : 'Layer:')
    for (const layer of counts.layers.slice().reverse()) {
      lines.push(`${layer.name}: ${plural(layer.shapes, 'shape')}, ${plural(layer.connectors, 'connector')}.`)
    }
  }
  if (counts.betweenLayers > 0) {
    lines.push(`${plural(counts.betweenLayers, 'connector')} ${counts.betweenLayers === 1 ? 'runs' : 'run'} between layers.`)
  }
  return lines.join('\n')
}

/** The media type of a data URL (`image/png`), lower-cased, or null when it is not a data URL. */
export function dataUrlType(url: string): string | null {
  const match = /^\s*data:([^;,]+)/i.exec(url)
  return match ? match[1].toLowerCase() : null
}

/** True for a base64 data URL of a picture. */
export function isImageDataUrl(url: unknown): url is string {
  return typeof url === 'string' && /^\s*data:image\/[a-z0-9.+-]+;base64,/i.test(url)
}
