// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** "Monospace font" and "Usual font" in the app's list of commands: what they write, to which shapes, their tick, and what a greyed one says. */

const MONO = 'look.font.mono'
const USUAL = 'look.font.usual'
const BOTH = [MONO, USUAL]

const style = (id: ID) => useDoc.getState().doc.nodes[id].style
const steps = () => useDoc.getState().past.length
const command = (id: string) => getCommand(id)!
const ticked = () => BOTH.map((id) => command(id).checked?.())

beforeAll(() => registerAllCommands())
beforeEach(() => {
  const drawing = createDocument()
  const layerId = drawing.layers[0].id
  drawing.nodes.title = createNode({ id: 'title', layerId, kind: 'text' })
  drawing.nodes.note = createNode({ id: 'note', layerId, kind: 'note', x: 300 })
  drawing.nodes.box = createNode({ id: 'box', layerId, kind: 'roundedBox', x: 600 })
  resetApp(drawing)
})

describe('"Monospace font" and "Usual font"', () => {
  it('are two rows of the group Style, in both interfaces, each with a line that says what it does and no key of its own', () => {
    for (const appMode of ['basic', 'factory'] as const) {
      useUI.setState({ appMode })
      expect(BOTH.map((id) => [command(id)?.title, command(id)?.group, command(id)?.keys]), appMode).toEqual([
        ['Monospace font', 'Style', undefined],
        ['Usual font', 'Style', undefined],
      ])
    }
    expect(BOTH.map(commandHint)).toEqual(['Every character as wide as the next: columns line up', 'The font every other shape is written in'])
  })

  it('"Monospace font" sets the selected text and note in the font and leaves a box as it is, in one undo step', () => {
    select(['title', 'note', 'box'])
    const before = steps()
    expect(runCommand(MONO)).toBe(true)
    expect([style('title').font, style('note').font]).toEqual(['mono', 'mono'])
    expect('font' in style('box')).toBe(false)
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(['title', 'note'].map((id) => 'font' in style(id))).toEqual([false, false])
  })

  it('"Usual font" takes it back and leaves no key, in one undo step', () => {
    select(['title', 'note'])
    runCommand(MONO)
    const before = steps()
    expect(runCommand(USUAL)).toBe(true)
    expect(['title', 'note'].map((id) => 'font' in style(id))).toEqual([false, false])
    expect(steps()).toBe(before + 1)
  })

  it('each is ticked while every selected text and note is set so, and a ticked one run again writes no undo step', () => {
    select(['title', 'note', 'box'])
    expect(ticked()).toEqual([false, true])
    runCommand(MONO)
    expect(ticked()).toEqual([true, false])
    const before = steps()
    runCommand(MONO)
    expect(steps()).toBe(before)
    select(['title'])
    runCommand(USUAL)
    select(['title', 'note'])
    expect(ticked()).toEqual([false, false])
  })

  it.each([
    [[], 'Select a shape or a connector first'],
    [['box'], 'Select a text, a note or a connector first'],
  ])('with %j selected each row is greyed and says why, and nothing is written', (selected, why) => {
    select(selected)
    const before = steps()
    for (const id of BOTH) {
      expect(isEnabled(command(id)), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(why)
      expect(runCommand(id), id).toBe(false)
    }
    expect(steps()).toBe(before)
  })
})
