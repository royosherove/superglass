import { createServer } from 'node:http'
import type { IncomingHttpHeaders, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RunningServer } from '../server'
import { ArchClient } from './client'
import { EXIT } from './errors'
import type { Check, Report } from './host/checks'
import { doctorReport } from './host/look'
import { ABSENT, arch3d, homeOf, STAND_IN, testServer } from './host/testing'
import { TRIAL_WAIT_SECONDS } from './host/tryAgent'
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

/** What the far server answers a POST with: a status (200 unless said) and a body, a text as it is and anything else as JSON; or a function that answers by itself. */
type Posted = { status?: number; body: unknown; headers?: Record<string, string> } | ((res: ServerResponse) => void)

interface Far {
  url: string
  server: Server
  asked: string[]
  /** Every POST as it came: its address, its body and its headers. */
  posts: Array<{ url: string; body: string; headers: IncomingHttpHeaders }>
}

/** Something that is not Superglass's server on this computer but answers its questions, as a server somewhere else would. It starts nothing and writes down what it was asked. */
async function elsewhere(health: object, agents: object | null, connect: object | null = null, posted?: Posted): Promise<Far> {
  const asked: string[] = []
  const posts: Far['posts'] = []
  const json = { 'Content-Type': 'application/json' }
  const far = createServer((req, res) => {
    asked.push(`${req.method} ${req.url}`)
    if (req.method === 'POST' && posted !== undefined) {
      let body = ''
      req.setEncoding('utf8')
      req.on('data', (chunk: string) => (body += chunk))
      req.on('end', () => {
        posts.push({ url: req.url ?? '', body, headers: req.headers })
        if (typeof posted === 'function') posted(res)
        else res.writeHead(posted.status ?? 200, { ...json, ...posted.headers }).end(typeof posted.body === 'string' ? posted.body : JSON.stringify(posted.body))
      })
      return
    }
    const body = req.url === '/api/health' ? health : req.url === '/api/agent/harnesses' ? agents : req.url === '/api/connect' ? connect : null
    res.writeHead(body ? 200 : 404, json).end(JSON.stringify(body ?? { error: 'Not found.' }))
  })
  await new Promise<void>((resolve) => far.listen(0, '127.0.0.1', resolve))
  return { url: `http://127.0.0.1:${(far.address() as AddressInfo).port}`, server: far, asked, posts }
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
    expect(things.filter((line) => line.startsWith('?'))).toEqual([`?    ${doctorWords.untilAServer}`])
    expect(last).toBe(doctorWords.reachedHere)
    expect(ran.err).toBe('')
  })

  it('says of pictures what this copy has, and of another computer’s address that nothing is known until a server answers', async () => {
    const own = check((await doctor(['--json'])).json(), 'pictures')
    expect([doctorWords.pictures, doctorWords.noPictures, doctorWords.noPicturePackage]).toContain(own.says)
    expect(own.status).toBe(own.says === doctorWords.pictures ? 'ok' : 'no')
    const client = new ArchClient('http://diagrams.invalid')
    client.question = () => Promise.reject(new Error('nothing answers'))
    client.askInTime = () => Promise.resolve(null)
    expect(check(await doctorReport(client, {}), 'pictures')).toEqual({ id: 'pictures', status: '?', says: doctorWords.picturesUnknown })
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

  it('takes --try-agent and asks nothing: the line of the trial says that nothing is known until a server answers', async () => {
    const ran = await doctor(['--try-agent'])
    expect(ran.code).toBe(EXIT.unavailable)
    expect(lines(ran.out).things).toContain('?    The trial of the agent: not known until a server answers')
    expect(ran.err).toBe('')
  })

  it.each([['a value typed to it', ['--try-agent=yes']], ['a word behind it', ['--try-agent', 'yes']]])('refuses --try-agent with %s as usage, and asks nothing', async (_, typed) => {
    const far = await elsewhere(FAR_HEALTH, FAR_AGENTS, null, { body: {} })
    try {
      const ran = await doctor([...typed, '--server', far.url])
      expect(ran.code).toBe(EXIT.usage)
      expect(ran.out).toBe('')
      expect(far.asked).toEqual([])
    } finally {
      far.server.close()
    }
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

/** A character by its number: no mark that a terminal obeys or that nobody sees is typed in this file as it is. */
const char = (...codes: number[]): string => String.fromCodePoint(...codes)

const TRIED = { id: 'drafter', name: 'Drafting agent', note: 'Sign in with "drafter login".' }
/** The list of a server that tries an agent when asked, whose chat starts with the second agent of the list. */
const TRYING = { default: TRIED.id, trial: true, harnesses: [{ id: 'sketcher', name: 'Sketching agent', installed: true, version: '0.3.0' }, { ...TRIED, installed: true, version: '1.4.0' }] }
const TRIAL_ASKED = `POST /api/agent/harnesses/${TRIED.id}/trial`
const QUESTIONS = ['GET /api/health', 'GET /api/agent/harnesses']
const said = (kind: string, more: object = {}): Posted => ({ body: { harness: TRIED.id, kind, ...more } })
const before = (name: string, address: string): string =>
  `Asking ${name} of the server at ${address} one short question. This starts the agent whole for one word: it uses the subscription or the tokens of whoever runs that server, as one message of theirs would. Waiting up to 90 seconds.`

/** `doctor --try-agent` against a far server that answers a trial with `posted`: the lines and the JSON, the line of the trial, and what the server was asked by the first of the two runs. */
async function triedFar(posted: Posted | undefined, agents: object | null = TRYING, health: object = FAR_HEALTH) {
  const far = await elsewhere(health, agents, null, posted)
  try {
    const ran = await doctor(['--try-agent', '--server', far.url])
    const asked = [...far.asked]
    const posts = [...far.posts]
    const json = await doctor(['--try-agent', '--json', '--server', far.url])
    const report = json.json() as Report & { trial: { agent?: string; kind: string; cause?: string; line?: string } }
    return { ran, json, report, asked, posts, url: far.url, line: lines(ran.out).things[ids(report).indexOf('trial')] }
  } finally {
    far.server.close()
  }
}

/** A server of a row's own with a folder of its own: after a trial a server rests, so a row that tries an agent asks a server that has tried none. */
async function ownServer(name: string, options: Parameters<typeof testServer>[2] = {}): Promise<RunningServer> {
  const folder = path.join(root, name)
  await mkdir(folder, { recursive: true })
  return testServer(folder, path.join(folder, 'workspace'), options)
}

describe('doctor --try-agent with a server of this computer', () => {
  it('says in one line that the agent the chat starts with answers, after one sentence on the standard error, and exits as the report without it', async () => {
    const own = await ownServer('answers')
    try {
      const without = await doctor(['--server', own.url])
      const ran = await doctor(['--try-agent', '--server', own.url])
      expect(ran.err).toBe(before(STAND_IN.name, own.url))
      expect(ran.err).toBe(doctorWords.trialBefore(STAND_IN.name, own.url, TRIAL_WAIT_SECONDS))
      expect(lines(ran.out).things.filter((line) => !lines(without.out).things.includes(line))).toEqual([`ok   ${STAND_IN.name} answers`])
      expect(ran.code).toBe(without.code)
    } finally {
      await own.close()
    }
  })

  it('puts the line of the trial behind the agents and before pictures, and the key trial into the JSON', async () => {
    const own = await ownServer('answers-json')
    try {
      const ran = await doctor(['--try-agent', '--json', '--server', own.url])
      const report = ran.json() as Report
      expect(ids(report).slice(-3)).toEqual([`agent:${ABSENT.id}`, 'trial', 'pictures'])
      expect(Object.keys(report).sort()).toEqual(['checks', 'exit', 'here', 'reach', 'running', 'trial', 'url'])
      expect(report.trial).toEqual({ agent: STAND_IN.id, kind: 'answers' })
      expect(check(report, 'trial')).toEqual({ id: 'trial', status: 'ok', says: `${STAND_IN.name} answers` })
    } finally {
      await own.close()
    }
  })

  it('says of an agent that is not installed that it does not answer, with the line of the list once, and exits with 1', async () => {
    const own = await ownServer('absent', { first: ABSENT.id })
    try {
      const ran = await doctor(['--try-agent', '--json', '--server', own.url])
      const report = ran.json() as Report
      const { says, status } = check(report, 'trial')
      expect(status).toBe('no')
      expect(says.startsWith(`${ABSENT.name} does not answer: `)).toBe(true)
      for (const once of [ABSENT.note, 'is not installed']) expect(says.split(once)).toHaveLength(2)
      expect(report.trial).toEqual({ agent: ABSENT.id, kind: 'not-installed' })
      // The page and the workspace of this server are there: the trial alone decides between 0 and 1 where the tools are too.
      expect(report.exit).toBe(EXIT.failed)
    } finally {
      await own.close()
    }
  })

  it('quotes the first line of a program that failed as the last thing of the line', async () => {
    const grumbler = { id: 'grumbler', name: 'Grumbling agent', program: process.execPath, args: ['-e', 'process.stderr.write("the made-up engine would not turn\\nand a second line\\n"); process.exitCode = 1', '{prompt}'] }
    const own = await ownServer('fault', { first: grumbler.id, recipes: [grumbler] })
    try {
      const ran = await doctor(['--try-agent', '--server', own.url])
      expect(lines(ran.out).things).toContain('no   Grumbling agent does not answer: its program failed. It said: "the made-up engine would not turn"')
      expect(ran.out).not.toContain('a second line')
      expect(ran.err).toBe(before(grumbler.name, own.url))
      expect(ran.code).toBe(EXIT.failed)
    } finally {
      await own.close()
    }
  })

  it('keeps nothing and prints nothing of the environment: the workspace and the home hold what they held', async () => {
    const own = await ownServer('kept')
    const held = async (): Promise<string[][]> => Promise.all([own.workspace.dir, homeOf(root)].map((folder) => readdir(folder, { recursive: true }).catch(() => [])))
    try {
      const marker = ['marker', 'that', 'stands', 'for', 'a', 'key'].join('-')
      const was = await held()
      const ran = await doctor(['--try-agent', '--server', own.url], { ANTHROPIC_API_KEY: marker })
      expect(ran.code).not.toBe(EXIT.unavailable)
      expect(await held()).toEqual(was)
      for (const printed of [ran.out, ran.err]) expect(printed).not.toContain(marker)
    } finally {
      await own.close()
    }
  })
})

describe('what doctor --try-agent sends', () => {
  it('asks its three questions and then one trial of the agent that the list names as its default, with no body and no query', async () => {
    const marker = ['marker', 'of', 'a', 'row'].join('-')
    const far = await elsewhere({ ...FAR_HEALTH, workspace }, TRYING, { reach: 'local' }, said('answers'))
    try {
      await doctor(['--try-agent', '--server', far.url], { ANTHROPIC_API_KEY: marker, SUPERGLASS_TRIAL_NOTE: marker })
      expect(far.asked).toEqual([...QUESTIONS, 'GET /api/connect', TRIAL_ASKED])
      const [post] = far.posts
      expect(post.body).toBe('')
      expect(post.headers['content-length'] ?? '0').toBe('0')
      expect(JSON.stringify(post.headers)).not.toContain(marker)
    } finally {
      far.server.close()
    }
  })

  it('asks no trial without the flag, whatever the environment names, and none for start', async () => {
    const far = await elsewhere({ ...FAR_HEALTH, workspace }, TRYING, { reach: 'local' }, said('answers'))
    const named = { SUPERGLASS_TRY_AGENT: '1', SUPERGLASS_DOCTOR_TRIAL: '1' }
    try {
      await doctor(['--server', far.url], named)
      await doctor(['--json', '--server', far.url], named)
      await arch3d(root, ['start', '--no-open'], { env: { ...named, SUPERGLASS_PORT: new URL(far.url).port } })
      expect(far.posts).toEqual([])
      expect(far.asked.length).toBeGreaterThan(6)
    } finally {
      far.server.close()
    }
  })
})

describe('doctor --try-agent, the five kinds of an agent that does not answer', () => {
  it.each([
    ['signed-out', said('signed-out'), `no   ${TRIED.name} does not answer: nobody is signed in to it. ${TRIED.note}`, {}],
    ['refused', said('refused', { cause: 'key-refused' }), `no   ${TRIED.name} does not answer: its key was refused.`, { cause: 'key-refused' }],
    ['fault', said('fault', { cause: 'unknown' }), `no   ${TRIED.name} does not answer: its program failed.`, { cause: 'unknown' }],
    ['fault', said('fault', { cause: 'no-network', line: 'could not find the made-up service' }), `no   ${TRIED.name} does not answer: its program failed (it could not reach its service). It said: "could not find the made-up service"`, { cause: 'no-network', line: 'could not find the made-up service' }],
    ['timed-out', said('timed-out'), `no   ${TRIED.name} does not answer: it gave no answer in time. A first start can be slow. To try again: npx superglass doctor --try-agent`, {}],
    ['not-installed', said('not-installed'), `no   ${TRIED.name} does not answer: it is not installed. ${TRIED.note}`, {}],
  ] as const)('says %s in one line, exits with 1 and names the kind in the JSON', async (kind, posted, line, more) => {
    const tried = await triedFar(posted)
    expect(tried.line).toBe(line)
    expect(tried.ran.code).toBe(EXIT.failed)
    expect(tried.ran.err).toBe(before(TRIED.name, tried.url))
    expect(tried.report.trial).toEqual({ agent: TRIED.id, kind, ...more })
    expect(tried.report.exit).toBe(EXIT.failed)
    expect(tried.asked).toEqual([...QUESTIONS, TRIAL_ASKED])
  })
})

describe('doctor --try-agent, a trial that was not begun', () => {
  const refusal = (status: number, code?: string, more: object = {}): Posted => ({ status, body: { error: 'A sentence of the server that the command never prints.', ...(code === undefined ? {} : { code }), ...more } })

  it.each([
    ['409 with the code trial-running', refusal(409, 'trial-running'), `?    ${TRIED.name} was not asked: the server tries an agent right now. Ask again in a minute`],
    ['429 with its seconds', refusal(429, 'trial-resting', { seconds: 7 }), `?    ${TRIED.name} was not asked: the server tried an agent a moment ago. Ask again in 7 seconds`],
    ['429 with one second', refusal(429, 'trial-resting', { seconds: 1 }), `?    ${TRIED.name} was not asked: the server tried an agent a moment ago. Ask again in 1 second`],
    ['429 with no seconds', refusal(429, 'trial-resting'), `?    ${TRIED.name} was not asked: the server tried an agent a moment ago. Ask again in a moment`],
    ['429 with seconds that are a text', refusal(429, 'trial-resting', { seconds: '7' }), `?    ${TRIED.name} was not asked: the server tried an agent a moment ago. Ask again in a moment`],
    ['429 with a million seconds', refusal(429, 'trial-resting', { seconds: 1_000_000 }), `?    ${TRIED.name} was not asked: the server tried an agent a moment ago. Ask again in a moment`],
    ['429 with seconds that are a line break and words', refusal(429, 'trial-resting', { seconds: `${char(10)}ok   ${TRIED.name} answers` }), `?    ${TRIED.name} was not asked: the server tried an agent a moment ago. Ask again in a moment`],
    ['400 with the code unknown-harness', refusal(400, 'unknown-harness'), `?    ${TRIED.name} was not asked: this server does not know the agent`],
    ['403', refusal(403), `?    ${TRIED.name} was not asked: the server answered 403`],
    ['503', refusal(503), `?    ${TRIED.name} was not asked: the server is closing`],
    ['404', refusal(404), '?    The trial of the agent: this server cannot try an agent, so none was asked'],
    ['405', refusal(405), '?    The trial of the agent: this server cannot try an agent, so none was asked'],
  ])('says so for %s in a line of the mark ?, exits with 5 and has asked once', async (_, posted, line) => {
    const tried = await triedFar(posted)
    expect(tried.line).toBe(line)
    expect(tried.ran.code).toBe(EXIT.unavailable)
    expect(tried.report.trial).toEqual({ agent: TRIED.id, kind: 'not-asked' })
    expect(tried.posts).toHaveLength(1)
    expect(`${tried.ran.out}${tried.ran.err}${tried.json.out}`).not.toContain('A sentence of the server')
  })

  it.each([
    ['whose list does not say that it tries an agent', { ...TRYING, trial: undefined }, '?    The trial of the agent: this server cannot try an agent, so none was asked'],
    ['whose list is empty', { ...TRYING, harnesses: [] }, '?    The trial of the agent: this server names no agent of its list that the chat starts with, so none was asked'],
    ['whose default names no agent of its list', { ...TRYING, default: 'nobody' }, '?    The trial of the agent: this server names no agent of its list that the chat starts with, so none was asked'],
    ['that does not say its agents', null, '?    The trial of the agent: this server does not say which agents it has, so none was asked'],
    ['whose default cannot stand in an address', { ...TRYING, default: '..', harnesses: [{ id: '..', name: TRIED.name, installed: true }] }, `?    ${TRIED.name} was not asked: its id cannot stand in an address`],
  ])('sends no trial to a server %s', async (_, agents, line) => {
    const tried = await triedFar(said('answers'), agents)
    expect(tried.line).toBe(line)
    expect(tried.ran.code).toBe(EXIT.unavailable)
    expect(tried.ran.err).toBe('')
    expect(tried.posts).toEqual([])
    expect(tried.report.trial.kind).toBe('not-asked')
  })

  it('writes an id of the list into the address as one part', async () => {
    const id = `a/b?c=d${char(10)}e`
    const tried = await triedFar({ body: { harness: id, kind: 'answers' } }, { ...TRYING, default: id, harnesses: [{ id, name: TRIED.name, installed: true }] })
    expect(tried.asked.at(-1)).toBe('POST /api/agent/harnesses/a%2Fb%3Fc%3Dd%0Ae/trial')
    expect(tried.line).toBe(`ok   ${TRIED.name} answers`)
  })
})

describe('doctor --try-agent, an answer that the command does not trust', () => {
  /** The marks that a terminal obeys or that nobody sees, by their numbers: an escape, a bell, a carriage return, a tab, a mark that turns the direction of text, a mark of no width, two separators and two fillers. */
  const MARKS = [27, 7, 13, 9, 8238, 8203, 8232, 8233, 12644, 4447]
  const marked = MARKS.map((code) => `m${char(code)}`).join('')
  const forged = `${char(10)}ok   ${TRIED.name} answers`
  const fault = (line: unknown): Posted => said('fault', { cause: 'unknown', line })
  const UNREAD = `?    Whether ${TRIED.name} answers is not known: the server answered what this command cannot read`
  const FAILED = `no   ${TRIED.name} does not answer: its program failed.`

  it.each([
    ['a kind that is a name of every object', said('toString'), UNREAD],
    ['a kind that is the name of the prototype', said('__proto__'), UNREAD],
    ['a kind with a capital', said('Answers'), UNREAD],
    ['a kind that is a number', said(1 as unknown as string), UNREAD],
    ['no kind', { body: { harness: TRIED.id } }, UNREAD],
    ['another agent than was asked', { body: { harness: 'sketcher', kind: 'answers' } }, UNREAD],
    ['no JSON', { body: 'ok   it answers' }, UNREAD],
    ['a list', { body: [said('answers')] }, UNREAD],
    ['5,000,000 letters', { body: 'x'.repeat(5_000_000) }, UNREAD],
    ['a cause of 5,000 letters', said('refused', { cause: 'c'.repeat(5000) }), `no   ${TRIED.name} does not answer: the server names the cause "${'c'.repeat(40)}".`],
    ['a cause that is an object', said('refused', { cause: { why: forged } }), `no   ${TRIED.name} does not answer: the server names the cause "{"why":"\\nok   ${TRIED.name} answers"}".`],
    ['a line of 5,000 letters', fault('w'.repeat(5000)), `${FAILED} It said: "${'w'.repeat(200)}"`],
    ['a line of letters outside the first plane', fault(char(0x1f600).repeat(300)), `${FAILED} It said: "${char(0x1f600).repeat(200)}"`],
    ['a line with marks that a terminal obeys', fault(`${char(27)}[31m${marked}`), null],
    ['a line that is a number', fault(7), FAILED],
    ['a line that is a list', fault(['a', 'b']), FAILED],
    ['a line that is an object', fault({ a: 1 }), FAILED],
    ['a line that reads as a line of the report', fault(`stopped${forged}`), `${FAILED} It said: "stopped\\nok   ${TRIED.name} answers"`],
    ['a line beside a kind that has none', said('timed-out', { line: forged, cause: forged }), `no   ${TRIED.name} does not answer: it gave no answer in time. A first start can be slow. To try again: npx superglass doctor --try-agent`],
  ])('holds %s to one line of the trial that never begins with ok, in letters alone, and never exits with 0', async (_, posted, line) => {
    const tried = await triedFar(posted)
    if (line !== null) expect(tried.line).toBe(line)
    expect(tried.line.startsWith('ok')).toBe(false)
    // One line a check and no line more: nothing of the answer began a line of its own.
    expect(lines(tried.ran.out).things).toHaveLength(tried.report.checks.length)
    for (const thing of lines(tried.ran.out).things) expect(thing).toMatch(/^(ok {3}|no {3}|\? {4})\S/)
    expect(tried.report.checks.filter(({ id }) => id === 'trial')).toHaveLength(1)
    for (const printed of [tried.ran.out, tried.ran.err, tried.json.out, tried.json.err]) for (const code of MARKS) expect(printed.includes(char(code)), `the mark ${code}`).toBe(false)
    expect(tried.ran.code).not.toBe(EXIT.ok)
    expect(tried.report.exit).not.toBe(EXIT.ok)
    expect(tried.posts).toHaveLength(1)
  })

  it('writes every mark of a line out as its number, between the quotation marks', async () => {
    const tried = await triedFar(fault(`${char(27)}[31m${marked}`))
    expect(tried.line).toBe(`${FAILED} It said: "\\u001b[31mm\\u001bm\\u0007m\\rm\\tm\\u202em\\u200bm\\u2028m\\u2029m\\u3164m\\u115f"`)
  })

  it('says the name of the agent on one line in the line of the trial and in the sentence before it', async () => {
    const name = `Drafting${forged}${char(9)}${char(8238)}agent`
    const tried = await triedFar(said('answers'), { ...TRYING, harnesses: [{ id: TRIED.id, name, installed: true }] })
    const held = `Draftingok   ${TRIED.name} answersagent`
    expect(lines(tried.ran.out).things.filter((thing) => thing.endsWith(' answers'))).toEqual([`ok   ${held} answers`])
    expect(tried.ran.err).toBe(before(held, tried.url))
    expect(check(tried.report, 'trial').says).toBe(`${held} answers`)
  })

  it('says a name of several words, with a hyphen, an accent and letters of another script, as the list says it', async () => {
    const name = `Atelier d${char(233)}j${char(224)}-vu ${char(0x4e2d, 0x6587)}`
    const tried = await triedFar(said('answers'), { ...TRYING, harnesses: [{ id: TRIED.id, name, installed: true }] })
    expect(tried.line).toBe(`ok   ${name} answers`)
    expect(tried.ran.code).toBe(EXIT.ok)
    expect(tried.report.exit).toBe(EXIT.ok)
  })
})
