import { CLASSIC_THEME } from '../art/registry'
import type { ArchDocument, NodeFactory } from '../model/types'
import { linkSpec, orbitPose, startDiagram } from './builder'
import type { LinkSpec, Point, ShapeStyle } from './builder'
import { addInsideAnAgent } from './insideAgent'
import { addInsideCi } from './insideCi'
import { addInsideTheProductionPipeline } from './insidePipeline'
import { on as taken } from './factory/kit'
import { background, fill, layerTint, lineColor } from './palette'

/**
 * The delivery workflow Superglass was designed around, kept the way it was first drawn: a whiteboard drawing of
 * how a production issue or a customer need becomes a deployed feature, where each step is done either by a
 * person or by an AI agent. workflow.ts tells the same story with the pictures of the software-factory pack;
 * this is the original, so nothing of it is lost.
 *
 * Seen from above it is laid out like the drawing: one main row running west → east, the on-call shortcut
 * above it, the agents below it, and UI feedback at the bottom with its "reject" loop back to the agent that
 * writes code. Connector sides and bend points are explicit so the routes match the drawing. People, the
 * workflow itself and the agents each get a layer, so the 3D view shows who does what.
 *
 * It stays a whiteboard drawing whatever shape theme the app is in, and that is pinned twice over:
 * - every shape is a basic shape asked for by kind, in the drawing's own colours and lettering, not a concept,
 *   so no shape theme has anything to re-skin here, however many concepts it draws as pictures;
 * - the diagram opens in the classic shapes rather than in the theme new diagrams start in, so the diagrams
 *   inside its shapes (the shared ones, which are made of concepts) and anything added to it are basic shapes
 *   too. Switching the diagram to a picture theme redraws those; the drawing itself stays as it is.
 *
 * Three kinds of step explode into a diagram of their own (Mod+Enter on the shape, or its badge): every agent
 * shares "Inside an agent", the CI step opens "Inside CI" and the production pipeline opens its stages.
 *
 * IN A RUN of the AI factory views (docs/design/ai-factory-spec.md, 7.4, G) what a check sends back has a way
 * back, and the way back has an end. UI feedback rejects the share of the work its two connectors say, and
 * "reject" takes that. A build that failed goes back to the agent that writes code too, along the same lane.
 * That agent gives up on work that comes to it a fourth time, and hands what it gave up on to the person who
 * writes code. The two connectors this adds carry no packets, so the data flow of the Basic interface plays as
 * it did before them.
 */

/** Column centres (x), west → east, 240 apart: room for a step and for the arrow to the next one. */
const X = {
  inputs: -1320,
  decideOnCall: -1080,
  decideTriage: -1080,
  triage: -840,
  jira: -600,
  decideCoding: -360,
  coding: -120,
  pr: 120,
  ci: 360,
  decideReview: 600,
  review: 840,
  pipeline: 1080,
  deployed: 1320,
} as const

/** Row centres (z), north → south. */
const Z = {
  agentOnCall: -540,
  onCall: -360,
  productionIssue: -160,
  main: -80,
  customerNeed: 0,
  agents: 200,
  feedback: 380,
} as const

/** Lanes that connectors run along between the rows and columns above. */
const LANE = {
  /** Where the two inputs join before the triage decision. */
  inputsMerge: -1200,
  /** Where the agent path turns north out of the on-call decision's line. */
  onCallBranch: -960,
  /** Just south of the main row: the jog out of the review decision and into the pipeline. */
  belowMain: 10,
  /** Down the west side of the review column, to UI feedback. */
  toFeedback: 560,
  /** "approve": up the east side of the pipeline. */
  approve: 1200,
  /** "reject": down the east side of UI feedback, then west along the bottom of the drawing. */
  rejectDown: 960,
  rejectAlong: 600,
} as const

/**
 * "gave up" is one straight line, from the agent that writes code up into the person who writes code, who stands
 * straight above it. It runs this far west of the middle of both: clear of the small person between the two,
 * on a side of each that no other line uses, and with open ground round the middle of it, where its label stands.
 */
const GAVE_UP_WEST = 75

/**
 * "failed" leaves the south side of the CI step this far west of its middle (a hair less as drawn: an end is
 * put a fiftieth short of where its share of the side says). The word "reject" stands on its lane a little east
 * of the middle of CI: a line down the middle turned into the lane under the word and read as a line that ends
 * at it. From here it turns into the lane some fifty units west of the word, where the junction shows and the
 * word stands on a stretch that is only "reject".
 */
const FAILED_WEST = 60

