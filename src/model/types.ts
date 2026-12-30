import type { Movie } from './movie'
import type { ShapeDiffers } from './shapeDiffers'

/**
 * Superglass document model.
 *
 * COORDINATES (read this first)
 * - World space is three.js-style, Y up. One model unit is roughly one "diagram pixel"
 *   (a typical box is 160 × 80 units), so numbers feel like Miro/draw.io numbers.
 * - Every layer is a horizontal plane (the XZ plane) at some elevation Y.
 * - A 2D diagram maps onto a layer as: diagram x → world X, diagram y (down the screen) → world Z.
 *   Seen from the Top view (camera looking down −Y, screen-up = −Z) a layer looks exactly like the 2D diagram.
 * - Compass names are used for sides so they stay unambiguous in 3D:
 *   n = −Z (top of the screen in Top view), s = +Z, w = −X, e = +X, up = +Y, down = −Y.
 */
import type { BrandKept } from '../look/brand'
import type { PartLook } from '../solid/look'
import type { ShapeParts } from '../solid/parts'
import type { DocFile } from '../files/table'
import type { Cover } from './cover'
import type { FactoryFolder } from './factoryFolder'
import type { DecisionTable } from './decisions'
import type { HeadsSaid } from './headsSaid'
import type { LineMeaning } from './lineMeaning'
import type { LoopLogic } from './loopLogic'
import type { Today } from './today'

export type ID = string

/** CSS hex colour, `#rrggbb`. */
export type Color = string
/** A colour, or `'auto'` meaning "pick a readable ink for the current background / fill". */
export type AutoColor = Color | 'auto'

export type ShapeKind =
  | 'box' // sharp rectangle
  | 'roundedBox' // rounded rectangle (the default "thing")
  | 'diamond' // decision
  | 'ellipse' // circle / ellipse
  | 'hexagon'
  | 'parallelogram' // input / output / result
  | 'cloud' // agent / external system
  | 'cylinder' // database: upright cylinder
  | 'pipe' // queue / stream: a cylinder lying along X
  | 'person' // flat person icon (reads like the 2D icon from above)
  | 'actor' // standing 3D figure
  | 'note' // sticky note
  | 'text' // free text, no body
  | 'zone' // flat translucent boundary / group region with a title
  | 'image' // picture on a thin slab
  | 'art' // artwork: a layered relief built from a small SVG (see src/art)

/** Position of a footprint centre on its layer plane. */
export interface Vec2 {
  x: number
  z: number
}

export interface Vec3 {
  x: number
  y: number
  z: number
}

/** width → X extent, depth → Z extent (the "height" of the shape in a 2D diagram), height → Y extrusion. */
export interface Size3 {
  width: number
  depth: number
  height: number
}

export interface NodeStyle {
  fill: Color
  /** Outline colour. `'auto'` derives a darker/lighter shade of the fill. */
  stroke: AutoColor
  /** Outline width in world units. 0 hides the outline. */
  strokeWidth: number
  /** The outline in dashes or dots. Absent: a solid line. Never stored as solid. Drawn on a zone; any other shape keeps the word. */
  dash?: ShapeDash
  /** Label colour. `'auto'` picks black or white for contrast against the fill (or the background for text/zone/person). */
  textColor: AutoColor
  /** The colour of the mark drawn on a picture. Absent: the picture's own colours. */
  markColor?: AutoColor
  /** Label size in world units. */
  fontSize: number
  bold: boolean
  italic: boolean
  /** 0..1 */
  opacity: number
  /** The font the shape's words are set in. Absent: the usual font. */
  font?: ShapeFont
  /** How the shape's icon is drawn. Absent: as its picture was made. */
  iconMode?: IconMode
  /** How strongly it glows, over 0 up to 1. Absent: no glow. Never stored as 0. */
  glow?: number
  /** What the look of the drawing took of this shape, each as it was drawn (./drawn.ts). Absent: the look took nothing that its tables do not give back. */
  fillDrawn?: Color
  markColorDrawn?: AutoColor | 'none'
  opacityDrawn?: number
  strokeDrawn?: AutoColor
  textColorDrawn?: AutoColor
  /** The picture that fills the shape: the id of a picture of the document's table of files (./pictureFill.ts). Absent: the fill alone. The fill stays under it. */
  picture?: ID
  /** The width of one tile of that picture, in world units. Absent: the picture lies once. Never without `picture`. */
  pictureTile?: number
  /** The colour where a fill that runs starts (./fillRun.ts). Absent: the fill is one colour. Never without `fillTo`; `fill` is then the middle of the two. */
  fillFrom?: Color
  /** The colour where that fill ends. Absent: the fill is one colour. Never without `fillFrom`. */
  fillTo?: Color
  /** Which way that fill runs: `right`, `up` or `left`, or a word of a newer build, which runs downward here. Absent: downward. Never stored as `down`, never without the two colours. */
  fillDirection?: string
  /** How the name of this shape is shown, whatever the drawing says for the others (./labelFloats.ts). Absent: as the drawing has it. A word equal to the drawing's is kept. */
  labelMode?: LabelMode
  /** The sign that the first line of this shape's label begins with, whatever is typed or sent (./prompt.ts): one line of 1 to 12 characters that the monospace font draws. Absent: the label is kept as it comes. The sign is part of the label: no painter adds it, and nothing lays it when a file opens. */
  prompt?: string
  /** How the words of this shape's label are coloured: `shell` draws them as the lines of a shell, each command in the colour of the text and each answer in a softer ink (../look/labelInks.ts). No colour is stored. Absent: one ink. Another short word is kept as written and drawn in one ink. */
  inks?: string
  /** How round the corners are, in world units: over 0 up to 50,000 (./radiusWord.ts). Absent: as the kind has them. Never stored as 0. Answered for a box, a rounded box and a zone; any other shape keeps the word. */
  radius?: number
  /** Whether the corners are cut straight (./radiusWord.ts). `cut`: cut where they would be round, all four, by the size that `radius` says. Absent: round. Another word is kept as written and drawn round. Answered for a box, a rounded box and a zone; any other shape keeps the word. */
  corner?: string
  /** What a zone draws in the place of its wall (./zoneWords.ts). `brackets`: four corner brackets, and no dash. Absent: the wall, or the `dash`. Another word is kept as written and draws the wall or the dash. Answered for a zone; any other shape keeps the word. */
  frame?: string
  /** How a zone lays its title (./zoneWords.ts). `tab`: on a plate in its north-west corner. Absent: in the corner, with no plate. Another word is kept as written and lays the title in the corner. Answered for a zone; any other shape keeps the word. */
  titleAs?: string
  /** How strong the floor of a zone is drawn, from 0 to 1, in the place of `opacity` (./zoneStrengths.ts). 0: no floor. Absent: as strong as `opacity` says. Answered for a zone; any other shape keeps the word. */
  fillOpacity?: number
  /** The share, from 0 to 1, of its strength at which the frame of a zone is drawn: its wall, its line, its dashes, dots or brackets and the tab under its title (./zoneStrengths.ts). 0: no frame. Absent: the whole. Answered for a zone; any other shape keeps the word. */
  strokeOpacity?: number
  /** The share, from 0 to 1, of its strength at which the title of a zone is drawn (./zoneStrengths.ts). Absent: the whole. Kept by every shape; no painter reads it yet. */
  labelOpacity?: number
}

/**
 * How what leaves a marked shape is drawn from there on (`NodeItem.mark`; the rule is src/workMark): a matter
 * of drawing alone, which no number of a run and no path of a dot knows of.
 */
export interface WorkMark {
  /** The colour of its tile (AI factory) or of its dot (Basic), in place of its kind's or its connector's. */
  color: Color
  /**
   * Id of a glyph (src/glyphs) printed on its tile in AI factory, in place of its kind's. Absent: the kind's
   * glyph, which says what the work is.
   */
  glyph?: string
  /** The form of its tile in AI factory. Absent: the rounded tile every piece of work has. */
  form?: MarkForm
}

/** The forms a mark may give its tile (`WorkMark.form`): told apart from the rounded tile and from each other at a tile's smallest size. */
export type MarkForm = 'dot' | 'diamond' | 'triangle'

