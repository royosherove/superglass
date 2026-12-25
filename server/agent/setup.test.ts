import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../app'
import { builtinHarnesses, loadConfig } from './harnesses'
import { whereFrom } from './place'
import { createSetup } from './setup'
import { serveScratch } from './testing/scratch'

/**
 * Setting the agent up, end to end: a real server on a free port, started as a person would start it (its
 * variables, a config file somebody named), and the stand-in agent (fake-harness.mjs) in place of every real
 * one: the named file takes every built-in id too, so this server can start no program of a real agent.
 * Everything goes over HTTP.
 */

const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fake-harness.mjs')
/** Placeholders in a key's place, one for each variable that holds one: forty-one characters that are no key of anything. */
const KEYS = {
  /** Named by the recipe "keyed" as the variable its key travels in. */
  FAKE_AGENT_KEY: 'placeholder-not-a-key-keyed-0005-abcdefgh',
  /** Named by the recipe "wordy". */
  WORDY_AGENT_KEY: 'placeholder-not-a-key-wordy-0006-ijklmnop',
  /** Named by the recipe "checked". */
  CHECKED_AGENT_KEY: 'placeholder-not-a-key-check-0007-qrstuvwx',
  /** Named by the recipe "halting". */
  HALTING_AGENT_KEY: 'placeholder-not-a-key-halts-0010-opqrstuv',
  /** Named by no recipe, and named as a key is. */
  STRAY_API_KEY: 'placeholder-not-a-key-stray-0008-yzabcdef',
}
/** What is no key: the third part of a cloud role's temporary credentials, and a variable of no special name. */
const NO_KEYS = { AWS_SESSION_TOKEN: 'placeholder-part-of-a-role', UNNAMED_VARIABLE: 'reaches every agent' }
/** The variables whose presence a started program reports. Never a value. */
const WATCHED = ['FAKE_AGENT_KEY', 'CHECKED_AGENT_KEY', 'STRAY_API_KEY', 'AWS_SESSION_TOKEN', 'UNNAMED_VARIABLE']
/** A placeholder for the key of the recipe "locked", set only while one case looks at its row. */
const LOCKED_KEY = 'placeholder-not-a-key-locks-0009-ghijklmn'
const VARIABLES = [...Object.keys(KEYS), ...Object.keys(NO_KEYS), 'CHECKS_SEEN', 'LOCKED_AGENT_KEY']
const LOCKED_NOTE = 'Not signed in yet: run "locked-agent login" in a terminal.'
/** The line that sets a variable in a terminal, with a place for the key. */
const keyLine = (variable: string): string => `${process.platform === 'win32' ? 'set' : 'export'} ${variable}=<your key>`

interface Answer {
  status: number
  body: any
  text: string
}

let root: string
let server: RunningServer
/** Every answer of every request, as text: where a key must never be. */
const answers: string[] = []
/** Every line the server wrote while it ran. */
const lines: string[] = []

async function call(method: string, pathname: string, body?: unknown, at: RunningServer = server): Promise<Answer> {
  const response = await fetch(at.url + pathname, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await response.text()
  answers.push(text, JSON.stringify([...response.headers]))
  return { status: response.status, text, body: (response.headers.get('content-type') ?? '').includes('json') ? JSON.parse(text) : text }
}

/** Every file under a folder, as text. */
async function everyFile(folder: string): Promise<string> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true })
  const texts = await Promise.all(entries.filter((entry) => entry.isFile()).map((entry) => readFile(path.join(entry.parentPath, entry.name), 'utf8')))
  return texts.join('\n')
}

/** What the chats keep, once they hold `text`: a chat is written to its file a moment after its turn has ended. */
async function keptWith(folder: string, text: string): Promise<string> {
  await expect.poll(() => everyFile(folder), { timeout: 10_000 }).toContain(text)
  return everyFile(folder)
}

/** A turn sent and waited for; answers the chat as the server says it afterwards. */
async function turn(chatId: string, harness: string, message: string): Promise<any> {
  const sent = await call('POST', `/api/agent/chats/${chatId}/turns`, { diagram: 'flow', message, harness })
  expect(sent.status, sent.text).toBe(202)
  await expect.poll(async () => (await call('GET', `/api/agent/chats/${chatId}`)).body.turns?.at(-1)?.done, { timeout: 20_000 }).toBe(true)
  return (await call('GET', `/api/agent/chats/${chatId}`)).body
}

