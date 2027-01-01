import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { artDataUrl, officialArtworkAtHand, paintedArtwork } from '../art'
import { drawnApart, drawnHere, SHARP_BOX, tellLeftOut } from '../art/drawn'
import { FORMS } from '../cornerMark/forms'
import type { FormName } from '../cornerMark/forms'
import { marksOf } from '../cornerMark/worn'
import { NAME } from '../name.mjs'
import { decodedPicture } from './decodedPicture'
import { homeLoopName } from './flat/homeLoops'
import { pairMeasure } from './flat/connectors'
import { flatten } from './flat/path'
import { CANVAS_TOLD_AS, canvasRunForAFile, fillRunForAFile, pictureInOneColour } from './flat/runsOff'
import { sankeyBandsOnPage, sankeyMembers } from './flat/sankey'
import { soundHomeLoopColor } from './flat/sound'
import { marksWritten, tabUnderTitle } from './flat/symbols'
import type { FlatBand, FlatInks } from './flat/types'
import { lineStretches } from './flat/labelStretches'
import { modelMesh, solidMesh } from './glbModel'
import { modelsInHand } from './modelsInHand'
import { lineInMono, measureMono, monoFontCss, monoNameWords } from './monoWords'
import type { ModelsInHand } from './modelsInHand'
import { pairInSpace, pairReach, pulledBack } from './pairInSpace'
import type { PairEnd } from './pairInSpace'
import { paneCutBy } from './sheetGlass'
import { inksOf, writeStretches } from './savedInks'
import { lettersOnNextLine, startsOfLetters } from './text'
import type { Artwork } from '../art'
import type { LoopTrip } from '../geometry/homeLoopArch'
import { layoutHomeLoops } from '../geometry/homeLoopLayout'
import { nodeFootprint } from '../geometry/outline'
import { exactRoutes } from '../geometry/routing'
import type { RoutedEdge } from '../geometry/routeTypes'
import { artworkParts, kindHasBody, nodeParts, topFaceInset } from '../geometry/shapes3d'
import type { ArtworkParts, NodeParts } from '../geometry/shapes3d'
import { zoneSignSide, zoneTitle } from '../geometry/zoneTitle'
import { ZONE_WALL, ZONE_WALLS_USUAL, zoneDashPaint, zoneTabStrength, zoneWallStrength } from '../geometry/zoneWall'
import { backgroundOf, canvasOf } from '../model/backgroundOf'
import { edgeTextColors, INK_DARK, INK_LIGHT, inkFor, isDark, mix, parseHex, resolveStroke, resolveTextColor } from '../model/colors'
import { KINDS } from '../model/defaults'
import { openDiagramName } from '../model/diagrams'
import { nodeRotationY } from '../model/geometry'
import { captionFloats, labelFloats } from '../model/labelFloats'
import { layerElevation, visibleEdges } from '../model/layers'
import { sheetShapeOf } from '../model/layerSheet'
import { nodeStandingHeight } from '../model/nodeStanding'
import { IN_NO_BRAND, measuredAs } from '../look/brandType'
import { labelWords } from '../model/noteDocPlain'
import { cornerHanded, radiusDrawn } from '../model/radiusWord'
import { sheetOutline } from '../model/sheetPlace'
import { connectorTextSize, layerTextSize } from '../model/textSize'
import type { ArchDocument, EdgeItem, ID, Layer, NodeItem, ShapeFont, Vec3 } from '../model/types'
import { titleShareDrawn, zoneStrengths } from '../model/zoneStrengths'
import { zoneFrame } from '../model/zoneWords'
import { CELL_PIXELS, paintMark, PLATE_SHARE } from '../scene/cornerMarks/markPaint'
import { seatOnStage } from '../scene/cornerMarks/markRules'
import { layoutEdge } from '../scene/edges/layout'
import type { HeadPlacement } from '../scene/edges/layout'
import { EDGE_LABEL, edgeLook, strokeWidth, twoLines } from '../scene/edges/look'
import type { DashPattern } from '../scene/edges/look'
import { LABEL_FONTS } from '../scene/fonts'
import { archedTrip } from '../scene/homeLoops/arched'
import { HOME_LOOP_LOOK, HOME_LOOP_SHADOW, SHADOW_DASHES } from '../scene/homeLoops/drawn'
import { drawLoop, loopsToDraw } from '../scene/homeLoops/sheaves'
import type { LoopToDraw } from '../scene/homeLoops/sheaves'
import {
  artFaceSpot,
  CAPTION_GAP,
  captionWidth,
  faceLabelBox,
  FLOAT_GAP,
  floatingLabelWidth,
} from '../scene/nodes/labelLayout'
import { partsThatFit } from '../scene/nodes/labelText'
import { STACK_STEP, stackRank } from '../scene/nodes/stacking'
import { fitScale, fontVariant, LINE_HEIGHT, lineHeightOf, MIN_FIT } from '../scene/nodes/textFit'
import { nameTabsOnStage } from '../scene/stage/sheets/nameTabs'
import { layerSheet, stackSheet } from '../scene/stage/sheets/sheetBox'
import { barSeat } from '../ui/connectors/look/barFacing'

/**
 * 3D model export (binary glTF).
 *
 * The model is built from the document, not copied from the live scene, so it is clean and self-contained:
 * named nodes grouped by layer, shared materials, no editor helpers, no camera-facing tricks. It is a model of
 * the diagram that is open on the stage (the document's top-level layers, shapes and connectors); layers that
 * are dimmed or ghosted on the stage, or not yet revealed, are a matter of where the camera is, and are solid in
 * the model. Every shape is the same body the stage draws (`geometry/shapes3d.ts`; for a shape made of artwork,
 * the relief of its picture), every connector follows the same route
 * (`geometry/routing.ts`) and is laid out the same way (`scene/edges/layout.ts`), and labels are placed by the
 * stage's own rules (`scene/nodes/labelLayout.ts`).
 *
 * Units: one diagram unit becomes one centimetre (a 160-unit box is 1.6 m wide), which is a sane size when
 * the file is dropped into PowerPoint, Keynote or Blender. The scale is baked into the geometry, so every
 * node in the file has a scale of 1.
 *
 * Size: shapes that look alike share one geometry (the stage's own cache of bodies says which do), and labels
 * that read alike share one picture, so the file grows with the variety in a diagram rather than with the
 * number of shapes in it. Colours are materials, which stay each shape's own.
 *
 * Marks: the mark of a shape's state and the sign of a zone are painted squares that lie where the stage and the
 * flat files stand them. Every square of one form, and every square of one sign, is in one mesh with one
 * material, so a drawing of two thousand shapes with states adds six meshes at the most. They are left out
 * where the text is.
 *
 * Loops: each loop of the drawing is in the file as the 3D view draws it at rest (`scene/homeLoops`): the trip
 * that stands as its arch or its hops, the other trip as a dashed line on the floor of the layer of its home,
 * their arrowheads, and the upright pieces of the dashed line between two layers. How a loop lies, how high it
 * stands, where a side is bent and which trip a loop hides is asked of the functions that the stage asks, and the
 * tubes, dashes and arrowheads are those of a connector: nothing of a loop is worked out here. The loops are one
 * group beside the connectors, a group a loop, with a line and a dashed line at the most. Its texts are not in the file.
 *
 * A connector that means trust: on the stage its pair is one wide line that faces the eye, with its middle left
 * out by its material, so its two lines stand apart across the line as the eye sees it, from every side. A file
 * has no eye, so here the pair is two thin tubes of the measures of the stage (`twoLines`, `pairMeasure`): side
 * by side in the plane of its layer where its line lies at one height, and set apart level, across its way as
 * seen from above, where it climbs (./pairInSpace.ts). They end inside the one arrowhead, and they are one mesh
 * with it. Where the lines of a file pass their bound only because of its pairs, each pair is its one line.
 */

export interface GlbOptions {
  /** Include the translucent sheet of every visible layer. Default: as shown on the stage. */
  sheets?: boolean
  /** Include text: shape labels, connector labels and layer names, and with them the marks of states and the signs of zones. Default true. */
  labels?: boolean
  /**
   * Draw every sheet as large as the whole stack of sheets, whatever a sheet fits on the stage: for a model that
   * is a small sign of a drawing. Default false: each sheet as the stage draws it.
   */
  sheetsOfOneSize?: boolean
  /**
   * Include a base plate in the diagram's background colour under the lowest layer. A model has no background
   * of its own, and "automatic" ink was picked to read against the diagram's: the plate brings it along, so
   * white connectors on the lowest layer do not vanish on a white slide. Default true.
   */
  base?: boolean
  /**
   * "Show only" (docs/ARCHITECTURE.md §4.17): the shapes to include, with the connectors whose two ends are both
   * among them. Null, absent or empty: every shape on a visible layer.
   */
  shownNodeIds?: readonly ID[] | null
}

/** Metres per diagram unit. */
export const GLB_SCALE = 0.01

/** Height above a surface at which flat things (labels, pictures) lie, so they never fight it for depth. */
const LIFT = 0.6
const SHEET_THICKNESS = 1
/**
 * A sheet is a hint of its layer's colour, as on the stage: a pane of glass. Anything stronger tints and dims
 * every layer seen through it, which from above is most of the model.
 */
const SHEET_OPACITY = 0.1
const BASE_THICKNESS = 6
const BASE_MARGIN = 40
/** Sides of a connector's cross-section. */
const TUBE_SIDES = 8
const MIN_TUBE_RADIUS = 0.9
/** A bead of a dotted line is a ball of this many parts around and from pole to pole. */
const BEAD_AROUND = 8
const BEAD_ROWS = 6
/** An arrowhead is a cone of this many sides: seen from above it is a little narrower than its measure. */
const HEAD_AROUND = 18
const HEAD_SHARE = Math.cos(Math.PI / HEAD_AROUND)
/**
 * Triangle budget of the lines of one file: the tubes, dashes and beads of all its connectors and loops together.
 * A dashed or dotted line is cut into a piece every few widths of its length, so long thin ones are what makes a
 * file large. At about 30 bytes a triangle this is some 120 megabytes of lines, which a page and a 3D tool still
 * hold in memory, and more than twice a large drawing of two thousand dashed connectors of 600 units.
 */
export const MAX_LINE_TRIANGLES = 4_000_000

/* ------------------------------------------------------------------ labels */

export interface LabelSpec {
  text: string
  /** World units. */
  fontSize: number
  bold: boolean
  italic: boolean
  color: string
  /** World units; the text wraps to stay within it. */
  maxWidth: number
  align: 'center' | 'left'
  /** Colour of a rounded plate behind the text, for labels that do not lie on a face of their own. */
  plate?: string
  /** Colour and width (world units) of a line around the plate. */
  plateEdge?: { color: string; width: number }
  /**
   * Margins and corner radius of the plate in world units, when they are not to follow the font size. Said with
   * no colour of a plate, the picture keeps the room of that plate and nothing is painted behind the words.
   */
  plateShape?: { padX: number; padY: number; radius: number }
  /**
   * Said where the words stand in the monospace font: upright, each line as wide as its characters by the one
   * advance of the font. Absent: the usual font.
   */
  font?: ShapeFont
  /**
   * Said where the words wear more than one ink: the runs of colour and the words that their starts count in.
   * Absent: every letter is written in `color`.
   */
  inks?: FlatInks
}

