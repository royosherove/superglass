import { mkdir, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { Io } from '../cli/io'
import { run } from '../cli/run'
import { startServer } from '../server'
import { LINKED_FOLDER, listCopies, sha256Of } from '../server/linkedCopies'
import { copiesSaid } from '../server/linkedList'
import { AGENT_WAYS } from '../src/api/agentWays'
import { byCli, byMcp, byMcpInTurn, closeThreeDoors, DIAGRAM, freshWorkspace } from './threeDoors'

/**
 * The kept copies of linked diagrams, read by every door of a program: the API, the command line (with a
 * server, and on the folder where none runs) and the tool of the MCP server. The copies are laid into the
 * folder by hand: no address is ever asked.
 */

const WRITTEN = '{"a diagram":"as the server writes one"}'
const smallText = (host: string, fetched: string): string => JSON.stringify({ version: 1, host, fetched, bytes: 1234, sha256: 'a'.repeat(64), written: sha256Of(WRITTEN) })

/** A workspace whose folder of copies holds two plain copies and one whose host has a mark that turns the direction of the text. */
async function workspaceWithCopies(): Promise<string> {
  const dir = await freshWorkspace()
  const folder = path.join(dir, LINKED_FOLDER)
  await mkdir(folder)
  const copies: Array<[string, string, string]> = [
    ['one', 'older.example', '2026-11-30T08:00:00.000Z'],
    ['two', 'newer.example', '2026-12-06T08:00:00.000Z'],
    ['three', `turned${String.fromCodePoint(0x202e)}.example`, '2026-12-07T08:00:00.000Z'],
  ]
  for (const [address, host, fetched] of copies) {
    const hash = sha256Of(`an address that nobody here knows ${address}`)
    await writeFile(path.join(folder, `${hash}.json`), WRITTEN)
    await writeFile(path.join(folder, `${hash}.meta.json`), smallText(host, fetched))
  }
  return dir
}

/** A server on the folder, asked by a program: over HTTP, and by the command line that is told its address. */
async function withServer<T>(dir: string, ask: (url: string) => Promise<T>): Promise<T> {
  const appDir = path.join(dir, '..', 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  const running = await startServer({ dir, port: 0, appDir, watch: false })
  try {
    return await ask(running.url)
  } finally {
    await running.close()
  }
}

/** The command line with a server: what it prints. */
async function cliOn(url: string, dir: string, args: string[]): Promise<string> {
  const out: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => out.push(text), outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')), readStdin: async () => '', env: {}, cwd: path.join(dir, '..'), home: path.join(dir, '..', 'home') }
  await run([...args, '--server', url], io)
  return out.join('\n')
}

afterAll(closeThreeDoors)

describe('the kept copies of linked diagrams, by every door of a program', () => {
  it('are said in the same lines by the API, by the command line with a server and on the folder, and by the tool: the newest first, and no line for a host that is not plain', async () => {
    const dir = await workspaceWithCopies()
    const said = copiesSaid(listCopies(dir))
    expect(said.split('\n').map((line) => line.slice(0, line.indexOf(',') + 1))).toEqual(['Kept copies of linked diagrams in this workspace,', '- "newer.example",', '- "older.example",', 'Only a person can forget a copy: in the app,'])
    const [api, withAServer] = await withServer(dir, async (url) => [((await (await fetch(`${url}/api/linked`)).json()) as { text: string }).text, await cliOn(url, dir, ['list', '--linked'])])
    expect(api).toBe(said)
    expect(withAServer).toBe(said)
    expect((await byCli(dir, { args: ['list', '--linked'] })).text).toBe(said)
    expect((await byMcp(dir, { tool: 'list_diagrams', args: { linked: true } })).text).toBe(said)
  }, 120_000)

  it('are given as fields by --json of the command, beside the place, with a server and on the folder', async () => {
    const dir = await workspaceWithCopies()
    const { copies, more } = listCopies(dir)
    const onFolder = JSON.parse((await byCli(dir, { args: ['list', '--linked', '--json'] })).text)
    expect(onFolder).toEqual({ workspace: onFolder.workspace, copies, more })
    const withAServer = JSON.parse(await withServer(dir, (url) => cliOn(url, dir, ['list', '--linked', '--json'])))
    expect(withAServer).toEqual({ server: withAServer.server, workspace: withAServer.workspace, copies, more })
  }, 120_000)

  it('leave the folder as it lay, and make none where the workspace keeps no copy', async () => {
    const dir = await workspaceWithCopies()
    const before = await readdir(path.join(dir, LINKED_FOLDER))
    await byCli(dir, { args: ['list', '--linked'] })
    await byMcp(dir, { tool: 'list_diagrams', args: { linked: true } })
    expect(await readdir(path.join(dir, LINKED_FOLDER))).toEqual(before)
    const empty = await freshWorkspace()
    expect((await byCli(empty, { args: ['list', '--linked'] })).text).toBe(copiesSaid({ copies: [], more: false }))
    expect((await byMcp(empty, { tool: 'list_diagrams', args: { linked: true } })).text).toBe(copiesSaid({ copies: [], more: false }))
    expect(await readdir(empty)).not.toContain(LINKED_FOLDER)
  }, 120_000)
})

describe('the list of diagrams where the kept copies are not asked for', () => {
  it('is what the tool answers with no argument, with linked said false or in another kind of value, and with an argument that it does not have', async () => {
    const dir = await workspaceWithCopies()
    const otherwise = [{ linked: false }, { linked: 'true' }, { linked: 1 }, { kept: true }]
    const [plain, ...others] = await byMcpInTurn(dir, [{ tool: 'list_diagrams' }, ...otherwise.map((args) => ({ tool: 'list_diagrams', args }))])
    expect(plain.ok).toBe(true)
    expect(plain.text).toContain(DIAGRAM)
    expect(plain.text).not.toContain('linked')
    expect(others.map((other) => other.text)).toEqual(otherwise.map(() => plain.text))
  }, 120_000)

  it('is what the command prints with no option', async () => {
    const dir = await workspaceWithCopies()
    const plain = await byCli(dir, { args: ['list'] })
    // The first line says the folder of the workspace, which may hold any word: what follows it names the diagrams.
    const named = plain.text.split('\n').slice(1).join('\n')
    expect(named).toContain(DIAGRAM)
    expect(named).not.toContain('example')
    expect(Object.keys(JSON.parse((await byCli(dir, { args: ['list', '--json'] })).text))).toEqual(['workspace', 'diagrams'])
  }, 120_000)
})

describe('an agent and the kept copies', () => {
  it('reads the list by the tool that the chat of the app has, and has no way to forget a copy', () => {
    expect(AGENT_WAYS.ways['diagram.keptLinked']).toEqual({ tool: 'list_diagrams', chat: true })
    expect(AGENT_WAYS.ways['diagram.forgetLinked']).toEqual({ person: 'destroys' })
  })
})
