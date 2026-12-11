// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { CONCEPTS } from '../../model/defaults'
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
 * WHAT LED BEFORE THE PACK “OPEN FACTORY SPEC” CAME STILL LEADS. Walked on the real registry: every beginning of every word of each name and each label of the
 * pack's twelve shapes (builtin/open-factory), typed into the list of commands and into the Library. Where a shape of the pack leads, the list is made a second
 * time without the twelve, which is the list as it was before the pack came. A typing leads to its first row, or to the first row that can run where the first
 * is greyed; scattered letters alone lead to nothing.
 *
 * A shape of the pack leads where nothing led before, and where the tables below say so: for its whole name, for a label that no older shape has, and for the
 * few typings on the way to a name that are named there. Every other typing leads to what it led to.
 *
 * AFTER “/” A BEGUN NAME OF THE PACK LAYS THE FIRST SHAPE OF THE PACK'S OWN ORDER THAT BEGINS SO: “blueprint” is a Blueprint stage, not the shorter Blueprint end.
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

const PACK = 'open-factory-'
const c = (shape: string) => `insert.concept.${shape}`
const ofThePack = (command: Command): boolean => command.id.startsWith(c(PACK))

/** Every beginning of what is said, from its first letter to the whole, as a person types it: in small letters, with no blank at the end. */
const beginningsOf = (said: string): string[] => Array.from({ length: said.length }, (_, at) => said.slice(0, at + 1).trimEnd())
/** A name or a label whole, and each of its later words alone: “factory configuration” and “configuration”. */
const fromEachWord = (said: string): string[] => fold(said).split(' ').map((_, at, words) => words.slice(at).join(' '))
const SAID = CONCEPTS.filter((concept) => concept.id.startsWith(PACK)).flatMap((shape) => [shape.name, shape.label])
/** The pack's own name finds its shapes too: its beginnings are walked from its first word alone. */
const THE_PACKS_NAME = 'open factory spec'
const TYPED = [...new Set([...SAID.flatMap(fromEachWord), THE_PACKS_NAME].flatMap(beginningsOf))]

/** What a typing leads to: the first row, or the first row that can run where the first is greyed; nothing where only scattered letters found it. */
function leadsTo(commands: readonly Command[], typed: string, toAddAShape: boolean): { first?: Command; to?: Command } {
  const rows = listed(commands, typed, [], toAddAShape)
  const led = rows[0]?.enabled ? rows[0] : rows.find((row) => row.enabled)
  return { first: rows[0]?.command, to: led?.scattered ? undefined : led?.command }
}

/** The typings that lead to a shape of the pack where another row led before the pack came, each with what led. */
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
const BLUEPRINT_STAGE = `blueprint stage: view.background.blueprint -> ${c('open-factory-stage')}`
const BLUEPRINT_START = `blueprint start: file.patterns -> ${c('open-factory-start')}`
// A WHOLE LABEL THAT NO OLDER SHAPE HAS, with the shape that led by an everyday word or by a word of its name.
const WORKER = `worker: ${c('ephemeral-agent')} -> ${c('open-factory-worker')}`
const RUNNER = `runner: ${c('aws-app-runner')} -> ${c('open-factory-runner')}`
const BENCHMARK = `benchmark: ${c('strands-labs')} -> ${c('open-factory-benchmark')}`
// ON THE WAY TO A NAME: a service of AWS and a shape found by an everyday word stand a shelf behind a shape that stands behind.
const FORE = `fore: ${c('aws-forecast')} -> ${c('open-factory-foreman')}`
const FACTORY_AUT = ['factory aut', 'factory auto'].map((typed) => `${typed}: ${c('strands-factory')} -> ${c('open-factory-automation')}`)