export interface PaintedLabel {
  /** The picture of the text. */
  image: HTMLCanvasElement
  /** Size of the picture in world units. */
  width: number
  height: number
  /** Space between the picture's edge and the block of text, in world units. */
  padX: number
  padY: number
  /** Height of the block of text itself, in world units. */
  textHeight: number
}

/** Draws a label to a picture, or returns null where pictures cannot be drawn (no DOM). */
export type LabelPainter = (spec: LabelSpec) => PaintedLabel | null

const LABEL_FAMILY = `${NAME.display} Label`
/** Cap height of the label font as a fraction of the font size: lines are centred on their capitals. */
const LABEL_CAP_HEIGHT = 0.7
/** Texture pixels per world unit: a 15-unit label gets 60-pixel letters, sharp at any sensible zoom. */
const LABEL_RESOLUTION = 4
const LABEL_MAX_SIDE = 2048

let labelFonts: Promise<void> | null = null

/** Registers the scene's own label font files for canvas drawing, so exported text matches the stage. */
function loadLabelFonts(): Promise<void> {
  labelFonts ??= (async () => {
    const cuts: Array<[string, string, string]> = [
      ['500', 'normal', LABEL_FONTS.regular],
      ['700', 'normal', LABEL_FONTS.bold],
      ['500', 'italic', LABEL_FONTS.italic],
      ['700', 'italic', LABEL_FONTS.boldItalic],
    ]
    await Promise.all(
      cuts.map(async ([weight, style, url]) => {
        const face = new FontFace(LABEL_FAMILY, `url("${url}")`, { weight, style })
        await face.load()
        document.fonts.add(face)
      }),
    )
  })().catch((error) => {
    // Labels are still drawn, in the fallback font; a later export tries again.
    labelFonts = null
    console.error('The label font could not be loaded for the 3D model', error)
  })
  return labelFonts
}

function labelFont(spec: LabelSpec, pixels: number): string {
  if (spec.font === 'mono') return monoFontCss(spec.bold, pixels)
  return `${spec.italic ? 'italic ' : ''}${spec.bold ? 700 : 500} ${pixels}px "${LABEL_FAMILY}", "Arial Narrow", Arial, sans-serif`
}

/** Greedy word wrap; explicit line breaks are kept and a word wider than the line is split between characters, by the rule of the saved pictures. */
export function wrapLines(text: string, fits: (line: string) => boolean): string[] {
  const lines: string[] = []
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    let line = ''
    const words = paragraph.split(/[ \t]+/).filter(Boolean)
    const joined = words.map((word, at) => (at === 0 ? word : ` ${word}`))
    for (let at = 0; at < words.length; at++) {
      const more = partsThatFit(line, joined, at, fits)
      line += joined.slice(at, at + more).join('')
      at += more
      if (at === words.length) break
      const word = words[at]
      if (line) lines.push(line)
      const starts = startsOfLetters(word)
      const count = starts.length - 1
      let from = 0
      for (let next = lettersOnNextLine(word, starts, from, fits); next < count - from; next = lettersOnNextLine(word, starts, from, fits)) {
        lines.push(word.slice(starts[from], starts[from + next]))
        from += next
      }
      line = word.slice(starts[from])
    }
    lines.push(line)
  }
  return lines
}

/** Words in the monospace font without the white space around them; a no-break space is a column and stays. */
const withoutSpaceAround = (words: string): string => words.replace(/^[^\S\u00a0]+|[^\S\u00a0]+$/g, '')

export function createLabelPainter(): LabelPainter {
  const measuring = document.createElement('canvas').getContext('2d')
  return (spec) => {
    const mono = spec.font === 'mono'
    const text = mono ? withoutSpaceAround(spec.text) : spec.text.trim()
    if (!measuring || !text || !(spec.fontSize > 0)) return null
    let resolution = LABEL_RESOLUTION
    const layout = () => {
      const fontPixels = spec.fontSize * resolution
      measuring.font = labelFont(spec, fontPixels)
      // The room of words in the monospace font is reckoned: a canvas measures with whatever font it has by now.
      const widthOf = (line: string) => (mono ? measureMono(line, fontPixels, spec.bold, false) : measuring.measureText(line).width)
      const limit = Math.max(fontPixels, spec.maxWidth * resolution)
      const lines = wrapLines(text, (line) => widthOf(line) <= limit)
      const widest = Math.max(1, ...lines.map(widthOf))
      const lineHeight = fontPixels * lineHeightOf(text, spec.font)
      // Room for italic overhang and antialiasing; a plate has the margins of the stage's floating labels.
      const edge = (spec.plateEdge?.width ?? 0) * resolution
      const shape = spec.plateShape
      const padX = (shape ? shape.padX * resolution : spec.plate ? fontPixels * 0.5 : fontPixels * 0.12) + edge
      const padY = (shape ? shape.padY * resolution : spec.plate ? fontPixels * 0.16 : fontPixels * 0.06) + edge
      return {
        edge,
        radius: (shape ? shape.radius * resolution : fontPixels * 0.42) + edge,
        fontPixels,
        lines,
        lineHeight,
        padX,
        padY,
        width: Math.ceil(widest + padX * 2),
        height: Math.ceil(lines.length * lineHeight + padY * 2),
      }
    }
    let box = layout()
    const longest = Math.max(box.width, box.height)
    if (longest > LABEL_MAX_SIDE) {
      resolution *= LABEL_MAX_SIDE / longest
      box = layout()
    }

    const image = document.createElement('canvas')
    image.width = box.width
    image.height = box.height
    const context = image.getContext('2d')
    if (!context) return null
    if (spec.plate) {
      const radius = Math.min(box.height / 2, box.radius)
      if (spec.plateEdge && box.edge > 0) {
        context.fillStyle = spec.plateEdge.color
        context.beginPath()
        context.roundRect(0, 0, box.width, box.height, radius)
        context.fill()
      }
      context.fillStyle = spec.plate
      context.beginPath()
      context.roundRect(box.edge, box.edge, box.width - box.edge * 2, box.height - box.edge * 2, Math.max(0, radius - box.edge))
      context.fill()
    }
    context.font = labelFont(spec, box.fontPixels)
    context.fillStyle = spec.color
    context.textAlign = spec.align
    context.textBaseline = 'alphabetic'
    const x = spec.align === 'center' ? box.width / 2 : box.padX
    const inked = spec.inks ? lineStretches({ inks: spec.inks, color: spec.color }, box.lines) : null
    // The place of a stretch in the monospace font is reckoned as the room of the label is.
    const widthOf = (letters: string) => (mono ? measureMono(letters, box.fontPixels, spec.bold, false) : context.measureText(letters).width)
    box.lines.forEach((line, index) => {
      const middle = box.padY + (index + 0.5) * box.lineHeight
      const baseline = middle + (LABEL_CAP_HEIGHT * box.fontPixels) / 2
      const stretches = inked?.[index]
      if (!stretches) {
        context.fillText(line, x, baseline)
        return
      }
      writeStretches(context, stretches, spec.align === 'center' ? x - widthOf(line) / 2 : x, baseline, widthOf)
      context.fillStyle = spec.color
      context.textAlign = spec.align
    })
    return {
      image,
      width: box.width / resolution,
      height: box.height / resolution,
      padX: box.padX / resolution,
      padY: box.padY / resolution,
      textHeight: (box.lines.length * box.lineHeight) / resolution,
    }
  }
}

/* ------------------------------------------------------------------ marks */

/** A square picture that a mark shows. */
export type MarkPicture = TexImageSource & { width: number; height: number }

/**
 * The pictures of the marks at the corners of shapes: the mark of a state by its form, and the sign of a zone by
 * the id of its artwork. Null where there is none: nowhere to paint (no DOM), or a picture that has not come.
 */
export interface MarkPictures {
  form: (form: FormName) => MarkPicture | null
  sign: (artwork: string) => MarkPicture | null
}

/** The side of the picture of a sign, in pixels. */
const SIGN_PIXELS = 256

/**
 * Turns a mark as the stage's painter paints it, a white plate and a black form, into the two tones that
 * every file writes a mark in: the light plate and the ink. `pixels` are four numbers a pixel, changed in place.
 */
export function inFileTones(pixels: Uint8ClampedArray): void {
  const ink = parseHex(INK_DARK)
  const plate = parseHex(INK_LIGHT)
  for (let at = 0; at < pixels.length; at += 4) {
    const light = pixels[at] / 255
    pixels[at] = ink.r + (plate.r - ink.r) * light
    pixels[at + 1] = ink.g + (plate.g - ink.g) * light
    pixels[at + 2] = ink.b + (plate.b - ink.b) * light
  }
}

/** The mark of a form as a page paints it for a file: the stage's own cell, in the tones of a file. */
function paintedForm(form: FormName): HTMLCanvasElement | null {
  const image = document.createElement('canvas')
  image.width = CELL_PIXELS
  image.height = CELL_PIXELS
  const context = image.getContext('2d')
  if (!context) return null
  paintMark(context, FORMS[form], 0, 0)
  const cell = context.getImageData(0, 0, CELL_PIXELS, CELL_PIXELS)
  inFileTones(cell.data)
  context.putImageData(cell, 0, 0)
  return image
}

/** The picture of a sign as a page paints it for a file: its artwork whole in the middle of a square, exactly as its file draws it. */
async function paintedSign(artwork: string): Promise<HTMLCanvasElement | null> {
  const art = officialArtworkAtHand(artwork)
  const picture = art ? await decodedPicture(artDataUrl(art, { size: SIGN_PIXELS })) : null
  const image = document.createElement('canvas')
  image.width = SIGN_PIXELS
  image.height = SIGN_PIXELS
  const context = image.getContext('2d')
  if (!picture || !context) return null
  const scale = SIGN_PIXELS / Math.max(picture.naturalWidth, picture.naturalHeight, 1)
  const width = picture.naturalWidth * scale
  const height = picture.naturalHeight * scale
  context.drawImage(picture, (SIGN_PIXELS - width) / 2, (SIGN_PIXELS - height) / 2, width, height)
  return image
}

/**
 * The pictures of the marks as a page paints them. The sign of a zone is one only once its picture has come:
 * whoever writes the file waits for it first (`officialArtReady`), and no square stands in for it.
 */
async function paintedMarks(doc: ArchDocument): Promise<MarkPictures> {
  const signs = new Map<string, HTMLCanvasElement | null>()
  for (const node of Object.values(doc.nodes)) {
    for (const mark of marksOf(node)) {
      if (mark.role === 'sign' && !signs.has(mark.artwork)) signs.set(mark.artwork, await paintedSign(mark.artwork))
    }
  }
  return { form: paintedForm, sign: (artwork) => signs.get(artwork) ?? null }
}

/* ------------------------------------------------------------------ geometry helpers */

function scaled(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  return geometry.scale(GLB_SCALE, GLB_SCALE, GLB_SCALE)
}

/** A rectangle lying flat, facing up, its texture reading the way the diagram reads from above. */
function flatQuad(width: number, depth: number): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2)
}

function withoutUv(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  geometry.deleteAttribute('uv')
  return geometry
}

/** Whether a point of a path stands apart from the one before it: a tube takes no point twice. */
const apart = (point: THREE.Vector3, at: number, path: readonly THREE.Vector3[]): boolean => at === 0 || point.distanceToSquared(path[at - 1]) > 1e-8

/**
 * A closed tube of constant radius along a polyline (position and normal only).
 * The cross-section is carried along the path without twisting, so vertical risers and flat runs both stay clean.
 */
