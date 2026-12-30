import { artworkFor, artworkFromText, CLASSIC_THEME, defaultShapeTheme, lookArtwork, packArtwork, packPictureId, registerPackPictures, setLikeSource, setStandInTile, setTileSource, themeArtId } from '../art/registry'
import { bodyParts, wearFigure } from '../solid/body'
import type { ShapeParts } from '../solid/parts'
import { baseOf, solidOf } from '../solid/solid'
import { fallbackTile } from '../art/tile'
import { AWS_CATEGORY_TABLE, AWS_ROWS, awsWording } from './aws'
import { isOfAwsPackAway } from './awsPackAway'
import { AWS_RESOURCE_ROWS, awsResourceName } from './awsResources'
import { AWS_FOLDER } from './awsRowsRead'
import { cfnConcept } from './cfnConcepts'
import { hasGlyph } from '../glyphs'
import { isCopiedShapeId } from '../packs/id'
import { shapesOfRows } from '../packs/rowsAsShapes'
import { shippedPacks, shippedTable } from '../packs/shipped'
import type { ShapeSaid } from '../packs/shape'
import { shapesInOrder, takePack } from '../packs/take'
import type { PackTaken } from '../packs/take'
import { markWritten } from './formatMarks'
import { END_RISE_BOUNDS } from './geometry'
import { newId } from './ids'
import { newShapeTextSize, SHAPE_TEXT_SIZE } from './textSize'
import { wordsAreAll } from './wordsAreAll'
import type {
  ArchDocument,
  Color,
  DocSettings,
  EdgeFlow,
  EdgeItem,
  EdgeStyle,
  ID,
  Layer,
  NodeItem,
  NodeSim,
  NodeStyle,
  ShapeKind,
  Size3,
} from './types'

/* ------------------------------------------------------------------ palette */

export interface Swatch {
  id: string
  name: string
  color: Color
}

/** The colour palette offered in pickers (any hex colour can still be typed in). */
export const PALETTE: Swatch[] = [
  { id: 'white', name: 'White', color: '#ffffff' },
  { id: 'smoke', name: 'Smoke', color: '#dfe5ee' },
  { id: 'slate', name: 'Slate', color: '#8a94a6' },
  { id: 'ink', name: 'Ink', color: '#1d1f24' },
  { id: 'red', name: 'Red', color: '#ff6b63' },
  { id: 'orange', name: 'Orange', color: '#ff9a3d' },
  { id: 'yellow', name: 'Yellow', color: '#ffd23f' },
  { id: 'green', name: 'Green', color: '#2fc55e' },
  { id: 'teal', name: 'Teal', color: '#1fc8b8' },
  { id: 'sky', name: 'Sky', color: '#45b6ff' },
  { id: 'blue', name: 'Blue', color: '#3d6dff' },
  { id: 'violet', name: 'Violet', color: '#8f7df2' },
  { id: 'pink', name: 'Pink', color: '#ff7eb6' },
]

export function swatch(id: string): Color {
  return PALETTE.find((s) => s.id === id)?.color ?? '#ffffff'
}

/** Stronger line colours offered for connectors (plus 'auto'). */
export const LINE_COLORS: Swatch[] = [
  { id: 'ink', name: 'Ink', color: '#1d1f24' },
  { id: 'white', name: 'White', color: '#ffffff' },
  { id: 'slate', name: 'Slate', color: '#8a94a6' },
  { id: 'red', name: 'Red', color: '#e5383b' },
  { id: 'orange', name: 'Orange', color: '#f08a24' },
  { id: 'yellow', name: 'Yellow', color: '#f2c200' },
  { id: 'green', name: 'Green', color: '#1fa64a' },
  { id: 'teal', name: 'Teal', color: '#12a89b' },
  { id: 'blue', name: 'Blue', color: '#2f5fd0' },
  { id: 'violet', name: 'Violet', color: '#7a5af5' },
  { id: 'pink', name: 'Pink', color: '#e84f93' },
]

export const LAYER_COLORS: Color[] = ['#5b8cff', '#2fc5a0', '#f6a23c', '#e0669b', '#9a7df2', '#7ec242']

export interface BackgroundPreset {
  id: string
  name: string
  color: Color
}

export const BACKGROUNDS: BackgroundPreset[] = [
  { id: 'blueprint', name: 'Blueprint', color: '#0f2440' },
  { id: 'paper', name: 'Paper', color: '#f3f5f9' },
  { id: 'graphite', name: 'Graphite', color: '#1b1e24' },
  { id: 'white', name: 'White', color: '#ffffff' },
  { id: 'black', name: 'Black', color: '#000000' },
]

/* ------------------------------------------------------------- shape kinds */

/**
 * Where a node's label is drawn:
 * - face:   centred over the footprint, lying on the shape's top face
 * - below:  lying on the layer sheet just south (+Z) of the footprint, like an icon caption
 * - corner: title in the north-west corner of the footprint (zones)
 */
