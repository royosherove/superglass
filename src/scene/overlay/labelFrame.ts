import { artworkFor, buildRelief } from '../../art'
import type { Artwork } from '../../art'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { nodeLabelPlacement } from '../../model/defaults'
import { nodeBaseY, nodeStandingHeight } from '../../model/geometry'
import { captionFloats, labelFloats } from '../../model/labelFloats'
import { radiusDrawn } from '../../model/radiusWord'
import type { ArchDocument, NodeItem, Vec3 } from '../../model/types'
import { signSide } from '../cornerMarks/zoneSignRules'
import { EDGE_LABEL } from '../edges/look'
import {
  artFaceSpot,
  captionWidth,
  cornerTitle,
  faceLabelBox,
  FLOAT_GAP,
  LABEL_LIFT,
  nameTop,
  standingFaceSpot,
  standingSize,
  TAG_PAD_X,
  TAG_PAD_Y,
  TAG_RADIUS,
  tagWidth,
} from '../nodes/labelLayout'
import type { FaceSpot } from '../nodes/labelLayout'
import { standsUp } from '../nodes/labelView'
import { fitScale, fontVariant } from '../nodes/textFit'

/**
 * Where a label's text block sits in world space, so the inline editor can be laid over it.
 * Pure geometry: no camera, no DOM. `placeLabel` (labelPlacement.ts) turns a frame into screen pixels.
 *
 * The room a label has, how it shrinks to fit and the plate it sits on come from the modules that draw the
 * labels (scene/nodes/labelLayout.ts and textFit.ts, scene/edges/look.ts): the editor must wrap and size its
 * text exactly as the label will, so it reads their numbers rather than keeping a copy that could drift.
 */

export interface LabelFrame {
  /** World point the text block is anchored to. */
  anchor: Vec3
  /**
   * Unit vectors of the text block in world space: along the baseline, and toward the next line.
   * Null means the block faces the camera (floating labels, connector labels).
   */
  right: Vec3 | null
  down: Vec3 | null
  /** Which point of the text block sits on the anchor, as a fraction of its size: 0 = left / top edge, 0.5 = centre, 1 = right / bottom. */
  alignX: number
  alignY: number
  /** Width the text wraps at, in world units; null when it never wraps. */
  wrapWidth: number | null
  /**
   * True when the editor is only as wide as its text, up to `wrapWidth` (a caption, a title, a tag, a connector
   * label). False for text that is centred in a box of its own: there the editor shows the whole box.
   */
  hug: boolean
  /** Room the editor leaves around the text, in world units. */
  padX: number
  padY: number
  /** Corner radius of the editor box, in world units. */
  radius: number
  /** Font size in world units, after any shrinking to fit. */
  fontSize: number
  textAlign: 'left' | 'center'
  /**
   * True when the text does not lie on its shape and so needs a backing of its own to be read against:
   * the tag of a floating label, the plate of a connector label.
   */
  backed: boolean
}

/** Room the editor leaves either side of text that lies on a shape or on the sheet, and above and below it. */
const PAD_X = 4
const PAD_Y = 3
const RADIUS = 3

/** A place counted from the middle of a shape, level with the stage: a name does not turn with its shape. */
function onPlane(node: NodeItem, dx: number, dz: number, y: number): Vec3 {
  return { x: node.position.x + dx, y, z: node.position.z + dz }
}

/** The way a name that lies flat runs, and the way its lines follow one another: east and south of the stage. */
const RIGHT: Vec3 = { x: 1, y: 0, z: 0 }
const DOWN: Vec3 = { x: 0, y: 0, z: 1 }

/** True when the shape is made of artwork that carries its name on its face (`data-label="face"`) rather than underneath. */
export function labelOnArtFace(node: Pick<NodeItem, 'kind' | 'art' | 'artSvg'>): boolean {
  return node.kind === 'art' && nodeLabelPlacement(node) === 'face'
}

// The editor asks where the label is on every frame; the relief it lies on only changes with the artwork,
// the shape's size or its font size. One entry per artwork is plenty: one label is edited at a time.
const faceSpots = new WeakMap<Artwork, { key: string; spot: FaceSpot }>()