/** A turn sent and waited for, with everything its event stream said meanwhile, as the page receives it. */
async function streamedTurn(chatId: string, harness: string, message: string): Promise<{ chat: any; streamed: string }> {
  const events = new AbortController()
  const stream = await fetch(`${server.url}/api/agent/chats/${chatId}/events`, { signal: events.signal })
  const reader = (stream.body as ReadableStream<Uint8Array>).getReader()
  const chat = await turn(chatId, harness, message)
  let streamed = ''
  while (!streamed.includes('event: done')) streamed += new TextDecoder().decode((await reader.read()).value)
  events.abort()
  answers.push(streamed)
  return { chat, streamed }
}

/** What the events of one kind carried, in order. */
const eventsOf = (streamed: string, event: string): any[] => [...streamed.matchAll(new RegExp(`event: ${event}\\ndata: (.*)\\n`, 'g'))].map((match) => JSON.parse(match[1]))

/** Which of the watched variables the stand-in found set when it was started for a chat. */
async function setFor(recipe: string, chatId: string): Promise<Record<string, boolean>> {
  return JSON.parse(await readFile(path.join(root, `written-${recipe}-${chatId}.json`), 'utf8')).set
}

/** The stand-in as a recipe that speaks in a stream, and says where it writes what it was started with. */
const stream = (id: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({
  id,
  name: `Agent ${id}`,
  program: process.execPath,
  args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}', '--folder', '{workdir}'],
  stdin: 'prompt',
  output: 'claude-stream-json',
  env: { SUPERGLASS_FAKE_WRITES: path.join(root, `written-${id}-{chatId}.json`), SUPERGLASS_FAKE_SET: WATCHED.join(','), SUPERGLASS_FAKE_LEAKS: 'FAKE_AGENT_KEY' },
  ...more,
})

/** The rows of a server's list, by the id of their agent. */
async function rowsOf(at: RunningServer = server): Promise<Record<string, any>> {
  return Object.fromEntries((await call('GET', '/api/agent/harnesses?refresh=1', undefined, at)).body.harnesses.map((row: { id: string }) => [row.id, row]))
}

/** One more server, on a workspace of its own under `name`, started with `variables` and a config file somebody named. */
async function serveNamed(name: string, variables: Record<string, string>, named: unknown): Promise<RunningServer> {
  const folder = path.join(root, name)
  await mkdir(folder, { recursive: true })
  const agentConfig = path.join(folder, 'named-agent.json')
  await writeFile(agentConfig, JSON.stringify(named))
  Object.assign(process.env, variables)
  try {
    return await serveScratch(folder, { agentConfig })
  } finally {
    for (const variable of Object.keys(variables)) delete process.env[variable]
  }
}

/** A program that fails every message with these words on standard error. */
const complains = (id: string, script: string, more: Record<string, unknown> = {}): Record<string, unknown> => ({ id, name: `Agent ${id}`, program: process.execPath, args: ['-e', `${script}; process.exitCode = 1`, '{prompt}'], ...more })

/**
 * A program that says "It is a ma" and the beginning of its key, as the message says: "halt:one" its first unit
 * ("It is a map") and "halt:thirty" thirty, each then waiting to be stopped; "halt:short" the key less its last
 * unit, and ends.
 */
const halts = (id: string, keyEnv: string): Record<string, unknown> => ({
  id,
  name: `Agent ${id}`,
  program: process.execPath,
  args: ['-e', `const [, how] = /halt:([a-z]+)/.exec(process.argv[1]); process.stdout.write('It is a ma' + process.env.${keyEnv}.slice(0, { one: 1, thirty: 30, short: -1 }[how])); if (how !== 'short') setInterval(() => undefined, 1000)`, '{prompt}'],
  keyEnv,
})

