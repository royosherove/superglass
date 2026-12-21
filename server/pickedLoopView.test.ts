import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from './app'
import type { RunningServer } from './app'
import { follow } from './testing/follow'

/**
 * The loop that a person has picked, through the server: the action that selects is checked against the loops
 * of the diagram before any page is told, and the view that a page put with a picked loop is read back with the
 * line that says it (docs/api.md, "The view").
 */

let root: string
let running: RunningServer

const json = { 'Content-Type': 'application/json' }
const view = (): string => `${running.url}/api/diagrams/kitchen/ui`
const post = async (actions: unknown[]): Promise<{ status: number; body: any }> => {
  const response = await fetch(view(), { method: 'POST', headers: json, body: JSON.stringify({ actions }) })
  return { status: response.status, body: await response.json() }
}
const kept = async (): Promise<{ view: { selection: unknown } | null; text: string }> => (await (await fetch(view())).json()) as { view: { selection: unknown } | null; text: string }

const KITCHEN = [
  { op: 'addShape', kind: 'roundedBox', label: 'Stove', id: 'k1' },
  { op: 'addShape', kind: 'roundedBox', label: 'Pass', id: 'k2' },
  { op: 'addLoop', home: 'k1', end: 'k2', id: 'h4' },
]

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'picked-loop-view-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
  const made = await fetch(`${running.url}/api/diagrams`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Kitchen', id: 'kitchen', ops: KITCHEN }) })
  expect(made.status).toBe(201)
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('the picked loop, through the server', () => {
  it('refuses a select that names no loop before any page is told, and hands one loop on by its id', async () => {
    const page = await follow(running.url, 'kitchen', 'browser-kitchen1')
    const refused = await post([{ type: 'select', loops: ['h9'] }])
    expect(refused.status).toBe(400)
    expect(refused.body.error).toBe('actions[0] (select): there is no loop "h9" in the diagram. Loops there: h4 (k1 "Stove" to k2 "Pass").')
    const beside = await post([{ type: 'select', loops: ['h4'], shapes: ['Pass'] }])
    expect(beside.status).toBe(400)
    expect(beside.body.error).toBe('actions[0] (select): "loops" takes one loop, and no shapes or connectors beside it.')

    const taken = await post([{ type: 'select', loops: ['h4'] }])
    expect(taken.status).toBe(200)
    // The page heard nothing of the two lists that were refused: the first thing it is sent is the list that was taken.
    const sent = await page.next()
    expect(sent.event).toBe('ui')
    expect(sent.data.actions).toEqual([{ type: 'select', shapes: [], connectors: [], loops: ['h4'] }])
    page.close()
    await expect.poll(async () => (await kept()).view).toBeNull()
  })

  it('reads back the view that a page put with a picked loop, with the line that says the loop', async () => {
    const page = await follow(running.url, 'kitchen', 'browser-kitchen2')
    const put = await fetch(view(), {
      method: 'PUT',
      headers: { ...json, 'X-Superglass-Client': 'browser-kitchen2' },
      body: JSON.stringify({ view: { selection: { shapes: [], connectors: [], loops: ['h4', 'h5'] }, shown: null, focusLayers: [], activeLayer: null, openDiagram: null, viewMode: '2d' } }),
    })
    expect(put.status).toBe(200)
    const held = await kept()
    expect(held.view?.selection).toEqual({ shapes: [], connectors: [], loops: ['h4'] })
    expect(held.text.split('\n')).toContain('Selected: loop h4 (k1 "Stove" to k2 "Pass")')
    page.close()
  })
})
