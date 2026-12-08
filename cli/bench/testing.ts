import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer } from '../../server'
import type { RunningServer } from '../../server'
import type { Io } from '../io'
import { run } from '../run'
import { eventNames } from './agent'

/** What the bench's tests share: a server whose every agent is the stand-in, and a command line run in this process. */

const FAKE = fileURLToPath(new URL('../../server/agent/fake-harness.mjs', import.meta.url))

export const STAND_IN = { id: 'fake', name: 'Stand-in agent' }
export const ABSENT = { id: 'absent', name: 'Absent agent' }

/**
 * A server of the test's own on a free port. Its file of agents puts the stand-in (it plays a script and asks
 * no model) in the place of every built-in agent, so that no look and no turn starts a real program of the
 * machine the test runs on; and it names one agent whose program is nowhere.
 */
export async function benchServer(): Promise<{ server: RunningServer; root: string }> {
  const root = await mkdtemp(path.join(tmpdir(), 'arch3d-bench-'))
  const standIn = { program: process.execPath, args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'], stdin: 'prompt', output: 'claude-stream-json' }
  const harnesses = [
    { ...STAND_IN, ...standIn },
    ...['claude', 'kiro', 'codex', 'gemini'].map((id) => ({ id, name: `Stand-in for ${id}`, ...standIn })),
    { ...ABSENT, ...standIn, program: path.join(root, 'no-such-agent') },
  ]
  const agentConfig = path.join(root, 'agents.json')
  await writeFile(agentConfig, JSON.stringify({ default: STAND_IN.id, harnesses }))
  const appDir = path.join(root, 'page')
  await mkdir(appDir)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass</title>')
  return { server: await startServer({ dir: path.join(root, 'workspace'), port: 0, watch: false, appDir, agentConfig }), root }
}

/**
 * Answers when the agent of the next turn the server takes has said its first words: from then on the turn is in
 * its middle. A test that cuts a run there waits for this and for no stretch of the clock: how soon the bench
 * gets there is the machine's to say, and a busy one takes long over the look at the agents that comes first.
 */
export function agentAtWork(server: RunningServer): Promise<void> {
  return new Promise((resolve, reject) => {
    const heard = (req: IncomingMessage): void => {
      const chat = /^(\/api\/agent\/chats\/[^/]+)\/turns$/.exec(req.url ?? '')?.[1]
      if (req.method !== 'POST' || chat === undefined) return
      server.server.off('request', heard)
      firstWords(`${server.url}${chat}/events`).then(resolve, reject)
    }
    server.server.on('request', heard)
  })
}

/** Listens to a chat until its turn says something. A turn that is under way is sent from its start, so nothing said before is missed. */
async function firstWords(events: string): Promise<void> {
  const listening = new AbortController()
  try {
    for await (const name of eventNames(events, listening.signal)) if (name === 'text') return
  } finally {
    listening.abort()
  }
}

interface Ran {
  code: number
  out: string
  err: string
}

/** Runs `superglass agent bench …` against a server, from the folder `root`, with `stdin` as what the person types; `said` hears each line of standard error as it is written. */
export async function bench(server: RunningServer, root: string, args: readonly string[], stdin = '', said: (line: string) => void = () => undefined): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => {
      err.push(text)
      said(text)
    },
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => stdin,
    env: {},
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(['agent', 'bench', '--server', server.url, ...args], io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}
