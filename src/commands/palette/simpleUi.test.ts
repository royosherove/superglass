// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { registerEveryCommand } from '../defs/everyCommand'
import type { ListState } from './firstRows'
import type { PaletteItem } from './model'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * The list of commands IN THE SIMPLE UI, on the real registry, in the states of ./firstRows.ts. There the list reads what is meant in Basic as it does in AI
 * factory (a new drawing of the simple UI opens in Basic), and a row that cannot run stands after the rows that can unless its own name says what was typed.
 * The classic UI's list is held by the table itself.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface outlives a test: every other file of the folder reads the classic UI's list.
afterEach(() => chooseShell('full'))

const S3 = 'insert.concept.aws-simple-storage-service'
const SAVED_VIEW_3 = 'view.saved.3'

/** The command rows for a typing, in a state of the table, with one of the two UIs in use. */
function rowsIn(shell: Shell, state: ListState, typed: string): PaletteItem[] {
  chooseShell(shell)
  enter(state)
  return listed(offered(), typed)
}

/** The first row as a case holds it: which command, and whether Enter runs it. */
const first = (rows: readonly PaletteItem[]) => [rows[0].command.id, rows[0].enabled]

describe('the list of commands in the simple UI', () => {
  it('answers “s3” in Basic as in AI factory: the service of AWS first, saying the word that found it', () => {
    const basic = rowsIn('lean', 'BASIC', 's3')
    expect([...first(basic), basic[0].also]).toEqual([S3, true, 'S3'])
    expect(first(rowsIn('lean', 'B0', 's3'))).toEqual([S3, true])
  })

  it('lists a row that cannot run after every row that can, where its own name does not say what was typed', () => {
    const rows = rowsIn('lean', 'BASIC', 's3')
    const waiting = rows.findIndex((row) => row.command.id === SAVED_VIEW_3)
    expect(waiting).toBeGreaterThan(0)
    expect(rows[waiting].enabled).toBe(false)
    expect(rows.slice(waiting).filter((row) => row.enabled)).toEqual([])
  })

  it.each(['delete', 'del'])('keeps Delete first for “%s” with nothing selected, greyed: Enter never runs the look-alike under it', (typed) => {
    expect(first(rowsIn('lean', 'BASIC', typed))).toEqual(['edit.delete', false])
    expect(first(rowsIn('lean', 'B0', typed))).toEqual(['edit.delete', false])
  })

  it('lists a command that belongs to AI factory after what can run in Basic, also where its name is typed whole', () => {
    const rows = rowsIn('lean', 'BASIC', 'teams')
    expect(first(rows)).toEqual(['insert.concept.teams', true])
    expect(rows.find((row) => row.command.id === 'factory.lens.teams')?.enabled).toBe(false)
  })

  it('is led by the same service in the classic UI’s Basic, whose saved view only has the letters', () => {
    expect(first(rowsIn('full', 'BASIC', 's3'))).toEqual(['insert.concept.aws-simple-storage-service', true])
  })
})
