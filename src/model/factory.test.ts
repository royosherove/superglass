import { describe, expect, it } from 'vitest'
import { hasGlyph } from '../glyphs'
import { AWS_CONCEPTS, CONCEPT_GROUPS, CONCEPTS, conceptById, createDocument, createEdge, createNode, KINDS, layCopiedConcepts, runsLike } from './defaults'
import type { ConceptSpec, NewNodeInput } from './defaults'
import {
  AUTO_SOURCE,
  BUILT_IN_SCENARIOS,
  callKind,
  CONCEPT_DEFAULTS,
  createScenario,
  DEFAULT_EDGE_FACTORY,
  DEFAULT_FACTORY_DOC,
  DEFAULT_NODE_FACTORY,
  defaultLinkRole,
  edgeLookForRole,
  factoryOf,
  factsFor,
  FAMILY_DEFAULTS,
  FAMILY_FACTS,
  isBadOutcome,
  kindsOf,
  layCopiedRuns,
  LINK_ROLE_STYLE,
  nodeFactoryDefaults,
  OUTCOME_TONES,
  outcomeTone,
  resolveEdgeFactory,
  resolveNodeFactory,
  scenarioIdFromOutside,
  scenariosOf,
  TONE_COLORS,
  withoutRefs,
  WORK_KINDS,
  workKind,
  zoneOfNode,
} from './factory'
import OLD_DELIVERY from '../persistence/testing/old/dev-workflow.arch3d.json?raw'
import { NAMED_AGENTS } from '../testing/namedAgents'
import type { ArchDocument, DiagramContent, EdgeFactory, EdgeItem, FactoryDoc, LinkRole, NodeFactory, NodeItem, Scenario, ShapeKind, WhatIf } from './types'
import { itByTheClock } from '../testing/time'
import { copiedShapeId } from '../packs/id'

/*
 * The specification is docs/design/ai-factory-core.md, section 2.4, as docs/design/ai-factory-spec.md 3.2 revises
 * it (the usual `flaws` and `catches`, the seven rules of a connector, a share from Basic's weight) and the
 * lead's addenda 1 and 19 to that (a connector straight back is an answer; rule 5's second case does not break a
 * line that is drawn). The two tables are written out again here, from the design and in its own units, so that a
 * number that is wrong in the file cannot agree with itself.
 */

const min = (n: number) => n * 60
const hours = (n: number) => n * 3600
const days = (n: number) => n * 86_400

/** "role 'work', by 'code', every number 0, hours 'always', sends 'one'". */
const NOTHING_SAID: NodeFactory = {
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
}

type Differs = Partial<NodeFactory>

const AGENT_ROW: Differs = { role: 'work', by: 'agent', workers: 1, takes: min(10), varies: 0.6, tokens: 60_000, cost: 0.9, flaws: 0.1 }
const NO_TIME: Differs = { role: 'work', by: 'system', workers: 0, takes: 0, varies: 0 }

/** "Family defaults": the family, its row, and what a call into it carries. "No limit" is 0 at once. */
const FAMILIES: Array<[family: string, row: Differs, call: string]> = [
  ['Agents', AGENT_ROW, 'task'],
  ['Harnesses', AGENT_ROW, 'task'],
  ['Agent processes', { role: 'work', by: 'agent', workers: 0, takes: 30, varies: 0.5, tokens: 4_000, cost: 0.06 }, 'task'],
  ['People', { role: 'work', by: 'person', workers: 1, takes: min(10), varies: 1, hours: 'office' }, 'question'],
  ['Channels', { role: 'work', by: 'system', workers: 0, takes: 1, varies: 0 }, 'message'],
  ['Triggers', { role: 'source', by: 'system', varies: 1, every: min(30) }, 'request'],
  ['Workflows', { role: 'work', by: 'code', workers: 0, takes: 5, varies: 0.2 }, 'task'],
  ['Models', { role: 'work', by: 'system', workers: 8, takes: 6, varies: 0.5, tokens: 4_000, cost: 0.03 }, 'model-call'],
  ['Decisions', { role: 'work', by: 'code', workers: 0, takes: 0, varies: 0 }, 'request'],
  ['Context', { role: 'work', by: 'system', workers: 0, takes: 0.3, varies: 0.3 }, 'context'],
  ['Extensions', { role: 'work', by: 'system', workers: 0, takes: 2, varies: 0.5 }, 'tool-call'],
  ['Tools', NO_TIME, 'tool-call'],
  ['Work and code', NO_TIME, 'request'],
  ['CI/CD', { role: 'work', by: 'code', workers: 4, takes: min(2), varies: 0.4 }, 'request'],
  ['Tests', { role: 'work', by: 'code', workers: 4, takes: min(3), varies: 0.4, outcomes: { passed: 0.92, failed: 0.08 }, catches: 0.5 }, 'request'],
  ['Environments', NO_TIME, 'tool-call'],
  ['Access and safety', NO_TIME, 'tool-call'],
  ['Flow', { role: 'work', by: 'code', workers: 0, takes: 30, varies: 0.3 }, 'request'],
  ['Architecture', { role: 'work', by: 'code', workers: 0, takes: 0.2, varies: 0.3 }, 'request'],
]
const FAMILY_ROW = new Map(FAMILIES.map(([family, row]) => [family, row]))
const FAMILY_CALL = new Map(FAMILIES.map(([family, , call]) => [family, call]))

/** A waiting place holds work for no time of its own (see the report: the design's rows say only "waiting place"). */
const WAITING: Differs = { role: 'wait', takes: 0, varies: 0 }
const REVIEW: Differs = { by: 'person', workers: 1, hours: 'office', takes: min(20), varies: 1, outcomes: { approved: 0.8, changed: 0.2 }, catches: 0.7 }

/** "Concepts that differ from their family": the concepts of a row, what differs, and (third) a call kind or a family to run as. */
const CONCEPT_ROWS: Array<[ids: string, differs: Differs, more?: { call?: string; as?: string }]> = [
  ['swarm', { workers: 16 }],
  ['orchestrator chief-of-staff triage-agent', { takes: min(1), tokens: 8_000, cost: 0.12, flaws: 0 }],
  ['reviewer-agent', { takes: min(2), tokens: 15_000, cost: 0.2, outcomes: { approved: 0.9, changed: 0.1 }, flaws: 0, catches: 0.5 }],
  ['ci-fixer-agent', { takes: min(5), tokens: 30_000, cost: 0.45, laps: 3 }],
  ['verifier-agent', { takes: min(5), tokens: 40_000, cost: 0.6, outcomes: { passed: 0.85, failed: 0.15 }, flaws: 0, catches: 0.6 }],
  ['watchdog', { takes: 30, tokens: 2_000, cost: 0.03, flaws: 0 }],
  ['agent-runtime app-container durable-workflow shared-filesystem warm-pool sandbox e2b docker-sandboxes factory-stage boundary tenant identity kill-switch c4-boundary c4-deployment-node cloud-account cloud-region cloud-availability-zone cloud-virtual-network cloud-public-subnet cloud-private-subnet cloud-security-group net-site net-rack net-vlan open-factory-configuration open-factory-scorer open-factory-benchmark gauge metric counter rate threshold programs-config-file programs-data-file programs-log-file programs-environment-variable data-lake threat-external-entity threat-process threat-multi-process threat-data-store threat-trust-boundary threat-trust-line threat-asset threat-control threat-actor threat-stride threat-legend threat-and threat-or threat-step incident-case incident-phase incident-evidence data-parts-record data-parts-key data-parts-pointer data-parts-column data-parts-index data-parts-schema data-parts-query data-parts-expiry data-parts-ledger data-parts-change-stream identity-parts-role identity-parts-token identity-parts-permission identity-parts-group text-blocks-title text-blocks-code-block text-blocks-terminal', { role: 'none' }],
  ['spawn-sub-agents', { sends: 'all' }],
  ['agent-session', { by: 'system', tokens: 0, cost: 0, takes: 0 }],
  ['tool-call', { by: 'system', tokens: 0, cost: 0, takes: 2 }],
  ['post-message ask-person', { takes: 2, tokens: 500, cost: 0.01 }],
  ['dreaming memory-consolidation self-learning-loop', { takes: min(5), tokens: 40_000, cost: 0.6 }],
  ['context-compaction', { takes: 20, tokens: 20_000, cost: 0.3 }],
  ['user product-person customer-need', { role: 'source', every: hours(1), makes: 'request' }],
  ['c4-person', { role: 'source', every: hours(1), makes: 'request' }, { as: 'People' }],
  ['production-issue', { role: 'source', every: hours(4), makes: 'incident' }],
  ['on-call', { hours: 'always', takes: min(5) }],
  ['reviewer code-review', REVIEW],
  ['domain-owner', { ...REVIEW, takes: min(30) }],
  ['human-in-the-loop', { takes: min(5), outcomes: { approved: 0.85, changed: 0.1, rejected: 0.05 }, catches: 0.7 }],
  ['approval-gate', { by: 'person', workers: 1, hours: 'office', takes: min(10), varies: 1, outcomes: { approved: 0.9, rejected: 0.1 }, catches: 0.7 }],
  ['inbox', WAITING, { call: 'approval' }],
  ['work-queue task-board github-issues jira linear queue c4-queue', WAITING],
  ['trigger chat-message api-call manual-run', { makes: 'request' }],
  ['new-ticket agent-handoff', { makes: 'task' }],
  ['pr-event', { makes: 'pull-request' }],
  ['code-push', { makes: 'change' }],
  ['failed-build alarm', { makes: 'incident' }],
  ['webhook incoming-email event-message file-change', { makes: 'event' }],
  ['event-stream', { makes: 'event', every: min(1) }],
  ['schedule', { makes: 'signal', every: days(1), varies: 0 }],
  ['monitor', { makes: 'signal', every: days(1) }],
  ['listener', { role: 'work', by: 'code', takes: 0.1, makes: 'signal' }],
  ['agent-step open-factory-stage', { by: 'agent', workers: 1, takes: min(2), varies: 0.6, tokens: 20_000, cost: 0.3, flaws: 0.1 }],
  ['wait', { role: 'wait', takes: days(1), varies: 0.5 }],
  ['batch', { ...WAITING, gathers: 20, patience: hours(1) }],
  ['join', { ...WAITING, joins: true }],
  ['llm-gateway tool-gateway', { workers: 0, takes: 0.05, tokens: 0, cost: 0 }],
  ['embedding-model', { takes: 0.2, tokens: 500, cost: 0.0001 }],
  ['decision-model strands-decider', { by: 'agent', takes: 1, tokens: 300, cost: 0.001 }],
  ['evaluator', { takes: 20, outcomes: { passed: 0.75, failed: 0.25 }, catches: 0.5 }],
  ['guardrail', { outcomes: { allowed: 0.98, denied: 0.02 }, catches: 0.2 }],
  ['filter', { outcomes: { kept: 0.3, dropped: 0.7 } }],
  ['risk-router', { outcomes: { routine: 0.6, risky: 0.4 } }],
  ['access-policy', { by: 'code', outcomes: { allowed: 0.97, denied: 0.03 } }],
  ['egress-gateway', { by: 'code', outcomes: { allowed: 0.99, denied: 0.01 } }],
  ['folder', { takes: 0.05 }],
  ['skill plugin kiro-power hook steering saved-command', { takes: 0.1 }],
  ['custom-agent agent open-factory-worker', {}, { as: 'Agents' }],
  ['model', {}, { as: 'Models' }],
  ['task-item', { makes: 'task' }],
  ['pull-request', { makes: 'pull-request' }],
  ['artifact release', { makes: 'release' }],
  ['result', { makes: 'result' }],
  ['merge-queue', { role: 'work', by: 'code', workers: 1, takes: min(7), varies: 0.5, outcomes: { passed: 0.95, failed: 0.05 }, catches: 0.1 }],
  ['ci-pipeline cicd-system github-actions gitlab-ci jenkins azure-pipelines codepipeline', { takes: min(10), outcomes: { passed: 0.8, failed: 0.2 }, catches: 0.3 }],
  ['cd-pipeline', { takes: min(10) }],
  ['deploy octopus-deploy evals', { takes: min(5) }],
  ['holdout-scenarios', { takes: min(5), outcomes: { passed: 0.9, failed: 0.1 }, catches: 0.7 }],
  ['service-twin', { by: 'system', takes: 0.2, outcomes: {} }],
  ['computer', { workers: 10, takes: 10, costPerHour: 0.5 }],
  ['local-computer', { workers: 1, hours: 'office' }],
  ['checkpoint', { takes: 4 }],
  ['traces audit-log', {}, { call: 'trace' }],
  ['budget', { role: 'none', budget: 500 }],
  ['human-step', { by: 'person', workers: 1, hours: 'office', takes: min(10), varies: 1 }],
  ['system-step external c4-external-system', { by: 'system', takes: 1 }],
  ['automation', { workers: 4, takes: min(5) }],
  ['client', { role: 'source', by: 'system', every: min(10), makes: 'request' }],
  ['database table cache storage c4-database clickhouse clickhouse-table databricks databricks-managed-table databricks-foreign-catalog azure-data-explorer azure-data-explorer-table iceberg-table delta-table parquet-files mdf-recording signal-catalog dataset edelbyte edelbyte-table edelbyte-lake-table snowflake data-catalog ingestion-job topic query-engine data-warehouse dashboard notebook', { by: 'system', takes: 0.02 }],
  // The pack "Open Factory Spec" (builtin/open-factory): listed in Architecture, each runs as the older shape it is most like.
  ['open-factory-foreman', { takes: min(1), tokens: 8_000, cost: 0.12, flaws: 0 }, { as: 'Agents' }],
  ['open-factory-gate', {}, { as: 'People' }],
  ['open-factory-automation', { makes: 'task' }, { as: 'Triggers' }],
  ['open-factory-webhook', { makes: 'event' }, { as: 'Triggers' }],
  ['open-factory-runner', { workers: 10, takes: 10, costPerHour: 0.5 }, { as: 'Environments' }],
  // The pack "Everyday things" (builtin/everyday): a place, a vehicle and the till take a person's time, a thing on its way lets work pass, a coin, a receipt and a key take no part.
  ['everyday-shop', { by: 'person', takes: min(5) }],
  ['everyday-market-stall', { by: 'person', takes: min(2) }],
  ['everyday-workshop everyday-van', { by: 'person', takes: hours(1) }],
  ['everyday-warehouse', { by: 'person', takes: min(15) }],
  ['everyday-truck', { by: 'person', takes: hours(4) }],
  ['everyday-bicycle-courier', { by: 'person', takes: min(30) }],
  ['everyday-till everyday-home', { by: 'person', takes: min(1) }],
  ['everyday-card-terminal', { by: 'system', takes: 5 }],
  ['everyday-parcel everyday-letter everyday-shopping-basket', { by: 'system', takes: 0 }],
  ['everyday-coin everyday-receipt everyday-door-key', { role: 'none' }],
  // The pack "Business apps" (builtin/business-apps): an app that answers, as the shapes of Data platforms do.
  ['business-apps-crm business-apps-erp business-apps-help-desk business-apps-accounting-app business-apps-hr-system business-apps-marketing-app business-apps-web-shop business-apps-web-analytics business-apps-spreadsheet business-apps-data-connector business-apps-ads-account business-apps-salesforce business-apps-hubspot business-apps-dynamics-365 business-apps-zoho-crm business-apps-pipedrive business-apps-zendesk business-apps-servicenow business-apps-sap business-apps-stripe business-apps-shopify business-apps-intercom business-apps-netsuite business-apps-workday business-apps-quickbooks business-apps-google-analytics business-apps-marketo business-apps-google-sheets business-apps-airtable business-apps-google-ads', { by: 'system', takes: 0.02 }],
]
const NAMED = CONCEPT_ROWS.flatMap(([ids, differs, more]) => ids.split(' ').map((id) => ({ id, differs, more })))

/** The fifty-one concepts of the design's section 6, by the family it gives them: a row resolves on top of that family's. */
const SECTION_6: Array<[family: string, ids: string]> = [
  ['People', 'domain-owner factory-engineer'],
  ['Agents', 'agent-runtime swarm reviewer-agent triage-agent ci-fixer-agent verifier-agent watchdog'],
  ['Agent processes', 'agent-session post-message ask-person'],
  ['Channels', 'conversation inbox review-app app app-container agent-console'],
  ['Triggers', 'event-stream listener monitor'],
  ['Workflows', 'durable-workflow code-step agent-step wait batch join'],
  ['Decisions', 'filter risk-router'],
  ['Context', 'memory-index context-graph shared-filesystem folder'],
  ['Extensions', 'tool-gateway skill-registry'],
  ['Work and code', 'task-board merge-queue'],
  ['Tests', 'holdout-scenarios service-twin'],
  ['Environments', 'computer checkpoint warm-pool local-computer'],
  ['Access and safety', 'access-policy secret credential-vault egress-gateway audit-log budget kill-switch'],
  ['Architecture', 'tenant'],
]
const NEW_CONCEPTS = SECTION_6.flatMap(([family, ids]) => ids.split(' ').map((id) => ({ id, family })))

/** What the design gives a shape of this concept: nothing said, then its family's row, then what the concept differs in, or what the shape that its file says it is like differs in (`runsLike`). */
function expectedFor(id: string): { factory: NodeFactory; call: string } {
  const named = NAMED.find((row) => row.id === runsLike(id))
  const family = named?.more?.as ?? conceptById(id)?.group ?? ''
  return {
    factory: { ...NOTHING_SAID, ...FAMILY_ROW.get(family), ...named?.differs },
    call: named?.more?.call ?? FAMILY_CALL.get(family) ?? 'request',
  }
}

/** A small diagram made by hand: shapes and connectors with ids that read. */
function sketch() {
  const doc = createDocument()
  const layerId = doc.layers[0].id
  const shape = (id: string, input: Partial<NewNodeInput> = {}, factory?: Partial<NodeFactory>): NodeItem => {
    const node = createNode({ id, layerId, ...input })
    if (factory) node.factory = factory
    doc.nodes[id] = node
    return node
  }
  const link = (id: string, source: string, target: string, more: Partial<EdgeItem> = {}): EdgeItem => {
    const edge: EdgeItem = { ...createEdge({ id, source, target }), ...more }
    doc.edges[id] = edge
    return edge
  }
  const role = (id: string) => defaultLinkRole(doc, doc.edges[id])
  const run = (id: string) => resolveNodeFactory(doc, doc.nodes[id])
  return { doc, layerId, shape, link, role, run }
}

/** The same drawing as a document that was never asked anything: to ask it in another order. */
function sketchOf(doc: ArchDocument) {
  const copy: ArchDocument = { ...doc, nodes: { ...doc.nodes }, edges: { ...doc.edges } }
  return { doc: copy, role: (id: string) => defaultLinkRole(copy, copy.edges[id]), run: (id: string) => resolveNodeFactory(copy, copy.nodes[id]) }
}

function alone(input: Partial<NewNodeInput>, factory?: Partial<NodeFactory>) {
  const { doc, shape } = sketch()
  const node = shape('n', input, factory)
  return { doc, node, factory: resolveNodeFactory(doc, node) }
}

function frozenDeep<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const part of Object.values(value)) frozenDeep(part)
  }
  return value
}

