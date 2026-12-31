import { FIT_MARGIN } from '../geometry/fitMargin'
import { exactRoutes } from '../geometry/routing'
import { measuredAs, typeFor } from '../look/brandType'
import type { BrandType } from '../look/brandType'
import { nodeLabelPlacement } from '../model/defaults'
import { contentOf, diagramAsDocument, flattenToRoot } from '../model/diagrams'
import { footprintBounds, leastAndMost, nodeBaseY, rotateLocal } from '../model/geometry'
import { captionFloats, labelFloats } from '../model/labelFloats'
import { visibleEdges, visibleNodes } from '../model/layers'
import { documentAsDrawn } from '../model/linkedDiagram'
import { radiusDrawn } from '../model/radiusWord'
import type { ArchDocument, ID, NodeItem, Vec2, Vec3 } from '../model/types'
import { wordsAreAll } from '../model/wordsAreAll'
import { arcShare, cornersOnFace, isSmall, layOutNames, lineWidth, nameBlock, NAME_FLOOR, nameOrder, readableSize, seenAcross, sizeBehind, wordsOnTwoLines } from '../scene/names/nameRules'
import { captionWidth, cornerTitle, faceLabelBox, floatingLabelWidth, nameOnStage, standingSize } from '../scene/nodes/labelLayout'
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

/** How wide a line of a connector's label is drawn at a size of text. */
export const labelLineWidth = (line: string, size: number): number => lineWidth(line, size, fontVariant(false, false))

/** One name as the rules of the plates are asked for it, and as they rank it. */
type NameAsk = Parameters<typeof layOutNames>[0][number]
type NameRank = Parameters<typeof nameOrder>[0][number]
type Asked = NameRank & { ask: NameAsk }

/** The size of the picture `screenshot_diagram` and `superglass screenshot` take unless one is given. */
export const PICTURE_SIZE = { width: 1600, height: 1000 }
/** The largest side of the page that draws a picture, and of a picture that a sentence names. */
export const PICTURE_MOST = 4096
/** The least height of letters that can be read, in pixels. */
export { NAME_FLOOR }

/**
 * The corners of the names that lie under their shapes, as the frame of a picture counts them: with the line of
 * what a shape links to, which is the name of the file here (the page may know the diagram's own).
 */
export const cornersOfNames = (view: ArchDocument): Vec3[] =>
  measuredAs(view, () => visibleNodes(documentAsDrawn(view, null)).flatMap((node) => (nameOnStage(node)?.corners ?? []).map(({ x, z }) => ({ x, y: nodeBaseY(view, node), z }))))

/** No diagram of the workspace is known: the line of a link is then as long as it can be. */
const NONE_KNOWN: ReadonlyMap<string, string> = new Map()

/**
 * The corners of those names as a picture of `scale` pixels a unit draws them: with the line of what a shape
 * links to, as long as it can be, and no smaller than a name that can be read. The frame of the picture counts
 * neither the size nor a line longer than the file's name.
 */
export function cornersOfNamesDrawn(view: ArchDocument, scale: number): Vec3[] {
  const named = visibleNodes(documentAsDrawn(view, NONE_KNOWN))
  const names = measuredAs(view, () => named.map((node) => nameOnStage(node)))
  return named.flatMap((node, n) => {
    const name = names[n]
    if (!name) return []
    const grown = Math.max(1, NAME_FLOOR / (node.style.fontSize * scale))
    const y = nodeBaseY(view, node)
    const south = name.top + (name.bottom - name.top) * grown
    return [name.top, south].flatMap((z) => [-1, 1].map((side) => ({ x: name.middle.x + side * name.halfWidth * grown, y, z: name.middle.z + z })))
  })
}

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
export const smallNamesIn = (view: ArchDocument, picture: { width: number; height: number }): NodeItem[] => measuredAs(view, () => smallHere(view, picture))

function smallHere(view: ArchDocument, picture: { width: number; height: number }): NodeItem[] {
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
    const lines = wrapLines(displayText(node.label), room.maxWidth, (text) => lineWidth(text, drawnAt, variant, typeFor(node.style)))
    const block = nameBlock(lines.map((line) => lineWidth(line, size, variant, typeFor(node.style))), size)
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
  return tallOf(doc, faceNamedIn(doc, diagramId, framed))
}

const tallOf = (doc: ArchDocument, nodes: readonly NodeItem[]): NodeItem[] => measuredAs(doc, () => nodes.filter(tallOnPlate))

