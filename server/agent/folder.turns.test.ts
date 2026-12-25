import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, readlink, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { tailLine } from '../../src/api/tailLine'
import { homeFolders, startFolder } from './folder'
import { becomesProgram, NODE_OPTIONS_CARRIED } from './folderRule'
import { loadConfig } from './harnesses'
import { SCRATCH_PREFIX } from './index'
import { fileOf } from './kept'

/**
 * A turn that names the folder its agent is started in, end to end: a real server on a free port, a throwaway
 * workspace, and stand-ins of this file's own in place of every agent (fake-harness.mjs, as ./agent.test.ts
 * defines them, and one that needs a file in its working folder). No turn here names a built-in agent: the
 * four built-in recipes are read as data in ./folder.test.ts and never started. Every "codebase" is a folder this
 * file makes under its own root.
 */

/**
 * The second asking of a turn's folder, which a case can hold open, and after whose answer a case can do
 * something before the agent is started (the moment no asking sees); every other case's goes straight through.
 */
const secondAsking = vi.hoisted(() => ({ held: null as { reached: () => void; letGo: Promise<void> } | null, answered: null as (() => Promise<void>) | null }))
vi.mock('./folder', async (importOriginal) => {
  const real = await importOriginal<typeof import('./folder')>()
  const folderAtStart: typeof real.folderAtStart = async (folder, homes) => {
    const held = secondAsking.held
    if (held) {
      held.reached()
      await held.letGo
    }
    const answer = await real.folderAtStart(folder, homes)
    await secondAsking.answered?.()
    return answer
  }
  return { ...real, folderAtStart }
})

/**
 * Which way this server starts a turn in a folder: a case can have it answer that the launcher cannot become
 * the agent, as it does on Windows and with a Node older than 26.1.
 */
const road = vi.hoisted(() => ({ launcherCannot: false }))
vi.mock('./folderRule', async (importOriginal) => {
  const real = await importOriginal<typeof import('./folderRule')>()
  const becomesProgram: typeof real.becomesProgram = (node, launcher) => !road.launcherCannot && real.becomesProgram(node, launcher)
  return { ...real, becomesProgram }
})

/** Every start of a program by this server, as it was asked for: the last one is the turn's a case has just sent. */
const starts = vi.hoisted(() => [] as { program: string; args: readonly string[]; cwd: string }[])
vi.mock('./process', async (importOriginal) => {
  const real = await importOriginal<typeof import('./process')>()
  const startProgram: typeof real.startProgram = (program, args, options) => {
    starts.push({ program, args, cwd: options.cwd })
    return real.startProgram(program, args, options)
  }
  return { ...real, startProgram }
})

const HERE = path.dirname(fileURLToPath(import.meta.url))
const FAKE = path.join(HERE, 'fake-harness.mjs')
/** The launcher as a server run from its sources finds it, and whether this server starts a turn in a folder through it. */
const LAUNCHER = path.join(HERE, 'startInFolder.ts')
const NO_LAUNCHER_HERE = !becomesProgram(process, LAUNCHER)
const WHERE_USED = '(skipped where the launcher is not used: on Windows, with a Node older than 26.1, and with a Node that does not run a .ts file)'
/** A program of this file's own, by this `node`: it answers with four variables of its environment, each null where it has none. */
const SAYS_ENVIRONMENT = `process.stdout.write(JSON.stringify([process.env.NODE_OPTIONS, process.env.${NODE_OPTIONS_CARRIED}, process.env.SET_BY_THE_RECIPE, process.env.SUPERGLASS_SERVER].map((value) => value ?? null)))`
/** A file a case lays in a folder of its own, which the turn's NODE_OPTIONS names by a relative path. */
const WHO_LOADS = 'who-loads.cjs'
const TEXT = { program: process.execPath, args: [FAKE, '--text', '{prompt}'], output: 'text' }

/**
 * GNU `timeout`, where this computer has it: a program that puts ITSELF into a process group of its own before
 * it starts its command (unless `--foreground`), as a recipe's own program may. It is the stand-in's program in
 * one recipe here, with a bound the cases never reach.
 */
const REGROUPS: string | null = (() => {
  try {
    return execFileSync('timeout', ['--version'], { encoding: 'utf8' }).includes('GNU coreutils') ? 'timeout' : null
  } catch {
    return null
  }
})()

let root: string
let running: RunningServer
let base: string
/** A folder with one file in it, its real path, and a link to it. */
let checkout: string
let link: string
/** A second folder, for a chat that changes folder. */
let other: string

