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
 * WHAT LED BEFORE THE PACK “DATA PARTS” CAME STILL LEADS. Every beginning of the names of its three shapes, of every word of their hints and of
 * their everyday words, typed into the list of commands and into the Library. Walked on the real registry, in the classic and the simple UI, in
 * AI factory and in Basic, with the list opened for anything and by “/” to add a shape. A typing leads to its first row, or to the first row
 * that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * A command led for each whole name, “record”, “key” and “pointer”: it leads still, and the shape stands right under it, the first of the shapes.
 * Where nothing led, the shape that says the words leads: “key family”, “primary key”, “pk”.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface outlives a test: every other file of the folder reads the classic UI's list.
afterEach(() => chooseShell('full'))

const c = (shape: string) => `insert.concept.${shape}`
const DATA_PARTS: readonly string[] = CONCEPTS.filter((spec) => spec.id.startsWith('data-parts-')).map((spec) => spec.id)
const nameOf = (shape: string): string => conceptById(shape)!.name.toLowerCase()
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
/** The command that led for each whole name before the pack came, in AI factory and in Basic. */
const A_COMMAND_LED: Readonly<Record<string, Partial<Record<ListState, string>>>> = {
  record: { B0: 'factory.lens.record', BASIC: 'view.record' },
  key: { B0: 'help.singleKeys', BASIC: 'help.singleKeys' },
  pointer: { B0: 'tool.select', BASIC: 'tool.select' },
}
/** The everyday words of the three, and words of their hints, that led to an older row in every list: each leads there still. */
const STILL_LEADS: Readonly<Record<string, string>> = {
  item: c('task-item'),
  ite: c('task-item'),
  row: 'file.examples',
  entry: c('azure-front-door'),
  ent: c('identity'),
  flag: c('feature-flag'),
  fla: c('feature-flag'),
  marker: 'file.settings',
  mark: 'edit.mark.sources',
  current: 'phase.start',
  curr: 'phase.start',
  family: 'theme.silhouettes',
  fam: 'theme.silhouettes',
  table: c('table'),
  store: 'file.save',
  document: 'file.export.pdf',
  such: c('llm-inference'),
  names: 'view.names',
  counts: c('cloudflare-ai-gateway'),
  version: 'file.saveAs',
}
/** The typings that found nothing before the pack came, each with the shape that says them. */
const NOTHING_LED: Readonly<Record<string, string>> = {
  'key family': 'data-parts-key',
  'primary key': 'data-parts-key',
  primary: 'data-parts-key',
}
/** The everyday words of a file, which the classic UI's list of Basic does not read: they found nothing before the pack came. */
const EVERYDAY_WORDS: Readonly<Record<string, string>> = {
  pk: 'data-parts-key',
  partition: 'data-parts-key',
  'partition key': 'data-parts-key',
}

describe.each(STATES)('the list of commands of the %s UI in the state %s, with the pack “Data parts”', (shell, state) => {
  const enterList = () => {
    chooseShell(shell)
    enter(state)
    return offered()
  }
  const leads = (typed: string, toAddAShape: boolean) => leadsTo(enterList(), typed, toAddAShape).to?.id
  const rows = (typed: string, toAddAShape: boolean) => listed(enterList(), typed, [], toAddAShape).map((row) => row.command.id)
  // The classic UI's list of Basic finds a shape by its name and its hint, not by the everyday words of its file.
  const readsEverydayWords = !(shell === 'full' && state === 'BASIC')

  it('holds the three shapes of the pack', () => {
    expect(DATA_PARTS).toEqual(['data-parts-record', 'data-parts-key', 'data-parts-pointer'])
  })

  it('still leads with the command that led for each whole name, “record”, “key” and “pointer”, where the list is opened for anything, and the shape stands right under it', () => {
    for (const shape of DATA_PARTS) expect(rows(nameOf(shape), false).slice(0, 2), shape).toEqual([A_COMMAND_LED[nameOf(shape)][state], c(shape)])
  })

  it('lists each of the three before every other shape for its whole name, opened to add a shape', () => {
    for (const shape of DATA_PARTS) expect(rows(nameOf(shape), true).filter((id) => id.startsWith('insert.concept.'))[0], shape).toBe(c(shape))
  })

  it.each(DOORS)('still leads where it led for the everyday words and for words of the hints, “item” to a Task item, “flag” to a Feature flag and “current” to the command that starts a phase among them, opened %s', (_door, toAddAShape) => {
    expect(Object.fromEntries(Object.keys(STILL_LEADS).map((word) => [word, leads(word, toAddAShape)]))).toEqual(STILL_LEADS)
  })

  it.each(DOORS)('finds each of the three by each of its everyday words that a hint says: a Record by “item”, “row” and “entry”, a Pointer by “current”, opened %s', (_door, toAddAShape) => {
    for (const word of ['item', 'row', 'entry']) expect(rows(word, toAddAShape), word).toContain(c('data-parts-record'))
    expect(rows('current', toAddAShape)).toContain(c('data-parts-pointer'))
  })

  it.each(DOORS)('leads to a Key for “key family” and “primary key”, which found nothing, opened %s', (_door, toAddAShape) => {
    expect(Object.fromEntries(Object.keys(NOTHING_LED).map((word) => [word, leads(word, toAddAShape)]))).toEqual(Object.fromEntries(Object.entries(NOTHING_LED).map(([word, shape]) => [word, c(shape)])))
  })

  it.each(DOORS)('leads to a Key for “pk” and “partition key”, and finds a Pointer by “flag” and “marker”, where the everyday words of a file are read, opened %s', (_door, toAddAShape) => {
    expect(Object.fromEntries(Object.keys(EVERYDAY_WORDS).map((word) => [word, leads(word, toAddAShape)]))).toEqual(Object.fromEntries(Object.entries(EVERYDAY_WORDS).map(([word, shape]) => [word, readsEverydayWords ? c(shape) : undefined])))
    for (const word of ['flag', 'marker']) expect(rows(word, toAddAShape).includes(c('data-parts-pointer')), word).toBe(readsEverydayWords)
  })
})

