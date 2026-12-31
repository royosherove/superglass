import type { ArchDocument } from '../../model/types'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import { background, layerTint } from '../palette'
import { PLATFORM_PLAYS, platformScenarios } from './agentPlatformScenarios'
import { call, columns, DAY, HALF, handOff, intended, MINUTE, on, relation, uses, withPlays } from './kit'

/**
 * Agent platform 2027: the reference factory, as the specification draws it
 * (docs/design/ai-factory-spec.md, 7.4, A). Fifty-one shapes on
 * eight layers that are eight bands from north to south, and the fifty-five connectors of the specification's
 * table, drawn in the table's order:
 *
 *   People and surfaces   a partner of the firm, the conversation, the inbox and its reviewer, the firm's apps
 *                         in a container; at the east end the agent console, and the kill switch beside it
 *   Signals in            the month-end schedule, a stream of mail with its listener, filter and batch, a monitor
 *   Workflows             the month-end close as a durable workflow of seven steps: steps in code, steps by
 *                         agents, a wait for the client, and a gate where the reviewer approves
 *   Agents                agents as actors: a lead agent with its session and a mail agent, each in a runtime of
 *                         its own; a task board and the swarm that claims from it
 *   Models and tools      what an agent calls: post to the conversation, ask a person, models and tools behind
 *                         gateways; at the east end the traces
 *   Shared filesystem     one file tree with its access policy and its secrets, and the tenant's files in it; at
 *                         the east end the audit log
 *   Computers             a warm pool of cloud computers cloned from a checkpoint, a person's own computer; at
 *                         the east end the budget
 *   Systems of record     the tenant's own systems: the ledger and the filing system
 *
 * THE TENANT is the two zones named Acme's. THE RECORD stands down one side: the agent console, the traces, the
 * audit log and the budget are on one column, the east end of their layers, one under the other in 3D.
 *
 * HOW IT RUNS. Work ends at File and notify (a close that is filed), at Swarm (a task done), at Mail agent (a
 * mail answered) and at Reviewer (what Explain exceptions gave up on). The gate of the workflow is code: it asks
 * through the inbox and leaves with what the reviewer answered, so "approved" goes on, "changed" goes back to
 * the step that explains, and after three laps that step gives up and hands the close to a person. Posting and
 * asking are tool calls, so they stand with the tools. A session is what its agent writes its record to, and
 * the record goes on to the traces. A read goes through the access policy, which always allows here.
 *
 * A visit makes its calls in the order they were drawn (R9), so the connectors are drawn in the order of the
 * specification's table and none has a key of its own: a scenario names a connector `<from>_to_<to>`.
 *
 * WHAT IS SET beyond what the concepts say, and nothing else (a number an example stores shows under its shape
 * in Build): the month-end schedule fires every thirty days and sends a task; mail arrives every fifteen minutes;
 * the batch is off; the two agent steps carry on after a crash and the second gives up after three laps; the
 * gate is done by code, at all hours, in no time and with no outcomes of its own; the reviewer approves nine
 * times in ten and asks for changes once; the access policy always allows; the mail agent's runs are small (four
 * at once, two minutes, 20,000 tokens, 30 cents). The agent console and the local computer take no part.
 *
 * BEYOND THE TABLE, kept from the first drawing: "mounts", the relation from the local computer to the shared
 * file tree, drawn last; and the mark on the two records that they are written in a run and read by nobody in it.
 *
 * Its scenarios are in agentPlatformScenarios.ts.
 */

const [C0, C1, C2, C3, C4, C5, C6, C7, C8] = columns(9)

/** The eight bands, 300 apart: room for a zone round a row, the names under its shapes and a lane beside it. */
const Z = { people: -1040, signals: -740, workflows: -440, agents: -140, tools: 160, files: 460, computers: 760, record: 1060 } as const

/** A lane runs 150 south of the row it is named after, half way between a zone round that row and one round the next. */
const below = (row: number) => row + 150
/** The lane north of the people. */
const NORTH = Z.people - 140
/** A second lane north of the workflow, for the way out of it. */
const OVER = below(Z.signals) - 30
/** A lane inside the workflow's zone, north of its steps and east of its name: the way back runs here. */
const INSIDE = Z.workflows - 100

/** The street east of a column. */
const east = (column: number) => column + HALF
/** Three streets down the west side and one down the east side, clear of everything. */
const WEST = C0 - HALF
const FAR_WEST = WEST - 40
const FARTHEST_WEST = WEST - 80
const EAST = C8 + HALF

