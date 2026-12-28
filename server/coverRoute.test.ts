import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RunningServer } from './app'
import { startServer } from './app'

/** "cover" of setFactory by the route of the server: the first page of the design document is filled in the file and the answer says so. */

let root: string
let running: RunningServer

const post = async (where: string, body: unknown): Promise<{ status: number; text: string }> => {
  const response = await fetch(`${running.url}${where}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return { status: response.status, text: await response.text() }
}
const COVER = { for: 'Zebrawood', by: 'Quillfeather', intro: 'Marblewick' }

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cover-route-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir: path.join(root, 'workspace'), port: 0, appDir, watch: false })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('the first page of the design document filled by the route of the server', () => {
  it('is written in the file, and the answer names the parts and none of their words', async () => {
    const made = await post('/api/diagrams', { name: 'Orchard', id: 'orchard' })
    expect(made.status, made.text).toBe(201)
    const done = await post('/api/diagrams/orchard/ops', { ops: [{ op: 'setFactory', cover: COVER }] })
    expect(done.status, done.text).toBe(200)
    expect((JSON.parse(done.text) as { results: Array<{ say: string }> }).results[0].say).toBe('wrote "Prepared for", "Prepared by" and "Introduction" on the first page of the design document')
    expect((JSON.parse(await readFile(path.join(root, 'workspace', 'orchard.superglass.json'), 'utf8')) as { cover?: unknown }).cover).toEqual(COVER)
  })
})
