import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { keepTake } from '../server/recordings'
import type { ListedTake } from '../server/recordings'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `export --what recording` as a film: what the command prints when a film comes. No Chromium is started: the
 * server of these cases has an app, and its browser is a stand-in whose page hands back a film of four letters for
 * the recording that the server chose, or rejects with what a case says.
 */

/** What the film of the stand-in rejects with, where a case says so. */
const page = vi.hoisted(() => ({ refuses: undefined as Error | undefined }))

vi.mock('playwright-core', () => {
  let laid: unknown
  const app = {
    useDoc: { getState: () => ({ setDocument: (doc: unknown) => void (laid = doc), doc: laid }) },
    bridge: { root: {}, camera: null },
    exportApi: {
      filmOfKeptRecording: async () => {
        if (page.refuses !== undefined) throw page.refuses
        return new Blob(['film'])
      },
    },
  }
  const standIn = {
    on: () => undefined,
    goto: async () => undefined,
    waitForFunction: async () => undefined,
    // A page is asked twice: for its fonts, and then, with the job, for the file.
    evaluate: async (inPage: (job: unknown) => Promise<unknown>, job?: unknown) => {
      if (job === undefined) return undefined
      vi.stubGlobal('window', { __app: app })
      return inPage(job).finally(() => vi.unstubAllGlobals())
    },
  }
  const context = { newPage: async () => standIn, close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

let root: string
let running: RunningServer
let kept: ListedTake

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'recording-film-command-'))
  const [dir, appDir] = [path.join(root, 'ws'), path.join(root, 'app')]
  for (const made of [dir, appDir]) await mkdir(made)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir, port: 0, appDir, agents: false })
  const listed = keepTake(dir, new Uint8Array(2048), { name: 'Swing bridge', made: '2026-06-21T05:48:00.000Z', ms: 4100 })
  if (typeof listed === 'string') throw new Error(`The recording was not kept: ${listed}.`)
  kept = listed
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** The command asked of the server of these cases: its exit code and what it printed. */
async function command(args: string[]): Promise<{ code: number; out: string[]; err: string[] }> {
  const [out, err]: string[][] = [[], []]
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: { SUPERGLASS_PORT: '1' }, cwd: root, home: path.join(root, 'home') }
  return { code: await run([...args, '--server', running.url], io), out, err }
}

describe('export --what recording as a film', () => {
  it('prints under Wrote which recording was filmed, and writes the film', async () => {
    expect((await command(['new', 'Swing bridge'])).code).toBe(EXIT.ok)
    const film = path.join(root, 'film.mp4')
    const { code, out } = await command(['export', 'swing-bridge', '--what', 'recording', '--out', film])
    expect(code).toBe(EXIT.ok)
    const [wrote, filmed, ...more] = out.at(-1)!.split('\n')
    expect(wrote).toMatch(/^Wrote .*film\.mp4 \(4 bytes, rendered by the app in headless Chromium\)$/)
    expect(filmed).toBe(`The film is of the recording ${kept.take}, made 2026-06-21T05:48:00.000Z, 4.1 s.`)
    expect(more).toEqual([])
    expect(await readFile(film, 'utf8')).toBe('film')
  })

  it.each([
    ['is no longer kept', 404, EXIT.notFound, 'The recording is no longer kept, so no film was made of it.'],
    ['is busy with other recordings', 409, EXIT.refused, 'The server hands out other recordings just now, so no film was made: ask again in a moment.'],
  ])('ends by the kind of the refusal where the page that films says that the recording or its door %s, with the sentence alone', async (_why, status, exit, sentence) => {
    page.refuses = Object.assign(new Error(sentence), { status })
    const { code, err } = await command(['export', 'swing-bridge', '--what', 'recording', '--out', path.join(root, `refused-${status}.webm`)]).finally(() => (page.refuses = undefined))
    expect(code).toBe(exit)
    expect(err.join('\n')).toContain(sentence)
    expect(err.join('\n')).not.toContain('export failed')
  })
})
