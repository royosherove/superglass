import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RunningServer } from '../server'
import { EXIT } from './errors'
import type { Check, Report } from './host/checks'
import { ABSENT, arch3d, STAND_IN, testServer } from './host/testing'
import { doctorWords, NOT_SEEN } from './host/words'

/** `superglass doctor` as a person runs it: against no server, a server of this computer, a second one, and one that is somewhere else. */

let root: string
let workspace: string
let server: RunningServer

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-doctor-'))
  workspace = path.join(root, 'workspace')
  server = await testServer(root, workspace)
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
})

const doctor = (args: string[] = [], env: NodeJS.ProcessEnv = {}) => arch3d(root, ['doctor', ...args], { env })
const ids = (report: Report): string[] => report.checks.map((check) => check.id)
const check = (report: Report, id: string): Check => report.checks.find((candidate) => candidate.id === id) as Check

/** The lines of a report: every line but the last two begins with its mark; then an empty line and who can reach the app. */
function lines(out: string): { things: string[]; last: string } {
  const all = out.split('\n')
  expect(all.at(-2)).toBe('')
  return { things: all.slice(0, -2), last: all.at(-1) as string }
}

/** Something that is not Superglass's server on this computer but answers its two questions, as a server somewhere else would. */
async function elsewhere(health: object, agents: object | null, connect: object | null = null): Promise<{ url: string; server: Server; asked: string[] }> {
  const asked: string[] = []
  const far = createServer((req, res) => {
    asked.push(`${req.method} ${req.url}`)
    const body = req.url === '/api/health' ? health : req.url === '/api/agent/harnesses' ? agents : req.url === '/api/connect' ? connect : null
    res.writeHead(body ? 200 : 404, { 'Content-Type': 'application/json' }).end(JSON.stringify(body ?? { error: 'Not found.' }))
  })
  await new Promise<void>((resolve) => far.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${(far.address() as AddressInfo).port}`, server: far, asked }
}

const FAR_HEALTH = { ok: true, name: 'arch3d', api: 1, workspace: '/srv/superglass/no-such-folder-here', diagrams: 7, app: true }
const FAR_AGENTS = { default: 'claude', harnesses: [{ id: 'claude', name: 'Claude Code', installed: true, version: '2.1.0' }] }

describe('doctor with no server', () => {
  it('exits with 5, gives the one line that starts the app, and still says who can reach it', async () => {
    const ran = await doctor()
    expect(ran.code).toBe(EXIT.unavailable)
    const { things, last } = lines(ran.out)
    expect(things[1]).toBe('no   No server answers at http://127.0.0.1:1. To start the app on this computer: npx superglass start')
    expect(things.filter((line) => line.includes('npx superglass'))).toHaveLength(1)
    expect(last).toBe(doctorWords.reachedHere)
    expect(ran.err).toBe('')
  })

  it('says a wrong address is wrong, with no stack trace', async () => {
    const ran = await doctor(['--server', 'http://127.0.0.1:9'])
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.out).toContain('no   No server answers at http://127.0.0.1:9.')
    expect(`${ran.out}${ran.err}`).not.toMatch(/\bat .*\(.*:\d+:\d+\)/)
    const notAnAddress = await doctor(['--server', 'ftp://example'])
    expect(notAnAddress.code).toBe(EXIT.usage)
    expect(notAnAddress.err).toContain('is not a server address')
  })

  it('refuses --try-agent like any option it does not have, before it looks at anything', async () => {
    const ran = await doctor(['--try-agent'])
    expect(ran.code).toBe(EXIT.usage)
    expect(ran.err).toContain('"doctor" has no option "--try-agent".')
    expect(ran.out).toBe('')
  })
})

describe('doctor with a server of this computer', () => {
  const here = (): NodeJS.ProcessEnv => ({ SUPERGLASS_PORT: String(server.port) })

  it('says one line a thing, each beginning ok, no or ?, always in one order, and last who can reach the app', async () => {
    const ran = await doctor([], here())
    const { things, last } = lines(ran.out)
    for (const line of things) expect(line).toMatch(/^(ok {3}|no {3}|\? {4})\S/)
    expect(things[1]).toBe(`ok   The server answers at ${server.url}`)
    expect(things[2]).toBe('ok   The page is built and served')
    expect(things[3]).toBe(`ok   Workspace: ${workspace} (0 diagrams)`)
    expect(things[4]).toBe('ok   The workspace can be written')
    expect(things[5]).toBe('ok   Open tabs: 0')
    expect(last).toBe('Reached from: this computer only. Nothing asks who a person is: do not open this port to a network.')
    const report = (await doctor(['--json'], here())).json() as Report
    expect(ids(report)).toEqual(['command', 'server', 'page', 'workspace', 'writable', 'tabs', 'tools', `agent:${STAND_IN.id}`, 'agent:claude', 'agent:kiro', 'agent:codex', 'agent:gemini', `agent:${ABSENT.id}`, 'pictures'])
    // What this computer's disk tells is read for a server that runs here: a plain ok or no, never "?".
    for (const id of ['writable', 'tools', 'pictures']) expect(check(report, id).status).not.toBe('?')
  })

  it('names the agent the chat starts with, and gives for one that is not installed the server’s own line', async () => {
    const report = (await doctor(['--json'], here())).json() as Report
    expect(check(report, `agent:${STAND_IN.id}`)).toMatchObject({ status: 'ok', says: expect.stringMatching(/^Agent: Stand-in agent is installed, version v\d+\S*\. The chat starts with this one; one agent is enough\.$/) })
    // The server's sentence of what to do is in the line once, and so is what is wrong (a newer server's sentence says both).
    const absent = check(report, `agent:${ABSENT.id}`)
    expect(absent.status).toBe('no')
    expect(absent.says.startsWith(`Agent: ${ABSENT.name} is not installed`)).toBe(true)
    for (const once of [ABSENT.note, 'is not installed']) expect(absent.says.split(once)).toHaveLength(2)
  })

  it('prints as JSON the same facts as the lines, and no more', async () => {
    const said = lines((await doctor([], here())).out)
    const report = (await doctor(['--json'], here())).json() as Report
    expect(Object.keys(report).sort()).toEqual(['checks', 'exit', 'here', 'reach', 'running', 'url'])
    expect(report.checks.map(({ status, says }) => `${status.padEnd(5)}${says}`)).toEqual(said.things)
    expect(report.reach).toBe(said.last)
    expect(report).toMatchObject({ url: server.url, running: true, here: true })
  })

  it('exits as its JSON says, with 1 where the page is not built', async () => {
    const pageless = await testServer(root, path.join(root, 'pageless'), { page: false })
    try {
      const ran = await doctor(['--server', pageless.url])
      expect(ran.code).toBe(EXIT.failed)
      expect(ran.out).toContain(`no   ${doctorWords.noPage}`)
      expect(lines(ran.out).last).toBe(doctorWords.reachedHere)
    } finally {
      await pageless.close()
    }
  })

  it('reports the server it was pointed at, not the one on the usual address', async () => {
    const secondFolder = path.join(root, 'second')
    const second = await testServer(root, secondFolder)
    try {
      const ran = await doctor(['--server', second.url], here())
      expect(ran.out).toContain(`ok   The server answers at ${second.url}`)
      expect(ran.out).toContain(`ok   Workspace: ${secondFolder} (0 diagrams)`)
      expect(ran.out).not.toContain(workspace)
      expect((await doctor([], { SUPERGLASS_SERVER: second.url })).out).toContain(`ok   Workspace: ${secondFolder} (0 diagrams)`)
    } finally {
      await second.close()
    }
  })

  it('says the tools of this installation of a server that runs its code', async () => {
    // The test's server runs this checkout's own code, and the checkout's tools are built or not: never "?".
    const report = (await doctor(['--json'], here())).json() as Report
    expect(check(report, 'tools').status).not.toBe('?')
  })

  it('refuses --dir with one sentence, since it looks at a server and never at a folder by itself', async () => {
    const ran = await doctor(['--dir', workspace], here())
    expect(ran.code).toBe(EXIT.usage)
    expect(ran.err).toContain(doctorWords.noFolder)
    expect(ran.out).toBe('')
  })

  it('only looks: no file is written, and nothing of the environment is printed', async () => {
    await mkdir(workspace, { recursive: true })
    const before = await readdir(workspace)
    const marker = 'marker-that-stands-for-a-key'
    const ran = await doctor([], { ...here(), ANTHROPIC_API_KEY: marker })
    const json = await doctor(['--json'], { ...here(), ANTHROPIC_API_KEY: marker })
    expect(await readdir(workspace)).toEqual(before)
    for (const printed of [ran.out, ran.err, json.out, json.err]) expect(printed).not.toContain(marker)
    // No path of this person's home but the workspace's own.
    expect(ran.out.replaceAll(workspace, '')).not.toContain(homedir())
  })

  it.each([
    ['the sum over the diagrams that tabs have open', [{ id: 'checkout', name: 'Checkout', tabs: 2 }, { id: 'billing', name: 'Billing', tabs: 1 }], 'ok   Open tabs: 3'],
    ['0 where no tab has a diagram open', [], 'ok   Open tabs: 0'],
    ['only whole numbers of 0 or more', [{ id: 'a', tabs: 1 }, { id: 'b', tabs: -4 }, { id: 'c', tabs: 1.5 }, { id: 'd', tabs: '7' }, { id: 'e' }, null], 'ok   Open tabs: 1'],
  ])('says how many browser tabs have a diagram open, from the answer that says how the server is reached: %s', async (_, open, said) => {
    const asks = await elsewhere({ ...FAR_HEALTH, workspace }, FAR_AGENTS, { reach: 'local', open })
    try {
      const ran = await doctor(['--server', asks.url])
      expect(lines(ran.out).things[5]).toBe(said)
      expect(asks.asked).toEqual(['GET /api/health', 'GET /api/agent/harnesses', 'GET /api/connect'])
    } finally {
      asks.server.close()
    }
  })

  it.each([
    ['a server that does not list its open diagrams', { ...FAR_HEALTH, workspace: '' }, { reach: 'local' }],
    ['a server whose list is no list', { ...FAR_HEALTH, workspace: '' }, { reach: 'local', open: { tabs: 2 } }],
    ['a server that is not of this computer', FAR_HEALTH, { reach: 'local', open: [{ id: 'checkout', name: 'Checkout', tabs: 2 }] }],
  ])('has no line of open tabs for %s', async (_, health, connect) => {
    const asks = await elsewhere({ ...health, workspace: health.workspace || workspace }, FAR_AGENTS, connect)
    try {
      const report = (await doctor(['--server', asks.url, '--json'])).json() as Report
      expect(ids(report)).not.toContain('tabs')
      expect(ids(report)).toContain('writable')
    } finally {
      asks.server.close()
    }
  })

  it('asks the server its three questions and sends nothing else, so no agent is asked anything', async () => {
    const asks = await elsewhere({ ...FAR_HEALTH, workspace }, FAR_AGENTS)
    try {
      await doctor(['--server', asks.url])
      expect(asks.asked).toEqual(['GET /api/health', 'GET /api/agent/harnesses', 'GET /api/connect'])
    } finally {
      asks.server.close()
    }
  })
})

describe('doctor with a server of this computer that listens beyond it', () => {
  it('says so in its last line, in the lines and in the JSON', async () => {
    // What a server started with --host answers, without opening a port of this machine to a network.
    const open = await elsewhere({ ...FAR_HEALTH, workspace }, FAR_AGENTS, { reach: 'network' })
    try {
      const ran = await doctor(['--server', open.url])
      expect(lines(ran.out).last).toBe(doctorWords.reachedNetwork(`npx superglass stop --server ${open.url}`, ` --port ${new URL(open.url).port}`))
      expect(((await doctor(['--server', open.url, '--json'])).json() as Report).reach).toBe(doctorWords.reachedNetwork(`npx superglass stop --server ${open.url}`, ` --port ${new URL(open.url).port}`))
    } finally {
      open.server.close()
    }
  })
})

describe('doctor with a server that is not on this computer', () => {
  it.each([
    ['one whose workspace is no folder here', FAR_HEALTH, FAR_AGENTS, doctorWords.reachedElsewhere],
    ['one that says it is hosted, though its workspace path is a folder here too', { ...FAR_HEALTH, workspace: tmpdir() }, { ...FAR_AGENTS, place: 'hosted', placeName: 'Team Superglass' }, doctorWords.reachedHosted('Team Superglass')],
  ] as const)('says only what the server says for %s', async (_name, health, agents, reach) => {
    const far = await elsewhere(health, agents)
    try {
      const ran = await doctor(['--server', far.url])
      const { things, last } = lines(ran.out)
      expect(things.filter((line) => line.startsWith('?'))).toEqual([`?    ${doctorWords.writableNotSeen}`, `?    ${doctorWords.toolsNotSeen}`, `?    ${doctorWords.picturesNotSeen}`])
      for (const line of things.filter((thing) => thing.startsWith('?'))) expect(line).toContain(NOT_SEEN)
      const workspaceLine = `ok   Workspace: ${health.workspace} (7 diagrams)`
      expect(things).toContain(workspaceLine)
      expect(things).toContain('ok   Agent: Claude Code is installed, version 2.1.0. The chat starts with this one; one agent is enough.')
      expect(last).toBe(reach)
      expect(ran.code).toBe(EXIT.ok)
      // No path of this computer but the one the server itself named (the temp folder may lie under the home):
      // not this test's folder, not the checkout, not the home.
      const besideTheServersOwn = ran.out.split('\n').filter((line) => line !== workspaceLine).join('\n')
      for (const mine of [root, process.cwd(), homedir()]) expect(besideTheServersOwn).not.toContain(mine)
      const report = (await doctor(['--server', far.url, '--json'])).json() as Report
      expect(report.here).toBe(false)
      expect(report.checks.filter((line) => line.status === '?').map((line) => line.id)).toEqual(['writable', 'tools', 'pictures'])
      expect(report.reach).toBe(reach)
    } finally {
      far.server.close()
    }
  })

  it('says "?" for the agent where the server has no list of agents', async () => {
    const far = await elsewhere(FAR_HEALTH, null)
    try {
      expect((await doctor(['--server', far.url])).out).toContain(`?    ${doctorWords.agentsNotSaid}`)
    } finally {
      far.server.close()
    }
  })
})

describe('doctor with a server that stands behind an address with a sign-in', () => {
  it('says the address people sign in at and what has come through that door, in the lines and in the JSON', async () => {
    const front = { url: 'https://arch3d.example.com', seen: 'health-only', refused: 'site' }
    const behind = await elsewhere({ ...FAR_HEALTH, front }, { ...FAR_AGENTS, place: 'hosted', placeName: 'Team Superglass' })
    try {
      const said = `${doctorWords.addressReached(front.url)}. ${doctorWords.addressRefused('site', front.url)}`
      expect(lines((await doctor(['--server', behind.url])).out).things[2]).toBe(`ok   ${said}`)
      expect(check((await doctor(['--server', behind.url, '--json'])).json() as Report, 'address')).toEqual({ id: 'address', status: 'ok', says: said })
    } finally {
      behind.server.close()
    }
  })
})