async function serve(folder: string): Promise<RunningServer> {
  const appDir = path.join(folder, 'app')
  const diagrams = path.join(folder, 'diagrams')
  await mkdir(appDir, { recursive: true })
  await mkdir(diagrams, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  const config = {
    default: 'fake',
    limits: { turnSeconds: 20, maxRunning: 3, messageChars: 2000, outputBytes: 200_000 },
    harnesses: [
      {
        id: 'fake',
        name: 'Fake agent',
        program: process.execPath,
        args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'],
        resumeArgs: [FAKE, '--resume', '{session}'],
        stdin: 'prompt',
        output: 'claude-stream-json',
        // The stand-in writes down which processes it is, and where it stands, in a file this test can find.
        env: { FAKE_PIDS: path.join(folder, 'pids-{chatId}.json') },
      },
      { id: 'fake-text', name: 'Fake text agent', ...TEXT },
      { id: 'fake-files', name: 'Fake files agent', ...TEXT, files: [{ path: 'settings.json', text: '{}' }] },
      {
        id: 'fake-environment',
        name: 'Fake agent that says its environment',
        program: process.execPath,
        args: ['-e', SAYS_ENVIRONMENT, '{prompt}'],
        output: 'text',
        // NODE_OPTIONS as a person may have it for their agent: a file named from where the node stands.
        env: { NODE_OPTIONS: `--require ./${WHO_LOADS}`, SET_BY_THE_RECIPE: 'as the recipe says', WHO_LOADED: path.join(folder, 'who-loaded-{chatId}.txt') },
      },
      ...(REGROUPS === null
        ? []
        : [
            {
              id: 'fake-regroups',
              name: 'Fake agent in a group of its own',
              program: REGROUPS,
              args: ['600', process.execPath, FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'],
              stdin: 'prompt',
              output: 'claude-stream-json',
              env: { FAKE_PIDS: path.join(folder, 'pids-{chatId}.json') },
            },
          ]),
    ],
  }
  await writeFile(path.join(diagrams, 'agent.json'), JSON.stringify(config))
  const server = await startServer({ dir: diagrams, port: 0, appDir })
  await server.workspace.create({ id: 'flow', name: 'Flow', ops: [{ op: 'addShape', concept: 'service', label: 'API' }] })
  return server
}

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'arch3d-folder-turns-')))
  checkout = path.join(root, 'checkout')
  other = path.join(root, 'other')
  link = path.join(root, 'link')
  await mkdir(checkout)
  await mkdir(other)
  await writeFile(path.join(checkout, 'README.md'), '# A codebase of this test\n')
  await symlink(checkout, link)
  running = await serve(root)
  base = running.url
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

interface Answer {
  status: number
  body: any
}