/**
 * Where the name lies on a shape made of artwork that carries it on its face: on the body of the relief, at
 * the height of what is under it, exactly where the scene draws it (`artFaceSpot`). Null for every other shape.
 */
function artFace(node: NodeItem): FaceSpot | null {
  if (!labelOnArtFace(node)) return null
  const art = artworkFor(node)
  if (!art) return null
  const { size, style } = node
  const key = `${size.width}|${size.depth}|${size.height}|${style.fontSize}`
  const cached = faceSpots.get(art)
  if (cached?.key === key) return cached.spot
  const spot = artFaceSpot(buildRelief(art, size), size, style.fontSize)
  faceSpots.set(art, { key, spot })
  return spot
}

/** `artFace` as the shape stands on the stage (`standingFaceSpot`). */
function standingArtFace(node: NodeItem): FaceSpot | null {
  const spot = artFace(node)
  return spot && standingFaceSpot(node, spot)
}

export interface NodeLabelOptions {
  /** The text to lay out: what is being typed. Defaults to the shape's label. */
  text?: string
  /** True in the 3D view, where labels may float (the 2D view always lays them flat). */
  in3d?: boolean
  /**
   * True while the camera is near level or below the sheets, where nothing flat can be read (`useLowView` in
   * scene/nodes/labelView.ts): in the 3D view every name then stands up, whatever the labels setting.
   */
  low?: boolean
}

/**
 * The text block of a node's label, where the scene draws it (`NodeLabel` in scene/nodes, whose rule this
 * follows). Lying flat: on the face, under the shape as a caption, or in a zone's corner. In the 3D view names
 * stand up and face the camera when the view is low, and with "labels face the camera" on at any angle, except
 * that a name under its shape stays a caption until the view is low or the shape says for itself that its name
 * faces the camera. Standing up, a shape's name floats above it on a tag; free text and a zone's title, which have no body to float above, stand on their own spot.
 */