export type NodeRole = 'auto' | 'source' | 'process' | 'sink'
export type NodeRouting = 'random' | 'all' | 'roundRobin'

/** Data-flow behaviour of a node. Stored as a partial; see `resolveNodeSim`. */
export interface NodeSim {
  /** auto: a node with no inbound flow edges is a source, one with no outbound flow edges is a sink. */
  role: NodeRole
  /** Packets per second emitted while acting as a source. */
  rate: number
  /** Seconds a packet dwells in the node before moving on. */
  delay: number
  /** How outgoing edges are chosen: one at random (weighted), all of them, or one after another. */
  routing: NodeRouting
}

/** What a shape was before its drawing was turned to a notation: the id of a ready-made shape, or the basic outline that it was made as. */
export type WasSort = string | { kind: ShapeKind }

/**
 * What a shape is made as: a ready-made shape of the catalogue, or a basic outline. `was`: what the shape was before
 * a turn of notation, where this is the shape of a notation that it is written as (`NodeItem.was`).
 */
export type KindChoice = { concept: string; was?: WasSort } | { kind: ShapeKind }

/**
 * From the phase `from` on a shape differs from what it is just before: it is another shape (a ready-made one or
 * a basic outline, never both), or it differs in what `ShapeDiffers` names, or both. It says at least one thing
 * beside `from`.
 */
export type LaterShape = { from: ID } & ShapeDiffers & (KindChoice | { concept?: undefined; was?: undefined; kind?: undefined })

/**
 * `WasSort` as a shape says it. `set`: the sizes and the words of its style that somebody had set to the very value
 * that the notation starts with, by their names (`width`, `fill`): they are kept when the shape turns back.
 */
export type ShapeWas = WasSort | (({ concept: string } | { kind: ShapeKind }) & { set: string[] })

export interface NodeItem {
  id: ID
  layerId: ID
  /** The word of its group: the shapes of one layer that wear the same word are a group (`model/group.ts`, which alone reads it). Absent: in no group. */
  groupId?: ID
  kind: ShapeKind
  label: string
  /**
   * How the label reads. 'markdown': the label of a sticky note is a small document, as typed (`readsAsMarkdown` of
   * model/noteDoc.ts answers for it). Absent: plain words.
   */
  labelAs?: 'markdown'
  /**
   * The pictures of a sticky note that reads as Markdown: a line of its label names one by its number
   * ("picture 2" is the second). Each is embedded, or "" for a picture that is gone, whose place stays so that
   * every other number stays its own. Four at the most (model/noteDocPictures.ts answers for the list).
   * Absent: none.
   */
  pictures?: string[]
  /** Centre of the footprint on the layer plane. */
  position: Vec2
  /** Extra elevation of the node's base above its layer plane (usually 0). */
  lift: number
  size: Size3
  /**
   * Degrees about the vertical axis, clockwise when viewed from above (same sense as rotation in 2D design tools).
   * three.js: `mesh.rotation.y = -degToRad(rotation)`; SVG: `rotate(+rotation)`.
   */
  rotation: number
  style: NodeStyle
  /** Id of the architecture concept preset this node was created from (informational). */
  concept?: string
  /**
   * What this ready-made shape was before its drawing was turned to a notation (C4, a threat model, plain shapes).
   * A run reads it before `concept`, and by it the shape turns back. Only beside a `concept`, and it goes when the
   * shape is given another one (model/become.ts). Absent: it is what it was made as.
   */
  was?: ShapeWas
  sim?: Partial<NodeSim>
  /** Data URL of the picture for kind 'image'. */
  imageSrc?: string
  /**
   * Id of the file this shape shows (see `ArchDocument.files`). For kind 'image': a picture is shown as the shape's
   * picture, any other file as a file shape. For kind 'art': a stored 3D model, which stands.
   */
  file?: ID
  locked?: boolean
  /** A short word of a person or an agent on where the shape stands, such as planned, built or tested. Absent: it has none. Never stored empty. */
  state?: string
  /** The id of the account that an account zone stands for, as text on one line. Absent: it has none. Never stored empty. */
  accountId?: string
  /** Id of the sub-diagram this shape "explodes" into (see `ArchDocument.diagrams`). Several shapes may share one. */
  explodesTo?: ID
  /**
   * For the "Diagram" shape: the place of the diagram it links to, a path relative to the workspace's folder
   * (`payments.superglass.json`). Read through `placeOfLink` (model/linkedDiagram.ts). Never stored empty.
   */
  linkedDiagram?: string
  /** For kind 'art': the id of a built-in artwork, "<theme>/<concept id>" (see src/art/registry.ts). */
  art?: string
  /** For kind 'art': the shape's own artwork as SVG text in the artwork format; takes precedence over `art`. */
  artSvg?: string
  /**
   * For kind 'art': the shape's body written as parts (boxes, cylinders, rods and the like: src/solid/parts.ts), a
   * solid that stands on the shape's base. A shape holds parts or artwork, never both.
   */
  parts?: ShapeParts
  /** How single parts look, where they are not plainly solid (src/solid/look.ts). Beside `parts` alone, and never empty. */
  partsLook?: PartLook[]
  /** What the shape does in an AI factory run, where it differs from its concept's defaults (`resolveNodeFactory`). */
  factory?: Partial<NodeFactory>
  /** Id of the explanation this shape shows (see `ArchDocument.explanations`). Several items may share one. */
  explainedBy?: ID
  /**
   * The mark of what leaves this shape in a run: the work (AI factory) or the data (Basic) that leaves it is
   * drawn this way through every later shape, unless it left a marked shape before: the first mark stays.
   * Absent: it is drawn as it comes. Never stored empty.
   */
  mark?: WorkMark
  /** A person's word on where a run starts. true: a start point. false: not one, whatever the drawing reads as. Absent: as the drawing reads. */
  startPoint?: boolean
  /** The same word on where a run ends. */
  endPoint?: boolean
  /** The phase this shape comes in with (model/phases.ts). Absent: it is there from the first. Never the first phase's id. */
  phase?: ID
  /** The phase this shape is gone from: not there as of it nor after. Absent: it stays. */
  until?: ID
  /** How this shape differs from a later phase on, in the order of the phases, one entry a phase at the most, each from what the shape is just before. Absent: it is the same in every phase. Never stored empty. */
  later?: LaterShape[]
}

export type AnchorSide = 'auto' | 'n' | 's' | 'e' | 'w' | 'up' | 'down'

export interface EdgeEnd {
  nodeId: ID
  /** Which side of the node the connector attaches to. `'auto'` picks the best side for the route. */
  side: AnchorSide
  /**
   * Where along the side the connector attaches, from -1 to 1 (see `sideAnchor` in geometry/outline.ts): 0 is
   * the middle; on the north and south sides -1 is the west end and 1 the east end; on the east and west sides
   * -1 is the north end and 1 the south end. The sides are those of the stage, however the shape is rotated.
   * Absent = the middle, or a lane of its own when several connectors share the side (the router spreads them).
   * Only read when `side` is n, s, e or w; the store drops it otherwise.
   */
  offset?: number
  /**
   * How high on its shape the connector meets it, as a share of the height of the shape, over 0 up to 1: 0.5 is
   * the middle, 1 the top. Absent: near the foot, where every connector met a shape before. Never stored as 0.
   * Not read on the sides up and down.
   */
  rise?: number
  /**
   * The shape, in the diagram this end's shape opens, that the connector goes in at (on `target`) or comes out
   * of (on `source`). Absent: the app chooses the way in, and work leaves when the inside is done. One level deep.
   */
  inside?: ID
  /**
   * Where on the outline of the shape `inside` names the connector is drawn to meet it, when a person put it
   * there. Absent: the app chooses the place. Only read beside `inside`, and it leaves with it.
   */
  insideAt?: InsidePlace
}

/** A place on a shape's outline, as an end of a connector has one: a side and where along it, from -1 to 1 (`EdgeEnd.offset`). */
export interface InsidePlace {
  side: 'n' | 's' | 'e' | 'w'
  offset: number
}

