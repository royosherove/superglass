import { namesModel } from '../solid/body'
import { conceptById, DEFAULT_EDGE_STYLE, isAwsIdAway, runsLike, SHIPPED_PACKS } from './defaults'
import type { ConceptGroup } from './defaults'
import { pointInFootprint } from './geometry'
import { headFieldsSaid, saidHeads } from './headsSaid'
import type { SaidHeads } from './headsSaid'
import { newId } from './ids'
import { meaningOf } from './lineMeaning'
import { wasSort } from './shapeWas'
import { refListsTurned, STEP_REF_LISTS } from './stepFields'
import type {
  ArchDocument,
  Color,
  DiagramContent,
  EdgeFactory,
  EdgeItem,
  EdgeRef,
  EdgeStyle,
  FactoryDoc,
  ID,
  LinkRole,
  NodeFactory,
  NodeItem,
  NodeRef,
  Scenario,
  ScenarioChange,
  ScenarioStart,
  ShapeKind,
  WhatIf,
  WorkKind,
  WorkKindId,
} from './types'

/**
 * The AI factory side of the model: what the kinds of work are, what a shape and a connector do in a run when
 * nobody has said, and the small helpers everything else reads the document's factory part through
 * (docs/design/ai-factory-core.md, section 2.4). Pure: no React, no three.js, and nothing here changes the
 * document it is given.
 *
 * The numbers of a family are in the table `FAMILY_DEFAULTS`, row for row as the design has them. Where a shape
 * differs from its family is in the shape's own file, and `CONCEPT_DEFAULTS` gathers those rows: a default
 * changes in one of the two and nowhere else.
 *
 * What is worked out about a diagram is remembered for as long as its `nodes` and `edges` are the same objects:
 * the store makes new ones on every edit and never changes one once made. What a resolver returns is shared and
 * frozen, so the same question gives the same object: copy it before changing it. A shape or a connector that an
 * edit did not touch (the same object in the next version of the diagram) keeps the object it resolved to for as
 * long as the answer is the same, so a selector that returns it does not fire on every edit made elsewhere.
 */

/** Freezes a value of this file's own, all the way down, so that nothing that is shared can be changed by a caller. */
function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const part of Object.values(value)) frozen(part)
  }
  return value
}

/* -------------------------------------------------------------- kinds of work */

export const WORK_KINDS: readonly WorkKind[] = frozen([
  { id: 'request', name: 'request', color: '#45b6ff', glyph: 'message-square' },
  { id: 'event', name: 'event', color: '#ff9a3d', glyph: 'zap' },
  { id: 'signal', name: 'signal', color: '#ffd23f', glyph: 'bell-ring' },
  { id: 'task', name: 'task', color: '#2684ff', glyph: 'square-check' },
  { id: 'spec', name: 'spec', color: '#ffffff', glyph: 'file-text' },
  { id: 'change', name: 'change', color: '#1fc8b8', glyph: 'git-branch' },
  { id: 'pull-request', name: 'pull request', color: '#2fc55e', glyph: 'git-pull-request' },
  { id: 'release', name: 'release', color: '#8f7df2', glyph: 'rocket' },
  { id: 'incident', name: 'incident', color: '#ff6b63', glyph: 'siren' },
  { id: 'result', name: 'result', color: '#dfe5ee', glyph: 'file-check' },
  { id: 'lesson', name: 'lesson', color: '#b9a4ff', glyph: 'lightbulb' },
  { id: 'approval', name: 'approval request', color: '#ffb627', glyph: 'stamp' },
  { id: 'question', name: 'question', color: '#ff7eb6', glyph: 'hand' },
  { id: 'message', name: 'message', color: '#9fd8ff', glyph: 'send' },
  { id: 'model-call', name: 'model call', color: '#a66bff', glyph: 'sparkles' },
  { id: 'tool-call', name: 'tool call', color: '#8a94a6', glyph: 'wrench' },
  { id: 'context', name: 'context read', color: '#7fd6e8', glyph: 'book-open' },
  { id: 'memory', name: 'memory write', color: '#3d6dff', glyph: 'save' },
  { id: 'trace', name: 'trace', color: '#c6ccd8', glyph: 'activity' },
  { id: 'file', name: 'file', color: '#ffe58a', glyph: 'file' },
])

/* ------------------------------------------------------------------ outcomes */

export type Tone = 'good' | 'plain' | 'warn' | 'bad'

/** The standard outcome names. Any name can be an outcome; the bad ones are the only names the engine treats specially. */
export const OUTCOME_TONES: Record<string, Tone> = frozen({
  done: 'good',
  passed: 'good',
  approved: 'good',
  kept: 'good',
  allowed: 'good',
  changed: 'warn',
  objected: 'warn',
  mixed: 'warn',
  dropped: 'plain',
  skipped: 'plain',
  failed: 'bad',
  rejected: 'bad',
  denied: 'bad',
  timedOut: 'bad',
  gaveUp: 'bad',
  turnedAway: 'bad',
  crashed: 'bad',
  overBudget: 'bad',
})

/** The colour of each tone, for outcomes everywhere: connector labels, spans, badges. */
export const TONE_COLORS: Record<Tone, Color> = frozen({ good: '#2fc55e', warn: '#ffb627', plain: '#8a94a6', bad: '#ff6b63' })

/** Every name that is not a standard one is plain. */
export function outcomeTone(name: string): Tone {
  return Object.hasOwn(OUTCOME_TONES, name) ? OUTCOME_TONES[name] : 'plain'
}

/** One of the eight outcomes a hand-off never carries on by accident: failed, rejected, denied, timed out and the rest. */
export function isBadOutcome(name: string): boolean {
  return outcomeTone(name) === 'bad'
}

/* ------------------------------------------------------------------ defaults */

export const DEFAULT_NODE_FACTORY: NodeFactory = frozen({
  role: 'work',
  by: 'code',
  workers: 0,
  takes: 0,
  varies: 0,
  hours: 'always',
  holds: 0,
  patience: 0,
  gathers: 0,
  joins: false,
  outcomes: {},
  sends: 'one',
  laps: 0,
  makes: '',
  every: 0,
  cost: 0,
  costPerHour: 0,
  tokens: 0,
  fails: 0,
  resumes: false,
  flaws: 0,
  catches: 0,
  budget: 0,
  facts: {},
})

export const DEFAULT_EDGE_FACTORY: EdgeFactory = frozen({ role: 'flow', carries: '', on: '', share: 1, times: 1, parks: false, only: '' })

export const DEFAULT_FACTORY_DOC: FactoryDoc = frozen({ scenarios: [], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] })

/**
 * A document with no scenario of its own still plays: this one is always there, after the document's own. No
 * steps and no starts, so its lead is one piece of work from the first entry at the start: Build and Story play
 * that one piece of work, Simulate plays the day (docs/design/ai-factory-spec.md, 3.2).
 */
export const BUILT_IN_SCENARIOS: readonly Scenario[] = frozen([
  {
    id: 'builtin:day',
    name: 'A working day',
    about: 'Every source sends work for eight hours, starting on a Monday morning.',
    load: 'stream',
    starts: [],
    steps: [],
    changes: [],
    expects: [],
    clock: { day: 0, hour: 9, lasts: 8 * 3600, seed: 1 },
  },
])

/**
 * `builtin:one`, "One piece of work", was a built-in scenario of the first hours of the AI factory. There is one
 * built-in scenario now, and an id that comes from outside (a remembered scenario, `?scenario=`, the API) is read
 * through this: `builtin:one` as `builtin:day` (docs/design/ai-factory-spec.md, 3.2). Every other id as it is.
 */
export function scenarioIdFromOutside(id: ID): ID {
  return id === 'builtin:one' ? 'builtin:day' : id
}

/** The look a connector gets, once, when the connect tool makes it in the AI factory interface. */
export const LINK_ROLE_STYLE: Record<LinkRole, Partial<EdgeStyle>> = frozen({
  flow: { dash: 'solid', arrowEnd: 'arrow', arrowStart: 'none' },
  call: { dash: 'solid', width: 1.75, arrowEnd: 'arrow', arrowStart: 'none' },
  uses: { dash: 'dashed', arrowEnd: 'dot', arrowStart: 'none' },
  link: { dash: 'dotted', arrowEnd: 'none', arrowStart: 'none' },
})

/** The `EdgeStyle` fields a connector gets when it is made with that role. After that its look is the person's. */
export function edgeLookForRole(role: LinkRole): Partial<EdgeStyle> {
  return { ...LINK_ROLE_STYLE[role] }
}

/**
 * The same for a connector that says what it means (`means`): the look of the role, with the head of every new
 * connector at its end, and dashed where the role is dotted. Such a connector reads from its start to its end,
 * and the head shows which way; and it is drawn as two lines, which two rows of dots do not read as.
 */
export function edgeLookForRoleWithMeaning(role: LinkRole): Partial<EdgeStyle> {
  const look = LINK_ROLE_STYLE[role]
  return { ...look, arrowEnd: DEFAULT_EDGE_STYLE.arrowEnd, ...(look.dash === 'dotted' ? { dash: 'dashed' as const } : {}) }
}

/* ---------------------------------------------- the defaults by family and concept */

/** A row of the two tables: the run properties a family gives, or the ones a concept differs in, and two things more. */
export interface FactoryRow extends Partial<NodeFactory> {
  /** The kind of work a call into the shape carries when its connector does not say. */
  call?: WorkKindId
  /** Of a concept: it runs as this family and not as the one it is listed in. */
  as?: string
}

const MIN = 60
const HOUR = 3600
const DAY = 86_400

/**
 * The usual `flaws` and `catches` (docs/design/ai-factory-spec.md 3.2, the table): round numbers to start from,
 * none of them a published figure. Whoever makes the work makes flawed work now and then: a tenth of the visits
 * to an agent, a harness or an agent step. Whoever checks work catches some of what is flawed, by how closely it
 * looks: a person who reviews or approves and the scenarios the agent never saw (0.7), an agent that verifies
 * (0.6), an agent that reviews, an evaluator and tests (0.5), a pipeline (0.3), a guardrail (0.2), a merge queue
 * (0.1). Every other shape makes no flawed work and catches none. The two numbers that a whole family has are
 * written here; a shape with a number of its own says it in its file.
 */
const FLAWS_OF_A_MAKER = 0.1
const CATCHES_OF_A_CHECK = 0.5

const AGENTS: FactoryRow = { role: 'work', by: 'agent', workers: 1, takes: 10 * MIN, varies: 0.6, tokens: 60_000, cost: 0.9, flaws: FLAWS_OF_A_MAKER, call: 'task' }

/**
 * What a shape of each family does in a run (the design's "Family defaults"). `workers: 0` is "no limit"; times
 * are in seconds, money in dollars, a share is 0 to 1. A field a row does not name is as in `DEFAULT_NODE_FACTORY`.
 */
export const FAMILY_DEFAULTS: Readonly<Record<ConceptGroup, FactoryRow>> = frozen({
  Agents: AGENTS,
  Harnesses: AGENTS,
  'Agent processes': { role: 'work', by: 'agent', workers: 0, takes: 30, varies: 0.5, tokens: 4_000, cost: 0.06, call: 'task' },
  People: { role: 'work', by: 'person', workers: 1, takes: 10 * MIN, varies: 1, hours: 'office', call: 'question' },
  Channels: { role: 'work', by: 'system', workers: 0, takes: 1, varies: 0, call: 'message' },
  // What a trigger makes is its concept's to say.
  Triggers: { role: 'source', by: 'system', varies: 1, every: 30 * MIN, call: 'request' },
  Workflows: { role: 'work', by: 'code', workers: 0, takes: 5, varies: 0.2, call: 'task' },
  Models: { role: 'work', by: 'system', workers: 8, takes: 6, varies: 0.5, tokens: 4_000, cost: 0.03, call: 'model-call' },
  // How a decision can end is its concept's to say.
  Decisions: { role: 'work', by: 'code', workers: 0, takes: 0, varies: 0, call: 'request' },
  Context: { role: 'work', by: 'system', workers: 0, takes: 0.3, varies: 0.3, call: 'context' },
  Extensions: { role: 'work', by: 'system', workers: 0, takes: 2, varies: 0.5, call: 'tool-call' },
  Tools: { role: 'work', by: 'system', workers: 0, takes: 0, varies: 0, call: 'tool-call' },
  'Work and code': { role: 'work', by: 'system', workers: 0, takes: 0, varies: 0, call: 'request' },
  'CI/CD': { role: 'work', by: 'code', workers: 4, takes: 2 * MIN, varies: 0.4, call: 'request' },
  Tests: { role: 'work', by: 'code', workers: 4, takes: 3 * MIN, varies: 0.4, outcomes: { passed: 0.92, failed: 0.08 }, catches: CATCHES_OF_A_CHECK, call: 'request' },
  Environments: { role: 'work', by: 'system', workers: 0, takes: 0, varies: 0, call: 'tool-call' },
  'Access and safety': { role: 'work', by: 'system', workers: 0, takes: 0, varies: 0, call: 'tool-call' },
  Flow: { role: 'work', by: 'code', workers: 0, takes: 30, varies: 0.3, call: 'request' },
  Architecture: { role: 'work', by: 'code', workers: 0, takes: 0.2, varies: 0.3, call: 'request' },
})

