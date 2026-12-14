// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { addHomeLoopBetween, HIDE_LOOP_PART } from '../../commands/defs/homeLoop'
import { doc, resetApp, ui } from '../../commands/defs/testkit'
import { getCommand } from '../../commands/registry'
import { homeLoopsOf } from '../../model/homeLoop'
import { buildContextMenu, menuLabel } from './contextMenu'
import type { MenuActionItem, MenuItem } from '../../ui/kit'
import { actions } from './menuTestkit'

/** The menu of a loop: two rows that hide its arch or its shadow, ticked and greyed as their commands are, and Delete. */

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
  it('has Hide the arch, Hide the shadow and, under a line, Delete as the command has it: nothing else', () => {
    expect(menu().map((item) => ('id' in item ? item.id : '-'))).toEqual([HIDE_LOOP_PART.arch, HIDE_LOOP_PART.shadow, '-', 'edit.delete'])
    expect(said()).toEqual([
      { label: 'Hide the arch', checked: false, disabled: false, description: undefined },
      { label: 'Hide the shadow', checked: false, disabled: false, description: undefined },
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

  it('Delete takes the picked loop away', () => {
    rows()[2].onSelect?.()
    expect(homeLoopsOf(doc())).toEqual([])
  })
})
