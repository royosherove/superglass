import { describe, expect, it } from 'vitest'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { bandBetween, bandPoint } from '../../geometry/sankeyBand'
import type { FlowPacket } from '../../sim/engine'
import type { Vec3 } from '../../model/types'
import { straightRoute } from '../../sim/testkit'
import { assembleTopology } from '../../sim/topology'
import { createPacketBuffers, hopOf, linearColor, MAX_TRAIL, packetCapacity, trailLength, writePackets } from './packetBuffers'
import type { PacketLook } from './packetBuffers'
import { itByTheClock } from '../../testing/time'
import { routeTable } from './routeTable'
import { bandRouteBetween } from './testkit'

const topology = assembleTopology(
  [{ id: 'a' }, { id: 'b' }],
  [{ id: 'ab', from: 'a', to: 'b', length: 240, speed: 240 }],
)
const routes = new Map<string, RoutedEdge>([['ab', straightRoute('ab', { x: 0, y: 12, z: 0 }, { x: 240, y: 12, z: 0 })]])
const light: PacketLook = { dark: false, background: [1, 1, 1], fade: null, view: null }
const dark: PacketLook = { dark: true, background: [0, 0, 0], fade: null, view: null }

/**
 * A `fade` for a look, from a function that gives [strength, scale] for a connector, or
 * [strength, scale, strength, scale] when it is drawn differently where it starts and where it ends.
 */
function fadeTo(of: (edgeId: string) => number[]): NonNullable<PacketLook['fade']> {
  return (edgeId, out) => {
    const [strength, scale, endStrength = strength, endScale = scale] = of(edgeId)
    out.from.strength = strength
    out.from.scale = scale
    out.to.strength = endStrength
    out.to.scale = endScale
  }
}

/** A route through the given corners, measured by true distance. */
function polyRoute(id: string, corners: Vec3[]): RoutedEdge {
  const lengths = corners.slice(1).map((p, i) => Math.hypot(p.x - corners[i].x, p.y - corners[i].y, p.z - corners[i].z))
  const length = lengths.reduce((a, b) => a + b, 0)
  const pointAt = (t: number): Vec3 => {
    let d = Math.max(0, Math.min(1, t)) * length
    for (let i = 0; i < lengths.length; i++) {
      if (d <= lengths[i] || i === lengths.length - 1) {
        const k = lengths[i] > 0 ? d / lengths[i] : 0
        const a = corners[i]
        const b = corners[i + 1]
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }
      }
      d -= lengths[i]
    }
    return corners[corners.length - 1]
  }
  return { ...straightRoute(id, corners[0], corners[corners.length - 1]), length, pointAt }
}

/** From a shape on one layer to a shape on the layer 240 above: 120 along, 240 straight up, 120 along. */
const riser = polyRoute('ab', [
  { x: 0, y: 12, z: 0 },
  { x: 120, y: 12, z: 0 },
  { x: 120, y: 252, z: 0 },
  { x: 240, y: 252, z: 0 },
])
const riserRoutes = new Map<string, RoutedEdge>([['ab', riser]])
const riserTopology = assembleTopology(
  [{ id: 'a' }, { id: 'b' }],
  [{ id: 'ab', from: 'a', to: 'b', length: riser.length, speed: 240 }],
)

function packet(patch: Partial<FlowPacket> = {}): FlowPacket {
  return { id: 1, edgeId: 'ab', t: 0.5, color: '#ff0000', size: 6, reverse: false, ...patch }
}

function sphere(buffers: ReturnType<typeof createPacketBuffers>, i: number) {
  const m = buffers.matrices.subarray(i * 16, i * 16 + 16)
  return { scale: m[0], x: m[12], y: m[13], z: m[14], color: [...buffers.colors.subarray(i * 3, i * 3 + 3)], alpha: buffers.alphas[i] }
}

function glow(buffers: ReturnType<typeof createPacketBuffers>, i: number) {
  const c = buffers.glowCenters.subarray(i * 4, i * 4 + 4)
  const t = buffers.glowTints.subarray(i * 4, i * 4 + 4)
  return { x: c[0], y: c[1], z: c[2], radius: c[3], opacity: t[3], color: [t[0], t[1], t[2]] }
}

