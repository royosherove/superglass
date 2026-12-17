import type { ArchDocument } from '../../model/types'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import type { StepSpec } from '../builder'
import { background, layerTint } from '../palette'
import { columns, DAY, HALF, handOff, MINUTE, on, PITCH, withPlays } from './kit'

/**
 * Review becomes the bottleneck (RESEARCH.md section 5, scenario 9, on the line of scenario 8): six coding agents
 * work round the clock and two people review in office hours. Adding agents without adding checking makes
 * things worse, and the drawing shows where: the line at the reviewers.
 *
 * Three layers, three bands from north to south:
 *
 *   People            the two reviewers
 *   The line          ticket, coding agents, pull request, CI, the risk router, the merge queue, the main branch
 *   Reviewer agents   three lanes (correctness, security, tests) that read a pull request at once, and the join
 *
 * As drawn the risk router counts every change as risky, so every pull request waits for a person: this is the
 * one example that falls behind as drawn, and its name is its verdict. What to try is kept with the week as
 * what-ifs: more reviewers; fewer agents; or let the router send the routine changes to the three reviewer
 * agents, whose verdicts join: three approvals merge by themselves, anything else still goes to a person.
 *
 * Its two scenarios are the specification's (docs/design/ai-factory-spec.md, 7.4, C), word for word: one pull
 * request followed through a busy week, and the same one as a routine change, told through the split and the join.
 *
 * What needs more work goes back into the west side of the coding agents, where work comes in. Agents that
 * have had the same pull request three times give up, and a person takes it.
 *
 * What is set, beyond what the concepts say: a ticket every ten minutes; six agents at once, fifty minutes a
 * ticket, three laps; two reviewers; the router's shares; the join works out what the lanes agreed on instead
 * of only waiting; the merge queue always passes.
 */

const [C0, C1, C2, C3, C4, C5, C6, C7] = columns(8)

/** The line, the people north of it, and the three rows of the reviewer agents south of it. */
const LINE = -220
const Z = { people: LINE - 280, line: LINE, north: LINE + PITCH, middle: LINE + 2 * PITCH, south: LINE + 3 * PITCH } as const
const LANE = {
  /** Between the people and the line: where a red CI run goes back. */
  back: Z.line - HALF,
  /** North of the people: the join's way to the reviewers, and above it the reviewers' way back to the agents. */
  top: Z.people - HALF,
  topmost: Z.people - HALF - 40,
  /** Between the line and the reviewer agents: the join's way to the merge queue. */
  merge: Z.line + HALF,
} as const

const WEST_STREET = C1 - HALF
const EAST_SIDE = C7 + HALF

/** The shares the router is given when the routine changes are let through: the concept's own. */
const BY_RISK = { routine: 0.6, risky: 0.4 } as const

