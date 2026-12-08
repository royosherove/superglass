import { describe, expect, it } from 'vitest'
import { readFactory } from './graph'
import { stationIdOf } from './stationId'
import { doorway } from './testcases'
import { factoryDoc } from './testkit'

describe('a shape of a diagram as the record names it', () => {
  it('is its own id on the top diagram', () => {
    expect(stationIdOf('reviewer', '')).toBe('reviewer')
  })

  it('stands behind the shape that holds its diagram, however deep', () => {
    expect(stationIdOf('lint', 'build')).toBe('build/lint')
    expect(stationIdOf('lint', 'pipeline/build')).toBe('pipeline/build/lint')
  })

  it('is the name the graph gives every shape and connector, on the top diagram and inside a shape', () => {
    const spec = doorway()
    const doc = factoryDoc(spec.shapes, spec.connectors, spec.inner)
    const graph = readFactory(doc)
    const inside = [...graph.stations.values()].filter((station) => station.parent !== null)
    expect(inside.length).toBeGreaterThan(0)
    for (const station of graph.stations.values()) expect(stationIdOf(station.nodeId, station.parent ?? '')).toBe(station.id)
    for (const link of graph.links.values()) expect(stationIdOf(link.edgeId, graph.stations.get(link.from)?.parent ?? '')).toBe(link.id)
  })
})
