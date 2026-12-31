import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { footprintBounds, rectsOverlap } from '../model/geometry'
import type { ArchDocument, NodeItem } from '../model/types'
import { nameBox, nameOnStage } from '../scene/nodes/labelLayout'
import { applyOps } from './ops'
import type { Op } from './ops'

function blank(): ArchDocument {
  const doc = createDocument('Layout')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return doc
}

function build(ops: Op[], from: ArchDocument = blank()): ArchDocument {
  return applyOps(from, ops).doc
}

function byLabel(doc: ArchDocument, label: string): NodeItem {
  const node = Object.values(doc.nodes).find((n) => n.label === label)
  if (!node) throw new Error(`no shape "${label}"`)
  return node
}

/**
 * Pairs of shapes whose footprints overlap (zones aside: they are meant to hold shapes): on the same layer, or,
 * with `overlaid`, on any layers, which is how the 2D view shows them.
 */
function overlaps(doc: ArchDocument, overlaid = false): string[] {
  const nodes = Object.values(doc.nodes).filter((n) => n.kind !== 'zone')
  const out: string[] = []
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const [a, b] = [nodes[i], nodes[j]]
      if (a.layerId !== b.layerId && !overlaid) continue
      const ra = footprintBounds(a)
      const rb = footprintBounds(b)
      if (ra.minX < rb.maxX && ra.maxX > rb.minX && ra.minZ < rb.maxZ && ra.maxZ > rb.minZ) out.push(`${a.label} / ${b.label}`)
    }
  }
  return out
}