/** A script for `node -e`: it writes to the file CHECKS_SEEN names which of the watched variables are set, and says `says`. */
const seen = (check: string, says: string): string =>
  `require('node:fs').appendFileSync(process.env.CHECKS_SEEN, JSON.stringify({ check: ${JSON.stringify(check)}, set: ${JSON.stringify(WATCHED)}.filter((name) => process.env[name]) }) + '\\n'); console.log(${JSON.stringify(says)})`

/** The stand-in under every built-in id, an agent whose program is not there, and one that nobody is signed in to and that can take a key. */
const always = (): Array<Record<string, unknown>> => [
  ...builtinHarnesses().map((builtin) => stream(builtin.id)),
  { id: 'ghost', name: 'Agent ghost', program: 'arch3d-no-such-harness', args: ['{prompt}'], note: 'Get it from nowhere.' },
  {
    id: 'locked',
    name: 'Agent locked',
    program: process.execPath,
    args: [FAKE, '--text', '{prompt}'],
    keyEnv: 'LOCKED_AGENT_KEY',
    untested: 'Tried as far as its sign-in check.',
    versionArgs: ['-e', "console.log('locked 1.0')"],
    signedOut: { args: ['-e', "console.log('You are not logged in')"], says: 'not logged in', note: LOCKED_NOTE },
  },
]

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-setup-'))
  const named = {
    default: 'fake',
    harnesses: [
      stream('fake'),
      stream('keyed', { keyEnv: 'FAKE_AGENT_KEY' }),
      stream('other'),
      ...always(),
      // A complaint longer than the server keeps, its key where the kept end begins.
      complains('wordy', "process.stderr.write('x'.repeat(500) + '\\nInvalid API key ' + process.env.WORDY_AGENT_KEY + 'y'.repeat(3980) + '\\n')", { keyEnv: 'WORDY_AGENT_KEY' }),
      halts('halting', 'HALTING_AGENT_KEY'),
      complains('refusing', "process.stderr.write('Not logged in. Sign in to the program first.\\n')"),
      complains('denied', "process.stderr.write('User: arn:aws:sts::123456789012:assumed-role/agents/server is not authorized to perform: bedrock:InvokeModel\\n')"),
      // Its checks of the list say which variables they were handed: one whose own key is set, and one whose key is not.
      { id: 'unkeyed', name: 'Agent unkeyed', program: process.execPath, args: [FAKE, '--text', '{prompt}'], keyEnv: 'UNKEYED_AGENT_KEY', versionArgs: ['-e', seen('version', 'unkeyed 1.0')], signedOut: { args: ['-e', seen('who, no key set', 'somebody@example.com')], says: 'nobody is signed in', note: 'Sign in first.' } },
      { id: 'checked', name: 'Agent checked', program: process.execPath, args: [FAKE, '--text', '{prompt}'], keyEnv: 'CHECKED_AGENT_KEY', versionArgs: ['-e', seen('version', 'checked 1.0')], signedOut: { args: ['-e', seen('who', 'somebody@example.com')], says: 'nobody is signed in', note: 'Sign in first.' } },
    ],
  }
  const agentConfig = path.join(root, 'named-agent.json')
  await writeFile(agentConfig, JSON.stringify(named))
  Object.assign(process.env, KEYS, NO_KEYS, { CHECKS_SEEN: path.join(root, 'checks-seen.jsonl') })
  for (const level of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation((...said: unknown[]) => void lines.push(said.map(String).join(' ')))
  server = await serveScratch(root, { agentConfig })
})

afterAll(async () => {
  await server.close()
  vi.restoreAllMocks()
  for (const variable of VARIABLES) delete process.env[variable]
  await rm(root, { recursive: true, force: true })
})

