import { afterAll, describe, expect, it } from 'vitest'
import { byCli, byMcp, closeThreeDoors, DIAGRAM, freshWorkspace, threeDoors } from './threeDoors'

/**
 * What a connector from an agent to a person is read as, said at every door: the API answers the sentence in
 * `say` of the operation's result, and the command line and the tools print it in the place of "added connector"
 * and "updated connector".
 */

const SHAPES = [
  { op: 'addShape', id: 'desk', concept: 'agent', label: 'Front desk' },
  { op: 'addShape', id: 'owner', concept: 'person', label: 'Owner' },
  { op: 'addShape', id: 'next', concept: 'agent', label: 'Next desk' },
  { op: 'connect', id: 'moved', from: 'desk', to: 'next' },
]

const SAID =
  'In a run it is a call, not a hand-off: "Front desk" is worked by an agent and "Owner" hands work on to no other shape, so the work stays at "Front desk"; "factory": { "role": "flow" } makes it a hand-off instead.'

const BATCH = [
  { op: 'connect', id: 'asks', from: 'desk', to: 'owner' },
  { op: 'updateConnector', connector: 'moved', to: 'owner' },
]

/** A sentence as the command line and the tools print it in a line of their answer: without its last full stop. */
const printed = (sentence: string): string => sentence.slice(0, -1)

afterAll(closeThreeDoors)

describe('what a connector from an agent to a person is read as, at the three doors', () => {
  it('is said whole by the API, by superglass apply and by the tool apply_ops, of connect and of updateConnector', async () => {
    const doors = await threeDoors(
      {
        api: { method: 'POST', route: '/ops', body: { ops: BATCH }, text: (body) => body.results.map((result: { say?: string }) => result.say).join('\n') },
        cli: { args: ['apply', DIAGRAM, '-'], stdin: JSON.stringify(BATCH) },
        mcp: { tool: 'apply_ops', args: { ops: BATCH } },
      },
      SHAPES,
    )
    const connected = `Connected "Front desk" to "Owner" (asks). ${SAID}`
    const updated = `Updated moved ("Front desk" to "Owner"). ${SAID}`
    expect(doors.api.text).toBe(`${connected}\n${updated}`)
    for (const door of [doors.cli, doors.mcp]) {
      expect(door.ok, door.text).toBe(true)
      expect(door.text).toContain(printed(connected))
      expect(door.text).toContain(printed(updated))
      expect(door.text).not.toContain('added connector')
      expect(door.text).not.toContain('updated connector')
    }
  })

  it('is said by a dry run as by the batch itself', async () => {
    const answer = await byCli(await freshWorkspace(SHAPES), { args: ['apply', DIAGRAM, '-', '--dry-run'], stdin: JSON.stringify(BATCH) })
    expect(answer.ok, answer.text).toBe(true)
    expect(answer.text).toContain(printed(`Connected "Front desk" to "Owner" (asks). ${SAID}`))
  })

  it('is said whole by the tool connect_shapes, with the two names behind it', async () => {
    const answer = await byMcp(await freshWorkspace(SHAPES), { tool: 'connect_shapes', args: { connections: [{ from: 'desk', to: 'owner' }] } })
    expect(answer.ok, answer.text).toBe(true)
    expect(answer.text).toMatch(/Connected "Front desk" to "Owner" \(e\d+\)\. In a run it is a call, not a hand-off: /)
    expect(answer.text).toContain(`${printed(SAID)} ("desk → owner")`)
  })
})
