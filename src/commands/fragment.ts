import { CLASSIC_THEME, isShapeTheme, packArtwork, parseArtwork, serializeArtwork } from '../art'
import { carriedFiles, landedIds, withCarried } from '../files/carry'
import { withRoom } from '../files/refs'
import { readFiles } from '../files/table'
import type { FileTable } from '../files/table'
import { GLOW_BOUNDS } from '../look/glow'
import { LOOKS_ASKED } from '../look/kept'
import type { LookAsked } from '../look/palette'
import { namesModel } from '../solid/body'
import { wearing } from '../solid/look'
import { readParts } from '../solid/parts'
import { ARROW_HEADS, DASHES, ICON_MODES, LABEL_MODES, NODE_ROLES, NODE_ROUTINGS, ROUTINGS, SHAPE_FONTS, SIDES } from '../model/choices'
import { earlierTextPlate, isHexColor } from '../model/colors'
import { homeLoopsCopied, storeysLacking } from '../model/copy'
import { lostArtwork, pastBound, picturesPast, tallyOf } from '../model/copyLanding'
import type { PastBound, PicturesPast } from '../model/copyLanding'
import { conceptById, createEdge, createNode, KINDS } from '../model/defaults'
import { NO_MARK_COLOUR } from '../model/drawn'
import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import { explanationOf, sameWords } from '../model/explanation'
import { notArrivedWhole } from '../model/explanationRead'
import { readShapeFillRunWords } from '../model/fillRun'
import { markKey, marksRead, markWritten } from '../model/formatMarks'
import { footprintUnion } from '../model/geometry'
import { HEADS_SAID } from '../model/headsSaid'
import { homeLoopsOf } from '../model/homeLoop'
import type { Rect2 } from '../model/geometry'
import { newId } from '../model/ids'
import { liveDiagrams } from '../model/insideEnds'
import { layerById, layerIndex } from '../model/layers'
import { cleanText, cutTo, nameTyped } from '../model/line'
import { isStickyNote, readsAsMarkdown } from '../model/noteDoc'
import { readNotePictures } from '../model/noteDocPictures'
import { connectorIn, shapeIn } from '../model/neighbours'
import { diagramIn, ownEntry } from '../model/ownEntry'
import { drawnInHand, phasesOf, readCopiedMarks } from '../model/phases'
import { createSankey, isAmount, isBandBow, SANKEY_LIMITS } from '../model/sankey'
import { sankeysCopied } from '../model/sankeyTravel'
import { TEXT_SIZE_BOUNDS } from '../model/textSize'
import { shapeThemeOf } from '../model/themes'
import type {
  ApartBend,
  ArchDocument,
  AutoColor,
  EdgeFlow,
  EdgeItem,
  EdgeStyle,
  Explanation,
  HomeLoop,
  ID,
  NodeItem,
  NodeSim,
  NodeStyle,
  Phase,
  Sankey,
  ShapeDash,
  ShapeKind,
  Size3,
  SubDiagram,
  Vec2,
} from '../model/types'
import { isLoop, isLoopLogic } from '../model/loopLogic'
import { readShapePictureWords } from '../model/pictureFill'
import { isPrompt } from '../model/prompt'
import { readRadiusWord } from '../model/radiusWord'
import { animateWord, cornerWord, DOCUMENT_FORMAT, inksWord, isEmbeddedImage, parseDocument, readAccountId, readLater, readState, textPlateWord, zoneFrameWord, zoneStrengthWord, zoneTitleWord } from '../model/validate'
import type { Fragment } from '../store/docStore'
import { diagramTurned, insideLanded, namesPhase, shapeLanded, themesOfPaste, wireLanded, withArrivingDiagrams, withArrivingPhases } from './pasteLevels'

/**
 * The clipboard format: a self-contained piece of a diagram (shapes plus the connectors between them) as JSON
 * text. It travels through the system clipboard as text/plain, so it can be pasted into another tab, another
 * document, or a text editor.
 *
 * Everything that comes back from the clipboard is untrusted (it may be hand-edited, from another version, or
 * not ours at all), so `parseFragment` rebuilds every shape and connector field by field.
 */

/** The value under a fragment's mark, which says that clipboard text is a fragment. */
export const FRAGMENT_MARK = 'fragment'
export const FRAGMENT_VERSION = 1

/** Clipboard text larger than this is not even parsed (a diagram with pictures in it can be a few megabytes). */
const MAX_TEXT_LENGTH = 64_000_000
const MAX_LABEL_LENGTH = 4000
const MAX_LAYER_NAME_LENGTH = 200
const MAX_WAYPOINTS = 64

export interface ClipboardFragment extends Fragment {
  /**
   * The drawing that the shapes were copied from, by its id: pasted there, a shape opens the diagram that is there.
   * A text that does not say it is told by what is in its diagrams (`withArrivingDiagrams`).
   */
  drawing?: ID
  /**
   * For every layer the shapes came from: how many layers above (+) or below (−) the anchor layer it was.
   * Pasting maps the anchor onto the active layer and keeps the others the same distance away, so a piece
   * that spans layers keeps its storeys.
   */
  layerOffsets: Record<ID, number>
  /**
   * The shape theme of the diagram the shapes were copied from. Pasting into a diagram drawn in another theme
   * re-skins the concept shapes among them, exactly as switching the theme would have. A fragment that does not
   * say is taken to be in the classic theme, like a document that does not say.
   */
  theme?: string
  /**
   * The look that the drawing was in when the shapes were copied, or `none` where it was in no look. A paste
   * takes the shapes from this look into the look of the drawing that they land in. A copy made by an older
   * version of the app does not say, and is pasted as it is.
   */
  palette?: LookAsked
  /**
   * The name and colour of every layer the shapes came from. A paste that has to add layers to keep the
   * storeys apart (the document pasted into has fewer) gives them these, so "Agents" stays "Agents".
   */
  layerLooks?: Record<ID, LayerLook>
  /**
   * The diagrams inside the copied shapes, and the diagrams inside the shapes of those, by id. They travel with
   * the copy so that a shape pasted into another document still explodes into what it did.
   */
  diagrams?: Record<ID, SubDiagram>
  /**
   * Every explanation the copied shapes and connectors show, and every one the shapes and connectors of the
   * carried diagrams show, by id. They travel with the copy: an explanation goes with the last item that shows
   * it, so a cut would otherwise lose the words for good.
   */
  explanations?: Record<ID, Explanation>
  /**
   * The entries of the table of files that the copied shapes and those of the carried diagrams name, by the ids they
   * have where they were copied
   * (src/files/carry.ts): an id names nothing in another document, so where the copy lands a file is found by
   * its hash.
   */
  files?: FileTable
  /**
   * The phases of the drawing that the shapes were copied from, by id and name, where a copied item or one of a
   * carried diagram says something of a phase: in another drawing a phase is known by its name.
   */
  phases?: Array<Pick<Phase, 'id' | 'name'>>
  /** A connector of the text names a Sankey of which the text holds no record that reads: it is a plain connector, and the paste says so. */
  bandsUnread?: true
  /**
   * How many of the explanations on the clipboard did not come along whole (`parseFragment` counts them): the
   * one reader of explanations left part of one out, or none of it arrives. A paste says so.
   */
  explanationsNotWhole?: number
}

