// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNode } from '../model/defaults'
import { group, groupsOf } from '../model/group'
import type { ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { moveToLayer } from '../ui/inspector/edits'
import { moveSelectionTo } from '../ui/layers/layerOps'
import { registerAllCommands } from './defs'
import { doc, node, resetApp, sampleDocument, select } from './defs/testkit'
import { sendShapes } from './layerSend'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

const GROUP: ID[] = ['a', 'b', 'c']
const store = () => useDoc.getState()
const layersOf = (ids: readonly ID[]) => [...new Set(ids.map((id) => node(id).layerId))]
const layerNamed = (name: string) => doc().layers.find((layer) => layer.name === name)?.id

/** The test kit's diagram with a fourth shape on "Base": a, b and c are one group there, z is in none. */
beforeAll(() => registerAllCommands())
beforeEach(() => {
  const drawing = sampleDocument()
  drawing.nodes.z = createNode({ id: 'z', layerId: 'base', x: 720, z: 0, label: 'Loose' })
  group(drawing, GROUP, 'u1')
  resetApp(drawing)
})

/** Runs a door and says on how many layers the three stood in each step that the store wrote meanwhile. */
function layersInEachStep(door: () => void): number[] {
  const seen: number[] = []
  const stop = useDoc.subscribe((now, was) => {
    if (now.doc !== was.doc) seen.push(layersOf(GROUP).length)
  })
  door()
  stop()
  return seen
}

describe('a whole group sent to another layer arrives as a group', () => {
  it.each([
    ['one layer up, as the keys and the carry send it', () => sendShapes(GROUP, 1), 'Mid'],
    ['two layers up', () => sendShapes(GROUP, 2), 'Top'],
    ['by the list of layers', () => (select(GROUP), moveSelectionTo('top')), 'Top'],
    ['by Properties, the bar over a shape and the right click', () => moveToLayer(GROUP, 'mid'), 'Mid'],
  ])('%s', (_door, send, arrives) => {
    expect(groupsOf(doc())).toEqual([GROUP])
    const steps = store().past.length
    expect(layersInEachStep(send).every((layers) => layers === 1)).toBe(true)
    expect(layersOf(GROUP)).toEqual([layerNamed(arrives)])
    expect(groupsOf(doc())).toEqual([GROUP])
    expect(node('z').layerId).toBe('base')
    expect(store().past.length).toBe(steps + 1)
    store().undo()
    expect(layersOf(GROUP)).toEqual(['base'])
    expect(groupsOf(doc())).toEqual([GROUP])
  })

  it('onto a layer that the send makes, below the lowest', () => {
    const before = doc().layers.length
    expect(layersInEachStep(() => sendShapes(GROUP, -1)).every((layers) => layers === 1)).toBe(true)
    expect(doc().layers).toHaveLength(before + 1)
    expect(layersOf(GROUP)).toHaveLength(1)
    expect(layersOf(GROUP)).not.toEqual(['base'])
    expect(groupsOf(doc())).toEqual([GROUP])
    store().undo()
    expect(doc().layers).toHaveLength(before)
    expect(groupsOf(doc())).toEqual([GROUP])
  })

  it('one of its shapes sent alone is out of the group, and the two that stay are a group', () => {
    sendShapes(['a'], 1)
    expect(node('a').layerId).toBe('mid')
    expect(groupsOf(doc())).toEqual([['b', 'c']])
    store().undo()
    expect(groupsOf(doc())).toEqual([GROUP])
  })
})