describe('the built-in kinds, outcomes and scenarios', () => {
  it('has the twenty kinds of the design, each with a glyph that exists', () => {
    expect(WORK_KINDS.map((kind) => kind.id)).toEqual([
      'request', 'event', 'signal', 'task', 'spec', 'change', 'pull-request', 'release', 'incident', 'result',
      'lesson', 'approval', 'question', 'message', 'model-call', 'tool-call', 'context', 'memory', 'trace', 'file',
    ])
    expect(WORK_KINDS.map((kind) => `${kind.id}|${kind.name}|${kind.color}|${kind.glyph}`)).toEqual([
      'request|request|#45b6ff|message-square',
      'event|event|#ff9a3d|zap',
      'signal|signal|#ffd23f|bell-ring',
      'task|task|#2684ff|square-check',
      'spec|spec|#ffffff|file-text',
      'change|change|#1fc8b8|git-branch',
      'pull-request|pull request|#2fc55e|git-pull-request',
      'release|release|#8f7df2|rocket',
      'incident|incident|#ff6b63|siren',
      'result|result|#dfe5ee|file-check',
      'lesson|lesson|#b9a4ff|lightbulb',
      'approval|approval request|#ffb627|stamp',
      'question|question|#ff7eb6|hand',
      'message|message|#9fd8ff|send',
      'model-call|model call|#a66bff|sparkles',
      'tool-call|tool call|#8a94a6|wrench',
      'context|context read|#7fd6e8|book-open',
      'memory|memory write|#3d6dff|save',
      'trace|trace|#c6ccd8|activity',
      'file|file|#ffe58a|file',
    ])
    for (const kind of WORK_KINDS) {
      expect(hasGlyph(kind.glyph), kind.glyph).toBe(true)
      expect(kind.color).toMatch(/^#[0-9a-f]{6}$/)
      expect(kind.name).toBe(kind.name.toLowerCase())
    }
    expect(workKind(createDocument(), 'pull-request')).toMatchObject({ name: 'pull request', color: '#2fc55e', glyph: 'git-pull-request' })
    expect(workKind(createDocument(), 'approval').name).toBe('approval request')
  })

  it.each([
    ['good', 'done passed approved kept allowed'],
    ['warn', 'changed objected mixed'],
    ['plain', 'dropped skipped routine risky anything-else'],
    ['bad', 'failed rejected denied timedOut gaveUp turnedAway crashed overBudget'],
  ] as const)('reads the %s outcomes', (tone, names) => {
    for (const name of names.split(' ')) {
      expect(outcomeTone(name), name).toBe(tone)
      expect(isBadOutcome(name), name).toBe(tone === 'bad')
    }
  })

  it('has eight bad outcomes and no more, a colour for each tone, and is not fooled by a name of Object', () => {
    expect(Object.keys(OUTCOME_TONES).filter(isBadOutcome)).toHaveLength(8)
    expect(TONE_COLORS).toEqual({ good: '#2fc55e', warn: '#ffb627', plain: '#8a94a6', bad: '#ff6b63' })
    expect(outcomeTone('constructor')).toBe('plain')
    expect(isBadOutcome('toString')).toBe(false)
  })

  it('starts from the defaults of the design', () => {
    expect(DEFAULT_NODE_FACTORY).toEqual(NOTHING_SAID)
    expect(DEFAULT_EDGE_FACTORY).toEqual({ role: 'flow', carries: '', on: '', share: 1, times: 1, parks: false, only: '' })
    expect(DEFAULT_FACTORY_DOC).toEqual({ scenarios: [], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] })
  })

  it('has the one built-in scenario, after the document’s own', () => {
    // A working day: a stream, Monday 09:00, 8 hours, no steps and no starts (ai-factory-spec.md, 3.2).
    expect(BUILT_IN_SCENARIOS.map((s) => [s.id, s.name, s.load, s.clock.day, s.clock.hour, s.clock.lasts, s.steps.length, s.starts.length])).toEqual([
      ['builtin:day', 'A working day', 'stream', 0, 9, hours(8), 0, 0],
    ])
    const doc = createDocument()
    expect(scenariosOf(doc)).toBe(BUILT_IN_SCENARIOS)
    const mine = createScenario({ name: 'Mine' })
    doc.factory = { ...DEFAULT_FACTORY_DOC, scenarios: [mine] }
    expect(scenariosOf(doc).map((s) => s.id)).toEqual([mine.id, 'builtin:day'])
    expect(scenariosOf(doc)).toBe(scenariosOf(doc))
  })

  it('reads "builtin:one", the built-in scenario of before, as the working day where an id comes from outside', () => {
    expect(scenarioIdFromOutside('builtin:one')).toBe('builtin:day')
    expect(BUILT_IN_SCENARIOS.map((s) => s.id)).toContain(scenarioIdFromOutside('builtin:one'))
    // Every other id is read as it is: the built-in one, a document's own, a name, and what is no id at all.
    for (const id of ['builtin:day', 's_1', 'One piece of work', 'builtin:', '']) expect(scenarioIdFromOutside(id)).toBe(id)
  })

  it('gives a connector the look of its role', () => {
    expect(edgeLookForRole('flow')).toEqual({ dash: 'solid', arrowEnd: 'arrow', arrowStart: 'none' })
    expect(edgeLookForRole('call')).toEqual({ dash: 'solid', width: 1.75, arrowEnd: 'arrow', arrowStart: 'none' })
    expect(edgeLookForRole('uses')).toEqual({ dash: 'dashed', arrowEnd: 'dot', arrowStart: 'none' })
    expect(edgeLookForRole('link')).toEqual({ dash: 'dotted', arrowEnd: 'none', arrowStart: 'none' })
    expect(edgeLookForRole('call')).not.toBe(LINK_ROLE_STYLE.call)
  })
})

describe('the defaults by family', () => {
  it('has a row for every family of the design, and for every family of the catalogue', () => {
    expect(Object.keys(FAMILY_DEFAULTS).sort()).toEqual(FAMILIES.map(([family]) => family).sort())
    for (const group of CONCEPT_GROUPS) expect(Object.keys(FAMILY_DEFAULTS)).toContain(group)
  })

  it.each(FAMILIES)('%s: the row of the design, number for number', (family, row, call) => {
    const { call: carries, as, ...fields } = FAMILY_DEFAULTS[family as keyof typeof FAMILY_DEFAULTS]
    expect(fields).toEqual(row)
    expect(carries).toBe(call)
    expect(as).toBeUndefined()
  })

  it.each(FAMILIES)('%s: a concept with no row of its own resolves to its family’s', (family, row, call) => {
    const plain = CONCEPTS.filter((concept) => concept.group === family && !NAMED.some((named) => named.id === runsLike(concept.id)))
    for (const concept of plain) {
      const { doc, node, factory } = alone({ concept: concept.id })
      expect(node.concept).toBe(concept.id)
      expect(factory, concept.id).toEqual({ ...NOTHING_SAID, ...row })
      expect(callKind(doc, node), concept.id).toBe(call)
    }
    // Every trigger, every decision and every tool of the catalogue has a row of its own: nothing to try there.
    expect(plain.length > 0 || ['Triggers', 'Decisions', 'Tools'].includes(family), family).toBe(true)
  })
})

describe('the concepts that differ from their family', () => {
  it('has exactly the rows of the design', () => {
    expect(Object.keys(CONCEPT_DEFAULTS).sort()).toEqual(NAMED.map((row) => row.id).sort())
    expect(new Set(NAMED.map((row) => row.id)).size).toBe(NAMED.length)
  })

  it.each(NAMED)('$id: the row of the design, number for number', ({ id, differs, more }) => {
    const { call, as, ...fields } = CONCEPT_DEFAULTS[id]
    expect(fields).toEqual(differs)
    expect(call).toBe(more?.call)
    expect(as).toBe(more?.as)
  })

  it.each(NAMED)('$id: a shape of it resolves to its family’s row with what differs', ({ id }) => {
    const { doc, node, factory } = alone({ concept: id })
    expect(node.concept).toBe(id)
    const expected = expectedFor(id)
    expect(factory).toEqual(expected.factory)
    expect(callKind(doc, node)).toBe(expected.call)
    expect(nodeFactoryDefaults(doc, node)).toBe(factory)
  })

  it('names only concepts the catalogue has, and every new one is in the family the design gives it', () => {
    for (const { id } of NAMED) expect(conceptById(id), id).toBeDefined()
    for (const { id, family } of NEW_CONCEPTS) expect(conceptById(id)?.group, id).toBe(family)
    expect(NEW_CONCEPTS).toHaveLength(51)
  })

  it('every concept of the catalogue resolves, and to nothing the two tables do not say', () => {
    for (const concept of CONCEPTS) {
      const { doc, node, factory } = alone({ concept: concept.id })
      const expected = expectedFor(concept.id)
      expect(factory, concept.id).toEqual(expected.factory)
      expect(callKind(doc, node), concept.id).toBe(expected.call)
    }
  })

  it('spot checks, in the words of the design', () => {
    const of = (concept: string) => alone({ concept }).factory
    expect(of('ephemeral-agent')).toMatchObject({ by: 'agent', workers: 1, takes: 600, varies: 0.6, tokens: 60_000, cost: 0.9 })
    expect(of('claude-code')).toMatchObject({ by: 'agent', workers: 1, takes: 600, tokens: 60_000, cost: 0.9 })
    expect(of('bedrock')).toMatchObject({ by: 'system', workers: 8, takes: 6, varies: 0.5, tokens: 4_000, cost: 0.03 })
    expect(of('llm-gateway')).toMatchObject({ by: 'system', workers: 0, takes: 0.05, tokens: 0, cost: 0 })
    expect(of('reviewer')).toMatchObject({ by: 'person', workers: 1, hours: 'office', takes: 1200, varies: 1, outcomes: { approved: 0.8, changed: 0.2 } })
    expect(of('domain-owner').takes).toBe(1800)
    expect(of('code-review')).toMatchObject({ by: 'person', hours: 'office', takes: 1200 })
    expect(of('on-call')).toMatchObject({ by: 'person', hours: 'always', takes: 300, varies: 1 })
    expect(of('ci-pipeline')).toMatchObject({ by: 'code', workers: 4, takes: 600, varies: 0.4, outcomes: { passed: 0.8, failed: 0.2 } })
    expect(of('jenkins').outcomes).toEqual({ passed: 0.8, failed: 0.2 })
    expect(of('unit-tests')).toMatchObject({ workers: 4, takes: 180, outcomes: { passed: 0.92, failed: 0.08 } })
    expect(of('evals')).toMatchObject({ takes: 300, outcomes: { passed: 0.92, failed: 0.08 } })
    expect(of('service-twin')).toMatchObject({ by: 'system', takes: 0.2, outcomes: {} })
    expect(of('schedule')).toMatchObject({ role: 'source', makes: 'signal', every: 86_400, varies: 0 })
    expect(of('event-stream')).toMatchObject({ role: 'source', makes: 'event', every: 60, varies: 1 })
    expect(of('chat-message')).toMatchObject({ role: 'source', by: 'system', makes: 'request', every: 1800, varies: 1 })
    expect(of('production-issue')).toMatchObject({ role: 'source', makes: 'incident', every: 14_400 })
    expect(of('computer')).toMatchObject({ role: 'work', workers: 10, takes: 10, costPerHour: 0.5 })
    expect(of('budget')).toMatchObject({ role: 'none', budget: 500 })
    expect(of('batch')).toMatchObject({ role: 'wait', gathers: 20, patience: 3600 })
    expect(of('wait')).toMatchObject({ role: 'wait', takes: 86_400, varies: 0.5 })
    expect(of('custom-agent')).toEqual({ ...NOTHING_SAID, ...AGENT_ROW })
    expect(of('agent')).toEqual({ ...NOTHING_SAID, ...AGENT_ROW })
    expect(of('model')).toEqual({ ...NOTHING_SAID, ...FAMILY_ROW.get('Models') })
    // The first outcome listed is the hopeful one: a single piece of work walks the main path (R10).
    for (const concept of CONCEPTS) {
      const first = Object.keys(of(concept.id).outcomes)[0]
      if (first !== undefined) expect(['passed', 'approved', 'allowed', 'kept', 'routine'], concept.id).toContain(first)
      // The shares of a shape's outcomes are the whole of its visits.
      const shares = Object.values(of(concept.id).outcomes)
      if (shares.length > 0) expect(shares.reduce((sum, share) => sum + share, 0), concept.id).toBeCloseTo(1, 9)
    }
  })

  it('says what a call into a shape carries', () => {
    const carries = (input: Partial<NewNodeInput>) => {
      const { doc, node } = alone(input)
      return callKind(doc, node)
    }
    expect(carries({ concept: 'traces' })).toBe('trace')
    expect(carries({ concept: 'audit-log' })).toBe('trace')
    expect(carries({ concept: 'inbox' })).toBe('approval')
    expect(carries({ concept: 'slack' })).toBe('message')
    expect(carries({ concept: 'reviewer' })).toBe('question')
    expect(carries({ concept: 'rag-db' })).toBe('context')
    expect(carries({ concept: 'mcp-server' })).toBe('tool-call')
    expect(carries({ concept: 'llm-gateway' })).toBe('model-call')
    expect(carries({ concept: 'model' })).toBe('model-call')
    expect(carries({ concept: 'custom-agent' })).toBe('task')
    expect(carries({ kind: 'cylinder' })).toBe('context')
    expect(carries({ kind: 'person' })).toBe('question')
    expect(carries({ kind: 'cloud' })).toBe('task')
    expect(carries({ kind: 'roundedBox' })).toBe('request')
  })
})

describe('the usual flaws and catches (ai-factory-spec.md 3.2, the table)', () => {
  /*
   * The table as the specification writes it, in its own words: "0.1 for the families Agents and Harnesses and
   * for agent-step. 0 for orchestrator, chief-of-staff, triage-agent, reviewer-agent, verifier-agent, watchdog,
   * and for everything else", and the six values of `catches` with the concepts each names.
   */
  // Beside the specification's words: three shapes of the pack "Open Factory Spec". A Blueprint stage makes work as an agent step does, a Factory worker
  // runs as an agent, and the Foreman, as the orchestrator, makes none.
  const MAKERS = { value: 0.1, families: ['Agents', 'Harnesses'], concepts: ['agent-step', 'open-factory-stage'] }
  const NOT_MAKERS = ['orchestrator', 'chief-of-staff', 'triage-agent', 'reviewer-agent', 'verifier-agent', 'watchdog', 'open-factory-foreman']
  const CHECKS: Array<[value: number, concepts: string, family?: string]> = [
    [0.7, 'reviewer code-review domain-owner approval-gate human-in-the-loop holdout-scenarios'],
    [0.6, 'verifier-agent'],
    [0.5, 'reviewer-agent evaluator evals', 'Tests'],
    [0.3, 'ci-pipeline cicd-system github-actions gitlab-ci jenkins azure-pipelines codepipeline'],
    [0.2, 'guardrail'],
    [0.1, 'merge-queue'],
  ]
  /** The two concepts that run as agents though they are listed elsewhere ("As Agents"): they take the family's row, `flaws` with it. */
  const RUN_AS_AGENTS = ['agent', 'custom-agent', 'open-factory-worker']

  const usualFlaws = (id: string): number => {
    if (NOT_MAKERS.includes(id)) return 0
    const family = conceptById(id)?.group ?? ''
    return MAKERS.concepts.includes(id) || MAKERS.families.includes(family) || RUN_AS_AGENTS.includes(id) ? MAKERS.value : 0
  }
  const usualCatches = (id: string): number => {
    const named = CHECKS.find(([, concepts]) => concepts.split(' ').includes(id))
    if (named) return named[0]
    return CHECKS.find(([, , family]) => family !== undefined && family === conceptById(id)?.group)?.[0] ?? 0
  }

  it('names only concepts and families the catalogue has, each once', () => {
    const named = [...MAKERS.concepts, ...NOT_MAKERS, ...CHECKS.flatMap(([, concepts]) => concepts.split(' '))]
    for (const id of named) expect(conceptById(id), id).toBeDefined()
    for (const family of [...MAKERS.families, 'Tests']) expect(CONCEPT_GROUPS, family).toContain(family)
    const checks = CHECKS.flatMap(([, concepts]) => concepts.split(' '))
    expect(new Set(checks).size).toBe(checks.length)
    // The five vendor presets are the ones that share cicd-system's row.
    for (const id of ['github-actions', 'gitlab-ci', 'jenkins', 'azure-pipelines', 'codepipeline']) expect(CONCEPT_DEFAULTS[id]).toEqual(CONCEPT_DEFAULTS['cicd-system'])
  })

  it.each([...MAKERS.concepts, ...NOT_MAKERS, ...CHECKS.flatMap(([, concepts]) => concepts.split(' '))].filter((id, i, all) => all.indexOf(id) === i))(
    '%s: a shape of it has the flaws and the catches the table gives it',
    (id) => {
      const { doc, node, factory } = alone({ concept: id })
      expect([id, factory.flaws, factory.catches]).toEqual([id, usualFlaws(id), usualCatches(id)])
      // A usual number is told from one somebody set.
      expect(nodeFactoryDefaults(doc, node)).toBe(factory)
    },
  )

  it('every concept of the catalogue: the table’s value, and 0 for everything else', () => {
    const makers: string[] = []
    const checks: Record<string, string[]> = {}
    for (const concept of CONCEPTS) {
      const { factory } = alone({ concept: concept.id })
      expect([concept.id, factory.flaws, factory.catches]).toEqual([concept.id, usualFlaws(concept.id), usualCatches(concept.id)])
      if (factory.flaws > 0) makers.push(concept.id)
      if (factory.catches > 0) (checks[String(factory.catches)] ??= []).push(concept.id)
    }
    // Who makes flawed work: the agents and harnesses but the six that lead, sort, check and watch; an agent step; what runs as an agent.
    expect(makers.sort()).toEqual(
      [
        'ephemeral-agent', 'always-on-agent', 'agent-runtime', 'swarm', 'ci-fixer-agent',
        ...NAMED_AGENTS.map((agent) => agent.id),
        ...CONCEPTS.filter((concept) => concept.group === 'Harnesses').map((concept) => concept.id),
        'agent-step', 'agent', 'custom-agent', 'open-factory-stage', 'open-factory-worker',
      ].sort(),
    )
    expect(CONCEPTS.filter((concept) => concept.group === 'Harnesses')).toHaveLength(24)
    expect(Object.fromEntries(Object.entries(checks).map(([value, ids]) => [value, ids.length]))).toEqual({ '0.7': 6, '0.6': 1, '0.5': 14, '0.3': 7, '0.2': 1, '0.1': 1 })
    // The family Tests, but for the scenarios the agent never saw, which look closer.
    expect(checks['0.5'].sort()).toEqual(
      ['reviewer-agent', 'evaluator', ...CONCEPTS.filter((concept) => concept.group === 'Tests' && concept.id !== 'holdout-scenarios').map((concept) => concept.id)].sort(),
    )
  })

  it('the numbers themselves, where the tables keep them', () => {
    expect(FAMILY_DEFAULTS.Agents.flaws).toBe(0.1)
    expect(FAMILY_DEFAULTS.Harnesses.flaws).toBe(0.1)
    expect(FAMILY_DEFAULTS.Tests.catches).toBe(0.5)
    // No other family makes flawed work or catches any.
    for (const [family, row] of Object.entries(FAMILY_DEFAULTS)) {
      expect([family, row.flaws ?? 0]).toEqual([family, MAKERS.families.includes(family) ? 0.1 : 0])
      expect([family, row.catches ?? 0]).toEqual([family, family === 'Tests' ? 0.5 : 0])
    }
    expect(DEFAULT_NODE_FACTORY).toMatchObject({ flaws: 0, catches: 0 })
  })

  it('a shape with no concept: a cloud runs as an agent and makes flawed work; nothing with no concept catches any', () => {
    for (const kind of Object.keys(KINDS) as ShapeKind[]) {
      const { doc, shape } = sketch()
      const node = shape('n')
      node.kind = kind
      const factory = resolveNodeFactory(doc, node)
      expect([kind, factory.flaws, factory.catches]).toEqual([kind, kind === 'cloud' ? 0.1 : 0, 0])
    }
  })

  it('what is stored wins, a 0 as well: a reviewer that catches nothing, an agent that makes no flawed work', () => {
    const lax = alone({ concept: 'reviewer' }, { catches: 0 })
    expect(lax.factory.catches).toBe(0)
    expect(nodeFactoryDefaults(lax.doc, lax.node).catches).toBe(0.7)
    const careful = alone({ concept: 'ephemeral-agent' }, { flaws: 0 })
    expect(careful.factory.flaws).toBe(0)
    expect(nodeFactoryDefaults(careful.doc, careful.node).flaws).toBe(0.1)
    expect(alone({ concept: 'orchestrator' }, { flaws: 0.25, catches: 0.4 }).factory).toMatchObject({ flaws: 0.25, catches: 0.4 })
    // A stored value that is no number, or below 0, does not count as stored: the usual stands.
    const junk = { flaws: 'some', catches: -1 } as unknown as Partial<NodeFactory>
    expect(alone({ concept: 'ephemeral-agent' }, junk).factory).toMatchObject({ flaws: 0.1, catches: 0 })
    expect(alone({ concept: 'reviewer' }, junk).factory).toMatchObject({ flaws: 0, catches: 0.7 })
  })
})