export type EdgeRouting = 'straight' | 'orthogonal' | 'curved'
export type DashStyle = 'solid' | 'dashed' | 'dotted'
/** The dashes a shape's outline can have: a solid outline is said by no word. */
export type ShapeDash = Exclude<DashStyle, 'solid'>
/** What an end of a connector wears. A bar is a short line across the end, lying against the shape. */
export type ArrowHead = 'none' | 'arrow' | 'dot' | 'bar'

export interface EdgeStyle {
  /** `'auto'` = readable ink for the current background. */
  color: AutoColor
  /** Line width in world units. */
  width: number
  dash: DashStyle
  arrowStart: ArrowHead
  arrowEnd: ArrowHead
  /** 0..1 */
  opacity: number
  /** The size of the connector's text, in world units. Absent: the drawing's (src/model/textSize.ts). */
  fontSize?: number
  /** The colour of the connector's text. Absent: the colour of its line, or the ink that reads on a plate of its own colour (./colors.ts). */
  textColor?: Color
  /** The colour of the plate under the connector's text. Absent: the colour of the page. */
  textBackground?: Color
  /** The font of the connector's text. Absent: the usual one. */
  font?: ShapeFont
  /** How strongly it glows, over 0 up to 1. Absent: no glow. Never stored as 0. */
  glow?: number
  /** The colour that the look of the drawing took, as it was drawn (./drawn.ts). */
  colorDrawn?: AutoColor
  /** How its line moves: a short plain word. Absent: it stands still. A word that no build draws is kept as written. */
  animate?: string
  /**
   * Whether a plate is drawn under the connector's text: a short plain word. `none`: no plate is drawn, whatever
   * colour `textBackground` says, and the line still stops at the text (./colors.ts). Absent: a plate. Another
   * word is kept as written and drawn as a plate.
   */
  textPlate?: string
}

/** Data-flow behaviour of an edge. Stored as a partial; see `resolveEdgeFlow`. */
export interface EdgeFlow {
  /** Whether packets may travel along this edge. */
  enabled: boolean
  /** World units per second. */
  speed: number
  /** Relative likelihood of being chosen by 'random' routing at the source node. */
  weight: number
  /** Packet colour. `'auto'` = the edge's own colour. */
  color: AutoColor
  /** Packet radius in world units. */
  size: number
}

/**
 * A bend point of a connector between two layers, for the flat view that lays the layers apart: how far it lies from
 * the middle of the shape at that end, on the page. See ./bendsApart.ts.
 */
export interface ApartBend extends Vec2 {
  end: 'source' | 'target'
}

export interface EdgeItem {
  id: ID
  source: EdgeEnd
  target: EdgeEnd
  routing: EdgeRouting
  label: string
  /** Where the label stands along the route, from 0 (its start) to 1 (its end). Absent: where the router puts it. */
  labelAlong?: number
  /** What a loop says of itself (./loopLogic.ts). Only on a connector from a shape to itself. Absent: it says nothing. */
  logic?: LoopLogic
  /** What the connector says of its two shapes, in one word (./lineMeaning.ts). trusts: the shape at its start trusts the shape at its end. Absent: it says nothing. */
  means?: LineMeaning
  style: EdgeStyle
  /** Which arrowheads of `style` an operation or a person said (./headsSaid.ts): those stay where the app lays a look anew. Absent: none. */
  headsSaid?: HeadsSaid
  /** True where an operation or a person chose the dots of a line that looks just as the app draws a relation (`noteDashSaid` of ./factory.ts): they stay where the app lays a look anew. Absent: nobody did, or the look says so itself. */
  dashSaid?: true
  flow?: Partial<EdgeFlow>
  /** Optional manual bend points on the layer plane, visited in order between source and target. */
  waypoints?: Vec2[]
  /**
   * Bend points for the flat view that lays the layers apart (`DocSettings.layersApart`), where the two shapes lie in
   * two parts of the page: drawn there in the place of `waypoints`, and nowhere else. In order from source to target.
   */
  waypointsApart?: ApartBend[]
  /** What the connector is in an AI factory run, where it differs from the defaults (`resolveEdgeFactory`). */
  factory?: Partial<EdgeFactory>
  /** Id of the explanation this connector shows (see `ArchDocument.explanations`). Several items may share one. */
  explainedBy?: ID
  /** The phase this connector comes in with (model/phases.ts). Absent: it is there from the first. Never the first phase's id. */
  phase?: ID
  /** The phase this connector is gone from: not there as of it nor after. Absent: it stays. */
  until?: ID
  /** The amount that the connector carries (./sankey.ts): a number from 0 up, as written. Absent: it carries none. Without `sankey` it is kept and read by nothing. */
  value?: number
  /** The id of the Sankey that the connector is a band of, where it also says a `value` and joins two different shapes. Absent: a plain connector. */
  sankey?: ID
  /** The band is the one that goes back in its ring. Never stored false. */
  back?: true
  /** How far the middle of the band is pulled across the flow, in units of the page (./sankey.ts). Only on a band, and never stored nought. Absent: no bend. */
  bow?: number
}

export interface Layer {
  id: ID
  name: string
  visible: boolean
  locked: boolean
  /** Tint used for the layer's sheet and its chip in the layers panel. */
  color: Color
  /**
   * How solid the layer's sheet is in the 3D view, from 0 (see-through: the glass sheet, and what a layer with
   * no number has) to 1 (solid: a floor that hides what lies under it). Never stored as 0.
   */
  solid?: number
  /**
   * The layer's sheet is outline only in the 3D view: no surface at all, its outer edge a striped line, its name
   * tag as it is (the far left of the pane's slider, one notch left of see-through). Never stored false, and
   * never beside a number: a sheet that is outline only keeps no `solid`.
   */
  outlineOnly?: true
  /**
   * The box that the layer keeps of its sheet on its plane: the middle (`sheetX`, `sheetZ`) and the size
   * (`sheetWidth`, `sheetDepth`). All four or none: a layer with none has the sheet that is worked out from its
   * shapes. Read and written through src/model/layerSheet.ts; where the sheet then lies is src/model/sheetPlace.ts.
   */
  sheetDepth?: number
  sheetWidth?: number
  sheetX?: number
  sheetZ?: number
  /**
   * The outline of the layer's sheet in the 3D view: "rounded", "circle", "diamond" or "hexagon". A layer with
   * no word has the square sheet, which is never stored as a word. A word that this build does not draw is kept
   * as it is written and its sheet is drawn square. Read and written through src/model/layerSheet.ts.
   */
  sheetShape?: string
  /**
   * The layer stands beside the layer before it in the list, at the same height of the stack, each on a sheet
   * of its own. Never stored false, and never on the lowest layer of a list. Read and written through
   * src/model/storey.ts.
   */
  beside?: true
  /**
   * How strongly the edge of the layer's sheet glows in the 3D view, above 0 up to 1: a soft line of light along
   * the border of the sheet, on the stage and in every picture of that view. A layer with no number has no
   * glowing edge. Never stored as 0. Read and written through src/model/layerSheet.ts.
   */
  sheetGlow?: number
  /**
   * How much more of the layer's colour its solid sheet wears in the 3D view, above 0 up to 1: 1 is the strongest
   * colour on which the names on the sheet stay easy to read, which is worked out for each canvas. A layer with no
   * number has the quiet wash of its colour. A sheet that is see-through or outline only keeps the number and does
   * not show it. Never stored as 0. Read and written through src/model/layerSheet.ts.
   */
  sheetTint?: number
}

export type LabelMode = 'flat' | 'billboard'
export type GridStyle = 'lines' | 'dots' | 'scanlines'

export interface SimSettings {
  /** Global time multiplier for the data-flow simulation. */
  speed: number
  /** Safety cap on simultaneously travelling packets. */
  maxPackets: number
  /** Seed for the simulation's random number generator (same seed → same run). */
  seed: number
  /** Show per-node processed counters while the simulation runs. */
  showCounters: boolean
}

