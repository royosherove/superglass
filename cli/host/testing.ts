import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer } from '../../server'
import type { RunningServer } from '../../server'
import type { Io } from '../io'
import { run } from '../run'
import { choiceOf } from './choice'
import type { Choice } from './choice'
import type { Listed, Thing } from './list'
import { answersOf, detailOf, sentenceOf } from './wizard'

/**
 * What the tests of `start` and `doctor` share: a command line run in this process, and a server that offers no
 * real agent. A test of a word of an operation calls `arch3d` too, with its operations as `stdin`.
 */

interface Ran {
  code: number
  out: string
  err: string
  /** Both streams, in the order in which they were written. */
  all: string
  json: () => any
}

/** The streams of the command that `arch3d` runs now: the wizard of a test writes its questions there. */
let running: Io | undefined

/** Runs one command line with a home of its own under `root`, in a pipe unless `terminal` says that a person reads both streams and types at the keyboard. `stdin` is what the command reads from standard input, `pipeWithin` how long it reads a pipe with a name for. Nothing listens on port 1, so no test finds a server it was not pointed at. */
export async function arch3d(root: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; terminal?: boolean; stdin?: string; pipeWithin?: number } = {}): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const all: string[] = []
  const io: Io = {
    out: (text) => void (out.push(text), all.push(text)),
    err: (text) => void (err.push(text), all.push(text)),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => options.stdin ?? '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1', ...options.env },
    cwd: options.cwd ?? root,
    home: homeOf(root),
    pipeWithin: options.pipeWithin,
    terminal: options.terminal === true,
    inIsTerminal: options.terminal === true,
    errIsTerminal: options.terminal === true,
  }
  running = io
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), all: all.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

/** Numbers from a seed, each from 0 up to 1: the same row reads the same words every time. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

export function homeOf(root: string): string {
  return path.join(root, 'home')
}

export const STAND_IN = { id: 'fake', name: 'Stand-in agent' }
export const ABSENT = { id: 'absent', name: 'Absent agent', note: 'Install the absent agent (absent.example), then run "absent login".' }

/** The stand-in agent of the server's own tests: it plays a script and asks no model. */
const FAKE = fileURLToPath(new URL('../../server/agent/fake-harness.mjs', import.meta.url))

/** Which stand-ins a server of a test finds installed among the agents that keep skills (none unless a row asks), and which agent its chat starts with. */
interface AgentsFound {
  found?: readonly string[]
  first?: string
  /** Recipes of a row's own, listed after the others: a program of the row that the chat may start with. */
  recipes?: readonly object[]
}

/**
 * A file of agents that names a stand-in as the first one and puts it in the place of every built-in agent, so
 * that a server of a test never looks for, lists or starts a real agent of the machine it runs on; and one
 * agent whose program is nowhere. The stand-ins for the agents that keep skills (claude, kiro, codex) are
 * installed only where `found` names them: a row that is not about the skill is offered none.
 */
