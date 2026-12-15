import { describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { EXTENT, WORLD } from '../model/validate'
import { layoutDiagram, pastAFile } from './layout'
import { LAYOUT_DIRECTIONS, LAYOUT_STRATEGY_NAMES } from './layoutStrategies'
import { applyOps, createFromOps } from './ops'
import type { OpResult } from './ops'
import { acrossAnEdge, atTheEdge, deepOnOneSpot, furthest, groupApart, manySmallOneWide, nested, piled, zoneOfTwoLarge } from './testing/pastAFile'
import { crowded, placesOf, yard } from './testing/yard'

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

describe('what of an arrangement a drawing file cannot hold', () => {
  /** The shapes of a drawing as its first layer is arranged, and what a file cannot hold of them. */
  const arrangedPast = (doc: ArchDocument, strategy: 'flow' | 'grid') => {
    const { moved } = layoutDiagram(doc, { layerIds: [doc.layers[0].id], grid: doc.settings.gridSize, strategy })
    return pastAFile(moved.map((id) => doc.nodes[id]))
  }

  it('counts the shapes outside the drawing and the zones fitted too large, and nothing in a drawing that fits', () => {
    expect(arrangedPast(piled(7), 'grid')).toEqual({ shapes: 0, zones: 0, large: false })
    expect(arrangedPast(deepOnOneSpot(), 'flow')).toMatchObject({ shapes: 4, zones: 0 })
    expect(arrangedPast(zoneOfTwoLarge(), 'grid')).toMatchObject({ shapes: 0, zones: 1 })
  })

  it('says where the shapes alone are wider than a drawing: long or wide shapes are, far ones are not', () => {
    expect([arrangedPast(deepOnOneSpot(), 'flow').large, arrangedPast(manySmallOneWide(), 'grid').large]).toEqual([true, true])
    expect([arrangedPast(groupApart(), 'grid').large, arrangedPast(atTheEdge(), 'flow').large]).toEqual([false, false])
    expect([arrangedPast(manySmallOneWide(), 'grid').shapes > 0, arrangedPast(groupApart(), 'grid').shapes > 0, arrangedPast(atTheEdge(), 'flow').shapes > 0]).toEqual([true, true, true])
  })
})

describe('a layout whose places or sizes a drawing file cannot hold', () => {
  const SMALLER = 'Make the largest shapes smaller first.'
  const NEARER = 'Move the shapes that stand far from the middle of the drawing nearer to it first.'
  const OF_THE_ZONE = 'Make the shapes in that zone smaller, or take some out of it, first.'
  const refused = (would: string, advice: string, at = 0): string => `ops[${at}] (layout): this arrangement would ${would}, so nothing is arranged. ${advice}`
  const outside = (shapes: string): string => `set ${shapes} outside what a position may be (${-WORLD} to ${WORLD})`
  const tooLarge = (zones: string): string => `make ${zones} larger than a side may be (${EXTENT})`
  it('refuses a grid that would set shapes outside the drawing, says how many, and leaves the document as it was', () => {
    const doc = groupApart()
    const was = structuredClone(doc)
    expect(refusal(doc, { strategy: 'grid' })).toBe(refused(outside('6 shapes'), NEARER))
    expect(doc).toEqual(was)
  })

  it('refuses a flow that would set shapes outside the drawing', () => {
    expect(refusal(deepOnOneSpot(), {})).toBe(refused(outside('4 shapes'), SMALLER))
  })

  it('refuses a layout that would fit a zone to a side longer than a side may be, a flow and a grid', () => {
    for (const strategy of LAYOUT_STRATEGY_NAMES) expect(refusal(zoneOfTwoLarge(), { strategy })).toBe(refused(tooLarge('1 zone'), OF_THE_ZONE))
  })

  it('refuses the same way where "shapes" or "layer" says what to arrange', () => {
    const twelve = Object.keys(groupApart().nodes)
    expect(refusal(groupApart(), { strategy: 'grid', shapes: twelve })).toBe(refused(outside('6 shapes'), NEARER))
    expect(refusal(groupApart(), { strategy: 'grid', layer: 'Layer 1' })).toBe(refused(outside('6 shapes'), NEARER))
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
    expect(() => applyOps(doc, [{ op: 'updateShape', shape: 's0', label: 'Renamed' }, { op: 'layout', strategy: 'grid', force: true }])).toThrow(refused(outside('6 shapes'), NEARER, 1))
    expect(doc).toEqual(was)
  })

  /**
   * The layout carried out: nothing outside the drawing, no zone too large, no shape across the edge of its zone.
   * With "force": a drawing that the way out left tidy is arranged all the same.
   */
  const carriedOut = (doc: ArchDocument, fields: Record<string, unknown>): ArchDocument => {
    const { doc: after, result } = arranged(doc, { ...fields, force: true })
    expect(result.ids?.length).toBeGreaterThan(0)
    expect([furthest(after) <= WORLD, acrossAnEdge(after)]).toEqual([true, []])
    for (const node of Object.values(after.nodes)) expect(Math.max(node.size.width, node.size.depth)).toBeLessThanOrEqual(EXTENT)
    return after
  }

  it('carries out what its sentence advises where shapes stand far from the middle: the same layout once they stand nearer', () => {
    expect(refusal(groupApart(), { strategy: 'grid' })).toContain(NEARER)
    const nearer = groupApart()
    nearer.nodes.g1.position = { x: -400, z: 0 }
    nearer.nodes.g2.position = { x: 400, z: 0 }
    expect(furthest(carriedOut(nearer, { strategy: 'grid' }))).toBeLessThan(10_000)

    for (const strategy of LAYOUT_STRATEGY_NAMES) {
      expect(refusal(atTheEdge(), { strategy })).toMatch(new RegExp(`would set [12] shapes? outside .*, so nothing is arranged\\. ${NEARER}$`))
      const middle = atTheEdge()
      for (const node of Object.values(middle.nodes)) node.position = { x: 0, z: 0 }
      carriedOut(middle, { strategy })
    }
  })

  it('carries out what its sentence advises where the shapes alone are wider than a drawing: the same layout once the largest are smaller', () => {
    expect(refusal(deepOnOneSpot(), {})).toContain(SMALLER)
    const shorter = deepOnOneSpot()
    for (const node of Object.values(shorter.nodes)) node.size = { ...node.size, depth: 1000 }
    carriedOut(shorter, {})

    expect(refusal(manySmallOneWide(), { strategy: 'grid' })).toMatch(new RegExp(`would set \\d+ shapes outside .*, so nothing is arranged\\. ${SMALLER}$`))
    const narrower = manySmallOneWide()
    narrower.nodes.wide.size = { ...narrower.nodes.wide.size, width: 1000 }
    carriedOut(narrower, { strategy: 'grid' })
  })

  it('carries out what its sentence advises for a zone: the same layout once its shapes are smaller, or once one is taken out', () => {
    for (const strategy of LAYOUT_STRATEGY_NAMES) {
      const smaller = zoneOfTwoLarge()
      for (const id of ['s0', 's1']) smaller.nodes[id].size = { ...smaller.nodes[id].size, width: 20_000, depth: 20_000 }
      expect(carriedOut(smaller, { strategy }).nodes.zone.size).not.toEqual(zoneOfTwoLarge().nodes.zone.size)

      const oneOut = zoneOfTwoLarge()
      oneOut.nodes.s1.position = { x: 300_000, z: 0 }
      carriedOut(oneOut, { strategy })
    }
  })

  it('leaves a tidy drawing as it is, and does not advise "force" where the layout with it would be refused', () => {
    const tidy = (): ArchDocument => {
      const doc = groupApart()
      Object.keys(piled(10).nodes).forEach((id, at) => (doc.nodes[id].position = { x: (at % 5) * 400, z: Math.floor(at / 5) * 400 }))
      return doc
    }
    const kept = arranged(tidy(), { strategy: 'grid' })
    expect(kept.result).toMatchObject({ kept: true, ids: [] })
    expect(placesOf(kept.doc.nodes)).toEqual(placesOf(tidy().nodes))
    expect(kept.warnings[0]).toMatch(/^ops\[0\] \(layout\): left the arrangement as it is: .* would have moved \d+ shapes\.$/)
    expect(kept.warnings.join(' ')).not.toContain('force')
    expect(refusal(tidy(), { strategy: 'grid', force: true })).toMatch(/would set \d+ shapes outside/)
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

  it('keeps its verdict whatever says which zone holds which: zones of one size, locked zones between, chains side by side, turned zones, two layers', () => {
    const verdict = (doc: ArchDocument): string => {
      const said = refusal(doc, { force: true })
      return said === TOO_DEEP ? 'refused' : said === 'not refused' ? 'carried out' : said
    }
    const zonesOf = (doc: ArchDocument) => Object.values(doc.nodes).filter((node) => node.kind === 'zone')
    /** The zones of `nested`, each changed by its place in the file. */
    const nestedWith = (zones: number, change: (zone: ArchDocument['nodes'][string], at: number) => void): ArchDocument => {
      const doc = nested(zones)
      zonesOf(doc).forEach(change)
      return doc
    }
    // Zones of one size on one spot: the order of the file alone says which holds which.
    const oneSize = (zones: number): ArchDocument => nestedWith(zones, (zone) => (zone.size = { ...zone.size, width: 1000, depth: 1000 }))
    expect([verdict(oneSize(100)), verdict(oneSize(101))]).toEqual(['carried out', 'refused'])
    // A locked zone is not arranged and counts for no depth.
    const everySecondLocked = (zones: number): ArchDocument => nestedWith(zones, (zone, at) => (zone.locked = at % 2 === 1))
    expect([verdict(everySecondLocked(180)), verdict(everySecondLocked(202))]).toEqual(['carried out', 'refused'])
    const turned = (zones: number): ArchDocument => nestedWith(zones, (zone, at) => (zone.rotation = at % 90))
    expect([verdict(turned(100)), verdict(turned(101))]).toEqual(['carried out', 'refused'])

    /** Two chains of 100 zones side by side and, with `under`, one more zone that holds both. */
    const twoChains = (under: boolean): ArchDocument => {
      const doc = piled(3)
      const layerId = doc.layers[0].id
      const zone = (id: string, x: number, width: number, depth: number) => (doc.nodes[id] = createNode({ id, layerId, kind: 'zone', x, z: 0, label: id, size: { width, depth } }))
      for (const [chain, x] of [['left', 0], ['right', 50_000]] as const) for (let at = 0; at < 100; at++) zone(`${chain}${at}`, x, 40_000 - at * 30, 40_000 - at * 30)
      if (under) zone('under', 25_000, EXTENT, EXTENT / 2)
      return doc
    }
    expect([verdict(twoChains(false)), verdict(twoChains(true))]).toEqual(['carried out', 'refused'])

    const onTwoLayers = nested(60)
    onTwoLayers.layers.push({ ...onTwoLayers.layers[0], id: 'second', name: 'Second' })
    for (const node of Object.values(nested(60).nodes)) onTwoLayers.nodes[`second-${node.id}`] = { ...node, id: `second-${node.id}`, layerId: 'second' }
    expect(verdict(onTwoLayers)).toBe('carried out')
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