async function call(method: string, pathname: string, body?: unknown, at: string = base): Promise<Answer> {
  const response = await fetch(at + pathname, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const type = response.headers.get('content-type') ?? ''
  return { status: response.status, body: type.includes('json') ? await response.json() : await response.text() }
}

interface Sent {
  event: string
  data: any
}

/** A chat's event stream, read one event at a time. */
async function listen(chatId: string, at: string = base) {
  const stop = new AbortController()
  const response = await fetch(`${at}/api/agent/chats/${chatId}/events`, { signal: stop.signal })
  const reader = (response.body as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const next = async (): Promise<Sent> => {
    for (;;) {
      const end = buffer.indexOf('\n\n')
      if (end >= 0) {
        const block = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const event = /^event: (.*)$/m.exec(block)?.[1]
        const data = /^data: (.*)$/m.exec(block)?.[1]
        if (event !== undefined && data !== undefined) return { event, data: JSON.parse(data) }
        continue
      }
      const { done, value } = await reader.read()
      if (done) throw new Error('The event stream ended.')
      buffer += decoder.decode(value, { stream: true })
    }
  }
  const until = async (wanted: string): Promise<Sent[]> => {
    const seen: Sent[] = []
    for (;;) {
      const sent = await next()
      seen.push(sent)
      if (sent.event === wanted) return seen
    }
  }
  return { next, until, close: () => stop.abort() }
}

const textOf = (events: Sent[]): string =>
  events
    .filter((sent) => sent.event === 'text')
    .map((sent) => sent.data.delta)
    .join('')

/** Sends a message about the diagram and returns every event of the turn, `done` last. */
async function turn(chatId: string, body: Record<string, unknown>, at: string = base): Promise<Sent[]> {
  const stream = await listen(chatId, at)
  expect((await stream.next()).event).toBe('hello')
  const started = await call('POST', `/api/agent/chats/${chatId}/turns`, { diagram: 'flow', ...body }, at)
  expect(started.status, JSON.stringify(started.body)).toBe(202)
  const events = await stream.until('done')
  stream.close()
  return events
}

async function eventually<T>(read: () => Promise<T | undefined> | T | undefined, what: string, within = 8000): Promise<T> {
  const deadline = Date.now() + within
  for (;;) {
    const value = await read()
    if (value !== undefined && value !== false) return value
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}.`)
    await new Promise((resolve) => setTimeout(resolve, 40))
  }
}

const pidsFile = (chatId: string, folder: string = root): string => path.join(folder, `pids-${chatId}.json`)

/** Where the stand-in stands, as it wrote it down. */
async function standsIn(chatId: string, folder: string = root): Promise<string> {
  return eventually(async () => {
    try {
      return (JSON.parse(await readFile(pidsFile(chatId, folder), 'utf8')) as { cwd: string }).cwd
    } catch {
      // Not there yet, or not written to the end yet.
      return undefined
    }
  }, 'the stand-in to start')
}

/** Starts a turn that hangs, says where its stand-in stands, and stops it. */
async function standsWhileItHangs(chatId: string, more: Record<string, unknown>, at: string = base, folder: string = root): Promise<string> {
  const stream = await listen(chatId, at)
  await stream.next()
  const started = await call('POST', `/api/agent/chats/${chatId}/turns`, { diagram: 'flow', message: 'fake:hang', ...more }, at)
  expect(started.status, JSON.stringify(started.body)).toBe(202)
  await stream.until('text')
  const cwd = await standsIn(chatId, folder)
  await call('DELETE', `/api/agent/chats/${chatId}/turn`, undefined, at)
  await stream.until('done')
  stream.close()
  return cwd
}

/** A chat's working folder, which this server made in its own scratch folder: found by the chat's id. */
async function workingFolderOf(chatId: string): Promise<string | undefined> {
  const made = (await readdir(tmpdir())).filter((name) => name.startsWith(SCRATCH_PREFIX)).map((name) => path.join(tmpdir(), name, chatId))
  return made.find((folder) => existsSync(folder))
}

/** The processes a case found standing and expects a stop to end: whatever of them still stands when the case is over is ended here, so that a red case leaves nothing behind. */
const mustEnd: number[] = []
afterEach(() => {
  for (const pid of mustEnd.splice(0)) {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // Ended, as it should have.
    }
  }
})

const parentOf = (pid: number): number => Number(execFileSync('ps', ['-o', 'ppid=', '-p', String(pid)], { encoding: 'utf8' }))

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** How many shapes the stand-in's script `add` has left on the diagram: one for each time it ran to its end. */
const added = async (): Promise<number> => ((await call('GET', '/api/diagrams/flow/outline')).body as string).split('Fake queue').length - 1

const argsOf = (answer: string): string[] => JSON.parse(/^ARGS (.*)$/m.exec(answer)?.[1] ?? '[]') as string[]
/** A path as a sentence of the server says it back: cut at eighty characters. */
const said = (written: string): string => (written.length > 80 ? `${written.slice(0, 79)}…` : written)

const IN_A_FOLDER = 'You were started in a folder of the person\'s, named in the context block.'
/** How the agent is told to read a large file of the folder: the end of that sentence of its standing instructions. */
const IN_PARTS = 'search it for what the message asks and read it in parts.'

describe('a turn that names a folder', () => {
  it('the agent is started in the folder a turn names, and the server writes nothing there', async () => {
    expect(await standsWhileItHangs('f1', { folder: checkout })).toBe(await realpath(checkout))
    expect(await readdir(checkout)).toEqual(['README.md'])
  })

  it('forgetting the chat, and closing the server, leave the folder as it was', async () => {
    const own = await mkdtemp(path.join(root, 'own-'))
    const codebase = path.join(own, 'codebase')
    await mkdir(codebase)
    await writeFile(path.join(codebase, 'README.md'), '# Kept\n')
    const server = await serve(own)
    const chatId = `keeps-${path.basename(own).toLowerCase().replace(/[^a-z0-9]/g, '')}`
    let closed = false
    try {
      expect(await standsWhileItHangs(chatId, { folder: codebase }, server.url, own)).toBe(codebase)
      // The folder the server writes into and removes is another one, of its own making.
      const working = await workingFolderOf(chatId)
      expect(working).toBeDefined()
      expect(working).not.toBe(codebase)

      expect((await call('DELETE', `/api/agent/chats/${chatId}`, undefined, server.url)).body).toEqual({ chatId, deleted: true })
      expect(existsSync(working as string)).toBe(false)
      expect(await readdir(codebase)).toEqual(['README.md'])
      expect(await readFile(path.join(codebase, 'README.md'), 'utf8')).toBe('# Kept\n')

      // A second chat is not forgotten: it goes with the server.
      expect(await standsWhileItHangs(`${chatId}-2`, { folder: codebase }, server.url, own)).toBe(codebase)
      const second = await workingFolderOf(`${chatId}-2`)
      expect(second).toBeDefined()
      await server.close()
      closed = true
      expect(existsSync(path.dirname(second as string))).toBe(false)
      expect(await readdir(codebase)).toEqual(['README.md'])
      expect(await readFile(path.join(codebase, 'README.md'), 'utf8')).toBe('# Kept\n')
    } finally {
      if (!closed) await server.close()
    }
  })

  it('through a link it is started in the real folder', async () => {
    expect(await standsWhileItHangs('f3', { folder: link })).toBe(await realpath(checkout))
  })

  it('from another folder it still reaches the diagram on the stage', async () => {
    const events = await turn('f4', { message: 'fake:add', folder: checkout })
    expect(events.at(-1)?.data.ok).toBe(true)
    expect((await call('GET', '/api/diagrams/flow/outline')).body).toContain('Fake queue')
    expect(await readdir(checkout)).toEqual(['README.md'])
  })

  it('with no folder a turn is what it was: in the chat\'s own working folder, with the recipe\'s own arguments', async () => {
    for (const [chatId, more] of [
      ['n1', {}],
      ['n2', { folder: null }],
      ['n3', { folder: '' }],
    ] as const) {
      const cwd = await standsWhileItHangs(chatId, more)
      expect(path.basename(cwd), chatId).toBe(chatId)
      expect(path.basename(path.dirname(cwd)).startsWith(SCRATCH_PREFIX), chatId).toBe(true)
      const args = argsOf(textOf(await turn(`${chatId}-args`, { message: 'fake:started', ...more })))
      // What the stand-in was handed after its own file: the recipe's arguments, with a session of the chat's own.
      expect(args.slice(0, 3), chatId).toEqual(['--system', '…', '--session-id'])
      expect(args, chatId).toHaveLength(4)
    }
  })

  it('a chat that changes folder is told the conversation again', async () => {
    const started = async (more: Record<string, unknown>): Promise<string[]> => argsOf(textOf(await turn('f6', { message: 'fake:started', ...more })))
    expect(await started({ folder: checkout })).toContain('--session-id')
    // The same folder again: the session is taken up.
    expect(await started({ folder: checkout })).toContain('--resume')
    // Another folder: a session of its own, and the last part of the chat is told again.
    const moved = textOf(await turn('f6', { message: 'fake:echo', folder: other }))
    expect(argsOf(moved)).toContain('--session-id')
    expect(argsOf(moved)).not.toContain('--resume')
    expect(moved).toContain('- The person: fake:started')
    expect(await started({ folder: other })).toContain('--resume')
    // No folder after a folder: again a session of its own.
    const none = await started({})
    expect(none).toContain('--session-id')
    expect(none).not.toContain('--resume')
    expect(await started({})).toContain('--resume')
  })

  it('every turn begins by saying how the agent takes the chat up: as a first turn, in its own session, or told the chat again', async () => {
    const begins = async (more: Record<string, unknown>): Promise<Sent> => (await turn('f6-word', { message: 'fake:started', ...more }))[0]
    // The first event of its turn: the turn, its number and the word, and nothing else.
    expect(await begins({ folder: checkout })).toEqual({ event: 'began', data: { turn: 1, seq: 1, chat: 'new' } })
    expect(await begins({ folder: checkout })).toEqual({ event: 'began', data: { turn: 2, seq: 1, chat: 'remembered' } })
    expect((await begins({ folder: other })).data.chat).toBe('told')
    expect((await begins({ folder: other })).data.chat).toBe('remembered')
    // No folder after a folder.
    expect((await begins({})).data.chat).toBe('told')
    // The chat read back and its kept file say nothing of it.
    expect(JSON.stringify((await call('GET', '/api/agent/chats/f6-word')).body)).not.toContain('began')
    const kept = path.join(root, 'diagrams', '.chats')
    // The server writes a kept file beside itself and renames it into place: such a name can be gone before it is read.
    const names = (await readdir(kept)).filter((name) => !name.endsWith('.tmp'))
    const files = await Promise.all(names.map((name) => readFile(path.join(kept, name), 'utf8')))
    expect(files.some((file) => file.includes('f6-word'))).toBe(true)
    expect(files.join('')).not.toContain('began')
  })

  it('a listener that joins while a turn runs is told how it began as well', async () => {
    const stream = await listen('f6-late')
    await stream.next()
    expect((await call('POST', '/api/agent/chats/f6-late/turns', { diagram: 'flow', message: 'fake:hang' })).status).toBe(202)
    await stream.until('text')
    const late = await listen('f6-late')
    expect((await late.next()).event).toBe('hello')
    expect(await late.next()).toEqual({ event: 'began', data: { turn: 1, seq: 1, chat: 'new' } })
    late.close()
    await call('DELETE', '/api/agent/chats/f6-late/turn')
    await stream.until('done')
    stream.close()
  })

  it('a chat taken up after the server was started again begins told the chat again', async () => {
    const own = await mkdtemp(path.join(root, 'began-'))
    let server = await serve(own)
    try {
      expect((await turn('f6-anew', { message: 'fake:started', folder: checkout }, server.url))[0].data.chat).toBe('new')
      await server.close()
      server = await startServer({ dir: path.join(own, 'diagrams'), port: 0, appDir: path.join(own, 'app') })
      expect((await turn('f6-anew', { message: 'fake:started', folder: checkout }, server.url))[0].data.chat).toBe('told')
    } finally {
      await server.close()
    }
  })

  it('a turn that is running keeps its folder', async () => {
    const stream = await listen('f7')
    await stream.next()
    expect((await call('POST', '/api/agent/chats/f7/turns', { diagram: 'flow', message: 'fake:hang', folder: checkout })).status).toBe(202)
    await stream.until('text')
    // A message for another folder while it works is refused as any message is, and moves nothing.
    const second = await call('POST', '/api/agent/chats/f7/turns', { diagram: 'flow', message: 'fake:hello', folder: other })
    expect(second.status).toBe(409)
    expect(second.body.code).toBe('turn-running')
    expect(await standsIn('f7')).toBe(checkout)
    await call('DELETE', '/api/agent/chats/f7/turn')
    await stream.until('done')
    stream.close()
    // The session it made is the first folder's: taken up there, not in the other.
    expect(argsOf(textOf(await turn('f7', { message: 'fake:started', folder: checkout })))).toContain('--resume')
  })

  it('what the agent is told: that it was started in a folder, and which', async () => {
    const there = textOf(await turn('f8', { message: 'fake:echo', folder: link }))
    const args = argsOf(there)
    expect(args[args.indexOf('--system') + 1]).toContain(IN_A_FOLDER)
    expect(args[args.indexOf('--system') + 1]).not.toContain('no files')
    expect(args[args.indexOf('--system') + 1]).toContain(IN_PARTS)
    expect(there).toContain(`You were started in the folder ${JSON.stringify(checkout)} of the person's computer.`)

    const nowhere = textOf(await turn('f8-none', { message: 'fake:echo' }))
    expect(argsOf(nowhere)[argsOf(nowhere).indexOf('--system') + 1]).toContain('You have no shell, no files and no web here, and you need none.')
    expect(nowhere).not.toContain('started in a folder')
    expect(nowhere).not.toContain(IN_PARTS)
    expect(nowhere).not.toContain('You were started in the folder')
  })

  it('each refusal says why, and starts nothing', async () => {
    await writeFile(path.join(root, 'a-file.txt'), 'a file')
    const missing = path.join(root, 'nowhere')
    const file = path.join(root, 'a-file.txt')
    const tooWide = (written: string) => ({ status: 403, body: { code: 'folder-too-wide', error: `"${said(written)}" holds your whole home folder, with your keys and your settings in it. Choose the folder of one project.` } })
    const about = { diagram: 'flow' }
    const refusals: Array<[string, Record<string, unknown>, Answer]> = [
      ['r-missing', { ...about, folder: missing }, { status: 422, body: { code: 'folder-not-found', error: `There is no folder at "${said(missing)}" on the computer this server runs on. Check the path, then send the message again.` } }],
      ['r-file', { ...about, folder: file }, { status: 422, body: { code: 'folder-not-found', error: `"${said(file)}" is a file, not a folder. Name the folder it is in.` } }],
      [
        'r-part',
        { ...about, folder: 'code/shop' },
        { status: 400, body: { code: 'bad-folder', error: '"code/shop" is not a whole path. Write the folder from the top, /Users/you/code/project, or from your home folder, ~/code/project.' } },
      ],
      [
        'r-number',
        { ...about, folder: 7 },
        { status: 400, body: { code: 'bad-folder', error: '"folder" must be the whole path of a folder on the computer this server runs on, as text on one line and at most 4096 characters, or be left out.' } },
      ],
      ['r-root', { ...about, folder: path.parse(root).root }, tooWide(path.parse(root).root)],
      ['r-home', { ...about, folder: homedir() }, tooWide(homedir())],
      ['r-home-short', { ...about, folder: '~' }, tooWide('~')],
      [
        'r-tutorial',
        { tutorial: { lines: ['The tutorial "Zoom" is open.', '1. Zoom in. THIS IS THE TASK IN HAND.'] }, folder: checkout },
        { status: 400, body: { code: 'bad-folder', error: 'A chat about a tutorial works in no folder: send "folder" with "diagram" only.' } },
      ],
      [
        'r-files',
        { ...about, harness: 'fake-files', folder: checkout },
        {
          status: 422,
          body: {
            code: 'harness-no-folder',
            error:
              'Fake files agent cannot work in a folder of yours yet: it finds the Superglass tools through a file in the folder it is started in, and this server writes nothing into your folders. Choose another agent, or empty the field Folder.',
          },
        },
      ],
    ]
    for (const [chatId, body, refused] of refusals) {
      expect(await call('POST', `/api/agent/chats/${chatId}/turns`, { message: 'fake:hang', ...body }), chatId).toEqual(refused)
    }
    // Nothing was started for any of them: each was refused before the server starts a program, so no stand-in
    // wrote itself down, and no chat has a turn.
    for (const [chatId] of refusals) {
      expect(existsSync(pidsFile(chatId)), chatId).toBe(false)
      const chat = await call('GET', `/api/agent/chats/${chatId}`)
      expect(chat.status === 404 || chat.body.turns.length === 0, `${chatId}: ${JSON.stringify(chat.body)}`).toBe(true)
    }
    expect(await readdir(checkout)).toEqual(['README.md'])
  })

  it('the folder gone between the message and the start ends the turn in a sentence', async () => {
    const going = path.join(root, 'going')
    await mkdir(going)
    const stream = await listen('f10')
    await stream.next()
    // A turn that is stopped is over at once for whoever watches, while its process takes two seconds to go…
    expect((await call('POST', '/api/agent/chats/f10/turns', { diagram: 'flow', message: 'fake:stubborn' })).status).toBe(202)
    await stream.until('text')
    await call('DELETE', '/api/agent/chats/f10/turn')
    await stream.until('done')
    // …so the next message is taken, its folder checked and found, and its agent waits to be started. The folder goes meanwhile.
    expect((await call('POST', '/api/agent/chats/f10/turns', { diagram: 'flow', message: 'fake:hello', folder: going })).status).toBe(202)
    await rm(going, { recursive: true })
    const events = await stream.until('done')
    stream.close()
    expect(events.filter((sent) => sent.event === 'error').map((sent) => sent.data.message)).toEqual([
      `The folder "${said(going)}" was there when the message came and is gone now. Check the field Folder, then send the message again.`,
    ])
    expect(events.at(-1)?.data.ok).toBe(false)
    expect(textOf(events)).toBe('')
  })

  it('the folder swapped for a link to a refused place between the message and the start ends the turn in a sentence, and nothing is started', async () => {
    const swapped = path.join(root, 'swapped')
    await mkdir(swapped)
    const stream = await listen('f11')
    await stream.next()
    // As above: the next message is taken with its folder checked while the stopped turn's process is still going…
    expect((await call('POST', '/api/agent/chats/f11/turns', { diagram: 'flow', message: 'fake:stubborn' })).status).toBe(202)
    await stream.until('text')
    await call('DELETE', '/api/agent/chats/f11/turn')
    await stream.until('done')
    expect((await call('POST', '/api/agent/chats/f11/turns', { diagram: 'flow', message: 'fake:hello', folder: swapped })).status).toBe(202)
    // …and meanwhile the folder is taken away and a link to the home folder stands at its path.
    await rm(swapped, { recursive: true })
    await symlink(homedir(), swapped)
    const events = await stream.until('done')
    stream.close()
    expect(events.filter((sent) => sent.event === 'error').map((sent) => sent.data.message)).toEqual([
      `The folder "${said(swapped)}" is not the folder it was when the message came. Check the field Folder, then send the message again.`,
    ])
    expect(events.at(-1)?.data.ok).toBe(false)
    // No stand-in was started for the second message: it would have spoken.
    expect(textOf(events)).toBe('')
  })

  it('a turn stopped while its folder is asked the second time starts no agent, and the chat takes the next message', async () => {
    let reached: () => void = () => undefined
    let letGo: () => void = () => undefined
    const asking = new Promise<void>((resolve) => {
      reached = resolve
    })
    secondAsking.held = { reached, letGo: new Promise<void>((resolve) => (letGo = resolve)) }
    // What a stand-in started for the turn would leave: one more shape on the diagram (`add`, which ends by itself).
    const before = await added()
    const stream = await listen('f12')
    await stream.next()
    expect((await call('POST', '/api/agent/chats/f12/turns', { diagram: 'flow', message: 'fake:add', folder: checkout })).status).toBe(202)
    // The turn is stopped in the wait of its second asking, and only then is the asking answered.
    await asking
    secondAsking.held = null
    expect((await call('DELETE', '/api/agent/chats/f12/turn')).body.stopped).toBe(true)
    const stopped = await stream.until('done')
    stream.close()
    expect(stopped.at(-1)?.data).toMatchObject({ ok: false, stopped: true })
    letGo()
    // The chat is not running: its next message is taken, and is answered once the stopped turn is all the way
    // over. By then a stand-in started for the stopped turn would have done its work and gone.
    const next = await turn('f12', { message: 'fake:hello', folder: checkout })
    expect(next.at(-1)?.data.ok).toBe(true)
    expect(await added()).toBe(before)
    expect(textOf(stopped)).toBe('')
  })
})

