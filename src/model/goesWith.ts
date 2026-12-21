import { conceptById, runsLike } from './defaults'
import type { ConceptGroup } from './defaults'
import { CONCEPT_DEFAULTS, resolveNodeFactory } from './factory'
import { hasAlready } from './hasAlready'
import type { Has } from './hasAlready'
import { neighboursOf } from './neighbours'
import type { Made } from './shapeWords'
import type { DiagramContent, LinkRole, NodeItem } from './types'

/**
 * What usually goes with a shape: the ONE table of the offers beside a new shape and of the menu
 * "Add what goes with this shape…". The items that are commonly attached to a shape of its kind,
 * such as a memory or a sandbox, are offered next to it where it has none close by, and so is what
 * commonly starts an agent. A gateway is offered what it passes its calls to, an approval gate the inbox
 * where its question waits, an inbox the person it hands its work to. A model and an MCP server are offered the
 * gateway that stands in front of them, a trigger, an event stream and a channel what their work goes on to, a
 * guardrail what starts the work. Pure: the window draws the offers and makes the shapes (src/ui/suggest).
 */

/** How the new item is joined: a connector from the shape to it, one from it into the shape, or a zone round the shape and no connector. */
export type Way = 'out' | 'in' | 'round'

/** Shapes by what they run as: whole families but the concepts named `apart`, and beside them single concepts by id. */
export interface RunsAs {
  families: readonly ConceptGroup[]
  concepts: readonly string[]
  apart: readonly string[]
}

/** The shapes a row is offered to, and what a page calls one of them where its sentence begins: "An agent". */
export interface Host extends RunsAs {
  called: string
}

interface RowBase {
  /** What the shape in hand must run as for the row to be its own; a zone is never a host. */
  host: Host
  /** The row's own name in the table. */
  id: string
  /** The offer's word. */
  says: string
  way: Way
  /** What a run must read the connector as; `link`, a relation, where the new shape takes no part in a run. NEVER STORED on a connector: the model's rules read it so, and the test of this table holds that they do. */
  reads: LinkRole | null
  /** True for a row that stands beside the shape; the others are in the menu alone. */
  first: boolean
  /** What the new shape is to the one in hand, said beside the row's word in the menu where naming the new shape would repeat that word. */
  adds?: string
}

/** A row that makes one item. */
export interface ItemRow extends RowBase {
  /** The concept the new shape is made as. */
  concept: string
  /** What counts as having the item beside the concept itself. */
  countsToo: RunsAs
  /**
   * True for a row whose item stands in the line of the work: it is offered only while no connector of the
   * row's own way and reading touches the shape, so that no offer makes a fork.
   */
  alone?: true
}

/** A row that opens a list of concepts to choose one from. */
export interface ListRow extends RowBase {
  opens: readonly string[]
  /** The concept whose picture stands for the whole list. */
  picture: string
}

export type Row = ItemRow | ListRow

/**
 * What commonly starts an agent, ONE list: the five of Build's fix "Add a trigger in front of …" in its order
 * (src/factory/advice/fixes.ts), then what starts work in a software factory, then the rest of the library's
 * triggers. Each is a source of work; each is said by its concept's label.
 */
export const COMMON_TRIGGERS: readonly string[] = [
  'chat-message',
  'new-ticket',
  'schedule',
  'webhook',
  'alarm',
  'pr-event',
  'code-push',
  'failed-build',
  'monitor',
  'event-message',
  'incoming-email',
  'file-change',
  'api-call',
  'manual-run',
  'agent-handoff',
]

const NOTHING_MORE: RunsAs = { families: [], concepts: [], apart: [] }

/**
 * The Foreman and the Factory worker of the pack Open Factory Spec. They run as agents and are offered the
 * pack's own: there a worker's model and its tools are settings of the worker, its sandbox is the runner it
 * runs on, and what starts it is an automation.
 */
const FACTORY_WORKERS: readonly string[] = ['open-factory-foreman', 'open-factory-worker']
const FACTORY_WORKER: Host = { ...NOTHING_MORE, called: 'A Foreman or a Factory worker', concepts: FACTORY_WORKERS }

