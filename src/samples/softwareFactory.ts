import type { ArchDocument } from '../model/types'
import { linkSpec, orbitPose, startDiagram } from './builder'
import type { LinkSpec } from './builder'
import { handOff, HOUR, MINUTE, on } from './factory/kit'
import { addInsideAnAgent } from './insideAgent'
import { addInsideCi } from './insideCi'
import { addInsideTheProductionPipeline } from './insidePipeline'
import { background, fill, layerTint } from './palette'

/**
 * An AI software factory: how intent becomes shipped software when most of the work is done by agents.
 * Every shape comes from the software-factory concept pack, so the drawing changes with the pack, and with
 * the shape theme: in a theme with artwork every shape here is a picture with its name underneath.
 *
 * Four layers, top to bottom, which are also four bands from north to south, so nothing sits on top of
 * anything else when the 2D view overlays them and the tiers step down towards the viewer in 3D:
 *
 *   People and channels   who asks, and where: a chat message reaches the agents through Slack, Teams or email
 *   Agents                the always-on agent, the chief of staff and the orchestrator, planning, and
 *                         ephemeral agents in a sandbox
 *   Models and context    what agents reach for: memory, knowledge, live AWS facts, and models behind a gateway
 *   Delivery              the change itself: task, pull request, source control, CI, tests, the way to production
 *
 * The data flow starts at the three triggers (chat message, webhook, schedule) and ends in production, and it
 * visits every layer on the way. Everything that comes in, from people through their channels and from events
 * through the always-on agent, goes to the chief of staff: the agent that runs the other agents and keeps the
 * whole factory on course. Two paths are worth following from there:
 * - the work: chief of staff → orchestrator → planning → an ephemeral agent → its context → the LLM gateway →
 *   a model → a pull request → the delivery line;
 * - the learning loop: now and then the orchestrator's day is replayed by dreaming, which consolidates
 *   short-term memory into long-term memory; the self-learning loop studies that and plans better.
 * Dotted connectors carry no data: they say who uses what.
 *
 * HOW IT IS LAID OUT. Shapes stand on columns 240 apart and rows 200 or more apart, which is room for the
 * widest artwork and for a caption under it. A name may hang under any shape, so no connector touches the
 * south side of one: connectors leave by the east or west side, run north-south along the "streets" halfway
 * between two columns and east-west along lanes between two rows, and arrive from the north or from a side.
 * A shape that is called from the row above therefore stands under a street, not under its caller.
 *
 * Every agent explodes into "Inside an agent"; the CI and deploy pipelines open their own diagrams.
 *
 * IN A RUN (docs/design/ai-factory-spec.md, 7.4 F). The drawing is the owner's: its 42 shapes, its looks and
 * everything Basic shows and plays stay as they were. What is added makes it play well in AI factory, and
 * nothing else:
 * - the line the first story tells: the coding agent hands its work to the pull request;
 * - the ways back: the CI pipeline, the unit tests and the evals hand what failed back to the coding agent,
 *   which gives up after three laps and hands what it gave up on to the developer;
 * - what the models write is a pull request;
 * - two scenarios: "A chat message becomes a release" and "A routine files its own task".
 * A connector that was there gains only what it is in a run. A connector that is new carries no data in
 * Basic (its data flow is off, so the packets travel as they always did) and says what it is in a run, since
 * the rules would read a connector with no data flow as a relation.
 */

/** Column centres (x), west → east, 240 apart. */
const COL = [-840, -600, -360, -120, 120, 360, 600, 840] as const

/** The street east of a column: halfway to the next one. */
const street = (column: number) => COL[column] + 120

/** The triggers that are not chat (a webhook, a schedule) stand one column further west, where the agents' row starts. */
const TRIGGERS_X = -1080

/** A street of its own down the west side, clear of the triggers and of the zone on the third layer. */
const WEST_SIDE = -1240

/** Row centres (z), north → south. */
const Z = {
  people: -860,
  channels: -660,
  agents: -400,
  learning: -200,
  context: 20,
  gateway: 220,
  models: 420,
  delivery: 660,
  release: 860,
} as const