describe.skipIf(NO_LAUNCHER_HERE)(`a turn in a folder, from the second asking to the start ${WHERE_USED}`, () => {
  it('the folder swapped for a link after the second asking has answered: the turn ends in a sentence, and no agent is started where the link leads, be it a refused place or another folder', async () => {
    for (const [chatId, target] of [
      ['f13', '/dev'],
      ['f14', other],
    ]) {
      const swapped = path.join(root, `swapped-${chatId}`)
      await mkdir(swapped)
      secondAsking.answered = async () => {
        secondAsking.answered = null
        await rm(swapped, { recursive: true })
        await symlink(target, swapped)
      }
      const before = await added()
      const events = await turn(chatId, { message: 'fake:add', folder: swapped })
      expect(events.filter((sent) => sent.event === 'error').map((sent) => sent.data.message), target).toEqual([
        `The folder "${said(swapped)}" is not the folder it was when the message came. Check the field Folder, then send the message again.`,
      ])
      expect(events.at(-1)?.data.ok, target).toBe(false)
      // No stand-in ran for it: it would have spoken, and left a shape.
      expect(textOf(events), target).toBe('')
      expect(await added(), target).toBe(before)
    }
  })

  it('another real folder put at the folder\'s path after the second asking has answered: the turn ends in the same sentence, and no agent is started in it', async () => {
    const swapped = path.join(root, 'swapped-f22')
    await mkdir(swapped)
    secondAsking.answered = async () => {
      secondAsking.answered = null
      await rename(swapped, path.join(root, 'swapped-f22-aside'))
      await mkdir(swapped)
    }
    const before = await added()
    const events = await turn('f22', { message: 'fake:add', folder: swapped })
    expect(events.filter((sent) => sent.event === 'error').map((sent) => sent.data.message)).toEqual([
      `The folder "${said(swapped)}" is not the folder it was when the message came. Check the field Folder, then send the message again.`,
    ])
    expect(events.at(-1)?.data.ok).toBe(false)
    expect(textOf(events)).toBe('')
    expect(await added()).toBe(before)
  })

  it('the launcher is started in the folder and becomes the agent: no process stands between this server and the agent, which leads its own process group; a stop ends the agent and what it started', async () => {
    const stream = await listen('f15')
    await stream.next()
    expect((await call('POST', '/api/agent/chats/f15/turns', { diagram: 'flow', message: 'fake:hang', folder: checkout })).status).toBe(202)
    await stream.until('text')
    expect(await standsIn('f15')).toBe(checkout)
    // What this server started: the launcher, by this `node`, standing in the folder, with the agent's own command after what the check took.
    const asked = starts.at(-1)
    expect(asked).toMatchObject({ program: process.execPath, cwd: checkout })
    expect(asked?.args.slice(0, 2)).toEqual(['--disable-warning=ExperimentalWarning', LAUNCHER])
    expect(asked?.args.slice(3, 6)).toEqual([process.execPath, FAKE, '--system'])
    const { pid, child } = JSON.parse(await readFile(pidsFile('f15'), 'utf8')) as { pid: number; child: number }
    mustEnd.push(pid, child)
    // The stand-in is this server's own child, and the head of its process group, as in a turn with no folder.
    expect(parentOf(pid)).toBe(process.pid)
    expect(Number(execFileSync('ps', ['-o', 'pgid=', '-p', String(pid)], { encoding: 'utf8' }))).toBe(pid)
    if (process.platform === 'linux') {
      expect(await readlink(`/proc/${pid}/cwd`)).toBe(checkout)
      // Its command is the stand-in's own: nothing of the launcher is left.
      expect((await readFile(`/proc/${pid}/cmdline`, 'utf8')).split('\0').slice(0, 3)).toEqual([process.execPath, FAKE, '--system'])
    }
    expect(alive(pid) && alive(child)).toBe(true)
    expect((await call('DELETE', '/api/agent/chats/f15/turn')).body.stopped).toBe(true)
    expect((await stream.until('done')).at(-1)?.data).toMatchObject({ ok: false, stopped: true })
    stream.close()
    await eventually(() => !alive(pid) && !alive(child), 'the stand-in and its child to end')
  })

  it('a refusal by the launcher leaves the chat\'s session with its agent, as the same sentence from the second asking does', async () => {
    const started = async (folder: string): Promise<string[]> => argsOf(textOf(await turn('f18', { message: 'fake:started', folder })))
    const swapped = path.join(root, 'swapped-f18')
    await mkdir(swapped)
    expect(await started(swapped)).toContain('--session-id')
    expect(await started(swapped)).toContain('--resume')
    secondAsking.answered = async () => {
      secondAsking.answered = null
      await rm(swapped, { recursive: true })
      await symlink(other, swapped)
    }
    const refused = await turn('f18', { message: 'fake:started', folder: swapped })
    expect(refused.filter((sent) => sent.event === 'error').map((sent) => sent.data.message)).toEqual([`The folder "${said(swapped)}" is not the folder it was when the message came. Check the field Folder, then send the message again.`])
    // A folder stands at the path again: the session is taken up, not begun anew.
    await rm(swapped)
    await mkdir(swapped)
    expect(await started(swapped)).toContain('--resume')
  })
})