/** A shape or a connector, as far as the explanation it names goes. */
type Named = Pick<NodeItem, 'explainedBy'>

/** Every shape and connector of these diagrams. */
function itemsIn(diagrams: Iterable<SubDiagram>): Named[] {
  return [...diagrams].flatMap((diagram) => [...Object.values(diagram.nodes), ...Object.values(diagram.edges)])
}

/** The explanations these shapes and connectors show, as copies by id; undefined where they show none. */
function explanationsShown(doc: Pick<ArchDocument, 'explanations'>, items: readonly Named[]): Record<ID, Explanation> | undefined {
  const shown: Record<ID, Explanation> = {}
  for (const { explainedBy } of items) {
    const explanation = explanationOf(doc, explainedBy)
    // One explanation can be shown by thousands of them: it is copied once.
    if (explanation && !Object.hasOwn(shown, explanation.id)) shown[explanation.id] = structuredClone(explanation)
  }
  return Object.keys(shown).length > 0 ? shown : undefined
}

export interface LayerLook {
  name: string
  color: string
}

/** How many layers from the layer in hand a shape of a fragment lands: none where the fragment says nothing of its layer. */
const layersAway = (fragment: ClipboardFragment, node: NodeItem): number => ownEntry(fragment.layerOffsets, node.layerId) ?? 0

/** The diagrams these shapes explode into and every diagram inside those, all the way down, as copies. */
function diagramsInside(doc: ArchDocument, nodes: readonly NodeItem[]): Record<ID, SubDiagram> | undefined {
  const wanted = nodes.flatMap((node) => (node.explodesTo ? [node.explodesTo] : []))
  if (wanted.length === 0) return undefined
  // The entry of a diagram that is open is out of date until it closes; the flattened form has them all current.
  const all = subDiagramsOf(flattenToRoot(doc))
  const found = new Map<ID, SubDiagram>()
  while (wanted.length > 0) {
    const id = wanted.pop()!
    const diagram = diagramIn(all, id)
    if (!diagram || found.has(id)) continue
    found.set(id, structuredClone(diagram))
    for (const node of Object.values(diagram.nodes)) if (node.explodesTo) wanted.push(node.explodesTo)
  }
  return found.size > 0 ? Object.fromEntries(found) : undefined
}

/**
 * Copies shapes out of a document, with the connectors that run between two of them.
 *
 * @param anchorLayerId the layer the person is working on. When some of the shapes sit on it, it is the anchor;
 *   otherwise the anchor is the nearest layer that has one of the shapes.
 * @param inHand the phase in hand: the copy takes the connectors that are drawn as of that phase; with none in
 *   hand, every connector between the shapes.
 * @returns null when none of the ids is a shape
 */
export function buildFragment(doc: ArchDocument, nodeIds: readonly ID[], anchorLayerId: ID, inHand: ID | null = null): ClipboardFragment | null {
  const picked = new Set(nodeIds)
  // Document order rather than selection order: the copies then stack the way the originals do.
  const nodes = Object.values(doc.nodes).filter((n) => picked.has(n.id))
  if (nodes.length === 0) return null
  const edges = drawnInHand(doc, Object.values(doc.edges).filter((e) => picked.has(e.source.nodeId) && picked.has(e.target.nodeId)), inHand)

  const active = layerIndex(doc, anchorLayerId)
  const indices = new Map<ID, number>()
  for (const node of nodes) {
    if (!indices.has(node.layerId)) indices.set(node.layerId, Math.max(0, layerIndex(doc, node.layerId)))
  }
  let anchor = 0
  let nearest = Infinity
  for (const index of indices.values()) {
    const distance = Math.abs(index - active)
    if (distance < nearest) {
      nearest = distance
      anchor = index
    }
  }
  const layerOffsets: Record<ID, number> = Object.fromEntries([...indices].map(([id, index]) => [id, index - anchor]))
  const layerLooks: Record<ID, LayerLook> = Object.fromEntries(
    [...indices.keys()].flatMap((id) => {
      const layer = layerById(doc, id)
      return layer ? [[id, { name: layer.name, color: layer.color }]] : []
    }),
  )

  const fragment: ClipboardFragment = {
    drawing: doc.id,
    nodes: nodes.map((n) => structuredClone(n)),
    edges: edges.map((e) => structuredClone(e)),
    layerOffsets,
    theme: shapeThemeOf(doc),
    palette: doc.settings.palette ?? 'none',
    layerLooks,
  }
  const diagrams = diagramsInside(doc, nodes)
  if (diagrams) fragment.diagrams = diagrams
  const explanations = explanationsShown(doc, [...nodes, ...edges, ...itemsIn(Object.values(diagrams ?? {}))])
  if (explanations) fragment.explanations = explanations
  const files = carriedFiles(doc, [...nodes, ...Object.values(diagrams ?? {}).flatMap((diagram) => Object.values(diagram.nodes))])
  if (files) fragment.files = files
  const inside = Object.values(diagrams ?? {}).flatMap((diagram) => [...Object.values(diagram.nodes), ...Object.values(diagram.edges)])
  if ([...nodes, ...edges, ...inside].some(namesPhase)) fragment.phases = namesOf(phasesOf(doc))
  const sankeys = sankeysCopied(doc, nodes, edges)
  if (sankeys) fragment.sankeyRecords = sankeys
  const homeLoops = homeLoopsCopied(doc, nodes)
  if (homeLoops) fragment.homeLoops = structuredClone(homeLoops)
  return fragment
}

const namesOf = (phases: readonly Phase[]): ClipboardFragment['phases'] => phases.map(({ id, name }) => ({ id, name }))

export function serializeFragment(fragment: ClipboardFragment): string {
  return JSON.stringify({
    [markWritten('fragment')]: FRAGMENT_MARK,
    version: FRAGMENT_VERSION,
    drawing: fragment.drawing,
    nodes: fragment.nodes,
    edges: fragment.edges,
    layerOffsets: fragment.layerOffsets,
    theme: fragment.theme,
    palette: fragment.palette,
    layerLooks: fragment.layerLooks,
    diagrams: fragment.diagrams,
    explanations: fragment.explanations,
    files: fragment.files,
    phases: fragment.phases,
    sankeyRecords: fragment.sankeyRecords,
    homeLoops: fragment.homeLoops,
  })
}

/* ----------------------------------------------------------------- parsing */

type Raw = Record<string, unknown>

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown, max: number): string | undefined {
  return typeof value === 'string' ? value.slice(0, max) : undefined
}

/** The words that a person reads, cleaned as the reader of a file cleans them and then cut at a whole letter. */
function words(value: unknown, clean: (written: string) => string, max: number): string | undefined {
  return typeof value === 'string' ? cutTo(clean(value), max) : undefined
}

