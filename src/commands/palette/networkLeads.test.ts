// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { CONCEPTS } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { listOpened } from './openedFor'
import { AS_LONG_AS_IT_TAKES, beginningsOf, fromEachWord, leadsTo, ledElsewhere, ledInTheLibrary } from './packLeads'
import { enter, offered } from './tableStates'

/*
 * WHAT THE WORDS OF A NETWORK LEAD TO. The names that people give the devices and the frames of a network, the everyday words beside them and some
 * beginnings of them, each typed into the list of commands and into the Library. Walked on the real registry, in both interfaces, in AI factory and in
 * Basic, with the list opened by any door and by “/”. A typing leads to its first row, or to the first row that can run where the first is greyed;
 * scattered letters alone lead to nothing.
 *
 * The table is what a person gets today. A shape that is added later and is named with one of these words moves a line here only on purpose: the
 * pack “Network” did, for the whole names of its shapes (the second half of this file).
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

/** The eight lists, in the order of a line of the table: each interface in AI factory and in Basic, opened by any door and then by “/”. */
const LISTS: ReadonlyArray<readonly [shell: Shell, state: ListState, afterTheKey: boolean]> = [
  ['full', 'B0', false],
  ['full', 'B0', true],
  ['full', 'BASIC', false],
  ['full', 'BASIC', true],
  ['lean', 'B0', false],
  ['lean', 'B0', true],
  ['lean', 'BASIC', false],
  ['lean', 'BASIC', true],
]
const everywhere = (led: string | undefined): readonly (string | undefined)[] => LISTS.map(() => led)

/** What each typing leads to in the list of commands: one command for the eight lists, or one for each in the order of `LISTS`. */
const LEADS: Record<string, readonly (string | undefined)[]> = {
  router: everywhere(c('net-router')),
  switch: ['view.toggleMode', c('net-switch'), 'view.toggleMode', c('net-switch'), 'view.toggleMode', c('net-switch'), 'view.toggleMode', c('net-switch')],
  firewall: everywhere(c('net-firewall')),
  'load balancer': everywhere(c('net-load-balancer')),
  server: everywhere(c('net-server')),
  'access point': everywhere(c('net-access-point')),
  modem: everywhere(c('net-modem')),
  internet: everywhere(c('net-internet')),
  site: everywhere(c('net-site')),
  rack: everywhere(c('net-rack')),
  vlan: everywhere(c('net-vlan')),
  network: everywhere(c('boundary')),
  wifi: [c('net-access-point'), c('net-access-point'), c('net-access-point'), c('net-access-point'), c('net-access-point'), c('net-access-point'), c('net-access-point'), c('net-access-point')],
  wlan: [c('net-access-point'), c('net-access-point'), c('net-access-point'), c('net-access-point'), c('net-access-point'), c('net-access-point'), c('net-access-point'), c('net-access-point')],
  lan: everywhere(c('planning')),
  serv: everywhere(c('service')),
  rout: everywhere(c('openrouter')),
  fire: ['run.sendOne', c('net-firewall'), 'flow.burst', c('net-firewall'), 'run.sendOne', c('net-firewall'), 'flow.burst', c('net-firewall')],
  net: everywhere(c('boundary')),
  balancer: [c('gateway'), c('gateway'), c('azure-load-balancer'), c('azure-load-balancer'), c('gateway'), c('gateway'), c('gateway'), c('gateway')],
  access: everywhere(c('access-policy')),
  // After “/” a shape whose name is begun leads: a Pointer of the pack "Data parts", which came later.
  point: ['file.export.pptx', c('data-parts-pointer'), 'file.export.pptx', c('data-parts-pointer'), 'file.export.pptx', c('data-parts-pointer'), 'file.export.pptx', c('data-parts-pointer')],
  load: ['scenario.new.day', c('net-load-balancer'), 'file.open', c('net-load-balancer'), 'scenario.new.day', c('net-load-balancer'), 'file.open', c('net-load-balancer')],
}

/** What each typing leads to in the Library. */
const IN_THE_LIBRARY: Record<string, string | undefined> = {
  router: 'net-router',
  switch: 'net-switch',
  firewall: 'net-firewall',
  'load balancer': 'net-load-balancer',
  server: 'net-server',
  'access point': 'net-access-point',
  modem: 'net-modem',
  internet: 'net-internet',
  site: 'net-site',
  rack: 'net-rack',
  vlan: 'net-vlan',
  network: 'cloud-virtual-network',
  wifi: 'net-access-point',
  wlan: 'net-access-point',
  lan: 'factory-stage',
  serv: 'service-twin',
  rout: 'net-router',
  fire: 'net-firewall',
  net: 'cloud-virtual-network',
  balancer: 'net-load-balancer',
  access: 'access-policy',
  point: 'net-access-point',
  load: 'net-load-balancer',
}

const TYPED = Object.keys(LEADS)

describe('the words of a network in the list of commands', () => {
  it.each(LISTS.map((list, at) => [...list, at] as const))('lead with the rows of the table (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey, at) => {
    chooseShell(shell)
    enter(state)
    const now = offered()
    const leads = Object.fromEntries(TYPED.map((typed) => [typed, leadsTo(now, typed, afterTheKey).to?.id]))
    expect(leads).toEqual(Object.fromEntries(TYPED.map((typed) => [typed, LEADS[typed][at]])))
  }, AS_LONG_AS_IT_TAKES)
})

