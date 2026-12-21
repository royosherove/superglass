import { FIT_MARGIN } from '../geometry/fitMargin'
import { exactRoutes } from '../geometry/routing'
import { nodeLabelPlacement } from '../model/defaults'
import { contentOf, diagramAsDocument, flattenToRoot } from '../model/diagrams'
import { footprintBounds, leastAndMost } from '../model/geometry'
import { visibleEdges, visibleNodes } from '../model/layers'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { wordsAreAll } from '../model/wordsAreAll'
import { isSmall, lineWidth, nameBlock, NAME_FLOOR, readableSize } from '../scene/names/nameRules'
import { faceLabelBox, floatingLabelWidth } from '../scene/nodes/labelLayout'
import { displayText, wrapLines } from '../scene/nodes/labelText'
import { fitScale, fontVariant } from '../scene/nodes/textFit'
import { show } from './fields'

/**
 * WHAT A PICTURE DOES TO NAMES: said with the diagram and under a picture taken, and no finding of the check
 * (src/api/check.ts), which is of the drawing as the document draws it. Each step is the scene's own exported
 * rule, never a copy (the crossings are named in src/layering.test.ts).
 */

/**
 * A view of a document with the given diagram as its open content, on objects of its own (routes are cached per
 * object). That one diagram is copied and nothing else: no walk through the view looks into the diagrams inside
 * its shapes, and what the document holds beside its diagrams is read and never changed.
 */
export function opened(doc: ArchDocument, diagramId: ID | null): ArchDocument | null {
  const flat = flattenToRoot(doc)
  const view = diagramId === null ? flat : diagramAsDocument(flat, diagramId)
  return view ? { ...view, ...structuredClone(contentOf(view)), diagrams: undefined } : null
}

/** The size of the picture `screenshot_diagram` and `superglass screenshot` take unless one is given. */
export const PICTURE_SIZE = { width: 1600, height: 1000 }

/** The shapes of a diagram that are shown and named on their own face: a box, a rounded box, a diamond. Not artwork, a zone or free text. */
function faceNamed(view: ArchDocument): NodeItem[] {
  const hidden = new Set(view.layers.filter((layer) => !layer.visible).map((layer) => layer.id))
  return Object.values(view.nodes).filter((node) => !hidden.has(node.layerId) && node.kind !== 'zone' && node.kind !== 'text' && node.kind !== 'art' && node.label.trim() !== '' && nodeLabelPlacement(node) === 'face')
}

/**
 * The shapes whose name a FLAT picture OF THE WHOLE DIAGRAM draws again beside the shape: at the picture's scale the name is under
 * the floor of a readable name (`NAME_FLOOR`, 11 px), so the app paints it once more at the floor, and that
 * block does not fit on the shape as the picture draws it. Each step is the scene's own rule (`fitScale`,
 * `isSmall`, `wrapLines`, `nameBlock`).
 *
 * The scale is THE BOUND THAT CANNOT LIE: a picture is never larger than its width, less the margin an export
 * leaves on each side, over the width in units of what it frames (the shapes and the connectors' corner
 * points), nor its height over the depth. A name that is small at that scale is small in the picture: this
 * says too few where a picture frames more still (a name under a shape), never too many. Seen so on pictures of a whole diagram; a picture closed in
 * on some shapes is not reckoned (the app leaves some small names on their faces there).
 */
export function smallNames(doc: ArchDocument, diagramId: ID | null, picture: { width: number; height: number }): NodeItem[] {
  const view = opened(doc, diagramId)
  return view ? smallNamesIn(view, picture) : []
}

/** `smallNames` of the diagram that is the open content of `view`: whoever has routed that view already asks here, and its routes are not worked out again. */
export function smallNamesIn(view: ArchDocument, picture: { width: number; height: number }): NodeItem[] {
  const inFrame = visibleNodes(view)
  if (inFrame.length === 0) return []
  const bounds = inFrame.map(footprintBounds)
  // A fitted picture frames the corner points of the connectors with the shapes (`src/export/capture.ts`): a way round widens it.
  const routes = exactRoutes(view)
  const corners = visibleEdges(view).flatMap((edge) => routes.get(edge.id)?.points ?? [])
  const xs = [...bounds.flatMap((r) => [r.minX, r.maxX]), ...corners.map((corner) => corner.x)]
  const zs = [...bounds.flatMap((r) => [r.minZ, r.maxZ]), ...corners.map((corner) => corner.z)]
  const [across, deep] = [xs, zs].map((places) => {
    const { least, most } = leastAndMost(places)
    return most - least
  })
  const scale = (1 - FIT_MARGIN) * Math.min(picture.width / Math.max(across, 1), picture.height / Math.max(deep, 1))
  return faceNamed(view).filter((node) => {
    const variant = fontVariant(node.style.bold, node.style.italic)
    const room = faceLabelBox(node.kind, node.size, node.style.fontSize)
    const drawnAt = node.style.fontSize * fitScale(node.label, node.style.fontSize, room.maxWidth, room.maxHeight, variant)
    if (!isSmall(drawnAt * scale, drawnAt)) return false
    const size = readableSize(drawnAt)
    const lines = wrapLines(displayText(node.label), room.maxWidth, (text) => lineWidth(text, drawnAt, variant))
    const block = nameBlock(lines.map((line) => lineWidth(line, size, variant)), size)
    return block.width > node.size.width * scale || block.height > node.size.depth * scale
  })
}

