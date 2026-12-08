import type { DiagramBuilder, ShapeSpec } from '../builder'
import { layerTint } from '../palette'

/**
 * The four diagrams inside the two drawings of how Superglass is built. In the old way: what a seat's pipeline was,
 * and what the long check ran. In the fast lane: what a workflow script is, and what the short check runs.
 *
 * THEY EXPLAIN, AND TAKE NO PART IN A RUN. Every shape inside stores that it takes no part, and the connectors
 * inside are plain connectors with their sides said. So a shape that opens one of these keeps its own stored
 * time, and no time inside has to be made up. In Basic the data flow still travels inside, from the first shape
 * to the last; a shape that starts several things side by side sends a packet down each way.
 */

/** A shape of a diagram inside: it explains, and takes no part in a run. */
const explains = (spec: ShapeSpec): ShapeSpec => ({ ...spec, factory: { role: 'none' } })

/**
 * "A seat's pipeline", which the shape "Builders" opens. Two rows from one brief: the single builder on the north
 * row, the seat's five stages on the south row.
 */
function addSeatPipeline(d: DiagramBuilder): void {
  const c = d.diagram('seat_pipeline', 'A seat\'s pipeline')
  c.layer('pipeline', { name: 'Pipeline', color: layerTint('violet') })

  c.shape('pipeline', 'brief', explains({ concept: 'agent-handoff', label: 'Signed\nbrief', at: [-720, 0] }))
  c.shape('pipeline', 'single', explains({ concept: 'ephemeral-agent', label: 'Single\nbuilder', at: [0, -120] }))
  c.shape('pipeline', 'builder', explains({ concept: 'ephemeral-agent', label: 'Builder', at: [-480, 120] }))
  c.shape('pipeline', 'checker', explains({ concept: 'reviewer-agent', label: 'Checker', at: [-240, 120] }))
  c.shape('pipeline', 'fixer', explains({ concept: 'ephemeral-agent', label: 'Fixer', at: [0, 120] }))
  c.shape('pipeline', 'checker2', explains({ concept: 'reviewer-agent', label: 'Second\nchecker', at: [240, 120] }))
  c.shape('pipeline', 'fixer2', explains({ concept: 'ephemeral-agent', label: 'Second\nfixer', at: [480, 120] }))
  c.shape('pipeline', 'report', explains({ concept: 'spec', label: 'End note', at: [720, 0], sim: { role: 'sink' } }))

  c.link('brief', 'single', { from: 'e', to: 'w', via: [[-600, 0], [-600, -120]] })
  c.link('brief', 'builder', { from: 'e', to: 'w', via: [[-600, 0], [-600, 120]] })
  c.link('single', 'report', { from: 'e', to: 'w', via: [[600, -120], [600, 0]] })
  c.link('builder', 'checker', { from: 'e', to: 'w' })
  c.link('checker', 'fixer', { from: 'e', to: 'w' })
  c.link('fixer', 'checker2', { from: 'e', to: 'w' })
  c.link('checker2', 'fixer2', { label: 'serious', from: 'e', to: 'w' })
  c.link('checker2', 'report', { from: 'n', to: 'w', via: [[240, 0]] })
  c.link('fixer2', 'report', { from: 'e', to: 'w', via: [[600, 120], [600, 0]] })

  d.explode('builders', 'seat_pipeline')
}

/**
 * "Inside the long check", which the shape "Long check" opens. One row from west to east; the software pass stands
 * north of the row, between the built app and the verdict.
 */
function addLongCheckInside(d: DiagramBuilder): void {
  const c = d.diagram('long_check_inside', 'Inside the long check')
  c.layer('passes', { name: 'Passes', color: layerTint('green') })

  c.shape('passes', 'tree', explains({ concept: 'code-push', label: 'Tree to\nland', at: [-480, 100] }))
  c.shape('passes', 'first', explains({ concept: 'unit-tests', label: 'Checks and\nunit tests', at: [-240, 100] }))
  c.shape('passes', 'card', explains({ concept: 'e2e-tests', label: 'Card pass', at: [0, 100] }))
  c.shape('passes', 'built', explains({ concept: 'e2e-tests', label: 'Built-app\npass', at: [240, 100] }))
  c.shape('passes', 'soft', explains({ concept: 'regression-tests', label: 'Software\npass', at: [360, -100] }))
  c.shape('passes', 'verdict', explains({ concept: 'evaluator', label: 'All green?', at: [480, 100], sim: { role: 'sink' } }))

  c.link('tree', 'first', { from: 'e', to: 'w' })
  c.link('first', 'card', { from: 'e', to: 'w' })
  c.link('card', 'built', { from: 'e', to: 'w' })
  c.link('built', 'soft', { label: 'every third', from: 'n', to: 'w', via: [[240, -100]] })
  c.link('built', 'verdict', { from: 'e', to: 'w' })
  c.link('soft', 'verdict', { from: 'e', to: 'n', via: [[480, -100]] })

  d.explode('long_check', 'long_check_inside')
}