export type LabelPlacement = 'face' | 'below' | 'corner'

export interface KindSpec {
  kind: ShapeKind
  name: string
  /** One-line hint shown in tooltips. */
  hint: string
  size: Size3
  style: Partial<NodeStyle>
  label: string
  labelPlacement: LabelPlacement
  /** Smallest allowed footprint when resizing. */
  minSize: { width: number; depth: number }
}

export const DEFAULT_NODE_STYLE: NodeStyle = {
  fill: '#ffffff',
  stroke: 'auto',
  strokeWidth: 2,
  textColor: 'auto',
  fontSize: SHAPE_TEXT_SIZE,
  bold: true,
  italic: false,
  opacity: 1,
}

const H = 28

export const KINDS: Record<ShapeKind, KindSpec> = {
  roundedBox: {
    kind: 'roundedBox',
    name: 'Rounded box',
    hint: 'A step, service or any generic thing',
    size: { width: 160, depth: 80, height: H },
    style: { fill: '#ffffff' },
    label: 'Box',
    labelPlacement: 'face',
    minSize: { width: 40, depth: 30 },
  },
  box: {
    kind: 'box',
    name: 'Box',
    hint: 'A sharp-cornered block',
    size: { width: 160, depth: 80, height: H },
    style: { fill: '#dfe5ee' },
    label: 'Box',
    labelPlacement: 'face',
    minSize: { width: 40, depth: 30 },
  },
  diamond: {
    kind: 'diamond',
    name: 'Diamond',
    hint: 'A decision or branch point',
    size: { width: 150, depth: 110, height: H },
    style: { fill: '#2fc55e' },
    label: 'Decision',
    labelPlacement: 'face',
    minSize: { width: 60, depth: 50 },
  },
  ellipse: {
    kind: 'ellipse',
    name: 'Ellipse',
    hint: 'A start, end or state',
    size: { width: 130, depth: 90, height: H },
    style: { fill: '#45b6ff' },
    label: 'State',
    labelPlacement: 'face',
    minSize: { width: 40, depth: 40 },
  },
  hexagon: {
    kind: 'hexagon',
    name: 'Hexagon',
    hint: 'A gateway or boundary component',
    size: { width: 150, depth: 100, height: H },
    style: { fill: '#1fc8b8' },
    label: 'Gateway',
    labelPlacement: 'face',
    minSize: { width: 60, depth: 50 },
  },
  parallelogram: {
    kind: 'parallelogram',
    name: 'Parallelogram',
    hint: 'An input, output or result',
    size: { width: 170, depth: 80, height: H },
    style: { fill: '#1d1f24' },
    label: 'Result',
    labelPlacement: 'face',
    minSize: { width: 70, depth: 30 },
  },
  cloud: {
    kind: 'cloud',
    name: 'Cloud',
    hint: 'An agent or an external system',
    size: { width: 160, depth: 110, height: 32 },
    style: { fill: '#2fc55e' },
    label: 'Agent',
    labelPlacement: 'face',
    minSize: { width: 80, depth: 60 },
  },
  cylinder: {
    kind: 'cylinder',
    name: 'Cylinder',
    hint: 'A database or other store',
    size: { width: 120, depth: 120, height: 90 },
    style: { fill: '#3d6dff' },
    label: 'Database',
    labelPlacement: 'face',
    minSize: { width: 50, depth: 50 },
  },
  pipe: {
    kind: 'pipe',
    name: 'Pipe',
    hint: 'A queue, topic or stream',
    size: { width: 190, depth: 64, height: 64 },
    style: { fill: '#ff9a3d' },
    label: 'Queue',
    labelPlacement: 'face',
    minSize: { width: 80, depth: 30 },
  },
  person: {
    kind: 'person',
    name: 'Person',
    hint: 'A person, shown as a flat icon',
    size: { width: 64, depth: 72, height: 10 },
    style: { fill: '#ff6b3d', textColor: 'auto', fontSize: 13, bold: false },
    label: 'Person',
    labelPlacement: 'below',
    minSize: { width: 30, depth: 34 },
  },
  actor: {
    kind: 'actor',
    name: 'Standing figure',
    hint: 'A person or role, standing on the layer',
    size: { width: 56, depth: 56, height: 120 },
    style: { fill: '#ff9a3d', fontSize: 13, bold: false },
    label: 'User',
    labelPlacement: 'below',
    minSize: { width: 30, depth: 30 },
  },
  note: {
    kind: 'note',
    name: 'Sticky note',
    hint: 'A note to self or to the reader',
    size: { width: 150, depth: 150, height: 6 },
    style: { fill: '#ffd23f', strokeWidth: 0, bold: false },
    label: 'Note',
    labelPlacement: 'face',
    minSize: { width: 60, depth: 60 },
  },
  text: {
    kind: 'text',
    name: 'Text',
    hint: 'Free text on the layer',
    size: { width: 200, depth: 44, height: 0 },
    style: { fill: '#ffffff', strokeWidth: 0, fontSize: 20, bold: true },
    label: 'Text',
    labelPlacement: 'face',
    minSize: { width: 40, depth: 20 },
  },
  zone: {
    kind: 'zone',
    name: 'Zone',
    hint: 'A boundary that groups things: a system, team, network or context',
    size: { width: 440, depth: 300, height: 2 },
    style: { fill: '#8a94a6', strokeWidth: 2, opacity: 0.16, fontSize: 15, bold: true },
    label: 'Zone',
    labelPlacement: 'corner',
    minSize: { width: 120, depth: 80 },
  },
  art: {
    kind: 'art',
    name: 'Artwork',
    hint: 'A picture that stands up as a layered relief in 3D',
    size: { width: 96, depth: 96, height: 22 },
    // The name under a picture is set a little larger than a name inside a box: it has to carry on its own.
    style: { fill: '#8a94a6', strokeWidth: 0, fontSize: 17, bold: false },
    label: '',
    labelPlacement: 'below',
    minSize: { width: 24, depth: 24 },
  },
  image: {
    kind: 'image',
    name: 'Image',
    hint: 'A picture, logo or screenshot',
    size: { width: 220, depth: 150, height: 6 },
    style: { fill: '#ffffff', strokeWidth: 0, fontSize: 13, bold: false },
    label: '',
    labelPlacement: 'below',
    minSize: { width: 30, depth: 30 },
  },
}

