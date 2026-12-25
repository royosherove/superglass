import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { SCRIPT_BOUNDS } from '../src/api/takeScript'
import { NAME } from '../src/name.mjs'
import { EXIT } from './errors'
import type { Io } from './io'
import { pathSaid } from './pathSaid'
import { run } from './run'

/**
 * `export --what recording --script <file|->`: the text is weighed before it is read as JSON, and the flag is
 * taken once. Two counts say what the command did: the lengths of the texts that the parser of JSON was asked
 * to read, and the requests that came to a listener which stands before the server and hands each one on. The
 * server of these cases has no web app, so a script that it reads well ends at the sentence of the web app.
 */

/** The lengths of the texts that the parser of JSON was asked to read. */
const parser = vi.hoisted(() => ({ asked: [] as number[] }))

vi.mock('../src/model/line', async (original) => {
  const real = await original<typeof import('../src/model/line')>()
  const jsonOf = (text: string): unknown => {
    parser.asked.push(text.length)
    return real.jsonOf(text)
  }
  return { ...real, jsonOf }
})

/** The most that a script may weigh as text. */
const MOST = SCRIPT_BOUNDS.bytes

const TWO_STEPS = [
  { at: 0, actions: [{ type: 'view', mode: '2d' }] },
  { at: 1, actions: [{ type: 'showAll' }] },
]

/** 120 steps of five view commands each: as many steps and as many view commands as one script may hold. */
const FULL_SCRIPT = Array.from({ length: SCRIPT_BOUNDS.steps }, (_step, at) => ({
  at: at / 2,
  actions: Array.from({ length: SCRIPT_BOUNDS.actions / SCRIPT_BOUNDS.steps }, (_action, turn) => (turn % 2 === 0 ? { type: 'view', mode: at % 2 === 0 ? '2d' : '3d' } : { type: 'showAll' })),
}))

/** The two steps as a text of that many letters: blanks fill what the steps leave. */
const stepsOfLength = (letters: number): string => JSON.stringify(TWO_STEPS).padEnd(letters, ' ')

/** A sentence as the command prints it where it ends without a file: after its own name. */
const printed = (sentence: string): string => `${NAME.command}: ${sentence}`

const tooLarge = (source: string): string => printed(`${source} is too large for a script, so no script was sent: a script is 2 MB of text at the most.`)

const ONCE = printed('Give --script once: a film is made of one script.')

/** What the command sent, request by request. */
const sent: Array<{ method: string; url: string; body: string }> = []

/** The headers of a request that are of its connection and not of what is asked. */
const OF_THE_CONNECTION = new Set(['host', 'connection', 'content-length', 'keep-alive', 'transfer-encoding'])

let root: string
let running: RunningServer
let listener: Server
let listenerUrl: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'export-script-weighed-'))
  const [dir, appDir] = [path.join(root, 'ws'), path.join(root, 'no-app')]
  for (const made of [dir, appDir]) await mkdir(made)
  running = await startServer({ dir, port: 0, appDir, agents: false })
  listener = createServer((request, response) => {
    const parts: Buffer[] = []
    request.on('data', (part: Buffer) => parts.push(part))
    request.on('end', () => {
      const body = Buffer.concat(parts)
      sent.push({ method: request.method ?? '', url: request.url ?? '', body: body.toString('utf8') })
      const headers = Object.entries(request.headers).filter((header): header is [string, string] => typeof header[1] === 'string' && !OF_THE_CONNECTION.has(header[0]))
      void fetch(running.url + (request.url ?? ''), { method: request.method, headers, body: body.length > 0 ? body : undefined }).then(async (answer) => {
        response.writeHead(answer.status, { 'content-type': answer.headers.get('content-type') ?? 'application/json' })
        response.end(Buffer.from(await answer.arrayBuffer()))
      })
    })
  })
  await new Promise<void>((listening) => listener.listen(0, '127.0.0.1', listening))
  listenerUrl = `http://127.0.0.1:${(listener.address() as AddressInfo).port}`
  expect((await command(['new', 'Swing bridge'])).code).toBe(EXIT.ok)
})

beforeEach(() => {
  parser.asked.length = 0
  sent.length = 0
})

afterAll(async () => {
  await new Promise((closed) => listener.close(closed))
  await running.close()
  await rm(root, { recursive: true, force: true })
})