describe('writePackets', () => {
  it('puts a sphere on the route at the packet, lifted a little above the line', () => {
    const buffers = createPacketBuffers(64)
    const counts = writePackets([packet()], routes, topology, light, buffers)
    expect(counts.spheres).toBe(1)
    const s = sphere(buffers, 0)
    expect(s.x).toBeCloseTo(120)
    expect(s.z).toBeCloseTo(0)
    expect(s.y).toBeGreaterThan(12)
    expect(s.y).toBeLessThan(12 + 6)
    expect(s.scale).toBeCloseTo(6)
    // A well-formed matrix: uniform scale, nothing else.
    const m = buffers.matrices
    expect([m[0], m[5], m[10], m[15]]).toEqual([m[0], m[0], m[0], 1])
    expect([m[1], m[2], m[3], m[4], m[6], m[7], m[8], m[9], m[11]].every((v) => v === 0)).toBe(true)
  })

  it('grows a packet out of the shape it leaves and shrinks it into the one it reaches', () => {
    const buffers = createPacketBuffers(64)
    writePackets([packet({ t: 0 }), packet({ t: 0.02 }), packet({ t: 0.5 }), packet({ t: 0.98 }), packet({ t: 1 })], routes, topology, light, buffers)
    const scales = [0, 1, 2, 3, 4].map((i) => sphere(buffers, i).scale)
    expect(scales[0]).toBeCloseTo(6 * 0.3)
    expect(scales[1]).toBeGreaterThan(scales[0])
    expect(scales[1]).toBeLessThan(scales[2])
    expect(scales[2]).toBeCloseTo(6)
    expect(scales[3]).toBeCloseTo(scales[1], 4)
    expect(scales[4]).toBeCloseTo(scales[0], 4)
  })

  it('still reaches full size on a short connector', () => {
    const short = new Map<string, RoutedEdge>([['ab', straightRoute('ab', { x: 0, y: 0, z: 0 }, { x: 20, y: 0, z: 0 })]])
    const buffers = createPacketBuffers(64)
    writePackets([packet({ t: 0.5 })], short, topology, light, buffers)
    expect(sphere(buffers, 0).scale).toBeCloseTo(6)
  })

  it('colours spheres in linear light, hotter on a dark background', () => {
    const buffers = createPacketBuffers(64)
    writePackets([packet({ color: '#ff0000' }), packet({ color: '#808080' })], routes, topology, light, buffers)
    expect(sphere(buffers, 0).color).toEqual([1, 0, 0])
    expect(sphere(buffers, 1).color[0]).toBeCloseTo(0.2159, 3)
    writePackets([packet({ color: '#ff0000' })], routes, topology, dark, buffers)
    const hot = sphere(buffers, 0).color
    expect(hot[0]).toBe(1)
    expect(hot[1]).toBeGreaterThan(0.05)
    expect(hot[1]).toBeCloseTo(hot[2])
    // The glow keeps the packet's own colour.
    expect(glow(buffers, 0).color).toEqual([1, 0, 0])
  })

  it('gives each packet a halo and a trail that tapers behind it', () => {
    const buffers = createPacketBuffers(64)
    const counts = writePackets([packet({ t: 0.5 })], routes, topology, dark, buffers)
    expect(counts.glows).toBe(1 + MAX_TRAIL)
    const halo = glow(buffers, 0)
    expect(halo.x).toBeCloseTo(120)
    expect(halo.radius).toBeGreaterThan(6 * 2)
    const trail = Array.from({ length: MAX_TRAIL }, (_, i) => glow(buffers, 1 + i))
    for (let i = 0; i < trail.length; i++) {
      // Behind the packet (it travels towards +X), each dot further back, smaller and fainter than the last.
      expect(trail[i].x).toBeLessThan(i === 0 ? 120 : trail[i - 1].x)
      if (i > 0) {
        expect(trail[i].radius).toBeLessThan(trail[i - 1].radius)
        expect(trail[i].opacity).toBeLessThan(trail[i - 1].opacity)
      }
    }
    expect(trail[0].radius).toBeLessThanOrEqual(6)
    // 240 units a second: the trail is 36 units long, within 3 to 8 radii.
    expect(120 - trail[trail.length - 1].x).toBeCloseTo(36, 3)
  })

  it('lets the trail come out of the shape with the packet', () => {
    const buffers = createPacketBuffers(64)
    // 12 units in, with trail dots 3.6 units apart: only three fit behind it.
    const counts = writePackets([packet({ t: 0.05 })], routes, topology, dark, buffers)
    expect(counts.glows).toBe(1 + 3)
    for (let i = 1; i < counts.glows; i++) expect(glow(buffers, i).x).toBeGreaterThanOrEqual(0)
  })

  it('trails a reverse packet on the far side', () => {
    const buffers = createPacketBuffers(64)
    const counts = writePackets([packet({ t: 0.5, reverse: true })], routes, topology, dark, buffers)
    expect(counts.glows).toBe(1 + MAX_TRAIL)
    expect(glow(buffers, 1).x).toBeGreaterThan(120)
    expect(glow(buffers, MAX_TRAIL).x).toBeCloseTo(156, 3)
  })

  it('stretches the trail with speed, within bounds', () => {
    const length = (speed: number, multiplier = 1) => {
      const topo = assembleTopology(
        [{ id: 'a' }, { id: 'b' }],
        [{ id: 'ab', from: 'a', to: 'b', length: 240, speed }],
        { speed: multiplier },
      )
      const buffers = createPacketBuffers(64)
      writePackets([packet({ t: 0.5 })], routes, topo, dark, buffers)
      return 120 - glow(buffers, MAX_TRAIL).x
    }
    expect(length(10)).toBeCloseTo(18, 3)
    expect(length(240)).toBeCloseTo(36, 3)
    expect(length(240, 4)).toBeCloseTo(48, 3)
    expect(length(240, 0)).toBeCloseTo(18, 3)
  })

  it('draws a faint packet see-through, in its own colour and at its full size', () => {
    const buffers = createPacketBuffers(64)
    const ghost: PacketLook = { ...light, fade: fadeTo((edgeId) => (edgeId === 'ab' ? [0.34, 1] : [1, 1])) }
    const counts = writePackets([packet({ color: '#000000' })], routes, topology, ghost, buffers)
    // Black stays black: it is the opacity that says how faint the packet is, not a paler colour.
    expect(sphere(buffers, 0).color).toEqual([0, 0, 0])
    expect(sphere(buffers, 0).alpha).toBeCloseTo(0.34)
    expect(sphere(buffers, 0).scale).toBeCloseTo(6)
    expect(counts.faint).toBe(1)
    const full = createPacketBuffers(64)
    expect(writePackets([packet({ color: '#000000' })], routes, topology, light, full).faint).toBe(0)
    expect(sphere(full, 0).alpha).toBe(1)
    expect(glow(buffers, 0).opacity).toBeCloseTo(glow(full, 0).opacity * 0.34)
    expect(glow(buffers, 0).radius).toBeCloseTo(glow(full, 0).radius)
  })

  it('fades and shrinks a packet with its connector: the sphere, the halo and the trail together', () => {
    const at = (strength: number, scale: number) => {
      const buffers = createPacketBuffers(64)
      const look = { ...light, fade: fadeTo(() => [strength, scale]) }
      const counts = writePackets([packet({ color: '#000000' })], routes, topology, look, buffers)
      // On a light background the sprites are: the halo, the rim, then the trail.
      return { counts, sphere: sphere(buffers, 0), halo: glow(buffers, 0), trail: glow(buffers, 2) }
    }
    const full = at(1, 1)
    const faded = at(0.5, 1)
    expect(faded.sphere.alpha).toBeCloseTo(0.5)
    expect(faded.sphere.scale).toBeCloseTo(6)
    expect(faded.halo.opacity).toBeCloseTo(full.halo.opacity * 0.5)
    expect(faded.trail.opacity).toBeCloseTo(full.trail.opacity * 0.5)
    expect(faded.halo.radius).toBeCloseTo(full.halo.radius)
    // Half the size: it keeps the colour it had, and its place on the connector.
    const small = at(0.5, 0.5)
    expect(small.sphere.alpha).toBeCloseTo(0.5)
    expect(small.sphere.scale).toBeCloseTo(3)
    expect(small.sphere.x).toBeCloseTo(full.sphere.x)
    expect(small.halo.radius).toBeCloseTo(full.halo.radius / 2)
    expect(small.trail.radius).toBeCloseTo(full.trail.radius / 2)
    expect(small.trail.x).toBeCloseTo(full.trail.x)
    // More than everything is still just "in full".
    const over = at(3, 7)
    expect(over.sphere.alpha).toBe(1)
    expect(over.sphere.scale).toBeCloseTo(6)
  })

  it('leaves out the packets of a connector that is not drawn, and counts them', () => {
    const two = assembleTopology(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      [
        { id: 'ab', from: 'a', to: 'b', length: 240, speed: 240 },
        { id: 'bc', from: 'b', to: 'c', length: 240, speed: 240 },
      ],
    )
    const both = new Map<string, RoutedEdge>([
      ['ab', straightRoute('ab', { x: 0, y: 12, z: 0 }, { x: 240, y: 12, z: 0 })],
      ['bc', straightRoute('bc', { x: 240, y: 12, z: 0 }, { x: 480, y: 12, z: 0 })],
    ])
    const asked: string[] = []
    const gone: PacketLook = {
      ...dark,
      fade: fadeTo((edgeId) => {
        asked.push(edgeId)
        return edgeId === 'ab' ? [0, 0] : [1, 1]
      }),
    }
    const buffers = createPacketBuffers(64)
    const crowd = [packet({ id: 1 }), packet({ id: 2, t: 0.25 }), packet({ id: 3, edgeId: 'bc' }), packet({ id: 4, t: 0.75 })]
    const counts = writePackets(crowd, both, two, gone, buffers)
    expect(counts.spheres).toBe(1)
    expect(counts.unseen).toBe(3)
    expect(counts.glows).toBe(1 + MAX_TRAIL)
    expect(sphere(buffers, 0).x).toBeCloseTo(360)
    // Asked once per run of packets on a connector, not once per packet.
    expect(asked).toEqual(['ab', 'bc', 'ab'])
    // Nothing to see, or nothing that makes sense, is nothing to draw.
    for (const [strength, scale] of [[1, 0], [0, 1], [Number.NaN, 1], [1, Number.NaN], [-1, 1]]) {
      const look = { ...dark, fade: fadeTo(() => [strength, scale]) }
      expect(writePackets([packet()], both, two, look, buffers)).toEqual({ spheres: 0, glows: 0, faint: 0, unseen: 1 })
    }
  })

  it('draws a packet between two layers by where it is on the way: full on one, fading up the riser, gone on the other', () => {
    // In full where the connector starts, not drawn where it ends (a layer out of focus, or not revealed).
    const look: PacketLook = { ...dark, fade: fadeTo(() => [1, 1, 0, 0]) }
    const one = (t: number) => {
      const buffers = createPacketBuffers(64)
      const counts = writePackets([packet({ t })], riserRoutes, riserTopology, look, buffers)
      return { counts, sphere: sphere(buffers, 0) }
    }
    // On the stretch that runs on the first layer: exactly as if nothing were faded.
    const low = one(0.2)
    expect(low.counts).toMatchObject({ spheres: 1, faint: 0, unseen: 0 })
    expect(low.sphere.alpha).toBe(1)
    expect(low.sphere.scale).toBeCloseTo(6)
    // Half-way up the riser: half-way between the two.
    const half = one(0.5)
    expect(half.sphere.y).toBeGreaterThan(120)
    expect(half.sphere.alpha).toBeCloseTo(0.5, 1)
    expect(half.sphere.scale).toBeCloseTo(3, 0)
    expect(half.counts.faint).toBe(1)
    // On the stretch that runs on the other layer: not drawn, and counted as such.
    expect(one(0.9).counts).toEqual({ spheres: 0, glows: 0, faint: 0, unseen: 1 })

    // The other way round (a ghost above, the solid layer below) the packet grows solid as it comes down.
    const ghostAbove: PacketLook = { ...dark, fade: fadeTo(() => [1, 1, 0.34, 0.8]) }
    const buffers = createPacketBuffers(64)
    const counts = writePackets([packet({ id: 1, t: 0.1 }), packet({ id: 2, t: 0.95 })], riserRoutes, riserTopology, ghostAbove, buffers)
    expect(counts).toMatchObject({ spheres: 2, faint: 1, unseen: 0 })
    expect(sphere(buffers, 0).alpha).toBe(1)
    expect(sphere(buffers, 1).alpha).toBeCloseTo(0.34)
  })

  it('keeps a packet moving all the way in the flat view from above, where a riser is a single point', () => {
    const flatView = (plan: number) => ({ flat: true, lens: 1, eye: [0, 1000, 0] as const, forward: [0, -1, 0] as const, plan })
    const places = (plan: number): Array<ReturnType<typeof sphere>> => {
      const out: Array<ReturnType<typeof sphere>> = []
      for (let i = 1; i < 20; i++) {
        const buffers = createPacketBuffers(64)
        writePackets([packet({ t: i / 20 })], riserRoutes, riserTopology, { ...dark, view: flatView(plan) }, buffers)
        out.push(sphere(buffers, 0))
      }
      return out
    }
    const xs = (plan: number): number[] => places(plan).map((p) => p.x)
    // By true distance the packet spends half the trip on the riser: seen from above it does not move.
    const stalled = xs(0)
    expect(stalled.filter((x) => Math.abs(x - 120) < 0.01).length).toBeGreaterThanOrEqual(9)
    // By plan distance it covers the same ground with every step, from one end of the line to the other.
    const moving = xs(1)
    for (let i = 1; i < moving.length; i++) expect(moving[i] - moving[i - 1]).toBeCloseTo(12, 3)
    expect(moving[0]).toBeCloseTo(12, 3)
    expect(moving[moving.length - 1]).toBeCloseTo(228, 3)
    // Part of the way between the two views (a parallel camera tilted a little off the vertical) the packet is
    // still on its connector, not in the air beside the riser: before it on the lower layer, on it, or after it
    // on the upper one. It spends less of the trip on the riser than by true distance, and more than none.
    const lift = 6 * 0.35 + 1
    for (const plan of [0.2, 0.5, 0.8]) {
      const between = places(plan)
      let onRiser = 0
      for (const { x, y } of between) {
        const height = y - lift
        if (x < 120 - 1e-3) expect(height).toBeCloseTo(12, 3)
        else if (x > 120 + 1e-3) expect(height).toBeCloseTo(252, 3)
        else {
          expect(height).toBeGreaterThanOrEqual(12 - 1e-3)
          expect(height).toBeLessThanOrEqual(252 + 1e-3)
          onRiser++
        }
      }
      expect(onRiser).toBeGreaterThan(0)
      expect(onRiser).toBeLessThan(stalled.filter((x) => Math.abs(x - 120) < 0.01).length)
      for (let i = 1; i < between.length; i++) expect(between[i].x).toBeGreaterThanOrEqual(between[i - 1].x)
    }
    // A camera that is not the flat one is not affected at all.
    const buffers = createPacketBuffers(64)
    writePackets([packet({ t: 0.5 })], riserRoutes, riserTopology, { ...dark, view: { ...flatView(0), flat: false } }, buffers)
    expect(sphere(buffers, 0).x).toBeCloseTo(120)
  })

  it('sets a packet off from its line on a light background with a rim of the background colour', () => {
    const buffers = createPacketBuffers(64)
    const paper: PacketLook = { ...light, background: [0.9, 0.8, 0.7] }
    const counts = writePackets([packet({ color: '#000000' })], routes, topology, paper, buffers)
    expect(counts.glows).toBe(2 + MAX_TRAIL)
    const rim = glow(buffers, 1)
    // A negative radius asks the shader for a crisp disc; it is a little wider than the sphere.
    expect(rim.radius).toBeLessThan(-6)
    expect(rim.radius).toBeGreaterThan(-6 * 2)
    expect(rim.color[0]).toBeCloseTo(0.9)
    expect(rim.color[2]).toBeCloseTo(0.7)
    expect(rim.opacity).toBeGreaterThan(0.8)
    // The halo and the trail are a deeper shade of the packet's colour there, and strong enough to see.
    writePackets([packet({ color: '#ff0000' })], routes, topology, light, buffers)
    expect(glow(buffers, 0).color[0]).toBeLessThan(1)
    expect(glow(buffers, 0).color[0]).toBeGreaterThan(0.6)
    expect(glow(buffers, 0).opacity).toBeGreaterThanOrEqual(0.4)
    // On a dark background the glow does the work: no rim.
    expect(writePackets([packet()], routes, topology, dark, buffers).glows).toBe(1 + MAX_TRAIL)
  })

  it('keeps a packet visible from far away, up to a limit', () => {
    const radius = (view: PacketLook['view']) => {
      const buffers = createPacketBuffers(64)
      writePackets([packet()], routes, topology, { ...light, view }, buffers)
      return sphere(buffers, 0).scale
    }
    const flat = (lens: number) => ({ flat: true, lens, eye: [0, 0, 0] as const, forward: [0, -1, 0] as const })
    // One world unit per pixel: a radius of 6 is 6 pixels, left alone.
    expect(radius(flat(1))).toBeCloseTo(6)
    expect(radius(flat(3))).toBeCloseTo(6)
    // Half a pixel per unit: 3 pixels, so it is doubled to reach 6.
    expect(radius(flat(1 / 2))).toBeCloseTo(12)
    // From very far it stops at three times its size.
    expect(radius(flat(0.01))).toBeCloseTo(18)

    // In perspective the same lens covers fewer pixels the deeper the packet sits: the packet is at x = 120.
    const from = (distance: number) => ({ flat: false, lens: 600, eye: [120 - distance, 12, 0] as const, forward: [1, 0, 0] as const })
    expect(radius(from(600))).toBeCloseTo(6)
    expect(radius(from(1200))).toBeCloseTo(12)
    expect(radius(from(90000))).toBeCloseTo(18)
  })

  it('grows the halo, the trail and the lift with the packet', () => {
    // A slow connector, so the trail is as short as it gets: three radii of the packet as drawn.
    const slow = assembleTopology([{ id: 'a' }, { id: 'b' }], [{ id: 'ab', from: 'a', to: 'b', length: 240, speed: 10 }])
    const near = createPacketBuffers(64)
    const far = createPacketBuffers(64)
    writePackets([packet()], routes, slow, { ...dark, view: null }, near)
    writePackets([packet()], routes, slow, { ...dark, view: { flat: true, lens: 1 / 2, eye: [0, 0, 0], forward: [0, -1, 0] } }, far)
    expect(glow(far, 0).radius).toBeCloseTo(glow(near, 0).radius * 2)
    expect(sphere(far, 0).y - 12).toBeGreaterThan(sphere(near, 0).y - 12)
    expect(120 - glow(near, MAX_TRAIL).x).toBeCloseTo(18, 3)
    expect(120 - glow(far, MAX_TRAIL).x).toBeCloseTo(36, 3)
  })

  it('leaves out packets whose connector has no route', () => {
    const buffers = createPacketBuffers(64)
    const counts = writePackets([packet({ edgeId: 'gone' }), packet({ t: 0.25 })], routes, topology, light, buffers)
    expect(counts.spheres).toBe(1)
    expect(sphere(buffers, 0).x).toBeCloseTo(60)
  })

  it('never writes past its buffers', () => {
    const buffers = createPacketBuffers(64)
    const crowd = Array.from({ length: 200 }, (_, i) => packet({ id: i, t: 0.2 + (i % 50) / 100 }))
    const counts = writePackets(crowd, routes, topology, dark, buffers)
    expect(counts.spheres).toBe(64)
    expect(counts.glows).toBeLessThanOrEqual(buffers.glowCapacity)
    expect(writePackets([], routes, topology, dark, buffers)).toEqual({ spheres: 0, glows: 0, faint: 0, unseen: 0 })
  })

  /** Five thousand packets, each at a place of its own on its way. */
  const fiveThousand = () => Array.from({ length: 5000 }, (_, i) => packet({ id: i, t: (i % 997) / 997 }))

  it('writes a sphere for each of 5,000 packets', () => {
    expect(writePackets(fiveThousand(), routes, topology, dark, createPacketBuffers(8192)).spheres).toBe(5000)
  })

  itByTheClock('writes thousands of packets quickly', () => {
    const buffers = createPacketBuffers(8192)
    const crowd = fiveThousand()
    const started = performance.now()
    for (let frame = 0; frame < 20; frame++) writePackets(crowd, routes, topology, dark, buffers)
    const perFrame = (performance.now() - started) / 20
    // Generous: it takes well under a millisecond on a laptop, and a frame has sixteen.
    expect(perFrame).toBeLessThan(8)
  })
})