/**
 * A person icon sits this far south of the step that person does: clear of the step, and with room under it
 * for its caption before the row of agents starts.
 */
const PERSON_DROP = 120

const INK = fill('ink')
const RED = lineColor('red')
const BLUE = lineColor('blue')

/**
 * The drawing's hand-lettered capitals. The drawing is wide, so it opens zoomed well out: the lettering is
 * half as large again as a shape's usual 15, to be readable at that size.
 */
const LETTERING = { bold: true, italic: true, fontSize: 22 } as const

/** Shapes are a size up from a new shape's own, to hold that lettering. */
const STEP_SIZE = { width: 200, depth: 100 } as const
const DECISION_SIZE = { width: 180, depth: 132 } as const
const AGENT_SIZE = { width: 192, depth: 132 } as const
const RESULT_SIZE = { width: 204, depth: 96 } as const

const INPUT: ShapeStyle = {
  kind: 'roundedBox',
  size: STEP_SIZE,
  style: { ...LETTERING, fill: fill('white'), stroke: INK, textColor: INK },
}
const HUMAN_STEP: ShapeStyle = {
  kind: 'roundedBox',
  size: STEP_SIZE,
  // Dark lettering on purpose: 'auto' would pick white, which is hard to read on this red.
  style: { ...LETTERING, fill: fill('red'), stroke: INK, textColor: INK },
}
const ARTEFACT: ShapeStyle = {
  kind: 'roundedBox',
  size: STEP_SIZE,
  style: { ...LETTERING, fill: INK, stroke: INK },
}
const AUTOMATION: ShapeStyle = {
  kind: 'roundedBox',
  size: STEP_SIZE,
  style: { ...LETTERING, fill: fill('violet'), stroke: INK, textColor: INK },
}
const DECISION: ShapeStyle = {
  kind: 'diamond',
  label: 'DECISION\nMODEL',
  size: DECISION_SIZE,
  style: { ...LETTERING, fill: fill('green'), stroke: RED, textColor: INK },
  sim: { routing: 'random', delay: 0.2 },
}
const AGENT: ShapeStyle = {
  kind: 'cloud',
  label: 'AGENT',
  size: AGENT_SIZE,
  style: { ...LETTERING, fill: fill('green'), stroke: RED, textColor: INK },
  sim: { delay: 0.4 },
}
const RESULT: ShapeStyle = {
  kind: 'parallelogram',
  size: RESULT_SIZE,
  style: { ...LETTERING, fill: INK, stroke: INK },
}
/** The icon under a human step. It only says "a person does this": no connector touches it. */
const PERSON: ShapeStyle = { kind: 'person', label: 'person', style: { fontSize: 16 } }

/**
 * The drawing is wide, so it is mostly seen zoomed out: packets are larger than the default to stay visible.
 * Their colour says who is carrying the work: green on the trunk, orange with a person, sky blue with an
 * agent, red for work that was rejected. None is the colour of its line: a packet in its line's colour is
 * only a bulge on the line.
 */
const PACKET_SIZE = 10

/** The trunk of the workflow: artefacts and automation handing work on. */
const TRUNK: LinkSpec = { flow: { speed: 300, size: PACKET_SIZE, color: fill('green') } }
/** Work carried by a person: solid ink, slower, orange packets. */
const BY_PERSON: LinkSpec = { flow: { speed: 240, size: PACKET_SIZE, color: fill('orange') } }
/** Work carried by an agent: dashed blue, faster. */
const BY_AGENT: LinkSpec = {
  style: { color: BLUE, dash: 'dashed' },
  flow: { speed: 400, size: PACKET_SIZE, color: fill('sky') },
}
/** The drawing has no arrowhead where a line runs into a decision. */
const INTO_DECISION: LinkSpec = linkSpec(TRUNK, { style: { arrowEnd: 'none' } })

/** Share of the work each decision hands to an agent; the rest goes to people. */
const AGENT_SHARE = 0.6
const PERSON_SHARE = 1 - AGENT_SHARE

/** Share of the work UI feedback sends back, as the weights of its two connectors have it. */
const REJECT_SHARE = 0.3

/** In a run: how often the same work may come to the agent that writes code before it gives up on it. */
const LAPS = 3

/** Seconds in an hour: a run counts in seconds. */
const HOUR = 3600

/**
 * A way back or a way out that a run needs and the drawing did not have: a hand-off for one outcome, drawn like
 * "reject". Its data flow is off: the Basic interface, which knows no outcomes, sends no packets along it and
 * plays as it did before the line was drawn.
 */