/** Shapes listed in the tool rail, in order. */
export const BASIC_KINDS: ShapeKind[] = [
  'roundedBox',
  'box',
  'diamond',
  'ellipse',
  'hexagon',
  'parallelogram',
  'cloud',
  'cylinder',
  'pipe',
  'person',
  'actor',
  'note',
  'text',
  'zone',
]

/* ------------------------------------------------------- concept presets */

/** Sections of the concept library, in the order they are shown. The software-factory sections come first. */
export const CONCEPT_GROUPS = [
  'Agents',
  'Agent processes',
  'People',
  'Channels',
  'Triggers',
  'Workflows',
  'Harnesses',
  'Models',
  'Decisions',
  'Context',
  'Extensions',
  'Tools',
  'Work and code',
  'CI/CD',
  'Tests',
  'Environments',
  'Access and safety',
  'Flow',
  'Architecture',
] as const

export type ConceptGroup = (typeof CONCEPT_GROUPS)[number]

export interface ConceptSpec {
  id: string
  name: string
  group: ConceptGroup
  kind: ShapeKind
  label: string
  hint: string
  style?: Partial<NodeStyle>
  size?: Partial<Size3>
  sim?: Partial<NodeSim>
  /**
   * Id of the glyph (src/glyphs) on the concept's tile: docs/design/ai-factory-spec.md, 7.1, last column. A
   * concept that has one is never a bare shape in a theme with artwork: where the theme has no picture of it,
   * the `tiles` picture stands in, else a tile made from its basic shape, colour and this glyph (7.2). A concept
   * with none is as it always was, and a zone stays a region whatever it says.
   */
  glyph?: string
  /**
   * True for a shape that stays plain, where its own file says so (the shapes of the C4 model, whose boxes hold
   * words): in every theme it is its basic shape in its own colour, as in `classic`, and no theme draws a
   * picture of it.
   */
  plain?: true
  /** Everyday words the shape is also found by, where its own file gives them: the Library reads them before its own table of such words. */
  words?: string
  /** The id of the shape of the catalogue it runs as, where its own file names one (`runsLike`). */
  like?: string
  /**
   * Set on a concept that is a service of AWS, or a part of one. `category` is where AWS shelves it (the AWS part
   * of the library lists it there); its `group` is what it is in a factory. `like` is the concept of the catalogue
   * it runs as (`runsLike`); `short` is what people say and type ("S3"), which a tile shows and a search finds.
   * `wears` is the concept whose picture it is drawn with, where that is not its own (a resource type wears its service's).
   */
  aws?: { category: string; like?: string; short?: string; wears?: string }
}

/**
 * The packs that come with the app (the folders of builtin/), each read by the one loader on the shipped road,
 * in the order of the folders' names. A family of the Library is a pack, and so are a product's own shapes.
 * Their shapes are files and are the catalogue: whoever rules by the catalogue reads this list.
 */