export function reviewBottleneck(theme?: string): ArchDocument {
  const d = startDiagram('Review becomes the bottleneck', { background: background('blueprint'), shapeTheme: theme })

  d.layer('lanes', { name: 'Reviewer agents', color: layerTint('violet') })
  d.layer('line', { name: 'The line', color: layerTint('green'), ground: true })
  d.layer('people', { name: 'People', color: layerTint('orange') })

  /* ------------------------------------------------------------- shapes */

  d.shape('people', 'reviewers', { concept: 'reviewer', label: 'Reviewers', at: [C5, Z.people], factory: { workers: 2 } })

  d.shape('line', 'new_ticket', { concept: 'new-ticket', at: [C0, Z.line], factory: { every: 10 * MINUTE } })
  d.shape('line', 'agents', {
    concept: 'ephemeral-agent',
    label: 'Coding agents',
    at: [C1, Z.line],
    factory: { workers: 6, takes: 50 * MINUTE, laps: 3 },
  })
  d.shape('line', 'pull_request', { concept: 'pull-request', at: [C2, Z.line] })
  d.shape('line', 'ci', { concept: 'ci-pipeline', at: [C3, Z.line] })
  // As drawn nothing counts as routine: every pull request goes to a person.
  d.shape('line', 'router', { concept: 'risk-router', at: [C4, Z.line], factory: { outcomes: { risky: 1, routine: 0 } } })
  d.shape('line', 'merge_queue', { concept: 'merge-queue', at: [C6, Z.line], factory: { outcomes: { passed: 1 } } })
  d.shape('line', 'main', { concept: 'source-control', label: 'Main branch', at: [C7, Z.line] })

  d.shape('lanes', 'fan_out', { concept: 'spawn-sub-agents', label: 'Three lanes', at: [C5, Z.middle] })
  d.shape('lanes', 'correctness', { concept: 'reviewer-agent', label: 'Correctness', at: [C6, Z.north] })
  d.shape('lanes', 'security', { concept: 'reviewer-agent', label: 'Security', at: [C6, Z.middle] })
  d.shape('lanes', 'tests', { concept: 'reviewer-agent', label: 'Tests', at: [C6, Z.south] })
  // It works out what the three verdicts agreed on, so the connectors after it can ask for "approved". A join
  // that only waits routes by the verdict too; as a step it also says the verdict as its outcome ("approved",
  // "mixed"), and what a person must read waits in the reviewers' line, where the line is seen, not in the join.
  d.shape('lanes', 'join', { concept: 'join', at: [C7, Z.middle], factory: { role: 'work' } })

  /* --------------------------------------------------------- connectors */

  // The line, west to east.
  d.link('new_ticket', 'agents', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('agents', 'pull_request', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('pull_request', 'ci', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('ci', 'router', linkSpec(on('passed'), { from: 'e', to: 'w' }))
  d.link('router', 'reviewers', linkSpec(on('risky'), { from: 'n', to: 'w', via: [[C4, Z.people]] }))
  d.link('reviewers', 'merge_queue', linkSpec(on('approved'), { from: 'e', to: 'n', via: [[C6, Z.people]] }))
  d.link('merge_queue', 'main', linkSpec(handOff, { from: 'e', to: 'w' }))

  // The routine changes: three reviewer agents at once, and a join.
  d.link('router', 'fan_out', linkSpec(on('routine'), { from: 'e', to: 'n', via: [[C5, Z.line]] }))
  const fork = C5 + HALF
  const merge = C6 + HALF
  d.link('fan_out', 'correctness', linkSpec(handOff, { from: 'e', to: 'w', via: [[fork, Z.middle], [fork, Z.north]] }))
  d.link('fan_out', 'security', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('fan_out', 'tests', linkSpec(handOff, { from: 'e', to: 'w', via: [[fork, Z.middle], [fork, Z.south]] }))
  d.link('correctness', 'join', linkSpec(handOff, { from: 'e', to: 'w', via: [[merge, Z.north], [merge, Z.middle]] }))
  d.link('security', 'join', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('tests', 'join', linkSpec(handOff, { from: 'e', to: 'w', via: [[merge, Z.south], [merge, Z.middle]] }))
  // Three approvals merge by themselves.
  d.link('join', 'merge_queue', linkSpec(on('approved'), { from: 'n', to: 'w', via: [[C7, LANE.merge], [fork, LANE.merge], [fork, Z.line]] }))
  // Anything else still goes to a person: round the east side and in where the risky ones arrive.
  d.link(
    'join',
    'reviewers',
    linkSpec(handOff, { label: 'not all approve', from: 'e', to: 'w', via: [[EAST_SIDE, Z.middle], [EAST_SIDE, LANE.top], [C4 + HALF, LANE.top], [C4 + HALF, Z.people]] }),
  )

  // The ways back, into the side of the agents where work comes in.
  const back = [WEST_STREET, Z.line] as const
  d.link('ci', 'agents', linkSpec(on('failed', 'warn'), { from: 'n', to: 'w', via: [[C3, LANE.back], [WEST_STREET, LANE.back], back] }))
  d.link('reviewers', 'agents', linkSpec(on('changed', 'warn'), { from: 'n', to: 'w', via: [[C5, LANE.topmost], [WEST_STREET, LANE.topmost], back] }))
  // At the cap a person takes the pull request, passing or not.
  d.link('agents', 'reviewers', linkSpec(on('gaveUp', 'bad', 'gave up'), { from: 'n', fromOffset: 0.5, to: 'w' }))

  /* ---------------------------------------------------------- scenarios */

  /** The lead of both scenarios: one ticket with a name, from New ticket. */
  const lead = [{ at: 'new_ticket', label: 'Add rate limiting' }] as const

  /** From the ticket to the router, which both stories tell alike. */
  const toRouter: StepSpec[] = [
    { hop: 'new_ticket_to_agents', title: 'A ticket', say: 'A ticket goes to one of six coding agents.' },
    { hop: 'agents_to_pull_request', title: 'A pull request', say: 'The agent builds it and opens a pull request.' },
    { hop: 'pull_request_to_ci', title: 'CI', say: 'CI runs.' },
    { hop: 'ci_to_router', title: 'By risk', say: 'Green. A router classes the change by risk. Hard rules beat the agents.' },
  ]

  d.scenario('week', {
    name: 'One pull request in a busy week',
    about: 'Six coding agents work round the clock and two people review in office hours. One pull request is followed through a week in which they pile up in front of the reviewers.',
    starts: lead,
    load: 'stream',
    clock: { lasts: 5 * DAY },
    steps: [
      ...toRouter,
      { hop: 'router_to_reviewers', title: 'Waits for a person', say: 'This one is risky. It waits for a person. In a busy week, this is where the line forms.' },
      { hop: 'reviewers_to_merge_queue', title: 'Approved', say: 'A person approves it.' },
      { hop: 'merge_queue_to_main', title: 'Lands', say: 'It waits its turn and lands.' },
    ],
    whatIfs: [
      { key: 'six_reviewers', name: 'Six reviewers', about: 'Three times the people who review.', changes: [{ shape: 'reviewers', set: { workers: 6 }, say: 'Six reviewers instead of two' }] },
      {
        key: 'first_pass',
        name: 'Reviewer agents take the routine ones',
        about: 'Six changes in ten go to three reviewer agents, and merge when all three approve.',
        changes: [{ shape: 'router', set: { outcomes: BY_RISK }, say: 'The router lets the routine changes go to the reviewer agents' }],
      },
      { key: 'two_agents', name: 'Two agents at once', changes: [{ shape: 'agents', set: { workers: 2 } }] },
      { key: 'nothing_to_people', name: 'Nothing goes to people first', changes: [{ shape: 'router', set: { outcomes: { routine: 1, risky: 0 } } }] },
    ],
    // The first two are not met as drawn: that is the example. Each is met with a what-if, which is the lesson.
    // The wait is held to two days where 7.4 writes one (its fifth rule: the number is tuned to what the engine
    // gives): six agents work round the clock and the reviewers office hours, so that even six reviewers leave a
    // pull request waiting more than a day. Under two days is met with "Six reviewers" and never as drawn, and
    // not when the reviewer agents take the routine ones: two people still get more than they can read.
    // "Done" is held to over 200 where 7.4 writes 300, by the same rule: six reviewers get about 315 done in a
    // week and with other luck anything from 250 to 375, so that over 300 was missed on one luck in four. As
    // drawn a week never gets past 150 or so, nor with two agents at once; with six reviewers, or with the
    // reviewer agents reading the routine ones, it never ends under 250. Over 200 keeps clear of both.
    expects: [
      { measure: 'longestWait', at: 'reviewers', is: 'under', value: 2 * DAY },
      { measure: 'done', is: 'over', value: 200 },
      { measure: 'escaped', is: 'under', value: 20 },
    ],
  })

  d.scenario('routine', {
    name: 'A routine change, three reviewer agents',
    about: 'The same pull request when the router counts it as routine: three reviewer agents read it at once, their verdicts join, and it merges with no person in the way.',
    starts: lead,
    steps: [
      ...toRouter,
      { hop: 'router_to_fan_out', title: 'Routine', say: 'This one is routine. It goes to the reviewer agents.' },
      { hop: ['fan_out_to_correctness', 'fan_out_to_security', 'fan_out_to_tests'], title: 'Three lanes', say: 'Three reviewer agents take it at once, one lane each.' },
      { hop: ['correctness_to_join', 'security_to_join', 'tests_to_join'], title: 'Three verdicts', say: 'Three verdicts come together.' },
      { hop: 'join_to_merge_queue', title: 'By itself', say: 'All three approve, so it merges by itself. No person read it.' },
      { hop: 'merge_queue_to_main', title: 'Lands', say: 'It lands.' },
    ],
  })

  /* -------------------------------------------------------------- views */

  d.view('overview', 'Overview', orbitPose([320, 0, 500], 24, 36, 3500))
  d.view('lanes', 'The reviewer agents', orbitPose([600, 40, 260], -30, 28, 2000))

  // Which thing to try of the playbook each of the example's own what-ifs is (ai-factory-toc.md, T5.3): one more
  // at once at the bottleneck; send it only what needs it; start no more than it finishes. "Nothing goes to
  // people first" is none of the thirty.
  return withPlays(d.build(), { six_reviewers: 'oneMore', first_pass: 'sendLess', two_agents: 'startLess' })
}
