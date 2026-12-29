import type { DiagramContent, ID, NodeItem } from '../../model/types'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { reachShownBy, showsReach } from '../../scene/reach/shownReach'
import { metUpTo, stepBeside, stepsOf } from '../../scene/reach/steps'
import type { Met } from '../../scene/reach/steps'
import { isBoundary } from '../../threats/boundaries'
import { reachOf } from '../../threats/reach'
import type { Reach, ReachWay } from '../../threats/reach'
import { currentDoc } from '../context'
import type { CommandDef } from '../meta'
import { sayWhileItStandsOut } from './standsOutSaid'
import { BOUNDARY_FIRST, NOT_A_ZONE, ONE_SHAPE_FIRST, REACH, REACH_FIRST, reachSays, reachStepSays, STEP, STEP_KEYS, STEP_TITLE, stepsBy, TITLE, TWO_STEPS_FIRST } from './threatReachWords'
import type { ReachTold, StepWay } from './threatReachWords'

/**
 * "What can be reached from here" and "What can reach this": with one shape selected in a drawing that holds a
 * trust boundary, the shape, what the reach comes to, the checks that it meets and the flows that carry it
 * stand out, the rest of the drawing goes faint, and one sentence counts it and names the key that ends the
 * view. What is reached is the answer of the one reading of the reach (src/threats), flat and on storeys
 * alike. Nothing of the drawing is written: what stands out is a way of looking, and Escape ends it.
 *
 * "Show one step more of the reach" and "Show one step less of the reach", while a reach of two steps or more is
 * shown: the view holds the reach up to one of its steps, so that a room watches it go on a step at a time.
 * Asked, the whole reach is shown. The steps are a ring: one more than the whole is the first step.
 */

/** What stands out for a reach, or for its first steps: the shape asked about, which is where the view starts, what is reached, the checks that were met, and every flow that brings the reach to one of them. */
export function standsOutFor(reach: Pick<Reach, 'shape'> & Met): { nodeIds: ID[]; edgeIds: ID[]; start: ID } {
  const met = [...reach.reached, ...reach.stopped]
  return { nodeIds: [reach.shape, ...met.map((one) => one.shape)], edgeIds: [...new Set(met.flatMap((one) => one.by))], start: reach.shape }
}

/**
 * What the sentence is told of a reach. How deep it gets is said of the reach from a shape, in a drawing of
 * several layers: one layer says no level of trust, and of what reaches a shape the reading knows no layer
 * that tells how far out it begins.
 */
export function toldOf(content: Pick<DiagramContent, 'nodes' | 'layers'>, reach: Reach): ReachTold {
  const start = content.nodes[reach.shape]
  const levels = reach.way === 'from' && content.layers.length > 1
  const layer = content.layers.find((one) => one.id === reach.deepest)?.name ?? ''
  return {
    way: reach.way,
    name: start.label,
    shapes: reach.reached.length,
    steps: reach.reached.at(-1)?.step ?? 0,
    checks: reach.stopped.length,
    ...(levels ? { depth: { layer, deeper: reach.deepest !== start.layerId } } : null),
  }
}

/** What is selected with nothing else: a shape or a zone. Cheap on purpose: it is asked on every change of the interface. */
function selectedAlone(): NodeItem | undefined {
  const { nodeIds, edgeIds } = useUI.getState().selection
  if (nodeIds.length !== 1 || edgeIds.length > 0) return undefined
  const { nodes } = currentDoc()
  return Object.hasOwn(nodes, nodeIds[0]) ? nodes[nodeIds[0]] : undefined
}

/** True of a drawing that holds a trust boundary. It ends at the first one. */
function holdsBoundary(nodes: DiagramContent['nodes']): boolean {
  for (const id in nodes) if (Object.hasOwn(nodes, id) && isBoundary(nodes[id])) return true
  return false
}

/** What the commands wait for; nothing where they can answer. The selection is asked first: the drawing is walked only while one shape alone is selected. */
function waitsFor(): string | undefined {
  const only = selectedAlone()
  if (!only) return ONE_SHAPE_FIRST
  if (only.kind === 'zone') return NOT_A_ZONE
  return holdsBoundary(currentDoc().nodes) ? undefined : BOUNDARY_FIRST
}

/** What the sentence is told of a reach shown up to a step that is not its last. */
function saysAtStep(content: Pick<DiagramContent, 'nodes'>, reach: Reach, met: Met, step: number, steps: number): string {
  return reachStepSays({ way: reach.way, name: content.nodes[reach.shape].label, step, steps, shapes: met.reached.length, checks: met.stopped.length })
}

/**
 * Shows a reach up to one of its steps; up to its last, the whole. The selection is let go: the start wears
 * its own mark, and one Escape ends the view. The set that is laid is told which reach it shows, for the lit
 * flows and for the next step. The sentence names the start as the stage draws it.
 */
function show(reach: Reach, upTo: number): void {
  const steps = stepsOf(reach)
  const whole = upTo >= steps
  const met = whole ? reach : metUpTo(reach, upTo)
  const ui = useUI.getState()
  ui.clearSelection()
  ui.setStandOut(standsOutFor({ shape: reach.shape, reached: met.reached, stopped: met.stopped }))
  const set = useUI.getState().standOut
  if (set) showsReach(set, { shape: reach.shape, way: reach.way, upTo, steps })
  const drawn = withShapesOnStage(currentDoc())
  const says = whole ? reachSays(toldOf(drawn, reach)) : saysAtStep(drawn, reach, met, upTo, steps)
  sayWhileItStandsOut(says + (steps > 1 ? stepsBy(whole) : ''))
}

function showReach(way: ReachWay): void {
  const shape = selectedAlone()
  const reach = shape && reachOf(currentDoc(), shape.id, way)
  if (reach) show(reach, stepsOf(reach))
}

/** The reach that is shown now, where one is. Cheap on purpose: it is asked on every change of the interface. */
const shownNow = () => reachShownBy(useUI.getState().standOut)

/** What the two steps wait for; nothing while a reach of two steps or more is shown. */
function stepWaitsFor(): string | undefined {
  const shown = shownNow()
  if (!shown) return REACH_FIRST
  return shown.steps > 1 ? undefined : TWO_STEPS_FIRST
}

/** The reading is asked again: the drawing may have changed since the reach was shown. */
function showStep(by: StepWay): void {
  const shown = shownNow()
  const reach = shown && reachOf(currentDoc(), shown.shape, shown.way)
  if (reach) show(reach, stepBeside(stepsOf(reach), shown.upTo, by === 'on' ? 1 : -1))
}

function reachCommand(way: ReachWay, keywords: string): CommandDef {
  return {
    id: REACH[way],
    title: TITLE[way],
    group: 'View',
    keywords,
    run: () => showReach(way),
    enabled: () => waitsFor() === undefined,
    meta: { unavailable: waitsFor },
  }
}

function stepCommand(by: StepWay, keywords: string): CommandDef {
  return {
    id: STEP[by],
    title: STEP_TITLE[by],
    group: 'View',
    keys: STEP_KEYS[by],
    keywords,
    run: () => showStep(by),
    enabled: () => stepWaitsFor() === undefined,
    meta: { unavailable: stepWaitsFor },
  }
}

export function threatReachCommands(): CommandDef[] {
  return [
    reachCommand('from', 'reach reachable downstream holds how deep trust boundary'),
    reachCommand('to', 'reach reachable upstream entry who reaches trust boundary'),
    stepCommand('on', 'reach deeper further next'),
    stepCommand('back', 'reach nearer back previous'),
  ]
}