/** The stage of a blueprint of that pack. */
const BLUEPRINT_STAGE: Host = { ...NOTHING_MORE, called: 'A Blueprint stage', concepts: ['open-factory-stage'] }

/** What starts a shape, as a sentence names it with its article: an automation for a blueprint's start, a worker or a stage of that pack, a trigger for every other shape. */
export function startedBy(concept: string | undefined): string {
  return concept !== undefined && (concept === 'open-factory-start' || FACTORY_WORKERS.includes(concept) || BLUEPRINT_STAGE.concepts.includes(concept)) ? 'an automation' : 'a trigger'
}

/** The shapes that pass a call or a question on. An AWS shape that runs like one is offered the same. */
const LLM_GATEWAY: Host = { ...NOTHING_MORE, called: 'An LLM gateway', concepts: ['llm-gateway'] }
const TOOL_GATEWAY: Host = { ...NOTHING_MORE, called: 'A Tool gateway', concepts: ['tool-gateway'] }
const APPROVAL_GATE: Host = { ...NOTHING_MORE, called: 'An Approval gate', concepts: ['approval-gate'] }

/** Where what waits for a person collects. */
const INBOX: Host = { ...NOTHING_MORE, called: 'An Inbox', concepts: ['inbox'] }

/**
 * "AI agent", every harness, AWS's agents through what each runs as, and a workflow's agent step. "Custom agent"
 * apart: it is drawn with the Extensions, and the model's rules read a connector INTO an extension as a call, so
 * a trigger in front of it would start nothing. The two workers of the pack Open Factory Spec apart: they have
 * rows of their own.
 */
const AGENT: Host = { called: 'An agent', families: ['Agents', 'Harnesses'], concepts: ['agent-step'], apart: ['custom-agent', ...FACTORY_WORKERS] }

/**
 * Whatever runs as a model. An LLM gateway apart: it has a row of its own. An embedding model apart: it is called
 * by what stores its vectors, and no example draws a gateway in front of one.
 */
const MODEL: Host = { ...NOTHING_MORE, called: 'A model', families: ['Models'], apart: ['llm-gateway', 'embedding-model'] }
const MCP_SERVER: Host = { ...NOTHING_MORE, called: 'An MCP server', concepts: ['mcp-server'] }

/**
 * What starts work. An event stream apart: it has a row of its own. A listener apart: it starts nothing itself.
 * The automation and the webhook of the pack Open Factory Spec apart: they start that pack's workers, which are
 * offered them.
 */
const TRIGGER: Host = { ...NOTHING_MORE, called: 'A trigger', families: ['Triggers'], apart: ['event-stream', 'listener', 'open-factory-automation', 'open-factory-webhook'] }
const EVENT_STREAM: Host = { ...NOTHING_MORE, called: 'An Event stream', concepts: ['event-stream'] }
const GUARDRAIL: Host = { ...NOTHING_MORE, called: 'A Guardrail', concepts: ['guardrail'] }

/** Where people and agents write to each other. The inbox apart: it has a row of its own. */
const CHANNEL: Host = { ...NOTHING_MORE, called: 'A channel', families: ['Channels'], apart: ['inbox'] }

/** Whatever runs as an agent, the workers of the pack Open Factory Spec among them. The zone "Agent runtime" apart: a shape that stands in it has no agent yet. */
const ANY_AGENT: RunsAs = { families: AGENT.families, concepts: AGENT.concepts, apart: ['agent-runtime'] }

/** A row that makes one item. */
function item(host: Host, id: string, says: string, concept: string, way: Way, reads: RowBase['reads'], first: boolean, countsToo: Partial<RunsAs> = {}): ItemRow {
  return { host, id, says, concept, way, reads, first, countsToo: { ...NOTHING_MORE, ...countsToo } }
}

/** A row of an agent that makes one item. In the examples 27 shapes run as agents: the counts are of those. */
function forAgent(id: string, says: string, concept: string, way: Way, reads: RowBase['reads'], first: boolean, countsToo: Partial<RunsAs> = {}): ItemRow {
  return item(AGENT, id, says, concept, way, reads, first, countsToo)
}

