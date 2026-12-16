// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { conceptById } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { MAKER_SHAPES } from '../../testing/makerPacks'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { registerEveryCommand } from '../defs/everyCommand'
import { fold } from '../fuzzy'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { listOpened } from './openedFor'
import { AS_LONG_AS_IT_TAKES, hintTypingsOf, leadsNow, ledElsewhere, ledInTheLibrary, leadsTo, typingsOf } from './packLeads'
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
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface and how the list was last opened outlive a test: every other file of the folder reads the classic UI's list, opened for anything.
afterEach(() => {
  chooseShell('full')
  listOpened({ toAddAShape: false })
})

const c = (shape: string) => `insert.concept.${shape}`
const IDS: ReadonlySet<string> = new Set(MAKER_SHAPES.map((shape) => shape.id))
const ofAMaker = (command: Command): boolean => IDS.has(command.id.replace('insert.concept.', ''))
/** Every word of the hints of the shapes that the catalogue has, each once. */
const HINT_WORDS = [...new Set(MAKER_SHAPES.flatMap((shape) => fold(conceptById(shape.id)?.hint ?? '').split(/[^\p{L}\p{N}]+/u)).filter((word) => word !== ''))]
const TYPED = [...new Set([...typingsOf(MAKER_SHAPES.map((shape) => shape.name)), ...HINT_WORDS])]

const LISTS: readonly [Shell, ListState][] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]

/** A WHOLE LABEL that no older shape has, where Spawn sub-agents led by an everyday word; in the classic UI's list of Basic nothing led. */
const WORKERS = `workers: ${c('spawn-sub-agents')} -> ${c('cloudflare-workers')}`
/** A WHOLE LABEL that no older shape has, where the C4 deployment node led, found by letters of its name. */
const CDN = `cdn: ${c('c4-deployment-node')} -> ${c('cloudflare-cdn')}`
/** ON THE WAY TO “dns”, where “Drawing look: Neon” stands first of the rows that stand behind, found by the first letters of two of its words (the C4 deployment node led there before that command came): each stands behind as the shapes of a maker's pack do, so no pair keeps it. */
const DN = `dn: look.drawing.neon -> ${c('cloudflare-dns')}`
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
/** ON THE WAY TO “bot management”, in Basic alone, where Bottlerocket led, found by its begun name and a begun word of its hint. */
const BOT_MA = `bot ma: ${c('aws-bottlerocket')} -> ${c('cloudflare-bot-management')}`

/** ON THE WAY TO “workers ai”, where Spawn sub-agents led, found by an everyday word and a begun word of its hint; in the classic UI's list of Basic nothing led. Cloudflare Workers leads until the label is whole. */
const WORKERS_A = `workers a: ${c('spawn-sub-agents')} -> ${c('cloudflare-workers')}`

/** What is said of each list, opened by “/” or by any other door: the typings that lead to a shape of a maker's pack where another row led, each with what led. */
const SAID_OF: Record<string, readonly string[]> = {
  'full B0': [ARG, CDN, CLOUD_CDN, CLOUD_DN, CLOUD_PUB, DDO, DN, KU, KUBERNETES_EN, NETWORK_INT, SPECT, WAN, WORKERS, WORKERS_A],
  'full BASIC': [ARG, BOT_MA, CDN, CLOUD_CDN, CLOUD_DN, CLOUD_PUB, DDO, DN, LOAD_BA, ...LOAD_BALANCER, NETWORK_INT, SPECT, WAN],
  'lean B0': [ARG, CDN, CLOUD_CDN, CLOUD_DN, CLOUD_PUB, DDO, DN, KU, KUBERNETES_EN, NETWORK_INT, SPECT, WAN, WORKERS, WORKERS_A],
  'lean BASIC': [ARG, BOT_MA, CDN, CLOUD_CDN, CLOUD_DN, CLOUD_PUB, DDO, DN, KUBERNETES_EN, LOAD_BA, NETWORK_INT, SPECT, WAN, WORKERS, WORKERS_A],
}