/** What is said of each list opened by any door but “/”. In the classic UI's Basic “worker” led to nothing that can run. */
const SAID_OF: Record<string, readonly string[]> = {
  'full B0': [BLUEPRINT_STAGE, BLUEPRINT_START, WORKER, RUNNER, BENCHMARK, FORE, ...FACTORY_AUT],
  'full BASIC': [BLUEPRINT_STAGE, BLUEPRINT_START, RUNNER, BENCHMARK, FORE],
  'lean B0': [BLUEPRINT_STAGE, BLUEPRINT_START, WORKER, RUNNER, BENCHMARK, FORE, ...FACTORY_AUT],
  'lean BASIC': [BLUEPRINT_STAGE, BLUEPRINT_START, WORKER, RUNNER, BENCHMARK, FORE],
}
/** The same after “/”, where a name that was begun takes its row from a command: the two whole names do, and in the classic UI the typings on the way. */
const SAID_AFTER_THE_KEY: Record<string, readonly string[]> = {
  'full B0': [WORKER, RUNNER, BENCHMARK],
  'lean BASIC': [WORKER, RUNNER, BENCHMARK, FORE],
}

describe('the list of commands with the pack “Open Factory Spec”', () => {
  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['full', 'BASIC'],
    ['lean', 'B0'],
    ['lean', 'BASIC'],
  ])('opened by any door but “/”, leads with a shape of the pack only where nothing led before and for the typings said (the %s UI, %s)', (shell, state) => {
    expect(ledElsewhere(shell, state, false).sort()).toEqual([...SAID_OF[`${shell} ${state}`]].sort())
  }, AS_LONG_AS_IT_TAKES)

  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['lean', 'BASIC'],
  ])('opened by “/”, leads with a shape of the pack only where nothing led before, where its name was begun and a command led, and for the typings said (the %s UI, %s)', (shell, state) => {
    expect(ledElsewhere(shell, state, true).sort()).toEqual([...SAID_AFTER_THE_KEY[`${shell} ${state}`]].sort())
  }, AS_LONG_AS_IT_TAKES)

  it.each<[Shell, ListState]>([
    ['full', 'B0'],
    ['full', 'BASIC'],
    ['lean', 'B0'],
    ['lean', 'BASIC'],
  ])('opened by “/”, lays a Blueprint stage for “blueprint” and for each beginning of it from “bl”, and opened by any other door leads with what led (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    const now = offered()
    const before = now.filter((command) => !ofThePack(command))
    for (const typed of beginningsOf('blueprint').slice(1)) {
      expect(leadsTo(now, typed, true).to?.id, `/${typed}`).toBe(c('open-factory-stage'))
      expect(leadsTo(now, typed, false).to?.id, typed).toBe(leadsTo(before, typed, false).to?.id)
    }
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has no table of who steps aside: a name that is begun leads before a shape that an everyday word or a hint finds (`searchLibrary`). So the
 * beginnings of the pack's names lead with its shapes; each typing for which an older shape led is named here, with that shape.
 */
const IN_THE_LIBRARY: Record<string, readonly string[]> = {
  'storage': ['bl'],
  'kiro-vscode': ['for'],
  'trigger': ['star', 'start'],
  'ephemeral-agent': ['worke', 'worker'],
  'agent-console': ['runn'],
  'abstract-station-specify': ['sco'],
  'abstract-station-learn': ['scor', 'score'],
  'strands-labs': ['ben', 'benc', 'bench', 'benchm', 'benchma', 'benchmar', 'benchmark'],
  'webhook': ['webhook s'],
  'factory-engineer': ['factory w'],
  'repo': ['factory wo', 'factory wor', 'factory work'],
  'abstract-definition': ['factory co', 'factory con', 'factory a', 'factory r', 'factory ru', 'factory b'],
  'strands-factory': ['factory au', 'factory aut', 'factory auto', 'open fa', 'open fac', 'open fact', 'open facto', 'open factor', 'open factory'],
  'chief-of-staff': ['factory c', 'factory run'],
  'abstract-station-intake': ['factory be'],
  'opencode': ['open f'],
}

describe('the Library with the pack “Open Factory Spec”', () => {
  it('leads with a shape of the pack only where nothing led before and for the typings said, each with the older shape that led', () => {
    const now = libraryEntries()
    const before = now.filter((entry) => !entry.id.startsWith(PACK))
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