describe('the environment of a turn in a folder', () => {
  let withOptions: string
  /** What the agent says it has: NODE_OPTIONS as the recipe set it, nothing under the carrying name, the recipe's own variable, the server's address. */
  const ARRIVES = [`--require ./${WHO_LOADS}`, null, 'as the recipe says', expect.stringMatching(/^http:\/\/(127\.0\.0\.1|localhost):\d+/)]
  const loadedBy = async (chatId: string): Promise<boolean[]> =>
    (await readFile(path.join(root, `who-loaded-${chatId}.txt`), 'utf8'))
      .trimEnd()
      .split('\n')
      .map((line) => (JSON.parse(line) as string[]).some((argument) => argument.includes('startInFolder')))
  const says = async (chatId: string): Promise<unknown> => JSON.parse(textOf(await turn(chatId, { message: 'what is yours?', harness: 'fake-environment', folder: withOptions })))


  beforeAll(async () => {
    withOptions = path.join(root, 'with-options')
    await mkdir(withOptions)
    // Whichever node loads the file writes down its own command, in the file the recipe names.
    await writeFile(path.join(withOptions, WHO_LOADS), "require('node:fs').appendFileSync(process.env.WHO_LOADED, JSON.stringify(process.argv) + '\\n')\n")
  })

  it.skipIf(NO_LAUNCHER_HERE)(`through the launcher, what the recipe and the server set arrives in the agent, NODE_OPTIONS as it was and nothing under the carrying name; a file NODE_OPTIONS names in the folder is loaded by the agent's own node and not by the launcher's ${WHERE_USED}`, async () => {
    expect(await says('f20')).toEqual(ARRIVES)
    expect(starts.at(-1)?.args[1]).toBe(LAUNCHER)
    // Loaded once, and not by a node whose command names the launcher.
    expect(await loadedBy('f20')).toEqual([false])
  })

  it('where the launcher cannot become the agent, the same arrives in the agent, and the file is loaded once by the agent\'s own node', async () => {
    road.launcherCannot = true
    try {
      expect(await says('f21')).toEqual(ARRIVES)
      expect(starts.at(-1)?.args[0]).toBe('-e')
      expect(await loadedBy('f21')).toEqual([false])
    } finally {
      road.launcherCannot = false
    }
  })
})

