import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../app'
import { TRIAL_FOLDER, TRIAL_QUESTION, TRIAL_REST_SECONDS, TRIAL_STANDING } from './agentTrial'
import { addressVariables } from './childEnv'
import { builtinHarnesses, MCP_SERVER } from './harnesses'
import { serveScratch } from './testing/scratch'

/**
 * The trial of an agent over HTTP: a real server on a free port of 127.0.0.1 over a scratch workspace, started
 * with a config file somebody named, which takes every built-in id for the stand-in (fake-harness.mjs): such a
 * server can start no program of a real agent. Every request is written by node:http, so a header and an
 * address go out as they are written here.
 */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-harness.mjs')
/** A placeholder in a key's place: words that are no key of anything. */
const ROW_KEY = ['placeholder', 'not', 'a', 'key', 'of', 'a', 'trial', '0001', 'abcdefgh'].join('-')
/** A character by its number: none is typed here as it is. */
const char = (code: number): string => String.fromCharCode(code)

interface Answer {
  status: number
  text: string
  body: any
}

let root: string
let server: RunningServer
/** A server whose turns, and so its trials, are held to one second. */
let quick: RunningServer
/** Every answer of every request with its headers, as text: where a key must never be. */
const answers: string[] = []
/** Every line the servers wrote while they ran. */
const lines: string[] = []

/** A request as it is written here; `drop` ends it before its answer, as an asker that goes away. */
function open(at: RunningServer, method: string, pathname: string, sent: { headers?: Record<string, string>; body?: string } = {}): { answered: Promise<Answer>; drop: () => void } {
  const asked = request({ host: '127.0.0.1', port: at.port, method, path: pathname, headers: sent.headers ?? {} })
  const answered = new Promise<Answer>((resolve, reject) => {
    asked.on('error', reject)
    asked.on('response', (response) => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => (text += chunk))
      response.on('end', () => {
        answers.push(text, JSON.stringify(response.headers))
        resolve({ status: response.statusCode ?? 0, text, body: (response.headers['content-type'] ?? '').includes('json') ? JSON.parse(text) : text })
      })
    })
  })
  asked.end(sent.body ?? '')
  return {
    answered,
    drop: () => {
      // The asker that goes away is told nothing: its own error is the going.
      answered.catch(() => undefined)
      asked.destroy()
    },
  }
}

const call = (at: RunningServer, method: string, pathname: string, sent?: { headers?: Record<string, string>; body?: string }): Promise<Answer> => open(at, method, pathname, sent).answered
const trialOf = (id: string): string => `/api/agent/harnesses/${id}/trial`
/** How far the clock that the servers read stands ahead of the real one: a row moves it, and none waits. */
let ahead = 0
const realNow = Date.now.bind(Date)
/** Moves the clock past the wait after a trial. */
const waited = (): void => void (ahead += TRIAL_REST_SECONDS * 1000)
/** A trial that meets no wait after the one before it. */
const tryIt = (id: string, at: RunningServer = server): Promise<Answer> => {
  waited()
  return call(at, 'POST', trialOf(id))
}

const folderOf = (at: RunningServer): string => path.dirname(at.workspace.dir)
/** The records of the starts of one recipe on one server: each start writes a file of its own, named by its session. */
async function startsOf(id: string, at: RunningServer = server): Promise<string[]> {
  const names = (await readdir(folderOf(at))).filter((name) => name.startsWith(`started-${id}-`)).sort()
  return Promise.all(names.map((name) => readFile(path.join(folderOf(at), name), 'utf8')))
}
/** A program that writes down what it was started with (its arguments, its environment, the files of its folder), then answers. */
const WRITES_DOWN = [
  'const fs = require("node:fs"), path = require("node:path")',
  'const under = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? under(path.join(dir, entry.name)) : [[path.relative(process.cwd(), path.join(dir, entry.name)), fs.readFileSync(path.join(dir, entry.name), "utf8")]]))',
  'fs.writeFileSync(process.env.TRIAL_ROW_STARTED, JSON.stringify({ args: process.argv.slice(1), env: process.env, files: Object.fromEntries(under(process.cwd())) }))',
  'console.log("ready")',
].join('; ')

