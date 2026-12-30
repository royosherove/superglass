import { artworkFor, paintedArtwork } from '../../art'
import type { ArtElement, Artwork } from '../../art'
import { KINDS } from '../../model/defaults'
import { markWritten } from '../../model/formatMarks'
import type { ArchDocument, NodeItem } from '../../model/types'
import { bodyParts, namesModel } from '../../solid/body'
import { useUI } from '../../store/uiStore'
import { currentDoc, keyHint, onlySelectedNode, toast } from '../context'
import { layDrawing } from '../layDrawing'
import type { CommandDef } from '../meta'
import { cannotStand, LAY_FLAT, liesFlatNow, NOT_TURNED, STAND_UP, STAND_WORDS, standsNow, STANDS_NOT, TOO_MUCH_TO_STAND } from './standPictureWords'
import { whyNoShapeChanges } from './style'
import { flatPicture, isStandingPicture } from './uprightOutlines'

/**
 * "Stand it up in 3D" and "Lay it flat": the SVG picture of the selected shape becomes a solid body, and a body
 * that is such a picture becomes a flat one again. Both run the operation `updateShape` that an agent sends, each
 * as one step of Undo. The picture is stood up by the reader of the part "svg" (../../solid/fromArtwork.ts), in
 * the colours that the shape shows. The reader and the operations are loaded when a command is run, not with the page.
 */

const HEX = /^#[0-9a-f]{6}$/i

/** Whether a shape is drawn from an SVG picture of its own: the shapes whose menu and options have the way up. */
export const hasOwnPicture = (node: NodeItem): boolean =>
  node.kind === 'art' && node.artSvg !== undefined && node.concept === undefined && !bodyParts(node) && !namesModel(node)

/** Whether the body of a shape is a picture that stands: the shapes whose menu and options have the way back. */
export function hasStandingPicture(node: NodeItem): boolean {
  const parts = bodyParts(node)
  return parts !== null && node.concept === undefined && isStandingPicture(parts)
}

/** Why the picture of the selected shape cannot be stood up, as far as it is known before it is tried. */
export function whyNotStand(): string | undefined {
  const node = onlySelectedNode()
  if (node?.kind === 'art' && node.artSvg !== undefined && node.concept !== undefined) return STANDS_NOT.readyMade
  if (!node || !hasOwnPicture(node)) return STANDS_NOT.none
  const picture = artworkFor(node)
  if (!picture || withoutPlate(picture).length === 0) return STANDS_NOT.empty
  return whyNoShapeChanges()
}

/** Why the selected shape cannot be laid flat. */
export function whyNotFlat(): string | undefined {
  const node = onlySelectedNode()
  return node && hasStandingPicture(node) ? whyNoShapeChanges() : STANDS_NOT.noFigure
}

/**
 * The elements of a picture without the plate that a line drawing gets under it when it is dropped (`plate` of
 * ../../art/readSvg.ts): a rounded sheet over the whole frame, with corners of a seventh of its shorter side. It is
 * there for the lines to lie on, and is no part of the picture.
 */
function withoutPlate({ elements, width, depth }: Artwork): ArtElement[] {
  const [first] = elements
  const says = (name: string, value: number): boolean => Math.abs(Number(first.geometry[name] ?? 0) - value) < 0.02
  const corner = Math.min(width, depth) * 0.14
  const isPlate =
    first?.tag === 'rect' && first.role === 'body' && says('x', 0) && says('y', 0) && says('width', width) && says('height', depth) && says('rx', corner) &&
    elements.some((element) => element.stroke !== null)
  return isPlate ? elements.slice(1) : elements
}

/** The picture as the shape shows it: its body in the fill of the shape, its mark in the colour that was given to it. */
function asShown(node: NodeItem): Artwork | null {
  const picture = paintedArtwork(node)
  if (!picture) return null
  const { fill } = node.style
  const painted = (element: ArtElement): ArtElement => {
    if (element.role !== 'body' || element.fill === null || !HEX.test(fill) || element.fill.toLowerCase() === fill.toLowerCase()) return element
    return { ...element, fill: fill.toLowerCase(), run: undefined }
  }
  return { ...picture, elements: withoutPlate(picture).map(painted) }
}

/** Runs `updateShape` on a shape of the open diagram and lays what it answers. */
async function changed(node: NodeItem, change: Readonly<Record<string, unknown>>): Promise<boolean> {
  const { applyOps } = await import('../../api/ops')
  const drawing = currentDoc()
  let answer: ArchDocument
  try {
    answer = applyOps(drawing, [{ op: 'updateShape', shape: node.id, ...(drawing.openDiagramId != null && { diagram: drawing.openDiagramId }), ...change }]).doc
  } catch {
    toast(NOT_TURNED, 'error')
    return false
  }
  return layDrawing(answer)
}

async function standUpHere(): Promise<void> {
  const [{ standUp }, { svgWorkOfBatch }, { SVG_SPENT }] = await Promise.all([import('../../solid/fromArtwork'), import('../../art/readSvg'), import('../../solid/words')])
  const node = onlySelectedNode()
  const picture = node && whyNotStand() === undefined ? asShown(node) : null
  if (!node || !picture) return
  const stood = standUp(picture, {}, svgWorkOfBatch())
  if (!stood.ok) {
    toast(cannotStand(stood.problem === SVG_SPENT ? TOO_MUCH_TO_STAND : stood.problem), 'error')
    return
  }
  // As large as it was drawn lying: how thick it is follows from that.
  const scale = Math.min(node.size.width / picture.width, node.size.depth / picture.depth)
  const [width, depth] = [stood.drawn.width * scale, stood.drawn.depth * scale]
  const size = { width, height: depth, depth: Math.max(width, depth) }
  if (!(await changed(node, { parts: { [markWritten('parts')]: 'shape/1', parts: stood.parts }, size }))) return
  toast(standsNow(stood.said, { flat: useUI.getState().viewMode === '2d', view: keyHint('view.3d'), undo: keyHint('edit.undo') }), 'success')
}

async function layFlatHere(): Promise<void> {
  const node = onlySelectedNode()
  const parts = node && whyNotFlat() === undefined ? bodyParts(node) : null
  if (!node || !parts) return
  const picture = flatPicture(parts, node.style.fill)
  if (!picture) {
    toast(NOT_TURNED, 'error')
    return
  }
  const { minSize, size } = KINDS.art
  const scale = Math.max(node.size.width / picture.width, minSize.width / picture.width, minSize.depth / picture.depth)
  const laid = { width: Math.round(picture.width * scale), depth: Math.round(picture.depth * scale), height: size.height }
  if (await changed(node, { artSvg: picture.artSvg, size: laid, style: { fill: picture.body } })) toast(liesFlatNow(keyHint('edit.undo')), 'success')
}

export function standPictureCommands(): CommandDef[] {
  return [
    { id: STAND_UP, ...STAND_WORDS.up, run: standUpHere, why: whyNotStand },
    { id: LAY_FLAT, ...STAND_WORDS.flat, run: layFlatHere, why: whyNotFlat },
  ].map(({ id, title, hint, keywords, run, why }) => ({
    id,
    title,
    group: 'Style',
    keywords,
    run,
    enabled: () => why() === undefined,
    meta: { hint, unavailable: why },
  }))
}
