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
  /** True where the operation tells more itself, at the door of a walk whose length it alone knows: asked after it. */
  readonly inside: boolean
}

const tells = (shapes: number, connectors: number, inside = false): KindTells => ({ shapes, connectors, inside })

/** A kind that tells nothing beside the count of the layers. */
const NOTHING_MORE = tells(0, 0)

/**
 * A legend reads every connector of its diagram as it stands, with its ends and its look, and seeks a free corner
 * among the shapes: by measure each thing of the diagram stands for so many units.
 */
export const LEGEND_THING_WORK = 8

/** A rule over many reads each thing that it is held against and writes each that it finds: so many units a thing. */
export const RULE_THING_WORK = 2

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
  addShape: NOTHING_MORE,
  updateShape: NOTHING_MORE,
  // Each shape or connector of each diagram that its rule is held against, as `RULE_THING_WORK`.
  updateWhere: tells(0, 0, true),
  // The connectors of its diagram are sought for those at the shape.
  removeShape: tells(0, 3),
  moveToLayer: NOTHING_MORE,
  // The connectors of its diagram are read for a twin and for the looks that the new one takes.
  connect: tells(0, 2),
  // The connectors of its diagram are read for the one that is named and for a twin.
  updateConnector: tells(0, 1),
  removeConnector: tells(0, 1),
  addLegend: tells(LEGEND_THING_WORK, LEGEND_THING_WORK),
  addLoop: NOTHING_MORE,
  updateLoop: NOTHING_MORE,
  removeLoop: NOTHING_MORE,
  setSankey: NOTHING_MORE,
  removeSankey: NOTHING_MORE,
  setSettings: NOTHING_MORE,
  rename: NOTHING_MORE,
  createSubDiagram: NOTHING_MORE,
  linkSubDiagram: NOTHING_MORE,
  wrapShapes: NOTHING_MORE,
  unwrapShape: NOTHING_MORE,
  // Each shape and connector of its diagram and of the document, and the rooms that its search for a place holds.
  copyShapes: tells(0, 0, true),
  groupShapes: NOTHING_MORE,
  ungroupShapes: NOTHING_MORE,
  saveView: NOTHING_MORE,
  removeView: NOTHING_MORE,
  layout: NOTHING_MORE,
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
  markIntended: NOTHING_MORE,
  setDecision: NOTHING_MORE,
  removeDecision: NOTHING_MORE,
  setPhase: NOTHING_MORE,
  removePhase: NOTHING_MORE,
}

/** How many things a map of a diagram holds. */
const sizeOf = (things: object): number => Object.keys(things).length

/**
 * What a kind tells before it is carried out, by the sizes of its diagram as they stand. A size is read once, and
 * only where the kind has a weight for it: a kind that tells nothing reads none.
 */
export function toldBeforehand(kind: KindTells, diagram: { readonly nodes: object; readonly edges: object }, size: (things: object) => number = sizeOf): number {
  return (kind.shapes && kind.shapes * size(diagram.nodes)) + (kind.connectors && kind.connectors * size(diagram.edges))
}
