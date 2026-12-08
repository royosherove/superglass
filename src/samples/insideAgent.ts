import { linkSpec, orbitPose } from './builder'
import type { DiagramBuilder, LinkSpec } from './builder'
import { on } from './factory/kit'
import { fill, layerTint, lineColor } from './palette'

/**
 * "Inside an agent": the diagram every agent shape of the examples explodes into.
 *
 * It is built from the software-factory concepts, so it changes with them and with the shape theme: a trigger
 * or a chat message comes in past a guardrail; the agent loop plans, calls tools and has its work judged by an
 * evaluator, going round again until the result is good enough to hand off as an artifact. On every turn the
 * loop also reaches down to the layer below: to the models, through the LLM gateway, and to its memory and
 * knowledge.
 *
 * Seen from above, the agent is one row running west → east across the top, with "try again" coming back over
 * it from the evaluator to the loop. What the agent reaches for sits in two rows south of it, on the lower
 * layer, so nothing overlaps in 2D and in 3D the calls pour down to the sheet below.
 *
 * No connector touches the south side of a shape, where its name hangs when the shape theme draws the shape as
 * a picture (see softwareFactory.ts). So a call out of the loop leaves with the main line, by the east side,
 * and turns down the street beside it; and what is called stands under that street or along a lane fed by it.
 *
 * It is shared between documents with a light and with a dark background, so connectors keep the automatic
 * ink and only the packets carry colour.
 *
 * IN A RUN of the AI factory views (docs/design/ai-factory-spec.md, 7.4, F and G) nothing ends badly in here,
 * whichever agent this diagram is opened from: the evaluator's two ways out ask for what passed and for what
 * failed; the loop gives up after three laps and hands what it gave up on to the handoff, and so does the
 * guardrail with what it denies. Those two ways out are drawn over the top, outside "try again"; they carry no
 * packets, so the data flow of the Basic interface plays as it did before them.
 */

/** Key of the sub-diagram (its id is `g_inside_agent`). */
export const INSIDE_AN_AGENT = 'inside_agent'

/** Column centres (x), west → east, 240 apart: the agent's own row. */
const X = {
  inputs: -840,
  guardrail: -600,
  loop: -360,
  planning: -120,
  toolCall: 120,
  evaluator: 360,
  handoff: 600,
  artifact: 840,
} as const

/** Row centres (z), north → south. The lower layer's shapes are the two rows south of the agent's own. */
const Z = {
  trigger: -340,
  main: -240,
  chat: -140,
  reach: 0,
  models: 240,
} as const

/** Streets that connectors run along, north-south, between the columns above. */
const STREET = {
  /** Where the two inputs join before the guardrail. */
  inputsMerge: -720,
  /** East of the loop: its calls to the gateway, to memory and to knowledge turn down here. */
  calls: -240,
  /** East of the tool call: its calls to the tools turn down here. */
  tools: 240,
  /** East of the gateway: its line to the model providers turns down here. */
  providers: -480,
} as const

/** Lanes that connectors run along, east-west, between the rows above. */
const LANE = {
  /** North of the agent's row: "try again" goes back over the top. */
  retry: -360,
  /** North of that: what the loop gave up on goes forward over the top, to the handoff. */
  gaveUp: -440,
  /** The outermost: what the guardrail denied goes the same way. */
  denied: -520,
  /** Between the agent and what it reaches for. */
  reach: -110,
  /** Between the gateway and the model providers. */
  providers: 130,
} as const

/** What stands in the row the agent reaches down to, west → east: the gateway, memory and knowledge, the tools. */
const REACH_X = {
  gateway: X.guardrail,
  shortTerm: X.loop,
  longTerm: X.planning,
  ragDb: X.toolCall,
  mcpServer: X.evaluator,
  skill: X.handoff,
} as const

const PACKET_SIZE = 9

/** The work itself, on its way through the agent. */
const WORK: LinkSpec = { flow: { speed: 300, size: PACKET_SIZE } }
/** Calls out of the loop are dashed; the packet colour says what is being called. */
const MODEL_CALL: LinkSpec = { style: { dash: 'dashed' }, flow: { speed: 380, size: PACKET_SIZE, color: fill('violet') } }
const TOOL_CALL: LinkSpec = { style: { dash: 'dashed' }, flow: { speed: 340, size: PACKET_SIZE, color: fill('orange') } }
/**
 * Memory and knowledge. No arrowhead at the loop's end, although memory is written as well as read: these
 * lines leave the loop together with the line to planning, and a head there would point planning back at the loop.
 */
