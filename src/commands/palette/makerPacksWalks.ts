import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { conceptById } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { MAKER_SHAPES, setThatBeginsWith } from '../../testing/makerPacks'
import { registerEveryCommand } from '../defs/everyCommand'
import { fold } from '../fuzzy'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { listOpened } from './openedFor'
import { AS_LONG_AS_IT_TAKES, ledElsewhere, leadsTo, typingsOf } from './packLeads'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * WHAT LEADS FOR THE WORDS OF A CLOUD MAKER'S SERVICES STILL LEADS WHEN THE SERVICES GET SHAPES OF THEIR OWN. Walked on the real registry: every beginning
 * of each name of ../../testing/makerPacks.ts and of each of its later words alone (“cloudflare load balancing”, “load balancing” and “balancing”), and
 * every word of each shape's hint typed whole, typed into the list of commands and into the Library. Where a shape of a maker's pack leads, the list is
 * made a second time without those shapes, which is the list as it was before they came. A typing leads to its first row, or to the first row that can
 * run where the first is greyed; scattered letters alone lead to nothing.
 *
 * A shape of a maker's pack leads where nothing led before, and where the tables below say so. Every other typing leads to what it led to: “worker” is
 * the Worker of the Open Factory Spec, “queue” is Queue, “waf” is AWS WAF and “dns” is Amazon Route 53.
 *
 * A test file is the smallest thing that the runner hands to a worker, so each of the four lists of commands is walked in a test file of its own
 * (./makerPacksLeads.fullB0.test.ts, .fullBasic, .leanB0 and .leanBasic) and the Library in ./makerPacksLeads.test.ts. This module holds what they share:
 * the tables and the cases of one list.
 */

/** What every file of the walk sets up: every command registered before its cases, and the interface and the door set back after each. */
export function everyCommandStands(): void {
  beforeAll(async () => {
    await registerEveryCommand()
  }, 240_000)

  // The choice of interface and how the list was last opened outlive a test: every other file of the folder reads the classic UI's list, opened for anything.
  afterEach(() => {
    chooseShell('full')
    listOpened({ toAddAShape: false })
  })
}

const c = (shape: string) => `insert.concept.${shape}`
export const IDS: ReadonlySet<string> = new Set(MAKER_SHAPES.map((shape) => shape.id))
const ofAMaker = (command: Command): boolean => IDS.has(command.id.replace('insert.concept.', ''))
/** Every word of the hints of the shapes that the catalogue has, each once. */
const HINT_WORDS = [...new Set(MAKER_SHAPES.flatMap((shape) => fold(conceptById(shape.id)?.hint ?? '').split(/[^\p{L}\p{N}]+/u)).filter((word) => word !== ''))]
export const TYPED = [...new Set([...typingsOf(MAKER_SHAPES.map((shape) => shape.name)), ...HINT_WORDS])]

/** A WHOLE LABEL that no older shape has, where Spawn sub-agents led by an everyday word; in the classic UI's list of Basic nothing led. */
const WORKERS = `workers: ${c('spawn-sub-agents')} -> ${c('cloudflare-workers')}`
/** A WHOLE LABEL that no older shape has, where the C4 deployment node led, found by letters of its name. */
const CDN = `cdn: ${c('c4-deployment-node')} -> ${c('cloudflare-cdn')}`
/** ON THE WAY TO “dns”, where “Drawing look: Neon” stands first of the rows that stand behind, found by the first letters of two of its words (the C4 deployment node led there before that command came): each stands behind as the shapes of a maker's pack do, so no pair keeps it. Azure DNS leads there since it came, where Cloudflare DNS led. */
const DN = `dn: look.drawing.neon -> ${c('azure-dns')}`
/** ON THE WAY TO “load balancer” and “load balancing”, in Basic alone: a command that cannot run there stood first and Elastic Load Balancing led; from “load bal” on it leads as it did. */
const LOAD_BA = `load ba: ${c('aws-elastic-load-balancing')} -> ${c('azure-load-balancer')}`
/** ON THE WAY TO “kubernetes”, where the C4 deployment node led, found by letters of its name. */
const KU = `ku: ${c('c4-deployment-node')} -> ${c('azure-kubernetes-service')}`
/** A WHOLE LABEL and two typings on the way to it, in the classic UI's list of Basic alone, where a resource of AWS led that is named with the same words: Classic Load Balancer. */
const LOAD_BALANCER = ['balancer', 'load balance', 'load balancer'].map((typed) => `${typed}: ${c('aws-res-elastic-load-balancing-classic-load-balancer')} -> ${c('azure-load-balancer')}`)

/** A WHOLE LABEL of Google Cloud services, “Cloud CDN”, where the C4 deployment node led, found by a word of its hint and letters of its name: the label leads to its own shape, Google Cloud CDN, though “cdn” is Cloudflare CDN's own word. */
const CLOUD_CDN = `cloud cdn: ${c('c4-deployment-node')} -> ${c('gcp-cloud-cdn')}`
/** ON THE WAY TO “cloud dns”, where the C4 deployment node led, found by a word of its hint and letters of its name. */
const CLOUD_DN = `cloud dn: ${c('c4-deployment-node')} -> ${c('gcp-cloud-dns')}`
/** ON THE WAY TO “cloud pub/sub”, where Public subnet led, found by the name of its pack and its own begun name. */
const CLOUD_PUB = `cloud pub: ${c('cloud-public-subnet')} -> ${c('gcp-pubsub')}`
/** A WHOLE LABEL of Google Cloud services, “Cloud VPC”, where the VPC of AWS led, found by two words of its name: the label leads to its own shape, and the VPC of AWS stands right under it (./stepsAside.ts). */
const CLOUD_VPC = `cloud vpc: ${c('aws-virtual-private-cloud')} -> ${c('gcp-virtual-private-cloud')}`
/** A WHOLE LABEL of Azure services, “Data Factory”, where the command that opens the Basic interface led: the label leads to its own shape, and the command stands right under it (./stepsAside.ts). */
const DATA_FACTORY = `data factory: factory.interface.basic -> ${c('azure-data-factory')}`
/** ON THE WAY TO “kubernetes engine”, where the C4 deployment node led, found by two of its everyday words, the second begun: “kubernetes environment”. */
const KUBERNETES_EN = `kubernetes en: ${c('c4-deployment-node')} -> ${c('gcp-kubernetes-engine')}`

