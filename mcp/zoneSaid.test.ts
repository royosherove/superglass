import { afterAll, describe, expect, it } from 'vitest'
import { closeThreeDoors, DIAGRAM, threeDoors } from './threeDoors'
import type { Asked } from './threeDoors'

/**
 * A concept that is drawn as a zone, added with no kind, by all three doors: the same addShape over HTTP, by the
 * command line and by the MCP server's tool. Each answer says the one clause after the id and the place.
 */

const CLAUSE = 'drawn as a zone, a region that holds other shapes; "kind", such as "roundedBox", draws it as a plain shape'
const DOORS = ['api', 'cli', 'mcp'] as const

/** One addShape as each door takes it in a batch. What it tells over HTTP: the sentence of its result. */
function addAsked(shape: Record<string, unknown>, dryRun = false): Asked {
  const ops = [{ op: 'addShape', id: 'made', position: { x: 4000, z: 4000 }, ...shape }]
  return {
    api: { method: 'POST', route: dryRun ? '/ops?dryRun=1' : '/ops', body: { ops }, text: (body) => String(body.results?.[0]?.say ?? '') },
    cli: { args: ['apply', DIAGRAM, '-', ...(dryRun ? ['--dry-run'] : [])], stdin: JSON.stringify(ops) },
    mcp: { tool: 'apply_ops', args: { ops, ...(dryRun ? { dryRun: true } : {}) } },
  }
}

/** One shape by the command and the tool that add shapes and nothing else. */
function shapeAsked(concept: string, kind?: string): Asked {
  return {
    api: addAsked({ concept, ...(kind && { kind }) }).api,
    cli: { args: ['add-shape', DIAGRAM, '--concept', concept, '--at', '4000,4000', ...(kind ? ['--kind', kind] : [])] },
    mcp: { tool: 'add_shapes', args: { shapes: [{ concept, position: { x: 4000, z: 4000 }, ...(kind && { kind }) }] } },
  }
}

afterAll(closeThreeDoors)

describe('addShape of the concept sandbox with no kind, by the three doors', () => {
  it('says in each that the shape was drawn as a zone and that "kind" draws a plain shape', async () => {
    const doors = await threeDoors(addAsked({ concept: 'sandbox' }))
    expect(doors.api.text).toBe(CLAUSE)
    // The command line begins its sentence with a capital letter.
    expect(doors.cli.text).toContain(`Added shape made at 4000,4000; ${CLAUSE}`)
    expect(doors.mcp.text).toContain(`added shape made at 4000,4000; ${CLAUSE}`)
    for (const door of DOORS) expect(doors[door].document.nodes.made.kind).toBe('zone')
  })

  it('says the same in a dry run, which adds nothing', async () => {
    const doors = await threeDoors(addAsked({ concept: 'sandbox' }, true))
    expect(doors.api.text).toBe(CLAUSE)
    expect(doors.cli.text).toContain(`Added shape made at 4000,4000; ${CLAUSE}`)
    expect(doors.mcp.text).toContain(`added shape made at 4000,4000; ${CLAUSE}`)
    for (const door of DOORS) expect(doors[door].document.nodes.made).toBeUndefined()
  })

  it('says it by the command add-shape and by the tool add_shapes', async () => {
    const doors = await threeDoors(shapeAsked('sandbox'))
    for (const door of DOORS) expect(doors[door].text).toContain(CLAUSE)
  })

  it('says no clause where a kind stands beside the concept: the shape is a plain one', async () => {
    const doors = await threeDoors(shapeAsked('sandbox', 'roundedBox'))
    for (const door of DOORS) {
      expect(doors[door].ok).toBe(true)
      expect(doors[door].text).not.toContain('drawn as a zone')
      expect(Object.values(doors[door].document.nodes).some((node) => node.concept === 'sandbox' && node.kind === 'roundedBox')).toBe(true)
    }
  })
})
