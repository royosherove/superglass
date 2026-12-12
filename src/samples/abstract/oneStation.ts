import type { ArchDocument } from '../../model/types'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import { explain } from '../explain'
import type { Explained } from '../explain'
import { HALF, PITCH } from '../factory/kit'
import { background } from '../palette'
import { LAYERS, hook, moves, needs, productRows, rowsFor, slot } from './kit'
import type { WayLaid } from './kit'
import { BUILD_SAYS, PHASES, ROW_SAYS, VERIFY_SAYS } from './oneStationWords'
import { AGENT_SAYS, MODEL_SAYS, SANDBOX_SAYS, SPEC_GATE_SAYS, needsWords, slotWords } from './sharedWords'
import type { SlotSays } from './sharedWords'

/**
 * "One station, filled two ways": the Build station of a software factory between its two neighbours, and the
 * three things it needs, drawn with the pack "Abstract bindings".
 *
 * The first phase is the design alone: a gate and two stations on the line, three slots on the platform, and no
 * product anywhere. Each later phase is one way to fill the three slots: a row of name plates on the layer of
 * the products, each straight south of its slot and joined to it by a dotted line. The row of the second phase
 * is gone in the third, so one way is seen at a time; outside the view of the phases the two rows read as a
 * table, a column a slot and a row a way.
 *
 * The Spec gate and Verify are there so that a person sees where the station stands: the work comes in through
 * the gate and leaves to Verify.
 *
 * The drawing is marked as a picture: it shows a design, and is no factory to run.
 */

/** The three slots west to east, each with the id of the app's definition map that it is. */
const SLOTS: readonly { key: string; label: string; is: string; x: number; says: SlotSays }[] = [
  { key: 'sandbox', label: 'Code sandbox', is: 'code-sandbox', x: -PITCH, says: SANDBOX_SAYS },
  { key: 'agent', label: 'Coding agent', is: 'coding-agent', x: 0, says: AGENT_SAYS },
  { key: 'model', label: 'Model service', is: 'ai-inference', x: PITCH, says: MODEL_SAYS },
]

/** The rows of products north to south, each with the phases it is there in: one way is on the stage at a time. */
const WAYS: readonly WayLaid[] = [
  { way: 'picked', marks: { phase: 'picked', until: 'laptop' }, says: ROW_SAYS.picked },
  { way: 'laptop', marks: { phase: 'laptop' }, says: ROW_SAYS.laptop },
]

export function oneStation(theme?: string): ArchDocument {
  const d = startDiagram('One station, filled two ways', { background: background('blueprint'), shapeTheme: theme, picture: true })
  const rows = rowsFor(WAYS.length)

  d.phases(PHASES)

  d.layer('products', LAYERS.products)
  d.layer('platform', LAYERS.platform)
  d.layer('line', LAYERS.line)

  d.shape('line', 'spec_gate', {
    concept: 'abstract-gate-spec',
    at: [-PITCH, rows.line],
    // What the gate is, and who decides at it, as the app writes the first need said on a shape of the pack.
    factory: { facts: { is: 'gate-spec', 'needs.mode': 'human-approves' } },
  })
  d.shape('line', 'build', { concept: 'abstract-station-build', at: [0, rows.line] })
  d.shape('line', 'verify', { concept: 'abstract-station-verify', at: [PITCH, rows.line] })
  for (const { key, label, is, x } of SLOTS) slot(d, key, label, is, [x, rows.platform])

  d.link('spec_gate', 'build', linkSpec(moves, { from: 'e', to: 'w' }))
  d.link('build', 'verify', linkSpec(moves, { from: 'e', to: 'w' }))
  // Build's two needs leave together down the street east of it and part on the lane; the agent's model is its neighbour.
  d.link('build', 'agent', linkSpec(needs, { from: 'e', to: 'n', via: hook(0, HALF, rows) }))
  d.link('build', 'sandbox', linkSpec(needs, { from: 'e', to: 'n', via: hook(-PITCH, HALF, rows) }))
  d.link('agent', 'model', linkSpec(needs, { from: 'e', to: 'w' }))

  const told: Explained[] = [
    { shapes: ['spec_gate'], says: [SPEC_GATE_SAYS] },
    { shapes: ['build'], says: [BUILD_SAYS] },
    { shapes: ['verify'], says: [VERIFY_SAYS] },
    ...SLOTS.map(({ key, says }) => slotWords(key, says)),
    needsWords(['build_to_agent', 'build_to_sandbox', 'agent_to_model']),
    ...productRows(d, rows, SLOTS, PHASES, WAYS),
  ]

  // The three sheets whole, seen from the south-east and from far and low: the stage of the phases is wide and
  // low, and its window covers the top of it.
  d.view('overview', 'Overview', orbitPose([0, 250, -40], 20, 20, 4250))

  return explain(d.build(), told)
}
