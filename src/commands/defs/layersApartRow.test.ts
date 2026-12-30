// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDoc } from '../../store/docStore'
import { paletteRows } from '../palette/model'
import { allCommands, getCommand, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { LAYERS_APART_TITLE } from './layersApartWords'
import { doc, resetApp } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const ID = 'view.layersApart'
const ticked = () => getCommand(ID)!.checked?.()

beforeAll(() => registerAllCommands())
beforeEach(() => resetApp())

describe('“Lay the layers apart in the flat view”', () => {
  it('stands in the list of commands with the words of its row, under no key', () => {
    const command = getCommand(ID)!
    expect([command.title, command.group, command.keys]).toEqual([LAYERS_APART_TITLE, 'View', undefined])
  })

  it.each(['layers apart', 'flat view', 'separate', 'floors'])('is found by "%s"', (words) => {
    const found = paletteRows(allCommands(), words).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
    expect(found).toContain(ID)
  })

  it.each(['lay the', 'flat view'])('leads for "%s"', (words) => {
    const first = paletteRows(allCommands(), words).find((row) => row.type === 'command')
    expect(first?.type === 'command' && first.command.id).toBe(ID)
  })

  it('turns the setting on and off, ticked while on: the drawing says it or has no key', () => {
    expect(ticked()).toBe(false)
    runCommand(ID)
    expect([doc().settings.layersApart, ticked()]).toEqual([true, true])
    runCommand(ID)
    expect([Object.keys(doc().settings).includes('layersApart'), ticked()]).toEqual([false, false])
  })

  it('is one step for Undo and moves no shape', () => {
    const before = doc()
    runCommand(ID)
    expect(useDoc.getState().past).toHaveLength(1)
    expect(doc().nodes).toEqual(before.nodes)
    useDoc.getState().undo()
    expect(doc().settings).toEqual(before.settings)
  })
})
