import { afterAll, describe, expect, it } from 'vitest'
import { closeThreeDoors, DIAGRAM, threeDoors } from './threeDoors'
import type { Asked } from './threeDoors'

/**
 * The link of a Diagram shape (`linkedDiagram`), through the three doors of an agent: the HTTP API, the command
 * line and the MCP server. Each lays the same link, and says it where the workspace has no such diagram.
 */

const SHAPE = { op: 'addShape', id: 'pay', concept: 'linked-diagram', label: 'Payments' }
const NONE = 'The workspace has no diagram "stock.superglass.json". The link is kept, and the shape says that it is not found until there is one.'

/** A batch of operations as each door takes it. */
const batch = (ops: unknown[]): Asked => ({
  api: { method: 'POST', route: '/ops', body: { ops }, text: (body) => body.warnings.join('\n') },
  cli: { args: ['apply', DIAGRAM, '-'], stdin: JSON.stringify(ops) },
  mcp: { tool: 'apply_ops', args: { ops } },
})

afterAll(closeThreeDoors)

describe('the link of a Diagram shape, through the API, the command line and the MCP server', () => {
  it('each door links the shape to a diagram that the workspace has, and says nothing of it', async () => {
    const doors = await threeDoors(batch([{ op: 'updateShape', shape: 'pay', linkedDiagram: DIAGRAM }]), [SHAPE])
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok).toBe(true)
      expect(door.document.nodes.pay.linkedDiagram).toBe(`${DIAGRAM}.superglass.json`)
      expect(door.text).not.toContain('has no diagram')
    }
  })

  it('each door keeps the link to a diagram that is not there, and says so', async () => {
    const doors = await threeDoors(batch([{ op: 'updateShape', shape: 'pay', linkedDiagram: 'stock' }]), [SHAPE])
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.document.nodes.pay.linkedDiagram).toBe('stock.superglass.json')
    }
    // The command line writes a warning on its error stream: ../cli/linkSentApplied.test.ts reads it there.
    expect([doors.api.text, doors.mcp.text]).toEqual([expect.stringContaining(NONE), expect.stringContaining(NONE)])
  })

  it('each door leaves a web address to a person, and changes nothing', async () => {
    const doors = await threeDoors(batch([{ op: 'updateShape', shape: 'pay', linkedDiagram: 'https://drawings.example.com/a' }]), [SHAPE])
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok).toBe(false)
      expect(door.text).toContain('a person types one in the options of the shape')
      expect(door.document.nodes.pay.linkedDiagram).toBeUndefined()
    }
  })
})
