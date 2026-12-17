import { CLASSIC_THEME } from '../art/registry'
import { createDocument, createEdge, createLayer, createNode } from './defaults'
import type { NewEdgeInput } from './defaults'
import { createScenario, DEFAULT_FACTORY_DOC } from './factory'
import type { Phased } from './phases'
import type { ArchDocument, ID, Scenario, SubDiagram } from './types'

/**
 * ONE drawing in three phases, "Today", "Pilot" and "Scale": what the tests of phases read, and what the example
 * "Ticket to pull request in three phases" is made from (src/samples/factory/ticketInThreePhases.ts). One writer.
 *
 * Today a ticket goes to Build, to Review and to a person who deploys by hand. With Pilot a reviewer agent comes
 * in BETWEEN Build and Review: the connector Build to Review is gone from Pilot and two connectors come in; the
 * agent has a diagram inside. With Scale the manual deploy is gone, a deploy pipeline comes in, and Review has 6
 * at once (the phase's one change). Inside the reviewer agent a checklist comes in with Pilot and is gone from
 * Scale, and learned rules come in with Scale. THREE scenarios, one a phase and named by it: a ticket told from
 * the board to production the way it goes as of that phase, each with a working week as its load. No one story
 * fits three drawings: a step of one cannot happen as of another's phase.
 */

/** The ids of the three phases, in order. */
export const FIXTURE_PHASES = { today: 'p_today', pilot: 'p_pilot', scale: 'p_scale' } as const

/** The diagram inside the reviewer agent. */
export const FIXTURE_INSIDE = 'g_reviewer_agent'

/** The grid the examples are drawn on: a shape every 240 units (src/samples/factory/kit.ts, `PITCH`). */
const PITCH = 240

const { pilot: PILOT, scale: SCALE } = FIXTURE_PHASES

type Content = Pick<ArchDocument, 'nodes' | 'edges'>

function shape(content: Content, layerId: ID, id: ID, concept: string, label: string, at: readonly [x: number, z: number], marks: Phased = {}): void {
  content.nodes[id] = { ...createNode({ id, concept, label, layerId, x: at[0] * PITCH, z: at[1] * PITCH, theme: CLASSIC_THEME }), ...marks }
}

/** The sides a connector leaves and arrives by, and its bends. */
type Way = Pick<NewEdgeInput, 'sourceSide' | 'targetSide' | 'waypoints'>

/** A connector `e_<scope><from>_<to>` between the shapes `n_<scope><from>` and `n_<scope><to>`; the scope is empty in the main diagram. */
function link(content: Content, scope: string, from: string, to: string, how: Way, marks: Phased = {}): void {
  const id = `e_${scope}${from}_${to}`
  content.edges[id] = { ...createEdge({ id, source: `n_${scope}${from}`, target: `n_${scope}${to}`, ...how }), ...marks }
}

/** What the reviewer agent does inside: it reads the change, against a checklist until Scale and against learned rules from Scale on. */
function insideReviewerAgent(): SubDiagram {
  // The ids of a diagram inside begin with its own name, as the examples' builder writes them.
  const scope = 'reviewer_agent_'
  const layerId = `l_${scope}steps`
  const inside: SubDiagram = { id: FIXTURE_INSIDE, name: 'Inside Reviewer agent', layers: [createLayer('Reading a change', 0, layerId)], groundLayerId: layerId, nodes: {}, edges: {}, views: [] }
  shape(inside, layerId, `n_${scope}read`, 'agent-step', 'Read the change', [-0.5, 0])
  shape(inside, layerId, `n_${scope}checklist`, 'file-context', 'Checklist', [0.5, -0.5], { phase: PILOT, until: SCALE })
  shape(inside, layerId, `n_${scope}rules`, 'long-term-memory', 'Learned rules', [0.5, 0.5], { phase: SCALE })
  // Each way leaves the reader east and turns in the street between the columns: every bend is written.
  const across = (z: number): Way => ({ sourceSide: 'e', targetSide: 'w', waypoints: [{ x: 0, z: 0 }, { x: 0, z }] })
  link(inside, scope, 'read', 'checklist', across(-PITCH / 2), { phase: PILOT, until: SCALE })
  link(inside, scope, 'read', 'rules', across(PITCH / 2), { phase: SCALE })
  return inside
}

