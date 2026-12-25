import { mkdir, mkdtemp, readFile, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MAX_BODY, startServer } from '../server'
import type { RunningServer } from '../server'
import { NAME } from '../src/name.mjs'
import { EXIT } from './errors'
import type { Io } from './io'
import { COMMANDS, commandHelp, run } from './run'

/**
 * `export --what recording --script <file|->`: the command reads the script from a file or from standard input
 * and hands it on; the server reads it. No Chromium is started: the server of these cases has an app, and its
 * browser is a stand-in whose page notes the script that it is handed and gives back a film of four letters.
 */

/** The scripts that the stand-in page was handed, as the server read them. */
const page = vi.hoisted(() => ({ handed: [] as unknown[] }))

vi.mock('playwright-core', () => {
  let laid: unknown
  const app = {
    useDoc: { getState: () => ({ setDocument: (doc: unknown) => void (laid = doc), doc: laid }) },
    bridge: { root: {}, camera: null },
    exportApi: {
      filmOfScript: async (script: unknown) => {
        page.handed.push(script)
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

/** Two steps that the server takes: a film of two seconds. */
const TWO_STEPS = [
  { at: 0, actions: [{ type: 'view', mode: '2d' }] },
  { at: 1, actions: [{ type: 'showAll' }] },
]

/** A second step of a kind that no script takes. */
const REFUSED_STEP = [TWO_STEPS[0], { at: 1, actions: [{ type: 'toast', text: 'Lift' }] }]

/** Letters that are no JSON, with a mark that would move a terminal's cursor: none of them may be said back. */
const NO_JSON = String.fromCodePoint(119, 105, 110, 99, 104, 27, 91, 50, 74)

const USAGE_OF_SCRIPT = '--script takes a file that holds the steps as JSON, or - for a script that is piped in.'

/** A sentence as the command prints it where it ends without a file: after its own name. */
const printed = (sentence: string): string => `${NAME.command}: ${sentence}`

let root: string
let running: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'export-script-flag-'))
  const [dir, appDir] = [path.join(root, 'ws'), path.join(root, 'app')]
  for (const made of [dir, appDir]) await mkdir(made)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><body></body></html>')
  running = await startServer({ dir, port: 0, appDir, agents: false })
  expect((await command(['new', 'Swing bridge'])).code).toBe(EXIT.ok)
})

beforeEach(() => {
  page.handed.length = 0
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** The command asked of the server of these cases, with what is piped in: its exit code and what it printed. */
async function command(args: string[], stdin = ''): Promise<{ code: number; out: string[]; err: string[] }> {
  const [out, err]: string[][] = [[], []]
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => stdin, env: { SUPERGLASS_PORT: '1' }, cwd: root, home: path.join(root, 'home') }
  return { code: await run([...args, '--server', running.url], io), out, err }
}

/** A file of these cases with that text; its path. */
async function written(name: string, text: string): Promise<string> {
  const file = path.join(root, name)
  await writeFile(file, text)
  return file
}

/** The film of the drawing asked with these arguments after `--what recording`. */
const film = (name: string, args: string[], stdin?: string): ReturnType<typeof command> =>
  command(['export', 'swing-bridge', '--what', 'recording', '--out', path.join(root, name), ...args], stdin)

/** What the server itself answers a program that sends the script in the body, for a film or for another format. */
async function serverSays(script: unknown, format = 'mp4'): Promise<{ status: number; error: unknown }> {
  const answer = await fetch(`${running.url}/api/diagrams/swing-bridge/export`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ format, options: { what: 'recording', script } }),
  })
  return { status: answer.status, error: ((await answer.json()) as { error?: unknown }).error }
}

