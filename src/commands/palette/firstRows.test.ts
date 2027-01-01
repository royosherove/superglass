// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { conceptById } from '../../model/defaults'
import { registerEveryCommand } from '../defs/everyCommand'
import { getCommand } from '../registry'
import { A_DEBUGGERS_WORDS, ALSO_ASKED, ALSO_SAID, ASKED_IN_BASIC_TOO, ASKED_WHILE_TICKED } from './alsoSaid'
import { A_NAME_BEFORE_A_DESCRIPTION, FIRST_ROWS } from './firstRows'
import type { FirstRows, ListState } from './firstRows'
import type { PaletteItem } from './model'
import { STEPS_ASIDE, THE_ROW_UNDER_IT } from './stepsAside'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * THE TABLE (./firstRows.ts) on the real registry: every command of the app and of the five views, the example
 * “Ticket to merged pull request” on the stage, each row in its state. One test a row, named by what is typed.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

/** The command rows of the list for a row of the table, in the state that was entered. */
function listFor(row: FirstRows): PaletteItem[] {
  return listed(offered(), row.typed, row.usedLast)
}

/** A row of the list as a failure says it: the id, the title a person reads, and whether it is greyed. */
const said = (found: PaletteItem) => `${found.command.id} “${found.command.title}”${found.enabled ? '' : ' (greyed)'}`

// Shown with `--silent=false` (a passing test's prints are hidden): the seat's walk holds the count against the page's.
afterAll(() => {
  enter('B0')
  console.info(`The list of commands lists ${offered().filter((command) => !command.hidden).length} commands in AI factory; ${FIRST_ROWS.length} rows of the table were read.`)
})

describe('the table of what is typed and what must come first', () => {
  it.each(FIRST_ROWS)('“$typed” in $state: $rule', (row) => {
    // The state first: a command of one interface alone is registered only while that interface is in use.
    enter(row.state)
    // A row is never passed over: one that names a command the registry has not got is red.
    expect([...row.first, ...(row.listed ?? [])].filter((id) => !getCommand(id)), 'not registered').toEqual([])
    const list = listFor(row)
    const ids = list.map((found) => found.command.id)
    const found = list.slice(0, Math.max(5, row.first.length)).map(said).join(' | ')
    expect(ids.slice(0, row.first.length), found).toEqual(row.first)
    if (row.whole) expect(ids, found).toHaveLength(row.first.length)
    const greyed = list.slice(0, row.first.length).flatMap((first) => (first.enabled ? [] : [first.command.id]))
    expect(greyed, found).toEqual(row.greyed ?? [])
    for (const id of row.listed ?? []) expect(ids, id).toContain(id)
  })

  it('says each typing once in each state', () => {
    const keys = FIRST_ROWS.map((row) => `${row.typed} | ${row.state} | ${(row.usedLast ?? []).join()}`)
    expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([])
  })

  it('holds every pair of ./stepsAside.ts: a row where the command it names leads and the one that stepped aside is second', () => {
    // A pair for the row under it names no command: a row of one of its wordings holds it, the command that steps aside under the first row: second, or
    // with none between but commands that step aside for the row under it as well (several that came one after another).
    // A pair that holds under rows that wait is held by the rows that can run: the greyed rows above them keep their places.
    // Where a row of the table says that a shape stands first by its name alone, a pair is held by the rows after that shape.
    const nameHasIt = (id: string, typed: string) => conceptById(id.replace('insert.concept.', ''))?.name.toLowerCase().split(' ').includes(typed) === true
    const asked = (pair: (typeof STEPS_ASIDE)[number], row: FirstRows) =>
      row.first.filter((id) => !(pair.underRowsThatWait && row.greyed?.includes(id)) && !(row.rule === A_NAME_BEFORE_A_DESCRIPTION && nameHasIt(id, row.typed)))
    const leads = (pair: (typeof STEPS_ASIDE)[number], row: FirstRows) => (pair.for === THE_ROW_UNDER_IT ? pair.upTo?.includes(row.typed) === true : asked(pair, row)[0] === pair.for)
    const late = (id: string) => STEPS_ASIDE.some((pair) => pair.for === THE_ROW_UNDER_IT && pair.aside === id)
    const under = (pair: (typeof STEPS_ASIDE)[number], row: FirstRows) => asked(pair, row)[1] === pair.aside || (pair.for === THE_ROW_UNDER_IT && row.first.indexOf(pair.aside) > 1 && row.first.slice(1, row.first.indexOf(pair.aside)).every(late))
    const held = (pair: (typeof STEPS_ASIDE)[number]) => FIRST_ROWS.some((row) => under(pair, row) && leads(pair, row))
    expect(STEPS_ASIDE.filter((pair) => !held(pair)).map((pair) => `${pair.aside} for ${pair.for}`)).toEqual([])
  })

  it('says every word of ./alsoSaid.ts, and everything a person asks for by it, in each of the five views', () => {
    const views: readonly ListState[] = ['B0', 'SIM', 'STORY', 'OBSERVE', 'BOTTLENECK']
    const words = [...Object.values(ALSO_SAID), ...Object.values(ALSO_ASKED)].flat().map((word) => word.toLowerCase())
    const missing = views.flatMap((state) => words.filter((typed) => !FIRST_ROWS.some((row) => row.typed === typed && row.state === state)).map((typed) => `${typed} | ${state}`))
    expect(missing).toEqual([])
  })

  it('says every wording of a debugger’s words where a run stands at a stop and where nothing is debugged', () => {
    const states: readonly ListState[] = ['STOP', 'B0']
    const wordings = A_DEBUGGERS_WORDS.flatMap((row) => row.said)
    const missing = states.flatMap((state) => wordings.filter((typed) => !FIRST_ROWS.some((row) => row.typed === typed && row.state === state)).map((typed) => `${typed} | ${state}`))
    expect(missing).toEqual([])
  })

  it('says every wording that counts only while its command is ticked twice: in a state where it leads with the command, and in one where the command is not its first row', () => {
    const rows = (typed: string) => FIRST_ROWS.filter((row) => row.typed === typed)
    const leads = (typed: string, command: string) => rows(typed).some((row) => row.first[0] === command)
    const doesNot = (typed: string, command: string) => rows(typed).some((row) => !row.first.includes(command) && (row.whole === true || row.first.length > 0))
    expect(Object.entries(ASKED_WHILE_TICKED).flatMap(([command, wordings]) => wordings.filter((typed) => !leads(typed, command) || !doesNot(typed, command)))).toEqual([])
    // No wording stands in both tables for one command: it would count whether or not the command is ticked.
    expect(Object.entries(ASKED_WHILE_TICKED).flatMap(([command, wordings]) => wordings.filter((typed) => (ALSO_ASKED[command] ?? []).includes(typed)))).toEqual([])
  })

  it('names, among the wordings that count in Basic too, only wordings of ./alsoSaid.ts, each with its row in BASIC', () => {
    const asked = Object.values(ALSO_ASKED).flat()
    const held = (typed: string) => asked.includes(typed) && FIRST_ROWS.some((row) => row.typed === typed && row.state === 'BASIC')
    expect(ASKED_IN_BASIC_TOO.filter((typed) => !held(typed))).toEqual([])
  })
})
