import type { ArchDocument } from '../../model/types'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import type { StepSpec } from '../builder'
import { background, layerTint } from '../palette'
import { call, columns, DAY, HALF, handOff, HOUR, MINUTE, on, PITCH, skipped, uses, withPlays } from './kit'

/**
 * Ticket to merged pull request (RESEARCH.md section 5, scenario 1): the most reported use of an AI factory and
 * the line the other examples bend. One ticket, one coding agent on one cloud computer, one pull request, and
 * one person at the gate.
 *
 * Three layers, which are three bands from north to south:
 *
 *   People and conversation   where people read what the agent says, and the person who reviews
 *   The line                  the work itself: ticket, agent, pull request, CI, a reviewer agent, the main branch
 *   What the agent uses       a cloud computer cloned from a checkpoint, models behind a gateway, tools
 *
 * The line runs west to east. What needs more work comes back along the lanes north of it into the west side
 * of the agent, where work comes in: a red CI run, and a pull request the reviewer sends back. An agent that has
 * had the same pull request three times gives up, and a person takes it, passing or not.
 *
 * What is set, beyond what the concepts say: tickets come in during office hours, so that none arrives all night
 * for a reviewer who is asleep; a review takes a person nine minutes, the rate at which the one reviewer keeps up
 * with a week of tickets; the agent may see the same work three times, and in one visit it posts twice,
 * asks a model eight times and uses its tools six times. A post is drawn as a call straight into the
 * conversation (the model reads a connector from an agent to a channel that way).
 *
 * Its two scenarios are the specification's (docs/design/ai-factory-spec.md, 7.4, B), word for word: one ticket
 * told from the board to the main branch, with a working week of tickets as its load and four things to try;
 * and the same ticket when CI goes red once.
 */

const [C0, C1, C2, C3, C4, C5, C6] = columns(7)

const Z = { people: -PITCH, line: 0, uses: PITCH } as const

/**
 * Where the lines back to the agent run: between the people and the line (CI's, and 40 north of it the reviewer
 * agent's, so the two are told apart), and north of everything.
 */
const LANE = { back: Z.line - HALF, second: Z.line - HALF - 40, top: Z.people - HALF, uses: Z.line + HALF } as const

/** The street west of the agent, where the ways back come down, and the one east of it, where its calls go down. */
const WEST_STREET = C1 - HALF
const EAST_STREET = C1 + HALF