/** ON THE WAY TO “argo”, where Larger text led, found by letters inside a word. */
const ARG = `arg: settings.textLarger -> ${c('cloudflare-argo-smart-routing')}`
/** ON THE WAY TO “ddos”, where AWS Shield led, found by a word of its hint. */
const DDO = `ddo: ${c('aws-shield')} -> ${c('cloudflare-ddos-protection')}`
/** ON THE WAY TO “network interconnect”, where Public subnet led, found by two words of its hint. */
const NETWORK_INT = `network int: ${c('cloud-public-subnet')} -> ${c('cloudflare-network-interconnect')}`
/** A WHOLE LABEL, where AWS Cloud WAN led by the last word of its name; “wa” leads as it did. */
const WAN = `wan: ${c('aws-cloud-wan')} -> ${c('cloudflare-wan')}`
/** “wan” whole: AWS Cloud WAN stands directly under the shape of the pack. */
const WAN_THEN_CLOUD_WAN = [c('cloudflare-wan'), c('aws-cloud-wan')]
/** ON THE WAY TO “spectrum”, where Amazon Inspector led, found by letters inside a word. */
const SPECT = `spect: ${c('aws-inspector')} -> ${c('cloudflare-spectrum')}`
/** ON THE WAY TO “bot management”, where Bottlerocket led, found by its begun name and a begun word of its hint. */
const BOT_MA = `bot ma: ${c('aws-bottlerocket')} -> ${c('cloudflare-bot-management')}`

/** ON THE WAY TO “workers ai”, where Spawn sub-agents led, found by an everyday word and a begun word of its hint; in the classic UI's list of Basic nothing led. Cloudflare Workers leads until the label is whole. */
const WORKERS_A = `workers a: ${c('spawn-sub-agents')} -> ${c('cloudflare-workers')}`

/** ON THE WAY TO “database for postgresql”, where Database led and, in the classic UI's list of Basic, Amazon Neptune: neither is named with the word “for”. From “database for po” on, each list leads as it did, and the whole label leads to Amazon Aurora as before. */
const DATABASE_FOR_P = `database for p: ${c('database')} -> ${c('azure-database-for-postgresql')}`
const DATABASE_FOR_P_IN_BASIC = `database for p: ${c('aws-neptune')} -> ${c('azure-database-for-postgresql')}`

/** A WHOLE LABEL and six typings on the way to it, in all four lists, where a resource of AWS led that is named with the same words: VPN gateway, a part of Amazon VPC. */
const VPN_GATEWAY = ['vpn g', 'vpn ga', 'vpn gat', 'vpn gate', 'vpn gatew', 'vpn gatewa', 'vpn gateway'].map((typed) => `${typed}: ${c('aws-res-vpc-vpn-gateway')} -> ${c('azure-vpn-gateway')}`)
/** ON THE WAY TO “private link”, where Virtual network led, found by a word of its hint and a begun word of it. */
const PRIVATE_L = `private l: ${c('cloud-virtual-network')} -> ${c('azure-private-link')}`
/** ON THE WAY TO “private link”, where AWS PrivateLink led, found by its begun name and letters inside it; the whole label leads to AWS PrivateLink as before. */
const PRIVATE_LI = `private li: ${c('aws-privatelink')} -> ${c('azure-private-link')}`
/** ON THE WAY TO “entra id”, where AWS Partner Central led, found by letters inside a word. */
const ENTRA = [`entra i: ${c('aws-partner-central')} -> ${c('azure-entra-id')}`]
/** The last word of the name Google Cloud IAM, in Basic of the classic UI, which does not read the short name of a service of AWS as its name. */
const IAM_IN_BASIC = `iam: ${c('aws-identity-and-access-management')} -> ${c('gcp-identity-and-access-management')}`
/** ON THE WAY TO “foundry”, where Amazon Nova led, found by a begun word of its hint; “fo” leads as it did. */
const FOU = ['fou', 'foun'].map((typed) => `${typed}: ${c('aws-nova')} -> ${c('azure-foundry')}`)
/** ON THE WAY TO “foundry”, where AWS Continuum web app led, found by a word of its hint. */
const FOUND = `found: ${c('aws-continuum-web-app')} -> ${c('azure-foundry')}`
/** ON THE WAY TO “application gateway”, where AWS Application Auto Scaling led, found by its begun name; “app” and every typing from “appli” on lead as they did. */
const APPL = `appl: ${c('aws-application-auto-scaling')} -> ${c('azure-application-gateway')}`

/** What is said of each list, opened by “/” or by any other door: the typings that lead to a shape of a maker's pack where another row led, each with what led. */
const SAID_OF: Record<string, readonly string[]> = {
  'full B0': [APPL, ARG, BOT_MA, CDN, CLOUD_CDN, CLOUD_DN, CLOUD_PUB, CLOUD_VPC, DATA_FACTORY, DATABASE_FOR_P, DDO, DN, ...ENTRA, ...FOU, FOUND, KU, KUBERNETES_EN, NETWORK_INT, PRIVATE_L, PRIVATE_LI, SPECT, ...VPN_GATEWAY, WAN, WORKERS, WORKERS_A],
  'full BASIC': [APPL, ARG, BOT_MA, CDN, CLOUD_CDN, CLOUD_DN, CLOUD_PUB, CLOUD_VPC, DATA_FACTORY, DATABASE_FOR_P_IN_BASIC, DDO, DN, ...ENTRA, ...FOU, FOUND, IAM_IN_BASIC, LOAD_BA, ...LOAD_BALANCER, NETWORK_INT, PRIVATE_L, PRIVATE_LI, SPECT, ...VPN_GATEWAY, WAN],
  'lean B0': [APPL, ARG, BOT_MA, CDN, CLOUD_CDN, CLOUD_DN, CLOUD_PUB, CLOUD_VPC, DATA_FACTORY, DATABASE_FOR_P, DDO, DN, ...ENTRA, ...FOU, FOUND, KU, KUBERNETES_EN, NETWORK_INT, PRIVATE_L, PRIVATE_LI, SPECT, ...VPN_GATEWAY, WAN, WORKERS, WORKERS_A],
  'lean BASIC': [APPL, ARG, BOT_MA, CDN, CLOUD_CDN, CLOUD_DN, CLOUD_PUB, CLOUD_VPC, DATA_FACTORY, DATABASE_FOR_P, DDO, DN, ...ENTRA, ...FOU, FOUND, KUBERNETES_EN, LOAD_BA, NETWORK_INT, PRIVATE_L, PRIVATE_LI, SPECT, ...VPN_GATEWAY, WAN, WORKERS, WORKERS_A],
}

