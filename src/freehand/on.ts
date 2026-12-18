import { FREEHAND_SETS, SHIPPED_SETS } from '../art/shippedSets'
import type { DocSettings, EdgeItem, ID, NodeItem, ShapeDash, ShapeKind } from '../model/types'

/**
 * THE ONE PLACE that says whether the lines of a drawing are drawn by hand, which of them, and how many passes
 * the size of the drawing allows.
 *
 * A drawing says it by its icon set alone (`settings.shapeTheme`): a shipped set whose small file says so
 * (src/art/shippedSets.ts) draws lines by hand, every other set draws them exact. Nothing is stored on a shape
 * or a connector, and there is no second switch: who wants exact lines chooses another set.
 *
 * Every painter asks here and compares no id itself (on.sources.test.ts holds that). A painter draws exactly the
 * plan: never less by the zoom, by what is shown or by how a person came there.
 */

export type Lines = 'exact' | 'freehand'

/**
 * How the lines of a drawing are drawn, by the id of the set as the drawing stores it. The stored id and not the
 * set that is there: a build that leaves the pictures out holds no set and answers the same.
 */
export function linesOf(settings: Pick<DocSettings, 'shapeTheme'>): Lines {
  return FREEHAND_SETS.has(settings.shapeTheme) ? 'freehand' : 'exact'
}

/** What a painter draws by hand: how often a line is drawn, and whether a fill gets lines. */
export interface FreehandPlan {
  passes: 1 | 2
  hatch: boolean
}

/** The whole budget: a drawing that weighs this or less has every line drawn twice, a heavier one once. */
export const FREEHAND_FULL = 200_000

/**
 * What one shape weighs, by its kind: about the cubics that its outline takes. A note, a text and a picture
 * shape are never drawn by hand and weigh nought. A new kind says its weight here.
 */
const WEIGHT_OF_KIND: Readonly<Record<ShapeKind, number>> = {
  box: 8,
  diamond: 8,
  parallelogram: 8,
  hexagon: 12,
  roundedBox: 50,
  ellipse: 50,
  cloud: 50,
  cylinder: 50,
  pipe: 50,
  person: 50,
  actor: 50,
  zone: 50,
  image: 50,
  note: 0,
  text: 0,
  art: 0,
}
/** The same by a kind as a file says it: a kind that the table does not know weighs nought. */
const WEIGHTS: ReadonlyMap<unknown, number> = new Map(Object.entries(WEIGHT_OF_KIND))
const WEIGHT_OF_CONNECTOR = 8

/** The loads that were reckoned, by the table of shapes: for which table of connectors, and the sum. */
const reckoned = new WeakMap<object, { edges: object; load: number }>()

/**
 * What a diagram weighs: the sum of fixed weights over its shapes and connectors, hidden or shown. It is counted
 * on the file, so it is the same at every zoom and in every view. Remembered for the very tables it was asked
 * with, so that asking again while nothing changed walks nothing.
 */
export function freehandLoad(content: { nodes: Record<ID, NodeItem>; edges: Record<ID, EdgeItem> }): number {
  const kept = reckoned.get(content.nodes)
  if (kept?.edges === content.edges) return kept.load
  let load = Object.keys(content.edges).length * WEIGHT_OF_CONNECTOR
  for (const shape of Object.values(content.nodes)) load += WEIGHTS.get(shape.kind) ?? 0
  reckoned.set(content.nodes, { edges: content.edges, load })
  return load
}

/**
 * The plan of a drawing of that load: none where its lines are exact; else two passes up to the whole budget and
 * one over it. The first pass is the same curve in both, so nothing moves at the bound but the second stroke.
 */
export function freehandPlan(settings: Pick<DocSettings, 'shapeTheme'>, load: number): FreehandPlan | null {
  if (linesOf(settings) === 'exact') return null
  return { passes: load <= FREEHAND_FULL ? 2 : 1, hatch: false }
}

/** What a painter may draw by hand: the border of a plain shape, the line of a zone, the line of a connector, an arrowhead that lies level, the foot and the uprights of a shape in 3D, the lines of a fill. */
export type Part = 'outline' | 'zone' | 'connector' | 'head' | 'edges' | 'hatch'

/**
 * The kinds of plain shape whose border is drawn by hand, as seen from above. A pipe is not one of them: its
 * outline lies on the ground under it, where a line by hand reads as a frame on the floor and not as the pipe.
 */
const FREEHAND_KINDS: ReadonlySet<ShapeKind | undefined> = new Set<ShapeKind>(['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder', 'person', 'actor', 'image'])

const NO = (): boolean => false
const YES = (): boolean => true

/** Each part with whether it is drawn by hand under a plan: one line a part, and a part is "no" until its painter is there. */
const BY_HAND: Readonly<Record<Part, (kind: ShapeKind | undefined) => boolean>> = {
  outline: (kind) => FREEHAND_KINDS.has(kind),
  zone: YES,
  connector: NO,
  head: NO,
  edges: NO,
  hatch: NO,
}

/** Whether a painter draws that part by hand: never without a plan; for an outline, by the kind of the shape. */
export function byHand(plan: FreehandPlan | null, part: Part, kind?: ShapeKind): boolean {
  return plan !== null && BY_HAND[part](kind)
}

/**
 * Whether the line round a shape is drawn by hand: the line of a zone for a zone, the border for every other
 * kind. A zone that says a dash is a frame of dashes with no line of its own: its dashes stay exact.
 */
export function lineByHand(plan: FreehandPlan | null, kind: ShapeKind, dash?: ShapeDash): boolean {
  return kind === 'zone' ? dash === undefined && byHand(plan, 'zone') : byHand(plan, 'outline', kind)
}

/** The set to choose for lines by hand: the first shipped set that says so, in the order of the choosers; null while none does. */
export function freehandSet(): string | null {
  return SHIPPED_SETS.find((set) => FREEHAND_SETS.has(set.id))?.id ?? null
}
