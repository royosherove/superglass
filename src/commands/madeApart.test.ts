import { beforeEach, describe, expect, it } from 'vitest'
import { bakeryStack } from '../model/testing/bakeryStack'
import type { ArchDocument, Vec2 } from '../model/types'
import { addBoxAt, addConnectedCopy, addConnectedPick, addCopyWithLoop, connectShapes, layerLetGoOn, placeShape, spotBeside } from '../scene/interaction/create'
import { apartOnStage, downOnStage } from '../store/apartOnStage'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { arrangeShapes } from '../ui/connectors/arrange/commands'
import { putIn } from '../ui/putIn/make'
import { copySelection, duplicateSelection, laySankey, pasteText } from './clipboard'
import { addConnectedShape } from './connectedShape'
import { dropArmedShape } from './place'

/*
 * What a command makes where the flat view lays the layers of a drawing apart. A thing that is made beside a shape
 * is the thing that the 3D view makes, to the unit; one that is made at a place of the page lands on the layer whose
 * part the place lies in, at the place that belongs to it there.
 */

const store = () => useDoc.getState()
const shown = (id: string) => apartOnStage(store().doc).nodes[id]

function begin(viewMode: '2d' | '3d', selected: string[]): void {
  useUI.setState({ toasts: [], editing: null, tool: 'select', placing: null, viewMode, appMode: 'basic' })
  store().setDocument(bakeryStack())
  useUI.setState({ activeLayerId: 'Kitchen' })
  useUI.getState().select({ nodeIds: selected })
}

/** What is new or elsewhere since the drawing was opened: each shape without its id, which is another every time. */
function changed(from: ArchDocument): unknown[] {
  return Object.values(store().doc.nodes)
    .filter((shape) => from.nodes[shape.id] !== shape)
    .map(({ layerId, kind, position, size }) => ({ layerId, kind, position, size }))
    .sort((a, b) => a.position.x - b.position.x || a.position.z - b.position.z)
}

function madeIn(viewMode: '2d' | '3d', selected: string[], make: () => unknown): unknown[] {
  begin(viewMode, selected)
  const { doc } = store()
  make()
  const made = changed(doc)
  expect(made.length, `something is made in ${viewMode}`).toBeGreaterThan(0)
  store().undo()
  expect(store().doc.nodes, 'one Undo takes it back').toEqual(doc.nodes)
  return made
}

describe('what a command makes beside a shape, where the flat view lays the layers apart', () => {
  it.each<[string, string[], () => unknown]>([
    ['a copy in place', ['Shop1'], duplicateSelection],
    ['a copy of shapes of two layers', ['Shop2', 'Stores1'], duplicateSelection],
    ['a paste beside what was copied', ['Kitchen2', 'Kitchen3'], () => pasteText(copySelection()!)],
    ['a connected shape', ['Kitchen1'], () => addConnectedShape('right')],
    ['a connected shape on the layer below', ['Kitchen1'], () => addConnectedShape('below')],
    ['a zone round the selected shape', ['Kitchen1'], () => putIn({ concept: null })],
    ['shapes that are arranged', ['Kitchen1', 'Kitchen2', 'Kitchen3', 'Kitchen4'], () => arrangeShapes('right')],
    ['the shape that a click on a dot adds', ['Stores1'], () => addConnectedCopy('Stores1', 'e', spotBeside(shown('Stores1'), 'e', 20))],
  ])('%s is what the 3D view makes', (_, selected, make) => {
    expect(madeIn('2d', selected, make)).toEqual(madeIn('3d', selected, make))
    expect(useUI.getState().toasts.filter(({ message }) => message.includes('laid apart'))).toEqual([])
  })
})

it('a copy stands clear of what the page shows round its original, and so in the part of its layer', () => {
  begin('2d', ['Kitchen1'])
  duplicateSelection()
  const [copy] = useUI.getState().selection.nodeIds
  // Above the original lies the part of the shop on the page; in the 3D view that place is free.
  expect(store().doc.nodes[copy]).toMatchObject({ layerId: 'Kitchen', position: { x: -300, z: 0 } })
})

/** The place of the page under a shape of that layer, `by` further, and the place of the file that belongs to it. */
function under(id: string, by: Vec2): { page: Vec2; file: Vec2 } {
  const { layerId, position } = shown(id)
  const page = { x: position.x + by.x, z: position.z + by.z }
  return { page, file: { x: page.x, z: page.z - (downOnStage(store().doc)!.get(layerId) ?? 0) } }
}

