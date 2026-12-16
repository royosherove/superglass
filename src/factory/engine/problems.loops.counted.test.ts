import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument, ID } from '../../model/types'
import { readFactory } from './graph'
import { factoryDoc } from './testkit'
import type { ConnectorSpec, ShapeSpec } from './testkit'

// Every list of problems is watched: the ids of the graph that it walks are counted; the list itself is the real one.
const walked = vi.hoisted(() => ({ ids: 0 }))
vi.mock('./problems', async (importOriginal) => {
  const real = await importOriginal<typeof import('./problems')>()
  const graphProblems: typeof real.graphProblems = (parts) => {
    const stations = new Map(parts.stations)
    const idsOf = stations.keys.bind(stations)
    stations.keys = () => {
      const ids = [...idsOf()]
      walked.ids += ids.length
      return ids.values()
    }
    return real.graphProblems({ ...parts, stations })
  }
  return { ...real, graphProblems }
})

const flow = (id: string, from: string, to: string): ConnectorSpec => ({ id, from, to })
const src: ShapeSpec = { id: 'src', role: 'source', by: 'system' }
/** Says on an end of a connector of the main diagram which shape inside it goes in at (`target`) or comes out of (`source`). */
function say(doc: ArchDocument, edge: ID, end: 'source' | 'target', inside: ID): ArchDocument {
  doc.edges[edge][end].inside = inside
  return doc
}
/** A diagram inside with one loop and no number of laps: Build, Lint, Unit and back, at these places from left to right. */
const round = (x: [number, number, number] = [0, 200, 400]) => ({
  shapes: [{ id: 'build', x: x[0] }, { id: 'lint', x: x[1] }, { id: 'unit', x: x[2] }] as ShapeSpec[],
  connectors: [flow('i1', 'build', 'lint'), flow('i2', 'lint', 'unit'), flow('back', 'unit', 'build')],
})
/** A diagram inside with no loop of its own: Head, then Tail. */
const line = { shapes: [{ id: 'head' }, { id: 'tail', x: 200 }] as ShapeSpec[], connectors: [flow('i1', 'head', 'tail')] }
/** So many shapes in a row that each open the diagram `in`. */
const doors = (count: number): ShapeSpec[] => Array.from({ length: count }, (_, place) => ({ id: `d${place}`, inside: 'in', x: 200 + place * 200 }))
const inRow = (shapes: readonly ShapeSpec[]): ConnectorSpec[] => shapes.map((shape, place) => flow(`e${place}`, place === 0 ? 'src' : shapes[place - 1].id, shape.id))

/** Where each loop with no number of laps is said, with the shapes it lights: "diagram:shape (shapes)". */
function loopsSaid(doc: ArchDocument): string[] {
  return readFactory(doc)
    .problems.filter((problem) => problem.code === 'loopWithoutLimit')
    .map((problem) => `${'diagram' in problem.at ? problem.at.diagram : ''}:${'node' in problem.at ? problem.at.node : ''} (${problem.involves?.nodes.join(', ')})`)
}

