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
import { AS_LONG_AS_IT_TAKES, hintTypingsOf, ledElsewhere, ledInTheLibrary, leadsTo, typingsOf } from './packLeads'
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
/** ON THE WAY TO “dns”, where the C4 deployment node led, found by letters of its name: it stands behind as the shapes of a maker's pack do, so no pair keeps it. */
const DN = `dn: ${c('c4-deployment-node')} -> ${c('cloudflare-dns')}`
/** ON THE WAY TO “load balancer” and “load balancing”, in Basic alone: a command that cannot run there stood first and Elastic Load Balancing led; from “load bal” on it leads as it did. */
const LOAD_BA = `load ba: ${c('aws-elastic-load-balancing')} -> ${c('azure-load-balancer')}`
/** ON THE WAY TO “kubernetes”, where the C4 deployment node led, found by letters of its name. */
const KU = `ku: ${c('c4-deployment-node')} -> ${c('azure-kubernetes-service')}`
/** A WHOLE LABEL and two typings on the way to it, in the classic UI's list of Basic alone, where a resource of AWS led that is named with the same words: Classic Load Balancer. */
const LOAD_BALANCER = ['balancer', 'load balance', 'load balancer'].map((typed) => `${typed}: ${c('aws-res-elastic-load-balancing-classic-load-balancer')} -> ${c('azure-load-balancer')}`)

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

/** What is said of each list, opened by “/” or by any other door: the typings that lead to a shape of a maker's pack where another row led, each with what led. */
const SAID_OF: Record<string, readonly string[]> = {
  'full B0': [ARG, CDN, DDO, DN, KU, NETWORK_INT, WAN, WORKERS],
  'full BASIC': [ARG, CDN, DDO, DN, LOAD_BA, ...LOAD_BALANCER, NETWORK_INT, WAN],
  'lean B0': [ARG, CDN, DDO, DN, KU, NETWORK_INT, WAN, WORKERS],
  'lean BASIC': [ARG, CDN, DDO, DN, LOAD_BA, NETWORK_INT, WAN, WORKERS],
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
}
/**
 * The same for the words that lead with another row in a list of Basic than in the other lists: in the classic UI's list (`fullBasic`) and, where it
 * differs too, in the simple UI's (`leanBasic`). Null where nothing led: there a shape of a maker's pack may lead. “load balancer” leads with Azure Load
 * Balancer in the classic UI's list of Basic, where a resource of AWS that is named with the same words gives way to it.
 */