async function standInAgents(root: string, { found = [], first = STAND_IN.id, recipes = [] }: AgentsFound): Promise<string> {
  const standIn = { program: process.execPath, args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'], stdin: 'prompt', output: 'claude-stream-json' }
  const nowhere = path.join(root, 'no-such-agent')
  const config = {
    default: first,
    harnesses: [
      { ...STAND_IN, ...standIn },
      ...['claude', 'kiro', 'codex', 'gemini'].map((id) => ({ id, name: `Stand-in for ${id}`, ...standIn, ...(id === 'gemini' || found.includes(id) ? {} : { program: nowhere }) })),
      { ...ABSENT, ...standIn, program: nowhere },
      ...recipes,
    ],
  }
  const file = path.join(root, 'agents-ready.json')
  await writeFile(file, JSON.stringify(config))
  return file
}

/** A server of the test's own on a free port, with a page that counts as built and the stand-in agents. */
export async function testServer(root: string, dir: string, options: { page?: boolean; startedBy?: string } & AgentsFound = {}): Promise<RunningServer> {
  const appDir = path.join(root, options.page === false ? 'no-page' : 'page')
  await mkdir(appDir, { recursive: true })
  if (options.page !== false) await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass</title>')
  // A server a person starts makes its workspace folder at once (it watches it); one that does not watch makes it at the first diagram.
  await mkdir(dir, { recursive: true })
  return startServer({ dir, port: 0, watch: false, appDir, agentConfig: await standInAgents(root, options), startedBy: options.startedBy })
}

/** The questions of a list as plain lines, each with what a yes does and its answers: what a test holds the wizard to, which a test does not draw. */
export function questionsSaid(list: Listed): string {
  return list.questions.flatMap((question) => [sentenceOf(question), ...detailOf(question), ...answersOf(question).map(({ label }) => label)]).join('\n')
}

/**
 * A wizard of a test: it draws nothing and reads no key. It writes the questions that it was handed to the
 * standard error of the command that runs (`arch3d`), where the real one draws, and answers by the `line`
 * that names the things: `y` all of them, numbers those in the order of the questions, an empty line or `n`
 * none; `null` is a person who left.
 */
export function wizardOf(line: string | null): (list: Listed) => Promise<Choice<Thing> | null> {
  return async (list) => {
    running?.err(questionsSaid(list))
    return line === null ? null : choiceOf(line, list.numbered)
  }
}

/** How a stand-in server answers one request: by itself, or never. */
type FarAnswer = (req: IncomingMessage, res: ServerResponse) => void

export interface FarServer {
  url: string
  /** Every request as its method and its address, in the order in which it came. */
  asked: string[]
  /** How many connections the asker closed before their answer had ended. */
  closed: () => number
  close: () => Promise<void>
}

/**
 * Something on 127.0.0.1 that is not the app's server and answers each request as `answer` does: as a server
 * somewhere else would, wrongly, a letter at a time or never. It starts nothing and writes down what it was asked.
 */
export async function farServer(answer: FarAnswer): Promise<FarServer> {
  const asked: string[] = []
  let closed = 0
  const far = createServer((req, res) => {
    asked.push(`${req.method} ${req.url}`)
    res.on('close', () => {
      if (!res.writableEnded) closed += 1
    })
    answer(req, res)
  })
  await new Promise<void>((resolve) => far.listen(0, '127.0.0.1', resolve))
  const close = (): Promise<void> =>
    new Promise((resolve) => {
      far.close(() => resolve())
      far.closeAllConnections()
    })
  return { url: `http://127.0.0.1:${(far.address() as AddressInfo).port}`, asked, closed: () => closed, close }
}

/**
 * An answer by the method and the address of a request (`GET /api/health`): a function answers by itself, any
 * other value is sent as JSON, and a request that is no key is answered 404.
 */
export function answersBy(answers: Readonly<Record<string, unknown>>): FarAnswer {
  return (req, res) => {
    const said = Object.hasOwn(answers, `${req.method} ${req.url}`) ? answers[`${req.method} ${req.url}`] : undefined
    if (typeof said === 'function') return void (said as FarAnswer)(req, res)
    res.writeHead(said === undefined ? 404 : 200, { 'Content-Type': 'application/json' }).end(JSON.stringify(said ?? { error: 'Not found.' }))
  }
}

/** An answer that says that the server changes the protocol of the connection, which no request asked for. */
export const switches: FarAnswer = (req) => void req.socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: other\r\n\r\n')

const BLANKS = Buffer.alloc(262_144, ' ')

/** Runs `more` every hundredth of a second until the asker closes the connection. */
function again(req: IncomingMessage, more: () => void): void {
  const going = setInterval(more, 10)
  req.socket.on('close', () => clearInterval(going))
}

/** The answers of a server that do not end, each by what it sends until the asker closes the connection. */
export const withoutEnd = {
  nothing: () => undefined,
  'a body one blank at a time': (req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    again(req, () => res.write(' '))
  },
  'a head one line at a time': (req) => {
    req.socket.write('HTTP/1.1 200 OK\r\n')
    again(req, () => req.socket.write('X-More: 1\r\n'))
  },
  'that it goes on, again and again': (req, res) => again(req, () => res.writeContinue()),
  'a body as fast as it is taken': (_, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    const more = (): void => {
      while (!res.destroyed && res.write(BLANKS));
    }
    res.on('drain', more)
    more()
  },
} satisfies Record<string, FarAnswer>