export function nodeLabelFrame(doc: ArchDocument, node: NodeItem, options: NodeLabelOptions = {}): LabelFrame {
  const { kind, style } = node
  // The room of the shape as it stands: its name is laid level in it, however the shape is rotated.
  const size = standingSize(node)
  const text = options.text ?? node.label
  // Asked of the shape, not of its kind: artwork says for itself whether its name is a caption underneath or
  // lies on the picture, and the scene (NodeLabel) draws it where this says.
  const placement = nodeLabelPlacement(node)
  const base = nodeBaseY(doc, node)
  const right = RIGHT
  const down = DOWN
  // Where on the picture, for artwork that carries its name: on its body, not in the middle of its box.
  const face = placement === 'face' ? standingArtFace(node) : null
  const in3d = options.in3d === true
  const low = in3d && options.low === true
  const upright = standsUp(low, in3d, labelFloats(doc, node))
  // Free text is its own label, whatever its catalogue entry says.
  const title = kind !== 'text' && placement === 'corner' ? cornerTitle(size, style.fontSize, signSide(node), radiusDrawn(kind, size, style)) : null
  const caption = kind !== 'text' && placement === 'below'
  // Words in the monospace font are set from the left wherever they stand, as the scene sets them, and their
  // block is placed as a whole.
  const mono = style.font === 'mono'
  const align = mono ? 'left' : 'center'

  if (upright && (title || kind === 'text')) {
    // Standing on its own spot, its foot where it lies: a title at its corner, free text in the middle.
    return {
      anchor: title
        ? onPlane(node, title.x, title.z, base + size.height + LABEL_LIFT)
        : { x: node.position.x, y: base + LABEL_LIFT, z: node.position.z },
      right: null,
      down: null,
      alignX: title ? 0 : 0.5,
      alignY: 1,
      wrapWidth: title ? title.width : faceLabelBox(kind, size, style.fontSize).maxWidth,
      hug: true,
      padX: PAD_X,
      padY: PAD_Y,
      radius: RADIUS,
      fontSize: style.fontSize,
      textAlign: title ? 'left' : align,
      backed: false,
    }
  }

  if (title) {
    return {
      anchor: onPlane(node, title.x, title.z, base + size.height + LABEL_LIFT),
      right,
      down,
      alignX: 0,
      alignY: 0,
      wrapWidth: title.width,
      // A title may run the whole width of its zone, but a frame that wide around a short one would be all frame.
      hug: true,
      padX: PAD_X,
      padY: PAD_Y,
      radius: RADIUS,
      fontSize: style.fontSize,
      textAlign: 'left',
      backed: false,
    }
  }

  if (caption && !low && !(in3d && captionFloats(node))) {
    return {
      anchor: onPlane(node, 0, nameTop(node), base + LABEL_LIFT),
      right,
      down,
      alignX: 0.5,
      alignY: 0,
      wrapWidth: captionWidth(size),
      hug: true,
      padX: PAD_X,
      padY: PAD_Y,
      radius: RADIUS,
      fontSize: style.fontSize,
      textAlign: align,
      backed: false,
    }
  }

  if (kind !== 'text' && (caption || upright)) {
    // Floating above the shape on a tag in the shape's colours, facing the camera. It hovers above the tallest
    // part of the shape (artwork stands taller than its base), over the middle of the body. A caption keeps the
    // width it wraps at lying down: it was never confined to its shape's.
    return {
      anchor: face
        ? onPlane(node, face.x, face.z, base + face.top + FLOAT_GAP)
        : { x: node.position.x, y: base + nodeStandingHeight(node) + FLOAT_GAP, z: node.position.z },
      right: null,
      down: null,
      alignX: 0.5,
      alignY: 1,
      wrapWidth: tagWidth(placement, size, style.fontSize),
      hug: true,
      padX: style.fontSize * TAG_PAD_X,
      padY: style.fontSize * TAG_PAD_Y,
      radius: style.fontSize * TAG_RADIUS,
      fontSize: style.fontSize,
      textAlign: align,
      backed: true,
    }
  }

  // Lying on the top face. Slanted and curved shapes leave the text less room than their footprint, and a
  // text that still does not fit is drawn smaller; the editor does both, so nothing jumps when it opens or closes.
  const { maxWidth, maxHeight } = face ?? faceLabelBox(kind, size, style.fontSize)
  const fit = fitScale(text, style.fontSize, maxWidth, maxHeight, fontVariant(style.bold, style.italic), style.font)
  return {
    anchor: face
      ? onPlane(node, face.x, face.z, base + face.y + LABEL_LIFT)
      : { x: node.position.x, y: base + (kind === 'text' ? 0 : size.height) + LABEL_LIFT, z: node.position.z },
    right,
    down,
    alignX: 0.5,
    alignY: 0.5,
    wrapWidth: maxWidth,
    // The editor frames the room the text has, which for a box is nearly the whole footprint and for a
    // diamond or a cloud is well inside it. A frame as wide as the footprint would stick out of such shapes.
    // Words in the monospace font are a block of their own inside that room: the editor frames the block.
    hug: mono,
    padX: PAD_X,
    padY: PAD_Y,
    radius: RADIUS,
    fontSize: style.fontSize * fit,
    textAlign: align,
    backed: false,
  }
}

/**
 * The text block of a connector's label: small text on a plate in the background colour, centred on the
 * route's label spot. It faces the camera in 3D and lies flat in the 2D view, where the camera looks straight
 * down without turning, so on screen it is upright either way.
 */
export function edgeLabelFrame(route: RoutedEdge, fontSize: number): LabelFrame {
  return lineLabelFrame(route.labelAt, fontSize)
}

/** The text block of a text on a line, centred on a place: of the label of a connector, and of the text of a trip of a loop. */
export function lineLabelFrame(anchor: Vec3, fontSize: number): LabelFrame {
  return {
    anchor,
    right: null,
    down: null,
    alignX: 0.5,
    alignY: 0.5,
    wrapWidth: null,
    hug: true,
    padX: EDGE_LABEL.padX,
    padY: EDGE_LABEL.padY,
    radius: EDGE_LABEL.cornerRadius,
    fontSize,
    textAlign: 'center',
    backed: true,
  }
}