describe('how a shape resolves, first match for each field', () => {
  it('1 what is stored wins over the concept, field by field', () => {
    const { factory } = alone({ concept: 'reviewer-agent' }, { workers: 3, takes: 45, outcomes: { approved: 1 } })
    expect(factory).toEqual({ ...expectedFor('reviewer-agent').factory, workers: 3, takes: 45, outcomes: { approved: 1 } })
  })

  it('2 the concept wins over its family', () => {
    expect(alone({ concept: 'orchestrator' }).factory).toMatchObject({ takes: 60, tokens: 8_000, cost: 0.12 })
    expect(alone({ concept: 'ephemeral-agent' }).factory).toMatchObject({ takes: 600, tokens: 60_000, cost: 0.9 })
  })

  it('3 the family fills in what the concept does not say', () => {
    expect(alone({ concept: 'orchestrator' }).factory).toMatchObject({ role: 'work', by: 'agent', workers: 1, varies: 0.6 })
  })

  it('4 the kind counts only for a shape with no concept', () => {
    // A cloud with no concept runs as an agent; a cloud that is an external system does not.
    expect(alone({ kind: 'cloud' }).factory).toEqual({ ...NOTHING_SAID, ...AGENT_ROW })
    expect(alone({ concept: 'external', kind: 'cloud' }).factory).toMatchObject({ by: 'system', takes: 1, tokens: 0 })
    // A note with no concept takes no part; a spec, which is drawn as a note, is context.
    expect(alone({ kind: 'note' }).factory.role).toBe('none')
    expect(alone({ concept: 'spec', kind: 'note' }).factory).toMatchObject({ role: 'work', by: 'system', takes: 0.3 })
  })

  it('5 the defaults fill in the rest', () => {
    const { factory } = alone({ concept: 'orchestrator' })
    expect(factory).toMatchObject({ hours: 'always', holds: 0, patience: 0, gathers: 0, joins: false, sends: 'one', laps: 0, makes: '', every: 0, fails: 0, resumes: false, budget: 0, facts: {} })
  })

  it('a concept nobody knows is no concept: the kind counts', () => {
    const { doc, shape } = sketch()
    const node = { ...shape('x', { kind: 'cylinder' }), concept: 'not-a-concept' }
    doc.nodes.x = node
    expect(resolveNodeFactory(doc, node)).toEqual({ ...NOTHING_SAID, ...FAMILY_ROW.get('Context') })
  })

  it('a kind named like a part of Object is any other shape: it works, by code, 30 s, varies 0.3', () => {
    // A file can hold any word for a kind until the validator has read it.
    for (const kind of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf', 'blob']) {
      const { doc, shape } = sketch()
      const node: NodeItem = { ...shape('n'), kind: kind as ShapeKind }
      doc.nodes.n = node
      expect(resolveNodeFactory(doc, node), kind).toEqual({ ...NOTHING_SAID, takes: 30, varies: 0.3 })
      expect(callKind(doc, node), kind).toBe('request')
      expect(factsFor(node).map((fact) => fact.key), kind).toEqual(['status', 'notes'])
    }
  })

  it('a stored field that is undefined, or not of the field’s type, does not count as stored', () => {
    const junk = { workers: undefined, takes: 'long', varies: Number.NaN, cost: -1, role: 'boss', hours: null, outcomes: [1], joins: 'yes', sends: 'all' } as unknown as Partial<NodeFactory>
    expect(alone({ concept: 'orchestrator' }, junk).factory).toEqual({ ...expectedFor('orchestrator').factory, sends: 'all' })
  })

  it('passes a stored number on as it is: the limits are the validator’s, and a share may be written as a weight', () => {
    // Only the type is read: a number that is a number and not negative. The engine's own documents store shares of 2 and 3.
    const { doc, shape, link } = sketch()
    shape('a', { concept: 'step' }, { workers: 250_000, varies: 2 })
    shape('b', { concept: 'step' })
    const edge = link('e', 'a', 'b', { factory: { share: 3, times: 5_000 } })
    expect(resolveNodeFactory(doc, doc.nodes.a)).toMatchObject({ workers: 250_000, varies: 2 })
    expect(resolveEdgeFactory(doc, edge)).toMatchObject({ share: 3, times: 5_000 })
  })

  it('hours has a third value: a shape whose hours are stored as closed does no work (the design’s section 11, point 5; ai-factory-spec.md 3.1)', () => {
    expect(alone({ concept: 'reviewer' }, { hours: 'closed' }).factory.hours).toBe('closed')
    // The word of a few hours of 23 November is not one the model knows: the validator reads it as 'closed' (3.4).
    expect(alone({ concept: 'reviewer' }, { hours: 'never' as NodeFactory['hours'] }).factory.hours).toBe('office')
    expect(alone({ concept: 'reviewer' }, { hours: 'sometimes' as NodeFactory['hours'] }).factory.hours).toBe('office')
  })

  it('stored outcomes and facts replace the whole map', () => {
    const { factory } = alone({ concept: 'human-in-the-loop' }, { outcomes: { approved: 1 }, facts: { owner: 'Dana' } })
    expect(factory.outcomes).toEqual({ approved: 1 })
    expect(factory.facts).toEqual({ owner: 'Dana' })
  })

  it.each([
    ['person', { ...FAMILY_ROW.get('People') }],
    ['actor', { ...FAMILY_ROW.get('People') }],
    ['cloud', AGENT_ROW],
    ['cylinder', { ...FAMILY_ROW.get('Context') }],
    ['pipe', { role: 'wait' }],
    ['diamond', { ...FAMILY_ROW.get('Decisions') }],
    ['zone', { role: 'none' }],
    ['note', { role: 'none' }],
    ['text', { role: 'none' }],
    ['image', { role: 'none' }],
    ['roundedBox', { role: 'work', by: 'code', takes: 30, varies: 0.3 }],
    ['box', { role: 'work', by: 'code', takes: 30, varies: 0.3 }],
    ['ellipse', { role: 'work', by: 'code', takes: 30, varies: 0.3 }],
    ['hexagon', { role: 'work', by: 'code', takes: 30, varies: 0.3 }],
    ['parallelogram', { role: 'work', by: 'code', takes: 30, varies: 0.3 }],
    ['art', { role: 'none' }],
  ] as Array<[ShapeKind, Differs]>)('with no concept, a %s', (kind, row) => {
    const { doc, shape } = sketch()
    const node = shape('n')
    node.kind = kind
    expect(resolveNodeFactory(doc, node)).toEqual({ ...NOTHING_SAID, ...row })
  })

  it('with no concept, a shape that stands by a 3D model of one\'s own is no scenery: it takes part as a plain shape does, a step done by code', () => {
    const { doc, shape } = sketch()
    const model = shape('n')
    model.kind = 'art'
    model.file = 'f1'
    expect(resolveNodeFactory(doc, model)).toEqual({ ...NOTHING_SAID, role: 'work', by: 'code', takes: 30, varies: 0.3 })
    // A figure of parts that names a file as well is a figure: its parts win, and a figure takes no part.
    const figure = shape('m')
    Object.assign(figure, { kind: 'art', file: 'f1', parts: { parts: [{ is: 'box', at: [0, 5, 0], size: [10, 10, 10] }] } })
    expect(resolveNodeFactory(doc, figure)).toEqual({ ...NOTHING_SAID, role: 'none' })
  })

  it('knows every kind of shape there is', () => {
    expect(Object.keys(KINDS).sort()).toEqual(['actor', 'art', 'box', 'cloud', 'cylinder', 'diamond', 'ellipse', 'hexagon', 'image', 'note', 'parallelogram', 'person', 'pipe', 'roundedBox', 'text', 'zone'])
  })
})

describe('the rules about sources', () => {
  it('a shape with no concept that no hand-off arrives at and one leaves is a source: tasks, every 10 minutes', () => {
    const { shape, link, run } = sketch()
    shape('first')
    shape('second')
    shape('lonely')
    link('e', 'first', 'second')
    expect(run('first')).toEqual({ ...NOTHING_SAID, role: 'source', by: 'code', takes: 30, varies: 0.3, makes: 'task', every: 600 })
    expect(AUTO_SOURCE).toEqual({ role: 'source', makes: 'task', every: 600 })
    expect(run('second').role).toBe('work')
    expect(run('lonely').role).toBe('work')
  })

  it('not when what leaves is a relation, when it has a concept, or when its role is stored', () => {
    const { shape, link, run } = sketch()
    shape('box')
    shape('note', { kind: 'note' })
    link('toNote', 'box', 'note')
    shape('off')
    shape('next')
    link('dotted', 'off', 'next', { flow: { enabled: false } })
    shape('step', { concept: 'step' })
    shape('after', { concept: 'step' })
    link('steps', 'step', 'after')
    shape('said', {}, { role: 'work' })
    link('fromSaid', 'said', 'after')
    expect(run('box').role).toBe('work')
    expect(run('off').role).toBe('work')
    expect(run('step').role).toBe('work')
    expect(run('said').role).toBe('work')
  })

  it('keeps what is stored on a shape that becomes a source', () => {
    const { shape, link, run } = sketch()
    shape('first', {}, { makes: 'incident', every: 60, workers: 2 })
    shape('second')
    link('e', 'first', 'second')
    expect(run('first')).toMatchObject({ role: 'source', makes: 'incident', every: 60, workers: 2 })
  })

  it('a queue, a person and a cloud with no concept start work too; a zone never does', () => {
    const { shape, link, run } = sketch()
    for (const kind of ['pipe', 'person', 'cloud', 'zone'] as const) {
      shape(kind, { kind })
      shape(`${kind}Next`)
      link(`${kind}Out`, kind, `${kind}Next`)
    }
    expect(run('pipe').role).toBe('source')
    expect(run('person')).toMatchObject({ role: 'source', by: 'person', hours: 'office', makes: 'task', every: 600 })
    expect(run('cloud').role).toBe('source')
    expect(run('zone').role).toBe('none')
    expect(run('zoneNext').role).toBe('work')
  })

  it('a chat message that reaches the agents through Slack does not make Slack a second source', () => {
    const { doc, shape, link, run } = sketch()
    shape('chat', { concept: 'chat-message' })
    shape('slack', { concept: 'slack' })
    shape('agent', { concept: 'chief-of-staff' })
    link('a', 'chat', 'slack')
    link('b', 'slack', 'agent')
    expect(run('chat')).toMatchObject({ role: 'source', makes: 'request', every: 1800 })
    expect(run('slack')).toMatchObject({ role: 'work', by: 'system', takes: 1 })
    expect(Object.values(doc.nodes).filter((node) => resolveNodeFactory(doc, node).role === 'source').map((node) => node.id)).toEqual(['chat'])
  })

  it('a source by default that a hand-off arrives at does the work it is handed and sends none of its own', () => {
    const { shape, link, run } = sketch()
    shape('agent', { concept: 'orchestrator' })
    shape('handoff', { concept: 'agent-handoff' })
    shape('worker', { concept: 'ephemeral-agent' })
    link('a', 'agent', 'handoff')
    link('b', 'handoff', 'worker')
    expect(run('handoff')).toEqual({ ...expectedFor('agent-handoff').factory, role: 'work' })
    expect(run('handoff').makes).toBe('task')

    const people = sketch()
    people.shape('user', { concept: 'user' })
    people.shape('support', { concept: 'person' })
    people.link('back', 'support', 'user')
    expect(people.run('user')).toMatchObject({ role: 'work', by: 'person', takes: 600, makes: 'request' })
  })

  it('but stays a source when its role is stored, or when what arrives is not a hand-off', () => {
    const { shape, link, run } = sketch()
    shape('agent', { concept: 'orchestrator' })
    shape('said', { concept: 'agent-handoff' }, { role: 'source' })
    link('a', 'agent', 'said')
    shape('ticket', { concept: 'new-ticket' })
    shape('note', { kind: 'note' })
    link('aside', 'note', 'ticket')
    shape('alarm', { concept: 'alarm' })
    link('dotted', 'agent', 'alarm', { flow: { enabled: false } })
    expect(run('said').role).toBe('source')
    expect(run('ticket').role).toBe('source')
    expect(run('alarm').role).toBe('source')
  })

  it('a stored role is the last word, on a connector too', () => {
    const { shape, link, run } = sketch()
    shape('first')
    shape('second')
    link('e', 'first', 'second', { factory: { role: 'link' } })
    expect(run('first').role).toBe('work')
    const other = sketch()
    other.shape('trigger', { concept: 'trigger' })
    other.shape('model', { concept: 'bedrock' })
    other.shape('ticket', { concept: 'new-ticket' })
    // By the rules a connector into a model that hands nothing on is a call; stored as a hand-off, it arrives.
    other.link('e', 'model', 'ticket', { factory: { role: 'flow' } })
    other.link('f', 'trigger', 'model')
    expect(other.run('ticket').role).toBe('work')
  })
})

