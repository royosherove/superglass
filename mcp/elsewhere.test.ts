import { existsSync } from 'node:fs'
import { chmod, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { TECH } from '../src/name.mjs'
import { ArchClient } from '../cli/client'
import { exportReady, EXPORT_READY_MS } from '../server/testing/exportReady'
import { Backend } from './backend'
import type { Connection } from './backend'
import { createMcpServer, EXPORT_FOLDER_NOT_YOURS, EXPORT_NEEDS_WHOLE_PATH, IMPORT_NEEDS_WHOLE_PATH, importPath, writeAnew } from './server'

/**
 * An export where the workspace of the app's server is no folder on the computer of the MCP process: the app
 * runs on another computer, or the folder is gone. The system's temporary folder may be shared with other
 * accounts, so each case lays, in a temporary folder of this file's own, what another account could have laid
 * there beforehand.
 */

interface Answer {
  isError?: boolean
  content: Array<{ type: string; text?: string }>
}

type Call = (name: string, args?: Record<string, unknown>) => Promise<Answer & { text: string }>

/** The last name of the workspace's path, as the app's server says it: no folder of that name is on this computer. */
const ELSEWHERE = 'on-another-computer'

/** A folder of this file's own; in it the temporary folder that the MCP processes of a case see. */
let root: string
let temporary: string
let backend: Backend
/** The connection as it is: the workspace is a folder on this computer. */
let here: Connection
const closing: Array<() => Promise<void>> = []

/** One MCP process: a server of its own on the backend, and a client that calls its tools. */
async function mcpProcess(): Promise<Call> {
  const server = createMcpServer(backend, { launch: () => true })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  closing.push(async () => {
    await client.close()
    await server.close()
  })
  return async (name, args = {}) => {
    const result = (await client.callTool({ name, arguments: args })) as Answer
    return { ...result, text: result.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n') }
  }
}

/** The folder under a name that anybody can foretell, where another account could lay something beforehand. */
const foretold = (): string => path.join(temporary, TECH.temporary.written)

/** The folders that MCP processes made for their exports in the temporary folder. */
const madeForExports = async (): Promise<string[]> => (await readdir(temporary)).filter((name) => name.startsWith(`${TECH.temporary.written}-exports-`)).map((name) => path.join(temporary, name))

/** Names the temporary folder that the MCP processes see from here on. */
function temporaryFolderIs(folder: string): void {
  for (const variable of ['TMPDIR', 'TEMP', 'TMP']) vi.stubEnv(variable, folder)
}

/** Takes a folder out of the temporary folder, as a person or the system does while the process lives. */
const takenAway = (folder: string): Promise<void> => rename(folder, path.join(root, path.basename(folder)))

/** The folder for exports that an answer names: the one that holds its `exports/probe.svg`. */
const writtenUnder = (answer: { text: string }): string => /^Wrote (.+)[\\/]exports[\\/]probe\.svg \(svg, /.exec(answer.text)?.[1] ?? `no folder named in: ${answer.text}`

/** An owner that is never this user: what a disk that keeps no owners of its own names for every folder. */
const anotherOwner = (): number => (process.getuid?.() ?? 0) + 1

beforeAll(exportReady, EXPORT_READY_MS)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'mcp-elsewhere-'))
  temporary = path.join(root, 'temporary')
  await mkdir(temporary)
  backend = new Backend({ dir: path.join(root, 'workspace'), port: 0, env: {} })
  expect((await (await mcpProcess())('create_diagram', { name: 'Probe' })).isError).toBeFalsy()
  // From here on the app's server names a workspace that is no folder on this computer, as a server on another
  // computer does, and the temporary folder is this file's own.
  here = await backend.connect()
  vi.spyOn(backend, 'connect').mockResolvedValue({ ...here, workspace: path.join(root, ELSEWHERE) })
  temporaryFolderIs(temporary)
})