const ofThePack = (command: Command): boolean => DATA_PARTS.map(c).includes(command.id)
/** Every other shape came before these three: the list as it was holds them all. */
const nothingCameAfter = (): boolean => false
/** Every beginning of each name, of every word of the hints and of the everyday words, alone and after “key”. */
const ON_THE_WAY = [...new Set([...typingsOf(DATA_PARTS.map(nameOf)), ...hintTypingsOf(DATA_PARTS), ...typingsOf(['partition key', 'pk', 'flag', 'marker', 'key family', 'primary key'])])]

/** The eight lists: each interface in AI factory and in Basic, opened for anything and then by “/”. */
const LISTS: ReadonlyArray<readonly [shell: Shell, state: ListState, afterTheKey: boolean]> = STATES.flatMap(([shell, state]) => DOORS.map(([, afterTheKey]) => [shell, state, afterTheKey] as const))

describe('the list of commands with the pack “Data parts”', () => {
  it.each(LISTS)('leads with one of the three only where nothing led before (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey) => {
    expect(ledElsewhere(ON_THE_WAY, ofThePack, shell, state, afterTheKey, nothingCameAfter)).toEqual([])
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has no table of who steps aside. A shape of this pack leads there only for a word typed whole: its name or one of its everyday
 * words. A word that is only begun and a word of a hint stay with the shape that led before the pack came. Each whole typing for which an older
 * shape led is named here, with that shape.
 */
const MOVED_IN_THE_LIBRARY: Record<string, readonly string[]> = {
  'system-step': ['record'],
  'llm-gateway': ['key'],
  'memory-index': ['pointer'],
}
/** What the Library led to on the way to the names of the three, for their everyday words and for words of their hints before the pack came: it leads there still. */
const LIBRARY_STILL_LEADS: Readonly<Record<string, string>> = {
  rec: 'system-step',
  recor: 'system-step',
  ke: 'chief-of-staff',
  poin: 'net-access-point',
  pointe: 'memory-index',
  item: 'task-item',
  ite: 'task-item',
  row: 'table',
  entry: 'azure-front-door',
  ent: 'table',
  flag: 'feature-flag',
  fla: 'feature-flag',
  mark: 'threat-asset',
  table: 'table',
  store: 'database',
  document: 'file-change',
  such: 'llm-inference',
  names: 'abstract-slot',
  counts: 'cloudflare-ai-gateway',
  version: 'skill-registry',
  data: 'database',
  parts: 'integration-tests',
}

describe('the Library with the pack “Data parts”', () => {
  const found = (typed: string) => searchLibrary(libraryEntries(), typed)
  const leads = (typed: string): string | undefined => found(typed).entries[found(typed).best]?.id

  it('leads with one of the three only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(ON_THE_WAY, (shape) => shape.startsWith('data-parts-'), nothingCameAfter)).toEqual(MOVED_IN_THE_LIBRARY)
  })

  it('leads to each of the three for its whole name, and to a Key for “key family”, “primary key”, “partition key” and “pk”', () => {
    for (const shape of DATA_PARTS) expect(leads(nameOf(shape)), shape).toBe(shape)
    for (const typed of ['key family', 'primary key', 'partition key', 'pk']) expect(leads(typed), typed).toBe('data-parts-key')
  })

  it('finds each of the three by each of its everyday words: a Record by “item”, “row” and “entry”, a Pointer by “flag”, “marker” and “current”', () => {
    for (const word of ['item', 'row', 'entry']) expect(found(word).entries.map((entry) => entry.id), word).toContain('data-parts-record')
    for (const word of ['flag', 'marker', 'current']) expect(found(word).entries.map((entry) => entry.id), word).toContain('data-parts-pointer')
  })

  it('still leads where it led on the way to the names, for the everyday words and for words of the hints', () => {
    expect(Object.fromEntries(Object.keys(LIBRARY_STILL_LEADS).map((word) => [word, leads(word)]))).toEqual(LIBRARY_STILL_LEADS)
  })

  it('shows the pack by pack right before “Data platforms”, with its three shapes, which stand in Architecture by category', () => {
    const packs = packGroups()
    const at = packs.findIndex((pack) => pack.pack === 'data-parts')
    expect(packs.slice(at, at + 2).map((pack) => pack.group)).toEqual(['Data parts', 'Data platforms'])
    expect(packs[at].concepts.map((shape) => shape.id)).toEqual(DATA_PARTS)
    expect(libraryEntries().filter((entry) => DATA_PARTS.includes(entry.id)).map((entry) => entry.group)).toEqual(['Architecture', 'Architecture', 'Architecture'])
  })
})
