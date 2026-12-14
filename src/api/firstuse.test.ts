import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { footprintBounds, pointInFootprint } from '../model/geometry'
import type { ArchDocument, NodeItem } from '../model/types'
import { checkDiagram, checkDocument, describeFindings } from './check'
import { OpError } from './fields'
import { applyOps } from './ops'
import type { Op } from './ops'

/**
 * What a first-time agent user ran into, drawing a 27-part system with only the skill and the help text: each
 * test here is one of their findings, kept from coming back.
 */

function blank(): ArchDocument {
  const doc = createDocument('First use')
  doc.layers[0].id = 'l1'
  doc.layers[0].name = 'Agents'
  doc.groundLayerId = 'l1'
  // The basic shapes: sizes that do not depend on which artwork themes are installed.
  doc.settings.shapeTheme = 'classic'
  return doc
}

function build(ops: unknown[], from: ArchDocument = blank()) {
  return applyOps(from, ops as Op[])
}

function byLabel(doc: ArchDocument, label: string): NodeItem {
  const node = Object.values(doc.nodes).find((n) => n.label === label)
  if (!node) throw new Error(`no shape "${label}"`)
  return node
}

function refusal(ops: unknown[], from: ArchDocument = blank()): string {
  try {
    applyOps(from, ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  throw new Error('the ops were applied, but should have been refused')
}

const FEEDERS = ['Slack', 'Webhook', 'Nightly schedule', 'Task items']

/** Four triggers on the layer above, all feeding one orchestrator: the shape of the failure that was reported. */
const FAN_IN: unknown[] = [
  { op: 'addLayer', name: 'Triggers' },
  ...FEEDERS.map((label) => ({ op: 'addShape', kind: 'roundedBox', label, layer: 'Triggers' })),
  { op: 'addShape', kind: 'roundedBox', label: 'Orchestrator' },
  { op: 'addShape', kind: 'roundedBox', label: 'Worker' },
  { op: 'connect', from: 'Orchestrator', to: 'Worker' },
  ...FEEDERS.map((label) => ({ op: 'connect', from: label, to: 'Orchestrator' })),
]

describe('layout: several shapes that feed one shape on another layer', () => {
  it('stand side by side along their band, around the shape they feed, not stacked in a column over it', () => {
    const { doc } = build([...FAN_IN, { op: 'layout' }])
    const feeders = FEEDERS.map((label) => byLabel(doc, label))
    // One row: the same place across the flow, different places along it.
    expect(new Set(feeders.map((n) => n.position.z)).size).toBe(1)
    expect(new Set(feeders.map((n) => n.position.x)).size).toBe(FEEDERS.length)
    const target = byLabel(doc, 'Orchestrator')
    const xs = feeders.map((n) => n.position.x)
    expect(target.position.x).toBeGreaterThanOrEqual(Math.min(...xs))
    expect(target.position.x).toBeLessThanOrEqual(Math.max(...xs))
    // Above it on the page (the upper layer's band comes first), and no connector runs through a feeder.
    expect(feeders[0].position.z).toBeLessThan(target.position.z)
    expect(checkDiagram(doc).filter((finding) => finding.kind === 'through' || finding.kind === 'overlap' || finding.kind === 'stacked')).toEqual([])
  })

  it('does the same turned a quarter turn, with the flow running down', () => {
    const { doc } = build([...FAN_IN, { op: 'layout', direction: 'down' }])
    const feeders = FEEDERS.map((label) => byLabel(doc, label))
    expect(new Set(feeders.map((n) => n.position.x)).size).toBe(1)
    expect(new Set(feeders.map((n) => n.position.z)).size).toBe(FEEDERS.length)
  })

  it('gives the same arrangement every time, and laying out twice changes nothing more', () => {
    const once = build([...FAN_IN, { op: 'layout' }]).doc
    const again = build([{ op: 'layout', force: true }], once)
    expect(again.results[0].ids).toEqual([])
    expect(again.doc.nodes).toEqual(once.nodes)
  })
})

describe('layout: one layer at a time', () => {
  it('never lands on the shapes of the layers that stay, in either direction', () => {
    const laidOut = build([...FAN_IN, { op: 'layout' }]).doc
    for (const direction of ['down', 'right'] as const) {
      const { doc } = build([{ op: 'layout', layer: 'Triggers', direction, force: true }], laidOut)
      const upper = FEEDERS.map((label) => footprintBounds(byLabel(doc, label)))
      const lower = ['Orchestrator', 'Worker'].map((label) => footprintBounds(byLabel(doc, label)))
      for (const a of upper) {
        for (const b of lower) expect(a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ, direction).toBe(false)
      }
      // The layers that were not asked for did not move.
      expect(byLabel(doc, 'Orchestrator').position).toEqual(byLabel(laidOut, 'Orchestrator').position)
    }
  })
})

describe('zones hold shapes', () => {
  const SANDBOX: unknown[] = [
    { op: 'addShape', kind: 'roundedBox', label: 'Orchestrator' },
    { op: 'addShape', concept: 'sandbox', label: 'Sandbox' },
    { op: 'addShape', kind: 'roundedBox', label: 'Agent A', in: 'Sandbox' },
    { op: 'addShape', kind: 'roundedBox', label: 'Agent B', in: 'Sandbox' },
    { op: 'addShape', kind: 'roundedBox', label: 'Reviewer' },
    { op: 'connect', from: 'Orchestrator', to: 'Agent A' },
    { op: 'connect', from: 'Orchestrator', to: 'Agent B' },
    { op: 'connect', from: 'Agent A', to: 'Reviewer' },
  ]
  const inside = (doc: ArchDocument, zone: string): string[] =>
    Object.values(doc.nodes)
      .filter((n) => n.label !== zone && pointInFootprint(byLabel(doc, zone), n.position))
      .map((n) => n.label)

  it('"in" puts a new shape inside the zone, on the zone\'s layer', () => {
    const { doc } = build(SANDBOX)
    expect(inside(doc, 'Sandbox').sort()).toEqual(['Agent A', 'Agent B'])
    expect(byLabel(doc, 'Agent A').layerId).toBe(byLabel(doc, 'Sandbox').layerId)
    // Not on top of each other, and not swallowing what was placed without "in".
    expect(byLabel(doc, 'Agent A').position).not.toEqual(byLabel(doc, 'Agent B').position)
  })

  it('layout keeps a zone and its shapes together, fitted, and everything else out of it', () => {
    // Forced: the router goes round shapes now, so the check finds nothing to fix in the unarranged diagram and
    // a plain layout would leave it as it is.
    const { doc, warnings } = build([...SANDBOX, { op: 'layout', force: true }])
    expect(inside(doc, 'Sandbox').sort()).toEqual(['Agent A', 'Agent B'])
    const frame = footprintBounds(byLabel(doc, 'Sandbox'))
    for (const label of ['Agent A', 'Agent B']) {
      const r = footprintBounds(byLabel(doc, label))
      expect(r.minX >= frame.minX && r.maxX <= frame.maxX && r.minZ >= frame.minZ && r.maxZ <= frame.maxZ, label).toBe(true)
    }
    // The zone takes its place in the flow like any shape: after what feeds its shapes, before what they feed.
    expect(byLabel(doc, 'Orchestrator').position.x).toBeLessThan(frame.minX)
    expect(byLabel(doc, 'Reviewer').position.x).toBeGreaterThan(frame.maxX)
    expect(warnings.filter((warning) => /empty|overlap|straddles/.test(warning))).toEqual([])
  })

  it('a zone grows to hold what is put in it, and "in": null takes a shape out', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ op: 'addShape', kind: 'roundedBox', label: `Step ${i + 1}`, in: 'Sandbox' }))
    const { doc } = build([{ op: 'addShape', concept: 'sandbox', label: 'Sandbox' }, ...many])
    expect(inside(doc, 'Sandbox')).toHaveLength(7)
    const out = build([{ op: 'updateShape', shape: 'Step 1', in: null }], doc).doc
    expect(inside(out, 'Sandbox')).toHaveLength(6)
    const back = build([{ op: 'updateShape', shape: 'Step 1', in: 'Sandbox' }], out).doc
    expect(inside(back, 'Sandbox')).toHaveLength(7)
  })

  it('refuses "in" for something that is not a zone, or on another layer, saying what would work', () => {
    expect(refusal([{ op: 'addShape', kind: 'box', label: 'Box' }, { op: 'addShape', label: 'X', in: 'Box' }])).toMatch(/"in" "Box" is a box, not a zone/)
    expect(refusal([{ op: 'addLayer', name: 'Data' }, { op: 'addShape', kind: 'zone', label: 'Z' }, { op: 'addShape', label: 'X', layer: 'Data', in: 'Z' }])).toMatch(/is on layer "Agents", not on "Data"/)
    // The field the first-time user guessed is still refused, and the answer now names the one that exists.
    expect(refusal([{ op: 'addShape', kind: 'zone', label: 'Z' }, { op: 'addShape', label: 'X', zone: 'Z' }])).toMatch(/unknown field "zone".*"in"/)
  })
})