describe('a server started with keys in its own variables and a config file somebody named', () => {
  it('offers the agents of its file alone, each a stand-in: before anything is sent', async () => {
    const { body } = await call('GET', '/api/agent/harnesses')
    expect(body.configError).toBeUndefined()
    expect(body.default).toBe('fake')
    expect(body.harnesses.map((row: { name: string }) => row.name).every((name: string) => name.startsWith('Agent '))).toBe(true)
  })

  it('hands a key to the program of the recipe that names its variable, and to no other agent\'s', async () => {
    for (const id of ['keyed', 'other']) await turn(`reach-${id}`, id, 'hello')
    // Its own key; not one that is named as a key is and that no recipe names; what is no key reaches both, as it always did.
    expect(await setFor('keyed', 'reach-keyed')).toEqual({ FAKE_AGENT_KEY: true, CHECKED_AGENT_KEY: false, STRAY_API_KEY: false, AWS_SESSION_TOKEN: true, UNNAMED_VARIABLE: true })
    expect(await setFor('other', 'reach-other')).toEqual({ FAKE_AGENT_KEY: false, CHECKED_AGENT_KEY: false, STRAY_API_KEY: false, AWS_SESSION_TOKEN: true, UNNAMED_VARIABLE: true })
  })

  it('hands neither check of the list a key, and does not ask who is signed in where the recipe\'s own key is set', async () => {
    const { body } = await call('GET', '/api/agent/harnesses?refresh=1')
    for (const id of ['checked', 'unkeyed']) expect(body.harnesses.find((row: { id: string }) => row.id === id)).toMatchObject({ installed: true, version: `${id} 1.0` })
    const checks = (await readFile(path.join(root, 'checks-seen.jsonl'), 'utf8')).trim().split('\n')
    // The recipe "checked" has its key set: its program was asked its version and nothing else.
    const none = ['AWS_SESSION_TOKEN', 'UNNAMED_VARIABLE']
    expect([...new Set(checks)].sort()).toEqual([JSON.stringify({ check: 'version', set: none }), JSON.stringify({ check: 'who, no key set', set: none })])
  })

  it('shows a key that the program prints as "(the key)": before it is streamed and before it is kept', async () => {
    const { chat, streamed } = await streamedTurn('leak', 'keyed', 'fake:leaks')
    expect(chat.turns[0].text).toBe('My key is (the key) and that is all.')
    expect(eventsOf(streamed, 'text').map((data) => data.delta).join('')).toBe('My key is (the key) and that is all.')
    await keptWith(path.join(server.workspace.dir, '.chats'), 'My key is (the key) and that is all.')
  })

  it('keeps the last letter of a stopped answer where it may begin a key, and says "(the key)" for a key that the stop cut in two', async () => {
    for (const [chatId, message, said] of [['stop-letter', 'halt:one', 'It is a map'], ['stop-key', 'halt:thirty', 'It is a ma(the key)']]) {
      const sent = await call('POST', `/api/agent/chats/${chatId}/turns`, { diagram: 'flow', message, harness: 'halting' })
      expect(sent.status, sent.text).toBe(202)
      const last = async (): Promise<any> => (await call('GET', `/api/agent/chats/${chatId}`)).body.turns?.at(-1)
      // What may begin the key is held back while the program runs.
      await expect.poll(async () => (await last())?.text, { timeout: 20_000 }).toBe('It is a ma')
      await call('DELETE', `/api/agent/chats/${chatId}/turn`)
      await expect.poll(async () => (await last())?.done, { timeout: 20_000 }).toBe(true)
      expect(await last()).toMatchObject({ stopped: true, text: said })
    }
  })

  it('shows no unit of a key that the output ends one unit short of: not in the stream, not in the answer, not in what the chat keeps', async () => {
    const { chat, streamed } = await streamedTurn('ends-short', 'halting', 'halt:short')
    expect(chat.turns[0]).toMatchObject({ ok: true, text: 'It is a ma(the key)' })
    expect(eventsOf(streamed, 'text').map((data) => data.delta).join('')).toBe('It is a ma(the key)')
    const kept = await keptWith(path.join(server.workspace.dir, '.chats'), 'It is a ma(the key)')
    const key = KEYS.HALTING_AGENT_KEY
    for (let from = 0; from + 6 <= key.length; from++) expect(streamed.includes(key.slice(from, from + 6)) || kept.includes(key.slice(from, from + 6)), `units ${from} to ${from + 6}`).toBe(false)
  })

  it('leaves no part of the key in a turn that failed with a complaint longer than the server keeps, and still names its cause', async () => {
    const { chat, streamed } = await streamedTurn('long-complaint', 'wordy', 'hello')
    const [error] = eventsOf(streamed, 'error')
    expect(error).toMatchObject({ cause: 'key-refused' })
    expect(chat.turns[0].error).toBe(error.message)
    const kept = await everyFile(path.join(server.workspace.dir, '.chats'))
    const key = KEYS.WORDY_AGENT_KEY
    for (let from = 0; from + 6 <= key.length; from++) {
      expect(error.message).not.toContain(key.slice(from, from + 6))
      expect(kept).not.toContain(key.slice(from, from + 6))
    }
  })

  it('names in a failed turn\'s error what its words mean, and "unknown" for words it does not know', async () => {
    const causeOf = async (chatId: string, harness: string, message: string): Promise<{ message: string; cause: string }> => eventsOf((await streamedTurn(chatId, harness, message)).streamed, 'error')[0]
    expect((await causeOf('cause-1', 'refusing', 'hello')).cause).toBe('signed-out')
    expect((await causeOf('cause-2', 'fake', 'fake:crash')).cause).toBe('unknown')
    const denied = await causeOf('cause-3', 'denied', 'hello')
    expect(denied.cause).toBe('not-allowed')
    // An AWS name is said without the account's number.
    expect(denied.message).toContain('arn:aws:sts::(account):assumed-role/agents/server')
    expect(denied.message).not.toContain('123456789012')
  })
})

