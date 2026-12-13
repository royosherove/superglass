import { execFileSync } from 'node:child_process'
import { constants, existsSync } from 'node:fs'
import { mkdir, mkdtemp, open, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { EXPORT_FORMATS, notExportedAs } from '../server/render'
import { Backend } from './backend'
import { createMcpServer, EXPORT_NOT_AS_INSTRUCTIONS, EXPORT_NOT_THROUGH_A_LINK, EXPORT_NOT_THROUGH_A_LINK_AT_EXPORTS, EXPORT_NOT_THROUGH_A_LINK_AT_ITS_FILE, EXPORT_NOT_UNDER_A_DOT, EXPORT_ONLY_TO_A_PLAIN_FILE, refuseThroughALink } from './server'

/**
 * export_diagram of a Markdown file is judged by the path that is written. The workspace here is the ./diagrams
 * of a checkout that lies under a folder with a dot, in a project folder named as a file that agents read:
 * <root>/CLAUDE/.claude/worktrees/feature/diagrams.
 */

let root: string
let workspace: string
let backend: Backend
let server: McpServer
let client: Client

async function exported(asked: Record<string, unknown>): Promise<{ isError: boolean; text: string }> {
  const result = (await client.callTool({ name: 'export_diagram', arguments: asked })) as { isError?: boolean; content: Array<{ type: string; text?: string }> }
  return { isError: result.isError === true, text: result.content.find((block) => block.type === 'text')?.text ?? '' }
}

/**
 * The answer of an export where a pipe stands at the name of its file, or the word that none came within two
 * seconds. Whoever waits to write at the pipe is let go: a reader comes without waiting itself, takes what is
 * written to its end, and leaves once the answer has come.
 */
async function exportedAtAPipe(asked: Record<string, unknown>, pipe: string): Promise<{ isError: boolean; text: string } | string> {
  let come = false
  const answer = exported(asked).finally(() => {
    come = true
  })
  const first = await Promise.race([answer, new Promise<string>((resolve) => setTimeout(() => resolve('no answer within two seconds'), 2000))])
  const reader = await open(pipe, constants.O_RDONLY | constants.O_NONBLOCK)
  const room = Buffer.alloc(65_536)
  for (let tries = 0; tries < 1500; tries++) {
    // Nothing read is the end once the answer has come; a read that fails says that a writer has opened the pipe and not written yet.
    const read = await reader.read(room, 0, room.length, null).then(
      (got) => got.bytesRead,
      () => -1,
    )
    if (read === 0 && come) break
    if (read <= 0) await new Promise((resolve) => setTimeout(resolve, 10))
  }
  await reader.close()
  return first
}

const markdownTo = (wanted: string): Promise<{ isError: boolean; text: string }> => exported({ id: 'ticket-line', format: 'md', what: 'factory', path: wanted })

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'export-written-'))
  workspace = path.join(root, 'CLAUDE', '.claude', 'worktrees', 'feature', 'diagrams')
  await mkdir(workspace, { recursive: true })
  backend = new Backend({ dir: workspace, port: 0, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'export-written-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  const ops: unknown = JSON.parse(await readFile(new URL('../skills/superglass/examples/ticket-line.ops.json', import.meta.url), 'utf8'))
  const made = (await client.callTool({ name: 'create_diagram', arguments: { name: 'Ticket line', ops } })) as { isError?: boolean }
  expect(made.isError).toBeFalsy()
}, 120_000)

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await rm(root, { recursive: true, force: true })
})