export interface DocSettings {
  /** Scene background colour (belongs to the document, like a slide background). */
  background: Color
  /** The least vertical distance between consecutive layers (more over a tall shape). 0 collapses the stack into one flat sheet. */
  layerSpacing: number
  showLayerPlanes: boolean
  showGrid: boolean
  /** Shapes cast soft shadows onto the sheets and each other in the 3D view. Off unless the user turns it on. */
  showShadows: boolean
  /** Grid cell size, also the snapping increment. */
  gridSize: number
  snapToGrid: boolean
  /** The colour of the grid. Absent: the ink reckoned from the canvas colour. */
  gridColor?: Color
  /** How the grid is drawn: a word of `GRID_STYLES` (src/model/choices.ts); any other word is kept and draws lines. Absent: lines. */
  gridStyle?: string
  /** flat: labels lie on the top face; billboard: labels float above the node and face the camera. */
  labelMode: LabelMode
  /**
   * The shape theme: which set of artwork concept shapes are drawn with ('classic' = the basic shapes).
   * See src/art/registry.ts and model/themes.ts. Switching it re-skins the diagram without changing it.
   */
  shapeTheme: string
  /** The share of its opacity the rest keeps while a step is lit (src/factory/dim.ts). Absent: reckoned from the background. */
  dimLevel?: number
  /** The size of the text on every connector that says none of its own, in world units. Absent: the usual one (src/model/textSize.ts). */
  connectorFontSize?: number
  /**
   * The size of the name on a plain box, in world units: the number by which every text on the shapes of this
   * drawing was last sized together (src/model/textSize.ts). Each shape goes on saying its own size. Absent: the usual one.
   */
  shapeFontSize?: number
  /** The size of the name of every layer beside its sheet in the 3D view, in world units. Absent: the usual one (src/model/textSize.ts). */
  layerFontSize?: number
  /** The look that the whole drawing was turned to (src/look/palette.ts). A record for the way back: nothing draws from it. Absent: as drawn. */
  palette?: DrawingLook
  /** The canvas colour that the look replaced, for the way back. Absent where it replaced none. */
  paletteOver?: Color
  /** The brand that the whole drawing wears (src/look/brand.ts): its rules, by which what is made later joins it. Nothing draws from it: the colours stand at the shapes. Absent: none. */
  brand?: BrandKept
  /**
   * Three or more curved connectors of one colour, width and dash between the same two zones or shapes are drawn
   * side by side (src/geometry/bundles.ts). Absent: each connector is drawn alone. Never stored false.
   */
  bundles?: true
  /**
   * In the flat view and the flat files each layer lies below the one above it, wherever its shapes stand in the 3D
   * view (./layersApart.ts). Absent: every layer lies where its shapes stand. Never stored false.
   */
  layersApart?: true
  /**
   * The drawing explains something and nobody runs it: what is about running it rests, whatever its shapes are
   * (./saysNoWork.ts). Absent: what the drawing holds decides. Never stored false.
   */
  explains?: true
  sim: SimSettings
  /** The picture of the canvas: the id of a picture of the document's table of files (./pictureFill.ts). Absent: the background alone. The background stays under it. */
  backgroundPicture?: ID
  /** The width of one tile of that picture, in world units. Absent: the picture lies once. Never without `backgroundPicture`. */
  backgroundPictureTile?: number
  /** The colour where a canvas that runs starts (./fillRun.ts). Absent: the canvas is one colour. Never without `backgroundTo`; `background` is then the middle of the two. */
  backgroundFrom?: Color
  /** The colour where that canvas ends. Absent: the canvas is one colour. Never without `backgroundFrom`. */
  backgroundTo?: Color
  /** Which way that canvas runs: `right`, `up` or `left`, or a word of a newer build, which runs downward here. Absent: downward. Never stored as `down`, never without the two colours. */
  backgroundDirection?: string
}

/** A look that a whole drawing can be turned to. */
export type DrawingLook = 'dark' | 'neon'

/** A font that a shape's words or the label of a connector may be set in, beside the usual one. */
export type ShapeFont = 'mono'

/** A way an icon may be drawn, beside as its picture was made: in the shape's fill and one ink, or as an outline. */
export type IconMode = 'mono' | 'outline'

export type Projection = 'perspective' | 'orthographic'

export interface CameraPose {
  position: [number, number, number]
  target: [number, number, number]
  projection: Projection
  /** Orthographic zoom factor (ignored for perspective). */
  zoom: number
}

export interface SavedView {
  id: ID
  name: string
  pose: CameraPose
  /** The diagram opens with this view. On one saved view of a diagram at the most (model/startView.ts). */
  start?: true
  /** The diagram opens turning slowly. Only on the view that carries `start` (model/startView.ts). */
  slowTurn?: true
}

/**
 * A point on a side of a loop. `at` is how far along the straight way between the two tips of the loop the point
 * stands, on the trip of its list: 0 at the tip where that trip begins, 1 at the tip where it ends. `by` is how many
 * times as far from that straight way the line lies there as the plain side of the loop does: 1 leaves the line
 * where it is, 2 is twice as far out, a half is half as far.
 */
export interface HomeLoopBendPoint {
  at: number
  by: number
}

/**
 * What people call a loop: from its home out to its end and back. A thing of its own: never a connector, and no
 * run reads it. In code it is a HOME LOOP: `loop` alone means a connector from a shape to itself (loopLogic.ts).
 */
export interface HomeLoop {
  id: ID
  /** A shape of the same diagram: the loop leaves it and comes back to it. */
  home: ID
  /** Another shape of the same diagram, never the home. */
  end: ID
  /** Its own colour, the same in every view: never 'auto'. */
  color: Color
  /** The shapes it passes on its trip from its home to its end, in the order it meets them. Left out when there is none. */
  out?: ID[]
  /** The shapes it passes on its trip from its end back to its home, in the order it meets them. Left out when there is none. */
  back?: ID[]
  /** How wide it is: half its width over half its length, above 0 and at most 1, which is a full circle. Left out: the usual width for its length. Asked through `homeLoopWide`. */
  wide?: number
  /** The points that bend its way out, in the order of `at`: six at the most. Left out where that side is plain. Asked through `homeLoopBends`. */
  outBends?: HomeLoopBendPoint[]
  /** The points that bend its way back. */
  backBends?: HomeLoopBendPoint[]
  /** What the loop says on its way out, drawn on that trip. Left out where it says nothing: never an empty text. Asked through `homeLoopLabel`. */
  outLabel?: string
  /** What the loop says on its way back. Left out where it says nothing. */
  backLabel?: string
  /** The trip that is not drawn. One at the most, so a loop always shows; left out when both are drawn. Asked through `homeLoopTripShown`. */
  hidden?: 'out' | 'back'
}

/** What can be changed of a loop that is there. `hidden: 'none'` draws both trips again. A text that is null, empty or blanks alone takes the text of that trip away. A width that is null gives the usual width again. The points of a side that are null are taken away: that side is plain again; a list stands in the place of the points of that side, held to the one rule of the points of a loop. */
export type HomeLoopPatch = Partial<Pick<HomeLoop, 'home' | 'end' | 'color'>> & { hidden?: NonNullable<HomeLoop['hidden']> | 'none'; outLabel?: string | null; backLabel?: string | null; wide?: number | null; outBends?: readonly HomeLoopBendPoint[] | null; backBends?: readonly HomeLoopBendPoint[] | null }

/**
 * A bar of a Sankey by hand: how far it stands from the place where the layout lays it, in units of the page,
 * and how high it is. Each is left out where the layout says it: never nought along or across, never empty.
 */
export interface SankeyHand {
  /** Along the flow, toward +x. */
  x?: number
  /** Across the flow. */
  z?: number
  /** Its upright height, in the place of the height that its column has. */
  height?: number
  /**
   * Whether the drawing follows the place that `x` and `z` say: true, the bar stands that far from where the
   * Sankey lays it; false, it stands where the Sankey lays it. Only beside `x` or `z`. The step that settles a
   * drawing sets it, in a Sankey that is laid the same at every asking only where its entries say it; the
   * laying and "Tidy the order" read the bar as it says. A file may say it and it is kept as said.
   */
  followed?: boolean
}

/**
 * A Sankey: a picture of amounts that flow from bar to bar. Its bars are ordinary shapes and its bands are
 * ordinary connectors that carry an amount (`EdgeItem.value`) and name it (`EdgeItem.sankey`); this record holds
 * the rest and lists no members. Read through model/sankey.ts, which holds every bound.
 */
