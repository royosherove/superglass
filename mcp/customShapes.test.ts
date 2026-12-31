import { afterAll, describe, expect, it } from 'vitest'
import { commandName } from '../cli/host/installed'
import type { ArchDocument } from '../src/model/types'
import { BICYCLE, LEGO_PERSON } from '../src/solid/testing/figures'
import { partsOf } from '../src/solid/testing/partsOf'
import { INSTRUCTIONS } from './server'
import { byMcp, closeThreeDoors, DIAGRAM, freshWorkspace, threeDoors, toolsOfMcp } from './threeDoors'
import type { Answered, Asked } from './threeDoors'

/**
 * A shape of parts BY ALL THREE DOORS, so that an agent asked for a diagram with a custom shape, such as a
 * lego person or a bicycle, can build it, in 3D as well: the same request
 * over HTTP, by the command line and by the MCP server's tool, the answers and the documents held against each
 * other. An agent asked for a lego person writes six parts; it stands on its base and is connected like any shape.
 */

const person = { superglass: 'shape/1', parts: LEGO_PERSON.parts }
const HAT = { is: 'cone', at: [0, 108, 0], size: [34, 16], colour: '#2e7d32' }

/** T1: the lego person at a place, and a connector from the coding agent to it. */
const ADD = [
  { op: 'addShape', id: 'lego', label: 'Lego person', position: { x: 0, z: 400 }, parts: person },
  { op: 'connect', id: 'toLego', from: 'Coding agent', to: 'lego' },
]
const SAID = '"Lego person": 6 parts, 324 triangles, 120 wide, 147 tall and 44 deep. To see it standing: screenshot_diagram in "3d".'

/** A batch of operations as each door takes it, and what it tells: its warnings (the command line's answer as JSON). */
function batch(ops: readonly unknown[]): Asked {
  return {
    api: { method: 'POST', route: '/ops', body: { ops }, text: (body) => JSON.stringify({ warnings: body.warnings ?? [], results: body.results ?? [], error: body.error }) },
    cli: { args: ['apply', DIAGRAM, '-', '--json'], stdin: JSON.stringify(ops) },
    mcp: { tool: 'apply_ops', args: { ops } },
  }
}

/** The same sentence as the command line says it: with its own command, on the folder that was typed. */
const SEEN_BY_COMMAND = new RegExp(`^"Lego person": 6 parts, .* 44 deep\\. To see it standing: ${commandName()} screenshot "${DIAGRAM}" --dir "[^"]+" --view 3d\\.$`)
const figureIn = (doc: ArchDocument) => ({ shape: doc.nodes.lego, connector: doc.edges.toLego })

afterAll(closeThreeDoors)

describe('addShape with "parts", by every door', () => {
  it('makes an art shape of the parts on its base, connected, and says once what was built: the three leave the same shape', async () => {
    const doors = await threeDoors(batch(ADD))
    for (const by of ['api', 'cli', 'mcp'] as const) {
      const door = doors[by]
      expect(door.ok, door.text).toBe(true)
      // The sentence is the operation's own (`say`). The one warning is of the connector: the figure has no concept.
      const relation = expect.stringMatching(/^toLego is a relation, drawn dotted with no heads: "Lego person" takes no part in a run\./)
      if (by === 'mcp') {
        expect(door.text).toContain(`; ${SAID.replace(/\.$/, '')}`)
        expect(door.text.split('Warnings:')[1].trim().split('\n')).toEqual([expect.stringContaining('toLego is a relation, drawn dotted with no heads')])
      } else {
        const answer = JSON.parse(door.text) as { warnings?: string[]; results: Array<{ op: string; say?: string }> }
        expect(answer.results.find((result) => result.op === 'addShape')?.say).toEqual(by === 'cli' ? expect.stringMatching(SEEN_BY_COMMAND) : SAID)
        expect(answer.warnings).toEqual([relation])
      }
      const { shape, connector } = figureIn(door.document)
      expect(shape).toMatchObject({ kind: 'art', label: 'Lego person', position: { x: 0, z: 400 }, size: { width: 120, depth: 147, height: 147 }, parts: partsOf(person) })
      expect(shape).not.toHaveProperty('concept')
      expect(connector.target.nodeId).toBe('lego')
    }
    expect(figureIn(doors.cli.document)).toEqual(figureIn(doors.api.document))
    expect(figureIn(doors.mcp.document)).toEqual(figureIn(doors.api.document))
  })

  it('answers the base as the shape\'s size over HTTP and on the command line', async () => {
    const doors = await threeDoors(batch(ADD))
    for (const door of [doors.api, doors.cli]) {
      const answer = JSON.parse(door.text) as { results: Array<{ op: string; size?: unknown }> }
      expect(answer.results[0]).toMatchObject({ op: 'addShape', id: 'lego', size: { width: 120, depth: 147, height: 147 } })
    }
  })

  it('honours "size" beside "parts": the figure is fitted into it evenly, and the answer says the base', async () => {
    const doors = await threeDoors(batch([{ ...ADD[0], size: { width: 60, depth: 60, height: 60 } }]))
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok, door.text).toBe(true)
      expect(door.document.nodes.lego.size).toEqual({ width: 49, depth: 60, height: 60 })
      expect(door.text).toContain('49 wide, 60 tall and 18 deep')
    }
  })

  it('by add_shapes too, the tool an agent reaches for first: the bicycle, named by its parts', async () => {
    const dir = await freshWorkspace()
    const added: Answered = await byMcp(dir, { tool: 'add_shapes', args: { shapes: [{ parts: BICYCLE }] } })
    expect(added.ok, added.text).toBe(true)
    expect(added.text).toContain('"Bicycle": 14 parts, 1,244 triangles, 120 wide, 66 tall and 20 deep.')
  })
})