afterEach(async () => {
  for (const close of closing.splice(0)) await close()
  await rm(temporary, { recursive: true, force: true })
  await mkdir(temporary)
})

afterAll(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await backend.close()
  await rm(root, { recursive: true, force: true })
})

describe('an export where the workspace is no folder on this computer', () => {
  it('is written under a folder that the process made for itself, for this user alone, and the answer names the whole path; a folder that lay in the temporary folder beforehand, open to all, gets nothing', async () => {
    const laid = path.join(foretold(), 'exports')
    await mkdir(laid, { recursive: true })
    for (const folder of [foretold(), laid]) await chmod(folder, 0o777)
    await writeFile(path.join(laid, 'left-there.txt'), 'as it was')

    const call = await mcpProcess()
    const answer = await call('export_diagram', { id: 'probe', format: 'svg' })
    expect(answer.isError).toBeFalsy()
    const made = await madeForExports()
    expect(made).toHaveLength(1)
    const file = path.join(made[0], 'exports', 'probe.svg')
    expect(answer.text.startsWith(`Wrote ${file} (svg, `)).toBe(true)
    expect(await readFile(file, 'utf8')).toContain('<svg')
    expect(process.platform === 'win32' ? 0 : (await stat(made[0])).mode & 0o077).toBe(0)
    expect(await readdir(laid)).toEqual(['left-there.txt'])

    // The folder is kept for the life of the process: a later export goes into it, a relative path is taken
    // from it, and an export of the same name takes the earlier one's place.
    expect((await call('export_diagram', { id: 'probe', format: 'svg' })).isError).toBeFalsy()
    expect((await call('export_diagram', { id: 'probe', format: 'svg', path: 'kept/second' })).text.startsWith(`Wrote ${path.join(made[0], 'kept', 'second.svg')} (svg, `)).toBe(true)
    expect(await madeForExports()).toEqual(made)
  })

  it.skipIf(process.platform === 'win32')('follows no link that lay in the temporary folder beforehand: not `exports` laid as a link to another folder, and not the export’s own name laid as a link to another file, which is as it was', async () => {
    const anotherFolder = path.join(root, 'another-folder')
    const anotherFile = path.join(root, 'another-file.txt')
    await mkdir(anotherFolder)
    await writeFile(anotherFile, 'as it was')

    await mkdir(foretold())
    await symlink(anotherFolder, path.join(foretold(), 'exports'))
    expect((await (await mcpProcess())('export_diagram', { id: 'probe', format: 'svg' })).isError).toBeFalsy()
    expect(await readdir(anotherFolder)).toEqual([])

    await rm(path.join(foretold(), 'exports'))
    await mkdir(path.join(foretold(), 'exports'))
    await symlink(anotherFile, path.join(foretold(), 'exports', 'probe.svg'))
    expect((await (await mcpProcess())('export_diagram', { id: 'probe', format: 'svg' })).isError).toBeFalsy()
    expect(await readFile(anotherFile, 'utf8')).toBe('as it was')
  })

  it.skipIf(process.platform === 'win32')('makes its file anew: a link that stands at the file’s name in the process’s own folder gives way, and the file that it led to is as it was', async () => {
    const call = await mcpProcess()
    expect((await call('export_diagram', { id: 'probe', format: 'svg' })).isError).toBeFalsy()
    const made = await madeForExports()
    expect(made).toHaveLength(1)
    const file = path.join(made[0], 'exports', 'probe.svg')
    const anotherFile = path.join(root, 'kept-file.txt')
    await writeFile(anotherFile, 'as it was')
    await rm(file)
    await symlink(anotherFile, file)

    expect((await call('export_diagram', { id: 'probe', format: 'svg' })).isError).toBeFalsy()
    expect(await readFile(anotherFile, 'utf8')).toBe('as it was')
    expect((await lstat(file)).isSymbolicLink()).toBe(false)
    expect(await readFile(file, 'utf8')).toContain('<svg')
  })

  it('refuses a relative path that leads out of the process’s own folder with one sentence that asks for the whole path, before it makes that folder: the temporary folder holds nothing; a whole path is written as before', async () => {
    const call = await mcpProcess()
    for (const leaves of ['../probe', '..', '.', './', 'kept/../../probe.svg']) {
      const answer = await call('export_diagram', { id: 'probe', format: 'svg', path: leaves })
      expect(answer.isError, leaves).toBe(true)
      expect(answer.text, leaves).toBe(EXPORT_NEEDS_WHOLE_PATH)
    }
    expect(await readdir(temporary)).toEqual([])

    const whole = path.join(root, 'named-whole', 'probe.svg')
    expect((await call('export_diagram', { id: 'probe', format: 'svg', path: whole })).text.startsWith(`Wrote ${whole} (svg, `)).toBe(true)
    expect(await readFile(whole, 'utf8')).toContain('<svg')
    expect(await readdir(temporary)).toEqual([])
  })

  it.each([
    ['by the workspace’s own name', (): string => `../${ELSEWHERE}/probe`],
    ['by the workspace’s whole path behind many `../`', (): string => path.join('../'.repeat(40), path.relative(path.parse(root).root, path.join(root, ELSEWHERE, 'probe')))],
  ])('refuses a relative path that leaves the process’s own folder and comes in again %s: nothing is written, and the temporary folder holds nothing', async (_how, comesInAgain) => {
    try {
      const answer = await (await mcpProcess())('export_diagram', { id: 'probe', format: 'svg', path: comesInAgain() })
      expect(answer.isError).toBe(true)
      expect(answer.text).toBe(EXPORT_NEEDS_WHOLE_PATH)
      expect(await readdir(temporary)).toEqual([])
      expect(existsSync(path.join(root, ELSEWHERE))).toBe(false)
    } finally {
      // A folder made at the workspace's path would turn every later case of this file: there the workspace must stay no folder on this computer.
      await rm(path.join(root, ELSEWHERE), { recursive: true, force: true })
    }
  })

  it('writes nothing into a folder of the workspace’s name that lay in the temporary folder beforehand, open to all: a relative path that comes in by that name is refused', async () => {
    const laid = path.join(temporary, ELSEWHERE)
    await mkdir(laid)
    await chmod(laid, 0o777)
    await writeFile(path.join(laid, 'left-there.txt'), 'as it was')

    const answer = await (await mcpProcess())('export_diagram', { id: 'probe', format: 'svg', path: `../${ELSEWHERE}/probe` })
    expect(answer.text).toBe(EXPORT_NEEDS_WHOLE_PATH)
    expect(await readdir(laid)).toEqual(['left-there.txt'])
  })

  it.skipIf(process.platform === 'win32')('follows no link that lay on the way of a relative path that comes in by the workspace’s name: the file in the folder behind the link is as it was', async () => {
    const behindTheLink = path.join(root, 'behind-a-link-on-the-way')
    await mkdir(behindTheLink)
    await writeFile(path.join(behindTheLink, 'probe.svg'), 'as it was')
    await mkdir(path.join(temporary, ELSEWHERE))
    await symlink(behindTheLink, path.join(temporary, ELSEWHERE, 'in'))

    const answer = await (await mcpProcess())('export_diagram', { id: 'probe', format: 'svg', path: `../${ELSEWHERE}/in/probe` })
    expect(answer.text).toBe(EXPORT_NEEDS_WHOLE_PATH)
    expect(await readFile(path.join(behindTheLink, 'probe.svg'), 'utf8')).toBe('as it was')
  })

  it('judges a relative path against the folder that it writes under: a path that comes in again by the name of the process’s own folder is written there, and is refused once that folder was taken away', async () => {
    const call = await mcpProcess()
    expect((await call('export_diagram', { id: 'probe', format: 'svg' })).isError).toBeFalsy()
    const [earlier] = await madeForExports()
    const comesInAgain = `../${path.basename(earlier)}/again`
    expect((await call('export_diagram', { id: 'probe', format: 'svg', path: comesInAgain })).text.startsWith(`Wrote ${path.join(earlier, 'again.svg')} (svg, `)).toBe(true)
    await takenAway(earlier)

    expect((await call('export_diagram', { id: 'probe', format: 'svg', path: comesInAgain })).text).toBe(EXPORT_NEEDS_WHOLE_PATH)
    expect(existsSync(earlier)).toBe(false)
  })

  it('names the whole path in its answer where the temporary folder is named by a relative path', async () => {
    temporaryFolderIs(path.relative(process.cwd(), temporary))
    try {
      const answer = await (await mcpProcess())('export_diagram', { id: 'probe', format: 'svg' })
      const made = await madeForExports()
      expect(made).toHaveLength(1)
      expect(answer.text.startsWith(`Wrote ${path.join(made[0], 'exports', 'probe.svg')} (svg, `)).toBe(true)
    } finally {
      temporaryFolderIs(temporary)
    }
  })

  it.each([
    ['between two exports', (takeAway: () => Promise<void>): Promise<void> => takeAway()],
    [
      'while the second export was drawn',
      async (takeAway: () => Promise<void>): Promise<void> => {
        const draw = ArchClient.prototype.export
        vi.spyOn(ArchClient.prototype, 'export').mockImplementationOnce(async function (this: ArchClient, ...asked) {
          await takeAway()
          return draw.apply(this, asked)
        })
      },
    ],
  ])('makes a new folder for itself, for this user alone, where its own was taken away %s, and makes nothing at the earlier folder’s name', async (_when, takeAwayThen) => {
    const call = await mcpProcess()
    expect((await call('export_diagram', { id: 'probe', format: 'svg' })).isError).toBeFalsy()
    const [earlier] = await madeForExports()
    await takeAwayThen(() => takenAway(earlier))

    const answer = await call('export_diagram', { id: 'probe', format: 'svg' })
    const made = await madeForExports()
    expect(made).toHaveLength(1)
    expect(made[0]).not.toBe(earlier)
    expect(answer.text.startsWith(`Wrote ${path.join(made[0], 'exports', 'probe.svg')} (svg, `)).toBe(true)
    expect(process.platform === 'win32' ? 0 : (await stat(made[0])).mode & 0o077).toBe(0)
  })

  it.skipIf(process.platform === 'win32').each([
    ['as a folder open to all', (exports: string): Promise<void> => mkdir(exports).then(() => chmod(exports, 0o777))],
    ['with `exports` in it as a link to another folder', (exports: string): Promise<void> => mkdir(path.join(root, 'behind-exports-laid-again')).then(() => symlink(path.join(root, 'behind-exports-laid-again'), exports))],
  ])('writes nothing at the earlier folder’s name where that was laid again %s after the folder was taken away', async (_how, layExports) => {
    const call = await mcpProcess()
    expect((await call('export_diagram', { id: 'probe', format: 'svg' })).isError).toBeFalsy()
    const [earlier] = await madeForExports()
    await takenAway(earlier)
    await mkdir(earlier)
    await chmod(earlier, 0o777)
    await layExports(path.join(earlier, 'exports'))

    expect((await call('export_diagram', { id: 'probe', format: 'svg' })).isError).toBeFalsy()
    expect(await readdir(path.join(earlier, 'exports'))).toEqual([])
  })

  it('makes the folders between the process’s own folder and a file one by one, and never that folder itself: where it is gone the writing fails, and nothing is made at its name', async () => {
    const gone = path.join(temporary, 'gone')
    await expect(writeAnew(gone, path.join(gone, 'exports', 'probe.svg'), new Uint8Array())).rejects.toThrow('ENOENT')
    await expect(writeAnew(gone, path.join(gone, 'probe.svg'), new Uint8Array())).rejects.toThrow('ENOENT')
    expect(await readdir(temporary)).toEqual([])
  })

  it('makes its folder at the next export where it could not be made at the first', async () => {
    const call = await mcpProcess()
    const missing = path.join(temporary, 'not-there-yet')
    temporaryFolderIs(missing)
    try {
      expect((await call('export_diagram', { id: 'probe', format: 'svg' })).isError).toBe(true)
      await mkdir(missing)
      expect((await call('export_diagram', { id: 'probe', format: 'svg' })).isError).toBeFalsy()
      expect((await readdir(missing)).map((name) => name.slice(0, -6))).toEqual([`${TECH.temporary.written}-exports-`])
    } finally {
      temporaryFolderIs(temporary)
    }
  })

  it.skipIf(process.platform === 'win32')('takes no folder behind a link: where its own folder was taken away and the name was laid again as a link to another folder of this user’s alone, it makes a new folder, and nothing is written behind the link', async () => {
    const call = await mcpProcess()
    expect((await call('export_diagram', { id: 'probe', format: 'svg' })).isError).toBeFalsy()
    const [earlier] = await madeForExports()
    await takenAway(earlier)
    const behind = await mkdtemp(path.join(root, 'behind-the-earlier-name-'))
    await symlink(behind, earlier)

    const answer = await call('export_diagram', { id: 'probe', format: 'svg' })
    const fresh = (await madeForExports()).filter((folder) => folder !== earlier)
    expect(fresh).toHaveLength(1)
    expect(answer.text.startsWith(`Wrote ${path.join(fresh[0], 'exports', 'probe.svg')} (svg, `)).toBe(true)
    expect(await readdir(behind)).toEqual([])
  })

  it.skipIf(process.platform === 'win32')('makes a new folder where its own has been given a right for the group alone (mode 750), and leaves that one as it is', async () => {
    const call = await mcpProcess()
    expect((await call('export_diagram', { id: 'probe', format: 'svg' })).isError).toBeFalsy()
    const [earlier] = await madeForExports()
    await chmod(earlier, 0o750)

    const answer = await call('export_diagram', { id: 'probe', format: 'svg', path: 'second' })
    const fresh = (await madeForExports()).filter((folder) => folder !== earlier)
    expect(fresh).toHaveLength(1)
    expect(answer.text.startsWith(`Wrote ${path.join(fresh[0], 'second.svg')} (svg, `)).toBe(true)
    expect((await stat(fresh[0])).mode & 0o077).toBe(0)
    expect(await readdir(earlier)).toEqual(['exports'])
  })

  it('keeps twenty exports that are asked for at once in one folder: the temporary folder holds that folder alone, and each of the twenty files is in it', async () => {
    const call = await mcpProcess()
    const names = Array.from({ length: 20 }, (_, n) => `at-once-${n}`)
    const answers = await Promise.all(names.map((name) => call('export_diagram', { id: 'probe', format: 'svg', path: `together/${name}` })))
    expect(answers.filter((answer) => answer.isError)).toEqual([])
    const made = await madeForExports()
    expect(made).toHaveLength(1)
    expect(await readdir(temporary)).toEqual([path.basename(made[0])])
    expect((await readdir(path.join(made[0], 'together'))).sort()).toEqual(names.map((name) => `${name}.svg`).sort())
  })

  it.skipIf(process.platform === 'win32')('makes a new folder for each export on a disk that names another owner for every folder, and writes the export into it', async () => {
    const owner = vi.spyOn(process, 'getuid').mockReturnValue(anotherOwner())
    try {
      const call = await mcpProcess()
      const first = writtenUnder(await call('export_diagram', { id: 'probe', format: 'svg' }))
      const second = writtenUnder(await call('export_diagram', { id: 'probe', format: 'svg' }))
      expect(second).not.toBe(first)
      for (const folder of [first, second]) expect(await readFile(path.join(folder, 'exports', 'probe.svg'), 'utf8')).toContain('<svg')
    } finally {
      owner.mockRestore()
    }
  })

  it.skipIf(process.platform === 'win32').each([
    ['an export with no path goes into a new folder', (): Record<string, string> => ({}), (answer: { text: string }, laid: string): void => expect(writtenUnder(answer)).not.toBe(laid)],
    [
      'an export by a whole path into the laid folder is refused with one sentence',
      (laid: string): Record<string, string> => ({ path: path.join(laid, 'exports', 'probe.svg') }),
      (answer: { text: string }): void => expect(answer.text).toBe(EXPORT_FOLDER_NOT_YOURS),
    ],
  ])('enters no folder that was laid at its earlier folder’s name on such a disk, open to all and with `exports` in it a link to another folder: %s, and the file behind the link is as it was', async (_what, asked, holds) => {
    const owner = vi.spyOn(process, 'getuid').mockReturnValue(anotherOwner())
    try {
      const call = await mcpProcess()
      const earlier = writtenUnder(await call('export_diagram', { id: 'probe', format: 'svg' }))
      await takenAway(earlier)
      const behind = await mkdtemp(path.join(root, 'behind-'))
      const kept = path.join(behind, 'probe.svg')
      await writeFile(kept, 'as it was')
      const before = await readFile(kept)
      await mkdir(earlier)
      await chmod(earlier, 0o777)
      await symlink(behind, path.join(earlier, 'exports'))

      holds(await call('export_diagram', { id: 'probe', format: 'svg', ...asked(earlier) }), earlier)
      expect((await readFile(kept)).equals(before)).toBe(true)
      expect(await readdir(behind)).toEqual(['probe.svg'])
    } finally {
      owner.mockRestore()
    }
  })

  it.skipIf(process.platform === 'win32')('enters no folder that was laid open to all at its own folder’s name after one look at its own folder failed: where the system named another owner once, the next export goes into a new folder, and the laid one holds nothing', async () => {
    const owner = vi.spyOn(process, 'getuid').mockReturnValueOnce(anotherOwner())
    try {
      const call = await mcpProcess()
      const earlier = writtenUnder(await call('export_diagram', { id: 'probe', format: 'svg' }))
      await takenAway(earlier)
      await mkdir(earlier)
      await chmod(earlier, 0o777)

      expect(writtenUnder(await call('export_diagram', { id: 'probe', format: 'svg' }))).not.toBe(earlier)
      expect(await readdir(earlier)).toEqual([])
    } finally {
      owner.mockRestore()
    }
  })

  it('refuses a relative path that leads out with the same sentence where the temporary folder is no folder, so that the process can make no folder of its own', async () => {
    const call = await mcpProcess()
    temporaryFolderIs(path.join(temporary, 'not-there'))
    try {
      for (const leaves of ['../probe', '..', 'kept/../../probe.svg']) expect((await call('export_diagram', { id: 'probe', format: 'svg', path: leaves })).text, leaves).toBe(EXPORT_NEEDS_WHOLE_PATH)
    } finally {
      temporaryFolderIs(temporary)
    }
    expect(await readdir(temporary)).toEqual([])
  })

  it('takes a path of 4,000 letters at the most: a longer one is refused by the tool’s own bound, and nothing is made', async () => {
    const answer = await (await mcpProcess())('export_diagram', { id: 'probe', format: 'svg', path: `${'a/'.repeat(2000)}x` })
    expect(answer.isError).toBe(true)
    expect(answer.text).toContain('Input validation error')
    expect(await readdir(temporary)).toEqual([])
  })

  it.skipIf(process.platform === 'win32').each([
    ['the whole path is', `${'a/'.repeat(1950)}x`],
    ['one name in it is', `a/b/${'n'.repeat(300)}/x`],
  ])('leaves no folder behind where %s too long for the system: the answer names the system’s refusal, and the process’s own folder holds nothing', async (_what, tooLong) => {
    // The temporary folder's own name is long, so that the whole path is too long wherever this file runs.
    const long = path.join(temporary, 'l'.repeat(250))
    await mkdir(long)
    temporaryFolderIs(long)
    try {
      const answer = await (await mcpProcess())('export_diagram', { id: 'probe', format: 'svg', path: tooLong })
      expect(answer.isError).toBe(true)
      expect(answer.text).toContain('ENAMETOOLONG')
      const [own] = await readdir(long)
      expect(await readdir(path.join(long, own))).toEqual([])
    } finally {
      temporaryFolderIs(temporary)
    }
  })

  it.skipIf(process.platform === 'win32')('asks the system whether a name in the path is too long for it before the export is drawn: the answer names the system’s refusal, and nothing is drawn', async () => {
    const drawn = vi.spyOn(ArchClient.prototype, 'export')
    drawn.mockClear()
    const answer = await (await mcpProcess())('export_diagram', { id: 'probe', format: 'svg', path: `a/b/${'n'.repeat(300)}/x` })
    expect(answer.text).toContain('ENAMETOOLONG')
    expect(drawn).not.toHaveBeenCalled()
  })

  it.skipIf(process.platform === 'win32')('takes a workspace whose path is not whole on this computer, as a Windows path is here, for one that is not on this computer: a folder of that name in the folder that the process was started in gets no export, through a link in it neither, and a relative path of an import is refused', async () => {
    const said = 'C:\\Users\\ada\\diagrams'
    const startedIn = await mkdtemp(path.join(root, 'started-in-'))
    const behind = await mkdtemp(path.join(root, 'behind-'))
    await mkdir(path.join(startedIn, said))
    await symlink(behind, path.join(startedIn, said, 'exports'))
    await writeFile(path.join(startedIn, said, 'trace.json'), '{}')
    const before = process.cwd()
    process.chdir(startedIn)
    try {
      vi.mocked(backend.connect).mockResolvedValueOnce({ ...here, workspace: said })
      const answer = await (await mcpProcess())('export_diagram', { id: 'probe', format: 'svg' })
      const made = await madeForExports()
      expect(made).toHaveLength(1)
      expect(answer.text.startsWith(`Wrote ${path.join(made[0], 'exports', 'probe.svg')} (svg, `)).toBe(true)
      expect(await readdir(behind)).toEqual([])
      expect(() => importPath(said, 'trace.json')).toThrow(IMPORT_NEEDS_WHOLE_PATH)
    } finally {
      process.chdir(before)
    }
  })

  it('is said in docs/mcp.md with both refusals in the tool’s own words', async () => {
    const page = (await readFile(new URL('../docs/mcp.md', import.meta.url), 'utf8')).replace(/\s+/g, ' ')
    for (const sentence of [EXPORT_NEEDS_WHOLE_PATH, IMPORT_NEEDS_WHOLE_PATH]) expect(page).toContain(`("${sentence}")`)
  })

  it('is said in docs/mcp.md with the refusal of a whole path into a folder of the MCP server’s that is gone or is not this user’s alone, in the tool’s own words', async () => {
    const page = (await readFile(new URL('../docs/mcp.md', import.meta.url), 'utf8')).replace(/\s+/g, ' ')
    expect(page).toContain(`("${EXPORT_FOLDER_NOT_YOURS}")`)
  })

  it('makes no folder in the temporary folder where the workspace is a folder on this computer: the export goes into the workspace, as before', async () => {
    vi.mocked(backend.connect).mockResolvedValueOnce(here)
    const answer = await (await mcpProcess())('export_diagram', { id: 'probe', format: 'svg' })
    expect(answer.text.startsWith(`Wrote ${path.join(here.workspace, 'exports', 'probe.svg')} (svg, `)).toBe(true)
    expect(await readdir(temporary)).toEqual([])
  })
})

