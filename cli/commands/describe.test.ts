import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { startServer } from '../../server'
import type { RunningServer } from '../../server'
import { COMMAND_REQUEST, TAB_REQUEST } from '../../src/api/describeRepo'
import { TECH } from '../../src/name.mjs'
import { eventNames } from '../bench/agent'
import { agentAtWork } from '../bench/testing'
import { ArchClient, ServerError } from '../client'
import { EXIT } from '../errors'
import { readDiagramFile } from '../files'
import { commandName } from '../host/installed'
import type { Io } from '../io'
import { run } from '../run'

/**
 * `superglass describe <folder>` on a server of this file's own whose every agent is the stand-in (fake-harness.mjs:
 * it plays the script that its recipe names and asks no model). This proves the command, not an agent: what a
 * real one draws of a real repo is for a person to try.
 */

/** Every start of a program by this server, as it was asked for: the last one is the turn's that a case has just sent. */
const starts = vi.hoisted(() => [] as { program: string; args: readonly string[]; cwd: string }[])
vi.mock('../../server/agent/process', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../server/agent/process')>()
  const startProgram: typeof real.startProgram = (program, args, options) => {
    starts.push({ program, args, cwd: options.cwd })
    return real.startProgram(program, args, options)
  }
  return { ...real, startProgram }
})

const FAKE = fileURLToPath(new URL('../../server/agent/fake-harness.mjs', import.meta.url))

/** The stand-in as a recipe that plays one script, whatever the message says. */
const playing = (script: string | null): Record<string, unknown> => ({
  program: process.execPath,
  args: [FAKE, ...(script === null ? [] : ['--play', script]), '--system', '{systemPrompt}', '--session-id', '{session}'],
  stdin: 'prompt',
  output: 'claude-stream-json',
})

/** The agents of this server, each under an id that names what it does. */
const DRAWS = { id: 'draws', name: 'Drawing agent' }
const SILENT = { id: 'silent', name: 'Silent agent' }
const FAILS = { id: 'fails', name: 'Failing agent' }
const HANGS = { id: 'hangs', name: 'Hanging agent' }
const FILES = { id: 'files', name: 'Agent with files' }
const ABSENT = { id: 'absent', name: 'Absent agent' }

let server: RunningServer
let root: string
let client: ArchClient
/** Where no app answers. */
const NOBODY = 'http://127.0.0.1:1'

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'describe-')))
  const harnesses = [
    { ...DRAWS, ...playing('add') },
    { ...SILENT, ...playing(null) },
    { ...FAILS, ...playing('fail') },
    { ...HANGS, ...playing('hang') },
    { ...FILES, ...playing('add'), files: [{ path: 'settings.json', text: '{}' }] },
    { ...ABSENT, ...playing(null), program: path.join(root, 'no-such-agent') },
    // The built-in agents are the stand-in too, so that no look and no turn starts a real program of this machine.
    ...['claude', 'kiro', 'codex', 'gemini'].map((id) => ({ id, name: `Stand-in for ${id}`, ...playing(null) })),
  ]
  const agentConfig = path.join(root, 'agents.json')
  await writeFile(agentConfig, JSON.stringify({ default: DRAWS.id, harnesses }))
  const appDir = path.join(root, 'page')
  await mkdir(appDir)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass</title>')
  server = await startServer({ dir: path.join(root, 'workspace'), port: 0, watch: false, appDir, agentConfig })
  client = new ArchClient(server.url)
})

afterAll(async () => {
  await server.close()
})

/** A folder of this file's own with one file in it, as a repo's folder. */
async function repo(name: string): Promise<string> {
  const folder = path.join(root, 'code', name)
  await mkdir(folder, { recursive: true })
  await writeFile(path.join(folder, 'README.md'), `# ${name}\n`)
  return folder
}

interface Ran {
  code: number
  out: string
  err: string
}