/** A zone round the shapes on these columns: wide enough for the widest picture, and short of the streets beside it. */
const round = (from: number, to: number) => ({ at: (from + to) / 2, size: { width: to - from + 220, depth: 260 } })
/** A zone inside a zone, round one shape: it holds the widest picture and stands clear of the border of the zone it is in. */
const INNER = { width: 200, depth: 220 } as const

export function agentPlatform(theme?: string): ArchDocument {
  const d = startDiagram('Agent platform 2027', { background: background('blueprint'), shapeTheme: theme })

  d.layer('record', { name: 'Systems of record', color: layerTint('blue'), ground: true })
  d.layer('computers', { name: 'Computers', color: layerTint('lime') })
  d.layer('files', { name: 'Shared filesystem', color: layerTint('pink') })
  d.layer('tools', { name: 'Models and tools', color: layerTint('violet') })
  d.layer('agents', { name: 'Agents', color: layerTint('green') })
  d.layer('workflows', { name: 'Workflows', color: layerTint('blue') })
  d.layer('signals', { name: 'Signals in', color: layerTint('orange') })
  d.layer('people', { name: 'People and surfaces', color: layerTint('pink') })

  /* ------------------------------------------------ people and surfaces */

  d.shape('people', 'partner', { concept: 'user', label: 'Partner', at: [C0, Z.people] })
  d.shape('people', 'conversation', { concept: 'conversation', at: [C1, Z.people] })
  d.shape('people', 'inbox', { concept: 'inbox', at: [C3, Z.people] })
  // Nine times in ten the reviewer approves; once they ask for changes, and the close goes back to be explained.
  d.shape('people', 'reviewer', { concept: 'reviewer', at: [C4, Z.people], factory: { outcomes: { approved: 0.9, changed: 0.1 } } })
  const apps = round(C5, C6)
  d.shape('people', 'apps', { concept: 'app-container', label: 'Apps', at: [apps.at, Z.people], size: apps.size })
  d.shape('people', 'review_app', { concept: 'review-app', at: [C5, Z.people] })
  d.shape('people', 'client_app', { concept: 'app', label: 'Client app', at: [C6, Z.people] })
  // What a person stops the lead agent with. It is scenery: a scenario's change stands for the press.
  d.shape('people', 'kill_switch', { concept: 'kill-switch', at: [C7, Z.people] })
  // The first of the record: one screen for every running session. It is drawn, and takes no part in a run.
  d.shape('people', 'console', { concept: 'agent-console', at: [C8, Z.people], factory: { role: 'none' } })

  /* ---------------------------------------------------------- signals in */

  d.shape('signals', 'schedule', { concept: 'schedule', label: 'Month-end', at: [C0, Z.signals], factory: { every: 30 * DAY, makes: 'task' } })
  // A mail every fifteen minutes: with one reviewer who takes twenty for each mail that is kept, a day of it keeps up
  // (7.4's second rule). At ten it fell behind at the Inbox; the rate is tuned to what the engine gives (its fifth rule).
  d.shape('signals', 'stream', { concept: 'event-stream', label: 'Mail stream', at: [C2, Z.signals], factory: { every: 15 * MINUTE } })
  d.shape('signals', 'listener', { concept: 'listener', at: [C3, Z.signals] })
  d.shape('signals', 'filter', { concept: 'filter', at: [C4, Z.signals] })
  // Off as drawn: each mail goes on by itself. A what-if turns it on.
  d.shape('signals', 'batch', { concept: 'batch', at: [C5, Z.signals], factory: { gathers: 0, patience: 0 } })
  d.shape('signals', 'monitor', { concept: 'monitor', at: [C6, Z.signals] })

  /* ----------------------------------------------------------- workflows */

  const close = round(C1, C7)
  d.shape('workflows', 'close', { concept: 'durable-workflow', label: 'Month-end close', at: [close.at, Z.workflows], size: close.size })
  d.shape('workflows', 'fetch', { concept: 'code-step', label: 'Fetch ledgers', at: [C1, Z.workflows] })
  d.shape('workflows', 'wait', { concept: 'wait', label: 'Wait for\ndocuments', at: [C2, Z.workflows] })
  d.shape('workflows', 'classify', { concept: 'agent-step', label: 'Classify\ndocuments', at: [C3, Z.workflows], factory: { resumes: true } })
  d.shape('workflows', 'reconcile', { concept: 'code-step', label: 'Reconcile', at: [C4, Z.workflows] })
  d.shape('workflows', 'explain', { concept: 'agent-step', label: 'Explain\nexceptions', at: [C5, Z.workflows], factory: { resumes: true, laps: 3 } })
  // The gate is code: it asks through the inbox, holds nothing while it waits and leaves with the reviewer's answer.
  d.shape('workflows', 'gate', {
    concept: 'approval-gate',
    label: 'Reviewer\napproves',
    at: [C6, Z.workflows],
    factory: { by: 'code', hours: 'always', workers: 0, takes: 0, outcomes: {} },
  })
  d.shape('workflows', 'file', { concept: 'code-step', label: 'File and notify', at: [C7, Z.workflows] })

  /* -------------------------------------------------------------- agents */

  const leadRuntime = round(C0, C1)
  d.shape('agents', 'lead_runtime', { concept: 'agent-runtime', label: 'Lead agent runtime', at: [leadRuntime.at, Z.agents], size: leadRuntime.size })
  d.shape('agents', 'lead', { concept: 'always-on-agent', label: 'Lead agent', at: [C1, Z.agents] })
  d.shape('agents', 'session', { concept: 'agent-session', at: [C0, Z.agents] })
  d.shape('agents', 'task_board', { concept: 'task-board', at: [C2, Z.agents] })
  d.shape('agents', 'swarm', { concept: 'swarm', at: [C3, Z.agents] })
  const mailRuntime = round(C6, C6)
  d.shape('agents', 'mail_runtime', { concept: 'agent-runtime', label: 'Mail agent runtime', at: [mailRuntime.at, Z.agents], size: mailRuntime.size })
  d.shape('agents', 'mail', {
    concept: 'ephemeral-agent',
    label: 'Mail agent',
    at: [C6, Z.agents],
    factory: { workers: 4, takes: 2 * MINUTE, tokens: 20_000, cost: 0.3 },
  })

  /* ---------------------------------------------------- models and tools */

  d.shape('tools', 'post', { concept: 'post-message', at: [C0, Z.tools] })
  d.shape('tools', 'ask', { concept: 'ask-person', at: [C2, Z.tools] })
  d.shape('tools', 'llm_gateway', { concept: 'llm-gateway', at: [C3, Z.tools] })
  d.shape('tools', 'bedrock', { concept: 'bedrock', at: [C4, Z.tools] })
  d.shape('tools', 'tool_gateway', { concept: 'tool-gateway', at: [C5, Z.tools] })
  // The street east of the tools is the mail agent's: nothing crosses it here, so what is written on its calls is read as theirs.
  d.shape('tools', 'tools', { concept: 'mcp-server', label: 'Tools', at: [C6, Z.tools] })
  // The record: written in a run and read by people afterwards, not by anything in it. That is meant.
  d.shape('tools', 'traces', { concept: 'traces', at: [C8, Z.tools], factory: intended('storeNeverRead') })

  /* --------------------------------------------------- shared filesystem */

  const tree = round(C5, C7)
  d.shape('files', 'tree', { concept: 'shared-filesystem', at: [tree.at, Z.files], size: tree.size })
  // It lets every read through to the folder: who may open what is not this drawing's story.
  d.shape('files', 'policy', { concept: 'access-policy', at: [C6, Z.files], factory: { outcomes: { allowed: 1 } } })
  d.shape('files', 'secrets', { concept: 'secret', at: [C5, Z.files] })
  d.shape('files', 'acme_files', { concept: 'tenant', label: "Acme's files", at: [C7, Z.files], size: INNER })
  d.shape('files', 'client_files', { concept: 'folder', label: 'Client files', at: [C7, Z.files] })
  // The record, as the traces are.
  d.shape('files', 'audit_log', { concept: 'audit-log', at: [C8, Z.files], factory: intended('storeNeverRead') })

  /* ------------------------------------------------------------ computers */

  const pool = round(C2, C3)
  d.shape('computers', 'pool', { concept: 'warm-pool', at: [pool.at, Z.computers], size: pool.size })
  d.shape('computers', 'checkpoint', { concept: 'checkpoint', at: [C2, Z.computers] })
  d.shape('computers', 'computers', { concept: 'computer', label: 'Cloud computers', at: [C3, Z.computers] })
  // A person's own machine, which an agent may use while it is on. It is drawn, and takes no part in a run.
  d.shape('computers', 'local', { concept: 'local-computer', at: [C5, Z.computers], factory: { role: 'none' } })
  // The record. It stands in no zone, so it counts what the whole platform spends: $500, as its concept says.
  d.shape('computers', 'budget', { concept: 'budget', at: [C8, Z.computers] })

  /* ---------------------------------------------------- systems of record */

  const systems = round(C6, C7)
  d.shape('record', 'acme_systems', { concept: 'tenant', label: "Acme's systems", at: [systems.at, Z.record], size: systems.size })
  d.shape('record', 'ledger', { concept: 'external', label: 'Ledger system', at: [C6, Z.record] })
  d.shape('record', 'filing', { concept: 'external', label: 'Filing system', at: [C7, Z.record] })

  /* --------------------------------- connectors 1 to 4: people ask, people decide */

  d.link('partner', 'conversation', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('conversation', 'lead', linkSpec(handOff, { from: 'e', to: 'n', via: [[east(C1), Z.people], [east(C1), below(Z.workflows)], [C1, below(Z.workflows)]] }))
  d.link('inbox', 'reviewer', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('reviewer', 'review_app', linkSpec(call, { label: 'opens', from: 'e', to: 'w' }))

  /* ------------------------------------------- connectors 5 to 9: signals come in */

  d.link('stream', 'listener', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('listener', 'filter', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('filter', 'batch', linkSpec(on('kept'), { from: 'e', to: 'w' }))
  const toMail = [[east(C5), below(Z.workflows)], [C6, below(Z.workflows)]] as const
  d.link('batch', 'mail', linkSpec(handOff, { from: 'e', to: 'n', via: [[east(C5), Z.signals], ...toMail] }))
  // A monitor is urgent: it skips the batch. Its word stands beside it, before the line of the batch joins.
  d.link('monitor', 'mail', linkSpec(handOff, { label: 'wakes', labelAlong: 0.03, from: 'w', to: 'n', via: [[east(C5), Z.signals], ...toMail] }))

  /* ------------------------------------- connectors 10 to 28: the month-end close */

  // It arrives north of the middle, where the line to the ledger leaves.
  d.link('schedule', 'fetch', linkSpec(handOff, { from: 'e', to: 'w', toOffset: -0.4, via: [[east(C0), Z.signals], [east(C0), below(Z.signals)]], factory: { carries: 'task' } }))
  // Down the west side to the tenant's own systems, at the bottom.
  d.link('fetch', 'ledger', linkSpec(call, { label: 'fetches', from: 'w', to: 'n', via: [[WEST, Z.workflows], [WEST, below(Z.computers)], [C6, below(Z.computers)]] }))
  d.link('fetch', 'wait', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('wait', 'classify', linkSpec(handOff, { from: 'e', to: 'w' }))
  // What a step calls and uses hangs under one line: down the street east of it, then along the lane of what it calls.
  const lane = below(Z.agents)
  const reads = below(Z.tools)
  const machines = below(Z.files)
  const classifyDown = [east(C3), Z.workflows] as const
  d.link('classify', 'llm_gateway', linkSpec(call, { from: 'e', to: 'n', via: [classifyDown, [east(C3), lane], [C3, lane]] }))
  d.link('classify', 'policy', linkSpec(call, { label: 'reads', from: 'e', to: 'n', via: [classifyDown, [east(C3), reads], [C6, reads]], factory: { carries: 'context' } }))
  d.link('classify', 'computers', linkSpec(uses, { from: 'e', to: 'n', via: [classifyDown, [east(C3), machines], [C3, machines]] }))
  d.link('classify', 'reconcile', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('reconcile', 'explain', linkSpec(handOff, { from: 'e', to: 'w' }))
  const explainDown = [east(C5), Z.workflows] as const
  // One model call for each of the four lines that do not add up: a trace of a close shows them folded, "LLM gateway ×4".
  d.link('explain', 'llm_gateway', linkSpec(call, { from: 'e', to: 'n', via: [explainDown, [east(C5), lane], [C3, lane]], factory: { times: 4 } }))
  d.link('explain', 'computers', linkSpec(uses, { from: 'e', to: 'n', via: [explainDown, [east(C5), machines], [C3, machines]] }))
  d.link('explain', 'gate', linkSpec(handOff, { from: 'e', to: 'w' }))
  // The gate asks through the inbox and lets go of the run while it waits: up the street the agents' questions take.
  d.link(
    'gate',
    'inbox',
    linkSpec(call, { label: 'asks', from: 'n', to: 'w', via: [[C6, below(Z.signals)], [east(C2), below(Z.signals)], [east(C2), Z.people]], factory: { carries: 'approval', parks: true } }),
  )
  d.link('gate', 'file', linkSpec(on('approved'), { from: 'e', to: 'w' }))
  // The way back: over the step, and in by the door the work first came through.
  d.link('gate', 'explain', linkSpec(on('changed', 'warn'), { from: 'n', to: 'w', via: [[C6, INSIDE], [east(C4), INSIDE], [east(C4), Z.workflows]] }))
  // The way out: after three laps the close is a person's, and reaches the inbox from above.
  d.link('explain', 'inbox', linkSpec(on('gaveUp', 'bad', 'gave up'), { from: 'n', to: 'n', via: [[C5, OVER], [east(C3), OVER], [east(C3), NORTH], [C3, NORTH]] }))
  d.link('file', 'filing', linkSpec(call, { label: 'files', from: 'e', to: 'n', via: [[east(C7), Z.workflows], [east(C7), below(Z.computers)], [C7, below(Z.computers)]] }))
  d.link(
    'file',
    'client_app',
    linkSpec(call, { label: 'notifies', from: 'n', to: 'e', via: [[C7, below(Z.people)], [east(C6), below(Z.people)], [east(C6), Z.people]], factory: { carries: 'message' } }),
  )
  // By the east side: the line that brings the files comes down on the west.
  d.link('filing', 'audit_log', linkSpec(call, { label: 'records', from: 'e', to: 'e', via: [[EAST, Z.record], [EAST, Z.files]], factory: { carries: 'trace' } }))

  /* ------------------------------------------ connectors 29 to 39: the lead agent */

  d.link('lead', 'session', linkSpec(call, { label: 'records', from: 'w', to: 'e', factory: { carries: 'trace' } }))
  d.link('session', 'traces', linkSpec(call, { from: 'w', to: 'n', via: [[WEST, Z.agents], [WEST, lane], [C8, lane]], factory: { carries: 'trace' } }))
  const leadDown = [[east(C1), Z.agents], [east(C1), lane]] as const
  d.link('lead', 'post', linkSpec(call, { from: 'e', to: 'n', via: [...leadDown, [C0, lane]], factory: { times: 2 } }))
  d.link('post', 'conversation', linkSpec(call, { from: 'w', to: 'n', via: [[FAR_WEST, Z.tools], [FAR_WEST, NORTH], [C1, NORTH]] }))
  // One visit in five needs a person. As drawn the agent keeps its place, and its computer, while it waits.
  d.link('lead', 'ask', linkSpec(call, { from: 'e', to: 'n', via: [...leadDown, [C2, lane]], factory: { share: 0.2 } }))
  d.link('ask', 'inbox', linkSpec(call, { from: 'e', to: 'w', via: [[east(C2), Z.tools], [east(C2), Z.people]] }))
  d.link('lead', 'llm_gateway', linkSpec(call, { from: 'e', to: 'n', via: [...leadDown, [C3, lane]], factory: { times: 3 } }))
  d.link('lead', 'tool_gateway', linkSpec(call, { from: 'e', to: 'n', via: [...leadDown, [C5, lane]], factory: { times: 2 } }))
  d.link('lead', 'computers', linkSpec(uses, { from: 'e', to: 'n', via: [[east(C1), Z.agents], [east(C1), machines], [C3, machines]] }))
  d.link('lead', 'task_board', linkSpec(handOff, { from: 'e', to: 'w' }))
  d.link('task_board', 'swarm', linkSpec(handOff, { from: 'e', to: 'w' }))

  /* ----------------------------------------------- connectors 40 to 42: the swarm */

  const swarmDown = [east(C3), Z.agents] as const
  d.link('swarm', 'llm_gateway', linkSpec(call, { from: 'e', to: 'n', via: [swarmDown, [east(C3), lane], [C3, lane]] }))
  d.link('swarm', 'computers', linkSpec(uses, { from: 'e', to: 'n', via: [swarmDown, [east(C3), machines], [C3, machines]] }))
  d.link('swarm', 'checkpoint', linkSpec(call, { label: 'clones', from: 'e', to: 'n', via: [swarmDown, [east(C3), machines], [C2, machines]] }))

  /* ------------------------------------------ connectors 43 to 48: the mail agent */

  const mailDown = [east(C6), Z.agents] as const
  d.link('mail', 'llm_gateway', linkSpec(call, { from: 'e', to: 'n', via: [mailDown, [east(C6), lane], [C3, lane]], factory: { times: 2 } }))
  d.link('mail', 'policy', linkSpec(call, { label: 'reads', from: 'e', to: 'n', via: [mailDown, [east(C6), reads], [C6, reads]], factory: { carries: 'context' } }))
  d.link('mail', 'computers', linkSpec(uses, { from: 'e', to: 'n', via: [mailDown, [east(C6), machines], [C3, machines]] }))
  // It may not send by itself: it asks, and holds nothing while it waits.
  d.link('mail', 'ask', linkSpec(call, { label: 'asks to send', from: 'e', to: 'n', via: [mailDown, [east(C6), lane], [C2, lane]], factory: { parks: true } }))
  d.link('mail', 'tool_gateway', linkSpec(call, { label: 'sends', from: 'e', to: 'n', via: [mailDown, [east(C6), lane], [C5, lane]] }))
  d.link('mail', 'post', linkSpec(call, { from: 'e', to: 'n', via: [mailDown, [east(C6), lane], [C0, lane]] }))

  /* ------------------------------- connectors 49 to 52: behind the gateways and the policy */

  d.link('llm_gateway', 'bedrock', linkSpec(call, { from: 'e', to: 'w' }))
  d.link('tool_gateway', 'tools', linkSpec(call, { from: 'e', to: 'w' }))
  d.link('policy', 'client_files', linkSpec(call, { from: 'e', to: 'w' }))
  d.link('policy', 'secrets', linkSpec(call, { from: 'w', to: 'e', factory: { share: 0.2 } }))

  /* --------------------------------------------- connectors 53 to 55: relations */

  // Nothing travels along a relation. The two from the people's layer share the lane north of the agents.
  const across = below(Z.workflows)
  d.link('console', 'session', linkSpec(relation, { label: 'inspects', from: 'e', to: 'w', via: [[EAST, Z.people], [EAST, across], [FARTHEST_WEST, across], [FARTHEST_WEST, Z.agents]] }))
  d.link('checkpoint', 'computers', linkSpec(relation, { label: 'cloned from', from: 'e', to: 'w' }))
  d.link('kill_switch', 'lead_runtime', linkSpec(relation, { label: 'stops', from: 'e', to: 'n', via: [[east(C7), Z.people], [east(C7), across], [leadRuntime.at, across]] }))

  /* -------------------------------------- beyond the table: kept from the first drawing */

  // A person's own machine opens the same file tree as the cloud computers do.
  d.link('local', 'tree', linkSpec(relation, { label: 'mounts', from: 'n', to: 's', toOffset: (C5 - tree.at) / (tree.size.width / 2) }))

  /* ---------------------------------------------------------- scenarios */

  platformScenarios(d)

  /* -------------------------------------------------------------- views */

  // From the south-east, more from the south than from the east, and steep enough that each row of shapes stands
  // clear of the row behind it, so that the readable names find room between the rows. Three things that are drawn at
  // a size of their own, whatever the zoom, hold where the camera stands. Month-end and Mail stream stand two columns
  // apart on the far row, each with a line under it, and of two lines that would lie on each other the farther is not
  // drawn (6.4): from here the two stand 6 px apart or more in every shape theme, and still apart in a window 600 px
  // tall. A layer's name lies flat at the south-west corner of its sheet and grows until it can be read: from here the
  // eight names step down the west side, 12 px clear of every shape or more. And further round to the east the names
  // lie on each other: from here a name's plate reaches the rim of the next and leaves its words. Every shape stands
  // whole in a window of 1280 × 720, above the bars at the foot of the stage and out of the corner of the view bars.
  // The test holds all four, and the browser case that opens every example by its card counts the names that cannot
  // be read and the pictures under its floor from here (e2e/examples-read.spec.ts).
  d.view('overview', 'Overview', orbitPose([-20, 470, 0], 34, 57, 6550))
  // From the south-east too, so that the layers' names stay down the west edge and lie on no shape: the agents at the
  // top, what they call under them, the file tree and the computers below, the record down the east side.
  d.view('agents', 'Agents, their tools and computers', orbitPose([0, 560, 330], 30, 36, 4000))
  // Level with the workflow, the fifth layer up: its seven steps across the picture, the signals above, the agents below.
  d.view('workflow', 'The month-end workflow', orbitPose([0, 1200, -480], 20, 30, 3000))

  return withPlays(d.build(), PLATFORM_PLAYS)
}