describe.each([
  ['is no folder on this computer', false],
  ['is a folder on this computer', true],
])('an export by a whole path that leads into a folder named as an MCP server names its exports’ folder, in the temporary folder, where the workspace %s', (_where, local) => {
  /** The folder that an earlier MCP process made for its exports, and the whole path of a file in it, as that process’s answer named one. */
  async function earlierExport(): Promise<{ folder: string; file: string }> {
    expect((await (await mcpProcess())('export_diagram', { id: 'probe', format: 'svg' })).isError).toBeFalsy()
    const [folder] = await madeForExports()
    return { folder, file: path.join(folder, 'exports', 'again.svg') }
  }

  /** A later MCP process exports to that path; its workspace is this block’s. */
  async function exportedLater(file: string): Promise<Answer & { text: string }> {
    const call = await mcpProcess()
    if (local) vi.mocked(backend.connect).mockResolvedValueOnce(here)
    return call('export_diagram', { id: 'probe', format: 'svg', path: file })
  }

  it('is written while that folder stands and is this user’s alone, also by a process that did not make it, and no other folder is made', async () => {
    const { folder, file } = await earlierExport()
    const answer = await exportedLater(file)
    expect(answer.text.startsWith(`Wrote ${file} (svg, `)).toBe(true)
    expect(await readFile(file, 'utf8')).toContain('<svg')
    expect(await madeForExports()).toEqual([folder])
  })

  it('is refused with one sentence where that folder is gone, and nothing is made at its name', async () => {
    const { folder, file } = await earlierExport()
    await takenAway(folder)
    const answer = await exportedLater(file)
    expect(answer.isError).toBe(true)
    expect(answer.text).toBe(EXPORT_FOLDER_NOT_YOURS)
    expect(await readdir(temporary)).toEqual([])
  })

  it.skipIf(process.platform === 'win32').each([
    ['as a folder open to all, with `exports` in it a link to another folder', (name: string, behind: string): Promise<void> => mkdir(name).then(() => chmod(name, 0o777)).then(() => symlink(behind, path.join(name, 'exports')))],
    ['as a link to another folder of this user’s alone', (name: string, behind: string): Promise<void> => symlink(behind, name)],
    ['as a folder that its group may read (mode 750)', (name: string): Promise<void> => mkdir(name).then(() => chmod(name, 0o750))],
  ])('is refused with the same sentence where its name was laid again %s: nothing is written there, and the files behind a link are as they were', async (_how, layAgain) => {
    const { folder, file } = await earlierExport()
    await takenAway(folder)
    // What a link would lead to: a folder of this user's alone that holds files of the export's own name.
    const behind = await mkdtemp(path.join(root, 'behind-'))
    await mkdir(path.join(behind, 'exports'))
    const kept = [path.join(behind, 'again.svg'), path.join(behind, 'exports', 'again.svg')]
    for (const one of kept) await writeFile(one, 'as it was')
    await layAgain(folder, behind)

    const answer = await exportedLater(file)
    expect(answer.isError).toBe(true)
    expect(answer.text).toBe(EXPORT_FOLDER_NOT_YOURS)
    for (const one of kept) expect(await readFile(one, 'utf8')).toBe('as it was')
    expect(await readdir(behind)).toEqual(['again.svg', 'exports'])
    expect(await readdir(temporary)).toEqual([path.basename(folder)])
  })

  it.skipIf(process.platform === 'win32')('knows the temporary folder through a link: the path is judged the same where it names the temporary folder by a link to it, and where the temporary folder is itself named by a link', async () => {
    const link = path.join(root, 'a-link-to-the-temporary-folder')
    await symlink(temporary, link)
    try {
      const { folder, file } = await earlierExport()
      await takenAway(folder)
      expect((await exportedLater(path.join(link, path.relative(temporary, file)))).text).toBe(EXPORT_FOLDER_NOT_YOURS)
      temporaryFolderIs(link)
      expect((await exportedLater(file)).text).toBe(EXPORT_FOLDER_NOT_YOURS)
      expect(await readdir(temporary)).toEqual([])
    } finally {
      temporaryFolderIs(temporary)
      await rm(link)
    }
  })
})