/** The command that each of these words leads to, typed whole, in every list, opened by “/” and by any other door. */
const STILL_LEADS: Record<string, string> = {
  worker: c('open-factory-worker'),
  queue: c('queue'),
  cache: c('cache'),
  durable: c('durable-workflow'),
  waf: c('aws-waf'),
  dns: c('aws-route-53'),
  cloud: 'insert.cloud',
  function: c('function'),
  lambda: c('aws-lambda'),
  gateway: c('llm-gateway'),
  kv: c('kiro-vscode'),
  tunnel: c('aws-site-to-site-vpn'),
  'load balancing': c('aws-elastic-load-balancing'),
  service: c('service'),
  storage: c('storage'),
  database: c('database'),
  vault: c('credential-vault'),
  key: 'help.singleKeys',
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
  topic: 'insert.pipe',
  cluster: c('aws-parallel-cluster'),
  machine: c('computer'),
  bots: c('aws-lex'),
  management: c('aws-management-console'),
  'bot management': c('aws-chatbot'),
  shield: c('aws-shield'),
  ssl: 'select.left',
  tls: 'layer.sheetSolid',
  magic: 'settings.scrollZooms',
  transit: c('aws-transit-gateway'),
  network: c('boundary'),
  firewall: c('net-firewall'),
  'network firewall': c('aws-network-firewall'),
  workflows: c('agent-step'),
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
  isolation: c('unit-tests'),
  page: 'file.export.pdf',
  site: c('net-site'),
}
/**
 * The same for the words that lead with another row in a list of Basic than in the other lists: in the classic UI's list (`fullBasic`) and, where it
 * differs too, in the simple UI's (`leanBasic`). Null where nothing led: there a shape of a maker's pack may lead. “load balancer” leads with Azure Load
 * Balancer in the classic UI's list of Basic, where a resource of AWS that is named with the same words gives way to it.
 */
const STILL_LEADS_BY_LIST: Record<string, { fullBasic: string | null; leanBasic?: string; elsewhere: string }> = {
  s3: { fullBasic: 'view.toggleMode', elsewhere: c('aws-simple-storage-service') },
  bucket: { fullBasic: c('aws-simple-storage-service'), elsewhere: c('storage') },
  sql: { fullBasic: c('aws-athena'), elsewhere: c('database') },
  db: { fullBasic: c('rag-db'), elsewhere: c('database') },
  blob: { fullBasic: null, elsewhere: c('storage') },
  bus: { fullBasic: 'insert.pipe', leanBasic: 'insert.pipe', elsewhere: 'deliver.case' },
  google: { fullBasic: null, elsewhere: c('gemini-cli') },
  run: { fullBasic: c('manual-run'), leanBasic: c('manual-run'), elsewhere: 'run.toggle' },
  pubsub: { fullBasic: null, elsewhere: c('queue') },
  traffic: { fullBasic: 'flow.toggle', leanBasic: 'flow.toggle', elsewhere: c('aws-elastic-load-balancing') },
}

describe('the list of commands with the shapes of a cloud maker’s services', () => {
  it.each(LISTS)('leads with a shape of a maker’s pack only where nothing led before and for the typings said, opened by “/” and by any other door (the %s UI, %s)', (shell, state) => {
    for (const toAddAShape of [false, true]) {
      expect(ledElsewhere(TYPED, ofAMaker, shell, state, toAddAShape).sort(), toAddAShape ? 'after “/”' : 'by any other door').toEqual([...SAID_OF[`${shell} ${state}`]].sort())
      const forWan = listed(offered(), 'wan', [], toAddAShape).map((row) => row.command.id)
      expect(forWan.slice(forWan.indexOf(WAN_THEN_CLOUD_WAN[0])).slice(0, 2), toAddAShape ? '/wan' : 'wan').toEqual(WAN_THEN_CLOUD_WAN)
    }
  }, AS_LONG_AS_IT_TAKES)

  it.each(LISTS)('leads with what it led with for each everyday word of the two tables (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    const here = state !== 'BASIC' ? 'elsewhere' : shell === 'full' ? 'fullBasic' : 'leanBasic'
    const byList = Object.entries(STILL_LEADS_BY_LIST).map(([typed, row]) => [typed, row[here] === undefined ? row.elsewhere : row[here]] as const)
    const leads = { ...STILL_LEADS, ...Object.fromEntries(byList.filter(([, command]) => command !== null)) }
    for (const [typed, command] of Object.entries(leads)) {
      for (const toAddAShape of [true, false]) expect(leadsTo(offered(), typed, toAddAShape).to?.id, `${toAddAShape ? '/' : ''}${typed}`).toBe(command)
    }
  }, AS_LONG_AS_IT_TAKES)
})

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
  key: 'llm-gateway',
  container: 'c4-container',
  app: 'app',
  api: 'api-call',
  kubernetes: 'c4-deployment-node',
  front: 'client',
  door: 'llm-gateway',
  azure: 'azure-devops',
  google: 'gemini-cli',
  compute: 'computer',
  engine: 'on-call',
  run: 'manual-run',
  functions: 'azure-functions',
  cdn: 'cloudflare-cdn',
  pubsub: 'queue',
  topic: 'queue',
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