const labelOf = (value: unknown): string | undefined => words(value, (written) => cleanText(written, 'label'), MAX_LABEL_LENGTH)

function finite(value: unknown, min = -1e7, max = 1e7): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : undefined
}

/** A strength of a zone as a file reads it: none where a file would leave the word out. A paste says no sentence. */
function zoneStrength(value: unknown): number | undefined {
  const read = zoneStrengthWord(value)
  return read.ok ? read.value : undefined
}

function flag(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : undefined
}

function color(value: unknown): string | undefined {
  return isHexColor(value) ? value.trim() : undefined
}

function autoColor(value: unknown): AutoColor | undefined {
  return value === 'auto' ? 'auto' : color(value)
}

/** Drops the keys whose value is undefined, so defaults show through when the result is spread over them. */
function defined<T extends object>(value: T): Partial<T> {
  const out: Partial<T> = {}
  for (const key of Object.keys(value) as Array<keyof T>) {
    if (value[key] !== undefined) out[key] = value[key]
  }
  return out
}

/** The dashes or the dots of a shape's outline, read as a file reads them: a solid outline is no dash, and the style then has no such word. */
function outlineDash(value: unknown): ShapeDash | undefined {
  const dash = oneOf(value, DASHES)
  return dash === 'solid' ? undefined : dash
}

function nodeStyle(raw: unknown): Partial<NodeStyle> {
  if (!isRecord(raw)) return {}
  const inks = inksWord(raw.inks)
  return defined<Partial<NodeStyle>>({
    fill: color(raw.fill),
    stroke: autoColor(raw.stroke),
    strokeWidth: finite(raw.strokeWidth, 0, 100),
    dash: outlineDash(raw.dash),
    textColor: autoColor(raw.textColor),
    markColor: autoColor(raw.markColor),
    fontSize: finite(raw.fontSize, TEXT_SIZE_BOUNDS.least, TEXT_SIZE_BOUNDS.most),
    bold: flag(raw.bold),
    italic: flag(raw.italic),
    opacity: finite(raw.opacity, 0, 1),
    font: oneOf(raw.font, SHAPE_FONTS),
    iconMode: oneOf(raw.iconMode, ICON_MODES),
    labelMode: oneOf(raw.labelMode, LABEL_MODES),
    glow: finite(raw.glow, GLOW_BOUNDS.least, GLOW_BOUNDS.most) || undefined,
    // What a drawing look kept of the shape goes with its copy, so that the two come back alike.
    fillDrawn: color(raw.fillDrawn),
    markColorDrawn: raw.markColorDrawn === NO_MARK_COLOUR ? NO_MARK_COLOUR : autoColor(raw.markColorDrawn),
    opacityDrawn: finite(raw.opacityDrawn, 0, 1),
    strokeDrawn: autoColor(raw.strokeDrawn),
    textColorDrawn: autoColor(raw.textColorDrawn),
    // The picture that the shape wears: which picture that is where the copy lands is settled when the fragment is placed (`retargetFragment`).
    ...readShapePictureWords(raw),
    // A fill that runs: the two ends and the direction go with the copy, read as a file reads them.
    ...readShapeFillRunWords(raw),
    // How round the corners are: the word goes with the copy, within the bounds that a file holds it to.
    ...readRadiusWord(raw),
    // Whether the corners are cut: the word goes with the copy where a file would take it.
    corner: cornerWord(raw.corner).ok ? String(raw.corner) : undefined,
    // The frame of a zone: the word goes with the copy where a file would take it.
    frame: zoneFrameWord(raw.frame).ok ? String(raw.frame) : undefined,
    // How a zone lays its title: the word goes with the copy where a file would take it.
    titleAs: zoneTitleWord(raw.titleAs).ok ? String(raw.titleAs) : undefined,
    // The prompt that the label keeps: the word goes with the copy where a file would take it.
    prompt: isPrompt(raw.prompt) ? raw.prompt : undefined,
    // The inks of that label: the word goes with the copy where a file would take it, and as a file would read it.
    inks: inks.ok ? inks.value : undefined,
    // The strengths of a zone: each goes with the copy as a file reads it, a nought and a text that says a number too.
    fillOpacity: zoneStrength(raw.fillOpacity),
    labelOpacity: zoneStrength(raw.labelOpacity),
    strokeOpacity: zoneStrength(raw.strokeOpacity),
  })
}

function nodeSim(raw: unknown): Partial<NodeSim> {
  if (!isRecord(raw)) return {}
  return defined<Partial<NodeSim>>({
    role: oneOf(raw.role, NODE_ROLES),
    rate: finite(raw.rate, 0, 1000),
    delay: finite(raw.delay, 0, 3600),
    routing: oneOf(raw.routing, NODE_ROUTINGS),
  })
}

/**
 * A shape's own artwork as it may be kept: read with the artwork parser, which drops everything that is not
 * part of the format, and written out again from what was read. Undefined when nothing usable is left.
 */
function ownArtwork(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const { artwork } = parseArtwork(value)
  return artwork ? serializeArtwork(artwork) : undefined
}

/** The id of a built-in artwork, when this app has an artwork by that id. */
function builtInArtwork(value: unknown): string | undefined {
  const id = text(value, 200)
  return id && packArtwork(id) ? id : undefined
}

