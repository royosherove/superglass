import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, open, readFile, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { IMPORT_WORDS } from '../src/api/traces'
import { DRAWIO_LIMITS } from '../src/drawio/limits'
import { arrow, box, drawn } from '../src/drawio/testing/file'
import { notChangedSays, readSays, refusedSays } from '../src/drawio/words'
import { sayTooLarge, TRACE_LIMITS } from '../src/factory/traces'
import { Backend } from './backend'
import { bytesWithin, createMcpServer, FROM_DRAWIO, importSource, PAST_BOUND } from './server'

/**
 * A file that a tool was given a path to is read within its bound: `bytesWithin` by itself, and through the two
 * tools that read such a file (`run_scenario` with "import", `create_diagram` with "fromDrawio"). The rows hold
 * how a file was read: how many bytes came from it, that it was never asked for whole by its path, and that it
 * was closed. Every file is written by its row; a file of many megabytes holds none of them on the disk.
 */

/** What the rows hold of the disk, by the whole path of a file. */
const disk = vi.hoisted(() => ({
  /** The size that the system is made to say of a file, at its path and of the open file alike, whatever it holds. */
  says: new Map<string, number>(),
  /** The bytes that came from a file through a handle of it. */
  came: new Map<string, number>(),
  /** The files that were asked for whole by their path. */
  whole: new Set<string>(),
  /** The handles of a file that are open. */
  handles: new Map<string, number>(),
  /** The most bytes that a row lets come from a file: past it a read fails, and so does asking for the file whole. */
  ceiling: new Map<string, number>(),
}))

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>()
  type Asked = (...all: unknown[]) => Promise<unknown>
  /** What the system found, with the size that the row makes it say: as a number or as a whole number of any length, as it was asked. */
  const withSizeSaid = (found: { size: number | bigint }, where: string): object => {
    const size = disk.says.get(where)
    return size === undefined ? found : Object.assign(Object.create(Object.getPrototypeOf(found) as object) as object, found, { size: typeof found.size === 'bigint' ? BigInt(size) : size })
  }
  const stat: Asked = async (where, ...rest) => withSizeSaid((await (real.stat as Asked)(where, ...rest)) as { size: number }, String(where))
  const readFile: Asked = async (where, ...rest) => {
    if (typeof where === 'string') {
      disk.whole.add(where)
      if (disk.ceiling.has(where)) throw new Error('This row lets nobody ask for this file whole.')
    }
    return (real.readFile as Asked)(where, ...rest)
  }
  const open: Asked = async (where, ...rest) => {
    const handle = (await (real.open as Asked)(where, ...rest)) as { read: Asked; close: Asked; stat: Asked }
    const [file, read, close, asked] = [String(where), handle.read.bind(handle), handle.close.bind(handle), handle.stat.bind(handle)]
    handle.stat = async (...all) => withSizeSaid((await asked(...all)) as { size: number | bigint }, file)
    const count = (held: Map<string, number>, more: number): void => void held.set(file, (held.get(file) ?? 0) + more)
    count(disk.handles, 1)
    handle.read = async (...all) => {
      if ((disk.came.get(file) ?? 0) > (disk.ceiling.get(file) ?? Number.POSITIVE_INFINITY)) throw new Error('This row lets no more come from this file.')
      const got = (await read(...all)) as { bytesRead: number }
      count(disk.came, got.bytesRead)
      return got
    }
    handle.close = async () => {
      count(disk.handles, -1)
      return close()
    }
    return handle
  }
  const stood = { ...real, stat, readFile, open }
  return { ...stood, default: stood }
})

let dir: string
let running: RunningServer
let backend: Backend
let server: McpServer
let client: Client

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

