import { beforeEach, describe, expect, it } from 'vitest'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { moveToLayer } from '../../ui/inspector/edits'
import type { MenuActionItem } from '../../ui/kit'
import { buildContextMenu } from './contextMenu'
import { actions, rowNamed } from './menuTestkit'

/**
 * The right click's "Move to layer" is the bar's door (`moveToLayer` of ui/inspector/edits.ts): what a row does to
 * the document, to the layer in hand and in words is what the bar's row does, a hidden layer included.
 */

const AT = { x: 400, y: 300 }

/** The row of a layer in the right click's "Move to layer", for the one shape. */
function row(layerName: string): MenuActionItem {
  const menu = rowNamed(buildContextMenu({ type: 'node', id: 'a' }, AT), 'Move to layer')
  const found = actions(menu?.submenu ?? []).find((item) => item.label === layerName)
  if (!found) throw new Error(`No row "${layerName}" in "Move to layer"`)
  return found
}

/** What a door left behind: the document, the layer in hand, the count of undo steps and the last sentence. */
function left() {
  const { doc, past } = useDoc.getState()
  const { activeLayerId, toasts } = useUI.getState()
  return { doc, activeLayerId, steps: past.length, said: toasts.at(-1)?.message }
}

describe('the right click\'s "Move to layer"', () => {
  let base = ''
  let upper = ''

  beforeEach(() => {
    useDoc.getState().newDocument('Doors')
    base = useDoc.getState().doc.layers[0].id
    upper = useDoc.getState().addLayer({ relativeTo: base, where: 'above', name: 'Upper' })
    useDoc.getState().addNode({ id: 'a', layerId: base })
    // A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on the layer `a` leaves.
    useDoc.getState().addNode({ id: 'stays', layerId: base })
    useUI.setState({ selection: { nodeIds: ['a'], edgeIds: [] }, activeLayerId: base, toasts: [] })
  })

  const upperLayer = () => useDoc.getState().doc.layers.find((layer) => layer.id === upper)

  it('shows a hidden layer first, in the same undo step as the move, and says so', () => {
    useDoc.getState().updateLayer(upper, { visible: false })
    const before = useDoc.getState().past.length
    row('Upper').onSelect?.()
    expect(useDoc.getState().doc.nodes.a.layerId).toBe(upper)
    expect(upperLayer()?.visible).toBe(true)
    expect(left()).toMatchObject({ activeLayerId: upper, steps: before + 1, said: 'Moved 1 shape to “Upper”. It was hidden, so it is shown again.' })
    useDoc.getState().undo()
    expect(useDoc.getState().doc.nodes.a.layerId).toBe(base)
    expect(upperLayer()?.visible).toBe(false)
  })

  it.each([
    ['a layer that is shown', true],
    ['a hidden layer', false],
  ])('leaves what the bar\'s door leaves, for %s', (_what, visible) => {
    useDoc.getState().updateLayer(upper, { visible })
    const start = useDoc.getState().doc
    row('Upper').onSelect?.()
    const byRightClick = left()
    useDoc.getState().undo()
    expect(useDoc.getState().doc).toEqual(start)
    useUI.setState({ activeLayerId: base, toasts: [] })
    moveToLayer(['a'], upper)
    expect(left()).toEqual(byRightClick)
  })

  it('offers no locked layer and not the shape\'s own', () => {
    useDoc.getState().updateLayer(upper, { locked: true })
    expect(row('Upper').disabled).toBe(true)
    expect(row(useDoc.getState().doc.layers[0].name)).toMatchObject({ disabled: true, checked: true })
  })
})