describe('export --what recording --script', () => {
  it('hands the script of a file to the server and writes the film, with the sentence of the server under Wrote', async () => {
    const { code, out } = await film('tour.mp4', ['--script', await written('tour.json', JSON.stringify(TWO_STEPS))])
    expect(code).toBe(EXIT.ok)
    const [wrote, filmed, ...more] = out.at(-1)!.split('\n')
    expect(wrote).toMatch(/^Wrote .*tour\.mp4 \(4 bytes, rendered by the app in headless Chromium\)$/)
    expect(filmed).toBe('The film is of a recording that this script made: 2.0 s, 2 steps. It is not kept.')
    expect(more).toEqual([])
    expect(await readFile(path.join(root, 'tour.mp4'), 'utf8')).toBe('film')
    expect(page.handed).toMatchObject([{ ticks: 60, steps: [{ tick: 0 }, { tick: 30 }] }])
  })

  it('reads the script that is piped in where a dash stands for the file, a byte order mark before it or none', async () => {
    const piped = await film('piped.webm', ['--script', '-'], `${String.fromCodePoint(0xfeff)}${JSON.stringify(TWO_STEPS)}`)
    expect(piped.code).toBe(EXIT.ok)
    expect(page.handed).toMatchObject([{ ticks: 60, steps: [{ tick: 0 }, { tick: 30 }] }])
  })

  it('takes --duration beside the script, as the server does', async () => {
    expect((await film('long.gif', ['--script', await written('long.json', JSON.stringify(TWO_STEPS)), '--duration', '3'])).code).toBe(EXIT.ok)
    expect(page.handed).toMatchObject([{ ticks: 90 }])
  })

  it('does not judge the script: a step that the server refuses is answered in the sentence of the server, to the letter, and ends as a refusal of an export does', async () => {
    const server = await serverSays(REFUSED_STEP)
    expect(server.status).toBe(400)
    expect(server.error).toMatch(/^steps\[1\]: /)
    const { code, err } = await film('refused.mp4', ['--script', await written('refused.json', JSON.stringify(REFUSED_STEP))])
    expect(code).toBe(EXIT.refused)
    expect(err).toEqual([printed(String(server.error))])
    expect(page.handed).toEqual([])
  })

  it('hands on a script that is no list as it is: the sentence is the one of the server', async () => {
    const server = await serverSays({ steps: TWO_STEPS })
    expect(server.status).toBe(400)
    const { code, err } = await film('no-list.mp4', ['--script', await written('no-list.json', JSON.stringify({ steps: TWO_STEPS }))])
    expect(code).toBe(EXIT.refused)
    expect(err).toEqual([printed(String(server.error))])
  })

  it.each([
    ['with no --what', ['export', 'swing-bridge', '--format', 'mp4']],
    ['with --what story', ['export', 'swing-bridge', '--what', 'story', '--format', 'mp4']],
    ['with --what movie', ['export', 'swing-bridge', '--what', 'movie', '--format', 'mp4']],
  ])('is a usage error %s, before the file is looked at', async (_how, args) => {
    const { code, err } = await command([...args, '--script', path.join(root, 'never-made.json')])
    expect(code).toBe(EXIT.usage)
    expect(err[0]).toBe(printed('--script goes with --what recording alone: it is the script that a film of a recording is made of.'))
  })

  it('is a usage error beside the name of a kept recording, before the file is looked at', async () => {
    const { code, err } = await film('both.mp4', ['--script', path.join(root, 'never-made.json'), '--option', 'take=3f9a1c07b2d84e65a0c1f7d29e4b8a36'])
    expect(code).toBe(EXIT.usage)
    expect(err[0]).toBe(printed('A film is of a script (--script) or of a kept recording (--option take), not of both: leave one of the two out.'))
  })

  it('is a usage error where the script is given a second time by its key', async () => {
    const { code, err } = await film('twice.mp4', ['--script', path.join(root, 'never-made.json'), '--option', 'script=[]'])
    expect(code).toBe(EXIT.usage)
    expect(err[0]).toBe(printed('Give the script once: as --script <file>, or as --option script=<the steps>, not both.'))
  })

  it('says of a file that is no JSON that it is none, with no letter of the file', async () => {
    const file = await written('steps.json', NO_JSON)
    const { code, err } = await film('no-json.mp4', ['--script', file])
    expect(code).toBe(EXIT.usage)
    expect(err[0]).toBe(printed(`${file} is not JSON, so no script was sent: ${USAGE_OF_SCRIPT}`))
    const said = err.join('\n')
    expect(said).not.toContain(NO_JSON.slice(0, 5))
    expect(said).not.toContain(String.fromCodePoint(27))
    expect(page.handed).toEqual([])
  })

  it.each([
    ['nothing', ''],
    ['white space alone', ' \n\t'],
  ])('says of a dash with %s piped in that standard input is empty', async (_what, stdin) => {
    const { code, err } = await film('nothing.mp4', ['--script', '-'], stdin)
    expect(code).toBe(EXIT.usage)
    expect(err[0]).toBe(printed(`Standard input is empty, so no script was sent: ${USAGE_OF_SCRIPT}`))
  })

  it('says of an empty file that it is empty', async () => {
    const file = await written('empty.json', '')
    const { code, err } = await film('empty.mp4', ['--script', file])
    expect(code).toBe(EXIT.usage)
    expect(err[0]).toBe(printed(`${file} is empty, so no script was sent: ${USAGE_OF_SCRIPT}`))
  })

  it('refuses a file of one byte more than the server takes as one request in the sentence of the reader, before a byte of it is read', async () => {
    const file = await written('heavy.json', '')
    await truncate(file, DEFAULT_MAX_BODY + 1)
    const { code, err } = await film('heavy.mp4', ['--script', file])
    expect(code).toBe(EXIT.refused)
    expect(err).toEqual([printed(`${file} is too large to read: it holds more than 64 MB.`)])
  })

  it('says of a file that is not there, and of a folder, what the reader says', async () => {
    const missing = path.join(root, 'not-there.json')
    const none = await film('missing.mp4', ['--script', missing])
    expect([none.code, none.err]).toEqual([EXIT.notFound, [printed(`There is no file at ${missing}.`)]])
    const folder = await film('folder.mp4', ['--script', path.join(root, 'ws')])
    expect(folder.code).not.toBe(EXIT.ok)
    expect(folder.err.join('\n')).toContain(path.join(root, 'ws'))
    expect(page.handed).toEqual([])
  })

  it('is named by its flag where the server refuses it by its key: beside the list of the recordings', async () => {
    const { code, err } = await command(['export', 'swing-bridge', '--what', 'recording', '--format', 'md', '--out', '-', '--script', await written('listed.json', JSON.stringify(TWO_STEPS))])
    const server = await serverSays(TWO_STEPS, 'md')
    expect([server.status, String(server.error).split('"options.script"')]).toMatchObject([400, { length: 2 }])
    expect(code).toBe(EXIT.refused)
    expect(err).toEqual([printed(String(server.error).replace('"options.script"', '--script'))])
  })

  it('is no option of screenshot', async () => {
    const { code } = await command(['screenshot', 'swing-bridge', '--out', path.join(root, 'shot.png'), '--script', path.join(root, 'never-made.json')])
    expect(code).toBe(EXIT.usage)
  })
})

describe('the help of export', () => {
  const help = commandHelp(COMMANDS.find(({ name }) => name === 'export')!)

  it('says --script in three lines under the options', () => {
    const lines = help.split('\n')
    const first = lines.findIndex((line) => line.startsWith('  --script <file|->'))
    expect(first).toBeGreaterThan(lines.indexOf('Options'))
    const row = lines.slice(first, lines.findIndex((line, at) => at > first && !line.startsWith(' '.repeat(25))))
    expect(row).toHaveLength(3)
    expect(row.join(' ').replace(/\s+/g, ' ').trim()).toBe(
      '--script <file|-> with --what recording: the film of a script in place of a kept recording. The file holds its steps as JSON: [{ "at": seconds, "actions": [ … ] }], each action as view --actions takes one; - reads them from standard input',
    )
    for (const line of row) expect(line.length).toBeLessThanOrEqual(100)
  })

  it('gives one example of it', () => {
    const examples = help.slice(help.indexOf('\nExamples\n')).split('\n').filter((line) => line.includes('--script'))
    expect(examples).toEqual([`  ${NAME.command} export ticket-line --what recording --script tour.json --out tour.mp4`])
  })
})