describe('what a connector is when nobody said', () => {
  it('3 its data flow was turned off in Basic: a relation, whatever its ends but a computer (which rule 2 reads first)', () => {
    const { shape, link, role } = sketch()
    shape('agent', { concept: 'ephemeral-agent' })
    shape('model', { concept: 'bedrock' })
    shape('computer', { concept: 'computer' })
    shape('inbox', { concept: 'inbox' })
    link('a', 'agent', 'model', { flow: { enabled: false } })
    link('b', 'agent', 'computer', { flow: { enabled: false } })
    link('c', 'agent', 'inbox', { flow: { enabled: false } })
    link('d', 'agent', 'model', { flow: { enabled: true } })
    // A use made in AI factory has its data flow off for Basic's sake (`connectDefaults`) and stays a use.
    expect([role('a'), role('b'), role('c'), role('d')]).toEqual(['link', 'uses', 'link', 'call'])
  })

  it('2 a connector to a computer is a use only when both ends take part in a run, data flow on or off', () => {
    const { shape, link, role } = sketch()
    shape('agent', { concept: 'ephemeral-agent' })
    shape('note', { kind: 'note' })
    shape('computer', { concept: 'computer' })
    shape('laptop', { concept: 'local-computer' })
    shape('spare', { concept: 'computer' }, { role: 'none' })
    link('a', 'agent', 'computer')
    link('b', 'agent', 'laptop', { flow: { enabled: false } })
    link('c', 'note', 'computer')
    link('d', 'note', 'computer', { flow: { enabled: false } })
    link('e', 'agent', 'spare')
    link('f', 'agent', 'spare', { flow: { enabled: false } })
    expect(['a', 'b', 'c', 'd', 'e', 'f'].map(role)).toEqual(['uses', 'uses', 'link', 'link', 'link', 'link'])
  })

  it('4 either end takes no part in a run: a relation', () => {
    const { shape, link, role } = sketch()
    shape('agent', { concept: 'ephemeral-agent' })
    shape('zone', { kind: 'zone' })
    shape('note', { kind: 'note' })
    shape('sandbox', { concept: 'sandbox' })
    shape('budget', { concept: 'budget' })
    shape('computer', { concept: 'computer' }, { role: 'none' })
    shape('model', { concept: 'bedrock' })
    link('a', 'agent', 'zone')
    link('b', 'note', 'agent')
    link('c', 'agent', 'sandbox')
    link('d', 'budget', 'agent')
    link('e', 'agent', 'computer')
    link('f', 'zone', 'model')
    link('gone', 'agent', 'nowhere')
    expect(['a', 'b', 'c', 'd', 'e', 'f', 'gone'].map(role)).toEqual(['link', 'link', 'link', 'link', 'link', 'link', 'link'])
  })

  it('2 it ends at a computer: uses', () => {
    const { shape, link, role } = sketch()
    shape('agent', { concept: 'ephemeral-agent' })
    shape('step', { concept: 'step' })
    shape('computer', { concept: 'computer' })
    shape('laptop', { concept: 'local-computer' })
    link('a', 'agent', 'computer')
    link('b', 'step', 'laptop')
    link('c', 'computer', 'agent')
    expect([role('a'), role('b'), role('c')]).toEqual(['uses', 'uses', 'flow'])
  })

  it('5 it ends at an inbox, or goes from a shape worked by an agent to a person or a channel that hands no work on: a call', () => {
    const { shape, link, role } = sketch()
    shape('agent', { concept: 'ephemeral-agent' })
    shape('step', { concept: 'step' })
    shape('agentStep', { concept: 'agent-step' })
    shape('made', { kind: 'roundedBox' }, { by: 'agent' })
    shape('inbox', { concept: 'inbox' })
    shape('reviewer', { concept: 'reviewer' })
    shape('figure', { kind: 'actor' })
    shape('slack', { concept: 'slack' })
    shape('conversation', { concept: 'conversation' })
    shape('review', { concept: 'code-review' })
    shape('merge', { concept: 'merge-queue' })
    shape('owner', { concept: 'domain-owner' })
    link('a', 'step', 'inbox')
    link('b', 'agent', 'reviewer')
    link('c', 'agent', 'figure')
    link('d', 'agent', 'slack')
    link('e', 'agentStep', 'conversation')
    link('f', 'made', 'reviewer')
    link('g', 'step', 'reviewer')
    link('h', 'owner', 'agent')
    link('i', 'step', 'slack')
    link('j', 'agent', 'review')
    // An inbox is called whatever it hands on, and by anything: it passes the call on to whoever serves it.
    link('k', 'inbox', 'merge')
    link('l', 'agent', 'inbox')
    expect(['a', 'b', 'c', 'd', 'e', 'f', 'l'].map(role)).toEqual(['call', 'call', 'call', 'call', 'call', 'call', 'call'])
    // Not by an agent, not to a person or a channel, or out of an inbox: hand-offs.
    expect(['g', 'h', 'i', 'j', 'k'].map(role)).toEqual(['flow', 'flow', 'flow', 'flow', 'flow'])
  })

  it('5 the only way on is straight back to the agent that asks: an ask and a post; to another agent it is work handed on', () => {
    const { shape, link, role } = sketch()
    shape('agent', { concept: 'ephemeral-agent' })
    shape('made', { kind: 'roundedBox' }, { by: 'agent' })
    shape('reviewer', { concept: 'reviewer' })
    shape('slack', { concept: 'slack' })
    link('ask', 'agent', 'reviewer')
    link('answer', 'reviewer', 'agent')
    link('post', 'agent', 'slack')
    link('reply', 'slack', 'agent')
    link('other', 'made', 'reviewer')
    expect([role('ask'), role('post')]).toEqual(['call', 'call'])
    // What comes back is read by its own ends: neither goes to a shape that is asked or called (rule 7).
    expect([role('answer'), role('reply')]).toEqual(['flow', 'flow'])
    // Another shape worked by an agent that goes to the same reviewer is not the one the reviewer answers: its work is handed on.
    expect(role('other')).toBe('flow')
  })

  it('5 what an agent does by asking is a call: ask a person, post a message, call a tool, each of which hands no work on', () => {
    const { shape, link, role, run } = sketch()
    shape('agent', { concept: 'ephemeral-agent' })
    shape('agentStep', { concept: 'agent-step' })
    shape('harness', { concept: 'claude-code' })
    shape('made', { kind: 'roundedBox' }, { by: 'agent' })
    shape('step', { concept: 'step' })
    shape('quiet', { concept: 'ephemeral-agent' }, { by: 'code' })
    shape('ask', { concept: 'ask-person' })
    shape('inbox', { concept: 'inbox' })
    shape('post', { concept: 'post-message' })
    shape('slack', { concept: 'slack' })
    shape('tool', { concept: 'tool-call' })
    shape('tools', { concept: 'mcp-server' })
    shape('off', { concept: 'tool-call' }, { role: 'none' })
    link('a', 'agent', 'ask')
    link('b', 'ask', 'inbox')
    link('c', 'agent', 'post')
    link('d', 'post', 'slack')
    link('e', 'agent', 'tool')
    link('f', 'tool', 'tools')
    // Whoever an agent works: an agent step, a harness, a box that says so.
    link('g', 'agentStep', 'tool')
    link('h', 'harness', 'post')
    link('i', 'made', 'ask')
    // A shape that code works, and an agent that is said to be worked by code.
    link('j', 'step', 'ask')
    link('k', 'step', 'tool')
    link('l', 'quiet', 'post')
    // Rules 3 and 4 come first: data flow off, and an end that takes no part.
    link('m', 'agent', 'ask', { flow: { enabled: false } })
    link('n', 'agent', 'off')
    // What leaves each of the three is a call itself (into an inbox; a post to a channel that hands nothing on; a
    // tool call into its tools), so none of them hands work on: an agent asks, posts and calls.
    expect(['b', 'd', 'f'].map(role)).toEqual(['call', 'call', 'call'])
    expect(['a', 'c', 'e', 'g', 'h', 'i'].map(role)).toEqual(['call', 'call', 'call', 'call', 'call', 'call'])
    // Not from a shape that an agent works: hand-offs, as before.
    expect(['j', 'k', 'l'].map(role)).toEqual(['flow', 'flow', 'flow'])
    expect(['m', 'n'].map(role)).toEqual(['link', 'link'])
    // The three do their part of the work when they are asked, and start none.
    expect(['ask', 'post', 'tool'].map((id) => run(id).role)).toEqual(['work', 'work', 'work'])
    // With nothing drawn after them, and with the answer drawn straight back (the lead's addendum 1).
    for (const concept of ['ask-person', 'post-message', 'tool-call']) {
      const bare = sketch()
      bare.shape('agent', { concept: 'ephemeral-agent' })
      bare.shape('asked', { concept })
      bare.link('to', 'agent', 'asked')
      expect(bare.role('to'), concept).toBe('call')
      const answered = sketch()
      answered.shape('agent', { concept: 'ephemeral-agent' })
      answered.shape('asked', { concept })
      answered.link('to', 'agent', 'asked')
      answered.link('back', 'asked', 'agent')
      expect([answered.role('to'), answered.role('back')], concept).toEqual(['call', 'flow'])
      expect([sketchOf(answered.doc).role('back'), sketchOf(answered.doc).role('to')], concept).toEqual(['flow', 'call'])
    }
  })

  it('5 an ask, a post or a tool call that hands the work on is a step of a line, and a line that is drawn is not broken (the lead’s addendum 19)', () => {
    // The line inside an agent, as the owner's drawings have it: the loop, planning, a tool call, an evaluator, a
    // hand-off, an artifact; the tool call reaches down to its tools, and the evaluator sends work round again.
    const { doc, shape, link, role, run } = sketch()
    const inside: Record<string, string> = {
      loop: 'agent-loop', planning: 'planning', tool: 'tool-call', evaluator: 'evaluator', handoff: 'handoff', artifact: 'artifact', tools: 'mcp-server', skill: 'skill',
    }
    for (const [id, concept] of Object.entries(inside)) shape(id, { concept })
    link('a', 'loop', 'planning')
    link('b', 'planning', 'tool')
    link('c', 'tool', 'evaluator')
    link('d', 'evaluator', 'loop')
    link('e', 'evaluator', 'handoff')
    link('f', 'handoff', 'artifact')
    link('g', 'tool', 'tools')
    link('h', 'tool', 'skill')
    // Planning is worked by an agent and the connector ends at a tool call: rule 5's second case, were it not that
    // the tool call hands the work on to the evaluator.
    expect(run('planning').by).toBe('agent')
    expect(['a', 'b', 'c', 'd', 'e', 'f'].map(role)).toEqual(['flow', 'flow', 'flow', 'flow', 'flow', 'flow'])
    expect(['g', 'h'].map(role)).toEqual(['call', 'call'])
    // Asked last to first, of a document that was never asked anything.
    expect(['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'].map(sketchOf(doc).role)).toEqual(['call', 'call', 'flow', 'flow', 'flow', 'flow', 'flow', 'flow'])
    // Nothing is stored for it, and nothing has to be.
    expect(Object.values(doc.edges).every((edge) => edge.factory === undefined)).toBe(true)

    // An ask and a post that hand the work on are steps of a line too: agent, Ask a person, a reviewer, then merge;
    // agent, Post a message, Slack, then a developer.
    const asks = sketch()
    asks.shape('agent', { concept: 'ephemeral-agent' })
    asks.shape('ask', { concept: 'ask-person' })
    asks.shape('reviewer', { concept: 'reviewer' })
    asks.shape('merge', { concept: 'deploy' })
    asks.link('a', 'agent', 'ask')
    asks.link('b', 'ask', 'reviewer')
    asks.link('c', 'reviewer', 'merge')
    expect(['a', 'b', 'c'].map(asks.role)).toEqual(['flow', 'flow', 'flow'])
    const posts = sketch()
    posts.shape('agent', { concept: 'ephemeral-agent' })
    posts.shape('post', { concept: 'post-message' })
    posts.shape('slack', { concept: 'slack' })
    posts.shape('developer', { concept: 'developer' })
    posts.link('a', 'agent', 'post')
    posts.link('b', 'post', 'slack')
    posts.link('c', 'slack', 'developer')
    expect(['a', 'b', 'c'].map(posts.role)).toEqual(['flow', 'flow', 'flow'])
    // Without the last connector of each, the line is an agent that asks: the reviewer and Slack hand nothing on.
    const short = sketch()
    short.shape('agent', { concept: 'ephemeral-agent' })
    short.shape('ask', { concept: 'ask-person' })
    short.shape('reviewer', { concept: 'reviewer' })
    short.link('a', 'agent', 'ask')
    short.link('b', 'ask', 'reviewer')
    expect(['a', 'b'].map(short.role)).toEqual(['call', 'call'])

    // What leads on has to be a hand-off, as in rule 6: a relation, a stored call and a connector whose data flow is
    // off are no work handed on. And what a person says of the connector itself is the last word (rule 1).
    const aside = sketch()
    aside.shape('agent', { concept: 'ephemeral-agent' })
    aside.shape('tool', { concept: 'tool-call' })
    aside.shape('pr', { concept: 'pull-request' })
    aside.shape('note', { kind: 'note' })
    aside.shape('wiki', { concept: 'step' })
    aside.link('a', 'agent', 'tool')
    aside.link('b', 'tool', 'note')
    aside.link('c', 'tool', 'pr', { factory: { role: 'call' } })
    aside.link('d', 'tool', 'wiki', { flow: { enabled: false } })
    expect(aside.role('a')).toBe('call')
    const handed: ArchDocument = { ...aside.doc, edges: { ...aside.doc.edges, c: { ...aside.doc.edges.c, factory: { role: 'flow' } } } }
    expect(defaultLinkRole(handed, handed.edges.a)).toBe('flow')
    const said: ArchDocument = { ...handed, edges: { ...handed.edges, a: { ...handed.edges.a, factory: { role: 'call' } } } }
    expect([resolveEdgeFactory(said, said.edges.a).role, defaultLinkRole(said, said.edges.a)]).toEqual(['call', 'flow'])
  })

  it('5 a person or a channel that hands the work on is handed it: agent, then reviewer, then merge', () => {
    // The design's section 11, point 2: rule 4 has rule 5's condition.
    const { shape, link, role, run } = sketch()
    shape('ticket', { concept: 'new-ticket' })
    shape('agent', { concept: 'ephemeral-agent' })
    shape('reviewer', { concept: 'reviewer' })
    shape('merge', { concept: 'deploy' })
    link('a', 'ticket', 'agent')
    link('b', 'agent', 'reviewer')
    link('c', 'reviewer', 'merge')
    expect(['a', 'b', 'c'].map(role)).toEqual(['flow', 'flow', 'flow'])
    expect(['ticket', 'agent', 'reviewer', 'merge'].map((id) => run(id).role)).toEqual(['source', 'work', 'work', 'work'])
    // Through a channel too: the agent hands the work to a developer by way of Slack.
    const chat = sketch()
    chat.shape('agent', { concept: 'ephemeral-agent' })
    chat.shape('slack', { concept: 'slack' })
    chat.shape('developer', { concept: 'developer' })
    chat.link('a', 'agent', 'slack')
    chat.link('b', 'slack', 'developer')
    expect(['a', 'b'].map(chat.role)).toEqual(['flow', 'flow'])
    // The owner's drawing: a decision model sends the work to a person, who opens the pull request.
    const triage = sketch()
    triage.shape('need', { concept: 'customer-need' })
    triage.shape('decides', { concept: 'decision-model' })
    triage.shape('triage', { concept: 'product-person' })
    triage.shape('pr', { concept: 'pull-request' })
    triage.link('a', 'need', 'decides')
    triage.link('b', 'decides', 'triage')
    triage.link('c', 'triage', 'pr')
    expect(['a', 'b', 'c'].map(triage.role)).toEqual(['flow', 'flow', 'flow'])
    // A person that work is handed to does that work and sends none of its own (the second rule about sources).
    expect(['need', 'decides', 'triage', 'pr'].map((id) => triage.run(id).role)).toEqual(['source', 'work', 'work', 'work'])
    // What leads on has to be a hand-off: a relation, a stored call and a connector that is turned off are not.
    const aside = sketch()
    aside.shape('agent', { concept: 'ephemeral-agent' })
    aside.shape('reviewer', { concept: 'reviewer' })
    aside.shape('zone', { concept: 'boundary' })
    aside.shape('merge', { concept: 'deploy' })
    aside.shape('wiki', { concept: 'step' })
    aside.link('a', 'agent', 'reviewer')
    aside.link('b', 'reviewer', 'zone')
    aside.link('c', 'reviewer', 'merge', { factory: { role: 'call' } })
    aside.link('d', 'reviewer', 'wiki', { flow: { enabled: false } })
    expect(aside.role('a')).toBe('call')
    aside.doc.edges.c.factory = { role: 'flow' }
    expect(defaultLinkRole({ ...aside.doc, edges: { ...aside.doc.edges } }, aside.doc.edges.a)).toBe('flow')
  })

  it('5 a connector straight back to the shape that asks is its answer: user, agent, and a connector back (the lead’s addendum 1)', () => {
    const { doc, shape, link, role, run } = sketch()
    shape('user', { concept: 'user' })
    shape('agent', { concept: 'ephemeral-agent' })
    link('ask', 'user', 'agent')
    link('answer', 'agent', 'user')
    link('again', 'agent', 'user')
    // The user hands no work on to any shape but the agent that asks: the agent asks the user, twice over.
    expect([role('ask'), role('answer'), role('again')]).toEqual(['flow', 'call', 'call'])
    // So the user is still where work starts, and the agent is handed it: the first drawing a person makes plays.
    expect(run('user')).toMatchObject({ role: 'source', makes: 'request' })
    expect(run('agent').role).toBe('work')
    // Whichever is asked first.
    const back = sketch()
    back.shape('user', { concept: 'user' })
    back.shape('agent', { concept: 'ephemeral-agent' })
    back.link('ask', 'user', 'agent')
    back.link('answer', 'agent', 'user')
    expect([back.run('agent').role, back.run('user').role]).toEqual(['work', 'source'])
    expect([back.role('answer'), back.role('ask')]).toEqual(['call', 'flow'])
    // A way on to somebody else is work handed on: the user is handed the work, and sends none of its own.
    const on = sketch()
    on.shape('user', { concept: 'user' })
    on.shape('agent', { concept: 'ephemeral-agent' })
    on.shape('other', { concept: 'always-on-agent' })
    on.link('ask', 'user', 'agent')
    on.link('answer', 'agent', 'user')
    on.link('more', 'user', 'other')
    expect(['ask', 'answer', 'more'].map(on.role)).toEqual(['flow', 'flow', 'flow'])
    expect(on.run('user').role).toBe('work')
    // A developer and an agent with a connector each way, and a chat message that reaches the agent through Slack
    // with the answer posted back: the second checker's drawings (d) and (c).
    const pair = sketch()
    pair.shape('developer', { concept: 'developer' })
    pair.shape('agent', { concept: 'ephemeral-agent' })
    pair.link('to', 'developer', 'agent')
    pair.link('back', 'agent', 'developer')
    expect([pair.role('to'), pair.role('back')]).toEqual(['flow', 'call'])
    const chat = sketch()
    chat.shape('message', { concept: 'chat-message' })
    chat.shape('slack', { concept: 'slack' })
    chat.shape('agent', { concept: 'chief-of-staff' })
    chat.link('a', 'message', 'slack')
    chat.link('b', 'slack', 'agent')
    chat.link('c', 'agent', 'slack')
    expect(['a', 'b', 'c'].map(chat.role)).toEqual(['flow', 'flow', 'call'])
    expect(['message', 'slack', 'agent'].map((id) => chat.run(id).role)).toEqual(['source', 'work', 'work'])
    // What a person says of the connector back is still the last word (rule 1).
    const said: ArchDocument = { ...doc, edges: { ...doc.edges, answer: { ...doc.edges.answer, factory: { role: 'flow' } } } }
    expect(resolveEdgeFactory(said, said.edges.answer).role).toBe('flow')
    expect(resolveNodeFactory(said, said.nodes.user).role).toBe('work')
  })

  it('6 a connector straight back to the shape that asks is its answer: agent and model, a connector each way (the lead’s addendum 1)', () => {
    for (const concept of ['bedrock', 'long-term-memory', 'mcp-server', 'traces', 'access-policy']) {
      const { shape, link, role, run } = sketch()
      shape('agent', { concept: 'ephemeral-agent' })
      shape('end', { concept })
      link('to', 'agent', 'end')
      link('back', 'end', 'agent')
      // It hands no work on to any shape but the agent that asks: the agent calls it. What comes back is read by
      // its own ends: a hand-off by rule 7, which the engine does not take for a start (spec-engine-graph).
      expect([role('to'), role('back')], concept).toEqual(['call', 'flow'])
      expect([run('agent').role, run('end').role], concept).toEqual(['work', 'work'])
    }
    // Asked the other way round first.
    const other = sketch()
    other.shape('agent', { concept: 'ephemeral-agent' })
    other.shape('model', { concept: 'bedrock' })
    other.link('to', 'agent', 'model')
    other.link('back', 'model', 'agent')
    expect([other.role('back'), other.role('to')]).toEqual(['flow', 'call'])
    // A ticket, an agent, and the model each way: the agent is handed the ticket and calls the model.
    const line = sketch()
    line.shape('ticket', { concept: 'new-ticket' })
    line.shape('agent', { concept: 'ephemeral-agent' })
    line.shape('model', { concept: 'bedrock' })
    line.shape('step', { concept: 'step' })
    line.link('a', 'ticket', 'agent')
    line.link('b', 'agent', 'model')
    line.link('c', 'model', 'agent')
    line.link('d', 'step', 'model')
    expect(['a', 'b', 'c'].map(line.role)).toEqual(['flow', 'call', 'flow'])
    // Another shape that goes to the same model is not the one the model answers: to it the model hands work on.
    expect(line.role('d')).toBe('flow')
    // A way on to another shape is work handed on, as before: agent, then model, then pull request.
    const on = sketch()
    on.shape('agent', { concept: 'ephemeral-agent' })
    on.shape('model', { concept: 'bedrock' })
    on.shape('pr', { concept: 'pull-request' })
    on.link('to', 'agent', 'model')
    on.link('back', 'model', 'agent')
    on.link('on', 'model', 'pr')
    expect(['to', 'back', 'on'].map(on.role)).toEqual(['flow', 'flow', 'flow'])
    // Two shapes that are both called, with a connector each way: each is the other's answer, so each calls the
    // other, and the agent calls the gateway. (Round a loop of three there is no way straight back: hand-offs.)
    const both = sketch()
    both.shape('agent', { concept: 'ephemeral-agent' })
    both.shape('gateway', { concept: 'llm-gateway' })
    both.shape('model', { concept: 'bedrock' })
    both.link('a', 'agent', 'gateway')
    both.link('b', 'gateway', 'model')
    both.link('c', 'model', 'gateway')
    expect(['a', 'b', 'c'].map(both.role)).toEqual(['call', 'call', 'call'])
    expect(['c', 'b', 'a'].map(sketchOf(both.doc).role)).toEqual(['call', 'call', 'call'])
  })

  it('a connector from a shape to itself that says nothing is a relation, and the connectors beside it read as they do without it', () => {
    const drawn = (loops: boolean) => {
      const { shape, link, role } = sketch()
      shape('model', { concept: 'bedrock' })
      shape('step', { concept: 'step' })
      shape('agent', { concept: 'ephemeral-agent' }, { by: 'agent' })
      shape('user', { concept: 'user' }, { by: 'agent' })
      if (loops) link('round', 'model', 'model')
      link('into', 'step', 'model')
      if (loops) link('self', 'user', 'user')
      link('ask', 'agent', 'user')
      return role
    }
    expect(['round', 'self'].map(drawn(true))).toEqual(['link', 'link'])
    expect(['into', 'ask'].map(drawn(true))).toEqual(['into', 'ask'].map(drawn(false)))
    expect(['into', 'ask'].map(drawn(true))).toEqual(['call', 'call'])
  })

  it('a connector from a shape to itself whose role somebody stored keeps it, and as a hand-off it is work handed on', () => {
    const { doc, shape, link, role } = sketch()
    shape('model', { concept: 'bedrock' })
    shape('step', { concept: 'step' })
    const round = link('round', 'model', 'model', { factory: { role: 'flow' } })
    link('into', 'step', 'model')
    expect(resolveEdgeFactory(doc, round).role).toBe('flow')
    expect(role('into')).toBe('flow')
  })

  it('5 and 6 the design’s own factory: ticket to merged pull request, every connector as its prototype has it', () => {
    const { shape, link, role } = sketch()
    const shapes: Record<string, string> = {
      ticket: 'new-ticket', agent: 'ephemeral-agent', computers: 'computer', gateway: 'llm-gateway', model: 'llm-inference', tools: 'mcp-server',
      conversation: 'conversation', pr: 'pull-request', ci: 'ci-pipeline', reviewerAgent: 'reviewer-agent', reviewer: 'reviewer', merge: 'cd-pipeline', production: 'production',
    }
    for (const [id, concept] of Object.entries(shapes)) shape(id, { concept })
    // The scenario ticketToPr (rows 1 and 9 of the table in 3.3): from, to, what it is there, and the outcome it asks for.
    const links: Array<[string, string, string, string?]> = [
      ['ticket', 'agent', 'flow'], ['agent', 'conversation', 'call'], ['agent', 'computers', 'uses'], ['agent', 'gateway', 'call'],
      ['gateway', 'model', 'call'], ['agent', 'tools', 'call'], ['agent', 'pr', 'flow'], ['pr', 'ci', 'flow'],
      ['ci', 'reviewerAgent', 'flow', 'passed'], ['ci', 'agent', 'flow', 'failed'], ['reviewerAgent', 'reviewer', 'flow', 'approved'],
      ['reviewerAgent', 'agent', 'flow', 'changed'], ['reviewer', 'merge', 'flow', 'approved'], ['reviewer', 'agent', 'flow', 'changed'],
      ['merge', 'production', 'flow'], ['agent', 'reviewer', 'flow', 'gaveUp'],
    ]
    links.forEach(([from, to, , on], i) => link(`e${i + 1}`, from, to, on ? { factory: { on } } : {}))
    expect(links.map((_, i) => role(`e${i + 1}`))).toEqual(links.map(([, , is]) => is))
  })

  it.each([
    'bedrock', 'llm-gateway', 'embedding-model', 'model',
    'rag-db', 'long-term-memory', 'spec', 'folder',
    'mcp-server', 'skill', 'tool-gateway', 'custom-agent',
    'traces', 'audit-log', 'credential-vault', 'secret', 'access-policy', 'egress-gateway',
  ])('6 it ends at a %s that hands no work on: a call', (concept) => {
    const { shape, link, role } = sketch()
    shape('step', { concept: 'step' })
    shape('end', { concept })
    shape('pr', { concept: 'pull-request' })
    link('into', 'step', 'end')
    expect(role('into')).toBe('call')
    const line = sketch()
    line.shape('step', { concept: 'step' })
    line.shape('end', { concept })
    line.shape('pr', { concept: 'pull-request' })
    line.link('into', 'step', 'end')
    line.link('on', 'end', 'pr')
    expect([line.role('into'), line.role('on')]).toEqual(['flow', 'flow'])
  })

  it('6 a cylinder with no concept is a store; an agent, a queue and a test are not called', () => {
    const { shape, link, role } = sketch()
    shape('step', { concept: 'step' })
    shape('db', { kind: 'cylinder' })
    shape('agent', { concept: 'agent' })
    shape('queue', { concept: 'work-queue' })
    shape('tests', { concept: 'unit-tests' })
    shape('database', { concept: 'database' })
    link('a', 'step', 'db')
    link('b', 'step', 'agent')
    link('c', 'step', 'queue')
    link('d', 'step', 'tests')
    link('e', 'step', 'database')
    expect(['a', 'b', 'c', 'd', 'e'].map(role)).toEqual(['call', 'flow', 'flow', 'flow', 'flow'])
  })

  it('6 a gateway that calls a model is itself called', () => {
    const { shape, link, role } = sketch()
    shape('agent', { concept: 'ephemeral-agent' })
    shape('gateway', { concept: 'llm-gateway' })
    shape('bedrock', { concept: 'bedrock' })
    shape('openrouter', { concept: 'openrouter' })
    shape('policy', { concept: 'access-policy' })
    shape('folder', { concept: 'folder' })
    link('a', 'agent', 'gateway')
    link('b', 'gateway', 'bedrock')
    link('c', 'gateway', 'openrouter')
    link('d', 'agent', 'policy')
    link('e', 'policy', 'folder')
    expect(['a', 'b', 'c', 'd', 'e'].map(role)).toEqual(['call', 'call', 'call', 'call', 'call'])
  })

  it('6 the pipeline case: agent, then model, then pull request: the connector into the model stays a hand-off', () => {
    const { shape, link, role, run } = sketch()
    shape('ticket', { concept: 'new-ticket' })
    shape('agent', { concept: 'ephemeral-agent' })
    shape('model', { concept: 'bedrock' })
    shape('pr', { concept: 'pull-request' })
    link('a', 'ticket', 'agent')
    link('b', 'agent', 'model')
    link('c', 'model', 'pr')
    expect([role('a'), role('b'), role('c')]).toEqual(['flow', 'flow', 'flow'])
    expect(run('ticket').role).toBe('source')
  })

  it('6 what is stored on the connectors that lead on counts', () => {
    const { shape, link, role } = sketch()
    shape('agent', { concept: 'ephemeral-agent' })
    shape('model', { concept: 'bedrock' })
    shape('pr', { concept: 'pull-request' })
    shape('memory', { concept: 'long-term-memory' })
    shape('index', { concept: 'rag-db' })
    link('a', 'agent', 'model')
    link('b', 'model', 'pr', { factory: { role: 'link' } })
    link('c', 'agent', 'memory')
    link('d', 'memory', 'index', { factory: { role: 'flow' } })
    expect(role('a')).toBe('call')
    expect(role('c')).toBe('flow')
    // The rules themselves do not look at what is stored on the connector they are asked about.
    expect([role('b'), role('d')]).toEqual(['flow', 'call'])
  })

  it('6 is safe on a loop: a connector whose role is being worked out counts as a hand-off', () => {
    const { shape, link, role } = sketch()
    shape('a', { concept: 'bedrock' })
    shape('b', { concept: 'rag-db' })
    shape('c', { concept: 'mcp-server' })
    shape('leaf', { concept: 'long-term-memory' })
    shape('self', { concept: 'bedrock' })
    link('ab', 'a', 'b')
    link('bc', 'b', 'c')
    link('ca', 'c', 'a')
    link('leaf', 'b', 'leaf')
    link('loop', 'self', 'self')
    // The connector from a shape to itself says nothing, so it is a relation and asks nothing of the circle.
    expect(['ab', 'bc', 'ca', 'leaf', 'loop'].map(role)).toEqual(['flow', 'flow', 'flow', 'call', 'link'])
    // Asked in another order, the answers are the same.
    const again = sketch()
    again.shape('a', { concept: 'bedrock' })
    again.shape('b', { concept: 'rag-db' })
    again.shape('c', { concept: 'mcp-server' })
    again.shape('leaf', { concept: 'long-term-memory' })
    again.link('ab', 'a', 'b')
    again.link('bc', 'b', 'c')
    again.link('ca', 'c', 'a')
    again.link('leaf', 'b', 'leaf')
    expect(['leaf', 'ca', 'bc', 'ab'].map(again.role)).toEqual(['call', 'flow', 'flow', 'flow'])
  })

  it('6 a line of twenty thousand stores does not run out of call stack', () => {
    const { doc, shape, link, role } = sketch()
    const count = 20_000
    for (let i = 0; i < count; i++) shape(`s${i}`, { kind: 'cylinder' })
    for (let i = 0; i + 1 < count; i++) link(`e${i}`, `s${i}`, `s${i + 1}`)
    expect(role('e0')).toBe('call')
    expect(role(`e${count - 2}`)).toBe('call')
    expect(Object.values(doc.edges).every((edge) => defaultLinkRole(doc, edge) === 'call')).toBe(true)
  })

  it('7 otherwise: a hand-off', () => {
    const { shape, link, role } = sketch()
    shape('ticket', { concept: 'new-ticket' })
    shape('agent', { concept: 'ephemeral-agent' })
    shape('pr', { concept: 'pull-request' })
    shape('ci', { concept: 'ci-pipeline' })
    shape('reviewerAgent', { concept: 'reviewer-agent' })
    shape('box')
    link('a', 'ticket', 'agent')
    link('b', 'agent', 'pr')
    link('c', 'pr', 'ci')
    link('d', 'ci', 'reviewerAgent')
    link('e', 'reviewerAgent', 'agent')
    link('f', 'agent', 'box')
    expect(['a', 'b', 'c', 'd', 'e', 'f'].map(role)).toEqual(['flow', 'flow', 'flow', 'flow', 'flow', 'flow'])
  })

  it('answers for a connector that is not in the diagram yet, as the connect tool asks', () => {
    const { doc, shape } = sketch()
    shape('agent', { concept: 'ephemeral-agent' })
    shape('model', { concept: 'bedrock' })
    shape('computer', { concept: 'computer' })
    shape('pr', { concept: 'pull-request' })
    const draft = (source: string, target: string) => defaultLinkRole(doc, createEdge({ source, target }))
    expect([draft('agent', 'model'), draft('agent', 'computer'), draft('agent', 'pr')]).toEqual(['call', 'uses', 'flow'])
    expect(resolveEdgeFactory(doc, createEdge({ source: 'agent', target: 'model' }))).toEqual({ ...DEFAULT_EDGE_FACTORY, role: 'call' })
    expect(Object.keys(doc.edges)).toEqual([])
  })

  it('resolves a connector: what is stored, else the defaults with that role', () => {
    const { doc, shape, link } = sketch()
    shape('agent', { concept: 'ephemeral-agent' })
    shape('model', { concept: 'bedrock' })
    shape('pr', { concept: 'pull-request' })
    const call = link('a', 'agent', 'model')
    const many = link('b', 'agent', 'model', { factory: { times: 8, share: 0.5, carries: 'context' } })
    const said = link('c', 'agent', 'model', { factory: { role: 'flow', on: 'failed' } })
    const flow = link('d', 'agent', 'pr')
    const junk = link('e', 'agent', 'pr', { factory: { role: 'pipe', times: -2, parks: 1, on: 7 } as unknown as Partial<EdgeFactory> })
    expect(resolveEdgeFactory(doc, call)).toEqual({ role: 'call', carries: '', on: '', share: 1, times: 1, parks: false, only: '' })
    expect(resolveEdgeFactory(doc, many)).toEqual({ role: 'call', carries: 'context', on: '', share: 0.5, times: 8, parks: false, only: '' })
    expect(resolveEdgeFactory(doc, said)).toEqual({ role: 'flow', carries: '', on: 'failed', share: 1, times: 1, parks: false, only: '' })
    expect(resolveEdgeFactory(doc, flow)).toEqual(DEFAULT_EDGE_FACTORY)
    expect(resolveEdgeFactory(doc, junk)).toEqual(DEFAULT_EDGE_FACTORY)
    expect(resolveEdgeFactory(doc, call)).toBe(resolveEdgeFactory(doc, call))
  })
})

