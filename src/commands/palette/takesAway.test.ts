// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { breakpointTitle } from '../../runDebug/words'
import { registerEveryCommand } from '../defs/everyCommand'
import { commandHint, commandMeta } from '../meta'
import { oldTitlesOf } from '../oldTitles'
import type { Command } from '../registry'
import { A_DEBUGGERS_WORDS, ALSO_ASKED, ALSO_SAID, ASKED_WHILE_TICKED } from './alsoSaid'
import type { PaletteItem } from './model'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * A COMMAND THAT TAKES SOMETHING AWAY LEADS ONLY WHERE WHAT WAS TYPED ASKS FOR IT (./order.ts), on the real registry: every command of
 * the app and of the five views, the example “Ticket to merged pull request” on the stage, in the states of ./tableStates.ts. What a debugger's words lead with
 * where a breakpoint stands, and one GENERATED case over every command whose title takes away, so that no word here is one the rule was written for. With it THE
 * TABLE OF A DEBUGGER'S WORDS (./alsoSaid.ts): what it may name, and a second generated case over every word of a debugger's seven commands at a stop.
 *
 * WHAT TAKES AWAY AND WHAT ASKS FOR IT ARE WRITTEN A SECOND TIME HERE, ON PURPOSE (`TAKES_AWAY`, `ASKS`): a guard that asked the rule's own readers would prove
 * nothing of them.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

const BREAKPOINT = 'debug.breakpoint'
const CLEAR_ALL = 'debug.breakpoints.clearAll'
const TO_BREAKPOINT = 'debug.toBreakpoint'
const BACK_TO_BREAKPOINT = 'debug.backToBreakpoint'

/** The first rows of the list for what was typed, by id. */
const ids = (typed: string, rows = 3): string[] => listed(offered(), typed).slice(0, rows).map((row) => row.command.id)
/** The first row of the list for what was typed. */
const first = (typed: string): PaletteItem => listed(offered(), typed)[0]

/** A title that takes something away: it begins Clear, Remove, Delete or Reset, or takes a thing out, away or off. */
const TAKES_AWAY = /^(?:clear|remove|delete|reset)\s|^(?:clear|remove|delete|reset)$|^take\s.*\b(?:out|away|off)\b/i
/** The words of taking away, with the three verbs of a command's own the lead ruled in: typed whole or begun, one of them asks for a command that takes away. */
const ASKS = ['clear', 'remove', 'delete', 'reset', 'take', 'erase', 'discard', 'trash', 'forget', 'empty', 'unset', 'unlink', 'detach', 'unmark', 'mend', 'clean', 'rewrite']

/** True for a command whose row says that it takes something away: not one that asks first (“…”), not one that a second press writes back (“Again:”). */
function takesAway(command: Command, title = command.title): boolean {
  return TAKES_AWAY.test(title) && !title.endsWith('…') && !(commandHint(command.id) ?? '').includes('Again:')
}

/** True where a word asks for a command of that title: it is or begins a word of taking away, or it is “off” and the title says “off”. */
const asks = (word: string, title: string): boolean => ASKS.some((verb) => verb.startsWith(word)) || (word === 'off' && /\boff\b/i.test(title))

/** The words of a text as a person types one: in small letters, the marks round each left out. */
const wordsOf = (text: string | undefined): string[] =>
  (text ?? '')
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((word) => word.length > 1)

/** Every word a command is found by beside its title: of its keywords, its second line, its group, its names and the titles it had. */
function ownWords(command: Command): string[] {
  return [...new Set([command.keywords, commandHint(command.id), command.group, ...(commandMeta(command.id)?.names ?? []), ...oldTitlesOf(command.id)].flatMap(wordsOf))]
}

describe('a debugger’s words where a breakpoint stands on the selected shape', () => {
  it.each(['SET', 'STOP'] as const)('in %s “debug” and “debugger” lead with no clear: the two clears are in the list, under the first row', (state) => {
    enter(state)
    for (const typed of ['debug', 'debugger']) {
      const found = ids(typed, 60)
      expect([BREAKPOINT, CLEAR_ALL], typed).not.toContain(found[0])
      expect(found, typed).toEqual(expect.arrayContaining([BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT]))
    }
  })

  it('with no run at a stop “debug” leads with the jump to the next breakpoint, which can run', () => {
    enter('SET')
    expect(first('debug')).toMatchObject({ command: { id: TO_BREAKPOINT }, enabled: true })
  })

  it('in Basic too: the first row is the jump to the next breakpoint, greyed, and Enter clears nothing', () => {
    enter('SET_BASIC')
    for (const typed of ['debug', 'debugger']) expect(first(typed), typed).toMatchObject({ command: { id: TO_BREAKPOINT }, enabled: false })
  })

  it('in Basic the first row is not handed to a command of the other interface that stands behind until its own word is typed: “breakpoint” leads with the jump, greyed, then the two that clear, then the way back to a breakpoint', () => {
    enter('SET_BASIC')
    expect(ids('breakpoint', 4)).toEqual([TO_BREAKPOINT, BREAKPOINT, CLEAR_ALL, BACK_TO_BREAKPOINT])
  })

  it.each([
    ['SET', 'edit.delete'],
    ['STOP', 'edit.delete'],
    // Basic's list does not read “remove” as Delete: the command that removes the start view leads there, greyed, as it did.
    ['SET_BASIC', 'view.startView.clear'],
  ] as const)('in %s a word of taking away leads with what it led with: “clear”, “cle”, “clear breakpoints”, “clear all breakpoints”, “remove”', (state, removes) => {
    enter(state)
    expect(ids('clear', 1)).toEqual([BREAKPOINT])
    expect(ids('cle', 1)).toEqual([BREAKPOINT])
    expect(ids('clear breakpoints')).toEqual([CLEAR_ALL])
    expect(ids('clear all breakpoints')).toEqual([CLEAR_ALL])
    expect(ids('remove', 1)).toEqual([removes])
  })
})

