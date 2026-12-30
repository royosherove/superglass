import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { RunningServer } from '../server'
import { handOverWords, LAID, START_WORD } from '../server/handOver'
import { EXIT } from './errors'
import { homeOf } from './host/testing'
import type { Io } from './io'
import { run } from './run'

/** How `serve` reads the way it was started. That a server in the background is followed by another is e2e/update-handover.spec.ts. */

let root: string
beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-restarts-'))
})
afterAll(() => rm(root, { recursive: true, force: true }))

/** Runs `serve` in this process until `body` is done with its server. */
async function served(env: NodeJS.ProcessEnv, body: (running: RunningServer) => Promise<void>): Promise<{ code: number; env: NodeJS.ProcessEnv; err: string }> {
  let says = ''
  let ran: Promise<void> | undefined
  const io: Io = {
    out: () => undefined,
    err: (text) => void (says += text),
    outBytes: () => undefined,
    readStdin: async () => '',
    env: { SUPERGLASS_PORT: '1', ...env },
    cwd: root,
    home: homeOf(root),
    serving: (running) => void (ran = body(running).finally(() => running.close())),
  }
  const code = await run(['serve', '--port', '0', '--dir', path.join(root, 'diagrams')], io)
  await ran
  return { code, env: io.env, err: says }
}

it('a server that a person runs in front of them starts no other one: it says to start it again, and goes on', async () => {
  const { code } = await served({}, async (running) => {
    expect(await running.handOver()).toEqual({ state: 'stayed', says: handOverWords.byHand })
    expect((await fetch(`${running.url}/api/health`)).status).toBe(200)
  })
  // A server that is closed from within ends its command, as one that a signal closes does.
  expect(code).toBe(EXIT.ok)
})

it('a server in the background is told so by one variable, which is gone from its environment before it stands', async () => {
  const { env } = await served({ [START_WORD]: LAID }, async (running) => {
    const over = running.gate.begin('upload')
    // It is not refused for how it was started, but for the work that is under way.
    expect(await running.handOver()).toMatchObject({ state: 'stayed', says: expect.stringContaining('A file is being added.') })
    over()
  })
  expect(env).not.toHaveProperty(START_WORD)
})

it('a process that holds the word of a successor and has no server behind it starts none', async () => {
  const { code, err, env } = await served({ [START_WORD]: 'c3'.repeat(32) }, async () => undefined)
  expect(code).toBe(EXIT.failed)
  expect(err).toContain('it goes on by itself')
  expect(env).not.toHaveProperty(START_WORD)
})
