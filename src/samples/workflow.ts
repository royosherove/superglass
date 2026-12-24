import { CLASSIC_THEME } from '../art/registry'
import { conceptById, conceptLook, DEFAULT_EDGE_STYLE } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { linkSpec, orbitPose, startDiagram } from './builder'
import type { LinkSpec, Point, ShapeStyle } from './builder'
import { addInsideAnAgent } from './insideAgent'
import { addInsideCi } from './insideCi'
import { addInsideTheProductionPipeline } from './insidePipeline'
import { on as taken } from './factory/kit'
import { background, fill, layerTint, lineColor } from './palette'

/**
 * The delivery workflow Superglass was designed around: how a production issue or a customer need becomes a
 * deployed feature, where each step is done either by a person or by an AI agent. It began as a whiteboard
 * drawing of boxes (whiteboard.ts keeps that one as it was); here every step is a concept of the
 * software-factory pack, so a shape theme draws it as a picture with its name underneath: the person on call,
 * the developer, the reviewer, the agents, the pull request, the pipelines.
 *
 * The layout is made for pictures with captions. The workflow runs west → east along the bottom row: what
 * comes in, then a decision before each piece of work and the artefact after it. Above every decision stands
 * a ladder: one rung for the person who can do the work, one for the agent, and for the review a third for
 * the person who tries the UI. A decision's line goes up and branches onto the rungs, and the rungs come back
 * down into the artefact. The on-call shortcut runs along the top, from a production issue straight to a
 * pull request, and "reject" loops back from UI feedback to the agent that writes code.
 *
 * No connector uses the south side of a shape, because that is where its name is, and every line that passes
 * between two rows runs down a column that holds no caption. And no dashed line lies on a solid one: where an
 * agent's line and a person's leave the same decision or arrive at the same artefact, the agent's has a lane
 * of its own beside the person's, so each can be followed from end to end.
 *
 * Two variants share this layout:
 * - layered: people, the workflow itself and the agents each get a layer, so the 3D view shows who does what;
 * - flat: everything on one layer.
 *
 * Three kinds of step explode into a diagram of their own (Mod+Enter on the shape, or its badge): every agent
 * shares "Inside an agent", the CI step opens "Inside CI" and the production pipeline opens its stages.
 *
 * IN A RUN of the AI factory views (docs/design/ai-factory-spec.md, 7.4, G) what a check sends back has a way
 * back, and the way back has an end. "reject" takes what UI feedback rejected. A build that failed goes back to
 * the agent that writes code too, along the same lane. That agent gives up on work that comes to it a fourth
 * time, and hands what it gave up on to the person who writes code. The two connectors this adds carry no
 * packets, so the data flow of the Basic interface plays as it did before them.
 */

/**
 * Every shape is one and a half times its concept's own size, lettering included: the drawing is wide, so it
 * opens zoomed well out, and at their own size the pictures and their names are too small to read then. The
 * same factor in width and depth, so a picture is enlarged and never stretched.
 */
const SCALE = 1.5

/** A concept of the pack at this drawing's scale. */
function picture(conceptId: string, more: ShapeStyle = {}): ShapeStyle {
  const concept = conceptById(conceptId)
  if (!concept) throw new Error(`The delivery workflow uses the unknown concept "${conceptId}"`)
  const own = conceptLook(concept, CLASSIC_THEME)
  return {
    ...more,
    concept: conceptId,
    size: { width: own.size.width * SCALE, depth: own.size.depth * SCALE },
    style: { fontSize: own.style.fontSize * SCALE, ...more.style },
  }
}

/**
 * Column centres (x), west → east. The workflow row has a shape every 320: room for the widest picture (a
 * pipeline is 300 across at this scale) and for the arrow to the next one. The rungs of a ladder stand half
 * way between its decision and its artefact. The last step is a little further off: a pipeline next to
 * production is the widest pair there is.
 */
const X = {
  inputs: -1300,
  decideOnCall: -980,
  decideTriage: -980,
  triage: -820,
  onCall: -660,
  jira: -660,
  decideCoding: -340,
  coding: -180,
  pr: -20,
  ci: 300,
  decideReview: 620,
  review: 780,
  pipeline: 940,
  deployed: 1300,
} as const

/**
 * Row centres (z), north → south, 320 apart: the deepest picture, three lines of caption under it and clear
 * air before the next row.
 */
const Z = {
  /** The agent that can take a production issue straight to a pull request. */
  agentOnCall: -640,
  /** The on-call shortcut, and the top rung of the review: the person who tries the UI. */
  onCall: -320,
  /** The rung of the agents. */
  agents: 0,
  /** The rung of the people; a production issue comes in on this row too, above the customer need. */
  people: 320,
  /** The workflow itself. */
  main: 640,
} as const

