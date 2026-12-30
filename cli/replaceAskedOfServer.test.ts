import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { RequestListener, Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import { ArchClient } from './client'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import { run } from './run'

/** What the client hands on of a new diagram that was sent with `replace`, and what it says for a door where the server refuses it or does not know the word. */

const open: Server[] = []
afterEach(() => {
  for (const server of open.splice(0)) server.close()
})

async function answering(listener: RequestListener): Promise<string> {
  const server = createServer(listener)
  open.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}
const json = (status: number, body: unknown): RequestListener => (req, res) => {
  req.resume()
  req.on('end', () => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body)))
}
const DOOR = { replace: '--replace', taken: 'Or give another --id.' }

describe('a new diagram sent with "replace"', () => {
  it('goes in the place of the one that stands, only at the revision that is named; a taken id is refused in the words of the door', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'replace-asked-'))
    const running = await startServer({ dir: root, port: 0, appDir: path.join(root, 'no-app'), watch: false })
    try {
      const client = new ArchClient(running.url)
      expect(await client.create({ name: 'Bakery' })).not.toHaveProperty('created')
      const ops = [{ op: 'addShape', kind: 'box', label: 'Oven' }]
      await expect(client.create({ name: 'Bakery', ops, replace: true }, { ifRevision: 4 })).rejects.toMatchObject({ status: 409, revision: 1 })
      expect(await client.create({ name: 'Bakery', ops, replace: true }, { ifRevision: 1 })).toMatchObject({ id: 'bakery', revision: 2, created: false, changed: true, before: { shapes: 0 } })
      await expect(client.create({ name: 'Bakery', id: 'bakery' }, { door: DOOR })).rejects.toMatchObject({ status: 409, taken: 'bakery', message: 'A diagram called "bakery" is in the workspace already. Or give another --id. No diagram was made.' })
      await expect(client.create({ name: 'Bakery', id: 'bakery' })).rejects.toThrow('A diagram called "bakery" is in the workspace already. Give another id.')
    } finally {
      await running.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('a server that does not know the word is said to be older, and what it did', async () => {
    const older = (address: string): string => `The Superglass server at ${address} runs an older build than this command and does not know --replace: stop it and start it again (`
    const refusing = await answering(json(409, { error: 'A diagram called "bakery" already exists in the workspace. Pick another id, or replace it with PUT.' }))
    const refused = new ArchClient(refusing).create({ name: 'Bakery', id: 'bakery', replace: true }, { door: DOOR })
    await expect(refused).rejects.toMatchObject({ name: 'ServerOlder' })
    await expect(refused).rejects.toThrow(older(refusing))
    await expect(refused).rejects.toThrow(/\. Nothing was changed\.$/)

    const making = await answering(json(201, { id: 'bakery-2', name: 'Bakery', revision: 1, warnings: [], summary: {} }))
    const made = new ArchClient(making).create({ name: 'Bakery', replace: true }, { door: DOOR })
    await expect(made).rejects.toThrow(older(making))
    await expect(made).rejects.toThrow(/\. It made a new diagram instead: "bakery-2"\.$/)
    // Asked nothing new, the same answer is handed on.
    expect((await new ArchClient(making).create({ name: 'Bakery' })).id).toBe('bakery-2')
  })

  it('says a taken id cut where it is longer than an id may be', async () => {
    const address = await answering(json(409, { error: 'taken', taken: 'b'.repeat(3000) }))
    const { message } = await new ArchClient(address).create({ name: 'Bakery', id: 'bakery' }).catch((error: Error) => error) as Error
    expect(message).toMatch(/^A diagram called "b+…" is in the workspace already\. Give another id\. No diagram was made\.$/)
    expect(message.length).toBeLessThan(200)
  })

  it.each([[null], [{ id: 'bakery', name: 'Bakery', created: true, taken: 2 }], [{ id: 'bakery', name: 'Bakery', created: false, before: 'much' }], [{ id: 'bakery', name: 'Bakery', created: false, before: { name: 'Bakery' } }]])('says of an answer that no server of this app gives, %j, that it is none', async (body) => {
    await expect(new ArchClient(await answering(json(200, body))).create({ name: 'Bakery', replace: true })).rejects.toMatchObject({ name: 'ServerUnreachable' })
  })

  it('an id that has two files is refused in the words of the server', async () => {
    const twice = '"bakery" has 2 files in the workspace: rename all but one, and each is then a diagram of its own.'
    const address = await answering(json(409, { error: twice }))
    await expect(new ArchClient(address).create({ name: 'Bakery', replace: true }, { door: DOOR })).rejects.toMatchObject({ name: 'ServerError', message: `${twice} No diagram was made or replaced.` })
  })
})

describe('the line to copy under a diagram that was replaced on a server', () => {
  const COUNTS = { name: 'Bakery', layers: 1, shapes: 1, connectors: 0, views: 0, subDiagrams: 0, totalShapes: 1, totalConnectors: 0 }

  /** The lines of the answer where the server says that the diagram has this id. */
  async function answeredWith(id: string): Promise<string[]> {
    const address = await answering((req, res) =>
      req.url === '/api/health'
        ? json(200, { ok: true, name: 'arch3d', api: 1, workspace: '/srv/diagrams', diagrams: 1, app: true })(req, res)
        : json(200, { id, name: 'Bakery', revision: 2, warnings: [], created: false, changed: true, before: COUNTS, summary: COUNTS, url: 'http://127.0.0.1/', tabsTold: 0 })(req, res),
    )
    const out: string[] = []
    const io = { out: (text: string) => out.push(text), err: () => 0, outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1' }, cwd: tmpdir(), home: tmpdir() }
    expect(await run(['new', 'Bakery', '--replace', '--server', address], io)).toBe(EXIT.ok)
    return out.join('\n').replaceAll(address, '<server>').split('\n')
  }

  it('names a plain id bare, any other between marks where a shell hands it on, and else says what belongs there', async () => {
    const undo = `${commandName()} undo`
    expect((await answeredWith('bakery'))[1]).toContain(`${undo} bakery --server "<server>"`)
    expect((await answeredWith('Old bakery'))[1]).toContain(`${undo} "Old bakery" --server "<server>"`)
    const [dollar, backquote] = [0x24, 0x60].map((code) => String.fromCharCode(code))
    for (const id of [`${dollar}(touch x)`, `${backquote}touch x${backquote}`, 'bakery\ntouch x', '-x', 'b'.repeat(121)]) {
      const lines = await answeredWith(id)
      expect(lines).toHaveLength(3)
      expect(lines[1]).toContain(`${undo} <the diagram> --server "<server>"`)
    }
  })
})