export function sweepTube(path: readonly THREE.Vector3[], radius: number, sides = TUBE_SIDES): THREE.BufferGeometry | null {
  const points = path.filter(apart)
  if (points.length < 2) return null

  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  const tangent = new THREE.Vector3()
  const previous = new THREE.Vector3()
  const normal = new THREE.Vector3()
  const binormal = new THREE.Vector3()
  const axis = new THREE.Vector3()
  const direction = new THREE.Vector3()

  const tangentAt = (i: number, target: THREE.Vector3) =>
    target.subVectors(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)]).normalize()

  tangentAt(0, tangent)
  // Any vector not parallel to the first tangent will do as a starting "up" for the cross-section.
  normal.set(0, 1, 0)
  if (Math.abs(tangent.y) > 0.9) normal.set(1, 0, 0)
  normal.crossVectors(normal, tangent).normalize()

  const ring = (centre: THREE.Vector3) => {
    binormal.crossVectors(tangent, normal)
    for (let j = 0; j < sides; j++) {
      const angle = (j / sides) * Math.PI * 2
      direction.copy(normal).multiplyScalar(Math.cos(angle)).addScaledVector(binormal, Math.sin(angle))
      positions.push(centre.x + direction.x * radius, centre.y + direction.y * radius, centre.z + direction.z * radius)
      normals.push(direction.x, direction.y, direction.z)
    }
  }
  const cap = (centre: THREE.Vector3, sign: 1 | -1) => {
    const first = positions.length / 3
    binormal.crossVectors(tangent, normal)
    positions.push(centre.x, centre.y, centre.z)
    normals.push(tangent.x * sign, tangent.y * sign, tangent.z * sign)
    for (let j = 0; j < sides; j++) {
      const angle = (j / sides) * Math.PI * 2
      direction.copy(normal).multiplyScalar(Math.cos(angle)).addScaledVector(binormal, Math.sin(angle))
      positions.push(centre.x + direction.x * radius, centre.y + direction.y * radius, centre.z + direction.z * radius)
      normals.push(tangent.x * sign, tangent.y * sign, tangent.z * sign)
    }
    for (let j = 0; j < sides; j++) {
      const a = first + 1 + j
      const b = first + 1 + ((j + 1) % sides)
      if (sign === 1) indices.push(first, a, b)
      else indices.push(first, b, a)
    }
  }

  cap(points[0], -1)
  const wall = positions.length / 3
  for (let i = 0; i < points.length; i++) {
    if (i > 0) {
      previous.copy(tangent)
      tangentAt(i, tangent)
      // Parallel transport: turn the cross-section by exactly the turn the path makes here.
      axis.crossVectors(previous, tangent)
      const sine = axis.length()
      if (sine > 1e-9) normal.applyAxisAngle(axis.divideScalar(sine), Math.atan2(sine, previous.dot(tangent)))
      normal.addScaledVector(tangent, -normal.dot(tangent)).normalize()
    }
    ring(points[i])
  }
  for (let i = 0; i + 1 < points.length; i++) {
    for (let j = 0; j < sides; j++) {
      const a = wall + i * sides + j
      const b = wall + i * sides + ((j + 1) % sides)
      const c = wall + (i + 1) * sides + ((j + 1) % sides)
      const d = wall + (i + 1) * sides + j
      indices.push(a, b, c, a, c, d)
    }
  }
  cap(points[points.length - 1], 1)

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setIndex(indices)
  return geometry
}

/** The stretch of a polyline between two distances along it. */
export function slicePath(points: readonly THREE.Vector3[], from: number, to: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = []
  let travelled = 0
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]
    const b = points[i + 1]
    const length = a.distanceTo(b)
    const start = travelled
    const end = travelled + length
    travelled = end
    if (length <= 0 || end < from) continue
    if (start > to) break
    if (out.length === 0) out.push(a.clone().lerp(b, Math.max(0, (from - start) / length)))
    out.push(a.clone().lerp(b, Math.min(1, (to - start) / length)))
  }
  return out
}

function pathLength(points: readonly THREE.Vector3[]): number {
  let total = 0
  for (let i = 0; i + 1 < points.length; i++) total += points[i].distanceTo(points[i + 1])
  return total
}

/* ------------------------------------------------------------------ the model */

/** A label as it was first painted: what every other label with the same words and look is made from. */
interface SharedLabel {
  geometry: THREE.BufferGeometry
  material: THREE.Material
  /** The materials of the same picture at a share of its strength, by the share: a title that its zone draws fainter. */
  fainter: Map<number, THREE.Material>
  width: number
  depth: number
  padX: number
  padY: number
  textHeight: number
}

/** The relief of an artwork shape, sorted by colour: one geometry and the material of each of its primitives. */
interface SharedRelief {
  geometry: THREE.BufferGeometry
  materials: THREE.Material[]
}

/** The squares of everything that shows one picture: they become one mesh. Null: there is no such picture. */
type MarkSquares = { name: string; picture: MarkPicture; squares: THREE.BufferGeometry[] } | null

interface Kit {
  doc: ArchDocument
  background: string
  paint: LabelPainter | null
  /** The pictures of the marks, where the model has them: they are left out with the text. */
  marks: MarkPictures | null
  /** The squares of the marks laid so far, by the picture they show. */
  squares: Map<string, MarkSquares>
  /** The height at which each layer stands, asked once a layer: a mark of every shape asks it. */
  heights: Map<string, number>
  images: ReadonlyMap<string, TexImageSource & { width: number; height: number }>
  /** One material for each colour, strength and sidedness. `bothSides`: for a see-through wall, which the stage draws from within as well. */
  solid: (color: string, opacity?: number, bothSides?: boolean) => THREE.MeshStandardMaterial
  /** One material for each strength, for every 3D model that brings its own colours: they are on the model's corners. */
  painted: (opacity: number) => THREE.MeshStandardMaterial
  /** One material for each strength, for every band of a Sankey that turns from one colour to another: the colours are on its corners, and it is seen from both sides. */
  turning: (opacity: number) => THREE.MeshStandardMaterial
  /** The 3D models that the page has in hand, by the shape that stands by each, and their geometries built for this file (glbModel.ts). */
  models: ModelsInHand
  modelGeometries: Map<string, THREE.BufferGeometry>
  /**
   * Bodies already built for this model, by the parts they were built from. The stage hands out the same parts
   * for the same kind, size and border width, so their identity says "these shapes look alike": such shapes
   * share one geometry, and the file holds it once. Null: a kind with nothing to draw.
   */
  bodies: Map<NodeParts, THREE.BufferGeometry | null>
  /** The same for artwork: by the stage's parts (one per picture, size and body colour), then by the shape's opacity. */
  reliefs: Map<ArtworkParts, Map<number, SharedRelief | null>>
  /** Labels already painted, by everything that decides how one looks. Null: nothing to show. */
  labels: Map<string, SharedLabel | null>
  /** Everything created along the way, so it can be freed once the file is written. */
  owned: Array<{ dispose: () => void }>
  /** The triangles of the lines of this file so far, reckoned before a line is made: one count for its connectors and loops (MAX_LINE_TRIANGLES). */
  lineTriangles: number
  /** What the same lines would take were every dashed or dotted one solid: it decides what the refusal says to change. */
  lineTrianglesIfSolid: number
  /** Whether a connector that means trust is its two tubes: false in the build that lays every one as its one line. */
  pairs: boolean
  /** The connectors laid as two tubes so far. */
  pairsLaid: number
}

function createKit(doc: ArchDocument, paint: LabelPainter | null, images: Kit['images'], models: ModelsInHand, marks: MarkPictures | null): Kit {
  const materials = new Map<string, THREE.MeshStandardMaterial>()
  const owned: Kit['owned'] = []
  /** One material a key, named as what it shows, at a strength of 0 to 1. */
  const matte = (key: string, name: string, opacity: number, look: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    const alpha = Math.max(0, Math.min(1, opacity))
    const known = `${key}|${alpha.toFixed(3)}`
    let material = materials.get(known)
    if (!material) {
      // Matte, like the stage: colours stay close to the ones that were picked under any viewer's lights.
      material = new THREE.MeshStandardMaterial({ ...look, roughness: 0.9, metalness: 0, transparent: alpha < 1, opacity: alpha })
      material.name = alpha < 1 ? `${name} ${Math.round(alpha * 100)}%` : name
      materials.set(known, material)
      owned.push(material)
    }
    return material
  }
  return {
    doc,
    background: backgroundOf(doc),
    paint,
    marks,
    squares: new Map(),
    heights: new Map(),
    images,
    bodies: new Map(),
    reliefs: new Map(),
    labels: new Map(),
    owned,
    lineTriangles: 0,
    lineTrianglesIfSolid: 0,
    pairs: true,
    pairsLaid: 0,
    solid: (color, opacity = 1, bothSides = false) => matte(`${color.toLowerCase()}|${bothSides}`, color, opacity, { color, side: bothSides ? THREE.DoubleSide : THREE.FrontSide }),
    painted: (opacity) => matte('corners', 'Model colours', opacity, { vertexColors: true }),
    turning: (opacity) => matte('turning', 'Band colours', opacity, { vertexColors: true, side: THREE.DoubleSide }),
    models,
    modelGeometries: new Map(),
  }
}

interface BuiltLabel {
  mesh: THREE.Mesh
  /** Size of the quad, and how far the text block is in from its edges, in world units. */
  width: number
  depth: number
  padX: number
  padY: number
  textHeight: number
}

/**
 * An unlit quad carrying a painted label, centred on the origin: lying flat and facing up, or standing and
 * facing south, painted at `share` of its strength. Null when there is nothing to show (no text, or nowhere to paint).
 */
function labelMesh(kit: Kit, spec: LabelSpec, name: string, standing = false, share = 1): BuiltLabel | null {
  if (!kit.paint) return null
  // Labels with the same words and the same look are one picture in the file, however many shapes carry them.
  const key = JSON.stringify([spec.text, spec.fontSize, spec.bold, spec.italic, spec.color, String(spec.maxWidth), spec.align, spec.plate, spec.plateEdge, spec.plateShape, standing, spec.font, spec.inks])
  let shared = kit.labels.get(key)
  if (shared === undefined) {
    const painted = kit.paint(spec)
    shared = null
    if (painted) {
      const texture = new THREE.CanvasTexture(painted.image)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.name = name
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true })
      material.name = name
      const geometry = scaled(standing ? new THREE.PlaneGeometry(painted.width, painted.height) : flatQuad(painted.width, painted.height))
      kit.owned.push(texture, material, geometry)
      shared = { geometry, material, fainter: new Map(), width: painted.width, depth: painted.height, padX: painted.padX, padY: painted.padY, textHeight: painted.textHeight }
    }
    kit.labels.set(key, shared)
  }
  if (!shared) return null
  const mesh = new THREE.Mesh(shared.geometry, labelPaint(kit, shared, share))
  mesh.name = name
  return { mesh, width: shared.width, depth: shared.depth, padX: shared.padX, padY: shared.padY, textHeight: shared.textHeight }
}

/** The paint of a label at a share of its strength: its one material at the whole, and for each other share one material more on the same picture. */
function labelPaint(kit: Kit, label: SharedLabel, share: number): THREE.Material {
  if (share === 1) return label.material
  let faint = label.fainter.get(share)
  if (!faint) {
    faint = label.material.clone()
    faint.opacity = share
    kit.owned.push(faint)
    label.fainter.set(share, faint)
  }
  return faint
}