/** Lanes that connectors run along between the rows and columns above. */
const LANE = {
  /** Where a production issue comes down to join the customer need on its way into triage. */
  inputsMerge: -1140,
  /** "reject": west above the on-call row, clear of the pictures on it, to the agent that writes code. */
  reject: -480,
  /**
   * "gave up": out of the top of the agent that writes code (west of its middle: `GAVE_UP_STUB`), round its
   * west side and down into the person who writes code, who stands straight below it. Between the rows on its
   * way out and on its way in, and down a column that holds no picture, half way between the ladder of the
   * triage and the ladder of the coding.
   */
  gaveUpOut: -160,
  gaveUpDown: -500,
  gaveUpIn: 160,
  /**
   * "approve": down a lane of its own, east of the one the two reviews share, turning in to join them only
   * just above the production pipeline (`approveJoin`, on the row axis). Its label sits half way down its
   * longest stretch, and on the shared lane that spot was wrong twice over: in the flat view it lay on the
   * corner where the code review's rung comes in, so it read as that line's label, and in the 3D view the
   * diagram opens to it lay over the review agent one layer down, where it also took the clicks meant for
   * the agent. Out here it is on a line that is only "approve", with nothing behind it on any layer.
   */
  approve: 1100,
  approveJoin: 540,
} as const

const RED = lineColor('red')
/**
 * The agents' lines. The palette's blue rather than the darker blue of the line colours: it stands out about
 * as well from the Paper background this drawing opens on as from Blueprint, where the darker one sinks in.
 */
const BLUE = fill('blue')

const DECISION = picture('decision-model', { label: 'DECISION\nMODEL' })
const AGENT = picture('always-on-agent', { label: 'AGENT' })

/**
 * The drawing is wide, so it is mostly seen zoomed out: packets are larger than the default to stay visible.
 * Their colour says who is carrying the work: green on the trunk, orange with a person, sky blue with an
 * agent, red for work that was rejected. None is the colour of its line: a packet in its line's colour is
 * only a bulge on the line.
 */
const PACKET_SIZE = 10

/**
 * Connectors are enlarged with the shapes they join: one and a half times a connector's usual weight, so the
 * lines and their arrowheads keep their proportion to the pictures instead of thinning to a hairline when the
 * whole drawing is in view.
 */
const LINE = { width: DEFAULT_EDGE_STYLE.width * SCALE } as const

/** The trunk of the workflow: artefacts and automation handing work on. */
const TRUNK: LinkSpec = { style: LINE, flow: { speed: 300, size: PACKET_SIZE, color: fill('green') } }
/** Work carried by a person: solid ink, slower, orange packets. */
const BY_PERSON: LinkSpec = { style: LINE, flow: { speed: 240, size: PACKET_SIZE, color: fill('orange') } }
/** Work carried by an agent: dashed blue, faster. */
const BY_AGENT: LinkSpec = {
  style: { ...LINE, color: BLUE, dash: 'dashed' },
  flow: { speed: 400, size: PACKET_SIZE, color: fill('sky') },
}

/**
 * Where the agents' lines attach along a side they share with the people's, which use its middle: half way
 * from the middle to the end of the side, which is 30 to 75 units to the side depending on how wide the theme
 * draws the shape. A lane of their own, clearly apart at the zoom the drawing opens at. On the production
 * pipeline, the widest picture there is, less than a third of the way is as far, and it keeps the lane well
 * clear of "approve", which comes down the next one to the east.
 */
const AGENT_LANE = { side: 0.5, pipeline: 0.3 } as const

/** Share of the work each decision hands to an agent; the rest goes to people. */
const AGENT_SHARE = 0.6
const PERSON_SHARE = 1 - AGENT_SHARE

/** In a run: how often the same work may come to the agent that writes code before it gives up on it. */
const LAPS = 3

/**
 * Where "gave up" leaves the top of that agent: six tenths of the way from the middle to the west end of the
 * side, some 46 units west of the middle, where "reject" and "failed" come in.
 */
const GAVE_UP_STUB = 0.6

/**
 * Where "failed" leaves the top of the CI step: eight tenths of the way from the middle to the west end of the
 * side. The lane of "reject" has its middle straight above CI when the drawing is on one layer, and that is
 * where the word "reject" stands: a line up the middle of CI turned into the lane under the word and read as a
 * line that ends at it. From here it turns into the lane 30 units or more west of the word in every shape theme,
 * where the junction shows and the word stands on a stretch that is only "reject".
 */
