// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { connectorsFrom, doc, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { paletteRows } from '../../commands/palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { toMenuItems } from '../chrome/menuItems'
import { commandIdsIn, resolveMenu } from '../chrome/menuModel'
import type { MenuRow } from '../chrome/menuModel'
import { menusFor } from '../chrome/menuSpec'
import { BY_NAME, CONNECT_TO, connectTo, connectToCommands, goWhereOnStage, othersOf } from './commands'
import { BY_NAME_TITLE, NO_OTHER, NO_SHAPES, NONE_ON_STAGE, SELECT_ONE, TITLE } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The commands "Connect this shape to…" and "Select a shape by its name…" on the commands' small document: a, b
 * and c in a row on the base layer, joined a to b and b to c, and m on the layer above.
 */

const ID = CONNECT_TO
const enabled = () => isEnabled(getCommand(ID)!)
const steps = () => useDoc.getState().past.length
/** The titles the list of commands answers with for these words, the first row first. */
const found = (query: string) => paletteRows(allCommands(), query).flatMap((row) => (row.type === 'command' ? [row.command.title] : []))

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
})

describe('"Connect this shape to…" in the list of commands', () => {
  it('can run with exactly one shape selected, and opens its dialog', () => {
    select(['c'])
    expect(enabled()).toBe(true)
    runCommand(ID)
    expect(ui().dialog).toBe('connectTo')
  })

  it.each([
    ['nothing', [], []],
    ['two shapes', ['a', 'b'], []],
    ['a connector', [], ['ab']],
    ['a shape and a connector', ['a'], ['ab']],
  ])('is greyed with %s selected and says to select one shape', (_, nodeIds, edgeIds) => {
    select(nodeIds, edgeIds)
    expect(enabled()).toBe(false)
    expect(commandUnavailable(ID)).toBe(SELECT_ONE)
  })

  it('names, where it asks for one shape, the command that finds one by its name, in that command’s own title', () => {
    expect(SELECT_ONE).toBe(`Select one shape first: “${getCommand(BY_NAME)!.title}” finds it`)
  })

  it('is greyed where a connector already leads from the shape to every other one, and where it is the only shape', () => {
    select(['a'])
    connectTo('a', 'c')
    connectTo('a', 'm')
    expect(enabled()).toBe(false)
    expect(commandUnavailable(ID)).toBe(NO_OTHER)
    useDoc.getState().removeNodes(['b', 'c', 'm'])
    expect(enabled()).toBe(false)
    expect(commandUnavailable(ID)).toBe(NO_OTHER)
  })

  it('does not offer a shape of a layer that is locked or hidden: the keyboard cannot reach it', () => {
    select(['c'])
    useDoc.getState().updateLayer('mid', { locked: true })
    expect(othersOf(doc(), doc().nodes.c).others.map((node) => node.id).sort()).toEqual(['a', 'b'])
  })

  it('is found first by "connect to", and by the words a person has for a way back', () => {
    select(['c'])
    expect(found('connect to')[0]).toBe(TITLE)
    expect(found('way back')[0]).toBe(TITLE)
    expect(found('connect this')[0]).toBe(TITLE)
  })

  it('is in Basic as in AI factory: found there by its words, and taken with one shape selected', () => {
    select(['c'])
    ui().setAppMode('basic')
    expect([getCommand(ID)?.title, enabled()]).toEqual([TITLE, true])
    expect(found('connect to')).toContain(TITLE)
  })
})