/** A step of a story: the connector the ticket crosses, the caption's title and what it says. */
type Told = readonly [edge: ID, title: string, say: string]

const COMES_IN: Told = ['e_ticket_build', 'A ticket comes in', 'A ticket is assigned to Build, a coding agent.']
const inProduction = (edge: ID): Told => [edge, 'In production', 'The change is in production.']

/** One ticket told from the board to production as of one phase, with a working week of tickets as its load. */
function story(id: ID, name: string, about: string, steps: readonly Told[]): Scenario {
  const made = createScenario({
    name,
    about,
    load: 'stream',
    starts: [{ at: { node: 'n_ticket' }, when: 0, label: 'Fix the login timeout' }],
    steps: steps.map(([edge, title, say], index) => ({ id: `${id}_${index + 1}`, hops: [{ edge }], title, say })),
    clock: { day: 0, hour: 9, lasts: 5 * 86_400, seed: 1 },
  })
  return { ...made, id }
}

/** The three stories, in the order of the phases they are told as of. */
function stories(): Scenario[] {
  return [
    story('s_ticket', 'A ticket, from the board to production', 'One ticket from the board to production, as the factory is today. Its load is a working week of tickets on the same line.', [
      COMES_IN,
      ['e_build_review', 'A person reviews it', 'Today the change goes straight to a person, who reads all of it.'],
      ['e_review_manual_deploy', 'Deployed by hand', 'What is approved waits for a person to deploy it.'],
      inProduction('e_manual_deploy_production'),
    ]),
    story('s_ticket_pilot', 'Pilot: a reviewer agent reads it first', 'The same ticket as of Pilot: a reviewer agent reads the change before a person does. Its load is the same working week.', [
      COMES_IN,
      ['e_build_reviewer_agent', 'An agent reads it first', 'A reviewer agent reads every change against a checklist.'],
      ['e_reviewer_agent_review', 'A person reviews the rest', 'The person reads what the agent could not settle.'],
      ['e_review_manual_deploy', 'Deployed by hand', 'What is approved still waits for a person to deploy it.'],
      inProduction('e_manual_deploy_production'),
    ]),
    story('s_ticket_scale', 'Scale: a pipeline deploys the change', 'The same ticket as of Scale: Review takes six changes at once and a pipeline deploys what is approved. Its load is the same working week.', [
      COMES_IN,
      ['e_build_reviewer_agent', 'An agent reads it first', 'The reviewer agent reads every change against the rules it has learned.'],
      ['e_reviewer_agent_review', 'Six reviewed at once', 'Review takes six changes at once, so what the agent passes on does not wait.'],
      ['e_review_deploy_pipeline', 'A pipeline deploys it', 'What is approved goes to the deploy pipeline: nobody deploys by hand.'],
      inProduction('e_deploy_pipeline_production'),
    ]),
  ]
}

/** The shape of Today that `phasesFixtureTurned` turns, and what it is from Pilot on. */
export const FIXTURE_TURNED = { shape: 'n_review', later: [{ from: PILOT, concept: 'database' }] } as const

/** The drawing in three phases in which "Review", a shape of Today, is a database from Pilot on. */
export function phasesFixtureTurned(): ArchDocument {
  const doc = phasesFixture()
  doc.nodes[FIXTURE_TURNED.shape].later = FIXTURE_TURNED.later.map((change) => ({ ...change }))
  return doc
}

/** The shape of Today that `phasesFixtureMoved` moves, and where it stands from Pilot on: one step south of its row, where nothing else stands. */
export const FIXTURE_MOVED = { shape: 'n_review', later: [{ from: PILOT, position: { x: 0.5 * PITCH, z: 1.5 * PITCH } }] } as const

