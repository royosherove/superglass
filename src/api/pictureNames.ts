import { standsIn } from '../geometry/behindBodies'
import { FIT_MARGIN } from '../geometry/fitMargin'
import { exactRoutes } from '../geometry/routing'
import { sankeyLaid } from '../geometry/sankeyLaid'
import { brandTypeOf, measuredAs, typeFor } from '../look/brandType'
import type { BrandType } from '../look/brandType'
import { nodeLabelPlacement } from '../model/defaults'
import { contentOf, diagramAsDocument, flattenToRoot } from '../model/diagrams'
import { basesOf, footprintBounds, leastAndMost, nodeBaseY, nodeStandingHeight, rotateLocal } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { captionFloats, labelFloats } from '../model/labelFloats'
import { visibleEdges, visibleNodes } from '../model/layers'
import { documentAsDrawn } from '../model/linkedDiagram'
import { radiusDrawn } from '../model/radiusWord'
import type { ArchDocument, ID, NodeItem, Vec2, Vec3 } from '../model/types'
import { sankeysOf } from '../model/sankey'
import { wordsAreAll } from '../model/wordsAreAll'
import { arcShare, cornersOnFace, isSmall, layOutNames, lineWidth, nameBlock, NAME_FLOOR, nameOrder, rankAtRest, readableSize, seenAcross, sizeBehind, wordsOnTwoLines } from '../scene/names/nameRules'
import { notesStoodOn, standingBlock, textAndNoteBoxes, wordsSeen, wordsStanding } from '../scene/names/textsAndNotes'
import { captionWidth, cornerTitle, faceLabelBox, floatingLabelWidth, LABEL_LIFT, nameBox, nameOnStage, standingSize, standsUp } from '../scene/nodes/labelLayout'
import { displayText, wrapLines } from '../scene/nodes/labelText'
import { fitScale, fontVariant, layoutText } from '../scene/nodes/textFit'
import { barWords } from '../scene/sankey/labelPlace'
import { shrink, SLACK } from './checkShared'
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
export { NAME_FLOOR, rankAtRest }

/**
 * The corners of the names that lie under their shapes, as the frame of a picture counts them: with the line of
 * what a shape links to, which is the name of the file here (the page may know the diagram's own).
 */
export const cornersOfNames = (view: ArchDocument): Vec3[] =>
  measuredAs(view, () => visibleNodes(documentAsDrawn(view, null)).flatMap((node) => (nameOnStage(node)?.corners ?? []).map(({ x, z }) => ({ x, y: nodeBaseY(view, node), z }))))

/**
 * The corners of the words that stand beside the bars of the Sankeys, as the frame of a picture counts them: they lie
 * level past the outer bars. Words that find no room in their column are not drawn. `shown`: the bars that are on the
 * stage, where others are out of sight.
 */
export const cornersOfBarWords = (view: ArchDocument, shown: ReadonlySet<ID> | null = null): Vec3[] =>
  measuredAs(view, () =>
    sankeysOf(view)
      .flatMap(({ id }) => barWords(view, id))
      .filter(({ id, fits }) => fits && (!shown || shown.has(id)))
      .flatMap(({ box: { min, max } }) => [min.x, max.x].flatMap((x) => [min.z, max.z].map((z) => ({ x, y: min.y, z })))),
  )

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

/** How many pixels a unit of the diagram takes in a flat picture of the whole of it, at the most, and what stands in the middle of that picture. */
function flatFrame(view: ArchDocument, picture: { width: number; height: number }): { scale: number; middle: Vec2 } | null {
  const inFrame = visibleNodes(view)
  if (inFrame.length === 0) return null
  const bounds = inFrame.map(footprintBounds)
  // A fitted picture frames the corner points of the connectors and the words beside bars with the shapes (`src/export/capture.ts`): a way round widens it.
  const routes = exactRoutes(view)
  const corners: Vec3[] = [...visibleEdges(view).flatMap((edge) => routes.get(edge.id)?.points ?? []), ...cornersOfBarWords(view)]
  const xs = [...bounds.flatMap((r) => [r.minX, r.maxX]), ...corners.map((corner) => corner.x)]
  const zs = [...bounds.flatMap((r) => [r.minZ, r.maxZ]), ...corners.map((corner) => corner.z)]
  const [across, deep] = [xs, zs].map(leastAndMost)
  return {
    scale: (1 - FIT_MARGIN) * Math.min(picture.width / Math.max(across.most - across.least, 1), picture.height / Math.max(deep.most - deep.least, 1)),
    middle: { x: (across.least + across.most) / 2, z: (deep.least + deep.most) / 2 },
  }
}