/**
 * A row that makes one item in the line of the work or in front of the shape: offered only while its place is
 * free, with what the new shape is to the one in hand said beside its word.
 */
function inTheLine(host: Host, id: string, says: string, concept: string, way: Way, reads: RowBase['reads'], first: boolean, adds: string, countsToo: Partial<RunsAs> = {}): ItemRow {
  return { ...item(host, id, says, concept, way, reads, first, countsToo), adds, alone: true }
}

/** Every row, in the order the offers and the menu show them. */
export const GOES_WITH: readonly Row[] = [
  // The owner's own first two words.
  forAgent('memory', 'Memory', 'long-term-memory', 'out', 'call', true, { concepts: ['short-term-memory'] }),
  forAgent('sandbox', 'Sandbox', 'sandbox', 'round', null, true, { concepts: ['agent-runtime'] }),
  { host: AGENT, id: 'trigger', says: 'Trigger', opens: COMMON_TRIGGERS, picture: 'trigger', way: 'in', reads: 'flow', first: true },
  // 10 of 27 agents call a gateway or a model (`llm-gateway` 7, `bedrock` 2): any of them counts.
  forAgent('model', 'Model', 'model', 'out', 'call', true, { families: ['Models'] }),
  forAgent('tools', 'Tools', 'mcp-server', 'out', 'call', true, { concepts: ['tool-gateway'] }),
  forAgent('knowledge', 'Knowledge base', 'rag-db', 'out', 'call', false),
  // 9 of 27 agents use a computer.
  forAgent('computer', 'Computer', 'computer', 'out', 'uses', false),
  forAgent('skill', 'Skill', 'skill', 'out', 'call', false),
  forAgent('traces', 'Traces', 'traces', 'out', 'call', false),
  // 8 of 27 agents ask a person or a channel.
  forAgent('person', 'Person to ask', 'inbox', 'out', 'call', false),
  // No agent of the examples has an identity. It takes no part in a run, so the connector to it is a relation.
  // In the menu alone: beside its word the menu says what the new shape is to the agent.
  { ...forAgent('identity', 'Identity', 'identity', 'out', 'link', false), adds: 'who it acts as' },
  // The pack Open Factory Spec: the runner a worker runs on and the automation that starts it; who does a stage and who approves it.
  { ...item(FACTORY_WORKER, 'runner', 'Runner', 'open-factory-runner', 'out', 'uses', true), adds: 'its sandbox' },
  { ...item(FACTORY_WORKER, 'automation', 'Automation', 'open-factory-automation', 'in', 'flow', true), adds: 'sends it work' },
  { ...item(FACTORY_WORKER, 'worker-skill', 'Skill', 'skill', 'out', 'call', false), adds: 'what it can do' },
  { ...item(BLUEPRINT_STAGE, 'stage-worker', 'Worker', 'open-factory-worker', 'out', 'uses', true, { concepts: ['open-factory-foreman'] }), adds: 'does this stage' },
  { ...item(BLUEPRINT_STAGE, 'gate', 'Human gate', 'open-factory-gate', 'out', 'call', true), adds: 'a person must answer' },
  // All 9 LLM gateways of the examples have a model: 8 call AWS Bedrock, one stands beside OpenRouter. Whatever runs as a model counts, but not another gateway.
  item(LLM_GATEWAY, 'gateway-model', 'Model', 'llm-inference', 'out', 'call', true, { families: ['Models'], apart: ['llm-gateway'] }),
  // 1 of 3 tool gateways of the examples calls an MCP server.
  item(TOOL_GATEWAY, 'gateway-tools', 'Tools', 'mcp-server', 'out', 'call', true),
  // 1 of 6 approval gates of the examples asks through an inbox. In the menu alone: nobody answers the call until a hand-off leads on from the inbox.
  { ...item(APPROVAL_GATE, 'gate-inbox', 'Inbox', 'inbox', 'out', 'call', false), adds: 'where the question waits' },
  // 5 of 6 inboxes of the examples are joined to a person; whoever runs as one of the People counts. In the line of the work: one hand-off out of an inbox.
  { ...item(INBOX, 'inbox-person', 'Person', 'human-in-the-loop', 'out', 'flow', true, { families: ['People'] }), alone: true },
  // The counts under here are of every example with the diagrams inside its shapes.
  // 11 of 30 models of the examples are called by an LLM gateway. In front: offered only while nothing calls the model.
  inTheLine(MODEL, 'model-gateway', 'Gateway in front', 'llm-gateway', 'in', 'call', true, 'passes calls on to it'),
  // 1 of 8 MCP servers of the examples is called by a tool gateway.
  inTheLine(MCP_SERVER, 'server-gateway', 'Tool gateway in front', 'tool-gateway', 'in', 'call', true, 'passes calls on to it'),
  // 10 of 80 triggers of the examples hand their work to a shape that runs as an agent and 8 to a guardrail: one of the two is taken.
  inTheLine(TRIGGER, 'trigger-agent', 'Agent', 'agent', 'out', 'flow', true, 'does the work', ANY_AGENT),
  inTheLine(TRIGGER, 'trigger-guardrail', 'Guardrail', 'guardrail', 'out', 'flow', true, 'checks the work first'),
  // 2 of 3 event streams of the examples hand their events to a listener.
  inTheLine(EVENT_STREAM, 'stream-listener', 'Listener', 'listener', 'out', 'flow', true, 'picks its events up'),
  // 4 of 7 guardrails of the examples are led into by a trigger: the list that an agent opens.
  { host: GUARDRAIL, id: 'guardrail-trigger', says: 'Trigger', opens: COMMON_TRIGGERS, picture: 'trigger', way: 'in', reads: 'flow', first: true },
  // 1 of 25 channels of the examples is led into by a person and 4 hand their work to an agent; whoever runs as one of the People counts as the user.
  inTheLine(CHANNEL, 'channel-user', 'User', 'user', 'in', 'flow', true, 'who writes there', { families: ['People'] }),
  inTheLine(CHANNEL, 'channel-agent', 'Agent', 'agent', 'out', 'flow', true, 'answers there', ANY_AGENT),
  // No agent of the examples is joined to a guardrail or an evaluator by one hand-off. In the menu alone: a guardrail in front takes the place of a trigger, and what starts the work is then added at the guardrail.
  inTheLine(AGENT, 'guardrail', 'Guardrail', 'guardrail', 'in', 'flow', false, 'checks what comes in'),
  inTheLine(AGENT, 'evaluator', 'Evaluator', 'evaluator', 'out', 'flow', false, 'judges what it made'),
]