const MEMORY: LinkSpec = {
  style: { dash: 'dashed' },
  flow: { speed: 340, size: PACKET_SIZE, color: fill('sky') },
}

/** Share of the work the evaluator sends round the loop again. */
const RETRY_SHARE = 0.3

/** How often the same work may come to the loop in a run: after that the loop gives up on it. */
const LAPS = 3

/**
 * A way out for work that ended badly at a shape (what the loop gave up on, what the guardrail denied): a
 * hand-off for that outcome, in the colour of a way out. Its data flow is off, so the Basic interface, which
 * knows no outcomes, sends no packets along it and plays as it did before the line was drawn.
 */
const wayOut = (outcome: string, label: string): LinkSpec => linkSpec(on(outcome, 'warn', label), { flow: { enabled: false } })

/** Adds the sub-diagram to a document and returns its key, ready for `explode`. */
export function addInsideAnAgent(d: DiagramBuilder): string {
  const a = d.diagram(INSIDE_AN_AGENT, 'Inside an agent')

  a.layer('models', { name: 'Models and context', color: layerTint('violet'), ground: true })
  a.layer('agent', { name: 'Agent', color: layerTint('green') })

  /* ---------------------------------------------------------- the agent */

  a.shape('agent', 'trigger', { concept: 'trigger', at: [X.inputs, Z.trigger], sim: { rate: 0.35 } })
  a.shape('agent', 'chat_message', { concept: 'chat-message', at: [X.inputs, Z.chat], sim: { rate: 0.45 } })
  a.shape('agent', 'guardrail', { concept: 'guardrail', at: [X.guardrail, Z.main] })

  // 'all': on every turn the loop plans the next step and consults its models, memory and knowledge.
  // In a run it gives up on work that comes round a fourth time (7.4, F): the evaluator cannot send it back for ever.
  a.shape('agent', 'loop', { concept: 'agent-loop', at: [X.loop, Z.main], sim: { routing: 'all', delay: 0.5 }, factory: { laps: LAPS } })
  a.shape('agent', 'planning', { concept: 'planning', at: [X.planning, Z.main] })
  // 'all': the step uses its tools and then goes on to be judged.
  a.shape('agent', 'tool_call', { concept: 'tool-call', at: [X.toolCall, Z.main], sim: { routing: 'all' } })
  a.shape('agent', 'evaluator', { concept: 'evaluator', at: [X.evaluator, Z.main] })

  a.shape('agent', 'handoff', { concept: 'handoff', at: [X.handoff, Z.main] })
  a.shape('agent', 'artifact', { concept: 'artifact', at: [X.artifact, Z.main] })

  /* ------------------------------------------- what the agent reaches for */

  a.shape('models', 'mcp_server', { concept: 'mcp-server', at: [REACH_X.mcpServer, Z.reach] })
  a.shape('models', 'skill', { concept: 'skill', at: [REACH_X.skill, Z.reach] })

  a.shape('models', 'llm_gateway', { concept: 'llm-gateway', at: [REACH_X.gateway, Z.reach] })
  a.shape('models', 'bedrock', { concept: 'bedrock', at: [X.guardrail, Z.models] })
  a.shape('models', 'openrouter', { concept: 'openrouter', at: [X.loop, Z.models] })

  a.shape('models', 'short_term', { concept: 'short-term-memory', label: 'Short-term\nmemory', at: [REACH_X.shortTerm, Z.reach] })
  a.shape('models', 'long_term', { concept: 'long-term-memory', label: 'Long-term\nmemory', at: [REACH_X.longTerm, Z.reach] })
  a.shape('models', 'rag_db', { concept: 'rag-db', at: [REACH_X.ragDb, Z.reach] })

  /* --------------------------------------------------------- connectors */

  // In: either input passes the guardrail before the loop sees it.
  for (const [input, z] of [
    ['trigger', Z.trigger],
    ['chat_message', Z.chat],
  ] as const) {
    a.link(
      input,
      'guardrail',
      linkSpec(WORK, {
        from: 'e',
        to: 'w',
        via: [
          [STREET.inputsMerge, z],
          [STREET.inputsMerge, Z.main],
        ],
      }),
    )
  }
  a.link('guardrail', 'loop', linkSpec(WORK, { from: 'e', to: 'w' }))

  // The loop: plan, act, check, and round again until the evaluator is satisfied.
  a.link('loop', 'planning', linkSpec(WORK, { from: 'e', to: 'w' }))
  a.link('planning', 'tool_call', linkSpec(WORK, { from: 'e', to: 'w' }))
  a.link('tool_call', 'evaluator', linkSpec(WORK, { from: 'e', to: 'w' }))
  a.link(
    'evaluator',
    'loop',
    linkSpec(WORK, {
      label: 'try again',
      from: 'n',
      to: 'n',
      via: [
        [X.evaluator, LANE.retry],
        [X.loop, LANE.retry],
      ],
      style: { color: lineColor('red') },
      flow: { weight: RETRY_SHARE },
      // In a run of the AI factory views it takes what the evaluator failed, and only that: the way back is the
      // way on for failed work. How often the same work may come round is the loop's to say (`LAPS`); how often
      // the evaluator fails is its concept's, like every other number of this diagram.
      factory: { on: 'failed' },
    }),
  )

  // Out: good work is handed off as an artifact. In a run it is what the evaluator passed, and only that.
  a.link('evaluator', 'handoff', linkSpec(WORK, { from: 'e', to: 'w', flow: { weight: 1 - RETRY_SHARE, color: fill('green') }, factory: { on: 'passed' } }))
  a.link('handoff', 'artifact', linkSpec(WORK, { from: 'e', to: 'w', flow: { color: fill('green') } }))

  // The ways out, for a run: what the loop gave up on after three laps is handed off as it is, and so is what
  // the guardrail denied. Either leaves over the top, outside "try again", and comes down into the handoff. The
  // loop's leaves with the main line and turns up the street its calls turn down.
  a.link(
    'loop',
    'handoff',
    linkSpec(wayOut('gaveUp', 'gave up'), {
      from: 'e',
      to: 'n',
      via: [
        [STREET.calls, Z.main],
        [STREET.calls, LANE.gaveUp],
        [X.handoff, LANE.gaveUp],
      ],
    }),
  )
  a.link(
    'guardrail',
    'handoff',
    linkSpec(wayOut('denied', 'denied'), {
      from: 'n',
      to: 'n',
      via: [
        [X.guardrail, LANE.denied],
        [X.handoff, LANE.denied],
      ],
    }),
  )

  /** Out by the east side, down the street beside the shape, along the lane and into what is called from the north. */
  const reach = (street: number, x: number): LinkSpec => ({
    from: 'e',
    to: 'n',
    via: [
      [street, Z.main],
      [street, LANE.reach],
      [x, LANE.reach],
    ],
  })

  // Tools, one layer down.
  a.link('tool_call', 'mcp_server', linkSpec(TOOL_CALL, reach(STREET.tools, REACH_X.mcpServer)))
  a.link('tool_call', 'skill', linkSpec(TOOL_CALL, reach(STREET.tools, REACH_X.skill)))

  // Models: the gateway picks a provider for every call.
  a.link('loop', 'llm_gateway', linkSpec(MODEL_CALL, reach(STREET.calls, REACH_X.gateway)))
  for (const [provider, x, weight] of [
    ['bedrock', X.guardrail, 3],
    ['openrouter', X.loop, 2],
  ] as const) {
    a.link(
      'llm_gateway',
      provider,
      linkSpec(MODEL_CALL, {
        from: 'e',
        to: 'n',
        via: [
          [STREET.providers, Z.reach],
          [STREET.providers, LANE.providers],
          [x, LANE.providers],
        ],
        flow: { weight },
      }),
    )
  }

  // Memory and knowledge.
  a.link('loop', 'short_term', linkSpec(MEMORY, reach(STREET.calls, REACH_X.shortTerm)))
  a.link('loop', 'long_term', linkSpec(MEMORY, reach(STREET.calls, REACH_X.longTerm)))
  a.link('loop', 'rag_db', linkSpec(MEMORY, reach(STREET.calls, REACH_X.ragDb)))

  /* -------------------------------------------------------------- views */

  a.view('overview', 'Overview', orbitPose([0, 100, -20], 28, 36, 2700))
  // Close on the loop, low enough to see its calls drop to the layer below.
  a.view('loop', 'Plan, act, check', orbitPose([0, 120, -160], -24, 26, 1600))

  return INSIDE_AN_AGENT
}
