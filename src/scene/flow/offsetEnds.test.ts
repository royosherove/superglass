import { describe, expect, it } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import type { FlowPacket } from '../../sim/engine'
import { docOf } from '../../sim/testkit'
import { buildTopology } from '../../sim/topology'
import { createPacketBuffers, writePackets } from './packetBuffers'
import type { PacketLook } from './packetBuffers'

/**
 * Connector ends can sit anywhere along a side (docs/ARCHITECTURE.md §4.14). The flow has nothing of its own to
 * do about that: packets ride the route the router gives, wherever its ends are. This holds it to that, with
 * the real router.
 */

const look: PacketLook = { dark: true, background: [0, 0, 0], fade: null, view: null }

function shapes(sourceOffset?: number, targetOffset?: number) {
  return docOf(
    [
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 480, z: 0 },
    ],
    [{ id: 'ab', source: 'a', target: 'b', sourceSide: 'e', targetSide: 'w', sourceOffset, targetOffset }],
  )
}

function packetAt(t: number): FlowPacket {
  return { id: 1, edgeId: 'ab', t, color: '#ff0000', size: 6, reverse: false }
}

describe('packets on a connector whose ends are off the middle of their sides', () => {
  it('start and end where the connector does, and stay on its line all the way', () => {
    const plain = getRoutes(shapes()).get('ab')!
    const doc = shapes(0.8, -0.8)
    const routes = getRoutes(doc)
    const route = routes.get('ab')!
    // The offsets moved both ends along their sides: towards the south on one shape, the north on the other.
    expect(route.pointAt(0).z - plain.pointAt(0).z).toBeGreaterThan(10)
    expect(plain.pointAt(1).z - route.pointAt(1).z).toBeGreaterThan(10)

    const topology = buildTopology(doc, routes)
    expect(topology.edges.get('ab')!.length).toBeCloseTo(route.length, 6)
    const buffers = createPacketBuffers(64)
    for (const t of [0, 0.001, 0.2, 0.4, 0.5, 0.6, 0.8, 0.999, 1]) {
      expect(writePackets([packetAt(t)], routes, topology, look, buffers).spheres).toBe(1)
      const on = route.pointAt(t)
      expect(buffers.matrices[12]).toBeCloseTo(on.x, 0)
      expect(buffers.matrices[14]).toBeCloseTo(on.z, 0)
    }
    // The first packet leaves from the offset point, not from the middle of the side.
    writePackets([packetAt(0)], routes, topology, look, buffers)
    expect(Math.abs(buffers.matrices[14] - plain.pointAt(0).z)).toBeGreaterThan(10)
  })
})