async function call(name: string, args: Record<string, unknown> = {}): Promise<Answer & { text: string }> {
  const result = (await client.callTool({ name, arguments: args })) as Answer
  return { ...result, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
}

/** Writes a file into the workspace of the rows and returns its whole path. */
async function written(name: string, holds: string | Uint8Array): Promise<string> {
  const where = path.join(dir, name)
  await mkdir(path.dirname(where), { recursive: true })
  await writeFile(where, holds)
  return where
}

/** What a tool says where it refuses, and the workspace holds what it held. */
async function refusal(tool: string, args: Record<string, unknown>): Promise<string> {
  const before = (await call('list_diagrams')).text
  const answer = await call(tool, args)
  expect(answer.isError, answer.text).toBe(true)
  expect((await call('list_diagrams')).text).toBe(before)
  return answer.text
}

/** How a file was read since the row last forgot it: the bytes that came through a handle, whether it was asked for whole, the handles still open. */
const readOf = (file: string): { came: number; whole: boolean; open: number } => ({ came: disk.came.get(file) ?? 0, whole: disk.whole.has(file), open: disk.handles.get(file) ?? 0 })
const forget = (file: string): void => {
  disk.came.delete(file)
  disk.whole.delete(file)
}

const TWO_BOXES = drawn(box('a', 'Alpha', 0, 0), box('b', 'Beta', 200, 0, 'rounded=1;'), arrow('e', 'a', 'b'))
const sample = (): Promise<string> => readFile(new URL('../src/factory/traces/fixtures/agent-3-model-2-tool.otlp.json', import.meta.url), 'utf8')

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-mcp-within-'))
  running = await startServer({ dir, port: 0, appDir: path.join(dir, 'no-app') })
  backend = new Backend({ server: running.url, env: {} })
  server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'arch3d-test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  expect((await call('create_diagram', { name: 'Desk', ops: [{ op: 'addShape', concept: 'ephemeral-agent', label: 'Support agent' }] })).isError).toBeFalsy()
})