/** The command that each of these words leads to, typed whole, in every list, opened by “/” and by any other door. */
const STILL_LEADS: Record<string, string> = {
  worker: c('open-factory-worker'),
  queue: c('queue'),
  cache: c('cache'),
  durable: c('durable-workflow'),
  waf: c('aws-waf'),
  // The name of a later shape has the word whole.
  dns: c('abstract-cdn-and-dns'),
  cloud: 'insert.cloud',
  function: c('function'),
  lambda: c('aws-lambda'),
  gateway: c('llm-gateway'),
  // The last word of the name Cloudflare KV: it stands above “Kiro for VS Code”, which only has the letters.
  kv: c('cloudflare-kv'),
  tunnel: c('aws-site-to-site-vpn'),
  'load balancing': c('aws-elastic-load-balancing'),
  service: c('service'),
  storage: c('storage'),
  database: c('database'),
  vault: c('credential-vault'),
  container: c('c4-container'),
  app: c('app'),
  api: c('api-call'),
  kubernetes: c('aws-elastic-kubernetes-service'),
  front: 'view.front',
  door: 'insert.aws',
  azure: c('azure-devops'),
  compute: c('computer'),
  engine: c('on-call'),
  functions: c('aws-step-functions'),
  cdn: c('cloudflare-cdn'),
  cluster: c('aws-parallel-cluster'),
  machine: c('computer'),
  bots: c('aws-lex'),
  management: c('aws-management-console'),
  'bot management': c('cloudflare-bot-management'),
  shield: c('aws-shield'),
  // The words of a name stand above commands and shapes that only have their letters.
  s3: c('aws-simple-storage-service'),
  ssl: c('cloudflare-ssl-tls'),
  tls: c('cloudflare-ssl-tls'),
  magic: 'settings.scrollZooms',
  transit: c('aws-transit-gateway'),
  network: c('boundary'),
  firewall: c('net-firewall'),
  'network firewall': c('aws-network-firewall'),
  // The name of a later shape has the word whole.
  workflows: c('abstract-jobs-and-workflows'),
  workflow: c('durable-workflow'),
  ai: c('agent'),
  model: c('model'),
  models: c('deepseek-harness'),
  step: c('step'),
  steps: 'help.tutorial.firstSteps',
  code: c('code-push'),
  wait: c('wait'),
  calls: c('tool-call'),
  answers: c('ci-fixer-agent'),
  browser: c('client'),
  email: c('email'),
  mail: c('email'),
  inbox: c('inbox'),
  security: c('security-scan'),
  client: c('client'),
  side: 'view.side',
  device: c('voice'),
  // The name of a later shape has the word whole.
  isolation: c('abstract-tenant-cell'),
  page: 'file.export.pdf',
  site: c('net-site'),
  virtual: c('strands-shell'),
  machines: 'theme.factory-floor',
  scale: c('aws-bedrock-agentcore'),
  sets: c('evals'),
  static: c('lint'),
  web: c('web-chat'),
  apps: c('app-container'),
  instances: c('aws-elastic-inference'),
  registry: c('skill-registry'),
  batch: c('batch'),
  files: c('shared-filesystem'),
  file: c('file-change'),
  disk: c('shared-filesystem'),
  for: c('kiro-vscode'),
  computer: c('computer'),
  rented: c('aws-ec2'),
  grows: c('aws-efs'),
  shrinks: c('aws-efs'),
  website: c('web-chat'),
  built: c('ide'),
  repository: c('repo'),
  single: 'help.singleKeys',
  manage: c('aws-managed-grafana'),
  images: c('artifact-registry'),
  name: 'select.byName',
  version: 'file.saveAs',
  many: 'layer.tick',
  pool: c('warm-pool'),
  shares: c('aws-resource-access-manager'),
  several: 'layer.tick',
  mount: c('strands-stash'),
  until: c('wait'),
  takes: c('cd-pipeline'),
  them: 'view.dive',
  managed: c('aws-managed-grafana'),
  kept: 'diagram.keptLinked',
  apart: 'layer.spreadMore',
  'virtual network': c('cloud-virtual-network'),
  'application gateway': c('aws-storage-gateway'),
  'private link': c('aws-privatelink'),
  // The part of Amazon VPC that “vpn gateway” led to before Azure VPN Gateway came is found by its own words.
  'aws vpn gateway': c('aws-res-vpc-vpn-gateway'),
  'vpc vpn gateway': c('aws-res-vpc-vpn-gateway'),
  'load balancer': c('net-load-balancer'),
  event: c('event-stream'),
  events: 'agent.liveEvents',
  grid: 'view.grid',
  application: c('aws-application-auto-scaling'),
  vpn: c('aws-client-vpn'),
  private: c('cloud-private-subnet'),
  link: 'tool.connect',
  express: c('aws-express-workflows'),
  route: c('openrouter'),
  memory: c('memory-index'),
  asked: c('customer-need'),
  stream: c('event-stream'),
  readers: c('aws-kinesis-data-streams'),
  follow: c('ci-fixer-agent'),
  order: 'layer.reorderUp',
  carries: c('aws-eventbridge'),
  happen: c('memory-consolidation'),
  whatever: c('cicd-system'),
  listens: c('aws-eventbridge'),
  starts: 'edit.mark.sources',
  own: 'agent.ownShape',
  services: 'insert.aws',
  join: c('join'),
  sends: c('risk-router'),
  each: c('risk-router'),
  request: c('pull-request'),
  address: c('gcp-cloud-dns'),
  addresses: c('gcp-cloud-dns'),
  domain: c('domain-owner'),
  names: 'view.names',
  stand: 'insert.actor',
  encrypted: c('aws-site-to-site-vpn'),
  tunnels: c('aws-site-to-site-vpn'),
  internet: c('net-internet'),
  between: 'view.toggleMode',
  line: 'tool.connect',
  cross: 'arrange.tidyConnectors',
  crossing: 'arrange.tidyConnectors',
  reaches: c('abstract-station-release'),
  inside: c('kiro-acp'),
  without: c('kiro-headless'),
  that: c('trigger'),
  from: c('agent-handoff'),
  where: 'select.byName',
  they: 'layer.focus',
  your: 'agent.ownShape',
  and: c('traces'),
  scales: c('aws-elastic-beanstalk'),
  you: 'view.dive',
  stops: c('guardrail'),
  block: 'insert.block',
  disks: c('azure-disk-storage'),
  with: 'agent.chat',
  relational: c('aws-aurora'),
  spreads: 'insert.file',
  regions: c('aws-resource-explorer'),
  stays: 'settings.cardStay',
  // The name of a later shape has the word whole.
  analytics: c('business-apps-web-analytics'),
  wide: c('aws-keyspaces'),
  row: 'file.examples',
  its: 'select.byName',
  any: 'select.byName',
  size: 'settings.drawingTextSizes',
  works: c('repo'),
  streams: c('aws-gamelift-streams'),
  clusters: c('aws-emr'),
  work: c('work-queue'),
  through: 'view.dive',
  very: 'select.layer',
  large: 'settings.drawingTextSizes',
  table: c('table'),
  tables: c('aws-textract'),
  store: 'file.save',
  'in-memory cache': c('cache'),
  'block storage': c('aws-elastic-block-store'),
  'file shares': c('aws-fsx-for-wfs'),
  'relational database': c('aws-aurora'),
  'wide-column': c('aws-keyspaces'),
  monitor: c('monitor'),
  monitoring: c('monitoring'),
  search: 'select.byName',
  identity: c('identity'),
  role: c('identity-parts-role'),
  permission: c('identity-parts-permission'),
  factory: 'factory.interface.factory',
  pipelines: c('azure-pipelines'),
  learning: c('self-learning-loop'),
  insights: c('aws-supply-chain'),
  log: c('audit-log'),
  logs: c('monitoring'),
  // The name of a later shape has the word whole.
  workspace: c('abstract-agent-workspace'),
  metrics: c('monitoring'),
  directory: c('folder'),
  agents: 'agent.chat',
  tools: c('aws-tools-and-sdks'),
  // The name of a later shape has the word whole.
  documents: c('abstract-retrieval-corpus'),
  schedule: c('schedule'),
  queries: c('aws-athena'),
  scheduler: c('aws-parallel-computing-service'),
  task: c('task-item'),
  tasks: c('work-queue'),
  apis: c('aws-pinpoint-apis'),
  rules: c('steering'),
  keys: 'help.shortcuts',
  quotas: c('llm-gateway'),
  call: c('api-call'),
  called: c('aws-bedrock-anthropic-claude'),
  times: c('schedule'),
  handles: 'view.gizmo',
  manages: c('aws-parallel-cluster'),
  happens: c('decision-model'),
  try: c('skill-registry'),
  every: 'edit.mark.sources',
}
/**
 * The same for the words that lead with another row in a list of Basic than in the other lists: in the classic UI's list (`fullBasic`) and, where it
 * differs too, in the simple UI's (`leanBasic`). Null where nothing led: there a shape of a maker's pack may lead. “load balancer” leads with Azure Load
 * Balancer in the classic UI's list of Basic, where a resource of AWS that is named with the same words gives way to it.
 */
