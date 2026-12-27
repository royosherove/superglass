import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, describe, expect, it } from 'vitest'
import { OPS, opsAsked } from '../cli/vocabulary'
import { GLOW_BOUNDS, HALO_GONE } from '../src/look/glow'
import { Backend } from './backend'
import { createMcpServer } from './server'
import { closeThreeDoors, DIAGRAM, documentIn, freshWorkspace, threeDoors } from './threeDoors'
import type { Asked } from './threeDoors'

/*
 * `updateLayer` with "sheetGlow" by all three doors: the same operation over HTTP, by the command `apply` and by
 * the tool `apply_ops`, on the layer of the ticket line; and where an agent reads the word.
 */

/** One `updateLayer` of the ticket line's layer as each door takes it. */
function glowAsked(sheetGlow: unknown): Asked {
  const ops = [{ op: 'updateLayer', layer: 'Layer 1', sheetGlow }]
  return {
    api: { method: 'POST', route: '/ops', body: { ops } },
    cli: { args: ['apply', DIAGRAM, '-'], stdin: JSON.stringify(ops) },
    mcp: { tool: 'apply_ops', args: { ops } },
  }
}

afterAll(closeThreeDoors)

describe('updateLayer with "sheetGlow", by every door', () => {
  it('is taken by all three, and the layer keeps the number', async () => {
    await freshWorkspace()
    const doors = await threeDoors(glowAsked(0.6))
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok, door.text).toBe(true)
      expect(door.document.layers[0].sheetGlow).toBe(0.6)
    }
  })

  it.each([
    ['a number over the most', 1.5, '"sheetGlow" must be between 0 and 1, not 1.5.'],
    ['a text', 'bright', '"sheetGlow" must be a number, not "bright".'],
    ['a number too small to show', HALO_GONE, `"sheetGlow" is too faint to show: a glowing edge shows from over ${HALO_GONE}.`],
  ])('%s is refused by all three, and the document is left as it was', async (_what, value, says) => {
    const before = await documentIn(await freshWorkspace())
    const doors = await threeDoors(glowAsked(value))
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok).toBe(false)
      expect(door.text).toContain(says)
      expect(door.document.layers).toEqual(before.layers)
    }
  })
})

describe('the word sheetGlow, where an agent reads what updateLayer takes', () => {
  const SAID = `sheetGlow (a soft light along the border of its sheet in the 3D view: over ${HALO_GONE} up to ${GLOW_BOUNDS.most}; null or 0 takes it off;`

  it('the help of the operation names the field and says its bounds and how it is taken off', () => {
    const help = OPS.find((doc) => doc.op === 'updateLayer')
    expect(help?.fields).toContain('sheetGlow')
    expect(help?.signature).toContain(SAID)
  })

  it('the tool get_catalogue asked for the operation answers the same words, with no server standing', async () => {
    const server = createMcpServer(new Backend({ env: {} }), { launch: () => true })
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    const client = new Client({ name: 'sheet-glow-help', version: '1.0.0' })
    await Promise.all([server.connect(serverSide), client.connect(clientSide)])
    const answer = await client.callTool({ name: 'get_catalogue', arguments: { operation: 'updateLayer' } })
    await client.close()
    await server.close()
    expect(JSON.stringify(answer.content)).toContain(SAID)
    expect(opsAsked('updateLayer')).toContain(SAID)
  })
})
