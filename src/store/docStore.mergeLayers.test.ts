import { beforeEach, describe, expect, it } from 'vitest'
import { useDoc } from './docStore'

const s = () => useDoc.getState()
const names = () => s().doc.layers.map((l) => l.name)

/** Three layers, bottom to top: Data (the ground), Services, People; a shape on each and a connector across two. */
function stack() {
  const data = s().doc.layers[0].id
  s().updateLayer(data, { name: 'Data' })
  const services = s().addLayer({ relativeTo: data, where: 'above', name: 'Services' })
  const people = s().addLayer({ relativeTo: services, where: 'above', name: 'People' })
  const db = s().addNode({ layerId: data, label: 'Orders DB', x: 0, z: 0 })
  const api = s().addNode({ layerId: services, label: 'Orders', x: 0, z: 200 })
  const user = s().addNode({ layerId: people, label: 'User', x: 0, z: 400 })
  const edge = s().addEdge({ source: api, target: db }) as string
  return { data, services, people, db, api, user, edge }
}

beforeEach(() => {
  s().newDocument('Test')
})

describe('merging layers', () => {
  it('moves the shapes of the others to the topmost of them, which keeps its name, and is one undo step', () => {
    const { data, services, people, db, api, user, edge } = stack()
    s().updateNode(db, { lift: 12 })
    const before = s().past.length
    const kept = s().mergeLayers([data, services])
    expect(kept).toBe(services)
    expect(s().past.length).toBe(before + 1)
    expect(names()).toEqual(['Services', 'People'])
    expect(s().doc.nodes[db].layerId).toBe(services)
    expect(s().doc.nodes[api].layerId).toBe(services)
    expect(s().doc.nodes[user].layerId).toBe(people)
    // Where a shape stood, and how high it was lifted, is as it was; its connector too.
    expect(s().doc.nodes[db].position).toEqual({ x: 0, z: 0 })
    expect(s().doc.nodes[db].lift).toBe(12)
    expect(s().doc.edges[edge]).toMatchObject({ source: { nodeId: api }, target: { nodeId: db } })
    // The ground layer was merged away: the merged layer stands at elevation 0 now.
    expect(s().doc.groundLayerId).toBe(services)

    s().undo()
    expect(names()).toEqual(['Data', 'Services', 'People'])
    expect(s().doc.nodes[db].layerId).toBe(data)
    expect(s().doc.groundLayerId).toBe(data)
    s().redo()
    expect(names()).toEqual(['Services', 'People'])
  })

  it('merges into the layer that is named, and takes them in the order of the stack however they were named', () => {
    const { data, services, people, db, api, user } = stack()
    expect(s().mergeLayers([people, data, services], data)).toBe(data)
    expect(names()).toEqual(['Data'])
    for (const id of [db, api, user]) expect(s().doc.nodes[id].layerId).toBe(data)
    expect(s().doc.groundLayerId).toBe(data)
  })

  it('leaves the ground layer alone when it is not one of them', () => {
    const { data, services, people } = stack()
    expect(s().mergeLayers([people, services])).toBe(people)
    expect(names()).toEqual(['Data', 'People'])
    expect(s().doc.groundLayerId).toBe(data)
  })

  it('keeps the colour, the lock and the visibility of the layer that stays', () => {
    const { services, people } = stack()
    s().updateLayer(people, { visible: false, locked: true, color: '#ff00aa' })
    s().mergeLayers([services, people])
    const layer = s().doc.layers.find((l) => l.id === people)
    expect(layer).toMatchObject({ name: 'People', visible: false, locked: true, color: '#ff00aa' })
  })

  it('does nothing, and makes no undo step, with fewer than two layers of the diagram', () => {
    const { data, services } = stack()
    const before = s().past.length
    const doc = s().doc
    expect(s().mergeLayers([data])).toBeNull()
    expect(s().mergeLayers([])).toBeNull()
    expect(s().mergeLayers([data, 'nope'])).toBeNull()
    expect(s().mergeLayers([data, data])).toBeNull()
    expect(s().past.length).toBe(before)
    expect(s().doc).toBe(doc)
    // An `into` that is not one of them is passed over: the topmost stays.
    expect(s().mergeLayers([data, services], 'nope')).toBe(services)
  })
})