const STILL_LEADS_BY_LIST: Record<string, { fullBasic: string | null; leanBasic?: string; elsewhere: string }> = {
  bucket: { fullBasic: c('aws-simple-storage-service'), elsewhere: c('storage') },
  sql: { fullBasic: c('aws-athena'), elsewhere: c('database') },
  db: { fullBasic: c('rag-db'), elsewhere: c('database') },
  blob: { fullBasic: null, elsewhere: c('storage') },
  bus: { fullBasic: 'insert.pipe', leanBasic: 'insert.pipe', elsewhere: 'deliver.case' },
  google: { fullBasic: null, elsewhere: c('gemini-cli') },
  run: { fullBasic: c('manual-run'), leanBasic: c('manual-run'), elsewhere: 'run.toggle' },
  pubsub: { fullBasic: null, elsewhere: c('queue') },
  traffic: { fullBasic: 'flow.toggle', leanBasic: 'flow.toggle', elsewhere: c('aws-elastic-load-balancing') },
  postgres: { fullBasic: c('aws-aurora'), elsewhere: c('database') },
  second: { fullBasic: c('aws-ec2'), leanBasic: c('aws-ec2'), elsewhere: 'tabs.duplicate' },
  put: { fullBasic: c('computer'), leanBasic: c('computer'), elsewhere: 'view.windowBack' },
  keeps: { fullBasic: c('filter'), leanBasic: c('filter'), elsewhere: 'scenario.new.day' },
  runs: { fullBasic: c('traces'), leanBasic: c('traces'), elsewhere: 'factory.lens.unattended' },
  jobs: { fullBasic: c('abstract-jobs-and-workflows'), elsewhere: c('work-queue') },
  once: { fullBasic: 'flow.burst', leanBasic: 'flow.burst', elsewhere: c('kill-switch') },
  messages: { fullBasic: c('aws-simple-queue-service'), elsewhere: c('conversation') },
  'disk storage': { fullBasic: null, elsewhere: c('storage') },
  redis: { fullBasic: c('aws-elasticache'), elsewhere: c('cache') },
  balancer: { fullBasic: c('azure-load-balancer'), elsewhere: c('gateway') },
  before: { fullBasic: c('planning'), leanBasic: c('planning'), elsewhere: 'scenario.previous' },
  after: { fullBasic: c('aws-elastic-disaster-recovery'), leanBasic: c('aws-elastic-disaster-recovery'), elsewhere: 'deliver.case' },
  another: { fullBasic: 'file.saveAs', leanBasic: 'file.saveAs', elsewhere: 'scenario.duplicate' },
  one: { fullBasic: 'help.tutorial.story', leanBasic: 'help.tutorial.story', elsewhere: 'factory.lens.next' },
  over: { fullBasic: c('whatsapp'), leanBasic: c('whatsapp'), elsewhere: 'view.windowBack' },
  does: { fullBasic: c('human-step'), leanBasic: c('human-step'), elsewhere: 'factory.lens.by' },
  speed: { fullBasic: 'flow.slower', leanBasic: 'flow.slower', elsewhere: 'run.slower' },
  set: { fullBasic: 'view.startView', leanBasic: 'view.startView', elsewhere: 'build.hours' },
  'data flow': { fullBasic: 'flow.toggle', leanBasic: 'flow.toggle', elsewhere: 'flow.liveFeed' },
  'data fl': { fullBasic: 'flow.toggle', leanBasic: 'flow.toggle', elsewhere: 'flow.liveFeed' },
  flow: { fullBasic: 'flow.toggle', leanBasic: 'flow.toggle', elsewhere: 'flow.liveFeed' },
  openai: { fullBasic: c('codex-cli'), elsewhere: c('aws-bedrock-openai') },
  alerts: { fullBasic: c('aws-chatbot'), elsewhere: c('monitoring') },
  waits: { fullBasic: 'help.tutorial.bottleneck', leanBasic: 'help.tutorial.bottleneck', elsewhere: 'factory.waits' },
  again: { fullBasic: 'agent.newChat', leanBasic: 'agent.newChat', elsewhere: 'factory.panel' },
}
/** The same for the typings that lead with another row after “/” than by any other door: what leads after “/” in every list, and by any other door in the lists of Basic (`inBasic`) and in the other lists. “data f” is on the way to the commands of the data flow. */
const STILL_LEADS_BY_DOOR: Record<string, { afterSlash: string; inBasic: string; elsewhere: string }> = {
  data: { afterSlash: c('database'), inBasic: 'flow.toggle', elsewhere: c('database') },
  'data f': { afterSlash: c('programs-data-file'), inBasic: 'flow.faster', elsewhere: 'file.export.json' },
  key: { afterSlash: c('data-parts-key'), inBasic: 'help.singleKeys', elsewhere: 'help.singleKeys' },
  group: { afterSlash: c('identity-parts-group'), inBasic: 'view.bundles', elsewhere: 'view.bundles' },
  column: { afterSlash: c('data-parts-column'), inBasic: 'arrange.shapes.right', elsewhere: 'arrange.shapes.right' },
  token: { afterSlash: c('identity-parts-token'), inBasic: 'insert.artwork', elsewhere: 'insert.artwork' },
}