/** Zones and scenery: they take no part in a run. */
const SCENERY: FactoryRow = { role: 'none' }
/**
 * A waiting place. It keeps work until whatever comes next can take it and holds it for no time of its own: the
 * time its family gives a shape that works is not a timer on a queue. A row that holds work for a time says so.
 */
const WAITS: FactoryRow = { role: 'wait', takes: 0, varies: 0 }

/** What the shapes that come as files say of their own run (`run`), by the shape's id. */
function runsOfFiles(): Record<string, FactoryRow> {
  const rows: Record<string, FactoryRow> = {}
  for (const pack of SHIPPED_PACKS) for (const shape of pack.shapes) if (shape.run) rows[shape.id] = shape.run
  return rows
}

/**
 * Where a concept differs from its family (the design's "Concepts that differ from their family"), by the
 * concept's id. Each row is what the shape's own file says of its run (builtin/<pack>/shapes/<id>.json, its
 * `run`): a row changes there and nowhere else. A concept whose file says nothing takes its family's row.
 */
export const CONCEPT_DEFAULTS: Readonly<Record<string, FactoryRow>> = frozen(runsOfFiles())

/** A shape with no concept runs as a family by its kind: a person as People, a cloud as an agent, a cylinder as a store. */
const KIND_FAMILY: Partial<Record<ShapeKind, ConceptGroup>> = { person: 'People', actor: 'People', cloud: 'Agents', cylinder: 'Context', diamond: 'Decisions' }

/**
 * The other kinds with no concept: a pipe is a waiting place; a zone, a note, a text, an image and a picture of
 * one's own (`art`: a title sign, a dropped drawing) take no part until a role or a concept says otherwise. A 3D
 * model of one's own is no picture: it runs as a plain shape does (`PLAIN_KIND`). So does the
 * picture of a shape of the pack of AWS in a copy of the app without that pack.
 */
const KIND_DEFAULTS: Partial<Record<ShapeKind, FactoryRow>> = { pipe: WAITS, zone: SCENERY, note: SCENERY, text: SCENERY, image: SCENERY, art: SCENERY }

/** Any other shape with no concept works, by code. */
const PLAIN_SHAPE: FactoryRow = { role: 'work', by: 'code', takes: 30, varies: 0.3 }

/** A kind whose shape is such a plain shape: what a shape that stands by a 3D model runs as. */
const PLAIN_KIND: ShapeKind = 'box'

/** What a shape with no concept becomes when no hand-off arrives at it and at least one leaves, as "auto" does in Basic. */
export const AUTO_SOURCE: Readonly<Pick<NodeFactory, 'role' | 'makes' | 'every'>> = frozen({ role: 'source', makes: 'task', every: 10 * MIN })

/* --------------------------------------------------------------------- facts */

/** Something said about a shape that is neither drawn nor simulated. */
export interface FactSpec {
  key: string
  label: string
  hint: string
}

const EVERY_FAMILY: readonly FactSpec[] = [
  { key: 'status', label: 'Status', hint: 'Whether it exists yet: built, planned or borrowed' },
  { key: 'notes', label: 'Notes', hint: 'Anything else worth knowing about it' },
]

const facts = (...own: FactSpec[]): readonly FactSpec[] => [...own, ...EVERY_FAMILY]

const AGENT_FACTS = facts(
  { key: 'model', label: 'Model', hint: 'The model it thinks with, when no model is drawn' },
  { key: 'harness', label: 'Harness', hint: 'The program that runs it: Claude Code, Kiro, a framework of your own' },
  { key: 'tools', label: 'Tools', hint: 'What it can call that is not drawn' },
  { key: 'memory', label: 'Memory', hint: 'What it remembers from one run to the next, and where' },
  { key: 'instructions', label: 'Instructions', hint: 'Where its standing instructions are kept: a prompt, a rules file, a skill' },
  { key: 'limits', label: 'Limits', hint: 'What stops it: turns, tokens, money or time' },
  { key: 'owner', label: 'Owner', hint: 'Who answers for what it does' },
)

const CHECK_FACTS = facts(
  { key: 'runs', label: 'Runs', hint: 'When it runs: on every push, on a pull request, every night' },
  { key: 'editable', label: 'Editable', hint: 'Can the agent it grades change it?' },
)

/**
 * The things said about a shape and not simulated, by family: the same keys everywhere they are shown (the
 * properties panel, the hover card, the outline an agent reads). Any other key is allowed. `factsFor` gives the
 * list for one shape.
 */
export const FAMILY_FACTS: Readonly<Record<ConceptGroup, readonly FactSpec[]>> = frozen({
  Agents: AGENT_FACTS,
  'Agent processes': EVERY_FAMILY,
  People: facts(
    { key: 'team', label: 'Team', hint: 'The team this person or role belongs to' },
    { key: 'rota', label: 'Rota', hint: 'When they are there: hours, shifts, on call' },
    { key: 'backup', label: 'Backup', hint: 'Who steps in when they are away' },
  ),
  Channels: EVERY_FAMILY,
  Triggers: facts(
    { key: 'source', label: 'Source', hint: 'Where it comes from: a system, an address, a topic' },
    { key: 'filter', label: 'Filter', hint: 'Which of the events count, when not all of them do' },
  ),
  Workflows: EVERY_FAMILY,
  Harnesses: AGENT_FACTS,
  Models: facts(
    { key: 'provider', label: 'Provider', hint: 'Who serves it: AWS Bedrock, OpenRouter, an endpoint of your own' },
    { key: 'context', label: 'Context window', hint: 'How much it can read at once' },
    { key: 'price', label: 'Price', hint: 'What it costs for a million tokens in and out' },
  ),
  Decisions: EVERY_FAMILY,
  Context: facts(
    { key: 'scope', label: 'Scope', hint: 'Whose it is: one session, one agent, a team, everyone' },
    { key: 'writer', label: 'Writer', hint: 'Who or what may write to it' },
    { key: 'freshness', label: 'Freshness', hint: 'How old what it holds may be' },
  ),
  Extensions: facts(
    { key: 'access', label: 'Access', hint: 'What it lets an agent reach or change' },
    { key: 'scope', label: 'Scope', hint: 'Who has it: one agent, a project, everyone' },
  ),
  Tools: EVERY_FAMILY,
  'Work and code': facts(
    { key: 'tracker', label: 'Tracker', hint: 'The system it is kept in: GitHub, Jira, Linear' },
    { key: 'owner', label: 'Owner', hint: 'The person or team it belongs to' },
  ),
  'CI/CD': CHECK_FACTS,
  Tests: CHECK_FACTS,
  Environments: facts(
    { key: 'provider', label: 'Provider', hint: 'Where it runs: a cloud account, a laptop, a sandbox service' },
    { key: 'isolation', label: 'Isolation', hint: 'What keeps it apart from the others: a container, a virtual machine, a network' },
    { key: 'image', label: 'Image', hint: 'What it starts from: a machine image, a container, a checkpoint' },
  ),
  'Access and safety': facts(
    { key: 'rule', label: 'Rule', hint: 'What it allows and what it refuses' },
    { key: 'scope', label: 'Scope', hint: 'What it covers: a folder, a tool, an agent, a tenant' },
    { key: 'holder', label: 'Holder', hint: 'Who holds the keys, or may change the rule' },
  ),
  Flow: EVERY_FAMILY,
  Architecture: EVERY_FAMILY,
})

/**
 * Concepts that have the facts of another family than the one they run as: an agent step is said things about
 * as an agent is, a human step as a piece of work is (where it is tracked and who holds it).
 */
const FACTS_AS: Readonly<Record<string, ConceptGroup>> = { 'agent-step': 'Agents', 'human-step': 'Work and code' }

/* ------------------------------------------------- what a shape is by default */

const NODE_FIELDS = Object.keys(DEFAULT_NODE_FACTORY) as Array<keyof NodeFactory>
const EDGE_FIELDS = Object.keys(DEFAULT_EDGE_FACTORY) as Array<keyof EdgeFactory>

/** The fields that are one of a few words: any other word in a file does not count as stored. */
const NODE_CHOICES: Partial<Record<keyof NodeFactory, readonly string[]>> = {
  role: ['source', 'work', 'wait', 'none'],
  by: ['agent', 'code', 'person', 'system'],
  hours: ['always', 'office', 'closed'],
  sends: ['one', 'all'],
}
const LINK_ROLES: readonly string[] = ['flow', 'call', 'uses', 'link']
const EDGE_CHOICES: Partial<Record<keyof EdgeFactory, readonly string[]>> = { role: LINK_ROLES }

/* The rules of a connector are numbered as docs/design/ai-factory-spec.md 3.2 has them (see `defaultLinkRole`). */

/** Rule 2: what is used, a unit at a time. */
const LENT: readonly string[] = ['computer', 'local-computer', 'open-factory-runner']
/** Rule 2, in a blueprint of the Open Factory Spec: a connector from a stage to one of these says who does the stage. The stage holds its worker while it works, and no work is handed over. */
const STAGE = 'open-factory-stage'
const DOES_A_STAGE: readonly string[] = ['open-factory-foreman', 'open-factory-worker']
/** In a blueprint of the Open Factory Spec: a webhook source with a connector to an automation starts nothing by itself. The automation starts the work, once. */
const WEBHOOK = 'open-factory-webhook'
const AUTOMATION = 'open-factory-automation'
/** Rule 5: what an agent does by asking: it asks a person, posts a message, calls a tool. */
const AGENT_ASKS: readonly string[] = ['ask-person', 'post-message', 'tool-call']
/** Rule 5: a person or a channel, which an agent asks or posts to. */
const ASKED: readonly string[] = ['People', 'Channels']
/** Rule 6: a model, a store, a tool, and a record or a gate in front of one. */
const CALLED: readonly string[] = ['Models', 'Context', 'Extensions']
const CALLED_CONCEPTS: readonly string[] = ['traces', 'audit-log', 'credential-vault', 'secret', 'access-policy', 'egress-gateway']

/** What a shape is before anything is stored on it: worked out once for each concept and for each kind. */
interface Standing {
  /** The concept it is known by; '' when it has none, or one that nobody knows. */
  concept: string
  /** The concept, then its family, then (with no concept) the kind, then the defaults. */
  factory: NodeFactory
  /** What a call into it carries. */
  call: WorkKindId
  facts: readonly FactSpec[]
  /** How a connector that ends here reads (rules 2, 5 and 6). */
  lent: boolean
  /** A blueprint's stage, and a shape that does one: a connector from the first to the second is a use (rule 2). */
  stage: boolean
  doesAStage: boolean
  /** A webhook source and an automation of that pack: the first only wakes the second (`startsNothing`). */
  webhook: boolean
  automation: boolean
  inbox: boolean
  agentAsks: boolean
  asked: boolean
  called: boolean
}

const byConcept = new Map<string, Standing | null>()
const byKind = new Map<ShapeKind, Standing>()

/** What the files of copied packs say of their shapes' runs, by the shape's id: laid with those shapes. */
let copiedRuns: ReadonlyMap<string, FactoryRow> = new Map()

/**
 * Lays the run rows of the shapes that copied packs bring, in place of the ones laid before, and forgets what
 * was worked out of every shape: a shape of a pack that came, went or changed is read anew, also in a diagram
 * that was read before its pack was. Answers the rows that stood, as the map that held them: laid again, the
 * very same rows stand.
 */
export function layCopiedRuns(rows: ReadonlyMap<string, FactoryRow>): ReadonlyMap<string, FactoryRow> {
  const stood = copiedRuns
  copiedRuns = rows
  byConcept.clear()
  bases = new WeakMap()
  readings = new WeakMap()
  return stood
}

function familyRow(name: string | undefined): FactoryRow | undefined {
  return name !== undefined && Object.hasOwn(FAMILY_DEFAULTS, name) ? FAMILY_DEFAULTS[name as ConceptGroup] : undefined
}

/** Copies the fields of `from` that are set onto `onto`. */
function lay<T extends object>(onto: T, from: Partial<T>, fields: ReadonlyArray<keyof T>): void {
  for (const field of fields) {
    const value = from[field]
    if (value !== undefined) onto[field] = value as T[keyof T]
  }
}

