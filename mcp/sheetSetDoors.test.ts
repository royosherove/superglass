import { afterAll, describe, expect, it } from 'vitest'
import { sheetBoxKept } from '../src/model/layerSheet'
import type { SheetBox } from '../src/model/layerSheet'
import { closeThreeDoors, DIAGRAM, documentIn, freshWorkspace, threeDoors } from './threeDoors'
import type { Asked } from './threeDoors'

/*
 * `updateLayer` with "sheet" and "sheetShape" by all three doors: the same operation over HTTP, by the command
 * `apply` and by the tool `apply_ops`, on the layer of the ticket line.
 */

/** One `updateLayer` of the ticket line's layer as each door takes it. */
function sheetAsked(fields: Record<string, unknown>): Asked {
  const ops = [{ op: 'updateLayer', layer: 'Layer 1', ...fields }]
  return {
    api: { method: 'POST', route: '/ops', body: { ops } },
    cli: { args: ['apply', DIAGRAM, '-'], stdin: JSON.stringify(ops) },
    mcp: { tool: 'apply_ops', args: { ops } },
  }
}

const TOO_SMALL = { x: 0, z: 0, width: 1, depth: 1 }

afterAll(closeThreeDoors)

describe('updateLayer with "sheet" and "sheetShape", by every door', () => {
  it('refuses a box that leaves the shapes out by all three, with a box that holds them, and leaves the document; that box is then taken by all three', async () => {
    const before = await documentIn(await freshWorkspace())
    const refused = await threeDoors(sheetAsked({ sheetShape: 'circle', sheet: TOO_SMALL }))
    for (const door of [refused.api, refused.cli, refused.mcp]) {
      expect(door.ok).toBe(false)
      expect(door.text).toContain('a box that holds them all in a circle sheet and is taken when it is sent is {')
      expect(door.document.layers).toEqual(before.layers)
    }
    const [, written] = /is (\{[^}]*\})\./.exec(refused.api.text) ?? []
    const named = JSON.parse(written ?? 'null') as SheetBox
    const taken = await threeDoors(sheetAsked({ sheetShape: 'circle', sheet: named }))
    for (const door of [taken.api, taken.cli, taken.mcp]) {
      expect(door.ok, door.text).toBe(true)
      expect([door.document.layers[0].sheetShape, sheetBoxKept(door.document.layers[0])]).toEqual(['circle', named])
    }
  })

  it('refuses a word that is not one of the five by all three, and leaves the document', async () => {
    const before = await documentIn(await freshWorkspace())
    const doors = await threeDoors(sheetAsked({ sheetShape: 'Circle' }))
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok).toBe(false)
      expect(door.text).toContain('"sheetShape" must be one of "square", "rounded", "circle", "diamond", "hexagon", not "Circle".')
      expect(door.document.layers).toEqual(before.layers)
    }
  })
})