const STILL_LEADS_BY_LIST: Record<string, { fullBasic: string | null; leanBasic?: string; elsewhere: string }> = {
  s3: { fullBasic: 'view.toggleMode', elsewhere: c('aws-simple-storage-service') },
  bucket: { fullBasic: c('aws-simple-storage-service'), elsewhere: c('storage') },
  'load balancer': { fullBasic: c('azure-load-balancer'), elsewhere: c('gateway') },
  sql: { fullBasic: c('aws-athena'), elsewhere: c('database') },
  db: { fullBasic: c('rag-db'), elsewhere: c('database') },
  blob: { fullBasic: null, elsewhere: c('storage') },
  bus: { fullBasic: 'insert.pipe', leanBasic: 'insert.pipe', elsewhere: 'deliver.case' },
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
 * shape led and a shape of a maker's pack leads is named here, under that older shape: each is the word that is the shape's own, typed whole. Every
 * beginning of every word of a name and of a hint is typed too, and none leads to a shape of a maker's pack where an older shape led.
 */
const TYPED_INTO_THE_LIBRARY = [...new Set([...TYPED, ...hintTypingsOf([...IDS])])]
const IN_THE_LIBRARY: Record<string, readonly string[]> = { 'spawn-sub-agents': ['workers'] }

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
  'load balancer': 'gateway',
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
 * AMONG THE SHAPES OF ONE PACK a begun name moves from an earlier shape to a later one: every name of Cloudflare services begins with the maker's word.
 * The later set is the shapes of the table of twins from Cloudflare Containers on. Each typing that led to an earlier shape of the pack and leads to
 * a later one is named here, under the shape that led: in the list of commands, the same in all four lists and by both doors, and in the Library, where
 * the shape of the earlier section leads among those that are found alike.
 */
/** The shapes of the pack Cloudflare services, by the beginning of their ids. */
const OF_CLOUDFLARE = (id: string): boolean => id.startsWith('cloudflare-')
const LATER_SET: ReadonlySet<string> = new Set(
  MAKER_SHAPES.slice(MAKER_SHAPES.findIndex((shape) => shape.id === 'cloudflare-containers')).map((shape) => shape.id).filter(OF_CLOUDFLARE),
)
/** The shapes of the packs that came after Cloudflare services: they are left out of what stood before, and a typing that one of them takes is named below. */
const LATER_PACKS: ReadonlySet<string> = new Set(MAKER_SHAPES.map((shape) => shape.id).filter((id) => !OF_CLOUDFLARE(id)))
const ofTheLaterSet = (command: Command): boolean => LATER_SET.has(command.id.replace('insert.concept.', ''))
/** A list of before that leaves out the later set alone. */
const NOTHING_ELSE = (): boolean => false
const WITHIN_THE_PACK: Record<'inTheLists' | 'inTheLibrary', Record<string, readonly string[]>> = {
  inTheLists: {
    'cloudflare-pages': ['cloudflare ag', 'cloudflare age', 'cloudflare g'],
    'cloudflare-r2': ['cloudflare ar', 'cloudflare con', 'cloudflare st'],
    'cloudflare-kv': ['cloudflare a', 'cloudflare v'],
    'cloudflare-durable-objects': ['cloudflare co'],
    'cloudflare-dns': ['cloudflare n', 'cloudflare s'],
    'cloudflare-load-balancing': ['cloudflare i'],
    'cloudflare-waf': ['cloudflare ac', 'cloudflare acc', 'cloudflare acce', 'cloudflare acces', 'cloudflare access'],
    'cloudflare-tunnel': [
      ...['cloudflare ne', 'cloudflare net', 'cloudflare netw', 'cloudflare netwo', 'cloudflare networ', 'cloudflare network'],
      ...['cloudflare network i', 'cloudflare network in', 'cloudflare network int', 'cloudflare network inte', 'cloudflare network inter'],
    ],
  },
  inTheLibrary: {
    'cloudflare-workers': ['cloudflare ar', 'cloudflare co', 'cloudflare i'],
    'cloudflare-pages': ['cloudflare p', 'cloudflare s'],
    'cloudflare-r2': ['cloudflare st'],
    'cloudflare-d1': ['cloudflare d'],
    // "key v" and "key va" are on the way to Key Vault, a shape of Azure services, which came later.
    'cloudflare-kv': ['cloudflare v', 'key v', 'key va'],
    'cloudflare-cdn': ['cloudflare n', 'cloudflare ne'],
    'cloudflare-load-balancing': ['cloudflare ac'],
    'cloudflare-waf': ['cloudflare a', 'cloudflare acc', 'cloudflare acce', 'cloudflare acces', 'cloudflare access', 'cloudflare h'],
    'cloudflare-tunnel': [
      ...['cloudflare net', 'cloudflare netw', 'cloudflare netwo', 'cloudflare networ', 'cloudflare network'],
      ...['cloudflare network i', 'cloudflare network in', 'cloudflare network int', 'cloudflare network inte', 'cloudflare network inter'],
    ],
  },
}
/** What led, of a maker's pack alone, with its typings in the order of the letters. */
const ofAMakersPack = (led: Record<string, readonly string[]>): Record<string, string[]> =>
  Object.fromEntries(Object.entries(led).filter(([shape]) => IDS.has(shape)).map(([shape, typings]) => [shape, [...typings].sort()]))
/** The lines of `ledElsewhere`, each typing under the shape that led. */
function underWhatLed(lines: readonly string[]): Record<string, string[]> {
  const led: Record<string, string[]> = {}
  for (const line of lines) {
    const [, typed, was] = /^(.*): insert\.concept\.(\S+) -> /.exec(line) ?? []
    if (was !== undefined) (led[was] ??= []).push(typed)
  }
  return led
}

describe('the shapes of one maker’s pack among themselves', () => {
  it('lead in the list of commands with a later shape where an earlier one led only for the typings said, in all four lists, opened by “/” and by any other door', () => {
    for (const [shell, state] of LISTS) {
      for (const toAddAShape of [false, true]) {
        const moved = ledElsewhere(TYPED, ofTheLaterSet, shell, state, toAddAShape, NOTHING_ELSE)
        expect(ofAMakersPack(underWhatLed(moved)), `${shell} ${state}${toAddAShape ? ' after “/”' : ''}`).toEqual(WITHIN_THE_PACK.inTheLists)
      }
    }
  }, AS_LONG_AS_IT_TAKES)

  it('lead in the Library with a later shape where an earlier one led only for the typings said', () => {
    // The packs that came later are left out of what stood before: this row is of one pack alone.
    const moved = ledInTheLibrary(TYPED_INTO_THE_LIBRARY, (shape) => LATER_SET.has(shape), (shape) => LATER_PACKS.has(shape))
    expect(ofAMakersPack(moved)).toEqual(WITHIN_THE_PACK.inTheLibrary)
  })
})