/** The two processes of a stand-in that never ends, once it has written them down. */
async function hanging(id: string, at: RunningServer): Promise<{ pid: number; child: number; cwd: string }> {
  const file = path.join(folderOf(at), `pids-${id}.json`)
  await expect.poll(() => readFile(file, 'utf8').catch(() => ''), { timeout: 20_000 }).toContain('"child"')
  return JSON.parse(await readFile(file, 'utf8'))
}
const runs = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
const bothGone = (pids: { pid: number; child: number }): Promise<void> => expect.poll(() => [pids.pid, pids.child].filter(runs), { timeout: 20_000 }).toEqual([])
const stands = (folder: string): Promise<boolean> =>
  stat(folder).then(
    () => true,
    () => false,
  )

/** The recipes of one server, whose records lie in `folder`. */
function recipes(folder: string): Array<Record<string, unknown>> {
  /** The stand-in as a recipe that speaks in a stream and plays one face. */
  const plays = (id: string, play: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({
    id,
    name: `Trial agent ${id}`,
    program: process.execPath,
    args: [FAKE, '--play', play, '--system', '{systemPrompt}'],
    stdin: 'prompt',
    output: 'claude-stream-json',
    env: { SUPERGLASS_FAKE_WRITES: path.join(folder, `started-${id}-{session}.json`), FAKE_PIDS: path.join(folder, `pids-${id}.json`) },
    ...more,
  })
  /** A program that fails with these words on standard error. */
  const complains = (id: string, script: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({ id, name: `Trial agent ${id}`, program: process.execPath, args: ['-e', `${script}; process.exitCode = 1`, '{prompt}'], ...more })
  const writes = (words: string): string => `process.stderr.write(${JSON.stringify(words)})`
  return [
    ...builtinHarnesses().map((builtin) => plays(builtin.id, 'hello')),
    plays('ready', 'hello'),
    // The prompt as an argument: the record of its start holds every word that it was handed.
    { id: 'argued', name: 'Trial agent argued', program: process.execPath, args: [FAKE, '--text', '{prompt}'], env: { SUPERGLASS_FAKE_WRITES: path.join(folder, 'started-argued-{session}.json') } },
    { id: 'absent', name: 'Trial agent absent', program: 'no-such-agent-program-of-a-row', args: ['{prompt}'] },
    complains('nobody', writes('Not logged in. Sign in to the program first.\n')),
    complains('badkey', writes('Invalid API key\n')),
    plays('breaks', 'crash'),
    complains('wordy', `process.stderr.write(String.fromCharCode(27) + '[31m' + 'w'.repeat(5000) + String.fromCharCode(7) + String.fromCharCode(10))`),
    complains('keyed', `process.stderr.write('could not go on with ' + process.env.TRIAL_ROW_KEY + String.fromCharCode(10))`, { keyEnv: 'TRIAL_ROW_KEY' }),
    complains('sealed', writes(`${['-----BEGIN', 'PRIVATE', 'KEY-----'].join(' ')}\nmore\n`)),
    { id: 'mute', name: 'Trial agent mute', program: process.execPath, args: ['-e', '', '{prompt}'] },
    // A recipe that names the tools of the app in every way a recipe can: a file of them, settings, a file of its own, a variable.
    {
      id: 'tooled',
      name: 'Trial agent tooled',
      program: process.execPath,
      args: ['-e', WRITES_DOWN, '{prompt}', '--tools-file', '{mcpConfig}', '--that-file-alone', '-c', 'tools.app.command={node:json}', '-c', 'tools.app.args=["{mcpEntry}", "--server", "{serverUrl}", "--chat-id", "{chatId}"]', '-c', 'tools.app.off=["a_tool"]', '-c', 'other.kept=1'],
      files: [
        { path: 'settings/tools.json', json: { servers: { app: { ...MCP_SERVER, trust: true } }, kept: ['a word'] } },
        { path: 'address.txt', text: 'the app is at {serverUrl}' },
        { path: 'kept.txt', text: 'a file with no place' },
      ],
      env: { TRIAL_ROW_STARTED: path.join(folder, 'started-with-tooled.json'), TRIAL_ROW_APP: '{serverUrl}', TRIAL_ROW_KEPT: 'kept' },
    },
    plays('hangs', 'hang'),
    plays('stubborn', 'stubborn'),
    plays('floods', 'flood'),
  ]
}

/** A server on a workspace of its own under `name`, started with a config file somebody named. */
async function serve(name: string, limits: Record<string, number> = {}): Promise<RunningServer> {
  const folder = path.join(root, name)
  await mkdir(folder, { recursive: true })
  const agentConfig = path.join(folder, 'named-agent.json')
  await writeFile(agentConfig, JSON.stringify({ default: 'ready', harnesses: recipes(folder), limits }))
  return serveScratch(folder, { agentConfig })
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'rows-of-a-trial-'))
  process.env.TRIAL_ROW_KEY = ROW_KEY
  vi.spyOn(Date, 'now').mockImplementation(() => realNow() + ahead)
  for (const level of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation((...said: unknown[]) => void lines.push(said.map(String).join(' ')))
  server = await serve('main')
  quick = await serve('quick', { turnSeconds: 1 })
})

