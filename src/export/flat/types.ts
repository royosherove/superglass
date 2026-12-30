import type { Artwork } from '../../art'
import type { Run } from '../../art/run'
import type { SignMark, StateMark } from '../../cornerMark/worn'
import type { StillEnds } from '../../freehand/run'
import type { CableOfStrand } from '../../geometry/bundles'
import type { RunInSeat } from '../../model/fillRun'
import type { TwoLines } from '../../model/lineAtRest'
import type { InkRun } from '../../look/labelInks'
import type { LoopLogic } from '../../model/loopLogic'
import type { CornerHanded } from '../../model/radiusWord'
import type { WordFont } from '../../look/brandType'
import type { ArrowHead, Color, DashStyle, ID, ShapeDash, ShapeKind, Vec3 } from '../../model/types'
import type { PathCommand, Pt } from './path'

/**
 * The "flat diagram": the document as seen from straight above, with every colour, outline, text line and
 * connector path resolved. SVG, PowerPoint and PDF are all drawn from this one description, so they agree.
 *
 * Plan coordinates: x = world X (to the right), y = world Z (down the page). One unit is one diagram unit.
 */

export interface FlatBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface FlatDiagram {
  name: string
  /** The page colour, or null for a transparent export. */
  background: Color | null
  /** The colour `'auto'` inks were resolved against: the background, or white when it is transparent. */
  inkBackground: Color
  /** Readable ink on `inkBackground` (titles, connector labels). */
  ink: Color
  /** Everything that is drawn, plus the padding. */
  bounds: FlatBounds
  /** The included layers, bottom to top. */
  layers: FlatLayer[]
  /** The key of the states that the page shows (./key.ts). Absent where the page carries none. */
  states?: FlatKey
  /**
   * The run of the canvas from one colour into another, its two ends in shares of the box of the page, while the
   * page colour still is its middle (./runsOff.ts). Absent where the page carries none.
   */
  canvasRun?: RunInSeat
}

/** One row of the key of the states: the mark of a state, and beside it the state and how many shapes of the page have it. */
export interface FlatKeyRow {
  /** The state as the first shape of the page that has it writes it. */
  word: string
  count: number
  /** The mark, back to front: the `plate`, then the `form` on it. */
  parts: FlatPart[]
  label: FlatLabel
}

/**
 * The key of the states that a page shows: its title, a row for each state and, where the page shows more
 * states than the key has rows, a line that says how many more. It lies under the drawing at the left, inside
 * the bounds of the page, its rows side by side in as many columns as the width of the drawing holds, and no
 * pen draws it by hand.
 */
export interface FlatKey {
  /** The box of the key, in plan coordinates. */
  x: number
  y: number
  width: number
  height: number
  /** The room that the page keeps free between the key and its right and its lower edge. */
  margin: number
  title: FlatLabel
  rows: FlatKeyRow[]
  more?: FlatLabel
}

export interface FlatLayer {
  id: ID
  name: string
  color: Color
  /** Position in the document's layer stack, 0 = bottom. */
  index: number
  /** Zones first, then the other shapes in document order. */
  shapes: FlatShape[]
  /**
   * Connectors drawn with this layer, in document order. A connector between two layers is drawn with the
   * upper one, so it passes over the lower layer's shapes and under the upper layer's.
   */
  connectors: FlatConnector[]
  /**
   * The loops whose home is a shape of this layer, in document order. They lie over the layer's zones and under
   * its connectors and its other shapes.
   */
  homeLoops: FlatHomeLoop[]
  /**
   * The bands of the Sankeys, for a writer that draws bands (./sankey.ts): each with the lower of the layers of
   * its two bars, Sankey by Sankey in the order made, the widest of a Sankey first and its thin ones last. They
   * lie over the layer's zones and under its loops, its connectors and its other shapes: no bar is under a band.
   */
  bands?: FlatBand[]
  /** The words beside the bars of this layer, for a writer that draws bands. They lie over the layer's shapes. */
  barWords?: FlatBarWords[]
  /** The name of the layer at the left of its row, on a page that lays the layers apart (scene/stage/sheets/rowNames.ts). */
  rowName?: FlatLabel
}