export function ticketToPullRequest(theme?: string): ArchDocument {
  const d = startDiagram('Ticket to merged pull request', { background: background('blueprint'), shapeTheme: theme })

  d.layer('uses', { name: 'What the agent uses', color: layerTint('violet') })
  d.layer('line', { name: 'The line', color: layerTint('green'), ground: true })
  d.layer('people', { name: 'People and conversation', color: layerTint('orange') })

  /* ------------------------------------------------------------- shapes */

  d.shape('people', 'conversation', { concept: 'conversation', at: [C0, Z.people] })
  // A reviewer agent has read it first, so a person's review is nine minutes, not the usual twenty: the rate at
  // which the one reviewer keeps up with a working week of tickets as drawn, with nearly any luck (at ten minutes
  // one week in seven fell behind), and still falls behind with twice the tickets.
  d.shape('people', 'reviewer', { concept: 'reviewer', at: [C5, Z.people], factory: { takes: 9 * MINUTE } })

  // Tickets are filed by people: none arrives at night.
  d.shape('line', 'new_ticket', { concept: 'new-ticket', at: [C0, Z.line], factory: { hours: 'office' } })
  // The same pull request may come back twice: at the third return the agent gives up.
  d.shape('line', 'agent', { concept: 'ephemeral-agent', label: 'Coding agent', at: [C1, Z.line], factory: { laps: 3 } })
  d.shape('line', 'pull_request', { concept: 'pull-request', at: [C2, Z.line] })
  d.shape('line', 'ci', { concept: 'ci-pipeline', at: [C3, Z.line] })
  d.shape('line', 'reviewer_agent', { concept: 'reviewer-agent', at: [C4, Z.line] })
  d.shape('line', 'main', { concept: 'source-control', label: 'Main branch', at: [C6, Z.line] })

  d.shape('uses', 'checkpoint', { concept: 'checkpoint', at: [C0, Z.uses] })
  d.shape('uses', 'computers', { concept: 'computer', label: 'Cloud computers', at: [C1, Z.uses] })
  d.shape('uses', 'llm_gateway', { concept: 'llm-gateway', at: [C2, Z.uses] })
  d.shape('uses', 'bedrock', { concept: 'bedrock', at: [C3, Z.uses] })
  d.shape('uses', 'tools', { concept: 'mcp-server', label: 'Tools', at: [C4, Z.uses] })

  /* --------------------------------------------------------- connectors */

  // The line, west to east.
  d.link('new_ticket', 'agent', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('agent', 'pull_request', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('pull_request', 'ci', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('ci', 'reviewer_agent', linkSpec(on('passed'), { from: 'e', to: 'w' }))
  // What the reviewer agent lets through, a person reads next.
  d.link('reviewer_agent', 'reviewer', linkSpec(handOff, { from: 'n', to: 'w', via: [[C4, Z.people]] }))
  d.link('reviewer', 'main', linkSpec(on('approved'), { from: 'e', to: 'n', via: [[C6, Z.people]] }))

  // The ways back, into the side of the agent where work comes in.
  const back = [WEST_STREET, Z.line] as const
  d.link('ci', 'agent', linkSpec(on('failed', 'warn'), { from: 'n', to: 'w', via: [[C3, LANE.back], [WEST_STREET, LANE.back], back] }))
  d.link('reviewer', 'agent', linkSpec(on('changed', 'warn'), { from: 'n', to: 'w', via: [[C5, LANE.top], [WEST_STREET, LANE.top], back] }))
  // What the reviewer agent wants changed goes back too, before a person has spent time on it: on a lane of its
  // own, north of CI's way back.
  d.link('reviewer_agent', 'agent', linkSpec(on('changed', 'warn'), { from: 'n', to: 'w', via: [[C4, LANE.second], [WEST_STREET, LANE.second], back] }))
  // At the cap the pull request goes to a person, passing or not. It joins the line the reviewer agent's takes.
  d.link('agent', 'reviewer', linkSpec(on('gaveUp', 'bad', 'gave up'), { from: 'n', fromOffset: 0.5, to: 'w' }))

  // What the agent uses hangs under one line: down the street east of it, then along the lane. Its calls are
  // drawn in the order it makes them (R9).
  const down = [[EAST_STREET, Z.line], [EAST_STREET, LANE.uses]] as const
  // Every visit starts on a clone of the checkpoint: the repository is already in it.
  d.link('agent', 'checkpoint', linkSpec(call, { label: 'clones', from: 'e', to: 'n', via: [...down, [C0, LANE.uses]] }))
  // What people see of all this: two posts.
  d.link('agent', 'conversation', linkSpec(call, { label: 'posts', from: 'n', fromOffset: -0.5, to: 'e', factory: { times: 2 } }))
  d.link('agent', 'computers', linkSpec(uses, { from: 'e', to: 'n', via: [...down, [C1, LANE.uses]] }))
  d.link('agent', 'llm_gateway', linkSpec(call, { from: 'e', to: 'n', via: [...down, [C2, LANE.uses]], factory: { times: 8 } }))
  d.link('llm_gateway', 'bedrock', linkSpec(call, { from: 'e', to: 'w' }))
  d.link('agent', 'tools', linkSpec(call, { from: 'e', to: 'n', via: [...down, [C4, LANE.uses]], factory: { times: 6 } }))

  /* ---------------------------------------------------------- scenarios */

  /** The lead of both scenarios: one ticket with a name, from New ticket. */
  const lead = [{ at: 'new_ticket', label: 'Fix the login timeout' }] as const

  /** From the ticket to CI, which both stories tell alike. */
  const toCi: StepSpec[] = [
    { hop: 'new_ticket_to_agent', title: 'A ticket comes in', say: 'A ticket is assigned to the coding agent. It takes a cloud computer for as long as it works.' },
    { hop: 'agent_to_checkpoint', title: 'Clone the checkpoint', say: 'It clones the checkpoint, so the computer starts with the repository already in it.' },
    { hop: 'agent_to_conversation', title: 'A pickup note', say: 'It posts a pickup note and a short plan. The conversation is all that people see of its work.' },
    { hop: 'agent_to_llm_gateway', title: 'Asks a model', say: 'It asks a model what to change. Every model call goes through the gateway.' },
    // A fold: the gateway's own call to the model is told in the stop before it.
    { hop: 'llm_gateway_to_bedrock', say: '' },
    { hop: 'agent_to_tools', title: 'Edits and tests', say: 'It edits the code and runs the tests with its tools, before anyone else sees the change.' },
    { hop: 'agent_to_pull_request', title: 'A pull request', say: 'The ticket becomes a pull request, with the evidence attached.' },
    { hop: 'pull_request_to_ci', title: 'CI', say: 'CI builds it and runs every check.' },
  ]
  /** From a green CI run to the main branch: how both stories end. */
  const fromGreen: StepSpec[] = [
    { hop: 'ci_to_reviewer_agent', title: 'Green', say: 'Green. A reviewer agent takes the first pass, so people see only what needs them.' },
    { hop: 'reviewer_agent_to_reviewer', title: 'A person reads it', say: 'A person reads the change and the comments. This is the one place a person is needed.' },
    { hop: 'reviewer_to_main', title: 'Merged', say: 'Approved: the pull request merges into the main branch.' },
  ]

  d.scenario('ticket', {
    name: 'A ticket becomes a merged pull request',
    about: 'One ticket from the board to the main branch: a coding agent on a cloud computer, CI, a reviewer agent, and one person at the gate.',
    starts: lead,
    load: 'stream',
    clock: { lasts: 5 * DAY },
    steps: [...toCi, ...fromGreen],
    whatIfs: [
      { key: 'twice_tickets', name: 'Twice the tickets', changes: [{ shape: 'new_ticket', set: { every: 15 * MINUTE } }] },
      { key: 'second_reviewer', name: 'A second reviewer', changes: [{ shape: 'reviewer', set: { workers: 2 } }] },
      // Skipped, not removed (10.6, rule 9): done by code, at once, for nothing, and always "approved", so the work
      // leaves by the way an approval leaves.
      { key: 'no_human_review', name: 'No human review', changes: [{ shape: 'reviewer', set: skipped('approved') }] },
      { key: 'slower_model', name: 'A slower model', changes: [{ shape: 'bedrock', set: { takes: 18 } }] },
    ],
    expects: [
      { measure: 'leadTime', is: 'under', value: 8 * HOUR },
      { measure: 'costPerDone', is: 'under', value: 5 },
      { measure: 'longestWait', at: 'reviewer', is: 'under', value: DAY },
      { measure: 'escaped', is: 'under', value: 10 },
    ],
  })

  d.scenario('told', {
    name: '…and CI goes red once',
    about: 'The same ticket when CI is red the first time: the failure goes back to the agent, which fixes the test and pushes again, and nobody is asked.',
    starts: lead,
    steps: [
      ...toCi,
      { hop: 'ci_to_agent', title: 'CI goes red', say: 'CI is red. The failure goes back to the agent, not to a person.' },
      { hop: 'agent_to_pull_request', title: 'The agent fixes it', say: 'The agent reads the log, fixes the test and pushes again. That is lap two.' },
      { hop: 'pull_request_to_ci', title: 'CI runs again', say: 'CI runs again.' },
      ...fromGreen,
    ],
  })

  /* -------------------------------------------------------------- views */

  d.view('overview', 'Overview', orbitPose([0, 120, 0], 24, 34, 2900))
  d.view('line', 'Along the line', orbitPose([0, 60, 0], -50, 22, 2300))

  // Which thing to try of the playbook three of the example's own what-ifs are (ai-factory-toc.md, T5.3): one
  // more at once; take the step out; and "Twice the tickets" is exactly what "Send more work until it no longer keeps up"
  // offers here, so it keeps its row and its result under "1 Find it" once the push has shown where the
  // factory gives.
  return withPlays(d.build(), { second_reviewer: 'oneMore', twice_tickets: 'push', no_human_review: 'takeOut' })
}
