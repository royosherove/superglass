import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { AUTO_ON_DARK } from '../workMark/auto'
import { flowLines, MOST_FLOWING, THE_LOOPS } from './flowLines'
import { docOf, straightRoutes } from './testkit'
import { buildTopology } from './topology'
import type { BroughtIn } from './topology'

const AUTO = AUTO_ON_DARK.map(({ color }) => color)

/** Each shape of `ids` sends to the one shape "Store". */
function starts(ids: string[]): ArchDocument {
  return docOf(
    [...ids.map((id, row) => ({ id, kind: 'box' as const, label: `Shape ${id}`, x: 0, z: row * 200 })), { id: 's', kind: 'box', label: 'Store', x: 400, z: 0 }],
    ids.map((id) => ({ id: `${id}s`, source: id, target: 's' })),
  )
}

const graphOf = (doc: ArchDocument, comesIn?: ReadonlyMap<string, readonly BroughtIn[]>) => buildTopology(doc, straightRoutes(doc), undefined, comesIn)

describe('the lines of the list of colours of the data flow', () => {
  it('has a line for each shape marked by hand, at rest and while data flows, with the shape it names', () => {
    const doc = starts(['a'])
    doc.nodes.a.mark = { color: '#cc79a7' }
    const line = { key: 'a', name: 'Shape a', color: '#cc79a7', shapeId: 'a' }
    expect(flowLines(doc.nodes, graphOf(doc), false)).toEqual({ lines: [line], more: 0 })
    expect(flowLines(doc.nodes, graphOf(doc), true)).toEqual({ lines: [line], more: 0 })
  })

  it('names no starting point at rest, and each with the colour Auto gave it while data flows, in the order of the document', () => {
    const doc = starts(['a', 'b'])
    expect(flowLines(doc.nodes, graphOf(doc), false)).toEqual({ lines: [], more: 0 })
    expect(flowLines(doc.nodes, graphOf(doc), true)).toEqual({
      lines: [
        { key: 'a', name: 'Shape a', color: AUTO[0], shapeId: 'a' },
        { key: 'b', name: 'Shape b', color: AUTO[1], shapeId: 'b' },
      ],
      more: 0,
    })
  })

  it('names what comes in from outside first, by the shape outside and with no shape of the diagram, in the order of the diagram above', () => {
    const doc = starts(['a', 'b'])
    const comesIn = new Map([['a', [{ color: '#111111', from: 'Second', place: 1 }, { color: '#222222', from: 'First', place: 0 }]]])
    const { lines } = flowLines(doc.nodes, graphOf(doc, comesIn), true)
    expect(lines.slice(0, 2)).toEqual([
      { key: 'outside 0', name: 'First', color: '#222222', outside: true },
      { key: 'outside 1', name: 'Second', color: '#111111', outside: true },
    ])
  })

  it('keeps the shapes marked by hand before what flows, and counts what flows past its most lines', () => {
    const doc = starts(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'])
    doc.nodes.a.mark = { color: '#cc79a7' }
    const graph = graphOf(doc)
    const coloured = graph.sources.filter((id) => graph.nodes.get(id)?.auto).length
    const { lines, more } = flowLines(doc.nodes, graph, true)
    expect(lines[0]).toEqual({ key: 'a', name: 'Shape a', color: '#cc79a7', shapeId: 'a' })
    expect(lines).toHaveLength(1 + MOST_FLOWING)
    expect(coloured).toBeGreaterThan(MOST_FLOWING)
    expect(more).toBe(coloured - MOST_FLOWING)
  })

  it('has one line for the loops after the lines of the colours, while data flows and arrowheads travel round a loop: its word, no shape, and what it is picked by where a colour would be', () => {
    const doc = starts(['a', 'b'])
    const { lines, more } = flowLines(doc.nodes, graphOf(doc), true, true)
    expect(lines.map((line) => line.name)).toEqual(['Shape a', 'Shape b', 'Loops'])
    expect(lines[2]).toEqual({ key: 'the-loops', name: 'Loops', color: THE_LOOPS })
    expect(THE_LOOPS).not.toMatch(/^#/)
    expect(more).toBe(0)
  })

  it('has no line for the loops at rest, where the data flow stands down, where no arrowhead travels, and where the list has no line of a colour', () => {
    const doc = starts(['a', 'b'])
    doc.nodes.s.mark = { color: '#009e73' }
    const names = (graph: ReturnType<typeof graphOf> | null, flowing: boolean, loopsTravel?: boolean) => flowLines(doc.nodes, graph, flowing, loopsTravel).lines.map((line) => line.name)
    expect(names(graphOf(doc), false, true)).toEqual(['Store'])
    expect(names(null, true, true)).toEqual(['Store'])
    expect(names(graphOf(doc), true)).toEqual(['Store', 'Shape a', 'Shape b'])
    const one = starts(['a'])
    expect(flowLines(one.nodes, graphOf(one), true, true)).toEqual({ lines: [], more: 0 })
  })

  it('does not count the line of the loops among the most lines of what flows', () => {
    const doc = starts(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'])
    const graph = graphOf(doc)
    const without = flowLines(doc.nodes, graph, true)
    const { lines, more } = flowLines(doc.nodes, graph, true, true)
    expect(lines).toEqual([...without.lines, { key: 'the-loops', name: 'Loops', color: THE_LOOPS }])
    expect(lines).toHaveLength(MOST_FLOWING + 1)
    expect(more).toBe(without.more)
  })

  it('names everything that flows where the list is whole, in the order of the folded list, and says how many lines a fold would hide', () => {
    const doc = starts(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'])
    doc.nodes.a.mark = { color: '#cc79a7' }
    const graph = graphOf(doc)
    const coloured = graph.sources.filter((id) => graph.nodes.get(id)?.auto).length
    const folded = flowLines(doc.nodes, graph, true, true)
    const whole = flowLines(doc.nodes, graph, true, true, true)
    expect(whole.lines).toHaveLength(1 + coloured + 1)
    expect(whole.lines.slice(0, 1 + MOST_FLOWING)).toEqual(folded.lines.slice(0, -1))
    expect(whole.lines.at(-1)).toEqual(folded.lines.at(-1))
    expect(whole.lines.slice(1 + MOST_FLOWING, -1).map((line) => line.shapeId)).toEqual(graph.sources.filter((id) => graph.nodes.get(id)?.auto).slice(MOST_FLOWING))
    expect([folded.more, whole.more]).toEqual([coloured - MOST_FLOWING, coloured - MOST_FLOWING])
  })

  it('shows seven lines of what flows and counts none, and six with the count of the rest from eight on: a fold never hides one line alone', () => {
    const seven = starts(['a', 'b', 'c', 'd', 'e', 'f', 'g'])
    const eight = starts(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
    const shown = (doc: ArchDocument, whole?: boolean) => flowLines(doc.nodes, graphOf(doc), true, false, whole)
    expect([shown(seven).lines.length, shown(seven).more]).toEqual([MOST_FLOWING + 1, 0])
    expect(shown(seven, true)).toEqual(shown(seven))
    expect([shown(eight).lines.length, shown(eight).more]).toEqual([MOST_FLOWING, 2])
    expect([shown(eight, true).lines.length, shown(eight, true).more]).toEqual([MOST_FLOWING + 2, 2])
  })

  it('is one list, whole or folded, at rest and where a fold would hide no line', () => {
    const doc = starts(['a', 'b', 'c'])
    doc.nodes.s.mark = { color: '#009e73' }
    const graph = graphOf(doc)
    expect(flowLines(doc.nodes, graph, false, false, true)).toEqual(flowLines(doc.nodes, graph, false))
    expect(flowLines(doc.nodes, graph, true, false, true)).toEqual(flowLines(doc.nodes, graph, true))
    expect(flowLines(doc.nodes, graph, true, false, true).more).toBe(0)
  })

  it('has the marked shapes alone where the data flow stands down', () => {
    const doc = starts(['a', 'b'])
    doc.nodes.b.mark = { color: '#009e73' }
    expect(flowLines(doc.nodes, null, true)).toEqual({ lines: [{ key: 'b', name: 'Shape b', color: '#009e73', shapeId: 'b' }], more: 0 })
  })
})