afterAll(async () => {
  await Promise.all([server.close(), quick.close()])
  vi.restoreAllMocks()
  delete process.env.TRIAL_ROW_KEY
  await rm(root, { recursive: true, force: true })
})

describe('the trial of an agent on a server whose config file names stand-ins alone', () => {
  it('is asked of stand-ins alone: before anything is sent', async () => {
    for (const at of [server, quick]) {
      const { body } = await call(at, 'GET', '/api/agent/harnesses')
      expect(body.configError).toBeUndefined()
      expect(body.default).toBe('ready')
      expect(body.harnesses.map((row: { name: string }) => row.name).every((name: string) => name.startsWith('Trial agent '))).toBe(true)
    }
  })

  it('says in its list, by the word trial, that it tries an agent when asked', async () => {
    const { body } = await call(server, 'GET', '/api/agent/harnesses')
    expect(body.trial).toBe(true)
  })

  it('says "answers" of an agent that answers, with its id and nothing else, and starts its program once', async () => {
    const tried = await tryIt('ready')
    expect(tried.status, tried.text).toBe(200)
    expect(tried.body).toEqual({ harness: 'ready', kind: 'answers' })
    expect(await startsOf('ready')).toHaveLength(1)
  })

  it('hands the program the fixed sentences alone, in its own folder of the scratch folder', async () => {
    const [started] = await startsOf('ready')
    const { args, cwd } = JSON.parse(started)
    expect(args).toEqual(['--play', 'hello', '--system', TRIAL_STANDING])
    expect(path.basename(cwd)).toBe(TRIAL_FOLDER)
  })

  it('starts a recipe that names the tools of the app without them: no file of them, no setting, no variable, no address of the app', async () => {
    const tried = await tryIt('tooled')
    expect(tried.body, tried.text).toEqual({ harness: 'tooled', kind: 'answers' })
    const started = JSON.parse(await readFile(path.join(folderOf(server), 'started-with-tooled.json'), 'utf8'))
    expect(started.args).toEqual([TRIAL_QUESTION, '--that-file-alone', '-c', 'other.kept=1'])
    expect(started.files).toEqual({ [path.join('settings', 'tools.json')]: `${JSON.stringify({ servers: {}, kept: ['a word'] }, null, 2)}\n`, 'kept.txt': 'a file with no place' })
    expect(started.env.TRIAL_ROW_KEPT).toBe('kept')
    for (const name of ['TRIAL_ROW_APP', ...Object.keys(addressVariables(''))]) expect(started.env, name).not.toHaveProperty(name)
    expect(JSON.stringify(started)).not.toContain(`127.0.0.1:${server.port}`)
  })

  it('says "not-installed" where the program is no file', async () => {
    expect((await tryIt('absent')).body).toEqual({ harness: 'absent', kind: 'not-installed' })
  })

  it('says "signed-out" for the words of nobody signed in', async () => {
    expect((await tryIt('nobody')).body).toEqual({ harness: 'nobody', kind: 'signed-out' })
  })

  it('says "refused" with its cause for the words of a key that is not taken', async () => {
    expect((await tryIt('badkey')).body).toEqual({ harness: 'badkey', kind: 'refused', cause: 'key-refused' })
  })

  it('says "fault" with the first line of the complaint alone', async () => {
    expect((await tryIt('breaks')).body).toEqual({ harness: 'breaks', kind: 'fault', cause: 'unknown', line: 'fake harness: something broke' })
  })

  it('says a first line of 5,000 characters in 200, without a code of a terminal and without a control character', async () => {
    expect((await tryIt('wordy')).body).toEqual({ harness: 'wordy', kind: 'fault', cause: 'unknown', line: 'w'.repeat(200) })
  })

  it('says "fault" with no line of a program that ended well and said nothing', async () => {
    expect((await tryIt('mute')).body).toEqual({ harness: 'mute', kind: 'fault', cause: 'unknown' })
  })

  it('says "fault" of a program that writes more than a trial takes', async () => {
    expect((await tryIt('floods')).body).toEqual({ harness: 'floods', kind: 'fault', cause: 'unknown' })
  })

  it('shows a key in use as "(the key)" in the line, and the key in no answer, no header and no line of the server', async () => {
    expect((await tryIt('keyed')).body).toEqual({ harness: 'keyed', kind: 'fault', cause: 'unknown', line: 'could not go on with (the key)' })
    expect(answers.join('\n')).not.toContain(ROW_KEY)
    expect(lines.join('\n')).not.toContain(ROW_KEY)
  })

  it('leaves the line out where the rule for a secret in a text finds one in it', async () => {
    expect((await tryIt('sealed')).body).toEqual({ harness: 'sealed', kind: 'fault', cause: 'unknown' })
  })
})

