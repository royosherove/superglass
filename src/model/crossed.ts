import type { NodeItem } from './types'

/** The shapes that stand in no line's way though they are no zone: a boundary drawn as a line, which flows cross. */
const CROSSED: ReadonlySet<string> = new Set(['threat-trust-line'])

/**
 * True for a shape that lines pass: a zone, whose border a line crosses to reach what is inside, and a shape of
 * `CROSSED`. The router lists what a line goes round by it, and the check what a line may not run through.
 */
export function linesPass(node: Pick<NodeItem, 'kind' | 'concept'>): boolean {
  return node.kind === 'zone' || (node.concept !== undefined && CROSSED.has(node.concept))
}