/** The concept a shape runs like; undefined for a shape that was made from none. */
function likeOf(node: Made): string | undefined {
  return node.concept === undefined ? undefined : runsLike(node.concept)
}

/**
 * The family a shape runs as: its concept's own word where it has one ("AI agent" is drawn with Flow and runs
 * as an agent), else its concept's group; an AWS shape by what it is like. Undefined for a shape with no
 * concept: the table knows nothing that goes with a plain box.
 */
export function runsAs(node: Made): string | undefined {
  const like = likeOf(node)
  if (like === undefined) return undefined
  // A concept's id may be any word: the table's own rows alone are asked.
  const row = Object.hasOwn(CONCEPT_DEFAULTS, like) ? CONCEPT_DEFAULTS[like] : undefined
  return row?.as ?? conceptById(like)?.group
}

/** True for a shape that is one of `set`. */
function isOneOf(set: RunsAs, node: Made): boolean {
  const like = likeOf(node)
  if (like === undefined) return false
  if (set.concepts.includes(like)) return true
  const family = runsAs(node)
  return !set.apart.includes(like) && set.families.some((one) => one === family)
}

/** True for a shape that counts as a row's item: it runs like the row's concept, or as one of `countsToo`. */
function countsFor(row: ItemRow, node: NodeItem): boolean {
  return likeOf(node) === row.concept || isOneOf(row.countsToo, node)
}

/** Why a trigger cannot be added: the shape that leads into the host, and whether it is that trigger itself or a shape that nothing starts. */
export interface LedInto {
  shape: NodeItem
  by: 'same' | 'noWayIn'
}

/** One concept of a row's list, with why it cannot be chosen now; null while it can. */
export interface Choice {
  concept: string
  /** What the menu calls it, which is the new shape's name too. */
  says: string
  has: LedInto | null
}

