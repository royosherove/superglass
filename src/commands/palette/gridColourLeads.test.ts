// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { GRID_COLOUR_COMMAND, GRID_COLOUR_OFFERS } from '../../ui/canvas/gridStyleSaid'
import { registerEveryCommand } from '../defs/everyCommand'
import { fold } from '../fuzzy'
import { getCommand, isEnabled } from '../registry'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { listOpened } from './openedFor'
import { AS_LONG_AS_IT_TAKES, beginningsOf, leadsTo, typingsOf } from './packLeads'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * WHAT LED BEFORE THE COMMAND OF THE GRID'S COLOUR CAME STILL LEADS. Walked on the real registry: every beginning of its title (as it is written, with
 * the sign at its end, and as a person types it, without), of its later word alone, of its search words and of each word of its second line. The list
 * is made twice for each typing: as it is, and without the command, which is the list as it was before it came. A typing leads to its first row, or
 * to the first row that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * The command leads only where nothing led before: each such typing is named below.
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

const ofTheColour = (command: Command): boolean => command.id === GRID_COLOUR_COMMAND
const wordsOf = (sentence: string): string[] => fold(sentence).split(/[^a-z0-9]+/).filter((word) => word !== '')

/** Everything typed: made when a test runs, from the command as it is registered. */
function typed(): string[] {
  const command = getCommand(GRID_COLOUR_COMMAND)!
  const asTyped = wordsOf(command.title).join(' ')
  const alone = [command.keywords ?? '', GRID_COLOUR_OFFERS].flatMap(wordsOf)
  return [...new Set([...typingsOf([command.title, asTyped, ...(command.keywords ?? '').split(' ').map((word) => `grid ${word}`)]), ...alone.flatMap(beginningsOf)])]
}

const EVERY_LIST: readonly [Shell, ListState][] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]

/** The beginnings of `whole` from `from` on, as a person types on. */
const onTheWay = (from: string, whole: string): string[] => beginningsOf(whole).filter((typing) => typing.length >= from.length)

/** The sign at the end of the title, as a person may type it after the words: one character, by its number. */
const SIGN = String.fromCodePoint(8230)

/**
 * THE TYPINGS THAT LEAD WITH THE COMMAND: before it came each of them found NOTHING. The same in every list, opened by “/” or by any other door.
 * Its title from where no other command shares its letters, with and without its sign, and the same with the search word in the place of its last word.
 */
const NOTHING_LED: readonly string[] = [...onTheWay('grid co', 'grid colour'), `grid colour${SIGN}`, 'grid color']
/** For “grid co” alone the shape Azure Event Grid stood first of what was found before the command came; the command leads there as for the rest. */
const SAID = NOTHING_LED.map((typing) => `${typing}: ${typing === 'grid co' ? 'insert.concept.azure-event-grid' : 'nothing'} -> ${GRID_COLOUR_COMMAND}`)

/** The typings for which the list leads with another row than it led with before the command came, each with what led. */
function leadsElsewhere(toAddAShape: boolean): string[] {
  const now = offered()
  const before = now.filter((command) => !ofTheColour(command))
  return typed().flatMap((typing) => {
    const was = leadsTo(before, typing, toAddAShape).to?.id
    const leads = leadsTo(now, typing, toAddAShape).to?.id
    return was === leads ? [] : [`${typing}: ${was ?? 'nothing'} -> ${leads ?? 'nothing'}`]
  })
}

/** What each of these typings leads to in every list: what it led to before the command came. */
const STILL_LEADS: Record<string, string> = { gri: 'view.grid', grid: 'view.grid', 'grid c': 'view.canvas', usual: 'file.export.png' }

describe('the list of commands with the command of the grid’s colour', () => {
  it.each(EVERY_LIST)('leads with the command only where nothing led before, for the typings said, opened by “/” and by any other door (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    expect(isEnabled(getCommand(GRID_COLOUR_COMMAND)!)).toBe(true)
    for (const toAddAShape of [true, false]) expect(leadsElsewhere(toAddAShape).sort(), toAddAShape ? '/' : 'any other door').toEqual([...SAID].sort())
  }, AS_LONG_AS_IT_TAKES)

  it.each(EVERY_LIST)('leads with Show grid for “grid”, with the canvas properties for “grid c”, and with the command once “grid co” is typed (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    for (const [typing, leads] of Object.entries(STILL_LEADS)) expect(leadsTo(offered(), typing, false).to?.id, typing).toBe(leads)
    for (const typing of NOTHING_LED) expect(leadsTo(offered(), typing, false).to?.id, typing).toBe(GRID_COLOUR_COMMAND)
  }, AS_LONG_AS_IT_TAKES)

  it.each(EVERY_LIST)('lists the command for “grid” after Show grid, and every other row keeps its place among the others (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    const ids = (commands: readonly Command[]) => listed(commands, 'grid').map((row) => row.command.id)
    const rows = ids(offered())
    expect(rows[0]).toBe('view.grid')
    expect(rows).toContain(GRID_COLOUR_COMMAND)
    expect(rows.filter((id) => id !== GRID_COLOUR_COMMAND)).toEqual(ids(offered().filter((command) => !ofTheColour(command))))
  }, AS_LONG_AS_IT_TAKES)
})
