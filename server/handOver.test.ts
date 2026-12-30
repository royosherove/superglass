import { EventEmitter, once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server, ServerResponse } from 'node:http'
import { connect } from 'node:net'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AGENT_LABEL } from '../src/api/agentLabel.mjs'
import { variableWritten } from '../src/api/variables.mjs'
import { startServer } from './app'
import type { RunningServer, ServerOptions } from './app'
import { handOverWords, HEALTH_MOST, healthAt, LAID, listenOn, notHandedOver, START_WORD, startSuccessor, startWord, successorOf } from './handOver'
import type { Channel, Laid, Started, StartedAs, Successor } from './handOver'
import { follow } from './testing/follow'
import { SLOW_RUNNER } from './testing/slowRunner'
import { gateWords } from './updateGate'

/** Two versions of one app: the one that runs, and the one that its files are of by now. */
const [EARLIER, LATER] = ['1.0.0', '2.0.0']
const AS: StartedAs = { program: '/opt/node', options: [], words: ['/opt/superglass/cli/bin.js', 'serve', '--port=0'], cwd: '/opt', env: {} }

const open: Array<{ close: () => Promise<unknown> }> = []
const folders: string[] = []
afterEach(async () => {
  for (const one of open.splice(0)) await one.close()
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true, force: true })
  vi.restoreAllMocks()
})

/** The end of a channel that one side holds; what it sends arrives at the other side. */
class End extends EventEmitter {
  connected = true
  other: End | undefined
  send(message: unknown): void {
    // As Node's own: nothing is sent where nobody holds the other end.
    if (!this.connected) throw new Error('Channel closed')
    setImmediate(() => this.other?.emit('message', message))
  }
  disconnect(): void {
    for (const end of [this, this.other]) {
      if (!end?.connected) continue
      end.connected = false
      end.emit('disconnect')
    }
  }
}

interface StandIn {
  start: (as: StartedAs, word: string) => Started
  /** The words of the successors that were started. */
  words: string[]
  /** How often one was asked to end, and how often one was ended by force. */
  asked: () => number
  forced: () => number
}

/** A successor in this process: `plays` is what it does with its side of the channel, and `gone` ends its process, by a signal where one is named. Its process is this one, unless `pid` says another, and `whenAsked` is what it does when it is asked to end: it ends, unless a row says another. */
function standIn(plays: (side: Successor, gone: (signal?: NodeJS.Signals) => void) => Promise<void> | void, { pid = process.pid, whenAsked = (gone) => gone() }: { pid?: number; whenAsked?: (gone: () => void) => void } = {}): StandIn {
  const words: string[] = []
  let [asked, forced] = [0, 0]
  return {
    words,
    asked: () => asked,
    forced: () => forced,
    start: (_as, word) => {
      words.push(word)
      const [near, far] = [new End(), new End()]
      ;[near.other, far.other] = [far, near]
      let sayGone = (_signal: NodeJS.Signals | null): void => undefined
      const gone = new Promise<NodeJS.Signals | null>((resolve) => (sayGone = resolve))
      const over = (signal: NodeJS.Signals | null = null): void => {
        near.disconnect()
        sayGone(signal)
      }
      setImmediate(() => void Promise.resolve(plays(successorOf(word, far as unknown as Channel), over)).catch(() => over()))
      return {
        pid,
        tell: (message) => void (near.connected && near.send(message)),
        hear: (heard) => void near.on('message', heard),
        gone,
        askToEnd: () => {
          asked += 1
          whenAsked(over)
        },
        end: () => {
          forced += 1
          over()
        },
        leave: () => undefined,
      }
    },
  }
}

/** A server that the app laid into the background, whose files on the disk are of the later version by now. */
async function laid(options: ServerOptions = {}): Promise<{ running: RunningServer; dir: string; update: (to: string | null) => void; said: () => string[] }> {
  const root = await mkdtemp(path.join(tmpdir(), 'handover-'))
  folders.push(root)
  const dir = path.join(root, 'diagrams')
  await mkdir(dir)
  let onDisk: string | null = EARLIER
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const running = await startServer({ dir, port: 0, agents: false, startedAs: AS, filesVersion: () => onDisk, ...options })
  open.push(running)
  return { running, dir, update: (to) => void (onDisk = to), said: () => log.mock.calls.map(([line]) => String(line)) }
}

