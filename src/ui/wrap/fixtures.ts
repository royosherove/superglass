import { createDocument, createEdge, createNode } from '../../model/defaults'
import { DEFAULT_FACTORY_DOC, resolveEdgeFactory, withoutRefs } from '../../model/factory'
import type { ArchDocument, ID, Scenario, ScenarioStep } from '../../model/types'
import { applyWrap, planWrap, wrapShape } from '../../model/wrap'
import type { WrapAs, WrapPlan } from '../../model/wrap'

/** Drawings for the tests of what a wrap does to a run, and the wrap itself as a test asks for it. */

export const MIDDLE: readonly ID[] = ['build', 'lint', 'unit', 'integration']

export const step = (id: ID, edge: ID, say: string): ScenarioStep => ({ id, hops: [{ edge }], say })

export const scenario = (id: ID, name: string, more: Partial<Scenario> = {}): Scenario => ({
  id,
  name,
  about: '',
  load: 'one',
  starts: [],
  steps: [],
  changes: [],
  expects: [],
  clock: { day: 0, hour: 9, lasts: 0, seed: 1 },
  ...more,
})

export function shape(doc: ArchDocument, id: ID, concept: string | null, label: string, x: number, z = 0): void {
  doc.nodes[id] = createNode({ id, ...(concept ? { concept } : { kind: 'roundedBox' as const }), label, layerId: doc.groundLayerId, x, z, theme: 'classic' })
}

export function link(doc: ArchDocument, id: ID, source: ID, target: ID, label = ''): void {
  doc.edges[id] = createEdge({ id, source, target, label })
}

/**
 * "Ticket, Build, Lint, Unit tests, Integration tests, Review": a line of five connectors, a way back for
 * failed work from Integration tests to Build, and a story through it.
 */
export function line(): ArchDocument {
  const doc = createDocument('Line')
  shape(doc, 'ticket', 'trigger', 'Ticket', 0)
  shape(doc, 'build', 'step', 'Build', 300)
  shape(doc, 'lint', 'step', 'Lint', 600)
  shape(doc, 'unit', 'step', 'Unit tests', 900)
  shape(doc, 'integration', 'step', 'Integration tests', 1200)
  shape(doc, 'review', 'reviewer', 'Review', 1500)
  link(doc, 'e1', 'ticket', 'build', 'opened')
  link(doc, 'e2', 'build', 'lint')
  link(doc, 'e3', 'lint', 'unit')
  link(doc, 'e4', 'unit', 'integration')
  link(doc, 'e5', 'integration', 'review', 'green')
  link(doc, 'back', 'integration', 'build', 'red')
  doc.edges.back.factory = { on: 'failed' }
  doc.nodes.integration.factory = { outcomes: { done: 0.8, failed: 0.2 } }
  doc.factory = {
    ...DEFAULT_FACTORY_DOC,
    scenarios: [
      scenario('told', 'A ticket goes through', {
        starts: [{ at: { node: 'ticket' }, when: 0 }],
        steps: [step('s1', 'e1', 'A ticket comes in.'), step('s2', 'e2', 'It builds.'), step('s3', 'e3', 'Lint passes.'), step('s4', 'e4', 'The unit tests pass.'), step('s5', 'e5', 'It goes to review.')],
      }),
    ],
  }
  return doc
}

/** The document after a wrap of `ids` of its main diagram, the plan, and the new shape's id. Throws when there is no plan. */
export function wrapped(doc: ArchDocument, ids: readonly ID[], as: WrapAs = { concept: 'step', label: 'Step' }): { next: ArchDocument; plan: WrapPlan; id: ID; inner: ID } {
  const plan = planWrap(doc, ids, wrapShape(doc, as, 'w'), as.layerId ? { layerId: as.layerId } : {})
  if (!plan) throw new Error('These shapes cannot be wrapped')
  const next: ArchDocument = structuredClone(doc)
  applyWrap(next, next, null, plan, { diagram: 'g1', layers: plan.layers.map((_, i) => `gl${i + 1}`) })
  return { next, plan, id: plan.shape.id, inner: 'g1' }
}

/**
 * The same wrap as it was written before a connector could say a shape inside (checkpoint 7 of 23 November), for
 * the tests of what such a drawing still does and of what Unwrap makes of it: every connector that crossed ends
 * at the new shape on no side and says nothing; of several uses of one shape that stays the first alone is
 * kept (`plan.merged`, as it was); a start at a wrapped shape is a start at the new shape, and a story with no
 * start that began inside gets one there.
 */
export function wrappedBefore(doc: ArchDocument, ids: readonly ID[], as: WrapAs = { concept: 'step', label: 'Step' }): { next: ArchDocument; plan: WrapPlan; id: ID; inner: ID } {
  const made = wrapped(doc, ids, as)
  const { next, id, inner } = made
  const going = new Set(made.plan.inside)
  const asItStands: ArchDocument = { ...doc, nodes: { ...doc.nodes }, edges: { ...doc.edges } }
  const usedBy = new Map<ID, ID[]>()
  for (const edge of Object.values(doc.edges)) {
    if (!going.has(edge.source.nodeId) || going.has(edge.target.nodeId) || resolveEdgeFactory(asItStands, edge).role !== 'uses') continue
    usedBy.set(edge.target.nodeId, [...(usedBy.get(edge.target.nodeId) ?? []), edge.id])
  }
  const merged = [...usedBy].filter(([, uses]) => uses.length > 1).map(([to, uses]) => ({ to, kept: uses[0], gone: uses.slice(1) }))
  const gone = new Set(merged.flatMap((one) => one.gone))
  for (const edge of gone) delete next.edges[edge]
  if (gone.size > 0 && next.factory) next.factory = withoutRefs(next.factory, { nodes: new Set(), edges: gone, diagram: null })
  for (const edge of Object.values(next.edges)) {
    if (edge.source.nodeId === id) edge.source = { nodeId: id, side: 'auto' }
    if (edge.target.nodeId === id) edge.target = { nodeId: id, side: 'auto' }
  }
  for (const scenario of next.factory?.scenarios ?? []) {
    const was = doc.factory?.scenarios.find((one) => one.id === scenario.id)
    const first = was?.steps.find((step) => step.hops.length > 0)?.hops[0]
    const beginsInside = (was?.starts ?? []).length === 0 && !!first && first.diagram === undefined && made.plan.between.includes(first.edge)
    for (const start of scenario.starts) if (start.at.diagram === inner && going.has(start.at.node)) start.at = { node: id }
    if (beginsInside) scenario.starts.push({ at: { node: id }, when: 0 })
  }
  return { next, plan: { ...made.plan, crossing: made.plan.crossing.filter((edge) => !gone.has(edge)), merged }, id, inner }
}