describe('the bound of a trial', () => {
  it.each(['hangs', 'stubborn'])('says "timed-out" of a program that never ends (%s), and both of its processes are gone', async (id) => {
    const tried = await tryIt(id, quick)
    expect(tried.body).toEqual({ harness: id, kind: 'timed-out' })
    const pids = await hanging(id, quick)
    // The server waits for the program that it started; the child of that program is ended by the same signal and may be
    // there for a moment more: wait for both, as the rows below do.
    await bothGone(pids)
    // The next trial is taken.
    expect((await tryIt('ready', quick)).body).toEqual({ harness: 'ready', kind: 'answers' })
  })
})

describe('one trial at a time', () => {
  it('answers twenty calls at once with one start and nineteen refusals, and is free again once the asker has gone', async () => {
    const before = (await startsOf('ready')).length
    const calls = Array.from({ length: 20 }, () => open(server, 'POST', trialOf('hangs')))
    const refused: Answer[] = []
    for (const one of calls) void one.answered.then((answer) => refused.push(answer)).catch(() => undefined)
    await expect.poll(() => refused.length, { timeout: 20_000 }).toBe(19)
    expect(refused.map((answer) => [answer.status, answer.body.code])).toEqual(Array.from({ length: 19 }, () => [409, 'trial-running']))
    const pids = await hanging('hangs', server)
    expect(await startsOf('hangs')).toHaveLength(1)
    // A call for another agent meanwhile starts nothing.
    const second = await tryIt('ready')
    expect([second.status, second.body.code]).toEqual([409, 'trial-running'])
    expect(await startsOf('ready')).toHaveLength(before)
    // The asker goes away: its program and what that started end, and the slot is free.
    for (const one of calls) one.drop()
    await bothGone(pids)
    await expect.poll(async () => (await tryIt('ready')).status, { timeout: 20_000 }).toBe(200)
  })

  it('takes the next trial after a fault', async () => {
    expect((await tryIt('breaks')).body.kind).toBe('fault')
    expect((await tryIt('ready')).body).toEqual({ harness: 'ready', kind: 'answers' })
  })
})

