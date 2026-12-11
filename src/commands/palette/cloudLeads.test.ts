// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { SHIPPED_PACKS } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { registerEveryCommand } from '../defs/everyCommand'
import { fold } from '../fuzzy'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { listOpened } from './openedFor'
import { whatRowIs } from './order'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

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

/** A list on the whole registry for each typing: the time of a test is not the measure here. */
const AS_LONG_AS_IT_TAKES = 900_000

const ZONES = SHIPPED_PACKS.find((pack) => pack.id === 'cloud')?.shapes ?? []
const IDS: ReadonlySet<string> = new Set(ZONES.map((zone) => zone.id))
const c = (shape: string) => `insert.concept.${shape}`
const ofThePack = (command: Command): boolean => IDS.has(command.id.replace('insert.concept.', ''))

/** Every beginning of what is said, from its first letter to the whole, as a person types it: in small letters, with no blank at the end. */
const beginningsOf = (said: string): string[] => Array.from({ length: said.length }, (_, at) => said.slice(0, at + 1).trimEnd())
/** A name whole, and each of its later words alone: “cloud account” and “account”. */
const fromEachWord = (said: string): string[] => fold(said).split(' ').map((_, at, words) => words.slice(at).join(' '))
/** The names of the seven and, each alone, the everyday words they are also found by. */
const SAID = ZONES.flatMap((zone) => [zone.name, ...(zone.words ?? '').split(' ').filter(Boolean)])
const TYPED = [...new Set(SAID.flatMap(fromEachWord).flatMap(beginningsOf))]

/** What a typing leads to: the first row, or the first row that can run where the first is greyed; nothing where only scattered letters found it. */
function leadsTo(commands: readonly Command[], typed: string, toAddAShape: boolean): { first?: Command; to?: Command } {
  const rows = listed(commands, typed, [], toAddAShape)
  const led = rows[0]?.enabled ? rows[0] : rows.find((row) => row.enabled)
  return { first: rows[0]?.command, to: led?.scattered ? undefined : led?.command }
}

/** The typings that lead to a zone of the pack where another row led before the pack came, each with what led. */
function ledElsewhere(shell: Shell, state: ListState, toAddAShape: boolean): string[] {
  chooseShell(shell)
  enter(state)
  const now = offered()
  const before = now.filter((command) => !ofThePack(command))
  return TYPED.flatMap((typed) => {
    const leads = leadsTo(now, typed, toAddAShape).to
    if (leads === undefined || !ofThePack(leads)) return []
    const was = leadsTo(before, typed, toAddAShape)
    // After “/” a shape whose name was begun takes the row from a command, as every shape does (`aShapeBegunLeads` of ./order.ts).
    const begunAfterTheKey = toAddAShape && was.first !== undefined && whatRowIs(was.first.id).kind === 'command' && fold(leads.title).startsWith(typed)
    return was.to === undefined || begunAfterTheKey ? [] : [`${typed}: ${was.to.id} -> ${leads.id}`]
  })
}

// A WHOLE NAME, with what led for it before.
const CLOUD_ACCOUNT = `cloud account: ${c('aws-cloudshell')} -> ${c('cloud-account')}`
const VIRTUAL_NETWORK = `virtual network: ${c('aws-virtual-private-cloud')} -> ${c('cloud-virtual-network')}`
/** The whole name of the zone Region, where the command that moves the keyboard to the next part of the window led. After “/” it is a name begun where a command led. */
const REGION = `region: focus.next -> ${c('cloud-region')}`

// ON THE WAY TO THE NAME “Private subnet”: a row of the app that cannot run is found first, and a service of AWS, which was the first row that could run,
// stands a shelf behind a shape that stands behind.
const PRIVATE = [
  ...['priv', 'priva', 'privat'].map((typed) => `${typed}: ${c('aws-privatelink')} -> ${c('cloud-private-subnet')}`),
  ...['private', 'private s'].map((typed) => `${typed}: ${c('aws-repost-private')} -> ${c('cloud-private-subnet')}`),
]

/** What is said of each list opened by any door but “/”. */
const SAID_OF: Record<string, readonly string[]> = {
  'full B0': [CLOUD_ACCOUNT, VIRTUAL_NETWORK, REGION, ...PRIVATE],
  'full BASIC': [CLOUD_ACCOUNT, VIRTUAL_NETWORK, REGION, ...PRIVATE],
  'lean B0': [CLOUD_ACCOUNT, VIRTUAL_NETWORK, REGION, ...PRIVATE],
  'lean BASIC': [CLOUD_ACCOUNT, VIRTUAL_NETWORK, REGION, ...PRIVATE],
}
/** The same after “/”, where a name that was begun takes its row from a command: “region” does, and in the classic UI the typings on the way to “Private subnet”. */
const SAID_AFTER_THE_KEY: Record<string, readonly string[]> = {
  'full B0': [CLOUD_ACCOUNT, VIRTUAL_NETWORK],
  'lean BASIC': [CLOUD_ACCOUNT, VIRTUAL_NETWORK, ...PRIVATE],
}

describe('the list of commands with the pack “Cloud”', () => {
  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['full', 'BASIC'],
    ['lean', 'B0'],
    ['lean', 'BASIC'],
  ])('opened by any door but “/”, leads with a zone of the pack only where nothing led before and for the typings said (the %s UI, %s)', (shell, state) => {
    expect(ledElsewhere(shell, state, false).sort()).toEqual([...SAID_OF[`${shell} ${state}`]].sort())
  }, AS_LONG_AS_IT_TAKES)

  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['lean', 'BASIC'],
  ])('opened by “/”, leads with a zone of the pack only where nothing led before, where its name was begun and a command led, and for the typings said (the %s UI, %s)', (shell, state) => {
    expect(ledElsewhere(shell, state, true).sort()).toEqual([...SAID_AFTER_THE_KEY[`${shell} ${state}`]].sort())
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
    const now = libraryEntries()
    const before = now.filter((entry) => !IDS.has(entry.id))
    const best = (entries: typeof now, typed: string): string | undefined => {
      const found = searchLibrary(entries, typed)
      return found.entries[found.best]?.id
    }
    const led: Record<string, string[]> = {}
    for (const typed of TYPED) {
      const was = best(before, typed)
      if (was !== undefined && was !== best(now, typed)) (led[was] ??= []).push(typed)
    }
    expect(led).toEqual(IN_THE_LIBRARY)
  })
})