/**
 * "A workflow script", which the shape "Scouts" opens. West to east: the order, three scouts one above the other,
 * the designers, the judge, the result.
 */
function addWorkflowScript(d: DiagramBuilder): void {
  const c = d.diagram('workflow_script', 'A workflow script')
  c.layer('phases', { name: 'Phases', color: layerTint('violet') })

  c.shape('phases', 'order', explains({ concept: 'agent-handoff', label: 'Order', at: [-480, 0], sim: { routing: 'all' } }))
  c.shape('phases', 'scout_1', explains({ concept: 'ephemeral-agent', label: 'Scout 1', at: [-240, -200] }))
  c.shape('phases', 'scout_2', explains({ concept: 'ephemeral-agent', label: 'Scout 2', at: [-240, 0] }))
  c.shape('phases', 'scout_3', explains({ concept: 'ephemeral-agent', label: 'Scout 3', at: [-240, 200] }))
  c.shape('phases', 'designers', explains({ concept: 'swarm', label: 'Three\ndesigners', at: [0, 0], size: { width: 176, depth: 104 } }))
  c.shape('phases', 'judge', explains({ concept: 'evaluator', label: 'Judge', at: [240, 0] }))
  c.shape('phases', 'result', explains({ concept: 'spec', label: 'One result', at: [480, 0], sim: { role: 'sink' } }))

  c.link('order', 'scout_1', { from: 'e', to: 'w', via: [[-360, 0], [-360, -200]] })
  c.link('order', 'scout_2', { from: 'e', to: 'w' })
  c.link('order', 'scout_3', { from: 'e', to: 'w', via: [[-360, 0], [-360, 200]] })
  c.link('scout_1', 'designers', { from: 'e', to: 'w', via: [[-120, -200], [-120, 0]] })
  c.link('scout_2', 'designers', { from: 'e', to: 'w' })
  c.link('scout_3', 'designers', { from: 'e', to: 'w', via: [[-120, 200], [-120, 0]] })
  c.link('designers', 'judge', { from: 'e', to: 'w' })
  c.link('judge', 'result', { from: 'e', to: 'w' })

  d.explode('scouts', 'workflow_script')
}

/**
 * "Inside the short check", which the shape "Short check" opens. West to east: the tip, the build, five things one
 * above the other, the verdict.
 */
function addShortCheckInside(d: DiagramBuilder): void {
  const c = d.diagram('short_check_inside', 'Inside the short check')
  c.layer('checks', { name: 'Checks', color: layerTint('green') })

  c.shape('checks', 'tip', explains({ concept: 'code-push', label: 'Line\'s tip', at: [-360, 0] }))
  c.shape('checks', 'build', explains({ concept: 'build', label: 'Build', at: [-120, 0], sim: { routing: 'all' } }))
  c.shape('checks', 'unit', explains({ concept: 'unit-tests', label: 'Unit tests', at: [120, -400] }))
  c.shape('checks', 'types', explains({ concept: 'lint', label: 'Types and\nlint', at: [120, -200] }))
  c.shape('checks', 'smoke', explains({ concept: 'smoke-tests', label: 'Browser\nsmoke', at: [120, 0] }))
  c.shape('checks', 'server', explains({ concept: 'integration-tests', label: 'Server, MCP', at: [120, 200] }))
  c.shape('checks', 'dev', explains({ concept: 'e2e-tests', label: 'Dev-server\nfiles', at: [120, 400] }))
  c.shape('checks', 'verdict', explains({ concept: 'evaluator', label: 'Green\nor red?', at: [360, 0], sim: { role: 'sink' } }))

  c.link('tip', 'build', { from: 'e', to: 'w' })
  c.link('build', 'unit', { from: 'e', to: 'w', via: [[0, 0], [0, -400]] })
  c.link('build', 'types', { from: 'e', to: 'w', via: [[0, 0], [0, -200]] })
  c.link('build', 'smoke', { from: 'e', to: 'w' })
  c.link('build', 'server', { from: 'e', to: 'w', via: [[0, 0], [0, 200]] })
  c.link('build', 'dev', { from: 'e', to: 'w', via: [[0, 0], [0, 400]] })
  c.link('unit', 'verdict', { from: 'e', to: 'w', via: [[240, -400], [240, 0]] })
  c.link('types', 'verdict', { from: 'e', to: 'w', via: [[240, -200], [240, 0]] })
  c.link('smoke', 'verdict', { from: 'e', to: 'w' })
  c.link('server', 'verdict', { from: 'e', to: 'w', via: [[240, 200], [240, 0]] })
  c.link('dev', 'verdict', { from: 'e', to: 'w', via: [[240, 400], [240, 0]] })

  d.explode('check', 'short_check_inside')
}

/** The two diagrams inside "How Superglass was built: the old way". */
export function addOldWayInside(d: DiagramBuilder): void {
  addSeatPipeline(d)
  addLongCheckInside(d)
}

/** The two diagrams inside "How Superglass is built: the fast lane". */
export function addFastLaneInside(d: DiagramBuilder): void {
  addWorkflowScript(d)
  addShortCheckInside(d)
}