function plainName(text: string, fallback: string): string {
  const name = text.replace(/\s+/g, ' ').trim()
  return name ? name.slice(0, 60) : fallback
}

function at(object: THREE.Object3D, x: number, y: number, z: number): void {
  object.position.set(x * GLB_SCALE, y * GLB_SCALE, z * GLB_SCALE)
}

/**
 * One geometry out of pieces that will each have a material of their own: a primitive for each, in the order
 * given. The pieces are used up. Null when there is nothing to draw.
 */
function mergeBody(kit: Kit, pieces: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (pieces.length === 0) return null
  const body = pieces.length === 1 ? pieces[0] : mergeGeometries(pieces, true)
  if (body !== pieces[0]) for (const piece of pieces) piece.dispose()
  if (!body) return null
  kit.owned.push(scaled(body))
  return body
}

function bodyMesh(body: THREE.BufferGeometry, materials: THREE.Material[], name: string): THREE.Mesh {
  const mesh = new THREE.Mesh(body, materials.length === 1 ? materials[0] : materials)
  mesh.name = `${name} shape`
  return mesh
}

function hasTriangles(geometry: THREE.BufferGeometry | null): geometry is THREE.BufferGeometry {
  return !!geometry && (geometry.getAttribute('position')?.count ?? 0) > 0
}

/** The body of a shape: one mesh whose primitives are the fill, the border and the details, as the stage paints them. */
function buildBody(kit: Kit, node: NodeItem, name: string): THREE.Mesh | null {
  // The corners as the stage hands them on: a radius where they are round, the kept pair where they are cut.
  const radius = cornerHanded(node.kind, node.size, node.style)
  // What a zone draws in the place of its wall, as the stage asks it: its dashes, its dots or its corner brackets.
  const frame = zoneFrame(node.kind, node.style)
  const parts = nodeParts(node.kind, node.size, Math.max(0, node.style.strokeWidth), ZONE_WALLS_USUAL, frame, undefined, radius)
  const stroke = resolveStroke(node, kit.background)
  // A material of the file is one colour: a fill that runs on the stage is its fill here, and whoever makes the export hears of it.
  if (fillRunForAFile(node)) tellLeftOut('run-one-colour', node.id)
  // Border and details keep their full strength on a see-through shape. A zone's are the line on its wall's top
  // and the wall itself, in the zone's own colour: see-through, at the stage's strengths (zoneWall.ts), the wall
  // from both sides as on the stage (a viewer that leaves out back faces would show a wall seen from within as gone).
  // A zone that says a dash has its dashes where the wall is, in the stage's paint, and no line; one that says
  // corner brackets has four low kerbs there, in the paint of the dashes, and the floor open between them.
  // The floor is as strong as the zone says it, and what stands round it is drawn at the share that the zone says
  // for its frame (model/zoneStrengths.ts): at a share of nought the zone is its floor alone.
  const zone = node.kind === 'zone'
  const { floor, frame: share } = zoneStrengths(node.kind, node.style)
  const dashes = frame ? zoneDashPaint(node.style.fill, floor, kit.background) : null
  const painted: Array<[THREE.BufferGeometry | null, THREE.Material]> = [[parts.fill, kit.solid(node.style.fill, floor)]]
  if (share > 0) {
    painted.push(
      [parts.rim, kit.solid(stroke, (zone ? ZONE_WALL.line : 1) * share)],
      [parts.trim, dashes ? kit.solid(dashes.color, dashes.strength * share, true) : zone ? kit.solid(node.style.fill, zoneWallStrength(node.style.opacity) * share, true) : kit.solid(stroke)],
    )
  }
  const present = painted.filter(([geometry]) => hasTriangles(geometry))
  // The bodies that shapes of the same parts share hold every piece: a floor alone is a body of its own.
  const shared = share > 0
  let body = shared ? kit.bodies.get(parts) : undefined
  if (body === undefined) {
    // Cached geometry belongs to the scene: the model is made from a copy. No material here has a texture, so
    // the copy leaves the texture coordinates behind.
    body = mergeBody(kit, present.map(([geometry]) => withoutUv((geometry as THREE.BufferGeometry).clone())))
    if (shared) kit.bodies.set(parts, body)
  }
  return body ? bodyMesh(body, present.map(([, material]) => material), name) : null
}

/* ------------------------------------------------------------------ artwork */

/**
 * On the stage, the outlines and marks of an artwork lie a hair above their slabs and a depth offset keeps
 * them in front. A file has no such offset, so here they lie this much higher (world units): clear of the
 * slab in any program, still far less than the step up to the next slab.
 */
const INK_LIFT = 0.25

/** The triangles collected for one material. */
interface Surface {
  positions: number[]
  normals: number[]
  indices: number[]
}

/**
 * The body of a shape made of artwork: its relief, exactly the geometry the stage draws (`artworkParts` in
 * geometry/shapes3d.ts). Every filled element of the picture is a slab standing on the shape's base, later
 * ones taller; outlines and marks are ink lying on the slabs; seen from above it is the picture itself.
 *
 * The stage keeps the colours in the geometry, a colour for each vertex. Programs differ in what they make of
 * vertex colours, and every one of them understands a material, so the triangles are sorted by colour instead:
 * one mesh with a primitive for each colour, in the model's ordinary shared materials. An element with an
 * opacity of its own gets a see-through material.
 */
function buildArtwork(kit: Kit, node: NodeItem, parts: ArtworkParts, name: string): THREE.Mesh | null {
  // The same picture at the same size, colour and opacity is the same relief: built once, used by every such shape.
  let byOpacity = kit.reliefs.get(parts)
  if (!byOpacity) kit.reliefs.set(parts, (byOpacity = new Map()))
  let relief = byOpacity.get(node.style.opacity)
  if (relief === undefined) {
    relief = sortRelief(kit, parts, node.style.opacity)
    byOpacity.set(node.style.opacity, relief)
  }
  return relief ? bodyMesh(relief.geometry, relief.materials, name) : null
}

function sortRelief(kit: Kit, parts: ArtworkParts, shapeOpacity: number): SharedRelief | null {
  const surfaces = new Map<THREE.Material, Surface>()
  const shade = new THREE.Color()
  const sort = (geometry: THREE.BufferGeometry | null, lift: number) => {
    const position = geometry?.getAttribute('position')
    const normal = geometry?.getAttribute('normal')
    const color = geometry?.getAttribute('color')
    if (!geometry || !position || !normal || !color) return
    const index = geometry.getIndex()
    const corner = (i: number) => (index ? index.getX(i) : i)
    // Where each vertex went. A vertex belongs to one element, so to one colour; one that does not is copied.
    const placed = new Map<number, { surface: Surface; at: number }>()
    for (let i = 0; i + 2 < (index ? index.count : position.count); i += 3) {
      // An element is one colour all over: the first corner speaks for the triangle.
      const first = corner(i)
      shade.setRGB(color.getX(first), color.getY(first), color.getZ(first))
      const opacity = color.itemSize === 4 ? color.getW(first) : 1
      const material = kit.solid(`#${shade.getHexString()}`, opacity * shapeOpacity)
      let surface = surfaces.get(material)
      if (!surface) {
        surface = { positions: [], normals: [], indices: [] }
        surfaces.set(material, surface)
      }
      for (let k = 0; k < 3; k++) {
        const vertex = corner(i + k)
        let spot = placed.get(vertex)
        if (!spot || spot.surface !== surface) {
          surface.positions.push(position.getX(vertex), position.getY(vertex) + lift, position.getZ(vertex))
          surface.normals.push(normal.getX(vertex), normal.getY(vertex), normal.getZ(vertex))
          spot = { surface, at: surface.positions.length / 3 - 1 }
          placed.set(vertex, spot)
        }
        surface.indices.push(spot.at)
      }
    }
  }
  sort(parts.solid, 0)
  sort(parts.ink, INK_LIFT)
  sort(parts.glass, 0)

  const pieces: THREE.BufferGeometry[] = []
  const materials: THREE.Material[] = []
  for (const [material, surface] of surfaces) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(surface.normals, 3))
    geometry.setIndex(surface.indices)
    pieces.push(geometry)
    materials.push(material)
  }
  const geometry = mergeBody(kit, pieces)
  return geometry ? { geometry, materials } : null
}

/** The picture of an image shape, lying on its slab: whole and at its own proportions, as on the stage. */
function buildPicture(kit: Kit, node: NodeItem, name: string): THREE.Mesh | null {
  const picture = node.kind === 'image' && node.imageSrc ? kit.images.get(node.imageSrc) : undefined
  if (!picture || !(picture.width > 0) || !(picture.height > 0)) return null
  const inset = topFaceInset(node.size) + 0.6
  const roomWidth = Math.max(1, node.size.width - inset * 2)
  const roomDepth = Math.max(1, node.size.depth - inset * 2)
  const aspect = picture.width / picture.height
  const depth = Math.min(roomDepth, roomWidth / aspect)
  const jpeg = /^data:image\/jpe?g/i.test(node.imageSrc ?? '')
  const texture = new THREE.Texture(picture)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  texture.name = `${name} picture`
  // Photographs stay JPEG in the file; everything else is written as PNG and may be see-through.
  if (jpeg) texture.userData.mimeType = 'image/jpeg'
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8, metalness: 0, transparent: !jpeg })
  material.name = `${name} picture`
  const geometry = scaled(flatQuad(depth * aspect, depth))
  kit.owned.push(texture, material, geometry)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = `${name} picture`
  at(mesh, 0, node.size.height + LIFT, 0)
  return mesh
}

/**
 * The tab under the title of a zone whose style lays the title on one: the plate that the one rule of the tab
 * answers (geometry/zoneTab.ts) for the `block` of the words as they were painted, a flat piece between the floor
 * and the words in the colour of the zone, as strong as its wall at the share of its frame. In a file the title
 * turns with its zone, and so does the plate: it is asked for the zone as it is sized. Null where the stage draws
 * no tab, and for a frame of nought.
 */
function tabPiece(kit: Kit, node: NodeItem, name: string, signSide: number, block: { width: number; height: number }): THREE.Mesh | null {
  const { size, style } = node
  const strength = zoneTabStrength(node.kind, style)
  const plate = strength > 0 && tabUnderTitle(node, size, signSide, block)
  if (!plate) return null
  const [outline] = flatten(plate)
  // Drawn standing and laid down, as a quad of a label is: up on the piece looks north.
  const piece = withoutUv(scaled(new THREE.ShapeGeometry(new THREE.Shape(outline.map((p) => new THREE.Vector2(p.x, -p.y)))).rotateX(-Math.PI / 2)))
  kit.owned.push(piece)
  const tab = new THREE.Mesh(piece, kit.solid(style.fill, strength))
  tab.name = `${name} tab`
  at(tab, 0, size.height + LIFT / 2, 0)
  return tab
}

/**
 * A shape's label, placed, wrapped and sized by the rules the stage uses (scene/nodes/labelLayout.ts).
 * `artwork` is the picture and relief of a shape made of artwork: its name is a caption below it, unless the
 * picture asks for the name on its face (`data-label="face"`), where the stage's `artFaceSpot` says it lies.
 * `signSide` is the side of the sign that stands before a title in the corner, 0 where there is none.
 */