export const SHIPPED_PACKS: PackTaken<ShapeKind, ConceptGroup>[] = []
const SHAPE_LISTS = { kinds: Object.keys(KINDS) as ShapeKind[], groups: CONCEPT_GROUPS, hasGlyph, shipped: shippedShape, awsCategories: AWS_CATEGORY_TABLE.map(([name]) => name), plain: true }
const FOLDERS = shippedPacks()
const FILES = FOLDERS.reduce((files, folder) => files + folder.shapes.length, 0)
const shapesTaken = (): ShapeSaid<ShapeKind, ConceptGroup>[] => SHIPPED_PACKS.flatMap((pack) => pack.shapes)
/** The shapes that the reading before this one took. */
let takenBefore: ShapeSaid<ShapeKind, ConceptGroup>[] = []
// A file can be like a shape of a folder that is read after its own, so the folders are read again while a
// reading takes more shapes than the one before it and a file is still left. A file that is like itself, like
// a file that is like it or like no shape is taken by no reading: the readings end, and it is said once.
do {
  takenBefore = shapesTaken()
  SHIPPED_PACKS.length = 0
  for (const found of FOLDERS) SHIPPED_PACKS.push(takePack(found, 'shipped', SHAPE_LISTS))
} while (shapesTaken().length > takenBefore.length && shapesTaken().length < FILES)
/**
 * The folders that hold their shapes as rows of a table (`shippedTable`), each read as every folder is. They are
 * kept here, beside the packs: their shapes are lists of their own beside `CONCEPTS`, and the folder whose table
 * the model reads holds the shapes of its rows once the rows are read. A folder whose table it does not read holds none.
 */
export const SHIPPED_ROW_PACKS: PackTaken<ShapeKind, ConceptGroup>[] = SHIPPED_PACKS.filter((pack) => shippedTable(pack.id) !== undefined)
for (const pack of SHIPPED_ROW_PACKS) SHIPPED_PACKS.splice(SHIPPED_PACKS.indexOf(pack), 1)
// A picture that a pack draws a shape of its own with is that shape's look in every icon set (`conceptLook`).
for (const pack of SHIPPED_PACKS) registerPackPictures(pack.id, pack.pictures)

/** A shape that comes with the app, by its id: the shapes a file can say it is like, whatever folder each is in. */
function shippedShape(id: string): ShapeSaid<ShapeKind, ConceptGroup> | undefined {
  return [...shapesTaken(), ...takenBefore].find((shape) => shape.id === id)
}

/**
 * Ready-made concepts: a shape + colour + label + flow behaviour.
 *
 * The default set is the software-factory pack (Agents … Tools): the parts of a factory where people and AI
 * agents turn intent into shipped software. 'Flow' and 'Architecture' are the general-purpose vocabularies.
 *
 * Each is a file, builtin/<pack>/shapes/<id>.json, and none is written here: a new file in a pack's folder is
 * a new concept. They stand in the order their files say (`order`), whatever pack each is of.
 */
export const CONCEPTS: ConceptSpec[] = shapesInOrder(SHIPPED_PACKS)

/* ------------------------------------------------------------- AWS's services */

/** AWS's categories in the order the AWS part of the library lists them, each with AWS's colour of it. */
export const AWS_CATEGORIES: ReadonlyArray<{ name: string; colour: Color }> = AWS_CATEGORY_TABLE.map(([name, colour]) => ({ name, colour }))

/**
 * The rows of AWS's table as shapes, read once by the loader of rows, after `CONCEPTS`: each row passes the
 * reader of a shape's file, as a file of a pack does. A row runs as a shape of the catalogue, whatever folder
 * that shape is in, and never as a row: the shapes a row can be like are one table, made here for all rows.
 */
const LIKED_BY_A_ROW = new Map(CONCEPTS.map((concept) => [concept.id, concept]))
const AWS_SHAPES = shapesOfRows(
  { services: AWS_ROWS, parts: AWS_RESOURCE_ROWS },
  { ...SHAPE_LISTS, shipped: (id) => LIKED_BY_A_ROW.get(id) },
  { wording: awsWording, partName: awsResourceName, colours: new Map(AWS_CATEGORY_TABLE) },
)

/**
 * AWS's services and their parts as concepts, a list of its own beside `CONCEPTS` (which stays what it is), made
 * from the rows of the one table, in the order the AWS part of the library lists them. The table's texts are AWS's
 * own; a concept says them in the app's wording (`awsWording`). Where a concept is shelved
 * (`aws.category`) is AWS's; what it is in a factory is the concept it runs like: its group, its basic shape, its
 * size and Basic's flow behaviour are that concept's. In Classic its colour is AWS's colour of its category.
 */
export const AWS_CONCEPTS: ConceptSpec[] = AWS_SHAPES.services

/**
 * AWS's resource icons as concepts (a bucket, a Lambda function), a list of its own beside
 * `AWS_CONCEPTS`, made from the parts of the same table as a service is made, in the same wording: named
 * "service: part", labelled and found by the part, run as a `service`. What it is for says whose part it is, in
 * the words people type: "Part of AWS S3" is how "s3 bucket" finds the bucket.
 */
export const AWS_RESOURCE_CONCEPTS: ConceptSpec[] = AWS_SHAPES.parts

/**
 * The rows of the table that became no shape, a sentence each: a row that the reader of a shape's file refuses
 * (one that runs as no shape of the catalogue) is left, and the other rows stand. Empty where every row was taken.
 */
