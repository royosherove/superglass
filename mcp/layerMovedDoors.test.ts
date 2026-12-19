import { afterAll, describe, expect, it } from 'vitest'
import { WORLD } from '../src/model/validate'
import { closeThreeDoors, DIAGRAM, documentIn, freshWorkspace, threeDoors } from './threeDoors'
import type { Asked } from './threeDoors'

/*
 * `updateLayer` with "moveBy" by all three doors: the same operation over HTTP, by the command `apply` and by
 * the tool `apply_ops`, on the ticket line with its ticket locked.
 */

const LOCKED = [{ op: 'updateShape', shape: 'Ticket', locked: true }]

/** One `updateLayer` of the ticket line's layer as each door takes it. Over HTTP the door tells the sentence of the answer; the command line and the tool tell what they print. */
function moveAsked(moveBy: Record<string, unknown>): Asked {
  const ops = [{ op: 'updateLayer', layer: 'Layer 1', moveBy }]
  return {
    api: { method: 'POST', route: '/ops', body: { ops }, text: (body) => body.results?.[0]?.say ?? '' },
    cli: { args: ['apply', DIAGRAM, '-'], stdin: JSON.stringify(ops) },
    mcp: { tool: 'apply_ops', args: { ops } },
  }
}

afterAll(closeThreeDoors)

describe('updateLayer with "moveBy", by every door', () => {
  it('moves the layer: the three leave the same document, and each says how many shapes moved and that the locked one stayed', async () => {
    const before = await documentIn(await freshWorkspace(LOCKED))
    const doors = await threeDoors(moveAsked({ x: 40, z: -20 }), LOCKED)
    const shapes = Object.values(before.nodes)
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok, door.text).toBe(true)
      expect(door.text).toContain(`by 40,-20 with ${shapes.length - 1} shapes. 1 locked shape stayed where it was`)
      for (const shape of shapes) {
        const by = shape.locked ? { x: 0, z: 0 } : { x: 40, z: -20 }
        expect(door.document.nodes[shape.id].position).toEqual({ x: shape.position.x + by.x, z: shape.position.z + by.z })
      }
    }
    expect(doors.cli.document.nodes).toEqual(doors.api.document.nodes)
    expect(doors.mcp.document.nodes).toEqual(doors.api.document.nodes)
    expect(doors.api.body.results[0]).toMatchObject({ op: 'updateLayer', movedBy: { x: 40, z: -20 }, moved: shapes.length - 1, stayed: 1 })
  })

  it('refuses a distance that ends past the world by all three, with the bound, and leaves the document', async () => {
    const before = await documentIn(await freshWorkspace(LOCKED))
    const doors = await threeDoors(moveAsked({ x: 2 * WORLD }), LOCKED)
    for (const door of [doors.cli, doors.mcp]) {
      expect(door.ok).toBe(false)
      expect(door.text).toContain(`past the end of the world, where no place may be further than ${WORLD} from the middle`)
    }
    expect(doors.api.ok).toBe(false)
    for (const door of [doors.api, doors.cli, doors.mcp]) expect(door.document.nodes).toEqual(before.nodes)
  })
})