const wayBack = (outcome: string, label: string): LinkSpec => linkSpec(taken(outcome, 'bad', label), { flow: { enabled: false } })

/**
 * Distance between the layers. A little more than the default: the drawing is wide, and its three sheets
 * read as three floors only when there is clear air between them.
 */
const LAYER_SPACING = 300

/**
 * The whiteboard drawing, with people, the workflow and the agents on three layers that separate in the 3D view.
 * Left to itself it is a diagram in the classic shapes; `theme` is for asking for another one by name.
 */
export function whiteboardWorkflow(theme: string = CLASSIC_THEME): ArchDocument {
  const d = startDiagram('Delivery workflow, as drawn on the whiteboard', {
    background: background('paper'),
    layerSpacing: LAYER_SPACING,
    shapeTheme: theme,
  })

  d.layer('agents', { name: 'Agents', color: layerTint('green') })
  d.layer('workflow', { name: 'Workflow', color: layerTint('blue'), ground: true })
  d.layer('people', { name: 'People', color: layerTint('orange') })
  const on = { agents: 'agents', workflow: 'workflow', people: 'people' }

  /* ------------------------------------------------------------- shapes */

  const person = (key: string, label: string, at: Point, delay: number, factory?: Partial<NodeFactory>) => {
    d.shape(on.people, key, { ...HUMAN_STEP, label, at, sim: { delay }, ...(factory ? { factory } : {}) })
    d.shape(on.people, `${key}_person`, { ...PERSON, at: [at[0], at[1] + PERSON_DROP] })
  }

  // A box of the drawing says nothing about how often it sends work. In a run the two inputs send what the same
  // two send in the drawing made of pictures (workflow.ts): a production issue every four hours, a customer
  // need every hour. Left to a plain box's own pace (one every ten minutes each) a day would be a hundred
  // pieces of work where the drawing made of pictures has eleven, and more than the one person at the gate
  // inside the production pipeline gets through: on the luck it ships with, 102 start, 81 are done and the day
  // falls behind at that gate, with up to eleven releases in line (the engine's figures of 23 November;
  // older.test.ts holds them).
  d.shape(on.workflow, 'production_issue', {
    ...INPUT,
    label: 'PRODUCTION ISSUE',
    at: [X.inputs, Z.productionIssue],
    sim: { role: 'source', rate: 0.4 },
    factory: { every: 4 * HOUR, makes: 'incident' },
  })
  d.shape(on.workflow, 'customer_need', {
    ...INPUT,
    label: 'CUSTOMER NEED',
    at: [X.inputs, Z.customerNeed],
    sim: { role: 'source', rate: 0.5 },
    factory: { every: 1 * HOUR, makes: 'request' },
  })

  // The on-call shortcut: a production issue can go straight to a pull request.
  d.shape(on.workflow, 'decide_on_call', { ...DECISION, at: [X.decideOnCall, Z.onCall] })
  person('on_call_person', 'ON CALL PERSON\n(DECISION)', [X.triage, Z.onCall], 1.2)
  d.shape(on.agents, 'agent_on_call', { ...AGENT, at: [X.triage, Z.agentOnCall] })

  // Triage
  d.shape(on.workflow, 'decide_triage', { ...DECISION, at: [X.decideTriage, Z.main] })
  person('triage_by_people', 'TRIAGE BY PEOPLE', [X.triage, Z.main], 1.4)
  d.shape(on.agents, 'agent_triage', { ...AGENT, at: [X.triage, Z.agents] })
  d.shape(on.workflow, 'jira_item', { ...ARTEFACT, label: 'JIRA ITEM', at: [X.jira, Z.main], sim: { delay: 0.3 } })

  // Writing the code
  d.shape(on.workflow, 'decide_coding', { ...DECISION, at: [X.decideCoding, Z.main] })
  person('person_writing_code', 'PERSON WRITING CODE', [X.coding, Z.main], 2)
  // Work that was rejected, and a build that failed, come back to this agent: in a run it gives up after three laps.
  d.shape(on.agents, 'agent_coding', { ...AGENT, at: [X.coding, Z.agents], sim: { delay: 0.6 }, factory: { laps: LAPS } })
  d.shape(on.workflow, 'new_pr', { ...ARTEFACT, label: 'NEW PR', at: [X.pr, Z.main], sim: { delay: 0.3 } })
  d.shape(on.workflow, 'ci', { ...AUTOMATION, label: 'LINT/CI BUILD/TEST', at: [X.ci, Z.main], sim: { delay: 0.8 } })

  // Review
  d.shape(on.workflow, 'decide_review', { ...DECISION, at: [X.decideReview, Z.main] })
  person('dev_code_review', 'DEV CODE REVIEW', [X.review, Z.main], 1.4)
  d.shape(on.agents, 'agent_review', { ...AGENT, at: [X.review, Z.agents] })
  // A box of the drawing has no outcomes of its own: in a run it approves and rejects as its two connectors say.
  person('person_ui_feedback', 'PERSON UI FEEDBACK', [X.review, Z.feedback], 1.6, { outcomes: { approved: 1 - REJECT_SHARE, rejected: REJECT_SHARE } })

  // Shipping
  d.shape(on.workflow, 'prod_pipeline', {
    ...AUTOMATION,
    label: 'PROD PIPELINE',
    at: [X.pipeline, Z.main],
    sim: { delay: 0.8 },
  })
  d.shape(on.workflow, 'prod_feature_deployed', {
    ...RESULT,
    label: 'PROD FEATURE\nDEPLOYED',
    at: [X.deployed, Z.main],
    sim: { role: 'sink' },
  })

  /* --------------------------------------------------------- connectors */

  const byPerson = (share: number, more: LinkSpec = {}) => linkSpec(BY_PERSON, { flow: { weight: share } }, more)
  const byAgent = (share: number, more: LinkSpec = {}) => linkSpec(BY_AGENT, { flow: { weight: share } }, more)

  // Inputs
  d.link('production_issue', 'decide_on_call', linkSpec(INTO_DECISION, { from: 'n', to: 'w', via: [[X.inputs, Z.onCall]] }))
  d.link(
    'production_issue',
    'decide_triage',
    linkSpec(INTO_DECISION, {
      from: 'e',
      to: 'w',
      via: [
        [LANE.inputsMerge, Z.productionIssue],
        [LANE.inputsMerge, Z.main],
      ],
    }),
  )
  d.link(
    'customer_need',
    'decide_triage',
    linkSpec(INTO_DECISION, {
      from: 'e',
      to: 'w',
      via: [
        [LANE.inputsMerge, Z.customerNeed],
        [LANE.inputsMerge, Z.main],
      ],
    }),
  )

  // On call: the person and the agent both end in a pull request.
  d.link('decide_on_call', 'on_call_person', byPerson(PERSON_SHARE, { from: 'e', to: 'w' }))
  d.link(
    'decide_on_call',
    'agent_on_call',
    byAgent(AGENT_SHARE, {
      from: 'e',
      to: 'w',
      via: [
        [LANE.onCallBranch, Z.onCall],
        [LANE.onCallBranch, Z.agentOnCall],
      ],
    }),
  )
  d.link('on_call_person', 'new_pr', linkSpec(BY_PERSON, { from: 'e', to: 'n', via: [[X.pr, Z.onCall]] }))
  // The agent's dashed line comes down beside the person's solid one, not on it: it lands east of the middle
  // of the pull request, and the router puts its corner above that point.
  d.link('agent_on_call', 'new_pr', linkSpec(BY_AGENT, { from: 'e', to: 'n', toOffset: 0.5 }))

  // Triage: either way the result is a Jira item.
  d.link('decide_triage', 'triage_by_people', byPerson(PERSON_SHARE, { from: 'e', to: 'w' }))
  d.link('decide_triage', 'agent_triage', byAgent(AGENT_SHARE, { from: 's', to: 'w', via: [[X.decideTriage, Z.agents]] }))
  d.link('triage_by_people', 'jira_item', linkSpec(BY_PERSON, { from: 'e', to: 'w' }))
  d.link('agent_triage', 'jira_item', linkSpec(BY_AGENT, { from: 'e', to: 's', via: [[X.jira, Z.agents]] }))
  d.link('jira_item', 'decide_coding', linkSpec(INTO_DECISION, { from: 'e', to: 'w' }))

  // Writing the code: either way the result is a pull request.
  d.link('decide_coding', 'person_writing_code', byPerson(PERSON_SHARE, { from: 'e', to: 'w' }))
  d.link('decide_coding', 'agent_coding', byAgent(AGENT_SHARE, { from: 's', to: 'w', via: [[X.decideCoding, Z.agents]] }))
  d.link('person_writing_code', 'new_pr', linkSpec(BY_PERSON, { from: 'e', to: 'w' }))
  d.link('agent_coding', 'new_pr', linkSpec(BY_AGENT, { from: 'e', to: 's', via: [[X.pr, Z.agents]] }))
  d.link('new_pr', 'ci', linkSpec(TRUNK, { from: 'e', to: 'w' }))
  d.link('ci', 'decide_review', linkSpec(INTO_DECISION, { from: 'e', to: 'w' }))

  // Review: a developer, an agent, or a person trying the UI.
  d.link('decide_review', 'dev_code_review', byPerson(PERSON_SHARE / 2, { from: 'e', to: 'w' }))
  d.link('decide_review', 'agent_review', byAgent(AGENT_SHARE, { from: 's', to: 'w', via: [[X.decideReview, Z.agents]] }))
  d.link(
    'decide_review',
    'person_ui_feedback',
    byPerson(PERSON_SHARE / 2, {
      from: 's',
      to: 'w',
      via: [
        [X.decideReview, LANE.belowMain],
        [LANE.toFeedback, LANE.belowMain],
        [LANE.toFeedback, Z.feedback],
      ],
    }),
  )
  d.link('dev_code_review', 'prod_pipeline', linkSpec(BY_PERSON, { from: 'e', to: 'w' }))
  // West of the middle of the pipeline's south side: "approve" comes up the middle, from the east.
  d.link('agent_review', 'prod_pipeline', linkSpec(BY_AGENT, { from: 'e', to: 's', toOffset: -0.5 }))
  d.link(
    'person_ui_feedback',
    'prod_pipeline',
    byPerson(1 - REJECT_SHARE, {
      label: 'approve',
      from: 'e',
      to: 's',
      via: [
        [LANE.approve, Z.feedback],
        [LANE.approve, LANE.belowMain],
        [X.pipeline, LANE.belowMain],
      ],
    }),
  )
  // Rejected work goes back to the agent that writes code, and comes round again as a new pull request.
  d.link('person_ui_feedback', 'agent_coding', {
    label: 'reject',
    from: 'e',
    to: 's',
    via: [
      [LANE.rejectDown, Z.feedback],
      [LANE.rejectDown, LANE.rejectAlong],
      [X.coding, LANE.rejectAlong],
    ],
    style: { color: RED },
    flow: { weight: REJECT_SHARE, speed: 400, size: PACKET_SIZE, color: fill('red') },
    // In a run it takes what UI feedback rejected, and only that.
    factory: { on: 'rejected' },
  })
  // A build that failed goes back to the same agent: down a column under the west half of CI, which holds
  // nothing, and west along the lane of "reject", into the agent together with it. It leaves CI beside the
  // middle of its side (`FAILED_WEST`), so that it joins the lane clear of the word "reject". No bend point
  // under CI: the corner is under the end.
  d.link(
    'ci',
    'agent_coding',
    linkSpec(wayBack('failed', 'failed'), {
      from: 's',
      fromOffset: -FAILED_WEST / (STEP_SIZE.width / 2),
      to: 's',
      via: [[X.coding, LANE.rejectAlong]],
    }),
  )
  // What the agent gave up on goes to the person who writes code: straight up, west of the small person. Both
  // ends are put along their sides by a share of the side, and the two shapes differ in width, so each share
  // is worked out from its own shape: the line is then straight, with no bend point to keep in step.
  d.link(
    'agent_coding',
    'person_writing_code',
    linkSpec(wayBack('gaveUp', 'gave up'), {
      from: 'n',
      to: 's',
      fromOffset: -GAVE_UP_WEST / (AGENT_SIZE.width / 2),
      toOffset: -GAVE_UP_WEST / (STEP_SIZE.width / 2),
    }),
  )

  d.link('prod_pipeline', 'prod_feature_deployed', linkSpec(TRUNK, { from: 'e', to: 'w' }))

  /* ---------------------------------------------------- diagrams inside */

  // One diagram for all four agents: change it inside any of them and the others follow.
  d.explode(['agent_on_call', 'agent_triage', 'agent_coding', 'agent_review'], addInsideAnAgent(d))
  d.explode('ci', addInsideCi(d))
  d.explode('prod_pipeline', addInsideTheProductionPipeline(d))

  /* -------------------------------------------------------------- views */

  d.view('overview', 'Overview', orbitPose([0, 0, 0], 35, 35, 4700))
  // Low, from the west end: the workflow runs away from you, people above it and agents below.
  d.view('from_the_start', 'From the start', orbitPose([60, 0, -40], -64, 17, 3300))
  // Close on one decision: the person on the layer above, the agent on the layer below, one pull request.
  d.view('who_writes_the_code', 'Who writes the code', orbitPose([-120, 0, 40], -24, 24, 1800))

  return d.build()
}
