import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { AUTO_ON_DARK } from '../workMark/auto'
import { flowLines, MOST_FLOWING } from './flowLines'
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

  it('has the marked shapes alone where the data flow stands down', () => {
    const doc = starts(['a', 'b'])
    doc.nodes.b.mark = { color: '#009e73' }
    expect(flowLines(doc.nodes, null, true)).toEqual({ lines: [{ key: 'b', name: 'Shape b', color: '#009e73', shapeId: 'b' }], more: 0 })
  })
})
