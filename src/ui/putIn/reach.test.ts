import { describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import { planPutIn } from '../../model/putIn'
import type { NodeItem } from '../../model/types'
import { onZoneTitle } from '../../scene/interaction/zones'
import { nameRoom } from '../../scene/nodes/labelLayout'
import { MEASURES, titleRoomOf } from './reach'

/** A zone 200 wide with its north edge at z = 0, named `label`. */
function zoneNamed(label: string): NodeItem {
  return createNode({ kind: 'zone', layerId: 'layer', x: 0, z: 100, label, size: { width: 200, depth: 200 } })
}

/** How far under a zone's north edge the pointer still finds its title, found by trying every tenth of a unit. */
function titleEndsAt(zone: NodeItem): number {
  let z = 0
  while (onZoneTitle(zone, { x: -90, z: z + 0.1 })) z += 0.1
  return z
}

describe('the room of a zone’s own title', () => {
  it.each([
    ['one row', 'Sandbox', 1],
    ['two rows a person wrote', 'Lead agent\nruntime', 2],
    ['a long title that wraps onto three rows', 'A shared filesystem for every agent of the platform', 3],
  ])('ends 2 units above where the pointer stops finding the title: %s', (_what, label, rows) => {
    const zone = zoneNamed(label)
    expect(titleRoomOf(zone)).toBeCloseTo(12 + rows * 15 * 1.3 + 8, 6)
    // The pointer finds the title 10 units under its last row; the room ends 8 under it.
    expect(titleEndsAt(zone)).toBeCloseTo(titleRoomOf(zone) + 2, 0)
  })

  it('keeps a row more for a title that breaks in the narrower room between the arcs of a zone with round corners', () => {
    const plain = zoneNamed('Agent runtime west')
    const round = { ...plain, style: { ...plain.style, radius: 40 } }
    expect(titleRoomOf(round) - titleRoomOf(plain)).toBeCloseTo(15 * 1.3, 6)
  })

  it('is about 40 for a title of one row', () => {
    expect(titleRoomOf(zoneNamed('Agent runtime'))).toBe(39.5)
  })
})

describe('the reach of a shape', () => {
  it('reaches as far up the layer as the name reaches down it: one agent gets a zone centred on it, with 40 of air round it and its name', () => {
    const agent = createNode({ concept: 'agent', layerId: 'layer', x: -80, z: 100 })
    const content = { layers: [{ id: 'layer', name: 'Layer 1', visible: true, locked: false, color: '#5b8cff' }], nodes: { [agent.id]: agent } }
    const made = planPutIn(content, [agent.id], { concept: 'sandbox' }, MEASURES)?.made?.box
    const nameEnds = nameRoom(agent)?.bottom ?? 0
    expect(agent.size).toMatchObject({ width: 104, depth: 110 })
    expect(nameEnds).toBeGreaterThan(agent.size.depth / 2)
    expect(made).toEqual({ minX: -80 - 52 - 40, maxX: -80 + 52 + 40, minZ: 100 - nameEnds - 40, maxZ: 100 + nameEnds + 40 })
  })
})
