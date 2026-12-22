import { describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'
import { count, LIMITS } from '../model/validate'
import { moveSet, zonePassengers } from '../scene/interaction/zones'
import { OpError } from './fields'
import { applyOps } from './ops'
import type { OpResult } from './ops'

// The labels that an answer quotes are kept, each as often as it is quoted. The quoting is the real one.
const quotedLabels = vi.hoisted((): string[] => [])
vi.mock('./labelSaid', async (importOriginal) => {
  const real = await importOriginal<typeof import('./labelSaid')>()
  const quoted: typeof real.quoted = (label, most) => {
    quotedLabels.push(label)
    return real.quoted(label, most)
  }
  return { ...real, quoted }
})

/**
 * moveToLayer and copyShapes with "contents": a named zone goes with the shapes that stand in it, to any depth.
 * Without the word the named shapes alone go, and the answer counts what stands in a named zone and was left.
 */

const WORLD = 1_000_000

/**
 * The zone Dock on the layer Floor holds Pallet, Crane, the locked Safe and the zone Bay with Scale. Bay reaches
 * over the east edge of Dock, where Lamp stands: in Bay and not in Dock. Gate stands beside Dock, Drone over it
 * on the layer Roof. Pallet hands to Crane, Scale to Lamp, Crane to Gate.
 */
function yard(): ArchDocument {
  const doc = createDocument('Yard')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  doc.settings.snapToGrid = false
  const add = (id: string, layerId: string, kind: 'zone' | 'box', x: number, z: number, width: number, depth: number): void => {
    doc.nodes[id] = createNode({ id, layerId, kind, x, z, label: id[0].toUpperCase() + id.slice(1), size: { width, depth } })
  }
  const made = applyOps(doc, [
    { op: 'addLayer', id: 'l2', name: 'Loft' },
    { op: 'addLayer', id: 'l3', name: 'Roof' },
  ]).doc
  doc.layers = made.layers
  add('dock', 'l1', 'zone', 0, 0, 600, 400)
  add('pallet', 'l1', 'box', -200, 0, 80, 60)
  add('crane', 'l1', 'box', -50, 0, 80, 60)
  add('safe', 'l1', 'box', -50, 120, 80, 60)
  doc.nodes.safe.locked = true
  add('bay', 'l1', 'zone', 250, 0, 220, 200)
  add('scale', 'l1', 'box', 200, 0, 60, 40)
  add('lamp', 'l1', 'box', 340, 0, 40, 30)
  add('gate', 'l1', 'box', 800, 0, 80, 60)
  add('drone', 'l3', 'box', 0, -100, 80, 60)
  return applyOps(doc, [
    { op: 'connect', id: 'pc', from: 'pallet', to: 'crane' },
    { op: 'connect', id: 'sl', from: 'scale', to: 'lamp' },
    { op: 'connect', id: 'cg', from: 'crane', to: 'gate' },
  ]).doc
}

const refusal = (doc: ArchDocument, ops: unknown[]): string => {
  try {
    applyOps(doc, ops)
  } catch (error) {
    if (error instanceof OpError) return error.message
    throw error
  }
  return 'applied'
}

/** The ids of the shapes of each layer, sorted. */
const byLayer = (doc: ArchDocument): Record<ID, ID[]> => Object.fromEntries(doc.layers.map((layer) => [layer.id, Object.values(doc.nodes).filter((node) => node.layerId === layer.id).map((node) => node.id).sort()]))

/** The labels of the originals that an answer of copyShapes copied, in the order of its ids. */
const copied = (doc: ArchDocument, result: OpResult): string[] => (result.ids ?? []).map((id) => doc.nodes[id].label.toLowerCase())

const ALL_OF_DOCK = ['pallet', 'crane', 'safe', 'bay', 'scale', 'lamp']
const MOVE_WORD = 'send "contents": true with this operation to move them along.'
const COPY_WORD = 'send "contents": true with this operation to copy them along.'

describe('moveToLayer of a zone, without "contents"', () => {
  it('moves the zone alone, as before', () => {
    const { doc, results } = applyOps(yard(), [{ op: 'moveToLayer', shape: 'dock', layer: 'l2' }])
    expect(results[0].ids).toEqual(['dock'])
    expect(byLayer(doc).l2).toEqual(['dock'])
  })

  it('says how many shapes stand in the zone and stayed, and the word that takes them', () => {
    const { results } = applyOps(yard(), [{ op: 'moveToLayer', shape: 'dock', layer: 'l2' }])
    expect(results[0].say).toBe(`6 shapes stand in zone "Dock" (dock) and stayed on their layer: ${MOVE_WORD}`)
  })

  it('counts a shape once that stands in two named zones, and names both', () => {
    const { results } = applyOps(yard(), [{ op: 'moveToLayer', shapes: ['bay', 'dock'], layer: 'l2' }])
    expect(results[0].say).toBe(`5 shapes stand in the zones "Bay" (bay), "Dock" (dock) and stayed on their layer: ${MOVE_WORD}`)
  })

  it.each([
    ['a shape that is no zone', { op: 'moveToLayer', shape: 'gate', layer: 'l2' }],
    ['a zone that nothing stands in', { op: 'moveToLayer', shape: 'bay', layer: 'l2', before: [{ op: 'removeShape', shapes: ['scale', 'lamp'] }] }],
    ['a zone that is on the layer already', { op: 'moveToLayer', shape: 'dock', layer: 'l1' }],
    ['a zone named with all that stands in it', { op: 'moveToLayer', shapes: ['dock', ...ALL_OF_DOCK], layer: 'l2' }],
  ])('says nothing for %s', (_what, { before = [], ...op }: { before?: unknown[] } & Record<string, unknown>) => {
    const { results } = applyOps(yard(), [...before, op])
    expect(results.at(-1)).not.toHaveProperty('say')
  })
})

describe('moveToLayer of a zone with "contents": true', () => {
  const moved = () => applyOps(yard(), [{ op: 'moveToLayer', shape: 'dock', layer: 'l2', contents: true }])

  it('takes what stands in the zone and in a zone on it, and leaves a locked shape and a shape of another layer', () => {
    expect(byLayer(moved().doc)).toEqual({ l1: ['gate', 'safe'], l2: ['bay', 'crane', 'dock', 'lamp', 'pallet', 'scale'], l3: ['drone'] })
  })

  it('answers the named zone first, then what came with it', () => {
    expect(moved().results[0].ids).toEqual(['dock', 'pallet', 'crane', 'bay', 'scale', 'lamp'])
  })

  it('keeps every place', () => {
    const start = yard()
    const { doc } = moved()
    for (const id of Object.keys(start.nodes)) expect(doc.nodes[id].position, id).toEqual(start.nodes[id].position)
  })

  it('says how many came with the zone, and the locked shape that stayed with the way to take it', () => {
    expect(moved().results[0].say).toBe(
      '5 shapes came with zone "Dock" (dock). 1 shape that stands in zone "Dock" (dock) stayed, since it may not move (locked, or on a locked or hidden layer): "Safe" (safe). Name it in "shapes" to move it too.',
    )
  })

  it('moves a shape once that is named and stands in a named zone, at its place among the named', () => {
    const { doc, results } = applyOps(yard(), [{ op: 'moveToLayer', shapes: ['crane', 'dock', 'safe'], layer: 'l2', contents: true }])
    expect(results[0].ids).toEqual(['crane', 'dock', 'safe', 'pallet', 'bay', 'scale', 'lamp'])
    expect(results[0].say).toBe('4 shapes came with zone "Dock" (dock).')
    expect(byLayer(doc).l1).toEqual(['gate'])
  })

  it('says nothing where no zone is named or nothing stands in it', () => {
    const { results } = applyOps(yard(), [{ op: 'moveToLayer', shapes: ['gate', 'crane'], layer: 'l2', contents: true }])
    expect(results[0]).not.toHaveProperty('say')
  })

  it('takes the named shapes alone with "contents": false', () => {
    const { results } = applyOps(yard(), [{ op: 'moveToLayer', shape: 'dock', layer: 'l2', contents: false }])
    expect(results[0].ids).toEqual(['dock'])
  })

  it('refuses a "contents" that is not true or false', () => {
    expect(refusal(yard(), [{ op: 'moveToLayer', shape: 'dock', layer: 'l2', contents: 'all' }])).toContain('"contents"')
  })

  it('leaves a locked zone inside the zone and what stands in that zone alone, and takes the unlocked shape that stands in both', () => {
    const { doc, results } = applyOps(yard(), [{ op: 'updateShape', shape: 'bay', locked: true }, { op: 'moveToLayer', shape: 'dock', layer: 'l2', contents: true }])
    expect(results[1].ids).toEqual(['dock', 'pallet', 'crane', 'scale'])
    expect(byLayer(doc).l1).toEqual(['bay', 'gate', 'lamp', 'safe'])
    expect(results[1].say).toContain(': "Safe" (safe), "Bay" (bay). Name them in "shapes" to move them too.')
  })

  it('moves the shapes that a drag of the zone carries', () => {
    const start = yard()
    const { results } = moved()
    expect([...(results[0].ids ?? [])].sort()).toEqual(moveSet(start, ['dock'], true).sort())
  })
})

describe('what moveToLayer with "contents": true says of many shapes that stayed', () => {
  /** So many zones side by side on the layer Floor, each with as many locked boxes in it, and the empty layer Loft. */
  function vaults(zones: number, heldInEach: number): ArchDocument {
    const doc = createDocument('Vaults')
    doc.layers[0].id = 'l1'
    doc.groundLayerId = 'l1'
    doc.layers = applyOps(doc, [{ op: 'addLayer', id: 'l2', name: 'Loft' }]).doc.layers
    for (let zone = 0; zone < zones; zone++) {
      const x = zone * 1_000
      doc.nodes[`v${zone}`] = createNode({ id: `v${zone}`, layerId: 'l1', kind: 'zone', x, z: 0, label: `Vault ${zone}`, size: { width: 800, depth: 800 } })
      for (let at = 0; at < heldInEach; at++) {
        const id = `h${zone}x${at}`
        doc.nodes[id] = createNode({ id, layerId: 'l1', kind: 'box', x: x - 300 + (at % 50) * 12, z: -300 + Math.floor(at / 50) * 12, label: `Held ${zone} ${at}` })
        doc.nodes[id].locked = true
      }
    }
    return doc
  }

  /** The answer of one move of all the zones with what stands in them, and the labels that were quoted for it. */
  function moved(doc: ArchDocument): { say: string; quoted: string[] } {
    const zones = Object.values(doc.nodes).filter((node) => node.kind === 'zone').map((node) => node.id)
    quotedLabels.length = 0
    const { results } = applyOps(doc, [{ op: 'moveToLayer', shapes: zones, layer: 'l2', contents: true }])
    return { say: results[0].say ?? '', quoted: [...quotedLabels] }
  }

  it('names twelve of them and counts the rest', () => {
    const names = Array.from({ length: 12 }, (_, at) => `"Held 0 ${at}" (h0x${at})`).join(', ')
    expect(moved(vaults(1, 2_000)).say).toBe(
      `2000 shapes that stand in zone "Vault 0" (v0) stayed, since they may not move (locked, or on a locked or hidden layer): ${names} and 1988 more. Name them in "shapes" to move them too.`,
    )
  })

  it('quotes the labels of the twelve that it names and of no other shape that stayed', () => {
    expect(moved(vaults(1, 2_000)).quoted.filter((label) => label.startsWith('Held'))).toHaveLength(12)
  })

  it('names three of the zones that they stand in, counts the rest and quotes the labels of the three alone', () => {
    const { say, quoted } = moved(vaults(40, 1))
    expect(say).toContain('40 shapes that stand in the zones "Vault 0" (v0), "Vault 1" (v1), "Vault 2" (v2) and 37 more stayed, ')
    expect(quoted.filter((label) => label.startsWith('Vault'))).toHaveLength(3)
  })
})

describe('the count of what stands in a named zone, for the sentence without "contents"', () => {
  /** How often a batch reads the ids of the table of shapes that Gate stands in. */
  function tablesRead(ops: unknown[]): number {
    const start = yard()
    const keys = vi.spyOn(Object, 'keys')
    try {
      applyOps(start, ops)
      return keys.mock.calls.filter(([of]) => typeof of === 'object' && of !== null && 'gate' in of && 'dock' in of).length
    } finally {
      keys.mockRestore()
    }
  }
  const toAndFro = (shape: string, times: number): unknown[] => Array.from({ length: times }, (_, at) => ({ op: 'moveToLayer', shape, layer: at % 2 === 0 ? 'l3' : 'l1' }))
  const copies = (shape: string, times: number): unknown[] => Array.from({ length: times }, () => ({ op: 'copyShapes', shapes: [shape], layer: 'l3' }))

  it('is not made for moves that name no zone: a thousand of them read the table of shapes as often as one', () => {
    expect(tablesRead(toAndFro('gate', 1_000))).toBe(tablesRead(toAndFro('gate', 1)))
  })

  it('is made for each move that names a zone', () => {
    expect(tablesRead(toAndFro('dock', 1_000)) - tablesRead(toAndFro('dock', 1))).toBe(999)
  })

  it('is not made for a copy that names no zone, and is made for a copy that names one', () => {
    const plain = tablesRead(copies('gate', 21)) - tablesRead(copies('gate', 1))
    expect(tablesRead(copies('bay', 21)) - tablesRead(copies('bay', 1))).toBe(plain + 20)
  })
})

describe('copyShapes of a zone, without "contents"', () => {
  const copy = () => applyOps(yard(), [{ op: 'copyShapes', shapes: ['dock'] }])

  it('copies the zone alone, as before', () => {
    const { doc, results } = copy()
    expect(copied(doc, results[0])).toEqual(['dock'])
    expect(Object.keys(doc.nodes)).toHaveLength(Object.keys(yard().nodes).length + 1)
  })

  it('says how many shapes stand in the zone and were not copied, and the word that takes them', () => {
    expect(copy().results[0].say).toMatch(new RegExp(`^Copied 1 shape beside its original in the diagram: the new shape is \\S+\\. 6 shapes stand in zone "Dock" \\(dock\\) and were not copied: ${COPY_WORD.replace('.', '\\.')}$`))
  })

  it('says of one shape that it stands in the zone and was not copied', () => {
    const { results } = applyOps(yard(), [{ op: 'removeShape', shape: 'lamp' }, { op: 'copyShapes', shapes: ['bay'] }])
    expect(results[1].say).toMatch(/\. 1 shape stands in zone "Bay" \(bay\) and was not copied: send "contents": true with this operation to copy it along\.$/)
  })

  it('says only the copy for a shape that is no zone', () => {
    const { results } = applyOps(yard(), [{ op: 'copyShapes', shapes: ['gate'] }])
    expect(results[0].say).toMatch(/^Copied 1 shape beside its original in the diagram: the new shape is \S+\.$/)
  })
})

describe('copyShapes of a zone with "contents": true', () => {
  const copy = () => applyOps(yard(), [{ op: 'copyShapes', shapes: ['dock'], contents: true }])

  it('copies what stands in the zone and in a zone on it, the locked shape too, the named zone first', () => {
    const { doc, results } = copy()
    expect(copied(doc, results[0])).toEqual(['dock', ...ALL_OF_DOCK])
  })

  it('copies the connectors among what it takes and no other', () => {
    const { doc, results } = copy()
    const ends = (results[0].connectors ?? []).map((id) => [doc.nodes[doc.edges[id].source.nodeId].label, doc.nodes[doc.edges[id].target.nodeId].label].join(' to '))
    expect(ends.sort()).toEqual(['Pallet to Crane', 'Scale to Lamp'])
  })

  it('leaves the copy of a locked shape unlocked and its original locked', () => {
    const { doc, results } = copy()
    const safe = (results[0].ids ?? []).find((id) => doc.nodes[id].label === 'Safe')
    expect(doc.nodes[safe!]).not.toHaveProperty('locked')
    expect(doc.nodes.safe.locked).toBe(true)
  })

  it('says how many of the copies came with the zone', () => {
    expect(copy().results[0].say).toMatch(/^Copied 7 shapes and 2 connectors beside their originals in the diagram: .*\. 6 of the shapes came with zone "Dock" \(dock\)\.$/)
  })

  it('copies a shape once that is named and stands in a named zone, at its place among the named', () => {
    const { doc, results } = applyOps(yard(), [{ op: 'copyShapes', shapes: ['lamp', 'dock', 'lamp'], contents: true }])
    expect(copied(doc, results[0])).toEqual(['lamp', 'dock', 'pallet', 'crane', 'safe', 'bay', 'scale'])
    expect(results[0].say).toContain(' 5 of the shapes came with zone "Dock" (dock).')
  })

  it('refuses a copy that would land outside, naming the shape and the zone that brought it', () => {
    const far = { x: WORLD - 300, z: 0 }
    expect(refusal(yard(), [{ op: 'copyShapes', shapes: ['dock'], position: far }])).toBe('applied')
    expect(refusal(yard(), [{ op: 'copyShapes', shapes: ['dock'], position: far, contents: true }])).toBe(
      `ops[0] (copyShapes): a copy would land at x ${WORLD + 10}, z 0, which is outside what a position may be (${-WORLD} to ${WORLD}): it is the copy of "Lamp" (lamp), which came with zone "Dock" (dock). Give a "position" nearer the middle.`,
    )
  })

  it('says with the refusal of a full document how many of the copies would come with the zone, and the way without them', () => {
    const full = yard()
    for (let at = 0; Object.keys(full.nodes).length < LIMITS.nodes; at++) full.nodes[`f${at}`] = createNode({ id: `f${at}`, layerId: 'l3', kind: 'box', x: 90_000, z: at * 10, label: '' })
    const most = `a document keeps ${count(LIMITS.nodes)} at the most.`
    expect(refusal(full, [{ op: 'copyShapes', shapes: ['dock'] }])).toBe(`ops[0] (copyShapes): that would make ${count(LIMITS.nodes + 1)} shapes in the document, and ${most}`)
    expect(refusal(full, [{ op: 'copyShapes', shapes: ['dock'], contents: true }])).toBe(
      `ops[0] (copyShapes): that would make ${count(LIMITS.nodes + 7)} shapes in the document, and ${most} 6 of the copies would come with zone "Dock" (dock): leave "contents" out to copy the named shapes alone.`,
    )
  })

  it('copies the shapes that a drag of the zone carries where nothing is locked', () => {
    const start = yard()
    const unlocked = { ...start, nodes: { ...start.nodes, safe: { ...start.nodes.safe, locked: undefined } } }
    const { doc, results } = copy()
    expect(copied(doc, results[0]).slice(1).sort()).toEqual(zonePassengers(unlocked, ['dock']).sort())
  })
})