describe('the list of that server, on a person\'s own machine', () => {
  it('says where the server runs and that it keeps no key, beside what it always said', async () => {
    const { body } = await call('GET', '/api/agent/harnesses')
    expect(body).toMatchObject({ default: 'fake', tutorials: true, keepsChats: true, place: 'this-computer', keys: false })
    expect(body.placeName).toBeUndefined()
  })

  it('says of each agent how it signs in, which way would be used now, and the lines to copy', async () => {
    const rows = await rowsOf()
    expect(rows.keyed).toEqual({ id: 'keyed', name: 'Agent keyed', installed: true, version: process.version, inFolder: true, signIn: ['login', 'key'], signInBy: 'key', how: { key: keyLine('FAKE_AGENT_KEY') } })
    expect(rows.other).toEqual({ id: 'other', name: 'Agent other', installed: true, version: process.version, inFolder: true, signIn: ['login'], signInBy: 'login', how: {} })
    expect(rows.ghost).toEqual({ id: 'ghost', name: 'Agent ghost', installed: false, note: 'Get it from nowhere.', inFolder: true, signIn: ['login'], signInBy: 'login', how: {} })
  })

  it('says that nobody is signed in only where the program\'s own login is what would be used', async () => {
    const row = { id: 'locked', name: 'Agent locked', installed: true, version: 'locked 1.0', inFolder: true, signIn: ['login', 'key'], untested: true, how: { key: keyLine('LOCKED_AGENT_KEY') } }
    expect((await rowsOf()).locked).toEqual({ ...row, signInBy: 'login', signedOut: true, note: LOCKED_NOTE })
    process.env.LOCKED_AGENT_KEY = LOCKED_KEY
    try {
      // A key is what would be used now, with no restart: the row says how far its recipe was tried, as it did before the list asked who is signed in.
      expect((await rowsOf()).locked).toEqual({ ...row, signInBy: 'key', note: 'Tried as far as its sign-in check.' })
    } finally {
      delete process.env.LOCKED_AGENT_KEY
    }
  })
})

