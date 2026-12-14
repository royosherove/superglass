import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `superglass export <diagram> --what open-factory --dry-run`: the files that a drawing keeps of the factory
 * folder that it was made from. Nothing is written.
 */

const FIXTURES = fileURLToPath(new URL('../src/openFactory/fixtures', import.meta.url))
const folders: string[] = []

async function emptyFolder(): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), 'export-open-factory-'))
  folders.push(folder)
  return folder
}

async function said(args: string[], cwd: string = FIXTURES): Promise<{ exit: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd, home: cwd }
  const exit = await run(args, io)
  return { exit, out: out.join('\n'), err: err.join('\n') }
}

const everyFile = async (folder: string): Promise<string[]> => (await readdir(folder, { recursive: true })).sort()

afterAll(async () => {
  for (const folder of folders) await rm(folder, { recursive: true, force: true })
})

const LISTED = 'The factory folder of "ticket-line": 11 files, all as they were read.'

describe('superglass export <diagram> --what open-factory --dry-run', () => {
  it('says how many files the drawing keeps, of a file and of a diagram of the workspace, and writes nothing', async () => {
    const workspace = await emptyFolder()
    const file = path.join(await emptyFolder(), 'desk.superglass.json')
    await said(['new', '--from-open-factory', 'ticket-line', '--dir', workspace])
    await said(['new', '--from-open-factory', 'ticket-line', '--file', file])
    const before = [await everyFile(workspace), await everyFile(path.dirname(file))]
    expect(await said(['export', 'ticket-line', '--what', 'open-factory', '--dry-run', '--dir', workspace])).toEqual({ exit: EXIT.ok, out: LISTED, err: '' })
    expect(await said(['export', file, '--what', 'open-factory', '--dry-run'], workspace)).toEqual({ exit: EXIT.ok, out: LISTED, err: '' })
    expect([await everyFile(workspace), await everyFile(path.dirname(file))]).toEqual(before)
  })

  it('answers the same through a running server', async () => {
    const base = await emptyFolder()
    const appDir = path.join(base, 'app')
    await mkdir(appDir)
    await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head><title>Superglass test app</title></head><body></body></html>')
    const running = await startServer({ dir: path.join(base, 'workspace'), port: 0, appDir, watch: false })
    try {
      await said(['new', '--from-open-factory', 'ticket-line', '--server', running.url])
      expect((await said(['export', 'ticket-line', '--what', 'open-factory', '--dry-run', '--server', running.url])).out).toBe(LISTED)
    } finally {
      await running.close()
    }
  })

  it('answers each path with its size as JSON, in the order in which the files were read, with the mark of a program', async () => {
    const workspace = await emptyFolder()
    await said(['new', '--from-open-factory', 'ticket-line', '--dir', workspace])
    const answer = JSON.parse((await said(['export', 'ticket-line', '--json', '--what', 'open-factory', '--dry-run', '--dir', workspace])).out)
    const read = JSON.parse((await said(['new', '--json', '--from-open-factory', 'ticket-line', '--dry-run'])).out)
    expect(answer).toEqual({ factory: 'ticket-line', files: read.files, bytes: read.bytes, written: false })
    expect(answer.files).toContainEqual({ path: 'skills/ticket-reply/scripts/draft-reply', bytes: 172, program: true })
  })

  it('says of one kept file that it is one, and of a factory with no name that it has none', async () => {
    const folder = await emptyFolder()
    await writeFile(path.join(folder, 'factory.yaml'), 'schemaVersion: "0.1"\n')
    const file = path.join(await emptyFolder(), 'mill.superglass.json')
    await said(['new', 'Mill', '--from-open-factory', folder, '--file', file])
    expect((await said(['export', file, '--what', 'open-factory', '--dry-run'])).out).toBe('The factory folder of a factory with no name: 1 file, as it was read.')
  })

  it('says of a drawing that keeps no folder that it holds none, and what to type (exit 4)', async () => {
    const workspace = await emptyFolder()
    await said(['new', 'Plain', '--dir', workspace])
    expect(await said(['export', 'plain', '--what', 'open-factory', '--dry-run', '--dir', workspace])).toEqual({
      exit: EXIT.refused,
      out: '',
      err: 'superglass: This drawing holds no factory folder. Draw one with: npx superglass new --from-open-factory <folder>',
    })
  })

  it('writes nothing without --dry-run and says what to type; no --format and no --out goes with it; --dry-run goes with nothing else', async () => {
    const workspace = await emptyFolder()
    await said(['new', '--from-open-factory', 'ticket-line', '--dir', workspace])
    const before = await everyFile(workspace)
    const first = async (args: string[]) => {
      const answer = await said(['export', 'ticket-line', ...args, '--dir', workspace], workspace)
      return [answer.exit, answer.out, answer.err.split('\n')[0]]
    }
    expect(await first(['--what', 'open-factory'])).toEqual([EXIT.usage, '', 'superglass: --what open-factory lists the files that a drawing keeps and writes nothing: add --dry-run.'])
    expect(await first(['--what', 'open-factory', '--format', 'json'])).toEqual([EXIT.usage, '', 'superglass: --what open-factory lists the files that a drawing keeps and writes nothing: add --dry-run.'])
    expect(await first(['--what', 'open-factory', '--dry-run', '--out', 'folder'])).toEqual([EXIT.usage, '', 'superglass: --out does not go with --what open-factory --dry-run: nothing is written.'])
    expect(await first(['--what', 'open-factory', '--dry-run', '--format', 'json'])).toEqual([EXIT.usage, '', 'superglass: --format does not go with --what open-factory --dry-run: nothing is written.'])
    expect(await first(['--format', 'json', '--out', 'x.json', '--dry-run'])).toEqual([EXIT.usage, '', 'superglass: --dry-run goes with --what open-factory.'])
    expect(await everyFile(workspace)).toEqual(before)
  })
})
