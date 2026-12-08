// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, runCommand } from '../../commands/registry'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import { useUI } from '../../store/uiStore'
import type { MenuActionItem, MenuItem } from '../../ui/kit'
import { PUT_IN } from '../../ui/putIn/commands'
import { usePutIn } from '../../ui/putIn/store'
import { SUGGEST_OPEN } from '../../ui/suggest/commands'
import { buildContextMenu } from './contextMenu'
import { everyRow, rowsUnder } from './menuTestkit'
import { MORE } from './shapeMenuWords'

/**
 * "Put in…" in the menu of a right click on a shape: the command is offered
 * there too, by the app's own commands, on a drawing of an agent and a tool on one layer and
 * an agent on the layer above.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const AT = { x: 400, y: 300 }

const isRow = (item: MenuItem): item is MenuActionItem => item.type === undefined || item.type === 'item'

/** The menu of a right click on shapes: what is right-clicked is selected first, as the stage does. */
function shapeMenu(...ids: string[]): MenuItem[] {
  select(ids)
  return buildContextMenu({ type: 'node', id: ids[0] }, AT)
}

const idsOf = (items: MenuItem[]): string[] => everyRow(items).map((item) => item.id)
const putIn = (items: MenuItem[]): MenuActionItem | undefined => everyRow(items).find((item) => item.id === PUT_IN)

/** The ids of the rows that stand between the same two lines as "Put in…", under “More”. */
function groupOfPutIn(menu: MenuItem[]): string[] {
  const items = rowsUnder(menu, MORE)
  const at = items.findIndex((item) => isRow(item) && item.id === PUT_IN)
  const from = items.slice(0, at).findLastIndex((item) => !isRow(item)) + 1
  const end = items.findIndex((item, index) => index > at && !isRow(item))
  return items.slice(from, end).filter(isRow).map((item) => item.id)
}

beforeAll(() => {
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
})
afterAll(() => useUI.setState({ appMode: 'factory' }))
beforeEach(() => {
  const drawing = createDocument()
  drawing.layers.push(createLayer('Above', 1))
  const [ground, above] = drawing.layers
  drawing.nodes.agent = createNode({ id: 'agent', concept: 'agent', layerId: ground.id, x: 0, z: 0 })
  drawing.nodes.tool = createNode({ id: 'tool', concept: 'mcp-server', layerId: ground.id, x: 400, z: 0 })
  drawing.nodes.high = createNode({ id: 'high', concept: 'agent', layerId: above.id, x: 0, z: 0 })
  resetApp(drawing)
  useUI.setState({ appMode: 'factory' })
  usePutIn.setState({ menu: null })
})

describe('"Put in…" in the menu of a right click on a shape, in AI factory', () => {
  it('is the command’s row, with its title and its key, directly under the row of what goes with the shape', () => {
    const menu = shapeMenu('agent')
    expect(putIn(menu)).toMatchObject({ label: getCommand(PUT_IN)!.title, shortcut: 'Alt+I', disabled: false })
    expect(idsOf(menu).indexOf(PUT_IN)).toBe(idsOf(menu).indexOf(SUGGEST_OPEN) + 1)
  })

  it('stands with "Move to layer", the rows of where a shape is: not first, and not among the rows of a run', () => {
    const group = groupOfPutIn(shapeMenu('agent'))
    expect(group).toContain('layer')
    expect(group).not.toContain('scenario.fromHere')
    expect(group[0]).not.toBe(PUT_IN)
  })

  it('opens on a press the menu of zones that the key opens', () => {
    select(['agent'])
    runCommand(PUT_IN)
    const byKey = usePutIn.getState().menu
    usePutIn.setState({ menu: null })

    putIn(shapeMenu('agent'))!.onSelect?.()

    expect(byKey).not.toBeNull()
    expect(usePutIn.getState().menu).toEqual(byKey)
  })

  it('stands in the same place over several shapes of one layer', () => {
    const menu = shapeMenu('agent', 'tool')
    expect(putIn(menu)).toMatchObject({ disabled: false })
    expect(idsOf(menu).indexOf(PUT_IN)).toBe(idsOf(menu).indexOf(SUGGEST_OPEN) + 1)
  })

  it('is greyed over shapes of two layers, with the command’s own reason under its words, and a press opens nothing', () => {
    const row = putIn(shapeMenu('agent', 'high'))!
    expect(commandUnavailable(PUT_IN)).toMatch(/layers/)
    expect(row).toMatchObject({ disabled: true, description: commandUnavailable(PUT_IN) })

    row.onSelect?.()
    expect(usePutIn.getState().menu).toBeNull()
  })
})

describe('the menu of a right click on a shape, in Basic', () => {
  it('has no "Put in…": the command is not Basic’s', () => {
    useUI.setState({ appMode: 'basic' })
    expect(idsOf(shapeMenu('agent'))).not.toContain(PUT_IN)
  })
})
