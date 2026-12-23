// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { GRID_STYLES } from '../../model/choices'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { GRID_STYLE, GRID_STYLE_DRAWS, gridStyleCommand } from '../../ui/canvas/gridStyleSaid'
import { registerEveryCommand } from '../defs/everyCommand'
import { fold } from '../fuzzy'
import { getCommand } from '../registry'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { listOpened } from './openedFor'
import { AS_LONG_AS_IT_TAKES, beginningsOf, leadsTo, typingsOf } from './packLeads'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * WHAT LED BEFORE THE COMMANDS OF THE GRID'S STYLES CAME STILL LEADS. Walked on the real registry: every beginning of each title (as it is written, with
 * its colon, and as a person types it, without), of each of its later words alone, of the words “Grid style”, of each search word and of each word of
 * a second line. The list is made twice for each typing: as it is, and without the three commands, which is the list as it was before they came. A typing
 * leads to its first row, or to the first row that can run where the first is greyed; scattered letters alone lead to nothing.
 *
 * A style of the grid leads only where nothing led before: each such typing is named below. “grid” is Show grid, and so are “grid dots” and “grid lines”.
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

const [LINES, DOTS, SCANLINES] = GRID_STYLES.map(gridStyleCommand)
const STYLES: ReadonlySet<string> = new Set([LINES, DOTS, SCANLINES])
const ofAStyle = (command: Command): boolean => STYLES.has(command.id)
const said = (read: (command: Command) => string): string[] => [...STYLES].map((id) => read(getCommand(id)!))
const wordsOf = (sentence: string): string[] => fold(sentence).split(/[^a-z0-9]+/).filter((word) => word !== '')

/** Everything typed: made when a test runs, from the commands as they are registered. */
function typed(): string[] {
  const titles = said((command) => command.title)
  const alone = [...said((command) => command.keywords ?? ''), ...Object.values(GRID_STYLE_DRAWS)].flatMap(wordsOf)
  return [...new Set([...typingsOf([...titles, ...titles.map((title) => title.replace(':', '')), GRID_STYLE]), ...alone.flatMap(beginningsOf)])]
}

const EVERY_LIST: readonly [Shell, ListState][] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]

/** The beginnings of `whole` from `from` on, as a person types on. */
const onTheWay = (from: string, whole: string): string[] => beginningsOf(whole).filter((typing) => typing.length >= from.length)

/**
 * THE TYPINGS THAT LEAD WITH A STYLE OF THE GRID, under the command that leads: before the three came each of them found NOTHING. The same in every
 * list, opened by “/” or by any other door. A title typed with its colon; the word that only the scanlines have, from where no shape and no command
 * shares its letters; “grid style”, where the shortest of the three titles leads; and the one word of a second line that nothing else says.
 */
const NOTHING_LED: Record<string, readonly string[]> = {
  [LINES]: onTheWay('grid: l', 'grid: lines'),
  [DOTS]: ['grid:', ...onTheWay('grid: d', 'grid: dots'), ...onTheWay('grid sty', 'grid style'), ...onTheWay('wou', 'would')],
  [SCANLINES]: [...onTheWay('grid: s', 'grid: scanlines'), ...onTheWay('grid sc', 'grid scanlines'), ...onTheWay('scanl', 'scanlines')],
}
const SAID = Object.entries(NOTHING_LED).flatMap(([command, typings]) => typings.map((typing) => `${typing}: nothing -> ${command}`))

/** The typings for which the list leads with another row than it led with before the three commands came, each with what led. */
function leadsElsewhere(toAddAShape: boolean): string[] {
  const now = offered()
  const before = now.filter((command) => !ofAStyle(command))
  return typed().flatMap((typing) => {
    const was = leadsTo(before, typing, toAddAShape).to?.id
    const leads = leadsTo(now, typing, toAddAShape).to?.id
    return was === leads ? [] : [`${typing}: ${was ?? 'nothing'} -> ${leads ?? 'nothing'}`]
  })
}

/** What each of these typings leads to in every list: what it led to before the three came. */
const STILL_LEADS: Record<string, string> = { grid: 'view.grid', 'grid dots': 'view.grid', 'grid lines': 'view.grid', lines: 'view.grid', dots: 'insert.concept.openai-dots' }
/** The one word that is the family's own, with and without its last letter and after “grid”. */
const OWN_WORD_LEADS = ['scanlines', 'scanline', 'grid scanlines']

describe('the list of commands with the commands of the grid’s styles', () => {
  it.each(EVERY_LIST)('leads with a style of the grid only where nothing led before, for the typings said, opened by “/” and by any other door (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    for (const toAddAShape of [true, false]) expect(leadsElsewhere(toAddAShape).sort(), toAddAShape ? '/' : 'any other door').toEqual([...SAID].sort())
  }, AS_LONG_AS_IT_TAKES)

  it.each(EVERY_LIST)('leads with Show grid for “grid”, “grid dots”, “grid lines” and “lines”, and with a shape for “dots” (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    for (const [typing, leads] of Object.entries(STILL_LEADS)) expect(leadsTo(offered(), typing, false).to?.id, typing).toBe(leads)
  }, AS_LONG_AS_IT_TAKES)

  it.each(EVERY_LIST)('lists the three under Show grid for “grid”, and every other row keeps its place among the others (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    const ids = (commands: readonly Command[]) => listed(commands, 'grid').map((row) => row.command.id)
    const rows = ids(offered())
    expect(rows[0]).toBe('view.grid')
    expect(rows.filter((id) => STYLES.has(id)).sort()).toEqual([...STYLES].sort())
    expect(rows.filter((id) => !STYLES.has(id))).toEqual(ids(offered().filter((command) => !ofAStyle(command))))
  }, AS_LONG_AS_IT_TAKES)

  it.each(EVERY_LIST)('leads with “Grid: scanlines” once its own word is typed (the %s UI, %s)', (shell, state) => {
    chooseShell(shell)
    enter(state)
    for (const typing of OWN_WORD_LEADS) expect(leadsTo(offered(), typing, false).to?.id, typing).toBe(SCANLINES)
  }, AS_LONG_AS_IT_TAKES)
})
