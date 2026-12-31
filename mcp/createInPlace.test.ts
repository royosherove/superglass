import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { diagramMade } from '../server/agent/activity'
import { notReplacedNotKept } from '../server/history'
import { box, page } from '../src/drawio/testing/file'
import { TECH } from '../src/name.mjs'
import { Backend } from './backend'
import { createMcpServer, REPLACE } from './server'

/** `create_diagram` with "replace": a new drawing in the place of one that stands, and what the tool answers of it. */

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'create-in-place-'))
  running = await startServer({ dir, port: 0, appDir: path.join(dir, 'no-app'), watch: false })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'create-in-place', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
})
afterEach(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

async function call(name: string, args: Record<string, unknown> = {}): Promise<{ refused: boolean; text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { refused: result.isError === true, text: result.content.map((block) => block.text ?? '').join('\n') }
}
const shape = (id: string, label: string) => ({ op: 'addShape', kind: 'box', id, label })
const BAKERY = { name: 'Bakery', ops: [shape('oven', 'Oven'), shape('shelf', 'Shelf'), { op: 'connect', from: 'oven', to: 'shelf' }] }
const labels = async (id: string): Promise<string[]> => Object.values((await running.workspace.get(id)).document.nodes).map((node) => node.label)

describe('create_diagram with "replace"', () => {
  it('puts the drawing in the place of the one that stands, says what it had and the way back, and undo_change takes it', async () => {
    await call('create_diagram', BAKERY)
    const { text } = await call('create_diagram', { name: 'Bakery', id: 'bakery', layers: ['Shop', 'Kitchen'], ops: [shape('till', 'Till')], replace: true })
    expect(text.split('\n').slice(0, 2)).toEqual([
      'Replaced "bakery" ("Bakery"): 2 layers, 1 shape, 0 connectors (before: "Bakery", 1 layer, 2 shapes, 1 connector). What was changed in it by hand is in the earlier state: undo_change brings it back.',
      `A page that has it open shows this one. Its address: ${running.url}/?doc=bakery`,
    ])
    expect(await labels('bakery')).toEqual(['Till'])
    // The chat in the app reads from the answer which diagram its line opens.
    expect(diagramMade(text)).toBe('bakery')
    await call('undo_change', { id: 'bakery' })
    expect(await labels('bakery')).toEqual(['Oven', 'Shelf'])
  })

  it('says how many stories and explanations the new drawing has not, as a dry run does before', async () => {
    await call('create_diagram', { name: 'Bakery', ops: [{ ...shape('oven', 'Oven'), explanation: 'Bakes at night.' }, { op: 'setScenario', scenario: 'Early bread' }] })
    const anew = { name: 'Bakery', ops: [shape('till', 'Till')], replace: true }
    expect((await call('create_diagram', { ...anew, dryRun: true })).text.split('\n')[0]).toMatch(/0 connectors\)\. 1 story and 1 explanation of it are not in the new one\.$/)
    expect((await call('create_diagram', anew)).text.split('\n')[1]).toBe('1 story and 1 explanation of the earlier drawing are not in this one: the same undo brings them back.')
  })

  it('makes the diagram where none has the id, and says one line where it stands already', async () => {
    expect((await call('create_diagram', { ...BAKERY, replace: true })).text).toMatch(/^Created "bakery" \("Bakery"\): 1 layer, 2 shapes, 1 connector\./)
    expect(await call('create_diagram', { ...BAKERY, replace: true })).toEqual({ refused: false, text: '"bakery" is this drawing already: nothing was written.' })
  })

  it('refuses a taken id without the word, another revision, and a revision without the word: the drawing stays', async () => {
    await call('create_diagram', BAKERY)
    expect(await call('create_diagram', { name: 'Bakery', id: 'bakery' })).toEqual({
      refused: true,
      text: 'A diagram called "bakery" is in the workspace already. "replace": true puts this one in its place, and undo_change brings the earlier one back. Or give another "id". No diagram was made.',
    })
    expect((await call('create_diagram', { name: 'Bakery', replace: true, ifRevision: 7 })).text).toContain('it is at revision 1 now')
    expect(await call('create_diagram', { name: 'Bakery', ifRevision: 1 })).toEqual({ refused: true, text: REPLACE.revisionAlone })
    expect(await labels('bakery')).toEqual(['Oven', 'Shelf'])
    expect((await call('create_diagram', { name: 'Bakery', replace: true, ifRevision: 1 })).refused).toBe(false)
  })

  it('refuses where the drawing that stands cannot be kept, and it stays', async () => {
    await call('create_diagram', BAKERY)
    await writeFile(path.join(dir, '.history'), 'flour')
    expect(await call('create_diagram', { name: 'Bakery', ops: [shape('till', 'Till')], replace: true })).toEqual({ refused: true, text: `${notReplacedNotKept('')} No diagram was made or replaced.` })
    expect(await labels('bakery')).toEqual(['Oven', 'Shelf'])
  })

  it('of a copy and of a file with pages: each goes in its place, and two that would have one id are refused before one is made', async () => {
    await call('create_diagram', BAKERY)
    await call('create_diagram', { name: 'Mill' })
    expect((await call('create_diagram', { name: 'Mill', copyOf: 'bakery', replace: true })).text).toMatch(/^Replaced "mill"/)
    const pages = [box('b1', 'Oven', 0, 0), box('b2', 'Till', 0, 0)].map((cells, at) => `<diagram name="P${at + 1}">${page(cells)}</diagram>`)
    await writeFile(path.join(dir, 'plan.drawio'), `<mxfile>${pages.join('')}</mxfile>`)
    const fromDrawio = { path: 'plan.drawio' }
    expect((await call('create_diagram', { name: 'Plan', fromDrawio, replace: true })).refused).toBe(false)
    const second = (await running.workspace.list()).map((one) => one.id).find((id) => id.startsWith('plan-'))
    const before = await labels('plan')
    expect(await call('create_diagram', { name: 'Plan', id: second, fromDrawio, replace: true })).toEqual({ refused: true, text: REPLACE.itself(second!) })
    expect(await call('create_diagram', { name: 'Plan', fromDrawio, replace: true, ifRevision: 1 })).toEqual({ refused: true, text: REPLACE.revisionOfSeveral })
    expect(await labels('plan')).toEqual(before)
  })

  it('with no "id" refuses to replace a diagram of another name, and says its id and a free one; for a page of several, how that page is asked alone', async () => {
    await call('create_diagram', { ...BAKERY, name: 'C++' })
    const ways = 'To replace it send "id": "c" with "replace": true. To make a new one send "id": "c-2".'
    expect(await call('create_diagram', { name: 'C#', replace: true })).toEqual({ refused: true, text: `The id "c" is that of another diagram, "C++". ${ways} No diagram was made or replaced.` })
    const pages = [box('b1', 'Oven', 0, 0), box('b2', 'Till', 0, 0)].map((cells, at) => `<diagram name="P${at + 1}">${page(cells)}</diagram>`)
    await writeFile(path.join(dir, 'plan.drawio'), `<mxfile>${pages.join('')}</mxfile>`)
    const several = await call('create_diagram', { name: 'C#', fromDrawio: { path: 'plan.drawio' }, replace: true })
    expect(several.text).toContain(`Make each page in a call of its own, this one with "page": 1 in "fromDrawio". ${ways}`)
    expect(await labels('c')).toEqual(['Oven', 'Shelf'])
    expect((await call('create_diagram', { name: 'C#', id: 'c', replace: true })).text).toContain('(before: "C++", 1 layer, 2 shapes, 1 connector)')
  })

  it('asks every page of a file before the first is written, and tells of those that were written before one that fails', async () => {
    const pages = [box('b1', 'Oven', 0, 0), box('b2', 'Till', 0, 0)].map((cells, at) => `<diagram name="P${at + 1}">${page(cells)}</diagram>`)
    await writeFile(path.join(dir, 'plan.drawio'), `<mxfile>${pages.join('')}</mxfile>`)
    const asked = { name: 'Bakery', fromDrawio: { path: 'plan.drawio' }, replace: true }
    await call('create_diagram', BAKERY)
    const second = path.join(dir, `bakery-2${TECH.drawing.written}`)
    await writeFile(second, 'flour')
    const refused = await call('create_diagram', asked)
    expect(refused.refused).toBe(true)
    expect(refused.text).toMatch(/^Page 2 \("Bakery 2"\): [^\n]+\. No diagram was made or replaced\.$/)
    expect(await labels('bakery')).toEqual(['Oven', 'Shelf'])

    await rm(second)
    const made = running.workspace.create.bind(running.workspace)
    let written = 0
    const failing = vi.spyOn(running.workspace, 'create').mockImplementation((input, ...rest) =>
      !input?.dryRun && ++written === 2 ? Promise.reject(Object.assign(new Error('no space'), { code: 'ENOSPC' })) : made(input, ...rest),
    )
    const failed = await call('create_diagram', asked)
    failing.mockRestore()
    expect(failed.refused).toBe(true)
    expect(failed.text.split('\n')).toEqual([
      expect.stringMatching(/^Page 2 \("Bakery 2"\): /),
      'The pages before it:',
      expect.stringMatching(/^Replaced "bakery" .*undo_change brings it back\.$/),
      expect.stringContaining('/?doc=bakery'),
      'Once that is cured, the same call again leaves these as they are.',
    ])
    await call('undo_change', { id: 'bakery' })
    expect(await labels('bakery')).toEqual(['Oven', 'Shelf'])
  })

  it('is marked as a tool that can write over what stands, and its description says not to delete first', async () => {
    const tool = (await client.listTools()).tools.find((one) => one.name === 'create_diagram')
    expect(tool?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true })
    expect(tool?.description?.split('\n')).toContain(REPLACE.tool)
  })
})