describe('what is made at a place of the page, where the flat view lays the layers apart', () => {
  beforeEach(() => begin('2d', []))

  it.each<[string, string, (at: Vec2) => string | null]>([
    ['a shape that is dropped', 'Stores', (at) => placeShape({ kind: 'box' }, at, false)],
    ['a zone that is dropped', 'Shop', (at) => placeShape({ kind: 'zone' }, at, false)],
    ['a free text', 'Stores', (at) => placeShape({ kind: 'text' }, at, false)],
    ['a box by a double click', 'Shop', addBoxAt],
    ['the same shape at the end of a pulled connector', 'Stores', (at) => addConnectedCopy('Kitchen1', 's', at, layerLetGoOn('Kitchen1', at))],
    ['a picked shape at the end of a pulled connector', 'Shop', (at) => addConnectedPick('Kitchen1', 'n', at, { kind: 'cylinder' })],
  ])('%s lands on the layer in whose part it was let go, which is then the one in hand', (_, layer, make) => {
    const { page, file } = under(`${layer}4`, { x: 260, z: 40 })
    const id = make(page)!
    expect(store().doc.nodes[id]).toMatchObject({ layerId: layer, position: file })
    expect(useUI.getState()).toMatchObject({ activeLayerId: layer, selection: { nodeIds: [id] } })
    store().undo()
    expect(store().doc.nodes[id]).toBeUndefined()
  })

  it('a loop pulled out to an empty place leads to a shape of its own layer there', () => {
    const { page, file } = under('Stores1', { x: 300, z: 60 })
    const id = addCopyWithLoop('Stores1', 'e', page)!
    expect(store().doc.nodes[id]).toMatchObject({ layerId: 'Stores', position: file })
  })

  it('the shape in the hand lands by Enter on the layer that the middle of the view shows', () => {
    useUI.getState().startPlacing({ kind: 'box' })
    dropArmedShape()
    // No stage is up: the middle is the corner of the page where both axes are 0, in the part of the top layer.
    expect(useUI.getState().activeLayerId).toBe('Shop')
    const [id] = useUI.getState().selection.nodeIds
    expect(store().doc.nodes[id].layerId).toBe('Shop')
  })

  it('a Sankey of rows is laid whole on the layer that the middle of the view shows', () => {
    const { doc } = store()
    expect(laySankey([{ from: 'Mill', to: 'Bakery', value: 6 }, { from: 'Bakery', to: 'Shop', value: 4 }])).toBe('laid')
    const bars = Object.values(store().doc.nodes).filter((shape) => !doc.nodes[shape.id])
    expect(bars.map((bar) => bar.layerId)).toEqual(['Shop', 'Shop', 'Shop'])
    expect(useUI.getState().toasts).toEqual([])
  })

  it('a place on a locked layer takes nothing, and its name is said', () => {
    store().updateLayer('Stores', { locked: true })
    const before = store().doc
    expect(placeShape({ kind: 'box' }, under('Stores1', { x: 0, z: 0 }).page, false)).toBeNull()
    expect(store().doc).toBe(before)
    expect(useUI.getState().toasts.map(({ message }) => message).join()).toContain('Stores')
  })

  it('a connector joins shapes of two parts, and neither moves', () => {
    const { nodes } = store().doc
    const id = connectShapes('Shop1', 'Stores2', 'auto', true)!
    expect(store().doc.edges[id]).toMatchObject({ source: { nodeId: 'Shop1' }, target: { nodeId: 'Stores2' } })
    expect(store().doc.nodes).toBe(nodes)
  })

  it('a shape that is dropped into a zone goes with it when the zone is moved in the 3D view', () => {
    useUI.getState().select({ nodeIds: ['Stores1'] })
    putIn({ concept: null })
    const zone = Object.values(store().doc.nodes).find((shape) => shape.kind === 'zone')!
    const id = placeShape({ kind: 'box' }, shown('Stores1').position, false)!
    const { position } = store().doc.nodes[id]
    expect(zone.layerId).toBe('Stores')
    expect([Math.abs(position.x - zone.position.x) < zone.size.width / 2, Math.abs(position.z - zone.position.z) < zone.size.depth / 2]).toEqual([true, true])
  })
})