describe('a turn in a folder, on both ways of starting it', () => {
  it('where the launcher cannot become the agent (Windows, a Node older than 26.1), the program is started on the folder\'s path with its own arguments, as it always was', async () => {
    road.launcherCannot = true
    try {
      expect(await standsWhileItHangs('f19', { folder: checkout })).toBe(checkout)
      const asked = starts.at(-1)
      expect(asked).toMatchObject({ program: process.execPath, cwd: checkout })
      expect(asked?.args.slice(0, 2)).toEqual([FAKE, '--system'])
      expect(asked?.args.some((arg) => arg.includes('startInFolder'))).toBe(false)
    } finally {
      road.launcherCannot = false
    }
  })

  it('says of a turn in a folder what it says of one in none: the answer as it is written, and a program that broke with its code and its last words', async () => {
    const told = (events: Sent[]): unknown[] => events.filter((sent) => sent.event === 'text' || sent.event === 'error' || sent.event === 'done').map((sent) => [sent.event, sent.data.delta ?? sent.data.message ?? sent.data.ok])
    const inFolder = told(await turn('f16', { message: 'fake:crash', folder: checkout }))
    expect(inFolder).toEqual(told(await turn('f17', { message: 'fake:crash' })))
    expect(inFolder).toEqual([
      ['text', 'About to break'],
      ['error', 'Fake agent stopped with an error (exit code 3): fake harness: something broke fake harness: giving up'],
      ['done', false],
    ])
  })
})