/** `at least 42 names are under 11 px: they are drawn again beside their shapes, wider than them.` ("At least": the scale is a bound, see `smallNames`.) */
export function smallWords(count: number): string {
  return count === 1 ? `at least 1 name is under ${NAME_FLOOR} px: it is drawn again beside its shape, wider than it.` : `at least ${count} names are under ${NAME_FLOOR} px: they are drawn again beside their shapes, wider than them.`
}

/** The shapes of a diagram that a picture shows and that are named on their own face: every one of them, or the ones it closes in on. */
function faceNamedIn(doc: ArchDocument, diagramId: ID | null, framed?: (node: NodeItem) => boolean): NodeItem[] {
  const view = opened(doc, diagramId)
  return view ? faceNamed(view).filter((node) => !framed || framed(node)) : []
}

/**
 * The shapes whose name, in a 3D picture with the names turned to face the camera, stands on a plate of more
 * than one line above the shape: such a plate is tall, and lies over what stands behind it.
 */
export function standingNames(doc: ArchDocument, diagramId: ID | null, framed?: (node: NodeItem) => boolean): NodeItem[] {
  return faceNamedIn(doc, diagramId, framed).filter((node) => {
    const size = node.style.fontSize
    return wrapLines(displayText(node.label), floatingLabelWidth(node.size, size), (text) => lineWidth(text, size, fontVariant(node.style.bold, node.style.italic))).length > 1
  })
}

/** How many names a sentence under a picture spells out. */
export const NAMES_SAID = 6

function namesSaid(nodes: readonly NodeItem[]): string {
  const said = nodes.slice(0, NAMES_SAID).map((node) => show(node.label.replace(/\s+/g, ' ').trim()))
  return nodes.length > NAMES_SAID ? `${said.join(', ')} and ${nodes.length - NAMES_SAID} more` : said.join(', ')
}

/**
 * Said under a 3D picture with the names turned to the camera, of a diagram that shows a text or a sticky note:
 * in a single picture the page leaves out a plate that would cover such words. Which names it did so for only
 * the page knows.
 */
export const PLATES_GIVE_WAY = 'A name whose plate would cover a text or a sticky note is plain words on or beside its shape instead, a name of three or more lines by its first line.'

/** Whether a picture of a diagram shows a text or a sticky note that has words. */
function showsTextOrNote(doc: ArchDocument, diagramId: ID | null): boolean {
  const view = diagramId === null ? doc : diagramAsDocument(doc, diagramId)
  return view !== null && visibleNodes(view).some((node) => wordsAreAll(node) && node.label.trim() !== '')
}

/** One picture of a diagram, as far as its names go. */
export interface Pictured {
  /** The diagram it shows: null for the main one. */
  diagram: ID | null
  width: number
  height: number
  /** True for the flat view from above; false for the 3D view. */
  flat: boolean
  /** In 3D: true where the names are turned to face the camera (they stand on plates above their shapes). */
  facing: boolean
  /** The shapes it closes in on; absent for a picture of the whole diagram. */
  framed?: (node: NodeItem) => boolean
}

/**
 * What ONE picture does to the names of the diagram it shows, for whoever is handed the picture: a sentence,
 * or null where the names are on the faces of their shapes. It is no finding of the check, which is of the
 * drawing as the document draws it.
 */
export function pictureNames(doc: ArchDocument, picture: Pictured): string | null {
  const flat = flattenToRoot(doc)
  if (picture.flat) {
    // A flat picture closed in on some shapes is not reckoned: see `smallNames`.
    const small = picture.framed ? [] : smallNames(flat, picture.diagram, picture)
    return small.length === 0 ? null : `In this picture ${smallWords(small.length)} Among them: ${namesSaid(small)}. Take the picture in parts ("shapes", "layer") or shorten the names.`
  }
  // Only a name written on its shape's face is turned to the camera: one under a picture shape lies on its layer, and nothing is said of it.
  if (!picture.facing || faceNamedIn(flat, picture.diagram, picture.framed).length === 0) return null
  const tall = standingNames(flat, picture.diagram, picture.framed)
  const more = tall.length === 0 ? '' : `; ${tall.length === 1 ? '1 has' : `${tall.length} have`} more than one line and may lie over what stands behind: ${namesSaid(tall)}`
  const givesWay = showsTextOrNote(flat, picture.diagram) ? ` ${PLATES_GIVE_WAY}` : ''
  return `Names written on their shapes stand on plates above them in this picture${more}; a name under a picture shape lies on its layer.${givesWay} For names on the faces: "labels": "flat" or "view": "2d".`
}
