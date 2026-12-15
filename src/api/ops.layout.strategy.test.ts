import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { LAYOUT_DIRECTIONS, LAYOUT_STRATEGY_NAMES } from './layoutStrategies'
import { applyOps, createFromOps } from './ops'
import type { OpResult } from './ops'
import { crowded, placesOf, yard } from './testing/yard'

/** So many shapes of the usual size on one layer (s0, s1, …), each lying on the one before. */
function piled(count: number): ArchDocument {
  const doc = createDocument('Piled')
  for (let at = 0; at < count; at++) doc.nodes[`s${at}`] = createNode({ id: `s${at}`, layerId: doc.layers[0].id, x: at * 20, z: at * 20, label: `S${at}` })
  return doc
}

function arranged(doc: ArchDocument, fields: Record<string, unknown>): { doc: ArchDocument; result: OpResult; warnings: string[] } {
  const { doc: after, results, warnings } = applyOps(doc, [{ op: 'layout', ...fields }])
  return { doc: after, result: results[0], warnings }
}

const refusal = (doc: ArchDocument, fields: Record<string, unknown>): string => {
  try {
    arranged(doc, fields)
  } catch (error) {
    return (error as Error).message
  }
  return 'not refused'
}

/** How many columns and rows the shapes stand in. */
const columnsAndRows = (doc: ArchDocument, ids: readonly string[] = Object.keys(doc.nodes)): number[] => [
  new Set(ids.map((id) => doc.nodes[id].position.x)).size,
  new Set(ids.map((id) => doc.nodes[id].position.z)).size,
]

describe('the operation layout with a strategy', () => {
  it('sets every layer out in a grid, and its answer names the strategy', () => {
    const { doc, result } = arranged(piled(7), { strategy: 'grid' })
    expect(columnsAndRows(doc)).toEqual([3, 3])
    expect(result).toMatchObject({ op: 'layout', strategy: 'grid', ids: Object.keys(doc.nodes), findings: 0 })
    expect(columnsAndRows(arranged(piled(7), { strategy: 'grid', direction: 'down' }).doc)).toEqual([3, 3])
  })

  it('sets one layer out in a grid and leaves the shapes of the other layers where they are', () => {
    const before = yard()
    const ground = Object.keys(before.nodes).filter((id) => before.nodes[id].layerId === 'ground')
    const { doc, result } = arranged(before, { strategy: 'grid', layer: 'Upper', force: true })
    expect(placesOf(doc.nodes, ground)).toEqual(placesOf(before.nodes, ground))
    expect(columnsAndRows(doc, ['u1', 'u2'])).toEqual([2, 1])
    expect(result).toMatchObject({ strategy: 'grid', layers: ['upper'] })
  })

  it('sets some shapes out in a grid among themselves, and nothing else moves', () => {
    const before = yard()
    const { doc, result } = arranged(before, { strategy: 'grid', shapes: ['a', 'b', 'c', 'e'] })
    expect(columnsAndRows(doc, ['a', 'b', 'c', 'e'])).toEqual([2, 2])
    const moved = result.ids ?? []
    expect([...moved].sort()).toEqual(['a', 'b', 'c', 'e'])
    expect(result).toMatchObject({ strategy: 'grid', say: 'Arranged 4 shapes.' })
    const rest = Object.keys(before.nodes).filter((id) => !moved.includes(id))
    expect(placesOf(doc.nodes, rest)).toEqual(placesOf(before.nodes, rest))
  })

  it('sets a diagram that is made from operations out in a grid', () => {
    const shapes = ['One', 'Two', 'Three', 'Four', 'Five'].map((label) => ({ op: 'addShape', label }))
    const { doc, results } = createFromOps('Inventory', [...shapes, { op: 'layout', strategy: 'grid' }])
    expect(columnsAndRows(doc)).toEqual([3, 2])
    expect(results[results.length - 1]).toMatchObject({ op: 'layout', strategy: 'grid' })
  })

  it.each([
    ['every layer', {}],
    ['every layer, down', { direction: 'down' }],
    ['one layer', { layer: 'Upper' }],
    ['some shapes', { shapes: ['a', 'b', 'c'] }],
    ['a tidy drawing', { layer: 'ground', spacing: { node: 80 } }],
  ])('a layout that names a flow is the layout that names no strategy, place for place and word for word: %s', (_what, fields) => {
    for (const drawing of [yard, () => crowded(40, 60)]) {
      if ('shapes' in fields && !drawing().nodes.a) continue
      if ('layer' in fields && !drawing().layers.some((layer) => layer.id === 'upper' || layer.id === 'ground')) continue
      const drawn = drawing()
      const named = arranged(drawn, { ...fields, strategy: 'flow', force: !('shapes' in fields) || undefined })
      const plain = arranged(drawn, { ...fields, force: !('shapes' in fields) || undefined })
      expect(placesOf(named.doc.nodes)).toEqual(placesOf(plain.doc.nodes))
      expect(Object.values(named.doc.edges).map((edge) => [edge.id, edge.source, edge.target, edge.waypoints])).toEqual(Object.values(plain.doc.edges).map((edge) => [edge.id, edge.source, edge.target, edge.waypoints]))
      expect(named.warnings).toEqual(plain.warnings)
      expect(named.result).toEqual({ ...plain.result, strategy: 'flow' })
      expect(Object.keys(plain.result)).not.toContain('strategy')
    }
  })

  it.each([
    ['another word', 'table'],
    ['a number', 7],
    ['a list', ['grid']],
    ['a name that every object has', 'constructor'],
    ['another such name', '__proto__'],
    ['a name in capitals', 'GRID'],
    ['a very long text', 'grid'.repeat(50_000)],
  ])('refuses a strategy that is no name of the table in one sentence that lists the names, and arranges nothing: %s', (_what, strategy) => {
    const said = refusal(piled(4), { strategy })
    expect(said).toContain(`"strategy" must be one of ${LAYOUT_STRATEGY_NAMES.map((name) => `"${name}"`).join(', ')}, not `)
    expect(said.length).toBeLessThan(400)
  })

  it('still refuses a direction that is none in the sentence that lists the directions', () => {
    for (const strategy of [undefined, ...LAYOUT_STRATEGY_NAMES]) {
      expect(refusal(piled(4), { strategy, direction: 'up' })).toContain(`"direction" must be one of ${LAYOUT_DIRECTIONS.map((name) => `"${name}"`).join(', ')}, not "up".`)
    }
  })

  it('leaves a drawing in which the check finds nothing to fix as it is and says so, for a grid too, unless "force" is written', () => {
    const tidy = (): ArchDocument => {
      const doc = piled(4)
      Object.values(doc.nodes).forEach((node, at) => (node.position = { x: at * 400, z: 0 }))
      return doc
    }
    const kept = arranged(tidy(), { strategy: 'grid' })
    expect(kept.result).toEqual({ op: 'layout', ids: [], layers: kept.doc.layers.map((layer) => layer.id), kept: true, findings: 0, strategy: 'grid' })
    expect(placesOf(kept.doc.nodes)).toEqual(placesOf(tidy().nodes))
    expect(kept.warnings[0]).toMatch(/^ops\[0\] \(layout\): left the arrangement as it is: .* would have moved 4 shapes\. Add "force": true to arrange it anyway\.$/)
    const forced = arranged(tidy(), { strategy: 'grid', force: true })
    expect(columnsAndRows(forced.doc)).toEqual([2, 2])
    expect(forced.result.kept).toBeUndefined()
  })
})
