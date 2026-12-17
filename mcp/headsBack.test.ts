import { afterAll, describe, expect, it } from 'vitest'
import { byMcpInTurn, closeThreeDoors, DIAGRAM, documentIn, freshWorkspace, threeDoors } from './threeDoors'

/**
 * null for an arrowhead of a connector that stands gives that head back to the app, at every door: the mark
 * that the head was chosen goes, the head is drawn as the connector is read, and the answer says so.
 */

const SHAPES = [
  { op: 'addShape', id: 'desk', concept: 'agent', label: 'Front desk' },
  { op: 'addShape', id: 'next', concept: 'agent', label: 'Next desk' },
  { op: 'connect', id: 'chosen', from: 'desk', to: 'next', style: { arrowStart: 'dot', arrowEnd: 'bar' } },
]

const BACK = [{ op: 'updateConnector', connector: 'chosen', style: { arrowEnd: null } }]
const SAID = 'Updated chosen ("Front desk" to "Next desk"). The arrowhead at its end is no longer a chosen one: it is "arrow" now, as the app draws this connector.'
const OF_EACH = 'The arrowheads at the start and the end of each are no longer chosen ones: each is as the app draws its connector.'

/** A sentence as the command line and the tools print it in a line of their answer: without its last full stop. */
const printed = (sentence: string): string => sentence.slice(0, -1)

const headsOf = (document: Awaited<ReturnType<typeof documentIn>>, id = 'chosen') => [document.edges[id].style.arrowStart, document.edges[id].style.arrowEnd, document.edges[id].headsSaid]

afterAll(closeThreeDoors)

describe('an arrowhead that null gives back to the app, at the three doors', () => {
  it('by updateConnector: the API, superglass apply and the tool apply_ops lay the head of the app, drop its mark and say it', async () => {
    const doors = await threeDoors(
      {
        api: { method: 'POST', route: '/ops', body: { ops: BACK }, text: (body) => body.results.map((result: { say?: string }) => result.say).join('\n') },
        cli: { args: ['apply', DIAGRAM, '-'], stdin: JSON.stringify(BACK) },
        mcp: { tool: 'apply_ops', args: { ops: BACK } },
      },
      SHAPES,
    )
    expect(doors.api.text).toBe(SAID)
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok, door.text).toBe(true)
      expect(door.text).toContain(printed(SAID))
      expect(headsOf(door.document)).toEqual(['dot', 'arrow', 'start'])
    }
  })

  it('by the tool update_where for every connector of its rule, and the tool connect_shapes takes null and says nothing of it', async () => {
    const dir = await freshWorkspace(SHAPES)
    const [connected, changed] = await byMcpInTurn(dir, [
      { tool: 'connect_shapes', args: { connections: [{ id: 'new', from: 'next', to: 'desk', style: { arrowStart: null, arrowEnd: null } }] } },
      { tool: 'update_where', args: { connectors: { from: 'Front desk' }, set: { style: { arrowStart: null, arrowEnd: null } } } },
    ])
    expect(connected.ok, connected.text).toBe(true)
    expect(connected.text).not.toContain('chosen one')
    expect(changed.ok, changed.text).toBe(true)
    expect(changed.text).toContain(printed(OF_EACH))
    const document = await documentIn(dir)
    expect(headsOf(document)).toEqual(['none', 'arrow', undefined])
    expect(headsOf(document, 'new')).toEqual(['none', 'arrow', undefined])
  })

  it('a batch that is refused after the null leaves the head and its mark as they were, at every door', async () => {
    const refused = [...BACK, { op: 'updateConnector', connector: 'no such connector', label: 'x' }]
    const doors = await threeDoors(
      { api: { method: 'POST', route: '/ops', body: { ops: refused } }, cli: { args: ['apply', DIAGRAM, '-'], stdin: JSON.stringify(refused) }, mcp: { tool: 'apply_ops', args: { ops: refused } } },
      SHAPES,
    )
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok, door.text).toBe(false)
      expect(headsOf(door.document)).toEqual(['dot', 'bar', 'both'])
    }
  })
})