/** @param theme the shape theme the fragment was copied in */
function parseNode(raw: unknown, theme: string): NodeItem | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id, 200)
  const kind = oneOf(raw.kind, Object.keys(KINDS) as ShapeKind[])
  if (!id || !kind) return null
  const position = isRecord(raw.position) ? raw.position : {}
  const size = isRecord(raw.size) ? raw.size : {}
  const concept = conceptById(text(raw.concept, 100))
  const place = {
    id,
    layerId: text(raw.layerId, 200) ?? '',
    label: labelOf(raw.label),
    x: finite(position.x),
    z: finite(position.z),
    lift: finite(raw.lift, 0, 1e5),
    rotation: finite(raw.rotation, -36000, 36000),
  }
  // Only embedded pictures, by the rule a file is held to: a remote address would make the pasted diagram phone home, and taint image export.
  const imageSrc = typeof raw.imageSrc === 'string' && isEmbeddedImage(raw.imageSrc) ? raw.imageSrc : undefined
  // Artwork is what an artwork shape is made of: its own picture, or a built-in one by name.
  // Or its body as parts, read as anything from outside is: they win over artwork.
  const sent = kind === 'art' && raw.parts !== undefined ? readParts(raw.parts) : null
  const parts = sent?.ok ? wearing(sent.parts, raw.partsLook, () => undefined) : undefined
  const artSvg = kind === 'art' ? ownArtwork(raw.artSvg) : undefined
  const art = kind === 'art' && !artSvg ? builtInArtwork(raw.art) : undefined
  // The id of the file it shows, which only a picture or an artwork shape may name. On an artwork shape it names
  // a stored 3D model, which is a body as parts are: which file that is where the copy lands, and whether it
  // arrived, is settled when the fragment is placed (`retargetFragment`).
  const file = kind === 'image' || kind === 'art' ? text(raw.file, 80) : undefined
  const node = lostArtwork({ kind, parts, artSvg, art, file })
    ? // What came is not artwork, or names artwork this app does not have. The shape stays, drawn the way its
      // concept is drawn here, or as a plain box; the size and style it had were the artwork's and go with it.
      createNode({ ...place, concept: concept?.id, theme })
    : createNode({
        ...place,
        kind,
        size: defined<Partial<Size3>>({
          width: finite(size.width, 1, 1e5),
          depth: finite(size.depth, 1, 1e5),
          height: finite(size.height, 0, 1e5),
        }),
        style: nodeStyle(raw.style),
        imageSrc,
        art,
        artSvg,
        parts,
      })
  // Otherwise the concept is only the note of where the shape came from: its look and its flow are the shape's own.
  if (concept) node.concept = concept.id
  const sim = nodeSim(raw.sim)
  if (Object.keys(sim).length > 0) node.sim = sim
  else delete node.sim
  // Only the name of the diagram inside the shape travels. Whether the document being pasted into has that
  // diagram is checked when the fragment is placed (`retargetFragment`).
  const explodesTo = text(raw.explodesTo, 200)
  if (explodesTo) node.explodesTo = explodesTo
  // Likewise the name of the explanation it shows: read with the explanations that came (`parseCarried`).
  const explainedBy = text(raw.explainedBy, 200)
  if (explainedBy) node.explainedBy = explainedBy
  if (file) node.file = file
  // The state of the shape travels with it, read as a file's is and with no word: a copied text brings no state that a file would not.
  const state = readState(raw.state)
  if (state !== undefined) node.state = state
  // How a sticky note's label reads travels with the note, read as a file's is: the one value, on a sticky note alone.
  if (raw.labelAs === 'markdown' && isStickyNote(node)) node.labelAs = 'markdown'
  // And so do the pictures that lines of such a note name, read as a file's list is.
  const pictures = readsAsMarkdown(node) && Array.isArray(raw.pictures) ? readNotePictures(raw.pictures).pictures : []
  if (pictures.length > 0) node.pictures = pictures
  // So does the account id of an account zone.
  const accountId = readAccountId(raw.accountId)
  if (accountId !== undefined) node.accountId = accountId
  // A person's word on where a run starts and ends (src/startEnd) travels with the shape: true or false, nothing else.
  if (typeof raw.startPoint === 'boolean') node.startPoint = raw.startPoint
  if (typeof raw.endPoint === 'boolean') node.endPoint = raw.endPoint
  // The phase it comes in with and the phase it is gone from travel with a copy (src/model/phases.ts).
  readCopiedMarks(raw, node)
  // So does what it is from a later phase on, read as a file's is and with no word; the copy is settled where it is laid.
  readLater({ peek: (key) => raw[key], warn: () => undefined }, node)
  return node
}

function parseEdge(raw: unknown, nodeIds: ReadonlySet<ID>, sankeys: ReadonlyMap<ID, Sankey>): EdgeItem | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id, 200)
  const source = isRecord(raw.source) ? raw.source : {}
  const target = isRecord(raw.target) ? raw.target : {}
  const from = text(source.nodeId, 200)
  const to = text(target.nodeId, 200)
  // The shape inside that an end says (`EdgeEnd.inside`). Whether it is there is the store's to ask, which lets go of one that came without its diagram.
  const fromInside = text(source.inside, 200)
  const toInside = text(target.inside, 200)
  if (!id || !from || !to || !nodeIds.has(from) || !nodeIds.has(to)) return null
  const style = isRecord(raw.style) ? raw.style : {}
  const flow = isRecord(raw.flow)
    ? defined<Partial<EdgeFlow>>({
        enabled: flag(raw.flow.enabled),
        speed: finite(raw.flow.speed, 1, 1e5),
        weight: finite(raw.flow.weight, 0, 1e4),
        color: autoColor(raw.flow.color),
        size: finite(raw.flow.size, 0.5, 200),
      })
    : {}
  const waypoints: Vec2[] = []
  if (Array.isArray(raw.waypoints)) {
    for (const point of raw.waypoints.slice(0, MAX_WAYPOINTS)) {
      const x = isRecord(point) ? finite(point.x) : undefined
      const z = isRecord(point) ? finite(point.z) : undefined
      if (x !== undefined && z !== undefined) waypoints.push({ x, z })
    }
  }
  const waypointsApart = (Array.isArray(raw.waypointsApart) ? raw.waypointsApart.slice(0, MAX_WAYPOINTS) : []).flatMap((bend: unknown): ApartBend[] => {
    const [end, x, z] = isRecord(bend) ? [oneOf(bend.end, ['source', 'target'] as const), finite(bend.x), finite(bend.z)] : []
    return end && x !== undefined && z !== undefined ? [{ end, x, z }] : []
  })
  const edge = createEdge({
    id,
    source: from,
    target: to,
    sourceSide: oneOf(source.side, SIDES),
    targetSide: oneOf(target.side, SIDES),
    // Where along its side each end was put (section 4.14). `createEdge` keeps it only on a compass side.
    sourceOffset: finite(source.offset, -1, 1),
    targetOffset: finite(target.offset, -1, 1),
    routing: oneOf(raw.routing, ROUTINGS),
    label: labelOf(raw.label),
    style: defined<Partial<EdgeStyle>>({
      color: autoColor(style.color),
      width: finite(style.width, 0.25, 100),
      dash: oneOf(style.dash, DASHES),
      arrowStart: oneOf(style.arrowStart, ARROW_HEADS),
      arrowEnd: oneOf(style.arrowEnd, ARROW_HEADS),
      opacity: finite(style.opacity, 0, 1),
      fontSize: finite(style.fontSize, TEXT_SIZE_BOUNDS.least, TEXT_SIZE_BOUNDS.most),
      textColor: color(style.textColor),
      textBackground: color(style.textBackground),
      font: oneOf(style.font, SHAPE_FONTS),
      glow: finite(style.glow, GLOW_BOUNDS.least, GLOW_BOUNDS.most) || undefined,
      animate: animateWord(style.animate).ok ? String(style.animate) : undefined,
      textPlate: textPlateWord(style.textPlate).ok ? String(style.textPlate) : earlierTextPlate(style.textBackground),
      colorDrawn: autoColor(style.colorDrawn),
    }),
    flow: Object.keys(flow).length > 0 ? flow : undefined,
    waypoints,
    // Where its label was put along the line. `createEdge` keeps a share from 0 to 1 and nothing else.
    labelAlong: finite(raw.labelAlong),
  })
  if (fromInside) edge.source.inside = fromInside
  if (toInside) edge.target.inside = toInside
  if (waypointsApart.length > 0) edge.waypointsApart = waypointsApart
  const explainedBy = text(raw.explainedBy, 200)
  if (explainedBy) edge.explainedBy = explainedBy
  // What a loop says of itself: a word of the one table, on a connector from a shape to itself and on no other.
  if (isLoopLogic(raw.logic) && isLoop(edge)) edge.logic = raw.logic
  // Which of its heads somebody said: a copy keeps them as its original does.
  const headsSaid = oneOf(raw.headsSaid, HEADS_SAID)
  if (headsSaid) edge.headsSaid = headsSaid
  if (raw.dashSaid === true) edge.dashSaid = true
  readCopiedMarks(raw, edge)
  // A band: its amount and its Sankey, where the copy holds the record of that Sankey. Any other connector that names one is a plain connector.
  if (typeof raw.sankey === 'string' && sankeys.has(raw.sankey) && isAmount(raw.value) && from !== to) {
    edge.sankey = raw.sankey
    edge.value = raw.value
    if (raw.back === true) edge.back = true
    if (isBandBow(raw.bow)) edge.bow = raw.bow
  }
  return edge
}