/** A successor that does all that it should, on the workspace of `dir`. */
const goodOne = (dir: () => string, version = LATER): StandIn =>
  standIn(async (side) => {
    const port = await side.port(version)
    open.push(await startServer({ dir: dir(), port, portWithin: 2000, agents: false, filesVersion: () => version }))
    side.listening()
  })

const health = async (url: string): Promise<Record<string, unknown>> => (await fetch(`${url}/api/health`)).json() as Promise<Record<string, unknown>>

describe('a server that hands its port over', () => {
  it('is followed on the same port by the later version, and closes only then: the workspace is there, and an open event stream has ended', async () => {
    let folder = ''
    const next = goodOne(() => folder)
    const { running, dir, update, said } = await laid({ successor: { start: next.start } })
    folder = dir
    await running.workspace.create({ id: 'checkout', name: 'Checkout', ops: [{ op: 'addShape', label: 'Orders' }] })
    const page = await follow(running.url, 'checkout', 'browser-1')
    const streamEnds = page.next().then(() => 'an event', () => 'ended')
    update(LATER)
    expect(await health(running.url)).toMatchObject({ version: EARLIER, filesVersion: LATER })

    expect(await running.handOver()).toEqual({ state: 'taken' })
    await running.closed
    expect(await streamEnds).toBe('ended')
    const after = await health(running.url)
    expect(after).toMatchObject({ version: LATER, diagrams: 1 })
    expect(after).not.toHaveProperty('filesVersion')
    expect(said()).toEqual([`Superglass ${LATER} answers at ${running.url} now: this process (${process.pid}) ends.`])
    expect(next.asked()).toBe(0)
  })

  it('keeps a change whose request is still on its way: the port is let go once it is written and answered', async () => {
    let folder = ''
    const { running, dir, update } = await laid({ successor: { start: goodOne(() => folder).start } })
    folder = dir
    await running.workspace.create({ id: 'checkout', name: 'Checkout' })
    update(LATER)
    const body = JSON.stringify({ ops: [{ op: 'addShape', label: 'Typed last' }] })
    const { hostname, port } = new URL(running.url)
    const typing = connect(Number(port), hostname)
    let answered = ''
    typing.on('data', (piece) => (answered += String(piece)))
    typing.write(`POST /api/diagrams/checkout/ops HTTP/1.1\r\nHost: ${hostname}:${port}\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body.slice(0, 10)}`)
    // The server has the first half of the request by the time that it has answered one behind it.
    await health(running.url)
    const handed = running.handOver()
    await new Promise((resolve) => setTimeout(resolve, 100))
    typing.write(body.slice(10))
    expect(await handed).toEqual({ state: 'taken' })
    expect(answered).toMatch(/^HTTP\/1\.1 200 /)
    expect(await (await fetch(`${running.url}/api/diagrams/checkout/outline`)).text()).toContain('Typed last')
  })

  it('leaves another server of the same installation as it is, which goes on saying that its files are of another version', async () => {
    let folder = ''
    const one = await laid({ successor: { start: goodOne(() => folder).start } })
    const other = await laid()
    folder = one.dir
    one.update(LATER)
    other.update(LATER)
    expect(await one.running.handOver()).toEqual({ state: 'taken' })
    expect(await health(other.running.url)).toMatchObject({ version: EARLIER, filesVersion: LATER, workspace: other.dir })
  })
})

