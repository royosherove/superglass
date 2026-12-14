// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { registerEveryCommand } from '../defs/everyCommand'
import type { ListState } from './firstRows'
import { leadsTo } from './packLeads'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * WHAT LED BEFORE THE SHAPE “Table” CAME STILL LEADS, on the real registry: in the classic and the simple UI, in AI factory and in Basic, in the list
 * opened for anything and in the list opened by “/” to add a shape. The shape leads for its own name from the fourth letter on.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface outlives a test: every other file of the folder reads the classic UI's list.
afterEach(() => chooseShell('full'))

const TABLE = 'insert.concept.table'
const LISTS: readonly [Shell, ListState][] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]
const DOORS: readonly [door: string, toAddAShape: boolean][] = [
  ['for anything', false],
  ['to add a shape', true],
]

describe.each(LISTS)('the list of commands of the %s UI in the state %s, with the shape Table in the catalogue', (shell, state) => {
  const enterList = () => {
    chooseShell(shell)
    enter(state)
    return offered()
  }

  it.each(DOORS)('keeps Task item first for “ta”, and Table right under it, opened %s', (_door, toAddAShape) => {
    const rows = listed(enterList(), 'ta', [], toAddAShape)
    expect(rows.slice(0, 2).map((row) => row.command.id)).toEqual(['insert.concept.task-item', TABLE])
  })

  it.each(DOORS)('leads to Table for “tabl” and “table”, opened %s', (_door, toAddAShape) => {
    for (const typed of ['tabl', 'table']) expect(leadsTo(enterList(), typed, toAddAShape).to?.id, typed).toBe(TABLE)
  })

  it('keeps New tab leading for “tab” where the list was opened for anything', () => {
    expect(leadsTo(enterList(), 'tab', false).to?.id).toBe('tabs.new')
  })
})