describe('the shape a loop with no number of laps is said at', () => {
  it('two loops that share a shape are said once, at the first of their shapes as the drawing is read, whatever the order of the file', () => {
    const connectors = [flow('e1', 'src', 'a'), flow('ab', 'a', 'b'), flow('ba', 'b', 'a'), flow('bc', 'b', 'c'), flow('cb', 'c', 'b')]
    const shapes: ShapeSpec[] = [{ ...src, x: 0 }, { id: 'a', x: 200 }, { id: 'b', x: 400 }, { id: 'c', x: 600 }]
    expect(loopsSaid(factoryDoc(shapes, connectors))).toEqual([':a (a, b)'])
    expect(loopsSaid(factoryDoc([...shapes].reverse(), connectors))).toEqual([':a (a, b)'])
  })

  it('a loop inside a loop is said at the first shape of both as the drawing is read, also where the work comes in at another', () => {
    const connectors = [flow('e1', 'src', 'a'), flow('ab', 'a', 'b'), flow('bc', 'b', 'c'), flow('cb', 'c', 'b'), flow('cd', 'c', 'd'), flow('da', 'd', 'a')]
    expect(loopsSaid(factoryDoc([{ id: 'd', x: 800 }, { ...src, x: 0 }, { id: 'c', x: 600 }, { id: 'a', x: 200 }, { id: 'b', x: 400 }], connectors))).toEqual([':a (a, b, c, d)'])
    expect(loopsSaid(factoryDoc([{ id: 'd', x: 200 }, { ...src, x: 0 }, { id: 'c', x: 400 }, { id: 'a', x: 800 }, { id: 'b', x: 600 }], connectors))).toEqual([':d (d, a, b, c)'])
  })

  it('a loop in a diagram inside that two shapes open is said at its first shape as that diagram is read', () => {
    const two = doors(2)
    expect(loopsSaid(factoryDoc([src, ...two], inRow(two), { in: round() }))).toEqual(['in:build (build, lint, unit)'])
    expect(loopsSaid(factoryDoc([src, ...two], inRow(two), { in: round([400, 200, 0]) }))).toEqual(['in:unit (unit, build, lint)'])
  })

  it('a loop through a shape and the diagram inside it, where the shape and the first shape inside have the same place in their diagrams: said at the one the graph holds first', () => {
    const through = (shapes: ShapeSpec[]): ArchDocument =>
      say(factoryDoc(shapes, [flow('e1', 'src', 'door'), flow('e2', 'door', 'check'), flow('back', 'check', 'door')], { in: line }), 'e2', 'source', 'tail')
    // Door is the first of its page and Head the first inside it: the graph holds the shapes of the page before the ones inside.
    expect(loopsSaid(through([{ id: 'door', inside: 'in', x: 0 }, { id: 'check', x: 200 }, { ...src, x: 400 }]))).toEqual([':door (door, check)'])
    // Door is the last of its page: Head alone has the first place.
    expect(loopsSaid(through([{ ...src, x: 0 }, { id: 'check', x: 200 }, { id: 'door', inside: 'in', x: 400 }]))).toEqual(['in:head (head, tail)'])
  })

  it('a loop through two shapes that open one diagram, whose first shapes inside have the same place: said at the one the graph holds first', () => {
    const through = (shapes: ShapeSpec[]): ArchDocument =>
      say(say(factoryDoc(shapes, [flow('e1', 'src', 'p1'), flow('e2', 'p1', 'p2'), flow('e3', 'p2', 'p1')], { in: line }), 'e2', 'source', 'tail'), 'e3', 'source', 'tail')
    expect(loopsSaid(through([{ id: 'p2', inside: 'in', x: 200 }, { id: 'p1', inside: 'in', x: 0 }, { ...src, x: 400 }]))).toEqual([':p1 (p1, p2)'])
    expect(loopsSaid(through([{ id: 'p2', inside: 'in', x: 400 }, { id: 'p1', inside: 'in', x: 200 }, { ...src, x: 0 }]))).toEqual(['in:head (head, tail)'])
    expect(loopsSaid(through([{ id: 'p1', inside: 'in', x: 200 }, { id: 'p2', inside: 'in', x: 400 }, { ...src, x: 0 }]))).toEqual(['in:head (head, tail)'])
  })
})

describe('how often the list of problems walks the shapes of a graph for its loops', () => {
  beforeEach(() => {
    walked.ids = 0
  })

  it('75 shapes that open one diagram with a loop: the shapes of the graph are walked once, to find the loops', () => {
    const copies = doors(75)
    const graph = readFactory(factoryDoc([src, ...copies], inRow(copies), { in: round() }))
    expect(graph.stations.size).toBe(1 + 75 * 4)
    expect(walked.ids).toBe(graph.stations.size)
  })

  it('three loops whose first shapes have the same place in their diagrams: the order of the graph is read once for the three', () => {
    const pairs = [0, 1, 2]
    const doc = factoryDoc(
      [src, ...pairs.flatMap((pair): ShapeSpec[] => [{ id: `a${pair}`, inside: 'in', x: 200 + pair * 400 }, { id: `b${pair}`, inside: 'in', x: 400 + pair * 400 }])],
      [flow('e1', 'src', 'a0'), ...pairs.flatMap((pair) => [flow(`on${pair}`, `a${pair}`, `b${pair}`), flow(`back${pair}`, `b${pair}`, `a${pair}`)])],
      { in: line },
    )
    for (const pair of pairs) say(say(doc, `on${pair}`, 'source', 'tail'), `back${pair}`, 'source', 'tail')
    const graph = readFactory(doc)
    expect(graph.problems.filter((problem) => problem.code === 'loopWithoutLimit')).toHaveLength(1)
    expect(walked.ids).toBe(2 * graph.stations.size)
  })
})