describe('a server whose successor does not take over goes on, on the same port, and says so', () => {
  /** Never answers: a row's bound of time ends it. */
  const never = new Promise<void>(() => undefined)
  const cases: Array<[string, StandIn, string]> = [
    ['one that ends at once', standIn((_side, gone) => gone()), handOverWords.notReady(LATER)],
    ['one that says nothing', standIn(() => never), handOverWords.late(LATER)],
    ['one of another version', standIn(async (side) => void (await side.port('3.0.0'))), handOverWords.another(LATER, '3.0.0')],
    ['one that ends when it is told the port', standIn(async (side, gone) => { await side.port(LATER); gone() }), handOverWords.notReady(LATER)],
    ['one that is told the port and says nothing more', standIn(async (side) => { await side.port(LATER); await never }), handOverWords.late(LATER)],
    ['one that says that it listens and does not', standIn(async (side) => { await side.port(LATER); side.listening() }), handOverWords.late(LATER)],
  ]
  it.each(cases)('%s', async (_name, next, says) => {
    const { running, update, said } = await laid({ successor: { start: next.start, within: 500 } })
    update(LATER)
    expect(await running.handOver()).toEqual({ state: 'stayed', says })
    expect(await health(running.url)).toMatchObject({ version: EARLIER, filesVersion: LATER, pid: process.pid })
    expect(said()).toEqual([says])
    expect([next.words.length, next.asked()]).toEqual([1, 1])
    // New work is let in again, and a page that comes back is followed.
    expect(running.gate.refused()).toBeNull()
    const page = await follow(running.url, null)
    page.close()
  })

  it('one that listens as another process: whoever answers at the port must be the successor itself', async () => {
    let folder = ''
    let nextServer: RunningServer | undefined
    const next = standIn(async (side) => {
      nextServer = await startServer({ dir: folder, port: await side.port(LATER), agents: false, filesVersion: () => LATER })
      side.listening()
    }, { pid: process.pid + 1, whenAsked: (gone) => void nextServer?.close().then(gone) })
    const { running, dir, update } = await laid({ successor: { start: next.start } })
    folder = dir
    update(LATER)
    expect(await running.handOver()).toEqual({ state: 'stayed', says: handOverWords.late(LATER) })
    expect(await health(running.url)).toMatchObject({ version: EARLIER })
  })

  it('where the port has gone to another program it says so and closes', async () => {
    let stranger: Server | undefined
    const next = standIn(async (side, gone) => {
      const port = await side.port(LATER)
      stranger = createServer((_req, res) => void res.end('another program'))
      stranger.listen(port, '127.0.0.1')
      await once(stranger, 'listening')
      gone()
    })
    const { running, update } = await laid({ successor: { start: next.start, portWithin: 200 } })
    update(LATER)
    expect(await running.handOver()).toEqual({ state: 'stayed', says: handOverWords.portLost(running.port) })
    await running.closed
    await new Promise((resolve) => stranger?.close(resolve))
  })

  it('where the server is stopped meanwhile, the successor is ended with it', async () => {
    const next = standIn(() => never)
    const { running, update } = await laid({ successor: { start: next.start } })
    update(LATER)
    const handed = running.handOver()
    await vi.waitFor(() => expect(next.words).toHaveLength(1), SLOW_RUNNER)
    await running.close()
    expect(await handed).toEqual({ state: 'stayed', says: handOverWords.closed })
    expect(next.asked()).toBe(1)
  })
})

describe('a stop of the successor is a stop of the app: the server that runs closes too, and nobody listens', () => {
  /** A successor that listens on the port, and what it does then. */
  const listens = (dir: () => string, then: (side: Successor, server: RunningServer, gone: (signal?: NodeJS.Signals) => void) => void): StandIn =>
    standIn(async (side, gone) => {
      const server = await startServer({ dir: dir(), port: await side.port(LATER), portWithin: 2000, agents: false, filesVersion: () => LATER })
      open.push(server)
      then(side, server, gone)
    })
  /** What the server that runs hands to its successor, once it has been closed by the stop of that one. */
  const closes = async (made: (dir: () => string) => StandIn): Promise<void> => {
    let folder = ''
    const { running, dir, update } = await laid({ successor: { start: made(() => folder).start, within: 3000 } })
    folder = dir
    update(LATER)
    expect(await running.handOver()).toEqual({ state: 'stayed', says: handOverWords.closed })
    await running.closed
    await expect(fetch(`${running.url}/api/health`)).rejects.toThrow()
  }

  it('where it is told to stop before it has said that it listens', () => closes((dir) => listens(dir, (side, server) => { side.stopped(); void server.close() })))
  it('where it is told to stop while it is asked for its health', () => closes((dir) => listens(dir, (side, server) => { side.listening(); side.stopped(); void server.close() })))
  it.each(['SIGTERM', 'SIGINT', 'SIGHUP'] as const)('where the signal %s ends it before it hears signals', (signal) => closes((dir) => listens(dir, (_side, server, gone) => void server.close().then(() => gone(signal)))))
  it('where the signal ends it before it listens', () => closes(() => standIn(async (side, gone) => { await side.port(LATER); gone('SIGTERM') })))

  it('but not where a signal ends it while it still loads: the port was never let go, and the server goes on', async () => {
    const { running, update } = await laid({ successor: { start: standIn((_side, gone) => gone('SIGTERM')).start } })
    update(LATER)
    expect(await running.handOver()).toEqual({ state: 'stayed', says: handOverWords.notReady(LATER) })
    expect(await health(running.url)).toMatchObject({ version: EARLIER })
  })
})