export const AWS_ROWS_LEFT: readonly string[] = AWS_SHAPES.left

// The folder of the table holds the shapes of its rows as a pack holds its shapes: the services and then the
// parts, the very objects of the two lists above. With no such folder, or no row read, nothing holds them.
SHIPPED_ROW_PACKS.find((pack) => pack.id === AWS_FOLDER)?.shapes.push(...AWS_SHAPES.services, ...AWS_SHAPES.parts)

/**
 * Every pack that comes with the app, each folder once, in the order of the folders' names: the very objects of
 * `SHIPPED_PACKS` and of `SHIPPED_ROW_PACKS`, made once. Whoever lists what comes with the app reads this list.
 */
export const EVERY_SHIPPED_PACK: readonly PackTaken<ShapeKind, ConceptGroup>[] = FOLDERS.flatMap(({ id }) => [...SHIPPED_PACKS, ...SHIPPED_ROW_PACKS].filter((pack) => pack.id === id))

/** The three lists by id, made at the first question. */
let conceptsById: Map<string, ConceptSpec> | undefined

/**
 * The shapes of the packs a person copied into their workspace, by id: a list of its own beside the three, so
 * that the catalogue stays what the app comes with. Whoever reads those packs lays it, and lays it anew whenever
 * a pack comes, goes or changes. An id of such a shape names its pack (src/packs/id.ts), so it is none of the app's.
 */
let copiedConcepts: ReadonlyMap<string, ConceptSpec> = new Map()

/**
 * Lays the shapes that copied packs bring, in place of the ones laid before: those whose id names a pack, so that
 * none answers for a shape of the app's. Answers the shapes that stood, in their order: laid again, they stand as
 * the very same objects.
 */
export function layCopiedConcepts(concepts: readonly ConceptSpec[]): ConceptSpec[] {
  const stood = [...copiedConcepts.values()]
  copiedConcepts = new Map(concepts.filter((concept) => isCopiedShapeId(concept.id)).map((concept) => [concept.id, concept]))
  return stood
}

export function conceptById(id: string | undefined): ConceptSpec | undefined {
  if (!id) return undefined
  conceptsById ??= new Map([...CONCEPTS, ...AWS_CONCEPTS, ...AWS_RESOURCE_CONCEPTS].map((concept) => [concept.id, concept]))
  // A concept added to `CONCEPTS` after the first question is found by walking the list, and not kept.
  // A resource type of CloudFormation ("AWS::S3::Bucket") is no row of a list: it is made when it is first asked for.
  return conceptsById.get(id) ?? copiedConcepts.get(id) ?? CONCEPTS.find((c) => c.id === id) ?? cfnConcept(id, conceptById)
}

/** Whether an id is of the pack of AWS while this copy of the app does not hold that pack: the one rule (`awsPackAway.ts`), asked with the catalogue. */
export function isAwsIdAway(id: unknown): boolean {
  return isOfAwsPackAway(id, (asked) => conceptById(asked) !== undefined)
}

/** Whether the pack of AWS brought a shape to this copy of the app: its door stands, and nothing is said of a drawing, only where it did. */
export function awsPackLaysShapes(): boolean {
  return AWS_CONCEPTS.length > 0 || AWS_RESOURCE_CONCEPTS.length > 0
}

/**
 * The concept a concept runs as, by id: what an AWS concept is like (AWS Simple Queue Service runs as `queue`),
 * what a shape's own file says it is like, else the concept itself. For every rule of a run that is decided by
 * concept id.
 */
export function runsLike(id: string): string {
  const concept = conceptById(id)
  return concept?.aws?.like ?? concept?.like ?? id
}

// What stands in for a picture no theme has drawn (docs/design/ai-factory-spec.md, 7.2). The artwork registry
// keeps pictures by id and cannot know which concept an id names, so it is told here. Only a concept with a
// glyph has a fall-back; a zone stays a region, and a concept with no glyph stays the basic shape it is.
setTileSource((id) => {
  const concept = conceptById(id)
  return concept === undefined || concept.glyph === undefined || concept.kind === 'zone' ? undefined : fallbackTile(concept)
})

/** The plain shape of the catalogue whose tile a shape of the pack of AWS wears in a copy of the app that does not hold that pack. */
const WORN_WITHOUT_THE_PACK = 'external'

setStandInTile(isAwsIdAway, () => {
  const plain = conceptById(WORN_WITHOUT_THE_PACK)
  return plain === undefined ? null : fallbackTile(plain)
})

// A shape that comes with the app, says in its file what it is like and names a glyph is a tile of its own in every set, and no set's folder
// holds a file for it. The registry cannot read the files of the shapes, so it is told here what each of them is like.
const LIKE_OF_A_SHAPE_WITH_A_SIGN: ReadonlyMap<string, string> = new Map(SHIPPED_PACKS.flatMap((pack) => pack.shapes.flatMap((shape) => (shape.like === undefined || shape.glyph === undefined ? [] : [[shape.id, shape.like] as const]))))
setLikeSource((id) => LIKE_OF_A_SHAPE_WITH_A_SIGN.get(id))

