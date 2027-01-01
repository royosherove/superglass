import { ordersIn } from '../api/arrangedLeaves'
import { checkContent } from '../api/check'
import { checkSteps, routeSteps, withinSteps } from '../api/checkBound'
import { countCrossings } from '../api/connectorCrossings'
import { planTidy, TIDY_WEIGHTS } from '../api/connectorTidy'
import type { TidyMeasure, TidyPlan } from '../api/connectorTidy'
import { labelsApart, roomOnLine } from '../api/labelRoom'
import { layoutDiagram } from '../api/layout'
import type { LayoutOptions } from '../api/layout'
import { nameReach } from '../api/pictureNames'
import { ownCopy } from '../model/ownCopy'
import type { ArchDocument, ID } from '../model/types'
import type { ReadOptions } from './result'

/**
 * How much more than its first layout a file of another tool is given. `work` is in the unit of a layout's budget
 * (`checkWork`, ../api/check.ts); what that does not count is held by the others, before anything begins. It is work
 * and not time, so that two openings give the same drawing.
 */
export const CLEARER_LIMITS = {
  /** The whole of it: a drawing of eighty shapes and a hundred connectors takes less than a third. */
  work: 8_000_000,
  /** What the tries of other orders may take of it. They count no drawing of more than fifty connectors with so little, and by measure gain nothing in one. */
  orders: 500_000,
  /**
   * Shapes times connectors. The first reading of a drawing works out the route of every connector and cannot be
   * stopped on the way: a larger drawing is not begun.
   */
  shapesTimesConnectors: 12_000,
  /** Crossings of the first layout times connectors. By measure most drawings with more do not end within `work`: they are not begun either. */
  crossingsTimesConnectors: 7_000,
  /** The steps of a check (../api/checkBound.ts) that the words of connectors may take to find their places, about a fifth of a second: past it the words that are left stay where they are. */
  words: 40_000_000,
  /** Letters of the names and of the words on connectors, together. Every look at a drawing measures them all, and `work` counts no letter. */
  letters: 30_000,
} as const

/** A drawing with the plan that tidies its connectors. */
interface Tidied {
  doc: ArchDocument
  plan: TidyPlan
}

const lettersOf = ({ nodes, edges }: ArchDocument): number => [...Object.values(nodes), ...Object.values(edges)].reduce((sum, { label }) => sum + label.length, 0)

const toFix = ({ through, shared, label, round }: TidyMeasure): number => through + shared + label + round

/**
 * The drawing with the words of its connectors moved along their lines, as "Arrange the shapes" moves them: those
 * that lie on a shape to a place where they do not, then those that read as one with others. No line changes.
 */
function withWordsClear(doc: ArchDocument): ArchDocument {
  const steps = checkSteps(CLEARER_LIMITS.words)
  const connectors = Object.keys(doc.edges).length
  const aLine = routeSteps(Object.keys(doc.nodes).length, connectors)
  const edges = { ...doc.edges }
  const moved = (): ArchDocument => ({ ...doc, edges })
  const putAt = (connector: ID, labelAlong: number): void => void (edges[connector] = { ...edges[connector], labelAlong })
  const onAShape = checkContent(doc, doc, null, true).flatMap(({ kind, connectors: [id] }) => (kind === 'label' ? [id] : []))
  for (const id of onAShape) {
    if (!steps.count(connectors * aLine)) break
    const [place] = roomOnLine(moved(), id)
    if (place !== undefined) putAt(id, place)
  }
  for (const { connector, labelAlong } of labelsApart(moved(), () => true, aLine, steps)) putAt(connector, labelAlong)
  return moved()
}

/**
 * The drawing of a file made as clear as "Arrange the shapes" makes it: its connectors are tidied, and where some
 * still cross, other orders of its shapes are tried and tidied too, and taken where fewer cross and no more is left
 * to fix. At the end the words of its connectors are moved clear (`withWordsClear`). `laid`: the drawing as it was laid
 * out first; `seated`: the same before that. `tidy`: the connectors that may take other sides. Where that takes more
 * than `CLEARER_LIMITS` the first layout stands, with its words moved clear; null where the drawing is too large for that too.
 */
export function clearer(laid: ArchDocument, seated: ArchDocument, options: LayoutOptions, tidy: readonly ID[]): ArchDocument | null {
  if (Object.keys(laid.nodes).length * Object.keys(laid.edges).length > CLEARER_LIMITS.shapesTimesConnectors) return null
  if (lettersOf(laid) > CLEARER_LIMITS.letters) return null
  return withWordsClear(withFewerCrossings(laid, seated, options, tidy) ?? laid)
}

/** The drawing with its connectors tidied, and its shapes in another order where fewer cross then. Null where that takes more than `CLEARER_LIMITS`. */
function withFewerCrossings(laid: ArchDocument, seated: ArchDocument, options: LayoutOptions, tidy: readonly ID[]): ArchDocument | null {
  const connectors = Object.keys(laid.edges).length
  if (countCrossings(laid) * connectors > CLEARER_LIMITS.crossingsTimesConnectors) return null
  const steps = checkSteps(CLEARER_LIMITS.work)
  const tidied = (doc: ArchDocument): Tidied | null => withinSteps(() => ({ doc, plan: planTidy(doc, tidy, true, TIDY_WEIGHTS, steps.take) }))
  const first = tidied(laid)
  if (!first) return null
  const { crossings } = first.plan.after
  const ofTidy = steps.taken
  const ordersMost = Math.min(CLEARER_LIMITS.orders, steps.left - ofTidy)
  let best = first
  // A side that the file names was held to where the shapes stand: they keep their places then.
  if (crossings > 0 && ordersMost > 0 && tidy.length === connectors) {
    const other = ownCopy(seated)
    layoutDiagram(other, { ...options, orders: ordersIn(other, null, ordersMost, steps.count) })
    const second = tidied(other)
    if (second && second.plan.after.crossings < crossings && toFix(second.plan.after) <= toFix(first.plan.after)) best = second
  }
  return { ...best.doc, edges: { ...best.doc.edges, ...best.plan.edges } }
}

/** What whoever opens a file hands its reader, so that a drawing whose file says no places is laid out as "Arrange the shapes" lays it. */
export const AS_ARRANGED = { nameReach, clearer } satisfies ReadOptions
