// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, select } from '../../commands/defs/testkit'
import { shortcutLabel } from '../../commands/registry'
import { groupsOf } from '../../model/group'
import { useDoc } from '../../store/docStore'
import { barMenu, rowOfCommand, rowsOf } from './barMenuTestkit'
import { GROUP, UNGROUP } from './commands'
import { groupAmongTooFew, UNGROUP_TO_LINE_UP } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

beforeEach(() => {
  resetApp()
})

/** The first rows of the menu Arrange: a row by its words, with its reason after a colon where it says one; a line as "-". */
const head = (): string[] =>
  barMenu('arrange')
    .slice(0, 3)
    .map((item) => (item.type === 'separator' || item.type === 'label' ? '-' : `${item.label}${item.disabled ? ' (grey)' : ''}${item.description ? `: ${item.description}` : ''}`))

describe('Group and Ungroup in the menu Arrange', () => {
  it('are its first two rows over a line, with their keys, and each says why under its words while it rests', () => {
    expect(head()).toEqual(['Group (grey): Select two or more shapes', 'Ungroup (grey): Select a group first', '-'])
    expect(rowOfCommand('arrange', GROUP)?.shortcut).toBe('Mod+G')
    expect(rowOfCommand('arrange', UNGROUP)?.shortcut).toBe('Shift+Mod+G')
    select(['a', 'm'])
    expect(head()[0]).toBe('Group (grey): These shapes are on 2 layers. Put them on one layer first')
    select(['a', 'b'])
    expect(head()).toEqual(['Group', 'Ungroup (grey): Select a group first', '-'])
  })

  it('run from their rows: Group makes the group and then says that the shapes are one already, Ungroup frees them', () => {
    select(['a', 'b'])
    rowOfCommand('arrange', GROUP)?.onSelect?.()
    expect(groupsOf(doc())).toEqual([['a', 'b']])
    expect(head()).toEqual(['Group (grey): These shapes are already a group', 'Ungroup', '-'])
    rowOfCommand('arrange', UNGROUP)?.onSelect?.()
    expect(groupsOf(doc())).toEqual([])
  })

  it('leaves the five rows of lift and height in the menu, in one submenu, each with its title and its key', () => {
    const fold = barMenu('arrange').find((item) => item.type !== 'separator' && item.type !== 'label' && item.label === 'Lift and height')
    const rows = rowsOf(fold && 'submenu' in fold ? (fold.submenu ?? []) : [])
    expect(rows.map((row) => row.label)).toEqual(['Lift up', 'Lower', 'Set down on its layer', 'Make taller', 'Make shorter'])
    expect(rows.map((row) => row.command)).toEqual(['arrange.liftUp', 'arrange.liftDown', 'arrange.dropToLayer', 'arrange.taller', 'arrange.shorter'])
    for (const row of rows) expect(Boolean(row.shortcut), row.label).toBe(shortcutLabel(row.command!) !== undefined)
    // None of the five stands at the first level any more.
    const firstLevel = barMenu('arrange').flatMap((item) => (item.type === 'separator' || item.type === 'label' ? [] : [item.command]))
    for (const row of rows) expect(firstLevel).not.toContain(row.command)
  })
})

/**
 * The nine rows of the menu Arrange that line shapes up, in their order, with a line where the menu has one:
 * a row by its words; a reason that is printed under it follows a colon, one that it carries as its title
 * stands in brackets.
 */
const liningUp = (): string[] => {
  const menu = barMenu('arrange')
  const first = menu.findIndex((item) => item.type !== 'separator' && item.type !== 'label' && item.command === 'arrange.alignLeft')
  return menu.slice(first, first + 11).map((item) => {
    if (item.type === 'separator' || item.type === 'label') return '-'
    const carried = 'title' in item ? ` [${String(item.title)}]` : ''
    return `${item.label}${item.description ? `: ${item.description}` : ''}${carried}${item.disabled ? '' : ' (runs)'}`
  })
}

/** The eleven places with one reason for Align and Make the same size and one for Space evenly, as a menu prints them. */
const said = (align: string, space: string, same: 'printed' | 'carried'): string[] => [
  `Align left: ${align}`,
  ...['Align centre', 'Align right', 'Align top', 'Align middle', 'Align bottom'].map((row) => `${row} [${align}]`),
  '-',
  `Space evenly left to right: ${space}`,
  `Space evenly top to bottom [${space}]`,
  same === 'printed' ? `Make the same size: ${align}` : `Make the same size [${align}]`,
  '-',
]

describe('Align, Space evenly and Make the same size in the menu Arrange', () => {
  it('are grey with no second line with nothing selected and with one shape: the menu stays inside a small window', () => {
    const grey = ['Align left', 'Align centre', 'Align right', 'Align top', 'Align middle', 'Align bottom', '-', 'Space evenly left to right', 'Space evenly top to bottom', 'Make the same size', '-']
    expect(liningUp()).toEqual(grey)
    select(['a'])
    expect(liningUp()).toEqual(grey)
  })

  it('say to ungroup first over a whole group, once under the first row of each run, and over a group and a loose shape why Space evenly rests', () => {
    const loose = useDoc.getState().addNode({ layerId: 'base', x: 720, z: 120 })!
    select(['a', 'b', 'c'])
    rowOfCommand('arrange', GROUP)?.onSelect?.()
    expect(liningUp()).toEqual(said(UNGROUP_TO_LINE_UP, UNGROUP_TO_LINE_UP, 'carried'))
    select(['a', 'b', 'c', loose])
    // The six of Align and Make the same size run; the first of Space evenly says why the two rest, the second carries it.
    const twoBlocks = groupAmongTooFew('Select three shapes or more first')
    expect(liningUp()).toEqual([
      ...['Align left', 'Align centre', 'Align right', 'Align top', 'Align middle', 'Align bottom'].map((row) => `${row} (runs)`),
      '-',
      `Space evenly left to right: ${twoBlocks}`,
      `Space evenly top to bottom [${twoBlocks}]`,
      'Make the same size (runs)',
      '-',
    ])
  })
})