/** Lanes that connectors run along between the rows above. */
const LANE = {
  /** North of everything: the developer's line to the chat message goes over the top. */
  overPeople: -970,
  /** Where the channels' lines join on their way to the chief of staff. */
  channelsMerge: -540,
  /** Just north of the sandbox, south of the name under the IDE: what the coding agent gave up on comes back to the agent's street here. */
  overSandbox: -560,
  /** Inside the top of the sandbox: planning's line runs along it and drops into each agent. */
  spawn: -500,
  /** Inside the bottom of the sandbox, under the agents' names: what failed comes round to the coding agent's west side. */
  under: -300,
  /** Where the always-on agent's line turns to reach the middle of what it loads. */
  loads: -130,
  /** Between the learning loop and the context under it: the coding agent's pull request turns west here, short of the knowledge it passes. */
  past: -70,
  /** Where everything an agent gathered joins its call to the gateway. */
  intoGateway: 120,
  /** Where the gateway's line forks to the three models. */
  modelsFork: 340,
  /** South of the models: everything they generate runs west along it to the pull request. */
  generated: 540,
  /** South of that, just north of the delivery line: what failed there runs along it to the street it climbs. */
  back: 580,
  /** Between those two: the lane of the one way back that would otherwise print its word beside another's. */
  backToo: 560,
} as const

/** The ephemeral agents stand on the streets, each next to the column of what it calls. */
const AGENT_X = { coding: street(4), review: street(5), infra: street(6) } as const
/**
 * The street under the coding agent has three lanes, 20 apart. The learning loop and the first model's line
 * keep the middle one; the pull request goes down the west lane and what failed comes back up the east one.
 */
const DOWN_X = AGENT_X.coding - 20
const BACK_X = AGENT_X.coding + 20
/**
 * East of the sandbox's title, which ends at x 300, and of the coding agent in the theme that draws it widest
 * (to x 320): what the agent gave up on goes north here, round the end of the title.
 */
const ROUND_THE_TITLE_X = AGENT_X.coding + 100
/** The developer stands over the street between the two harnesses. */
const DEVELOPER_X = street(5)
/** Dreaming stands under the street the orchestrator's line comes down. */
const DREAMING_X = street(2)

const PACKET_SIZE = 9

/** Packet colours, one per kind of traffic, chosen to glow on the blueprint background. */
const TRAFFIC = {
  chat: fill('sky'),
  event: fill('orange'),
  routine: fill('yellow'),
  learning: fill('violet'),
  context: fill('pink'),
  change: fill('green'),
} as const

const flowOf = (color?: string, speed = 320): LinkSpec => ({ flow: { speed, size: PACKET_SIZE, ...(color ? { color } : {}) } })

/** A request on its way in. */
const chat = flowOf(TRAFFIC.chat)
const event = flowOf(TRAFFIC.event)
const routine = flowOf(TRAFFIC.routine, 260)
/** Work being planned and handed out: chalk white, like the lines. */
const work = flowOf()
/** The learning loop is dashed, as side paths are in the other examples. */
const learning: LinkSpec = linkSpec(flowOf(TRAFFIC.learning, 260), { style: { dash: 'dashed' } })
/** An agent gathering context and calling a model. */
const call = flowOf(TRAFFIC.context, 380)
/** The change, from the moment a model has written it. */
const change = flowOf(TRAFFIC.change)
/** Who uses what: dotted, and no data travels along it. */
const uses: LinkSpec = { style: { dash: 'dotted' }, flow: { enabled: false } }
/** A connector added for a run: no packet of Basic's travels along it, so Basic plays as it always did. */
const quiet: LinkSpec = { flow: { enabled: false } }
/** What a model writes is a pull request. */
const writes: LinkSpec = { factory: { carries: 'pull-request' } }
/**
 * How often each trigger sends in a run. The chat message and the webhook send less often than a trigger does
 * when nobody said (every 30 minutes): about fifteen pieces of work a day, each about an hour on its way
 * (fifty-two minutes with nothing in its way), so that a working day of this factory keeps up as it ships
 * and on all but one day in a hundred or so of other luck: a day on which six or more pieces of work came
 * in its last hour and a half and are still on their way at five o'clock. Nothing fails on any day. The
 * schedule is as its concept has it, once a day; it is written here for the what-if that doubles it.
 */
const EVERY = { chat: 60 * MINUTE, webhook: 90 * MINUTE, schedule: 24 * HOUR } as const
/** How long a model takes when nobody said. */
const USUAL_MODEL_TAKES = 6