/** The command asked through the listener, with what is piped in: its exit code and what it printed on standard error. */
async function command(args: string[], stdin = ''): Promise<{ code: number; err: string[] }> {
  const err: string[] = []
  const io: Io = { out: () => undefined, err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => stdin, env: { SUPERGLASS_PORT: '1' }, cwd: root, home: path.join(root, 'home') }
  return { code: await run([...args, '--server', listenerUrl], io), err }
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

/** The bodies of the exports that were asked of the server. */
const exportsAsked = (): string[] => sent.filter(({ method, url }) => method === 'POST' && url.endsWith('/export')).map(({ body }) => body)

/** The body that an export of a film of that script is asked with. */
const askOfFilm = (script: unknown): string => JSON.stringify({ format: 'mp4', options: { what: 'recording', script } })

/** How often the parser of JSON was asked to read a text of that many letters. */
const parsedOfLength = (letters: number): number => parser.asked.filter((asked) => asked === letters).length

describe('export --what recording --script weighs the text before it is read as JSON', () => {
  it('refuses a file of one letter more than a script may weigh: the parser is not asked, nothing is sent, no film is written', async () => {
    const file = await written('one-more.json', stepsOfLength(MOST + 1))
    const { code, err } = await film('one-more.mp4', ['--script', file])
    expect(err).toEqual([tooLarge(pathSaid(file))])
    expect(code).toBe(EXIT.refused)
    expect(parsedOfLength(MOST + 1)).toBe(0)
    expect(sent).toEqual([])
    expect(await readdir(root)).not.toContain('one-more.mp4')
  })

  it('refuses the same text where it is piped in', async () => {
    const { code, err } = await film('piped.mp4', ['--script', '-'], stepsOfLength(MOST + 1))
    expect(err).toEqual([tooLarge('Standard input')])
    expect(code).toBe(EXIT.refused)
    expect(parsedOfLength(MOST + 1)).toBe(0)
    expect(sent).toEqual([])
  })

  it('weighs bytes, as the server does: a text of as many letters as a script may weigh with one letter of two bytes is refused', async () => {
    const twoBytes = JSON.stringify([String.fromCodePoint(233)])
    const file = await written('two-bytes.json', twoBytes.padEnd(MOST, ' '))
    const { code, err } = await film('two-bytes.mp4', ['--script', file])
    expect(err).toEqual([tooLarge(pathSaid(file))])
    expect(code).toBe(EXIT.refused)
    expect(parsedOfLength(MOST)).toBe(0)
    expect(sent).toEqual([])
  })

  it('reads a text of exactly as much as a script may weigh: the parser is asked once and the steps are sent', async () => {
    const { err } = await film('exactly.mp4', ['--script', await written('exactly.json', stepsOfLength(MOST))])
    expect(parsedOfLength(MOST)).toBe(1)
    expect(exportsAsked()).toEqual([askOfFilm(TWO_STEPS)])
    expect(err[0]).toContain('is rendered by the web app')
  })

  it('sends a script of 120 steps and 600 view commands as the JSON that it is, whatever blanks its file holds', async () => {
    const { err } = await film('full.mp4', ['--script', await written('full.json', JSON.stringify(FULL_SCRIPT, null, 2))])
    expect(exportsAsked()).toEqual([askOfFilm(FULL_SCRIPT)])
    expect(err[0]).toContain('is rendered by the web app')
  })
})

describe('export --script given twice', () => {
  it('is a usage error where both files stand: neither is read and nothing is sent', async () => {
    const [first, second] = [await written('first.json', stepsOfLength(301)), await written('second.json', stepsOfLength(302))]
    const { code, err } = await film('two.mp4', ['--script', first, '--script', second])
    expect(err[0]).toBe(ONCE)
    expect(code).toBe(EXIT.usage)
    expect([parsedOfLength(301), parsedOfLength(302)]).toEqual([0, 0])
    expect(sent).toEqual([])
  })

  it.each([
    ['first', (stands: string, missing: string) => ['--script', stands, '--script', missing]],
    ['second', (stands: string, missing: string) => ['--script', missing, '--script', stands]],
  ])('is the same usage error where only the %s file stands: the file that is not there is not looked for', async (_which, flags) => {
    const { code, err } = await film('one-stands.mp4', flags(await written('stands.json', stepsOfLength(303)), path.join(root, 'never-made.json')))
    expect(err[0]).toBe(ONCE)
    expect(code).toBe(EXIT.usage)
    expect(parsedOfLength(303)).toBe(0)
    expect(sent).toEqual([])
  })

  it('is said after the sentence of a script that goes with no recording', async () => {
    const never = path.join(root, 'never-made.json')
    const { code, err } = await command(['export', 'swing-bridge', '--what', 'story', '--format', 'mp4', '--script', never, '--script', never])
    expect(err[0]).toBe(printed('--script goes with --what recording alone: it is the script that a film of a recording is made of.'))
    expect(code).toBe(EXIT.usage)
  })
})