describe('the port that is taken back', () => {
  /** A port that another program has, until it lets it go. */
  const taken = async (): Promise<{ port: number; letGo: () => Promise<void> }> => {
    const other = createServer()
    other.listen(0, '127.0.0.1')
    await once(other, 'listening')
    const letGo = async (): Promise<void> => void (await new Promise((resolve) => other.close(resolve)))
    open.push({ close: letGo })
    return { port: (other.address() as AddressInfo).port, letGo }
  }

  it('is tried again and again with nothing left behind by a try, and is listened on once it is free', async () => {
    const { port, letGo } = await taken()
    const server = createServer()
    open.push({ close: async () => void server.close() })
    const counts = (): number[] => ['error', 'listening'].map((event) => server.listenerCount(event))
    const before = counts()
    const listen = vi.spyOn(server, 'listen')
    const listening = listenOn(server, port, '127.0.0.1', SLOW_RUNNER.timeout)
    await vi.waitFor(() => expect(listen.mock.calls.length).toBeGreaterThan(3), SLOW_RUNNER)
    // The try that is under way may hold one of each.
    expect(Math.max(...counts().map((count, at) => count - before[at]))).toBeLessThanOrEqual(1)
    await letGo()
    await listening
    expect(server.listening).toBe(true)
    expect(counts()).toEqual(before)
  })

  it('is tried no more once the server is stopped: it closes at once and says that it was stopped', async () => {
    let other: { letGo: () => Promise<void> } | undefined
    const next = standIn(async (side, gone) => {
      const port = await side.port(LATER)
      const stranger = createServer()
      stranger.listen(port, '127.0.0.1')
      await once(stranger, 'listening')
      other = { letGo: async () => void (await new Promise((resolve) => stranger.close(resolve))) }
      gone()
    })
    // Longer than a row may take: only the stop ends it.
    const { running, update } = await laid({ successor: { start: next.start, portWithin: 10 * SLOW_RUNNER.timeout } })
    update(LATER)
    const listen = vi.spyOn(running.server, 'listen')
    const handed = running.handOver()
    await vi.waitFor(() => expect(listen.mock.calls.length).toBeGreaterThan(1), SLOW_RUNNER)
    await running.close()
    expect(await handed).toEqual({ state: 'stayed', says: handOverWords.closed })
    await other?.letGo()
  })
})

describe('a successor that is ended', () => {
  it('is asked to end and closes by itself: that it says that it was told to stop is no stop of the app', async () => {
    let folder = ''
    let end = (_gone: () => void): void => undefined
    const next = standIn(async (side) => {
      const server = await startServer({ dir: folder, port: await side.port(LATER), portWithin: 2000, agents: false, filesVersion: () => '3.0.0' })
      end = (gone) => {
        side.stopped()
        void server.close().then(gone)
      }
      side.listening()
    }, { whenAsked: (gone) => end(gone) })
    const { running, dir, update } = await laid({ successor: { start: next.start } })
    folder = dir
    update(LATER)
    expect(await running.handOver()).toEqual({ state: 'stayed', says: handOverWords.another(LATER, '3.0.0') })
    expect([next.asked(), next.forced()]).toEqual([1, 0])
    expect(await health(running.url)).toMatchObject({ version: EARLIER })
  })

  it('is ended by force where it does not end when it is asked', async () => {
    const next = standIn(() => new Promise<void>(() => undefined), { whenAsked: () => undefined })
    const { running, update } = await laid({ successor: { start: next.start, within: 200 } })
    update(LATER)
    expect(await running.handOver()).toEqual({ state: 'stayed', says: handOverWords.late(LATER) })
    expect([next.asked(), next.forced()]).toEqual([1, 1])
  })

  it('hears the question as a process of its own does, and ends in its own way', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'successor-'))
    folders.push(root)
    const script = path.join(root, 'next.mjs')
    await writeFile(script, `process.on('SIGTERM', () => process.exit(0))\nprocess.on('message', () => undefined)\nprocess.send({ here: true })\n`)
    const started = startSuccessor({ program: process.execPath, options: [], words: [script], cwd: root, env: {} }, 'c3'.repeat(32))
    await new Promise<void>((resolve) => started.hear(() => resolve()))
    started.askToEnd()
    // No signal ended it: it heard the signal, and ended itself.
    expect(await started.gone).toBeNull()
  })
})