describe('the seven rules of a connector, a small drawing for each (ai-factory-spec.md 3.2)', () => {
  /** One connector between two shapes, and what the drawing makes of it. */
  function drawn(from: Partial<NewNodeInput>, to: Partial<NewNodeInput>, more: Partial<EdgeItem> = {}, stored?: { from?: Partial<NodeFactory>; to?: Partial<NodeFactory> }) {
    const { doc, shape, link } = sketch()
    shape('from', from, stored?.from)
    shape('to', to, stored?.to)
    const edge = link('e', 'from', 'to', more)
    return { doc, edge, usual: defaultLinkRole(doc, edge), is: resolveEdgeFactory(doc, edge).role }
  }
  const agent = { concept: 'ephemeral-agent' }

  it('1 a role is stored: that is what the connector is, whatever rules 2 to 7 would make of it', () => {
    const cases: Array<[to: Partial<NewNodeInput>, said: LinkRole, usual: LinkRole, more?: Partial<EdgeItem>]> = [
      [{ concept: 'computer' }, 'flow', 'uses'],
      [{ concept: 'pull-request' }, 'call', 'link', { flow: { enabled: false } }],
      [{ kind: 'note' }, 'uses', 'link'],
      [{ concept: 'inbox' }, 'flow', 'call'],
      [{ concept: 'bedrock' }, 'link', 'call'],
      [{ concept: 'pull-request' }, 'uses', 'flow'],
    ]
    for (const [to, said, usual, more] of cases) {
      const made = drawn(agent, to, { ...more, factory: { role: said } })
      // `defaultLinkRole` goes on answering what the drawing gives with nothing stored: Build reads it as "the usual".
      expect([made.is, made.usual], JSON.stringify(to)).toEqual([said, usual])
    }
    // A word that is no role is not stored.
    expect(drawn(agent, { concept: 'pull-request' }, { factory: { role: 'pipe' as LinkRole } }).is).toBe('flow')
  })

  it('2 both ends take part in a run and it ends at a computer or a local computer: uses', () => {
    expect(drawn(agent, { concept: 'computer' }).is).toBe('uses')
    expect(drawn({ concept: 'step' }, { concept: 'local-computer' }).is).toBe('uses')
    // A use made in AI factory has its data flow off for Basic's sake, and stays a use: rule 2 comes before rule 3.
    expect(drawn(agent, { concept: 'computer' }, { flow: { enabled: false } }).is).toBe('uses')
    // A connector to a computer that takes no part, or from a shape that takes none, stays a relation (rule 4).
    expect(drawn(agent, { concept: 'computer' }, {}, { to: { role: 'none' } }).is).toBe('link')
    expect(drawn({ kind: 'note' }, { concept: 'computer' }).is).toBe('link')
    expect(drawn({ concept: 'sandbox' }, { concept: 'local-computer' }).is).toBe('link')
    expect(drawn(agent, { concept: 'computer' }, {}, { from: { role: 'none' } }).is).toBe('link')
    // Out of a computer it is read by the rules that follow.
    expect(drawn({ concept: 'computer' }, agent).is).toBe('flow')
  })

  it('3 its data flow was turned off: a relation', () => {
    expect(drawn(agent, { concept: 'pull-request' }, { flow: { enabled: false } }).is).toBe('link')
    expect(drawn(agent, { concept: 'inbox' }, { flow: { enabled: false } }).is).toBe('link')
    expect(drawn(agent, { concept: 'bedrock' }, { flow: { enabled: false, weight: 3 } }).is).toBe('link')
    // On, or not said: not this rule.
    expect(drawn(agent, { concept: 'pull-request' }, { flow: { enabled: true } }).is).toBe('flow')
    expect(drawn(agent, { concept: 'pull-request' }, { flow: { speed: 200 } }).is).toBe('flow')
  })

  it('4 either end takes no part in a run: a relation', () => {
    expect(drawn(agent, { kind: 'note' }).is).toBe('link')
    expect(drawn({ kind: 'zone' }, agent).is).toBe('link')
    expect(drawn(agent, { concept: 'budget' }).is).toBe('link')
    expect(drawn(agent, { concept: 'inbox' }, {}, { to: { role: 'none' } }).is).toBe('link')
    expect(drawn(agent, { concept: 'bedrock' }, {}, { from: { role: 'none' } }).is).toBe('link')
  })

  it('5 it ends at an inbox; or an agent asks a person, posts a message or calls a tool; or an agent goes to a person or a channel that hands no work on: a call', () => {
    expect(drawn({ concept: 'step' }, { concept: 'inbox' }).is).toBe('call')
    expect(drawn(agent, { concept: 'ask-person' }).is).toBe('call')
    expect(drawn(agent, { concept: 'post-message' }).is).toBe('call')
    expect(drawn(agent, { concept: 'tool-call' }).is).toBe('call')
    expect(drawn(agent, { concept: 'reviewer' }).is).toBe('call')
    expect(drawn(agent, { concept: 'slack' }).is).toBe('call')
    // The second and the third case ask for a shape worked by an agent.
    expect(drawn({ concept: 'step' }, { concept: 'ask-person' }).is).toBe('flow')
    expect(drawn({ concept: 'step' }, { concept: 'reviewer' }).is).toBe('flow')
    // And for a shape at the end that hands no work on (the second case by the lead's addendum 19): one that does
    // is a step of a line. The first case asks for neither.
    for (const concept of ['tool-call', 'ask-person', 'post-message', 'reviewer', 'slack', 'inbox']) {
      const { shape, link, role } = sketch()
      shape('agent', agent)
      shape('end', { concept })
      shape('next', { concept: 'step' })
      link('in', 'agent', 'end')
      link('on', 'end', 'next')
      expect([role('in'), role('on')], concept).toEqual([concept === 'inbox' ? 'call' : 'flow', 'flow'])
    }
  })

  it('6 it ends at a model, a store, a tool, a record or a gate in front of one that hands no work on: a call', () => {
    for (const concept of ['bedrock', 'long-term-memory', 'mcp-server', 'traces', 'access-policy']) expect(drawn({ concept: 'step' }, { concept }).is, concept).toBe('call')
    // One that hands work on is handed it.
    const { shape, link, role } = sketch()
    shape('step', { concept: 'step' })
    shape('store', { concept: 'rag-db' })
    shape('next', { concept: 'step' })
    link('in', 'step', 'store')
    link('on', 'store', 'next')
    expect([role('in'), role('on')]).toEqual(['flow', 'flow'])
  })

  it('7 otherwise: a hand-off', () => {
    expect(drawn({ concept: 'new-ticket' }, agent).is).toBe('flow')
    expect(drawn(agent, { concept: 'pull-request' }).is).toBe('flow')
    expect(drawn({ concept: 'reviewer' }, { concept: 'deploy' }).is).toBe('flow')
    expect(drawn({ kind: 'roundedBox' }, { kind: 'roundedBox' }).is).toBe('flow')
  })

  /*
   * The seven rules written out a second time, slowly and in another way: what the two ends decide, and then
   * every connector whose role hangs on what leads on (the second and the third case of rule 5, by the lead's
   * addendum 19, and rule 6) starts as a hand-off and is taken back to a call for as long as the shape at its end
   * hands no work on to any shape but the one that asks (the lead's addendum 1).
   */
  const RUNS_AS: Record<string, string> = { 'custom-agent': 'Agents', agent: 'Agents', model: 'Models' }
  const KIND_RUNS_AS: Partial<Record<ShapeKind, string>> = { person: 'People', actor: 'People', cloud: 'Agents', cylinder: 'Context', diamond: 'Decisions' }
  function slowRoles(doc: ArchDocument): Record<string, LinkRole> {
    const families = (node: NodeItem): string[] => {
      const spec = node.concept ? conceptById(node.concept) : undefined
      if (spec) return RUNS_AS[spec.id] ? [spec.group, RUNS_AS[spec.id]] : [spec.group]
      const family = KIND_RUNS_AS[node.kind]
      return family ? [family] : []
    }
    const run = (node: NodeItem) => resolveNodeFactory(doc, node)
    const said = (edge: EdgeItem): LinkRole | undefined => {
      const role = edge.factory?.role
      return role === 'flow' || role === 'call' || role === 'uses' || role === 'link' ? role : undefined
    }
    const byEnds = (edge: EdgeItem): LinkRole | null => {
      if (edge.source.nodeId === edge.target.nodeId) return 'link'
      const from = doc.nodes[edge.source.nodeId]
      const to = doc.nodes[edge.target.nodeId]
      if (!from || !to) return 'link'
      const takePart = run(from).role !== 'none' && run(to).role !== 'none'
      const concept = to.concept ?? ''
      if (takePart && (concept === 'computer' || concept === 'local-computer')) return 'uses'
      if (edge.flow?.enabled === false || !takePart) return 'link'
      const byAgent = run(from).by === 'agent'
      if (concept === 'inbox') return 'call'
      const of = families(to)
      // Rule 5's second and third case: what an agent asks, posts to or calls, and a person or a channel.
      const asked = ['ask-person', 'post-message', 'tool-call'].includes(concept) || of.includes('People') || of.includes('Channels')
      const called = of.includes('Models') || of.includes('Context') || of.includes('Extensions') || ['traces', 'audit-log', 'credential-vault', 'secret', 'access-policy', 'egress-gateway'].includes(concept)
      return (byAgent && asked) || called ? null : 'flow'
    }
    const edges = Object.values(doc.edges)
    const is = new Map<EdgeItem, LinkRole>()
    const hangs: EdgeItem[] = []
    for (const edge of edges) {
      const role = byEnds(edge)
      is.set(edge, role ?? 'flow')
      if (!role) hangs.push(edge)
    }
    for (let changed = true; changed; ) {
      changed = false
      for (const edge of hangs) {
        if (is.get(edge) !== 'flow') continue
        const asker = edge.source.nodeId
        const at = edge.target.nodeId
        const handsOn = edges.some((out) => out.source.nodeId === at && (asker === at || out.target.nodeId !== asker) && (said(out) ?? is.get(out)) === 'flow')
        if (!handsOn) {
          is.set(edge, 'call')
          changed = true
        }
      }
    }
    return Object.fromEntries(edges.map((edge) => [edge.id, is.get(edge) as LinkRole]))
  }

  it('the rules written out a second time agree on two thousand drawings made by chance, in whatever order the connectors are asked', () => {
    const pool: Array<Partial<NewNodeInput>> = [
      { kind: 'cylinder' }, { kind: 'cylinder' }, { kind: 'person' }, { kind: 'cloud' }, { kind: 'roundedBox' }, { kind: 'zone' },
      { concept: 'user' }, { concept: 'user' }, { concept: 'slack' }, { concept: 'reviewer' }, { concept: 'ephemeral-agent' }, { concept: 'ephemeral-agent' },
      { concept: 'bedrock' }, { concept: 'llm-gateway' }, { concept: 'long-term-memory' }, { concept: 'mcp-server' }, { concept: 'custom-agent' }, { concept: 'model' },
      { concept: 'inbox' }, { concept: 'computer' }, { concept: 'new-ticket' }, { concept: 'pull-request' }, { concept: 'ask-person' }, { concept: 'post-message' },
      { concept: 'tool-call' }, { concept: 'agent-step' }, { concept: 'traces' }, { concept: 'access-policy' }, { concept: 'step' }, { concept: 'chat-message' },
    ]
    const stored: Array<Partial<NodeFactory> | undefined> = [undefined, undefined, undefined, undefined, undefined, undefined, { by: 'agent' }, { by: 'code' }, { role: 'none' }, { role: 'source' }]
    const said: Array<Partial<EdgeItem>> = [{}, {}, {}, {}, {}, {}, {}, {}, {}, { factory: { role: 'call' } }, { factory: { role: 'flow' } }, { factory: { role: 'link' } }, { flow: { enabled: false } }, { flow: { weight: 2 } }]
    const wrong: string[] = []
    const seen: Record<string, number> = { flow: 0, call: 0, uses: 0, link: 0 }
    let asked = 0
    for (let seed = 1; seed <= 2000; seed++) {
      let state = seed * 2246822519
      const random = (): number => {
        state = (state + 0x6d2b79f5) | 0
        let t = Math.imul(state ^ (state >>> 15), 1 | state)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
      const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]
      const { doc, shape, link } = sketch()
      const count = 2 + Math.floor(random() * 6)
      for (let i = 0; i < count; i++) shape(`n${i}`, pick(pool), pick(stored))
      const links = Math.floor(count * (0.6 + random() * 1.8))
      for (let i = 0; i < links; i++) link(`e${i}`, `n${Math.floor(random() * count)}`, `n${Math.floor(random() * count)}`, pick(said))
      const expected = slowRoles(doc)
      const ids = Object.keys(doc.edges)
      const shuffled = [...ids].sort(() => random() - 0.5)
      for (const [name, order] of [['first to last', ids], ['last to first', [...ids].reverse()], ['shuffled', shuffled]] as const) {
        // A document that was never asked anything, so that nothing is known before the first question.
        const fresh = sketchOf(doc)
        // In the shuffled order the shapes are asked first: the rules about sources ask the connectors in their own order.
        if (name === 'shuffled') for (const id of Object.keys(fresh.doc.nodes)) fresh.run(id)
        for (const id of order) {
          asked++
          const role = fresh.role(id)
          if (name === 'first to last') seen[role]++
          if (role !== expected[id]) wrong.push(`seed ${seed}, ${name}: ${id} is ${role}, the rules say ${expected[id]}`)
        }
      }
    }
    expect(wrong.slice(0, 8)).toEqual([])
    expect(asked).toBeGreaterThan(30_000)
    // Every role is among them, many times over.
    for (const role of ['flow', 'call', 'uses', 'link']) expect(seen[role], role).toBeGreaterThan(200)
  })
})

