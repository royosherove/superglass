// @vitest-environment jsdom
import { isValidElement } from 'react'
import type { ReactElement } from 'react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { addHomeLoopBetween, HIDE_LOOP_PART } from '../../commands/defs/homeLoop'
import { LOOP_COLOURS, REVERSE_LOOP } from '../../commands/defs/homeLoopChange'
import { ADD_POINT, PLAIN_SHAPE } from '../../commands/defs/homeLoopShape'
import { ADD_POINT_ROW, COLOUR_ROW, HIDE_ROW, PLAIN_ROW, REVERSE_ROW, TEXT_ROW } from '../../commands/defs/homeLoopWords'
import { doc, resetApp, ui } from '../../commands/defs/testkit'
import { getCommand } from '../../commands/registry'
import { RENAME } from '../../commands/renameId'
import { homeLoopBends, homeLoopsOf, homeLoopWide } from '../../model/homeLoop'
import { homeLoopRefusalSays } from '../../ui/chrome/hints'
import { useDoc } from '../../store/docStore'
import { buildContextMenu, menuLabel } from './contextMenu'
import { Chip } from '../../ui/kit'
import type { MenuActionItem, MenuItem } from '../../ui/kit'
import { actions, entry } from './menuTestkit'

/** The menu of a loop: the row that opens its text, the row that opens its six colours, the row that turns it round, two rows that hide its arch or its shadow, ticked and greyed as their commands are, the row that adds a point, the row that puts it back to its plain shape, and Delete. */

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
  it('has eight rows: Text, Colour and Reverse, under a line Hide the arch and Hide the shadow, under a line Add a point and Put back to its plain shape, grey with its reason on a loop that says no width, and, under a line, Delete as the command has it: nothing else', () => {
    expect(menu().map((item) => ('id' in item ? item.id : '-'))).toEqual([RENAME, 'loopColour', REVERSE_LOOP, '-', HIDE_LOOP_PART.arch, HIDE_LOOP_PART.shadow, '-', ADD_POINT, PLAIN_SHAPE, '-', 'edit.delete'])
    expect([TEXT_ROW, COLOUR_ROW, REVERSE_ROW, HIDE_ROW.arch, HIDE_ROW.shadow, ADD_POINT_ROW, PLAIN_ROW]).toEqual(['Text', 'Colour', 'Reverse', 'Hide the arch', 'Hide the shadow', 'Add a point', 'Put back to its plain shape'])
    expect(said()).toEqual([
      { label: 'Text', checked: undefined, disabled: false, description: undefined },
      { label: 'Colour', checked: undefined, disabled: false, description: undefined },
      { label: 'Reverse', checked: undefined, disabled: false, description: undefined },
      { label: 'Hide the arch', checked: false, disabled: false, description: undefined },
      { label: 'Hide the shadow', checked: false, disabled: false, description: undefined },
      { label: 'Add a point', checked: undefined, disabled: false, description: undefined },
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

  it('a press on Text opens the field that types the text of the loop on its way out, as Enter does, and changes nothing of the drawing', () => {
    const [id, before] = [ui().pickedHomeLoopId as string, steps()]
    expect(ui().editing).toBeNull()
    row(TEXT_ROW).onSelect?.()
    expect([ui().editing, steps() - before, ui().pickedHomeLoopId]).toEqual([{ type: 'loop', id, trip: 'out' }, 0, id])
  })

  it('a press on Add a point lays a point on the way out of the loop in one step and leaves the loop picked; in the 3D view the row is grey and says why', () => {
    const [id, before] = [ui().pickedHomeLoopId as string, steps()]
    row(ADD_POINT_ROW).onSelect?.()
    const loop = homeLoopsOf(doc()).find((one) => one.id === id)!
    expect([homeLoopBends(loop, 'out').length, homeLoopBends(loop, 'back').length, steps() - before, ui().pickedHomeLoopId]).toEqual([1, 0, 1, id])
    ui().setViewMode('3d')
    expect(told(row(ADD_POINT_ROW))).toEqual({ label: 'Add a point', checked: undefined, disabled: true, description: 'Bend a loop in the 2D view' })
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

  it('Colour opens the six colours of loops, each a command under its name alone with a sample of its colour, the colour of the loop ticked; a press gives the loop that colour in one step and ticks its row', () => {
    const colours = () => actions(row(COLOUR_ROW).submenu ?? [])
    const sample = ({ icon }: MenuActionItem) => (isValidElement(icon) && icon.type === Chip ? (icon as ReactElement<{ color: string }>).props.color : undefined)
    const shown = () => colours().map((colour) => ({ id: colour.id, label: colour.label, sample: sample(colour), checked: colour.checked, disabled: colour.disabled }))
    const [first, , , rose] = LOOP_COLOURS
    expect(shown()).toEqual(LOOP_COLOURS.map(({ id, name, color }) => ({ id, label: name, sample: color, checked: color === first.color, disabled: false })))
    const loop = ui().pickedHomeLoopId as string
    const before = steps()
    colours()[3].onSelect?.()
    expect([steps(), homeLoopsOf(doc())[0].color, ui().pickedHomeLoopId]).toEqual([before + 1, rose.color, loop])
    expect(shown().filter(({ checked }) => checked).map(({ label }) => label)).toEqual([rose.name])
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