describe('every listed command whose title takes away, handed to the list able to run', () => {
  /** The breakpoint's command takes away only while a press would clear: it is handed over under that title too. */
  const whileItClears = breakpointTitle(1, true)

  /** The words of such commands that lead with them though the word asks for nothing and another command is found: each with its command. */
  function ledUnasked(): string[] {
    const commands = offered()
    const removals = commands.flatMap((command) => {
      const title = command.id === BREAKPOINT ? whileItClears : command.title
      return !command.hidden && takesAway(command, title) ? [{ ...command, title, enabled: () => true }] : []
    })
    // The list as a failure would otherwise hide it: a state in which the reader of titles finds next to nothing.
    expect(removals.length).toBeGreaterThan(8)
    return removals.flatMap((removal) => {
      const handed = commands.map((command) => (command.id === removal.id ? removal : command))
      return ownWords(removal).flatMap((word) => {
        const found = listed(handed, word)
        const leads = found[0]?.command.id === removal.id
        // The lone row: where every command found takes away there is none to go first.
        return leads && !asks(word, removal.title) && found.some((row) => !takesAway(row.command)) ? [`“${word}”: ${removal.id}`] : []
      })
    })
  }

  // Some five hundred lists a state on the whole registry: the time of a test is not the measure here.
  it.each(['B0', 'OBSERVE', 'BASIC'] as const)('in %s no word of its keywords, second line, group, names or old titles leads with it, unless the word is or begins a word of taking away', (state) => {
    enter(state)
    expect(ledUnasked()).toEqual([])
  }, 240_000)
})

describe('the table of a debugger’s words', () => {
  /** The seven commands of a debugger: the breakpoints' three, the watch window's two, the play button and the step. */
  const DEBUGGERS = [BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT, 'debug.watch', 'debug.watchAway', 'run.toggle', 'run.stepForward']

  it('names registered commands alone, says no wording twice, and none that is a wording of what a command is asked by or a word that is also said', () => {
    enter('B0')
    const registered = new Set(offered().map((command) => command.id))
    expect(A_DEBUGGERS_WORDS.flatMap((row) => row.means).filter((id) => !registered.has(id))).toEqual([])
    const wordings = A_DEBUGGERS_WORDS.flatMap((row) => row.said)
    expect(wordings.filter((wording, at) => wordings.indexOf(wording) !== at)).toEqual([])
    const saidElsewhere = new Set([ALSO_ASKED, ASKED_WHILE_TICKED, ALSO_SAID].flatMap((table) => Object.values(table).flat()).map((word) => word.toLowerCase()))
    expect(wordings.filter((wording) => saidElsewhere.has(wording))).toEqual([])
  })

  // Some hundred lists a state on the whole registry: the time of a test is not the measure here.
  it.each(['STOP', 'STOP_SEEN'] as const)('in %s no wording of the table and no word of the keywords and second lines of a debugger’s seven commands leads with a command that takes away and can run, unless it is or begins a word of taking away', (state) => {
    enter(state)
    const commands = offered()
    const sevens = commands.filter((command) => DEBUGGERS.includes(command.id)).flatMap((command) => [command.keywords, commandHint(command.id)].flatMap(wordsOf))
    const ledUnasked = [...new Set([...A_DEBUGGERS_WORDS.flatMap((row) => row.said), ...sevens])].flatMap((typed) => {
      const found = listed(commands, typed)
      const takes = found.length > 0 && found[0].enabled && takesAway(found[0].command)
      // The lone row: where every command found takes away there is none to go first.
      return takes && !typed.split(' ').some((word) => asks(word, found[0].command.title)) && found.some((row) => !takesAway(row.command)) ? [`“${typed}”: ${found[0].command.id}`] : []
    })
    expect(ledUnasked).toEqual([])
  }, 240_000)
})