/** `like`: the concept whose rules by id it takes: itself, or for an AWS concept the concept it runs as (`aws.like`). */
function standing(concept: string, listed: string | undefined, runsAs: string | undefined, rows: ReadonlyArray<FactoryRow | undefined>, like: string = concept): Standing {
  const factory: NodeFactory = { ...DEFAULT_NODE_FACTORY }
  let call: WorkKindId = 'request'
  for (const row of rows) {
    if (!row) continue
    lay(factory, row, NODE_FIELDS)
    if (row.call) call = row.call
  }
  const oneOf = (families: readonly string[]): boolean =>
    (listed !== undefined && families.includes(listed)) || (runsAs !== undefined && families.includes(runsAs))
  const factsOf = Object.hasOwn(FACTS_AS, like) ? FACTS_AS[like] : runsAs
  return {
    concept,
    factory: Object.freeze(factory),
    call,
    facts: factsOf !== undefined && Object.hasOwn(FAMILY_FACTS, factsOf) ? FAMILY_FACTS[factsOf as ConceptGroup] : EVERY_FAMILY,
    lent: LENT.includes(like),
    stage: like === STAGE,
    doesAStage: DOES_A_STAGE.includes(like),
    webhook: like === WEBHOOK,
    automation: like === AUTOMATION,
    inbox: like === 'inbox',
    agentAsks: AGENT_ASKS.includes(like),
    asked: oneOf(ASKED),
    called: oneOf(CALLED) || CALLED_CONCEPTS.includes(like),
  }
}

/**
 * What a run takes a shape for: what it was before its drawing was turned to a notation (`was`), else what it is.
 * A notation is how a drawing is written and not what it does, so the runs, the stories and the loads of a turned
 * drawing are what they were. For every reader of a run that asks a shape for its concept.
 */
export function runsFrom(node: Pick<NodeItem, 'concept' | 'was' | 'kind'>): Pick<NodeItem, 'concept' | 'kind'> {
  const { was } = node
  if (was === undefined || node.concept === undefined) return node
  const sort = wasSort(was)
  return typeof sort === 'string' ? { concept: sort, kind: node.kind } : sort
}

function standingOf(node: Pick<NodeItem, 'concept' | 'was' | 'kind' | 'parts' | 'file'>): Standing {
  const { concept: id, kind: outline } = runsFrom(node)
  if (id) {
    let known = byConcept.get(id)
    if (known === undefined) {
      const spec = conceptById(id)
      // A concept that is like another (an AWS concept, a shape whose file says so) runs as that one: by its row
      // and by its rules by id. Its own id stays.
      const like = runsLike(id)
      const row = Object.hasOwn(CONCEPT_DEFAULTS, like) ? CONCEPT_DEFAULTS[like] : copiedRuns.get(like)
      // What a copied shape's own file says of its run stands over the row of the shape it is like.
      const own = like === id ? undefined : copiedRuns.get(id)
      // The family it is listed in, and the one it runs as: the same, but for the three concepts that say otherwise.
      const runsAs = own?.as ?? row?.as ?? spec?.group
      known = spec || row || own ? standing(id, spec?.group, runsAs, [familyRow(runsAs), row, own], like) : null
      byConcept.set(id, known)
    }
    if (known) return known
  }
  const kind = namesModel(node) || (node.kind === 'art' && isAwsIdAway(id)) ? PLAIN_KIND : outline
  let known = byKind.get(kind)
  if (!known) {
    // A file can hold any word for a kind, "constructor" included: only a row of the table's own counts.
    const family = Object.hasOwn(KIND_FAMILY, kind) ? KIND_FAMILY[kind] : undefined
    const row = family ? familyRow(family) : Object.hasOwn(KIND_DEFAULTS, kind) ? KIND_DEFAULTS[kind] : PLAIN_SHAPE
    known = standing('', family, family, [row])
    byKind.set(kind, known)
  }
  return known
}

/**
 * A stored value counts when it is of the field's type: a file can hold anything. Only the type is read here,
 * and that a number is one and not negative. What a number may be at most is the validator's to say
 * (`FACTORY_LIMITS` in validate.ts, which a file and every editor are held to): a number that is stored is passed
 * on as it is, so a share on a hand-off that is written as a weight (2 beside 1) stays one.
 */
function sound(value: unknown, like: unknown, choices: readonly string[] | undefined): boolean {
  if (value === undefined || value === null || typeof value !== typeof like) return false
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0
  if (typeof value === 'string') return !choices || choices.includes(value)
  return typeof value !== 'object' || !Array.isArray(value)
}

/** The defaults with what is stored laid over them, field by field. The defaults themselves when nothing is stored. */
function withStored<T extends object>(
  defaults: T,
  stored: Partial<T> | undefined,
  fields: ReadonlyArray<keyof T>,
  choices: Partial<Record<keyof T, readonly string[]>>,
): T {
  if (!stored || typeof stored !== 'object') return defaults
  let out: T | null = null
  for (const field of fields) {
    const value = stored[field]
    if (!sound(value, defaults[field], choices[field])) continue
    out ??= { ...defaults }
    out[field] = value as T[keyof T]
  }
  return out ? Object.freeze(out) : defaults
}

/**
 * Steps 1 to 5 of how a shape resolves: what is stored, the concept, its family, the kind, the defaults.
 * Remembered for the shape object, not for one version of the diagram: a shape that an edit elsewhere did not
 * touch is the same object in the next version, and keeps the object it resolved to.
 */
function baseOf(node: NodeItem): NodeFactory {
  const defaults = standingOf(node).factory
  if (!node.factory || typeof node.factory !== 'object') return defaults
  const print = printOfNode(node)
  const kept = bases.get(node)
  if (kept && fresh(kept, node, print)) return kept.value
  const value = withStored(defaults, node.factory, NODE_FIELDS, NODE_CHOICES)
  bases.set(node, keep(node, print, value))
  return value
}

function storedNodeRole(node: NodeItem): boolean {
  return sound(node.factory?.role, DEFAULT_NODE_FACTORY.role, NODE_CHOICES.role)
}

function storedLinkRole(edge: EdgeItem): LinkRole | undefined {
  const role = edge.factory?.role
  return sound(role, DEFAULT_EDGE_FACTORY.role, LINK_ROLES) ? role : undefined
}

/* ------------------------------------------------- what is remembered of a diagram */

/** Something worked out for a shape or a connector, with what it was worked out from, to tell when that has changed. */
interface Kept<Item extends { factory?: object }, Value> {
  item: Item
  bag: object | undefined
  copy: Record<string, unknown> | undefined
  /** The rest of what the answer depends on, as text: the concept and kind of a shape, the ends of a connector. */
  print: string
  value: Value
}

const printOfNode = (node: NodeItem): string => {
  const { concept, kind } = runsFrom(node)
  return `${concept ?? ''}|${kind}`
}
const printOfEdge = (edge: EdgeItem): string => `${edge.source.nodeId}|${edge.target.nodeId}|${edge.flow?.enabled === false ? 0 : 1}|${weightOf(edge) ?? ''}|${meaningOf(edge) ?? ''}`

/**
 * The weight a connector has in Basic, among the connectors that leave the same shape: undefined when it has none
 * (or one that is no number a weight can be). A weight of 0 is a weight: in Basic such a connector is never picked
 * beside heavier ones.
 */
function weightOf(edge: EdgeItem): number | undefined {
  const weight = edge.flow?.weight
  return typeof weight === 'number' && Number.isFinite(weight) && weight >= 0 ? weight : undefined
}

function keep<Item extends { factory?: object }, Value>(item: Item, print: string, value: Value): Kept<Item, Value> {
  return { item, bag: item.factory, copy: item.factory ? { ...item.factory } : undefined, print, value }
}

/** False when the item was changed in place since: the store never does that, a document built by hand may. */
function fresh<Item extends { factory?: object }>(kept: Kept<Item, unknown>, item: Item, print: string): boolean {
  if (kept.item !== item || kept.bag !== item.factory || kept.print !== print) return false
  const bag = item.factory as Record<string, unknown> | undefined
  if (!bag || !kept.copy) return true
  const keys = Object.keys(bag)
  if (keys.length !== Object.keys(kept.copy).length) return false
  for (const key of keys) if (bag[key] !== kept.copy[key]) return false
  return true
}

/**
 * What is stored on a shape over its defaults, and on a connector over the defaults of its role (its `print`
 * here): remembered for the object, whatever version of the diagram it is in.
 */
let bases = new WeakMap<NodeItem, Kept<NodeItem, NodeFactory>>()
const linkBags = new WeakMap<EdgeItem, Kept<EdgeItem, EdgeFactory>>()

/** What the rules about sources make of a shape, for each thing it was before them: the same object every time. */
const handedWork = new WeakMap<NodeFactory, NodeFactory>()
const startsWork = new WeakMap<NodeFactory, NodeFactory>()
const wakesOnly = new WeakMap<NodeFactory, NodeFactory>()


/** `onward` of a shape none of whose connectors is a hand-off, and of one whose hand-offs lead to more than one shape. */
const NOWHERE = 0
const SEVERAL = 2

/** One diagram as the resolvers know it. */
interface Reading {
  nodes: DiagramContent['nodes']
  edges: DiagramContent['edges']
  /** The connectors that leave each shape and those that arrive at it, in document order. */
  out: Map<ID, EdgeItem[]>
  into: Map<ID, EdgeItem[]>
  /** Steps 1 to 5 for each shape, before the rules about sources. */
  base: Map<ID, NodeFactory>
  /** What each connector is by the seven rules, and the ones being worked out (a loop). */
  roles: Map<EdgeItem, LinkRole>
  working: Set<EdgeItem>
  /**
   * For "hands no work on", what is known so far of the hand-offs that leave a shape: the shape one of them leads
   * to, `SEVERAL` once they lead to two, `NOWHERE` when none of its connectors is a hand-off. Asked once for a
   * shape and not once for every connector that arrives at it.
   */
  onward: Map<ID, ID | typeof NOWHERE | typeof SEVERAL>
  /**
   * A shape all of whose connectors were looked at but the ones straight back to the shape named here (`passed`),
   * and none of them is a hand-off: it hands no work on to any shape but that one, which is all the one that asks
   * needs. Another shape that asks has only the ones that were passed over left to look at.
   */
  noneBut: Map<ID, { but: ID; passed: readonly EdgeItem[] }>
  /** For each webhook source that was asked: whether it starts nothing by itself (`startsNothing`). Asked once for a shape and not once for each of its connectors. */
  wakes: Map<ID, boolean>
  /** A shape that stands in for the one with its id: what would it be with nothing stored? Null for the diagram as it is. */
  stand: NodeItem | null
  /** For a stand-in: the diagram it stands in, as it is. Null for the diagram itself. */
  whole: Reading | null
  /** The loops of the diagram (`loopsOf`), from the first time a stand-in asks. */
  loops: Map<ID, number> | null
  shapes: Map<ID, Kept<NodeItem, NodeFactory>>
  bare: Map<ID, Kept<NodeItem, NodeFactory>>
  links: Map<ID, Kept<EdgeItem, EdgeFactory>>
  /** The same for shape objects that are not the diagram's own (a copy with something changed), by the object. */
  others: WeakMap<NodeItem, Kept<NodeItem, NodeFactory>>
  bareOthers: WeakMap<NodeItem, Kept<NodeItem, NodeFactory>>
}

let readings = new WeakMap<object, WeakMap<object, Reading>>()

/**
 * The readings that are kept, oldest first. An undo history holds many versions of a diagram, and a reading is
 * several times the size of the list of shapes it was made from: only the latest few are worth their memory.
 */
const REMEMBERED = 24
const recent: Reading[] = []

/** Lists a connector at the two shapes it joins. */
function listAtEnds({ out, into }: Pick<Reading, 'out' | 'into'>, edge: EdgeItem): void {
  for (const [map, { nodeId }] of [[out, edge.source], [into, edge.target]] as const) {
    const list = map.get(nodeId)
    if (list) list.push(edge)
    else map.set(nodeId, [edge])
  }
}

/** A diagram as nothing but its connectors' ends have been read of it. */
function readAnew({ nodes, edges }: Pick<DiagramContent, 'nodes' | 'edges'>): Reading {
  const reading: Reading = {
    nodes,
    edges,
    out: new Map(),
    into: new Map(),
    base: new Map(),
    roles: new Map(),
    working: new Set(),
    onward: new Map(),
    noneBut: new Map(),
    wakes: new Map(),
    stand: null,
    whole: null,
    loops: null,
    shapes: new Map(),
    bare: new Map(),
    links: new Map(),
    others: new WeakMap(),
    bareOthers: new WeakMap(),
  }
  for (const edge of Object.values(edges)) listAtEnds(reading, edge)
  return reading
}