export interface Sankey {
  id: ID
  /** The corner of its frame toward the top left of the page. */
  at: Vec2
  /** The frame's length along the flow, which runs toward +x. */
  along: number
  /** The frame's room across the flow (z). */
  across: number
  /** What is counted ("$", "TWh", "%"): one line. Left out: plain numbers. */
  unit?: string
  /** The word of its style. A word that this build does not know is kept as written. Left out: read as `ribbons`. */
  style?: string
  /** The word of its colours, kept as `style` is. Left out: read as `drawing`. */
  theme?: string
  /** How many units each column stands lower than the one before it in 3D. Left out: 0, flat. */
  fall?: number
  /** A bar's column where somebody set it, by the id of its shape. Left out where none is set: never an empty record. */
  columns?: Record<ID, number>
  /** Where a bar stands by hand, by the id of its shape. Left out where none does: never an empty record. */
  hand?: Record<ID, SankeyHand>
}

/** The content of one diagram: its layers, shapes, connectors, loops, Sankeys and saved views. */
export interface DiagramContent {
  /** Ordered bottom → top. */
  layers: Layer[]
  /** The ground layer: it sits at elevation 0 while no layer below it needs more space. Layers below it get negative elevations. */
  groundLayerId: ID
  nodes: Record<ID, NodeItem>
  edges: Record<ID, EdgeItem>
  /** In the order they were made. Left out (or undefined) when there is none; read through model/homeLoop.ts. */
  loops?: Record<ID, HomeLoop>
  /** In the order they were made. Left out (or undefined) when there is none; read through model/sankey.ts alone. */
  sankeys?: Record<ID, Sankey>
  views: SavedView[]
}

/** A diagram that one or more shapes "explode" into: a full diagram of its own, with its own layers. */
export interface SubDiagram extends DiagramContent {
  id: ID
  name: string
  /** The colour that this diagram is drawn on, alone: without the picture and the run of the document's canvas. Absent: the background of the document. A look of the drawing covers it. Read through ./backgroundOf.ts. */
  background?: Color
  /** Where this diagram is a copy of a diagram of the workspace: the id of that one. Absent: it is no copy, or one further in (`copyLevel`). Written and read through ./copyNote.ts. */
  copyOf?: string
  /** Beside `copyOf`: the phase of the original that the copy shows, by its name, where somebody asked for one. */
  copyPhase?: string
  /** Of a diagram further in of such a copy: the id that it has in the original. Never beside `copyOf`. */
  copyLevel?: ID
  /** Beside `copyOf` or `copyLevel`: what each thing of this diagram was when it was copied, as short hashes (./copyPrint.ts). Absent: not known. */
  copyPrint?: string
  /** Beside `copyOf`: somebody asked that this copy follows its original. It does only where the workspace noted that too (server/copies.ts). */
  copyLive?: true
}

/** One level of the trail back to the root while a sub-diagram is open: the diagram that was left to get here. */
export interface DiagramFrame extends DiagramContent {
  /** Which diagram this content belongs to: a sub-diagram id, or null for the root. */
  diagramId: ID | null
  /** The shape in this diagram that was exploded to go one level deeper. */
  viaNodeId: ID
}

/** A run of words of an explanation: its marks and, at the most, one address (http, https or mailto: `linkOf`). */
export interface ExplanationRun {
  text: string
  strong?: true
  em?: true
  code?: true
  link?: string
}

/** The level of a heading under the first: the number of hashes it is typed with. The first is said by no level. */
export type HeadingDepth = 2 | 3 | 4 | 5 | 6

/**
 * One block of an explanation: a paragraph, a heading, a list of items, a picture, a block of code, or a video. Data,
 * never markup. A picture is embedded (`pictureOf` of model/explanationRead.ts) and says what it shows; one with
 * no `src` is a picture that is not there, kept in its place. A heading says its `level` only in the blocks of a
 * sticky note (model/noteDocBlocks.ts): an explanation's heading has none, in a file and on the page. A block of
 * code is one text, its lines to the letter, with no runs: nothing in it carries a mark or a link. It stands in
 * the blocks of a sticky note alone. A video is named by the eleven letters that YouTube names it by, with the
 * name a person gave it and the second it starts at: no address is kept, the app makes every address from the
 * letters (model/explanationVideo.ts). It stands in an explanation alone, never in a sticky note.
 */
export type ExplanationBlock =
  | { block: 'text'; runs: ExplanationRun[] }
  | { block: 'heading'; runs: ExplanationRun[]; level?: HeadingDepth }
  | { block: 'list'; ordered: boolean; items: ExplanationRun[][] }
  | { block: 'picture'; src?: string; alt: string }
  | { block: 'code'; text: string }
  | { block: 'video'; id: string; name: string; start?: number }

/**
 * A person's own words about one or more items, shown where an item that names it is pointed at
 * (model/explanation.ts). A thing of the document: written once, shown by many, changed once.
 */
export interface Explanation {
  id: ID
  blocks: ExplanationBlock[]
}

/**
 * One phase of a drawing's plan ("Today", "Pilot", "Scale"): model/phases.ts says what is there as of it. A
 * shape and a connector of any diagram name it by its id (`phase`, `until`).
 */
export interface Phase {
  id: ID
  /** 1 to 40 characters; no two phases of a drawing have the same name, letter case aside. */
  name: string
  /** One sentence on what the phase is. At most 200 characters. */
  about?: string
  /** What is different in the numbers from this phase on. Each holds for the whole run: none has a `from` or an `until`. At most 40. */
  changes?: ScenarioChange[]
}

/**
 * A document: one root diagram plus the sub-diagrams its shapes explode into.
 *
 * The top-level `layers / groundLayerId / nodes / edges / views` are ALWAYS the diagram that is open on the
 * stage. Normally that is the root. While a sub-diagram is open (`openDiagramId` set), they hold that
 * sub-diagram's live content, `trail` holds the diagrams underneath it (root first), and the open diagram's own
 * entry in `diagrams` is out of date until it is closed. Everything that draws or edits "the diagram" therefore
 * needs no special case. Files are always written in the root-open form (`flattenToRoot` in model/diagrams.ts).
 */
export interface ArchDocument extends DiagramContent {
  /** The mark of a drawing, as it is written (`markWritten('drawing')` of model/formatMarks.ts). */
  format: string
  version: 1
  id: ID
  name: string
  settings: DocSettings
  /** Diagrams that shapes explode into, by id. Absent or empty when there are none. */
  diagrams?: Record<ID, SubDiagram>
  /**
   * The files this document uses, by id (src/files/table.ts): named from a shape by `NodeItem.file`. An entry's
   * bytes lie in the workspace's store under its hash, or inside the entry. Absent when there are none.
   */
  files?: Record<ID, DocFile>
  /** The sub-diagram that is open on the stage; absent or null at the root. */
  openDiagramId?: ID | null
  /** The diagrams underneath the open sub-diagram, the root first. Absent or empty at the root. */
  trail?: DiagramFrame[]
  /** The AI factory part of the document: scenarios, kinds of work, office hours, kept runs. See `factoryOf`. */
  factory?: FactoryDoc
  /**
   * The drawing's phases in order, the first being today's (model/phases.ts). Absent or empty: the drawing has
   * no phases and everything is there. At most 12.
   */
  phases?: Phase[]
  /**
   * The explanations that shapes and connectors show, by id (`explainedBy`), in any diagram of the document.
   * Absent when there are none: an explanation lives as long as an item shows it (model/explanation.ts).
   */
  explanations?: Record<ID, Explanation>
  /** The decisions recorded on this drawing (model/decisions.ts). Absent while no number was ever given. */
  decisions?: DecisionTable
  /** What a person typed for the design document's first page (model/cover.ts). Absent while nothing was typed. */
  cover?: Cover
  /** The files of the factory folder that the drawing was made from, as they were read (model/factoryFolder.ts). Absent where it was made from none. */
  factoryFolder?: FactoryFolder
}

