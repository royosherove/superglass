import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, DiagramContent, ID } from '../model/types'
import { exampleDocument, examples } from '../samples/list'
import { ticketToPullRequest } from '../samples/factory/ticketToPullRequest'
import { arrangedLeaves, leftToFixIn, ordersIn } from './arrangedLeaves'
import { ROUTE_WORK } from './check'
import { countCrossings } from './connectorCrossings'
import { layoutDiagram } from './layout'
import { fewestCrossings, ORDERS_WORK_AT_MOST, swapped } from './layoutOrders'
import type { Finished, OrdersAsked, Ordering } from './layoutOrders'
import { applyOps } from './ops'

/** Eighteen drawings of three to five thin layers: each shape as [name, kind, layer, x, z, width, depth], each line by the places of its two shapes. */
interface Thin {
  layers: number
  shapes: Array<[string, 'tile' | 'box' | 'text' | 'zone', number, number, number, number, number]>
  lines: Array<[number, number]>
}
const THIN = JSON.parse(readFileSync(new URL('./testing/layout/thin-layers.json', import.meta.url), 'utf8')) as Thin[]

function drawn({ layers, shapes, lines }: Thin): ArchDocument {
  const doc = createDocument('Bakery')
  doc.layers = Array.from({ length: layers }, (_, at) => createLayer(`Layer ${at + 1}`, at, `l${at + 1}`))
  doc.groundLayerId = 'l1'
  shapes.forEach(([label, kind, layer, x, z, width, depth], at) => {
    const looks = kind === 'tile' ? { concept: 'service' } : { kind: kind === 'box' ? ('roundedBox' as const) : kind }
    const node = createNode({ id: `n${at}`, layerId: `l${layer + 1}`, label, x, z, ...looks })
    doc.nodes[node.id] = { ...node, size: { ...node.size, width, depth } }
  })
  lines.forEach(([from, to], at) => {
    doc.edges[`e${at}`] = createEdge({ id: `e${at}`, source: `n${from}`, target: `n${to}` })
  })
  return doc
}

const everyLayer = (doc: ArchDocument): ID[] => doc.layers.map((layer) => layer.id)

/** The drawing laid out on a copy, its connectors with their sides, and what that leaves: with other orders tried, or not. */
function laid(before: ArchDocument, asked?: OrdersAsked) {
  const doc = structuredClone(before)
  const { moved } = layoutDiagram(doc, { layerIds: everyLayer(doc), grid: doc.settings.gridSize, orders: asked }, leftToFixIn(before, null))
  const places = JSON.stringify(Object.values(doc.nodes).map((node) => [node.id, node.position, node.size]))
  const { findings } = arrangedLeaves(before, doc, null, moved)
  return { doc, moved, places, toFix: findings.length, crossings: countCrossings(structuredClone(doc)) }
}

const sum = (counts: readonly number[]): number => counts.reduce((all, one) => all + one, 0)

describe('a layout tries other orders where connectors cross', () => {
  const each = THIN.map((thin) => {
    const before = drawn(thin)
    return { before, found: laid(before), tried: laid(before, ordersIn(before, null)) }
  })

  it('leaves at most ten of the twenty-eight crossings of eighteen drawings of thin layers', () => {
    expect(sum(each.map(({ found }) => found.crossings))).toBe(28)
    expect(sum(each.map(({ tried }) => tried.crossings))).toBeLessThanOrEqual(10)
  })

  it('sends no single shape past the other end of a long flow, however few connectors would cross then', () => {
    const before = ticketToPullRequest()
    const line = before.layers.find((layer) => layer.name === 'The line')?.id as ID
    const doc = structuredClone(before)
    layoutDiagram(doc, { layerIds: [line], grid: doc.settings.gridSize, orders: ordersIn(before, null) }, leftToFixIn(before, null))
    const inOrder = (one: ArchDocument): string[] => Object.values(one.nodes).filter((node) => node.layerId === line).sort((a, b) => a.position.x - b.position.x).map((node) => node.label)
    expect(inOrder(doc)).toEqual(['New ticket', 'Coding agent', 'Pull request', 'CI pipeline', 'Reviewer agent', 'Main branch'])
  })

  it('leaves no drawing with more crossings or more to fix than the order it finds by itself', () => {
    for (const { found, tried } of each) {
      expect(tried.crossings).toBeLessThanOrEqual(found.crossings)
      expect(tried.toFix).toBeLessThanOrEqual(found.toFix)
    }
  })

  it('lays a drawing in which nothing crosses out as it would without the tries', () => {
    const clear = each.filter(({ found }) => found.crossings === 0)
    expect(clear.length).toBeGreaterThan(5)
    for (const { found, tried } of clear) expect(tried.places).toBe(found.places)
  })

  it('moves nothing when it is asked a second time', () => {
    for (const { tried } of each) expect(laid(tried.doc, ordersIn(tried.doc, null)).moved).toEqual([])
  })

  it('keeps every shape on its layer', () => {
    for (const { before, tried } of each) for (const node of Object.values(tried.doc.nodes)) expect(node.layerId).toBe(before.nodes[node.id].layerId)
  })
})

