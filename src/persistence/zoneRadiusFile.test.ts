import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import { radiusDrawn } from '../model/radiusWord'
import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'

/** What each zone of the harbour says, by its id: a radius, and where a row asks it a size, a dash, a group or a diagram inside. */
const BASINS: Record<string, { radius: number; width?: number; depth?: number; dash?: 'dashed' | 'dotted'; group?: string; inside?: true }> = {
  nine: { radius: 9 },
  most: { radius: 50_000 },
  pastHalf: { radius: 260 },
  hair: { radius: 0.004 },
  least: { radius: 9, width: 1, depth: 1 },
  dashed: { radius: 60, dash: 'dashed', group: 'g_quay' },
  grouped: { radius: 60, group: 'g_quay' },
  holding: { radius: 60, inside: true },
}

/** A drawing whose zones each say a radius, as a file holds it. */
function harbour(): string {
  const doc = createDocument('Harbour')
  doc.layers = [createLayer('Base', 0, 'base')]
  doc.groundLayerId = 'base'
  const inner = newSubDiagram('In the basin', 'g_inside')
  inner.nodes.buoy = createNode({ id: 'buoy', layerId: inner.layers[0].id, label: 'Buoy' })
  doc.diagrams = { [inner.id]: inner }
  Object.entries(BASINS).forEach(([id, { radius, width = 600, depth = 400, dash, group, inside }], at) => {
    const zone = createNode({ id, layerId: 'base', kind: 'zone', x: at * 700, z: 0, label: id, size: { width, depth }, style: { radius, ...(dash && { dash }) } })
    if (group) zone.groupId = group
    if (inside) zone.explodesTo = inner.id
    doc.nodes[id] = zone
  })
  return serializeDocument(doc)
}

const opened = (text: string): { doc: ArchDocument; warnings: string[] } => parseDocument(JSON.parse(text))
const zoneOf = (doc: ArchDocument, id: string): NodeItem => doc.nodes[id]

describe('a file whose zones say a radius', () => {
  it('opens with no sentence, keeps every word as it was written and saves the same bytes', () => {
    const text = harbour()
    const { doc, warnings } = opened(text)
    expect(warnings).toEqual([])
    for (const [id, { radius }] of Object.entries(BASINS)) expect(zoneOf(doc, id).style.radius).toBe(radius)
    expect(serializeDocument(doc)).toBe(text)
    expect(serializeDocument(opened(serializeDocument(doc)).doc)).toBe(text)
  })

  it('each zone draws the radius that it says, at most half its short side', () => {
    const { doc } = opened(harbour())
    const drawn = Object.fromEntries(Object.keys(BASINS).map((id) => [id, radiusDrawn('zone', zoneOf(doc, id).size, zoneOf(doc, id).style)]))
    expect(drawn).toEqual({ nine: 9, most: 200, pastHalf: 200, hair: 0.004, least: 0.5, dashed: 60, grouped: 60, holding: 60 })
  })

  it('a zone keeps its group and its diagram inside beside the word', () => {
    const { doc } = opened(harbour())
    expect([zoneOf(doc, 'grouped').groupId, zoneOf(doc, 'dashed').groupId]).toEqual(['g_quay', 'g_quay'])
    expect(zoneOf(doc, 'holding').explodesTo).toBe('g_inside')
  })
})
