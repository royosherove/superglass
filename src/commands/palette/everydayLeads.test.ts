// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { conceptById, CONCEPTS } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { packGroups } from '../../ui/rail/packGroups'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { AS_LONG_AS_IT_TAKES, hintTypingsOf, leadsTo, ledElsewhere, ledInTheLibrary, typingsOf } from './packLeads'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * WHAT LED BEFORE THE PACK “EVERYDAY THINGS” CAME STILL LEADS. Every beginning of the names of its sixteen shapes, of every word of their hints
 * and of their everyday words, typed into the list of commands and into the Library: in the classic and the simple UI, in AI factory and in
 * Basic, with the list opened for anything and by “/” to add a shape. A shape of the pack leads for the word of its name that says the thing
 * (“shop”, “van”, “parcel”), which found nothing or something else before, and for an everyday word that found nothing. The words that software
 * uses too (“store”, “package”, “delivery”) lead where they led, and the shape stands lower.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface outlives a test: every other file of the folder reads the classic UI's list.
afterEach(() => chooseShell('full'))

const EVERYDAY: readonly string[] = CONCEPTS.filter((spec) => spec.id.startsWith('everyday-')).map((spec) => spec.id)
const STATES: readonly [Shell, ListState][] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]
const DOORS: readonly [door: string, toAddAShape: boolean][] = [
  ['for anything', false],
  ['to add a shape', true],
]
/** The word that says each thing, typed whole: its shape leads in every list and in the Library. */
const SAYS_THE_THING: Readonly<Record<string, string>> = {
  shop: 'shop',
  'market stall': 'market-stall',
  workshop: 'workshop',
  warehouse: 'warehouse',
  parcel: 'parcel',
  'shopping basket': 'shopping-basket',
  basket: 'shopping-basket',
  van: 'van',
  truck: 'truck',
  courier: 'bicycle-courier',
  'card terminal': 'card-terminal',
  till: 'till',
  coin: 'coin',
  receipt: 'receipt',
  'door key': 'door-key',
}
/** The names that are also words of a command: it keeps its row where the list is opened for anything, and the shape stands right under it. */
const UNDER_A_COMMAND: Readonly<Record<string, string>> = { home: 'view.fit', letter: 'help.singleKeys' }
/** The words of the names that say the thing, each alone: a shape of the pack leads for them, whatever led before. */
const LEAD_ANEW = new Set([...Object.keys(SAYS_THE_THING), ...Object.keys(UNDER_A_COMMAND), 'stall', 'bicycle', 'bicycle c', 'bicycle co'])
/** The typings for which the Library led with another shape before the pack came, under the shape that led. */
const MOVED_IN_THE_LIBRARY: Readonly<Record<string, readonly string[]>> = {
  'abstract-definition': ['car', 'card'],
  'azure-event-hubs': ['reader'],
  'cloud-account': ['bill'],
  'cloudflare-registrar': ['register'],
  'gcp-bigquery': ['warehouse'],
  'llm-gateway': ['door', 'door key', 'key'],
  'skill-registry': ['market'],
  user: ['shop'],
  watchdog: ['stall'],
}

const ofThePack = (command: Command): boolean => command.id.startsWith('insert.concept.everyday-')
/** Every other shape came before these: the list as it was holds them all. */
const nothingCameAfter = (): boolean => false
/** Every beginning of the names and of the everyday words. */
const ON_THE_WAY = typingsOf(EVERYDAY.flatMap((id) => [conceptById(id)!.name, ...(conceptById(id)!.words ?? '').split(' ')]))

/** The eight lists: each interface in AI factory and in Basic, opened for anything and then by “/”. */
const LISTS: ReadonlyArray<readonly [shell: Shell, state: ListState, afterTheKey: boolean]> = STATES.flatMap(([shell, state]) => DOORS.map(([, afterTheKey]) => [shell, state, afterTheKey] as const))

describe('the list of commands with the pack “Everyday things”', () => {
  it.each(LISTS)('leads with the shape for the word that says the thing (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey) => {
    chooseShell(shell)
    enter(state)
    const list = offered()
    const led = Object.fromEntries(Object.keys(SAYS_THE_THING).map((typed) => [typed, leadsTo(list, typed, afterTheKey).to?.id.replace('insert.concept.everyday-', '')]))
    expect(led).toEqual(SAYS_THE_THING)
  })

  it.each(LISTS)('leads with the command that led for “home” and “letter” and has the shape right under it, and after “/” leads with the shape (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey) => {
    chooseShell(shell)
    enter(state)
    for (const [typed, command] of Object.entries(UNDER_A_COMMAND)) {
      const rows = listed(offered(), typed, [], afterTheKey).map((row) => row.command.id)
      const shape = `insert.concept.everyday-${typed}`
      expect(afterTheKey ? rows[0] : rows.slice(0, 2), typed).toEqual(afterTheKey ? shape : [command, shape])
    }
  })

  it.each(LISTS)('leads with a shape of the pack only where nothing led before, but for the words that say the thing (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey) => {
    expect(ledElsewhere(ON_THE_WAY.filter((typed) => !LEAD_ANEW.has(typed)), ofThePack, shell, state, afterTheKey, nothingCameAfter)).toEqual([])
  }, AS_LONG_AS_IT_TAKES)
})

describe('the Library with the pack “Everyday things”', () => {
  const leads = (typed: string): string | undefined => {
    const found = searchLibrary(libraryEntries(), typed)
    return found.entries[found.best]?.id
  }

  it('leads to the shape for the word that says the thing', () => {
    expect(Object.fromEntries(Object.keys(SAYS_THE_THING).map((typed) => [typed, leads(typed)?.replace('everyday-', '')]))).toEqual(SAYS_THE_THING)
    expect(Object.keys(UNDER_A_COMMAND).map(leads)).toEqual(['everyday-home', 'everyday-letter'])
  })

  it('leads with a shape of the pack only where nothing led before, but for whole words of its names', () => {
    const typings = [...new Set([...ON_THE_WAY, ...hintTypingsOf(EVERYDAY)])]
    expect(ledInTheLibrary(typings, (shape) => shape.startsWith('everyday-'), nothingCameAfter)).toEqual(MOVED_IN_THE_LIBRARY)
  })

  it('still leads to the Key of a record for “key”, and to a data warehouse for “data warehouse”', () => {
    expect(['key', 'data warehouse'].map(leads)).toEqual(['data-parts-key', 'data-warehouse'])
  })

  it('shows the pack by pack between “Environments” and “Extensions”, with its sixteen shapes', () => {
    const packs = packGroups()
    const at = packs.findIndex((pack) => pack.pack === 'everyday')
    expect(packs.slice(at - 1, at + 2).map((pack) => pack.group)).toEqual(['Environments', 'Everyday things', 'Extensions'])
    expect(packs[at].concepts.map((shape) => shape.id)).toEqual(EVERYDAY)
    expect(EVERYDAY).toHaveLength(16)
  })
})