describe('GET /api/agent/harnesses', () => {
  it('says that this server takes a folder, what Claude Code is given in one, and no path', async () => {
    const { status, body } = await call('GET', '/api/agent/harnesses')
    expect(status).toBe(200)
    expect(body.folders).toBe(true)
    const byId = Object.fromEntries(body.harnesses.map((harness: { id: string }) => [harness.id, harness]))
    expect(byId.claude.folderNote).toBe('Claude Code is given tools that read files and none that changes one or runs a command. This was written from its documentation: nobody has tried it with a whole turn yet.')
    for (const id of ['fake', 'fake-text', 'fake-files', 'kiro', 'codex', 'gemini']) expect(byId[id].folderNote, id).toBeUndefined()
    // Nothing of where anything is leaves the server: no folder of this file's, not the server's own.
    const whole = JSON.stringify(body)
    for (const folder of [root, tmpdir(), SCRATCH_PREFIX]) expect(whole).not.toContain(folder)
  })

  /** What the list says of each agent as `inFolder`, by the agent's id. */
  const saidInFolder = async (): Promise<Record<string, unknown>> =>
    Object.fromEntries((await call('GET', '/api/agent/harnesses')).body.harnesses.map((harness: { id: string; inFolder?: unknown }) => [harness.id, harness.inFolder]))

  it('says of every agent, as true or false, whether a turn that names a folder starts its program there', async () => {
    expect(await saidInFolder()).toEqual({
      claude: true,
      kiro: false,
      codex: false,
      gemini: false,
      fake: true,
      'fake-text': true,
      'fake-files': false,
      'fake-environment': true,
      ...(REGROUPS === null ? {} : { 'fake-regroups': true }),
    })
  })

  // No turn is sent here: each recipe of the list, the built-in ones too, is handed to the check of a turn's folder as data.
  it('says false of exactly the agents for which a turn that names a good folder is refused', async () => {
    const said = await saidInFolder()
    const { harnesses } = await loadConfig(path.join(root, 'diagrams', 'agent.json'))
    expect(harnesses.map((recipe) => recipe.id).sort()).toEqual(Object.keys(said).sort())
    for (const recipe of harnesses) {
      const answer = await startFolder(checkout, { tutorial: false, thisComputerOnly: true, recipe, homes: homeFolders() })
      expect(answer, recipe.id).toMatchObject(said[recipe.id] === true ? { folder: checkout } : { code: 'harness-no-folder' })
    }
  })
})