describe('a server that somebody set up for others (SUPERGLASS_HOSTED)', () => {
  let hosted: RunningServer

  beforeAll(async () => {
    hosted = await serveNamed('hosted', { SUPERGLASS_HOSTED: 'Team server' }, { default: 'fake', harnesses: [stream('fake'), ...always()] })
  })

  afterAll(async () => {
    await hosted.close()
  })

  it('says so with its name, and gives one sentence of what puts an agent there in place of lines to copy', async () => {
    const { body } = await call('GET', '/api/agent/harnesses', undefined, hosted)
    expect(body).toMatchObject({ default: 'fake', place: 'hosted', placeName: 'Team server', keys: false })
    for (const row of body.harnesses) expect(row.how, row.id).toEqual({ add: 'Whoever set this server up chooses which agents it has.' })
  })

  it('sends nobody to a terminal or to "this machine": not in the list, not in a refused turn', async () => {
    const list = await call('GET', '/api/agent/harnesses?refresh=1', undefined, hosted)
    const rows = Object.fromEntries(list.body.harnesses.map((row: { id: string }) => [row.id, row]))
    expect(rows.ghost.note).toBe('Agent ghost is not on this server.')
    expect(rows.locked).toMatchObject({ signedOut: true, note: 'Nobody is signed in to Agent locked on this server.' })
    const refused = await call('POST', '/api/agent/chats/h1/turns', { diagram: 'flow', message: 'hello', harness: 'ghost' }, hosted)
    expect(refused.status).toBe(422)
    expect(refused.body).toEqual({ error: 'Agent ghost is not on this server.', code: 'harness-not-installed', harness: 'ghost' })
    for (const word of ['terminal', 'this machine', 'npx']) expect(`${list.text}\n${refused.text}`, word).not.toContain(word)
  })
})

describe('a server that somebody set up for others, with a mistake in its config file', () => {
  /** A placeholder that the file holds where a key's name belongs, without its quotation marks: the file is no JSON. */
  const WRITTEN = 'typo-placeholder-that-is-no-key-0012-wxyz'
  const SEES_THE_REST = 'Whoever keeps this server sees the rest in its log.'
  let mistaken: RunningServer
  let folder: string

  beforeAll(async () => {
    folder = path.join(root, 'hosted-mistake')
    await mkdir(folder, { recursive: true })
    await writeFile(path.join(folder, 'named-agent.json'), `{ "harnesses": [{ "id": "fake", "program": "mine", "args": ["{prompt}"], "keyEnv": ${WRITTEN} }] }`)
    process.env.SUPERGLASS_HOSTED = 'Team server'
    try {
      mistaken = await serveScratch(folder, { agentConfig: path.join(folder, 'named-agent.json') })
    } finally {
      delete process.env.SUPERGLASS_HOSTED
    }
  })

  afterAll(async () => {
    await mistaken.close()
  })

  it('names the file by its last part to a visitor, in the list and in a refused turn: no folder of the machine', async () => {
    const { body, text } = await call('GET', '/api/agent/harnesses', undefined, mistaken)
    expect(body.harnesses).toEqual([])
    expect(body.configError).toBe(`"named-agent.json" is not used: It is not valid JSON. It was named with --agent-config when the server started, so this server offers no agent until that is put right. ${SEES_THE_REST}`)
    const refused = await call('POST', '/api/agent/chats/m1/turns', { diagram: 'flow', message: 'hello' }, mistaken)
    expect(refused.body).toEqual({ error: body.configError, code: 'unknown-harness' })
    for (const said of [text, refused.text]) expect(said).not.toContain(path.basename(root))
  })

  it('writes the whole sentence, with the file\'s path, to its own log when it starts, and no text of the file', async () => {
    const whole = `${path.join(folder, 'named-agent.json')} is not used: It is not valid JSON. It was named with --agent-config when the server started, so this server offers no agent until that is put right.`
    await expect.poll(() => lines.filter((line) => line === whole)).toHaveLength(1)
    expect(lines.join('\n')).not.toContain(WRITTEN.slice(0, 8))
  })

  it('says "cannot be read." of a file that it may not read, without the system\'s own words, which name the path', async () => {
    const file = path.join(folder, 'unread.json')
    await writeFile(file, '{}')
    await chmod(file, 0o000)
    const settings = await loadConfig(file, '--agent-config')
    await chmod(file, 0o600)
    // A user who may read every file (root) reads this one too: then there is nothing to hold.
    if (settings.error === undefined) return
    expect(settings.error).toContain(`${file} cannot be read: `)
    expect(settings.errorForOthers).toBe(`"unread.json" cannot be read. It was named with --agent-config when the server started, so this server offers no agent until that is put right. ${SEES_THE_REST}`)
  })

  it('says the workspace\'s own file the same way: by its last part', async () => {
    const file = path.join(folder, 'agent.json')
    await writeFile(file, '{ "shell": true }')
    const settings = await loadConfig(file)
    expect(settings.error).toBe(`${file} is not used: It has a field this server does not know: "shell". The fields are default, harnesses, models and limits.`)
    expect(settings.errorForOthers).toBe(`"agent.json" is not used: It has a field this server does not know: "shell". The fields are default, harnesses, models and limits. ${SEES_THE_REST}`)
  })
})