/*
 * AMONG THE SHAPES OF THE MAKERS' PACKS a begun name moves from an earlier shape to a later one: every name of Cloudflare services begins with the maker's
 * word, and “cloud” begins it too. The shapes came in sets: the first twelve of Cloudflare services, its later set (the shapes of the table of twins from
 * Cloudflare Containers on), then one pack after another, then its third set (from Cloudflare Registrar on), its fourth (from Cloudflare Workflows on) and its fifth (from Cloudflare Client-Side Security on). Each typing that led to a shape of a maker's pack and leads to a shape of a later set is named
 * here, under the shape that led: in the list of commands, the same in all four lists and by both doors, and in the Library, where the shape of the
 * earlier section leads among those that are found alike.
 */
/** The shapes of the pack Cloudflare services, by the beginning of their ids. */
const OF_CLOUDFLARE = (id: string): boolean => id.startsWith('cloudflare-')
/** Where a set of Cloudflare services begins in the table of twins. */
const from = (id: string): number => MAKER_SHAPES.findIndex((shape) => shape.id === id)
const LATER_SET: ReadonlySet<string> = new Set(
  MAKER_SHAPES.slice(from('cloudflare-containers'), from('cloudflare-registrar')).map((shape) => shape.id).filter(OF_CLOUDFLARE),
)
/** The third set of Cloudflare services, which came after the packs of the other makers. */
const THIRD_SET: ReadonlySet<string> = new Set(
  MAKER_SHAPES.slice(from('cloudflare-registrar'), from('cloudflare-workflows')).map((shape) => shape.id).filter(OF_CLOUDFLARE),
)
/** Its fourth set: the shapes of steps and of AI. */
const FOURTH_SET: ReadonlySet<string> = new Set(
  MAKER_SHAPES.slice(from('cloudflare-workflows'), from('cloudflare-client-side-security')).map((shape) => shape.id).filter(OF_CLOUDFLARE),
)
/** Its fifth set: the four that came last. */
const FIFTH_SET: ReadonlySet<string> = new Set(MAKER_SHAPES.slice(from('cloudflare-client-side-security')).map((shape) => shape.id).filter(OF_CLOUDFLARE))
/** The sets that came after the first twelve shapes, in the order in which they came: the later set, then the shapes of each later pack by the beginning of their ids, then the third set, the fourth and the fifth. One more pack joins by one word. */
const LATER_SETS: readonly ReadonlySet<string>[] = [LATER_SET, ...['azure-', 'gcp-'].map((maker) => new Set(MAKER_SHAPES.map((shape) => shape.id).filter((id) => id.startsWith(maker)))), THIRD_SET, FOURTH_SET, FIFTH_SET]
/** Whether a shape came after the set at this place: such a shape is left out of what stood before that set came. */
const cameAfterSet = (at: number) => (shape: string): boolean => LATER_SETS.slice(at + 1).some((set) => set.has(shape))
const shapeOf = (command: Command): string => command.id.replace('insert.concept.', '')
const WITHIN_THE_PACK: Record<'inTheLists' | 'inBasicToo' | 'inTheLibrary', Record<string, readonly string[]>> = {
  // Every typing that begins with “cloud ” is on the way to a shape of Google Cloud services, which came later.
  inTheLists: {
    'cloudflare-pages': ['cloudflare ag', 'cloudflare age', 'cloudflare g'],
    // “cloudflare cl” and “cloudflare e” are on the way to Cloudflare Client-Side Security and Cloudflare Email Security, names of the fifth set.
    'cloudflare-r2': ['cloudflare ar', 'cloudflare cl', 'cloudflare con', 'cloudflare e', 'cloudflare re', 'cloudflare st'],
    'cloudflare-kv': ['cloudflare a', 'cloudflare v'],
    'cloudflare-durable-objects': ['cloudflare co'],
    'cloudflare-d1': ['cloud sq', 'cloud sql'],
    'cloudflare-dns': ['cloud dn', 'cloud dns', 'cloudflare s'],
    // “cloud cdn” is the whole label of Google Cloud CDN: it leads to its own shape, where Cloudflare CDN led by the word that is its own.
    'cloudflare-cdn': ['cloud cdn'],
    'cloudflare-load-balancing': [
      ...['cloud loa', 'cloud load', 'cloud load b', 'cloud load ba', 'cloud load bal', 'cloud load bala', 'cloud load balan', 'cloud load balanc'],
      ...['cloud load balanci', 'cloud load balancin', 'cloud load balancing', 'cloudflare b', 'cloudflare i'],
    ],
    'cloudflare-waf': ['cloud fir', 'cloud fire', 'cloudflare ac', 'cloudflare acc', 'cloudflare acce', 'cloudflare acces', 'cloudflare access', 'cloudflare ap'],
    'cloudflare-tunnel': ['cloudflare network i', 'cloudflare network in', 'cloudflare network int', 'cloudflare network inte', 'cloudflare network inter'],
    // Each of these is on the way to the name of a shape of the third set.
    'cloudflare-images': ['cloudflare m', 'cloudflare ma', 'cloudflare mag'],
    'cloudflare-access': ['cloudflare ss'],
    'cloudflare-gateway': ['cloudflare network fi'],
    'cloudflare-ddos-protection': ['cloudflare sp'],
    // On the way to “cloudflare ai gateway”, a name of the fourth set.
    'cloudflare-containers': ['cloudflare ai'],
    // On the way to “cloudflare email security”, a name of the fifth set, where Cloudflare Bot Management led, found by scattered letters.
    'cloudflare-bot-management': ['cloudflare em'],
    // Cloudflare Network Interconnect led for these once it had come, where Cloudflare DNS and Cloudflare Tunnel led before it: Cloudflare Network Firewall leads.
    'cloudflare-network-interconnect': [
      ...['cloudflare n', 'cloudflare ne', 'cloudflare net', 'cloudflare netw', 'cloudflare netwo', 'cloudflare networ', 'cloudflare network'],
      'cloudflare network f',
    ],
  },
  // In the two lists of Basic alone, on the way to “load balancer”: Azure Load Balancer, a shape of a pack that came later, leads.
  inBasicToo: { 'cloudflare-load-balancing': ['load ba'] },
  // Here too every typing that begins with “cloud ” is on the way to a shape of Google Cloud services, and so is “run functions”.
  inTheLibrary: {
    'cloudflare-workers': ['cloudflare ar', 'cloudflare bo', 'cloudflare co', 'cloudflare i', 'cloudflare wo', 'cloudflare wor', 'cloudflare work', 'cloudflare worke', 'cloudflare worker'],
    'cloudflare-pages': ['cloudflare p', 'cloudflare s'],
    'cloudflare-r2': ['cloud sto', 'cloud stor', 'cloud stora', 'cloud storag', 'cloud storage', 'cloudflare st'],
    'cloudflare-d1': ['cloud sq', 'cloud sql', 'cloudflare d'],
    // "key v" and "key va" are on the way to Key Vault, a shape of Azure services, which came later.
    'cloudflare-kv': ['cloudflare v', 'key v', 'key va'],
    // “cloud cdn” is the whole label of Google Cloud CDN: the Library lights that shape, where it lit Cloudflare CDN by the word that is its own.
    'cloudflare-cdn': ['cloud cdn', 'cloudflare n', 'cloudflare ne'],
    'cloudflare-load-balancing': ['cloudflare ac', 'cloudflare b', 'cloudflare sp'],
    'cloudflare-waf': [
      ...['cloud fir', 'cloud fire', 'cloudf', 'cloudfl', 'cloudfla', 'cloudflar', 'cloudflare', 'cloudflare a', 'cloudflare acc', 'cloudflare acce'],
      ...['cloudflare acces', 'cloudflare access', 'cloudflare ap', 'cloudflare c', 'cloudflare cl', 'cloudflare h', 'cloudflare re', 'cloudflare w'],
    ],
    'cloudflare-tunnel': [
      ...['cloudflare net', 'cloudflare netw', 'cloudflare netwo', 'cloudflare networ', 'cloudflare network'],
      ...['cloudflare network i', 'cloudflare network in', 'cloudflare network int', 'cloudflare network inte', 'cloudflare network inter'],
      ...['cloudflare t', 'cloudflare tu'],
    ],
    // Each of these is on the way to the name of a shape of the third set.
    'cloudflare-queues': ['cloudflare m'],
    'cloudflare-agents': ['cloudflare a'],
    'cloudflare-stream': ['cloudflare s'],
    'cloudflare-network-interconnect': ['cloudflare n', 'cloudflare ne', 'cloudflare net', 'cloudflare netw', 'cloudflare netwo', 'cloudflare networ', 'cloudflare network'],
    'cloudflare-gateway': ['cloudflare g', 'cloudflare ga', 'cloudflare gat', 'cloudflare gate', 'cloudflare gatew', 'cloudflare gatewa', 'cloudflare network f', 'cloudflare network fi'],
    // The shapes of the fourth set stand in the families Workflows and Models, whose sections come before those of the older shapes of the pack: for
    // the begun maker's word and the begun names above (“cloudf”, “cloudflare wo”, “cloudflare g”) the shape of the earlier section leads among those
    // that are found alike, until a whole name is typed. Cloudflare API Shield led for “cloudflare a” once it had come.
    'cloudflare-api-shield': ['cloudflare a', 'cloudflare e'],
    // The fifth set: “cloudflare cl” above and “cloudflare e” are on the way to Cloudflare Client-Side Security and Cloudflare Email Security. Cloudflare Durable
    // Objects, then Cloudflare API Shield, then Cloudflare Workflows led for “cloudflare e” as each came. “cloudflare i” lights Cloudflare Browser Isolation, by
    // the begun second word of its label, until “cloudflare im” is typed.
    'cloudflare-durable-objects': ['cloudflare e'],
    'cloudflare-workflows': ['cloudflare e'],
    'cloudflare-images': ['cloudflare i'],
    // On the way to “management”, a word of the label Bot Management: the shape of the earlier section leads among those that are found alike.
    'azure-api-management': ['managem', 'manageme', 'managemen', 'management'],
    // On the way to “cloud firestore”: Cloudflare Network Firewall, of the earlier section, is found by the same two begun words.
    'gcp-firestore': ['cloud fir', 'cloud fire'],
    // Cloudflare DDoS Protection led for “cloud sto” once it had come, and Azure Functions for “run functions”.
    'cloudflare-ddos-protection': ['cloud sto'],
    'azure-functions': ['run functions'],
  },
}
/** What led, of a maker's pack alone, with its typings in the order of the letters, each once: what several sets moved is said as one. */
function ofAMakersPack(...moved: Record<string, readonly string[]>[]): Record<string, string[]> {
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

describe('the shapes of the makers’ packs among themselves', () => {
  it('lead in the list of commands with a later shape where an earlier one led only for the typings said, in all four lists, opened by “/” and by any other door', () => {
    for (const [shell, state] of LISTS) {
      for (const toAddAShape of [false, true]) {
        const moved = LATER_SETS.flatMap((set, at) => ledElsewhere(TYPED, (command) => set.has(shapeOf(command)), shell, state, toAddAShape, (command) => cameAfterSet(at)(shapeOf(command))))
        const said = state === 'BASIC' ? ofAMakersPack(WITHIN_THE_PACK.inTheLists, WITHIN_THE_PACK.inBasicToo) : WITHIN_THE_PACK.inTheLists
        expect(ofAMakersPack(underWhatLed(moved)), `${shell} ${state}${toAddAShape ? ' after “/”' : ''}`).toEqual(said)
      }
    }
  }, AS_LONG_AS_IT_TAKES)

  it('lead in the Library with a later shape where an earlier one led only for the typings said', () => {
    const moved = LATER_SETS.map((set, at) => ledInTheLibrary(TYPED_INTO_THE_LIBRARY, (shape) => set.has(shape), cameAfterSet(at)))
    expect(ofAMakersPack(...moved)).toEqual(WITHIN_THE_PACK.inTheLibrary)
  })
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