function readingOf(content: DiagramContent, anew = false): Reading {
  let byEdges = readings.get(content.nodes)
  if (!byEdges) {
    byEdges = new WeakMap()
    readings.set(content.nodes, byEdges)
  }
  let reading = anew ? undefined : byEdges.get(content.edges)
  if (!reading) {
    reading = readAnew(content)
    byEdges.set(content.edges, reading)
    recent.push(reading)
    if (recent.length > REMEMBERED) {
      const old = recent.shift() as Reading
      const kept = readings.get(old.nodes)
      if (kept?.get(old.edges) === old) kept.delete(old.edges)
    }
  }
  return reading
}

/**
 * True for a shape that does a blueprint's stage (`DOES_A_STAGE`): where a stage uses it, it is ready the moment
 * the stage takes it. Its `takes` is the time of work that is handed to it, not a time to get ready.
 */
export function readyWhenUsed(node: NodeItem): boolean {
  return standingOf(node).doesAStage
}

/** True for a concept whose units other shapes hold while they work, whatever is drawn: a connector that ends there is a use (rule 2). */
export function lentByItself(concept: string): boolean {
  return LENT.includes(runsLike(concept))
}

function isOf<Item extends { id: ID }>(items: Record<ID, Item>, item: Item): boolean {
  return Object.hasOwn(items, item.id) && items[item.id] === item
}

function shapeAt(view: Reading, id: ID): NodeItem | undefined {
  if (view.stand && view.stand.id === id) return view.stand
  return Object.hasOwn(view.nodes, id) ? view.nodes[id] : undefined
}

/**
 * True for a webhook source that has a connector to an automation, unless a person said what it is in a run: it
 * starts nothing by itself and takes no part. Its event wakes the automation, which starts the work.
 */
function startsNothing(view: Reading, node: NodeItem): boolean {
  if (!standingOf(node).webhook || storedNodeRole(node)) return false
  let wakes = view.wakes.get(node.id)
  if (wakes === undefined) {
    wakes = (view.out.get(node.id) ?? NO_EDGES).some((edge) => {
      const to = shapeAt(view, edge.target.nodeId)
      return to !== undefined && standingOf(to).automation
    })
    view.wakes.set(node.id, wakes)
  }
  return wakes
}

/** Whether a shape takes part in a run, as a connector reads it: by what is stored on it and its concept, and by `startsNothing`. */
function takesPart(view: Reading, node: NodeItem): boolean {
  return baseAt(view, node).role !== 'none' && !startsNothing(view, node)
}

function baseAt(view: Reading, node: NodeItem): NodeFactory {
  if (node === view.stand) return baseOf(node)
  let base = view.base.get(node.id)
  if (!base) {
    base = baseOf(node)
    view.base.set(node.id, base)
  }
  return base
}

/* ----------------------------------------------------- what a connector is */

/**
 * What the two ends of a connector decide by themselves: rules 2 to 4, the first case of rule 5 and rule 7
 * (docs/design/ai-factory-spec.md 3.2; rule 1, what is stored, is `storedLinkRole`'s). Null when the answer hangs
 * on whether the shape at the end hands work on: the second and the third case of rule 5, and rule 6.
 *
 * Rule 2: a computer is read before "data flow off": a use made in AI factory has its data flow turned off for
 * Basic's sake (`connectDefaults`) and stays a use. A connector to a computer where either end takes no part in a
 * run stays a relation, by rule 4. A connector from a blueprint's stage to its foreman or worker is a use too:
 * whatever else leads into a worker (an automation, another worker) hands work to it. A webhook source that has
 * a connector to an automation takes no part (`startsNothing`), so each of its connectors is a relation.
 *
 * Rule 5: "it ends at an inbox" is a call whatever the inbox hands on (it passes the call on to whoever serves
 * it). What an agent does by asking (it asks a person, posts a message, calls a tool) and "it starts at a shape
 * worked by an agent and ends at a person or a channel" are calls only when the shape at the end hands no work
 * on, as rule 6 has it: agent, then a reviewer, then merge, is a line of hand-offs, and so is planning, then a
 * tool call, then an evaluator, drawn as a line inside an agent (the lead's addendum 19: a line that is drawn is
 * not broken).
 *
 * Before any of them: a connector from a shape to itself is a relation. Nothing travels round a loop in a run
 * until somebody stores what it is. And a connector that says what it means (`EdgeItem.means`) is a relation,
 * whatever stands at its ends: the word says something of its two shapes, and nothing travels along it.
 */
function byItsEnds(view: Reading, edge: EdgeItem): LinkRole | null {
  if (edge.source.nodeId === edge.target.nodeId) return 'link'
  if (meaningOf(edge) !== undefined) return 'link'
  const from = shapeAt(view, edge.source.nodeId)
  const to = shapeAt(view, edge.target.nodeId)
  if (!from || !to) return 'link'
  const starts = baseAt(view, from)
  const takePart = takesPart(view, from) && takesPart(view, to)
  const end = standingOf(to)
  if (takePart && (end.lent || (end.doesAStage && standingOf(from).stage))) return 'uses'
  if (edge.flow?.enabled === false || !takePart) return 'link'
  if (end.inbox) return 'call'
  return (starts.by === 'agent' && (end.agentAsks || end.asked)) || end.called ? null : 'flow'
}

const NO_EDGES: readonly EdgeItem[] = []

/** A connector whose role hangs on whether the shape at its end hands work on, while that shape's connectors are looked at. */
interface Asking {
  edge: EdgeItem
  /** The shape at its end. */
  at: ID
  /** The shape that asks: a connector straight back to it is its answer. Null for a connector from a shape to itself. */
  asker: ID | null
  /** The connectors that leave the shape and are still to be looked at (`leftToLookAt`). */
  outs: readonly EdgeItem[]
  next: number
  /** The connectors straight back to the asker, which were passed over: what was looked at is then not all that leaves the shape. */
  passed: EdgeItem[] | null
}

/**
 * Whether a shape hands work on to any shape but the one that asks, as far as that is known: null when its
 * connectors have to be looked at. (With no asker: whether it hands work on at all.)
 */
function handsOn(view: Reading, at: ID, asker: ID | null): boolean | null {
  const known = view.onward.get(at)
  if (known === NOWHERE) return false
  if (known !== undefined && (known === SEVERAL || known !== asker)) return true
  return asker !== null && view.noneBut.get(at)?.but === asker ? false : null
}

/**
 * The connectors that leave a shape and are still to be looked at for the one that asks: all of them, or, where
 * all but the ones straight back to an earlier asker are known to be no hand-off, those few. So a hub with a
 * connector each way to every shape around it is looked at once, and not once for each of them.
 */
function leftToLookAt(view: Reading, at: ID, asker: ID | null): readonly EdgeItem[] {
  const rest = view.noneBut.get(at)
  return rest && rest.but !== asker ? rest.passed : (view.out.get(at) ?? NO_EDGES)
}

/** Nothing that was looked at is a hand-off: remembered for the shape, with what was passed over if anything was. */
function noteNoHandOff(view: Reading, at: ID, asker: ID | null, passed: readonly EdgeItem[] | null): void {
  if (passed && asker !== null) view.noneBut.set(at, { but: asker, passed })
  else view.onward.set(at, NOWHERE)
}

/** A hand-off leads from one shape to another: remembered for the shape it leaves. */
function noteHandOff(view: Reading, from: ID, to: ID): void {
  const known = view.onward.get(from)
  if (known === undefined || known === NOWHERE) view.onward.set(from, to)
  else if (known !== SEVERAL && known !== to) view.onward.set(from, SEVERAL)
}

/**
 * What a connector is by the seven rules. Rules 5 and 6 ask whether the shape at the end hands work on, which
 * asks for the roles of that shape's own connectors, and so on down a line of stores: worked through with a stack
 * of its own, so that a line of ten thousand does not run out of call stack.
 *
 * "Hands no work on" means "to any shape but the one that asks" (the lead's addendum 1 to the specification): a
 * connector that leads straight back to the shape the asking connector leaves is its answer, not work handed on,
 * and is passed over. So with a user and an agent, or an agent and a model, and a connector each way, the agent
 * asks the user, or calls the model, and the work stays with the agent; the user is still where work starts. (A
 * connector from a shape to itself is not asked about here: with no role stored it is a relation by its ends,
 * `byItsEnds`. One that is stored as a hand-off is work its shape hands on, to itself.)
 *
 * On a loop, a connector whose role is still being worked out counts as a hand-off. What is found out about a
 * shape is remembered for the shape (`onward`, `noneBut`) as well as for the connector, so a hub with a thousand
 * connectors in and a thousand out is looked at once and not a thousand times.
 */
function ruleAt(view: Reading, edge: EdgeItem): LinkRole {
  const known = view.roles.get(edge)
  if (known) return known
  // Nothing is being worked out between two questions: what an error left behind must not read as a loop.
  if (view.working.size > 0) view.working.clear()
  const own = isOf(view.edges, edge)
  const stack: Asking[] = []
  const settle = (of: EdgeItem, role: LinkRole): LinkRole => {
    // A connector that is not the diagram's own (one about to be made) is not remembered.
    if (own || of !== edge) view.roles.set(of, role)
    return role
  }
  const begin = (of: EdgeItem): LinkRole | null => {
    const role = byItsEnds(view, of)
    if (role) return settle(of, role)
    const at = of.target.nodeId
    const asker = of.source.nodeId === at ? null : of.source.nodeId
    const sure = handsOn(view, at, asker) ?? knownOf(view, at, asker)
    if (sure !== null) return settle(of, sure ? 'flow' : 'call')
    stack.push({ edge: of, at, asker, outs: leftToLookAt(view, at, asker), next: 0, passed: null })
    view.working.add(of)
    return null
  }
  let role = begin(edge)
  while (stack.length > 0) {
    const top = stack[stack.length - 1]
    // What a connector further down found out about this shape may answer already.
    let on = handsOn(view, top.at, top.asker)
    let deeper = false
    while (on === null && top.next < top.outs.length) {
      const out = top.outs[top.next]
      if (out.target.nodeId === top.asker) {
        // Straight back to the shape that asks: its answer, not work handed on.
        if (top.passed) top.passed.push(out)
        else top.passed = [out]
        top.next++
        continue
      }
      let is: LinkRole | null | undefined = storedLinkRole(out) ?? view.roles.get(out)
      if (is === undefined) {
        if (view.working.has(out)) {
          // A loop: it counts as a hand-off for this connector, and is not remembered for the shape until it is settled.
          on = true
          break
        }
        is = begin(out)
        if (is === null) {
          deeper = true
          break
        }
      }
      if (is === 'flow') {
        noteHandOff(view, top.at, out.target.nodeId)
        on = true
        break
      }
      top.next++
    }
    if (deeper) continue
    stack.pop()
    view.working.delete(top.edge)
    if (on === null) {
      // Every connector that leaves the shape was looked at, but the ones straight back, and none of them is a hand-off.
      noteNoHandOff(view, top.at, top.asker, top.passed)
      on = false
    }
    role = settle(top.edge, on ? 'flow' : 'call')
  }
  return role ?? 'flow'
}

/** What a connector is in a run: by what is stored on it, else by the rules. */
const roleIn = (view: Reading, edge: EdgeItem): LinkRole => storedLinkRole(edge) ?? ruleAt(view, edge)

/** Whether one of these connectors is a hand-off. */
function anyHandOff(view: Reading, edges: readonly EdgeItem[] | undefined): boolean {
  if (edges) for (const edge of edges) if (roleIn(view, edge) === 'flow') return true
  return false
}

/**
 * The loops of a diagram: for each shape from which connectors lead to another shape and back, a number that the
 * shapes on a loop with it share. Worked out once for a diagram, with a stack of its own (the strongly connected
 * parts of the drawing, as Tarjan finds them).
 */