/** Runs one command line from the folder `root`, with `stdin` as what the person types; `said` hears each line of standard error as it is written; `streams` says what the person's streams are. */
async function typed(argv: readonly string[], said: (line: string) => void = () => undefined, stdin = '', streams: Pick<Io, 'errIsTerminal' | 'errColumns' | 'errOnOneRow' | 'errRowsOver'> = {}): Promise<Ran> {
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
    ...streams,
  }
  const code = await run(argv, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** `superglass describe …` at this file's server, or at another address. */
const describeRepo = (args: readonly string[], said?: (line: string) => void, at: string = server.url): Promise<Ran> => typed(['describe', ...args, '--server', at], said)

/** `superglass describe …` at this file's server, by a person who reads standard error at a terminal. */
const describeAtTerminal = (args: readonly string[], said?: (line: string) => void): Promise<Ran> => typed(['describe', ...args, '--server', server.url], said, '', { errIsTerminal: true })

/** `superglass describe …` at this file's server, by a person who types `answer` where the command asks. */
const describeAnswering = (answer: string, args: readonly string[]): Promise<Ran> => typed(['describe', ...args, '--server', server.url], undefined, answer)

/** Interrupts the run of `args` once the agent is at work and a shape has been added to the diagram `id`. */
const interruptedAfterDrawing = (id: string, args: readonly string[]): Promise<Ran> =>
  describeRepo(args, (line) => {
    if (!line.startsWith('Watch it draw')) return
    void agentAtWork(server)
      .then(() => client.applyOps(id, [{ op: 'addShape', concept: 'service', label: 'Drawn meanwhile' }]))
      .then(() => process.emit('SIGINT', 'SIGINT'))
  })

const diagrams = async (): Promise<string[]> => (await client.list()).map((diagram) => diagram.id)
const chats = async (): Promise<string[]> => ((await client.request('GET', '/api/agent/chats')).body as { chats: { chatId: string }[] }).chats.map((chat) => chat.chatId)
const turnsOf = async (chat: string): Promise<{ message: string }[]> => ((await client.request('GET', `/api/agent/chats/${chat}`)).body as { turns: { message: string }[] }).turns
const shapesOf = async (id: string): Promise<string[]> => Object.values((await client.get(id)).document.nodes).map((shape) => shape.label)
const fileOf = (id: string): string => path.join(root, 'workspace', `${id}${TECH.drawing.written}`)
const addressOf = (id: string): string => `${server.url}/?doc=${id}`

/** What a run has left on the server: the diagrams and the chats that were not there before it. */
async function leftBy(ran: () => Promise<Ran>): Promise<{ ran: Ran; diagrams: string[]; chats: string[] }> {
  const before = { diagrams: await diagrams(), chats: await chats() }
  const result = await ran()
  return {
    ran: result,
    diagrams: (await diagrams()).filter((id) => !before.diagrams.includes(id)),
    chats: (await chats()).filter((id) => !before.chats.includes(id)),
  }
}

/** The requests that reach the agent's chats while `ran` runs: the method and the path of each. */
async function chatRequestsOf(ran: () => Promise<unknown>): Promise<string[]> {
  const heard: string[] = []
  const hear = (req: IncomingMessage): void => {
    if (req.url?.startsWith('/api/agent/chats')) heard.push(`${req.method} ${req.url}`)
  }
  server.server.on('request', hear)
  try {
    await ran()
  } finally {
    server.server.off('request', hear)
  }
  return heard
}

/** An app of fixed answers on a port of its own, with the requests that reached it. */
async function fixedApp(answer: (url: string) => { status: number; body: unknown }): Promise<{ url: string; asked: string[]; close: () => Promise<void> }> {
  const asked: string[] = []
  const app = createServer((req, res) => {
    asked.push(`${req.method} ${req.url}`)
    const { status, body } = answer(req.url ?? '')
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
  })
  await new Promise<void>((resolve) => app.listen(0, '127.0.0.1', resolve))
  const { port } = app.address() as { port: number }
  return { url: `http://127.0.0.1:${port}`, asked, close: () => new Promise((resolve) => app.close(() => resolve())) }
}

/** The system prompt that a program was started with. */
const systemOf = (start: { args: readonly string[] } | undefined): string | undefined => start?.args[start.args.indexOf('--system') + 1]

/** One turn sent as the page sends it, waited for to its end. */
async function pageTurn(chat: string, body: Record<string, unknown>): Promise<void> {
  const listening = new AbortController()
  try {
    const events = eventNames(`${server.url}/api/agent/chats/${chat}/events`, listening.signal)
    await events.next()
    expect((await client.request('POST', `/api/agent/chats/${chat}/turns`, body)).status).toBe(202)
    for await (const name of events) if (name === 'done') break
  } finally {
    listening.abort()
  }
}

describe('a drawing', () => {
  it('makes a new diagram named after the folder, has the agent draw in it, and says the file and the address', async () => {
    const shop = await repo('shop')
    const { ran, diagrams: made, chats: kept } = await leftBy(() => describeRepo([shop, '--agent', DRAWS.id]))
    expect(ran.code).toBe(EXIT.ok)
    expect(made).toEqual(['shop-architecture'])
    expect((await client.get('shop-architecture')).name).toBe('shop architecture')
    expect(await shapesOf('shop-architecture')).toEqual(['Fake queue'])
    expect(ran.err.split('\n')).toEqual([
      `${DRAWS.name} reads ${shop} and draws its architecture. What it reads is sent to its provider.`,
      `Watch it draw at ${addressOf('shop-architecture')}. This can take some minutes. Ctrl+C stops it.`,
    ])
    expect(ran.out.split('\n')).toEqual(['Drew "shop architecture": 1 layer, 1 shape, 0 connectors.', 'Added a queue called Fake queue.', `File: ${fileOf('shop-architecture')}`, `Open it at ${addressOf('shop-architecture')}`])
    // The chat stays with the drawing, and its record holds the command's request to the letter.
    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatch(/^describe-/)
    expect((await turnsOf(kept[0])).map((turn) => turn.message)).toEqual([COMMAND_REQUEST])
  })

  it('asks the agent that the chat starts with where --agent is left out, takes a folder as it is typed from where the person stands, and overwrites nothing: a second run makes a second diagram', async () => {
    await repo('shop')
    const { ran, diagrams: made } = await leftBy(() => describeRepo(['code/shop']))
    expect(ran.code).toBe(EXIT.ok)
    expect(made).toEqual(['shop-architecture-2'])
    expect(ran.err).toContain(`${DRAWS.name} reads ${path.join(root, 'code', 'shop')} and draws its architecture.`)
    expect(await shapesOf('shop-architecture')).toEqual(['Fake queue'])
  })

  it('with --json prints one object: the diagram, the folder, the agent, the file, the address, the counts and the answer', async () => {
    const billing = await repo('billing')
    const ran = await describeRepo([billing, '--agent', DRAWS.id, '--json'])
    expect(ran.code).toBe(EXIT.ok)
    expect(JSON.parse(ran.out)).toEqual({
      id: 'billing-architecture',
      name: 'billing architecture',
      folder: billing,
      agent: DRAWS.id,
      file: fileOf('billing-architecture'),
      url: addressOf('billing-architecture'),
      summary: expect.objectContaining({ layers: 1, shapes: 1, connectors: 0 }),
      answer: 'Added a queue called Fake queue.',
    })
  })
})

describe('at a terminal', () => {
  /** A line of the list: two blanks, the time since the agent was asked, two blanks, what it did. */
  const LISTED = /^ {2}\d+:\d\d {2}(.+)$/
  const twoLines = (folder: string, agent: { name: string }, id: string): string[] => [
    `${agent.name} reads ${folder} and draws its architecture. What it reads is sent to its provider.`,
    `Watch it draw at ${addressOf(id)}. This can take some minutes. Ctrl+C stops it.`,
  ]

  it('on a terminal, lists what the agent does between the two lines and the result', async () => {
    const tailed = await repo('tailed')
    const ran = await describeAtTerminal([tailed, '--agent', DRAWS.id])
    expect(ran.code).toBe(EXIT.ok)
    const said = ran.err.split('\n')
    expect(said.slice(0, 2)).toEqual(twoLines(tailed, DRAWS, 'tailed-architecture'))
    expect(said.slice(2).map((line) => LISTED.exec(line)?.[1])).toEqual(['Read the diagram', 'Added 1 shape'])
    expect(ran.out.split('\n')).toEqual(['Drew "tailed architecture": 1 layer, 1 shape, 0 connectors.', 'Added a queue called Fake queue.', `File: ${fileOf('tailed-architecture')}`, `Open it at ${addressOf('tailed-architecture')}`])
  })

  it('on a terminal with --json, standard output is the one object and nothing else', async () => {
    const listed = await repo('listed')
    const ran = await describeAtTerminal([listed, '--agent', DRAWS.id, '--json'])
    expect(ran.code).toBe(EXIT.ok)
    expect(JSON.parse(ran.out)).toMatchObject({ id: 'listed-architecture', folder: listed, answer: 'Added a queue called Fake queue.' })
    expect(ran.err.split('\n').slice(2).map((line) => LISTED.exec(line)?.[1])).toEqual(['Read the diagram', 'Added 1 shape'])
  })

  it('on a terminal, asks how wide standard error is at each line of the list', async () => {
    const sized = await repo('sized')
    let asked = 0
    const errColumns = (): number => {
      asked += 1
      return 80
    }
    const ran = await typed(['describe', sized, '--agent', DRAWS.id, '--server', server.url], undefined, '', { errIsTerminal: true, errColumns })
    expect(ran.code).toBe(EXIT.ok)
    expect(asked).toBe(2)
  })

  it('on a terminal, writes each line of the list as a line that takes one row, and no other line so', async () => {
    const rowed = await repo('rowed')
    const onOneRow: string[] = []
    const ran = await typed(['describe', rowed, '--agent', DRAWS.id, '--server', server.url], undefined, '', { errIsTerminal: true, errOnOneRow: (line) => onOneRow.push(line) })
    expect(ran.code).toBe(EXIT.ok)
    expect(onOneRow.map((line) => LISTED.exec(line)?.[1])).toEqual(['Read the diagram', 'Added 1 shape'])
    expect(ran.err.split('\n')).toEqual(twoLines(rowed, DRAWS, 'rowed-architecture'))
  })

  it('on a terminal, switches the wrap on once more when the list ends, and before the line of an interrupt; where standard error is no terminal, never', async () => {
    const order: string[] = []
    const streams = { errIsTerminal: true, errOnOneRow: () => undefined, errRowsOver: () => void order.push('wrap on') }
    const ended = await repo('ended')
    expect((await typed(['describe', ended, '--agent', DRAWS.id, '--server', server.url], undefined, '', streams)).code).toBe(EXIT.ok)
    expect(order).toEqual(['wrap on'])

    order.length = 0
    const stopped = await repo('stopped')
    const heard = (line: string): void => {
      if (line.startsWith('Interrupted')) order.push('Interrupted')
      if (line.startsWith('Watch it draw')) void agentAtWork(server).then(() => process.emit('SIGINT', 'SIGINT'))
    }
    expect((await typed(['describe', stopped, '--agent', HANGS.id, '--server', server.url], heard, '', streams)).code).toBe(EXIT.failed)
    expect(order).toEqual(['wrap on', 'Interrupted', 'wrap on'])

    order.length = 0
    const piped = await repo('piped')
    expect((await typed(['describe', piped, '--agent', DRAWS.id, '--server', server.url], undefined, '', { errRowsOver: streams.errRowsOver })).code).toBe(EXIT.ok)
    expect(order).toEqual([])
  })

  it('interrupted on a terminal: no line follows the failure', async () => {
    const cut = await repo('cut')
    const ran = await describeAtTerminal([cut, '--agent', HANGS.id], (line) => {
      if (line.startsWith('Watch it draw')) void agentAtWork(server).then(() => process.emit('SIGINT', 'SIGINT'))
    })
    expect(ran.code).toBe(EXIT.failed)
    expect(ran.err.split('\n')).toEqual([
      ...twoLines(cut, HANGS, 'cut-architecture'),
      `Interrupted: stopping ${HANGS.name}. Interrupt once more to end at once.`,
      `superglass: ${HANGS.name} did not finish: The turn was stopped. Nothing was drawn.`,
    ])
  })
})

describe('what the agent is told', () => {
  it('is, to the letter, what a turn of the page is told for the same folder and agent; the agent stands in the folder, and every program that the server started is this node', async () => {
    const orders = await repo('orders')
    expect((await describeRepo([orders, '--agent', DRAWS.id])).code).toBe(EXIT.ok)
    const byCommand = starts.at(-1)
    const onStage = await client.create({ name: 'On the stage' })
    await pageTurn('page-orders', { diagram: onStage.id, message: TAB_REQUEST, folder: orders, harness: DRAWS.id, ui: { viewMode: '3d', selection: { shapes: [], connectors: [] } }, suggested: [TAB_REQUEST] })
    const byPage = starts.at(-1)
    expect(byPage).not.toBe(byCommand)
    expect(systemOf(byCommand)).toBeTypeOf('string')
    expect(systemOf(byCommand)).toBe(systemOf(byPage))
    expect(byCommand?.cwd).toBe(orders)
    expect(byPage?.cwd).toBe(orders)
    expect(starts.map((start) => start.program).filter((program) => program !== process.execPath)).toEqual([])
  })
})

describe('where no drawing comes of it', () => {
  it('an agent that answers and draws nothing: exit 1 with its answer, and the empty diagram and its chat are taken away', async () => {
    const quiet = await repo('quiet')
    const { ran, diagrams: left, chats: kept } = await leftBy(() => describeRepo([quiet, '--agent', SILENT.id]))
    expect(ran.code).toBe(EXIT.failed)
    expect(ran.err).toContain(`superglass: ${SILENT.name} drew nothing. It said: Hello from the fake agent.`)
    expect(ran.out).toBe('')
    expect(left).toEqual([])
    expect(kept).toEqual([])
  })

  it('an agent that fails: exit 1 with the turn\'s sentence, and nothing is left', async () => {
    const broke = await repo('broke')
    const { ran, diagrams: left, chats: kept } = await leftBy(() => describeRepo([broke, '--agent', FAILS.id]))
    expect(ran.code).toBe(EXIT.failed)
    expect(ran.err.split('\n').at(-1)).toBe(`superglass: ${FAILS.name} did not finish: The agent could not finish: Credit balance is too low. Nothing was drawn.`)
    expect(left).toEqual([])
    expect(kept).toEqual([])
  })

  it('interrupted while the agent works: the turn is stopped, exit 1, and nothing is left', async () => {
    const slow = await repo('slow')
    const listeners = process.listenerCount('SIGINT')
    const { ran, diagrams: left, chats: kept } = await leftBy(() =>
      describeRepo([slow, '--agent', HANGS.id], (line) => {
        if (line.startsWith('Watch it draw')) void agentAtWork(server).then(() => process.emit('SIGINT', 'SIGINT'))
      }),
    )
    expect(ran.err).toContain(`Interrupted: stopping ${HANGS.name}. Interrupt once more to end at once.`)
    expect(ran.err).toContain(`superglass: ${HANGS.name} did not finish: The turn was stopped. Nothing was drawn.`)
    expect(ran.code).toBe(EXIT.failed)
    expect(process.listenerCount('SIGINT')).toBe(listeners)
    expect(left).toEqual([])
    expect(kept).toEqual([])
  })

  it('interrupted after something was drawn: the diagram is kept, and the failure says where it is', async () => {
    const half = await repo('half')
    const { ran, diagrams: left, chats: kept } = await leftBy(() => interruptedAfterDrawing('half-architecture', [half, '--agent', HANGS.id]))
    expect(ran.err).toContain(`superglass: ${HANGS.name} did not finish: The turn was stopped. What it drew so far is kept as "half-architecture" (1 shape): ${addressOf('half-architecture')}`)
    expect(ran.code).toBe(EXIT.failed)
    expect(left).toEqual(['half-architecture'])
    expect(await shapesOf('half-architecture')).toEqual(['Drawn meanwhile'])
    expect(kept).toEqual([])
  })

  it('an empty diagram that the server will not delete, since somebody changed it meanwhile, is kept, and the failure says where it is', async () => {
    const remove = vi.spyOn(ArchClient.prototype, 'remove').mockRejectedValueOnce(new ServerError(409, 'It has changed since that revision.'))
    const { ran, diagrams: left, chats: kept } = await leftBy(async () => describeRepo([await repo('raced'), '--agent', SILENT.id]))
    remove.mockRestore()
    expect(ran.code).toBe(EXIT.failed)
    expect(ran.err).toContain(`superglass: ${SILENT.name} drew nothing. It said: Hello from the fake agent. "raced-architecture" was changed meanwhile and is kept: ${addressOf('raced-architecture')}`)
    expect(left).toEqual(['raced-architecture'])
    expect(kept).toEqual([])
  })
})

describe('with --json, a failure that keeps a diagram', () => {
  it('holds the diagram\'s id and its address beside the error and the exit code', async () => {
    const ran = await interruptedAfterDrawing('named-architecture', [await repo('named'), '--agent', HANGS.id, '--json'])
    expect(ran.code).toBe(EXIT.failed)
    expect(JSON.parse(ran.err.split('\n').at(-1) ?? '')).toEqual({
      error: `${HANGS.name} did not finish: The turn was stopped. What it drew so far is kept as "named-architecture" (1 shape): ${addressOf('named-architecture')}`,
      exit: EXIT.failed,
      id: 'named-architecture',
      url: addressOf('named-architecture'),
    })
  })
})

describe('--out: a copy in a file that the person names', () => {
  /** A diagram's file in the folder `docs` of where the person stands, as it is typed and whole. */
  const inDocs = (stem: string): { typed: string; whole: string } => ({ typed: `docs/${stem}${TECH.drawing.written}`, whole: path.join(root, 'docs', `${stem}${TECH.drawing.written}`) })
  const diagramIn = async (file: string): Promise<unknown> => (await readDiagramFile(file)).document
  /** A file that is there before the command runs. */
  async function there(stem: string): Promise<{ typed: string; whole: string }> {
    const file = inDocs(stem)
    await mkdir(path.dirname(file.whole), { recursive: true })
    await writeFile(file.whole, 'as it was')
    return file
  }

  it('a new file: once the agent has drawn, the diagram is also written there, equal to the workspace\'s, and the result names the copy', async () => {
    const copy = inDocs('architecture')
    const { ran, diagrams: made } = await leftBy(async () => describeRepo([await repo('copied'), '--agent', DRAWS.id, '--out', copy.typed]))
    expect(ran.code).toBe(EXIT.ok)
    expect(made).toEqual(['copied-architecture'])
    expect(ran.out.split('\n').slice(-3)).toEqual([`File: ${fileOf('copied-architecture')}`, `Copy: ${copy.whole}`, `Open it at ${addressOf('copied-architecture')}`])
    expect(await diagramIn(copy.whole)).toEqual(await diagramIn(fileOf('copied-architecture')))
  })

  it('with --json the result holds the copy\'s file as "out"', async () => {
    const copy = inDocs('as-json')
    const ran = await describeRepo([await repo('copied'), '--agent', DRAWS.id, '--out', copy.typed, '--json'])
    expect(JSON.parse(ran.out)).toMatchObject({ file: fileOf('copied-architecture-2'), out: copy.whole })
  })

  it('a file that is there, and no answer to the question: exit 4, its bytes as they were, no diagram is made and no request reaches the chats', async () => {
    const file = await there('unanswered')
    let left: Awaited<ReturnType<typeof leftBy>> | undefined
    const reached = await chatRequestsOf(async () => {
      left = await leftBy(async () => describeRepo([await repo('shop'), '--agent', DRAWS.id, '--out', file.typed]))
    })
    expect(left?.ran.code).toBe(EXIT.refused)
    expect(left?.ran.err.split('\n')).toEqual([
      `${file.typed} already exists and will be overwritten (--yes skips this question). Go on? Type y and Enter (anything else: nothing is asked).`,
      `superglass: Nothing was asked, and ${file.typed} is as it was.`,
    ])
    expect(await readFile(file.whole, 'utf8')).toBe('as it was')
    expect(left?.diagrams).toEqual([])
    expect(reached).toEqual(['GET /api/agent/chats', 'GET /api/agent/chats'])
  })

  it('"y" to the question: the file is overwritten, and the result says so', async () => {
    const file = await there('answered')
    const { ran, diagrams: made } = await leftBy(async () => describeAnswering('y\n', [await repo('answered'), '--agent', DRAWS.id, '--out', file.typed]))
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.out).toContain(`\nCopy: ${file.whole} (overwritten)\n`)
    expect(await diagramIn(file.whole)).toEqual(await diagramIn(fileOf(made[0])))
  })

  it('--yes: the file is overwritten after a warning on standard error, and nothing is asked', async () => {
    const file = await there('warned')
    const { ran, diagrams: made } = await leftBy(async () => describeRepo([await repo('warned'), '--agent', DRAWS.id, '--out', file.typed, '--yes']))
    expect(ran.code).toBe(EXIT.ok)
    expect(ran.err.split('\n')[0]).toBe(`Warning: ${file.typed} already exists and will be overwritten.`)
    expect(ran.err).not.toContain('Go on?')
    expect(ran.out).toContain(`\nCopy: ${file.whole} (overwritten)\n`)
    expect(await diagramIn(file.whole)).toEqual(await diagramIn(fileOf(made[0])))
  })

  it.each([FAILS, SILENT])('--yes and an agent that $id: the file\'s bytes are as they were, and the failure says so', async (agent) => {
    const file = await there(`after-${agent.id}`)
    const ran = await describeRepo([await repo('shop'), '--agent', agent.id, '--out', file.typed, '--yes'])
    expect(ran.code).toBe(EXIT.failed)
    expect(ran.err.split('\n').at(-1)).toMatch(new RegExp(`^superglass: ${agent.name} .* ${file.typed.replaceAll('.', '\\.')} is as it was\\.$`))
    expect(await readFile(file.whole, 'utf8')).toBe('as it was')
  })

  it('a run that draws nothing writes no file where none was, and the failure says so', async () => {
    const file = inDocs('never')
    const ran = await describeRepo([await repo('shop'), '--agent', SILENT.id, '--out', file.typed])
    expect(ran.code).toBe(EXIT.failed)
    expect(ran.err.split('\n').at(-1)).toBe(`superglass: ${SILENT.name} drew nothing. It said: Hello from the fake agent. ${file.typed} was not written.`)
    expect(existsSync(file.whole)).toBe(false)
  })

  it('a folder as --out: exit 2, and nothing is made', async () => {
    const { ran, diagrams: left } = await leftBy(async () => describeRepo([await repo('shop'), '--agent', DRAWS.id, '--out', 'code']))
    expect(ran.code).toBe(EXIT.usage)
    expect(ran.err).toContain('superglass: --out takes a file, and code is a folder.')
    expect(left).toEqual([])
  })

  it('a file in the workspace of the running app: exit 4, and nothing is made', async () => {
    const inWorkspace = `workspace/copy${TECH.drawing.written}`
    const { ran, diagrams: left } = await leftBy(async () => describeRepo([await repo('shop'), '--agent', DRAWS.id, '--out', inWorkspace]))
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.err).toBe(`superglass: ${inWorkspace} is in the workspace of the running app, where the new diagram is kept anyway. Leave --out out, or name a file in another folder.`)
    expect(left).toEqual([])
  })

  it('a file that would be a diagram\'s second one in its folder: exit 4, with the two ways on of --out, and nothing is made', async () => {
    const earlier = TECH.drawing.read.find((ending) => ending !== TECH.drawing.written)
    await mkdir(path.join(root, 'elsewhere'), { recursive: true })
    await writeFile(path.join(root, 'elsewhere', `flow${earlier}`), 'a diagram under its earlier ending')
    const { ran, diagrams: left } = await leftBy(async () => describeRepo([await repo('shop'), '--agent', DRAWS.id, '--out', `elsewhere/flow${TECH.drawing.written}`]))
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.err).toBe(`superglass: "flow" already has a file in the workspace, flow${earlier}, and the workspace opens no diagram that has two files: write the copy to another name or folder, or to flow${earlier}, which replaces what that file holds.`)
    expect(left).toEqual([])
  })

  it('a copy that cannot be written after the drawing: exit 1, the failure says where the diagram is, and with --json holds its id and its address', async () => {
    await writeFile(path.join(root, 'blocked'), 'a file where the copy\'s folder would be')
    const out = `blocked/late${TECH.drawing.written}`
    const { ran, diagrams: left } = await leftBy(async () => describeRepo([await repo('late'), '--agent', DRAWS.id, '--out', out, '--json']))
    expect(ran.code).toBe(EXIT.failed)
    expect(left).toEqual(['late-architecture'])
    const failure = JSON.parse(ran.err.split('\n').at(-1) ?? '') as { error: string }
    expect(failure).toMatchObject({ exit: EXIT.failed, id: 'late-architecture', url: addressOf('late-architecture') })
    expect(failure.error).toMatch(new RegExp(`^Could not write ${out.replaceAll('.', '\\.')}: .+\\. The diagram is in the app as "late-architecture": ${addressOf('late-architecture').replaceAll('.', '\\.').replaceAll('?', '\\?')}$`))
  })
})