/**
 * A band of a Sankey as it is seen from above: the outline that the stage draws. A band that is too thin to be
 * seen as one is a strip as thick as a line, and a band of nought a row of dots, both in the ink of the page.
 */
export interface FlatBand {
  id: ID
  /** "Salary to Budget": the short names of the two bars. */
  name: string
  sourceId: ID
  targetId: ID
  kind: 'band' | 'hairline' | 'nought'
  /** Closed outlines: one for a band or a hairline (one long side from the bar it leaves, the other back), one for each dot. */
  path: PathCommand[]
  /** The colour at the bar it leaves and at the bar it reaches. Where the two differ the band turns from one to the other along the line from `from` to `to`. */
  colour: { from: Color; to: Color }
  /** The colours on the way from `from` to `to`, at even steps and with both ends, where the two ends differ. */
  blend?: Color[]
  /** The middles of its two ends. */
  from: Pt
  to: Pt
  /** How strongly it is drawn over the page: above 0, and 1 where it hides what is under it. */
  opacity: number
  /** The fine line inside each long side, in a style that has one: two closed outlines. */
  edge?: { color: Color; paths: PathCommand[][] }
}

/** The words beside one bar of a Sankey: its name over its amount, or both in one line. */
export interface FlatBarWords {
  barId: ID
  /** The piece of the page under words over which bands run. */
  plate: { x: number; y: number; width: number; height: number; color: Color } | null
  /** Each line a label of its own that starts at its west edge and is never wrapped. */
  lines: FlatLabel[]
}

/** One filled and / or stroked outline, in the owning shape's local coordinates. */
export interface FlatPart {
  /** What the part is ("body", "cap", "fold", "head", "frame"): for readable output and for tests. */
  role: string
  path: PathCommand[]
  fill: Color | null
  stroke: Color | null
  strokeWidth: number
  /** Dash pattern for the line, or null for a solid line (every shape's outline, as on the stage; the frame of a zone that says a dash has one). */
  dash: number[] | null
  /** How strong this part's fill is, in place of the shape's `fillOpacity`: the wall of a zone has one, the tab under its title has the wall's, and so has the floor of a zone whose fill runs, with its `run`: as strong as the stage draws that floor (model/floorOpacity.ts). */
  fillOpacity?: number
  /** How strong this part's line is, in place of the shape's `strokeOpacity`: the dashes and the brackets of a zone alone have one. */
  strokeOpacity?: number
  /** How this part's fill runs from one colour into another, in the units of its path: the body of a shape whose fill runs alone has one (./runsOff.ts). */
  run?: Run
}

/**
 * The picture of an image shape, lying on the shape's card (its `frame` part, drawn first): the whole picture
 * at its own proportions, as large as fits the room the stage gives it, and centred. Never stretched.
 */
export interface FlatImage {
  /** Data URL of the picture. */
  href: string
  /** The box the picture is drawn in, in the shape's local coordinates. */
  x: number
  y: number
  width: number
  height: number
  /**
   * True when the picture's own size could be read, so the box has the picture's proportions. False when it
   * could not: the box is then the whole room, and whatever draws the picture fits it into that box itself.
   */
  fitted: boolean
}

/** A picture of a label, for output formats whose font cannot draw the label's characters. */
export interface FlatRaster {
  href: string
  /** Top-left corner and size, in the same coordinates as the label. */
  x: number
  y: number
  width: number
  height: number
}

export interface FlatPlate {
  color: Color
  opacity: number
  /** Space between the text block and the plate's edge. */
  padX: number
  padY: number
  radius: number
  /**
   * The connector says that no plate is drawn under its text: a writer lays no paint for the plate. Its room
   * stands as said here, and the line of the connector stops at it. Absent on every other label.
   */
  notDrawn?: true
}

