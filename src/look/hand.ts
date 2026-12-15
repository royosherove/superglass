import { CONNECTOR_DRAWN, drawnOf, SHAPE_DRAWN, withoutDrawn } from '../model/drawn'
import type { DrawnNames } from '../model/drawn'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../model/types'
import { mayBeOfTheLook } from './palette'

/**
 * The hand wins over what a look kept. A look keeps beside a value what it was drawn as (./palette.ts), for "As
 * drawn" to give back. A value that anything else has changed since is no longer the look's: what was kept
 * beside it goes in the same step, so that "As drawn" leaves the new value alone, and one Undo brings both back.
 *
 * Every step of the store and every batch of operations passes here with the drawing at its start and at its
 * end, so no command, no panel and no operation knows what a look keeps. Only shapes and connectors that are
 * not the very objects of the start are looked at.
 */

type Styled = { style: object }
type Content = Pick<ArchDocument, 'nodes' | 'edges'>
type Values = Readonly<Record<string, unknown>>

/**
 * `end`, keeping beside each value only what still is true of it. What was kept goes:
 * - where the drawing is in no look (a shape pasted from a drawing in a look, a look taken off);
 * - where its kind of shape can hold none under that name (a shape that became one that a shape theme draws);
 * - where the value is neither what was kept nor a value that a look writes there;
 * - where it stood at the start, the value is another now, and the step laid no look and no canvas colour.
 * The same drawing where nothing goes.
 */
export function handWins(start: ArchDocument, end: ArchDocument): ArchDocument {
  if (end === start) return end
  const inLook = end.settings.palette !== undefined
  const laid = end.settings.palette !== start.settings.palette || end.settings.background !== start.settings.background
  const item = <T extends Styled>(now: T, was: T | undefined, drawn: DrawnNames, held: DrawnNames): T => {
    const stays = (field: string, name: string): boolean => {
      const value = (now.style as Values)[field]
      const kept = (now.style as Values)[name]
      if (!inLook || !(field in held) || !mayBeOfTheLook(field, value, kept)) return false
      return laid || was === undefined || (was.style as Values)[name] !== kept || (was.style as Values)[field] === value
    }
    const style = withoutDrawn(now.style, drawn, stays)
    return style === now.style ? now : { ...now, style }
  }
  const each = <T extends Styled>(now: Record<ID, T>, was: Record<ID, T> | undefined, drawn: DrawnNames, heldBy: (one: T) => DrawnNames): Record<ID, T> => {
    if (now === was) return now
    let out: Record<ID, T> | undefined
    for (const [id, one] of Object.entries(now)) {
      const before = was?.[id]
      const next = one === before ? one : item(one, before, drawn, heldBy(one))
      if (next !== one) (out ??= { ...now })[id] = next
    }
    return out ?? now
  }
  const diagram = <T extends Content>(now: T, was: Content | undefined): T => {
    const nodes = each<NodeItem>(now.nodes, was?.nodes, SHAPE_DRAWN, drawnOf)
    const edges = each<EdgeItem>(now.edges, was?.edges, CONNECTOR_DRAWN, () => CONNECTOR_DRAWN)
    return nodes === now.nodes && edges === now.edges ? now : { ...now, nodes, edges }
  }
  let next = diagram(end, start)
  if (end.diagrams) {
    const diagrams = Object.fromEntries(Object.entries(end.diagrams).map(([id, sub]) => [id, diagram(sub, start.diagrams?.[id])]))
    if (Object.entries(diagrams).some(([id, sub]) => sub !== end.diagrams?.[id])) next = { ...next, diagrams }
  }
  if (end.trail) {
    const trail = end.trail.map((frame, index) => diagram(frame, start.trail?.[index]))
    if (trail.some((frame, index) => frame !== end.trail?.[index])) next = { ...next, trail }
  }
  return next
}