/* ---------------------------------------------------------------- defaults */

export const DEFAULT_EDGE_STYLE: EdgeStyle = {
  color: 'auto',
  width: 2.5,
  dash: 'solid',
  arrowStart: 'none',
  arrowEnd: 'arrow',
  opacity: 1,
}

export const DEFAULT_NODE_SIM: NodeSim = { role: 'auto', rate: 0.6, delay: 0.3, routing: 'random' }

export const DEFAULT_EDGE_FLOW: EdgeFlow = { enabled: true, speed: 240, weight: 1, color: 'auto', size: 6 }

export const DEFAULT_SETTINGS: DocSettings = {
  background: BACKGROUNDS[0].color,
  layerSpacing: 240,
  showLayerPlanes: true,
  showGrid: true,
  showShadows: false,
  gridSize: 20,
  snapToGrid: true,
  labelMode: 'flat',
  // What a document that does not say is: one drawn with the basic shapes. New documents get the default theme.
  shapeTheme: CLASSIC_THEME,
  sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false },
}

export function resolveNodeSim(node: NodeItem): NodeSim {
  return { ...DEFAULT_NODE_SIM, ...node.sim }
}

export function resolveEdgeFlow(edge: EdgeItem): EdgeFlow {
  return { ...DEFAULT_EDGE_FLOW, ...edge.flow }
}

/* --------------------------------------------------------------- factories */

export interface NewNodeInput {
  kind?: ShapeKind
  concept?: string
  layerId: ID
  x?: number
  z?: number
  label?: string
  size?: Partial<Size3>
  style?: Partial<NodeStyle>
  id?: ID
  lift?: number
  rotation?: number
  sim?: Partial<NodeSim>
  /** The phase the shape comes in with (model/phases.ts). Null and absent: it is there from the first. */
  phase?: ID | null
  imageSrc?: string
  /** Id of a built-in artwork to make the shape from ("<theme>/<concept id>"; kind becomes 'art'). */
  art?: string
  /** The shape's own artwork as SVG text in the artwork format (kind becomes 'art'). */
  artSvg?: string
  /** The shape's body as parts, as `readParts` answers them (kind becomes 'art'; they win over artwork). */
  parts?: ShapeParts
  /**
   * The shape theme a concept is drawn in. Defaults to the theme new diagrams start with; the document store
   * passes the diagram's own theme.
   */
  theme?: string
  /**
   * The settings of the drawing that the shape is made for: its text comes at the usual size of its kind in the
   * share that the drawing says for the text on its shapes. A size said in `style` stays as said, and with no
   * drawing the shape has the usual size of its kind.
   */
  drawing?: Pick<DocSettings, 'shapeFontSize'>
}

/** How a concept looks in a shape theme: what a new shape of it starts with, and what a theme switch restyles to. */
export interface ConceptLook {
  kind: ShapeKind
  /** Built-in artwork id when the theme has artwork for the concept. */
  art?: string
  size: Size3
  style: NodeStyle
}

/**
 * Where a particular shape's name is drawn: on its top face, under it as a caption, or in its corner.
 * Prefer this over `KINDS[kind].labelPlacement` whenever you have the node: artwork decides for itself
 * (`data-label="face"` on its root puts the name on the picture), which only the node knows.
 */
export function nodeLabelPlacement(node: Pick<NodeItem, 'kind' | 'art' | 'artSvg'>): LabelPlacement {
  if (node.kind === 'art') return artworkFor(node)?.label === 'face' ? 'face' : 'below'
  return KINDS[node.kind].labelPlacement
}

/**
 * The look of a concept in a theme. A theme that has artwork for the concept gives an artwork shape with the
 * artwork's footprint and colour and the name as a caption; otherwise (always in the classic theme, and in
 * every theme for a concept that stays plain) it is the concept's basic shape.
 *
 * A concept with a glyph is never a bare shape in a theme with artwork: where the theme has no picture of its
 * own, the registry answers the theme's id for the concept with the `tiles` picture, else with a tile made at
 * run time (`fallbackTile`), so the look is an artwork shape that names its picture in its own theme. A concept
 * with no glyph is as it was (docs/design/ai-factory-spec.md, 7.2).
 *
 * A shape that its own pack draws (a picture beside its file: `packPictureId`) is an artwork shape with that
 * picture in EVERY theme, the classic one and a set that is not there too, whether or not it stays plain: the
 * same look whatever the theme, so a switch of theme leaves it. What its file says of its style holds over the
 * picture's body colour, as a person's colour does.
 */
/**
 * What a new shape of the outline `kind` takes of a concept's style: all of it, but for the font where the
 * shape is no text and no note. The font is drawn on those two alone, and the name of any other shape would
 * come in it.
 */
