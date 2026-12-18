// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { conceptById, CONCEPTS } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { AS_LONG_AS_IT_TAKES, hintTypingsOf, leadsTo, ledElsewhere, ledInTheLibrary, typingsOf } from './packLeads'
import { enter, offered } from './tableStates'

/*
 * WHAT LED BEFORE THE PACK “THREAT MODELLING” CAME STILL LEADS, BUT FOR THE WORDS THAT NAME ONE OF ITS SHAPES. Every beginning of the names and the labels
 * of its seven shapes, their everyday words and every beginning of every word of their hints, typed into the list of commands and into the Library.
 * Walked on the real registry, in the classic and the simple UI, in AI factory and in Basic, with the list opened for anything and by “/” to add a
 * shape. A typing leads to its first row, or to the first row that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * A whole name leads to its shape, and so do the word that names it (“asset”, “attack”), the pack's own word “threat” and an everyday word of its own
 * (“dfd”, “attacker”, “safeguard”). “process” and “data store” typed whole lead where they led, and so do “step”, “external”, “entity”, “control”,
 * “security”, “actor”, “mark” and “model”; “legend” leads to the command that led for it in AI factory.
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
const THREAT: readonly string[] = CONCEPTS.filter((spec) => spec.id.startsWith('threat-')).map((spec) => spec.id)
const nameOf = (shape: string): string => conceptById(shape)!.name.toLowerCase()
const labelOf = (shape: string): string => conceptById(shape)!.label.toLowerCase()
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
/** The word that names a shape of the pack, or a word of its hint: it leads to the shape in every list. “threat” is the pack's own word. */
const NAMED_BY: readonly [typed: string, shape: string][] = [
  ['asset', 'threat-asset'],
  ['attack', 'threat-step'],
  ['threat', 'threat-actor'],
  ['attacker', 'threat-actor'],
]
/** The everyday words of a shape of the pack, which the classic UI's list of Basic does not read: there they find no shape. */
const EVERYDAY_WORDS: readonly [typed: string, shape: string][] = [
  ['dfd', 'threat-process'],
  ['interactor', 'threat-external-entity'],
  ['modelling', 'threat-external-entity'],
  ['adversary', 'threat-actor'],
  ['countermeasure', 'threat-control'],
  ['safeguard', 'threat-control'],
]
/** The words near the names of the seven that led to an older row in every list: each leads there still. */
const STILL_LEADS: Readonly<Record<string, string>> = {
  'data store': 'insert.cylinder',
  step: c('step'),
  external: c('external'),
  entity: c('identity'),
  control: c('source-control'),
  security: c('security-scan'),
  actor: c('factory-stage'),
  mark: 'edit.mark.sources',
  model: c('model'),
}

describe.each(STATES)('the list of commands of the %s UI in the state %s, with the pack “Threat modelling”', (shell, state) => {
  const enterList = () => {
    chooseShell(shell)
    enter(state)
    return offered()
  }
  const leads = (typed: string, toAddAShape: boolean) => leadsTo(enterList(), typed, toAddAShape).to?.id
  // The classic UI's list of Basic finds a shape by its name and its hint, not by the everyday words of its file.
  const readsEverydayWords = !(shell === 'full' && state === 'BASIC')

  it('holds the seven shapes of the pack', () => {
    expect(THREAT).toHaveLength(7)
  })

  it.each(DOORS)('leads to each of the seven for its whole name, opened %s', (_door, toAddAShape) => {
    for (const shape of THREAT) expect(leads(nameOf(shape), toAddAShape), shape).toBe(c(shape))
  })

  it.each(DOORS)('still leads where it led for the words near the names of the seven, “process”, “data store”, “step”, “external” and “legend” among them, opened %s', (_door, toAddAShape) => {
    expect(Object.fromEntries(Object.keys(STILL_LEADS).map((word) => [word, leads(word, toAddAShape)]))).toEqual(STILL_LEADS)
  })

  it.each(DOORS)('still leads to Process of the pack Files and programs for “process” where a shape led for it, and to the command that led for it in Basic, opened %s', (_door, toAddAShape) => {
    expect(leads('process', toAddAShape)).toBe(state === 'BASIC' && !toAddAShape ? 'flow.counters' : c('programs-process'))
  })

  it.each(DOORS)('still leads to the command that led for “legend” in AI factory, and to the legend of the pack in Basic, where nothing led, opened %s', (_door, toAddAShape) => {
    expect(leads('legend', toAddAShape)).toBe(state === 'BASIC' ? c('threat-legend') : 'factory.lens.none')
  })

  it.each(DOORS)('leads to a shape of the pack for the word that names it or an everyday word of its own: “asset”, “attack”, “threat”, “dfd”, “attacker”, “safeguard”, opened %s', (_door, toAddAShape) => {
    for (const [typed, shape] of NAMED_BY) expect(leads(typed, toAddAShape), typed).toBe(c(shape))
    for (const [typed, shape] of EVERYDAY_WORDS) expect(leads(typed, toAddAShape), typed).toBe(readsEverydayWords ? c(shape) : undefined)
  })
})