/** A diagram that holds nothing: the room in which the record of a copied Sankey is made anew. */
const NOTHING = { nodes: {}, edges: {} }

/**
 * The records of Sankeys that a clipboard's text says, each made anew of its own keys (`createSankey`): one
 * that breaks a bound of the model or stands under another id than its own is not taken, and no more are
 * taken than a diagram holds.
 */
function parseSankeys(raw: unknown): Map<ID, Sankey> {
  const records = new Map<ID, Sankey>()
  for (const [id, said] of isRecord(raw) ? Object.entries(raw) : []) {
    if (records.size === SANKEY_LIMITS.sankeys) break
    const record = isRecord(said) && said.id === id ? createSankey(NOTHING, said as unknown as Sankey) : null
    if (record) records.set(id, record)
  }
  return records
}

/**
 * Reads clipboard text. Returns the fragment when the text is one (repairing what it can and dropping what it
 * cannot), or null when it is anything else.
 */
export function parseFragment(input: string): ClipboardFragment | null {
  // Cheap checks first: most clipboard text is not ours, and some of it is very long.
  if (input.length > MAX_TEXT_LENGTH || !marksRead('fragment').some((mark) => input.includes(`"${mark}"`))) return null
  let raw: unknown
  try {
    raw = JSON.parse(input)
  } catch {
    return null
  }
  const key = markKey('fragment', raw)
  if (!isRecord(raw) || key === undefined || raw[key] !== FRAGMENT_MARK || !Array.isArray(raw.nodes)) return null
  // A theme this app does not have cannot be told from no theme at all.
  const theme = isShapeTheme(raw.theme) ? raw.theme : undefined

  const nodes: NodeItem[] = []
  const ids = new Set<ID>()
  // What was said of each shape and connector for a run, as it came: read once they are all known (below).
  const said = new Map<ID, Raw>()
  // The mark of what leaves each shape, as it came: read with them.
  const marks = new Map<ID, Raw>()
  for (const item of raw.nodes) {
    const node = parseNode(item, theme ?? CLASSIC_THEME)
    if (!node || ids.has(node.id)) continue
    ids.add(node.id)
    nodes.push(node)
    if (isRecord(item) && isRecord(item.factory)) said.set(node.id, item.factory)
    if (isRecord(item) && isRecord(item.mark)) marks.set(node.id, item.mark)
  }
  if (nodes.length === 0) return null

  const edges: EdgeItem[] = []
  const edgeIds = new Set<ID>()
  const saidOfEdges = new Map<ID, Raw>()
  const records = parseSankeys(raw.sankeyRecords)
  let unread = false
  for (const item of Array.isArray(raw.edges) ? raw.edges : []) {
    const edge = parseEdge(item, ids, records)
    if (!edge || edgeIds.has(edge.id)) continue
    if (isRecord(item) && typeof item.sankey === 'string' && !records.has(item.sankey)) unread = true
    edgeIds.add(edge.id)
    edges.push(edge)
    if (isRecord(item) && isRecord(item.factory)) saidOfEdges.set(edge.id, item.factory)
  }
  readRunProperties(nodes, said, edges, saidOfEdges, marks)

  const rawOffsets = isRecord(raw.layerOffsets) ? raw.layerOffsets : {}
  // A layer is named by any word: made from entries, each name is an entry of the table's own.
  const layerOffsets: Record<ID, number> = Object.fromEntries(nodes.map((node) => [node.layerId, Math.round(finite(ownEntry(rawOffsets, node.layerId), -100, 100) ?? 0)]))
  const fragment: ClipboardFragment = { nodes, edges, layerOffsets }
  const drawing = text(raw.drawing, 200)
  if (drawing) fragment.drawing = drawing
  if (theme) fragment.theme = theme
  const palette = oneOf(ownEntry(raw, 'palette'), LOOKS_ASKED)
  if (palette) fragment.palette = palette

  const layerLooks = new Map<ID, LayerLook>()
  const rawLooks = isRecord(raw.layerLooks) ? raw.layerLooks : {}
  for (const node of nodes) {
    const look = ownEntry(rawLooks, node.layerId)
    if (!isRecord(look) || layerLooks.has(node.layerId)) continue
    const name = words(look.name, nameTyped, MAX_LAYER_NAME_LENGTH)?.trim()
    const tint = color(look.color)
    if (name || tint) layerLooks.set(node.layerId, { name: name ?? '', color: tint ?? '' })
  }
  if (layerLooks.size > 0) fragment.layerLooks = Object.fromEntries(layerLooks)

  // The cards of the files the shapes name, read as a document's table is: nothing of an entry is trusted.
  const files = readFiles(raw.files, () => undefined)
  if (files && Object.keys(files).length > 0) fragment.files = files
  const phases = parsePhases(raw.phases)
  if (phases) fragment.phases = phases
  const { diagrams, explanations } = parseCarried(raw, fragment, nodes, edges)
  if (diagrams) fragment.diagrams = diagrams
  if (explanations) fragment.explanations = explanations
  const notWhole = isRecord(raw.explanations) ? notArrivedWhole(raw.explanations, explanations ?? {}) : 0
  if (notWhole > 0) fragment.explanationsNotWhole = notWhole
  // A record travels with its bands alone: one that no connector of the copy names is not carried.
  const named = new Set(edges.map((edge) => edge.sankey))
  const carried = [...records].filter(([id]) => named.has(id))
  if (carried.length > 0) fragment.sankeyRecords = Object.fromEntries(carried)
  if (unread) fragment.bandsUnread = true
  const homeLoops = parseHomeLoops(raw.homeLoops, nodes)
  if (homeLoops) fragment.homeLoops = homeLoops
  return fragment
}

/**
 * An empty document for the reader of whole documents (model/validate.ts) to read what was pasted in, so that
 * every rule a file is held to is asked of a clipboard's text: one layer, no views. Each reading lays its own
 * plain stand-ins of the pasted shapes and connectors into it, on that layer.
 */
function emptyShell() {
  return {
    format: DOCUMENT_FORMAT,
    version: 1,
    name: 'Clipboard',
    layers: [{ id: 'clipboard', name: 'Layer 1', visible: true, locked: false }],
    groundLayerId: 'clipboard',
    views: [],
  }
}

