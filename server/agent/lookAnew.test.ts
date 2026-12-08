import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { RunningServer } from '../app'
import { DETECT_ANEW_FOR_MS, DETECT_FOR_MS } from './index'
import { rowClock } from './testing/clock'
import { serveScratch } from './testing/scratch'

/**
 * How often the server starts an agent's program to look for it. A look anew (`?refresh=1`: the chat's "Check
 * again", "Look again" in Settings) starts each installed agent's program for its version: presses one after the
 * other must not start it once a press, and the look that the page asks for after a turn must still look.
 *
 * The one agent here is a stand-in that writes a line into a file each time it is started for its version, and
 * answers a message as the suite's stand-in does. Nothing else can be started: while the rows run, this process
 * finds programs in the row's own folder alone, and its home is a scratch folder. A shell script, so not on Windows.
 */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-harness.mjs')
const ANEW = '/api/agent/harnesses?refresh=1'
const PLAIN = '/api/agent/harnesses'

let root: string
let server: RunningServer
let clock: ReturnType<typeof rowClock>
const outside: Record<string, string | undefined> = {}

/** How often the stand-in was started for its version since the server began. */
const starts = async (): Promise<number> => (await readFile(path.join(root, 'starts'), 'utf8').catch(() => '')).split('\n').filter(Boolean).length

async function call(method: string, pathname: string, body?: unknown): Promise<{ status: number; body: any }> {
  const response = await fetch(server.url + pathname, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

/** Sends the stand-in a message and waits until its turn has ended. */
async function turnEnds(chatId: string): Promise<void> {
  const started = await call('POST', `/api/agent/chats/${chatId}/turns`, { diagram: 'flow', message: 'fake:hello', harness: 'counted' })
  expect(started.status, JSON.stringify(started.body)).toBe(202)
  await expect.poll(async () => (await call('GET', `/api/agent/chats/${chatId}`)).body.running, { timeout: 15_000 }).toBeNull()
}

describe.skipIf(process.platform === 'win32')('how often a look for the agents starts an agent\'s program', () => {
  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'arch3d-look-anew-'))
    const bin = path.join(root, 'bin')
    await mkdir(bin, { recursive: true })
    const program = path.join(bin, 'counted-agent')
    await writeFile(program, `#!/bin/sh\nif [ "$1" = "--version" ]; then echo started >> "${path.join(root, 'starts')}"; echo "counted-agent 1.0"; exit 0; fi\nexec "${process.execPath}" "${FAKE}" "$@"\n`)
    await chmod(program, 0o755)
    for (const [variable, value] of [['PATH', bin], ['HOME', root]]) {
      outside[variable] = process.env[variable]
      process.env[variable] = value
    }
    const agentConfig = path.join(root, 'agent.json')
    await writeFile(agentConfig, JSON.stringify({ default: 'counted', harnesses: [{ id: 'counted', name: 'Counted agent', program, args: ['--system', '{systemPrompt}', '--session-id', '{session}', '--folder', '{workdir}'], stdin: 'prompt', output: 'claude-stream-json' }] }))
    server = await serveScratch(root, { agentConfig })
    clock = rowClock()
  })

  afterAll(async () => {
    clock.back()
    await server.close()
    for (const [variable, value] of Object.entries(outside)) {
      if (value === undefined) delete process.env[variable]
      else process.env[variable] = value
    }
    await rm(root, { recursive: true, force: true })
  })

  // Whatever the row before left: this row's first look is past every bound.
  beforeEach(() => clock.on(DETECT_FOR_MS))

  it('starts no real agent\'s program: the stand-in is the one agent that is installed', async () => {
    const { body } = await call('GET', ANEW)
    expect(body.configError).toBeUndefined()
    expect(body.harnesses.filter((harness: { installed: boolean }) => harness.installed).map((harness: { id: string }) => harness.id)).toEqual(['counted'])
    expect(body.harnesses[0]).toMatchObject({ id: 'counted', name: 'Counted agent', version: 'counted-agent 1.0' })
  })

  it('answers an ask to look anew from the last look while that is younger than two seconds, and looks again after them', async () => {
    const before = await starts()
    await call('GET', ANEW)
    await call('GET', ANEW)
    clock.on(DETECT_ANEW_FOR_MS - 1)
    const kept = await call('GET', ANEW)
    expect(await starts(), 'three asks anew within the bound').toBe(before + 1)
    expect(kept.body.harnesses[0]).toMatchObject({ id: 'counted', installed: true, version: 'counted-agent 1.0' })
    clock.on(1)
    await call('GET', ANEW)
    expect(await starts(), 'an ask anew two seconds after the last look').toBe(before + 2)
  })

  it('answers an ask that is not for a look anew from the last look for half a minute, as before', async () => {
    const before = await starts()
    await call('GET', PLAIN)
    clock.on(DETECT_FOR_MS - 1)
    await call('GET', PLAIN)
    expect(await starts(), 'two plain asks within half a minute').toBe(before + 1)
    clock.on(1)
    await call('GET', PLAIN)
    expect(await starts(), 'a plain ask half a minute after the last look').toBe(before + 2)
  })

  it('looks at an ask anew once a turn of the agent has ended, however young the last look: the page asks so right after a turn', async () => {
    const before = await starts()
    await call('GET', ANEW)
    await turnEnds('after-a-turn')
    expect(await starts(), 'the turn itself is answered from the last look').toBe(before + 1)
    await call('GET', ANEW)
    expect(await starts(), 'the ask anew after the turn, on a clock that stood still').toBe(before + 2)
    // And that look is kept as any other: a second ask anew right after it starts nothing.
    await call('GET', ANEW)
    expect(await starts()).toBe(before + 2)
  })
})