/*
 * AMONG THE SHAPES OF THE MAKERS' PACKS a begun name moves from an earlier shape to a later one: every name of Cloudflare services begins with the maker's
 * word, and “cloud” begins it too. The shapes came in sets: the first twelve of Cloudflare services, then the sets of `LATER_SETS` in their order. Which
 * shapes a set holds stands once, by pack, in the table of sets of src/model/productShapes.ts; the order in which the sets came across the packs
 * stands here. Each typing that led to a shape of a maker's pack and leads to a shape of a later set is named
 * here, under the shape that led: in the list of commands, the same in all four lists and by both doors, and in the Library, where the shape of the
 * earlier section leads among those that are found alike.
 */
/** The sets that came after the first twelve shapes, each by its first shape, in the order in which they came. One more set joins by one line at the end. */
export const LATER_SETS: readonly ReadonlySet<string>[] = [
  'cloudflare-containers', // the later set of Cloudflare services
  'azure-app-service', // the first shapes of Azure services
  'gcp-cloud-run', // the first shapes of Google Cloud services
  'cloudflare-registrar', // the third set of Cloudflare services, which came after the packs of the other makers
  'cloudflare-workflows', // its fourth set: the shapes of steps and of AI
  'cloudflare-client-side-security', // its fifth set: four shapes
  'azure-virtual-machines', // the second set of Azure services
  'azure-managed-redis', // its third set: events and networks
  'gcp-app-engine', // the second set of Google Cloud services
  'azure-entra-id', // the fourth set of Azure services: identity, monitoring and AI, then the service that moves data
  'gcp-cloud-tasks', // the third set of Google Cloud services: tasks, schedules, steps and APIs
  'gcp-cloud-armor', // its fourth set: what guards the way in, a line of your own to the cloud, a locked line between networks, where secrets are kept, where keys are made and kept, where the security findings of a cloud are gathered, where its metrics and alerts are shown, where its logs are kept, where its AI models and agents are run and tuned, a private network of your own, who may do what there and the way out to the internet
].map((first) => setThatBeginsWith(first))
/** Whether a shape came after the set at this place: such a shape is left out of what stood before that set came. */
export const cameAfterSet = (at: number) => (shape: string): boolean => LATER_SETS.slice(at + 1).some((set) => set.has(shape))
const shapeOf = (command: Command): string => command.id.replace('insert.concept.', '')
export const WITHIN_THE_PACK: Record<'inTheLists' | 'inBasicToo' | 'inTheLibrary', Record<string, readonly string[]>> = {
  // Every typing that begins with “cloud ” is on the way to a shape of Google Cloud services, which came later.
  inTheLists: {
    'cloudflare-pages': ['cloudflare ag', 'cloudflare age', 'cloudflare g'],
    // “cloudflare cl” and “cloudflare e” are on the way to Cloudflare Client-Side Security and Cloudflare Email Security, names of the fifth set.
    'cloudflare-r2': ['cloudflare ar', 'cloudflare cl', 'cloudflare con', 'cloudflare e', 'cloudflare re', 'cloudflare st'],
    'cloudflare-kv': ['cloudflare a', 'cloudflare v'],
    'cloudflare-durable-objects': ['cloudflare co'],
    'cloudflare-d1': ['cloud sq', 'cloud sql'],
    'cloudflare-dns': ['cloud dn', 'cloud dns', 'dn'],
    // “cloud cdn” is the whole label of Google Cloud CDN: it leads to its own shape, where Cloudflare CDN led by the word that is its own.
    'cloudflare-cdn': ['cloud cdn'],
    'cloudflare-load-balancing': [
      ...['cloud loa', 'cloud load', 'cloud load b', 'cloud load ba', 'cloud load bal', 'cloud load bala', 'cloud load balan', 'cloud load balanc'],
      ...['cloud load balanci', 'cloud load balancin', 'cloud load balancing', 'cloudflare b', 'cloudflare i'],
    ],
    // “appl” is on the way to Application Gateway, a label of the third set of Azure services.
    'cloudflare-waf': ['appl', 'cloud fir', 'cloud fire', 'cloudflare ac', 'cloudflare acc', 'cloudflare acce', 'cloudflare acces', 'cloudflare access', 'cloudflare ap'],
    'cloudflare-tunnel': ['cloudflare network i', 'cloudflare network in', 'cloudflare network int', 'cloudflare network inte', 'cloudflare network inter'],
    // Each of these is on the way to the name of a shape of the third set.
    'cloudflare-images': ['cloudflare m', 'cloudflare ma', 'cloudflare mag'],
    // “private l” is on the way to Private Link, a label of the third set of Azure services.
    'cloudflare-access': ['cloudflare ss', 'private l'],
    'cloudflare-gateway': ['cloudflare network fi'],
    'cloudflare-ddos-protection': ['cloudflare sp'],
    // On the way to “cloudflare ai gateway”, a name of the fourth set.
    // On the way to “cloudflare email security”, a name of the fifth set, where Cloudflare Bot Management led, found by scattered letters.
    // “cloud gem” is on the way to “google cloud gemini platform”, a name of the fourth set of Google Cloud services, where Cloudflare Bot Management led, found by letters inside a word.
    'cloudflare-bot-management': ['cloud gem', 'cloudflare em'],
    // Cloudflare Network Interconnect led for these once it had come, where Cloudflare DNS and Cloudflare Tunnel led before it: Cloudflare Network Firewall leads.
    'cloudflare-network-interconnect': [
      ...['cloudflare n', 'cloudflare ne', 'cloudflare net', 'cloudflare netw', 'cloudflare netwo', 'cloudflare networ', 'cloudflare network'],
      'cloudflare network f',
    ],
    // The second set of Azure services: each of these is on the way to the name of one of its shapes. For “azure vi” and “azure q” the older shape was
    // found by letters inside a word. “azure f” leads to Azure Files until “azure fu” is typed, and “azure st” to Azure Static Web Apps until “azure sto”.
    'azure-load-balancer': ['azure ba', 'azure lo'],
    'azure-container-apps': ['azure container i', 'azure container in', 'azure container ins', 'azure container r', 'azure container re'],
    'azure-functions': ['azure eve', 'azure even', 'azure event', 'azure f'],
    'azure-blob-storage': ['azure fi', 'azure fil', 'azure file', 'azure files', 'azure st'],
    'azure-service-bus': ['azure qu', 'azure que', 'azure queu', 'azure queue', 'azure queue s'],
    // The third set of Azure services: each of these is on the way to the name of one of its shapes. “azure lo” above is on the way to Azure Logic Apps and
    // “azure eve” to Azure Event Hubs. “azure vi” led to Azure Service Bus, then to Azure Virtual Machines: from there to “azure virtual ne” Azure Virtual
    // Network leads, and “azure virtual m” leads to Azure Virtual Machines as before. Azure Disk Storage led for “azure managed” by a word of its hint.
    'azure-api-management': ['azure ma', 'azure man', 'azure mana', 'azure manag', 'azure manage'],
    'azure-disk-storage': ['azure managed', 'azure managed r', 'azure managed re'],
    'azure-virtual-machines': ['azure mac', 'azure mach', 'azure machi', 'azure machin', 'azure vi', 'azure vir', 'azure virt', 'azure virtu', 'azure virtua', 'azure virtual', 'azure virtual n', 'azure virtual ne'],
    // On the way to “event grid”, where Google Cloud Run functions led, found by two begun words of its hint.
    'gcp-cloud-run-functions': ['event gr'],
    // “azure database” begins the names of the two databases of the second set, where Azure SQL Database led by two words of its name. It
    // keeps “azure da”, “azure dat” and “azure data” (./stepsAside.ts).
    'azure-sql-database': ['azure datab', 'azure databa', 'azure databas', 'azure database', 'azure database for', 'azure q'],
    'azure-cosmos-db': ['azure database for m', 'azure mo'],
    // On the way to “database for postgresql”, where Cloudflare Hyperdrive led once it had come; from “cloud hy” on it is on the way to “cloud hyperdisk”.
    'cloudflare-hyperdrive': ['cloud hy', 'cloud hyp', 'cloud hype', 'cloud hyper', 'cloud hyperd', 'database for p'],
    // The second set of Google Cloud services: each of these is on the way to the name of one of its shapes. “cloud all” is on the way to “cloud alloydb” and
    // “cloud app en” to “cloud app engine”; an older shape of the pack led for a begun name where a word of its name or of its hint begins alike.
    'cloudflare-network-firewall': ['cloud all'],
    'cloudflare-stream': ['cloud app en'],
    'gcp-bigquery': ['google cloud b', 'google cloud data'],
    'gcp-cloud-load-balancing': ['google cloud al', 'google cloud ba', 'google cloud sp'],
    'gcp-cloud-sql': ['google cloud da', 'google cloud dat'],
    'gcp-cloud-storage': ['google cloud fil', 'google cloud file', 'google cloud files'],
    // “google cloud k” is on the way to the name Google Cloud KMS and leads to that shape, where Google Cloud Tasks led.
    'gcp-cloud-tasks': ['google cloud k'],
    'gcp-compute-engine': ['google cloud m'],
    // “google cloud mo” is on the way to the name Google Cloud Monitoring and leads to that shape, where Google Cloud Memorystore led.
    'gcp-memorystore': ['google cloud mo'],
    // “google cloud se” is on the way to the name Google Cloud Secret Manager and leads to that shape, where Google Cloud Pub/Sub led.
    'gcp-pubsub': ['google cloud me', 'google cloud se'],
    // The fourth set of Azure services: each of these is on the way to the name of one of its shapes. “azure m” led to Azure API Management, then to Azure
    // Managed Redis, and leads to Azure Monitor, as “azure mo” does; “azure mac” is on the way to Azure Machine Learning, “azure managed i” to Azure Managed
    // Identities, “azure application i” to Azure Application Insights and “azure log” to Azure Log Analytics.
    'azure-application-gateway': ['azure application i', 'azure application in', 'azure application ins'],
    'azure-logic-apps': ['azure log', 'azure log a', 'azure log an'],
    'azure-managed-redis': ['azure m', 'azure managed i'],
    'azure-virtual-machine-scale-sets': ['azure machine', 'azure machine l', 'azure machine le'],
    // The third set of Google Cloud services: each of these is on the way to the name of one of its shapes. “google cloud a” led to Google Cloud SQL, then to
    // Google Cloud AlloyDB, and led to Google Cloud Apigee until the fourth set, as “google cloud ap” still does; “google cloud t” is on the way to Google Cloud Tasks, “google cloud sc”
    // and “cloud sch” to Google Cloud Scheduler, and “google cloud w” and “cloud workf” to Google Cloud Workflows.
    'cloudflare-api-shield': ['cloud sch', 'cloud sche'],
    'cloudflare-workflows': ['cloud workf', 'cloud workfl', 'cloud workflo', 'cloud workflow', 'cloud workflows'],
    // “google cloud na” is on the way to “google cloud nat”, a name of the fourth set, where Google Cloud DNS led before that set by the word “names” of its hint.
    'gcp-cloud-dns': ['google cloud na'],
    // “google cloud ge” is on the way to “google cloud gemini platform”, a name of the fourth set, where Google App Engine led, found by scattered letters.
    'gcp-app-engine': ['google cloud ap', 'google cloud api', 'google cloud ge'],
    'gcp-batch': ['google cloud t'],
    'gcp-cloud-run': ['google cloud ar', 'google cloud in', 'google cloud sc'],
    'gcp-dataflow': ['google cloud ta', 'google cloud w', 'google cloud wo', 'google cloud wor'],
    'gcp-dataproc': ['google cloud work'],
    // The fourth set of Google Cloud services: “google cloud a” leads to Google Cloud Armor and “google cloud i” to Google Cloud Interconnect, where Google
    // Cloud Apigee led; “google cloud ar” and “google cloud in” are on the way to the same two names, where Google Cloud Run led.
    'gcp-apigee': ['google cloud a', 'google cloud i'],
    // “google cloud v” leads to Google Cloud VPN, a shape of the same set, where Google Cloud AlloyDB led.
    'gcp-alloydb': ['google cloud v'],
  },
  // In the two lists of Basic alone, on the way to “load balancer”: Azure Load Balancer, a shape of a pack that came later, leads.
  inBasicToo: { 'cloudflare-load-balancing': ['load ba'] },
  // Here too every typing that begins with “cloud ” is on the way to a shape of Google Cloud services, and so is “run functions”.
  inTheLibrary: {
    'cloudflare-workers': ['cloudflare ar', 'cloudflare bo', 'cloudflare co', 'cloudflare i', 'cloudflare wo', 'cloudflare wor', 'cloudflare work', 'cloudflare worke', 'cloudflare worker'],
    'cloudflare-pages': ['cloudflare p', 'cloudflare s'],
    'cloudflare-r2': ['cloud sto', 'cloud stor', 'cloud stora', 'cloud storag', 'cloud storage', 'cloudflare st'],
    'cloudflare-d1': ['cloud dat', 'cloud data', 'cloud sq', 'cloud sql', 'cloudflare d'],
    // "key v" and "key va" are on the way to Key Vault, a shape of Azure services, which came later.
    'cloudflare-kv': ['cloudflare v', 'key v', 'key va'],
    // “cloud cdn” is the whole label of Google Cloud CDN: the Library lights that shape, where it lit Cloudflare CDN by the word that is its own.
    'cloudflare-cdn': ['cloud cdn', 'cloudflare n', 'cloudflare ne'],
    'cloudflare-load-balancing': ['cloudflare ac', 'cloudflare b', 'cloudflare sp'],
    'cloudflare-waf': [
      ...['cloud ap', 'cloud app'],
      ...['cloud fir', 'cloud fire', 'cloudf', 'cloudfl', 'cloudfla', 'cloudflar', 'cloudflare', 'cloudflare a', 'cloudflare acc', 'cloudflare acce'],
      ...['cloudflare acces', 'cloudflare access', 'cloudflare ap', 'cloudflare c', 'cloudflare cl', 'cloudflare h', 'cloudflare re', 'cloudflare w'],
    ],
    'cloudflare-tunnel': [
      ...['cloud inte', 'cloud inter'],
      ...['cloudflare net', 'cloudflare netw', 'cloudflare netwo', 'cloudflare networ', 'cloudflare network'],
      ...['cloudflare network i', 'cloudflare network in', 'cloudflare network int', 'cloudflare network inte', 'cloudflare network inter'],
      ...['cloudflare t', 'cloudflare tu'],
    ],
    // Each of these is on the way to the name of a shape of the third set.
    'cloudflare-queues': ['cloudflare m'],
    'cloudflare-agents': ['cloudflare a'],
    // “web apps” is on the way to Static Web Apps, a label of the second set of Azure services, and “app en” to App Engine, a label of the second set of Google Cloud services.
    'cloudflare-stream': ['app en', 'cloud app e', 'cloud app en', 'cloudflare s', 'web apps'],
    'cloudflare-network-interconnect': ['cloudflare n', 'cloudflare ne', 'cloudflare net', 'cloudflare netw', 'cloudflare netwo', 'cloudflare networ', 'cloudflare network'],
    'cloudflare-gateway': ['cloudflare g', 'cloudflare ga', 'cloudflare gat', 'cloudflare gate', 'cloudflare gatew', 'cloudflare gatewa', 'cloudflare network f', 'cloudflare network fi'],
    // The shapes of the fourth set stand in the families Workflows and Models, whose sections come before those of the older shapes of the pack: for
    // the begun maker's word and the begun names above (“cloudf”, “cloudflare wo”, “cloudflare g”) the shape of the earlier section leads among those
    // that are found alike, until a whole name is typed. Cloudflare API Shield led for “cloudflare a” once it had come.
    'cloudflare-api-shield': ['cloud sc', 'cloud sch', 'cloud sche', 'cloudflare a', 'cloudflare e'],
    // The fifth set: “cloudflare cl” above and “cloudflare e” are on the way to Cloudflare Client-Side Security and Cloudflare Email Security. Cloudflare Durable
    // Objects, then Cloudflare API Shield, then Cloudflare Workflows led for “cloudflare e” as each came. “cloudflare i” lights Cloudflare Browser Isolation, by
    // the begun second word of its label, until “cloudflare im” is typed.
    'cloudflare-durable-objects': ['cloudflare e'],
    'cloudflare-workflows': ['cloudflare e'],
    'cloudflare-images': ['cloudflare i'],
    // On the way to “management”, a word of the label Bot Management: the shape of the earlier section leads among those that are found alike.
    'azure-api-management': ['azure m', 'azure ma', 'azure man', 'azure mana', 'azure manag', 'azure manage', 'managem', 'manageme', 'managemen', 'management'],
    // On the way to “cloud firestore”: Cloudflare Network Firewall, of the earlier section, is found by the same two begun words.
    'gcp-firestore': ['cloud fir', 'cloud fire'],
    // Cloudflare DDoS Protection led for “cloud sto” once it had come, and Azure Functions for “run functions”.
    'cloudflare-ddos-protection': ['cloud sto'],
    'azure-functions': ['azure e', 'azure ev', 'azure eve', 'azure even', 'azure event', 'azure f', 'run functions'],
    // The second set of Azure services: each of these is on the way to a name or a label of one of its shapes. Azure Container Registry stands in CI/CD,
    // whose section comes before that of Azure Container Apps: from “azure conta” to “azure container a” the shape of the earlier section leads among
    // those that are found alike; “azure container ap” leads to Azure Container Apps.
    'azure-container-apps': ['azure conta', 'azure contai', 'azure contain', 'azure containe', 'azure container', 'azure container a', 'azure container r', 'scal', 'scale', 'scale s'],
    'gcp-compute-engine': ['google clo', 'google clou', 'google cloud', 'google cloud a', 'google cloud c', 'google cloud g', 'google cloud m', 'google cloud v', 'virtual m', 'virtual ma', 'virtual mac', 'virtual mach', 'virtual machi', 'virtual machin', 'virtual machine'],
    'azure-blob-storage': ['azure container i', 'azure container in', 'azure fi', 'azure fil', 'azure file', 'azure files'],
    'azure-load-balancer': ['azure ba', 'azure lo'],
    'azure-sql-database': ['azure q', 'azure qu', 'azure que'],
    'azure-service-bus': ['azure queu', 'azure queue', 'azure queue s'],
    // The third set of Azure services: each of these is on the way to a name or a label of one of its shapes, but “managed”, a word of the label Managed
    // Redis. Azure Event Grid stands in Triggers and Azure Logic Apps in Workflows, whose sections come before those of the older shapes of the pack:
    // for “azure e”, for “azure f” and “azure fi” (Azure Firewall, of Access and safety), for “azure lo” and for “azure ap” the shape of the earlier section leads among
    // those that are found alike.
    'azure-app-service': ['azure ap', 'azure app'],
    'azure-disk-storage': ['azure managed', 'managed'],
    'azure-files': ['azure fi', 'azure mo'],
    'gcp-cloud-run-functions': ['event g'],
    // The second set of Google Cloud services: each of these is on the way to the name of one of its shapes, and so are “cloud ap”, “cloud dat” and
    // “google cloud a” above. Google Cloud Batch stands in Flow, whose section comes before that of the older shapes of the pack.
    'cloudflare-ai-gateway': ['cloud app'],
    'gcp-bigquery': ['google cloud b', 'google cloud ta'],
    'gcp-cloud-load-balancing': ['google cloud ba', 'google cloud h', 'google cloud sp'],
    'gcp-cloud-sql': ['google cloud da', 'google cloud dat', 'google cloud data'],
    'gcp-cloud-storage': ['google cloud fil', 'google cloud file', 'google cloud files', 'google cloud s'],
    // “google cloud se” is on the way to the name Google Cloud Secret Manager, which the Library lights only for its whole name or label: the typing
    // lights Google Cloud Scheduler, a shape of the third set, where Google Cloud Pub/Sub was lit before that set came.
    'gcp-pubsub': ['google cloud me', 'google cloud se'],
    // The fourth set of Azure services: each of these is on the way to a name or a label of one of its shapes, and so is “managed”, a word of the label
    // Managed Identities. Azure Managed Identities stands in Access and safety, Azure Monitor and Azure Log Analytics in CI/CD, Azure Application Insights in
    // Tools and Azure Machine Learning in Models, whose sections come before those of the older shapes of the pack.
    'azure-application-gateway': ['azure appl', 'azure appli', 'azure applic', 'azure applica', 'azure applicat', 'azure applicati', 'azure applicatio', 'azure application', 'azure application i'],
    'azure-kubernetes-service': ['azure mac', 'azure mach', 'azure machi', 'azure machin', 'azure machine'],
    'azure-logic-apps': ['azure log an'],
    'azure-managed-redis': ['azure managed', 'azure managed i', 'managed', 'managed i'],
    'azure-virtual-machine-scale-sets': ['azure machine l'],
    'azure-virtual-machines': ['azure m', 'azure ma', 'azure mac', 'azure mach', 'azure machi', 'azure machin', 'azure machine'],
    // The third set of Google Cloud services: each of these is on the way to a name of one of its shapes, where a shape of an earlier set led. Of the
    // fourth set: “google cloud a” and “google cloud ar” are on the way to the name Google Cloud Armor, “google cloud i” and “google cloud in” to the name
    // Google Cloud Interconnect, and “cloud inte” and “cloud inter”, above, to its label.
    'gcp-app-engine': ['google cloud a', 'google cloud api'],
    'gcp-batch': ['google cloud t'],
    'gcp-cloud-run': ['cloud sc', 'google cloud ar', 'google cloud i', 'google cloud in', 'google cloud sc', 'google cloud t', 'google cloud w'],
    // “google cloud v”, above, is on the way to the name Google Cloud VPN. “vpn g” leads to that shape too, where Azure VPN Gateway led: the typing
    // ends on the first letter of Google; from “vpn ga” on Azure VPN Gateway leads as before.
    'azure-vpn-gateway': ['vpn g'],
    'gcp-dataflow': ['google cloud wo', 'google cloud wor', 'google cloud work'],
  },
}
/** What led, of a maker's pack alone, with its typings in the order of the letters, each once: what several sets moved is said as one. */
export function ofAMakersPack(...moved: Record<string, readonly string[]>[]): Record<string, string[]> {
  const led: Record<string, Set<string>> = {}
  for (const [shape, typings] of moved.flatMap((one) => Object.entries(one))) {
    if (IDS.has(shape)) for (const typed of typings) (led[shape] ??= new Set()).add(typed)
  }
  return Object.fromEntries(Object.entries(led).map(([shape, typings]) => [shape, [...typings].sort()]))
}
/** The lines of `ledElsewhere`, each typing under the shape that led. */
function underWhatLed(lines: readonly string[]): Record<string, string[]> {
  const led: Record<string, string[]> = {}
  for (const line of lines) {
    const [, typed, was] = /^(.*): insert\.concept\.(\S+) -> /.exec(line) ?? []
    if (was !== undefined) (led[was] ??= []).push(typed)
  }
  return led
}