afterAll(async () => {
  await client.close()
  await server.close()
  await backend.close()
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

describe('bytesWithin: the bytes of an open file, read no further than a bound', () => {
  /** `bytesWithin` of the file at a path, which the row opens and closes as a door does. */
  async function withinAt(file: string, most: number): Promise<Buffer | typeof PAST_BOUND> {
    const handle = await open(file)
    try {
      return await bytesWithin(handle, most)
    } finally {
      await handle.close()
    }
  }

  it('a file of ten bytes more than the bound: it says that the file is past its bound and has read the bound and one byte', async () => {
    for (const most of [0, 5, 64 * 1024, 200_000]) {
      const file = await written(`over/${most}.bin`, Buffer.alloc(most + 10, 0x61))
      expect(await withinAt(file, most), String(most)).toBe(PAST_BOUND)
      expect(readOf(file), String(most)).toEqual({ came: most + 1, whole: false, open: 0 })
    }
  })

  it('a file under its bound, one at its bound and an empty one: the bytes as they are, each read once', async () => {
    const holds = Buffer.from(Array.from({ length: 150_000 }, (_, at) => at % 251))
    const file = await written('within/bytes.bin', holds)
    for (const most of [holds.length, holds.length + 1, 10_000_000]) {
      forget(file)
      const bytes = await withinAt(file, most)
      expect(bytes !== PAST_BOUND && bytes.equals(holds), String(most)).toBe(true)
      expect(readOf(file), String(most)).toEqual({ came: holds.length, whole: false, open: 0 })
    }
    const empty = await written('within/empty.bin', '')
    for (const most of [0, 10]) expect(await withinAt(empty, most)).toEqual(Buffer.alloc(0))
    expect(readOf(empty)).toEqual({ came: 0, whole: false, open: 0 })
  })

  it('a folder that was opened: it fails where the system refuses the read', async () => {
    await expect(withinAt(path.join(dir, 'within'), 10)).rejects.toThrow()
    expect(readOf(path.join(dir, 'within')).open).toBe(0)
  })
})

describe('create_diagram with "fromDrawio": the file is read within the bound of a draw.io file', () => {
  const most = DRAWIO_LIMITS.fileBytes
  const tooLarge = refusedSays('less.drawio', { kind: 'tooLarge' }, 'made')

  it('a file that says more than the bound is refused unread; one that says less than it holds is read to the bound and one byte, and refused in the same sentence; nothing is made', async () => {
    const file = await written('says/less.drawio', TWO_BOXES)
    await truncate(file, most + 10)
    expect(await refusal('create_diagram', { name: 'Says more', fromDrawio: { path: 'says/less.drawio' } })).toBe(tooLarge)
    expect(readOf(file)).toEqual({ came: 0, whole: false, open: 0 })
    for (const said of [0, TWO_BOXES.length]) {
      disk.says.set(file, said)
      forget(file)
      expect(await refusal('create_diagram', { name: 'Says less', fromDrawio: { path: 'says/less.drawio' } }), String(said)).toBe(tooLarge)
      expect(readOf(file), String(said)).toEqual({ came: most + 1, whole: false, open: 0 })
    }
    await rm(file)
  })

  it('a drawing within the bound whose size is said as 0 is read whole, and makes what it makes with its size said truly', async () => {
    const file = await written('says/none.drawio', TWO_BOXES)
    disk.says.set(file, 0)
    const answer = await call('create_diagram', { name: 'Says none', fromDrawio: { path: 'says/none.drawio' } })
    expect(answer.isError, answer.text).toBeFalsy()
    expect(answer.text.split('\n').slice(3)).toEqual([readSays('none.drawio', { pages: 1, shapes: 2, connectors: 1 }), notChangedSays('none.drawio')])
    expect(readOf(file)).toEqual({ came: TWO_BOXES.length, whole: false, open: 0 })
  })
})

describe('run_scenario with "import" by a path: the file is read within the bound of a trace', () => {
  const most = TRACE_LIMITS.text

  it('a file that says more than the bound is refused unread; one that says less than it holds is read to the bound and one byte, and refused in the same sentence', async () => {
    const file = await written('says/less.json', await sample())
    await truncate(file, most + 10)
    expect(await refusal('run_scenario', { id: 'desk', import: { path: 'says/less.json' } })).toBe(sayTooLarge())
    expect(readOf(file)).toEqual({ came: 0, whole: false, open: 0 })
    for (const said of [0, 100]) {
      disk.says.set(file, said)
      forget(file)
      expect(await refusal('run_scenario', { id: 'desk', import: { path: 'says/less.json' } }), String(said)).toBe(sayTooLarge())
      expect(readOf(file), String(said)).toEqual({ came: most + 1, whole: false, open: 0 })
    }
    await rm(file)
  })

  it('a trace within the bound whose size is said as 0 is read whole: the answer of the same file with its size said truly', async () => {
    const text = await sample()
    const file = await written('says/run.json', text)
    const truly = await call('run_scenario', { id: 'desk', import: { path: 'says/run.json' } })
    expect(truly.isError, truly.text).toBeFalsy()
    expect(truly.text).toContain('read from run.json. Nothing here is simulated.')
    disk.says.set(file, 0)
    forget(file)
    expect((await call('run_scenario', { id: 'desk', import: { path: 'says/run.json' } })).text).toBe(truly.text)
    expect(readOf(file)).toEqual({ came: Buffer.byteLength(text), whole: false, open: 0 })
  })

  it('the text of a file is what its bytes say as UTF-8, to the letter: a byte-order mark, letters of several bytes over many reads, bytes that are no letter', async () => {
    const letters = [0xfeff, 0xe9, 0x20ac, 0x1f600, 0x0a].map((point) => String.fromCodePoint(point)).join('')
    const holds = Buffer.concat([Buffer.from(letters.repeat(30_000)), Buffer.from([0xff, 0xc3, 0x28, 0x00]), Buffer.from(letters)])
    const file = await written('says/letters.json', holds)
    const read = await importSource(dir, { path: 'says/letters.json' })
    expect(read.name).toBe('letters.json')
    expect(read.text === holds.toString('utf8')).toBe(true)
    expect(readOf(file)).toEqual({ came: holds.length, whole: false, open: 0 })
    expect(read.text === (await readFile(file, 'utf8'))).toBe(true)
  })
})

describe('a file whose size the system says as 0, through each tool', () => {
  const PAGEMAP = '/proc/self/pagemap'

  it.skipIf(!existsSync(PAGEMAP))(`on Linux alone, where ${PAGEMAP} is there (skipped elsewhere): a link to it under the name of a drawing or of a trace is refused by the ending of the file that it leads to, and that file is never opened`, async () => {
    const tools = [
      { tool: 'create_diagram', name: 'x.drawio', ending: FROM_DRAWIO.ending, args: { name: 'Linked', fromDrawio: { path: 'linked/x.drawio' } } },
      { tool: 'run_scenario', name: 'x.json', ending: IMPORT_WORDS.ending, args: { id: 'desk', import: { path: 'linked/x.json' } } },
    ]
    await mkdir(path.join(dir, 'linked'), { recursive: true })
    for (const { tool, name, ending, args } of tools) {
      const link = path.join(dir, 'linked', name)
      await symlink(PAGEMAP, link)
      expect(await refusal(tool, args), name).toBe(ending)
      expect(readOf(link), name).toEqual({ came: 0, whole: false, open: 0 })
    }
    expect([...disk.handles.keys()].filter((file) => file.endsWith('/pagemap'))).toEqual([])
  })
})
