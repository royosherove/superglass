import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RunningServer } from './app'
import { startServer } from './app'

/** "view" of saveView by the route of the server: a saved view is renamed in the file and the answer says so. */

let root: string
let running: RunningServer

const post = async (where: string, body: unknown): Promise<{ status: number; text: string }> => {
  const response = await fetch(`${running.url}${where}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return { status: response.status, text: await response.text() }
}
const viewsOf = async (): Promise<Array<Record<string, unknown>>> =>
  (JSON.parse(await readFile(path.join(root, 'workspace', 'shipyard.superglass.json'), 'utf8')) as { views: Array<Record<string, unknown>> }).views

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'view-renamed-route-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('a saved view renamed by the route of the server', () => {
  it('keeps its id and its camera, and the answer says both names', async () => {
    const made = await post('/api/diagrams', { name: 'Shipyard', id: 'shipyard', ops: [{ op: 'saveView', name: 'Deck', look: 'top' }] })
    expect(made.status, made.text).toBe(201)
    const [was] = await viewsOf()
    const done = await post('/api/diagrams/shipyard/ops', { ops: [{ op: 'saveView', view: 'Deck', name: 'Opening' }] })
    expect(done.status, done.text).toBe(200)
    expect((JSON.parse(done.text) as { results: Array<{ say: string }> }).results[0].say).toBe(`Renamed the saved view ${String(was.id)} from "Deck" to "Opening".`)
    expect(await viewsOf()).toEqual([{ ...was, name: 'Opening' }])
  })
})