describe('a layout holds the order that the tries found beside the one of the arranger, both finished', () => {
  const before = drawn(THIN[3])
  const placesIn = (content: DiagramContent): string => JSON.stringify(Object.values(content.nodes).map((node) => [node.id, node.position, node.size]))
  const own = laid(before).places
  const found = laid(before, ordersIn(before, null)).places
  /** The places that a layout takes where its two orders are said to end so, and how often it asked. */
  const taken = (ofOwn: Finished | null, ofFound: Finished | null) => {
    let asked = 0
    const finished = (content: DiagramContent): Finished | null => {
      asked++
      return placesIn(content) === own ? ofOwn : ofFound
    }
    return { places: laid(before, { ...ordersIn(before, null), finished }).places, asked }
  }

  it('takes the one of the arranger where it ends with fewer crossings', () => {
    expect(found).not.toBe(own)
    expect(taken({ crossings: 4, toFix: 0 }, { crossings: 6, toFix: 0 })).toEqual({ places: own, asked: 2 })
  })

  it('keeps the one that the tries found where both end with as many', () => {
    expect(taken({ crossings: 4, toFix: 0 }, { crossings: 4, toFix: 0 }).places).toBe(found)
  })

  it('keeps the one that the tries found where the other leaves more to fix, or where one is not counted', () => {
    expect(taken({ crossings: 4, toFix: 1 }, { crossings: 6, toFix: 0 }).places).toBe(found)
    expect(taken(null, { crossings: 6, toFix: 0 }).places).toBe(found)
    expect(taken({ crossings: 4, toFix: 0 }, null).places).toBe(found)
  })

  it('finishes nothing where the order of the arranger stands', () => {
    const clear = THIN.map(drawn).find((doc) => laid(doc).crossings === 0) as ArchDocument
    let asked = 0
    laid(clear, { ...ordersIn(clear, null), finished: () => (asked++, null) })
    expect(asked).toBe(0)
  })
})

/** Two rows of `size` shapes, each shape of the first joined to the one opposite in the second, counted from the other end. */
function crossed(size: number): ArchDocument {
  const doc = createDocument('Bicycle shop')
  const layer = doc.layers[0].id
  const add = (id: ID, x: number, z: number): void => void (doc.nodes[id] = createNode({ id, concept: 'service', layerId: layer, label: id, x, z }))
  for (let at = 0; at < size; at++) {
    add(`from${at}`, 0, at * 200)
    add(`to${at}`, 400, at * 200)
  }
  for (let at = 0; at < size; at++) doc.edges[`e${at}`] = createEdge({ id: `e${at}`, source: `from${at}`, target: `to${size - 1 - at}` })
  return doc
}

describe('the operation layout', () => {
  const layout = { op: 'layout', force: true }

  it('tries other orders of the whole drawing and of the shapes that are named', () => {
    const before = drawn(THIN[3])
    expect(laid(before).crossings).toBe(9)
    for (const how of [layout, { op: 'layout', shapes: Object.keys(before.nodes) }]) {
      expect(countCrossings(applyOps(before, [how]).doc)).toBeLessThanOrEqual(1)
    }
  })

  it('leaves an example with no more crossings than the order of the arranger does, its connectors cured', () => {
    const before = exampleDocument(examples().find(({ id }) => id === 'data-flows') as ReturnType<typeof examples>[number])
    const { doc, results } = applyOps(before, [{ ...layout, direction: 'right' }])
    expect(countCrossings(structuredClone(doc))).toBeLessThanOrEqual(4)
    expect((results[0] as { findings: number }).findings).toBe(0)
  })

  it('takes the order that it finds by itself where no work is left for tries', () => {
    const before = drawn(THIN[3])
    expect(laid(before, ordersIn(before, null, 0)).places).toBe(laid(before).places)
  })

  it('answers with what one press of undo takes back: every shape that moved', () => {
    const before = drawn(THIN[3])
    const { doc, results } = applyOps(before, [layout])
    const moved = Object.values(doc.nodes).filter((node) => JSON.stringify(node.position) !== JSON.stringify(before.nodes[node.id].position))
    expect((results[0] as { ids: ID[] }).ids).toEqual(moved.map((node) => node.id))
  })
})

