import type { ArchDocument } from '../../model/types'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import { background, layerTint } from '../palette'
import { call, columns, HALF, handOff, on, PITCH, uses } from './kit'

/**
 * A line to finish (docs/design/ai-factory-spec.md, 7.4, H): the starter made with gaps, for the walk that shows
 * fixing. A ticket line on one layer, west to east, with three things left to fix:
 *
 *   nothing takes what CI fails        CI pipeline can end as failed, and failed work has no way on
 *   nothing limits the laps            a pull request the reviewer sends back can go round for ever
 *   nothing leads to Staging           no work can get to Staging and Production
 *
 * The gaps are the example: none of them is to be drawn in here. It ships with no scenario of its own, so it
 * plays the built-in one.
 *
 * It is drawn under the keys the tests and the walk name: the eleven shapes and ten connectors of the
 * specification, laid out like the ticket example it is cut from (kit.ts says how). The line is one row, and
 * what the agent uses hangs under it. The reviewer's way back runs north of the line and comes into the agent
 * from the west, where work comes in: the north side of the agent stays free for what the fixes draw there
 * (what CI fails coming back, what the agent gave up on going to the reviewer), and the gap between Main
 * branch and Staging is one column wide, so the hand-off that closes it is a straight line.
 */

const [C0, C1, C2, C3, C4, C5, C6, C7] = columns(8)

/** The line, and under it what the agent uses: two rows a pitch apart, the middle of the drawing between them. */
const Z = { line: -HALF, uses: -HALF + PITCH } as const

/** The lane the reviewer's way back takes, north of the line, and the one what the agent uses hangs under. */
const LANE = { back: Z.line - HALF, uses: Z.line + HALF } as const

/** The street west of the agent, where the way back comes down, and the one east of it, where its calls go down. */
const WEST_STREET = C1 - HALF
const EAST_STREET = C1 + HALF

export function lineToFinish(theme?: string): ArchDocument {
  const d = startDiagram('A line to finish', { background: background('blueprint'), shapeTheme: theme })

  d.layer('line', { name: 'The line', color: layerTint('green'), ground: true })

  /* ------------------------------------------------------------- shapes */

  d.shape('line', 'new_ticket', { concept: 'new-ticket', at: [C0, Z.line] })
  // Nothing limits the laps: the agent takes the same pull request back as often as the reviewer sends it.
  d.shape('line', 'agent', { concept: 'ephemeral-agent', label: 'Coding agent', at: [C1, Z.line] })
  d.shape('line', 'pull_request', { concept: 'pull-request', at: [C2, Z.line] })
  d.shape('line', 'ci', { concept: 'ci-pipeline', at: [C3, Z.line] })
  d.shape('line', 'reviewer', { concept: 'reviewer', at: [C4, Z.line] })
  d.shape('line', 'main', { concept: 'source-control', label: 'Main branch', at: [C5, Z.line] })
  // Nothing leads to these two.
  d.shape('line', 'staging', { concept: 'staging', at: [C6, Z.line] })
  d.shape('line', 'production', { concept: 'production', at: [C7, Z.line] })

  d.shape('line', 'computers', { concept: 'computer', label: 'Cloud computers', at: [C1, Z.uses] })
  d.shape('line', 'llm_gateway', { concept: 'llm-gateway', at: [C2, Z.uses] })
  d.shape('line', 'bedrock', { concept: 'bedrock', at: [C3, Z.uses] })

  /* --------------------------------------------------------- connectors */

  // The line, west to east. Only what passes CI goes on: nothing takes what failed.
  d.link('new_ticket', 'agent', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('agent', 'pull_request', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('pull_request', 'ci', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('ci', 'reviewer', linkSpec(on('passed'), { from: 'e', to: 'w' }))
  d.link('reviewer', 'main', linkSpec(on('approved'), { from: 'e', to: 'w' }))
  // The way back, into the side of the agent where work comes in.
  d.link('reviewer', 'agent', linkSpec(on('changed', 'warn'), { from: 'n', to: 'w', via: [[C4, LANE.back], [WEST_STREET, LANE.back], [WEST_STREET, Z.line]] }))
  d.link('staging', 'production', linkSpec(handOff, { from: 'e', to: 'w' }))

  // What the agent uses hangs under one line: down the street east of it, then along the lane.
  const down = [[EAST_STREET, Z.line], [EAST_STREET, LANE.uses]] as const
  d.link('agent', 'computers', linkSpec(uses, { from: 'e', to: 'n', via: [...down, [C1, LANE.uses]] }))
  d.link('agent', 'llm_gateway', linkSpec(call, { from: 'e', to: 'n', via: [...down, [C2, LANE.uses]], factory: { times: 8 } }))
  d.link('llm_gateway', 'bedrock', linkSpec(call, { from: 'e', to: 'w' }))

  /* -------------------------------------------------------------- views */

  // From the south and a little to the east, near enough that the line fills the stage from end to end: it
  // reads west to east, as in the flat view, with what the agent uses in front of it.
  d.view('overview', 'Overview', orbitPose([0, 0, 0], 12, 38, 2300))

  return d.build()
}