describe('wrong parts are refused by every door, and nothing is added', () => {
  const wrong = (parts: unknown[]) => batch([{ op: 'addShape', id: 'lego', label: 'Lego person', parts: { superglass: 'shape/1', parts } }])

  it.each([
    ['a cylinder with three numbers of size', [{ is: 'cylinder', at: [0, 0, 0], size: [1, 2, 3] }], "part 1: a cylinder's size is [across, height]."],
    ['a colour by its name', [{ is: 'box', at: [0, 0, 0], size: [4, 4, 4], colour: 'red' }], 'part 1: "colour" is "#rrggbb", as "#d01c1f".'],
    ['a key that names an address', [{ is: 'box', at: [0, 0, 0], size: [4, 4, 4], href: 'http://192.0.2.1/x' }], 'part 1: "href" is not part of a box.'],
    ['201 parts', Array.from({ length: 201 }, () => ({ is: 'box', at: [0, 0, 0], size: [4, 4, 4] })), 'There are 201 parts; at most 200 are taken.'],
  ])('%s', async (_what, parts, sentence) => {
    const doors = await threeDoors(wrong(parts))
    for (const by of ['api', 'cli', 'mcp'] as const) {
      const door = doors[by]
      expect(door.ok).toBe(false)
      // The command line asked for JSON tells its refusal as JSON too.
      expect(by === 'cli' ? (JSON.parse(door.text) as { error: string }).error : door.text).toContain(sentence)
      expect(door.document.nodes.lego).toBeUndefined()
    }
  })
})

describe('updateShape with "parts", by every door', () => {
  it('gives the figure a seventh part: it keeps its id, its place and its connector, fitted into the size it had', async () => {
    const withHat = { superglass: 'shape/1', parts: [...LEGO_PERSON.parts, HAT] }
    const doors = await threeDoors(batch([{ op: 'updateShape', shape: 'lego', parts: withHat }]), ADD)
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok, door.text).toBe(true)
      const { shape, connector } = figureIn(door.document)
      expect(shape.parts?.parts).toHaveLength(7)
      expect(shape.position).toEqual({ x: 0, z: 400 })
      expect(shape.size.height).toBe(147)
      expect(shape.size.width).toBeLessThan(120)
      expect(connector.target.nodeId).toBe('lego')
      expect(door.text).toContain('7 parts, 372 triangles')
    }
    expect(figureIn(doors.mcp.document)).toEqual(figureIn(doors.api.document))
    expect(figureIn(doors.cli.document)).toEqual(figureIn(doors.api.document))
  })

  it('sizes a figure by "size": fitted evenly, never stretched, and the answer says the base', async () => {
    const doors = await threeDoors(batch([{ op: 'updateShape', shape: 'lego', size: { width: 240, depth: 240, height: 100 } }]), ADD)
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok, door.text).toBe(true)
      expect(door.document.nodes.lego.size).toEqual({ width: 82, depth: 100, height: 100 })
    }
  })

  it('refuses parts for a shape that is a concept, by its name', async () => {
    const doors = await threeDoors(batch([{ op: 'updateShape', shape: 'CI', parts: person }]))
    for (const door of [doors.api, doors.cli, doors.mcp]) {
      expect(door.ok).toBe(false)
      expect(door.text).toContain('To give it a body of its own and keep what it is, send ')
    }
  })
})

describe('an agent is told that parts exist, where it reads first', () => {
  it('the server\'s instructions say it under the catalogue, with a lego person in parts', () => {
    const lines = INSTRUCTIONS.split('\n')
    const at = lines.findIndex((line) => line.startsWith('1. get_catalogue'))
    expect(lines[at + 1]).toContain('A thing that is in no catalogue and should stand in 3D (a lego person, a bicycle, a robot arm) is a shape of your own "parts"')
    expect(lines[at + 1]).toContain('x is right, y is UP from the base, z is towards the reader, "at" is the part\'s middle (of an outline: where the 0 0 of its path stands, at its foot).')
    expect(lines[at + 1]).toContain('A flat drawing is "artSvg".')
  })

  it('add_shapes says what each part takes, and names the field in its schema; get_catalogue names it under both operations', async () => {
    const dir = await freshWorkspace()
    const tools = await toolsOfMcp(dir)
    const add = tools.find((tool) => tool.name === 'add_shapes')!
    expect(add.description).toContain('"parts" makes a shape of your own that stands in 3D, and takes a "concept": box "size" [width, height, depth]; cylinder and cone [across, height]; sphere [across]; rod has "from", "to", "width" and no "at"')
    expect(add.inputSchema.properties?.shapes.items.properties.parts.description).toContain('{ "superglass": "shape/1", "parts": [ … ] }')
    // The fields of an operation are asked of no diagram: the id that the kit adds is left out.
    const fieldsOf = async (operation: string): Promise<string> => (await byMcp(dir, { tool: 'get_catalogue', args: { id: undefined, operation } })).text
    expect(await fieldsOf('addShape')).toContain('parts (a shape of your own that stands in 3D, in place of a kind; "concept" beside it says what it is')
    expect(await fieldsOf('updateShape')).toContain('parts ("keep" beside a new concept: the figure stays as it is drawn')
  })
})
