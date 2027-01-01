// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { conceptById } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { libraryEntries, searchLibrary } from '../../ui/rail/library'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { AS_LONG_AS_IT_TAKES, beginningsOf, hintTypingsOf, leadsTo, ledElsewhere, ledInTheLibrary } from './packLeads'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * WHAT LED BEFORE THE FIVE SHAPES FOR MEASURES AND LIMITS CAME STILL LEADS, BUT FOR THEIR WHOLE NAMES. Gauge, Metric, Counter, Rate and Threshold of the
 * pack “Architecture”: every beginning of their names, their everyday words and every beginning of every word of their hints, typed into the list of commands
 * and into the Library. Walked on the real registry, in the classic and the simple UI, in AI factory and in Basic, with the list opened for anything and by
 * “/” to add a shape. A typing leads to its first row, or to the first row that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * A whole name leads to its shape after “/”. Opened for anything, a command that led for that word keeps its row and the shape stands right under it.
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
const MEASURES: readonly string[] = ['gauge', 'metric', 'counter', 'rate', 'threshold']
const nameOf = (shape: string): string => conceptById(shape)!.name.toLowerCase()
/**
 * The command that led for a whole name before its shape came, in AI factory and in Basic; none where nothing led, or only a command that has the letters inside
 * a word (“metric” of “Isometric view”): the shape stands above it.
 */
const COMMAND_KEEPS: readonly [shape: string, inAiFactory: string | undefined, inBasic: string | undefined][] = [
  ['gauge', undefined, undefined],
  ['metric', undefined, undefined],
  ['counter', undefined, 'flow.counters'],
  ['rate', 'run.slower', 'flow.slower'],
  ['threshold', undefined, undefined],
]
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

describe.each(STATES)('the list of commands of the %s UI in the state %s, with the five shapes for measures and limits', (shell, state) => {
  const enterList = () => {
    chooseShell(shell)
    enter(state)
    return offered()
  }

  it('leads to each of the five for its whole name, opened to add a shape', () => {
    for (const shape of MEASURES) expect(leadsTo(enterList(), nameOf(shape), true).to?.id, shape).toBe(c(shape))
  })

  it('opened for anything, keeps the command that led for a whole name, with the shape right under it, and leads to the shape where no command led', () => {
    for (const [shape, inAiFactory, inBasic] of COMMAND_KEEPS) {
      const keeps = state === 'BASIC' ? inBasic : inAiFactory
      const rows = listed(enterList(), nameOf(shape), [], false).map((row) => row.command.id)
      expect(rows.slice(0, keeps === undefined ? 1 : 2), shape).toEqual(keeps === undefined ? [c(shape)] : [keeps, c(shape)])
    }
  })

  it.each(DOORS)('leads to Hard spending limit for “limit”, whose name has the word, and still to Monitoring for “metrics”, opened %s', (_door, toAddAShape) => {
    expect(leadsTo(enterList(), 'limit', toAddAShape).to?.id).toBe(c('abstract-budget-envelope'))
    expect(leadsTo(enterList(), 'metrics', toAddAShape).to?.id).toBe(c('monitoring'))
  })
})

const ofTheFive = (command: Command): boolean => MEASURES.map(c).includes(command.id)
/** Every other shape came before these five: the list as it was holds them all. */
const nothingCameAfter = (): boolean => false
const EVERYDAY = MEASURES.flatMap((shape) => (conceptById(shape)?.words ?? '').split(' ').filter((word) => word !== ''))
const ON_THE_WAY = [...new Set([...MEASURES.map(nameOf).flatMap(beginningsOf), ...EVERYDAY, ...hintTypingsOf(MEASURES)])]

/** The eight lists: each interface in AI factory and in Basic, opened for anything and then by “/”. */
const LISTS: ReadonlyArray<readonly [shell: Shell, state: ListState, afterTheKey: boolean]> = STATES.flatMap(([shell, state]) => DOORS.map(([, afterTheKey]) => [shell, state, afterTheKey] as const))
// ON THE WAY TO “counter”: the letters “coun” and “count” stand inside “account”, and Cloud account led for them in AI factory. The shape, whose name begins so, stands before it.
const COUNT = ['coun', 'count'].map((typed) => `${typed}: ${c('cloud-account')} -> ${c('counter')}`)
const NONE: readonly string[] = []
/** What is said of each of the eight lists, in the order of `LISTS`. */
const SAID_OF: readonly (readonly string[])[] = [COUNT, NONE, NONE, NONE, COUNT, COUNT, NONE, NONE]

describe('the list of commands with the five shapes for measures and limits', () => {
  it.each(LISTS.map((list, at) => [...list, at] as const))('leads with one of the five only where nothing led before, where its name was begun after “/” and a command led, and for the typings said (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey, at) => {
    expect(ledElsewhere(ON_THE_WAY, ofTheFive, shell, state, afterTheKey, nothingCameAfter).sort()).toEqual([...SAID_OF[at]].sort())
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has no table of who steps aside: a name that is begun leads before a shape that an everyday word or a hint finds (`searchLibrary`). So the
 * beginnings of the five names lead with their shapes, and “mea” with Metric, whose everyday word “measure” it begins. Each typing for which an older
 * shape led is named here, with that shape. No whole word of a hint of the five moves a shape that led.
 */
const MOVED_IN_THE_LIBRARY: Record<string, readonly string[]> = {
  'llm-gateway': ['ga'],
  'monitoring': ['met', 'metr', 'metri', 'metric'],
  'chief-of-staff': ['cou'],
  'cloudflare-ai-gateway': ['coun', 'count', 'rat', 'rate'],
  'human-in-the-loop': ['th'],
  'post-message': ['thr'],
  'slack': ['thre'],
  'wait': ['mea'],
}

describe('the Library with the five shapes for measures and limits', () => {
  const leads = (typed: string): string | undefined => {
    const found = searchLibrary(libraryEntries(), typed)
    return found.entries[found.best]?.id
  }

  it('leads with one of the five only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(ON_THE_WAY, (shape) => MEASURES.includes(shape), nothingCameAfter)).toEqual(MOVED_IN_THE_LIBRARY)
  })

  it('leads to each of the five for its whole name, and for each everyday word of its file', () => {
    for (const shape of MEASURES) {
      expect(leads(nameOf(shape)), shape).toBe(shape)
      for (const word of (conceptById(shape)?.words ?? '').split(' ').filter((one) => one !== '')) expect(leads(word), word).toBe(shape)
    }
  })

  it('leads to Hard spending limit for “limit”, whose name has the word, and still where it led for “metrics” and “dial”', () => {
    expect(['limit', 'metrics', 'dial'].map(leads)).toEqual(['abstract-budget-envelope', 'monitoring', undefined])
  })
})