function buildLabel(
  kit: Kit,
  node: NodeItem,
  name: string,
  artwork: { art: Artwork; parts: ArtworkParts } | null,
  signSide: number,
): THREE.Object3D[] {
  const words = labelWords(node)
  if (!kit.paint || words.trim() === '') return []
  const { kind, size, style } = node
  const { width, depth, height } = size
  const { fontSize, bold, italic } = style
  const face = artwork?.art.label === 'face' ? artFaceSpot(artwork.parts.relief, size, fontSize) : null
  // A name on the face of a picture is read against the picture's body, not against the diagram's background.
  const color = face && style.textColor === 'auto' ? inkFor(style.fill) : resolveTextColor(node, kit.background)
  const mono = monoNameWords(node) || null
  // In the monospace font the words keep their columns, stand upright and begin at one left edge, as on the stage.
  const text: Pick<LabelSpec, 'text' | 'bold' | 'italic' | 'color' | 'font'> =
    mono === null ? { text: words, bold, italic, color } : { text: mono, bold, italic: false, color, font: 'mono' }
  const align = mono === null ? 'center' : 'left'
  const labelName = `${name} label`
  const placement = kind === 'text' || face ? 'face' : KINDS[kind].labelPlacement
  /** The inks of the words on the colour that they lie on here, where the stage draws them in more than one. */
  const inksOn = (ground: string): Pick<LabelSpec, 'inks'> | null => {
    const inks = inksOf(node, color, ground)
    return inks ? { inks } : null
  }

  if (placement === 'below' && !captionFloats(node)) {
    const label = labelMesh(kit, { ...text, ...inksOn(kit.background), fontSize, maxWidth: captionWidth(size), align }, labelName)
    if (!label) return []
    at(label.mesh, 0, LIFT, depth / 2 + CAPTION_GAP - label.padY + label.depth / 2)
    return [label.mesh]
  }
  if (placement === 'corner') {
    const title = zoneTitle({ width, fontSize, radius: radiusDrawn(kind, size, style) }, signSide)
    // The title of a zone is painted at the share that the zone says for it; at nought the file has no label of the zone, and the tab is measured from the words all the same.
    const share = titleShareDrawn(kind, style)
    const label = labelMesh(kit, { ...text, ...inksOn(kit.background), fontSize, maxWidth: title.width, align: 'left' }, labelName, false, share)
    if (!label) return []
    at(
      label.mesh,
      -width / 2 + title.west - label.padX + label.width / 2,
      height + LIFT,
      -depth / 2 + title.north - label.padY + label.depth / 2,
    )
    const tab = tabPiece(kit, node, name, signSide, { width: label.width - 2 * label.padX, height: label.textHeight })
    const drawn = share > 0 ? [label.mesh] : []
    return tab ? [tab, ...drawn] : drawn
  }
  if (labelFloats(kit.doc, node) && kind !== 'text') {
    // "Face the camera" has no camera here: the tag stands above the shape and can be read from front and back.
    const edge = style.strokeWidth > 0 ? Math.max(1, Math.min(style.strokeWidth, 2)) * 0.6 : 0
    const spec: LabelSpec = {
      ...text,
      ...inksOn(style.fill),
      fontSize,
      maxWidth: floatingLabelWidth(size, fontSize),
      align,
      plate: style.fill,
      plateEdge: edge > 0 ? { color: resolveStroke(node, kit.background), width: edge } : undefined,
    }
    const front = labelMesh(kit, spec, labelName, true)
    if (!front) return []
    // Above the top of the body: for artwork that is the tallest slab of its relief.
    at(front.mesh, face?.x ?? 0, (face?.top ?? height) + FLOAT_GAP - front.padY + front.depth / 2, face?.z ?? 0)
    const back = new THREE.Mesh(front.mesh.geometry, front.mesh.material)
    back.name = `${labelName} (back)`
    back.position.copy(front.mesh.position)
    back.rotation.y = Math.PI
    return [front.mesh, back]
  }

  // On the top face (free text: on the sheet), shrunk to fit the room the shape leaves, never below 60%.
  const box = face ?? faceLabelBox(kind, size, fontSize)
  const inks = inksOn(kind === 'text' ? kit.background : style.fill)
  const paint = (scale: number) =>
    labelMesh(kit, { ...text, ...inks, fontSize: fontSize * scale, maxWidth: box.maxWidth, align }, labelName)
  let scale = fitScale(text.text, fontSize, box.maxWidth, box.maxHeight, fontVariant(bold, text.italic), text.font)
  let label = paint(scale)
  // The estimate does not know the real letter widths; when the painted text still comes out too tall, step down once more.
  if (label && Number.isFinite(box.maxHeight) && label.textHeight > box.maxHeight + 0.5 && scale > MIN_FIT + 1e-3) {
    scale = Math.max(MIN_FIT, scale * Math.min(0.96, box.maxHeight / label.textHeight))
    label = paint(scale)
  }
  if (!label) return []
  // On artwork the name rests on the slab under it, above that slab's own ink.
  if (face) at(label.mesh, face.x, face.y + INK_LIFT + LIFT, face.z)
  else at(label.mesh, 0, (kind === 'text' ? 0 : height) + LIFT, 0)
  return [label.mesh]
}

/** A solid stands at the scale the stage draws it, in the diagram's units: the file is in metres. */
function inMetres(solid: THREE.Mesh): THREE.Mesh {
  solid.scale.multiplyScalar(GLB_SCALE)
  return solid
}

/** How high a shape stands above the sheet of its layer. Overlapping shapes of the same height are stepped apart a hair, exactly as on the stage, so their tops never tie. */
function liftOf(kit: Kit, node: NodeItem): number {
  return node.lift + stackRank(kit.doc, node.id) * STACK_STEP
}

/** The height of a layer, asked of the drawing once for the whole file. */
function heightOf(kit: Kit, layerId: string): number {
  let height = kit.heights.get(layerId)
  if (height === undefined) {
    height = layerElevation(kit.doc, layerId)
    kit.heights.set(layerId, height)
  }
  return height
}

/**
 * Lays one square of a mark into the mesh of its picture: `side` wide, lying flat with its middle at x, y, z in
 * the own frame of the shape, and turned and lifted with the shape. False where there is no such picture.
 */
function laySquare(kit: Kit, node: NodeItem, key: string, name: string, picture: () => MarkPicture | null, side: number, x: number, y: number, z: number): boolean {
  let held = kit.squares.get(key)
  if (held === undefined) {
    const painted = picture()
    held = painted ? { name, picture: painted, squares: [] } : null
    kit.squares.set(key, held)
  }
  if (!held) return false
  const square = flatQuad(side, side).translate(x, y, z).rotateY(nodeRotationY(node))
  held.squares.push(square.translate(node.position.x, heightOf(kit, node.layerId) + liftOf(kit, node), node.position.z))
  return true
}

/**
 * Lays the marks that a file writes for a shape (`marksWritten`): the mark of its state where the stage seats
 * it, and the sign of a zone before its title. Answers the side of that sign, 0 where the zone wears none.
 * The names say the form and the sign in the app's own words, never the state as a person wrote it.
 */
function layMarks(kit: Kit, node: NodeItem, artwork: { parts: ArtworkParts } | null): number {
  const { marks } = kit
  if (!marks) return 0
  const { width, depth, height } = node.size
  let signSide = 0
  for (const mark of marksWritten(node, true)) {
    if (mark.role === 'state') {
      const art = artwork ? { footprint: nodeFootprint(node), top: Math.max(nodeStandingHeight(node), artwork.parts.height) } : null
      const seat = seatOnStage(mark.corner, node.kind, node.size, art)
      if (!(seat.room > 0)) continue
      const middleX = seat.x - (seat.towardX * seat.across) / 2
      const middleZ = seat.z - (seat.towardZ * seat.across) / 2
      // The plate is as wide as the seat says: its picture keeps a margin round it.
      laySquare(kit, node, `state ${mark.form}`, `State marks: ${mark.form}`, () => marks.form(mark.form), seat.across / PLATE_SHARE, middleX, seat.y, middleZ)
    } else {
      const side = zoneSignSide(node.style.fontSize * LINE_HEIGHT)
      const title = zoneTitle({ width, fontSize: node.style.fontSize, radius: radiusDrawn(node.kind, node.size, node.style) }, side)
      const laid = laySquare(kit, node, `sign ${mark.artwork}`, `Zone signs: ${mark.word}`, () => marks.sign(mark.artwork), side, -width / 2 + title.sign + side / 2, height + LIFT, -depth / 2 + title.north + side / 2)
      if (laid) signSide = side
    }
  }
  return signSide
}

/** The marks of the whole model: one mesh and one unlit material for everything that shows the same picture. Null: no shape wears one. */
function buildMarks(kit: Kit): THREE.Group | null {
  const group = new THREE.Group()
  group.name = 'Marks'
  for (const held of kit.squares.values()) {
    if (!held) continue
    const geometry = mergeGeometries(held.squares)
    for (const square of held.squares) square.dispose()
    if (!geometry) continue
    // Unlit: the squares need no normals.
    geometry.deleteAttribute('normal')
    const texture = new THREE.Texture(held.picture)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.needsUpdate = true
    texture.name = held.name
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true })
    material.name = held.name
    kit.owned.push(texture, material, scaled(geometry))
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = held.name
    group.add(mesh)
  }
  return group.children.length > 0 ? group : null
}

function buildNode(kit: Kit, node: NodeItem): THREE.Group {
  const name = plainName(labelWords(node), KINDS[node.kind].name)
  const group = new THREE.Group()
  group.name = name
  at(group, node.position.x, liftOf(kit, node), node.position.z)
  group.rotation.y = nodeRotationY(node)
  // A shape made of artwork is the relief of its picture, in the shape's own colour. One whose picture cannot
  // be found (a theme this copy of the app does not have) is the plain block of its footprint, as on the stage.
  // A material of the file is one colour: the picture comes without its runs, and whoever makes the export hears of it.
  const painted = node.kind === 'art' ? paintedArtwork(node, kit.background) : null
  const art = painted && pictureInOneColour(painted, node.style.fill, node.id, tellLeftOut)
  const artwork = art ? { art, parts: artworkParts(art, node.size, node.style.fill) } : null
  // A shape with a solid of its own is that solid: a figure of parts, and a 3D model that the page has in hand.
  const model = kit.models.get(node.id)
  const solid = solidMesh(node, name, kit.solid) ?? (model ? modelMesh(node, name, model, kit) : null)
  const body = solid ? inMetres(solid) : artwork ? buildArtwork(kit, node, artwork.parts, name) : kindHasBody(node.kind) ? buildBody(kit, node, name) : null
  if (body) group.add(body)
  const picture = buildPicture(kit, node, name)
  if (picture) group.add(picture)
  // (A shape without a name, or a model without text, has none: `add()` with nothing to add is an error to three.)
  for (const label of buildLabel(kit, node, name, artwork, layMarks(kit, node, artwork))) group.add(label)
  return group
}

const UP = new THREE.Vector3(0, 1, 0)

/**
 * An arrowhead (a cone flattened the way the stage flattens it), an end dot or a bar, in place. A bar lies against
 * the shape it touches (`node`) as on the stage (`barSeat`): along its outline where square to its line some of it
 * would be inside the shape, and across a dent the end stands in. The other ends face the way their line arrives.
 */
