// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import type { Shell } from '../../store/shellChoice'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import type { ListState } from './firstRows'
import { cameAfterSet, everyCommandStands, IDS, LATER_SETS, ofAMakersPack, TYPED, WITHIN_THE_PACK } from './makerPacksWalks'
import { AS_LONG_AS_IT_TAKES, hintTypingsOf, leadsNow, ledElsewhere, ledInTheLibrary, leadsTo } from './packLeads'
import { offered } from './tableStates'

// The walk of the makers’ packs (./makerPacksWalks.ts) in the Library, and how the walk keeps what a typing leads to. Each list of commands has a file of its own.

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

everyCommandStands()

/*
 * THE LIBRARY has one rule of who gives way (`searchLibrary`): a shape that names a product follows every shape that names none and that its name, a
 * label, an everyday word or its hint finds, until its whole name or the word that is its own is typed whole. Each typing for which an older
 * shape led and a shape of a maker's pack leads is named here, under that older shape: the word that is the shape's own or its whole label, typed whole,
 * or a typing on the way to its whole label. Every
 * beginning of every word of a name and of a hint is typed too, and none leads to a shape of a maker's pack where an older shape led.
 */
const TYPED_INTO_THE_LIBRARY = [...new Set([...TYPED, ...hintTypingsOf([...IDS])])]
const IN_THE_LIBRARY: Record<string, readonly string[]> = {
  'spawn-sub-agents': ['workers'],
  // “workflows” is the whole label of Cloudflare Workflows, where Agent step led as the first shape of the family of that name.
  'agent-step': ['workflows'],
  // On the way to “ai gateway”, where Grok bot led, found by a word of its hint and its begun name.
  'grok-bot': ['ai g'],
  // On the way to “cloud app engine”, a name of Google Cloud services, where OpenClaw led.
  openclaw: ['cloud ap', 'cloud app'],
  // “cloud vpc” is the whole label of Google Cloud VPC, where Virtual network led by “cloud”, a word of its hint, and “vpc”, a word of its own.
  'cloud-virtual-network': ['cloud vpc'],
}