function loopsOf(view: Reading): Map<ID, number> {
  if (view.loops) return view.loops
  const loops = new Map<ID, number>()
  const found = new Map<ID, number>()
  const least = new Map<ID, number>()
  const open: ID[] = []
  const isOpen = new Set<ID>()
  const walk: Array<{ id: ID; outs: readonly EdgeItem[]; next: number }> = []
  const enter = (id: ID): void => {
    least.set(id, found.size)
    found.set(id, found.size)
    open.push(id)
    isOpen.add(id)
    walk.push({ id, outs: view.out.get(id) ?? NO_EDGES, next: 0 })
  }
  for (const start of view.out.keys()) {
    if (found.has(start)) continue
    enter(start)
    while (walk.length > 0) {
      const top = walk[walk.length - 1]
      if (top.next < top.outs.length) {
        const to = top.outs[top.next++].target.nodeId
        const seen = found.get(to)
        if (seen === undefined) enter(to)
        else if (isOpen.has(to)) least.set(top.id, Math.min(least.get(top.id) as number, seen))
        continue
      }
      walk.pop()
      const reached = least.get(top.id) as number
      const before = walk[walk.length - 1]
      if (before) least.set(before.id, Math.min(least.get(before.id) as number, reached))
      if (reached !== found.get(top.id)) continue
      // Nothing leads from here to a shape found earlier: the shapes found since are on a loop with this one, if any are.
      const alone = open[open.length - 1] === top.id
      for (;;) {
        const id = open.pop() as ID
        isOpen.delete(id)
        if (!alone) loops.set(id, reached)
        if (id === top.id) break
      }
    }
  }
  view.loops = loops
  return loops
}

/**
 * Whether a shape hands work on to any shape but the one that asks, in a diagram that nothing is being worked out
 * for: what is known of it, else its connectors are looked at, and the answer is remembered.
 */
function handsOnBeyond(view: Reading, at: ID, asker: ID | null): boolean {
  const sure = handsOn(view, at, asker)
  if (sure !== null) return sure
  let passed: EdgeItem[] | null = null
  for (const out of leftToLookAt(view, at, asker)) {
    if (out.target.nodeId === asker) {
      if (passed) passed.push(out)
      else passed = [out]
    } else if (roleIn(view, out) === 'flow') {
      noteHandOff(view, at, out.target.nodeId)
      return true
    }
  }
  noteNoHandOff(view, at, asker, passed)
  return false
}

/**
 * For a shape that stands in for another: what the diagram itself knows of whether the shape at `at` hands work
 * on to any shape but the one that asks. Connectors lead from the stand-in to every shape this is asked of, so a
 * shape that is not on a loop with it cannot be led back to it, and nothing that is asked about that shape or
 * beyond it is otherwise than in the diagram: a line of ten thousand stores is walked once for the diagram and
 * not once for each stand-in. Null for the stand-in itself and for a shape on a loop with it, which the view
 * finds out for itself.
 */
function knownOf(view: Reading, at: ID, asker: ID | null): boolean | null {
  const whole = view.whole
  if (!whole || !view.stand || at === view.stand.id) return null
  const loops = loopsOf(whole)
  const loop = loops.get(at)
  if (loop !== undefined && loop === loops.get(view.stand.id)) return null
  return handsOnBeyond(whole, at, asker)
}

/**
 * The rules about sources that one diagram can answer, so that nobody has to say where work starts:
 * a shape with no concept that no hand-off arrives at and at least one leaves is a source; a shape that is a
 * source by default and that a hand-off arrives at does the work it is handed and sends none of its own; a
 * webhook source that has a connector to an automation takes no part (`startsNothing`).
 * A role that is stored is what the person said, and stays. What a rule makes of a shape is one object for
 * each thing the shape was before it, so the answer is the same object from one version of the diagram to the next.
 */
function withSources(view: Reading, node: NodeItem, base: NodeFactory): NodeFactory {
  if (base.role === 'none' || storedNodeRole(node)) return base
  if (startsNothing(view, node)) {
    let quiet = wakesOnly.get(base)
    if (!quiet) {
      quiet = Object.freeze({ ...base, role: 'none' as const })
      wakesOnly.set(base, quiet)
    }
    return quiet
  }
  if (base.role === 'source') {
    if (!anyHandOff(view, view.into.get(node.id))) return base
    let works = handedWork.get(base)
    if (!works) {
      works = Object.freeze({ ...base, role: 'work' as const })
      handedWork.set(base, works)
    }
    return works
  }
  if (standingOf(node).concept !== '') return base
  if (anyHandOff(view, view.into.get(node.id)) || !anyHandOff(view, view.out.get(node.id))) return base
  let source = startsWork.get(base)
  if (!source) {
    // What is stored on the shape is in `base` already, and `base` is the shape's own object when anything is.
    const bag = node.factory
    source = Object.freeze({
      ...base,
      role: AUTO_SOURCE.role,
      makes: sound(bag?.makes, '', undefined) ? base.makes : AUTO_SOURCE.makes,
      every: sound(bag?.every, 0, undefined) ? base.every : AUTO_SOURCE.every,
    })
    startsWork.set(base, source)
  }
  return source
}

/** What a connector reads of a shape, besides its concept and kind: whether it takes part in a run, and whether an agent works there. */
function sameToConnectors(a: NodeFactory, b: NodeFactory): boolean {
  return (a.role === 'none') === (b.role === 'none') && (a.by === 'agent') === (b.by === 'agent')
}

/**
 * Whether a stand-in is to its own connectors what the shape in its place is: each of them reads the same by its
 * two ends. Only the ends of the stand-in's own connectors can tell the two apart, so every connector of the
 * diagram is then what it was.
 */
function readsTheSame(view: Reading, whole: Reading, id: ID): boolean {
  for (const edges of [whole.out.get(id), whole.into.get(id)]) {
    if (edges) for (const edge of edges) if (byItsEnds(view, edge) !== byItsEnds(whole, edge)) return false
  }
  return true
}

/**
 * A shape object that is not the diagram's own, answered as if it stood in the place of the shape with its id.
 * Where it is to the connectors what that shape is (or no connector names it), every connector is what it was,
 * and what is known of the diagram answers: so asking what each of ten thousand shapes would be with nothing
 * stored does not work the connectors out ten thousand times, in a line or round a loop. Otherwise its own
 * connectors are worked out for it alone, and those of the shapes on a loop with it; of every other shape the
 * diagram's answer holds (`knownOf`).
 */
function standingIn(reading: Reading, node: NodeItem): NodeFactory {
  const base = baseOf(node)
  const own = Object.hasOwn(reading.nodes, node.id) ? reading.nodes[node.id] : undefined
  const asItIs = own
    ? printOfNode(own) === printOfNode(node) && sameToConnectors(baseAt(reading, own), base)
    : !reading.out.has(node.id) && !reading.into.has(node.id)
  if (asItIs) return withSources(reading, node, base)
  const view: Reading = { ...reading, stand: node, whole: reading, roles: new Map(), working: new Set(), onward: new Map(), noneBut: new Map(), wakes: new Map() }
  // A doer or a concept that no connector of its own reads otherwise (a store an agent works, among stores).
  return withSources(readsTheSame(view, reading, node.id) ? reading : view, node, base)
}

/* ----------------------------------------------------------------- resolvers */

/**
 * What a shape does in a run, first match for each field: what is stored on it, its concept, its concept's
 * family, with no concept its kind, the defaults. Then the two rules about sources that one diagram can answer.
 *
 * The third rule (a main diagram with no source at all: the first shape in reading order that no hand-off
 * arrives at stands in as one) is not here but in the engine's `readFactory`, which knows which diagram is the
 * main one and the reading order. So for that one shape this says 'work' where a run has a source: a view that
 * shows what a run does reads the graph (`FactoryGraph.stations`, `entries`, and its `noSource` warning), with
 * `AUTO_SOURCE` for what the stand-in sends.
 *
 * `node` is usually a shape of `content`; one that is not (a copy with something changed) is answered as if it
 * stood in the place of the shape with its id.
 */
export function resolveNodeFactory(content: DiagramContent, node: NodeItem): NodeFactory {
  let reading = readingOf(content)
  const print = printOfNode(node)
  if (!isOf(reading.nodes, node)) {
    const guest = reading.others.get(node)
    if (guest && fresh(guest, node, print)) return guest.value
    const answer = standingIn(reading, node)
    reading.others.set(node, keep(node, print, answer))
    return answer
  }
  const kept = reading.shapes.get(node.id)
  if (kept) {
    if (fresh(kept, node, print)) return kept.value
    reading = readingOf(content, true)
  }
  const value = withSources(reading, node, baseAt(reading, node))
  reading.shapes.set(node.id, keep(node, print, value))
  return value
}

/** What the shape would resolve to with nothing stored on it: tells a default from a number somebody set. */
export function nodeFactoryDefaults(content: DiagramContent, node: NodeItem): NodeFactory {
  if (node.factory === undefined) return resolveNodeFactory(content, node)
  const reading = readingOf(content)
  const own = isOf(reading.nodes, node)
  const print = printOfNode(node)
  const kept = own ? reading.bare.get(node.id) : reading.bareOthers.get(node)
  if (kept && fresh(kept, node, print)) return kept.value
  const bare: NodeItem = { ...node }
  delete bare.factory
  const value = standingIn(reading, bare)
  if (own) reading.bare.set(node.id, keep(node, print, value))
  else reading.bareOthers.set(node, keep(node, print, value))
  return value
}

/** The part that a shape made as this concept takes in a run with nothing stored on it and no connector read. */
export function usualRole(concept: string): NodeFactory['role'] {
  return standingOf({ concept, kind: PLAIN_KIND }).factory.role
}

/** The kind of work a call into this shape carries when its connector does not say. */
export function callKind(_content: DiagramContent, node: NodeItem): WorkKindId {
  return standingOf(node).call
}

/** The things to say about this shape: its family's facts (for an agent step, an agent's), then the two every shape has. */
export function factsFor(node: NodeItem): readonly FactSpec[] {
  return standingOf(node).facts
}

/**
 * What a connector is in a run when nobody has said: the seven rules of docs/design/ai-factory-spec.md 3.2, first
 * match wins.
 *
 * 1. A role is stored (`edge.factory.role`). That one is `resolveEdgeFactory`'s to read: this function answers
 *    what the drawing gives with nothing stored on the connector it is asked about ("the usual").
 * 2. Both ends take part in a run and it ends at a `computer` or a `local-computer`: uses.
 * 3. Its data flow was turned off (`edge.flow.enabled === false`): a relation.
 * 4. Either end takes no part in a run: a relation.
 * 5. It ends at an `inbox`; or it starts at a shape worked by an agent and ends at `ask-person`, `post-message`
 *    or `tool-call`; or it starts at a shape worked by an agent and ends at a person or a channel that hands no
 *    work on: a call.
 * 6. It ends at a model, a store, a tool, a record or a gate in front of one that hands no work on: a call.
 * 7. Otherwise: a hand-off.
 *
 * In rules 5 and 6 "hands no work on" means "to any shape but the one that asks": a connector that leads
 * straight back to the shape this one leaves is its answer (the lead's addendum 1; `ruleAt`). What is stored on
 * the other connectors counts: "hands no work on" reads each connector that leads on as it is in a run.
 *
 * Rule 5's second case is held to the same condition (the lead's addendum 19): where the `ask-person`,
 * `post-message` or `tool-call` it ends at hands work on to another shape, that shape is a step of a line and the
 * connector is a hand-off. So a line that is drawn through a tool call inside an agent (planning, tool call,
 * evaluator, hand-off, artifact) runs as it is drawn, with nothing stored.
 */
export function defaultLinkRole(content: DiagramContent, edge: EdgeItem): LinkRole {
  return ruleAt(readingOf(content), edge)
}

/**
 * What `defaultLinkRole` answers, with the rule that read it: `itself` (a connector from a shape to itself),
 * `means` (a connector that says what it means),
 * `lent` (rule 2), `flowOff` (rule 3), `noPart` (rule 4), the three cases of rule 5 (`inbox`; `asksStep`, a step
 * by which an agent asks; `asked`, a person or a channel that an agent asks), `called` (rule 6) and `handsOn`
 * (rule 7, and rules 5 and 6 where the shape at the end hands work on).
 */
export function linkRoleByRule(content: DiagramContent, edge: EdgeItem): { role: LinkRole; rule: 'itself' | 'means' | 'lent' | 'flowOff' | 'noPart' | 'inbox' | 'asksStep' | 'asked' | 'called' | 'handsOn' } {
  const view = readingOf(content)
  const role = ruleAt(view, edge)
  if (role === 'flow') return { role, rule: 'handsOn' }
  if (role === 'uses') return { role, rule: 'lent' }
  if (role === 'link') return { role, rule: edge.source.nodeId === edge.target.nodeId ? 'itself' : meaningOf(edge) !== undefined ? 'means' : edge.flow?.enabled === false ? 'flowOff' : 'noPart' }
  const from = shapeAt(view, edge.source.nodeId)
  const to = shapeAt(view, edge.target.nodeId)
  const end = to && standingOf(to)
  const byAgent = from !== undefined && baseAt(view, from).by === 'agent'
  return { role, rule: end?.inbox ? 'inbox' : byAgent && end?.agentAsks ? 'asksStep' : byAgent && end?.asked ? 'asked' : 'called' }
}