describe('updateShape', () => {
  it('a box turned into a zone becomes a zone: flat, translucent and zone-sized, keeping its colour', () => {
    const { doc } = build([{ op: 'addShape', concept: 'ci-pipeline', kind: 'roundedBox', label: 'CI' }, { op: 'updateShape', shape: 'CI', kind: 'zone' }])
    const made = build([{ op: 'addShape', concept: 'ci-pipeline', kind: 'zone', label: 'CI' }]).doc
    const [changed, fresh] = [byLabel(doc, 'CI'), byLabel(made, 'CI')]
    expect(changed.kind).toBe('zone')
    expect(changed.size).toEqual(fresh.size)
    expect(changed.style).toEqual(fresh.style)
    expect(changed.style.opacity).toBeLessThan(0.5)
  })

  it('keeps what was changed by hand when the kind changes', () => {
    const { doc } = build([
      { op: 'addShape', kind: 'box', label: 'Wide', size: { width: 400 }, style: { opacity: 0.8 } },
      { op: 'updateShape', shape: 'Wide', kind: 'zone' },
    ])
    expect(byLabel(doc, 'Wide').size.width).toBe(400)
    expect(byLabel(doc, 'Wide').style.opacity).toBe(0.8)
  })

  it('changes several shapes, or all of them, in one operation', () => {
    const three = [{ op: 'addShape', label: 'A' }, { op: 'addShape', label: 'B' }, { op: 'addShape', label: 'C' }]
    const all = build([...three, { op: 'updateShape', shapes: 'all', style: { fontSize: 22 } }])
    expect(Object.values(all.doc.nodes).map((n) => n.style.fontSize)).toEqual([22, 22, 22])
    expect(all.results[3].ids).toHaveLength(3)
    const some = build([...three, { op: 'updateShape', shapes: ['A', 'C'], style: { fill: 'red' } }]).doc
    expect(byLabel(some, 'A').style.fill).toBe(byLabel(some, 'C').style.fill)
    expect(byLabel(some, 'B').style.fill).not.toBe(byLabel(some, 'A').style.fill)
    expect(refusal([...three, { op: 'updateShape', shapes: ['A', 'B'], label: 'Same' }])).toMatch(/belong to one shape/)
  })
})