/**
 * Reads what was said of the pasted shapes and connectors for a run of the AI factory (their `factory`: what a
 * connector is, what it carries and how often, how long a shape takes, how many at once, and the rest), and
 * puts it on them. It is read by the reader of whole documents (model/validate.ts), as the run properties of
 * the shapes and connectors of an otherwise empty document: every limit a file is held to applies, what cannot
 * be repaired is dropped, and a kind of work the diagram does not have is kept as written, as in a file. The
 * mark of what leaves a shape (`mark`, in both interfaces) is read with them, by the same reader.
 *
 * Without it a pasted part of a factory was read by the rules again while it still looked the way it was said
 * (a call a person had drawn dashed came back as a use), and paste lost what duplicate, which never goes
 * through the text, keeps.
 */
function readRunProperties(
  nodes: readonly NodeItem[],
  said: ReadonlyMap<ID, Raw>,
  edges: readonly EdgeItem[],
  saidOfEdges: ReadonlyMap<ID, Raw>,
  marks: ReadonlyMap<ID, Raw>,
): void {
  if (said.size === 0 && saidOfEdges.size === 0 && marks.size === 0) return
  let read: ArchDocument
  try {
    // Plain boxes on one layer, joined as the connectors are: nothing but the run properties travels through.
    const shell = {
      ...emptyShell(),
      nodes: Object.fromEntries(nodes.map((node) => [node.id, { ...createNode({ id: node.id, layerId: 'clipboard' }), factory: said.get(node.id), mark: marks.get(node.id) }])),
      edges: Object.fromEntries(
        edges.map((edge) => [edge.id, { ...createEdge({ id: edge.id, source: edge.source.nodeId, target: edge.target.nodeId }), factory: saidOfEdges.get(edge.id) }]),
      ),
    }
    read = parseDocument(shell).doc
  } catch {
    return
  }
  for (const node of nodes) {
    const factory = shapeIn(read.nodes, node.id)?.factory
    if (factory && Object.keys(factory).length > 0) node.factory = factory
    const mark = shapeIn(read.nodes, node.id)?.mark
    if (mark) node.mark = mark
  }
  for (const edge of edges) {
    const factory = connectorIn(read.edges, edge.id)?.factory
    if (factory && Object.keys(factory).length > 0) edge.factory = factory
  }
}

/**
 * Reads the loops that came with the shapes, by the reader of whole documents (model/validate.ts), as the loops
 * of a document that holds a plain stand-in of every pasted shape: every rule and every bound that a file is
 * held to is asked of a clipboard's text (the id of a loop, its colour, its width, the points that bend it, its
 * texts, the shapes that it passes, a second loop of one pair, more loops than a diagram keeps), and a loop
 * whose home or end is no pasted shape is not carried. A stand-in is a plain box: that a loop passes no zone is
 * asked again where the copies are laid (`layCopies` of the model). Nothing where the text says no loop.
 */
function parseHomeLoops(raw: unknown, nodes: readonly NodeItem[]): Record<ID, HomeLoop> | undefined {
  if (!isRecord(raw) || Object.keys(raw).length === 0) return undefined
  let read: ArchDocument
  try {
    const shell = { ...emptyShell(), nodes: Object.fromEntries(nodes.map((node) => [node.id, createNode({ id: node.id, layerId: 'clipboard' })])), edges: {}, loops: raw }
    read = parseDocument(shell).doc
  } catch {
    return undefined
  }
  const loops = homeLoopsOf(read)
  return loops.length > 0 ? Object.fromEntries(loops.map((loop) => [loop.id, loop])) : undefined
}

/** Reads the phases that a copy says, by the reader of whole documents, as the phases of a document with nothing in it. Nothing where the text says none. */
function parsePhases(raw: unknown): ClipboardFragment['phases'] {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  try {
    return namesOf(phasesOf(parseDocument({ ...emptyShell(), nodes: {}, edges: {}, phases: raw }).doc))
  } catch {
    return undefined
  }
}

/** Says which explanation a pasted shape or connector shows, as the reader of whole documents answered it: the name it found, or none. */
function nameAsRead(item: Named, read: Named | undefined): void {
  if (read?.explainedBy) item.explainedBy = read.explainedBy
  else delete item.explainedBy
}

/**
 * Reads the diagrams and the explanations that came with the shapes. The diagrams are whole diagrams, and an
 * explanation is named by shapes and connectors of any of them, so both are read by the reader of whole
 * documents (model/validate.ts), as the diagrams and the explanations of a document that holds a plain stand-in
 * of every pasted shape and connector with the explanation it names: every rule a file is held to applies, each
 * explanation goes through the one reader of explanations, and what cannot be repaired is dropped. Only
 * diagrams the shapes can reach are kept, and only explanations that a pasted item or an item of a kept diagram
 * shows; a name that found no explanation among those that came is taken off its item.
 */
function parseCarried(
  { diagrams: rawDiagrams, explanations: rawExplanations }: Raw,
  { files, phases }: Pick<ClipboardFragment, 'files' | 'phases'>,
  nodes: readonly NodeItem[],
  edges: readonly EdgeItem[],
): Pick<ClipboardFragment, 'diagrams' | 'explanations'> {
  const opens = isRecord(rawDiagrams) && nodes.some((node) => node.explodesTo)
  const named = isRecord(rawExplanations) && [...nodes, ...edges].some((item) => item.explainedBy)
  if (!named) for (const item of [...nodes, ...edges]) delete item.explainedBy
  if (!opens && !named) return {}
  let read: ArchDocument
  try {
    const shell = {
      ...emptyShell(),
      // Plain boxes, joined as the connectors are: nothing of them but the explanation each names is read here.
      nodes: Object.fromEntries(nodes.map((node) => [node.id, { ...createNode({ id: node.id, layerId: 'clipboard' }), ...defined({ explainedBy: node.explainedBy }) }])),
      edges: Object.fromEntries(
        edges.map((edge) => [edge.id, { ...createEdge({ id: edge.id, source: edge.source.nodeId, target: edge.target.nodeId }), ...defined({ explainedBy: edge.explainedBy }) }]),
      ),
      diagrams: opens ? rawDiagrams : undefined,
      // What the shapes of those diagrams say of files and of phases is held to those that came along. The bytes of a file were read with its card.
      files: opens && files ? Object.fromEntries(Object.entries(files).map(([id, { data: _bytes, ...card }]) => [id, card])) : undefined,
      phases,
      explanations: isRecord(rawExplanations) ? rawExplanations : undefined,
    }
    read = parseDocument(shell).doc
  } catch {
    for (const item of [...nodes, ...edges]) delete item.explainedBy
    return {}
  }
  for (const node of nodes) nameAsRead(node, shapeIn(read.nodes, node.id))
  for (const edge of edges) nameAsRead(edge, connectorIn(read.edges, edge.id))
  const all = subDiagramsOf(read)
  const taken = new Map<ID, SubDiagram>()
  const wanted = nodes.flatMap((node) => (node.explodesTo ? [node.explodesTo] : []))
  while (wanted.length > 0) {
    const id = wanted.pop()!
    const diagram = diagramIn(all, id)
    if (!diagram || taken.has(id)) continue
    taken.set(id, diagram)
    for (const node of Object.values(diagram.nodes)) if (node.explodesTo) wanted.push(node.explodesTo)
  }
  const kept: Record<ID, SubDiagram> = Object.fromEntries(taken)
  const carried: Pick<ClipboardFragment, 'diagrams' | 'explanations'> = {}
  if (Object.keys(kept).length > 0) carried.diagrams = kept
  const explanations = explanationsShown(read, [...nodes, ...edges, ...itemsIn(Object.values(kept))])
  if (explanations) carried.explanations = explanations
  return carried
}