describe('a hand-off’s share, when none is stored, is the connector’s weight in Basic (ai-factory-spec.md 3.2, correction c; 2.10)', () => {
  it('takes the weight when the connector has one, else 1; a weight of 0 is a weight', () => {
    const { doc, shape, link } = sketch()
    shape('ci', { concept: 'ci-pipeline' })
    shape('review', { concept: 'reviewer-agent' })
    shape('agent', { concept: 'ephemeral-agent' })
    shape('deploy', { concept: 'deploy' })
    const share = (id: string, more: Partial<EdgeItem> = {}, to = 'deploy') => resolveEdgeFactory(doc, link(id, 'ci', to, more)).share
    expect(share('pass', { flow: { weight: 0.7 } }, 'review')).toBe(0.7)
    expect(share('fail', { flow: { weight: 0.3 } }, 'agent')).toBe(0.3)
    // A weight is a weight: 3 beside 2, as the owner's delivery workflow has it.
    expect(share('three', { flow: { weight: 3 } })).toBe(3)
    expect(share('small', { flow: { weight: 0.004 } })).toBe(0.004)
    // A weight of 0 is a weight (the letter of correction c, and 2.10: "a connector's weight is its share"): in
    // Basic such a connector is never picked beside heavier ones, and chance never takes a share of 0 beside them.
    expect(share('zero', { flow: { weight: 0 } })).toBe(0)
    expect(resolveEdgeFactory(doc, doc.edges.zero)).toEqual({ ...DEFAULT_EDGE_FACTORY, share: 0 })
    // No weight, no flow at all, and what is no number a weight can be: 1.
    expect(share('none')).toBe(1)
    expect(share('speed', { flow: { speed: 240 } })).toBe(1)
    for (const [i, weight] of [-2, Number.NaN, Number.POSITIVE_INFINITY, '0.5', null, true].entries()) {
      expect(share(`junk${i}`, { flow: { weight } as unknown as EdgeItem['flow'] }), String(weight)).toBe(1)
    }
    // The rest of the connector is as it would be without the weight.
    expect(resolveEdgeFactory(doc, doc.edges.pass)).toEqual({ ...DEFAULT_EDGE_FACTORY, share: 0.7 })
  })

  it('a share that is stored is the share, whatever the weight, and is passed on as it is', () => {
    const { doc, shape, link } = sketch()
    shape('ci', { concept: 'ci-pipeline' })
    shape('deploy', { concept: 'deploy' })
    const of = (id: string, factory: Partial<EdgeFactory>, weight = 0.3) => resolveEdgeFactory(doc, link(id, 'ci', 'deploy', { flow: { weight }, factory }))
    expect(of('a', { share: 0.9 }).share).toBe(0.9)
    expect(of('b', { share: 0 }).share).toBe(0)
    expect(of('c', { share: 40 }).share).toBe(40)
    // Something else stored, and no share: the weight, beside what is stored.
    expect(of('d', { on: 'failed', only: 'pull-request' })).toEqual({ ...DEFAULT_EDGE_FACTORY, on: 'failed', only: 'pull-request', share: 0.3 })
    // A share that is not a number, or below 0, is not stored.
    expect(of('e', { share: 'most' } as unknown as Partial<EdgeFactory>).share).toBe(0.3)
    expect(of('f', { share: -1 }).share).toBe(0.3)
    expect(of('g', { share: -1 }, 0).share).toBe(0)
  })

  it('never a call, a use or a relation: a share among hand-offs is all the weight is read as', () => {
    const { doc, shape, link } = sketch()
    shape('agent', { concept: 'ephemeral-agent' })
    shape('model', { concept: 'bedrock' })
    shape('computer', { concept: 'computer' })
    shape('note', { kind: 'note' })
    shape('pr', { concept: 'pull-request' })
    const weighty = { flow: { weight: 5 } }
    const call = link('call', 'agent', 'model', weighty)
    const uses = link('uses', 'agent', 'computer', weighty)
    const aside = link('aside', 'agent', 'note', weighty)
    const off = link('off', 'agent', 'pr', { flow: { weight: 5, enabled: false } })
    const saidCall = link('saidCall', 'agent', 'pr', { ...weighty, factory: { role: 'call' } })
    expect([call, uses, aside, off, saidCall].map((edge) => resolveEdgeFactory(doc, edge))).toEqual([
      { ...DEFAULT_EDGE_FACTORY, role: 'call' },
      { ...DEFAULT_EDGE_FACTORY, role: 'uses' },
      { ...DEFAULT_EDGE_FACTORY, role: 'link' },
      { ...DEFAULT_EDGE_FACTORY, role: 'link' },
      { ...DEFAULT_EDGE_FACTORY, role: 'call' },
    ])
    // A call that is said to be a hand-off is one: it takes the weight.
    const saidFlow = link('saidFlow', 'agent', 'model', { ...weighty, factory: { role: 'flow' } })
    expect(resolveEdgeFactory(doc, saidFlow)).toEqual({ ...DEFAULT_EDGE_FACTORY, share: 5 })
  })

  it('is the same object for as long as the connector is, and follows a weight that is changed', () => {
    const { doc, shape, link } = sketch()
    shape('ci', { concept: 'ci-pipeline' })
    shape('deploy', { concept: 'deploy' })
    shape('mover', { concept: 'developer' })
    const edge = link('e', 'ci', 'deploy', { flow: { weight: 0.3 } })
    const first = resolveEdgeFactory(doc, edge)
    expect(first.share).toBe(0.3)
    expect(resolveEdgeFactory(doc, edge)).toBe(first)
    expect(Object.isFrozen(first)).toBe(true)
    // An edit elsewhere, as the store makes it: the connector is the same object, and so is its answer.
    const moved: ArchDocument = { ...doc, nodes: { ...doc.nodes, mover: { ...doc.nodes.mover, position: { x: 40, z: 0 } } } }
    expect(resolveEdgeFactory(moved, moved.edges.e)).toBe(first)
    // Another weight, as the store sets it (a new connector object), and one changed in place by a hand-made document.
    const heavier: ArchDocument = { ...doc, edges: { ...doc.edges, e: { ...edge, flow: { weight: 0.6 } } } }
    expect(resolveEdgeFactory(heavier, heavier.edges.e).share).toBe(0.6)
    expect(resolveEdgeFactory(doc, edge)).toBe(first)
    edge.flow = { weight: 0.9 }
    expect(resolveEdgeFactory(doc, edge).share).toBe(0.9)
    // A weight of 0 is told from no weight.
    edge.flow = { weight: 0 }
    expect(resolveEdgeFactory(doc, edge).share).toBe(0)
    edge.flow = {}
    expect(resolveEdgeFactory(doc, edge)).toBe(DEFAULT_EDGE_FACTORY)
    // Nothing was written into the connector.
    expect(edge.factory).toBeUndefined()
  })

  it('an old drawing: every hand-off of the delivery workflow as a person saved it has the share of its weight', () => {
    const file = JSON.parse(OLD_DELIVERY) as ArchDocument
    const before = JSON.stringify(file)
    const diagrams: DiagramContent[] = [file, ...Object.values(file.diagrams ?? {})]
    expect(diagrams).toHaveLength(4)
    const shares: number[] = []
    const onCalls: number[] = []
    let handOffs = 0
    for (const content of diagrams) {
      for (const edge of Object.values(content.edges)) {
        const resolved = resolveEdgeFactory(content, edge)
        const weight = edge.flow?.weight
        // Nothing is stored in a file from before AI factory: every role is read from the drawing.
        expect(edge.factory).toBeUndefined()
        if (resolved.role !== 'flow') {
          expect([edge.id, resolved.share]).toEqual([edge.id, 1])
          if (weight !== undefined) onCalls.push(weight)
          continue
        }
        handOffs++
        expect([edge.id, resolved.share]).toEqual([edge.id, weight !== undefined && weight > 0 ? weight : 1])
        if (weight !== undefined) shares.push(resolved.share)
      }
    }
    // Seventeen of the nineteen weights the file has are on hand-offs: 0.6 beside 0.4, 0.7 beside 0.3, 0.85 beside 0.15.
    expect(shares.sort((a, b) => a - b)).toEqual([0.15, 0.15, 0.2, 0.2, 0.3, 0.3, 0.4, 0.4, 0.4, 0.6, 0.6, 0.6, 0.6, 0.7, 0.7, 0.85, 0.85])
    // The other two, 3 beside 2, are on the gateway's connectors to its two models: calls, which take no weight.
    expect(onCalls.sort()).toEqual([2, 3])
    expect(handOffs).toBe(57)
    // Reading it wrote nothing into it.
    expect(JSON.stringify(file)).toBe(before)
  })

  it('an old drawing: the line inside the agent runs as it is drawn, through the tool call to the artifact (the lead’s addendum 19)', () => {
    const file = JSON.parse(OLD_DELIVERY) as ArchDocument
    const inside = file.diagrams?.g_inside_agent as DiagramContent
    const edges = Object.values(inside.edges)
    const name = (id: string) => id.replace('n_inside_agent_', '')
    const read = (edge: EdgeItem) => `${name(edge.source.nodeId)} > ${name(edge.target.nodeId)}`
    const of = (role: LinkRole) => edges.filter((edge) => resolveEdgeFactory(inside, edge).role === role).map(read)
    // Nine hand-offs and eight calls, with nothing stored: the work's own way, and what the agent reaches for.
    expect(edges.every((edge) => edge.factory === undefined)).toBe(true)
    expect(of('flow')).toEqual([
      'trigger > guardrail', 'chat_message > guardrail', 'guardrail > loop', 'loop > planning', 'planning > tool_call',
      'tool_call > evaluator', 'evaluator > loop', 'evaluator > handoff', 'handoff > artifact',
    ])
    expect(of('call')).toEqual([
      'tool_call > mcp_server', 'tool_call > skill', 'loop > llm_gateway', 'llm_gateway > bedrock', 'llm_gateway > openrouter',
      'loop > short_term', 'loop > long_term', 'loop > rag_db',
    ])
    expect([of('uses'), of('link')]).toEqual([[], []])
    // Planning is worked by an agent and its connector ends at a tool call, which hands the work on to the evaluator.
    expect(resolveNodeFactory(inside, inside.nodes.n_inside_agent_planning).by).toBe('agent')
    expect(inside.nodes.n_inside_agent_tool_call.concept).toBe('tool-call')
    // From planning the work is handed on, shape by shape, to the artifact: each step along the hand-off with the
    // greater share (the evaluator sends 0.7 on and 0.3 round again).
    const way: string[] = []
    for (let at = 'n_inside_agent_planning', steps = 0; steps < 10; steps++) {
      const on = edges
        .filter((edge) => edge.source.nodeId === at && resolveEdgeFactory(inside, edge).role === 'flow')
        .sort((a, b) => resolveEdgeFactory(inside, b).share - resolveEdgeFactory(inside, a).share)[0]
      if (!on) break
      at = on.target.nodeId
      way.push(name(at))
    }
    expect(way).toEqual(['tool_call', 'evaluator', 'handoff', 'artifact'])
    // The same in a copy that was never asked anything, the tool call's own connectors asked first.
    const again: DiagramContent = { ...inside, nodes: { ...inside.nodes }, edges: { ...inside.edges } }
    const roleOf = (id: string) => defaultLinkRole(again, again.edges[`e_inside_agent_${id}`])
    expect(['tool_call_to_skill', 'tool_call_to_mcp_server', 'tool_call_to_evaluator', 'planning_to_tool_call'].map(roleOf)).toEqual(['call', 'call', 'flow', 'flow'])
  })
})

describe('what a shape would be with nothing stored on it', () => {
  it('tells a default from a number somebody set', () => {
    const { doc, shape } = sketch()
    const node = shape('agent', { concept: 'orchestrator' }, { workers: 6, cost: 2 })
    expect(resolveNodeFactory(doc, node)).toMatchObject({ workers: 6, cost: 2, takes: 60 })
    expect(nodeFactoryDefaults(doc, node)).toEqual(expectedFor('orchestrator').factory)
    expect(nodeFactoryDefaults(doc, node)).toBe(nodeFactoryDefaults(doc, node))
    expect(doc.nodes.agent.factory).toEqual({ workers: 6, cost: 2 })
  })

  it('works the rules about sources out again for the shape as it would be', () => {
    const { doc, shape, link, role } = sketch()
    const off = shape('off', {}, { role: 'none' })
    shape('next')
    link('e', 'off', 'next')
    expect(role('e')).toBe('link')
    expect(resolveNodeFactory(doc, off).role).toBe('none')
    expect(nodeFactoryDefaults(doc, off)).toMatchObject({ role: 'source', makes: 'task', every: 600 })
    expect(role('e')).toBe('link')
  })
})

describe('the facts to say about a shape', () => {
  const keys = (family: string) => FAMILY_FACTS[family as keyof typeof FAMILY_FACTS].map((fact) => fact.key)

  it.each([
    ['Agents', 'model harness tools memory instructions limits owner'],
    ['Harnesses', 'model harness tools memory instructions limits owner'],
    ['People', 'team rota backup'],
    ['Triggers', 'source filter'],
    ['Models', 'provider context price'],
    ['Context', 'scope writer freshness'],
    ['Extensions', 'access scope'],
    ['Work and code', 'tracker owner'],
    ['CI/CD', 'runs editable'],
    ['Tests', 'runs editable'],
    ['Environments', 'provider isolation image'],
    ['Access and safety', 'rule scope holder'],
    ['Agent processes', ''],
    ['Channels', ''],
    ['Workflows', ''],
    ['Decisions', ''],
    ['Tools', ''],
    ['Flow', ''],
    ['Architecture', ''],
  ])('%s: its own keys, then status and notes', (family, own) => {
    expect(keys(family)).toEqual([...own.split(' ').filter(Boolean), 'status', 'notes'])
  })

  it('is complete: every family, a label and a hint for every key, no key twice', () => {
    expect(Object.keys(FAMILY_FACTS).sort()).toEqual(FAMILIES.map(([family]) => family).sort())
    for (const list of Object.values(FAMILY_FACTS)) {
      expect(new Set(list.map((fact) => fact.key)).size).toBe(list.length)
      for (const fact of list) {
        expect(fact.label).toMatch(/^[A-Z][a-z ]+$/)
        expect(fact.hint.length).toBeGreaterThan(8)
      }
    }
  })

  it('gives one shape its list: its family’s, an agent’s for an agent step and what runs as an agent', () => {
    const of = (input: Partial<NewNodeInput>) => factsFor(alone(input).node).map((fact) => fact.key)
    expect(of({ concept: 'orchestrator' })).toEqual(keys('Agents'))
    expect(of({ concept: 'agent-step' })).toEqual(keys('Agents'))
    expect(of({ concept: 'agent' })).toEqual(keys('Agents'))
    expect(of({ concept: 'code-step' })).toEqual(['status', 'notes'])
    expect(of({ concept: 'reviewer' })).toEqual(keys('People'))
    expect(of({ kind: 'person' })).toEqual(keys('People'))
    expect(of({ kind: 'roundedBox' })).toEqual(['status', 'notes'])
  })

  /** The concepts that are said things about as another family than the one they run as, and that family. */
  const SAID_AS: Readonly<Record<string, keyof typeof FAMILY_FACTS>> = { 'agent-step': 'Agents', 'human-step': 'Work and code' }
  const offered = (concept: string) => factsFor(alone({ concept }).node)

  it('offers a human step the rows of a piece of work: where it is tracked and who holds it', () => {
    expect(offered('human-step').map((fact) => fact.label)).toEqual(['Tracker', 'Owner', 'Status', 'Notes'])
    expect(offered('human-step')).toBe(FAMILY_FACTS['Work and code'])
  })

  it('offers the same to a shape whose file says that it is like a human step', () => {
    const warden = copiedShapeId('drills', 'fire-warden')!
    const lay = (shapes: ConceptSpec[]) => {
      layCopiedConcepts(shapes)
      layCopiedRuns(new Map())
    }
    lay([{ ...conceptById('human-step')!, id: warden, name: 'Fire warden', group: 'People', like: 'human-step' }])
    try {
      expect(offered(warden)).toBe(offered('human-step'))
    } finally {
      lay([])
    }
    expect(offered(warden).map((fact) => fact.key)).toEqual(['status', 'notes'])
  })

  it('offers every other shape of the catalogue what the family that it runs as offers', () => {
    const catalogue = [...CONCEPTS, ...AWS_CONCEPTS]
    for (const { id, group } of catalogue) {
      const like = runsLike(id)
      const family = Object.hasOwn(SAID_AS, like) ? SAID_AS[like] : (CONCEPT_DEFAULTS[like]?.as ?? group)
      expect(offered(id), id).toBe(FAMILY_FACTS[family as keyof typeof FAMILY_FACTS])
    }
    // The two, the Response action of the pack Incident response (a person does it, as a human step), and the one
    // shape of AWS that is like a human step: people label data there.
    expect(catalogue.filter(({ id }) => Object.hasOwn(SAID_AS, runsLike(id))).map(({ id }) => id)).toEqual(['agent-step', 'human-step', 'incident-action', 'aws-sagemaker-ground-truth'])
  })
})

describe('the document’s factory part', () => {
  it('reads as the defaults when the document has none, and whole when it has a part', () => {
    const doc = createDocument()
    expect(factoryOf(doc)).toBe(DEFAULT_FACTORY_DOC)
    doc.factory = { scenarios: [createScenario()] } as unknown as FactoryDoc
    expect(factoryOf(doc)).toMatchObject({ kinds: [], kept: [], office: { from: 9, to: 17, weekends: false } })
    expect(factoryOf(doc).scenarios).toBe(doc.factory.scenarios)
    expect(factoryOf(doc)).toBe(factoryOf(doc))
    const whole: FactoryDoc = { scenarios: [], kinds: [], office: { from: 8, to: 18, weekends: true }, kept: [] }
    doc.factory = whole
    expect(factoryOf(doc)).toBe(whole)
  })

  it('lists the document’s kinds first; one with a built-in id replaces the built-in one', () => {
    const doc = createDocument()
    expect(kindsOf(doc)).toBe(WORK_KINDS)
    const form = { id: 'tax-form', name: 'tax form', color: '#123456', glyph: 'file-text' }
    const task = { id: 'task', name: 'ticket', color: '#654321', glyph: 'square-check' }
    doc.factory = { ...DEFAULT_FACTORY_DOC, kinds: [form, task] }
    const kinds = kindsOf(doc)
    expect(kinds.slice(0, 2)).toEqual([form, task])
    expect(kinds).toHaveLength(WORK_KINDS.length + 1)
    expect(kinds.filter((kind) => kind.id === 'task')).toEqual([task])
    expect(kinds.slice(2).map((kind) => kind.id)).toEqual(WORK_KINDS.filter((kind) => kind.id !== 'task').map((kind) => kind.id))
    expect(kindsOf(doc)).toBe(kinds)
    expect(workKind(doc, 'tax-form')).toBe(form)
    expect(workKind(doc, 'task')).toBe(task)
    expect(workKind(doc, 'request').name).toBe('request')
    // Never undefined: an id nobody knows reads as a task (the document's own, when it has one).
    expect(workKind(doc, 'no-such-kind')).toBe(task)
    expect(workKind(createDocument(), 'no-such-kind').id).toBe('task')
    expect(workKind(createDocument(), 'constructor').id).toBe('task')
    // A file can hold anything in the list: what is not a kind is passed over.
    const odd = createDocument()
    odd.factory = { ...DEFAULT_FACTORY_DOC, kinds: [null, 7, form, { name: 'no id' }, form] as unknown as FactoryDoc['kinds'] }
    expect(kindsOf(odd)).toHaveLength(WORK_KINDS.length + 1)
    expect(workKind(odd, 'tax-form')).toBe(form)
  })

  it('reads a list of kinds again when it was changed in place, as applyOps changes it', () => {
    const doc = createDocument()
    const form = { id: 'tax-form', name: 'tax form', color: '#8a94a6', glyph: 'square-check' }
    doc.factory = { scenarios: [], kinds: [form], office: { from: 9, to: 17, weekends: false }, kept: [] }
    const kinds = doc.factory.kinds
    const first = kindsOf(doc)
    expect(first[0]).toBe(form)
    expect(kindsOf(doc)).toBe(first)
    // setWorkKind on a kind that is there: the entry is replaced, the list keeps its length.
    const renamed = { ...form, name: 'ledger entry', glyph: 'file-text' }
    kinds[0] = renamed
    expect(kindsOf(doc)[0]).toBe(renamed)
    expect(workKind(doc, 'tax-form')).toBe(renamed)
    expect(kindsOf(doc)).toBe(kindsOf(doc))
    // removeWorkKind and then setWorkKind of another: the same length again.
    const beta = { id: 'beta', name: 'beta', color: '#8a94a6', glyph: 'square-check' }
    kinds.splice(0, 1)
    expect(kindsOf(doc)).toBe(WORK_KINDS)
    kinds.push(beta)
    expect(kindsOf(doc).map((kind) => kind.id)).toEqual(['beta', ...WORK_KINDS.map((kind) => kind.id)])
    expect(workKind(doc, 'beta')).toBe(beta)
    expect(workKind(doc, 'tax-form').id).toBe('task')
    // The same object given another id, and another name.
    beta.id = 'gamma'
    beta.name = 'gamma ray'
    expect(workKind(doc, 'gamma')).toBe(beta)
    expect(workKind(doc, 'beta').id).toBe('task')
    expect(kindsOf(doc)[0].name).toBe('gamma ray')
    // A built-in kind taken over in place replaces the built-in one, and gives it back when it goes.
    kinds.push({ id: 'task', name: 'chore', color: '#654321', glyph: 'square-check' })
    expect(workKind(doc, 'task').name).toBe('chore')
    expect(kindsOf(doc)).toHaveLength(WORK_KINDS.length + 1)
    kinds.pop()
    expect(workKind(doc, 'task').name).toBe('task')
    // A list that cannot change (the store's are frozen) is read once.
    const sealed = frozenDeep({ ...createDocument(), factory: { ...DEFAULT_FACTORY_DOC, kinds: [{ ...form }] } })
    expect(kindsOf(sealed)).toBe(kindsOf(sealed))
    expect(workKind(sealed, 'tax-form').name).toBe('tax form')
  })

  it('reads the scenarios again when the list was changed in place', () => {
    const doc = createDocument()
    const one = createScenario({ name: 'one' })
    doc.factory = { scenarios: [one], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
    const first = scenariosOf(doc)
    expect(first.map((scenario) => scenario.name)).toEqual(['one', 'A working day'])
    expect(scenariosOf(doc)).toBe(first)
    const two = createScenario({ name: 'two' })
    doc.factory.scenarios[0] = two
    expect(scenariosOf(doc)[0]).toBe(two)
    expect(scenariosOf(doc)).toHaveLength(2)
    doc.factory.scenarios.unshift(one)
    expect(scenariosOf(doc).map((scenario) => scenario.name)).toEqual(['one', 'two', 'A working day'])
    doc.factory.scenarios.reverse()
    expect(scenariosOf(doc).slice(0, 2)).toEqual([two, one])
    doc.factory.scenarios.length = 0
    expect(scenariosOf(doc)).toBe(BUILT_IN_SCENARIOS)
    const sealed = frozenDeep({ ...createDocument(), factory: { ...DEFAULT_FACTORY_DOC, scenarios: [createScenario({ name: 'kept' })] } })
    expect(scenariosOf(sealed)).toBe(scenariosOf(sealed))
  })

  it('reads a part of a factory again when it was given a list in place', () => {
    const doc = createDocument()
    const form = { id: 'tax-form', name: 'tax form', color: '#8a94a6', glyph: 'file-text' }
    const part = { scenarios: [createScenario({ name: 'only' })] } as unknown as FactoryDoc
    doc.factory = part
    expect(kindsOf(doc)).toBe(WORK_KINDS)
    // Still a part (nothing kept, no office hours), now with kinds of its own.
    part.kinds = [form]
    expect(factoryOf(doc).kinds).toBe(part.kinds)
    expect(workKind(doc, 'tax-form')).toBe(form)
    expect(factoryOf(doc)).toBe(factoryOf(doc))
  })

  it('finds the zone a shape stands in: the smallest wins, another layer does not count', () => {
    const { doc, layerId, shape } = sketch()
    doc.layers.push({ id: 'above', name: 'Above', visible: true, locked: false, color: '#ffffff' })
    const big = shape('big', { kind: 'zone', x: 0, z: 0, size: { width: 800, depth: 600 } })
    const small = shape('small', { kind: 'zone', x: 100, z: 0, size: { width: 300, depth: 200 } })
    shape('tiny', { kind: 'zone', x: 100, z: 0, size: { width: 60, depth: 60 }, layerId: 'above' })
    shape('notAZone', { kind: 'roundedBox', x: 100, z: 0, size: { width: 20, depth: 20 } })
    const inSmall = shape('inSmall', { x: 100, z: 20 })
    const inBig = shape('inBig', { x: -300, z: 0 })
    const outside = shape('outside', { x: 900, z: 0 })
    const upstairs = shape('upstairs', { x: -300, z: 0, layerId: 'above' })
    expect(inSmall.layerId).toBe(layerId)
    expect(zoneOfNode(doc, inSmall)).toBe(small)
    expect(zoneOfNode(doc, inBig)).toBe(big)
    expect(zoneOfNode(doc, outside)).toBeNull()
    expect(zoneOfNode(doc, upstairs)).toBeNull()
    // A zone stands in the larger zone around it, never in itself or in a smaller one that covers its centre.
    expect(zoneOfNode(doc, small)).toBe(big)
    expect(zoneOfNode(doc, big)).toBeNull()
    expect(zoneOfNode(doc, shape('edge', { x: 400, z: 300 }))).toBe(big)
  })

  it('a zone that is turned holds what is inside it as it lies', () => {
    const { doc, shape } = sketch()
    const turned = shape('turned', { kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 100 }, rotation: 90 })
    expect(zoneOfNode(doc, shape('along', { x: 0, z: 250 }))).toBe(turned)
    expect(zoneOfNode(doc, shape('across', { x: 250, z: 0 }))).toBeNull()
  })

  it('makes a scenario with an id of its own that shares nothing with what it was made from', () => {
    const fresh = createScenario()
    expect(fresh).toMatchObject({ name: 'Scenario', about: '', load: 'one', starts: [], steps: [], changes: [], expects: [], clock: { day: 0, hour: 9, lasts: 0, seed: 1 } })
    expect(fresh.id).toMatch(/^s_/)
    const copy = createScenario(BUILT_IN_SCENARIOS[0])
    expect(copy).toEqual({ ...BUILT_IN_SCENARIOS[0], id: copy.id })
    expect(copy.id).not.toBe('builtin:day')
    expect(copy.starts).not.toBe(BUILT_IN_SCENARIOS[0].starts)
    expect(copy.clock).not.toBe(BUILT_IN_SCENARIOS[0].clock)
    copy.steps.push({ id: 'x', hops: [], say: 'Mine' })
    expect(BUILT_IN_SCENARIOS[0].steps).toEqual([])
  })

  it('a new scenario keeps the what-ifs it is given, as copies; one that is given none has no list of them', () => {
    const whatIfs: WhatIf[] = [
      { id: 'w1', name: 'A second reviewer', about: 'Two people review.', changes: [{ target: { node: 'n1' }, set: { workers: 2 } }] },
      { id: 'w2', name: 'Nothing yet', changes: [] },
    ]
    const made = createScenario({ name: 'Review', whatIfs })
    expect(made.whatIfs).toEqual(whatIfs)
    expect(made.whatIfs).not.toBe(whatIfs)
    expect(made.whatIfs?.[0]).not.toBe(whatIfs[0])
    expect(made.whatIfs?.[0].changes[0]).not.toBe(whatIfs[0].changes[0])
    made.whatIfs?.[0].changes.push({ target: { concept: 'reviewer' }, set: { workers: 3 } })
    expect(whatIfs[0].changes).toHaveLength(1)
    // As a duplicate is made: the whole scenario in, the what-ifs with it.
    const again = createScenario(made)
    expect(again.whatIfs).toEqual(made.whatIfs)
    expect(again.id).not.toBe(made.id)
    // None given, or an empty list: the scenario has no `whatIfs` at all, as a file has none.
    expect('whatIfs' in createScenario()).toBe(false)
    expect('whatIfs' in createScenario({ name: 'Plain', whatIfs: [] })).toBe(false)
    expect('whatIfs' in createScenario(BUILT_IN_SCENARIOS[0])).toBe(false)
    expect(Object.keys(createScenario({ whatIfs }))).toEqual(['id', 'name', 'about', 'load', 'starts', 'steps', 'changes', 'expects', 'clock', 'whatIfs'])
  })
})

