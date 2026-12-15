import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { EXTENT, WORLD } from '../model/validate'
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

describe('a layout whose places or sizes a drawing file cannot hold', () => {
  const ADVICE = 'Arrange fewer shapes at a time with "shapes" or "layer", or move shapes that stand far apart nearer first.'
  const refused = (would: string, at = 0): string => `ops[${at}] (layout): this arrangement would ${would}, so nothing is arranged. ${ADVICE}`
  const outside = (shapes: string): string => `set ${shapes} outside what a position may be (${-WORLD} to ${WORLD})`
  const tooLarge = (zones: string): string => `make ${zones} larger than a side may be (${EXTENT})`
  const furthest = (doc: ArchDocument): number => Math.max(...Object.values(doc.nodes).flatMap((node) => [Math.abs(node.position.x), Math.abs(node.position.z)]))

  /** Ten shapes lying on one another and, on the layer named, the two shapes of one group that stand most of the drawing apart. */
  function groupApart(layerOfGroup?: string): ArchDocument {
    const doc = piled(10)
    const layerId = layerOfGroup ?? doc.layers[0].id
    doc.nodes.g1 = { ...createNode({ id: 'g1', layerId, x: -900_000, z: 0, label: 'G1' }), groupId: 'pair' }
    doc.nodes.g2 = { ...createNode({ id: 'g2', layerId, x: 900_000, z: 0, label: 'G2' }), groupId: 'pair' }
    return doc
  }
  /** Two dozen narrow shapes as deep as a shape may be, on one spot: a flow to the right sets them one in a row. */
  function deepOnOneSpot(): ArchDocument {
    const doc = piled(24)
    for (const node of Object.values(doc.nodes)) Object.assign(node, { position: { x: 0, z: 0 }, size: { ...node.size, width: 600, depth: EXTENT } })
    return doc
  }
  /** A zone that holds two shapes which fill more than half of the longest side each. */
  function zoneOfTwoLarge(): ArchDocument {
    const doc = piled(2)
    for (const node of Object.values(doc.nodes)) node.size = { ...node.size, width: 60_000, depth: 60_000 }
    doc.nodes.zone = createNode({ id: 'zone', layerId: doc.layers[0].id, kind: 'zone', x: 0, z: 0, label: 'Zone', size: { width: 90_000, depth: 90_000 } })
    return doc
  }

  it('refuses a grid that would set shapes outside the drawing, says how many, and leaves the document as it was', () => {
    const doc = groupApart()
    const was = structuredClone(doc)
    expect(refusal(doc, { strategy: 'grid' })).toBe(refused(outside('6 shapes')))
    expect(doc).toEqual(was)
  })

  it('refuses a flow that would set shapes outside the drawing', () => {
    expect(refusal(deepOnOneSpot(), {})).toBe(refused(outside('4 shapes')))
  })

  it('refuses a layout that would fit a zone to a side longer than a side may be, a flow and a grid', () => {
    for (const strategy of LAYOUT_STRATEGY_NAMES) expect(refusal(zoneOfTwoLarge(), { strategy })).toBe(refused(tooLarge('1 zone')))
  })

  it('refuses the same way where "shapes" or "layer" says what to arrange', () => {
    const twelve = Object.keys(groupApart().nodes)
    expect(refusal(groupApart(), { strategy: 'grid', shapes: twelve })).toBe(refused(outside('6 shapes')))
    expect(refusal(groupApart(), { strategy: 'grid', layer: 'Layer 1' })).toBe(refused(outside('6 shapes')))
  })

  it('carries out a layout whose furthest shape comes to stand at the edge itself, and refuses it one step further', () => {
    const near = (shift: number): ArchDocument => {
      const doc = piled(4)
      for (const node of Object.values(doc.nodes)) node.position = { x: node.position.x + shift, z: node.position.z }
      return doc
    }
    for (const strategy of LAYOUT_STRATEGY_NAMES) {
      const toTheEdge = 999_000 + WORLD - furthest(arranged(near(999_000), { strategy }).doc)
      expect(furthest(arranged(near(toTheEdge), { strategy }).doc)).toBe(WORLD)
      expect(refusal(near(toTheEdge + 20), { strategy })).toMatch(/would set [12] shapes? outside what a position may be/)
    }
  })

  it('leaves nothing of a batch whose layout is refused after other operations', () => {
    const doc = groupApart()
    const was = structuredClone(doc)
    expect(() => applyOps(doc, [{ op: 'updateShape', shape: 's0', label: 'Renamed' }, { op: 'layout', strategy: 'grid', force: true }])).toThrow(refused(outside('6 shapes'), 1))
    expect(doc).toEqual(was)
  })

  it('carries out what the sentence advises: fewer shapes, one layer, or the same layout once the shapes stand nearer', () => {
    const loose = Object.keys(piled(10).nodes)
    const some = arranged(groupApart(), { strategy: 'grid', shapes: loose })
    expect(some.result.say).toBe('Arranged 10 shapes.')
    expect(furthest(some.doc)).toBe(900_000)

    const inTheZone = arranged(zoneOfTwoLarge(), { shapes: ['s0', 's1'] })
    expect(inTheZone.result.say).toBe('Arranged 2 shapes.')
    expect(inTheZone.doc.nodes.zone.size).toEqual(zoneOfTwoLarge().nodes.zone.size)

    const twoLayers = (): ArchDocument => {
      const doc = groupApart('second')
      doc.layers.push({ ...doc.layers[0], id: 'second', name: 'Second' })
      doc.nodes.beside = createNode({ id: 'beside', layerId: 'second', x: 0, z: 0, label: 'Beside' })
      return doc
    }
    expect(refusal(twoLayers(), { strategy: 'grid' })).toContain(outside('12 shapes'))
    expect(arranged(twoLayers(), { strategy: 'grid', layer: 'Layer 1' }).result.ids).toHaveLength(10)

    const nearer = applyOps(groupApart(), [
      { op: 'updateShape', shape: 'g1', position: { x: -400, z: 0 } },
      { op: 'updateShape', shape: 'g2', position: { x: 400, z: 0 } },
      { op: 'layout', strategy: 'grid' },
    ])
    expect(furthest(nearer.doc)).toBeLessThan(10_000)
  })

  it('names both where shapes would stand outside and a zone would be too large, in 300 letters at the most and with no label of the drawing', () => {
    const doc = groupApart()
    for (const [id, node] of Object.entries(zoneOfTwoLarge().nodes)) doc.nodes[`large-${id}`] = { ...node, id: `large-${id}`, layerId: doc.layers[0].id, label: `Large ${id}` }
    const said = refusal(doc, { strategy: 'grid' })
    expect(said).toMatch(/^ops\[0\] \(layout\): this arrangement would set \d+ shapes outside what a position may be \(-1000000 to 1000000\) and would make 1 zone larger than a side may be \(100000\), so nothing is arranged\. /)
    // With the most shapes that a drawing holds in both counts.
    const atTheMost = said.replace('ops[0] (layout): ', '').replace(/\d+ shapes/, '20000 shapes').replace('1 zone', '20000 zones')
    expect(atTheMost).toContain('20000 shapes outside')
    expect(atTheMost).toContain('20000 zones larger')
    expect(atTheMost.length).toBeLessThanOrEqual(300)
    expect(Object.values(doc.nodes).filter((node) => said.includes(node.label) || said.includes(`"${node.id}"`))).toEqual([])
  })
})