/* ----------------------------------------------------------------- pasting */

/** Bounds of the fragment's footprints on the layer plane (layers are ignored). */
export function fragmentBounds(fragment: Fragment): Rect2 | null {
  return footprintUnion(fragment.nodes)
}

/** The fragment as it arrives in `doc`: what of its phases, its explanations and its diagrams the drawing has already, and the ids that the others get. */
export const asArriving = (fragment: ClipboardFragment, doc: ArchDocument): ClipboardFragment => withArrivingDiagrams(withArrivingExplanations(withArrivingPhases(fragment, doc), doc), doc)

/** What a paste has to add to a document first, so that the fragment arrives whole. */
export interface PastePlan {
  /** Layers to add on top of the stack, the nearest to it first; null where no copied shape says what it was. */
  layersAbove: Array<LayerLook | null>
  /** Layers to add under the stack, the nearest to it first. */
  layersBelow: Array<LayerLook | null>
  /** Diagrams to add to the document: the ones inside the pasted shapes that it does not have yet. */
  diagrams: SubDiagram[]
  /** How many of the shapes bring a diagram that the document did not have. */
  withNewDiagram: number
  /** How many of the shapes had a diagram inside that did not come along (an older copy, or a damaged one). */
  withoutDiagram: number
  /** Explanations to add in the same step as the diagrams: the ones the shapes and connectors of those diagrams show. */
  explanations: Explanation[]
  /** The files of the copy that the pasted shapes and the added diagrams name: the caller lays them before both. */
  files?: FileTable
  /** The bound of a document that the shapes alone would break: nothing of the paste is laid. */
  past?: PastBound
  /** The bound that the diagrams inside would break: none of them comes along, and the shapes land without them. */
  insidePast?: PastBound
  /** How many of the shapes stood by a 3D model whose file did not come along: each arrives as a plain shape. */
  withoutModel: number
}

/**
 * The fragment as it arrives in `doc`, as far as its explanations go. An explanation the document has under the
 * same id with the same words is the same one (cut and paste, a copy within one drawing: the copy shares it, as
 * a duplicate does). One whose id the document has with OTHER words arrives under a new id, and every name of
 * it is re-pointed: on the pasted shapes and connectors, and inside the carried diagrams. The same fragment back
 * where nothing is renamed.
 */
export function withArrivingExplanations(fragment: ClipboardFragment, doc: ArchDocument): ClipboardFragment {
  const renamed = new Map<ID, ID>()
  for (const carried of Object.values(fragment.explanations ?? {})) {
    const here = explanationOf(doc, carried.id)
    if (here && !sameWords(here, carried)) renamed.set(carried.id, newId('x'))
  }
  if (renamed.size === 0) return fragment
  const arrived = (id: ID): ID => renamed.get(id) ?? id
  const repointed = <T extends Named>(item: T): T => (item.explainedBy === undefined ? item : { ...item, explainedBy: arrived(item.explainedBy) })
  const each = <T extends Named>(items: Record<ID, T>): Record<ID, T> => Object.fromEntries(Object.entries(items).map(([id, item]) => [id, repointed(item)]))
  const out: ClipboardFragment = { ...fragment, nodes: fragment.nodes.map(repointed), edges: fragment.edges.map(repointed) }
  out.explanations = Object.fromEntries(Object.values(fragment.explanations ?? {}).map((carried) => [arrived(carried.id), { ...carried, id: arrived(carried.id) }]))
  if (fragment.diagrams) {
    out.diagrams = Object.fromEntries(Object.entries(fragment.diagrams).map(([id, diagram]) => [id, { ...diagram, nodes: each(diagram.nodes), edges: each(diagram.edges) }]))
  }
  return out
}

/**
 * What pasting the fragment with its anchor layer on `activeLayerId` needs from the document: layers above and
 * below when it has too few to keep the fragment's storeys apart, and the diagrams inside the shapes when it
 * does not have them. Pure: the caller makes the changes, then places the fragment with `retargetFragment`.
 *
 * The caller has asked `asArriving` first: a diagram the document has under the same id is then the same diagram.
 * It is not added again, and the pasted shape opens the one that is there. The added diagrams are as they land, with
 * the ids that their files have once the caller has laid the files of the copy, and the explanations that their
 * shapes and connectors show are named with them (`explanations`).
 */
export function planPaste(fragment: ClipboardFragment, doc: ArchDocument, activeLayerId: ID): PastePlan {
  const active = Math.max(0, layerIndex(doc, activeLayerId))
  const top = doc.layers.length - 1
  const lookAt = new Map<number, LayerLook>()
  let highest = 0
  let lowest = 0
  for (const node of fragment.nodes) {
    const offset = layersAway(fragment, node)
    highest = Math.max(highest, offset)
    lowest = Math.min(lowest, offset)
    const look = ownEntry(fragment.layerLooks, node.layerId)
    if (look && !lookAt.has(offset)) lookAt.set(offset, look)
  }
  const lacking = storeysLacking(active, top, lowest, highest)
  const layersAbove = lacking.above.map((offset) => lookAt.get(offset) ?? null)
  const layersBelow = lacking.below.map((offset) => lookAt.get(offset) ?? null)

  const have = subDiagramsOf(doc)
  const opening = fragment.nodes.flatMap((node) => (node.explodesTo && !diagramIn(have, node.explodesTo) ? [node.explodesTo] : []))
  const landing = diagramsLanding(fragment, have, opening)
  const { past, insidePast } = boundsPast(fragment, doc, landing)
  const inside = insidePast ? [] : landing
  const withNewDiagram = insidePast ? 0 : opening.filter((id) => diagramIn(fragment.diagrams, id)).length

  const arriving = [...fragment.nodes, ...inside.flatMap((diagram) => Object.values(diagram.nodes))]
  const carried = carriedFiles(fragment, arriving)
  const files = landedIds(carried, withCarried(doc.files, carried, () => withRoom(doc)))
  const themes = themesOfPaste(fragment, doc)
  /** A shape of a diagram that is added: one that opens a diagram that did not come along opens none here. */
  const landed = (node: NodeItem): NodeItem => {
    const copy = insideLanded(node, doc, themes, files)
    if (copy.explodesTo && !diagramIn(have, copy.explodesTo) && !diagramIn(fragment.diagrams, copy.explodesTo)) delete copy.explodesTo
    return copy
  }
  const diagrams = inside.map((diagram) => diagramTurned(diagram, landed, (edge) => wireLanded(edge, doc)))
  const explanations = Object.values(explanationsShown(fragment, itemsIn(diagrams)) ?? {})
  const withoutModel = arriving.filter((node) => namesModel(node) && lostArtwork({ ...node, file: files.file(node) })).length
  return { layersAbove, layersBelow, diagrams, withNewDiagram, withoutDiagram: opening.length - withNewDiagram, explanations, files: carried, withoutModel, ...(past && { past }), ...(insidePast && { insidePast }) }
}