function headGeometry(head: HeadPlacement, node?: NodeItem): THREE.BufferGeometry {
  if (head.kind === 'dot') {
    return withoutUv(new THREE.SphereGeometry(head.length / 2, 16, 12)).translate(head.at.x, head.at.y, head.at.z)
  }
  const seat = node && head.kind === 'bar' ? barSeat(node, head.at, head.direction, head.width / 2, head.length) : null
  const facing = seat?.facing ?? head.direction
  const at = seat?.at ?? head.at
  const along = new THREE.Vector3(facing.x, facing.y, facing.z).normalize()
  // Across the line on the layer plane; any level direction will do for an arrow that stands on end.
  const across = new THREE.Vector3().crossVectors(along, UP)
  if (across.lengthSq() < 1e-8) across.set(1, 0, 0)
  across.normalize()
  const through = new THREE.Vector3().crossVectors(across, along)
  const place = new THREE.Matrix4()
    .makeBasis(across.multiplyScalar(head.width), along.clone().multiplyScalar(head.length), through.multiplyScalar(head.thickness))
    .setPosition(at.x - (along.x * head.length) / 2, at.y - (along.y * head.length) / 2, at.z - (along.z * head.length) / 2)
  // A unit cone: its tip half a unit up the axis, so the tip lands on `head.at`. A bar is a unit box set the
  // same way: the face that lies against the shape lands there.
  return withoutUv(head.kind === 'bar' ? new THREE.BoxGeometry(1, 1, 1) : new THREE.ConeGeometry(0.5, 1, HEAD_AROUND)).applyMatrix4(place)
}

/** The runs of a line that arrives as pairs of points: the pairs that follow on are joined. */
function runsOf(segments: readonly Vec3[]): THREE.Vector3[][] {
  const runs: THREE.Vector3[][] = []
  for (let i = 0; i + 1 < segments.length; i += 2) {
    const from = segments[i]
    const to = segments[i + 1]
    const run = runs[runs.length - 1]
    const last = run?.[run.length - 1]
    if (last && Math.abs(last.x - from.x) + Math.abs(last.y - from.y) + Math.abs(last.z - from.z) < 1e-6) {
      run.push(new THREE.Vector3(to.x, to.y, to.z))
    } else {
      runs.push([new THREE.Vector3(from.x, from.y, from.z), new THREE.Vector3(to.x, to.y, to.z)])
    }
  }
  return runs
}

/** The pattern of a line as its tubes are cut by it: null for a solid line and for a pattern of next to no length, which is drawn solid. */
const cutBy = (dash: DashPattern | null): DashPattern | null => (dash && dash.dash + dash.gap > 1e-6 ? dash : null)

/** The whole numbers from `first` to `last`, counted: none where there is none between them. */
const wholeNumbers = (first: number, last: number): number => (last >= first ? last - first + 1 : 0)

/**
 * The triangles that the tubes of one run are made of, reckoned in one walk of its points and never of its dashes,
 * so a run of any length is reckoned at once. A tube is a ring of corners at each of its points and two caps; a
 * dash is a tube of its two ends and of every point of the run that lies inside it; a bead is a ball. `travelled`:
 * how far the pattern has come before the run. Not finite where the run is too long to count.
 */
function runTriangles(run: readonly THREE.Vector3[], dash: DashPattern | null, travelled: number): number {
  const tube = (points: number): number => (points < 2 ? 0 : 2 * TUBE_SIDES * points)
  if (!dash) return tube(run.filter(apart).length)
  const period = dash.dash + dash.gap
  let length = 0
  let inside = 0
  for (let i = 1; i < run.length; i++) {
    const step = run[i].distanceTo(run[i - 1])
    length += step
    const into = (travelled + length) % period
    if (step > 0 && i + 1 < run.length && into > 0 && into < dash.dash) inside++
  }
  if (dash.round) {
    // A bead for every period whose middle lies on the run.
    const beads = wholeNumbers(Math.max(0, Math.ceil((travelled - dash.dash / 2) / period)), Math.floor((travelled + length - dash.dash / 2) / period))
    return beads * 2 * BEAD_AROUND * (BEAD_ROWS - 1)
  }
  // A dash for every period of which a piece lies on the run.
  const dashes = wholeNumbers(Math.max(0, Math.floor((travelled - dash.dash) / period) + 1), Math.ceil((travelled + length) / period) - 1)
  return dashes * tube(2) + inside * 2 * TUBE_SIDES
}

/** The triangles of the tubes of a line (`tubesAlong`), reckoned without making one. */
function runsTriangles(runs: readonly THREE.Vector3[][], dash: DashPattern | null, carried: boolean): number {
  let triangles = 0
  let travelled = 0
  for (const run of runs) {
    triangles += runTriangles(run, dash, travelled)
    if (carried) travelled += pathLength(run)
  }
  return triangles
}

/** The triangles that the tubes, dashes or beads of a line would be made of: what the bound of a file counts. */
export const lineTriangles = (segments: readonly Vec3[], dash: DashPattern | null, carried: boolean): number => runsTriangles(runsOf(segments), cutBy(dash), carried)

const withinBound = (triangles: number): boolean => triangles <= MAX_LINE_TRIANGLES

/**
 * What to change so that the lines fit, for the lines at hand. `ifSolid`: what they would take were every dashed
 * or dotted one solid. Within the bound that way, solid lines are the whole cure; past it there are too many
 * lines, and dashes and dots are named only where they bring more than the same lines would as tubes.
 */
function whatHelps(triangles: number, ifSolid: number): string {
  const solid = 'turn long dashed or dotted lines solid or make them shorter, the thin ones first'
  const fewer = 'export fewer lines: hide a layer or show only a selection'
  if (withinBound(ifSolid)) return solid
  return triangles > ifSolid ? `${solid}, and ${fewer}` : fewer
}

/**
 * What is said of lines that would be made of more triangles than a file takes, worded once and on one line; null
 * where they are within the bound. It names nothing of the drawing. `ifSolid`: the count of the same lines were
 * every dashed or dotted one solid.
 */
export function linesPastBound(triangles: number, ifSolid: number): string | null {
  if (withinBound(triangles)) return null
  const count = Number.isSafeInteger(triangles) ? `${triangles.toLocaleString('en-US')} small triangles` : 'more small triangles than can be counted'
  return `No 3D model was written: the lines of this drawing would be built from ${count} and the lines of a 3D model file may take ${MAX_LINE_TRIANGLES.toLocaleString('en-US')} at the most, so ${whatHelps(triangles, ifSolid)}.`
}

/**
 * The tubes of a line that arrives as pairs of points: the pairs that follow on are joined into runs, and each
 * run is one tube, or its dashes or beads where the line has a pattern. `carried`: the pattern is counted along
 * the whole line and carries on from one run to the next; else it begins anew where each run begins. The line is
 * added to the count of the file before a tube is made: once the count is past the bound no tube is made any more.
 */
function tubesAlong(kit: Kit, segments: readonly Vec3[], radius: number, pattern: DashPattern | null, carried: boolean): THREE.BufferGeometry[] {
  return tubesOfRuns(kit, runsOf(segments), radius, pattern, carried)
}

/** The tubes of the runs of a line (`tubesAlong`). `bead`: the radius of a bead of a dotted line, where it is not that of its pattern. */
function tubesOfRuns(kit: Kit, runs: readonly THREE.Vector3[][], radius: number, pattern: DashPattern | null, carried: boolean, bead?: number): THREE.BufferGeometry[] {
  const dash = cutBy(pattern)
  const ifSolid = runsTriangles(runs, null, carried)
  kit.lineTrianglesIfSolid += ifSolid
  kit.lineTriangles += dash ? runsTriangles(runs, dash, carried) : ifSolid
  if (!withinBound(kit.lineTriangles)) return []

  const pieces: THREE.BufferGeometry[] = []
  const tube = (path: THREE.Vector3[]) => {
    const swept = sweepTube(path, radius)
    if (swept) pieces.push(swept)
  }
  const period = dash ? dash.dash + dash.gap : 0
  let travelled = 0
  for (const run of runs) {
    const length = pathLength(run)
    if (!dash) {
      tube(run)
    } else {
      for (let k = Math.max(0, Math.floor((travelled - dash.dash) / period)); k * period - travelled < length; k++) {
        const from = k * period - travelled
        const to = from + dash.dash
        if (to <= 0) continue
        if (dash.round) {
          const centre = from + dash.dash / 2
          if (centre < 0 || centre > length) continue
          const at = slicePath(run, centre, centre)[0]
          if (at) pieces.push(withoutUv(new THREE.SphereGeometry(bead ?? Math.max(MIN_TUBE_RADIUS, dash.dash / 2), BEAD_AROUND, BEAD_ROWS)).translate(at.x, at.y, at.z))
        } else {
          tube(slicePath(run, Math.max(0, from), Math.min(length, to)))
        }
      }
    }
    if (carried) travelled += length
  }
  return pieces
}

/** The pieces of a line as one mesh of one colour, in metres. The pieces are used up. Null where there is none. */
function piecesMesh(kit: Kit, pieces: THREE.BufferGeometry[], color: string, name: string): THREE.Mesh | null {
  if (pieces.length === 0) return null
  const merged = pieces.length === 1 ? pieces[0] : mergeGeometries(pieces, false)
  if (!merged) return null
  if (merged !== pieces[0]) for (const piece of pieces) piece.dispose()
  kit.owned.push(scaled(merged))
  const mesh = new THREE.Mesh(merged, kit.solid(color))
  mesh.name = name
  return mesh
}

/** The end of a pair at an arrowhead: null at a dot, a bar and an end without a head, where the two lines end as the one line does. */
const pairEnd = (head: HeadPlacement | undefined, whole: number): PairEnd | null =>
  head?.kind === 'arrow' ? { tip: head.at, reach: pairReach(head, whole, HEAD_SHARE) } : null

/**
 * The line of a connector that means trust as its two tubes: each run of the line moved to either side, the two
 * as wide and as far apart as the pair of the stage, both ending inside an arrowhead where it is as wide as the
 * whole pair. The pattern of the line is laid on each of the two from its own beginning; a bead is as wide as
 * one of them. Null for every other connector, and where no pair is laid: no length is left of the line between
 * its ends, or a number of it is not finite. Such a connector is its one line.
 */
function pairTubes(kit: Kit, edge: EdgeItem, layout: ReturnType<typeof layoutEdge>, look: ReturnType<typeof edgeLook>): THREE.BufferGeometry[] | null {
  const pair = kit.pairs ? twoLines(edge, strokeWidth(edge.style.dash, look.width)) : null
  if (!pair) return null
  const { line, apart } = pairMeasure(pair)
  const first = edge.style.arrowStart === 'none' ? undefined : layout.heads[0]
  const last = edge.style.arrowEnd === 'none' ? undefined : layout.heads[layout.heads.length - 1]
  const sides: [THREE.Vector3[][], THREE.Vector3[][]] = [[], []]
  for (const run of pulledBack(runsOf(layout.segments), pairEnd(first, pair.whole), pairEnd(last, pair.whole))) {
    const two = pairInSpace(run, apart)
    if (!two) return null
    two.forEach((moved, side) => sides[side].push(moved.map(({ x, y, z }) => new THREE.Vector3(x, y, z))))
  }
  if (sides[0].length === 0) return null
  kit.pairsLaid++
  return sides.flatMap((runs) => tubesOfRuns(kit, runs, line / 2, layout.dash, true, line / 2))
}