describe('"Select a shape by its name…" in the list of commands', () => {
  const canRun = () => isEnabled(getCommand(BY_NAME)!)

  it.each([
    ['nothing', []],
    ['one shape', ['c']],
    ['two shapes', ['a', 'b']],
  ])('opens its dialog with %s selected', (_, nodeIds) => {
    select(nodeIds)
    expect(canRun()).toBe(true)
    runCommand(BY_NAME)
    expect(ui().dialog).toBe('shapeByName')
  })

  it('is greyed on a diagram with no shapes, and says so', () => {
    useDoc.getState().removeNodes(Object.keys(doc().nodes))
    expect(canRun()).toBe(false)
    expect(commandUnavailable(BY_NAME)).toBe(NO_SHAPES)
  })

  it('opens its dialog where every layer is locked: a shape that is on the stage can be gone to', () => {
    for (const layer of doc().layers) useDoc.getState().updateLayer(layer.id, { locked: true })
    runCommand(BY_NAME)
    expect(ui().dialog).toBe('shapeByName')
  })

  it('says that there is nowhere to go, in the place of a dialog whose every row is greyed, where every layer is hidden', () => {
    for (const layer of doc().layers) useDoc.getState().updateLayer(layer.id, { visible: false })
    runCommand(BY_NAME)
    expect(ui().dialog).toBeNull()
    expect(toasts().at(-1)).toBe(NONE_ON_STAGE)
  })

  it('is run by a caller that asks first whether a shape is on the stage: where none is, nothing runs and nothing is said; where one is, the caller’s run opens the dialog; and the answer is the caller’s for that run alone, also where the run fails', () => {
    const hideAll = () => doc().layers.forEach((layer) => useDoc.getState().updateLayer(layer.id, { visible: false }))
    const showAll = () => doc().layers.forEach((layer) => useDoc.getState().updateLayer(layer.id, { visible: true }))
    const go = vi.fn(() => void runCommand(BY_NAME))
    hideAll()
    expect([goWhereOnStage(go), go.mock.calls.length, ui().dialog, toasts()]).toEqual([false, 0, null, []])
    showAll()
    expect([goWhereOnStage(go), go.mock.calls.length, ui().dialog]).toEqual([true, 1, 'shapeByName'])
    ui().openDialog(null)
    expect(() =>
      goWhereOnStage(() => {
        throw new Error('the run fails')
      }),
    ).toThrow('the run fails')
    hideAll()
    runCommand(BY_NAME)
    expect([ui().dialog, toasts().at(-1)]).toEqual([null, NONE_ON_STAGE])
  })

  it('is found first by the words a person has for it', () => {
    for (const words of ['select a shape by', 'shape by name', 'find a shape', 'find shape']) expect(found(words)[0], words).toBe(BY_NAME_TITLE)
  })

  it('is in Basic as in AI factory: found there by its words, and it can run', () => {
    ui().setAppMode('basic')
    expect([getCommand(BY_NAME)?.title, canRun()]).toEqual([BY_NAME_TITLE, true])
    expect(found('shape by name')).toContain(BY_NAME_TITLE)
  })
})

describe('the two commands, for the app’s list as it is built', () => {
  it('are both handed to a list that is built in AI factory', () => {
    expect(connectToCommands().map((command) => command.id)).toEqual([CONNECT_TO, BY_NAME])
  })

  it('are both handed to a list that is built in Basic: Basic has them from the start', () => {
    ui().setAppMode('basic')
    expect(connectToCommands().map((command) => command.id)).toEqual([CONNECT_TO, BY_NAME])
  })
})

