// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { SHIPPED_PACKS } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { listOpened } from './openedFor'
import { AS_LONG_AS_IT_TAKES, ledElsewhere, ledInTheLibrary, typingsOf } from './packLeads'

/*
 * WHAT LED BEFORE THE PACK “CLOUD” CAME STILL LEADS. Walked on the real registry: every beginning of every word of each name of the pack's seven zones
 * (builtin/cloud) and of each everyday word they are found by, typed into the list of commands and into the Library. Where a zone of the pack leads, the
 * list is made a second time without the seven, which is the list as it was before the pack came. A typing leads to its first row, or to the first row
 * that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * A zone of the pack leads where nothing led before, and where the tables below say so: for its whole name, and for five typings on the way to one name.
 * Every other typing leads to what it led to.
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

const ZONES = SHIPPED_PACKS.find((pack) => pack.id === 'cloud')?.shapes ?? []
const IDS: ReadonlySet<string> = new Set(ZONES.map((zone) => zone.id))
const c = (shape: string) => `insert.concept.${shape}`
const ofThePack = (command: Command): boolean => IDS.has(command.id.replace('insert.concept.', ''))

/** The names of the seven and, each alone, the everyday words they are also found by. */
const SAID = ZONES.flatMap((zone) => [zone.name, ...(zone.words ?? '').split(' ').filter(Boolean)])
const TYPED = typingsOf(SAID)


// A WHOLE NAME, with what led for it before.
const CLOUD_ACCOUNT = `cloud account: ${c('aws-cloudshell')} -> ${c('cloud-account')}`
const VIRTUAL_NETWORK = `virtual network: ${c('aws-virtual-private-cloud')} -> ${c('cloud-virtual-network')}`
/** The whole name of the zone Region, where the command that moves the keyboard to the next part of the window led. After “/” it is a name begun where a command led. */
const REGION = `region: focus.next -> ${c('cloud-region')}`

// “group” is a word of the name Security group, and is said of the Boundary, which led for it where the list reads everyday words: a word of a name stands first.
const GROUP = `group: ${c('boundary')} -> ${c('cloud-security-group')}`

// ON THE WAY TO THE NAME “Private subnet”: a row of the app that cannot run is found first, and a service of AWS, which was the first row that could run,
// stands a shelf behind a shape that stands behind.
const PRIVATE = [
  ...['priv', 'priva', 'privat'].map((typed) => `${typed}: ${c('aws-privatelink')} -> ${c('cloud-private-subnet')}`),
  ...['private', 'private s'].map((typed) => `${typed}: ${c('aws-repost-private')} -> ${c('cloud-private-subnet')}`),
]

/** What is said of each list opened by any door but “/”. */
const SAID_OF: Record<string, readonly string[]> = {
  'full B0': [CLOUD_ACCOUNT, VIRTUAL_NETWORK, REGION, GROUP, ...PRIVATE],
  'full BASIC': [CLOUD_ACCOUNT, VIRTUAL_NETWORK, REGION, ...PRIVATE],
  'lean B0': [CLOUD_ACCOUNT, VIRTUAL_NETWORK, REGION, ...PRIVATE],
  'lean BASIC': [CLOUD_ACCOUNT, VIRTUAL_NETWORK, REGION, ...PRIVATE],
}
/** The same after “/”, where a name that was begun takes its row from a command: “region” does, and in the classic UI the typings on the way to “Private subnet”. */
const SAID_AFTER_THE_KEY: Record<string, readonly string[]> = {
  'full B0': [CLOUD_ACCOUNT, VIRTUAL_NETWORK, GROUP],
  'lean BASIC': [CLOUD_ACCOUNT, VIRTUAL_NETWORK, ...PRIVATE],
}

describe('the list of commands with the pack “Cloud”', () => {
  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['full', 'BASIC'],
    ['lean', 'B0'],
    ['lean', 'BASIC'],
  ])('opened by any door but “/”, leads with a zone of the pack only where nothing led before and for the typings said (the %s UI, %s)', (shell, state) => {
    expect(ledElsewhere(TYPED, ofThePack, shell, state, false).sort()).toEqual([...SAID_OF[`${shell} ${state}`]].sort())
  }, AS_LONG_AS_IT_TAKES)

  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['lean', 'BASIC'],
  ])('opened by “/”, leads with a zone of the pack only where nothing led before, where its name was begun and a command led, and for the typings said (the %s UI, %s)', (shell, state) => {
    expect(ledElsewhere(TYPED, ofThePack, shell, state, true).sort()).toEqual([...SAID_AFTER_THE_KEY[`${shell} ${state}`]].sort())
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has no table of who steps aside: a name that is begun, and a zone named by the typed word, lead before a shape that an everyday word or a hint
 * finds (`searchLibrary`). So the beginnings of the pack's names lead with its zones, and so do the last words of four names: “account”, “zone”, “network”
 * and “group”, 16 typings with their beginnings. Each typing for which an older shape led is named here, with that shape.
 */
const IN_THE_LIBRARY: Record<string, readonly string[]> = {
  'aws-context': ['cloud ac', 'cloud acc', 'cloud acco', 'cloud accou', 'cloud accoun', 'cloud account', 'acco', 'accou', 'accoun', 'account'],
  'skill-registry': ['regi'],
  'boundary': ['regio', 'region', 'net', 'netw', 'netwo', 'networ', 'network', 'gro', 'grou', 'group'],
  'agent-runtime': ['z', 'zo', 'zon', 'zone'],
  'unit-tests': ['vi'],
  'strands-shell': ['vir', 'virt', 'virtu', 'virtua', 'virtual'],
  'queue': ['pub'],
  'abstract-station-release': ['publ', 'publi'],
}

describe('the Library with the pack “Cloud”', () => {
  it('leads with a zone of the pack only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(TYPED, (shape) => IDS.has(shape))).toEqual(IN_THE_LIBRARY)
  })
})