const EDGE_DEFAULTS: Record<LinkRole, EdgeFactory> = frozen({
  flow: DEFAULT_EDGE_FACTORY,
  call: { ...DEFAULT_EDGE_FACTORY, role: 'call' },
  uses: { ...DEFAULT_EDGE_FACTORY, role: 'uses' },
  link: { ...DEFAULT_EDGE_FACTORY, role: 'link' },
})

/**
 * What a connector is in a run: what is stored on it, else the defaults, with the role chosen by `defaultLinkRole`.
 * A hand-off with no share stored takes the weight the connector has in Basic, when it has one
 * (docs/design/ai-factory-spec.md 3.2, correction c; 2.10): a drawing made before AI factory splits its work as
 * its packets were split. A share is a weight among the hand-offs for the same outcome, so 0.3 beside 0.7 and 3
 * beside 7 say the same, and a weight of 0 is a share of 0: a way that chance never takes beside heavier ones, as
 * in Basic. A call makes no such choice and never takes the weight.
 */
export function resolveEdgeFactory(content: DiagramContent, edge: EdgeItem): EdgeFactory {
  let reading = readingOf(content)
  const own = isOf(reading.edges, edge)
  const print = printOfEdge(edge)
  if (own) {
    const kept = reading.links.get(edge.id)
    if (kept) {
      if (fresh(kept, edge, print)) return kept.value
      reading = readingOf(content, true)
    }
  }
  const value = withBag(edge, roleIn(reading, edge))
  if (own) reading.links.set(edge.id, keep(edge, print, value))
  return value
}

/**
 * The defaults of a role with what is stored on the connector laid over them, and for a hand-off with no share
 * stored the weight it has in Basic: the same object for as long as the connector, its role and its weight are
 * the same.
 */
function withBag(edge: EdgeItem, role: LinkRole): EdgeFactory {
  const defaults = EDGE_DEFAULTS[role]
  const bag = edge.factory && typeof edge.factory === 'object' ? edge.factory : undefined
  const weight = role === 'flow' && !sound(bag?.share, defaults.share, undefined) ? weightOf(edge) : undefined
  if (!bag && weight === undefined) return defaults
  const print = weight === undefined ? role : `${role}|${weight}`
  const kept = linkBags.get(edge)
  if (kept && fresh(kept, edge, print)) return kept.value
  let value = bag ? withStored(defaults, bag, EDGE_FIELDS, EDGE_CHOICES) : defaults
  if (weight !== undefined) value = Object.freeze({ ...value, share: weight })
  linkBags.set(edge, keep(edge, print, value))
  return value
}

/* -------------------------------------------------------------- the document */

const patched = new WeakMap<FactoryDoc, FactoryDoc>()

/** The AI factory part of a document, whole: what the document has, the defaults for the rest. */
export function factoryOf(doc: ArchDocument): FactoryDoc {
  const own = doc.factory
  if (!own) return DEFAULT_FACTORY_DOC
  if (Array.isArray(own.scenarios) && Array.isArray(own.kinds) && Array.isArray(own.kept) && own.office) return own
  let whole = patched.get(own)
  // A part that was given a list in place since (as `applyOps` does) is read again.
  if (
    !whole ||
    (Array.isArray(own.scenarios) && whole.scenarios !== own.scenarios) ||
    (Array.isArray(own.kinds) && whole.kinds !== own.kinds) ||
    (Array.isArray(own.kept) && whole.kept !== own.kept) ||
    (own.office && whole.office !== own.office)
  ) {
    whole = {
      scenarios: Array.isArray(own.scenarios) ? own.scenarios : [],
      kinds: Array.isArray(own.kinds) ? own.kinds : [],
      office: own.office ?? DEFAULT_FACTORY_DOC.office,
      kept: Array.isArray(own.kept) ? own.kept : [],
    }
    patched.set(own, whole)
  }
  return whole
}

/**
 * What a list of the document's held when it was read, to tell when it holds something else: the store's lists
 * are frozen and never do, but a document made by hand, and one that `applyOps` is at work on, sets, adds and
 * takes out entries in the same list. Null for a list that cannot change.
 */
function heldBy<T>(own: readonly T[]): readonly T[] | null {
  return Object.isFrozen(own) ? null : [...own]
}

function holdsStill<T>(held: readonly T[] | null, own: readonly T[]): boolean {
  if (!held) return true
  if (held.length !== own.length) return false
  for (let i = 0; i < own.length; i++) if (held[i] !== own[i]) return false
  return true
}

const scenarioLists = new WeakMap<readonly Scenario[], { held: readonly Scenario[] | null; all: readonly Scenario[] }>()

/** The document's scenarios, then the built-in ones. The same list for as long as the document's own holds the same scenarios. */
export function scenariosOf(doc: ArchDocument): readonly Scenario[] {
  const own = factoryOf(doc).scenarios
  if (own.length === 0) return BUILT_IN_SCENARIOS
  let list = scenarioLists.get(own)
  if (!list || !holdsStill(list.held, own)) {
    list = { held: heldBy(own), all: Object.freeze([...own, ...BUILT_IN_SCENARIOS]) }
    scenarioLists.set(own, list)
  }
  return list.all
}

interface KindList {
  /** The document's list as it was read and the id each entry had, for a list or an entry that can change; null when neither can. */
  held: readonly WorkKind[] | null
  ids: readonly unknown[]
  all: readonly WorkKind[]
  byId: Map<WorkKindId, WorkKind>
}

const BUILT_IN_KINDS: KindList = { held: null, ids: [], all: WORK_KINDS, byId: new Map(WORK_KINDS.map((kind) => [kind.id, kind])) }
const kindLists = new WeakMap<readonly WorkKind[], KindList>()

/** A file can hold anything: an entry that is not a kind has no id. */
function idOfKind(entry: unknown): unknown {
  return typeof entry === 'object' && entry !== null ? (entry as { id?: unknown }).id : undefined
}

function kindListOf(doc: ArchDocument): KindList {
  const own = factoryOf(doc).kinds
  if (own.length === 0) return BUILT_IN_KINDS
  let list = kindLists.get(own)
  if (list && list.held) {
    // The same entries, each with the id it had: a kind that was replaced, renamed or given another id in place is read again.
    const ids = list.ids
    if (!holdsStill(list.held, own) || own.some((entry, i) => idOfKind(entry) !== ids[i])) list = undefined
  }
  if (!list) {
    const byId = new Map<WorkKindId, WorkKind>()
    // An entry that is not a kind is passed over.
    for (const kind of own) if (kind && typeof kind.id === 'string' && !byId.has(kind.id)) byId.set(kind.id, kind)
    const mine = [...byId.values()]
    for (const kind of WORK_KINDS) if (!byId.has(kind.id)) byId.set(kind.id, kind)
    const sealed = Object.isFrozen(own) && own.every((entry) => Object.isFrozen(entry))
    list = {
      held: sealed ? null : [...own],
      ids: sealed ? [] : own.map(idOfKind),
      all: Object.freeze([...mine, ...WORK_KINDS.filter((kind) => byId.get(kind.id) === kind)]),
      byId,
    }
    kindLists.set(own, list)
  }
  return list
}

/** The document's own kinds of work, then the built-in ones. A kind of the document's with a built-in id replaces it. */
export function kindsOf(doc: ArchDocument): readonly WorkKind[] {
  return kindListOf(doc).all
}

/** Never undefined: an id nobody knows reads as a task. */
export function workKind(doc: ArchDocument, id: WorkKindId): WorkKind {
  const { byId } = kindListOf(doc)
  return byId.get(id) ?? byId.get('task') ?? WORK_KINDS[3]
}

const zoneLists = new WeakMap<object, NodeItem[]>()

/** The smallest zone on the shape's layer that holds its centre (for a zone: the smallest larger one), or null when it stands in none. */
export function zoneOfNode(content: DiagramContent, node: NodeItem): NodeItem | null {
  let zones = zoneLists.get(content.nodes)
  if (!zones) {
    zones = Object.values(content.nodes).filter((other) => other.kind === 'zone')
    zoneLists.set(content.nodes, zones)
  }
  // A zone stands only in a larger one: two zones that cover each other's centre must not each stand in the other.
  const atLeast = node.kind === 'zone' ? node.size.width * node.size.depth : -1
  let best: NodeItem | null = null
  let bestArea = Infinity
  for (const zone of zones) {
    if (zone.id === node.id || zone.layerId !== node.layerId) continue
    const area = zone.size.width * zone.size.depth
    if (area < bestArea && area > atLeast && pointInFootprint(zone, node.position)) {
      best = zone
      bestArea = area
    }
  }
  return best
}

/** A copy that shares nothing with what it was made from: a scenario is plain data. */
function copyOf<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * A new scenario with an id of its own: one piece of work, no steps, a Monday morning. It shares nothing with
 * `input`. Its what-ifs come with it, each with the id it had; a scenario that has none has no list of them.
 */
export function createScenario(input: Partial<Omit<Scenario, 'id'>> = {}): Scenario {
  const scenario: Scenario = {
    id: newId('s'),
    name: input.name ?? 'Scenario',
    about: input.about ?? '',
    load: input.load ?? 'one',
    starts: input.starts ? copyOf(input.starts) : [],
    steps: input.steps ? copyOf(input.steps) : [],
    changes: input.changes ? copyOf(input.changes) : [],
    expects: input.expects ? copyOf(input.expects) : [],
    clock: input.clock ? { ...input.clock } : { day: 0, hour: 9, lasts: 0, seed: 1 },
  }
  if (Array.isArray(input.whatIfs) && input.whatIfs.length > 0) scenario.whatIfs = copyOf(input.whatIfs)
  return scenario
}

const NO_WHAT_IFS: readonly WhatIf[] = []

/**
 * The factory part without anything that named shapes or connectors that are gone from one diagram (`diagram`:
 * null for the main one): hops, starts, changes and expectations that pointed at them go, and so do the changes
 * of every what-if; a step that loses its last hop keeps its caption and a what-if that loses its last change
 * keeps its name, so words a person wrote are never deleted behind their back. With its last hop a step loses
 * `startsAgain`, which only a step that travels says.
 */
export function withoutRefs(factory: FactoryDoc, gone: { nodes: Set<ID>; edges: Set<ID>; diagram: ID | null }): FactoryDoc {
  const here = (diagram: ID | undefined): boolean => (diagram ?? null) === gone.diagram
  return withoutRefsWhere(factory, { shape: (ref) => here(ref.diagram) && gone.nodes.has(ref.node), link: (ref) => here(ref.diagram) && gone.edges.has(ref.edge) })
}

/** `withoutRefs` for things that are gone from any number of diagrams: asked of each shape and each connector that is named. */
export function withoutRefsWhere(factory: FactoryDoc, gone: { shape: (ref: NodeRef) => boolean; link: (ref: EdgeRef) => boolean }): FactoryDoc {
  const nodeGone = (ref: NodeRef | undefined): boolean => !!ref && gone.shape(ref)
  const edgeGone = gone.link
  const stays = (change: ScenarioChange): boolean => {
    const target = change.target
    if ('node' in target) return !nodeGone(target)
    if ('edge' in target) return !edgeGone(target)
    return true
  }
  let touched = false
  const scenarios = factory.scenarios.map((scenario) => {
    const starts = scenario.starts.filter((start) => !nodeGone(start.at))
    const steps = scenario.steps.map((step) => {
      const hops = step.hops.filter((hop) => !edgeGone(hop))
      const at = nodeGone(step.at) ? undefined : step.at
      // What is gone leaves every list of a step that names shapes or connectors; a list that loses its last entry goes with it.
      const lists = refListsTurned(step, { shape: (ref) => (nodeGone(ref) ? null : ref), link: (ref) => (edgeGone(ref) ? null : ref) })
      if (hops.length === step.hops.length && at === step.at && Object.keys(lists).length === 0) return step
      const next = { ...step, ...lists, hops }
      // A step that loses its last hop leaves no shape: it no longer says that the work starts again there.
      if (hops.length === 0) delete next.startsAgain
      if (at === undefined) delete next.at
      for (const field of STEP_REF_LISTS) if (lists[field]?.length === 0) delete next[field]
      return next
    })
    const changes = scenario.changes.filter(stays)
    const expects = scenario.expects.filter((check) => !nodeGone(check.at))
    // A what-if that names nothing that is gone is the object it was, and so is the list when all of them are.
    const had = Array.isArray(scenario.whatIfs) ? scenario.whatIfs : NO_WHAT_IFS
    const whatIfs = had.map((whatIf) => {
      if (!whatIf || !Array.isArray(whatIf.changes)) return whatIf
      const kept = whatIf.changes.filter(stays)
      return kept.length === whatIf.changes.length ? whatIf : { ...whatIf, changes: kept }
    })
    const sameWhatIfs = whatIfs.every((whatIf, i) => whatIf === had[i])
    const same =
      starts.length === scenario.starts.length &&
      changes.length === scenario.changes.length &&
      expects.length === scenario.expects.length &&
      steps.every((step, i) => step === scenario.steps[i]) &&
      sameWhatIfs
    if (same) return scenario
    touched = true
    const next: Scenario = { ...scenario, starts, steps, changes, expects }
    if (!sameWhatIfs) next.whatIfs = whatIfs
    return next
  })
  return touched ? { ...factory, scenarios } : factory
}

