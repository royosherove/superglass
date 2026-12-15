// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { addHomeLoopBetween, HIDE_LOOP_PART } from '../../commands/defs/homeLoop'
import { PLAIN_SHAPE } from '../../commands/defs/homeLoopShape'
import { doc, resetApp, ui } from '../../commands/defs/testkit'
import { getCommand } from '../../commands/registry'
import { homeLoopsOf, homeLoopWide } from '../../model/homeLoop'
import { useDoc } from '../../store/docStore'
import { buildContextMenu, menuLabel } from './contextMenu'
import type { MenuActionItem, MenuItem } from '../../ui/kit'
import { actions } from './menuTestkit'

/** The menu of a loop: two rows that hide its arch or its shadow, ticked and greyed as their commands are, the row that puts it back to its plain shape, and Delete. */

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
const said = () => rows().map(({ label, checked, disabled, description }) => ({ label, checked, disabled, description }))

describe('the menu of a loop', () => {
  it('has Hide the arch, Hide the shadow, under a line Put back to its plain shape, grey with its reason on a loop that says no width, and, under a line, Delete as the command has it: nothing else', () => {
    expect(menu().map((item) => ('id' in item ? item.id : '-'))).toEqual([HIDE_LOOP_PART.arch, HIDE_LOOP_PART.shadow, '-', PLAIN_SHAPE, '-', 'edit.delete'])
    expect(said()).toEqual([
      { label: 'Hide the arch', checked: false, disabled: false, description: undefined },
      { label: 'Hide the shadow', checked: false, disabled: false, description: undefined },
      { label: 'Put back to its plain shape', checked: undefined, disabled: true, description: 'This loop has its plain shape already' },
      { label: getCommand('edit.delete')!.title, checked: undefined, disabled: false, description: undefined },
    ])
    expect(menuLabel({ type: 'loop', id: 'h' })).toBe('Loop menu')
  })

  it('a press on Hide the shadow ticks the row and greys the other with its reason; a press again shows the shadow', () => {
    rows()[1].onSelect?.()
    expect(homeLoopsOf(doc())[0].hidden).toBe('back')
    expect(said().slice(0, 2)).toEqual([
      { label: 'Hide the arch', checked: false, disabled: true, description: 'The shadow is hidden: a loop shows at least one of the two.' },
      { label: 'Hide the shadow', checked: true, disabled: false, description: undefined },
    ])
    rows()[1].onSelect?.()
    expect(homeLoopsOf(doc())[0].hidden).toBeUndefined()
  })

  it('a press on Put back to its plain shape puts a shaped loop back in one step, and the row is grey again', () => {
    const loop = ui().pickedHomeLoopId as string
    useDoc.getState().updateHomeLoop(loop, { wide: 0.2 })
    expect(said()[2]).toEqual({ label: 'Put back to its plain shape', checked: undefined, disabled: false, description: undefined })
    const before = useDoc.getState().past.length
    rows()[2].onSelect?.()
    expect([useDoc.getState().past.length, homeLoopWide(homeLoopsOf(doc())[0]), ui().pickedHomeLoopId]).toEqual([before + 1, undefined, loop])
    expect(said()[2].disabled).toBe(true)
  })

  it('Delete takes the picked loop away', () => {
    rows()[3].onSelect?.()
    expect(homeLoopsOf(doc())).toEqual([])
  })
})
