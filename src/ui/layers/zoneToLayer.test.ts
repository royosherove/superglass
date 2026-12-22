import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { moveToLayer } from '../inspector/edits'
import { moveSelectionTo } from './layerOps'

/** What stands in the zone and may move, the shape in it that is locked, and a shape beside the zone. */
const INSIDE: ID[] = ['one', 'two', 'three']
const LOCKED: ID = 'fixed'
const BESIDE: ID = 'loose'

/** "Yard" holds a zone with three shapes and a locked one, and a shape beside the zone. "Roof" is empty. */
function drawing(): ArchDocument {
  const doc = createDocument('Zones')
  doc.layers = [createLayer('Yard', 0, 'yard'), createLayer('Roof', 1, 'roof')]
  doc.groundLayerId = 'yard'
  for (const node of [
    createNode({ id: 'zone', layerId: 'yard', kind: 'zone', x: 0, z: 0, size: { width: 800, depth: 600 } }),
    createNode({ id: 'one', layerId: 'yard', x: -300, z: -200 }),
    createNode({ id: 'two', layerId: 'yard', x: -100, z: 150 }),
    createNode({ id: 'three', layerId: 'yard', x: 90, z: -230 }),
    { ...createNode({ id: LOCKED, layerId: 'yard', x: -280, z: 60 }), locked: true },
    createNode({ id: BESIDE, layerId: 'yard', x: 900, z: 0 }),
  ]) {
    doc.nodes[node.id] = node
  }
  return doc
}

const doc = () => useDoc.getState().doc
const onLayer = (layerId: ID) =>
  Object.values(doc().nodes)
    .filter((node) => node.layerId === layerId)
    .map((node) => node.id)
    .sort()
const places = () => Object.fromEntries(Object.values(doc().nodes).map((node) => [node.id, { ...node.position }]))
const said = () => useUI.getState().toasts.at(-1)?.message

beforeEach(() => {
  useDoc.getState().setDocument(drawing())
  useUI.setState({ activeLayerId: 'yard', selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
})

/** The two functions behind the four doors that name a layer: each is handed the selection and the layer. */
const DOORS: Array<[string, (layerId: ID) => void]> = [
  ['by the right click, the bar over a shape and Properties', (layerId) => moveToLayer(useUI.getState().selection.nodeIds, layerId)],
  ['by the list of layers', (layerId) => moveSelectionTo(layerId)],
]

describe.each(DOORS)('a selected zone moved to another layer %s', (_door, moveTo) => {
  const send = (selected: readonly ID[]) => {
    useUI.getState().select({ nodeIds: [...selected], edgeIds: [] })
    moveTo('roof')
  }

  it('takes the shapes that stand in it and leaves the locked one', () => {
    send(['zone'])
    expect(onLayer('roof')).toEqual(['zone', ...INSIDE].sort())
    expect(onLayer('yard')).toEqual([LOCKED, BESIDE].sort())
  })

  it('keeps every place', () => {
    const before = places()
    send(['zone'])
    expect(places()).toEqual(before)
  })

  it('counts the zone and what went with it in the sentence', () => {
    send(['zone'])
    expect(said()).toBe('Moved 4 shapes to “Roof”.')
  })

  it('is one step of Undo for the zone and what went with it', () => {
    const steps = useDoc.getState().past.length
    send(['zone'])
    expect(useDoc.getState().past.length).toBe(steps + 1)
    useDoc.getState().undo()
    expect(onLayer('roof')).toEqual([])
  })

  it('moves a shape once that is selected with its zone', () => {
    send(['two', 'zone'])
    expect(onLayer('roof')).toEqual(['zone', ...INSIDE].sort())
    expect(said()).toBe('Moved 4 shapes to “Roof”.')
  })

  it('takes a zone that stands in the zone with its own shapes', () => {
    useDoc.getState().apply(
      (draft) => {
        draft.nodes.pen = createNode({ id: 'pen', layerId: 'yard', kind: 'zone', x: 250, z: 120, size: { width: 240, depth: 200 } })
        draft.nodes.penned = createNode({ id: 'penned', layerId: 'yard', x: 260, z: 130 })
      },
      { history: false },
    )
    send(['zone'])
    expect(onLayer('roof')).toEqual(['zone', 'pen', 'penned', ...INSIDE].sort())
  })

  it('moves a shape alone as before', () => {
    send(['two'])
    expect(onLayer('roof')).toEqual(['two'])
    expect(said()).toBe('Moved 1 shape to “Roof”.')
  })
})