function styleFor(concept: ConceptSpec, kind: ShapeKind): Partial<NodeStyle> | undefined {
  if (concept.style?.font === undefined || wordsAreAll({ kind })) return concept.style
  const { font: _font, ...rest } = concept.style
  return rest
}

export function conceptLook(concept: ConceptSpec, themeId: string): ConceptLook {
  const ownId = packPictureId(concept.id)
  const artId = ownId ?? themeArtId(themeId, concept.aws?.wears ?? concept.id)
  const artwork = lookArtwork(artId)
  // A zone is a region that holds other shapes: it stays a region whatever is drawn for it. A shape that stays
  // plain stays its outline likewise, but for the picture of its own pack.
  if (artId && artwork && concept.kind !== 'zone' && (ownId !== null || !concept.plain)) {
    return {
      kind: 'art',
      art: artId,
      size: { width: artwork.width, depth: artwork.depth, height: artwork.height ?? KINDS.art.size.height },
      style: { ...DEFAULT_NODE_STYLE, ...KINDS.art.style, ...(ownId !== null && styleFor(concept, 'art')), fill: fillOfConcept(concept, { kind: 'art', art: artId }) },
    }
  }
  const spec = KINDS[concept.kind]
  return {
    kind: concept.kind,
    size: { ...spec.size, ...concept.size },
    style: { ...DEFAULT_NODE_STYLE, ...spec.style, ...concept.style, fill: fillOfConcept(concept, { kind: concept.kind }) },
  }
}

/**
 * The fill a shape comes in before anybody gives it one: THE ONE ANSWER, asked by the maker of a new shape
 * (`conceptLook`, `createNode`) and by the choice "Default" of a fill (model/shapeColours.ts), so that the two
 * cannot differ. A picture comes in the colour its body was drawn in, but a pack's own picture in the colour
 * the pack's file says, where it says one. Any other shape comes in the colour of its concept, else of its outline.
 */
export function newShapeFill(shape: Pick<NodeItem, 'kind' | 'art' | 'artSvg' | 'concept'> & Partial<Pick<NodeItem, 'parts'>>): Color {
  // A figure of parts is no picture of its concept: it comes in the colour of every figure.
  return fillOfConcept(bodyParts(shape) ? undefined : conceptById(shape.concept), shape)
}

/** `newShapeFill` of a shape whose concept is handed as it is said: `conceptLook` is asked of concepts that no list holds. */
function fillOfConcept(concept: ConceptSpec | undefined, shape: Pick<NodeItem, 'kind' | 'art' | 'artSvg'>): Color {
  const said = concept?.style?.fill
  const artwork = shape.kind !== 'art' ? null : shape.artSvg ? artworkFromText(shape.artSvg) : lookArtwork(shape.art)
  if (!artwork) return said ?? KINDS[shape.kind].style.fill ?? DEFAULT_NODE_STYLE.fill
  const packsOwn = concept !== undefined && shape.art !== undefined && packPictureId(concept.id) === shape.art
  return (packsOwn ? said : undefined) ?? artwork.bodyFill
}

/**
 * Builds a complete node from a kind, a concept preset or artwork, plus overrides.
 * A concept is drawn the way its shape theme draws it (see `conceptLook`); asking for a `kind` explicitly keeps
 * that basic shape whatever the theme.
 */
export function createNode(input: NewNodeInput): NodeItem {
  const concept = conceptById(input.concept)
  // A shape of parts stands on its base: the size its solid has when it is fitted (into the size that was asked
  // for, where one was). Parts that cannot be built make no figure, and the shape is what the rest makes it.
  const built = input.parts ? solidOf(input.parts) : null
  const figure = built?.ok ? built.solid : null
  const ownArt = !figure && input.artSvg ? artworkFromText(input.artSvg) : null
  const namedArt = !figure && !ownArt && input.art ? packArtwork(input.art) : null
  const artwork = ownArt ?? namedArt
  const look = concept && !input.kind && !artwork && !figure ? conceptLook(concept, input.theme ?? defaultShapeTheme()) : null

  const kind: ShapeKind = artwork || figure ? 'art' : (look?.kind ?? input.kind ?? concept?.kind ?? 'roundedBox')
  const spec = KINDS[kind]
  const sim = { ...concept?.sim, ...input.sim }
  const size: Size3 = figure
    ? baseOf(figure, input.size)
    : artwork
    ? { width: artwork.width, depth: artwork.depth, height: artwork.height ?? spec.size.height, ...input.size }
    : look
      ? { ...look.size, ...input.size }
      : { ...spec.size, ...concept?.size, ...input.size }
  const style: NodeStyle = artwork
    ? { ...DEFAULT_NODE_STYLE, ...spec.style, ...input.style }
    : look
      ? { ...look.style, ...input.style }
      : { ...DEFAULT_NODE_STYLE, ...spec.style, ...(concept && styleFor(concept, kind)), ...input.style }
  // The drawing sizes what the kind, the concept, the theme and the artwork say: a size of the maker's own stays.
  if (input.drawing && input.style?.fontSize === undefined) style.fontSize = newShapeTextSize(style.fontSize, input.drawing)
  const node: NodeItem = {
    id: input.id ?? newId('n'),
    layerId: input.layerId,
    kind,
    label: input.label ?? (figure ? input.parts?.name : undefined) ?? concept?.label ?? spec.label,
    position: { x: input.x ?? 0, z: input.z ?? 0 },
    lift: input.lift ?? 0,
    size,
    rotation: input.rotation ?? 0,
    style,
  }
  if (concept) node.concept = concept.id
  // A copy that does not hold the pack of AWS makes the plain shape, which keeps the id that was asked.
  else if (input.concept !== undefined && isAwsIdAway(input.concept)) node.concept = input.concept
  if (Object.keys(sim).length > 0) node.sim = sim
  if (input.imageSrc) node.imageSrc = input.imageSrc
  if (input.phase) node.phase = input.phase
  if (figure) wearFigure(node, input.parts)
  else if (ownArt) node.artSvg = input.artSvg
  else if (namedArt) node.art = input.art
  else if (look?.art) node.art = look.art
  // Asked last, of the shape as it is made: its picture and its concept are on it.
  if (input.style?.fill === undefined) node.style.fill = newShapeFill(node)
  return node
}

