import { mkdir, writeFile } from 'node:fs/promises'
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

/** What the tests of `start` and `doctor` share: a command line run in this process, and a server that offers no real agent. */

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

/** Runs one command line with a home of its own under `root`, in a pipe unless `terminal` says that a person reads both streams and types at the keyboard. Nothing listens on port 1, so no test finds a server it was not pointed at. */
export async function arch3d(root: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; terminal?: boolean } = {}): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const all: string[] = []
  const io: Io = {
    out: (text) => void (out.push(text), all.push(text)),
    err: (text) => void (err.push(text), all.push(text)),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1', ...options.env },
    cwd: options.cwd ?? root,
    home: homeOf(root),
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
