import { describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { zoneOfNode } from '../model/factory'
import type { ArchDocument, ID, NodeItem, Vec2 } from '../model/types'
import { copyOffsetAmong, homeTo } from './copyBeside'
import { seeded } from './testing/sankeysByHand'

/**
 * The zones that are home to what is copied (`homeTo` of ./copyBeside.ts), and what finding them costs as a count
 * of the questions "which zone is above this" (`zoneOfNode` of ../model/factory.ts looks at every zone of the
 * drawing). No row holds a time.
 */

vi.mock('../model/factory', async (original) => {
  const real = await original<typeof import('../model/factory')>()
  return { ...real, zoneOfNode: vi.fn(real.zoneOfNode) }
})

type Kind = 'zone' | 'box'

function put(doc: ArchDocument, id: ID, kind: Kind, at: Vec2, width: number, depth: number): NodeItem {
  const node = createNode({ kind, layerId: doc.layers[0].id, x: at.x, z: at.z, size: { width, depth }, id })
  doc.nodes[id] = node
  return node
}

/** A shape as a paste hands it on: it wears the id of its original and stands `by` away from it. */
const pasted = (node: NodeItem, by: Vec2): NodeItem => ({ ...node, position: { x: node.position.x + by.x, z: node.position.z + by.z } })

const zonesOf = (doc: ArchDocument): NodeItem[] => Object.values(doc.nodes).filter((node) => node.kind === 'zone')

function homes(doc: ArchDocument, nodes: readonly NodeItem[]): ID[] {
  return zonesOf(doc).filter(homeTo(doc, nodes)).map((zone) => zone.id)
}

/** The rule as it stood before the zone above a shape was remembered: every shape walks up through every zone. */
function homesByEveryWalk(doc: ArchDocument, nodes: readonly NodeItem[]): ID[] {
  const around = nodes.map((node) => {
    const ids = new Set<ID>()
    for (let zone = zoneOfNode(doc, node); zone; zone = zoneOfNode(doc, zone)) ids.add(zone.id)
    return ids
  })
  return zonesOf(doc).filter((zone) => around.every((ids) => ids.has(zone.id))).map((zone) => zone.id)
}

const NESTED = 300

/** So many zones round one middle, the innermost first, each 40 wider and deeper than the one in it. */
function zonesInEachOther(): ArchDocument {
  const doc = createDocument('nested')
  for (let at = 1; at <= NESTED; at++) put(doc, `zone ${at}`, 'zone', { x: 0, z: 0 }, 40 * at, 40 * at)
  return doc
}

/** A drawing of 4 to 33 zones and boxes at random places of a grid, and a quarter of them pasted by one offset. */
function drawingWithAPaste(random: () => number): { doc: ArchDocument; copied: NodeItem[] } {
  const doc = createDocument('at random')
  const step = (most: number): number => Math.floor(random() * most)
  const count = 4 + step(30)
  for (let at = 1; at <= count; at++) {
    const zone = random() < 0.6
    const side = (): number => (zone ? 100 + step(8) * 150 : 40)
    put(doc, `shape ${at}`, zone ? 'zone' : 'box', { x: step(20) * 50, z: step(20) * 50 }, side(), side())
  }
  const all = Object.values(doc.nodes)
  const picked = all.filter(() => random() < 0.25)
  const by = { x: (step(9) - 4) * 50, z: (step(9) - 4) * 50 }
  return { doc, copied: (picked.length > 0 ? picked : all.slice(0, 1)).map((node) => pasted(node, by)) }
}

describe('the zones that are home to a copy', () => {
  it.each([
    { how: 'copied where they stand', by: null },
    { how: 'pasted beside themselves', by: { x: 60, z: 0 } },
  ])(`${NESTED} zones that stand in each other, $how, ask for the zone above a shape at most twice ${NESTED} times`, ({ by }) => {
    const doc = zonesInEachOther()
    const zones = zonesOf(doc)
    vi.mocked(zoneOfNode).mockClear()
    if (by) copyOffsetAmong(doc, zones.map((zone) => pasted(zone, by)), zones, {})
    else copyOffsetAmong(doc, zones, [])
    expect(vi.mocked(zoneOfNode).mock.calls.length).toBeLessThanOrEqual(2 * NESTED)
  })

  it('a pasted zone and the box in it are at home in the zone that holds both copies, not in one that holds the zone alone', () => {
    const doc = createDocument('a paste')
    put(doc, 'P', 'zone', { x: 0, z: 0 }, 1000, 800)
    put(doc, 'R', 'zone', { x: 300, z: 0 }, 500, 300)
    const a = put(doc, 'A', 'zone', { x: 0, z: 0 }, 400, 300)
    const b = put(doc, 'B', 'box', { x: -150, z: 0 }, 40, 40)
    expect(homes(doc, [a, b].map((node) => pasted(node, { x: 100, z: 0 })))).toEqual(['P'])
  })

  it('every zone is home where nothing is copied', () => {
    const doc = createDocument('nothing copied')
    put(doc, 'outer', 'zone', { x: 0, z: 0 }, 600, 400)
    put(doc, 'inner', 'zone', { x: 0, z: 0 }, 300, 200)
    put(doc, 'apart', 'zone', { x: 900, z: 0 }, 300, 200)
    expect(homes(doc, [])).toEqual(['outer', 'inner', 'apart'])
  })

  it('3,000 drawings at random with a paste have the homes that a walk up from every copied shape finds', () => {
    const random = seeded(2470)
    const differ: number[] = []
    let withAHome = 0
    for (let drawing = 1; drawing <= 3000; drawing++) {
      const { doc, copied } = drawingWithAPaste(random)
      const walked = homesByEveryWalk(doc, copied)
      if (walked.length > 0) withAHome++
      if (homes(doc, copied).join() !== walked.join()) differ.push(drawing)
    }
    expect({ differ, someHaveAHome: withAHome > 0 }).toEqual({ differ: [], someHaveAHome: true })
  })
})