const ofThePack = (command: Command): boolean => THREAT.map(c).includes(command.id)
/** Every other shape came before these seven: the list as it was holds them all. */
const nothingCameAfter = (): boolean => false
const EVERYDAY = THREAT.flatMap((shape) => (conceptById(shape)?.words ?? '').split(' ').filter((word) => word !== ''))
/** Every beginning of each name and each label, and of each of their later words alone (“actor mark”, “mark”), the everyday words whole, and every beginning of every word of the hints. */
const ON_THE_WAY = [...new Set([...typingsOf(THREAT.flatMap((shape) => [nameOf(shape), labelOf(shape)])), ...EVERYDAY, ...hintTypingsOf(THREAT)])]

/** The eight lists: each interface in AI factory and in Basic, opened for anything and then by “/”. */
const LISTS: ReadonlyArray<readonly [shell: Shell, state: ListState, afterTheKey: boolean]> = STATES.flatMap(([shell, state]) => DOORS.map(([, afterTheKey]) => [shell, state, afterTheKey] as const))
const moved = (typed: string, was: string, shape: string): string => `${typed}: ${c(was)} -> ${c(`threat-${shape}`)}`
// “asset” names the Asset mark and “attack” the Attack step: a resource type and a service of AWS, found by a word of theirs, led for them.
const NAMED = [moved('asset', 'aws-res-iot-sitewise-asset', 'asset'), moved('asset m', 'aws-res-iot-sitewise-asset-model', 'asset'), moved('attack', 'aws-shield', 'step'), moved('attack s', 'aws-shield', 'step')]
// “threat” is the pack's own word: services of AWS that are found by it led for it and for what is typed after it.
const THE_PACKS_WORD = [moved('threat', 'aws-guardduty', 'actor'), ...['threat a', 'threat ac', 'threat act'].map((typed) => moved(typed, 'aws-continuum-threats', 'actor')), moved('threat m', 'aws-continuum-threats', 'legend')]
// “actor mark”, the end of the name of the Threat actor mark: in Basic a shape that is found by letters of “Factory benchmark” led for it.
const ACTOR_MARK = [moved('actor mar', 'open-factory-benchmark', 'actor'), moved('actor mark', 'open-factory-benchmark', 'actor')]
const IN_AI_FACTORY = [...NAMED, ...THE_PACKS_WORD]
const IN_BASIC = [...IN_AI_FACTORY, ...ACTOR_MARK]
/** What is said of each of the eight lists, in the order of `LISTS`. */
const SAID_OF: readonly (readonly string[])[] = [IN_AI_FACTORY, IN_AI_FACTORY, IN_BASIC, IN_BASIC, IN_AI_FACTORY, IN_AI_FACTORY, IN_BASIC, IN_BASIC]

describe('the list of commands with the pack “Threat modelling”', () => {
  it.each(LISTS.map((list, at) => [...list, at] as const))('leads with one of the seven only where nothing led before and for the typings said (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey, at) => {
    expect(ledElsewhere(ON_THE_WAY, ofThePack, shell, state, afterTheKey, nothingCameAfter).sort()).toEqual([...SAID_OF[at]].sort())
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has no table of who steps aside. A shape of this pack leads there only for a word typed whole: its name, a word of its name or of its
 * label, or one of its everyday words (`searchLibrary`). A word that is only begun and a word of a hint stay with the shape that led before the pack
 * came, and so does a word of a longer name that an older shape has among its everyday words (“actor” is User, “entity” is Table). Each whole typing
 * for which an older shape led is named here, with that shape.
 */
const MOVED_IN_THE_LIBRARY: Record<string, readonly string[]> = {
  'file-context': ['mark'],
  'cloudflare-magic-transit': ['attack'],
  'agent-session': ['model process'],
  // Said of the Library without the pack “Files and programs”, as every walk reads it: in the Library as it is, Process of that pack leads for “process” (the last row).
  'step': ['process'],
}
/** What the Library led to for the plain words near the names of the seven before the pack came: it leads there still. */
const LIBRARY_STILL_LEADS: Readonly<Record<string, string>> = {
  process: 'programs-process',
  'data store': 'database',
  step: 'step',
  external: 'external',
  control: 'source-control',
  security: 'security-scan',
  model: 'embedding-model',
  actor: 'user',
  entity: 'table',
}

describe('the Library with the pack “Threat modelling”', () => {
  const leads = (typed: string): string | undefined => {
    const found = searchLibrary(libraryEntries(), typed)
    return found.entries[found.best]?.id
  }

  it('leads with one of the seven only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(ON_THE_WAY, (shape) => shape.startsWith('threat-'), nothingCameAfter)).toEqual(MOVED_IN_THE_LIBRARY)
  })

  it('leads to each of the seven for its whole name', () => {
    for (const shape of THREAT) expect(leads(nameOf(shape)), shape).toBe(shape)
  })

  it('still leads where it led for “process” and “data store” typed whole, and for “step”, “external”, “control”, “security”, “model”, “actor” and “entity”', () => {
    expect(Object.fromEntries(Object.keys(LIBRARY_STILL_LEADS).map((word) => [word, leads(word)]))).toEqual(LIBRARY_STILL_LEADS)
  })
})