/** The line of a connector as one mesh: its runs as tubes, cut into dashes or beads for the dashed styles, and its heads. Null where nothing of it is seen. */
function lineMesh(kit: Kit, edge: EdgeItem, layout: ReturnType<typeof layoutEdge>, look: ReturnType<typeof edgeLook>, name: string): THREE.Mesh | null {
  const radius = Math.max(MIN_TUBE_RADIUS, strokeWidth(edge.style.dash, look.width) / 2)
  // The pattern is counted along the visible line and carries on across the gap the label leaves, as on the stage.
  const pieces = pairTubes(kit, edge, layout, look) ?? tubesAlong(kit, layout.segments, radius, layout.dash, true)
  for (const head of layout.heads) pieces.push(headGeometry(head, kit.doc.nodes[(head.of?.end === 'source' ? edge.source : edge.target).nodeId]))
  // Like the stage, a faint connector is a paler colour rather than a see-through one: its pieces overlap.
  return piecesMesh(kit, pieces, look.line, `${name} line`)
}

const finitePoints = (points: readonly Vec3[]): boolean => points.every(({ x, y, z }) => Number.isFinite(x + y + z))

/**
 * One loop as the 3D view draws it at rest, with `trip` standing: a group of its name with its line (the arch or
 * the hops of the trip that stands and the arrowheads, in the colour of the loop) and its dashed line (the trip
 * that lies and its upright pieces, in the colour of its shadow), each where the stage draws something of it. The
 * dashes begin anew where each stretch begins, as on the stage. Null for a loop of which nothing is drawn or a
 * number is not finite. A loop of finite places may still be of any length: its lines are counted with all the
 * lines of the file, and its dashes are made only while the count is within the bound.
 */
function buildLoop(kit: Kit, loop: LoopToDraw, trip: LoopTrip): THREE.Group | null {
  const drawn = drawLoop({ ...loop, color: soundHomeLoopColor(loop.color) }, trip)
  const dashed = drawn.shadow?.pieces ?? []
  const heads = drawn.heads.every((head) => finitePoints([head.at, head.direction]) && Number.isFinite(head.length + head.width + head.thickness))
  if (!heads || !finitePoints(drawn.segments) || !finitePoints(dashed)) return null
  const called = (node: NodeItem): string => plainName(labelWords(node), 'Shape')
  const name = homeLoopName(called(loop.home), called(loop.end))
  const group = new THREE.Group()
  group.name = name
  const solid = tubesAlong(kit, drawn.segments, Math.max(MIN_TUBE_RADIUS, HOME_LOOP_LOOK.width / 2), null, false)
  for (const head of drawn.heads) solid.push(headGeometry(head))
  const line = piecesMesh(kit, solid, drawn.color, `${name} line`)
  if (line) group.add(line)
  const { width } = HOME_LOOP_SHADOW
  const dashes = { dash: SHADOW_DASHES.dash * width, gap: SHADOW_DASHES.gap * width, round: false }
  const under = drawn.shadow ? piecesMesh(kit, tubesAlong(kit, dashed, Math.max(MIN_TUBE_RADIUS, width / 2), dashes, false), drawn.shadow.color, `${name} dashed line`) : null
  if (under) group.add(under)
  return group.children.length > 0 ? group : null
}

/**
 * The loops of the file: those that the 3D view draws among the shapes that the file holds (`loopsToDraw` over
 * `layoutHomeLoops`, as the stage asks them), so a loop of which a shape is not in the file is left out and takes
 * no room among the others. The trip that stands is asked once for the file. Null where no loop is drawn.
 */
function buildLoops(kit: Kit, layers: readonly Layer[], isShown: (nodeId: ID) => boolean): THREE.Group | null {
  const inSight = new Set(layers.map((layer) => layer.id))
  const shown = new Set(Object.values(kit.doc.nodes).flatMap((node) => (inSight.has(node.layerId) && isShown(node.id) ? [node.id] : [])))
  const laid = layoutHomeLoops(kit.doc, { shown })
  if (laid.size === 0) return null
  const trip = archedTrip()
  const loops = new THREE.Group()
  loops.name = 'Loops'
  for (const loop of loopsToDraw(kit.doc, laid, 1, true)) {
    const built = buildLoop(kit, loop, trip)
    if (built) loops.add(built)
  }
  return loops.children.length > 0 ? loops : null
}

/** How high a way lies at the point of it that is nearest a place, as seen from above. */
function heightNear(way: readonly Vec3[], x: number, z: number): number {
  let height = 0
  let least = Infinity
  for (const point of way) {
    const away = (point.x - x) ** 2 + (point.z - z) ** 2
    if (away < least) {
      least = away
      height = point.y
    }
  }
  return height
}

/** The corners of a triangle in the order that faces up, as seen from above: (x, y, z) a corner in `points`. */
function facingUp(points: readonly number[], a: number, b: number, c: number): [number, number, number] {
  const turn = (points[b * 3 + 2] - points[a * 3 + 2]) * (points[c * 3] - points[a * 3]) - (points[b * 3] - points[a * 3]) * (points[c * 3 + 2] - points[a * 3 + 2])
  return turn < 0 ? [a, c, b] : [a, b, c]
}

/**
 * A band of a Sankey as one ribbon: the outline that the saved flat files hold of it (./flat/sankey.ts), filled
 * and facing up. Each closed outline runs along one long side and back along the other, so corner `i` of `n`
 * faces corner `n - 1 - i`, and each step along it is two triangles. The steps are those of the stage: a band or
 * a hairline is 96 triangles at the most (48 steps), a band of nought 256 (128 dots).
 *
 * Both corners of a step lie as high as `way`, the way of the connector of the band, lies at the middle between
 * them: a band within one layer is level, and a band between two layers reaches each bar at the height of that bar.
 *
 * A band wears its colour at the strength of the flat files and is seen from both sides. Where its two ends
 * differ each corner says its own colour, turned along the line between the middles of the ends.
 */