/** The drawing in three phases in which "Review", a shape of Today, stands in another place from Pilot on. */
export function phasesFixtureMoved(): ArchDocument {
  const doc = phasesFixture()
  doc.nodes[FIXTURE_MOVED.shape].later = FIXTURE_MOVED.later.map((entry) => ({ ...entry, position: { ...entry.position } }))
  return doc
}

export function phasesFixture(): ArchDocument {
  const doc = createDocument('Ticket to pull request in three phases')
  const line = createLayer('The line', 0, 'l_line')
  doc.layers = [line]
  doc.groundLayerId = line.id
  doc.settings.shapeTheme = CLASSIC_THEME

  // The line runs west to east on the south row; the deploy pipeline of Scale stands north of the manual deploy.
  shape(doc, line.id, 'n_ticket', 'new-ticket', 'Ticket', [-2.5, 0.5])
  shape(doc, line.id, 'n_build', 'ephemeral-agent', 'Build', [-1.5, 0.5])
  shape(doc, line.id, 'n_reviewer_agent', 'reviewer-agent', 'Reviewer agent', [-0.5, 0.5], { phase: PILOT })
  shape(doc, line.id, 'n_review', 'reviewer', 'Review', [0.5, 0.5])
  shape(doc, line.id, 'n_manual_deploy', 'human-step', 'Manual deploy', [1.5, 0.5], { until: SCALE })
  shape(doc, line.id, 'n_deploy_pipeline', 'cd-pipeline', 'Deploy pipeline', [1.5, -0.5], { phase: SCALE })
  shape(doc, line.id, 'n_production', 'production', 'Production', [2.5, 0.5])
  doc.nodes.n_reviewer_agent.explodesTo = FIXTURE_INSIDE
  doc.diagrams = { [FIXTURE_INSIDE]: insideReviewerAgent() }

  const along = { sourceSide: 'e', targetSide: 'w' } as const
  link(doc, '', 'ticket', 'build', along)
  // Today's way from Build to Review goes round the place where the reviewer agent stands from Pilot on, north
  // of the row: no caption under a shape is crossed.
  link(doc, '', 'build', 'review', { sourceSide: 'n', targetSide: 'n', waypoints: [{ x: -1.5 * PITCH, z: 0 }, { x: 0.5 * PITCH, z: 0 }] }, { until: PILOT })
  link(doc, '', 'build', 'reviewer_agent', along, { phase: PILOT })
  link(doc, '', 'reviewer_agent', 'review', along, { phase: PILOT })
  // No word on these two: they go with the manual deploy, which is gone from Scale.
  link(doc, '', 'review', 'manual_deploy', along)
  link(doc, '', 'manual_deploy', 'production', along)
  link(doc, '', 'review', 'deploy_pipeline', { sourceSide: 'n', targetSide: 'w', waypoints: [{ x: 0.5 * PITCH, z: -0.5 * PITCH }] }, { phase: SCALE })
  link(doc, '', 'deploy_pipeline', 'production', { sourceSide: 'e', targetSide: 'n', waypoints: [{ x: 2.5 * PITCH, z: -0.5 * PITCH }] }, { phase: SCALE })

  doc.phases = [
    { id: FIXTURE_PHASES.today, name: 'Today', about: 'A person reviews every change and deploys it by hand.' },
    { id: PILOT, name: 'Pilot', about: 'A reviewer agent reads every change before a person does.' },
    { id: SCALE, name: 'Scale', about: 'Six reviewers at once, and a pipeline deploys what they approve.', changes: [{ target: { node: 'n_review' }, set: { workers: 6 }, say: 'Review: 6 at once' }] },
  ]

  doc.factory = { scenarios: stories(), kinds: [], office: { ...DEFAULT_FACTORY_DOC.office }, kept: [] }
  return doc
}