/** The older shape that each of these words leads to in the Library, typed whole. */
const STILL_LEADS_IN_THE_LIBRARY: Record<string, string> = {
  worker: 'open-factory-worker',
  queue: 'queue',
  cache: 'cache',
  durable: 'durable-workflow',
  cloud: 'cloud-session',
  function: 'function',
  lambda: 'function',
  s3: 'storage',
  bucket: 'storage',
  gateway: 'llm-gateway',
  service: 'service',
  storage: 'storage',
  database: 'database',
  sql: 'database',
  db: 'rag-db',
  blob: 'storage',
  bus: 'event-message',
  vault: 'credential-vault',
  // “key” is the whole name of the shape Key of the pack "Data parts", which came later: no service of a maker leads for it.
  key: 'data-parts-key',
  container: 'c4-container',
  app: 'app',
  api: 'api-call',
  kubernetes: 'c4-deployment-node',
  front: 'client',
  // “door” is the first word of the shape Door key of the pack "Everyday things", which came later: no service of a maker leads for it.
  door: 'everyday-door-key',
  azure: 'azure-devops',
  google: 'gemini-cli',
  compute: 'computer',
  engine: 'on-call',
  run: 'manual-run',
  functions: 'azure-functions',
  cdn: 'cloudflare-cdn',
  pubsub: 'queue',
  cluster: 'c4-deployment-node',
  machine: 'computer',
  bot: 'agent',
  network: 'cloud-virtual-network',
  firewall: 'net-firewall',
  'network firewall': 'egress-gateway',
  workflow: 'durable-workflow',
  ai: 'agent',
  model: 'embedding-model',
  models: 'deepseek-harness',
  step: 'step',
  steps: 'planning',
  code: 'code-push',
  wait: 'wait',
  calls: 'tool-call',
  answers: 'ci-fixer-agent',
  shield: 'cloudflare-api-shield',
  browser: 'client',
  email: 'email',
  mail: 'email',
  inbox: 'inbox',
  security: 'security-scan',
  client: 'client',
  device: 'voice',
  isolation: 'agent-runtime',
  page: 'on-call',
  site: 'net-site',
  traffic: 'net-router',
  virtual: 'cloud-virtual-network',
  machines: 'cloud-security-group',
  sets: 'evals',
  static: 'lint',
  web: 'web-chat',
  apps: 'app-container',
  registry: 'skill-registry',
  batch: 'batch',
  files: 'parquet-files',
  file: 'file-change',
  postgres: 'database',
  disk: 'storage',
  for: 'open-factory-foreman',
  computer: 'computer',
  second: 'rate',
  // “group” is the whole name of the shape Group of the pack "Identity parts", which came later: no zone of a cloud leads for it.
  group: 'identity-parts-group',
  website: 'web-chat',
  built: 'product-person',
  put: 'cloudflare-spectrum',
  repository: 'repo',
  manage: 'chief-of-staff',
  keeps: 'chief-of-staff',
  images: 'artifact-registry',
  name: 'domain-owner',
  version: 'skill-registry',
  runs: 'chief-of-staff',
  many: 'swarm',
  jobs: 'work-queue',
  pool: 'warm-pool',
  several: 'abstract-station-intake',
  mount: 'strands-stash',
  once: 'kill-switch',
  messages: 'conversation',
  until: 'agent-loop',
  takes: 'cd-pipeline',
  them: 'agent-console',
  managed: 'databricks-managed-table',
  kept: 'conversation',
  apart: 'conversation',
  'disk storage': 'storage',
  'virtual network': 'cloud-virtual-network',
  'load balancer': 'net-load-balancer',
  dns: 'cloudflare-dns',
  redis: 'cache',
  event: 'event-message',
  events: 'queue',
  application: 'c4-software-system',
  private: 'cloud-private-subnet',
  link: 'linked-diagram',
  route: 'net-router',
  memory: 'memory-consolidation',
  asked: 'customer-need',
  stream: 'event-stream',
  follow: 'ci-fixer-agent',
  order: 'cloudflare-workflows',
  happen: 'memory-consolidation',
  whatever: 'cicd-system',
  starts: 'spawn-sub-agents',
  own: 'domain-owner',
  services: 'context-graph',
  join: 'join',
  balancer: 'net-load-balancer',
  sends: 'risk-router',
  each: 'risk-router',
  request: 'pr-event',
  address: 'gcp-cloud-dns',
  addresses: 'gcp-cloud-dns',
  domain: 'domain-owner',
  names: 'abstract-slot',
  stand: 'user',
  internet: 'net-internet',
  between: 'net-router',
  line: 'terminal-agent',
  cross: 'threat-trust-line',
  reaches: 'abstract-station-release',
  inside: 'kiro-vscode',
  without: 'kiro-headless',
  that: 'chief-of-staff',
  from: 'agent-handoff',
  where: 'traces',
  they: 'cloudflare-waf',
  your: 'strands-harness-sdk',
  before: 'planning',
  after: 'programs-script',
  another: 'reviewer-agent',
  one: 'ephemeral-agent',
  over: 'chief-of-staff',
  does: 'human-step',
  tunnel: 'cloudflare-tunnel',
  and: 'threat-and',
  scales: 'azure-container-apps',
  you: 'strands-harness-sdk',
  side: 'cloudflare-client-side-security',
  stops: 'guardrail',
  disks: 'azure-disk-storage',
  with: 'vscode-copilot',
  the: 'human-in-the-loop',
  set: 'app-container',
  shares: 'azure-files',
  relational: 'azure-sql-database',
  spreads: 'net-load-balancer',
  regions: 'azure-cosmos-db',
  stays: 'cloudflare-hyperdrive',
  // “analytics” is a whole word of the label of Azure Log Analytics; Data warehouse, which led, says the word in its hint alone.
  analytics: 'azure-log-analytics',
  // “column” is the whole name of the shape Column of the pack "Data parts", which came later: no service of a maker leads for it.
  column: 'data-parts-column',
  row: 'table',
  its: 'agent-runtime',
  any: 'domain-owner',
  size: 'open-factory-runner',
  works: 'sandbox',
  data: 'database',
  work: 'work-queue',
  through: 'post-message',
  very: 'gcp-bigquery',
  large: 'gcp-bigquery',
  'data flow': 'threat-data-store',
  'data fl': 'threat-data-store',
  'data f': 'programs-data-file',
  table: 'table',
  tables: 'gcp-bigquery',
  store: 'database',
  flow: 'step',
  'in-memory cache': 'cache',
  'file shares': 'azure-files',
  'relational database': 'azure-sql-database',
  monitor: 'monitor',
  monitoring: 'monitoring',
  search: 'rag-db',
  identity: 'identity',
  role: 'identity-parts-role',
  token: 'identity-parts-token',
  permission: 'identity-parts-permission',
  openai: 'chatgpt-desktop',
  factory: 'factory-engineer',
  pipelines: 'azure-pipelines',
  learning: 'self-learning-loop',
  log: 'audit-log',
  logs: 'traces',
  workspace: 'abstract-agent-workspace',
  metrics: 'monitoring',
  alerts: 'monitoring',
  directory: 'folder',
  agents: 'spawn-sub-agents',
  tools: 'strands-harness-sdk',
  // The names of two later shapes have the words whole: Searchable documents and Task workspace.
  documents: 'abstract-retrieval-corpus',
  schedule: 'schedule',
  queries: 'gcp-bigquery',
  workflows: 'cloudflare-workflows',
  task: 'task-item',
  tasks: 'work-queue',
  apis: 'azure-api-management',
  rules: 'steering',
  keys: 'llm-gateway',
  quotas: 'llm-gateway',
  waits: 'ask-person',
  call: 'tool-call',
  called: 'cloudflare-workers-ai',
  times: 'schedule',
  carries: 'azure-event-grid',
  handles: 'threat-process',
  manages: 'databricks-managed-table',
  happens: 'decision-model',
  again: 'reflection',
  every: 'agent-session',
}