describe('layout leaves a tidy diagram alone', () => {
  const BY_HAND: unknown[] = [
    { op: 'addShape', kind: 'roundedBox', label: 'A', position: { x: 0, z: 0 } },
    { op: 'addShape', kind: 'roundedBox', label: 'B', position: { x: 0, z: 400 } },
    { op: 'addShape', kind: 'roundedBox', label: 'C', position: { x: 600, z: 200 } },
    { op: 'connect', from: 'A', to: 'C' },
    { op: 'connect', from: 'B', to: 'C' },
  ]

  it('keeps an arrangement the check finds nothing wrong with, and says so', () => {
    const placed = build(BY_HAND).doc
    expect(checkDiagram(placed)).toEqual([])
    const { doc, results, warnings } = build([{ op: 'layout' }], placed)
    expect(results[0]).toMatchObject({ op: 'layout', kept: true, ids: [] })
    expect(doc.nodes).toEqual(placed.nodes)
    expect(warnings.join('\n')).toMatch(/left the arrangement as it is.*"force": true/)
  })

  it('arranges it when told to', () => {
    const placed = build(BY_HAND).doc
    const { results } = build([{ op: 'layout', force: true }], placed)
    expect(results[0].kept).toBeUndefined()
    expect(results[0].ids?.length).toBeGreaterThan(0)
  })

  it('arranges a diagram that has something wrong with it, and reports what is left', () => {
    const { results, warnings } = build([
      { op: 'addShape', kind: 'roundedBox', label: 'A', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'B', position: { x: 40, z: 20 } },
      { op: 'connect', from: 'A', to: 'B' },
      { op: 'layout' },
    ])
    expect(results[3].kept).toBeUndefined()
    expect(results[3].ids?.length).toBeGreaterThan(0)
    expect(results[3].findings).toBe(0)
    expect(warnings).toEqual([])
  })
})

