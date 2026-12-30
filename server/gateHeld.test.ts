import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { startServer } from './app'
import type { RunningServer, ServerOptions } from './app'
import { gateWords } from './updateGate'

/** What the server's own doors do with the gate of ./updateGate.ts: which requests it refuses while it is held, and what counts as work. */

let root: string
let open: RunningServer | undefined
beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'gate-'))
})
afterEach(() => open?.close())
afterAll(() => rm(root, { recursive: true, force: true }))

const serving = async (options: ServerOptions): Promise<RunningServer> => (open = await startServer({ dir: path.join(root, 'diagrams'), port: 0, watch: false, ...options }))
const ask = (url: string, address: string, init: RequestInit = {}): Promise<Response> => fetch(`${url}/api/${address}`, { method: 'POST', ...init })

describe('the gate at the doors of the server', () => {
  it('while it is held, a turn, a trial, an export, an upload and the like are answered 503 with when to ask again, and everything else as before', async () => {
    const running = await serving({ agents: false })
    await running.workspace.create({ id: 'checkout', name: 'Checkout' })
    const letIn = running.gate.hold()
    for (const address of ['diagrams/checkout/export', 'files?name=a.txt', 'agent/chats/c1/turns', 'agent/harnesses/fake/trial', 'pack-install', 'linked', 'voice/hear']) {
      const refused = await ask(running.url, address, { body: '{"format":"json"}' })
      expect([address, refused.status, refused.headers.get('retry-after'), await refused.json()]).toEqual([address, 503, '60', { error: gateWords.held }])
    }
    expect((await ask(running.url, 'diagrams/checkout/ops', { body: '{"ops":[{"op":"addShape","label":"Orders"}]}' })).status).toBe(200)
    letIn()
    const exported = await ask(running.url, 'diagrams/checkout/export', { body: '{"format":"json"}' })
    expect(exported.status).toBe(200)
    await exported.arrayBuffer()
    expect(running.gate.blocked()).toBeNull()
  })

  it('a turn that began before counts as at work until its program has ended', async () => {
    const agentConfig = path.join(root, 'agents.json')
    const standInAgent = fileURLToPath(new URL('./agent/fake-harness.mjs', import.meta.url))
    await writeFile(agentConfig, JSON.stringify({ default: 'fake', harnesses: [{ id: 'fake', name: 'Stand-in agent', program: process.execPath, args: [standInAgent, '--system', '{systemPrompt}', '--session-id', '{session}'], stdin: 'prompt', output: 'claude-stream-json' }] }))
    const running = await serving({ agentConfig })
    await running.workspace.create({ id: 'talked-about', name: 'Talked about' })
    const began = await ask(running.url, 'agent/chats/c1/turns', { body: JSON.stringify({ diagram: 'talked-about', message: 'fake:slow', harness: 'fake' }) })
    expect(began.status).toBe(202)
    expect(running.gate.blocked()).toBe(gateWords.underWay('turn'))
    await fetch(`${running.url}/api/agent/chats/c1/turn`, { method: 'DELETE' })
    await vi.waitFor(() => expect(running.gate.blocked()).toBeNull(), { timeout: 10_000 })
  })
})