export interface NewEdgeInput {
  source: ID
  target: ID
  id?: ID
  label?: string
  routing?: EdgeItem['routing']
  sourceSide?: EdgeItem['source']['side']
  targetSide?: EdgeItem['target']['side']
  /** Where along its side each end attaches, -1 … 1 (see `EdgeEnd.offset`); only with a side of n, s, e or w. */
  sourceOffset?: number
  targetOffset?: number
  /** How high on its shape the target end meets it, over 0 up to 1 (see `EdgeEnd.rise`); anything else is left out. */
  targetRise?: number
  style?: Partial<EdgeStyle>
  flow?: Partial<EdgeFlow>
  waypoints?: EdgeItem['waypoints']
  /** Where the label stands along the line, 0 … 1 (see `EdgeItem.labelAlong`); anything else is left out. */
  labelAlong?: number
  /** The phase the connector comes in with (model/phases.ts). Null and absent: it is there from the first. */
  phase?: ID | null
}

function edgeEnd(nodeId: ID, side: EdgeItem['source']['side'] = 'auto', offset?: number, rise?: number): EdgeItem['source'] {
  const compass = side === 'n' || side === 's' || side === 'e' || side === 'w'
  const end: EdgeItem['source'] =
    !compass || typeof offset !== 'number' || !Number.isFinite(offset) ? { nodeId, side } : { nodeId, side, offset: Math.max(-1, Math.min(1, offset)) }
  // A rise is held to its bounds: the foot, less and what is no number leave no key.
  if (typeof rise === 'number' && rise > END_RISE_BOUNDS.least) end.rise = Math.min(rise, END_RISE_BOUNDS.most)
  return end
}

export function createEdge(input: NewEdgeInput): EdgeItem {
  const edge: EdgeItem = {
    id: input.id ?? newId('e'),
    source: edgeEnd(input.source, input.sourceSide, input.sourceOffset),
    target: edgeEnd(input.target, input.targetSide, input.targetOffset, input.targetRise),
    routing: input.routing ?? 'orthogonal',
    label: input.label ?? '',
    style: { ...DEFAULT_EDGE_STYLE, ...input.style },
  }
  if (input.flow) edge.flow = { ...input.flow }
  if (input.waypoints?.length) edge.waypoints = input.waypoints.map((p) => ({ ...p }))
  if (typeof input.labelAlong === 'number' && input.labelAlong >= 0 && input.labelAlong <= 1) edge.labelAlong = input.labelAlong
  if (input.phase) edge.phase = input.phase
  return edge
}

export function createLayer(name: string, index = 0, id?: ID): Layer {
  return {
    id: id ?? newId('l'),
    name,
    visible: true,
    locked: false,
    color: LAYER_COLORS[((index % LAYER_COLORS.length) + LAYER_COLORS.length) % LAYER_COLORS.length],
  }
}

/** The name of the layer that every new diagram starts with. */
export const FIRST_LAYER_NAME = 'Layer 1'

/** The one empty layer that every new diagram starts with. */
export function createFirstLayer(id?: ID): Layer {
  return createLayer(FIRST_LAYER_NAME, 0, id)
}

export function createDocument(name = 'Untitled diagram'): ArchDocument {
  const base = createFirstLayer()
  return {
    format: markWritten('drawing'),
    version: 1,
    id: newId('d'),
    name,
    layers: [base],
    groundLayerId: base.id,
    nodes: {},
    edges: {},
    settings: { ...DEFAULT_SETTINGS, shapeTheme: defaultShapeTheme(), sim: { ...DEFAULT_SETTINGS.sim } },
    views: [],
  }
}
