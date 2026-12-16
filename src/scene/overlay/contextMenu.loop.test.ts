// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { addHomeLoopBetween, HIDE_LOOP_PART } from '../../commands/defs/homeLoop'
import { REVERSE_LOOP } from '../../commands/defs/homeLoopChange'
import { PLAIN_SHAPE } from '../../commands/defs/homeLoopShape'
import { HIDE_ROW, PLAIN_ROW, REVERSE_ROW } from '../../commands/defs/homeLoopWords'
import { doc, resetApp, ui } from '../../commands/defs/testkit'
import { getCommand } from '../../commands/registry'
import { homeLoopsOf, homeLoopWide } from '../../model/homeLoop'
import { homeLoopRefusalSays } from '../../ui/chrome/hints'
import { useDoc } from '../../store/docStore'
import { buildContextMenu, menuLabel } from './contextMenu'
import type { MenuActionItem, MenuItem } from '../../ui/kit'
import { actions, entry } from './menuTestkit'

/** The menu of a loop: the row that turns it round, two rows that hide its arch or its shadow, ticked and greyed as their commands are, the row that puts it back to its plain shape, and Delete. */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
  addHomeLoopBetween('a', 'b')
})

const AT = { x: 10, y: 10 }
const menu = (): MenuItem[] => buildContextMenu({ type: 'loop', id: ui().pickedHomeLoopId as string }, AT)
const rows = (): MenuActionItem[] => actions(menu())
const told = ({ label, checked, disabled, description }: MenuActionItem) => ({ label, checked, disabled, description })
const said = () => rows().map(told)
/** The row with these words, as the menu has it now. */
const row = (label: string): MenuActionItem => entry(menu(), label)
const DELETE = () => getCommand('edit.delete')!.title
const steps = () => useDoc.getState().past.length

describe('the menu of a loop', () => {
  it('has Reverse, under a line Hide the arch and Hide the shadow, under a line Put back to its plain shape, grey with its reason on a loop that says no width, and, under a line, Delete as the command has it: nothing else', () => {
    expect(menu().map((item) => ('id' in item ? item.id : '-'))).toEqual([REVERSE_LOOP, '-', HIDE_LOOP_PART.arch, HIDE_LOOP_PART.shadow, '-', PLAIN_SHAPE, '-', 'edit.delete'])
    expect([REVERSE_ROW, HIDE_ROW.arch, HIDE_ROW.shadow, PLAIN_ROW]).toEqual(['Reverse', 'Hide the arch', 'Hide the shadow', 'Put back to its plain shape'])
    expect(said()).toEqual([
      { label: 'Reverse', checked: undefined, disabled: false, description: undefined },
      { label: 'Hide the arch', checked: false, disabled: false, description: undefined },
      { label: 'Hide the shadow', checked: false, disabled: false, description: undefined },
      { label: 'Put back to its plain shape', checked: undefined, disabled: true, description: 'This loop has its plain shape already' },
      { label: DELETE(), checked: undefined, disabled: false, description: undefined },
    ])
    expect(menuLabel({ type: 'loop', id: 'h' })).toBe('Loop menu')
  })

  it('a press on Hide the shadow ticks the row and greys the other with its reason; a press again shows the shadow', () => {
    row(HIDE_ROW.shadow).onSelect?.()
    expect(homeLoopsOf(doc())[0].hidden).toBe('back')
    expect([row(HIDE_ROW.arch), row(HIDE_ROW.shadow)].map(told)).toEqual([
      { label: 'Hide the arch', checked: false, disabled: true, description: 'The shadow is hidden: a loop shows at least one of the two.' },
      { label: 'Hide the shadow', checked: true, disabled: false, description: undefined },
    ])
    row(HIDE_ROW.shadow).onSelect?.()
    expect(homeLoopsOf(doc())[0].hidden).toBeUndefined()
  })

  it('a press on Put back to its plain shape puts a shaped loop back in one step, and the row is grey again', () => {
    const loop = ui().pickedHomeLoopId as string
    useDoc.getState().updateHomeLoop(loop, { wide: 0.2 })
    expect(told(row(PLAIN_ROW))).toEqual({ label: 'Put back to its plain shape', checked: undefined, disabled: false, description: undefined })
    const before = steps()
    row(PLAIN_ROW).onSelect?.()
    expect([steps(), homeLoopWide(homeLoopsOf(doc())[0]), ui().pickedHomeLoopId]).toEqual([before + 1, undefined, loop])
    expect(row(PLAIN_ROW).disabled).toBe(true)
  })

  it('a press on Reverse turns the loop round in one step and leaves it picked; where a loop runs the other way already the row is grey and says so', () => {
    const loop = ui().pickedHomeLoopId as string
    const before = steps()
    row(REVERSE_ROW).onSelect?.()
    expect([steps(), homeLoopsOf(doc())[0].home, homeLoopsOf(doc())[0].end, ui().pickedHomeLoopId]).toEqual([before + 1, 'b', 'a', loop])
    useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
    expect(told(row(REVERSE_ROW))).toEqual({ label: 'Reverse', checked: undefined, disabled: true, description: homeLoopRefusalSays('taken', 'Client', 'Route') })
  })

  it('Delete takes the picked loop away', () => {
    row(DELETE()).onSelect?.()
    expect(homeLoopsOf(doc())).toEqual([])
  })
})