describe('the health of the successor', () => {
  /** A program that answers with `writes`, and tells how its answer ended. */
  const answering = async (writes: (res: ServerResponse) => void): Promise<{ url: string; ended: Promise<unknown> }> => {
    let end = (_: unknown): void => undefined
    const ended = new Promise((resolve) => (end = resolve))
    const program = createServer((_req, res) => {
      res.once('close', () => end(res.writableFinished ? 'whole' : 'cut'))
      writes(res)
    })
    program.listen(0, '127.0.0.1')
    await once(program, 'listening')
    open.push({ close: async () => void (program.close(), program.closeAllConnections()) })
    return { url: `http://127.0.0.1:${(program.address() as AddressInfo).port}`, ended }
  }
  /** Writes blanks without an end, as fast as they are read. */
  const endless = (res: ServerResponse): void => {
    const more = (): void => void (!res.destroyed && res.write(' '.repeat(1024), () => setImmediate(more)))
    more()
  }

  it('is read up to a bound: an answer beyond it is none, and its connection is closed', async () => {
    const { url, ended } = await answering(endless)
    expect(await healthAt(url, new AbortController().signal)).toBeNull()
    expect(await ended).toBe('cut')
    const within = JSON.stringify({ pid: 5, version: LATER, more: ' '.repeat(HEALTH_MOST / 2) })
    expect(await healthAt((await answering((res) => void res.end(within))).url, new AbortController().signal)).toMatchObject({ pid: 5, version: LATER })
  })

  it('is asked for no longer than the hand-over lasts: an answer that never ends is cut off with it', async () => {
    const { url, ended } = await answering((res) => void res.write('{'))
    const over = new AbortController()
    const asked = healthAt(url, over.signal)
    setTimeout(() => over.abort(), 50)
    expect(await asked).toBeNull()
    expect(await ended).toBe('cut')
  })

  it('that never ends does not outlive a hand-over that is late', async () => {
    let ended: Promise<unknown> | undefined
    const next = standIn(async (side) => {
      const port = await side.port(LATER)
      const program = createServer((_req, res) => {
        ended = once(res, 'close').then(() => program.close())
        res.write('{')
      })
      program.listen(port, '127.0.0.1')
      await once(program, 'listening')
      side.listening()
      await new Promise<void>(() => undefined)
    })
    const { running, update } = await laid({ successor: { start: next.start, within: 500 } })
    update(LATER)
    expect(await running.handOver()).toEqual({ state: 'stayed', says: handOverWords.late(LATER) })
    await ended
    expect(await health(running.url)).toMatchObject({ version: EARLIER })
  })
})

describe('the note of the start', () => {
  /** What was noted, each with whether the server still answered at that moment. */
  const noting = async (made: (dir: () => string) => StandIn): Promise<Array<{ noted: unknown[]; listens: boolean }>> => {
    let folder = ''
    const notes: Array<{ noted: unknown[]; listens: boolean }> = []
    let server: RunningServer | undefined
    const noteRestart = (...noted: unknown[]): void => void notes.push({ noted, listens: server?.server.listening ?? false })
    const { running, dir, update } = await laid({ successor: { start: made(() => folder).start, within: 3000 }, noteRestart })
    ;[server, folder] = [running, dir]
    update(LATER)
    await running.handOver()
    expect(notes.map(({ noted }) => noted.slice(0, 2))).toEqual(notes.map(() => [dir, running.url]))
    return notes.map(({ noted, listens }) => ({ noted: noted.slice(2), listens }))
  }

  it('names this process before the port is let go, and no longer once the successor answers or this server listens again', async () => {
    expect(await noting((dir) => goodOne(dir))).toEqual([{ noted: [process.pid], listens: true }, { noted: [], listens: false }])
    expect(await noting(() => standIn(async (side, gone) => { await side.port(LATER); gone() }))).toEqual([{ noted: [process.pid], listens: true }, { noted: [], listens: true }])
  })

  it('is left as it is where the port was never let go', async () => {
    expect(await noting(() => standIn((_side, gone) => gone()))).toEqual([])
  })
})