describe('a server that other computers reach, and that nobody said was set up for others', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  const listOf = async (thisComputerOnly: boolean, settings: Awaited<ReturnType<typeof loadConfig>>) => {
    const setup = createSetup({ config: async () => settings, thisComputerOnly })
    const listed = settings.harnesses.map((recipe) => ({ id: recipe.id, name: recipe.name, installed: false }))
    return { rows: setup.fields(settings, listed), configError: setup.configError(settings), noHarness: setup.noHarness(settings, 'ghost') }
  }

  it('hands no line to copy and no variable\'s name: those are said to this computer alone', async () => {
    vi.stubEnv('SUPERGLASS_HOSTED', '')
    const file = path.join(root, 'reached.json')
    await writeFile(file, JSON.stringify({ harnesses: [{ id: 'mine', program: 'mine', args: ['{prompt}'], keyEnv: 'MY_PLAIN_NAME' }] }))
    const settings = await loadConfig(file, '--agent-config')
    const reached = await listOf(false, settings)
    expect(reached.rows.place).toBe('this-computer')
    for (const row of reached.rows.harnesses) expect(row.how, row.id).toEqual({})
    expect(JSON.stringify(reached.rows)).not.toContain('MY_PLAIN_NAME')
    // This computer alone reads the lines as they were.
    const own = Object.fromEntries((await listOf(true, settings)).rows.harnesses.map((row) => [row.id, row.how]))
    expect(own.mine).toEqual({ key: keyLine('MY_PLAIN_NAME') })
    expect(own.claude).toMatchObject({ login: 'claude' })
  })

  it('names a refused config file by its last part, as a server set up for others does; this computer alone reads its path', async () => {
    vi.stubEnv('SUPERGLASS_HOSTED', '')
    const file = path.join(root, 'reached-refused.json')
    await writeFile(file, '{ "shell": true }')
    const settings = await loadConfig(file, '--agent-config')
    const reached = await listOf(false, settings)
    expect(reached.configError).toBe(settings.errorForOthers)
    expect(reached.configError).not.toContain(root)
    expect(reached.noHarness).toBe(settings.errorForOthers)
    const own = await listOf(true, settings)
    expect(own.configError).toBe(settings.error)
    expect(own.noHarness).toBe(settings.error)
    expect(settings.error).toContain(`${file} is not used: `)
  })
})

describe('the two texts of whoever set a server up for others (SUPERGLASS_HOSTED, SUPERGLASS_HOSTED_ADD)', () => {
  it('are said without a mark that a terminal obeys or that no person sees, and are cut by whole characters', () => {
    const where = whereFrom({ SUPERGLASS_HOSTED: 'Te\u202eam\u200b ser\u2028ver\u001b[31m', SUPERGLASS_HOSTED_ADD: `Ask\u0085 Dana\u00ad.${'\u{1f600}'.repeat(200)}` })
    expect(where).toEqual({ place: 'hosted', placeName: 'Team server [31m', add: `Ask Dana.${'\u{1f600}'.repeat(191)}` })
    // Forty characters, the last a whole one: never half of a pair.
    expect(whereFrom({ SUPERGLASS_HOSTED: `${'n'.repeat(39)}\u{1f600}\u{1f600}` })).toMatchObject({ placeName: `${'n'.repeat(39)}\u{1f600}` })
  })
})