describe('the check says in words what the picture cannot be trusted to show', () => {
  const at = (label: string, x: number, z: number): unknown => ({ op: 'addShape', kind: 'roundedBox', label, position: { x, z } })

  it('finds nothing in a clean diagram', () => {
    const { doc } = build([at('A', 0, 0), at('B', 400, 0), { op: 'connect', from: 'A', to: 'B', label: 'calls' }])
    expect(checkDocument(doc)).toEqual([])
    expect(describeFindings([])).toMatch(/^Nothing to fix/)
  })

  it('a connector through a shape', () => {
    // A straight connector is a straight line through whatever stands on it; the other routings go round.
    const { doc } = build([at('A', 0, 0), at('In the way', 300, 0), at('B', 600, 0), { op: 'connect', from: 'A', to: 'B', routing: 'straight' }])
    const findings = checkDiagram(doc)
    expect(findings.map((finding) => finding.kind)).toEqual(['through'])
    const round = build([at('A', 0, 0), at('In the way', 300, 0), at('B', 600, 0), { op: 'connect', from: 'A', to: 'B' }]).doc
    expect(checkDiagram(round)).toEqual([])
    expect(findings[0].message).toMatch(/Connector e1 \("A" \(n1\) to "B" \(n3\)\) runs through "In the way" \(n2\)/)
    expect(findings[0]).toMatchObject({ shapes: ['n2'], connectors: ['e1'] })
  })

  it('shapes on top of each other, on one layer and across layers', () => {
    const { doc } = build([{ op: 'addLayer', name: 'Above' }, at('A', 0, 0), at('B', 60, 20), { op: 'addShape', kind: 'roundedBox', label: 'C', layer: 'Above', position: { x: 0, z: 0 } }])
    expect(checkDiagram(doc).map((finding) => finding.kind).sort()).toEqual(['overlap', 'stacked', 'stacked'])
  })

  it('two unrelated connectors on one line, but not a bracket of connectors into one shape', () => {
    // Two connectors bent by hand onto one line: the picture shows one line with two heads. (Left to itself the
    // router gives each a lane of its own; it never moves a connector whose bends someone placed.)
    const row = [at('A', 0, 0), at('B', 300, 0), at('C', 600, 0), at('D', 900, 0)]
    const hidden = build([
      ...row,
      { op: 'connect', from: 'A', to: 'D', fromSide: 'n', toSide: 'n', waypoints: [{ x: 0, z: -120 }, { x: 900, z: -120 }] },
      { op: 'connect', from: 'B', to: 'C', fromSide: 'n', toSide: 'n', waypoints: [{ x: 300, z: -120 }, { x: 600, z: -120 }] },
    ]).doc
    expect(checkDiagram(hidden).some((finding) => finding.kind === 'shared' && finding.connectors.join() === 'e1,e2')).toBe(true)
    const apart = build([...row, { op: 'connect', from: 'A', to: 'D', fromSide: 'n', toSide: 'n' }, { op: 'connect', from: 'B', to: 'C', fromSide: 'n', toSide: 'n' }]).doc
    expect(checkDiagram(apart).filter((finding) => finding.kind === 'shared')).toEqual([])
    const bracket = build([at('A', 0, 0), at('B', 0, 200), at('C', 400, 100), { op: 'connect', from: 'A', to: 'C' }, { op: 'connect', from: 'B', to: 'C' }]).doc
    expect(checkDiagram(bracket).filter((finding) => finding.kind === 'shared')).toEqual([])
  })

  it('an empty zone, and the findings of a sub-diagram', () => {
    const { doc } = build([
      at('A', 0, 0),
      { op: 'createSubDiagram', shape: 'A' },
      { op: 'addShape', kind: 'zone', label: 'Empty', diagram: 'g1' },
    ])
    const findings = checkDocument(doc)
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ kind: 'empty-zone', diagram: 'g1' })
    expect(describeFindings(findings)).toMatch(/^1 thing to look at: 1 zone is empty\.\n- \[g1\] Zone "Empty"/)
  })
})