describe('taking what is gone out of the scenarios', () => {
  const scenario = (): Scenario => ({
    ...createScenario({ name: 'Told' }),
    starts: [{ at: { node: 'a' }, when: 0 }, { at: { node: 'b' }, when: 5 }, { at: { node: 'a', diagram: 'inner' }, when: 9 }],
    steps: [
      { id: 's1', hops: [{ edge: 'e1' }], say: 'A ticket is assigned.', title: 'Assigned' },
      { id: 's2', hops: [{ edge: 'e1' }, { edge: 'e2', label: 'tax form' }], say: 'It splits.' },
      { id: 's3', hops: [], say: 'Look at the agent.', at: { node: 'a' } },
      { id: 's4', hops: [{ edge: 'e1', diagram: 'inner' }], say: 'Inside.' },
    ],
    changes: [
      { target: { node: 'a' }, set: { workers: 6 } },
      { target: { edge: 'e1' }, set: { share: 0.5 } },
      { target: { concept: 'reviewer' }, set: { workers: 2 } },
      { target: { edge: 'e2' }, set: { share: 0.5 } },
    ],
    expects: [{ measure: 'line', at: { node: 'a' }, is: 'under', value: 5 }, { measure: 'done', is: 'over', value: 1 }],
  })

  it('hops, starts, changes and expectations that named them go; a step that loses its last hop keeps its caption', () => {
    const factory: FactoryDoc = frozenDeep({ ...DEFAULT_FACTORY_DOC, scenarios: [scenario(), createScenario({ name: 'Untouched' })] })
    const next = withoutRefs(factory, { nodes: new Set(['a']), edges: new Set(['e1']), diagram: null })
    const [told, untouched] = next.scenarios
    expect(told.starts).toEqual([{ at: { node: 'b' }, when: 5 }, { at: { node: 'a', diagram: 'inner' }, when: 9 }])
    expect(told.steps).toEqual([
      { id: 's1', hops: [], say: 'A ticket is assigned.', title: 'Assigned' },
      { id: 's2', hops: [{ edge: 'e2', label: 'tax form' }], say: 'It splits.' },
      { id: 's3', hops: [], say: 'Look at the agent.' },
      { id: 's4', hops: [{ edge: 'e1', diagram: 'inner' }], say: 'Inside.' },
    ])
    expect(told.changes).toEqual([{ target: { concept: 'reviewer' }, set: { workers: 2 } }, { target: { edge: 'e2' }, set: { share: 0.5 } }])
    expect(told.expects).toEqual([{ measure: 'done', is: 'over', value: 1 }])
    expect(told.steps[3]).toBe(factory.scenarios[0].steps[3])
    expect(untouched).toBe(factory.scenarios[1])
    expect(next.kinds).toBe(factory.kinds)
  })

  it('an expectation at a shape that is gone goes with the shape; one about the whole run, or at another shape, stays', () => {
    // It cannot be kept: the validator drops an expectation that points at nothing when the file is opened, and
    // without its shape it would be a claim about the whole run that nobody made. Undo brings it back with the shape.
    const told: Scenario = {
      ...createScenario({ name: 'Checks' }),
      expects: [
        { measure: 'line', at: { node: 'gone' }, is: 'under', value: 5, say: 'nobody waits' },
        { measure: 'line', at: { node: 'gone', diagram: 'inner' }, is: 'under', value: 5, say: 'nobody waits inside' },
        { measure: 'line', at: { node: 'here' }, is: 'under', value: 5, say: 'nobody waits here' },
        { measure: 'done', is: 'over', value: 1, say: 'something gets done' },
      ],
    }
    const factory: FactoryDoc = frozenDeep({ ...DEFAULT_FACTORY_DOC, scenarios: [told] })
    const next = withoutRefs(factory, { nodes: new Set(['gone']), edges: new Set(), diagram: null })
    expect(next.scenarios[0].expects.map((check) => check.say)).toEqual(['nobody waits inside', 'nobody waits here', 'something gets done'])
    expect(next.scenarios[0].expects[0]).toBe(told.expects[1])
    expect(next.scenarios[0].name).toBe('Checks')
  })

  it('only in the diagram they were in, and nothing at all when nothing named them', () => {
    const factory: FactoryDoc = frozenDeep({ ...DEFAULT_FACTORY_DOC, scenarios: [scenario()] })
    const inner = withoutRefs(factory, { nodes: new Set(['a']), edges: new Set(['e1']), diagram: 'inner' })
    expect(inner.scenarios[0].starts).toHaveLength(2)
    expect(inner.scenarios[0].steps.map((step) => step.hops.length)).toEqual([1, 2, 0, 0])
    expect(inner.scenarios[0].steps[3].say).toBe('Inside.')
    expect(inner.scenarios[0].changes).toHaveLength(4)
    expect(withoutRefs(factory, { nodes: new Set(['zzz']), edges: new Set(), diagram: null })).toBe(factory)
  })

  it('the changes of every what-if go as the scenario’s own do; a what-if that loses its last change stays, by name', () => {
    const told: Scenario = {
      ...createScenario({ name: 'Review' }),
      changes: [{ target: { node: 'here' }, set: { workers: 4 } }],
      whatIfs: [
        { id: 'w1', name: 'A second reviewer', about: 'Two people review.', changes: [{ target: { node: 'gone' }, set: { workers: 2 } }] },
        {
          id: 'w2',
          name: 'Mixed',
          changes: [
            { target: { edge: 'e-gone' }, set: { share: 0.2 } },
            { target: { node: 'here' }, set: { workers: 2 } },
            { target: { concept: 'reviewer' }, set: { workers: 3 } },
            { target: { node: 'gone', diagram: 'inner' }, set: { workers: 5 } },
            { target: { edge: 'e-gone', diagram: 'inner' }, set: { share: 0.5 } },
          ],
        },
        { id: 'w3', name: 'Untouched', changes: [{ target: { node: 'here' }, set: { takes: 60 } }] },
        { id: 'w4', name: 'Empty', changes: [] },
      ],
    }
    const plain = createScenario({ name: 'No what-ifs', starts: [{ at: { node: 'gone' }, when: 0 }] })
    const factory: FactoryDoc = frozenDeep({ ...DEFAULT_FACTORY_DOC, scenarios: [told, plain] })
    const before = JSON.stringify(factory)
    const next = withoutRefs(factory, { nodes: new Set(['gone']), edges: new Set(['e-gone']), diagram: null })
    const [after, other] = next.scenarios
    expect(after.whatIfs).toEqual([
      { id: 'w1', name: 'A second reviewer', about: 'Two people review.', changes: [] },
      {
        id: 'w2',
        name: 'Mixed',
        changes: [
          { target: { node: 'here' }, set: { workers: 2 } },
          { target: { concept: 'reviewer' }, set: { workers: 3 } },
          { target: { node: 'gone', diagram: 'inner' }, set: { workers: 5 } },
          { target: { edge: 'e-gone', diagram: 'inner' }, set: { share: 0.5 } },
        ],
      },
      { id: 'w3', name: 'Untouched', changes: [{ target: { node: 'here' }, set: { takes: 60 } }] },
      { id: 'w4', name: 'Empty', changes: [] },
    ])
    // Only the what-ifs named something that is gone: the rest of the scenario is what it was, and so is a what-if that lost nothing.
    expect(after.changes).toEqual(told.changes)
    expect(after.whatIfs?.[2]).toBe(told.whatIfs?.[2])
    expect(after.whatIfs?.[3]).toBe(told.whatIfs?.[3])
    expect(after.whatIfs?.[1].changes[0]).toBe(told.whatIfs?.[1].changes[1])
    // A scenario with no what-ifs gets no list of them, and the factory part it was given is as it was.
    expect(other.starts).toEqual([])
    expect('whatIfs' in other).toBe(false)
    expect(JSON.stringify(factory)).toBe(before)
    // In another diagram only what is named there goes; the what-ifs that lose nothing keep their list.
    const inner = withoutRefs(factory, { nodes: new Set(['gone']), edges: new Set(['e-gone']), diagram: 'inner' })
    expect(inner.scenarios[0].whatIfs?.map((whatIf) => whatIf.changes.length)).toEqual([1, 3, 1, 0])
    expect(inner.scenarios[1]).toBe(plain)
    const startOnly = withoutRefs(factory, { nodes: new Set(['nobody']), edges: new Set(['e-gone']), diagram: 'elsewhere' })
    expect(startOnly).toBe(factory)
    // Something else of the scenario goes and no what-if does: the list of what-ifs is the one it was.
    const starts: Scenario = { ...told, starts: [{ at: { node: 'lone' }, when: 0 }] }
    const kept = withoutRefs({ ...DEFAULT_FACTORY_DOC, scenarios: [starts] }, { nodes: new Set(['lone']), edges: new Set(), diagram: null })
    expect(kept.scenarios[0].starts).toEqual([])
    expect(kept.scenarios[0].whatIfs).toBe(told.whatIfs)
  })
})