/**
 * The inks of a label that the stage draws in more than one: the runs of colour that the one place for them
 * hands out (src/look/labelInks.ts), and the words that their starts count in, which are the words of the
 * label as the stage draws them.
 */
export interface FlatInks {
  words: string
  runs: readonly InkRun[]
}

export interface FlatLabel {
  /** The text as typed, with its explicit line breaks. PowerPoint breaks it itself inside a shape; a text box is handed `lines`. */
  text: string
  /** The text wrapped to `maxWidth` in the label font. */
  lines: string[]
  /**
   * Anchor: the block's centre (`align: 'middle'`) or left edge (`'start'`). The name of a shape is counted from
   * the middle of its shape and lies level with the page: it does not turn with a rotated shape.
   */
  x: number
  /** Anchor: the block's centre (`valign: 'middle'`) or top edge (`'top'`). */
  y: number
  align: 'start' | 'middle'
  valign: 'top' | 'middle'
  maxWidth: number
  fontSize: number
  /** Set on a shape's name that is smaller than the document sets it: it was shrunk to stay on its shape. */
  shrunk?: true
  /** Set where a word wider than `maxWidth` stays in one piece on a line of its own: whoever breaks the text again keeps it so. */
  wholeWords?: true
  /** Distance between baselines, in units. */
  lineHeight: number
  bold: boolean
  italic: boolean
  /**
   * Set where the words stand in the monospace font: every line is as wide as its characters times the font's
   * advance. The words of a shape say `align: 'start'`: the block is placed as a whole and its lines begin at its
   * left edge. The label of a connector keeps `align: 'middle'`: each of its lines is centred on `x`.
   * The font of a brand (src/look/brandType.ts) says itself here: its lines are broken and measured by the widths
   * that the drawing keeps, and a writer that has not the font sets them in the usual one as they are broken.
   */
  font?: WordFont
  color: Color
  /**
   * Set on the title of a zone that draws it fainter than whole: the share of their strength, from 0 to under 1,
   * at which a writer draws the words. At nought it writes none of them; the label keeps its measure.
   */
  strength?: number
  /**
   * Set where the stage draws the words in more than one ink. A writer cuts them to the lines that it draws
   * (`lineStretches` of labelStretches.ts); one that does not draws the words in `color` alone.
   */
  inks?: FlatInks
  /**
   * Set where the words are written by the pen (./penNames.ts): the seed text of the name, by which the pen gives
   * it the same strokes in every file. Its lines and its width are measured by the advances of the pen. The label
   * holds no stroke: a writer asks the pen for them.
   */
  penSeed?: string
  /** Width of the widest line and height of all lines, as measured when the label was wrapped. */
  width: number
  height: number
  /** A small background behind the text (connector labels). */
  plate?: FlatPlate
  raster?: FlatRaster
}

/**
 * What a shape with a diagram inside carries: which diagram it explodes into, and the mark that tells readers
 * there is more (a small round plate with three stacked sheets, at the shape's top-right corner).
 */
export interface FlatInside {
  /** The sub-diagram the shape explodes into. */
  diagramId: ID
  /** That diagram's name, on one line. */
  diagramName: string
  /** Centre and radius of the mark, in the shape's local coordinates. */
  x: number
  y: number
  radius: number
  /** The mark, back to front: the `plate`, then the `sheets` on it. It turns with the shape. */
  parts: FlatPart[]
}

/**
 * A small mark that a shape wears at a corner (src/cornerMark): the mark of its state, a light round plate with
 * the form of the state in ink on it, at the shape's bottom left.
 */
export interface FlatMark extends StateMark {
  /** Centre and radius of the mark, in the shape's local coordinates. */
  x: number
  y: number
  radius: number
  /** The mark, back to front: the `plate`, then the `form` on it. It turns with the shape. */
  parts: FlatPart[]
}

/**
 * The sign of a zone (src/cornerMark): a picture that the app ships, drawn exactly as its file draws it, at the
 * zone's top left before its title. It is square and as high as a line and a half of the title.
 */