describe('layout chooses sides for connectors its arrangement would hide', () => {
  it('a connector that runs back along a row is drawn round it, by the router or by the sides layout chooses', () => {
    const { doc, results } = build([
      { op: 'addShape', kind: 'roundedBox', label: 'Plan' },
      { op: 'addShape', kind: 'roundedBox', label: 'Act' },
      { op: 'addShape', kind: 'roundedBox', label: 'Reflect' },
      { op: 'addShape', kind: 'roundedBox', label: 'Hand off' },
      { op: 'connect', from: 'Plan', to: 'Act' },
      { op: 'connect', from: 'Act', to: 'Reflect' },
      { op: 'connect', from: 'Reflect', to: 'Hand off' },
      { op: 'connect', from: 'Reflect', to: 'Plan', label: 'not yet: replan', style: { dash: 'dashed' } },
      { op: 'layout' },
    ])
    // The router takes it round by itself where it can, with both ends still automatic; where layout had to
    // choose sides, the result names the connector. Either way the picture shows no line through or along another.
    const back = doc.edges.e4
    const chosen = [back.source.side, back.target.side].some((side) => side !== 'auto')
    expect((results[8].rerouted ?? []).includes('e4')).toBe(chosen)
    expect(checkDiagram(doc).filter((finding) => finding.kind === 'through' || finding.kind === 'shared' || finding.kind === 'label')).toEqual([])
  })
})

