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
 * WHAT LED BEFORE THE PACK “INCIDENT RESPONSE” CAME STILL LEADS, BUT FOR THE WHOLE NAMES OF ITS SHAPES. Every beginning of the names of its four
 * shapes and every beginning of every word of their hints, typed into the list of commands and into the Library. Walked on the real registry, in
 * the classic and the simple UI, in AI factory and in Basic, with the list opened for anything and by “/” to add a shape. A typing leads to its
 * first row, or to the first row that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * A whole name leads to its shape: “incident”, “evidence”, “response phase”, “response action”. An Alarm led for “incident” and a Verifier agent for “evidence”: each
 * leads still while the word is being typed. “response”, “phase” and “action” typed alone lead where they led, and so do the words of the hints.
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
const INCIDENT_RESPONSE: readonly string[] = CONCEPTS.filter((spec) => spec.id.startsWith('incident-')).map((spec) => spec.id)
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
/** The words near the names of the four, and words of their hints, that led to an older row in every list: each leads there still. */
const STILL_LEADS: Readonly<Record<string, string>> = {
  inc: c('incoming-email'),
  inci: c('alarm'),
  inciden: c('alarm'),
  evi: c('reviewer'),
  eviden: c('verifier-agent'),
  resp: c('aws-security-incident-response'),
  response: c('aws-security-incident-response'),
  'response a': c('aws-security-incident-response'),
  act: c('github-actions'),
  action: c('abstract-gate-production-action'),
  step: c('step'),
  system: c('system-step'),
  changes: c('dev-environment'),
  key: 'help.singleKeys',
  pha: 'factory.view.phases',
  wrong: c('watchdog'),
  team: c('teams'),
  contain: c('c4-container'),
  steps: 'help.tutorial.firstSteps',
  kept: 'diagram.keptLinked',
}

describe.each(STATES)('the list of commands of the %s UI in the state %s, with the pack “Incident response”', (shell, state) => {
  const enterList = () => {
    chooseShell(shell)
    enter(state)
    return offered()
  }
  const leads = (typed: string, toAddAShape: boolean) => leadsTo(enterList(), typed, toAddAShape).to?.id
  // The classic UI's list of Basic finds a shape by its name and its hint, not by the everyday words of its file.
  const readsEverydayWords = !(shell === 'full' && state === 'BASIC')

  it('holds the four shapes of the pack', () => {
    expect(INCIDENT_RESPONSE).toHaveLength(4)
  })

  it.each(DOORS)('leads to each of the four for its whole name, “incident”, “response phase”, “response action” and “evidence”, opened %s', (_door, toAddAShape) => {
    for (const shape of INCIDENT_RESPONSE) expect(leads(nameOf(shape), toAddAShape), shape).toBe(c(shape))
  })

  it.each(DOORS)('still leads where it led on the way to the names and for words of the hints, “inci” to an Alarm, “response” to a service of AWS and “action” to a Production action among them, opened %s', (_door, toAddAShape) => {
    expect(Object.fromEntries(Object.keys(STILL_LEADS).map((word) => [word, leads(word, toAddAShape)]))).toEqual(STILL_LEADS)
  })

  it.each(DOORS)('leaves “phase” typed alone with Stage, and in the classic UI’s Basic with the command that starts a phase, opened %s', (_door, toAddAShape) => {
    expect(leads('phase', toAddAShape)).toBe(shell === 'full' && state === 'BASIC' ? 'phase.start' : c('factory-stage'))
  })

  it.each(DOORS)('still leads to a Verifier agent for “proof”, its everyday word, and to Evidence, whose hint says it, where everyday words are not read and nothing led, opened %s', (_door, toAddAShape) => {
    expect(leads('proof', toAddAShape)).toBe(readsEverydayWords ? c('verifier-agent') : c('incident-evidence'))
  })
})