export interface FlatZoneSign extends SignMark {
  /**
   * The middle of the sign and half its side, counted from the middle of the zone and level with the page
   * however the zone is turned, as its title is.
   */
  x: number
  y: number
  radius: number
  /**
   * The size of the letters of the zone's title, whether or not a title stands: the rule of the title seated the
   * sign by them, and what a part of a large drawing keeps of the zone seats it by them again.
   */
  letters: number
  /** The picture, with no body: nothing of it takes the zone's colour. */
  art: Artwork
}

export interface FlatShape {
  id: ID
  kind: ShapeKind
  /** Name for selection panes and element ids: the label on one line, or the kind's name. */
  name: string
  layerId: ID
  /** Centre of the footprint. */
  cx: number
  cy: number
  /**
   * Footprint size: width along x, height along y (the document's depth). For a turned symbol that stands
   * upright it is the room the turned footprint takes on the page: the symbol is drawn at that size.
   */
  width: number
  height: number
  /**
   * Degrees, clockwise on the page. Parts, picture, artwork, the mark of a diagram inside and the marks at its corners turn with the shape;
   * its name stays level (`label`). Always 0 for a symbol that stands upright (a cylinder's can, a standing figure).
   */
  rotation: number
  /**
   * The shape's own colours, resolved (the parts may use lighter / darker tones of the fill). For a shape made
   * of artwork the fill is the colour of the artwork's body elements, and there is no outline.
   */
  fill: Color
  stroke: Color | null
  strokeWidth: number
  /** 0..1, for the whole body: outline, fill, picture and artwork (not the label). Zones keep 1 and fade their fill instead. */
  opacity: number
  /** 0..1, for the fill alone: a zone's translucency. 1 for every other kind. */
  fillOpacity: number
  /** 0..1, for the line alone, where it is not whole: the share at which a zone draws its frame (model/zoneStrengths.ts). A part that says a strength of its own has the share in it. */
  strokeOpacity?: number
  /** A zone's frame in dashes (`style.dash`): its part `dashes` is drawn for its line. Absent: a solid line. */
  dash?: ShapeDash
  /**
   * The corners that a box, a rounded box or a zone draws where its style says them: a radius, at most half its short
   * side, or the pair that says a cut where the corners are drawn cut straight. Absent: the corners of the kind.
   */
  radius?: CornerHanded
  parts: FlatPart[]
  image: FlatImage | null
  /**
   * The artwork a shape of kind 'art' is made of: drawn exactly as its SVG, with its body elements in `fill`.
   * It is fitted into `width` by `height` and centred, never stretched (`artFit` in src/art; `artBox` in
   * flat/build.ts gives the box it is drawn in), so a shape of other proportions has room to spare around it.
   * The shape then has no parts. Its name is a caption under it (a label with `valign: 'top'`) or lies on
   * its face (`'middle'`), as the artwork asks. Null for every other kind, and for an artwork shape whose
   * artwork cannot be found: that one is drawn as a plain block in its colour.
   */
  art: Artwork | null
  label: FlatLabel | null
  /** Set when the shape has a diagram inside (`node.explodesTo` names an existing sub-diagram). */
  inside: FlatInside | null
  /** The marks the shape wears at its corners (the mark of its state). Absent where it wears none. */
  marks?: FlatMark[]
  /** The sign a zone wears before its title. Absent where it wears none. */
  sign?: FlatZoneSign
}

/**
 * The sign a loop wears for the logic it says: a ring with the drawing of its kind inside, standing on the
 * loop's line where the stage shows it (./loopSign.ts).
 */
export interface FlatSign {
  /** The kind, as a file keeps it. */
  logic: LoopLogic
  /** The kind in a person's words ("While … is true"): what a reader of the screen is told. */
  words: string
  /** Plan coordinates of its middle. */
  x: number
  y: number
  /** How far it reaches from its middle, its paper included. */
  radius: number
  /** Back to front: the `paper` it stands on, its `ring`, then the `drawing` inside. */
  parts: FlatPart[]
}