/** A repeatable stream of numbers in [0, 1). */
function random(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

const KINDS = ['roundedBox', 'cylinder', 'diamond', 'pipe', 'person', 'cloud', 'note'] as const

/** A tangle: `count` shapes of mixed kinds on `layers` layers, piled on one spot, with random connectors. */
function tangle(seed: number, count: number, layers: number, links: number): Op[] {
  const next = random(seed)
  const ops: Op[] = []
  for (let l = 2; l <= layers; l++) ops.push({ op: 'addLayer', name: `Layer ${l}` })
  for (let i = 0; i < count; i++) {
    ops.push({
      op: 'addShape',
      label: `S${i}`,
      kind: KINDS[Math.floor(next() * KINDS.length)],
      layer: `Layer ${1 + Math.floor(next() * layers)}`,
      position: { x: Math.round(next() * 60), z: Math.round(next() * 60) },
      rotation: next() < 0.2 ? 30 : 0,
    })
  }
  const seen = new Set<string>()
  for (let i = 0; i < links; i++) {
    const a = Math.floor(next() * count)
    const b = Math.floor(next() * count)
    if (a === b || seen.has(`${a}-${b}`)) continue
    seen.add(`${a}-${b}`)
    ops.push({ op: 'connect', from: `S${a}`, to: `S${b}` })
  }
  return ops
}

const CHAIN: Op[] = [
  { op: 'addShape', label: 'A', position: { x: 0, z: 0 } },
  { op: 'addShape', label: 'B', position: { x: 0, z: 0 } },
  { op: 'addShape', label: 'C', position: { x: 0, z: 0 } },
  { op: 'addShape', label: 'D', position: { x: 0, z: 0 } },
  { op: 'connect', from: 'A', to: 'B' },
  { op: 'connect', from: 'B', to: 'C' },
  { op: 'connect', from: 'C', to: 'D' },
]

describe('layout', () => {
  it('turns a chain into a left-to-right row on the grid', () => {
    const doc = build([...CHAIN, { op: 'layout' }])
    const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((label) => byLabel(doc, label))
    expect(a.position.x).toBeLessThan(b.position.x)
    expect(b.position.x).toBeLessThan(c.position.x)
    expect(c.position.x).toBeLessThan(d.position.x)
    expect(new Set([a, b, c, d].map((n) => n.position.z)).size).toBe(1)
    // Evenly spaced: a box (160 wide) plus the gap between ranks.
    expect(b.position.x - a.position.x).toBe(280)
    expect(c.position.x - b.position.x).toBe(280)
    for (const n of [a, b, c, d]) {
      expect(Math.abs(n.position.x % 20)).toBe(0)
      expect(Math.abs(n.position.z % 20)).toBe(0)
    }
    expect(overlaps(doc)).toEqual([])
  })

  it('runs top to bottom when asked', () => {
    const doc = build([...CHAIN, { op: 'layout', direction: 'down' }])
    const [a, b, c] = ['A', 'B', 'C'].map((label) => byLabel(doc, label))
    expect(a.position.z).toBeLessThan(b.position.z)
    expect(b.position.z).toBeLessThan(c.position.z)
    expect(a.position.x).toBe(b.position.x)
  })

  it('puts every shape after the shapes that feed it', () => {
    const doc = build([
      ...['In', 'Split', 'Left', 'Right', 'Join', 'Out', 'Late'].map((label): Op => ({ op: 'addShape', label, position: { x: 0, z: 0 } })),
      { op: 'connect', from: 'In', to: 'Split' },
      { op: 'connect', from: 'Split', to: 'Left' },
      { op: 'connect', from: 'Split', to: 'Right' },
      { op: 'connect', from: 'Left', to: 'Join' },
      { op: 'connect', from: 'Right', to: 'Join' },
      { op: 'connect', from: 'Join', to: 'Out' },
      { op: 'connect', from: 'In', to: 'Out' },
      { op: 'connect', from: 'Late', to: 'Out' },
      { op: 'layout' },
    ])
    for (const edge of Object.values(doc.edges)) {
      expect(doc.nodes[edge.source.nodeId].position.x, `${edge.source.nodeId} → ${edge.target.nodeId}`).toBeLessThan(doc.nodes[edge.target.nodeId].position.x)
    }
    // The two branches sit side by side in one rank, around the line of the shapes before and after them.
    const [left, right, split] = ['Left', 'Right', 'Split'].map((label) => byLabel(doc, label))
    expect(left.position.x).toBe(right.position.x)
    expect(left.position.z).not.toBe(right.position.z)
    expect(Math.abs((left.position.z + right.position.z) / 2 - split.position.z)).toBeLessThanOrEqual(40)
    // A source that only feeds a late shape sits right before it, not at the far left.
    expect(byLabel(doc, 'Late').position.x).toBe(byLabel(doc, 'Join').position.x)
    expect(overlaps(doc)).toEqual([])
  })

  it('copes with loops: every shape still gets a place, and all but the closing connector point forward', () => {
    const doc = build([...CHAIN, { op: 'connect', from: 'D', to: 'A', label: 'retry' }, { op: 'layout' }])
    const xs = ['A', 'B', 'C', 'D'].map((label) => byLabel(doc, label).position.x)
    expect(xs).toEqual([...xs].sort((p, q) => p - q))
    expect(new Set(xs).size).toBe(4)
    expect(overlaps(doc)).toEqual([])
  })

  it('never leaves two shapes overlapping, on a layer or across the layers, whatever the tangle', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const doc = build([...tangle(seed, 40, 3, 55), { op: 'layout' }])
      expect(overlaps(doc, true), `seed ${seed}`).toEqual([])
      for (const node of Object.values(doc.nodes)) {
        expect(Number.isFinite(node.position.x) && Number.isFinite(node.position.z)).toBe(true)
        expect(Math.abs(node.position.x % 20)).toBe(0)
        expect(Math.abs(node.position.z % 20)).toBe(0)
      }
    }
  })

  it('keeps shapes without connectors apart too', () => {
    const doc = build([...Array.from({ length: 14 }, (_, i): Op => ({ op: 'addShape', label: `Note ${i}`, kind: 'note', position: { x: 0, z: 0 } })), { op: 'layout' }])
    expect(overlaps(doc)).toEqual([])
    // Set out in rows rather than one long line.
    expect(new Set(Object.values(doc.nodes).map((n) => n.position.z)).size).toBeGreaterThan(1)
  })

  it('is deterministic, and leaves a tidy layer as it is', () => {
    const ops = [...tangle(7, 30, 2, 40), { op: 'layout' } as Op]
    const start = blank()
    const once = build(ops, start)
    expect(build(ops, start)).toEqual(once)
    const again = applyOps(once, [{ op: 'layout' }])
    expect(again.doc.nodes).toEqual(once.nodes)
    expect(again.results[0].ids).toEqual([])
  })

  const TIERS: Op[] = [
    { op: 'addLayer', name: 'Data', where: 'below' },
    ...['Orders', 'Billing', 'Shipping'].map((label): Op => ({ op: 'addShape', label, concept: 'service', position: { x: 0, z: 0 } })),
    ...['Orders DB', 'Billing DB', 'Shipping DB'].map((label): Op => ({ op: 'addShape', label, concept: 'database', layer: 'Data', position: { x: 0, z: 0 } })),
    { op: 'connect', from: 'Orders', to: 'Billing' },
    { op: 'connect', from: 'Billing', to: 'Shipping' },
    { op: 'connect', from: 'Shipping', to: 'Shipping DB' },
    { op: 'connect', from: 'Orders', to: 'Orders DB' },
    { op: 'connect', from: 'Billing', to: 'Billing DB' },
  ]

  it('gives every layer a band of its own, with partners on other layers in the same column', () => {
    const doc = build([...TIERS, { op: 'layout' }])
    for (const name of ['Orders', 'Billing', 'Shipping']) {
      const service = byLabel(doc, name)
      const store = byLabel(doc, `${name} DB`)
      // Straight south of the service that uses it: the lower layer is the band further down the page.
      expect(store.position.x, name).toBe(service.position.x)
      expect(footprintBounds(store).minZ, name).toBeGreaterThan(footprintBounds(service).maxZ)
    }
    expect(new Set(['Orders DB', 'Billing DB', 'Shipping DB'].map((label) => byLabel(doc, label).position.z)).size).toBe(1)
    // Nothing covers anything else when the 2D view lays the layers over each other.
    expect(overlaps(doc, true)).toEqual([])
    // And arranging again changes nothing.
    expect(applyOps(doc, [{ op: 'layout' }]).results[0].ids).toEqual([])
  })

  it('sets the bands side by side when the flow runs down', () => {
    const doc = build([...TIERS, { op: 'layout', direction: 'down' }])
    for (const name of ['Orders', 'Billing', 'Shipping']) {
      const service = byLabel(doc, name)
      const store = byLabel(doc, `${name} DB`)
      expect(store.position.z, name).toBe(service.position.z)
      expect(footprintBounds(store).minX, name).toBeGreaterThan(footprintBounds(service).maxX)
    }
    expect(byLabel(doc, 'Orders').position.z).toBeLessThan(byLabel(doc, 'Billing').position.z)
    expect(overlaps(doc, true)).toEqual([])
  })

  it('lines one layer up with partners that stay where they are, and keeps it in its own band', () => {
    const before = build([
      { op: 'addLayer', name: 'Data', where: 'below' },
      { op: 'addShape', label: 'Orders', position: { x: 300, z: 0 } },
      { op: 'addShape', label: 'Billing', position: { x: 900, z: 0 } },
      { op: 'addShape', label: 'Billing DB', layer: 'Data', kind: 'cylinder', position: { x: 40, z: 420 } },
      { op: 'addShape', label: 'Orders DB', layer: 'Data', kind: 'cylinder', position: { x: 80, z: 380 } },
      { op: 'connect', from: 'Orders', to: 'Orders DB' },
      { op: 'connect', from: 'Billing', to: 'Billing DB' },
    ])
    const doc = applyOps(before, [{ op: 'layout', layer: 'Data' }]).doc
    expect(byLabel(doc, 'Orders').position).toEqual({ x: 300, z: 0 })
    expect(byLabel(doc, 'Billing').position).toEqual({ x: 900, z: 0 })
    expect(byLabel(doc, 'Orders DB').position).toEqual({ x: 300, z: 400 })
    expect(byLabel(doc, 'Billing DB').position).toEqual({ x: 900, z: 400 })
  })

  it('arranges one layer and leaves the others alone', () => {
    const before = build([
      { op: 'addLayer', name: 'Data', where: 'below' },
      { op: 'addShape', label: 'API', position: { x: 400, z: 200 } },
      { op: 'addShape', label: 'Worker', position: { x: 400, z: 200 } },
      { op: 'addShape', label: 'DB', layer: 'Data', position: { x: 37, z: 11 } },
      { op: 'connect', from: 'API', to: 'Worker' },
    ])
    const { doc, results } = applyOps(before, [{ op: 'layout', layer: 'Layer 1' }])
    expect(results[0].layers).toEqual(['l1'])
    expect(byLabel(doc, 'DB').position).toEqual({ x: 37, z: 11 })
    expect(byLabel(doc, 'API').position.x).toBeLessThan(byLabel(doc, 'Worker').position.x)
    // The pair stays centred where it was.
    expect((byLabel(doc, 'API').position.x + byLabel(doc, 'Worker').position.x) / 2).toBe(400)
  })

  it('leaves locked shapes where they are, and says so', () => {
    const { doc, warnings } = applyOps(blank(), [
      { op: 'addShape', label: 'Pinned', position: { x: 777, z: 333 }, locked: true },
      { op: 'addShape', label: 'A', position: { x: 0, z: 0 } },
      { op: 'addShape', label: 'B', position: { x: 0, z: 0 } },
      { op: 'connect', from: 'A', to: 'B' },
      { op: 'layout' },
    ])
    expect(byLabel(doc, 'Pinned').position).toEqual({ x: 777, z: 333 })
    expect(warnings).toEqual(['ops[4] (layout): left 1 locked shape where it is (n1).'])
  })

  it('refits a zone around the shapes that were inside it', () => {
    const doc = build([
      { op: 'addShape', kind: 'zone', label: 'VPC', position: { x: 0, z: 0 }, size: { width: 600, depth: 400 } },
      { op: 'addShape', label: 'A', position: { x: -100, z: 0 } },
      { op: 'addShape', label: 'B', position: { x: -100, z: 10 } },
      { op: 'addShape', label: 'Outside', position: { x: 900, z: 0 } },
      { op: 'connect', from: 'A', to: 'B' },
      { op: 'connect', from: 'B', to: 'Outside' },
      { op: 'layout' },
    ])
    const zone = footprintBounds(byLabel(doc, 'VPC'))
    for (const label of ['A', 'B']) {
      const r = footprintBounds(byLabel(doc, label))
      expect(r.minX >= zone.minX && r.maxX <= zone.maxX && r.minZ >= zone.minZ && r.maxZ <= zone.maxZ, label).toBe(true)
    }
    const outside = byLabel(doc, 'Outside').position
    expect(outside.x > zone.maxX || outside.x < zone.minX || outside.z > zone.maxZ || outside.z < zone.minZ).toBe(true)
  })

  it('drops hand-placed bend points of connectors whose shapes moved', () => {
    const doc = build([...CHAIN.slice(0, 4), { op: 'connect', from: 'A', to: 'B', waypoints: [{ x: 5, z: 5 }] }, { op: 'layout' }])
    expect(Object.values(doc.edges)[0].waypoints).toBeUndefined()
  })

  it('takes spacing', () => {
    const doc = build([...CHAIN, { op: 'layout', spacing: { rank: 40 } }])
    expect(byLabel(doc, 'B').position.x - byLabel(doc, 'A').position.x).toBe(200)
  })
  /** A chain of `count` steps, "Step 1" to "Step n". */
  function chain(count: number): Op[] {
    const ops: Op[] = []
    for (let i = 1; i <= count; i++) ops.push({ op: 'addShape', kind: 'roundedBox', label: `Step ${i}` })
    for (let i = 1; i < count; i++) ops.push({ op: 'connect', from: `Step ${i}`, to: `Step ${i + 1}` })
    return ops
  }

  it('folds a long chain into rows that run back and forth, each starting under the end of the one before', () => {
    const doc = build([...chain(14), { op: 'layout', force: true }])
    const at = (i: number) => byLabel(doc, `Step ${i}`).position
    // 14 steps in three rows of at most five: left to right, right to left, left to right.
    expect(new Set([1, 2, 3, 4, 5].map((i) => at(i).z)).size).toBe(1)
    expect(new Set([6, 7, 8, 9, 10].map((i) => at(i).z)).size).toBe(1)
    expect(new Set([11, 12, 13, 14].map((i) => at(i).z)).size).toBe(1)
    expect(at(6).z).toBeGreaterThan(at(5).z)
    expect(at(11).z).toBeGreaterThan(at(10).z)
    expect(at(2).x).toBeGreaterThan(at(1).x)
    expect(at(7).x).toBeLessThan(at(6).x)
    expect(at(12).x).toBeGreaterThan(at(11).x)
    // The step that starts a row sits straight under the one that ended the row before.
    expect(at(6).x).toBe(at(5).x)
    expect(at(11).x).toBe(at(10).x)
    // Far narrower than one row of fourteen (13 x 280), nothing on top of anything, everything on the grid.
    const xs = Object.values(doc.nodes).map((n) => n.position.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(4 * 280)
    expect(overlaps(doc)).toEqual([])
    for (const n of Object.values(doc.nodes)) expect(Math.abs(n.position.x % 20) + Math.abs(n.position.z % 20)).toBe(0)
    // Laying out again changes nothing.
    expect(applyOps(doc, [{ op: 'layout', force: true }]).results[0].ids).toEqual([])
  })

  it('folds a chain of eight that no shape of another layer connects to, whatever else another layer holds', () => {
    const steps = (doc: ArchDocument) => [1, 2, 3, 4, 5, 6, 7, 8].map((i) => [byLabel(doc, `Step ${i}`).position.x, byLabel(doc, `Step ${i}`).position.z])
    // Two rows of four: left to right, then back under them.
    expect(steps(build([...chain(8), { op: 'layout', force: true }]))).toEqual([[20, -20], [300, -20], [580, -20], [860, -20], [860, 180], [580, 180], [300, 180], [20, 180]])
    const notes: Op[] = [
      { op: 'addLayer', name: 'Notes' },
      { op: 'addShape', label: 'Note 1', layer: 'Notes' },
      { op: 'addShape', label: 'Note 2', layer: 'Notes' },
      { op: 'connect', from: 'Note 1', to: 'Note 2' },
    ]
    expect(steps(build([...chain(8), ...notes, { op: 'layout', force: true }]))).toEqual([[20, 80], [300, 80], [580, 80], [860, 80], [860, 280], [580, 280], [300, 280], [20, 280]])
  })

  it('leaves a chain of seven, and a flow that branches a lot, in one piece', () => {
    const seven = build([...chain(7), { op: 'layout', force: true }])
    expect(new Set(Object.values(seven.nodes).map((n) => n.position.z)).size).toBe(1)
    const fan: Op[] = [...chain(9)]
    for (let i = 1; i <= 9; i++) fan.push({ op: 'addShape', kind: 'roundedBox', label: `Side ${i}` }, { op: 'connect', from: `Step ${i}`, to: `Side ${i}` })
    const wide = build([...fan, { op: 'layout', force: true }])
    const steps = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => byLabel(wide, `Step ${i}`).position.x)
    expect([...steps].sort((a, b) => a - b)).toEqual(steps)
  })

  it('arranges a first draft even when the check finds nothing wrong, but not an arrangement made by hand', () => {
    // Shapes dropped in the next free spot by this very batch: nobody arranged them, so layout does, although
    // the router takes their connectors round each other cleanly enough for the check to pass.
    const draft: Op[] = [
      { op: 'addShape', kind: 'roundedBox', label: 'C' },
      { op: 'addShape', kind: 'roundedBox', label: 'A' },
      { op: 'addShape', kind: 'roundedBox', label: 'B' },
      { op: 'connect', from: 'A', to: 'B' },
      { op: 'connect', from: 'B', to: 'C' },
    ]
    const first = applyOps(blank(), [...draft, { op: 'layout' }])
    expect(first.results[5].kept).toBeUndefined()
    const x = (label: string) => byLabel(first.doc, label).position.x
    expect(x('A')).toBeLessThan(x('B'))
    expect(x('B')).toBeLessThan(x('C'))
    // The same shapes at places someone chose, with nothing wrong: left as they are unless forced.
    const placed: Op[] = [
      { op: 'addShape', kind: 'roundedBox', label: 'C', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'A', position: { x: 0, z: 300 } },
      { op: 'addShape', kind: 'roundedBox', label: 'B', position: { x: 400, z: 300 } },
      { op: 'connect', from: 'A', to: 'B' },
      { op: 'connect', from: 'B', to: 'C' },
    ]
    const kept = applyOps(blank(), [...placed, { op: 'layout' }])
    expect(kept.results[5]).toMatchObject({ kept: true, ids: [] })
    expect(kept.warnings.join(' ')).toMatch(/left the arrangement as it is/)
    expect(applyOps(blank(), [...placed, { op: 'layout', force: true }]).results[5].kept).toBeUndefined()
  })

  it('puts a zone with nothing in it past the end of everything else', () => {
    const doc = build([...CHAIN, { op: 'addShape', kind: 'zone', label: 'Later' }, { op: 'addShape', kind: 'note', label: 'Loose' }, { op: 'layout', force: true }])
    const zone = footprintBounds(byLabel(doc, 'Later'))
    const others = Object.values(doc.nodes).filter((n) => n.label !== 'Later').map(footprintBounds)
    expect(zone.minX).toBeGreaterThan(Math.max(...others.map((r) => r.maxX)))
  })
})

