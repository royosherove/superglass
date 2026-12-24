import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'
import type { AgentWay } from './agentWays'

/**
 * The commands that open a window or a list for the person, where a tool or an operation that the chat has does
 * that work for an agent: each with its way in the table of what an agent does in place of a command. The rows
 * that hold a way stand beside its tool or its operation; each line here names their files.
 */
const STANDING: ReadonlyArray<readonly [id: string, way: AgentWay]> = [
  // The list is the cards of the examples browser (src/samples/list.test.ts); every example of it is made, by the chat as by an agent outside (mcp/startsFromExampleOrCopy.test.ts).
  ['file.examples', { tool: 'create_diagram', chat: true }],
  // The pattern cards of the gallery are the registry (src/ui/patterns/gallery.test.tsx); every pattern of it is listed by get_catalogue (mcp/patternsListed.test.ts) and made, by the chat too (mcp/startsFromPattern.test.ts).
  ['file.patterns', { tool: 'create_diagram', chat: true }],
  // The operation leaves the drawing that the field of Settings leaves: the size on shapes (src/api/textSize.test.ts), the size on lines (src/ui/settings/thisDrawingBySetSettings.test.ts).
  ['settings.drawingTextSizes', { op: 'setSettings' }],
  // Every part behind the heading has its field of the operation (src/ui/settings/thisDrawingBySetSettings.test.ts); the look is laid as its step lays it (src/store/drawingLook.test.ts).
  ['settings.thisDrawing', { op: 'setSettings' }],
  // The window lists the decisions of the drawing; the outline says each of them and the file holds each whole (src/api/decisionsListedWhole.test.ts).
  ['decisions.open', { tool: 'get_diagram', chat: true }],
]

describe('the table of ways: a window of the person whose work a standing tool or operation does', () => {
  it.each(STANDING)('%s answers %j and is not owed', (id, way) => {
    expect(agentWayOf(id)).toEqual(way)
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(id)
  })
})