describe('"Connect this shape to…" in the Insert menu', () => {
  /** The Insert menu of the interface in use, as it stands open. */
  function insertMenu(): MenuRow[] {
    const insert = menusFor(ui().appMode).find((menu) => menu.id === 'insert')!
    return resolveMenu(insert.entries, { lookup: { get: getCommand, all: allCommands }, doc: doc(), viewMode: ui().viewMode })
  }
  const row = () => insertMenu().find((one) => one.type === 'command' && one.id === ID)

  it('stands right after "Connect the selected shapes", in the command’s own words, and can be taken with one shape selected', () => {
    select(['c'])
    const ids = commandIdsIn(insertMenu())
    expect(ids.indexOf(ID)).toBe(ids.indexOf('insert.connector') + 1)
    expect(row()).toMatchObject({ title: TITLE, enabled: true })
  })

  it('stays in the menu, greyed, while it cannot run: whoever looks through the menus finds it', () => {
    select([])
    expect(row()).toMatchObject({ title: TITLE, enabled: false })
  })

  it('says under its name why it is greyed, as the list of commands does', () => {
    select([])
    const lookup = { get: getCommand, all: allCommands, why: (command: Command) => commandUnavailable(command.id) }
    const insert = menusFor(ui().appMode).find((menu) => menu.id === 'insert')!
    const items = toMenuItems(resolveMenu(insert.entries, { lookup, doc: doc(), viewMode: ui().viewMode }), 'insert', () => {})
    const said = items.flatMap((item) => (item.type === 'separator' || item.type === 'label' || !item.description ? [] : [`${item.label}: ${item.description}`]))
    // "Connect the selected shapes" above it is greyed too and has a reason, which the menu keeps to itself as it always did.
    expect(commandUnavailable('insert.connector')).toBeTruthy()
    expect(said).toContain(`${TITLE}: ${SELECT_ONE}`)
  })

  it('is a row of Basic’s Insert menu too', () => {
    ui().setAppMode('basic')
    expect(commandIdsIn(insertMenu())).toContain(ID)
  })
})

describe('"Select a shape by its name…" in the Edit menu', () => {
  /** The commands of the Edit menu of the interface in use, in the order of its rows. */
  function editMenu(): string[] {
    const edit = menusFor(ui().appMode).find((menu) => menu.id === 'edit')!
    return commandIdsIn(resolveMenu(edit.entries, { lookup: { get: getCommand, all: allCommands }, doc: doc(), viewMode: ui().viewMode }))
  }

  it('stands right after "Select none", in the command’s own words', () => {
    const ids = editMenu()
    expect(ids.indexOf(BY_NAME)).toBe(ids.indexOf('select.none') + 1)
    const edit = menusFor('factory').find((menu) => menu.id === 'edit')!
    const rows = resolveMenu(edit.entries, { lookup: { get: getCommand, all: allCommands }, doc: doc(), viewMode: ui().viewMode })
    expect(rows.find((one) => one.type === 'command' && one.id === BY_NAME)).toMatchObject({ title: BY_NAME_TITLE, enabled: true })
  })

  it('is a row of Basic’s Edit menu too', () => {
    ui().setAppMode('basic')
    expect(editMenu()).toContain(BY_NAME)
  })
})

describe('connecting the shape in hand to another one', () => {
  it('draws one connector from it to the other, across layers too, and leaves it selected', () => {
    select(['c'])
    connectTo('c', 'm')
    expect(connectorsFrom('c', 'm')).toHaveLength(1)
    expect(connectorsFrom('m', 'c')).toHaveLength(0)
    expect(ui().selection).toEqual({ nodeIds: ['c'], edgeIds: [] })
  })

  it('is one undo step, and says what it did with the key that takes it back', () => {
    select(['c'])
    const before = steps()
    connectTo('c', 'a')
    expect(steps()).toBe(before + 1)
    expect(toasts().at(-1)).toMatch(/^Store now leads to Client\. \S+ takes it back\.$/)
    useDoc.getState().undo()
    expect(connectorsFrom('c', 'a')).toHaveLength(0)
  })

  it('makes the connector as "Connect the selected shapes" makes one: the same look for the same pair', () => {
    select(['c', 'a'])
    runCommand('insert.connector')
    const [{ id: _id, ...bySelection }] = connectorsFrom('c', 'a')
    useDoc.getState().undo()
    connectTo('c', 'a')
    const [{ id: _other, ...byName }] = connectorsFrom('c', 'a')
    expect(byName).toEqual(bySelection)
  })

  it('draws nothing and says nothing where a connector already leads there', () => {
    const before = { steps: steps(), toasts: toasts().length }
    connectTo('a', 'b')
    expect(connectorsFrom('a', 'b')).toHaveLength(1)
    expect({ steps: steps(), toasts: toasts().length }).toEqual(before)
    expect([...othersOf(doc(), doc().nodes.a).joined]).toEqual(['b'])
  })
})
