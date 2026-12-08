import { describe, expect, it } from 'vitest'
import { readFactory } from '../../../../factory/engine'
import { factoryDoc } from '../../../../factory/engine/testkit'
import { flattenToRoot, subDiagramsOf } from '../../../../model/diagrams'
import type { ArchDocument } from '../../../../model/types'
import { loadSample } from '../../../../samples'
import { batchWithInbox, lineWithReviewer } from './fixtures'
import { numbersNobodySet } from './numbers'

/** How many shapes run on usual numbers, the ones nobody has set (10.4 "The foot", 10.9). */

const counted = (doc: ArchDocument) => numbersNobodySet(doc, readFactory(doc))

describe('numbersNobodySet', () => {
  it('a shape counts as set when its stored factory has any field but facts', () => {
    // The test kit stores every number on every shape.
    expect(counted(lineWithReviewer())).toEqual({ taking: 5, unset: 0, say: 'Each of the 5 shapes has a number somebody set.' })
    expect(counted(batchWithInbox())).toMatchObject({ taking: 6, unset: 0 })

    const doc = lineWithReviewer()
    delete doc.nodes.model.factory
    expect(counted(doc)).toEqual({ taking: 5, unset: 1, say: '1 of 5 shapes runs on usual numbers.' })
    // What is said about a shape is not a number of a run.
    doc.nodes.agent.factory = { facts: { owner: 'Ada' } }
    expect(counted(doc)).toEqual({ taking: 5, unset: 2, say: '2 of 5 shapes run on usual numbers.' })
    // A field put back to its default is not set.
    doc.nodes.merged.factory = { workers: undefined }
    expect(counted(doc).unset).toBe(3)
    // One number is enough.
    doc.nodes.merged.factory = { workers: 2 }
    expect(counted(doc).unset).toBe(2)
  })

  it('says "All" when nobody has set anything', () => {
    const doc = lineWithReviewer()
    for (const node of Object.values(doc.nodes)) delete node.factory
    // With no numbers stored the first shape is still where work starts, and all five take part.
    expect(counted(doc)).toEqual({ taking: 5, unset: 5, say: 'All 5 shapes run on usual numbers.' })
  })

  it('on the example the owner knows: counts what is set there, and says it in one of the three forms', () => {
    const sample = loadSample('ai-software-factory')
    if (!sample) throw new Error('the sample ai-software-factory is gone')
    const graph = readFactory(sample)
    const result = numbersNobodySet(sample, graph)
    // What the sentence stands on, counted here from the document: a shape with any stored number but `facts`.
    const flat = flattenToRoot(sample)
    const inner = subDiagramsOf(flat)
    const shapes = new Map<string, boolean>()
    for (const station of graph.stations.values()) {
      if (station.role === 'none') continue
      const stored = (station.diagram === null ? flat : inner[station.diagram])?.nodes[station.nodeId]?.factory as Record<string, unknown> | undefined
      shapes.set(`${station.diagram ?? ''}:${station.nodeId}`, stored !== undefined && Object.keys(stored).some((field) => field !== 'facts' && stored[field] !== undefined))
    }
    const set = [...shapes.values()].filter(Boolean).length
    expect(result.taking).toBe(shapes.size)
    expect(result.taking).toBeGreaterThan(30)
    expect(result.unset).toBe(shapes.size - set)
    const all = `All ${result.taking} shapes run on usual numbers.`
    const some = `${result.unset} of ${result.taking} shapes ${result.unset === 1 ? 'runs' : 'run'} on usual numbers.`
    const none = `Each of the ${result.taking} shapes has a number somebody set.`
    expect(result.say).toBe(set === 0 ? all : result.unset === 0 ? none : some)
  })

  it('counts a shape of a diagram inside another shape once, however many shapes open that diagram', () => {
    const sample = loadSample('ai-software-factory')
    if (!sample) throw new Error('the sample ai-software-factory is gone')
    const graph = readFactory(sample)
    const stations = [...graph.stations.values()].filter((station) => station.role !== 'none')
    const shapes = new Set(stations.map((station) => `${station.diagram ?? ''}:${station.nodeId}`))
    expect(stations.length).toBeGreaterThan(shapes.size)
    expect(numbersNobodySet(sample, graph).taking).toBe(shapes.size)
  })

  it('finds the stored numbers of a shape inside another shape', () => {
    const doc = factoryDoc(
      [
        { id: 'src', label: 'Source', role: 'source', by: 'system', every: 600 },
        { id: 'agent', label: 'Agent', by: 'agent', inside: 'inner' },
      ],
      [{ id: 'e1', from: 'src', to: 'agent' }],
      { inner: { shapes: [{ id: 'in', label: 'In', role: 'source', by: 'system' }, { id: 'tool', label: 'Tool', by: 'system', takes: 2 }], connectors: [{ id: 'i1', from: 'in', to: 'tool' }] } },
    )
    expect(counted(doc)).toMatchObject({ taking: 4, unset: 0 })
    const inner = doc.diagrams?.inner
    if (!inner) throw new Error('the diagram inside is gone')
    delete inner.nodes.tool.factory
    expect(counted(doc)).toMatchObject({ taking: 4, unset: 1 })
  })

  it('does not count shapes that take no part, and says so when none does', () => {
    const doc = lineWithReviewer()
    const withZone = factoryDoc([{ id: 'z', kind: 'zone', label: 'Zone' }], [])
    expect(counted(withZone)).toEqual({ taking: 0, unset: 0, say: 'No shape takes part in a run.' })
    doc.nodes.z = withZone.nodes.z
    expect(counted(doc).taking).toBe(5)
  })

  it('one shape and two shapes are said as such', () => {
    const one = factoryDoc([{ id: 'a', label: 'A', role: 'source', by: 'system' }], [])
    expect(counted(one).say).toBe('The one shape has a number somebody set.')
    delete one.nodes.a.factory
    expect(counted(one).say).toBe('The one shape runs on usual numbers.')
    const two = factoryDoc([{ id: 'a', label: 'A', role: 'source', by: 'system' }, { id: 'b', label: 'B', by: 'agent' }], [{ id: 'e', from: 'a', to: 'b' }])
    for (const node of Object.values(two.nodes)) delete node.factory
    expect(counted(two).say).toBe('Both shapes run on usual numbers.')
  })
})