describe('nothing is started', () => {
  it('while work is under way: an export, a turn, an agent of another program that asked within the last minute; and a second restart waits for no first', async () => {
    const next = standIn(() => new Promise<void>(() => undefined))
    const { running } = await laid({ successor: { start: next.start, within: 500 } })
    const over = running.gate.begin('export')
    expect(await running.handOver()).toEqual({ state: 'stayed', says: gateWords.underWay('export') })
    over()
    const [first, second] = [running.handOver(), running.handOver()]
    expect(await second).toEqual({ state: 'stayed', says: handOverWords.underWay })
    await first
    expect(next.words).toHaveLength(1)
    await fetch(`${running.url}/api/diagrams`, { headers: { 'X-Superglass-Client': AGENT_LABEL } })
    expect(await running.handOver()).toEqual({ state: 'stayed', says: gateWords.agentAsked })
    expect(next.words).toHaveLength(1)
  })

  it('for a server that a person runs in front of them, one of a program, one of root and one that other computers reach: each with what to do', () => {
    const fine = { as: AS, startedBy: undefined, thisComputerOnly: true, root: false }
    expect(notHandedOver(fine)).toBeNull()
    expect(notHandedOver({ ...fine, as: undefined })).toBe(handOverWords.byHand)
    expect(notHandedOver({ ...fine, startedBy: 'mcp' })).toBe(handOverWords.ofAProgram)
    expect(notHandedOver({ ...fine, root: true })).toBe(handOverWords.ofRoot)
    expect(notHandedOver({ ...fine, thisComputerOnly: false })).toBe(handOverWords.beyond)
  })
})

