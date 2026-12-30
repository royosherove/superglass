import type { OpName } from './ops'

/**
 * What one kind of operation tells the count of the work of its batch (`BATCH_WORK_AT_MOST` of ./ops) beside the
 * count of the layers, which stands around every operation that may take the last thing off a layer
 * (`takesNothingOffALayer` of ./ops: twice the shapes of every diagram). One unit is one shape or connector looked at.
 */
export interface KindTells {
  /** Units for each shape of the operation's diagram: told and asked before the operation is carried out. */
  readonly shapes: number
  /** Units for each connector of the operation's diagram: told and asked before the operation is carried out. */
  readonly connectors: number
  /** Units for each shape and each connector of every diagram of the document: told and asked before the operation is carried out. */
  readonly document: number
  /**
   * True where the operation tells more itself, at the door of a walk whose length it alone knows: asked after it,
   * and a later marking of a batch at that door.
   */
  readonly inside: boolean
}

const tells = (shapes: number, connectors: number, inside = false): KindTells => ({ shapes, connectors, document: 0, inside })

/** A kind that tells nothing beside the count of the layers. */
const NOTHING_MORE = tells(0, 0)

/** A kind that tells so many units for each thing of the whole document. */
const tellsTheDocument = (document: number): KindTells => ({ ...NOTHING_MORE, document })

/**
 * A legend reads every connector of its diagram as it stands, with its ends and its look, and seeks a free corner
 * among the shapes: by measure each thing of the diagram stands for so many units.
 */
export const LEGEND_THING_WORK = 8

/** The copy that a fix makes its plan on: so many units for each thing of the document. */
export const FIX_THING_WORK = 2

/** Laying the layers of a diagram apart reads where each shape stands and once more for each later place that it has: so many units for each. By measure 2 to 4 microseconds for a place. */
export const LAYING_PLACE_WORK = 15

/** A rule over many reads each thing that it is held against and writes each that it finds: so many units a thing. */
export const RULE_THING_WORK = 2

/**
 * A shape that an operation writes among several, by "shapes" of updateShape or by the rule of an updateWhere: by
 * measure so many units, and so many where it becomes another concept or another kind and is made anew.
 */
export const WRITTEN_SHAPE_WORK = 10
export const REMADE_SHAPE_WORK = 50

/** An entry of a later phase of such a shape, held against the phases again where the operation sends "phase" or "until". */
export const ENTRY_AGAIN_WORK = 12

/** So many letters of the names of shapes whose names are read are one unit. */
export const LETTERS_A_UNIT = 100

/** The units of the letters of these names. */
export const lettersWork = (shapes: ReadonlyArray<{ label: string }>, letters = LETTERS_A_UNIT): number => Math.floor(shapes.reduce((all, { label }) => all + label.length, 0) / letters)

/** What an operation that writes several shapes tells for them before it writes the first: by what it sends, `remade` for a concept or a kind and `phased` for "phase" or "until". */
export function writtenWork(shapes: ReadonlyArray<{ label: string; later?: readonly unknown[] }>, { remade, phased }: { remade: boolean; phased: boolean }): number {
  const entries = phased ? shapes.reduce((all, { later }) => all + (later?.length ?? 0), 0) : 0
  return (remade ? REMADE_SHAPE_WORK : WRITTEN_SHAPE_WORK) * shapes.length + ENTRY_AGAIN_WORK * entries + lettersWork(shapes)
}

/** What a shape stands for in a list of shapes by what they are called, beside the letters of its label. */
export const LISTED_SHAPE_WORK = 4
/** So many letters of such labels are one unit. */
export const LISTED_LETTERS_A_UNIT = 25

/** What a list of these shapes by what they are called stands for. */
export function listedWork(shapes: ReadonlyArray<{ label: string }>): number {
  return LISTED_SHAPE_WORK * shapes.length + lettersWork(shapes, LISTED_LETTERS_A_UNIT)
}

/** So many letters of the labels that a rule over many reads are one unit. */
export const RULE_LETTERS_A_UNIT = 20

/** What the labels that a rule over many reads stand for, by their letters: a rule that names what it looks for by ids alone reads none. */
export const ruleLettersWork = (letters: number): number => Math.floor(letters / RULE_LETTERS_A_UNIT)

/** The operations that bring no shape, take none and write the label of none. */
export const LEAVES_LABELS: ReadonlySet<OpName> = new Set<OpName>(['addLayer', 'updateLayer', 'moveToLayer', 'connect', 'updateConnector', 'removeConnector', 'addLoop', 'updateLoop', 'removeLoop', 'alignShapes', 'fix'])

/**
 * A marking reads the factory and the list of findings of the whole document: by measure each shape and connector
 * of every diagram and each step of every scenario, a step once for each connector that it travels, stands for so
 * many units.
 */
export const MARKING_THING_WORK = 466

/**
 * A picture or a file that an operation brings as a card is held against the table of files of the drawing: by
 * measure each entry that the table holds stands for so many units, for a card that the table has not.
 */
export const CARD_ENTRY_WORK = 7

/** A card whose file the table holds already is found there: so many units for each entry that the table holds. */
export const CARD_HELD_ENTRY_WORK = 2

/**
 * Where the table cannot take a card as it stands, the entries that no shape names are let go: by measure each
 * entry of the table and each shape of every diagram stands for so many units.
 */
export const CARD_ROOM_WORK = 3

/** A diagram that is put inside a shape is read, copied and laid: by measure each shape, connector and diagram of the original stands for so many units. */
export const INSERT_THING_WORK = 125

/**
 * Every kind of operation with what it tells: a kind that is added says here what it walks. The weights are laid by
 * measure on a drawing of 19,900 shapes and 39,000 connectors, over what the longest batches that the pages and
 * the examples show tell.
 */