/** For a row that is `alone`: the shape that a connector of the row's own way and reading joins to the shape in hand already. */
export interface InItsPlace {
  shape: NodeItem
  by: 'inItsPlace'
  way: Exclude<Way, 'round'>
  reads: LinkRole
}

/**
 * A row that makes one item, with why it is not offered: the shape that counts as the item already and how, or
 * the shape that stands in the item's place; null while the row can be taken.
 */
export interface ItemOffer {
  row: ItemRow
  has: Has | InItsPlace | null
}

/** A row that opens a list, with each of its choices. */
export interface ListOffer {
  row: ListRow
  /** True while nothing hands work into the shape: the offer stands beside it only then. */
  wanted: boolean
  choices: readonly Choice[]
}

export type Offer = ItemOffer | ListOffer

/** True for an offer that opens a list. */
export function opensList(offer: Offer): offer is ListOffer {
  return 'choices' in offer
}

/** The shapes that a connector joins to a shape one way, out of it or into it, and that a run reads as `reads`, in the document's order. */
function joinedThe(content: DiagramContent, node: NodeItem, way: InItsPlace['way'], reads: LinkRole): NodeItem[] {
  const end = way === 'in' ? 'target' : 'source'
  return neighboursOf(content, node.id)
    .filter((neighbour) => neighbour.end === end && neighbour.says.role === reads)
    .map((neighbour) => neighbour.other)
}

/** The shapes that hand work into a shape, in the document's order. */
function handingIn(content: DiagramContent, node: NodeItem): NodeItem[] {
  return joinedThe(content, node, 'in', 'flow')
}

/** For a row that is `alone`: the first shape that stands where its item would; null for every other row and while the place is free. */
function inItsPlace(content: DiagramContent, node: NodeItem, row: ItemRow): InItsPlace | null {
  const { way, reads } = row
  if (!row.alone || way === 'round' || reads === null) return null
  const [shape] = joinedThe(content, node, way, reads)
  return shape ? { shape, by: 'inItsPlace', way, reads } : null
}

/** True for a shape that starts no work and that no connector leads into: work never arrives there. */
function nothingStartsIt(content: DiagramContent, node: NodeItem): boolean {
  if (resolveNodeFactory(content, node).role === 'source') return false
  return !Object.values(content.edges).some((edge) => edge.target.nodeId === node.id)
}

/**
 * A row's list for a shape. A trigger is greyed where the same concept leads into the shape already, and where a
 * shape that nothing starts hands work into it: with a trigger added the work would start at the trigger and
 * that shape would be left with no way in.
 */
function listOffer(content: DiagramContent, node: NodeItem, row: ListRow): ListOffer {
  const leading = handingIn(content, node)
  const stranded = leading.find((other) => nothingStartsIt(content, other))
  const choices = row.opens.map((concept): Choice => {
    const same = leading.find((other) => likeOf(other) === concept)
    const has: LedInto | null = same ? { shape: same, by: 'same' } : stranded ? { shape: stranded, by: 'noWayIn' } : null
    return { concept, says: conceptById(concept)?.label ?? concept, has }
  })
  return { row, wanted: leading.length === 0, choices }
}

/**
 * The rows of what a kind of shape runs as, in the table's order, before any drawing is asked: what a button
 * that adds the shape can say of it. Empty for a zone, for a kind with no concept and for one the table has no
 * row for.
 */
export function goesWithKind(made: Made): readonly Row[] {
  if (made.kind === 'zone') return []
  return GOES_WITH.filter((row) => isOneOf(row.host, made))
}

/**
 * What goes with a shape: the rows of its kind (`goesWithKind`), each with whether the shape has the item
 * already (./hasAlready.ts) or, for a row that is `alone`, another shape in the item's place.
 */
export function offersFor(content: DiagramContent, node: NodeItem): Offer[] {
  return goesWithKind(node).map((row) =>
    'opens' in row ? listOffer(content, node, row) : { row, has: hasAlready(content, node, (other) => countsFor(row, other)) ?? inItsPlace(content, node, row) },
  )
}