/** The diagrams of the copy that these ids open and `have` holds not, with everything further in, each once, as the copy has them. */
function diagramsLanding(fragment: ClipboardFragment, have: Record<ID, SubDiagram>, opening: readonly ID[]): SubDiagram[] {
  const found = new Map<ID, SubDiagram>()
  const wanted = [...opening]
  while (wanted.length > 0) {
    const id = wanted.pop()!
    const diagram = diagramIn(fragment.diagrams, id)
    if (!diagram || found.has(id) || diagramIn(have, id)) continue
    found.set(id, diagram)
    for (const node of Object.values(diagram.nodes)) if (node.explodesTo) wanted.push(node.explodesTo)
  }
  return [...found.values()]
}

/**
 * The bounds of a document that a paste would break (`pastBound` of the model), counted before anything is laid:
 * by its shapes and connectors alone, and by those with the diagrams that they bring. The loops and the Sankeys
 * between the copied shapes are not counted here: they are left out one by one where they find no room.
 */
function boundsPast(fragment: ClipboardFragment, doc: ArchDocument, diagrams: readonly SubDiagram[]): Pick<PastePlan, 'past' | 'insidePast'> {
  const stays = { ...tallyOf(liveDiagrams(doc).map((one) => one.content)), diagrams: Object.keys(subDiagramsOf(doc)).length, explanations: Object.keys(doc.explanations ?? {}).length, kinds: 0 }
  const shapes = { nodes: Object.fromEntries(fragment.nodes.map((node) => [node.id, node])), edges: Object.fromEntries(fragment.edges.map((edge) => [edge.id, edge])) }
  const pastWith = (inside: readonly SubDiagram[]): PastBound | undefined => {
    const shown = explanationsShown(fragment, [...fragment.nodes, ...fragment.edges, ...itemsIn(inside)])
    const explanations = Object.keys(shown ?? {}).filter((id) => !explanationOf(doc, id)).length
    return pastBound(stays, { ...tallyOf([shapes, ...inside]), loops: 0, diagrams: inside.length, explanations, kinds: 0 })
  }
  const past = pastWith([])
  if (past) return { past }
  return { insidePast: diagrams.length > 0 ? pastWith(diagrams) : undefined }
}

/** A paste as its pictures find room in the drawing: the fragment and the plan, and how many found none. */
export interface PasteWithRoom {
  fragment: ClipboardFragment
  plan: PastePlan
  unplaced: PicturesPast
}

/**
 * The paste with only the pictures that the drawing has room for: those of the explanations that it does not have
 * yet first, then those of the notes in the diagrams that come along, then those of the copied notes. One that
 * finds no room is gone in its copy. What was handed in is not changed.
 */
export function withPictureRoom(fragment: ClipboardFragment, plan: PastePlan, doc: ArchDocument): PasteWithRoom {
  const inside = itemsIn(plan.diagrams)
  const arriving = Object.values(explanationsShown(fragment, [...fragment.nodes, ...fragment.edges, ...inside]) ?? {}).filter((one) => !explanationOf(doc, one.id))
  const noted = (shape: NodeItem): NodeItem => (shape.pictures ? { ...shape, pictures: [...shape.pictures] } : shape)
  const diagrams = plan.diagrams.map((diagram) => diagramTurned(diagram, noted, (edge) => edge))
  const nodes = fragment.nodes.map(noted)
  const unplaced = picturesPast(doc, arriving, [...diagrams.flatMap((diagram) => Object.values(diagram.nodes)), ...nodes])
  const explanations = { ...fragment.explanations, ...Object.fromEntries(arriving.map((one) => [one.id, one])) }
  return {
    fragment: { ...fragment, nodes, ...(fragment.explanations && { explanations }) },
    plan: { ...plan, diagrams, explanations: plan.explanations.map((one) => explanations[one.id] ?? one) },
    unplaced,
  }
}

/**
 * The fragment ready to insert into `doc`: every shape is assigned a layer of that document, the anchor layer
 * landing on `activeLayerId` and the others keeping their distance from it (stopping at the top or the bottom
 * of the stack when the document has fewer layers: `planPaste` says which layers to add first so that it
 * never comes to that). A shape bound for a layer that is hidden or locked goes to the active layer instead,
 * where it can be seen and moved. Copies are never locked: a pasted shape that cannot be moved is of little
 * use. A copy opens the same diagram as its original as long as this document has that diagram (`planPaste`
 * names the ones to add when it does not); otherwise it arrives without one. Shapes copied from a diagram
 * drawn in another shape theme arrive in this document's theme: a diagram has one theme, and what is pasted
 * into it joins it. A copy shows the explanation its original showed where that came along or the document has
 * it; the ones that came along are handed on with the shapes (`explanations`), to be kept in the step that
 * inserts them.
 */
export function retargetFragment(fragment: ClipboardFragment, doc: ArchDocument, activeLayerId: ID): Fragment {
  const active = Math.max(0, layerIndex(doc, activeLayerId))
  const top = doc.layers.length - 1
  const diagrams = subDiagramsOf(doc)
  const themes = themesOfPaste(fragment, doc)
  /** The item as it arrives: without the name of an explanation that neither came along nor is in the document. */
  const explained = <T extends Named>(item: T): T => {
    if (item.explainedBy === undefined || explanationOf(fragment, item.explainedBy) || explanationOf(doc, item.explainedBy)) return item
    const { explainedBy: _lost, ...plain } = item
    return plain as T
  }
  const files = landedIds(fragment.files, doc.files)
  const nodes = fragment.nodes.map((node) => {
    const offset = layersAway(fragment, node)
    const wanted = doc.layers[Math.max(0, Math.min(top, active + offset))]
    const layer = wanted.visible && !wanted.locked ? wanted : doc.layers[active]
    // A file is the same file by its bytes: what the copy shows and wears has the id it has here, or is left out.
    const copy: NodeItem = { ...shapeLanded(node, themes, files), layerId: layer.id }
    delete copy.locked
    if (copy.explodesTo && !diagramIn(diagrams, copy.explodesTo)) delete copy.explodesTo
    return explained(copy)
  })
  const edges = fragment.edges.map(explained)
  const explanations = explanationsShown(fragment, [...nodes, ...edges])
  return explanations ? { nodes, edges, explanations } : { nodes, edges }
}
