import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from './app'
import type { RunningServer } from './app'

/*
 * An address with a part of dots, sent as it is written (a browser and the app's own client fold such a part
 * away before they send): the server reads the part as the name that it stands for, and answers as for a
 * diagram or a route that is not there. No other route answers in its place, and the folder stays as it was.
 */

let root: string
let dir: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'address-written-'))
  dir = path.join(root, 'diagrams')
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  running = await startServer({ dir, port: 0, appDir, agents: false, watch: false })
  // Each but the first bears the word of a route.
  for (const id of ['harbour', 'outline', 'ops', 'undo', 'export']) await running.workspace.create({ id, name: id })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** Sends one request whose address leaves as it is written, and reads the status and what was answered. */
function ask(method: string, address: string, body?: unknown): Promise<{ status: number; error?: unknown }> {
  return new Promise((resolve, reject) => {
    const sent = body === undefined ? '' : JSON.stringify(body)
    const socket = connect(running.port, '127.0.0.1', () => {
      socket.write(`${method} ${address} HTTP/1.0\r\nHost: 127.0.0.1:${running.port}\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(sent)}\r\n\r\n${sent}`)
    })
    const chunks: Buffer[] = []
    socket.on('data', (chunk) => chunks.push(chunk))
    socket.on('error', reject)
    socket.on('close', () => {
      const answer = Buffer.concat(chunks).toString('utf8')
      const said = answer.slice(answer.indexOf('\r\n\r\n') + 4)
      resolve({ status: Number(/^HTTP\/1\.[01] (\d{3})/.exec(answer)?.[1]), error: said.startsWith('{') ? (JSON.parse(said) as { error?: unknown }).error : undefined })
    })
  })
}

/** Every file of the workspace's folder with a hash of what it holds. */
async function folderAsItLies(): Promise<string[]> {
  const names = (await readdir(dir, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name))
  return Promise.all(names.sort().map(async (name) => `${path.relative(dir, name)} ${createHash('sha1').update(await readFile(name)).digest('hex')}`))
}

/** A part of dots as it can be written into an address, with the name that it stands for. */
const DOTS: Array<[written: string, name: string]> = [
  ['.', '.'],
  ['..', '..'],
  ['%2e', '.'],
  ['%2E%2e', '..'],
  ['.%2e', '..'],
  ['...', '...'],
]

/** The routes of one diagram, each with what a request that it takes sends. */
const ROUTES: Array<[method: string, rest: string, body?: unknown]> = [
  ['GET', ''],
  ['DELETE', ''],
  ['GET', '/outline'],
  ['POST', '/ops', { ops: [{ op: 'addShape', label: 'Till' }] }],
  ['GET', '/check'],
  ['GET', '/factory'],
  ['GET', '/scenarios'],
  ['GET', '/threat-model'],
  ['POST', '/runs', {}],
  ['POST', '/undo'],
  ['POST', '/export', { format: 'json' }],
  ['GET', '/events'],
  ['GET', '/ui'],
  ['POST', '/ui', { actions: [{ action: 'showAll' }] }],
  ['POST', '/live', [{ from: 'till', to: 'bank' }]],
]

describe('an address with a part of dots where the id of a diagram stands', () => {
  for (const [written, name] of DOTS) {
    it.each(ROUTES)(`${written}: %s of the route %s answers that no diagram is called so`, async (method, rest, body) => {
      const before = await folderAsItLies()
      expect(await ask(method, `/api/diagrams/${written}${rest}`, body)).toEqual({ status: 404, error: `There is no diagram called "${name}" in the workspace.` })
      expect(await folderAsItLies()).toEqual(before)
    })

    it(`${written}: a drawing that is sent there is not kept`, async () => {
      const { document } = await running.workspace.get('harbour')
      const before = await folderAsItLies()
      expect((await ask('PUT', `/api/diagrams/${written}`, { document })).status).toBe(400)
      expect(await folderAsItLies()).toEqual(before)
    })
  }

  it('a backslash parts the address as a slash does, and the dots between two are read the same way', async () => {
    expect(await ask('GET', '/api/diagrams\\..\\health')).toMatchObject({ status: 404 })
  })
})

describe('an address with a part of dots elsewhere', () => {
  it.each([['/api/./health'], ['/api/diagrams/../health'], ['/api/harbour/../health'], ['/api/extensions/.'], ['/api/extensions/x/..'], ['/api/%2e/diagrams']])('%s finds no route', async (address) => {
    expect((await ask('GET', address)).status).toBe(404)
  })

  it('an address without one is answered as before', async () => {
    expect((await ask('GET', '/api/health')).status).toBe(200)
    expect((await ask('GET', '/api/diagrams/harbour')).status).toBe(200)
    expect((await ask('GET', '/api/diagrams/harbour/outline?format=json')).status).toBe(200)
  })
})
