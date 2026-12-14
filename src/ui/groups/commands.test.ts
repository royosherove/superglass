// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, press, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { commandMeta, commandUnavailable } from '../../commands/meta'
import { paletteRows } from '../../commands/palette/model'
import type { PaletteItem } from '../../commands/palette/model'
import { heardWhilePresenting } from '../../commands/presentKeys'
import { allCommands, chordConflicts, commandsForChord, getCommand, installHotkeys, isEnabled, runCommand } from '../../commands/registry'
import { groupsOf } from '../../model/group'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { GROUP, UNGROUP } from './commands'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
})

/** The groups of the open diagram, as the model reads them. */
const groups = () => groupsOf(doc())
const canRun = (id: string) => isEnabled(getCommand(id)!)
const steps = () => useDoc.getState().past.length
/** What the two commands said, in order. */
const said = () => toasts().filter((message) => /^(Grouped|Ungrouped) /.test(message))
/** A fourth shape on the layer of a, b and c. */
const fourth = () => useDoc.getState().addNode({ layerId: 'base', x: 720 })!

describe('the commands "Group" and "Ungroup"', () => {
  it('are in Arrange on Mod+G and Shift+Mod+G, each with a second line, and no other command stands on those keys', () => {
    expect(getCommand(GROUP)).toMatchObject({ title: 'Group', group: 'Arrange', keys: ['Mod+G'] })
    expect(getCommand(UNGROUP)).toMatchObject({ title: 'Ungroup', group: 'Arrange', keys: ['Shift+Mod+G'] })
    expect(commandMeta(GROUP)?.hint).toBe('They move and resize as one')
    expect(commandMeta(UNGROUP)?.hint).toBe('They are separate shapes again')
    expect(commandsForChord('Mod+G').map((command) => command.id)).toEqual([GROUP])
    expect(commandsForChord('Shift+Mod+G').map((command) => command.id)).toEqual([UNGROUP])
    expect(chordConflicts().filter((clash) => clash.chord.endsWith('Mod+G'))).toEqual([])
  })

  it('Group rests with one of three reasons and can run otherwise; selected connectors do not count', () => {
    expect(canRun(GROUP)).toBe(false)
    expect(commandUnavailable(GROUP)).toBe('Select two or more shapes')
    select(['a'], ['ab', 'bc'])
    expect(commandUnavailable(GROUP)).toBe('Select two or more shapes')
    select(['a', 'm'])
    expect(canRun(GROUP)).toBe(false)
    expect(commandUnavailable(GROUP)).toBe('These shapes are on 2 layers. Put them on one layer first')
    select(['a', 'b'])
    expect(canRun(GROUP)).toBe(true)
    runCommand(GROUP)
    expect(canRun(GROUP)).toBe(false)
    expect(commandUnavailable(GROUP)).toBe('These shapes are already a group')
    select(['a', 'b', 'c'])
    expect(canRun(GROUP)).toBe(true)
  })

  it('Group makes the selected shapes one group in one step, says how many, and leaves them selected; Undo and Redo are one step each and say nothing', () => {
    select(['a', 'b'], ['ab'])
    const before = steps()
    runCommand(GROUP)
    expect(groups()).toEqual([['a', 'b']])
    expect(steps()).toBe(before + 1)
    expect(said()).toEqual(['Grouped 2 shapes.'])
    expect(ui().selection).toMatchObject({ nodeIds: ['a', 'b'], edgeIds: ['ab'] })
    press('Mod+Z')
    expect(groups()).toEqual([])
    expect(steps()).toBe(before)
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
    press('Shift+Mod+Z')
    expect(groups()).toEqual([['a', 'b']])
    expect(ui().selection.nodeIds).toEqual(['a', 'b'])
    expect(said()).toEqual(['Grouped 2 shapes.'])
  })

  it('Group over one shape of a group and a loose shape makes one group of them and of every shape of that group', () => {
    select(['a', 'b'])
    runCommand(GROUP)
    select(['b', 'c'])
    runCommand(GROUP)
    expect(groups()).toEqual([['a', 'b', 'c']])
    expect(said().at(-1)).toBe('Grouped 3 shapes.')
    expect(ui().selection.nodeIds).toEqual(['b', 'c'])
  })

  it('a locked shape can be in a group', () => {
    useDoc.getState().updateNode('b', { locked: true })
    select(['a', 'b'])
    runCommand(GROUP)
    expect(groups()).toEqual([['a', 'b']])
  })

  it('Ungroup rests until a selected shape is in a group, and with one shape of a group selected frees the whole group in one step', () => {
    expect(canRun(UNGROUP)).toBe(false)
    expect(commandUnavailable(UNGROUP)).toBe('Select a group first')
    select(['a', 'b', 'c'])
    expect(canRun(UNGROUP)).toBe(false)
    runCommand(GROUP)
    select(['c'])
    expect(canRun(UNGROUP)).toBe(true)
    const before = steps()
    runCommand(UNGROUP)
    expect(groups()).toEqual([])
    expect(steps()).toBe(before + 1)
    expect(said().at(-1)).toBe('Ungrouped 3 shapes.')
    expect(ui().selection.nodeIds).toEqual(['c'])
    press('Mod+Z')
    expect(groups()).toEqual([['a', 'b', 'c']])
    expect(ui().selection.nodeIds).toEqual(['c'])
    press('Shift+Mod+Z')
    expect(groups()).toEqual([])
    expect(said().filter((message) => message.startsWith('Ungrouped'))).toHaveLength(1)
  })

  it('Ungroup frees every group that a selected shape is in', () => {
    const d = fourth()
    select(['a', 'b'])
    runCommand(GROUP)
    select(['c', d])
    runCommand(GROUP)
    expect(groups()).toHaveLength(2)
    select(['a', 'c'])
    runCommand(UNGROUP)
    expect(groups()).toEqual([])
    expect(said().at(-1)).toBe('Ungrouped 4 shapes.')
    expect(ui().selection.nodeIds).toEqual(['a', 'c'])
  })

  it('their keys run them, but not from a text field and not while a drawing is presented', () => {
    select(['a', 'b'])
    const field = document.createElement('input')
    document.body.append(field)
    press('Mod+G', field)
    field.remove()
    expect(groups()).toEqual([])
    expect([GROUP, UNGROUP].map(heardWhilePresenting)).toEqual([false, false])
    useUI.setState({ presenting: true })
    press('Mod+G')
    useUI.setState({ presenting: false })
    expect(groups()).toEqual([])
    expect(press('Mod+G').defaultPrevented).toBe(true)
    expect(groups()).toEqual([['a', 'b']])
    expect(press('Shift+Mod+G').defaultPrevented).toBe(true)
    expect(groups()).toEqual([])
    expect(said()).toEqual(['Grouped 2 shapes.', 'Ungrouped 2 shapes.'])
  })

  it('the word "group" typed into the list of commands leads with Group, "ungroup" with Ungroup, and "wrap" still with Wrap', () => {
    const first = (text: string): string | undefined =>
      paletteRows(allCommands(), text)
        .filter((row): row is PaletteItem => row.type === 'command')
        .map((row) => row.command.id)[0]
    select(['a', 'b'])
    expect(first('group')).toBe(GROUP)
    expect(first('wrap')).toBe('diagram.wrap')
    runCommand(GROUP)
    expect(first('ungroup')).toBe(UNGROUP)
  })
})
