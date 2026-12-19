import { afterAll, describe, expect, it } from 'vitest'
import { byApi, byCli, byMcp, closeThreeDoors, DIAGRAM, freshWorkspace, threeDoors } from './threeDoors'
import type { Answered, Asked } from './threeDoors'

/**
 * A sticky note as a small document (`labelAs`), through the three doors of an agent: the HTTP API, the command
 * line and the MCP server. Each writes the note with its line breaks, says its label back in the outline to the
 * letter, and refuses the word on a shape that is no sticky note with the operation's own reason.
 */

const LABEL = '# Plan\n\n- first\n- second\n\nA **strong** word and a "quoted" one.'
const NOTE = { op: 'addShape', id: 'plan', kind: 'note', label: LABEL, labelAs: 'markdown' }
const BOX = { op: 'addShape', id: 'desk', kind: 'box', label: 'Night desk' }
const NOT_A_NOTE = '"labelAs" is the word of a sticky note ("kind": "note" and no concept), which "Night desk" (desk) is not: leave "labelAs" out, or name sticky notes alone.'

/** A batch of operations as each door takes it. */
const batch = (ops: unknown[]): Asked => ({
  api: { method: 'POST', route: '/ops', body: { ops } },
  cli: { args: ['apply', DIAGRAM, '-'], stdin: JSON.stringify(ops) },
  mcp: { tool: 'apply_ops', args: { ops } },
})

/** The outline of the diagram, read through each door. */
const OUTLINES: Record<string, (dir: string) => Promise<Answered>> = {
  api: (dir) => byApi(dir, { method: 'GET', route: '/outline' }),
  cli: (dir) => byCli(dir, { args: ['outline', DIAGRAM] }),
  mcp: (dir) => byMcp(dir, { tool: 'get_diagram' }),
}

/** The label that the line of the shape `id` says, read as JSON reads a text. */
function labelSaid(outline: string, id: string): string {
  const line = outline.split('\n').find((row) => row.trim().startsWith(`${id} "`)) ?? ''
  const said = /^\s*\S+ ("(?:[^"\\]|\\.)*")/.exec(line)
  if (!said) throw new Error(`no line of ${id} with a label in quotation marks`)
  return JSON.parse(said[1]) as string
}

afterAll(closeThreeDoors)

describe('a sticky note as a small document, through the API, the command line and the MCP server', () => {
  it('each door writes the note with its word and its label to the letter', async () => {
    const doors = await threeDoors(batch([NOTE]))
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok).toBe(true)
      expect([door.document.nodes.plan.label, door.document.nodes.plan.labelAs]).toEqual([LABEL, 'markdown'])
    }
  })

  it.each(Object.keys(OUTLINES))('the outline by %s says the label back with its line breaks, and that it reads as Markdown', async (door) => {
    const outline = await OUTLINES[door](await freshWorkspace([NOTE]))
    expect(outline.ok).toBe(true)
    expect(labelSaid(outline.text, 'plan')).toBe(LABEL)
    expect(outline.text).toMatch(/\n\s+plan "[^\n]*" \[note\] at [^\n]*, label as markdown/)
  })

  it('each door refuses the word on a shape that is no sticky note, with the reason, and changes nothing', async () => {
    const doors = await threeDoors(batch([{ op: 'updateShape', shape: 'desk', labelAs: 'markdown' }]), [BOX])
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok).toBe(false)
      expect(door.text).toContain(NOT_A_NOTE)
      expect(door.document.nodes.desk).not.toHaveProperty('labelAs')
    }
  })

  it('each door makes the note plain again by null, and the label stays', async () => {
    const doors = await threeDoors(batch([{ op: 'updateShape', shape: 'plan', labelAs: null }]), [NOTE])
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok).toBe(true)
      expect(door.document.nodes.plan).not.toHaveProperty('labelAs')
      expect(door.document.nodes.plan.label).toBe(LABEL)
    }
  })
})