describe('a layout of zones that stand deep inside one another', () => {
  const TOO_DEEP = 'ops[0] (layout): this drawing has zones more than 100 deep inside one another, which is more than a layout arranges. Take zones out of one another first, or arrange some shapes with "shapes".'
  /** So many zones, each inside the one before, and in the innermost so many shapes lying on one another. */
  function nested(deep: number, shapes = 3): ArchDocument {
    const doc = piled(shapes)
    for (let at = 0; at < deep; at++) {
      const side = EXTENT - at * 30
      doc.nodes[`z${at}`] = createNode({ id: `z${at}`, layerId: doc.layers[0].id, kind: 'zone', x: 0, z: 0, label: `Z${at}`, size: { width: side, depth: side } })
    }
    return doc
  }

  it('arranges zones 100 deep and refuses zones 101 deep in one sentence, a flow and a grid', () => {
    for (const strategy of LAYOUT_STRATEGY_NAMES) {
      expect(arranged(nested(100), { strategy }).result.ids).toContain('z99')
      const doc = nested(101)
      const was = structuredClone(doc)
      expect(refusal(doc, { strategy })).toBe(TOO_DEEP)
      expect(doc).toEqual(was)
    }
  })

  it('refuses zones 3,000 deep in the same sentence', () => {
    expect(refusal(nested(3000), {})).toBe(TOO_DEEP)
  })

  it('refuses zones 101 deep too where the check finds nothing to fix and the layout would only be tried', () => {
    expect(refusal(nested(101, 1), {})).toBe(TOO_DEEP)
  })

  it('carries out what the sentence advises: some shapes with "shapes", or the layout once a zone is taken out', () => {
    expect(arranged(nested(101), { shapes: ['s0', 's1', 's2'] }).result.say).toBe('Arranged 3 shapes.')
    const { results } = applyOps(nested(101), [{ op: 'updateShape', shape: 'z100', position: { x: 300_000, z: 0 } }, { op: 'layout' }])
    expect(results[1].ids).toContain('z99')
  })
})