describe('the wait after a trial', () => {
  it('refuses the next trial, of any agent, with 429 and the seconds left in the answer and in Retry-After, and starts nothing', async () => {
    expect((await tryIt('ready')).body.kind).toBe('answers')
    const before = (await startsOf('ready')).length
    for (const id of ['ready', 'argued']) {
      const refused = await open(server, 'POST', trialOf(id)).answered
      expect([refused.status, refused.body.code, refused.body.seconds], id).toEqual([429, 'trial-resting', TRIAL_REST_SECONDS])
      expect(refused.body.error).toContain(`Ask again in ${TRIAL_REST_SECONDS} seconds.`)
      expect(answers.at(-1)).toContain(`"retry-after":"${TRIAL_REST_SECONDS}"`)
    }
    expect(await startsOf('ready')).toHaveLength(before)
    ahead += TRIAL_REST_SECONDS * 500
    // Half the wait is over by the clock of the row: what is left is counted in whole seconds, and the real clock adds little.
    const halfway = (await open(server, 'POST', trialOf('ready')).answered).body.seconds
    expect(halfway).toBeGreaterThanOrEqual(1)
    expect(halfway).toBeLessThanOrEqual(TRIAL_REST_SECONDS / 2)
    waited()
    expect((await open(server, 'POST', trialOf('ready')).answered).body.kind).toBe('answers')
  })
})

describe('a call names the id and nothing else', () => {
  it('starts the same program with the same words whatever its body and its query say', async () => {
    const before = (await startsOf('argued')).length
    const named = JSON.stringify({ program: '/opt/other/program', path: '/opt/other', args: ['--other'], env: { OTHER: 'set' }, question: 'fake:crash', message: 'fake:crash', harness: 'breaks', prompt: 'fake:crash' })
    const bodies = [undefined, named, 'this is {no JSON', 'x'.repeat(1_000_000)]
    for (const body of bodies) {
      waited()
      const tried = await call(server, 'POST', `${trialOf('argued')}?program=/opt/other/program&harness=breaks&args=--other&question=fake:crash`, { headers: { 'Content-Type': 'application/json', 'X-Program': '/opt/other/program' }, body })
      expect([tried.status, tried.body]).toEqual([200, { harness: 'argued', kind: 'answers' }])
    }
    const started = (await startsOf('argued')).slice(before)
    expect(started).toHaveLength(bodies.length)
    // To the letter, each as the call with no body: the fixed question is the one word the program was handed.
    expect(new Set(started).size).toBe(1)
    expect(JSON.parse(started[0]).args).toEqual(['--text', TRIAL_QUESTION])
  })
})

