import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { keepTake } from '../server/recordings'
import { KEPT_BY_A_SERVER, recordingsListed } from '../server/recordingsOfDrawing'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `export --what recording`: the list of the recordings that a server keeps of a drawing, run in-process
 * against a server of these cases on a workspace of their own, in which five recordings are kept.
 */

let root: string
let dir: string
let running: RunningServer

async function command(args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** The list asked of the server of these cases, with what stands beside it. */
const listed = (...beside: string[]): ReturnType<typeof command> => command(['export', 'canal-basin', '--what', 'recording', '--format', 'md', '--out', '-', ...beside, '--server', running.url])

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'recording-list-command-'))
  dir = path.join(root, 'ws')
  const appDir = path.join(root, 'app')
  await mkdir(dir)
  await mkdir(appDir)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir, port: 0, appDir, agents: false })
  expect((await command(['new', 'Canal basin', '--server', running.url])).code).toBe(EXIT.ok)
  for (const [name, second] of [['Canal basin', 1], ['Canal basin', 2], ['Canal basin', 3], ['Tow path', 4], ['Tow path', 5]] as const) {
    keepTake(dir, new Uint8Array(2048), { name, made: `2026-05-17T09:30:0${second}.000Z`, ms: 2500 })
  }
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

describe('export --what recording', () => {
  it('prints the list of the drawing’s recordings as the server writes it', async () => {
    const list = await listed()
    expect(list.code).toBe(EXIT.ok)
    expect(list.out).toBe(recordingsListed(dir, 'Canal basin'))
    expect(list.out.split('\n').filter((line) => line.startsWith('- '))).toHaveLength(3)
    expect(list.out).toContain('2 more recordings are kept under other names of a drawing.')
  })

  it('refuses an option beside it by its flag', async () => {
    const ofARun = await listed('--scenario', 'A busy day')
    expect(ofARun.code).toBe(EXIT.refused)
    expect(ofARun.err).toContain('The list of kept recordings is of the drawing, not of a run: leave --scenario out.')
    const other = await listed('--phase', 'Next year')
    expect(other.code).toBe(EXIT.refused)
    expect(other.err).toContain('The list of kept recordings takes no option: leave --phase out.')
    expect(ofARun.out + other.out).toBe('')
  })

  it('has one format: any other is refused in the sentence of the table before the server is asked', async () => {
    const film = await command(['export', 'canal-basin', '--what', 'recording', '--format', 'mp4', '--out', '-', '--server', running.url])
    expect(film.code).toBe(EXIT.usage)
    expect(film.err).toContain('--what recording: The list of kept recordings is exported as md, not as mp4.')
  })

  it('is refused on a folder with no server: nothing is kept there, and the sentence says how a server is started', async () => {
    const alone = await command(['export', 'canal-basin', '--what', 'recording', '--format', 'md', '--out', '-', '--dir', dir])
    expect(alone.code).toBe(EXIT.refused)
    expect(alone.err).toContain(KEPT_BY_A_SERVER)
    expect(alone.out).toBe('')
  })

  it('is said in the help: the entry, its line of md and one example', async () => {
    const help = (await command(['export', '--help'])).out
    expect(help).toContain('--what recording                 the recordings that the server keeps of the drawing, the one made last')
    expect(help).toContain('document or recording: written directly, no browser needed')
    expect(help).toContain('export ticket-line --what recording --format md --out -')
    // The room of the block of --what: no line of the entry is longer than the longest that stood there.
    const lines = help.split('\n')
    const entry = lines.slice(lines.findIndex((line) => line.startsWith('  --what recording')), lines.findIndex((line) => line.startsWith('  --what open-factory')))
    expect(entry).toHaveLength(3)
    expect(Math.max(...entry.map((line) => line.length))).toBeLessThanOrEqual(109)
  })
})