describe('the words of a network in the Library', () => {
  it('lead with the shapes of the table', () => {
    const entries = libraryEntries()
    const leads = Object.fromEntries(
      TYPED.map((typed) => {
        const found = searchLibrary(entries, typed)
        return [typed, found.entries[found.best]?.id]
      }),
    )
    expect(leads).toEqual(IN_THE_LIBRARY)
  })
})

/*
 * THE PACK “NETWORK” (builtin/network): WHAT LED BEFORE IT CAME STILL LEADS, BUT FOR A WHOLE NAME OF THE PACK. Every beginning of every word of the names of
 * its eleven shapes, and of the pack's own name, typed into the eight lists and into the Library. Where a shape of the pack leads, the list is made a second
 * time without the eleven, which is the list as it was before the pack came.
 *
 * A shape of the pack leads where nothing led before and for its whole name: the lines below say what led for it. “switch” is a word that commands are found
 * by: the command keeps its row and the shape stands under it. After “/” a shape whose name was begun takes the row from a command, as every shape does.
 */
const PACK = 'net-'
const ofThePack = (command: Command): boolean => command.id.startsWith(c(PACK))
/** Every other pack came before this one: the list as it was holds them all. */
const nothingCameAfter = (): boolean => false
const NAMES = CONCEPTS.filter((concept) => concept.id.startsWith(PACK)).map((shape) => shape.name)
const ON_THE_WAY = [...new Set([...NAMES.flatMap(fromEachWord), 'network'].flatMap(beginningsOf))]
const moved = (typed: string, led: string, shape: string): string => `${typed}: ${led} -> ${c(`${PACK}${shape}`)}`

// A WHOLE NAME, with what led for it before, in every list.
const WHOLE_NAMES = [
  moved('router', c('openrouter'), 'router'),
  moved('firewall', c('aws-firewall-manager'), 'firewall'),
  moved('server', c('mcp-server'), 'server'),
  moved('access point', c('aws-res-simple-storage-service-vpc-access-points'), 'access-point'),
  moved('internet', 'insert.cloud', 'internet'),
  moved('site', c('aws-site-to-site-vpn'), 'site'),
]
// “load balancer”: API gateway led by its everyday words, and in Basic of the classic UI Azure Load Balancer, whose label it is.
const LOAD_BALANCER = moved('load balancer', c('gateway'), 'load-balancer')
const LOAD_BALANCER_IN_BASIC = moved('load balancer', c('azure-load-balancer'), 'load-balancer')
// “rack”: its letters inside “trackpad” found a setting of the pointer. After “/” the begun name takes the row from a command, so no line says it there.
const RACK = moved('rack', 'settings.scrollByDevice', 'rack')
// ON THE WAY TO “load balancer”, in Basic alone: Azure Load Balancer led for “load ba”, and the shape of the pack, whose name begins so, stands before it.
const LOAD_BA = moved('load ba', c('azure-load-balancer'), 'load-balancer')

/** What is said of each of the eight lists, in the order of `LISTS`. */
const SAID_OF: readonly (readonly string[])[] = [
  [...WHOLE_NAMES, LOAD_BALANCER, RACK],
  [...WHOLE_NAMES, LOAD_BALANCER],
  [...WHOLE_NAMES, LOAD_BALANCER_IN_BASIC, RACK, LOAD_BA],
  [...WHOLE_NAMES, LOAD_BALANCER_IN_BASIC],
  [...WHOLE_NAMES, LOAD_BALANCER, RACK],
  [...WHOLE_NAMES, LOAD_BALANCER],
  [...WHOLE_NAMES, LOAD_BALANCER, RACK, LOAD_BA],
  [...WHOLE_NAMES, LOAD_BALANCER, LOAD_BA],
]

describe('the list of commands with the pack “Network”', () => {
  it.each(LISTS.map((list, at) => [...list, at] as const))('leads with a shape of the pack only where nothing led before, where its name was begun after “/” and a command led, and for the typings said (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey, at) => {
    expect(ledElsewhere(ON_THE_WAY, ofThePack, shell, state, afterTheKey, nothingCameAfter).sort()).toEqual([...SAID_OF[at]].sort())
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has no table of who steps aside: a name that is begun leads before a shape that an everyday word or a hint finds (`searchLibrary`). So the
 * beginnings of the pack's names lead with its shapes; each typing for which an older shape led is named here, with that shape.
 */
const MOVED_IN_THE_LIBRARY: Record<string, readonly string[]> = {
  'schedule': ['rou', 'rout'],
  'risk-router': ['route', 'router'],
  'kill-switch': ['swi', 'swit', 'switc', 'switch'],
  'event-stream': ['fir', 'fire'],
  'egress-gateway': ['firew', 'firewa', 'firewal', 'firewall'],
  'gateway': ['loa', 'load', 'load b', 'load ba', 'load bal', 'load bala', 'load balan', 'load balanc', 'load balance', 'load balancer', 'bal', 'bala', 'balan', 'balanc', 'balance', 'balancer'],
  'mcp-server': ['serve', 'server'],
  'memory-index': ['poi', 'poin', 'point'],
  'embedding-model': ['mod', 'mode'],
  'cloud-public-subnet': ['inter', 'intern', 'interne', 'internet'],
  'approval-gate': ['si'],
  'cloudflare-cdn': ['sit', 'site'],
}

describe('the Library with the pack “Network”', () => {
  it('leads with a shape of the pack only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(ON_THE_WAY, (shape) => shape.startsWith(PACK), nothingCameAfter)).toEqual(MOVED_IN_THE_LIBRARY)
  })
})
