import { beforeEach, describe, expect, it } from 'vitest'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { buildContextMenu } from './contextMenu'
import { actions, entry } from './menuTestkit'

/**
 * The diagram entries are drawn from the command registry, and the commands behind them are another module's.
 * Nothing is registered in this file: the menu must still say the right thing, and offer none of it.
 */

const AT = { x: 400, y: 300 }

let layer = ''
let id = ''

beforeEach(() => {
  useDoc.getState().newDocument('Test')
  layer = useDoc.getState().doc.layers[0].id
  id = useDoc.getState().addNode({ layerId: layer, kind: 'diamond', label: 'Orders' })
  useDoc.getState().addNode({ layerId: layer, kind: 'diamond', label: 'Orders', x: 300 })
  useUI.setState({ selection: { nodeIds: [id], edgeIds: [] }, activeLayerId: layer })
})

describe('a menu whose diagram commands are not there', () => {
  it('offers to open a new diagram, greyed out', () => {
    const open = entry(buildContextMenu({ type: 'node', id }, AT), 'Open a new diagram inside')
    expect(open.disabled).toBe(true)
    expect(open.shortcut).toBeUndefined()
    open.onSelect?.()
    expect(useDoc.getState().doc.nodes[id].explodesTo).toBeUndefined()
  })

  it('lists what could be done with the diagram, greyed out, counts and all', () => {
    useDoc.getState().createSubDiagram(id)
    const menu = buildContextMenu({ type: 'node', id }, AT)
    expect(entry(menu, 'Open the diagram inside').disabled).toBe(true)
    expect(entry(menu, 'Remove the diagram inside').disabled).toBe(true)
    const similar = entry(menu, 'Use this diagram for')
    expect(similar.disabled).toBe(true)
    expect(actions(similar.submenu!).map((i) => [i.label, i.disabled])).toEqual([
      ['Shapes of the same type (1)', true],
      ['Shapes of the same shape (1)', true],
      ['Shapes with the same text (1)', true],
      ['Shapes of the same colour (1)', true],
    ])
  })

  it('names the way back, greyed out', () => {
    useDoc.getState().createSubDiagram(id)
    useDoc.getState().enterDiagram(id)
    const back = entry(buildContextMenu({ type: 'empty' }, AT), 'Back to “Test”')
    expect(back.disabled).toBe(true)
    back.onSelect?.()
    expect(useDoc.getState().doc.openDiagramId).toBeTruthy()
  })
})