/** Deep-partial style patches accepted by update actions. */
export type NodePatch = Partial<Omit<NodeItem, 'id' | 'style' | 'size' | 'position' | 'sim' | 'factory'>> & {
  style?: Partial<NodeStyle>
  size?: Partial<Size3>
  position?: Partial<Vec2>
  sim?: Partial<NodeSim>
  /** Merged field by field; `outcomes` and `facts`, when given, replace the whole map. A field set to undefined goes back to the default. */
  factory?: Partial<NodeFactory>
}

export type EdgePatch = Partial<Omit<EdgeItem, 'id' | 'style' | 'flow' | 'source' | 'target' | 'factory'>> & {
  style?: Partial<EdgeStyle>
  flow?: Partial<EdgeFlow>
  source?: Partial<EdgeEnd>
  target?: Partial<EdgeEnd>
  /** Merged field by field. A field set to undefined goes back to the default. */
  factory?: Partial<EdgeFactory>
}

export type LayerPatch = Partial<Omit<Layer, 'id'>>

export interface Selection {
  nodeIds: ID[]
  edgeIds: ID[]
}

/* ------------------------------------------------------------- AI factory */

/** Scenario time in seconds. A run starts at 0; the scenario's clock says which day and hour that is. */
export type Seconds = number

/** Id of a kind of work: a built-in one (`WORK_KINDS` in model/factory.ts) or one of the document's own. */
export type WorkKindId = string

/** A kind of thing that travels through a factory: a request, a task, a pull request, a model call. */
export interface WorkKind {
  id: WorkKindId
  /** Singular and lower case, as it reads in a sentence: "pull request". */
  name: string
  color: Color
  /** Id of a glyph (src/glyphs) drawn on the item. */
  glyph: string
}

/** What a shape does when work reaches it. */
export type StationRole =
  | 'source' // work starts here: a trigger, a person asking, a stream of events
  | 'work' // something is done to the work here: an agent, a step, a person, a model, a tool, a store
  | 'wait' // work is held here until whatever comes next can take it: a queue, an inbox, a timer
  | 'none' // takes no part in a run: a zone, a note, a title

/** Who or what does the work at a shape. */
export type Doer = 'agent' | 'code' | 'person' | 'system'

/**
 * What a shape knows for a run. Stored as a partial on the shape; `resolveNodeFactory` (model/factory.ts) fills
 * in the rest from the shape's concept. Times are in seconds, money in dollars, shares from 0 to 1.
 */
export interface NodeFactory {
  role: StationRole
  by: Doer
  /** How many pieces of work it handles at once: agents running, people, runners, machines, calls. 0 = no limit. */
  workers: number
  /** Typical time one piece of work takes here. */
  takes: Seconds
  /** How much that time varies: 0 always the same, 0.5 some, 1 a long tail. A source: 0 like a clock, 1 at random. */
  varies: number
  /**
   * When it works: all the time, only in the document's office hours, or not at all. 'closed' is how a fault,
   * a person who is away and a kill switch are written: as a change with a `from` and an `until`. A closed
   * shape starts no visit; a visit under way goes on to its end; work waits at its door.
   * (Was 'never' for a few hours of 23 November: the validator reads 'never' as 'closed'.)
   */
  hours: 'always' | 'office' | 'closed'
  /** Most pieces of work that may wait here; one more is turned away. 0 = no limit. */
  holds: number
  /** Longest a piece of work waits here before it leaves as timed out. 0 = for ever. Where work is gathered: how long it gathers. */
  patience: Seconds
  /** Gathers this many pieces of work and passes them on as one. 0 = each on its own. */
  gathers: number
  /** Waits for every part of a split piece of work and passes on one. */
  joins: boolean
  /** The ways a visit can end, each with the share of visits that end that way. The first is the main one. Empty = always "done". */
  outcomes: Record<string, number>
  /** When several connectors lead on for the same outcome: one of them takes the work, or each gets a copy. */
  sends: 'one' | 'all'
  /** Times one piece of work may come here before it leaves as given up. 0 = no limit. */
  laps: number
  /** The kind of work that leaves here: what a source sends, what work becomes here. '' = it leaves as it came. */
  makes: WorkKindId | ''
  /** A source: typical time between two arrivals. 0 = it sends only when a scenario or a person asks. */
  every: Seconds
  /** Money one visit costs. */
  cost: number
  /** Money an hour of work here costs: a machine, a person's time. */
  costPerHour: number
  /** Tokens one visit uses. */
  tokens: number
  /** Share of visits that crash. */
  fails: number
  /** After a crash the visit carries on where it was (true) or starts again (false). */
  resumes: boolean
  /** Share of visits here that leave the work flawed without anyone knowing: a change that looks right and is wrong. */
  flaws: number
  /** Chance that flawed work is caught here. The visit then ends with this shape's first outcome that is bad or a warning. */
  catches: number
  /** Most money the zone this shape stands in may spend in a run (the whole diagram when it stands in none). 0 = no limit. */
  budget: number
  /** What is said about the shape but neither drawn nor simulated: its model, its owner, whether it is built yet. */
  facts: Record<string, string>
}

/** What a connector is in a run. */
export type LinkRole =
  | 'flow' // a hand-off: the work travels on along it
  | 'call' // a request and its answer: something goes out along it and the answer comes back, the work stays where it is
  | 'uses' // while it works, the shape at the start holds one unit of the shape at the end: a computer, a licence
  | 'link' // a relationship only (runs on, instance of, governs, inspects): nothing travels

/** What a connector knows for a run. Stored as a partial; see `resolveEdgeFactory`. */
export interface EdgeFactory {
  role: LinkRole
  /** The kind of work that travels here. '' = a hand-off keeps the kind it has; a call has the usual kind for what is called. */
  carries: WorkKindId | ''
  /** A hand-off: the outcome that sends work this way. '' = any outcome that is not bad and that no other connector of the shape asks for. */
  on: string
  /** Hand-offs for the same outcome: how often this one is taken beside the others. A call: the share of visits that make it. */
  share: number
  /** A call: how many times one visit makes it. */
  times: number
  /** A call: the caller lets go of its worker and of what it uses while it waits for the answer. */
  parks: boolean
  /** A hand-off: taken only by work of this kind. '' = by work of any kind. */
  only: WorkKindId | ''
}

/** A shape of a diagram of the document. `diagram` absent = the main diagram (ids are unique within one diagram only). */
export interface NodeRef {
  node: ID
  diagram?: ID
}

export interface EdgeRef {
  edge: ID
  diagram?: ID
}

/** Work a scenario sends on purpose. */
export interface ScenarioStart {
  /** The shape it enters at: a source, or any shape, where it arrives as if it had been handed over. */
  at: NodeRef
  /** Seconds after the start of the run. */
  when: Seconds
  /** How many arrive together (default 1). */
  count?: number
  /** Sent as this kind instead of what the shape makes. */
  kind?: WorkKindId
  /**
   * What this piece of work is called: "Acme, March close". The name tag, the lists and the traces say it.
   * With a `count` above 1 it names the first of them only; the others are named by their kind and number.
   */
  label?: string
}

/**
 * How a shape looks from a step of a story on: its name, its state, its fill colour or several of them, under
 * the shape's own keys, or `asDrawn` alone, which shows the shape as the drawing has it again. A look says a
 * state or says none. A look that says a name, a state or a colour may say `forThisStep`: it then holds at its
 * step alone, and from the next step on the shape is as it was before. A look never writes the shape.
 */
export type StepLook = NodeRef &
  ((Pick<ShapeDiffers, 'label' | 'state'> & { style?: Pick<NonNullable<ShapeDiffers['style']>, 'fill'>; forThisStep?: true; asDrawn?: undefined }) | { asDrawn: true; label?: undefined; state?: undefined; style?: undefined; forThisStep?: undefined })

/** A shape or a connector that takes part in a step of a story beside the work, of that step alone: the work is not moved and no run reads it. */
export type StepLight = NodeRef | EdgeRef

/** One connector travelled in a step. */
export interface StepHop extends EdgeRef {
  /** Against the arrow. Never needed for a call: its answer comes back by itself. */
  back?: boolean
  /** What the work is called on this hop when its kind's name is not enough: "tax form". */
  label?: string
}