export function aiSoftwareFactory(theme?: string): ArchDocument {
  const d = startDiagram('AI software factory', { background: background('blueprint'), shapeTheme: theme })

  d.layer('delivery', { name: 'Delivery', color: layerTint('green'), ground: true })
  d.layer('models', { name: 'Models and context', color: layerTint('violet') })
  d.layer('agents', { name: 'Agents', color: layerTint('blue') })
  d.layer('people', { name: 'People and channels', color: layerTint('orange') })

  /* ------------------------------------------------ people and channels */

  d.shape('people', 'product', { concept: 'product-person', at: [COL[4], Z.people] })
  // One of the three triggers. It reaches the agents through whichever channel it was written in.
  d.shape('people', 'chat_message', { concept: 'chat-message', at: [COL[3], Z.people], sim: { rate: 0.9 }, factory: { every: EVERY.chat } })
  d.shape('people', 'developer', { concept: 'developer', at: [DEVELOPER_X, Z.people] })

  // As concepts, channels start a flow of their own. Here they carry the chat message on.
  const channels = [
    { key: 'slack', column: 0, weight: 3 },
    { key: 'teams', column: 1, weight: 2 },
    { key: 'email', column: 2, weight: 1 },
  ] as const
  for (const { key, column } of channels) {
    d.shape('people', key, { concept: key, at: [COL[column], Z.channels], sim: { role: 'process', delay: 0.2 } })
  }
  d.shape('people', 'kiro_ide', { concept: 'kiro-ide', at: [COL[5], Z.channels] })
  d.shape('people', 'claude_code', { concept: 'claude-code', at: [COL[6], Z.channels] })

  /* ------------------------------------------------------------- agents */

  d.shape('agents', 'webhook', { concept: 'webhook', at: [TRIGGERS_X, Z.agents], sim: { rate: 0.5 }, factory: { every: EVERY.webhook } })
  d.shape('agents', 'schedule', { concept: 'schedule', at: [TRIGGERS_X, Z.learning], sim: { rate: 0.3 } })
  d.shape('agents', 'always_on', { concept: 'always-on-agent', at: [COL[0], Z.agents] })
  // Runs the other agents: whatever comes in, from people or from events, it decides what the factory does next.
  d.shape('agents', 'chief_of_staff', { concept: 'chief-of-staff', at: [COL[1], Z.agents] })
  d.shape('agents', 'orchestrator', { concept: 'orchestrator', at: [COL[2], Z.agents] })
  // Hands each piece of work to the next agent in turn.
  d.shape('agents', 'planning', { concept: 'planning', at: [COL[3], Z.agents], sim: { routing: 'roundRobin' } })
  d.shape('agents', 'dreaming', { concept: 'dreaming', at: [DREAMING_X, Z.learning] })
  d.shape('agents', 'self_learning', { concept: 'self-learning-loop', label: 'Self-learning\nloop', at: [COL[4], Z.learning] })

  // Tall enough for the lane the agents are spawned from, above them, and for their names, below them.
  d.shape('agents', 'sandbox', {
    concept: 'sandbox',
    label: 'Ephemeral agents in a sandbox',
    at: [AGENT_X.review, Z.agents - 20],
    size: { width: 760, depth: 260 },
  })
  const ephemeral = [
    // What the checks of the delivery line send back comes here: after three laps it gives up.
    { key: 'coding_agent', label: 'Coding agent', x: AGENT_X.coding, factory: { laps: 3 } },
    { key: 'review_agent', label: 'Review agent', x: AGENT_X.review },
    { key: 'infra_agent', label: 'Infra agent', x: AGENT_X.infra },
  ] as const
  for (const agent of ephemeral) {
    d.shape('agents', agent.key, {
      concept: 'ephemeral-agent',
      label: agent.label,
      at: [agent.x, Z.agents],
      ...('factory' in agent ? { factory: agent.factory } : {}),
    })
  }

  /* -------------------------------------------------- models and context */

  // What every agent loads when it needs it. Only the always-on agent's line is drawn. A plain zone: the
  // frame groups what is loaded, and is no boundary of a network, an account or of trust.
  d.shape('models', 'extensions', {
    kind: 'zone',
    label: 'Loaded on demand',
    at: [COL[1], Z.context],
    size: { width: 700, depth: 220 },
  })
  d.shape('models', 'skill', { concept: 'skill', label: 'Skills', at: [COL[0], Z.context] })
  d.shape('models', 'kiro_power', { concept: 'kiro-power', at: [COL[1], Z.context] })
  d.shape('models', 'file_context', { concept: 'file-context', at: [COL[2], Z.context] })

  d.shape('models', 'short_term', { concept: 'short-term-memory', label: 'Short-term\nmemory', at: [COL[3], Z.context] })
  d.shape('models', 'long_term', { concept: 'long-term-memory', label: 'Long-term\nmemory', at: [COL[4], Z.context] })

  d.shape('models', 'rag_db', { concept: 'rag-db', at: [COL[5], Z.context] })
  d.shape('models', 'llm_gateway', { concept: 'llm-gateway', at: [COL[6], Z.gateway] })
  d.shape('models', 'aws_context', { concept: 'aws-context', at: [COL[7], Z.context] })

  const models = [
    { key: 'bedrock', concept: 'bedrock', column: 5, weight: 3 },
    { key: 'openrouter', concept: 'openrouter', column: 6, weight: 2 },
    { key: 'inference_endpoint', concept: 'inference-endpoint', column: 7, weight: 1 },
  ] as const
  for (const { key, concept, column } of models) d.shape('models', key, { concept, at: [COL[column], Z.models] })

  /* ----------------------------------------------------------- delivery */

  d.shape('delivery', 'task', { concept: 'task-item', at: [COL[0], Z.delivery] })
  d.shape('delivery', 'pull_request', { concept: 'pull-request', at: [COL[1], Z.delivery] })
  d.shape('delivery', 'source_control', { concept: 'source-control', at: [COL[2], Z.delivery] })
  d.shape('delivery', 'ci_pipeline', { concept: 'ci-pipeline', at: [COL[3], Z.delivery], sim: { delay: 0.6 } })
  d.shape('delivery', 'unit_tests', { concept: 'unit-tests', at: [COL[4], Z.delivery] })
  d.shape('delivery', 'evals', { concept: 'evals', at: [COL[5], Z.delivery] })
  d.shape('delivery', 'cd_pipeline', { concept: 'cd-pipeline', at: [COL[6], Z.delivery], sim: { delay: 0.6 } })
  d.shape('delivery', 'dev', { concept: 'dev-environment', at: [COL[7], Z.delivery] })
  // The line turns back west under itself for the last two environments.
  d.shape('delivery', 'staging', { concept: 'staging', at: [COL[7], Z.release] })
  // The one place the flow ends.
  d.shape('delivery', 'production', { concept: 'production', at: [COL[6], Z.release] })

  /* --------------------------------------------------------- connectors */

  // People write the chat message; it travels through one of the channels to the chief of staff.
  d.link('product', 'chat_message', linkSpec(uses, { from: 'w', to: 'e' }))
  d.link(
    'developer',
    'chat_message',
    linkSpec(uses, {
      from: 'n',
      to: 'n',
      via: [
        [DEVELOPER_X, LANE.overPeople],
        [COL[3], LANE.overPeople],
      ],
    }),
  )
  for (const { key, column, weight } of channels) {
    // One line west out of the chat message, dropping into each channel.
    d.link('chat_message', key, linkSpec(chat, { from: 'w', to: 'n', via: [[COL[column], Z.people]], flow: { weight } }))
    d.link(
      key,
      'chief_of_staff',
      linkSpec(chat, {
        from: 'e',
        to: 'n',
        via: [
          [street(column), Z.channels],
          [street(column), LANE.channelsMerge],
          [COL[1], LANE.channelsMerge],
        ],
      }),
    )
  }

  // The developer also works in two harnesses, and both run their agents in the sandbox.
  d.link('developer', 'kiro_ide', linkSpec(uses, { from: 'w', to: 'n', via: [[COL[5], Z.people]] }))
  d.link('developer', 'claude_code', linkSpec(uses, { from: 'e', to: 'n', via: [[COL[6], Z.people]] }))
  d.link('kiro_ide', 'sandbox', linkSpec(uses, { from: 'e', to: 'n', via: [[street(5), Z.channels]] }))
  d.link('claude_code', 'sandbox', linkSpec(uses, { from: 'w', to: 'n', via: [[street(5), Z.channels]] }))

  // Events go to the always-on agent, which reports to the chief of staff; the chief of staff hands the work,
  // from people and from events alike, to the orchestrator.
  d.link('webhook', 'always_on', linkSpec(event, { from: 'e', to: 'w' }))
  d.link('always_on', 'chief_of_staff', linkSpec(event, { from: 'e', to: 'w' }))
  d.link('chief_of_staff', 'orchestrator', linkSpec(work, { from: 'e', to: 'w' }))
  d.link(
    'always_on',
    'extensions',
    linkSpec(uses, {
      label: 'loads',
      from: 'e',
      to: 'n',
      via: [
        [street(0), Z.agents],
        [street(0), LANE.loads],
        [COL[1], LANE.loads],
      ],
    }),
  )

  // The work: planned, then handed to an ephemeral agent.
  d.link('orchestrator', 'planning', linkSpec(work, { from: 'e', to: 'w', flow: { weight: 4 } }))
  for (const { key, x } of ephemeral) {
    d.link(
      'planning',
      key,
      linkSpec(work, {
        from: 'n',
        to: 'n',
        via: [
          [COL[3], LANE.spawn],
          [x, LANE.spawn],
        ],
      }),
    )
  }

  // The learning loop: one piece of work in five takes the long way round to planning.
  d.link('orchestrator', 'dreaming', linkSpec(learning, { from: 'e', to: 'n', via: [[DREAMING_X, Z.agents]], flow: { weight: 1 } }))
  d.link('dreaming', 'short_term', linkSpec(learning, { from: 'e', to: 'n', via: [[COL[3], Z.learning]] }))
  d.link('short_term', 'long_term', linkSpec(learning, { label: 'consolidate', from: 'e', to: 'w' }))
  d.link(
    'long_term',
    'self_learning',
    linkSpec(learning, {
      from: 'e',
      to: 'e',
      via: [
        [street(4), Z.context],
        [street(4), Z.learning],
      ],
    }),
  )
  d.link(
    'self_learning',
    'planning',
    linkSpec(learning, {
      from: 'w',
      to: 'e',
      via: [
        [street(3), Z.learning],
        [street(3), Z.agents],
      ],
    }),
  )

  // The line of a run: the coding agent hands its work to the pull request, two layers down. It comes before
  // the agent's other way on, so that one piece of work alone goes the way the first story tells. Out with the
  // line to the knowledge the agent gathers, west short of it, down the west lane of the agent's own street
  // and along the models' lane.
  d.link(
    'coding_agent',
    'pull_request',
    linkSpec(handOff, quiet, {
      from: 'e',
      to: 'n',
      via: [
        [COL[5], Z.agents],
        [COL[5], LANE.past],
        [DOWN_X, LANE.past],
        [DOWN_X, LANE.generated],
        [COL[1], LANE.generated],
      ],
    }),
  )

  // Each agent gathers its context, then calls a model through the gateway.
  d.link('coding_agent', 'rag_db', linkSpec(call, { from: 'e', to: 'n', via: [[COL[5], Z.agents]] }))
  d.link('review_agent', 'llm_gateway', linkSpec(call, { from: 'e', to: 'n', via: [[COL[6], Z.agents]] }))
  d.link('infra_agent', 'aws_context', linkSpec(call, { from: 'e', to: 'n', via: [[COL[7], Z.agents]] }))
  d.link(
    'rag_db',
    'llm_gateway',
    linkSpec(call, {
      from: 'e',
      to: 'n',
      via: [
        [street(5), Z.context],
        [street(5), LANE.intoGateway],
        [COL[6], LANE.intoGateway],
      ],
    }),
  )
  d.link(
    'aws_context',
    'llm_gateway',
    linkSpec(call, {
      from: 'w',
      to: 'n',
      via: [
        [street(6), Z.context],
        [street(6), LANE.intoGateway],
        [COL[6], LANE.intoGateway],
      ],
    }),
  )

  for (const { key, column, weight } of models) {
    d.link(
      'llm_gateway',
      key,
      linkSpec(call, {
        from: 'e',
        to: 'n',
        via: [
          [street(6), Z.gateway],
          [street(6), LANE.modelsFork],
          [COL[column], LANE.modelsFork],
        ],
        flow: { weight },
      }),
    )
    // What the model wrote becomes a pull request, two layers down.
    d.link(
      key,
      'pull_request',
      linkSpec(change, writes, {
        from: 'w',
        to: 'n',
        via: [
          [street(column - 1), Z.models],
          [street(column - 1), LANE.generated],
          [COL[1], LANE.generated],
        ],
      }),
    )
  }

  // A routine files its own tasks: down the west side, past all the layers.
  d.link(
    'schedule',
    'task',
    linkSpec(routine, {
      from: 'w',
      to: 'w',
      via: [
        [WEST_SIDE, Z.learning],
        [WEST_SIDE, Z.delivery],
      ],
    }),
  )
  d.link('task', 'pull_request', linkSpec(routine, { from: 'e', to: 'w' }))

  // The delivery line, west → east, then back under itself through the environments to production.
  d.link('pull_request', 'source_control', linkSpec(change, { from: 'e', to: 'w' }))
  d.link('source_control', 'ci_pipeline', linkSpec(change, { from: 'e', to: 'w' }))
  d.link('ci_pipeline', 'unit_tests', linkSpec(change, { from: 'e', to: 'w' }))
  d.link('unit_tests', 'evals', linkSpec(change, { from: 'e', to: 'w' }))
  d.link('evals', 'cd_pipeline', linkSpec(change, { from: 'e', to: 'w' }))
  d.link('cd_pipeline', 'dev', linkSpec(change, { from: 'e', to: 'w' }))
  d.link(
    'dev',
    'staging',
    linkSpec(change, {
      from: 'e',
      to: 'e',
      via: [
        [street(7), Z.delivery],
        [street(7), Z.release],
      ],
    }),
  )
  d.link('staging', 'production', linkSpec(change, { from: 'w', to: 'e' }))

  /* ------------------------------------------------------ the ways back */

  // What fails on the delivery line goes back to the coding agent: north out of each check, along a lane to
  // the east lane of the agent's street, up it and round under the agent's name to its west side. The three
  // run as one line from where they meet. Each says "failed" in the middle of its longest run, which is that
  // line: the first where the three arrive, the other two further down. The unit tests' way back takes a lane
  // of its own, 20 north of the others', which makes it as much longer as it starts nearer the street, so that
  // its word falls exactly on the evals' word and the line says it once there, not twice side by side.
  for (const { key, column, lane } of [
    { key: 'ci_pipeline', column: 3, lane: LANE.back },
    { key: 'unit_tests', column: 4, lane: LANE.backToo },
    { key: 'evals', column: 5, lane: LANE.back },
  ] as const) {
    d.link(
      key,
      'coding_agent',
      linkSpec(on('failed', 'warn'), quiet, {
        from: 'n',
        to: 'w',
        via: [
          [COL[column], lane],
          [BACK_X, lane],
          [BACK_X, LANE.under],
          [COL[4], LANE.under],
          [COL[4], Z.agents],
        ],
      }),
    )
  }

  // What the coding agent gave up on goes to a person. It leaves by the agent's east side, north of the two
  // lines that leave by the middle of it (planning's line comes in by the north side), goes north round the
  // east end of the sandbox's title and out over the sandbox's north edge, comes back to the agent's street
  // just north of that edge, short of the name under the IDE, and goes up the street to the developer, where
  // it arrives south of the line to the IDE, half way to the corner. It leaves the agent a good third of the
  // way from the middle of the side to its north end: further north the picture of the agent is, in two
  // themes, no wider than its antenna. The two corners next to the ends are not written here: how far along
  // a side an end stands depends on the size the theme draws the shape at, so the router turns each corner
  // level with its end.
  d.link(
    'coding_agent',
    'developer',
    linkSpec(on('gaveUp', 'bad', 'gave up'), quiet, {
      from: 'e',
      fromOffset: -0.35,
      to: 'w',
      toOffset: 0.5,
      via: [
        [ROUND_THE_TITLE_X, LANE.overSandbox],
        [AGENT_X.coding, LANE.overSandbox],
      ],
    }),
  )

  /* ---------------------------------------------------- diagrams inside */

  // One diagram for all six agents, and one each for the two pipelines.
  d.explode(['always_on', 'chief_of_staff', 'orchestrator', ...ephemeral.map((agent) => agent.key)], addInsideAnAgent(d))
  d.explode('ci_pipeline', addInsideCi(d))
  d.explode('cd_pipeline', addInsideTheProductionPipeline(d))

  /* -------------------------------------------------------------- views */

  d.view('overview', 'Overview', orbitPose([-120, 300, 0], 30, 32, 4600))
  // Close on the sandbox: the agents on their layer, their context and the models one layer down.
  d.view('agents', 'Agents and their models', orbitPose([460, 360, -60], -22, 28, 2500))
  // Low, from the west end of the delivery line, looking along it to production.
  d.view('delivery', 'The way to production', orbitPose([60, 40, 700], -58, 20, 2500))

  /* ---------------------------------------------------------- scenarios */

  // The story stays outside the five shapes on its way that have a diagram inside (the chief of staff, the
  // orchestrator, the coding agent and the two pipelines): the work runs each inside by itself, so the sums
  // are those of the whole journey. What such a shape calls from outside is not used in a run, so the two
  // steps about the knowledge and the model point at their shapes and move nothing.
  d.scenario('release', {
    name: 'A chat message becomes a release',
    about: 'A request made in chat is planned, written, checked and shipped by agents, across all four layers. Nobody reads the code on the way.',
    load: 'stream',
    starts: [{ at: 'chat_message', label: 'Dark mode for the dashboard' }],
    clock: { lasts: 8 * HOUR },
    steps: [
      {
        hop: 'chat_message_to_slack',
        title: 'Someone asks',
        say: 'Someone in product wants dark mode for the dashboard and says so in chat. A request is now in the factory.',
      },
      {
        hop: 'slack_to_chief_of_staff',
        title: 'The chief of staff',
        say: 'Everything that comes in, from people or from events, reaches the chief of staff first.',
      },
      {
        hop: 'chief_of_staff_to_orchestrator',
        title: 'Handed over',
        say: 'It decides this is work for the builders and hands it to the orchestrator.',
      },
      { hop: 'orchestrator_to_planning', title: 'A plan', say: 'The orchestrator has the work planned before anyone writes code.' },
      {
        hop: 'planning_to_coding_agent',
        title: 'A coding agent',
        say: 'Planning hands it to a coding agent that lives only for this job, in a sandbox.',
      },
      { at: 'rag_db', title: 'Company knowledge', say: 'The agent gathers what the organisation already knows.' },
      { at: 'llm_gateway', title: 'A model writes it', say: 'It asks a model, through the gateway, and the model writes the change.' },
      { hop: 'coding_agent_to_pull_request', title: 'A pull request', say: 'Two layers down, the request has become a pull request.' },
      { hop: 'pull_request_to_source_control', title: 'CI', say: 'It lands in source control as a branch, and CI builds it.' },
      { hop: 'source_control_to_ci_pipeline', say: '' },
      { hop: 'ci_pipeline_to_unit_tests', title: 'Checks', say: 'Unit tests run, then the evals: does it still behave?' },
      { hop: 'unit_tests_to_evals', say: '' },
      { hop: 'evals_to_cd_pipeline', title: 'On its way out', say: 'Everything is green. The deploy pipeline takes over.' },
      {
        hop: 'cd_pipeline_to_dev',
        title: 'Live',
        say: 'Dev, staging, production. Nobody in this story read the code. Is that what you want?',
      },
      { hop: 'dev_to_staging', say: '' },
      { hop: 'staging_to_production', say: '' },
    ],
    whatIfs: [
      {
        key: 'twice_the_work',
        name: 'Twice the work',
        changes: [
          { shape: 'chat_message', set: { every: EVERY.chat / 2 } },
          { shape: 'webhook', set: { every: EVERY.webhook / 2 } },
          { shape: 'schedule', set: { every: EVERY.schedule / 2 } },
        ],
      },
      // Every model of the factory, by its concept: the three behind the gateway here and the ones inside the
      // agents, which are the models an agent really asks (a change on a concept holds for every shape of it).
      {
        key: 'slower_model',
        name: 'A slower model',
        changes: models.map(({ concept }) => ({ concept, set: { takes: 3 * USUAL_MODEL_TAKES } })),
      },
    ],
    expects: [{ measure: 'failed', is: 'under', value: 1, say: 'Nothing fails' }],
  })

  d.scenario('routine', {
    name: 'A routine files its own task',
    about: 'A schedule starts work that nobody asked for: a task, a pull request, and then the same line as any other change.',
    starts: [{ at: 'schedule' }],
    steps: [
      { hop: 'schedule_to_task', say: 'Every night a routine files its own task. Nobody asked.' },
      { hop: 'task_to_pull_request', say: 'The task goes straight to a pull request.' },
      { hop: 'pull_request_to_source_control', say: 'From here it is the same line as any other change.' },
    ],
  })

  return d.build()
}