/* ------------------------------------------- a scenario's lead and load, what-ifs */

/** A what-if with a new id. */
export function createWhatIf(input: Partial<Omit<WhatIf, 'id'>> = {}): WhatIf {
  const whatIf: WhatIf = { id: newId('w'), name: input.name ?? 'What-if', changes: input.changes ? copyOf(input.changes) : [] }
  if (input.about !== undefined) whatIf.about = input.about
  return whatIf
}

/** How many pieces of work a scenario lists: a start with no count, or one that is not a whole number above 0, is one. */
function listed(scenario: Scenario): number {
  let count = 0
  for (const start of Array.isArray(scenario.starts) ? scenario.starts : []) {
    const many = start?.count
    count += typeof many === 'number' && Number.isFinite(many) && many >= 1 ? Math.floor(many) : 1
  }
  return count
}

/** True when the scenario sends more than its lead: a stream, or more than one piece of work listed. */
export function hasLoad(scenario: Scenario): boolean {
  return scenario.load === 'stream' || listed(scenario) > 1
}

/** True when it has steps, none of them has a hop, and it lists nothing: it tells the drawing and has no lead (2.3). */
export function isTour(scenario: Scenario): boolean {
  const steps = Array.isArray(scenario.steps) ? scenario.steps : []
  const starts = Array.isArray(scenario.starts) ? scenario.starts : []
  return steps.length > 0 && starts.length === 0 && steps.every((step) => !Array.isArray(step?.hops) || step.hops.length === 0)
}

/**
 * The start of the lead: `starts[0]` as one piece of work (its count read as 1), or null when nothing is listed.
 * Then the engine starts it at 0: at the shape the first step leaves (a told scenario), else at the first entry.
 * A tour has none.
 */
export function leadStart(scenario: Scenario): ScenarioStart | null {
  const first = Array.isArray(scenario.starts) ? scenario.starts[0] : undefined
  if (!first) return null
  const one: ScenarioStart = { ...first }
  delete one.count
  return one
}

/**
 * For how long a scenario keeps work arriving, in words: "a working day", "5 days", "2 hours". Null for one that
 * sends only what it lists. The one place the length is worked out: the model's sentence (`loadWords`) and the
 * window's own (`loadSaid` of src/ui/factory/scenarios.ts) are put together from it.
 */
export function lastsWords(scenario: Scenario): string | null {
  if (scenario.load !== 'stream') return null
  // A stream with no length of its own lasts one working day of 8 hours (`ScenarioClock.lasts`).
  const lasts = scenario.clock?.lasts > 0 ? scenario.clock.lasts : 8 * HOUR
  if (lasts === 8 * HOUR) return 'a working day'
  if (lasts < DAY) {
    const hours = Math.round((lasts / HOUR) * 10) / 10
    return `${hours} ${hours === 1 ? 'hour' : 'hours'}`
  }
  const days = Math.round((lasts / DAY) * 10) / 10
  return `${days} ${days === 1 ? 'day' : 'days'}`
}

/** What kind of load a scenario has, in words: "40 at once", "one piece of work", "a tour", and "a stream" of work that keeps arriving. */
function loadKind(scenario: Scenario): string {
  if (scenario.load === 'stream') return 'a stream'
  const count = listed(scenario)
  // A thousand is written as the app's other numbers are: "1,000 at once".
  if (count > 1) return `${count.toLocaleString('en-US')} at once`
  return isTour(scenario) ? 'a tour' : 'one piece of work'
}

/**
 * "40 at once", "a stream for 5 days", "one piece of work", "a tour": the load in words, as a script reads it (the
 * API's text, the CLI's and the agent's: a contract). The window says the same but for a stream, which a person
 * reads as work that keeps arriving (`loadSaid` of src/ui/factory/scenarios.ts).
 */
export function loadWords(_doc: ArchDocument, scenario: Scenario): string {
  const lasts = lastsWords(scenario)
  return lasts === null ? loadKind(scenario) : `${loadKind(scenario)} for ${lasts}`
}

/**
 * The look, and the data flow in Basic, a connector gets when it is made in AI factory (see below): the whole
 * `style` it is to have (the role's dash, width and arrowheads over the colour and the opacity it was given)
 * and its `flow`. `content` is the diagram as it will be, with the connector in it. Stores no role.
 *
 * A connector that is a relation only because both its shapes stay out of a run keeps the data flow it was given:
 * it is no part of the line of a factory, and a drawing of such shapes alone has nothing else for Play to move.
 */
export function connectDefaults(content: DiagramContent, edge: EdgeItem): Pick<EdgeItem, 'style' | 'flow'> {
  return connectDefaultsIn(readingOf(content), edge)
}

function connectDefaultsIn(view: Reading, edge: EdgeItem): Pick<EdgeItem, 'style' | 'flow'> {
  const made = madeAs(edge, roleIn(view, edge))
  if (storedLinkRole(edge) !== undefined || meaningOf(edge) !== undefined || !bothEndsStayOut(view, edge)) return made
  return edge.flow === undefined ? { style: made.style } : { style: made.style, flow: edge.flow }
}

/** Whether a connector joins two different shapes of which neither takes part in a run. */
function bothEndsStayOut(view: Reading, edge: EdgeItem): boolean {
  if (edge.source.nodeId === edge.target.nodeId) return false
  const from = shapeAt(view, edge.source.nodeId)
  const to = shapeAt(view, edge.target.nodeId)
  return from !== undefined && to !== undefined && !takesPart(view, from) && !takesPart(view, to)
}

/** A use and a relation are made to carry no data in Basic: no packet travels to a computer or along a dotted line of a factory. */
export const carriesNoData = (role: LinkRole): boolean => role === 'uses' || role === 'link'

/** The style and the data flow of a connector as it is made with that role: the role's look over the style it has. */
function madeAs(edge: EdgeItem, role: LinkRole): Pick<EdgeItem, 'style' | 'flow'> {
  const meant = meaningOf(edge) !== undefined
  const style: EdgeStyle = { ...edge.style, ...(meant ? edgeLookForRoleWithMeaning(role) : LINK_ROLE_STYLE[role]) }
  // A connector that says what it means reads from its start to its end: it keeps the head that shows which way.
  if (meant) style.arrowEnd = edge.style.arrowEnd
  const flow = carriesNoData(role) ? { ...edge.flow, enabled: false } : edge.flow
  return flow === undefined ? { style } : { style, flow }
}

/**
 * The arrowheads a connector has where nobody chose them: for a person who works in AI factory the ones
 * `connectDefaults` lays for what it is read as in its diagram; in Basic the ones of the role it stores, or of
 * every new connector. `read` gives the diagram and is asked only where the drawing says what the connector is:
 * in AI factory, of a connector that stores no role. A connector that says what it means has the head of every
 * new connector at its end in both, whatever its role.
 */
export function headsAsMade(read: () => DiagramContent, edge: EdgeItem, face: 'factory' | 'basic'): Required<SaidHeads> {
  const plain: EdgeItem = { ...edge, style: { ...edge.style, arrowStart: DEFAULT_EDGE_STYLE.arrowStart, arrowEnd: DEFAULT_EDGE_STYLE.arrowEnd } }
  const stored = storedLinkRole(edge)
  const ofRole = (role: LinkRole) => (meaningOf(edge) === undefined ? LINK_ROLE_STYLE[role] : edgeLookForRoleWithMeaning(role))
  const { arrowStart, arrowEnd } = face === 'factory' ? madeAs(plain, stored ?? defaultLinkRole(read(), edge)).style : { ...plain.style, ...(stored === undefined ? {} : ofRole(stored)) }
  return { arrowStart, arrowEnd }
}

/** What a role's look says of a connector: the rest of its style (the colour, the opacity) is the connector's own. */
const LOOK_FIELDS = ['dash', 'width', 'arrowStart', 'arrowEnd'] as const

/**
 * True when a connector still has the look and the data flow it was given for that role: the role's look over the
 * style every new connector has, and for a hand-off or a call its data flow on. A use or a relation has its data
 * flow off when it is made so (`connectDefaults`) and as it was when a person said so of a hand-off or a call
 * (`relookDefaults` never turns one off), so either way it is as it was given. A width, a dash or an arrowhead a
 * person changed, or the data flow of a hand-off or a call a person turned off, says no.
 */
export function looksAsMade(edge: EdgeItem, role: LinkRole): boolean {
  return looksAsMadeBy(edge, role, LOOK_FIELDS)
}

/**
 * `looksAsMade` but for the arrowheads somebody said (`EdgeItem.headsSaid`): true while the rest of the look is the
 * role's. Such a connector is given the look of another role when it becomes one, and its said heads stay
 * (`relookDefaults`). With no head said it is `looksAsMade`.
 */
export function looksAsMadeButSaidHeads(edge: EdgeItem, role: LinkRole): boolean {
  const said: readonly string[] = headFieldsSaid(edge)
  return looksAsMadeBy(edge, role, LOOK_FIELDS.filter((field) => !said.includes(field)))
}

/** `looksAsMade`, held by those fields of the look alone. */
function looksAsMadeBy(edge: EdgeItem, role: LinkRole, fields: readonly (typeof LOOK_FIELDS)[number][]): boolean {
  const look = LINK_ROLE_STYLE[role]
  for (const field of fields) if (edge.style[field] !== (look[field] ?? DEFAULT_EDGE_STYLE[field])) return false
  return carriesNoData(role) || edge.flow?.enabled !== false
}

/**
 * The look of the connectors that read otherwise after an edit than before it (the lead's addenda 29 o and 36).
 * When one more connector is made, or the role of one is changed, others may be something else in a run: a call
 * into a shape that now hands work on is a hand-off, and so is the call into the shape that makes that call, and
 * so on back, however far from the edit. `before` and `after` are the diagram before the edit and with it.
 *
 * The answer names the connectors of `after` that were in `before`, are another role there, and still have
 * the look and the data flow they were given: each with the `style` of its new role, as `connectDefaults` would
 * make it (a hand-off's look names no width, so the width goes back to the one every new connector has), and its
 * `flow`. Whoever made the edit lays the answer over it, in the same undo step. A connector whose look a person
 * changed keeps it, and so does one whose role is stored and stays what it was. A connector that is new in
 * `after` is not named: its maker asks `connectDefaults` for it. Stores no role.
 *
 * An arrowhead that an operation or a person said (`EdgeItem.headsSaid`) is no part of the look that follows: the
 * connector is held against its role by the rest of its look, and in the answer that head is as it was said.
 *
 * The data flow goes one way only (the lead's addenda 31 c, 37 a and 39 f). A use or a relation that becomes a
 * hand-off or a call carries data in Basic again where it was off. It is never turned off here: a hand-off or a
 * call a person says is a use or a relation keeps its data flow as it is, because a connector whose data flow is
 * off reads as a relation once its role is no longer stored (rule 3), and "Use the usual" would then not lead
 * back to the hand-off it was. With its data flow left on it does, and it is named again with a hand-off's look.
 */
export function relookDefaults(before: DiagramContent, after: DiagramContent): Record<ID, Pick<EdgeItem, 'style' | 'flow'>> {
  const out: Record<ID, Pick<EdgeItem, 'style' | 'flow'>> = {}
  for (const edge of Object.values(after.edges)) {
    const was = Object.hasOwn(before.edges, edge.id) ? before.edges[edge.id] : undefined
    if (!was) continue
    const look = lookOfNewRole(edge, resolveEdgeFactory(before, was).role, resolveEdgeFactory(after, edge).role)
    if (look) out[edge.id] = look
  }
  return out
}