describe('sizing', () => {
  it('shortens trails as the crowd grows', () => {
    expect(trailLength(1)).toBe(MAX_TRAIL)
    expect(trailLength(600)).toBe(MAX_TRAIL)
    expect(trailLength(601)).toBeLessThan(MAX_TRAIL)
    expect(trailLength(2000)).toBe(3)
    expect(trailLength(5000)).toBe(0)
  })

  it('sizes buffers in powers of two', () => {
    expect(packetCapacity(400)).toBe(512)
    expect(packetCapacity(512)).toBe(512)
    expect(packetCapacity(513)).toBe(1024)
    expect(packetCapacity(1)).toBe(64)
    expect(packetCapacity(0)).toBe(64)
    expect(packetCapacity(1e9)).toBe(32768)
    expect(packetCapacity(Number.NaN)).toBe(64)
  })

  it('converts colours to linear light', () => {
    expect(linearColor('#000000')).toEqual([0, 0, 0])
    expect(linearColor('#ffffff')).toEqual([1, 1, 1])
    expect(linearColor('#000000', 1)).toEqual([1, 1, 1])
    expect(linearColor('#bc8080')[0]).toBeCloseTo(0.5029, 3)
  })
})

describe('writePackets, while some colours are shown alone', () => {
  const RIDER = '#9178ff'
  const MECHANIC = '#ff4b00'
  /** Two dots that carry Rider's colour and one that carries Mechanic's; the last wears another colour than it carries. */
  const crowd = [packet({ id: 1, t: 0.2, color: RIDER, auto: RIDER }), packet({ id: 2, t: 0.5, color: MECHANIC, auto: MECHANIC }), packet({ id: 3, t: 0.8, color: '#ffffff', auto: RIDER, mark: null })]
  const only = (colour: string) => (carried: string | null) => carried === colour

  it('writes what it writes without it, dot for dot, where every colour is shown', () => {
    const plain = createPacketBuffers(64)
    const asked = createPacketBuffers(64)
    const counts = writePackets(crowd, routes, topology, dark, plain)
    expect(writePackets(crowd, routes, topology, { ...dark, shows: () => true }, asked)).toEqual({ ...counts, notShown: 0 })
    expect(asked).toEqual(plain)
    expect(counts).toEqual({ spheres: 3, glows: 3 * (1 + MAX_TRAIL), faint: 0, unseen: 0 })
  })

  it('leaves a dot of another colour out, with its glow and its trail, and counts it', () => {
    const buffers = createPacketBuffers(64)
    const counts = writePackets(crowd, routes, topology, { ...dark, shows: only(RIDER) }, buffers)
    expect(counts).toEqual({ spheres: 2, glows: 2 * (1 + MAX_TRAIL), faint: 0, unseen: 0, notShown: 1 })
    expect([sphere(buffers, 0).x, sphere(buffers, 1).x]).toEqual([expect.closeTo(48), expect.closeTo(192)])
  })

  it('goes by the colour a dot carries, not by the one it wears on its connector', () => {
    const buffers = createPacketBuffers(64)
    expect(writePackets(crowd, routes, topology, { ...dark, shows: only('#ffffff') }, buffers)).toMatchObject({ spheres: 0, notShown: 3 })
    expect(writePackets([packet({ mark: MECHANIC, auto: RIDER })], routes, topology, { ...dark, shows: only(MECHANIC) }, buffers)).toMatchObject({ spheres: 1, notShown: 0 })
    expect(writePackets([packet()], routes, topology, { ...dark, shows: only(RIDER) }, buffers)).toMatchObject({ spheres: 0, notShown: 1 })
  })

  it('counts a dot on a layer out of view there and not a second time', () => {
    const buffers = createPacketBuffers(64)
    const look = { ...dark, fade: fadeTo(() => [0, 0]), shows: only(RIDER) }
    expect(writePackets(crowd, routes, topology, look, buffers)).toEqual({ spheres: 0, glows: 0, faint: 0, unseen: 3, notShown: 0 })
  })

  it('asks once for each dot in view and makes nothing more for a frame', () => {
    const buffers = createPacketBuffers(64)
    let asked = 0
    const shows = (carried: string | null) => {
      asked++
      return carried === RIDER
    }
    writePackets(crowd, routes, topology, { ...dark, shows }, buffers)
    expect(asked).toBe(crowd.length)
  })
})