export interface FlatConnector {
  id: ID
  /** "Source label to target label". */
  name: string
  sourceId: ID
  targetId: ID
  /** True when the two ends sit on different layers. */
  crossLayer: boolean
  /**
   * The path as drawn, tip to tip (at least two points): the route seen from above, cut where it meets the
   * two shapes' outlines; of an `upright` connector, the short line at its upper shape. Corners are rounded the
   * way the router rounded them.
   */
  points: Pt[]
  /**
   * The line is drawn by hand (src/freehand/on.ts says so for the drawing): the route from its first sample,
   * on which the pen counts its stations, and how often the pen goes over a solid line. `points` stays the exact
   * line; a writer asks `connectorLineByHand` (./freehand.ts) for each stretch of it that it writes. Absent: the exact line.
   * `heads`: its arrowheads are the pen's too, and a writer asks `headByHand` for each. `pieces`: the most pieces
   * that the pen cuts the whole line into, where the drawing allows fewer than the pen's own most. `still`: how
   * far from the two ends of the route the line has no push, as on the stage: before a head that is laid solid.
   * `cable`: what its cable says of a strand, by which the pen draws the strands of a cable side by side.
   */
  byHand?: { way: readonly Vec3[]; passes: 1 | 2; pieces?: number; heads?: true; still?: StillEnds; cable?: CableOfStrand }
  /**
   * The connector runs between two layers and has no line seen from above (one shape stands over the other):
   * `points` is a short line at the shape of the upper layer, and `label` ends in the name of the other layer
   * (`uprightMark`, build.ts). Absent on every other connector.
   */
  upright?: true
  color: Color
  width: number
  dash: DashStyle
  /**
   * The line is drawn as two thin lines side by side with the page between them, as the stage draws a connector
   * that means trust: how wide the pair is and how much of that is the gap in its middle (`twoLines`,
   * src/model/lineAtRest.ts). `width` stays the width it has as one line: its heads and its dashes go by that.
   * Absent on every other connector, on one that fades toward a layer that is not on the page, and on one so
   * short that nothing would be written of its pair between its line ends and beside its label: that one is
   * one line.
   */
  pair?: TwoLines
  /** 0..1 */
  opacity: number
  startHead: ArrowHead
  endHead: ArrowHead
  /**
   * A bar only: the way it faces on the plan, into the shape it lies against, along whose outline it lies
   * (`barFacings`, connectors.ts). Absent: the way the line arrives, which is what every other end faces.
   */
  startFacing?: Pt
  endFacing?: Pt
  /** Plan coordinates; anchored at the block's centre. */
  label: FlatLabel | null
  /** A loop that says its logic only: the sign it wears. It is as faint as its connector. */
  sign?: FlatSign
  /**
   * Only one end of the connector is on the page (the other shape stands on a layer that is not): `points` is
   * the stretch that is drawn, from the shape on the page, and these are the connectors an exporter draws in
   * its place, each a piece of that stretch at one strength (./halfShown.ts). Absent: both ends are on the page.
   */
  pieces?: FlatConnector[]
}

/** An arrowhead that stands on a line: where its tip is and the unit direction it points in. */
export interface FlatHead {
  tip: Pt
  direction: Pt
}

/**
 * A loop: the line from its home shape out to its end shape and back, as the 2D view draws it
 * (scene/homeLoops/drawn.ts). It is solid. A text that it says on a trip is a label on a plate, as a connector's.
 */
export interface FlatHomeLoop {
  id: ID
  /** Its two shapes by their names (`homeLoopName`, homeLoops.ts). */
  name: string
  homeId: ID
  endId: ID
  /** True when its two shapes sit on different layers. */
  crossLayer: boolean
  /** The stretches of its line that are drawn, each a run of two points or more: none runs under its two shapes or past their names. */
  stretches: Pt[][]
  /** Its arrowheads, each with its tip on the line, pointing the way the loop runs there. */
  heads: FlatHead[]
  color: Color
  width: number
  /** The texts that it says, each at the middle of its trip where the 2D view has it. Left out where it says none. */
  labels?: FlatLabel[]
}