describe('a version of another shape', () => {
  it('is said in letters alone, in the answer and in the log', async () => {
    const [line, escape] = [10, 27].map((mark) => String.fromCodePoint(mark))
    const odd = `9.0.0${line}${escape}[2J`
    const cases: Array<[StandIn, string]> = [
      [standIn(async (side) => void (await side.port(odd))), LATER],
      [standIn((_side, gone) => gone()), odd],
      [standIn(() => new Promise<void>(() => undefined)), odd],
    ]
    for (const [next, to] of cases) {
      const { running, said } = await laid({ successor: { start: next.start, within: 300 } })
      const end = await running.handOver(to)
      expect(end).toMatchObject({ state: 'stayed', says: expect.stringContaining('9.0.0') })
      for (const text of [JSON.stringify(end), ...said()]) expect([text.includes(line), text.includes(escape)]).toEqual([false, false])
      expect('says' in end && !end.says.includes(line) && !end.says.includes(escape)).toBe(true)
    }
    let folder = ''
    const { running, dir, said } = await laid({ successor: { start: goodOne(() => folder, odd).start } })
    folder = dir
    expect(await running.handOver(odd)).toEqual({ state: 'taken' })
    expect(said().at(-1)).toMatch(/^Superglass 9\.0\.0\\n\\u001b\[2J answers at /)
  })
})

describe('a version that cannot be read', () => {
  it('is not said by the health, and nothing is handed over until it can be read', async () => {
    let folder = ''
    const next = goodOne(() => folder)
    const { running, dir, update, said } = await laid({ successor: { start: next.start } })
    folder = dir
    update(null)
    const now = await health(running.url)
    expect(now).toMatchObject({ version: EARLIER })
    expect(now).not.toHaveProperty('filesVersion')
    expect(await running.handOver()).toEqual({ state: 'stayed', says: handOverWords.unread })
    expect([next.words, said(), running.gate.refused()]).toEqual([[], [], null])
    update(LATER)
    expect(await running.handOver()).toEqual({ state: 'taken' })
  })

  it('is not said of a server that started without one, nor is another version beside it', async () => {
    let onDisk: string | null = null
    const { running } = await laid({ filesVersion: () => onDisk })
    onDisk = LATER
    const now = await health(running.url)
    expect(now).toMatchObject({ ok: true })
    expect(Object.keys(now).filter((key) => /version/i.test(key))).toEqual([])
  })
})

describe('a server that is hosted for others', () => {
  it('is not handed over though it listens on this computer alone: others reach it through the program before it', async () => {
    vi.stubEnv(variableWritten('HOSTED'), 'Team server')
    try {
      const next = standIn(() => undefined)
      const { running } = await laid({ successor: { start: next.start } })
      expect(await running.handOver(LATER)).toEqual({ state: 'stayed', says: handOverWords.beyond })
      expect(next.words).toEqual([])
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

describe('an update: the new files are laid, then the port is handed over', () => {
  /** An install that lasts until a row ends it. */
  const install = (): { run: () => Promise<Laid>; ends: (how: Laid) => void; breaks: () => void; ran: () => number } => {
    let ran = 0
    let [ends, breaks] = [(_how: Laid): void => undefined, (): void => undefined]
    const over = new Promise<Laid>((resolve, reject) => ([ends, breaks] = [resolve, () => reject(new Error('The install broke off.'))]))
    return { run: () => ((ran += 1), over), ends, breaks, ran: () => ran }
  }

  it('hands over to the version that the install laid, and lets no new work begin from its first moment', async () => {
    let folder = ''
    const next = goodOne(() => folder)
    const { running, dir } = await laid({ successor: { start: next.start } })
    folder = dir
    const laying = install()
    const updating = running.update(laying.run)
    expect(running.gate.refused()).toBe(gateWords.held)
    expect(next.words).toEqual([])
    laying.ends({ version: LATER })
    expect(await updating).toEqual({ state: 'taken' })
  })

  it('is one at a time: a second is refused, installs nothing and holds nothing, and so is a restart', async () => {
    const { running } = await laid()
    const [first, second] = [install(), install()]
    const updating = running.update(first.run)
    expect(running.whyNotUpdated()).toBe(handOverWords.underWay)
    expect(await running.update(second.run)).toEqual({ state: 'stayed', says: handOverWords.underWay })
    expect(await running.handOver(LATER)).toEqual({ state: 'stayed', says: handOverWords.underWay })
    expect(second.ran()).toBe(0)
    // Those that were refused did not let the first one's hold go either.
    expect(running.gate.refused()).toBe(gateWords.held)
    first.ends({ says: 'The install did not end well.' })
    expect(await updating).toEqual({ state: 'stayed', says: 'The install did not end well.' })
    expect([running.gate.refused(), running.whyNotUpdated()]).toEqual([null, null])
  })

  it('that breaks off hands nothing over, and lets work in and another update begin', async () => {
    const next = standIn(() => undefined)
    const { running } = await laid({ successor: { start: next.start } })
    const laying = install()
    const updating = running.update(laying.run)
    laying.breaks()
    await expect(updating).rejects.toThrow('The install broke off.')
    expect(next.words).toEqual([])
    expect([running.gate.refused(), running.whyNotUpdated()]).toEqual([null, null])
  })

  it('starts no successor where the server was stopped while the files were laid', async () => {
    const next = standIn(() => undefined)
    const { running } = await laid({ successor: { start: next.start } })
    const laying = install()
    const updating = running.update(laying.run)
    await running.close()
    laying.ends({ version: LATER })
    expect(await updating).toEqual({ state: 'stayed', says: handOverWords.closed })
    expect(next.words).toEqual([])
  })

  it('installs nothing where the server could not be handed over: how it was started, or work that is under way', async () => {
    const laying = install()
    const byHand = (await laid({ startedAs: undefined })).running
    expect(byHand.whyNotUpdated()).toBe(handOverWords.byHand)
    expect(await byHand.update(laying.run)).toEqual({ state: 'stayed', says: handOverWords.byHand })
    const { running } = await laid()
    const over = running.gate.begin('export')
    expect(running.whyNotUpdated()).toBe(gateWords.underWay('export'))
    expect(await running.update(laying.run)).toEqual({ state: 'stayed', says: gateWords.underWay('export') })
    over()
    expect([running.whyNotUpdated(), laying.ran(), running.gate.refused()]).toEqual([null, 0, null])
  })
})

describe('the port is kept', () => {
  it('where an agent of another program asks while the successor loads', async () => {
    let asks = async (): Promise<void> => undefined
    const next = standIn(async (side) => {
      await asks()
      await side.port(LATER)
    })
    const { running, update } = await laid({ successor: { start: next.start } })
    asks = async () => void (await fetch(`${running.url}/api/diagrams`, { headers: { 'X-Superglass-Client': AGENT_LABEL } }))
    update(LATER)
    expect(await running.handOver()).toEqual({ state: 'stayed', says: gateWords.agentAsked })
  })

  it('where a request does not end within the time: it is answered, by the same server', async () => {
    const next = standIn(async (side) => void (await side.port(LATER)))
    const { running, update } = await laid({ successor: { start: next.start, within: 400 } })
    update(LATER)
    const { hostname, port } = new URL(running.url)
    const slow = connect(Number(port), hostname)
    slow.write(`POST /api/diagrams HTTP/1.1\r\nHost: ${hostname}:${port}\r\nContent-Length: 2\r\n\r\n{`)
    await health(running.url)
    expect(await running.handOver()).toEqual({ state: 'stayed', says: handOverWords.requests })
    const answer = once(slow, 'data')
    slow.write('}')
    expect(String((await answer)[0])).toMatch(/^HTTP\/1\.1 201 /)
    slow.destroy()
  })
})

describe('the word of a start', () => {
  it('is taken out of the environment as it is read, and says who was laid into the background and who is a successor', () => {
    const word = 'a1'.repeat(32)
    const env: NodeJS.ProcessEnv = { HOME: '/opt', [START_WORD]: word }
    expect(startWord(env)).toEqual({ background: true, successor: word })
    expect(env).toEqual({ HOME: '/opt' })
    // It is good for one reading.
    expect(startWord(env)).toEqual({ background: false, successor: null })
    expect(startWord({ [START_WORD]: LAID })).toEqual({ background: true, successor: null })
    expect(startWord({ [START_WORD]: 'yes' })).toEqual({ background: false, successor: null })
  })

  it('makes no successor of a process that has no channel to the server that runs, nor of one whose server goes on by itself', async () => {
    const alone = new EventEmitter() as unknown as Channel
    await expect(successorOf('w', alone).port(LATER)).rejects.toThrow('it goes on by itself')
    const [near, far] = [new End(), new End()]
    ;[near.other, far.other] = [far, near]
    const waits = successorOf('w', far as unknown as Channel).port(LATER)
    // A message without the word is not heard.
    near.send({ word: 'another', says: 'listen', port: 1 })
    setTimeout(() => near.disconnect(), 50)
    await expect(waits).rejects.toThrow('it goes on by itself')
  })

  it('needs no server behind it once the port was handed over: the successor listens on by itself where that one is gone', async () => {
    const [near, far] = [new End(), new End()]
    ;[near.other, far.other] = [far, near]
    const side = successorOf('w', far as unknown as Channel)
    const port = side.port(LATER)
    near.send({ word: 'w', says: 'listen', port: 4000 })
    expect(await port).toBe(4000)
    near.disconnect()
    expect(() => side.listening()).not.toThrow()
    expect(() => side.stopped()).not.toThrow()
  })

  it('goes to a process of its own by the environment and never by the arguments, with the words, the folder and the variables of the start', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'successor-'))
    folders.push(root)
    const script = path.join(root, 'next.mjs')
    const wrote = path.join(root, 'wrote.json')
    await writeFile(script, `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(wrote)}, JSON.stringify({ words: process.argv.slice(2), options: process.execArgv, cwd: process.cwd(), word: process.env[${JSON.stringify(START_WORD)}], own: process.env.OWN }))\nprocess.send({ here: true })\nprocess.on('message', () => undefined)\n`)
    const word = 'b2'.repeat(32)
    const started = startSuccessor({ program: process.execPath, options: ['--no-warnings'], words: [script, 'serve', '--port=0'], cwd: root, env: { OWN: 'kept' } }, word)
    await new Promise<void>((resolve) => started.hear(() => resolve()))
    started.end()
    await started.gone
    expect(JSON.parse(await readFile(wrote, 'utf8'))).toEqual({ words: ['serve', '--port=0'], options: ['--no-warnings'], cwd: root, word, own: 'kept' })
  })
})