describe('writePackets, on the band of a Sankey', () => {
  /** A band 80 wide, straight along the flow on one height: its edges lie at z = -40 and z = 40. */
  const wide = new Map<string, RoutedEdge>([['ab', bandRouteBetween('ab', { x: 0, y: 3, z: 0 }, { x: 240, y: 3, z: 0 }, 80)]])
  /** A dot of a run of a Sankey: radius 3. */
  const dot = (id: number, patch: Partial<FlowPacket> = {}) => packet({ id, size: 3, ...patch })
  const hundreds = Array.from({ length: 200 }, (_, i) => dot(i + 1))
  /** Where the dots stand across the flow, in the order given. */
  function across(dots: FlowPacket[], routes: Map<string, RoutedEdge> = wide, look: PacketLook = dark): number[] {
    const buffers = createPacketBuffers(256)
    const counts = writePackets(dots, routes, topology, look, buffers)
    return Array.from({ length: counts.spheres }, (_, i) => sphere(buffers, i).z)
  }
  /** `table.<key>` behind a stand-in that counts the numbers read from it, for as long as `run` takes. */
  function readsOf(route: RoutedEdge, key: 'points' | 'across', run: () => void): number {
    const table = routeTable(route)
    const real = table[key]!
    let reads = 0
    table[key] = new Proxy(real, {
      get: (target, at) => {
        if (typeof at === 'string' && /^[0-9]+$/.test(at)) reads++
        return Reflect.get(target, at)
      },
    })
    try {
      run()
    } finally {
      table[key] = real
    }
    return reads
  }

  it('spreads the dots over the whole width, each wholly on the band', () => {
    const places = across(hundreds)
    expect(places).toHaveLength(200)
    // The centre of a dot stays its radius inside the edge.
    for (const z of places) expect(Math.abs(z)).toBeLessThanOrEqual(37)
    expect(Math.min(...places)).toBeLessThan(-36)
    expect(Math.max(...places)).toBeGreaterThan(36)
    // Evenly: of 200 dots every tenth of the width holds its 20, give or take a few.
    const tenths = new Array<number>(10).fill(0)
    for (const z of places) tenths[Math.min(9, Math.floor(((z + 37) / 74) * 10))]++
    for (const held of tenths) {
      expect(held).toBeGreaterThanOrEqual(16)
      expect(held).toBeLessThanOrEqual(24)
    }
  })

  it('puts the same dot at the same place again: in the next frame, in a replay, and whoever else is on the way', () => {
    const [alone] = across([dot(7)])
    expect(alone).not.toBe(0)
    expect(across([dot(7)])).toEqual([alone])
    expect(across([dot(3), dot(7, { color: '#00ff00' }), dot(12)])[1]).toBe(alone)
    expect(across([dot(8)])[0]).not.toBe(alone)
  })

  it('keeps a dot at its share of the width from bar to bar', () => {
    const from = { x: 0, y: 3, z: 0 }
    const to = { x: 240, y: 3, z: 120 }
    const slanted = new Map<string, RoutedEdge>([['ab', bandRouteBetween('ab', from, to, 40)]])
    const band = bandBetween(from, to, 40)
    const buffers = createPacketBuffers(64)
    const place = (t: number) => {
      writePackets([dot(7, { t })], slanted, topology, dark, buffers)
      return sphere(buffers, 0)
    }
    // Where it leaves the bar the band is level: the dot stands this share of the half width from the middle.
    const share = place(0).z / 20
    expect(Math.abs(share)).toBeGreaterThan(0.05)
    for (const t of [0.2, 0.4, 0.5, 0.75, 1]) {
      const there = bandPoint(band, t, share)
      const seen = place(t)
      expect(Math.hypot(seen.x - there.x, seen.z - there.z), `at ${t}`).toBeLessThan(0.25)
    }
  })

  /** The height of the middle of a dot of radius 3 that rides the band `wide` and is not in the air. */
  const ON_BAND = 3 + 3 * 0.35 + 1
  /** Every sprite that a call drew, in the order drawn. */
  const sprites = (buffers: ReturnType<typeof createPacketBuffers>, counts: { glows: number }) =>
    Array.from({ length: counts.glows }, (_, i) => glow(buffers, i))

  it.each([
    ['dark', dark, 1],
    ['light', light, 2],
  ] as const)('draws a bead with nothing behind it on a %s canvas: every sprite stands where the bead does', (_name, look, most) => {
    for (const t of [0.05, 0.3, 0.5, 0.9]) {
      for (const reverse of [false, true]) {
        const buffers = createPacketBuffers(64)
        const counts = writePackets([dot(7, { t, reverse })], wide, topology, look, buffers)
        const bead = sphere(buffers, 0)
        expect(bead.z).not.toBe(0)
        expect(counts.glows, `at ${t}`).toBe(most)
        for (const sprite of sprites(buffers, counts)) expect([sprite.x, sprite.z], `at ${t}`).toEqual([bead.x, bead.z])
      }
    }
  })

  it('keeps each look in a drawing that holds a band and a plain connector: the bead has no trail, the dot of the line has its own', () => {
    const both = new Map<string, RoutedEdge>([...routes, ['cd', wide.get('ab')!]])
    const two = assembleTopology(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
      [
        { id: 'ab', from: 'a', to: 'b', length: 240, speed: 240 },
        { id: 'cd', from: 'c', to: 'd', length: 240, speed: 240 },
      ],
    )
    const buffers = createPacketBuffers(64)
    const counts = writePackets([dot(7, { edgeId: 'cd' }), packet()], both, two, dark, buffers)
    expect(counts).toMatchObject({ spheres: 2, glows: 1 + 1 + MAX_TRAIL })
    const alone = createPacketBuffers(64)
    const asBefore = writePackets([packet()], routes, topology, dark, alone)
    // The dot of the line with its halo and its ten sprites behind it, number for number what it is with no band beside it.
    expect(sprites(buffers, counts).slice(1)).toEqual(sprites(alone, asBefore))
    expect(sphere(buffers, 1)).toEqual(sphere(alone, 0))
    expect(glow(buffers, 2).x).toBeLessThan(sphere(buffers, 1).x)
  })

  it('lets a bead hop as it travels: from the band to two radii and a fifth above it, a hop every ten radii of way', () => {
    const buffers = createPacketBuffers(64)
    const height = (t: number, id = 7) => {
      writePackets([dot(id, { t })], wide, topology, dark, buffers)
      return sphere(buffers, 0).y - ON_BAND
    }
    // From 60 to 180 units of way, well clear of both ends: four hops of 30 units each.
    const heights = Array.from({ length: 961 }, (_, i) => height(0.25 + i / 1920))
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(0)
    expect(Math.min(...heights)).toBeLessThan(0.1)
    expect(Math.max(...heights)).toBeGreaterThan(6.5)
    expect(Math.max(...heights)).toBeLessThanOrEqual(6.6 + 1e-6)
    expect(heights.filter((h, i) => i > 0 && i < 960 && h < heights[i - 1] && h < heights[i + 1])).toHaveLength(4)
    expect(height(0.3 + 30 / 240)).toBeCloseTo(height(0.3), 4)
    expect(height(0.3)).toBeCloseTo(6.6 * hopOf(7, 72, 3), 4)
  })

  it('lets beads abreast hop out of step, wherever across the band they ride: every fifth of the width holds one near the band and one high', () => {
    const buffers = createPacketBuffers(256)
    writePackets(hundreds, wide, topology, dark, buffers)
    const fifths = Array.from({ length: 5 }, () => [] as number[])
    for (let i = 0; i < hundreds.length; i++) {
      const bead = sphere(buffers, i)
      fifths[Math.min(4, Math.floor(((bead.z + 37) / 74) * 5))].push(bead.y - ON_BAND)
    }
    for (const heights of fifths) {
      expect(Math.min(...heights)).toBeLessThan(1.5)
      expect(Math.max(...heights)).toBeGreaterThan(5)
    }
  })

  it('lands a bead at the same places in every frame and in every replay, whoever else is on the way', () => {
    const y = (dots: FlowPacket[], i: number) => {
      const buffers = createPacketBuffers(64)
      writePackets(dots, wide, topology, dark, buffers)
      return sphere(buffers, i).y
    }
    const alone = y([dot(7, { t: 0.4 })], 0)
    expect(y([dot(7, { t: 0.4 })], 0)).toBe(alone)
    expect(y([dot(3), dot(7, { t: 0.4, color: '#00ff00' }), dot(12)], 1)).toBe(alone)
  })

  it('leaves the halo of a bead on the band under it, smaller while the bead is in the air', () => {
    const at = (t: number) => {
      const buffers = createPacketBuffers(64)
      writePackets([dot(7, { t })], wide, topology, dark, buffers)
      return { bead: sphere(buffers, 0), halo: glow(buffers, 0), hop: hopOf(7, t * 240, 3) }
    }
    // Over one hop of the way: where the bead is nearest the band and where it is highest.
    const byHop = Array.from({ length: 61 }, (_, i) => at(0.3 + i / 480)).sort((a, b) => a.hop - b.hop)
    const [low, high] = [byHop[0], byHop[60]]
    expect(high.hop - low.hop).toBeGreaterThan(0.9)
    for (const one of [low, high]) expect(one.halo.y).toBeCloseTo(ON_BAND, 5)
    expect(high.bead.y).toBeGreaterThan(low.bead.y + 1)
    expect(high.halo.radius).toBeLessThan(low.halo.radius)
    expect(high.bead.scale).toBeCloseTo(3)
  })

  it('shows a hop from straight above, where a height cannot be seen, as a bead that is larger by up to three tenths', () => {
    const above = (plan: number, t: number) => {
      const buffers = createPacketBuffers(64)
      const view = { flat: true, lens: 100, eye: [0, 0, 0] as const, forward: [0, -1, 0] as const, plan }
      writePackets([dot(7, { t })], wide, topology, { ...dark, view }, buffers)
      return sphere(buffers, 0).scale
    }
    const scales = Array.from({ length: 121 }, (_, i) => above(1, 0.25 + i / 480))
    expect(Math.min(...scales)).toBeCloseTo(3, 1)
    expect(Math.max(...scales)).toBeCloseTo(3.9, 1)
    for (const t of [0.3, 0.36, 0.5]) expect(above(0, t)).toBeCloseTo(3)
  })

  it('lets a bead travel without a hop for a person who asked for less motion', () => {
    const buffers = createPacketBuffers(64)
    for (const plan of [0, 1]) {
      const view = { flat: true, lens: 100, eye: [0, 0, 0] as const, forward: [0, -1, 0] as const, plan }
      const places = [0.3, 0.36, 0.5, 0.7].map((t) => {
        writePackets([dot(7, { t })], wide, topology, { ...dark, view, still: true }, buffers)
        return sphere(buffers, 0)
      })
      for (const bead of places) {
        expect(bead.y).toBeCloseTo(ON_BAND, 5)
        expect(bead.scale).toBeCloseTo(3)
      }
      expect(places[1].x).toBeGreaterThan(places[0].x)
    }
  })

  it('fades a bead in where its band starts and out where it ends; a dot of a plain connector is drawn in full from end to end', () => {
    const seen = (t: number, on: Map<string, RoutedEdge>) => {
      const buffers = createPacketBuffers(64)
      const counts = writePackets([dot(7, { t })], on, topology, dark, buffers)
      return { alpha: sphere(buffers, 0).alpha, faint: counts.faint }
    }
    expect(seen(0, wide)).toEqual({ alpha: 0, faint: 1 })
    expect(seen(1, wide)).toEqual({ alpha: 0, faint: 1 })
    expect(seen(0.01, wide).alpha).toBeGreaterThan(0)
    expect(seen(0.01, wide).alpha).toBeLessThan(seen(0.02, wide).alpha)
    expect(seen(0.5, wide)).toEqual({ alpha: 1, faint: 0 })
    for (const t of [0, 0.01, 0.5, 1]) expect(seen(t, routes)).toEqual({ alpha: 1, faint: 0 })
  })

  it('keeps the place across in the flat view from above and at every tilt on the way there', () => {
    const down = new Map<string, RoutedEdge>([['ab', bandRouteBetween('ab', { x: 0, y: 83, z: 0 }, { x: 240, y: 3, z: 120 }, 40)]])
    const seen = (plan: number) => {
      const buffers = createPacketBuffers(64)
      const view = { flat: true, lens: 1, eye: [0, 0, 0] as const, forward: [0, -1, 0] as const, plan }
      writePackets([dot(7, { t: 0.3 })], down, topology, { ...dark, view }, buffers)
      return sphere(buffers, 0)
    }
    const tilted = seen(0)
    for (const plan of [0.5, 1]) {
      expect(Math.hypot(seen(plan).x - tilted.x, seen(plan).z - tilted.z), `plan ${plan}`).toBeLessThan(0.25)
    }
  })

  it.each([4, 6])('lets the dots of a band %s wide, no wider than a dot, ride its middle', (width) => {
    const thin = new Map<string, RoutedEdge>([['ab', bandRouteBetween('ab', { x: 0, y: 3, z: 0 }, { x: 240, y: 3, z: 0 }, width)]])
    expect(across(hundreds.slice(0, 20), thin)).toEqual(new Array<number>(20).fill(0))
  })

  it('draws its dots at one size, not grown where they are small on the screen as the dots of another connector are', () => {
    const far = { ...dark, view: { flat: true, lens: 0.01, eye: [0, 0, 0] as const, forward: [0, -1, 0] as const } }
    const radius = (routes: Map<string, RoutedEdge>) => {
      const buffers = createPacketBuffers(64)
      writePackets([dot(7)], routes, topology, far, buffers)
      return sphere(buffers, 0).scale
    }
    expect(radius(wide)).toBeCloseTo(3)
    expect(radius(routes)).toBeCloseTo(9)
  })

  it('reads the table of a connector that is no band as often as before: nine numbers for a dot and for each sprite of its trail, two for the heights of its ends', () => {
    const three = [dot(1, { t: 0.4 }), dot(2), dot(3, { t: 0.6 })]
    const buffers = createPacketBuffers(64)
    const reads = readsOf(routes.get('ab')!, 'points', () => writePackets(three, routes, topology, dark, buffers))
    expect(reads).toBe(2 + three.length * (1 + MAX_TRAIL) * 9)
  })

  it('asks nothing of a band whose dots are not drawn', () => {
    const buffers = createPacketBuffers(256)
    const hidden = { ...dark, fade: fadeTo(() => [0, 1]) }
    let counts = { spheres: -1, unseen: -1 }
    const reads = readsOf(wide.get('ab')!, 'across', () => {
      counts = writePackets(hundreds, wide, topology, hidden, buffers)
    })
    expect(counts).toMatchObject({ spheres: 0, unseen: 200 })
    expect(reads).toBe(0)
    // Drawn, a bead reads its step across once, six numbers, and its place on the way once, nine numbers after the two heights of the ends.
    const drawn = readsOf(wide.get('ab')!, 'across', () => writePackets(hundreds.slice(0, 3), wide, topology, dark, buffers))
    expect(drawn).toBe(3 * 6)
    const along = readsOf(wide.get('ab')!, 'points', () => writePackets(hundreds.slice(0, 3), wide, topology, dark, buffers))
    expect(along).toBe(2 + 3 * 9)
  })
})
