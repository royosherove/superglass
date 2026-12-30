import { copyFile, readFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { mcpSession } from './testing/mcpSession'
import type { McpSession } from './testing/mcpSession'

/** One `apply_ops` that brings the copies of several diagrams up to date: it follows what the command `apply --all` follows. */

type Raw = Record<string, unknown>

const box = (id: string, more: Raw = {}): Raw => ({ op: 'addShape', id, kind: 'box', label: id, ...more })
const insert = (from: string, shape: string): Raw => ({ op: 'insertDiagram', from, shape })
const UPDATE = [{ op: 'updateFromOriginal' }]

let session: McpSession

const fileOf = (id: string): string => path.join(session.dir, `${id}.superglass.json`)
const linesOf = async (args: Raw): Promise<string[]> => (await session.call('apply_ops', args)).text.split('\n')

beforeAll(async () => {
  session = await mcpSession('copies-by-ids-')
  const made: Array<[string, Raw[]]> = [
    ['c-bakery', [box('oven'), box('mixer', { position: { x: 400, z: 0 } })]],
    // By the list the holders come before what they hold a copy of.
    ['b-street', [box('bread'), insert('c-bakery', 'bread'), { op: 'connect', id: 'round', from: 'oven', to: 'mixer', label: 'Morning round', diagram: 'g1' }]],
    ['a-town', [box('street'), insert('b-street', 'street')]],
  ]
  for (const [id, ops] of made) {
    const { isError, text } = await session.call('create_diagram', { name: id, id, ops })
    if (isError) throw new Error(text)
  }
  // It lies in the folder under an id that no operation made.
  await copyFile(fileOf('b-street'), fileOf('guest'))
}, 60_000)

afterAll(() => session.close())

it('says after a change of several which copies are behind, with the one call for all', async () => {
  expect((await linesOf({ ids: ['c-bakery'], ops: [box('shelf', { position: { x: 0, z: 400 } }), { op: 'removeShape', shape: 'mixer' }] })).slice(1)).toEqual([
    'Changed: c-bakery.',
    'Copies in b-street are behind their originals now. This brings every copy up to date: apply_ops {"ids": "all", "ops": [{ "op": "updateFromOriginal" }]}',
  ])
})

it('leaves a copy that is not noted as it is with "ids": "all", names what goes, and takes originals first', async () => {
  const guest = await readFile(fileOf('guest'), 'utf8')
  const went = 'b-street: g1: 1 connector of this drawing went with a shape that it joined: round "Morning round". Undo brings it back.'
  const tried = await linesOf({ ids: 'all', ops: UPDATE, dryRun: true })
  expect(tried).toEqual([
    'Dry run: nothing was changed. The batch would be applied to 4 of 4 diagrams. 1 would change.',
    'Would change: b-street (g1 from c-bakery).',
    went,
    expect.stringMatching(/^guest: 1 warning: g1 says that it is a copy of "c-bakery", and this workspace did not put it there: it stays as it is\. Taking it would put what "c-bakery" holds into this drawing: ask the person first\.$/),
    'a-town: holds a copy of a diagram that would change, so more may come once that is changed.',
  ])
  const lines = await linesOf({ ids: 'all', ops: UPDATE })
  expect(lines.slice(0, 3)).toEqual(['Applied the batch to 4 of 4 diagrams: each takes all of it or none. 2 changed.', 'Changed: b-street (g1 from c-bakery), a-town (g1 from b-street).', went])
  expect(await readFile(fileOf('a-town'), 'utf8')).toContain('"shelf"')
  expect(await readFile(fileOf('guest'), 'utf8')).toBe(guest)
})

it('takes it where the diagram is named', async () => {
  expect((await linesOf({ ids: ['guest'], ops: UPDATE })).slice(0, 2)).toEqual(['Applied the batch to 1 of 1 diagram: each takes all of it or none.', 'Changed: guest (g1 from c-bakery).'])
})

it('refuses two diagrams that hold copies of each other', async () => {
  await session.call('create_diagram', { name: 'pond', id: 'pond', ops: [box('reed')] })
  await session.call('create_diagram', { name: 'quay', id: 'quay', ops: [box('boat'), insert('pond', 'boat')] })
  await session.call('apply_ops', { id: 'pond', ops: [insert('quay', 'reed')] })
  expect(await linesOf({ ids: 'all', ops: UPDATE })).toEqual(expect.arrayContaining([expect.stringMatching(/^pond: not changed: it holds a copy of quay, quay one of pond\. Each would grow at every update/)]))
})