describe('a Markdown export is judged by the path that is written', () => {
  it('a path of dots alone that ends at a folder named as an instruction file writes nothing', async () => {
    const refused = await markdownTo('../../../..')
    expect(refused).toEqual({ isError: true, text: EXPORT_NOT_AS_INSTRUCTIONS })
    expect(existsSync(path.join(root, 'CLAUDE.md'))).toBe(false)
  })

  it('a path that climbs out of the workspace to a folder with a dot writes nothing, and the answer says why', async () => {
    const refused = await markdownTo('../../../rules/x.md')
    expect(refused).toEqual({ isError: true, text: EXPORT_NOT_UNDER_A_DOT })
    expect(existsSync(path.join(root, 'CLAUDE', '.claude', 'rules'))).toBe(false)
  })

  it('a workspace under a folder with a dot still writes inside itself and beside itself, by a whole path too', async () => {
    const beside = path.join(path.dirname(workspace), 'docs', 'whole.md')
    for (const wanted of [path.join(workspace, 'whole.md'), beside, '../docs/beside.md']) expect((await markdownTo(wanted)).isError, wanted).toBe(false)
    expect(existsSync(path.join(workspace, 'whole.md')) && existsSync(beside) && existsSync(path.join(path.dirname(workspace), 'docs', 'beside.md'))).toBe(true)
  })

  it('a path on which a link stands writes nothing: the file itself, or a folder of the path', async () => {
    await mkdir(path.join(workspace, 'notes'))
    await mkdir(path.join(workspace, '.kept'))
    await symlink('../CLAUDE.md', path.join(workspace, 'notes', 'linked.md'))
    await symlink('.kept', path.join(workspace, 'plain'))
    for (const wanted of ['notes/linked.md', 'plain/x.md', 'plain/new/x.md']) expect(await markdownTo(wanted), wanted).toEqual({ isError: true, text: EXPORT_NOT_THROUGH_A_LINK })
    expect(existsSync(path.join(workspace, 'CLAUDE.md')) || existsSync(path.join(workspace, '.kept', 'x.md')) || existsSync(path.join(workspace, '.kept', 'new'))).toBe(false)
    expect((await markdownTo('notes/plain.md')).isError).toBe(false)
    // A workspace that is itself reached through a link still writes inside itself and beside itself.
    await symlink(path.dirname(workspace), path.join(root, 'via'))
    const through = path.join(root, 'via', 'diagrams')
    for (const wanted of ['notes/more.md', '../docs/more.md']) await expect(refuseThroughALink(through, wanted, 'md'), wanted).resolves.toBeUndefined()
    await expect(refuseThroughALink(through, 'plain/x.md', 'md')).rejects.toThrow(EXPORT_NOT_THROUGH_A_LINK)
  })

  it.skipIf(process.platform === 'win32')('a path through a link that leads nowhere writes nothing, and nothing is made where the link leads', async () => {
    await symlink(path.join(root, 'no-folder'), path.join(workspace, 'leads-nowhere'))
    expect(await markdownTo('leads-nowhere/x.md')).toEqual({ isError: true, text: EXPORT_NOT_THROUGH_A_LINK })
    expect(existsSync(path.join(root, 'no-folder'))).toBe(false)
  })
})

describe.skipIf(process.platform === 'win32')('an export of any kind to a path is judged by what stands at the name of its file', () => {
  it.each([
    ['svg', 'svg'],
    ['json', EXPORT_FORMATS.json.extension],
  ])('writes no %s where the file of the path is a link: the file behind the link is as it was, and a path beside it is written', async (format, ending) => {
    const folder = path.join(workspace, `linked-${format}`)
    const theirs = path.join(root, `theirs-${format}.txt`)
    await mkdir(folder)
    await writeFile(theirs, 'theirs')
    await symlink(theirs, path.join(folder, `linked.${ending}`))
    expect(await exported({ id: 'ticket-line', format, path: `linked-${format}/linked` })).toEqual({ isError: true, text: EXPORT_NOT_THROUGH_A_LINK_AT_ITS_FILE })
    expect(await readFile(theirs, 'utf8')).toBe('theirs')
    expect((await exported({ id: 'ticket-line', format, path: `linked-${format}/beside` })).isError).toBe(false)
    expect((await readdir(folder)).sort()).toEqual([`beside.${ending}`, `linked.${ending}`])
  })

  it('answers at once and writes nothing where a pipe stands at the name of the file of the path', { timeout: 30_000 }, async () => {
    const pipe = path.join(workspace, 'piped', 'out.svg')
    await mkdir(path.dirname(pipe))
    execFileSync('mkfifo', [pipe])
    expect(await exportedAtAPipe({ id: 'ticket-line', format: 'svg', path: 'piped/out' }, pipe)).toEqual({ isError: true, text: EXPORT_ONLY_TO_A_PLAIN_FILE })
  })
})

