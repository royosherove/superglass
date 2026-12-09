import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer } from '../../server'
import type { RunningServer } from '../../server'
import type { Io } from '../io'
import { run } from '../run'

/** What the tests of `start` and `doctor` share: a command line run in this process, and a server that offers no real agent. */

interface Ran {
  code: number
  out: string
  err: string
  json: () => any
}

/** Runs one command line with a home of its own under `root`. Nothing listens on port 1, so no test finds a server it was not pointed at. */
export async function arch3d(root: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1', ...options.env },
    cwd: options.cwd ?? root,
    home: homeOf(root),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

export function homeOf(root: string): string {
  return path.join(root, 'home')
}

export const STAND_IN = { id: 'fake', name: 'Stand-in agent' }
export const ABSENT = { id: 'absent', name: 'Absent agent', note: 'Install the absent agent (absent.example), then run "absent login".' }

/** The stand-in agent of the server's own tests: it plays a script and asks no model. */
const FAKE = fileURLToPath(new URL('../../server/agent/fake-harness.mjs', import.meta.url))

/**
 * A file of agents that names a stand-in as the first one and puts it in the place of every built-in agent, so
 * that a server of a test never looks for, lists or starts a real agent of the machine it runs on; and one
 * agent whose program is nowhere. `face` is how the stand-in answers a trial (fake-harness.mjs: the asked word
 * unless it is told another face).
 */
async function standInAgents(root: string, face: string | undefined): Promise<string> {
  const standIn = { program: process.execPath, args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'], stdin: 'prompt', output: 'claude-stream-json', ...(face === undefined ? {} : { env: { SUPERGLASS_FAKE_TRIAL: face } }) }
  const config = {
    default: STAND_IN.id,
    harnesses: [
      { ...STAND_IN, ...standIn },
      ...['claude', 'kiro', 'codex', 'gemini'].map((id) => ({ id, name: `Stand-in for ${id}`, ...standIn })),
      { ...ABSENT, ...standIn, program: path.join(root, 'no-such-agent') },
    ],
  }
  const file = path.join(root, `agents-${face ?? 'ready'}.json`)
  await writeFile(file, JSON.stringify(config))
  return file
}

/** A server of the test's own on a free port, with a page that counts as built and the stand-in agents. */
export async function testServer(root: string, dir: string, options: { page?: boolean; startedBy?: string; face?: string } = {}): Promise<RunningServer> {
  const appDir = path.join(root, options.page === false ? 'no-page' : 'page')
  await mkdir(appDir, { recursive: true })
  if (options.page !== false) await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass</title>')
  // A server a person starts makes its workspace folder at once (it watches it); one that does not watch makes it at the first diagram.
  await mkdir(dir, { recursive: true })
  return startServer({ dir, port: 0, watch: false, appDir, agentConfig: await standInAgents(root, options.face), startedBy: options.startedBy })
}