describe('the Library with the shapes of a cloud maker’s services', () => {
  it('leads with a shape of a maker’s pack only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(TYPED_INTO_THE_LIBRARY, (shape) => IDS.has(shape))).toEqual(IN_THE_LIBRARY)
  })

  it('leads with what it led with for each everyday word of the table', () => {
    for (const [typed, shape] of Object.entries(STILL_LEADS_IN_THE_LIBRARY)) {
      const found = searchLibrary(libraryEntries(), typed)
      expect(found.entries[found.best]?.id, typed).toBe(shape)
    }
  })
})

describe('the shapes of the makers’ packs among themselves', () => {
  it('lead in the Library with a later shape where an earlier one led only for the typings said', () => {
    const moved = LATER_SETS.map((set, at) => ledInTheLibrary(TYPED_INTO_THE_LIBRARY, (shape) => set.has(shape), cameAfterSet(at)))
    expect(ofAMakersPack(...moved)).toEqual(WITHIN_THE_PACK.inTheLibrary)
  }, AS_LONG_AS_IT_TAKES)
})

it('what a typing leads to is kept apart for each state and each door: for twenty typings, what is kept is what the list answers afresh', () => {
  const [shell, state, toAddAShape]: [Shell, ListState, boolean] = ['full', 'B0', true]
  // Eighteen beginnings of a name, and two typings that lead elsewhere in another list: “worke” while a breakpoint is set, “p” by another door.
  const twenty = [...TYPED.slice(0, 18), 'worke', 'p']
  const afresh = (door: boolean): (string | undefined)[] => twenty.map((typed) => leadsTo(offered(), typed, door).to?.id)
  // Asked first in another state and by the other door: neither may answer for this list.
  ledElsewhere(twenty, () => false, shell, 'SET', toAddAShape)
  const whileABreakpointIsSet = afresh(toAddAShape)
  ledElsewhere(twenty, () => false, shell, state, !toAddAShape)
  ledElsewhere(twenty, () => false, shell, state, toAddAShape)
  const now = offered()
  expect(twenty.map((typed) => leadsNow(now, typed, shell, state, toAddAShape)?.id)).toEqual(afresh(toAddAShape))
  // The other two lists do answer otherwise, so what was kept for them would show here.
  expect(whileABreakpointIsSet).not.toEqual(afresh(toAddAShape))
  expect(afresh(!toAddAShape)).not.toEqual(afresh(toAddAShape))
})