describe('refused before anybody is asked', () => {
  it('no app answers: exit 5, with the line that starts one', async () => {
    const ran = await describeRepo([await repo('shop')], undefined, NOBODY)
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.err).toBe(`superglass: No Superglass app answers at ${NOBODY}, and the app is what starts the agent. Start it with "${commandName()} start", then run this again.`)
  })

  it('a path that is no folder: exit 3, with no app at all', async () => {
    const missing = await describeRepo(['code/shp'], undefined, NOBODY)
    expect(missing.code).toBe(EXIT.notFound)
    expect(missing.err).toBe(`superglass: There is no folder at ${path.join(root, 'code', 'shp')}.`)
    const file = path.join(await repo('shop'), 'README.md')
    const aFile = await describeRepo([file], undefined, NOBODY)
    expect(aFile.code).toBe(EXIT.notFound)
    expect(aFile.err).toBe(`superglass: ${file} is a file, not a folder.`)
  })

  it('an app that starts no agent in a folder: exit 4, and it is asked who it is and which agents it has, no more', async () => {
    const health = (await client.request('GET', '/api/health')).body
    const { folders, ...agents } = (await client.request('GET', '/api/agent/harnesses')).body as Record<string, unknown>
    expect(folders).toBe(true)
    const older = await fixedApp((url) => ({ status: 200, body: url.startsWith('/api/agent/harnesses') ? agents : health }))
    try {
      const ran = await describeRepo([await repo('shop')], undefined, older.url)
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.err).toBe(`superglass: The app at ${older.url} starts no agent in a folder: it is an older one, or one that other computers can reach (started with --host).`)
      expect(older.asked).toEqual(['GET /api/health', 'GET /api/agent/harnesses?refresh=1'])
    } finally {
      await older.close()
    }
  })

  describe('an app that has no agent chat', () => {
    let older: Awaited<ReturnType<typeof fixedApp>>

    beforeAll(async () => {
      const health = (await client.request('GET', '/api/health')).body
      older = await fixedApp((url) => (url.startsWith('/api/agent/') ? { status: 404, body: { error: 'Not found.' } } : { status: 200, body: health }))
    })

    afterAll(async () => {
      await older.close()
    })

    it('the command says so in its own words: exit 5', async () => {
      const ran = await describeRepo([await repo('shop')], undefined, older.url)
      expect(ran.code).toBe(EXIT.unavailable)
      expect(ran.err).toBe(`superglass: ${older.url} has no agent chat (GET /api/agent/harnesses answered 404): it is an older app.`)
    })

    it('the bench says so in its own words', async () => {
      const ran = await typed(['agent', 'bench', '--agent', DRAWS.id, '--yes', '--server', older.url])
      expect(ran.code).toBe(EXIT.unavailable)
      expect(ran.err).toBe(`superglass: ${older.url} has no agent chat to measure (GET /api/agent/harnesses answered 404).`)
    })
  })

  it('an address that asks for a sign-in: exit 5, in the words of every command', async () => {
    const signIn = await fixedApp(() => ({ status: 401, body: {} }))
    try {
      const ran = await describeRepo([await repo('shop')], undefined, signIn.url)
      expect(ran.code).toBe(EXIT.unavailable)
      expect(ran.err).toBe(`superglass: ${new ArchClient(signIn.url).signInSaid()}`)
    } finally {
      await signIn.close()
    }
  })

  it('--dir: exit 2, since a folder of diagrams has no agent', async () => {
    const ran = await describeRepo([await repo('shop'), '--dir', path.join(root, 'workspace')])
    expect(ran.code).toBe(EXIT.usage)
    expect(ran.err).toContain('superglass: "describe" asks the agent of a running app, so --dir means nothing to it. Leave --dir out, or name the app with --server <url>.')
  })

  it('an agent that is not installed: exit 5, no diagram is made and no request reaches the chats', async () => {
    const shop = await repo('shop')
    let left: Awaited<ReturnType<typeof leftBy>> | undefined
    const reached = await chatRequestsOf(async () => {
      left = await leftBy(() => describeRepo([shop, '--agent', ABSENT.id]))
    })
    expect(left?.ran.code).toBe(EXIT.unavailable)
    expect(left?.ran.err).toContain(`superglass: ${ABSENT.name} cannot answer on the server's machine`)
    expect(left?.diagrams).toEqual([])
    // The two looks of the test itself list the chats; nothing else asks them.
    expect(reached).toEqual(['GET /api/agent/chats', 'GET /api/agent/chats'])
  })

  it('an agent that the server does not have: exit 2, with the agents it has', async () => {
    const { ran, diagrams: left } = await leftBy(async () => describeRepo([await repo('shop'), '--agent', 'nobody']))
    expect(ran.code).toBe(EXIT.usage)
    expect(ran.err).toContain(`superglass: This server has no agent called "nobody". It has: ${DRAWS.id} (${DRAWS.name}), ${SILENT.id} (${SILENT.name})`)
    expect(left).toEqual([])
  })
})

describe('refused by the server', () => {
  it('an agent that cannot work in a folder: exit 4, the sentence names --agent and the agents there are, and the empty diagram is taken away', async () => {
    const { ran, diagrams: left, chats: kept } = await leftBy(async () => describeRepo([await repo('shop'), '--agent', FILES.id]))
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.err).toContain(`superglass: ${FILES.name} cannot work in a folder yet. Name another agent with --agent <id>. This server has: ${DRAWS.id} (${DRAWS.name}), ${SILENT.id} (${SILENT.name})`)
    expect(ran.err).not.toContain('field')
    expect(left).toEqual([])
    expect(kept).toEqual([])
  })

  it('the home folder: exit 4 with the server\'s own sentence, and the empty diagram is taken away', async () => {
    const { ran, diagrams: left, chats: kept } = await leftBy(() => describeRepo([homedir(), '--agent', DRAWS.id]))
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.err).toContain(`superglass: "${homedir()}" holds your whole home folder, with your keys and your settings in it. Choose the folder of one project.`)
    expect(left).toEqual([])
    expect(kept).toEqual([])
  })
})