describe.skipIf(process.platform === 'win32')('an export with no path is judged by the file that it writes, in `exports` of the workspace folder', () => {
  const exports = (): string => path.join(workspace, 'exports')
  /** What is exported with no path, in each kind of file, and the name of the file that it writes. */
  const UNASKED: [asked: Record<string, unknown>, file: string][] = [
    [{ id: 'ticket-line', format: 'md', what: 'factory' }, 'ticket-line-factory.md'],
    [{ id: 'ticket-line', format: 'md', what: 'factory', path: ' ' }, 'ticket-line-factory.md'],
    [{ id: 'ticket-line', format: 'svg' }, 'ticket-line.svg'],
    [{ id: 'ticket-line', format: 'json' }, `ticket-line.${EXPORT_FORMATS.json.extension}`],
  ]
  const REFUSED = { isError: true, text: EXPORT_NOT_THROUGH_A_LINK_AT_EXPORTS }

  afterEach(async () => {
    await rm(exports(), { recursive: true, force: true })
  })

  it('writes nothing where `exports` is a link to another folder, and that folder holds what it held', async () => {
    const other = path.join(root, 'other')
    await mkdir(other)
    await writeFile(path.join(other, 'keep.txt'), 'kept')
    await symlink(other, exports())
    for (const [asked, file] of UNASKED) expect(await exported(asked), file).toEqual(REFUSED)
    expect(await readdir(other)).toEqual(['keep.txt'])
  })

  it('writes nothing where `exports` is a link that leads nowhere, and nothing is made where it leads', async () => {
    await symlink(path.join(root, 'no-exports'), exports())
    for (const [asked, file] of UNASKED) expect(await exported(asked), file).toEqual(REFUSED)
    expect(existsSync(path.join(root, 'no-exports'))).toBe(false)
  })

  it('writes nothing where the file in `exports` is a link to a file, and that file is as it was', async () => {
    const theirs = path.join(root, 'theirs.txt')
    await writeFile(theirs, 'theirs')
    await mkdir(exports())
    for (const file of new Set(UNASKED.map(([, name]) => name))) await symlink(theirs, path.join(exports(), file))
    for (const [asked, file] of UNASKED) expect(await exported(asked), file).toEqual(REFUSED)
    expect(await readFile(theirs, 'utf8')).toBe('theirs')
  })

  it.each([UNASKED[0], UNASKED[2]])('answers at once and writes nothing where a pipe stands at the name of the file in `exports`: %j', { timeout: 30_000 }, async (asked, file) => {
    await mkdir(exports())
    execFileSync('mkfifo', [path.join(exports(), file)])
    expect(await exportedAtAPipe(asked, path.join(exports(), file))).toEqual({ isError: true, text: EXPORT_ONLY_TO_A_PLAIN_FILE })
  })

  it('writes a diagram called agents as exports/agents-document.md, and asks what to export where nothing was named', async () => {
    expect((await client.callTool({ name: 'create_diagram', arguments: { name: 'Agents' } })).isError).toBeFalsy()
    expect((await exported({ id: 'agents', format: 'md', what: 'document' })).isError).toBe(false)
    expect(await readdir(exports())).toEqual(['agents-document.md'])
    expect(await exported({ id: 'agents', format: 'md' })).toEqual({ isError: true, text: notExportedAs('diagram', 'md') })
  })
})