/** The cases of one list of commands, which an interface and a state make. */
export function theListOfCommandsLeads(shell: Shell, state: ListState): void {
  const list = `the ${shell} UI, ${state}`

  describe('the list of commands with the shapes of a cloud maker’s services', () => {
    it(`leads with a shape of a maker’s pack only where nothing led before and for the typings said, opened by “/” and by any other door (${list})`, () => {
      for (const toAddAShape of [false, true]) {
        expect(ledElsewhere(TYPED, ofAMaker, shell, state, toAddAShape).sort(), toAddAShape ? 'after “/”' : 'by any other door').toEqual([...SAID_OF[`${shell} ${state}`]].sort())
        const forWan = listed(offered(), 'wan', [], toAddAShape).map((row) => row.command.id)
        expect(forWan.slice(forWan.indexOf(WAN_THEN_CLOUD_WAN[0])).slice(0, 2), toAddAShape ? '/wan' : 'wan').toEqual(WAN_THEN_CLOUD_WAN)
      }
    }, AS_LONG_AS_IT_TAKES)

    it(`leads with what it led with for each everyday word of the three tables (${list})`, () => {
      chooseShell(shell)
      enter(state)
      const here = state !== 'BASIC' ? 'elsewhere' : shell === 'full' ? 'fullBasic' : 'leanBasic'
      const byList = Object.entries(STILL_LEADS_BY_LIST).map(([typed, row]) => [typed, row[here] === undefined ? row.elsewhere : row[here]] as const)
      const leads = { ...STILL_LEADS, ...Object.fromEntries(byList.filter(([, command]) => command !== null)) }
      for (const [typed, command] of Object.entries(leads)) {
        for (const toAddAShape of [true, false]) expect(leadsTo(offered(), typed, toAddAShape).to?.id, `${toAddAShape ? '/' : ''}${typed}`).toBe(command)
      }
      for (const [typed, row] of Object.entries(STILL_LEADS_BY_DOOR)) {
        expect(leadsTo(offered(), typed, true).to?.id, `/${typed}`).toBe(row.afterSlash)
        expect(leadsTo(offered(), typed, false).to?.id, typed).toBe(state === 'BASIC' ? row.inBasic : row.elsewhere)
      }
    }, AS_LONG_AS_IT_TAKES)
  })

  describe('the shapes of the makers’ packs among themselves', () => {
    it(`lead in the list of commands with a later shape where an earlier one led only for the typings said, opened by “/” and by any other door (${list})`, () => {
      for (const toAddAShape of [false, true]) {
        const moved = LATER_SETS.flatMap((set, at) => ledElsewhere(TYPED, (command) => set.has(shapeOf(command)), shell, state, toAddAShape, (command) => cameAfterSet(at)(shapeOf(command))))
        const said = state === 'BASIC' ? ofAMakersPack(WITHIN_THE_PACK.inTheLists, WITHIN_THE_PACK.inBasicToo) : WITHIN_THE_PACK.inTheLists
        expect(ofAMakersPack(underWhatLed(moved)), toAddAShape ? 'after “/”' : 'by any other door').toEqual(said)
      }
    }, AS_LONG_AS_IT_TAKES)
  })
}