describe('a server whose named config file is refused, so that it offers no agent', () => {
  let refusing: RunningServer

  beforeAll(async () => {
    refusing = await serveNamed('refused', {}, { harnesses: [{ id: 'fake', program: process.execPath, args: [FAKE, '{prompt}'], shell: true }] })
  })

  afterAll(async () => {
    await refusing.close()
  })

  it('says why it has none, and keeps the default a word beside its empty list: the command line reads the list so', async () => {
    const { body } = await call('GET', '/api/agent/harnesses', undefined, refusing)
    expect(body.harnesses).toEqual([])
    expect(typeof body.default).toBe('string')
    expect(body.configError).toContain('has a field this server does not know: "shell"')
    expect(body.configError).toContain('so this server offers no agent until that is put right.')
  })

  it('tells a turn that same reason, whether it names no agent or one this server does not have: never an agent that nobody named', async () => {
    const { body } = await call('GET', '/api/agent/harnesses', undefined, refusing)
    // Read before anything is sent: this server has no agent that a turn could start.
    expect(body.harnesses).toEqual([])
    for (const harness of [undefined, 'ghost']) {
      const refused = await call('POST', '/api/agent/chats/r1/turns', { diagram: 'flow', message: 'hello', harness }, refusing)
      expect(refused.status).toBe(400)
      expect(refused.body).toEqual({ error: body.configError, code: 'unknown-harness' })
      expect(refused.text).not.toMatch(/There is no harness|claude/i)
    }
  })
})

describe('what the list says of the built-in agents', () => {
  // No server and no look for a program: the rows are the ones the list makes for a program that is not there.
  const builtinRows = async (): Promise<Record<string, any>> => {
    const settings = await loadConfig(null)
    const listed = settings.harnesses.map((recipe) => ({ id: recipe.id, name: recipe.name, installed: false, note: recipe.note }))
    return Object.fromEntries(createSetup({ config: async () => settings, thisComputerOnly: true }).fields(settings, listed).harnesses.map((row) => [row.id, row]))
  }

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('is, for Claude Code, its three ways of signing in and the lines to copy, and for the others their own login alone', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    vi.stubEnv('SUPERGLASS_AGENT_THROUGH', '')
    const rows = await builtinRows()
    expect(rows.claude).toMatchObject({ signIn: ['login', 'key', 'bedrock'], signInBy: 'login', how: { install: 'npm install -g @anthropic-ai/claude-code', login: 'claude', key: keyLine('ANTHROPIC_API_KEY') } })
    expect(rows.claude.untested).toBeUndefined()
    expect(rows.kiro).toMatchObject({ signIn: ['login'], signInBy: 'login', untested: true, how: { login: 'kiro-cli login' } })
    expect(rows.codex).toMatchObject({ signIn: ['login'], signInBy: 'login', untested: true, how: { install: 'npm install -g @openai/codex', login: 'codex login' } })
    expect(rows.gemini).toMatchObject({ signIn: ['login'], signInBy: 'login', untested: true, how: { install: 'npm install -g @google/gemini-cli', login: 'gemini' } })
  })

  it('is the note of an agent that is not installed as it always was: the recipe\'s own, to the letter', async () => {
    const rows = await builtinRows()
    for (const recipe of builtinHarnesses()) expect(rows[recipe.id].note, recipe.id).toBe(recipe.note)
  })

  it('is, for Claude Code, a key where its variable is set and Bedrock where the server was started through it; Kiro CLI keeps its login', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    vi.stubEnv('SUPERGLASS_AGENT_THROUGH', 'bedrock')
    expect(await builtinRows()).toMatchObject({ claude: { signInBy: 'bedrock' }, kiro: { signInBy: 'login' } })
    vi.stubEnv('ANTHROPIC_API_KEY', LOCKED_KEY)
    expect((await builtinRows()).claude.signInBy).toBe('key')
  })
})

describe('everything that these servers said, kept and wrote', () => {
  it('holds the value of no key: no answer, no file under the workspaces and no line a server wrote', async () => {
    const said = [answers.join('\n'), await everyFile(root), lines.join('\n')]
    for (const [variable, key] of [...Object.entries(KEYS), ['LOCKED_AGENT_KEY', LOCKED_KEY]]) {
      for (const text of said) {
        expect(text.includes(key), variable).toBe(false)
        // A key that a program printed in two chunks: neither half.
        expect(text.includes(key.slice(0, 20)) || text.includes(key.slice(21)), variable).toBe(false)
      }
    }
  })
})
