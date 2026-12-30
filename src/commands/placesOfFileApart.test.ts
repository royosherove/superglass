import { beforeAll, describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import type { Fix } from '../factory/advice'
import { giveTeam } from '../factory/teams'
import { createEdge, createNode } from '../model/defaults'
import { bakeryStack } from '../model/testing/bakeryStack'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { applyFix } from '../ui/factory/build/actions'
import { setEdgeRouting } from '../ui/inspector/edits'
import { registerAllCommands } from './defs'
import { layLegend } from './defs/legendOfLines'
import { runCommand } from './registry'

/*
 * What plans on the drawing of the file and writes its places: where the flat view lays the layers apart it leaves
 * the very drawing that it leaves in the 3D view, and is not refused.
 */

const store = () => useDoc.getState()

/** The bakery with a bent connector in the kitchen, one that joins two layers, two teams and a shape with a diagram inside. */
function bakery(): ArchDocument {
  const doc = bakeryStack()
  doc.nodes.Kitchen5 = createNode({ id: 'Kitchen5', layerId: 'Kitchen', kind: 'box', label: 'Kitchen 5', x: 0, z: 460, size: { width: 160, depth: 120 } })
  doc.edges.bent = { ...createEdge({ id: 'bent', source: 'Kitchen1', target: 'Kitchen5' }), waypoints: [{ x: 150, z: 60 }, { x: 150, z: 400 }] }
  doc.edges.across = { ...createEdge({ id: 'across', source: 'Shop4', target: 'Kitchen4' }), waypoints: [{ x: 520, z: 150 }, { x: 540, z: 330 }] }
  giveTeam(doc, ['Shop1', 'Kitchen1', 'Kitchen2'], 'Sales')
  giveTeam(doc, ['Shop2', 'Stores1', 'Stores3', 'Kitchen3'], 'Repairs')
  return applyOps(doc, [
    { op: 'createSubDiagram', shape: 'Stores4', id: 'cellar' },
    { op: 'addShape', diagram: 'cellar', id: 'flour', label: 'Flour', position: { x: 0, z: 0 } },
    { op: 'addShape', diagram: 'cellar', id: 'salt', label: 'Salt', position: { x: 300, z: 0 } },
  ]).doc
}

/** A drawing by what its shapes and connectors say, without the ids that are another every time. */
function said({ nodes, edges, layers }: ArchDocument): unknown {
  const name = (id: string) => nodes[id]?.label ?? id
  return {
    shapes: Object.values(nodes).map(({ label, kind, layerId, position, size }) => ({ label, kind, layer: layers.find(({ id }) => id === layerId)?.name, position, size })),
    connectors: Object.values(edges).map(({ source, target, routing, waypoints }) => ({ from: { ...source, nodeId: name(source.nodeId) }, to: { ...target, nodeId: name(target.nodeId) }, routing, waypoints })),
  }
}

async function after(viewMode: '2d' | '3d', selection: { nodeIds?: string[]; edgeIds?: string[] }, act: () => unknown): Promise<ArchDocument> {
  useUI.setState({ toasts: [], editing: null, tool: 'select', viewMode, appMode: 'factory' })
  store().setDocument(structuredClone(bakery()))
  useUI.setState({ activeLayerId: 'Kitchen', toasts: [] })
  useUI.getState().select(selection)
  const before = store().doc
  await act()
  const left = store().doc
  expect(left, `something is written in ${viewMode}`).not.toBe(before)
  expect(useUI.getState().toasts.map(({ message }) => message).filter((message) => message.includes('laid apart'))).toEqual([])
  return left
}

const addsAnOven: Fix = {
  id: 'oven',
  label: 'Add an oven',
  say: 'Added an oven.',
  apply: (draft) => {
    draft.nodes.oven = createNode({ id: 'oven', layerId: 'Kitchen', kind: 'box', label: 'Oven', x: 640, z: 40 })
    return { nodes: ['oven'], edges: [] }
  },
}

beforeAll(() => registerAllCommands())

describe('a command that writes places of the file, where the flat view lays the layers apart', () => {
  it.each<[string, { nodeIds?: string[]; edgeIds?: string[] }, () => unknown]>([
    ['Reverse, of a bent connector', { edgeIds: ['bent'] }, () => runCommand('style.reverse')],
    ['Reverse, of a connector between two layers', { edgeIds: ['across'] }, () => runCommand('style.reverse')],
    ['another kind of line', { edgeIds: ['bent'] }, () => setEdgeRouting(['bent'], 'curved')],
    ['Arrange in lanes by team', {}, () => runCommand('arrange.lanes.team')],
    ['the way back from the lanes', {}, async () => (await runCommand('arrange.lanes.team'), runCommand('arrange.lanes.back'))],
    ['a legend', {}, () => layLegend({})],
    ['Unwrap', { nodeIds: ['Stores4'] }, () => runCommand('diagram.unwrap')],
    ['a fix that brings a shape', {}, () => applyFix({ id: 'f', code: 'x', at: { node: 'Kitchen1' }, fixes: [addsAnOven] } as never, addsAnOven)],
  ])('%s leaves what the 3D view leaves', async (_, selection, act) => {
    const flat = said(await after('2d', selection, act))
    expect(flat).toEqual(said(await after('3d', selection, act)))
  })
})
