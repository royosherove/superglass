// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { laysCable } from '../../geometry/routing'
import { useDoc } from '../../store/docStore'
import { cableDrawing } from '../../testing/cableDrawing'
import { commandHint } from '../meta'
import { paletteRows } from '../palette/model'
import { allCommands, getCommand, runCommand } from '../registry'
import { BUNDLE_HINT, BUNDLE_TITLE, NOTHING_TO_BUNDLE } from './bundleWords'
import { registerAllCommands } from './index'
import { doc, resetApp, toasts } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const ID = 'view.bundles'
const ticked = () => getCommand(ID)!.checked?.()

beforeAll(() => registerAllCommands())

beforeEach(() => {
  vi.clearAllMocks()
  resetApp(cableDrawing(false))
})

describe('“Bundle curved connectors”', () => {
  it('stands in the list of commands with the words of its row, under no key', () => {
    const command = getCommand(ID)!
    expect([command.title, command.group, command.keys]).toEqual([BUNDLE_TITLE, 'View', undefined])
    expect(commandHint(ID)).toBe(BUNDLE_HINT)
    expect([BUNDLE_TITLE, BUNDLE_HINT]).toEqual(['Bundle curved connectors', 'Three or more between the same two zones or shapes run side by side'])
  })

  it.each(['bundle', 'cable', 'curved', 'wires', 'group'])('is found by "%s"', (word) => {
    const found = paletteRows(allCommands(), word).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
    expect(found).toContain(ID)
  })

  it('turns the bundling on and off, ticked while on: the drawing says it or has no key', () => {
    expect(ticked()).toBe(false)
    runCommand(ID)
    expect([doc().settings.bundles, ticked(), laysCable(doc())]).toEqual([true, true, true])
    runCommand(ID)
    expect([Object.keys(doc().settings).includes('bundles'), ticked(), laysCable(doc())]).toEqual([false, false, false])
    expect(toasts()).toEqual([])
  })

  it('is one step for Undo, and writes nothing on a connector, a shape or a zone', () => {
    const before = doc()
    runCommand(ID)
    expect(useDoc.getState().past).toHaveLength(1)
    expect([doc().edges, doc().nodes]).toEqual([before.edges, before.nodes])
    useDoc.getState().undo()
    expect(doc().settings).toEqual(before.settings)
  })

  it('says what it takes where the drawing is drawn as before, and stays on', () => {
    const lone = cableDrawing(false)
    delete lone.edges.like3
    resetApp(lone)
    runCommand(ID)
    expect([doc().settings.bundles, toasts()]).toEqual([true, [NOTHING_TO_BUNDLE]])
    expect(NOTHING_TO_BUNDLE).toBe('Nothing to bundle yet. It takes three curved connectors that look alike between the same two zones or shapes.')
    // The way off draws nothing differently either, and says nothing.
    runCommand(ID)
    expect(toasts()).toEqual([NOTHING_TO_BUNDLE])
  })
})