/** One step of a told scenario: what moves, and what to say. */
export interface ScenarioStep {
  id: ID
  /** The connectors travelled, all at once: one for a plain hop, several for a split. Empty = a caption with nothing moving. */
  hops: StepHop[]
  /** The caption. */
  say: string
  /** A short name for lists ("CI goes red"). Lists use the first words of `say` when it is absent. */
  title?: string
  /** What the caption points at when nothing moves. */
  at?: NodeRef
  /** For the presenter. Never on the stage. */
  notes?: string
  /** The work starts again at the shape this step leaves: nothing travels to it. True or absent, and only on a step of one hop. */
  startsAgain?: true
  /**
   * Shapes that come onto the stage with this step. When any step of a scenario has this, a shape named by a
   * step is on the stage only from that step on; shapes no step names are on the stage throughout.
   */
  shows?: NodeRef[]
  /** How shapes look from this step on, or at this step alone where a look says `forThisStep`, each look laid in its order. Absent where the step changes no look. */
  looks?: StepLook[]
  /** The shapes and connectors that take part in this step beside the work, of this step alone. Absent where the step names none. */
  lights?: StepLight[]
  /** The camera a person chose for the step: the whole diagram, or a pose as a saved view keeps one. Read and kept; nothing in the first wave writes it. */
  shot?: 'whole' | SavedView['pose']
}

/** Something that is different from the drawing in a scenario: a what-if, or a fault for a while. */
export interface ScenarioChange {
  /** One shape, one connector, or every shape of a concept. */
  target: NodeRef | EdgeRef | { concept: string }
  /** The properties that are different: of `NodeFactory` for shapes, of `EdgeFactory` for a connector. */
  set: Partial<NodeFactory> | Partial<EdgeFactory>
  /** In force from this moment (default: the start) until this one (default: the end). */
  from?: Seconds
  until?: Seconds
  /** Why, in words: shown where changes are listed and on the timeline. */
  say?: string
}

export type MeasureId =
  | 'done' | 'failed' | 'dropped' | 'open'
  | 'leadTime' | 'leadTimeSlow'
  | 'waiting' | 'line' | 'busy'
  | 'cost' | 'costPerDone' | 'tokens'
  | 'peopleTime' | 'touches' | 'laps'
  | 'longestWait' // the longest single wait, at a shape or anywhere
  | 'doneShare'   // the share of what started that was done
  | 'escaped'     // flawed work that ended as done

/** Something that should be true at the end of a run. */
export interface ScenarioCheck {
  measure: MeasureId
  /** At one shape; the whole run when absent. */
  at?: NodeRef
  is: 'under' | 'over'
  value: number
  /** In words: "nobody waits for review longer than a day". */
  say?: string
}

export interface ScenarioClock {
  /** The day of the week the run starts on, 0 = Monday … 6 = Sunday, and the hour of that day, 0 to 24. */
  day: number
  hour: number
  /** How long the run lasts. 0 = until the work that was started has ended (a stream: one working day of 8 hours). */
  lasts: Seconds
  seed: number
}

/**
 * A named set of changes to try on a scenario: "A second reviewer". The Simulate view makes and lists them; one
 * of them at a time is on the stage.
 */
export interface WhatIf {
  id: ID
  name: string
  /** One sentence, when the name is not enough. */
  about?: string
  /**
   * The thing to try that made it: the id of an entry of the Bottleneck view's playbook ("allHours"). It stays
   * when a number of the what-if is changed afterwards, so the what-if stays under that entry. Absent: none did.
   */
  play?: string
  /** Who made it, when that was an agent, through the server. Absent: a person did, in the app. */
  by?: 'agent'
  /** Each holds for the whole run: `from` and `until` are not read here. */
  changes: ScenarioChange[]
}

/** A situation to run the factory in. */
export interface Scenario {
  id: ID
  name: string
  /** One or two sentences: what it shows and why it matters. */
  about: string
  /** 'one': only what `starts` sends travels. 'stream': the sources also send work for as long as the run lasts. */
  load: 'one' | 'stream'
  /** Work sent on purpose. Empty with load 'one' = one piece of work from the first source, at the start. */
  starts: ScenarioStart[]
  /** The told path. Empty = the work finds its own way by the rules of the shapes. */
  steps: ScenarioStep[]
  changes: ScenarioChange[]
  expects: ScenarioCheck[]
  clock: ScenarioClock
  /**
   * Named sets of changes to try, beside the scenario's own `changes`. Optional, as built: absent means none.
   * At most 24, each of at most 40 changes.
   */
  whatIfs?: WhatIf[]
}

/** Where the time of a piece of work went. The parts add up to its lead time. */
export interface TimeSplit {
  /** An agent, code or a system was working on it. */
  working: Seconds
  /** A person was working on it. */
  withPeople: Seconds
  /** It waited for a person who was there: in line where people work, in a waiting place they serve, held for their answer. */
  forPeople: Seconds
  /** It waited for a shape that was outside its hours or closed. */
  closed: Seconds
  /** It waited in line anywhere else. */
  inLine: Seconds
  /** It was held for a machine. */
  forMachines: Seconds
  /** It was held on purpose: a timer, a batch gathering, parts still to come, a budget, after a crash. */
  held: Seconds
}

/** What a run came to, for the whole factory. */
export interface RunTotals {
  /** Pieces of work that entered, and how they ended. `open`: still in the factory when the run stopped. */
  started: number
  done: number
  failed: number
  dropped: number
  open: number
  /** From entering to done, for the work that was done: typical (half took less) and slow (19 in 20 took less). Null when none was. */
  leadTime: { typical: Seconds; slow: Seconds } | null
  /** The average over the work that was done. Replaces `{ working, inLine, onPeople, onMachines }`. */
  time: TimeSplit
  /** Flawed pieces of work that ended as done. */
  escaped: number
  cost: number
  tokens: number
  /** Null when nothing was done: say so, never show a made-up number. */
  costPerDone: number | null
  /** Time people spent working, and how many visits to people there were. */
  peopleTime: Seconds
  touches: number
  /** Visits after the first of the same work to the same shape: rework. */
  laps: number
  /** The shape work waited at for longest in total (a `StationId`), or null when nothing waited. */
  bottleneck: string | null
}

/** What a run came to at one shape. */
export interface StationTotals {
  arrived: number
  finished: number
  /** How visits ended here, by outcome. */
  outcomes: Record<string, number>
  /** Waiting here: added up, the longest single wait, and the longest the line got. */
  waited: Seconds
  longestWait: Seconds
  longestLine: number
  /** Time spent working here, added up over its workers. */
  worked: Seconds
  /** Share of its capacity in use while it was open. Null when it has no limit. */
  busy: number | null
  cost: number
  tokens: number
  /** The part of `waited` that fell outside the hours of the shape, or of whoever serves it. */
  waitedClosed: Seconds
  /** Time work was held here on purpose: a timer, a batch gathering, parts still to come. */
  held: Seconds
  /** Flawed work that was caught here. */
  caught: number
}

/** A run that was kept to compare with: what it came to, not how it went. */
export interface RunSummary {
  id: ID
  name: string
  scenarioId: ID
  scenarioName: string
  /** ISO date and time it was kept. */
  keptAt: string
  seed: number
  /** True when the scenario's changes were left out. */
  asDrawn: boolean
  /** Fingerprint of the factory and scenario it ran on: says whether the same run can be worked out again. */
  basis: string
  totals: RunTotals
  /** By `StationId`. */
  stations: Record<string, StationTotals>
  checks: Array<{ say: string; value: number | null; passed: boolean | null }>
  /** 2: with `TimeSplit`. A summary without the field is version 1 (3.4). */
  version: 2
  part: 'lead' | 'load'
  whatIf?: { id: ID; name: string }
  /** Of a run that had stopped as too big when it was kept: what it had outgrown. Its figures say how far it got, and no run is compared with it. */
  outgrew?: RunOutgrew
}