describe('who may ask for a trial', () => {
  it.each([
    ['a page of another site', { Origin: 'https://elsewhere.example' }],
    ['a page of this computer on another port', { Origin: 'http://127.0.0.1:9' }],
    ['a page that a browser says is of another site', { 'Sec-Fetch-Site': 'cross-site' }],
  ])('refuses %s with 403 and starts nothing', async (_who, headers) => {
    const before = (await startsOf('ready')).length
    expect((await call(server, 'POST', trialOf('ready'), { headers })).status).toBe(403)
    expect(await startsOf('ready')).toHaveLength(before)
  })

  it("takes the app's own page and a program of this computer", async () => {
    waited()
    const ownPage = await call(server, 'POST', trialOf('ready'), { headers: { Origin: server.url, 'Sec-Fetch-Site': 'same-origin' } })
    expect([ownPage.status, ownPage.body]).toEqual([200, { harness: 'ready', kind: 'answers' }])
    const program = await tryIt('ready')
    expect([program.status, program.body]).toEqual([200, { harness: 'ready', kind: 'answers' }])
  })

  it('refuses every method but POST with 405', async () => {
    const before = (await startsOf('ready')).length
    for (const method of ['GET', 'PUT', 'DELETE']) expect((await call(server, method, trialOf('ready'))).status, method).toBe(405)
    expect(await startsOf('ready')).toHaveLength(before)
  })

  it.each([
    ['two dots, sent as they are', '..'],
    ['a name every object has', '__proto__'],
    ['another such name', 'constructor'],
    ['an id in other capitals', 'READY'],
    ['5,000 letters', 'q'.repeat(5000)],
    ['a line break', `ready${encodeURIComponent(char(10))}ready`],
  ])('refuses an id that is no harness of this server (%s) with 400 and starts nothing', async (_what, id) => {
    const before = (await startsOf('ready')).length
    const tried = await tryIt(id)
    expect([tried.status, tried.body.code], tried.text).toEqual([400, 'unknown-harness'])
    expect(tried.body.error).not.toContain('q'.repeat(41))
    expect(tried.body.error).not.toContain(char(10))
    expect(await startsOf('ready')).toHaveLength(before)
  })
})

describe('what a trial leaves', () => {
  it('is nothing: no chat, no kept file, no folder of a trial, and the list starts no program', async () => {
    const [started] = await startsOf('ready')
    const scratch = path.dirname(JSON.parse(started).cwd)
    for (let n = 0; n < 10; n++) expect((await tryIt('ready')).body.kind).toBe('answers')
    expect((await call(server, 'GET', '/api/agent/chats')).body.chats).toEqual([])
    expect(await readdir(path.join(server.workspace.dir, '.chats')).catch(() => [])).toEqual([])
    expect(await readdir(scratch)).toEqual([])
    const before = (await startsOf('ready')).length
    const plain = await call(server, 'GET', '/api/agent/harnesses')
    const anew = await call(server, 'GET', '/api/agent/harnesses?refresh=1')
    expect([plain.status, anew.status]).toEqual([200, 200])
    // The list says that the server tries an agent, and nothing of the trials that it ran.
    expect(JSON.stringify({ ...plain.body, trial: undefined })).not.toContain('trial')
    expect(await startsOf('ready')).toHaveLength(before)
  })

  it('runs beside a turn of a chat and touches neither the turn nor the folder of the chat', async () => {
    const beside = await serve('beside')
    try {
      const sent = await call(beside, 'POST', '/api/agent/chats/c1/turns', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ diagram: 'flow', message: 'wait here', harness: 'hangs' }) })
      expect(sent.status, sent.text).toBe(202)
      const pids = await hanging('hangs', beside)
      expect((await tryIt('ready', beside)).body).toEqual({ harness: 'ready', kind: 'answers' })
      // The turn runs on in its own folder, which is the one entry of the scratch folder again.
      expect((await call(beside, 'GET', '/api/agent/chats/c1')).body.turns[0].done).toBe(false)
      expect([pids.pid, pids.child].filter(runs)).toHaveLength(2)
      expect(await readdir(path.dirname(pids.cwd))).toEqual(['c1'])
      expect((await call(beside, 'DELETE', '/api/agent/chats/c1/turn')).body.stopped).toBe(true)
      await bothGone(pids)
      expect((await call(beside, 'GET', '/api/agent/chats/c1')).body.turns[0]).toMatchObject({ done: true, stopped: true })
    } finally {
      await beside.close()
    }
  })

  it('ends with the server: a trial that runs when the server closes leaves no process and no folder', async () => {
    const closing = await serve('closing')
    const pending = open(closing, 'POST', trialOf('hangs'))
    const pids = await hanging('hangs', closing)
    expect(await stands(pids.cwd)).toBe(true)
    await closing.close()
    pending.drop()
    await bothGone(pids)
    expect(await stands(path.dirname(pids.cwd))).toBe(false)
  })
})