/** Whether the name of a shape, turned to face the camera, has more than one line on its plate. */
function tallOnPlate(node: NodeItem): boolean {
  const size = node.style.fontSize
  return wrapLines(displayText(node.label), floatingLabelWidth(node.size, size), (text) => lineWidth(text, size, fontVariant(node.style.bold, node.style.italic), typeFor(node.style))).length > 1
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

/** How many of the names written on shapes stand on plates: `3 of the 4 names written on their shapes stand on plates above them`. */
function standWords(standing: number, of: number): string {
  if (standing === of) return 'Names written on their shapes stand on plates above them'
  return `${standing} of the ${of} names written on their shapes ${standing === 1 ? 'stands on a plate above its shape' : 'stand on plates above them'}`
}

/** What the names written on shapes that do not stand do, before the words of a name under a picture shape; nothing where every one stands. */
function lieWords(lying: number): string {
  if (lying === 0) return ''
  return `${lying === 1 ? 'the other lies on its shape' : 'the others lie on their shapes'}, and `
}

/** One picture of a diagram, as far as its names go. */
export interface Pictured {
  /** The diagram it shows: null for the main one. */
  diagram: ID | null
  width: number
  height: number
  /** True for the flat view from above; false for the 3D view. */
  flat: boolean
  /**
   * In 3D: true where the names were asked turned to face the camera: a shape that says no label mode of its own
   * stands on a plate above its shape, whatever the drawing handed in says. False: the drawing handed in says it.
   * A shape that says its own label mode is drawn by that word either way.
   */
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
  const faces = faceNamedIn(flat, picture.diagram, picture.framed)
  const drawn = picture.facing ? { settings: { ...flat.settings, labelMode: 'billboard' as const } } : flat
  const standing = faces.filter((node) => labelFloats(drawn, node))
  if (standing.length === 0) return null
  const tall = tallOf(flat, standing)
  const view = opened(flat, picture.diagram)
  const lifted = view !== null && visibleNodes(view).some((node) => nodeLabelPlacement(node) === 'below' && captionFloats(node))
  const more = tall.length === 0 ? '' : `; ${tall.length === 1 ? '1 has' : `${tall.length} have`} more than one line and may lie over what stands behind: ${namesSaid(tall)}`
  const givesWay = showsTextOrNote(flat, picture.diagram) ? ` ${PLATES_GIVE_WAY}` : ''
  return `${standWords(standing.length, faces.length)} in this picture${more}; ${lieWords(faces.length - standing.length)}a name under a picture shape lies on its layer${lifted ? ' unless the shape says "labelMode": "billboard" for itself' : ''}.${givesWay} For names on the faces: "labels": "flat" or "view": "2d".`
}

/** A name as it lies in the 3D view: flat, on the top of its shape or on the sheet under it. */
export interface LyingName {
  node: NodeItem
  lies: 'face' | 'under'
  /** Its corners on the ground: north-west, north-east, south-east, south-west. */
  corners: readonly [Vec2, Vec2, Vec2, Vec2]
  /** The height it lies at. */
  y: number
  /** The size it is drawn at, in the drawing's units, and its lines. */
  drawnAt: number
  lines: string[]
  /** How wide each line is; absent where the font sets its lines from the left. */
  widths?: number[]
}

/** The names of the open diagram that lie flat in its 3D view. Not the title of a zone, a text, a name on a picture's own face, or a name that floats. */
export const lyingNames = (view: ArchDocument, baseOf: (node: NodeItem) => number): LyingName[] => measuredAs(view, () => lyingHere(view, baseOf))

function lyingHere(view: ArchDocument, baseOf: (node: NodeItem) => number): LyingName[] {
  return visibleNodes(view).flatMap((node): LyingName[] => {
    if (node.kind === 'zone' || node.kind === 'text' || node.label.trim() === '') return []
    const { fontSize, bold, italic, font } = node.style
    const variant = fontVariant(bold, italic)
    /** The widths of lines that stand in the middle of the name. */
    const widthsOf = (said: readonly string[], size: number): { widths?: number[] } => (font === 'mono' || said.length < 2 ? {} : { widths: said.map((line) => lineWidth(line, size, variant, typeFor(node.style))) })
    const lines = (width: number, size: number): string[] => wrapLines(displayText(node.label, font), width, (text) => lineWidth(text, size, variant, typeFor(node.style)))
    if (nodeLabelPlacement(node) === 'below') {
      if (captionFloats(node)) return []
      const name = nameOnStage(node)
      if (!name) return []
      const said = lines(captionWidth(standingSize(node)), fontSize)
      return [{ node, lies: 'under', corners: name.corners, y: baseOf(node), drawnAt: fontSize, lines: said, ...widthsOf(said, fontSize) }]
    }
    if (nodeLabelPlacement(node) !== 'face' || node.kind === 'art' || labelFloats(view, node)) return []
    const room = faceLabelBox(node.kind, standingSize(node), fontSize)
    const drawnAt = fontSize * fitScale(node.label, fontSize, room.maxWidth, room.maxHeight, variant)
    const said = lines(room.maxWidth, drawnAt)
    const block = nameBlock(said.map((line) => lineWidth(line, drawnAt, variant, typeFor(node.style))), drawnAt)
    const { x, z } = node.position
    return [{ node, lies: 'face', corners: cornersOnFace({ x, z }, block, room), y: baseOf(node) + node.size.height, drawnAt, lines: said, ...widthsOf(said, drawnAt) }]
  })
}

/** The title of a zone, as it lies in the zone's own corner. The app writes one that is too small on a plate as well, before the names of most shapes. */
export interface ZoneTitle {
  node: NodeItem
  /** Where its first row begins, on the ground, and the zone's corners: north-west, north-east, south-east, south-west. */
  begins: Vec2
  corners: Vec2[]
  lines: string[]
  /** True where it stands up and faces the camera. */
  floats: boolean
}

/** The titles of the zones of the open diagram. Not of a zone that opens a diagram: its title makes way for a mark, and whether it finds a place is the page's to say. */
export const zoneTitles = (view: ArchDocument): ZoneTitle[] =>
  measuredAs(view, () =>
    visibleNodes(view).flatMap((node): ZoneTitle[] => {
      if (node.kind !== 'zone' || node.label.trim() === '' || node.explodesTo) return []
      const { size, position, style } = node
      const stands = standingSize(node)
      const title = cornerTitle(stands, style.fontSize, 0, radiusDrawn(node.kind, stands, style))
      const [wide, deep] = [size.width / 2, size.depth / 2]
      const corners = [[-wide, -deep], [wide, -deep], [wide, deep], [-wide, deep]].map(([x, z]) => {
        const turned = rotateLocal(node, x, z)
        return { x: position.x + turned.x, z: position.z + turned.z }
      })
      const lines = wrapLines(displayText(node.label, style.font), title.width, (text) => lineWidth(text, style.fontSize, fontVariant(style.bold, style.italic), typeFor(style)))
      return [{ node, begins: { x: position.x + title.x, z: position.z + title.z }, corners, lines, floats: labelFloats(view, node) }]
    }),
  )

/** A place in a picture, y down. */
interface InPicture {
  x: number
  y: number
}

/** A lying name as a picture shows it: its middle, one unit further along its line and one unit up from it. */
export interface SeenName {
  lying: LyingName
  here: InPicture
  along: InPicture
  up: InPicture
  /** Its corners, going round. */
  corners: readonly InPicture[]
  /** How many connectors its shape has. */
  degree: number
}

/** The title of a zone as a picture shows it: where it begins, with how many pixels a unit of the drawing takes there, one unit further along it and one unit up from it, and the corners of its zone. */
export interface SeenTitle extends Omit<SeenName, 'lying' | 'here'> {
  title: ZoneTitle
  here: InPicture & { scale: number }
}

/** What the plates of a picture are laid out among: the shapes as they are seen, each with the corners of its body, the frame, the names that a shape in front hides, and the words of connectors, asked for only where a name looks for a place. */
export interface AmongPlates {
  shapes: ReadonlyArray<{ id: ID; box: InPicture & { width: number; height: number }; body: readonly InPicture[] }>
  /** Whether the first of two shapes stands on or in the other. */
  standsIn: (id: ID, other: ID) => boolean
  frame: { width: number; height: number }
  behind: ReadonlySet<ID>
  words: () => ReadonlyArray<InPicture & { width: number; height: number }>
  titles: readonly SeenTitle[]
  /** False in a picture that draws no plates, as every name of it was asked to lie. */
  plates: boolean
}

/** How tall one unit of letters that lie is seen, from where a place of theirs, one unit along their line and one unit up from it are seen. */
const acrossSeen = (here: InPicture, along: InPicture, up: InPicture): number => seenAcross({ x: along.x - here.x, y: along.y - here.y }, { x: up.x - here.x, y: up.y - here.y })

/** A name that is too small to read as it lies, with no plate that shows it, and how high its letters are, in pixels. */
export interface SmallName {
  node: NodeItem
  high: number
}

/** Letters from this height on, in pixels, can still be read; smaller ones are said, with what draws them as high as a name is drawn again. */
export const READ_FROM = 8

/** How far the size of a plate, in pixels, may differ on the page from what is reckoned here, with the place it stands at. */
const PLATE_NEAR = 3

/** Those of the names that cannot be read in a picture which is so many times as large as the stage that they were looked at on. */
export const tooSmall = (names: readonly SmallName[], times = 1): SmallName[] => names.filter(({ high }) => high * times < READ_FROM)

/** The names that no plate shows, and those of them that only the body of another shape keeps from one, each with that shape. */
export interface WithoutPlate {
  names: ReadonlySet<ID>
  keptOff: ReadonlyMap<ID, ID>
  /** Those that are drawn too small, but for the ones that a shape hides. */
  small: SmallName[]
  /** Those of them that find no plate either where the page frames the drawing by itself, and has a pixel or two more. Reckoned when it is asked. */
  surelySmall: () => SmallName[]
}

/**
 * The names that a 3D picture shows as they lie and in no other way: those that are large enough to read with no
 * shape before them, and of the small and the hidden ones those that find no free place beside their shape for the
 * plate that the app draws them on. Each step is the scene's own rule. What else stands on a stage (texts, titles,
 * signs, numbers) is not told here, so a plate may have less room than this says and never more.
 */
export function namesWithoutPlate(seen: readonly SeenName[], { shapes, standsIn, frame, behind, words, titles, plates }: AmongPlates, type?: BrandType): WithoutPlate {
  const boxes = new Map(shapes.map((shape) => [shape.id, shape.box]))
  const asDrawn: Array<readonly InPicture[]> = []
  const small: SmallName[] = []
  const asked = seen.flatMap(({ lying: { node, lies, drawnAt, lines }, here, along, up, corners, degree }, index) => {
    const own = drawnAt * acrossSeen(here, along, up)
    const shape = boxes.get(node.id)
    if (!shape) return []
    const hidden = behind.has(node.id)
    if (!hidden && !isSmall(own, drawnAt)) {
      asDrawn.push(corners)
      return []
    }
    if (!hidden) small.push({ node, high: own })
    const size = hidden ? sizeBehind(own, drawnAt) : readableSize(drawnAt)
    const variant = fontVariant(node.style.bold, node.style.italic)
    const widthOf = (line: string): number => lineWidth(line, size, variant, node.style.font === undefined ? type : undefined)
    // A label of three lines or more is named by its first line, and stays drawn itself.
    const rows = displayText(node.label, node.style.font).split('\n')
    const said = rows.length > 2 ? [rows[0]] : lines
    const onTwoLines = wordsOnTwoLines(said, lies, size, widthOf)
    const { width, height } = nameBlock(said.map(widthOf), size)
    const ask: NameAsk = { id: node.id, width, height, lies, shape, labelStays: rows.length > 2, ...(lies === 'under' && { top: here.y }), ...(hidden && { behind: true }), ...(onTwoLines && { onTwoLines }) }
    return [{ ...atRest(node, degree, index), ask }]
  })
  if (!plates) return { names: new Set(seen.map(({ lying }) => lying.node.id)), keptOff: new Map(), small, surelySmall: () => small }
  const asks = nameOrder<Asked>([...asked, ...titlesAsked(titles, asked.length, type)]).map(({ ask }) => ask)
  const stage = { frame, before: [], signs: [], tabs: [], lines: [], shapes, standsIn, asDrawn, words: asks.length > 0 ? words() : undefined }
  const { names, keptOff } = layOutNames(asks, stage)
  const without = small.filter(({ node }) => !names.has(node.id))
  const surelySmall = (): SmallName[] => {
    if (without.length === 0) return []
    const closer = layOutNames(asks.map((ask) => ({ ...ask, width: ask.width - PLATE_NEAR, height: ask.height - PLATE_NEAR / 2 })), stage).names
    return without.filter(({ node }) => !closer.has(node.id))
  }
  return { names: new Set(seen.map(({ lying }) => lying.node.id).filter((id) => !names.has(id))), keptOff, small: without, surelySmall }
}

/** The place in the order of a shape that nobody has in hand. */
const atRest = ({ id, kind, size }: NodeItem, degree: number, index: number): NameRank => ({ id, pointed: false, selected: false, lit: false, sign: null, ends: false, zone: kind === 'zone', degree, area: size.width * size.depth, index })

/** The titles that are too small to read, as the app asks for their plates. */
const titlesAsked = (titles: readonly SeenTitle[], from: number, type?: BrandType): Asked[] =>
  titles.flatMap(({ title: { node, lines, floats }, here, along, up, corners, degree }, at) => {
    const { fontSize, bold, italic, font } = node.style
    const across = acrossSeen(here, along, up)
    if (!isSmall(fontSize * (floats ? here.scale : across), fontSize)) return []
    const size = readableSize(fontSize)
    const { width, height } = nameBlock(lines.map((line) => lineWidth(line, size, fontVariant(bold, italic), font === undefined ? type : undefined)), size)
    const [xs, ys] = [leastAndMost(corners.map(({ x }) => x)), leastAndMost(corners.map(({ y }) => y))]
    const shape = { x: xs.least, y: ys.least, width: xs.most - xs.least, height: ys.most - ys.least }
    return [{ ...atRest(node, degree, from + at), ask: { id: node.id, width, height, lies: 'corner', shape, corners, arc: arcShare(radiusDrawn(node.kind, node.size, node.style), node.size.width, across) } }]
  })