describe('the names written under shapes', () => {
  it.each(['right', 'down'] as const)('to the %s: a name of many lines has the room it takes, and one that fits in the gap moves nothing', (direction) => {
    const bakery = (label: string): ArchDocument =>
      applyOps(createDocument('Bakery'), [
        { op: 'setSettings', shapeTheme: 'tiles' },
        ...['oven', 'shelf', 'till'].map((id, at) => ({ op: 'addShape', id, concept: 'service', label, position: { x: at * 10, z: 0 } })),
        { op: 'connect', from: 'oven', to: 'shelf' },
        { op: 'connect', from: 'oven', to: 'till' },
        { op: 'layout', direction, force: true },
      ]).doc
    const places = (doc: ArchDocument): unknown => Object.values(doc.nodes).map(({ position }) => position)
    const tall = bakery('rye bread '.repeat(12).trim())
    for (const node of Object.values(tall.nodes)) for (const other of Object.values(tall.nodes)) if (other !== node) expect(rectsOverlap(nameBox(nameOnStage(node)!), footprintBounds(other))).toBe(false)
    expect(places(bakery('Rye bread'))).toEqual(places(bakery('')))
    // A second layout moves nothing, also where the long name stands at one side of the drawing.
    const uneven = applyOps(tall, [{ op: 'updateShape', shape: 'oven', label: 'Oven' }, { op: 'updateShape', shape: 'shelf', label: 'Shelf' }, { op: 'layout', direction, force: true }]).doc
    expect(places(applyOps(uneven, [{ op: 'layout', direction, force: true }]).doc)).toEqual(places(uneven))
  })
})