const ofThePack = (command: Command): boolean => INCIDENT_RESPONSE.map(c).includes(command.id)
/** Every other shape came before these four: the list as it was holds them all. */
const nothingCameAfter = (): boolean => false
/** Every beginning of each name, and of each of its later words alone (“phase”), and every beginning of every word of the hints. */
const ON_THE_WAY = [...new Set([...typingsOf(INCIDENT_RESPONSE.map(nameOf)), ...hintTypingsOf(INCIDENT_RESPONSE)])]

/** The eight lists: each interface in AI factory and in Basic, opened for anything and then by “/”. */
const LISTS: ReadonlyArray<readonly [shell: Shell, state: ListState, afterTheKey: boolean]> = STATES.flatMap(([shell, state]) => DOORS.map(([, afterTheKey]) => [shell, state, afterTheKey] as const))
const moved = (typed: string, was: string, shape: string): string => `${typed}: ${c(was)} -> ${c(`incident-${shape}`)}`
// “incident” is the whole name of the Incident and “evidence” of Evidence: an Alarm and a Verifier agent, found by an everyday word of theirs, led for them.
const WHOLE_NAMES = [moved('incident', 'alarm', 'case'), moved('evidence', 'verifier-agent', 'evidence')]
/** What is said of each of the eight lists, in the order of `LISTS`. */
const SAID_OF: readonly (readonly string[])[] = LISTS.map(() => WHOLE_NAMES)

describe('the list of commands with the pack “Incident response”', () => {
  it.each(LISTS.map((list, at) => [...list, at] as const))('leads with one of the four only where nothing led before and for the typings said (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey, at) => {
    expect(ledElsewhere(ON_THE_WAY, ofThePack, shell, state, afterTheKey, nothingCameAfter).sort()).toEqual([...SAID_OF[at]].sort())
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has no table of who steps aside. A shape of this pack leads there only for a word typed whole: its name or a word of its name. A word
 * that is only begun and a word of a hint stay with the shape that led before the pack came. Each whole typing for which an older shape led is
 * named here, with that shape.
 */
const MOVED_IN_THE_LIBRARY: Record<string, readonly string[]> = {
  alarm: ['incident'],
  'abstract-station-verify': ['evidence'],
}
/** What the Library led to on the way to the names of the four and for words of their hints before the pack came: it leads there still. */
const LIBRARY_STILL_LEADS: Readonly<Record<string, string>> = {
  inc: 'incoming-email',
  inci: 'alarm',
  inciden: 'alarm',
  evi: 'abstract-station-verify',
  eviden: 'abstract-station-verify',
  resp: 'metric',
  'response a': 'metric',
  act: 'github-actions',
  action: 'github-actions',
  step: 'step',
  system: 'system-step',
  key: 'llm-gateway',
  pha: 'factory-stage',
  phase: 'factory-stage',
  proof: 'verifier-agent',
  wrong: 'watchdog',
  team: 'teams',
  contain: 'c4-container',
}

describe('the Library with the pack “Incident response”', () => {
  const leads = (typed: string): string | undefined => {
    const found = searchLibrary(libraryEntries(), typed)
    return found.entries[found.best]?.id
  }

  it('leads with one of the four only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(ON_THE_WAY, (shape) => shape.startsWith('incident-'), nothingCameAfter)).toEqual(MOVED_IN_THE_LIBRARY)
  })

  it('leads to each of the four for its whole name', () => {
    for (const shape of INCIDENT_RESPONSE) expect(leads(nameOf(shape)), shape).toBe(shape)
  })

  it('leads to the Response action for “response”, a word of its name typed whole, where a Metric led by a word of its hint: the Response phase, a region, gives way', () => {
    expect(leads('response')).toBe('incident-action')
    expect(searchLibrary(libraryEntries(), 'response').entries.map((entry) => entry.id)).toContain('incident-phase')
  })

  it('still leads where it led on the way to the names, for “phase” typed whole and for words of the hints', () => {
    expect(Object.fromEntries(Object.keys(LIBRARY_STILL_LEADS).map((word) => [word, leads(word)]))).toEqual(LIBRARY_STILL_LEADS)
  })
})
