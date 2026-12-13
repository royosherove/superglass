import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { Workspace } from '../server/workspace'
import type { ArchDocument } from '../src/model/types'
import { byApi, byCli, byMcp, closeThreeDoors, DIAGRAM, documentIn, freshWorkspace } from './threeDoors'

/**
 * A whole drawing that a door hands out as an object (GET /api/diagrams/:id, `show --json` of the command line,
 * `get_diagram` with "json" of the MCP server) is a file once somebody writes it down. It says what a file says
 * of the sides of its connectors, so a script or an agent that keeps an answer as a `.superglass.json` file and
 * opens it has every connector where it was, however often it does so. The MCP server alone also says the key
 * `phases` on a drawing with none, as an empty list, so that an agent sees where phases stand: the rows that
 * hold the doors to the letter compare its answer without that empty list.
 */

afterAll(closeThreeDoors)

/** A wide box turned a quarter, with a connector from a place of its own on the east side of the stage. */
const TURNED = [
  { op: 'addShape', id: 'wide', kind: 'box', label: 'Wide', size: { width: 160, depth: 80 }, rotation: 90 },
  { op: 'connect', id: 'line', from: 'wide', to: 'Ticket', fromSide: 'e', fromOffset: 0.4 },
]

const fileOf = (dir: string): string => path.join(dir, `${DIAGRAM}.superglass.json`)

/** The drawing as it was answered, without the empty list of phases that the MCP server says on a drawing with none. */
function asHeld(answered: ArchDocument): string {
  const { phases, ...rest } = answered
  return JSON.stringify(Array.isArray(phases) && phases.length === 0 ? rest : answered)
}

/** The drawing as each door answers it for the workspace folder `dir`. */
const DOORS: Record<string, (dir: string) => Promise<ArchDocument>> = {
  'GET /api/diagrams/:id': async (dir) => (await byApi(dir, { method: 'GET', route: '', text: (body) => JSON.stringify(body.document) })).body.document,
  'show --json of the command line': async (dir) => JSON.parse((await byCli(dir, { args: ['show', DIAGRAM, '--json'] })).text).document,
  'show --json of the command line on a file by its path': async (dir) => JSON.parse((await byCli(dir, { args: ['show', fileOf(dir), '--json'] })).text).document,
  'get_diagram with "json" of the MCP server': async (dir) => JSON.parse((await byMcp(dir, { tool: 'get_diagram', args: { format: 'json' } })).text.split('\n')[1]),
}

describe('a drawing answered as an object and kept as a file', () => {
  for (const [door, answered] of Object.entries(DOORS)) {
    it(`${door}: written down as it came and opened, round after round, the connector is where it was`, async () => {
      const dir = await freshWorkspace(TURNED)
      const stood = (await documentIn(dir)).edges.line.source
      expect(stood).toEqual({ nodeId: 'wide', side: 'e', offset: 0.4 })
      for (let round = 1; round <= 4; round++) {
        await writeFile(fileOf(dir), JSON.stringify(await answered(dir)))
        expect((await answered(dir)).edges.line.source, `round ${round}`).toEqual(stood)
      }
    })
  }

  it('a drawing in which no connector has a side on a rotated shape is answered as the workspace holds it, to the letter', async () => {
    const dir = await freshWorkspace()
    const held = JSON.stringify((await new Workspace(dir).get(DIAGRAM)).document)
    expect(held).not.toContain('"sides"')
    for (const [door, answered] of Object.entries(DOORS)) expect(asHeld(await answered(dir)), door).toBe(held)
  })

  it('what the three doors answer for one drawing is one and the same', async () => {
    const dir = await freshWorkspace(TURNED)
    const [api, ...others] = await Promise.all(Object.values(DOORS).map(async (answered) => asHeld(await answered(dir))))
    expect(api).toContain('"sides":"stage"')
    for (const other of others) expect(other).toBe(api)
  })
})