function ribbonMesh(kit: Kit, band: FlatBand, way: readonly Vec3[], name: string): THREE.Mesh | null {
  const points: number[] = []
  const corners: number[] = []
  for (const outline of flatten(band.path)) {
    const first = points.length / 3
    const last = first + outline.length - 1
    outline.forEach(({ x, y }, at) => {
      const facing = outline[outline.length - 1 - at]
      points.push(x, heightNear(way, (x + facing.x) / 2, (y + facing.y) / 2), y)
    })
    for (let step = 0; step + 1 < outline.length / 2; step++) {
      corners.push(...facingUp(points, first + step, last - step, first + step + 1), ...facingUp(points, last - step, last - step - 1, first + step + 1))
    }
  }
  if (corners.length === 0) return null
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setIndex(corners)
  geometry.computeVertexNormals()
  if (band.blend) {
    const [from, to] = [new THREE.Color(band.colour.from), new THREE.Color(band.colour.to)]
    const way = { x: band.to.x - band.from.x, y: band.to.y - band.from.y }
    const whole = way.x * way.x + way.y * way.y
    const colours: number[] = []
    for (let at = 0; at < points.length; at += 3) {
      const share = whole > 0 ? ((points[at] - band.from.x) * way.x + (points[at + 2] - band.from.y) * way.y) / whole : 0
      colours.push(...from.clone().lerp(to, Math.max(0, Math.min(1, share))).toArray())
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
  }
  kit.owned.push(scaled(geometry))
  const mesh = new THREE.Mesh(geometry, band.blend ? kit.turning(band.opacity) : kit.solid(band.colour.from, band.opacity, true))
  mesh.name = `${name} band`
  return mesh
}

/** Whether the label of a connector is painted in the monospace font, by the rule of the flat files. */
const saysMono = (edge: EdgeItem): boolean => lineInMono(edge, edge.label.trim())

/**
 * A connector: its line as a tube (cut into dashes or beads for the dashed styles), its arrowheads and its
 * label, laid out exactly as the stage lays them out. A band of a Sankey (`band`: what the saved flat files hold
 * of it) is its ribbon in the place of the line and the heads, at the heights of its way.
 */
function buildEdge(kit: Kit, edge: EdgeItem, route: RoutedEdge, sheets: readonly number[], band?: FlatBand): THREE.Group | null {
  const end = (nodeId: ID): string => plainName(kit.doc.nodes[nodeId] ? labelWords(kit.doc.nodes[nodeId]) : '', 'Shape')
  const name = `${end(edge.source.nodeId)} to ${end(edge.target.nodeId)}`
  const look = edgeLook(edge, kit.background, { selected: false, hovered: false })
  const { plate, noPlate } = edgeTextColors(edge, kit.background)

  // The label first: the line leaves a gap for its plate, which keeps its room where the connector says that none is drawn.
  const label = edge.label.trim()
    ? labelMesh(
        kit,
        {
          text: edge.label,
          fontSize: connectorTextSize(edge, kit.doc.settings),
          bold: false,
          italic: false,
          color: look.label,
          maxWidth: Infinity,
          align: 'center',
          plate: noPlate ? undefined : plate,
          plateShape: { padX: EDGE_LABEL.padX, padY: EDGE_LABEL.padY, radius: EDGE_LABEL.cornerRadius },
          ...(saysMono(edge) && { font: 'mono' as const }),
        },
        `${name} label`,
      )
    : null
  const layout = layoutEdge(route, edge.style, {
    sheets,
    label: label ? { halfWidth: label.width / 2, halfHeight: label.depth / 2 } : null,
  })

  const group = new THREE.Group()
  group.name = name
  const drawn = band ? ribbonMesh(kit, band, route.samples, name) : lineMesh(kit, edge, layout, look, name)
  if (drawn) group.add(drawn)
  if (label) {
    at(label.mesh, layout.labelAt.x, layout.labelAt.y, layout.labelAt.z)
    group.add(label.mesh)
  }
  return group.children.length > 0 ? group : null
}

/**
 * A layer's sheet: a thin pane of tinted glass under the layer's plane, with the layer's name on a tab at its
 * north-west corner. A layer that says an outline of its sheet has the pane cut by it, as the stage draws it; the
 * name hangs at the corner of the box of the sheet either way.
 */
function buildSheet(kit: Kit, layer: Layer, withName: boolean, ofOneSize: boolean): THREE.Object3D[] {
  const rect = ofOneSize ? stackSheet(kit.doc) : layerSheet(kit.doc, layer.id)
  const width = rect.maxX - rect.minX
  const depth = rect.maxZ - rect.minZ
  const out: THREE.Object3D[] = []

  const rim = sheetOutline(sheetShapeOf(layer), { minX: -width / 2, maxX: width / 2, minZ: -depth / 2, maxZ: depth / 2 })
  const geometry = scaled(rim ? paneCutBy(rim, SHEET_THICKNESS) : new THREE.BoxGeometry(width, SHEET_THICKNESS, depth))
  kit.owned.push(geometry)
  const sheet = new THREE.Mesh(geometry, kit.solid(layer.color, SHEET_OPACITY))
  sheet.name = `${layer.name} sheet`
  // Just under the layer plane, so shapes rest on it instead of sinking into it.
  at(sheet, (rect.minX + rect.maxX) / 2, -SHEET_THICKNESS / 2 - 0.5, (rect.minZ + rect.maxZ) / 2)
  out.push(sheet)

  if (withName) {
    const ink = inkFor(kit.background)
    const line = mix(layer.color, ink, isDark(kit.background) ? 0.12 : 0.22)
    const label = labelMesh(
      kit,
      {
        text: layer.name.trim() || 'Layer',
        fontSize: layerTextSize(kit.doc.settings),
        bold: true,
        italic: false,
        color: mix(ink, kit.background, 0.22),
        maxWidth: Math.max(120, width * 0.6),
        align: 'left',
        plate: mix(kit.background, line, 0.3),
      },
      `${layer.name} name`,
    )
    if (label) {
      // Like the tab of a folder: it sticks out past the sheet's north edge.
      at(label.mesh, rect.minX + label.width / 2, LIFT, rect.minZ - label.depth / 2)
      out.push(label.mesh)
    }
  }
  return out
}

/**
 * Builds the model as a three.js object: one group per visible layer holding its shapes (and sheet), plus a
 * group of connectors. Pure three.js: with no `paint` the model simply has no text, which is what runs in Node.
 * Meshes of shapes that look alike share their geometry: do not edit one in place.
 * `models`: the 3D models that the page has in hand (`modelsInHand`). A shape that stands by a model which is
 * not among them is the block of its base.
 * `marks`: the pictures of the marks. With none, and where labels are switched off, the model has no marks.
 */
/**
 * The bands of the Sankeys of a drawing as the saved flat files hold them (./flat/sankey.ts), by their ids, on
 * the page that the model shows: the shown shapes of the layers in sight, on the background of the drawing. Null
 * for a band that the flat files lay nowhere: one of its bars is not shown, or it lies where no file holds a place.
 */
function bandsInFile(doc: ArchDocument, layers: readonly Layer[], isShown: (nodeId: ID) => boolean): Map<ID, FlatBand | null> | null {
  const { bands } = sankeyMembers(doc)
  if (bands.size === 0) return null
  const inSight = new Set(layers.map((layer) => layer.id))
  const page = {
    shapes: new Map(Object.values(doc.nodes).flatMap((node) => (inSight.has(node.layerId) && isShown(node.id) ? [[node.id, node] as const] : []))),
    layers: new Map(layers.map((layer) => [layer.id, doc.layers.indexOf(layer)])),
    canvas: backgroundOf(doc),
    nameOf: (node: NodeItem) => plainName(labelWords(node), 'Shape'),
  }
  const laid = new Map(sankeyBandsOnPage(doc, page).bands.map(({ band }) => [band.id, band]))
  return new Map([...bands].map((id) => [id, laid.get(id) ?? null]))
}

/** Which shapes the file shows: all of them, or those that "Show only" leaves in sight. */
function shownBy(options: GlbOptions): (nodeId: ID) => boolean {
  const shown = options.shownNodeIds && options.shownNodeIds.length > 0 ? new Set(options.shownNodeIds) : null
  return (nodeId) => shown === null || shown.has(nodeId)
}

/** True where a shape or a connector that the file shows has its words painted in the monospace font. */
function paintsMonoWords(doc: ArchDocument, options: GlbOptions): boolean {
  const isShown = shownBy(options)
  const layers = new Set(doc.layers.filter((layer) => layer.visible).map((layer) => layer.id))
  return (
    Object.values(doc.nodes).some((node) => layers.has(node.layerId) && isShown(node.id) && labelWords(node).trim() !== '' && Boolean(monoNameWords(node))) ||
    visibleEdges(doc).some((edge) => isShown(edge.source.nodeId) && isShown(edge.target.nodeId) && saysMono(edge))
  )
}

export function buildModel(
  doc: ArchDocument,
  options: GlbOptions = {},
  paint: LabelPainter | null = null,
  images: Kit['images'] = new Map(),
  models: ModelsInHand = new Map(),
  marks: MarkPictures | null = null,
  /** False only in the second build of a drawing whose pairs pass the bound of the lines: every pair is its one line. */
  pairs = true,
): {
  root: THREE.Group
  /** The triangles that the lines of the model were reckoned at before they were made (MAX_LINE_TRIANGLES). */
  lineTriangles: number
  dispose: () => void
} {
  const withBase = options.base !== false
  const withText = options.labels !== false
  const kit = createKit(doc, withText ? paint : null, images, models, withText ? marks : null)
  kit.pairs = pairs
  const withSheets = options.sheets ?? doc.settings.showLayerPlanes
  // "Show only": what is out of sight on the stage is left out of the model. The sheets and the base keep the
  // size they have on the stage, which reads the whole diagram and not what is shown.
  const isShown = shownBy(options)
  const root = new THREE.Group()
  // The model is of the diagram that is open on the stage, so it carries that diagram's name.
  root.name = plainName(openDiagramName(doc), 'Diagram')

  const layers = doc.layers.filter((layer) => layer.visible)
  if (withBase && layers.length > 0) {
    const rect = stackSheet(doc)
    const lowest = Math.min(...layers.map((layer) => layerElevation(doc, layer.id)))
    const geometry = scaled(
      new THREE.BoxGeometry(rect.maxX - rect.minX + BASE_MARGIN * 2, BASE_THICKNESS, rect.maxZ - rect.minZ + BASE_MARGIN * 2),
    )
    kit.owned.push(geometry)
    const base = new THREE.Mesh(geometry, kit.solid(kit.background))
    base.name = 'Base'
    // The plate is one colour: a canvas that runs on the stage is its background here, and whoever makes the export hears of it.
    if (canvasRunForAFile(canvasOf(doc), kit.background)) tellLeftOut('run-one-colour', CANVAS_TOLD_AS)
    at(base, (rect.minX + rect.maxX) / 2, lowest - SHEET_THICKNESS - BASE_THICKNESS / 2 - 0.6, (rect.minZ + rect.maxZ) / 2)
    root.add(base)
  }

  for (const layer of layers) {
    const group = new THREE.Group()
    group.name = `Layer ${layer.name}`
    at(group, 0, layerElevation(doc, layer.id), 0)
    if (withSheets) for (const part of buildSheet(kit, layer, layers.length > 1 && nameTabsOnStage(), options.sheetsOfOneSize === true)) group.add(part)
    for (const node of Object.values(doc.nodes)) {
      if (node.layerId === layer.id && isShown(node.id)) group.add(buildNode(kit, node))
    }
    root.add(group)
  }

  const routes = exactRoutes(doc)
  const sheetHeights = layers.map((layer) => layerElevation(doc, layer.id))
  const ribbons = bandsInFile(doc, layers, isShown)
  const connectors = new THREE.Group()
  connectors.name = 'Connectors'
  for (const edge of visibleEdges(doc)) {
    if (!isShown(edge.source.nodeId) || !isShown(edge.target.nodeId)) continue
    const route = routes.get(edge.id)
    const band = ribbons?.get(edge.id)
    // A band that the flat files lay nowhere is laid nowhere here: no line stands for it.
    if (band === null) continue
    const built = route ? buildEdge(kit, edge, route, sheetHeights, band) : null
    if (built) connectors.add(built)
  }
  if (connectors.children.length > 0) root.add(connectors)
  const loops = buildLoops(kit, layers, isShown)
  if (loops) root.add(loops)
  const dispose = () => {
    for (const resource of kit.owned) resource.dispose()
  }
  // Every line is counted by now: lines past the bound were not made, and no file is made of the rest.
  const refusal = linesPastBound(kit.lineTriangles, kit.lineTrianglesIfSolid)
  if (refusal !== null) {
    dispose()
    // Two tubes count about twice: where a pair was counted, the same drawing with one line each is built in its
    // place, all of its pairs or none, and that build says what is written or refused.
    if (kit.pairsLaid > 0) return buildModel(doc, options, paint, images, models, marks, false)
    throw new Error(refusal)
  }
  const worn = buildMarks(kit)
  if (worn) root.add(worn)

  return { root, lineTriangles: kit.lineTriangles, dispose }
}

/**
 * The pictures that the model shows: those of the image shapes on its visible layers, of the shown shapes where
 * some are named. One that is not handed to a browser (src/art/imageText.ts) is left out like one that will not decode.
 */
export function picturesToLoad(doc: ArchDocument, shownNodeIds?: readonly ID[] | null): Set<string> {
  const sources = new Set<string>()
  const visible = new Set(doc.layers.filter((layer) => layer.visible).map((layer) => layer.id))
  const shown = shownNodeIds && shownNodeIds.length > 0 ? new Set(shownNodeIds) : null
  for (const node of Object.values(doc.nodes)) {
    if (node.kind !== 'image' || !visible.has(node.layerId) || (shown !== null && !shown.has(node.id))) continue
    // Asked last: a picture that is not handed on is said of the file, and the file was never to hold the others.
    const picture = drawnHere(node.imageSrc)
    if (picture) sources.add(picture)
  }
  return sources
}

/** The pictures of `picturesToLoad`, each decoded, by its address. */
export async function loadPictures(doc: ArchDocument, shownNodeIds?: readonly ID[] | null): Promise<Map<string, HTMLImageElement>> {
  const sources = [...picturesToLoad(doc, shownNodeIds)]
  // The place is asked first (src/art/drawn.ts): where a room stands apart an SVG picture is decoded from the one
  // drawing that a room made of it, no longer than a deck shows it. Asked together, the pictures that no room drew
  // yet are drawn in a row by one room.
  const shown = await Promise.all(sources.map((source) => drawnApart(source, SHARP_BOX)))
  const pictures = new Map<string, HTMLImageElement>()
  // The page reads each written picture on its own thread: one after the other, with its turn between two. A picture
  // that is left out or will not decode is left out; its slab and caption are still exported.
  for (const [at, source] of sources.entries()) {
    const address = shown[at]
    const picture = address === undefined ? null : await decodedPicture(address)
    if (picture) pictures.set(source, picture)
  }
  return pictures
}

/** A built model as a binary glTF file. The model is freed once the file is written. */
export async function writeGlb({ root, dispose }: ReturnType<typeof buildModel>): Promise<Blob> {
  try {
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js')
    const scene = new THREE.Scene()
    scene.name = root.name
    scene.add(root)
    const file = await new GLTFExporter().parseAsync(scene, { binary: true, trs: true, maxTextureSize: 2048 })
    if (!(file instanceof ArrayBuffer)) throw new Error('The 3D model could not be written.')
    return new Blob([file], { type: 'model/gltf-binary' })
  } finally {
    dispose()
  }
}

/** The diagram as a binary glTF file (`.glb`): shapes, labels, the marks of states and zones, connectors and, if wanted, layer sheets. */
export async function buildGlb(doc: ArchDocument, options: GlbOptions = {}): Promise<Blob> {
  const inBrowser = typeof document !== 'undefined'
  const withText = inBrowser && options.labels !== false
  if (withText) await loadLabelFonts()
  // A canvas never waits for a font: the two cuts of the monospace font are asked before a label is painted.
  // Their loader comes late, with a file that says such words: the small model of a diagram inside never asks it.
  if (withText && paintsMonoWords(doc, options)) await (await import('./glbMonoFonts')).loadMonoCanvasFonts()
  const pictures = inBrowser ? await loadPictures(doc, options.shownNodeIds) : new Map<string, HTMLImageElement>()
  const models = await modelsInHand(Object.values(doc.nodes), doc.files)
  const marks = withText ? await paintedMarks(doc) : null
  // The model has its words in the usual font whatever the brand of the drawing, so they are fitted in that.
  return writeGlb(measuredAs(IN_NO_BRAND, () => buildModel(doc, options, inBrowser ? createLabelPainter() : null, pictures, models, marks)))
}
