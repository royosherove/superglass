import { copyFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { mcpSession } from './testing/mcpSession'
import type { McpSession } from './testing/mcpSession'

/** The calls that an answer over several diagrams ends with: each id in them is written as in the line above. */

/** The name of a file with a mark that turns the text round and one that has no width, each made of its number. */
const MARKED = `shop${String.fromCodePoint(0x202e, 0x200b)}`
const WRITTEN = '"shop\\u202e\\u200b"'

let town: McpSession

beforeAll(async () => {
  town = await mcpSession('ids-in-calls-')
  const box = (id: string, x: number) => ({ op: 'addShape', id, kind: 'roundedBox', label: id, position: { x, z: 0 }, size: { width: 120, depth: 80 } })
  /** Two connectors that lie across a shape. */
  const ops = [box('mill', 0), box('oven', 220), box('shelf', 440), { op: 'connect', from: 'mill', to: 'shelf', routing: 'straight' }, { op: 'connect', from: 'shelf', to: 'mill', routing: 'straight' }]
  const made = await town.call('create_diagram', { name: 'well', id: 'well', ops })
  if (made.isError) throw new Error(made.text)
  const file = (id: string): string => path.join(town.dir, `${id}.superglass.json`)
  await copyFile(file('well'), file(MARKED))
}, 60_000)

afterAll(() => town.close())

it('writes an id in a call as in the line above it, and what is read back is the id', async () => {
  const { text } = await town.call('check_diagram', { ids: 'all' })
  expect(text).toContain(`\n${WRITTEN}, well: 2 things to look at`)
  expect(text).not.toContain(MARKED)
  expect(text).toContain(`All of one: check_diagram {"id": ${WRITTEN}}`)
  const list = /apply_ops \{"ids": (\[.*?\]), "ops"/.exec(text)?.[1] ?? ''
  expect(list).toBe(`[${WRITTEN}, "well"]`)
  expect(JSON.parse(list)).toEqual([MARKED, 'well'])
})
