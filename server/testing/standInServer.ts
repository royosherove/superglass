import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer } from '../app'
import type { RunningServer } from '../app'

/** The stand-in agent (server/agent/fake-harness.mjs): what a test's server starts in the place of every agent. */
const FAKE = fileURLToPath(new URL('../agent/fake-harness.mjs', import.meta.url))

/**
 * A server of a test's own in a throwaway folder: one diagram, "flow", and the stand-in in the place of every
 * agent, the four built-in ones among them, so that no turn starts a real program of the machine it runs on.
 */
export async function standInServer(root: string): Promise<RunningServer> {
  const standIn = { program: process.execPath, args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'], stdin: 'prompt', output: 'claude-stream-json' }
  const agentConfig = path.join(root, 'agents.json')
  await writeFile(agentConfig, JSON.stringify({ default: 'fake', harnesses: ['fake', 'claude', 'kiro', 'codex', 'gemini'].map((id) => ({ id, name: `Stand-in for ${id}`, ...standIn })) }))
  await mkdir(path.join(root, 'page'))
  await writeFile(path.join(root, 'page', 'index.html'), '<!doctype html><title>Superglass</title>')
  const running = await startServer({ dir: path.join(root, 'workspace'), port: 0, watch: false, appDir: path.join(root, 'page'), agentConfig })
  await running.workspace.create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'service', label: 'API' }] })
  return running
}

/** A turn as a chat's record says it once it is over. */
export interface EndedTurn {
  turn: number
  text: string
  error?: string
  ok?: boolean
}

/** Sends a message about "flow" to a chat of such a server, as a script does, and answers its turn once it is over. */
export async function turnEnded(running: RunningServer, chatId: string, body: Record<string, unknown>): Promise<EndedTurn> {
  const chat = `${running.url}/api/agent/chats/${chatId}`
  const taken = await fetch(`${chat}/turns`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ diagram: 'flow', ...body }) })
  if (taken.status !== 202) throw new Error(`The message was not taken: ${taken.status} ${await taken.text()}`)
  for (let tries = 0; tries < 400; tries++) {
    const said = (await (await fetch(chat)).json()) as { running: number | null; turns: EndedTurn[] }
    if (said.running === null) return said.turns[said.turns.length - 1]
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
  throw new Error('The turn did not end.')
}
