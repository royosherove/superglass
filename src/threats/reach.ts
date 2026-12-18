import { wayOf } from '../hoverFlow/rule'
import { resolveEdgeFactory } from '../model/factory'
import { groupsOf } from '../model/group'
import { shapeIn } from '../model/neighbours'
import type { DiagramContent, ID } from '../model/types'
import { LEAST_TRUSTED_ON_TOP } from './crossings'

/**
 * What can be reached from a shape along the flows of one diagram, and what can reach it: each shape with the
 * fewest flows to it, the flows that bring the reach there, how deep it gets through the levels of trust, and
 * the checks that it meets. Pure: it reads the shapes, the connectors and the layers of one drawing.
 *
 * - The reach follows the lines. It says what the drawing shows, not what a process lets through.
 * - A connector is walked the way it carries and both ways where it carries both ways; one that carries
 *   nothing is not walked. Which is which is judged where the data flow of a shape is judged (`wayOf`).
 * - A step is one flow. The step of a shape is the fewest flows to it from the shape asked about.
 * - A check is met and not passed: the reach does not go on from it. What stands behind a check is still
 *   reached where another way leads there.
 * - The shape asked about is where the reach begins, whatever its kind: the reach goes on from it also where
 *   it is a check.
 */

/** The kinds of shape that check what arrives at them. */
export const CHECK_CONCEPTS: readonly string[] = ['access-policy', 'identity', 'guardrail', 'approval-gate', 'net-firewall', 'egress-gateway']

/** The kind of the Security control mark: the shapes of a group in which one stands check what arrives at them. */
export const CONTROL_MARK = 'threat-control'

/** `from`: along the flows, what the shape can reach. `to`: against them, what can reach the shape. */
export type ReachWay = 'from' | 'to'

/** One shape that the reach came to. */
export interface Reached {
  shape: ID
  /** The fewest flows between it and the shape asked about. */
  step: number
  /** The connectors that bring the reach to it in that many steps, in the order the reach comes along them: every shortest way, not one. */
  by: readonly ID[]
}

export interface Reach {
  /** The shape asked about. It is not among what is reached. */
  shape: ID
  way: ReachWay
  /** What is reached, the nearest first. No check is among them. */
  reached: readonly Reached[]
  /** The checks that the reach met and did not pass, the nearest first. */
  stopped: readonly Reached[]
  /** The layer of most trust among the shape asked about and what is reached. A check that was met is not counted. */
  deepest: ID
}

/** The shapes of a diagram that check what arrives: by their kind, or by a Security control mark in their group. */
export function checksOf(content: Pick<DiagramContent, 'nodes'>): ReadonlySet<ID> {
  const checks = new Set<ID>()
  for (const [id, { concept }] of Object.entries(content.nodes)) if (concept !== undefined && CHECK_CONCEPTS.includes(concept)) checks.add(id)
  for (const group of groupsOf(content)) {
    if (group.some((id) => content.nodes[id].concept === CONTROL_MARK)) for (const id of group) checks.add(id)
  }
  return checks
}

/** One flow as the reach walks it: the connector and the shape it leads to. */
interface Onward {
  flow: ID
  to: ID
}

/** Where the reach can go from each shape in one step: along the flows, or against them. */
function onwardOf(content: DiagramContent, way: ReachWay): Map<ID, Onward[]> {
  const onward = new Map<ID, Onward[]>()
  const walk = (from: ID, flow: ID, to: ID): void => {
    const known = onward.get(from)
    if (known) known.push({ flow, to })
    else onward.set(from, [{ flow, to }])
  }
  const shape = (id: ID): boolean => shapeIn(content.nodes, id) !== undefined
  for (const [flow, connector] of Object.entries(content.edges)) {
    const [source, target] = [connector.source.nodeId, connector.target.nodeId]
    if (!shape(source) || !shape(target)) continue
    const carries = wayOf(connector, resolveEdgeFactory(content, connector))
    if (carries === null) continue
    if (way === 'from' || carries === 'both') walk(source, flow, target)
    if (way === 'to' || carries === 'both') walk(target, flow, source)
  }
  return onward
}

/** The layer of most trust among these shapes, the first of them where no other stands deeper. */
function deepestOf(content: Pick<DiagramContent, 'nodes' | 'layers'>, shapes: readonly ID[]): ID {
  const height = new Map(content.layers.map((layer, at) => [layer.id, at]))
  const depthOf = (layer: ID): number => (height.get(layer) ?? 0) * (LEAST_TRUSTED_ON_TOP ? -1 : 1)
  let deepest = content.nodes[shapes[0]].layerId
  for (const id of shapes) {
    const layer = content.nodes[id].layerId
    if (depthOf(layer) > depthOf(deepest)) deepest = layer
  }
  return deepest
}

/**
 * The reach of one shape of a diagram; undefined where the shape is not there. Each shape is taken once and
 * each flow is looked at once from each of its ends, so a ring of flows ends and the work grows with the
 * drawing, not with its square.
 */
export function reachOf(content: DiagramContent, shape: ID, way: ReachWay): Reach | undefined {
  if (shapeIn(content.nodes, shape) === undefined) return undefined
  const onward = onwardOf(content, way)
  const checks = checksOf(content)

  // The queue of the walk: what was met, in the order it was met. It only grows, so the nearest come first.
  const first = { shape, step: 0, by: [] as ID[] }
  const met = [first]
  const known = new Map([[shape, first]])
  for (let at = 0; at < met.length; at++) {
    const { shape: from, step } = met[at]
    if (at > 0 && checks.has(from)) continue
    for (const { flow, to } of onward.get(from) ?? []) {
      const before = known.get(to)
      if (before === undefined) {
        const next = { shape: to, step: step + 1, by: [flow] }
        known.set(to, next)
        met.push(next)
      } else if (before.step === step + 1) before.by.push(flow)
    }
  }

  const beyond = met.slice(1)
  const reached = beyond.filter((one) => !checks.has(one.shape))
  return { shape, way, reached, stopped: beyond.filter((one) => checks.has(one.shape)), deepest: deepestOf(content, [shape, ...reached.map((one) => one.shape)]) }
}
