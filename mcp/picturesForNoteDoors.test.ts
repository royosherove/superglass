import { afterAll, describe, expect, it } from 'vitest'
import { JPEG_ONE_PIXEL, PNG } from '../src/model/testing/pictures'
import { closeThreeDoors, DIAGRAM, threeDoors } from './threeDoors'
import type { Asked } from './threeDoors'

/**
 * Pictures that an agent adds to a sticky note (`addPictures`), through its three doors: the HTTP API, the command
 * line and the MCP server. Each keeps the same pictures in the note, says their numbers and refuses the same.
 */

const NOTE = { op: 'addShape', id: 'plan', kind: 'note', label: 'Yard plan' }
const ADDED = 'Added pictures 1 and 2. The note reads as Markdown now. The label has a new line at its end for picture 2'

/** One update of the note as each door takes it. */
const update = (fields: Record<string, unknown>): Asked => {
  const ops = [{ op: 'updateShape', shape: 'plan', ...fields }]
  return {
    api: { method: 'POST', route: '/ops', body: { ops }, text: (body) => String(body.results[0].say) },
    cli: { args: ['apply', DIAGRAM, '-'], stdin: JSON.stringify(ops) },
    mcp: { tool: 'apply_ops', args: { ops } },
  }
}

afterAll(closeThreeDoors)

describe('pictures for a sticky note, through the API, the command line and the MCP server', () => {
  it('each door keeps them in the note with a line for each, and says their numbers', async () => {
    const doors = await threeDoors(update({ label: 'Yard plan\n\n![the gate](picture 1)', addPictures: [{ name: 'gate.png', data: PNG }, { name: 'yard.jpg', data: JPEG_ONE_PIXEL }] }), [NOTE])
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok).toBe(true)
      expect(door.text).toContain(ADDED)
      expect(door.document.nodes.plan).toMatchObject({ labelAs: 'markdown', label: 'Yard plan\n\n![the gate](picture 1)\n![what it shows](picture 2)', pictures: [PNG, JPEG_ONE_PIXEL] })
    }
  })

  it('each door refuses a card without the picture inside, and changes nothing', async () => {
    const doors = await threeDoors(update({ addPictures: [{ name: 'gate.png', hash: 'ab'.repeat(32), bytes: 900, type: 'image/png' }] }), [NOTE])
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok).toBe(false)
      expect(door.text).toContain('send the card with "data", the picture as a base64 data URL.')
      expect(door.document.nodes.plan.pictures).toBeUndefined()
    }
  })
})