function smallHere(view: ArchDocument, picture: { width: number; height: number }): NodeItem[] {
  const framed = flatFrame(view, picture)
  if (!framed) return []
  const { scale } = framed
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

/**
 * Those of `small` (`smallNamesIn` of the same picture) that the flat picture does not draw again: there is no free
 * place for them beside their shapes. The plates are laid out by the scene's own rule at the scale that is a bound,
 * among the shapes, the titles of zones and the other small names. What else stands on the stage is not told here, so
 * a picture may leave more of them small and hardly fewer.
 */
export const leftSmallIn = (view: ArchDocument, picture: { width: number; height: number }, small: readonly NodeItem[]): NodeItem[] => measuredAs(view, () => leftSmallHere(view, picture, small))

function leftSmallHere(view: ArchDocument, picture: { width: number; height: number }, small: readonly NodeItem[]): NodeItem[] {
  const framed = small.length > 0 ? flatFrame(view, picture) : null
  if (!framed) return []
  const { scale, middle } = framed
  const seen = ({ x, z }: Vec2): InPicture => ({ x: picture.width / 2 + (x - middle.x) * scale, y: picture.height / 2 + (z - middle.z) * scale })
  /** A place of a name, and one unit further along its line and up from it. */
  const around = ({ x, z }: Vec2): Pick<SeenName, 'here' | 'along' | 'up'> => ({ here: seen({ x, z }), along: seen({ x: x + 1, z }), up: seen({ x, z: z - 1 }) })
  const baseOf = basesOf(view)
  const names = lyingHere(view, baseOf).map((lying): SeenName => {
    const [nw, , se] = lying.corners
    return { lying, ...around({ x: (nw.x + se.x) / 2, z: (nw.z + se.z) / 2 }), corners: lying.corners.map(seen) }
  })
  const titles = zoneTitles(view).map((title): SeenTitle => {
    const { here, ...ways } = around(title.begins)
    return { title, ...ways, here: { ...here, scale }, corners: title.corners.map(seen) }
  })
  const shapes = visibleNodes(view).flatMap((node) => {
    if (node.kind === 'zone' || node.kind === 'text') return []
    const { minX, maxX, minZ, maxZ } = footprintBounds(node)
    const body = [{ x: minX, z: minZ }, { x: maxX, z: minZ }, { x: maxX, z: maxZ }, { x: minX, z: maxZ }].map(seen)
    return [{ id: node.id, body, box: { ...body[0], width: (maxX - minX) * scale, height: (maxZ - minZ) * scale } }]
  })
  const stands = (id: ID, other: ID): boolean => standsIn(view.nodes[id], baseOf(view.nodes[id]), view.nodes[other], baseOf(view.nodes[other]))
  const { small: unread } = namesWithoutPlate(names, { shapes, nodes: view.nodes, wordsStand: new Map(), rankOf: rankAtRest(view), standsIn: stands, frame: picture, behind: new Set(), titles, standing: [], layerNames: [], plates: true }, brandTypeOf(view.settings))
  const left = new Set(unread.map(({ node }) => node.id))
  return small.filter(({ id }) => left.has(id))
}

/**
 * `at least 42 names are under 11 px: they are drawn again beside their shapes, wider than them.` ("At least": the
 * scale is a bound, see `smallNames`.) `left`: how many of them are not drawn again (`leftSmallIn`).
 */
export function smallWords(count: number, left = 0): string {
  if (left > 0) {
    const under = `at least ${count} ${count === 1 ? 'name is' : 'names are'} under ${NAME_FLOOR} px`
    if (left >= count) return count === 1 ? `${under}: it finds no room beside its shape and stays that small.` : `${under}: they find no room beside their shapes and stay that small.`
    return `${under}: they are drawn again beside their shapes, wider than them, but at least ${left} ${left === 1 ? 'finds no room there and stays' : 'find no room there and stay'} that small.`
  }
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

/** One 3D picture of a diagram, as far as its names go. */
export interface Pictured {
  /** The diagram it shows: null for the main one. */
  diagram: ID | null
  /**
   * True where the names were asked turned to face the camera: a shape that says no label mode of its own
   * stands on a plate above its shape, whatever the drawing handed in says. False: the drawing handed in says it.
   * A shape that says its own label mode is drawn by that word either way.
   */
  facing: boolean
  /** The shapes it closes in on; absent for a picture of the whole diagram. */
  framed?: (node: NodeItem) => boolean
}

/**
 * What ONE 3D picture does to the names of the diagram it shows, for whoever is handed the picture: a sentence,
 * or null where the names are on the faces of their shapes. It is no finding of the check, which is of the
 * drawing as the document draws it.
 */
export function pictureNames(doc: ArchDocument, picture: Pictured): string | null {
  const flat = flattenToRoot(doc)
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

/** What of the flat view a shape takes for itself: its footprint, and under it the room of the name that is written there. */
export function roomsOf(node: NodeItem): Rect2[] {
  const under = nameOnStage(node)
  const own = shrink(footprintBounds(node), SLACK)
  return under ? [own, nameBox(under)] : [own]
}

/** How far the name written under a shape reaches past the shape, down the flat view; 0 where none is written there. */
export function nameReach(node: NodeItem): number {
  const under = nameOnStage(node)
  return under ? Math.max(0, nameBox(under).maxZ - footprintBounds(node).maxZ) : 0
}

/** The widths of the lines of a name that stand in the middle of it. */
function widthsOf({ style }: NodeItem, lines: readonly string[], size: number): { widths?: number[] } {
  return style.font === 'mono' || lines.length < 2 ? {} : { widths: lines.map((line) => lineWidth(line, size, fontVariant(style.bold, style.italic), typeFor(style))) }
}

/** The lines of the name of a shape in a room of this width. */
function linesOf({ label, style }: NodeItem, width: number, size: number): string[] {
  return wrapLines(displayText(label, style.font), width, (text) => lineWidth(text, size, fontVariant(style.bold, style.italic), typeFor(style)))
}

/** The name that is written under a shape, as it lies on the ground at the height `y`; null where the shape has none there. */
export function nameUnder(node: NodeItem, y: number): LyingName | null {
  const name = nameOnStage(node)
  if (!name) return null
  const { fontSize } = node.style
  const lines = linesOf(node, captionWidth(standingSize(node)), fontSize)
  return { node, lies: 'under', corners: name.corners, y, drawnAt: fontSize, lines, ...widthsOf(node, lines, fontSize) }
}

function lyingHere(view: ArchDocument, baseOf: (node: NodeItem) => number): LyingName[] {
  return visibleNodes(view).flatMap((node): LyingName[] => {
    if (node.kind === 'zone' || node.kind === 'text' || node.label.trim() === '') return []
    const { fontSize, bold, italic } = node.style
    const variant = fontVariant(bold, italic)
    if (nodeLabelPlacement(node) === 'below') {
      const under = captionFloats(node) ? null : nameUnder(node, baseOf(node))
      return under ? [under] : []
    }
    if (nodeLabelPlacement(node) !== 'face' || node.kind === 'art' || labelFloats(view, node)) return []
    const room = faceLabelBox(node.kind, standingSize(node), fontSize)
    const drawnAt = fontSize * fitScale(node.label, fontSize, room.maxWidth, room.maxHeight, variant)
    const said = linesOf(node, room.maxWidth, drawnAt)
    const block = nameBlock(said.map((line) => lineWidth(line, drawnAt, variant, typeFor(node.style))), drawnAt)
    const { x, z } = node.position
    return [{ node, lies: 'face', corners: cornersOnFace({ x, z }, block, room), y: baseOf(node) + node.size.height, drawnAt, lines: said, ...widthsOf(node, said, drawnAt) }]
  })
}

/** A name of the face of its shape that stands on a tag over it and faces the camera. */
export interface StandingName extends Pick<LyingName, 'node' | 'drawnAt' | 'lines'> {
  /** The top of its shape, whose middle its size is taken at. */
  at: Vec3
}

/** The names of the open diagram that stand up and face the camera, whatever height it looks from. */
export const namesOnTags = (view: ArchDocument, baseOf: (node: NodeItem) => number): StandingName[] =>
  measuredAs(view, () =>
    visibleNodes(view).flatMap((node): StandingName[] => {
      if (node.kind === 'zone' || wordsAreAll(node) || node.label.trim() === '' || nodeLabelPlacement(node) !== 'face' || !labelFloats(view, node)) return []
      const { fontSize, bold, italic, font } = node.style
      const variant = fontVariant(bold, italic)
      const lines = wrapLines(displayText(node.label, font), faceLabelBox(node.kind, standingSize(node), fontSize).maxWidth, (text) => lineWidth(text, fontSize, variant, typeFor(node.style)))
      return [{ node, at: { x: node.position.x, y: baseOf(node) + node.size.height, z: node.position.z }, drawnAt: fontSize, lines }]
    }),
  )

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
}

/** A standing name as a picture shows it: where the size of its letters is taken, with how many pixels a unit of the drawing takes there. */
export interface SeenStanding {
  standing: StandingName
  here: InPicture & { scale: number }
}

/** The title of a zone as a picture shows it: where it begins, with how many pixels a unit of the drawing takes there, one unit further along it and one unit up from it, and the corners of its zone. */
export interface SeenTitle extends Omit<SeenName, 'lying' | 'here'> {
  title: ZoneTitle
  here: InPicture & { scale: number }
}

/** What the plates of a picture are laid out among: the shapes as they are seen, each with the corners of its body, the frame, the names that a shape in front hides, and the words of connectors, asked for only where a name looks for a place. */
export interface AmongPlates {
  shapes: ReadonlyArray<{ id: ID; box: InPicture & { width: number; height: number }; body?: readonly InPicture[] }>
  /** The place of a shape in the order that the names come in. */
  rankOf: (node: NodeItem) => NameRank
  /** Whether the first of two shapes stands on or in the other. */
  standsIn: (id: ID, other: ID) => boolean
  frame: { width: number; height: number }
  behind: ReadonlySet<ID>
  /** Left out in the flat view, where no name keeps off them. */
  words?: () => ReadonlyArray<InPicture & { width: number; height: number }>
  titles: readonly SeenTitle[]
  /** The names that stand on a tag over their shape. One that is too small there is asked like one that lies, and is on no tag while a plate shows it. */
  standing: readonly SeenStanding[]
  /** The names of the layers, each by the corners of its plate: no plate of a shape lies on them. */
  layerNames: ReadonlyArray<readonly InPicture[]>
  nodes: ArchDocument['nodes']
  /** The words of the texts and notes that stand up out of their shape, as they are seen. */
  wordsStand: ReturnType<typeof wordsStandingSeen>
  /** False in a picture that draws no plates, as every name of it was asked to lie. */
  plates: boolean
}

/** How tall one unit of letters that lie is seen, from where a place of theirs, one unit along their line and one unit up from it are seen. */
const acrossSeen = (here: InPicture, along: InPicture, up: InPicture): number => seenAcross({ x: along.x - here.x, y: along.y - here.y }, { x: up.x - here.x, y: up.y - here.y })

/** A name that is too small to read as it lies, with no plate that shows it, and how high its letters are, in pixels. */
export interface SmallName {
  node: NodeItem
  high: number
  /** The shape that stands before a part of its letters: a larger picture shows them larger, and no more of them. */
  cutBy?: NodeItem
}

/** A browser sets letters closer in pairs than their own widths say ("Ta", "Wo"): so wide are its lines, on average, of what the widths add up to. */
const SET = 0.978

/** Letters from this height on, in pixels, can still be read; smaller ones are said, with what draws them as high as a name is drawn again. */
export const READ_FROM = 8

/** Those of the names that cannot be read in a picture which is so many times as large as the stage that they were looked at on. */
export const tooSmall = (names: readonly SmallName[], times = 1): SmallName[] => names.filter(({ high }) => high * times < READ_FROM)

/** The names that no plate shows, and those of them that only the body of another shape keeps from one, each with that shape. */
export interface WithoutPlate {
  names: ReadonlySet<ID>
  keptOff: ReadonlyMap<ID, ID>
  /** Those that are drawn too small, but for the ones that a shape hides. */
  small: SmallName[]
}

/** The words of the texts and the notes that stand up and face the eye, each by the box that they take in the picture: a name never lies on them. */
export function wordsStandingSeen(view: ArchDocument, shown: readonly NodeItem[], baseOf: (node: NodeItem) => number, seen: (at: Vec3) => (InPicture & { scale: number }) | null): ReadonlyMap<ID, ReturnType<typeof wordsSeen>> {
  const boxes = new Map<ID, ReturnType<typeof wordsSeen>>()
  for (const node of shown) {
    const block = wordsStanding(node, { low: false, in3d: true, floats: labelFloats(view, node) })
    const foot = block && seen({ x: node.position.x, y: baseOf(node) + block.foot, z: node.position.z })
    if (foot) boxes.set(node.id, wordsSeen(block, foot, foot.scale))
  }
  return boxes
}

/**
 * The names that a 3D picture shows as they lie and in no other way: those that are large enough to read with no
 * shape before them, and of the small and the hidden ones those that find no free place beside their shape for the
 * plate that the app draws them on. Each step is the scene's own rule. Texts, notes and titles count; the signs, the
 * tabs of zones and the numbers of a run are not told here, so a plate may have less room than this says.
 */
export function namesWithoutPlate(seen: readonly SeenName[], { shapes, nodes, standing, wordsStand, rankOf, standsIn, frame, behind, words, titles, layerNames, plates }: AmongPlates, type?: BrandType): WithoutPlate {
  const boxes = new Map(shapes.map((shape) => [shape.id, shape.box]))
  const asDrawn: Array<readonly InPicture[]> = []
  const small: SmallName[] = []
  /** One name that asks for a plate, with where it is asked from: the letters it has in the drawing are `own` pixels high. */
  const askOf = ({ node, drawnAt, lines }: Pick<LyingName, 'node' | 'drawnAt' | 'lines'>, own: number, hidden: boolean, stand: Pick<NameAsk, 'lies' | 'top' | 'upright'>): Asked[] => {
    const { lies } = stand
    const shape = boxes.get(node.id)
    if (!shape) return []
    if (!hidden) small.push({ node, high: own })
    const size = hidden ? sizeBehind(own, drawnAt) : readableSize(drawnAt)
    const variant = fontVariant(node.style.bold, node.style.italic)
    const widthOf = (line: string): number => lineWidth(line, size, variant, node.style.font === undefined ? type : undefined) * SET
    // A label of three lines or more is named by its first line, and stays drawn itself.
    const rows = displayText(node.label, node.style.font).split('\n')
    const said = rows.length > 2 ? [rows[0]] : lines
    const onTwoLines = wordsOnTwoLines(said, lies, size, widthOf)
    const { width, height } = nameBlock(said.map(widthOf), size)
    const ask: NameAsk = { id: node.id, width, height, shape, labelStays: rows.length > 2, ...stand, ...(hidden && { behind: true }), ...(onTwoLines && { onTwoLines }) }
    return [{ ...rankOf(node), ask }]
  }
  const lyingAsked = seen.flatMap(({ lying, here, along, up, corners }) => {
    const own = lying.drawnAt * acrossSeen(here, along, up)
    const hidden = behind.has(lying.node.id)
    if (hidden || isSmall(own, lying.drawnAt)) return askOf(lying, own, hidden, lying.lies === 'under' ? { lies: 'under', top: here.y } : { lies: 'face' })
    if (boxes.has(lying.node.id)) asDrawn.push(corners)
    return []
  })
  const standingAsked = standing.flatMap(({ standing: name, here }) => {
    const own = name.drawnAt * here.scale
    return isSmall(own, name.drawnAt) ? askOf(name, own, false, { lies: 'face', upright: true }) : []
  })
  if (!plates) return { names: new Set(seen.map(({ lying }) => lying.node.id)), keptOff: new Map(), small }
  const asks = nameOrder<Asked>([...lyingAsked, ...standingAsked, ...titlesAsked(titles, rankOf, type)]).map(({ ask }) => ask)
  const notes = textAndNoteBoxes(shapes, nodes, wordsStand)
  const { names, keptOff } = layOutNames(asks, { frame, before: notes.map((note) => note.words), signs: [], tabs: layerNames, lines: [], shapes, standsIn, asDrawn, words: asks.length > 0 ? words?.() : undefined, ownNotes: notesStoodOn(asks, notes) })
  return { names: new Set(seen.map(({ lying }) => lying.node.id).filter((id) => !names.has(id))), keptOff, small: small.filter(({ node }) => !names.has(node.id)) }
}

/** The titles that are too small to read, as the app asks for their plates. */
const titlesAsked = (titles: readonly SeenTitle[], rankOf: AmongPlates['rankOf'], type?: BrandType): Asked[] =>
  titles.flatMap(({ title: { node, lines, floats }, here, along, up, corners }) => {
    const { fontSize, bold, italic, font } = node.style
    const across = acrossSeen(here, along, up)
    if (!isSmall(fontSize * (floats ? here.scale : across), fontSize)) return []
    const size = readableSize(fontSize)
    const { width, height } = nameBlock(lines.map((line) => lineWidth(line, size, fontVariant(bold, italic), font === undefined ? type : undefined)), size)
    const [xs, ys] = [leastAndMost(corners.map(({ x }) => x)), leastAndMost(corners.map(({ y }) => y))]
    const shape = { x: xs.least, y: ys.least, width: xs.most - xs.least, height: ys.most - ys.least }
    return [{ ...rankOf(node), ask: { id: node.id, width, height, lies: 'corner', upright: floats, shape, corners, arc: arcShare(radiusDrawn(node.kind, node.size, node.style), node.size.width, across) } }]
  })

/** A name that stands up and faces the camera, as a board in the units of the drawing. */
export interface NameBoard {
  /** The shape that it names. */
  id: ID
  /** Where the board stands: its lower edge runs through here, along the picture. */
  foot: Vec3
  /** How far the board reaches from its foot to the left and to the right of the picture, and up it. */
  left: number
  right: number
  high: number
}

/**
 * The names of the open diagram that a 3D picture stands up (`NodeLabel` of src/scene/nodes): every name where the camera
 * is `low`, else those that face the camera by the word of the drawing or of their shape. `signSide`: how wide the
 * picture before the title of a zone is, for whoever knows it.
 */
export const nameBoards = (view: ArchDocument, low: boolean, signSide: (zone: NodeItem) => number = () => 0): NameBoard[] =>
  measuredAs(view, () => visibleNodes(view).flatMap((node) => boardOf(view, node, low, signSide) ?? []))

function boardOf(view: ArchDocument, node: NodeItem, low: boolean, signSide: (zone: NodeItem) => number): NameBoard | null {
  const { id, position, style } = node
  const floats = labelFloats(view, node)
  const placement = nodeLabelPlacement(node)
  // A name that belongs under its shape stays there by the word of the drawing, and leaves it by that of the shape.
  if (!standsUp(low, true, placement === 'below' ? captionFloats(node) : floats)) return null
  // The words of a bar of a Sankey lie beside it from wherever it is seen.
  if (sankeyLaid(view, id)?.bars.some((bar) => bar.id === id)) return null
  const base = nodeBaseY(view, node)
  if (placement === 'corner' && node.kind !== 'text') {
    const stands = standingSize(node)
    const title = cornerTitle(stands, style.fontSize, signSide(node), radiusDrawn(node.kind, stands, style))
    const words = displayText(node.label, style.font)
    if (words === '') return null
    const { width, height } = layoutText(words, style.fontSize, title.width, fontVariant(style.bold, style.italic), style.font)
    return { id, foot: { x: position.x + title.sign, y: base + node.size.height + LABEL_LIFT, z: position.z + title.z }, left: 0, right: title.x - title.sign + width, high: height }
  }
  const block = wordsAreAll(node) ? wordsStanding(node, { in3d: true, low, floats }) : standingBlock(node, nodeStandingHeight(node))
  return block && { id, foot: { x: position.x, y: base + block.foot, z: position.z }, left: block.width / 2, right: block.width / 2, high: block.height }
}

/** The corners of such a board for a camera with this right and this up. */
export const cornersOfBoard = ({ foot, left, right, high }: NameBoard, axes: { right: Vec3; up: Vec3 }): Vec3[] =>
  [-left, right].flatMap((along) => [0, high].map((over) => ({ x: foot.x + axes.right.x * along + axes.up.x * over, y: foot.y + axes.right.y * along + axes.up.y * over, z: foot.z + axes.right.z * along + axes.up.z * over })))