export const BATCH_KINDS_TELL: Readonly<Record<OpName, KindTells>> = {
  addLayer: NOTHING_MORE,
  updateLayer: NOTHING_MORE,
  removeLayer: NOTHING_MORE,
  mergeLayers: NOTHING_MORE,
  splitLayer: NOTHING_MORE,
  // A card that it brings as its `file` or as the picture of its style, as `CARD_ENTRY_WORK`: told before the card is held against the table. And the pictures that it adds to a sticky note (./picturesForNote).
  addShape: tells(0, 0, true),
  // A card that it brings as the picture of its style, each shape that it writes where it names several (`writtenWork`), and the pictures that it adds to a sticky note.
  updateShape: tells(0, 0, true),
  // Each shape or connector of each diagram that its rule is held against, as `RULE_THING_WORK`, each shape that it writes (`writtenWork`), and a card that it brings as the picture of its style.
  updateWhere: tells(0, 0, true),
  // The connectors of its diagram are sought for those at the shape.
  removeShape: tells(0, 3),
  moveToLayer: NOTHING_MORE,
  // The connectors of its diagram are read for a twin and for the looks that the new one takes.
  connect: tells(0, 2),
  // The connectors of its diagram are read for the one that is named and for a twin.
  updateConnector: tells(0, 1),
  removeConnector: tells(0, 1),
  // And the things of the other diagrams where it is laid in every diagram.
  addLegend: tells(LEGEND_THING_WORK, LEGEND_THING_WORK, true),
  addLoop: NOTHING_MORE,
  updateLoop: NOTHING_MORE,
  removeLoop: NOTHING_MORE,
  // Its diagram is read for the Sankeys that stand in it, their bars and their bands, whatever the operation sends.
  setSankey: tells(5, 5),
  removeSankey: NOTHING_MORE,
  // A card that it brings as the picture of the canvas, and the places of the shapes of every diagram where it lays the layers apart, as `LAYING_PLACE_WORK`.
  setSettings: tells(0, 0, true),
  // Each shape of each diagram that it asks the table about, as `RULE_THING_WORK`, and each shape that it turns (`writtenWork`).
  setNotation: tells(0, 0, true),
  rename: NOTHING_MORE,
  createSubDiagram: NOTHING_MORE,
  // Each thing of the original, as `INSERT_THING_WORK`, before it is laid; and the document, which is counted against what it may hold.
  insertDiagram: { ...tells(0, 0, true), document: 6 },
  // Each thing of the copy and of its original, as `INSERT_THING_WORK`, before they are held against each other; and the document, which is walked for the copies.
  updateFromOriginal: { ...tells(0, 0, true), document: 20 },
  linkSubDiagram: NOTHING_MORE,
  // The connectors of its diagram are read for the ones that cross into the new shape, and each for its role.
  wrapShapes: tells(0, 28),
  // Its way in is read from the factory of the whole document, beside the diagram inside the shape and the one around it.
  unwrapShape: tellsTheDocument(100),
  // The connectors of its diagram as for a wrap, and the document: read as a run reads it, before the move and after it, for what the answer says of a run.
  moveInto: { ...tells(0, 28), document: 200 },
  // Each shape and connector of its diagram and of the document, and the rooms that its search for a place holds.
  copyShapes: tells(0, 0, true),
  groupShapes: NOTHING_MORE,
  ungroupShapes: NOTHING_MORE,
  saveView: NOTHING_MORE,
  removeView: NOTHING_MORE,
  layout: NOTHING_MORE,
  // Each diagram is copied for the plan; what the plan walks is counted in steps of the check, with a bound of its own (./fixOperation).
  fix: tellsTheDocument(FIX_THING_WORK),
  // The shapes of its diagram are held against the ones that move, beside its budget of arranging.
  alignShapes: tells(1, 0),
  setScenario: NOTHING_MORE,
  removeScenario: NOTHING_MORE,
  setMovie: NOTHING_MORE,
  removeMovie: NOTHING_MORE,
  adoptWhatIf: NOTHING_MORE,
  setWorkKind: NOTHING_MORE,
  removeWorkKind: NOTHING_MORE,
  setFactory: NOTHING_MORE,
  // Each thing that its reading of the factory and of the findings walks, as `MARKING_THING_WORK`: told behind the bound of marking.
  markIntended: tells(0, 0, true),
  setDecision: NOTHING_MORE,
  removeDecision: NOTHING_MORE,
  setPhase: NOTHING_MORE,
  removePhase: NOTHING_MORE,
}

/** The maps of one diagram whose sizes a kind tells. */
interface Sized {
  readonly nodes: object
  readonly edges: object
}

/** How many things a map of a diagram holds. */
const sizeOf = (things: object): number => Object.keys(things).length

/**
 * What a kind tells before it is carried out, by the sizes of its diagram as they stand. A size is read once, and
 * only where the kind has a weight for it: a kind that tells nothing reads none.
 */
export function toldBeforehand(kind: KindTells, diagram: Sized, size: (things: object) => number = sizeOf): number {
  return (kind.shapes && kind.shapes * size(diagram.nodes)) + (kind.connectors && kind.connectors * size(diagram.edges))
}

/**
 * What a kind tells of the whole document before it is carried out, by the sizes of every diagram as they stand.
 * The diagrams are asked for only where the kind has a weight for the document.
 */
export function toldOfDocument(kind: KindTells, diagrams: () => readonly Sized[], size: (things: object) => number = sizeOf): number {
  if (kind.document === 0) return 0
  return kind.document * diagrams().reduce((things, diagram) => things + size(diagram.nodes) + size(diagram.edges), 0)
}