describe.skipIf(REGROUPS === null)('a recipe whose program puts itself into a process group of its own (GNU timeout; skipped where this computer has none)', () => {
  it.each([
    ['in a folder', 'g1', (): Record<string, unknown> => ({ folder: checkout })],
    ['in no folder', 'g2', (): Record<string, unknown> => ({})],
  ])('%s, Stop ends the program, the agent under it and what the agent started', async (_where, chatId, more) => {
    const stream = await listen(chatId)
    await stream.next()
    expect((await call('POST', `/api/agent/chats/${chatId}/turns`, { diagram: 'flow', message: 'fake:hang', harness: 'fake-regroups', ...more() })).status).toBe(202)
    await stream.until('text')
    await standsIn(chatId)
    const { pid, child } = JSON.parse(await readFile(pidsFile(chatId), 'utf8')) as { pid: number; child: number }
    const program = parentOf(pid)
    // The program is this server's own child on both ways of starting it. A stand-in whose program is gone has
    // been taken up by a process that is not the program, which a sweep never ends.
    expect(parentOf(program)).toBe(process.pid)
    mustEnd.push(program, pid, child)
    expect(alive(program) && alive(pid) && alive(child)).toBe(true)
    expect((await call('DELETE', `/api/agent/chats/${chatId}/turn`)).body.stopped).toBe(true)
    expect((await stream.until('done')).at(-1)?.data).toMatchObject({ ok: false, stopped: true })
    stream.close()
    await eventually(() => !alive(program) && !alive(pid) && !alive(child), 'the program, the stand-in and its child to end', 6000)
  })
})

describe('a line of the chat is said in letters alone', () => {
  /** Text made from code points: a row never holds a mark that is not seen. */
  const mark = (...points: number[]): string => String.fromCodePoint(...points)
  /** A text as its units are written out: a backslash, the letter u and four digits each. */
  const written = (text: string): string => text.split('').map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`).join('')
  /** A bell, an escape, a mark of direction and a tag letter, four times over: written out they are longer than the tail of the command line shows. */
  const MARKS = [0x07, 0x1b, 0x202e, 0xe0041].map((point) => mark(point))
  const MARKED = MARKS.join('').repeat(4)
  /** The lines of the turn in the stream, as the page is sent them. */
  const sent = (events: Sent[]): string[] => events.filter((event) => event.event === 'activity').map((event) => event.data.line as string)
  /** The lines of each turn in the chat's file once it holds `turns` turns: a turn is kept a moment after it ends. */
  const kept = (chatId: string, turns: number): Promise<string[][]> =>
    eventually(async () => {
      const file = path.join(root, 'diagrams', '.chats', fileOf(chatId))
      const lines = existsSync(file) ? (await readFile(file, 'utf8')).trimEnd().split('\n') : []
      if (lines.length !== turns + 1) return undefined
      return lines.slice(1).map((line) => (JSON.parse(line) as { items: { type: string; line?: string }[] }).items.flatMap((item) => (item.type === 'activity' ? [item.line ?? ''] : [])))
    }, `the chat ${chatId} to be kept`)

  it('a line that names what the agent asked for holds each mark by its number and no path of the folder: in the stream, in the kept chat, told again and at the tail', async () => {
    const line = `Read the page https://example.invalid/at/notes${written(MARKED)}`
    const lines = sent(await turn('letters', { message: `fake:link read https://example.invalid/at/${checkout}/notes${MARKED}`, folder: checkout }))
    expect(lines).toEqual([line])
    expect(await kept('letters', 1)).toEqual([[line]])
    // Another folder: the agent is told the chat again, and the stand-in answers with what it was told.
    expect(textOf(await turn('letters', { message: 'fake:echo', folder: other })).split('\n')).toContain(`  You did: ${line}`)
    const tail = tailLine(lines[0])
    expect(tail.length).toBeLessThanOrEqual(120)
    for (const raw of MARKS) expect(tail).not.toContain(raw)
  })

  it('a path under a folder whose name holds a mark is said from the folder all the same, in the stream and in the kept chat', async () => {
    const marked = path.join(root, `soft${mark(0xad)}hyphen`)
    await mkdir(marked)
    const lines = sent(await turn('letters-folder', { message: `fake:link read https://example.invalid/at/${marked}/notes`, folder: marked }))
    expect(lines).toEqual(['Read the page https://example.invalid/at/notes'])
    expect(await kept('letters-folder', 1)).toEqual([lines])
  })

  it('a line of plain letters is what it was, in the stream and in the kept chat', async () => {
    const lines = sent(await turn('letters-plain', { message: 'fake:link read https://example.com/post?page=2 and <https://docs.example.org/a>', folder: checkout }))
    expect(lines).toEqual(['Read the page https://example.com/post?page=2', 'Read the page https://docs.example.org/a'])
    expect(await kept('letters-plain', 1)).toEqual([lines])
  })
})