describe('the resolvers are cheap and touch nothing', () => {
  function factoryOfSize(count: number): ArchDocument {
    const { doc, shape, link } = sketch()
    const line = ['new-ticket', 'ephemeral-agent', 'pull-request', 'ci-pipeline', 'reviewer-agent', 'reviewer', 'merge-queue', 'production']
    const aside = ['llm-gateway', 'bedrock', 'mcp-server', 'computer', 'rag-db', 'slack', 'inbox', 'traces']
    for (let i = 0; i < count; i++) {
      const concept = i % 2 === 0 ? line[(i / 2) % line.length] : aside[((i - 1) / 2) % aside.length]
      shape(`n${i}`, i % 97 === 0 ? { kind: 'roundedBox' } : { concept }, i % 5 === 0 ? { workers: 1 + (i % 4) } : undefined)
    }
    for (let i = 0; i + 2 < count; i += 2) {
      link(`f${i}`, `n${i}`, `n${i + 2}`)
      link(`c${i}`, `n${i}`, `n${i + 1}`, i % 3 === 0 ? { factory: { times: 4 } } : {})
    }
    return doc
  }

  it('ten thousand shapes and as many connectors resolve in a moment, and again in no time', () => {
    const doc = factoryOfSize(10_000)
    const nodes = Object.values(doc.nodes)
    const edges = Object.values(doc.edges)
    const started = performance.now()
    const first = nodes.map((node) => resolveNodeFactory(doc, node))
    const links = edges.map((edge) => resolveEdgeFactory(doc, edge))
    const cold = performance.now() - started
    const again = performance.now()
    const second = nodes.map((node) => resolveNodeFactory(doc, node))
    for (const edge of edges) resolveEdgeFactory(doc, edge)
    const warm = performance.now() - again
    expect(first).toHaveLength(10_000)
    expect(links.filter((link) => link.role === 'call').length).toBeGreaterThan(1000)
    expect(second.every((factory, i) => factory === first[i])).toBe(true)
    expect(cold).toBeLessThan(1500)
    expect(warm).toBeLessThan(500)
  })

  /** A line of this many stores, each with this stored: every connector's role hangs on the one after it. */
  const lineOfStores = (count: number, stored?: Partial<NodeFactory>) => {
    const made = sketch()
    for (let i = 0; i < count; i++) made.shape(`n${i}`, { kind: 'cylinder' }, stored)
    for (let i = 0; i + 1 < count; i++) made.link(`e${i}`, `n${i}`, `n${i + 1}`)
    return made.doc
  }

  it('says what each of ten thousand shapes would be with nothing stored, the same answer when it is asked again', () => {
    const doc = lineOfStores(10_000, { workers: 2 })
    const nodes = Object.values(doc.nodes)
    const resolved = nodes.map((node) => resolveNodeFactory(doc, node))
    const bare = nodes.map((node) => nodeFactoryDefaults(doc, node))
    expect(resolved.every((factory) => factory.workers === 2)).toBe(true)
    expect(bare.every((factory) => factory.workers === 0 && factory.role === 'work')).toBe(true)
    expect(nodes.every((node, i) => nodeFactoryDefaults(doc, node) === bare[i])).toBe(true)
    // A shape that stores what the connectors read is still worked out for itself: the one that takes no part would be a source.
    const { doc: other, shape: add, link: join } = sketch()
    add('a', {}, { role: 'none', workers: 3 })
    add('n', { concept: 'step' })
    add('b', { kind: 'cylinder' }, { by: 'agent' })
    add('c', { concept: 'reviewer' })
    join('an', 'a', 'n')
    join('bc', 'b', 'c')
    expect(resolveNodeFactory(other, other.nodes.a).role).toBe('none')
    expect(nodeFactoryDefaults(other, other.nodes.a)).toMatchObject({ role: 'source', workers: 0 })
    // A store that an agent works asks the reviewer; as a store it would hand its work to the reviewer, and start it.
    expect(defaultLinkRole(other, other.edges.bc)).toBe('call')
    expect(resolveNodeFactory(other, other.nodes.b)).toMatchObject({ by: 'agent', role: 'work' })
    expect(nodeFactoryDefaults(other, other.nodes.b)).toMatchObject({ by: 'system', role: 'source' })
    // The diagram itself is what it was.
    expect(defaultLinkRole(other, other.edges.bc)).toBe('call')
    expect(defaultLinkRole(other, other.edges.an)).toBe('link')
  })

  itByTheClock('says what each of ten thousand shapes would be with nothing stored without working the connectors out for each', () => {
    const doc = lineOfStores(10_000, { workers: 2 })
    const nodes = Object.values(doc.nodes)
    const started = performance.now()
    for (const node of nodes) resolveNodeFactory(doc, node)
    for (const node of nodes) nodeFactoryDefaults(doc, node)
    // It took seconds when each shape started from nothing (13 s for these ten thousand).
    expect(performance.now() - started).toBeLessThan(1500)
  })

  it('ten thousand stores in a line, a doer stored on each: what each would be with nothing stored, and what a copy that an agent works is', () => {
    // What is stored changes what a connector reads of the shape (an agent works it), so each shape is asked about
    // as a stand-in.
    const doc = lineOfStores(10_000, { by: 'agent' })
    const bare = Object.values(doc.nodes).map((node) => nodeFactoryDefaults(doc, node))
    expect(bare.every((factory) => factory.by === 'system' && factory.role === 'work')).toBe(true)
    // The same line with nothing stored, and a copy of each shape that an agent works.
    const plain = lineOfStores(10_000)
    const copies = Object.values(plain.nodes).map((node) => resolveNodeFactory(plain, { ...node, factory: { by: 'agent' } }))
    // Every connector of that line is a call, whoever works the shape it leaves: no shape of it starts work.
    expect(copies.every((factory) => factory.by === 'agent' && factory.role === 'work')).toBe(true)
    expect(defaultLinkRole(plain, plain.edges.e0)).toBe('call')
  })

  itByTheClock('ten thousand stores in a line, a doer stored on each: what each would be with nothing stored, without walking the line for each', () => {
    // The line is walked once for the diagram: 27 s for these ten thousand when it was walked for each.
    const doc = lineOfStores(10_000, { by: 'agent' })
    const started = performance.now()
    for (const node of Object.values(doc.nodes)) nodeFactoryDefaults(doc, node)
    expect(performance.now() - started).toBeLessThan(1500)
    // The same line with nothing stored, and a copy of each shape that an agent works: 4 s for four thousand before.
    const plain = lineOfStores(10_000)
    const again = performance.now()
    for (const node of Object.values(plain.nodes)) resolveNodeFactory(plain, { ...node, factory: { by: 'agent' } })
    expect(performance.now() - again).toBeLessThan(1500)
  })

  it('ten thousand stores round one loop, a doer stored on each: what each would be with nothing stored, without walking the loop for each', () => {
    // A store that an agent works is to its own connectors what a store is (each hangs on what leads on, whoever
    // works the shape it leaves), so every connector is what it was and the diagram answers for the stand-in: 9 s
    // for four thousand of them when each walked the loop for itself.
    const { doc, shape, link } = sketch()
    const count = 10_000
    for (let i = 0; i < count; i++) shape(`n${i}`, { kind: 'cylinder' }, { by: 'agent' })
    for (let i = 0; i < count; i++) link(`e${i}`, `n${i}`, `n${(i + 1) % count}`)
    const nodes = Object.values(doc.nodes)
    const started = performance.now()
    const bare = nodes.map((node) => nodeFactoryDefaults(doc, node))
    const took = performance.now() - started
    expect(bare.every((factory) => factory.by === 'system' && factory.role === 'work')).toBe(true)
    expect(took).toBeLessThan(1500)
    // Round a loop every connector is a hand-off (one whose role is being worked out counts as one): after the
    // stand-ins as before them, so no shape of the loop starts work.
    expect(Object.values(doc.edges).every((edge) => defaultLinkRole(doc, edge) === 'flow')).toBe(true)
    expect(nodes.every((node) => resolveNodeFactory(doc, node).role === 'work')).toBe(true)
  })

  it('a stand-in on a loop is not answered by what the diagram knows of the shapes on the loop with it', () => {
    // A store that an agent works, a second store, and a model that takes no part, round a loop of three.
    const { doc, shape, link, role } = sketch()
    shape('store', { kind: 'cylinder' }, { by: 'agent' })
    shape('second', { kind: 'cylinder' })
    const off = shape('off', { concept: 'bedrock' }, { role: 'none' })
    link('a', 'store', 'second')
    link('b', 'second', 'off')
    link('c', 'off', 'store')
    // The second store hands nothing on, for the model takes no part: the first store calls it.
    expect(['a', 'b', 'c'].map(role)).toEqual(['call', 'link', 'link'])
    expect(resolveNodeFactory(doc, off).role).toBe('none')
    // A user in the model's place takes part: the second store hands its work to the user, so round the loop all
    // three are hand-offs, and the user is handed work and sends none. (What the diagram knows of the second
    // store, "hands no work on", is not so with the user there.)
    const user: NodeItem = { ...off, concept: 'user', factory: undefined }
    const copy: ArchDocument = { ...doc, nodes: { ...doc.nodes, off: user }, edges: { ...doc.edges } }
    expect(['a', 'b', 'c'].map((id) => defaultLinkRole(copy, copy.edges[id]))).toEqual(['flow', 'flow', 'flow'])
    expect(resolveNodeFactory(copy, user).role).toBe('work')
    expect(resolveNodeFactory(doc, user).role).toBe('work')
    // The model with nothing stored is as its concept has it, on the loop or off it.
    expect(nodeFactoryDefaults(doc, off)).toEqual(expectedFor('bedrock').factory)
    // And the diagram is what it was.
    expect(['a', 'b', 'c'].map(role)).toEqual(['call', 'link', 'link'])
    // With a connector each way and nothing between, each end is the other's answer: a stand-in changes that for
    // itself alone. A model that takes no part and a store an agent works: two relations; a user in the model's
    // place is asked by the store and calls it, and stays where work starts.
    const two = sketch()
    two.shape('store', { kind: 'cylinder' }, { by: 'agent' })
    const out = two.shape('off', { concept: 'bedrock' }, { role: 'none' })
    two.link('to', 'off', 'store')
    two.link('back', 'store', 'off')
    expect([two.role('to'), two.role('back')]).toEqual(['link', 'link'])
    const guest: NodeItem = { ...out, concept: 'user', factory: undefined }
    const withGuest: ArchDocument = { ...two.doc, nodes: { ...two.doc.nodes, off: guest }, edges: { ...two.doc.edges } }
    expect([defaultLinkRole(withGuest, withGuest.edges.to), defaultLinkRole(withGuest, withGuest.edges.back)]).toEqual(['call', 'call'])
    expect(resolveNodeFactory(withGuest, guest).role).toBe('source')
    expect(resolveNodeFactory(two.doc, guest).role).toBe('source')
    expect([two.role('to'), two.role('back')]).toEqual(['link', 'link'])
  })

  it('a stand-in is answered as it would be in a copy of the diagram, on loops too and whatever was asked before', () => {
    // Diagrams made by chance, small and full of loops: every shape with nothing stored, and copies of it with a
    // doer, a role or another concept, against the same shape standing in a fresh copy of the whole diagram.
    // Mostly the shapes whose connectors hang on what leads on (stores, people, channels) and the ones that ask them.
    const pool: Array<Partial<NewNodeInput>> = [
      { kind: 'cylinder' }, { kind: 'cylinder' }, { kind: 'cylinder' }, { kind: 'person' }, { kind: 'person' }, { kind: 'cloud' }, { kind: 'cloud' },
      { kind: 'roundedBox' }, { kind: 'roundedBox' }, { kind: 'zone' }, { concept: 'user' }, { concept: 'user' }, { concept: 'slack' }, { concept: 'slack' },
      { concept: 'reviewer' }, { concept: 'ephemeral-agent' }, { concept: 'ephemeral-agent' }, { concept: 'bedrock' }, { concept: 'chat-message' },
      { concept: 'inbox' }, { concept: 'computer' }, { concept: 'new-ticket' }, { concept: 'llm-gateway' }, { concept: 'pull-request' },
      // What an agent asks, posts to and calls: their connectors hang on what leads on as well (the lead's addendum 19).
      { concept: 'tool-call' }, { concept: 'tool-call' }, { concept: 'ask-person' }, { concept: 'post-message' },
    ]
    const stored: Array<Partial<NodeFactory> | undefined> = [
      undefined, undefined, undefined, { by: 'agent' }, { by: 'agent' }, { by: 'agent' }, { by: 'code' }, { by: 'code' }, { role: 'none' }, { role: 'none' }, { role: 'source' }, { workers: 3 },
    ]
    const said: Array<Partial<EdgeItem>> = [{}, {}, {}, {}, {}, {}, {}, {}, { factory: { role: 'call' } }, { factory: { role: 'flow' } }, { factory: { role: 'link' } }, { flow: { enabled: false } }]
    const changes: Array<Partial<NodeItem>> = [
      { factory: { by: 'agent' } }, { factory: { by: 'code' } }, { factory: { role: 'none' } }, { factory: { workers: 5 } },
      { concept: 'slack', factory: undefined }, { concept: 'bedrock', factory: undefined }, { concept: 'ephemeral-agent', factory: undefined }, { concept: undefined, kind: 'roundedBox', factory: undefined },
      { concept: 'tool-call', factory: undefined },
    ]
    const wrong: string[] = []
    let asked = 0
    for (let seed = 1; seed <= 1500; seed++) {
      let state = seed * 2654435761
      const random = (): number => {
        state = (state + 0x6d2b79f5) | 0
        let t = Math.imul(state ^ (state >>> 15), 1 | state)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
      const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]
      const { doc, shape, link } = sketch()
      const count = 2 + Math.floor(random() * 6)
      for (let i = 0; i < count; i++) shape(`n${i}`, pick(pool), pick(stored))
      const links = Math.floor(count * (0.6 + random() * 1.6))
      for (let i = 0; i < links; i++) link(`e${i}`, `n${Math.floor(random() * count)}`, `n${Math.floor(random() * count)}`, pick(said))
      const inACopy = (node: NodeItem): NodeFactory => {
        const copy: ArchDocument = { ...doc, nodes: { ...doc.nodes, [node.id]: node }, edges: { ...doc.edges } }
        return resolveNodeFactory(copy, node)
      }
      // Half of the diagrams are asked about as they are first; the other half hear of the stand-ins first.
      if (seed % 2 === 0) for (const edge of Object.values(doc.edges)) defaultLinkRole(doc, edge)
      for (const node of Object.values(doc.nodes)) {
        const bare: NodeItem = { ...node }
        delete bare.factory
        asked++
        if (JSON.stringify(nodeFactoryDefaults(doc, node)) !== JSON.stringify(inACopy(bare))) wrong.push(`seed ${seed}: ${node.id} with nothing stored`)
        for (const change of changes) {
          const guest: NodeItem = { ...node, ...change, factory: change.factory ? { ...node.factory, ...change.factory } : undefined }
          asked++
          if (JSON.stringify(resolveNodeFactory(doc, guest)) !== JSON.stringify(inACopy(guest))) wrong.push(`seed ${seed}: a copy of ${node.id} with ${JSON.stringify(change)}`)
        }
      }
      // And the diagram itself answers as a copy of it that was never asked about a stand-in.
      const untouched: ArchDocument = { ...doc, nodes: { ...doc.nodes }, edges: { ...doc.edges } }
      for (const edge of Object.values(doc.edges)) {
        if (defaultLinkRole(doc, edge) !== defaultLinkRole(untouched, edge)) wrong.push(`seed ${seed}: connector ${edge.id} after the stand-ins`)
      }
      for (const node of Object.values(doc.nodes)) {
        if (JSON.stringify(resolveNodeFactory(doc, node)) !== JSON.stringify(resolveNodeFactory(untouched, node))) wrong.push(`seed ${seed}: shape ${node.id} after the stand-ins`)
      }
    }
    expect(wrong.slice(0, 8)).toEqual([])
    expect(asked).toBeGreaterThan(40_000)
  })

  /** A hub with this many connectors in and as many out. */
  const hubOf = (count: number): ArchDocument => {
    const made = sketch()
    made.shape('hub', { concept: 'llm-gateway' })
    for (let i = 0; i < count; i++) {
      made.shape(`in${i}`, { concept: 'step' })
      made.shape(`out${i}`, { concept: 'bedrock' })
      made.link(`a${i}`, `in${i}`, 'hub')
      made.link(`b${i}`, 'hub', `out${i}`)
    }
    return made.doc
  }
  /** The same hub with one hand-off out, the last drawn. */
  const withAHandOff = (doc: ArchDocument): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, pr: createNode({ id: 'pr', concept: 'pull-request', layerId: doc.layers[0].id }) }, edges: { ...doc.edges, on: createEdge({ id: 'on', source: 'hub', target: 'pr' }) } })

  it('reads every connector at a hub as a call, and every connector in as a hand-off once the hub hands work on', () => {
    const doc = hubOf(12_000)
    expect(Object.values(doc.edges).every((edge) => resolveEdgeFactory(doc, edge).role === 'call')).toBe(true)
    const line = withAHandOff(doc)
    const handed = Object.values(line.edges).filter((edge) => edge.target.nodeId === 'hub').map((edge) => defaultLinkRole(line, edge))
    expect(handed.every((role) => role === 'flow')).toBe(true)
  })

  itByTheClock('looks at a hub once, not once for every connector that arrives at it', () => {
    const doc = hubOf(12_000)
    const started = performance.now()
    for (const edge of Object.values(doc.edges)) resolveEdgeFactory(doc, edge)
    // Two seconds when every connector in looked at every connector out.
    expect(performance.now() - started).toBeLessThan(1000)
    const line = withAHandOff(doc)
    const again = performance.now()
    for (const edge of Object.values(line.edges)) if (edge.target.nodeId === 'hub') defaultLinkRole(line, edge)
    expect(performance.now() - again).toBeLessThan(1000)
  })

  it('looks at a hub with a connector each way to every shape around it once, not once for each of them', () => {
    // Every model is the gateway's answer and the gateway is every model's: each calls the other (the lead's
    // addendum 1). All but the one straight back are looked at for the first that asks; the rest ask no more.
    const { doc, shape, link } = sketch()
    const count = 8_000
    shape('hub', { concept: 'llm-gateway' })
    for (let i = 0; i < count; i++) {
      shape(`m${i}`, { concept: 'bedrock' })
      link(`to${i}`, 'hub', `m${i}`)
      link(`back${i}`, `m${i}`, 'hub')
    }
    const started = performance.now()
    const roles = Object.values(doc.edges).map((edge) => resolveEdgeFactory(doc, edge).role)
    const took = performance.now() - started
    expect(roles.every((role) => role === 'call')).toBe(true)
    // Sixty-four million looks when every connector in looked at every connector out.
    expect(took).toBeLessThan(1500)
    // Asked from the far end first, and with one hand-off out of the hub, the last drawn: the models' work is handed on.
    const far = sketchOf(doc)
    expect([far.role(`back${count - 1}`), far.role('to0'), far.role('back0')]).toEqual(['call', 'call', 'call'])
    const on: ArchDocument = { ...doc, nodes: { ...doc.nodes, pr: createNode({ id: 'pr', concept: 'pull-request', layerId: doc.layers[0].id }) }, edges: { ...doc.edges, on: createEdge({ id: 'on', source: 'hub', target: 'pr' }) } }
    const again = performance.now()
    expect(Object.values(on.edges).filter((edge) => edge.target.nodeId === 'hub').every((edge) => defaultLinkRole(on, edge) === 'flow')).toBe(true)
    expect(Object.values(on.edges).filter((edge) => edge.source.nodeId === 'hub' && edge.id !== 'on').every((edge) => defaultLinkRole(on, edge) === 'call')).toBe(true)
    expect(performance.now() - again).toBeLessThan(1500)
  })

  it('a shape and a connector that an edit did not touch keep the object they resolved to', () => {
    const { doc, shape, link } = sketch()
    shape('auto') // a source by the first rule about sources
    shape('step', { concept: 'step' })
    shape('hook', { concept: 'webhook' }) // a source by default that is handed work: the second rule
    shape('stored', { concept: 'reviewer' }, { workers: 3, outcomes: { approved: 1 } })
    shape('plain', { concept: 'ephemeral-agent' })
    shape('made', { kind: 'roundedBox' }, { makes: 'spec', takes: 5 })
    shape('mover', { concept: 'developer' })
    link('e1', 'auto', 'step')
    link('e2', 'step', 'hook')
    link('e3', 'hook', 'stored')
    link('e4', 'stored', 'plain', { factory: { on: 'approved' } })
    link('e5', 'made', 'step', { factory: { share: 0.5 } })
    const ids = Object.keys(doc.nodes)
    const links = Object.keys(doc.edges)
    const before = ids.map((id) => resolveNodeFactory(doc, doc.nodes[id]))
    const bare = ids.map((id) => nodeFactoryDefaults(doc, doc.nodes[id]))
    const linksBefore = links.map((id) => resolveEdgeFactory(doc, doc.edges[id]))
    expect(before.map((factory) => factory.role)).toEqual(['source', 'work', 'work', 'work', 'work', 'source', 'work'])
    expect(before[5]).toMatchObject({ makes: 'spec', every: 600, takes: 5 })
    // One shape is moved, as the store does it: that shape is a new object in a new list of shapes.
    const moved: ArchDocument = { ...doc, nodes: { ...doc.nodes, mover: { ...doc.nodes.mover, position: { x: 40, z: 0 } } } }
    ids.forEach((id, i) => expect(resolveNodeFactory(moved, moved.nodes[id]), id).toBe(before[i]))
    ids.forEach((id, i) => expect(nodeFactoryDefaults(moved, moved.nodes[id]), id).toBe(bare[i]))
    links.forEach((id, i) => expect(resolveEdgeFactory(moved, moved.edges[id]), id).toBe(linksBefore[i]))
    // A run property set on one shape: every other shape and every connector keeps its object.
    const set: ArchDocument = { ...doc, nodes: { ...doc.nodes, plain: { ...doc.nodes.plain, factory: { workers: 6 } } } }
    expect(resolveNodeFactory(set, set.nodes.plain).workers).toBe(6)
    ids.forEach((id, i) => id === 'plain' || expect(resolveNodeFactory(set, set.nodes[id]), id).toBe(before[i]))
    links.forEach((id, i) => expect(resolveEdgeFactory(set, set.edges[id]), id).toBe(linksBefore[i]))
    // An edit that changes an answer changes that answer, and no other.
    const cut: ArchDocument = { ...doc, edges: Object.fromEntries(Object.entries(doc.edges).filter(([id]) => id !== 'e2')) }
    expect(resolveNodeFactory(cut, cut.nodes.hook).role).toBe('source')
    expect(resolveNodeFactory(cut, cut.nodes.stored)).toBe(before[3])
    expect(resolveNodeFactory(doc, doc.nodes.hook)).toBe(before[2])
    // A copy of a shape, which is not the diagram's own, asked twice.
    for (const id of ids) {
      const copy = { ...doc.nodes[id] }
      expect(resolveNodeFactory(doc, copy), id).toBe(resolveNodeFactory(doc, copy))
      expect(resolveNodeFactory(doc, copy), id).toEqual(before[ids.indexOf(id)])
      expect(nodeFactoryDefaults(doc, copy), id).toBe(nodeFactoryDefaults(doc, copy))
    }
  })

  it('changes nothing in the document it is given: a frozen one resolves all the same', () => {
    const doc = frozenDeep(factoryOfSize(400))
    const before = JSON.stringify(doc)
    for (const node of Object.values(doc.nodes)) {
      resolveNodeFactory(doc, node)
      nodeFactoryDefaults(doc, node)
      callKind(doc, node)
      factsFor(node)
      zoneOfNode(doc, node)
    }
    for (const edge of Object.values(doc.edges)) {
      resolveEdgeFactory(doc, edge)
      defaultLinkRole(doc, edge)
    }
    kindsOf(doc)
    scenariosOf(doc)
    factoryOf(doc)
    expect(JSON.stringify(doc)).toBe(before)
  })

  it('gives the same object for the same question, and one that cannot be changed', () => {
    const { doc, shape, link } = sketch()
    const agent = shape('agent', { concept: 'orchestrator' })
    const other = shape('other', { concept: 'orchestrator' })
    const set = shape('set', { concept: 'orchestrator' }, { workers: 4 })
    const edge = link('e', 'agent', 'other')
    expect(resolveNodeFactory(doc, agent)).toBe(resolveNodeFactory(doc, agent))
    expect(resolveNodeFactory(doc, agent)).toBe(resolveNodeFactory(doc, other))
    expect(resolveNodeFactory(doc, set)).toBe(resolveNodeFactory(doc, set))
    expect(Object.isFrozen(resolveNodeFactory(doc, agent))).toBe(true)
    expect(Object.isFrozen(resolveNodeFactory(doc, set))).toBe(true)
    expect(Object.isFrozen(resolveEdgeFactory(doc, edge))).toBe(true)
    expect(() => {
      resolveNodeFactory(doc, agent).workers = 99
    }).toThrow()
    expect(() => {
      resolveNodeFactory(doc, agent).outcomes.surprise = 1
    }).toThrow()
    expect(Object.isFrozen(DEFAULT_NODE_FACTORY) && Object.isFrozen(FAMILY_DEFAULTS.Agents) && Object.isFrozen(CONCEPT_DEFAULTS.swarm)).toBe(true)
    // A copy is the caller's own.
    const copy = { ...resolveNodeFactory(doc, agent), workers: 99 }
    expect(copy.workers).toBe(99)
    expect(resolveNodeFactory(doc, agent).workers).toBe(1)
  })

  it('follows an edit: a new document object, as the store makes them, is read anew', () => {
    const { doc, shape, link } = sketch()
    shape('first')
    shape('second')
    link('e', 'first', 'second')
    expect(resolveNodeFactory(doc, doc.nodes.first).role).toBe('source')
    const edited: ArchDocument = { ...doc, edges: {} }
    expect(resolveNodeFactory(edited, edited.nodes.first).role).toBe('work')
    expect(resolveNodeFactory(doc, doc.nodes.first).role).toBe('source')
    const set: ArchDocument = { ...doc, nodes: { ...doc.nodes, first: { ...doc.nodes.first, factory: { role: 'work' } } } }
    expect(resolveNodeFactory(set, set.nodes.first).role).toBe('work')
  })

  it('keeps only the latest diagrams in mind, and answers the same for one it has let go of', () => {
    const { doc, shape, link } = sketch()
    const first = shape('first')
    const agent = shape('agent', { concept: 'orchestrator' }, { workers: 3 })
    link('e', 'first', 'agent')
    const before = [resolveNodeFactory(doc, first), resolveNodeFactory(doc, agent)]
    for (let i = 0; i < 60; i++) {
      const other = sketch()
      other.shape('a')
      other.shape('b')
      other.link('e', 'a', 'b')
      expect(other.run('a').role).toBe('source')
    }
    expect(resolveNodeFactory(doc, first)).toEqual(before[0])
    expect(resolveNodeFactory(doc, agent)).toEqual(before[1])
    expect(resolveNodeFactory(doc, agent)).toBe(resolveNodeFactory(doc, agent))
    expect(defaultLinkRole(doc, doc.edges.e)).toBe('flow')
  })

  it('notices a shape or a connector that a hand-made document changed in place', () => {
    const { doc, shape, link } = sketch()
    const agent = shape('agent', { concept: 'ephemeral-agent' }, { workers: 2 })
    shape('model', { concept: 'bedrock' })
    const edge = link('e', 'agent', 'model', { factory: { times: 2 } })
    expect(resolveNodeFactory(doc, agent).workers).toBe(2)
    expect(resolveEdgeFactory(doc, edge)).toMatchObject({ role: 'call', times: 2 })
    agent.factory!.workers = 6
    edge.factory!.times = 8
    expect(resolveNodeFactory(doc, agent).workers).toBe(6)
    expect(resolveEdgeFactory(doc, edge).times).toBe(8)
    agent.factory = { takes: 5 }
    expect(resolveNodeFactory(doc, agent)).toMatchObject({ workers: 1, takes: 5 })
    delete agent.factory
    expect(resolveNodeFactory(doc, agent)).toEqual(expectedFor('ephemeral-agent').factory)
  })
})