const FAILED_STUB = 0.8

/**
 * A way back or a way out that a run needs and the drawing did not have: a hand-off for one outcome, drawn like
 * "reject" (it shares that line's lane, so it has that line's look). Its data flow is off: the Basic interface,
 * which knows no outcomes, sends no packets along it and plays as it did before the line was drawn.
 */
const wayBack = (outcome: string, label: string): LinkSpec => linkSpec(taken(outcome, 'bad', label), { style: LINE, flow: { enabled: false } })

/**
 * Distance between the layers. A little more than the default: the drawing is wide, and its three sheets
 * read as three floors only when there is clear air between them.
 */
const LAYER_SPACING = 300

function buildWorkflow(layered: boolean, theme: string | undefined): ArchDocument {
  const d = startDiagram(layered ? 'Delivery workflow in layers' : 'Delivery workflow', {
    background: background('paper'),
    layerSpacing: LAYER_SPACING,
    shapeTheme: theme,
  })

  if (layered) {
    d.layer('agents', { name: 'Agents', color: layerTint('green') })
    d.layer('workflow', { name: 'Workflow', color: layerTint('blue'), ground: true })
    d.layer('people', { name: 'People', color: layerTint('orange') })
  } else {
    d.layer('workflow', { name: 'Workflow', color: layerTint('blue') })
  }
  const on = {
    agents: layered ? 'agents' : 'workflow',
    workflow: 'workflow',
    people: layered ? 'people' : 'workflow',
  }

  /* ------------------------------------------------------------- shapes */

  const person = (key: string, conceptId: string, label: string, at: Point, delay: number) =>
    d.shape(on.people, key, { ...picture(conceptId, { label, sim: { delay } }), at })
  const agent = (key: string, at: Point, delay = 0.4, laps = 0) =>
    d.shape(on.agents, key, { ...AGENT, at, sim: { delay }, ...(laps > 0 ? { factory: { laps } } : {}) })
  const decision = (key: string, at: Point) => d.shape(on.workflow, key, { ...DECISION, at })

  d.shape(on.workflow, 'production_issue', {
    ...picture('production-issue', { label: 'PRODUCTION ISSUE', sim: { role: 'source', rate: 0.4 } }),
    at: [X.inputs, Z.people],
  })
  d.shape(on.workflow, 'customer_need', {
    ...picture('customer-need', { label: 'CUSTOMER NEED', sim: { role: 'source', rate: 0.5 } }),
    at: [X.inputs, Z.main],
  })

  // The on-call shortcut: a production issue can go straight to a pull request.
  decision('decide_on_call', [X.decideOnCall, Z.onCall])
  person('on_call_person', 'on-call', 'ON CALL PERSON\n(DECISION)', [X.onCall, Z.onCall], 1.2)
  agent('agent_on_call', [X.onCall, Z.agentOnCall])

  // Triage
  decision('decide_triage', [X.decideTriage, Z.main])
  person('triage_by_people', 'product-person', 'TRIAGE BY PEOPLE', [X.triage, Z.people], 1.4)
  agent('agent_triage', [X.triage, Z.agents])
  d.shape(on.workflow, 'jira_item', { ...picture('task-item', { label: 'JIRA ITEM', sim: { delay: 0.3 } }), at: [X.jira, Z.main] })

  // Writing the code
  decision('decide_coding', [X.decideCoding, Z.main])
  person('person_writing_code', 'developer', 'PERSON WRITING CODE', [X.coding, Z.people], 2)
  // Work that was rejected, and a build that failed, come back to this agent: in a run it gives up after three laps.
  agent('agent_coding', [X.coding, Z.agents], 0.6, LAPS)
  d.shape(on.workflow, 'new_pr', { ...picture('pull-request', { label: 'NEW PR', sim: { delay: 0.3 } }), at: [X.pr, Z.main] })
  d.shape(on.workflow, 'ci', { ...picture('ci-pipeline', { label: 'LINT/CI BUILD/TEST', sim: { delay: 0.8 } }), at: [X.ci, Z.main] })

  // Review
  decision('decide_review', [X.decideReview, Z.main])
  person('dev_code_review', 'reviewer', 'DEV CODE REVIEW', [X.review, Z.people], 1.4)
  agent('agent_review', [X.review, Z.agents])
  person('person_ui_feedback', 'human-in-the-loop', 'PERSON UI FEEDBACK', [X.review, Z.onCall], 1.6)

  // Shipping
  d.shape(on.workflow, 'prod_pipeline', {
    ...picture('cd-pipeline', { label: 'PROD PIPELINE', sim: { delay: 0.8 } }),
    at: [X.pipeline, Z.main],
  })
  d.shape(on.workflow, 'prod_feature_deployed', {
    ...picture('production', { label: 'PROD FEATURE\nDEPLOYED', sim: { role: 'sink' } }),
    at: [X.deployed, Z.main],
  })

  /* --------------------------------------------------------- connectors */

  const byPerson = (share: number, more: LinkSpec = {}) => linkSpec(BY_PERSON, { flow: { weight: share } }, more)
  const byAgent = (share: number, more: LinkSpec = {}) => linkSpec(BY_AGENT, { flow: { weight: share } }, more)
  /** Up out of a decision and east onto a rung. */
  const ontoRung = (decisionX: number, rung: number): LinkSpec => ({ from: 'n', to: 'w', via: [[decisionX, rung]] })
  /** East off a rung and down into what the work becomes. */
  const offRung = (artefactX: number, rung: number): LinkSpec => ({ from: 'e', to: 'n', via: [[artefactX, rung]] })
  /**
   * The same two for an agent, where a person's line uses the middle of the same side: up a lane just west of
   * the people's, and down one just east of it, the outer lane both times because the agents' rung is the
   * further one. No bend point: the corner is under the end, wherever the theme's picture puts that.
   */
  const agentOntoRung: LinkSpec = { from: 'n', fromOffset: -AGENT_LANE.side, to: 'w' }
  const agentOffRung = (lane: number = AGENT_LANE.side): LinkSpec => ({ from: 'e', to: 'n', toOffset: lane })

  // Inputs
  d.link('production_issue', 'decide_on_call', linkSpec(TRUNK, { from: 'n', to: 'w', via: [[X.inputs, Z.onCall]] }))
  d.link(
    'production_issue',
    'decide_triage',
    linkSpec(TRUNK, {
      from: 'e',
      to: 'w',
      via: [
        [LANE.inputsMerge, Z.people],
        [LANE.inputsMerge, Z.main],
      ],
    }),
  )
  d.link('customer_need', 'decide_triage', linkSpec(TRUNK, { from: 'e', to: 'w' }))

  // On call: the person and the agent both end in a pull request.
  d.link('decide_on_call', 'on_call_person', byPerson(PERSON_SHARE, { from: 'e', to: 'w' }))
  d.link('decide_on_call', 'agent_on_call', byAgent(AGENT_SHARE, ontoRung(X.decideOnCall, Z.agentOnCall)))
  d.link('on_call_person', 'new_pr', linkSpec(BY_PERSON, offRung(X.pr, Z.onCall)))
  d.link('agent_on_call', 'new_pr', linkSpec(BY_AGENT, agentOffRung()))

  // Triage: either way the result is a Jira item.
  d.link('decide_triage', 'triage_by_people', byPerson(PERSON_SHARE, ontoRung(X.decideTriage, Z.people)))
  d.link('decide_triage', 'agent_triage', byAgent(AGENT_SHARE, agentOntoRung))
  d.link('triage_by_people', 'jira_item', linkSpec(BY_PERSON, offRung(X.jira, Z.people)))
  d.link('agent_triage', 'jira_item', linkSpec(BY_AGENT, agentOffRung()))
  d.link('jira_item', 'decide_coding', linkSpec(TRUNK, { from: 'e', to: 'w' }))

  // Writing the code: either way the result is a pull request.
  d.link('decide_coding', 'person_writing_code', byPerson(PERSON_SHARE, ontoRung(X.decideCoding, Z.people)))
  d.link('decide_coding', 'agent_coding', byAgent(AGENT_SHARE, agentOntoRung))
  d.link('person_writing_code', 'new_pr', linkSpec(BY_PERSON, offRung(X.pr, Z.people)))
  d.link('agent_coding', 'new_pr', linkSpec(BY_AGENT, agentOffRung()))
  d.link('new_pr', 'ci', linkSpec(TRUNK, { from: 'e', to: 'w' }))
  d.link('ci', 'decide_review', linkSpec(TRUNK, { from: 'e', to: 'w' }))

  // Review: a developer, an agent, or a person trying the UI.
  d.link('decide_review', 'dev_code_review', byPerson(PERSON_SHARE / 2, ontoRung(X.decideReview, Z.people)))
  d.link('decide_review', 'agent_review', byAgent(AGENT_SHARE, agentOntoRung))
  d.link('decide_review', 'person_ui_feedback', byPerson(PERSON_SHARE / 2, ontoRung(X.decideReview, Z.onCall)))
  d.link('dev_code_review', 'prod_pipeline', linkSpec(BY_PERSON, offRung(X.pipeline, Z.people)))
  d.link('agent_review', 'prod_pipeline', linkSpec(BY_AGENT, agentOffRung(AGENT_LANE.pipeline)))
  d.link(
    'person_ui_feedback',
    'prod_pipeline',
    byPerson(0.7, {
      label: 'approve',
      from: 'e',
      to: 'n',
      via: [
        [LANE.approve, Z.onCall],
        [LANE.approve, LANE.approveJoin],
        [X.pipeline, LANE.approveJoin],
      ],
    }),
  )
  // Rejected work goes back to the agent that writes code, and comes round again as a new pull request.
  d.link('person_ui_feedback', 'agent_coding', {
    label: 'reject',
    from: 'n',
    to: 'n',
    via: [
      [X.review, LANE.reject],
      [X.coding, LANE.reject],
    ],
    style: { ...LINE, color: RED },
    flow: { weight: 0.3, speed: 400, size: PACKET_SIZE, color: fill('red') },
    // In a run it takes what UI feedback rejected, and only that.
    factory: { on: 'rejected' },
  })
  // A build that failed goes back to the same agent: up a column above the west half of CI, which holds no
  // picture and no name, and west along the lane of "reject", into the agent together with it. It leaves CI
  // beside the middle of its top (`FAILED_STUB`), so that it joins the lane clear of the word "reject". No bend
  // point over CI: the corner is over the end, wherever the theme's picture puts that.
  d.link(
    'ci',
    'agent_coding',
    linkSpec(wayBack('failed', 'failed'), {
      from: 'n',
      fromOffset: -FAILED_STUB,
      to: 'n',
      via: [[X.coding, LANE.reject]],
    }),
  )
  // What the agent gave up on goes to the person who writes code. It leaves by a stub of its own, west of the
  // middle of the agent's top where "reject" and "failed" arrive, so that it does not read as a fork of the way
  // back. No bend point above the agent: the corner is over the end, wherever the
  // theme's picture puts that.
  d.link(
    'agent_coding',
    'person_writing_code',
    linkSpec(wayBack('gaveUp', 'gave up'), {
      from: 'n',
      fromOffset: -GAVE_UP_STUB,
      to: 'n',
      via: [
        [LANE.gaveUpDown, LANE.gaveUpOut],
        [LANE.gaveUpDown, LANE.gaveUpIn],
        [X.coding, LANE.gaveUpIn],
      ],
    }),
  )

  d.link('prod_pipeline', 'prod_feature_deployed', linkSpec(TRUNK, { from: 'e', to: 'w' }))

  /* ---------------------------------------------------- diagrams inside */

  // One diagram for all four agents: change it inside any of them and the others follow.
  d.explode(['agent_on_call', 'agent_triage', 'agent_coding', 'agent_review'], addInsideAnAgent(d))
  d.explode('ci', addInsideCi(d))
  d.explode('prod_pipeline', addInsideTheProductionPipeline(d))

  /* -------------------------------------------------------------- views */

  // Viewpoints only make sense where there are layers to look between.
  if (layered) {
    // The example opens on this view: from a little east of south and from half way up, where the name of each
    // of its twenty shapes finds a place of its own in a window 1,280 by 720, and all three sheets stand whole
    // above the bars at the foot of the stage in a window 1,280 by 800 too.
    d.view('overview', 'Overview', orbitPose([120, 90, 540], 20, 46, 4120))
    // From over the south-west corner, where the work comes in: the two inputs in front and the workflow
    // running away to the far corner, a little nearer and lower than the overview. Lower and further round to
    // the west, the pictures of one layer stand in front of those of the next (a production issue covered
    // the triage agent, and its name lay across it); from here every picture and every name stands clear.
    d.view('from_the_start', 'From the start', orbitPose([-100, 0, 150], -34, 37, 4000))
    // Close on one decision: the person on the layer above, the agent on the layer below, one pull request.
    // High enough that the agent and its name show between the person and the decision; any lower and the
    // decision stands in front of them.
    d.view('who_writes_the_code', 'Who writes the code', orbitPose([-180, 0, 360], -24, 42, 2000))
  }

  return d.build()
}

/** People, the workflow and the agents on three layers that separate in the 3D view. */
export function workflowInLayers(theme?: string): ArchDocument {
  return buildWorkflow(true, theme)
}

/** The same diagram on a single layer. */
export function workflowFlat(theme?: string): ArchDocument {
  return buildWorkflow(false, theme)
}