describe('layout names the connectors whose sides went back to automatic', () => {
  const box = (label: string, x: number, z: number, layer?: string): unknown => ({ op: 'addShape', kind: 'roundedBox', label, position: { x, z }, layer })
  /** Three shapes on "Agents" that a layout of that layer moves, and two on "Above" that it leaves. */
  const drawing: unknown[] = [
    { op: 'addLayer', name: 'Above' },
    box('A', 0, 0),
    box('B', 37, 300),
    box('C', 500, 110),
    box('X', 0, 0, 'Above'),
    box('Y', 400, 0, 'Above'),
    { op: 'connect', from: 'A', to: 'B', fromSide: 'e', toSide: 'w' },
    { op: 'connect', from: 'B', to: 'C' },
    { op: 'connect', from: 'A', to: 'X', fromSide: 'up' },
    { op: 'connect', from: 'X', to: 'Y', fromSide: 'e', toSide: 'w' },
  ]
  const arrange = { op: 'layout', layer: 'Agents', force: true }
  const sides = (doc: ArchDocument): Record<string, string> =>
    Object.fromEntries(Object.values(doc.edges).map((edge) => [edge.id, `${edge.source.side} ${edge.target.side}`]))

  it('names a connector of a moved shape that had a side and has none now, and no other', () => {
    const { doc, results, warnings } = build([...drawing, arrange])
    const result = results[results.length - 1]
    expect(result.ids).toEqual(expect.arrayContaining(['n1', 'n2', 'n3']))
    expect(sides(doc)).toEqual({ e1: 'auto auto', e2: 'auto auto', e3: 'up auto', e4: 'e w' })
    expect(result.sidesReset).toEqual(['e1'])
    expect(result.sidesResetCount).toBe(1)
    expect(warnings).toEqual([
      'ops[10] (layout): 1 connector of moved shapes starts again from automatic sides (e1). Where you want a side, set it again after the layout with updateConnector fromSide / toSide.',
    ])
  })

  it('a place along a side goes with the side', () => {
    const { doc } = build([...drawing, { op: 'updateConnector', connector: 'e1', fromOffset: 0.5, toOffset: -0.5 }, arrange])
    expect(doc.edges.e1.source).toEqual({ nodeId: 'n1', side: 'auto' })
    expect(doc.edges.e1.target).toEqual({ nodeId: 'n2', side: 'auto' })
  })

  it('says nothing the second time, nor where no connector had a side, nor where the drawing is left as it is', () => {
    const once = build([...drawing, arrange]).doc
    const again = build([arrange], once)
    expect(again.results[0]).not.toHaveProperty('sidesReset')
    expect(again.results[0]).not.toHaveProperty('sidesResetCount')
    expect(again.warnings).toEqual([])

    const plain = build([box('A', 0, 0), box('B', 37, 300), { op: 'connect', from: 'A', to: 'B' }, { op: 'layout', force: true }])
    expect(plain.results[3]).toEqual({ op: 'layout', ids: plain.results[3].ids, layers: ['l1'], findings: 0, rerouted: [] })
    expect(plain.warnings).toEqual([])

    const tidy = build([box('A', 0, 0), box('B', 0, 400), { op: 'connect', from: 'A', to: 'B', fromSide: 'e', toSide: 'e' }]).doc
    const left = build([{ op: 'layout' }], tidy)
    expect(left.results[0]).toEqual({ op: 'layout', ids: [], layers: ['l1'], kept: true, findings: 0 })
    expect(sides(left.doc)).toEqual({ e1: 'e e' })
  })

  it('lists the first eight in the order of the drawing and counts them all', () => {
    const shapes = Array.from({ length: 13 }, (_, i) => box(`S${i}`, (i % 4) * 37, i * 53))
    const connectors = Array.from({ length: 12 }, (_, i) => ({ op: 'connect', from: `S${i}`, to: `S${i + 1}`, fromSide: 'n' }))
    const { results, warnings } = build([...shapes, ...connectors, { op: 'layout', force: true }])
    const result = results[results.length - 1]
    expect(result.sidesReset).toEqual(['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8'])
    expect(result.sidesResetCount).toBe(12)
    expect(warnings[0]).toBe(
      'ops[25] (layout): 12 connectors of moved shapes start again from automatic sides (e1, e2, e3, e4, e5, e6, e7, e8 and 4 more). Where you want a side, set it again after the layout with updateConnector fromSide / toSide.',
    )
  })

  it('misses no connector that lost a side: one that got another side is among those it chose sides for', () => {
    const ops: unknown[] = [
      box('Plan', 0, 0),
      box('Act', 37, 300),
      box('Reflect', 500, 110),
      box('Hand off', 90, 620),
      { op: 'connect', from: 'Plan', to: 'Act', fromSide: 'n', toSide: 'n' },
      { op: 'connect', from: 'Act', to: 'Reflect', fromSide: 'w' },
      { op: 'connect', from: 'Reflect', to: 'Hand off', toSide: 's' },
      { op: 'connect', from: 'Reflect', to: 'Plan', label: 'not yet: replan', fromSide: 'e', toSide: 'w' },
      { op: 'connect', from: 'Hand off', to: 'Plan', fromSide: 'n', toSide: 'n' },
    ]
    const before = build(ops).doc
    const { doc, results } = build([...ops, { op: 'layout', force: true }])
    const result = results[results.length - 1]
    const compass = (side: string): boolean => side !== 'auto' && side !== 'up' && side !== 'down'
    const ends = (from: ArchDocument, id: string): string[] => [from.edges[id].source.side, from.edges[id].target.side]
    const wentBack = Object.keys(before.edges).filter((id) => ends(before, id).some((side, end) => compass(side) && ends(doc, id)[end] === 'auto'))
    const gotAnother = Object.keys(before.edges).filter((id) => ends(before, id).some((side, end) => compass(side) && compass(ends(doc, id)[end]) && ends(doc, id)[end] !== side))
    expect(result.sidesResetCount ?? 0).toBe(wentBack.length)
    expect(result.sidesReset ?? []).toEqual(wentBack.slice(0, 8))
    expect(result.rerouted).toEqual(expect.arrayContaining(gotAnother))
    expect(wentBack.length + gotAnother.length).toBeGreaterThan(0)
  })
})

describe('messages', () => {
  it('a misspelt concept is suggested once, and points at the catalogue, not at an HTTP endpoint first', () => {
    const message = refusal([{ op: 'addShape', concept: 'orchestator', label: 'X' }])
    expect(message).toMatch(/Did you mean "orchestrator"\?/)
    expect(message).not.toMatch(/"orchestrator" or "Orchestrator"/)
    expect(message.indexOf('catalogue command')).toBeLessThan(message.indexOf('GET /api/catalogue'))
  })

  it('a label that was lengthened since is offered before the list of everything', () => {
    const message = refusal([
      { op: 'addShape', label: 'Orchestrator (always on)' },
      { op: 'addShape', label: 'LLM gateway' },
      { op: 'connect', from: 'Orchestrator', to: 'LLM gateway' },
    ])
    expect(message).toMatch(/"from" "Orchestrator" is not the id or the label of a shape in the diagram\. Did you mean "Orchestrator \(always on\)" \(n1\)\?/)
  })
})