describe('the search for fewer crossings', () => {
  const doc = crossed(2)
  /**
   * A layout of one line of units whose count is made up: `of` says it of the line as it then stands. What is laid
   * out again stands. `stays`: the drawing stands as a layout left it, with its units from last to first.
   */
  function search(line: readonly ID[], of: (line: string) => { crossings: number; toFix?: number }, workAtMost = ORDERS_WORK_AT_MOST, stays = false, goesOn?: boolean) {
    const counted: string[] = []
    let told = 0
    const best = fewestCrossings(
      doc,
      (drawing, order: Ordering) => {
        const again = drawing !== doc
        const now = again ? [...(drawing as ArchDocument).name] : order.asTheyStand ? [...line].reverse() : [...line]
        swapped(now, (id) => id, order.swaps)
        return { content: { ...doc, name: now.join('') } as ArchDocument, moved: ['a'], movedHere: again || (order.asTheyStand && stays) ? [] : ['a'], lines: [[now]] }
      },
      {
        workAtMost,
        routeWork: ROUTE_WORK,
        told: (units) => (told += units),
        crossings: (arranged, _moved, count) => {
          const now = (arranged as ArchDocument).name
          counted.push(now)
          count(100_000)
          return of(now).crossings
        },
        toFix: (arranged) => of((arranged as ArchDocument).name).toFix ?? 0,
        ...(goesOn !== undefined && { goesOn: () => goesOn }),
      },
    )
    return { counted, told, end: (best.content as ArchDocument).name }
  }
  /** Pairs of a line that stand against the alphabet. */
  const against = (line: string): number => [...line].flatMap((a, at) => [...line.slice(at + 1)].filter((b) => b < a)).length

  it('changes pairs about until nothing crosses', () => {
    expect(search(['d', 'b', 'c', 'a'], (line) => ({ crossings: against(line) })).end).toBe('abcd')
  })

  it('counts once where nothing crosses, and keeps the order found', () => {
    const { end, counted } = search(['b', 'a'], () => ({ crossings: 0 }))
    expect(end).toBe('ba')
    expect(counted).toEqual(['ba'])
  })

  it('takes no order that leaves more to fix, however few of its connectors cross', () => {
    expect(search(['b', 'a'], (line) => (line === 'ba' ? { crossings: 3 } : { crossings: 0, toFix: 1 })).end).toBe('ba')
  })

  it('keeps the order that stands where an earlier layout left it', () => {
    const { end } = search(['c', 'b', 'a'], (line) => ({ crossings: line === 'cba' ? 3 : 1 }), undefined, true)
    expect(end).toBe('abc')
  })

  it('ends at its bound of work, and tells what it did', () => {
    const { counted, told } = search([...'zyxwvut'], (line) => ({ crossings: 1 + against(line) }), 500_000)
    expect(counted.length).toBeLessThanOrEqual(6)
    expect(told).toBe(counted.length * 100_000)
  })

  it('gets further within the same bound where it goes on behind a gain, and comes to the first pairs again', () => {
    const of = (line: string) => ({ crossings: against(line) })
    const [anew, on] = [false, true].map((goesOn) => search([...'badcfehg'], of, 3_500_000, false, goesOn))
    expect(against(on.end)).toBeLessThan(against(anew.end))
    expect(search([...'cab'], of, undefined, false, true).end).toBe('abc')
  })

  it('begins at the order that stands where that crosses less, in a drawing whose tries go on behind a gain', () => {
    const of = (line: string) => ({ crossings: 1 + against(line) })
    expect(search([...'hgfedcba'], of, 300_000, false, true).end).toBe('abcdefgh')
    expect(search([...'hgfedcba'], of, 300_000).end).not.toBe('abcdefgh')
  })

  it('counts nothing where the bound has no room for two counts of the drawing', () => {
    const { end, counted } = search(['b', 'a'], () => ({ crossings: 3 }), 1_000)
    expect(end).toBe('ba')
    expect(counted).toEqual([])
  })

  it('changes about only pairs that stand in the line', () => {
    const line = ['a', 'b', 'c']
    swapped(line, (id) => id, [['a', 'c'], ['b', 'x'], ['c', 'b']])
    expect(line).toEqual(['b', 'c', 'a'])
  })
})
