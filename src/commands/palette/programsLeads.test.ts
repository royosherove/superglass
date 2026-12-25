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
 * WHAT LED BEFORE THE PACK “FILES AND PROGRAMS” CAME STILL LEADS, BUT FOR THE WHOLE NAMES OF ITS TEN SHAPES. Every beginning of their names, their everyday
 * words and every beginning of every word of their hints, typed into the list of commands and into the Library. Walked on the real registry, in the classic
 * and the simple UI, in AI factory and in Basic, with the list opened for anything and by “/” to add a shape. A typing leads to its first row, or to the
 * first row that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * A whole name leads to its shape after “/”. Opened for anything, a command that led for the words of that name keeps its row and the shape stands right under it.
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
const mine = (part: string) => `programs-${part}`
const PROGRAMS: readonly string[] = ['script', 'system-service', 'config-file', 'data-file', 'log-file', 'terminal-session', 'cli-tool', 'process', 'timer', 'environment-variable'].map(mine)
const nameOf = (shape: string): string => conceptById(shape)!.name.toLowerCase()
/** The command that led for a whole name before its shape came, in AI factory and in Basic; none where nothing led or an older shape led. */
const COMMAND_KEEPS: readonly [shape: string, inAiFactory: string | undefined, inBasic: string | undefined][] = [
  [mine('script'), 'agent.liveEvents', 'agent.liveEvents'],
  [mine('system-service'), undefined, undefined],
  [mine('config-file'), undefined, undefined],
  [mine('data-file'), 'file.export.json', 'file.export.json'],
  [mine('log-file'), 'insert.artwork', 'insert.artwork'],
  [mine('terminal-session'), undefined, undefined],
  [mine('cli-tool'), undefined, undefined],
  [mine('process'), undefined, 'flow.counters'],
  [mine('timer'), undefined, undefined],
  [mine('environment-variable'), undefined, undefined],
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
/** The everyday words that a shape of the pack says and that found no row before it came: each leads to its shape. */
const OWN_WORDS: readonly [word: string, shape: string][] = [
  ['bash', mine('script')],
  ['zsh', mine('script')],
  ['systemd', mine('system-service')],
  ['toml', mine('config-file')],
  ['csv', mine('data-file')],
  ['tmux', mine('terminal-session')],
  ['pid', mine('process')],
]
/** The words near the names of the ten that led to an older row in every list: each leads there still. */
const STILL_LEADS: Readonly<Record<string, string>> = {
  cron: c('schedule'),
  shell: c('strands-shell'),
  env: c('dev-environment'),
  cli: c('kiro-cli'),
  // The whole word is the name of the shape Terminal of the pack "Text blocks", which came later and leads for it; what begins the word leads where it led.
  termina: c('terminal-agent'),
  service: c('service'),
  session: c('agent-session'),
  'command line': c('aws-command-line-interface'),
  yaml: 'definition.save',
  file: c('file-change'),
  log: c('audit-log'),
  background: 'view.background.paper',
}

describe.each(STATES)('the list of commands of the %s UI in the state %s, with the pack “Files and programs”', (shell, state) => {
  const enterList = () => {
    chooseShell(shell)
    enter(state)
    return offered()
  }
  // The classic UI's list of Basic finds a shape by its name and not by the everyday words of its file.
  const readsEverydayWords = !(shell === 'full' && state === 'BASIC')

  it('leads to each of the ten for its whole name, opened to add a shape', () => {
    for (const shape of PROGRAMS) expect(leadsTo(enterList(), nameOf(shape), true).to?.id, shape).toBe(c(shape))
  })

  it('opened for anything, keeps the command that led for a whole name, with the shape right under it, and leads to the shape where no command led', () => {
    for (const [shape, inAiFactory, inBasic] of COMMAND_KEEPS) {
      const keeps = state === 'BASIC' ? inBasic : inAiFactory
      const rows = listed(enterList(), nameOf(shape), [], false).map((row) => row.command.id)
      expect(rows.slice(0, keeps === undefined ? 1 : 2), shape).toEqual(keeps === undefined ? [c(shape)] : [keeps, c(shape)])
    }
  })

  it.each(DOORS)('puts Tool or MCP server, which led for “cli tool”, right under CLI tool, opened %s', (_door, toAddAShape) => {
    expect(listed(enterList(), 'cli tool', [], toAddAShape).slice(0, 2).map((row) => row.command.id)).toEqual([c(mine('cli-tool')), c('mcp-server')])
  })

  it.each(DOORS)('leads to a shape of the pack for an everyday word of its own where the list reads such words, opened %s', (_door, toAddAShape) => {
    for (const [word, shape] of OWN_WORDS) expect(leadsTo(enterList(), word, toAddAShape).to?.id, word).toBe(readsEverydayWords ? c(shape) : undefined)
  })

  it.each(DOORS)('still leads where it led for the words near the names of the ten, “cron”, “shell”, “env” and “cli” among them, opened %s', (_door, toAddAShape) => {
    for (const [word, row] of Object.entries(STILL_LEADS)) expect(leadsTo(enterList(), word, toAddAShape).to?.id, word).toBe(row)
  })

  it.each(DOORS)('lists System service right under Always-on agent, which leads for “daemon”, where the list reads everyday words, opened %s', (_door, toAddAShape) => {
    const rows = listed(enterList(), 'daemon', [], toAddAShape).map((row) => row.command.id)
    if (readsEverydayWords) expect(rows.slice(0, 2)).toEqual([c('always-on-agent'), c(mine('system-service'))])
    else expect(rows).not.toContain(c(mine('system-service')))
  })
})

const ofTheTen = (command: Command): boolean => PROGRAMS.map(c).includes(command.id)
/** Every other shape came before these ten: the list as it was holds them all. */
const nothingCameAfter = (): boolean => false
const EVERYDAY = PROGRAMS.flatMap((shape) => (conceptById(shape)?.words ?? '').split(' ').filter((word) => word !== ''))
const ON_THE_WAY = [...new Set([...PROGRAMS.map(nameOf).flatMap(beginningsOf), ...EVERYDAY, ...hintTypingsOf(PROGRAMS)])]

/** The eight lists: each interface in AI factory and in Basic, opened for anything and then by “/”. */
const LISTS: ReadonlyArray<readonly [shell: Shell, state: ListState, afterTheKey: boolean]> = STATES.flatMap(([shell, state]) => DOORS.map(([, afterTheKey]) => [shell, state, afterTheKey] as const))
const moved = (typed: string, was: string, shape: string): string => `${typed}: ${c(was)} -> ${c(mine(shape))}`
// FOUR WHOLE NAMES LEAD WITH THEIR SHAPE WHERE AN OLDER SHAPE LED: “system service”, “cli tool”, “process” and “timer”.
const SYSTEM_SERVICE = moved('system service', 'c4-software-system', 'system-service')
const SYSTEM_SERVICE_IN_CLASSIC_BASIC = moved('system service', 'aws-fault-injection-service', 'system-service')
const CLI_TOOL = moved('cli tool', 'mcp-server', 'cli-tool')
const PROCESS = moved('process', 'agent-loop', 'process')
const TIMER = moved('timer', 'schedule', 'timer')
const IN_AI_FACTORY = [SYSTEM_SERVICE, CLI_TOOL, PROCESS, TIMER]
const IN_CLASSIC_BASIC = [SYSTEM_SERVICE_IN_CLASSIC_BASIC, CLI_TOOL]
const IN_SIMPLE_BASIC = [SYSTEM_SERVICE, CLI_TOOL, TIMER]
/** What is said of each of the eight lists, in the order of `LISTS`. */
const SAID_OF: readonly (readonly string[])[] = [IN_AI_FACTORY, IN_AI_FACTORY, IN_CLASSIC_BASIC, IN_CLASSIC_BASIC, IN_AI_FACTORY, IN_AI_FACTORY, IN_SIMPLE_BASIC, IN_SIMPLE_BASIC]

describe('the list of commands with the pack “Files and programs”', () => {
  it.each(LISTS.map((list, at) => [...list, at] as const))('leads with one of the ten only where nothing led before, where its name was begun after “/” and a command led, and for the whole names said (the %s UI, %s, opened by “/”: %s)', (shell, state, afterTheKey, at) => {
    expect(ledElsewhere(ON_THE_WAY, ofTheTen, shell, state, afterTheKey, nothingCameAfter).sort()).toEqual([...SAID_OF[at]].sort())
  }, AS_LONG_AS_IT_TAKES)
})

/*
 * THE LIBRARY has no table of who steps aside: a name that is begun leads before a shape that an everyday word or a hint finds (`searchLibrary`), and a
 * general shape before a shape that names a product. So the beginnings of the ten names lead with their shapes. Each typing for which an older shape led
 * is named here, with that shape. A word that the name of an older shape says whole stays with that shape: “log”, “environment”.
 */
const MOVED_IN_THE_LIBRARY: Record<string, readonly string[]> = {
  'short-term-memory': ['scr'],
  'kiro-headless': ['scri', 'scrip', 'script'],
  'c4-software-system': ['system se', 'system ser', 'system serv', 'system servi', 'system servic', 'system service'],
  'open-factory-configuration': ['conf', 'confi', 'config'],
  'c4-database': ['data f', 'data fi', 'data fil', 'data file'],
  'identity': ['log f'],
  'terminal-agent': ['terminal s', 'cli t'],
  'mcp-server': ['cli to', 'cli too', 'cli tool'],
  'step': ['proc', 'proce', 'proces', 'process'],
  'new-ticket': ['ti'],
  'schedule': ['tim', 'time', 'timer'],
  'dev-environment': ['env', 'envi', 'envir', 'enviro', 'environ', 'environm', 'environme', 'environmen'],
  'computer': ['environment v'],
  'cloudflare-dns': ['records'],
  'cloudflare-kv': ['val', 'valu', 'value'],
}

describe('the Library with the pack “Files and programs”', () => {
  const leads = (typed: string): string | undefined => {
    const found = searchLibrary(libraryEntries(), typed)
    return found.entries[found.best]?.id
  }

  it('leads with one of the ten only where nothing led before and for the typings said, each with the older shape that led', () => {
    expect(ledInTheLibrary(ON_THE_WAY, (shape) => PROGRAMS.includes(shape), nothingCameAfter)).toEqual(MOVED_IN_THE_LIBRARY)
  })

  it('leads to each of the ten for its whole name, and for each everyday word of its own', () => {
    for (const shape of PROGRAMS) expect(leads(nameOf(shape)), shape).toBe(shape)
    for (const [word, shape] of [...OWN_WORDS, ['yaml', mine('config-file')]]) expect(leads(word), word).toBe(shape)
  })

  // “terminal” typed whole is the name of the shape Terminal of the pack "Text blocks", which came later and leads for it: the letters before its last are asked here.
  it('still leads where it led for “cron”, “shell”, “daemon”, “cli”, “termina”, “service”, “session”, “tool”, “file” and “data”', () => {
    const typed = ['cron', 'shell', 'daemon', 'cli', 'termina', 'service', 'session', 'tool', 'file', 'data']
    expect(typed.map(leads)).toEqual(['schedule', 'strands-shell', 'always-on-agent', 'client', 'terminal-agent', 'service', 'agent-session', 'tool-call', 'file-change', 'database'])
  })
})