/** The AI factory part of a document. Absent in documents that have never used it; see `factoryOf`. */
export interface FactoryDoc {
  scenarios: Scenario[]
  /** The movies of the document, in the order they were made (model/movie.ts). Absent: none. At most 50. */
  movies?: Movie[]
  /** The document's own kinds of work, beside the built-in ones. */
  kinds: WorkKind[]
  /** When shapes whose hours are 'office' work: from and to in hours of the day, and whether weekends count. */
  office: { from: number; to: number; weekends: boolean }
  /** Runs kept to compare with, oldest first. At most 20. */
  kept: RunSummary[]
  /**
   * What a change takes and costs TODAY and how many are done a day, as the client gave them or as a kept run
   * says (model/today.ts): the left column of the business case. Absent while nothing was given.
   */
  today?: Today
}

/* ----------------------------------------------- AI factory: the record of a run */

// Not saved in the document: worked out by the engine (src/factory/engine). A run can be written to a file of
// its own (`.superglass-run.json`) and laid over the same drawing later.

/**
 * A shape as a run knows it: its id; for a shape in the diagram inside another shape, the ids of the shapes
 * that were opened to reach it, then its own, joined by '/' ("n12/n3"). '/' cannot occur in an id.
 */
export type StationId = string
/** A connector, named the same way. */
export type LinkId = string

/** One thing that travelled: a piece of work, a copy of it, or a call. */
export interface RunItem {
  id: number
  /** The piece of work it belongs to: the id of the item that entered the factory. */
  case: number
  /** The item it was copied from in a split, or the item whose visit made this call. Null for the item that entered. */
  parent: number | null
  /** True for a call: it goes out and its answer comes back. */
  call: boolean
  /** What it was, and from when. The first entry is what it started as. */
  kinds: Array<[Seconds, WorkKindId]>
  born: Seconds
  /** Null while it is still in the factory. */
  ended: Seconds | null
  /** How it ended. 'merged': it became part of `into` (a batch, a join). 'open': the run stopped first. */
  fate: 'done' | 'dropped' | 'failed' | 'merged' | 'open'
  into: number | null
  /** How its last visit ended. */
  outcome: string
  /** How many pieces of work it stands for: more than 1 for a batch. */
  count: number
  /** Its name in a told scenario ("tax form"). */
  label?: string
  cost: number
  tokens: number
  /** True while the work is flawed and nobody knows. */
  flawed?: boolean
}

/** A stretch of time an item spent somewhere. */
export interface RunSpan {
  id: number
  item: number
  case: number
  /** move: along a connector. wait: in line at a shape. work: being worked on. hold: paused inside a visit. */
  kind: 'move' | 'wait' | 'work' | 'hold'
  /** The connector for a move, the shape otherwise. */
  at: StationId | LinkId
  start: Seconds
  end: Seconds
  /** A move against the connector's arrow: an answer on its way back. */
  back?: boolean
  /** On a work span: how the visit ended. On a wait: why it ended early ('timedOut', 'turnedAway'). */
  outcome?: string
  /** Which visit of this item to this shape: 1 the first. */
  lap?: number
  /**
   * Why it was held: for an answer, a machine, opening hours, the other parts, the rest of a batch, the budget,
   * after a crash, or by a timer: the time a waiting place holds work on purpose is a hold, not a wait.
   */
  reason?: 'answer' | 'machine' | 'hours' | 'parts' | 'batch' | 'budget' | 'crash' | 'timer'
  /** On a work span: who did it. */
  by?: Doer
  cost?: number
  tokens?: number
  /** In a told scenario: the step that made it happen. */
  step?: ID
  /** A unit in use (a work span at the shape that lends it): the `uses` connector it is held through. */
  via?: LinkId
}

/** A moment worth pointing at that is not the end of a span. */
export interface RunMark {
  time: Seconds
  kind: 'change' | 'budget' | 'crash' | 'problem'
  at?: StationId | LinkId
  item?: number
  /** In words: "Reviewers: 2 people, now 6", "The Acme tenant has spent 80% of its budget". */
  say: string
}

/**
 * What a recorded run says of itself and the record has no other field for (docs/traces.md): where it was read
 * from and when it began, how much of the file has a place on the drawing, each name of the trace with its
 * shape, and where the trace went with no connector to carry it. Written by the reader of trace files
 * (src/factory/traces) into a run whose `source` is 'recorded', and into no other.
 */
export interface RecordedFacts {
  /** ISO, UTC: the instant of the record's 0. Null: a run file saved without it. */
  startedAt: string | null
  /** The kind of file it was read from: OpenTelemetry's traces as JSON, or AWS X-Ray's BatchGetTraces. */
  from: 'otlp' | 'xray'
  /** The file's base name, never a path. */
  file: string
  /** The file says of itself that no system wrote it. */
  madeUp?: true
  /** The runs and the spans of the file that the record is of, how many of those spans are placed, and on how many shapes. */
  traces: number
  spans: number
  placed: number
  shapes: number
  /** `other`: counts that came as a total alone. */
  tokens: { in: number; out: number; other: number }
  /** One row a name of the trace: its spans, its shape (null: none) and the rule that placed it. `why`: the reason it has no shape, where there is one. */
  names: Array<{ what: 'agent' | 'tool' | 'model' | 'step'; name: string; spans: number; shape: StationId | null; how: string; why?: string }>
  /** Where the trace went from one shape to another and no connector carries it: none is drawn, one that carries work runs the other way, or one is drawn that carries no work. */
  noConnector: Array<{ from: StationId; to: StationId; times: number; as: 'hand-off' | 'call'; drawn: 'none' | 'other-way' | 'no-work' }>
  /** What no span of the file says: the record's numbers for it are 0, and nobody may say them. */
  unknown: Array<'cost' | 'tokens'>
  /** What was left out or folded: spans past the limit, names that are in the one row with no shape, calls too deep to be shown. */
  cut: { spans: number; names: number; deep: number }
}

/**
 * What a run outgrew where it stopped as too big: one of the engine's counts (pieces of work, spans, events, pieces
 * of work and calls under way at once), a circle that takes no time (`depth`), the length a run may have
 * (`seconds`), the working time of the request it was worked out for (`workingTime`), or a drawing too large to
 * run at all (`size`). A run that outgrew the working time says how far it got, not what the run comes to.
 */
export type RunOutgrew = 'items' | 'spans' | 'events' | 'alive' | 'held' | 'depth' | 'seconds' | 'workingTime' | 'size'

export interface FactoryRun {
  /** The mark of a run, as it is written (`markWritten('run')` of model/formatMarks.ts). */
  format: string
  version: 1
  id: ID
  /** 'simulated': worked out by the engine. 'recorded': read from a real system (kept for later). */
  source: 'simulated' | 'recorded'
  /** The scenario as it was run. */
  scenario: Scenario
  /** How many of `scenario.starts`, the last ones, a person sent while watching. Absent: none. */
  sent?: number
  seed: number
  asDrawn: boolean
  basis: string
  /** The rules it was worked out under (`ENGINE_VERSION`). */
  engine: number
  part: 'lead' | 'load'
  whatIf?: { id: ID; name: string }
  /** What each shape and connector was called when the run was made, so that a run can be read on a drawing that has changed, and on the server. */
  names: Record<StationId | LinkId, string>
  /** How long it went on. */
  ended: Seconds
  /** Why it stopped: the work ended, its time was up, nothing could move any more, or it outgrew a limit. */
  stopped: 'finished' | 'timeUp' | 'stalled' | 'tooBig'
  /** What it outgrew, where it stopped as too big; on no other run. */
  outgrew?: RunOutgrew
  /**
   * How much of it is in the record. 'full': every call is an item with spans of its own. 'light': a run too
   * large for that, worked out again with each call's time, tokens and cost added to the visit that made it.
   * Absent in a record made before this field existed: read it as 'full'.
   */
  detail?: 'full' | 'light'
  /** What a recorded run says of itself. Only where `source` is 'recorded'; absent in a record saved before the field existed, and in every simulated run. */
  recorded?: RecordedFacts
  /** In order of id, which is the order they came to be. */
  items: RunItem[]
  /** In order of start. */
  spans: RunSpan[]
  marks: RunMark[]
  totals: RunTotals
  stations: Record<StationId, StationTotals>
  checks: Array<{ check: ScenarioCheck; value: number | null; passed: boolean | null }>
}