/** What `relookDefaults` lays on a connector that was one role and is another: null where it stays what it was, or keeps the look somebody gave it. */
function lookOfNewRole(edge: EdgeItem, had: LinkRole, is: LinkRole): Pick<EdgeItem, 'style' | 'flow'> | null {
  if (had === is || !looksAsMadeButSaidHeads(edge, had)) return null
  const plain: EdgeItem = { ...edge, style: { ...edge.style, width: DEFAULT_EDGE_STYLE.width } }
  const { style } = madeAs(plain, is)
  Object.assign(style, saidHeads(edge))
  // On again for a role that carries data; as it is for one that carries none.
  const flow = !carriesNoData(is) && edge.flow?.enabled === false ? { ...edge.flow, enabled: true } : edge.flow
  return flow === undefined ? { style } : { style, flow }
}

/* ------------------------------------------------- a diagram that grows */

/**
 * What is known of a diagram while shapes and connectors are added to it one after another: worked out once, and
 * brought up to date by each thing that comes, where `connectDefaults` and `relookDefaults` read the whole diagram.
 * It holds as long as nothing else of the diagram changes than what it is told of.
 */
export interface GrowingReading {
  /** A shape was added. */
  shapeCame: (node: NodeItem) => void
  /** The first connector from one shape to another, in document order. */
  between: (from: ID, to: ID) => EdgeItem | undefined
  /** A connector was added: what it is in a run, what it is made with (`connectDefaults`), and the looks that the others take for it (`relookDefaults`). */
  connectorCame: (edge: EdgeItem) => { role: LinkRole; made: Pick<EdgeItem, 'style' | 'flow'>; looks: Record<ID, Pick<EdgeItem, 'style' | 'flow'>> }
}

export function readAsItGrows(content: Pick<DiagramContent, 'nodes' | 'edges'>): GrowingReading {
  // On lists of its own: the diagram's may change in place.
  let view = workedOut(readAnew({ nodes: { ...content.nodes }, edges: { ...content.edges } }))
  return {
    shapeCame: (node) => {
      view.nodes[node.id] = node
      if (view.out.has(node.id) || view.into.has(node.id)) view = workedOut(readAnew(view))
    },
    between: (from, to) => {
      // Of the two lists that hold it the shorter: a shape may have thousands of connectors.
      const [out, into] = [view.out.get(from) ?? NO_EDGES, view.into.get(to) ?? NO_EDGES]
      return (out.length < into.length ? out : into).find((edge) => edge.source.nodeId === from && edge.target.nodeId === to)
    },
    connectorCame: (edge) => {
      const looks: Record<ID, Pick<EdgeItem, 'style' | 'flow'>> = {}
      const note = (other: EdgeItem, had: LinkRole, is: LinkRole): void => {
        const look = lookOfNewRole(other, had, is)
        if (look) looks[other.id] = look
      }
      if (quietensItsStart(view, edge)) {
        const before = view
        view = workedOut(readAnew({ nodes: view.nodes, edges: { ...view.edges, [edge.id]: edge } }))
        for (const other of Object.values(before.edges)) note(other, roleIn(before, other), roleIn(view, other))
      } else for (const other of joinIn(view, edge)) note(other, 'call', 'flow')
      return { role: roleIn(view, edge), made: connectDefaultsIn(view, edge), looks }
    },
  }
}

/** Every connector of a diagram asked what it is. */
function workedOut(view: Reading): Reading {
  for (const edge of Object.values(view.edges)) roleIn(view, edge)
  return view
}

/** Whether a connector is the first from a webhook source to an automation: its source takes no part from then on (`startsNothing`), nor does any connector there. */
function quietensItsStart(view: Reading, edge: EdgeItem): boolean {
  const from = shapeAt(view, edge.source.nodeId)
  const to = shapeAt(view, edge.target.nodeId)
  return from !== undefined && to !== undefined && standingOf(from).webhook && standingOf(to).automation && !storedNodeRole(from) && !startsNothing(view, from)
}

/** Whether the rules read a connector as a call only because the shape at its end hands no work on: a hand-off further on turns it. */
const isCallForNow = (view: Reading, edge: EdgeItem): boolean => storedLinkRole(edge) === undefined && view.roles.get(edge) === 'call' && byItsEnds(view, edge) === null

/**
 * Lays one more connector into a diagram that is worked out, and answers the connectors that were calls and are
 * hand-offs since then: a new connector changes the others in no other way (but for `quietensItsStart`). They lead
 * to the shape it leaves, or to the shape such a connector leaves, and so on back.
 */
function joinIn(view: Reading, edge: EdgeItem): EdgeItem[] {
  view.edges[edge.id] = edge
  listAtEnds(view, edge)
  if (comesRound(view, edge)) view.roles.set(edge, 'flow')
  const turned: EdgeItem[] = []
  const handOffs = roleIn(view, edge) === 'flow' ? [edge] : []
  for (let next = handOffs.pop(); next; next = handOffs.pop()) {
    const at = next.source.nodeId
    const to = next.target.nodeId
    const known = view.onward.get(at)
    // Work is handed on from here to this shape, or to two others, already: whoever leads here knows it.
    if (known === SEVERAL || known === to) continue
    noteHandOff(view, at, to)
    view.noneBut.delete(at)
    for (const into of view.into.get(at) ?? NO_EDGES) {
      if (into.source.nodeId === to || !isCallForNow(view, into)) continue
      view.roles.set(into, 'flow')
      turned.push(into)
      handOffs.push(into)
    }
  }
  return turned
}

/**
 * Whether a new connector closes a round of connectors each of which is a call only because nothing further on is a
 * hand-off: on a round they are hand-offs, all of them (`ruleAt`). A connector straight back is an answer and does
 * not lead on. A shape is looked at once: were there a second way to it that leads on along what was passed over
 * the first time, that way would be a round without the new connector, and its connectors hand-offs already.
 */
function comesRound(view: Reading, edge: EdgeItem): boolean {
  const start = edge.source.nodeId
  if (storedLinkRole(edge) !== undefined || byItsEnds(view, edge) !== null) return false
  if (!view.into.get(start)?.some((into) => into.source.nodeId !== edge.target.nodeId && isCallForNow(view, into))) return false
  const looked = new Set<ID>()
  const ahead = [edge]
  for (let next = ahead.pop(); next; next = ahead.pop()) {
    const at = next.target.nodeId
    if (looked.has(at)) continue
    looked.add(at)
    for (const out of view.out.get(at) ?? NO_EDGES) {
      if (out.target.nodeId === next.source.nodeId) continue
      if (out === edge) return true
      if (isCallForNow(view, out)) ahead.push(out)
    }
  }
  return false
}

/**
 * Marks the dots of a connector as chosen (`EdgeItem.dashSaid`) where a written style says them and the line then
 * looks to the letter as the app draws a relation: nothing else would tell the two apart. Any other dash that is
 * written tells itself, and takes the mark off; a style that says no dash leaves it.
 */
export function noteDashSaid(edge: EdgeItem, written: Partial<EdgeStyle> | undefined): void {
  if (written?.dash === undefined) return
  if (storedLinkRole(edge) === undefined && meaningOf(edge) === undefined && looksAsMadeButSaidHeads(edge, 'link')) edge.dashSaid = true
  else delete edge.dashSaid
}

/** True for a shape that takes no part in a run by what is stored on it and by what it is. */
export function staysOut(node: NodeItem): boolean {
  return baseOf(node).role === 'none'
}

/** What becomes of the connectors at shapes that take part in a run from now on. */
export interface MeaningGained {
  /** The look and the data flow to lay, for each connector that takes another. */
  looks: Record<ID, Pick<EdgeItem, 'style' | 'flow'>>
  /** The relations that carry work now: they were exactly as the app drew them. */
  turned: ID[]
  /** The relations that stay so, since somebody gave them a look or a data flow of their own. */
  kept: ID[]
  /** The connectors that carry work now and keep the look that somebody gave them. */
  ownLook: ID[]
}

/** True for a relation that is as the app drew it: its look but for a head that was said, no dots that somebody chose, and nothing of a data flow but that it is off. */
function isAppsRelation(edge: EdgeItem): boolean {
  const flow = edge.flow
  const plainFlow = flow === undefined || Object.keys(flow).every((key) => key === 'enabled')
  return plainFlow && edge.dashSaid !== true && looksAsMadeButSaidHeads(edge, 'link')
}

/**
 * The connectors at shapes that took no part in a run and take part now (`gained`), as an act that said what the
 * shapes are leaves them. A connector that was drawn while one of its ends took no part was made a relation, with
 * its data flow off, and would stay one whatever its shapes become (rule 3). One that is exactly as the app made it
 * is read anew and takes the look of what it is; one that somebody styled stays as it is and is named. A connector
 * that stores its role, that says what it means, or whose other end still takes no part is left alone. The
 * connectors further on that read otherwise since then follow, as they do after every edit (`relookDefaults`).
 */
export function relookAtShapes(before: DiagramContent, after: DiagramContent, gained: ReadonlySet<ID>): MeaningGained {
  const out: MeaningGained = { looks: {}, turned: [], kept: [], ownLook: [] }
  const edges = { ...after.edges }
  const at = new Set<ID>()
  for (const edge of Object.values(after.edges)) {
    if (!gained.has(edge.source.nodeId) && !gained.has(edge.target.nodeId)) continue
    if (edge.source.nodeId === edge.target.nodeId || storedLinkRole(edge) !== undefined || meaningOf(edge) !== undefined) continue
    const off = edge.flow?.enabled === false
    const on: EdgeItem = off ? { ...edge, flow: { ...edge.flow, enabled: true } as EdgeItem['flow'] } : edge
    const role = defaultLinkRole(after, on)
    if (role === 'link') continue
    at.add(edge.id)
    if (isAppsRelation(edge)) {
      edges[edge.id] = on
      out.turned.push(edge.id)
    } else if (off && role !== 'uses') out.kept.push(edge.id)
    else if (!looksAsMadeButSaidHeads(edge, role)) out.ownLook.push(edge.id)
  }
  const turned = new Set(out.turned)
  for (const [id, look] of Object.entries(relookDefaults(before, { ...after, edges }))) {
    if (turned.has(id) || !at.has(id)) out.looks[id] = look
  }
  return out
}

type Content = Pick<ArchDocument, 'nodes' | 'edges'>

/**
 * Every diagram of a document, whichever is open: the one on the stage, the ones underneath it, and the others.
 * (The entries of `diagrams` for the open one and for those underneath are out of date meanwhile and are left alone.)
 */
export function everyContent(doc: ArchDocument): Content[] {
  const trail = Array.isArray(doc.trail) ? doc.trail : []
  const live = new Set<ID | null>([doc.openDiagramId ?? null, ...trail.map((frame) => frame.diagramId)])
  const rest = Object.entries(doc.diagrams ?? {}).filter(([id]) => !live.has(id))
  return [doc, ...trail, ...rest.map(([, diagram]) => diagram)]
}

/** The shapes and connectors of the diagram a reference names (absent: the main one), wherever the document keeps it now. */
function contentNamed(doc: ArchDocument, diagram: ID | undefined): Content | undefined {
  const id = diagram ?? null
  if ((doc.openDiagramId ?? null) === id) return doc
  const under = (Array.isArray(doc.trail) ? doc.trail : []).find((frame) => frame.diagramId === id)
  if (under) return under
  return id !== null && doc.diagrams && Object.hasOwn(doc.diagrams, id) ? doc.diagrams[id] : undefined
}

/** Lays `set` over the run properties a shape or a connector stores: a field set to undefined goes back to the usual, and a bag left empty goes. */
function writeBag(item: { factory?: object }, set: object): void {
  const next: Record<string, unknown> = { ...item.factory }
  for (const [key, value] of Object.entries(set)) {
    if (value === undefined) delete next[key]
    else next[key] = copyOf(value)
  }
  if (Object.keys(next).length > 0) item.factory = next
  else delete item.factory
}

/**
 * Writes changes into the shapes and connectors they name, in every diagram of `draft`: what "Write the what-if
 * into the drawing" does (10.6, rule 8). The one implementation: `useDoc.adoptWhatIf` and the `adoptWhatIf`
 * operation call it.
 */
export function adoptChanges(draft: ArchDocument, changes: readonly ScenarioChange[]): void {
  for (const change of changes) {
    const target = change?.target
    if (!target || typeof target !== 'object' || !change.set || typeof change.set !== 'object') continue
    if ('node' in target) {
      const nodes = contentNamed(draft, target.diagram)?.nodes
      if (nodes && Object.hasOwn(nodes, target.node)) writeBag(nodes[target.node], change.set)
    } else if ('edge' in target) {
      const edges = contentNamed(draft, target.diagram)?.edges
      if (edges && Object.hasOwn(edges, target.edge)) writeBag(edges[target.edge], change.set)
    } else {
      for (const content of everyContent(draft)) {
        for (const node of Object.values(content.nodes)) if (runsFrom(node).concept === target.concept) writeBag(node, change.set)
      }
    }
  }
}
