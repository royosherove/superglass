import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { request } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
import { showBare } from '../src/api/fields'
import { variableWritten } from '../src/api/variables.mjs'
import { NAME } from '../src/name.mjs'
import type { UpdateGate } from './updateGate'

/**
 * A server in the background hands its port over to a new process of the same app: the files that were laid on
 * the disk since it started are what the new process runs. No route and no command begins it here.
 *
 * Whoever lets a person update the app by a press calls, on the running server (./app.ts), in this order:
 * 1. `whyNotUpdated()`, before anything else: the sentence of why this server cannot be updated so now, or null. It
 *    knows of the server alone; whether the copy of the app can be laid anew is asked of the installer.
 * 2. It sends its own answer and closes it. A request that is still open holds the port, and the server would stay.
 * 3. `update(install)`: takes the one hold of ./updateGate.ts, lays the files with `install`, and hands the port over
 *    to the version that was laid. It asks 1 again, refuses while another update is under way, and lets its hold go
 *    on every way out. `stayed` says what a person is told, and a rejection is what `install` threw.
 *
 * What a hand-over does, step by step.
 * In this order, and the server that runs ends only at the last step:
 * 1. It asks whether it may be handed over at all, and its gate (./updateGate.ts) whether that would cut work off.
 * 2. It holds the gate and starts its successor with its own words, options, folder, environment and log.
 * 3. The successor loads its code whole and says its version, which must be the one that the files say.
 * 4. The server waits for a moment with no request under way, stops listening and closes the event streams.
 * 5. It tells the successor the port. The successor listens there and says so.
 * 6. It asks for the health at that port: the successor's process and its version. Then it closes and ends.
 *
 * Where a step fails it ends the successor and goes on, on the same port: another port would be another address
 * to a browser, and the drawings kept in that browser would seem gone.
 *
 * A stop is a stop of the app and not of one process. Once the port was let go, a person may reach the successor
 * with it, so a successor that is told to stop before the last step says so, and this server closes too.
 *
 * What makes a process a successor is a word that is made for it alone. It travels in the environment, never in
 * the arguments, and `startWord` takes it out as it reads it, so that no program of the successor's is handed it.
 * The two processes speak over the channel that Node opens between a process and the one it starts.
 */

/** How long a hand-over may take, from the start of the successor to its health, in milliseconds. */
export const WITHIN_MS = 20_000
/** How long the server waits for a moment with no request under way, in milliseconds. */
export const REST_WITHIN_MS = 5_000
/** How long a server tries a port that it has just let go of, in milliseconds. */
export const PORT_WITHIN_MS = 15_000
/** How long a successor may take to be gone, once it was asked to end and once more after it was ended by force, in milliseconds. */
const GONE_WITHIN_MS = 2_000

/** The variable that tells a server how the app started it. The app sets it and no person does. */
export const START_WORD = variableWritten('START_WORD')
/** What it says to a server that `start` or `serve --background` lays into the background. */
export const LAID = 'background'
const WORD = /^[0-9a-f]{64}$/
/** The signals by which a person, or the system for them, stops a server. */
export const STOP_SIGNALS: readonly NodeJS.Signals[] = ['SIGINT', 'SIGTERM', 'SIGHUP']

/** How a server was started, so that another one can be started the same way. */
export interface StartedAs {
  program: string
  /** The options of Node itself, before the script. */
  options: readonly string[]
  /** The script and every word after it. */
  words: readonly string[]
  cwd: string
  /** The environment as it was, without the word of the start. */
  env: NodeJS.ProcessEnv
}

/** Takes the word of the start out of an environment, and answers whether the app laid this server into the background, and the word of a successor where it is one. */
export function startWord(env: NodeJS.ProcessEnv): { background: boolean; successor: string | null } {
  const word = env[START_WORD]
  delete env[START_WORD]
  const successor = word !== undefined && WORD.test(word) ? word : null
  return { background: word === LAID || successor !== null, successor }
}

/** What the two processes say to each other. Every message carries the word of the successor: one without it is not heard. */
type Said =
  | { word: string; says: 'loaded'; version: string }
  | { word: string; says: 'listening' }
  | { word: string; says: 'listen'; port: number }
  | { word: string; says: 'done' }
  | { word: string; says: 'stopped' }

const isSaid = (message: unknown, word: string): message is Said => typeof message === 'object' && message !== null && (message as Said).word === word

/** The channel to the process that started this one, as Node gives it. */
export type Channel = Pick<NodeJS.Process, 'on' | 'off' | 'connected'> & { send?: (message: unknown, sent?: (error: Error | null) => void) => unknown; disconnect?: () => void }

/** The successor's own side, for the server that a word was handed to. */
export interface Successor {
  /** Says that the code is loaded, with its version, and waits for the port that it is to listen on. Rejects where the server that runs goes on by itself. */
  port: (version: string) => Promise<number>
  /** Says that it listens. */
  listening: () => void
  /** Says that it was told to stop. Nobody hears it once the server before has ended. */
  stopped: () => void
}

export function successorOf(word: string, channel: Channel = process as Channel, within = WITHIN_MS): Successor {
  const tell = (message: Said): void => {
    // The server before may be gone at any moment: a successor that has the port needs nobody to hear it.
    if (channel.connected) channel.send?.(message, () => undefined)
  }
  return {
    port: (version) =>
      new Promise((resolve, reject) => {
        const over = (): void => {
          clearTimeout(timer)
          channel.off('message', heard)
          channel.off('disconnect', alone)
        }
        const alone = (): void => {
          over()
          reject(new Error('The server that runs did not hand its port over: it goes on by itself.'))
        }
        const heard = (message: unknown): void => {
          if (!isSaid(message, word) || message.says !== 'listen') return
          over()
          resolve(message.port)
        }
        const timer = setTimeout(alone, within)
        if (channel.send === undefined || !channel.connected) return alone()
        channel.on('message', heard)
        channel.on('disconnect', alone)
        tell({ word, says: 'loaded', version })
      }),
    listening: () => {
      const done = (message: unknown): void => {
        if (!isSaid(message, word) || message.says !== 'done') return
        channel.off('message', done)
        if (channel.connected) channel.disconnect?.()
      }
      channel.on('message', done)
      tell({ word, says: 'listening' })
    },
    stopped: () => tell({ word, says: 'stopped' }),
  }
}

/** A successor that was started, as the server that runs holds it. */
export interface Started {
  pid: number | undefined
  tell: (message: unknown) => void
  hear: (heard: (message: unknown) => void) => void
  /** Settled once its process is gone, with the signal that ended it where one did, or never began. */
  gone: Promise<NodeJS.Signals | null>
  /** Asks it to end, as `stop` asks: one that listens closes what it has open. */
  askToEnd: () => void
  /** Ends it by force. */
  end: () => void
  /** Lets it live by itself: this process no longer waits for it. */
  leave: () => void
}

/** Starts the successor. It is the app itself: it is handed the whole environment that this server was started with. */
export function startSuccessor(as: StartedAs, word: string): Started {
  const child = spawn(as.program, [...as.options, ...as.words], { cwd: as.cwd, env: { ...as.env, [START_WORD]: word }, detached: true, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] })
  const gone = new Promise<NodeJS.Signals | null>((resolve) => {
    child.once('exit', (_code, signal) => resolve(signal))
    child.once('error', () => resolve(null))
  })
  return {
    pid: child.pid,
    tell: (message) => {
      // One that is gone hears nothing: `gone` says so.
      if (child.connected) child.send(message as object, () => undefined)
    },
    hear: (heard) => void child.on('message', heard),
    gone,
    askToEnd: () => void child.kill('SIGTERM'),
    end: () => void child.kill('SIGKILL'),
    leave: () => child.unref(),
  }
}

/** The most of an answer that is read as a health, in bytes: a health is a few hundred. */
export const HEALTH_MOST = 64 * 1024

/** The health of whoever answers at an address, or null: none that can be read, one beyond `HEALTH_MOST`, or none by the time that `over` ends the question. */
export function healthAt(url: string, over: AbortSignal): Promise<{ pid?: unknown; version?: unknown } | null> {
  return new Promise((resolve) => {
    // A connection of its own: none that the server before kept open is taken.
    const asking = request(`${url}/api/health`, { agent: false, signal: over }, (answer) => {
      const pieces: Buffer[] = []
      let length = 0
      answer.on('data', (piece: Buffer) => {
        length += piece.length
        if (length > HEALTH_MOST) asking.destroy()
        else pieces.push(piece)
      })
      // An answer that is cut off is told by the request's own end.
      answer.on('error', () => undefined)
      answer.on('end', () => {
        try {
          const health: unknown = JSON.parse(Buffer.concat(pieces).toString('utf8'))
          resolve(typeof health === 'object' ? health : null)
        } catch {
          resolve(null)
        }
      })
    })
    asking.on('error', () => undefined)
    asking.on('close', () => resolve(null))
    asking.end()
  })
}

/** The requests that a server answers now, for the moment in which its port can be let go with nothing cut off. */
export interface UnderWay {
  /** A handler whose requests are counted until each is answered to its last byte. */
  counted: (handle: (req: IncomingMessage, res: ServerResponse) => Promise<void>) => (req: IncomingMessage, res: ServerResponse) => Promise<void>
  /** Says that this answer is an event stream: it stays open for as long as somebody listens, and nothing waits for it. */
  stream: (res: ServerResponse) => void
  /** True at a moment with no request under way; false where none came within the time. Nothing else runs between that moment and the answer's own `then`. */
  rest: (within: number) => Promise<boolean>
}

export function requestsUnderWay(): UnderWay {
  /** Each answer that is open, with whether its handler is still at work. */
  const open = new Map<ServerResponse, { working: boolean }>()
  const streams = new Set<ServerResponse>()
  let waiting = new Set<() => void>()
  const atRest = (): boolean => [...open].every(([res, { working }]) => !working && streams.has(res))
  const look = (): void => {
    if (!atRest()) return
    const told = waiting
    waiting = new Set()
    for (const tell of told) tell()
  }
  return {
    counted: (handle) => async (req, res) => {
      const mine = { working: true }
      open.set(res, mine)
      res.once('close', () => {
        streams.delete(res)
        // An asker that hung up leaves its handler at work: what it writes is waited for too.
        if (!mine.working) open.delete(res)
        look()
      })
      try {
        await handle(req, res)
      } finally {
        mine.working = false
        if (res.closed || res.destroyed) open.delete(res)
        look()
      }
    },
    stream: (res) => void streams.add(res),
    rest: (within) => {
      if (atRest()) return Promise.resolve(true)
      return new Promise((resolve) => {
        const rested = (): void => {
          clearTimeout(timer)
          resolve(true)
        }
        const timer = setTimeout(() => {
          waiting.delete(rested)
          resolve(false)
        }, within)
        waiting.add(rested)
      })
    },
  }
}

/** Listens on a port, and tries again for `within` milliseconds where it is still taken, or until `stopped` ends it. Rejects with what the system said last. */
export async function listenOn(server: Server, port: number, host: string, within = 0, stopped?: AbortSignal): Promise<void> {
  for (const until = performance.now() + within; ; ) {
    try {
      return await new Promise<void>((resolve, reject) => {
        const over = (): void => {
          server.off('error', fails)
          server.off('listening', stands)
        }
        const fails = (error: Error): void => {
          over()
          reject(error)
        }
        const stands = (): void => {
          over()
          resolve()
        }
        server.once('error', fails)
        server.once('listening', stands)
        server.listen(port, host)
      })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE' || performance.now() >= until) throw error
      await wait(100, undefined, { signal: stopped }).catch(() => undefined)
      if (stopped?.aborted) throw error
    }
  }
}

/** What an install laid: the version of the new files, or why there are none. */
export type Laid = { version: string } | { says: string }

export type HandOverEnd = { state: 'taken' } | { state: 'stayed'; says: string }

/** What is said of a hand-over. A version is named in letters alone: it is what a file or another process says. */
export const handOverWords = {
  taken: (version: string, url: string, pid: number) => `${NAME.display} ${showBare(version)} answers at ${url} now: this process (${pid}) ends.`,
  byHand: 'This server was started by hand and runs in front of you: stop it and start it again where you started it.',
  ofAProgram: 'A program started this server for its own use: it is new the next time that program starts it.',
  ofRoot: 'This server runs as root, which starts no other server: stop it and start it again.',
  beyond: 'This server answers other computers too: stop it and start it again with the same words.',
  underWay: 'A restart of this server is under way already.',
  requests: `${NAME.display} was still answering a request, and a restart would have cut it off. This server goes on: try again in a moment.`,
  notReady: (version: string) => `${NAME.display} ${showBare(version)} did not start, so this server goes on. Its log says why.`,
  another: (version: string, said: string) => `${NAME.display} ${showBare(version)} was to start and ${showBare(said)} did, so this server goes on.`,
  late: (version: string) => `${NAME.display} ${showBare(version)} did not answer in time, so this server goes on.`,
  closed: 'This server was stopped while it started again.',
  unread: `The version of the files of ${NAME.display} cannot be read now, so this server goes on: try again in a moment.`,
  portLost: (port: number) => `${NAME.display} did not start again, and another program has taken port ${port}: this server ends. Start it again.`,
} as const

export interface HandOverParts {
  /** How the server was started where the app laid it into the background; undefined for every other server. */
  as: StartedAs | undefined
  /** The program that started the server for its own use, where one did. */
  startedBy: string | undefined
  /** The server answers this computer alone. */
  thisComputerOnly: boolean
  /** The process runs as the system's root. */
  root: boolean
  gate: UpdateGate
  /** The version that the successor must say: the one that the files on the disk are of. */
  version: string
  url: string
  port: number
  /** Stops listening at a moment with no request under way, and closes the event streams; false where no such moment came, and the server listens as before. */
  letGo: (within: number) => Promise<boolean>
  /** Listens on the same port again; false where another program has it. */
  listenAgain: () => Promise<boolean>
  /** Ended when the server is closed meanwhile. */
  closed: AbortSignal
  start?: (as: StartedAs, word: string) => Started
  health?: typeof healthAt
  within?: number
}

/** Why a server is never handed over, as a sentence that says what to do in its place; null for one that is. */
export function notHandedOver({ as, startedBy, thisComputerOnly, root }: Pick<HandOverParts, 'as' | 'startedBy' | 'thisComputerOnly' | 'root'>): string | null {
  if (startedBy !== undefined) return handOverWords.ofAProgram
  if (root) return handOverWords.ofRoot
  if (!thisComputerOnly) return handOverWords.beyond
  return as === undefined ? handOverWords.byHand : null
}

/** A step that failed, with the sentence that is said of it. */
class Stays extends Error {}

/** Ends a successor: pages may have come back to one that listens, so it is asked first, and forced where it does not end. */
async function ended(successor: Started): Promise<void> {
  const isGone = (): Promise<boolean> => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const waited = new Promise<boolean>((resolve) => (timer = setTimeout(() => resolve(false), GONE_WITHIN_MS)))
    return Promise.race([successor.gone.then(() => true), waited]).finally(() => clearTimeout(timer))
  }
  successor.askToEnd()
  if (await isGone()) return
  successor.end()
  await isGone()
}

/** Hands the server over as the head of this file says. `taken` is answered only once the successor answers on the same port with its version: the caller then closes this server. */
export async function handOver(parts: HandOverParts): Promise<HandOverEnd> {
  const { as, gate, version, url, port, letGo, listenAgain, closed, start = startSuccessor, health = healthAt, within = WITHIN_MS } = parts
  const no = notHandedOver(parts) ?? gate.blocked()
  if (no !== null || as === undefined) return { state: 'stayed', says: no ?? handOverWords.byHand }
  if (closed.aborted) return { state: 'stayed', says: handOverWords.closed }

  const letWorkIn = gate.hold(within + REST_WITHIN_MS + PORT_WITHIN_MS)
  const until = performance.now() + within
  const left = (): number => Math.max(1, until - performance.now())
  const word = randomBytes(32).toString('hex')
  let successor: Started | undefined
  let portGone = false
  /** A step has failed: what the successor says or does from then on is of its end. */
  let failed = false
  /** Ends the question for the health, however it went. */
  const over = new AbortController()
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const next = start(as, word)
    successor = next
    const said: Said[] = []
    let wake = (): void => undefined
    let fail = (_why: Stays): void => undefined
    /** Rejects once no step can go well any more: the successor is gone, the time is over, or one of the two was stopped. */
    const fails = new Promise<never>((_, reject) => (fail = reject))
    const isStopped = (): void => {
      if (failed) return
      stopped = true
      fail(new Stays(handOverWords.closed))
    }
    next.hear((message) => {
      if (!isSaid(message, word)) return
      if (message.says === 'stopped') return isStopped()
      said.push(message)
      wake()
    })
    void next.gone.then((signal) => {
      // One that a signal ends before it hears signals cannot say so itself.
      if (portGone && signal !== null && STOP_SIGNALS.includes(signal)) isStopped()
      else fail(new Stays(handOverWords.notReady(version)))
    })
    timer = setTimeout(() => fail(new Stays(handOverWords.late(version))), within)
    closed.addEventListener('abort', isStopped, { once: true })
    // Between two steps nobody waits for it.
    fails.catch(() => undefined)
    /** What the successor says next. */
    const says = async <Kind extends Said['says']>(kind: Kind): Promise<Extract<Said, { says: Kind }>> => {
      for (;;) {
        const at = said.findIndex((one) => one.says === kind)
        if (at >= 0) return said.splice(at, 1)[0] as Extract<Said, { says: Kind }>
        await Promise.race([new Promise<void>((resolve) => (wake = resolve)), fails])
      }
    }

    const loaded = await says('loaded')
    if (loaded.version !== version) throw new Stays(handOverWords.another(version, loaded.version))
    // Work of an agent of another program is not refused while the gate is held: it is asked for again.
    const late = gate.blocked()
    if (late !== null) throw new Stays(late)
    if (!(await letGo(Math.min(REST_WITHIN_MS, left())))) throw new Stays(handOverWords.requests)
    portGone = true
    if (stopped) throw new Stays(handOverWords.closed)
    next.tell({ word, says: 'listen', port } satisfies Said)
    await says('listening')
    const answers = await Promise.race([health(url, over.signal), fails]).finally(() => over.abort())
    if (answers === null || answers.pid !== next.pid) throw new Stays(handOverWords.late(version))
    if (answers.version !== version) throw new Stays(handOverWords.another(version, String(answers.version)))
    if (stopped) throw new Stays(handOverWords.closed)
    next.tell({ word, says: 'done' } satisfies Said)
    next.leave()
    return { state: 'taken' }
  } catch (failure) {
    failed = true
    if (successor) await ended(successor)
    const back = !portGone || stopped || closed.aborted || (await listenAgain())
    if (stopped || closed.aborted) return { state: 'stayed', says: handOverWords.closed }
    if (!back) return { state: 'stayed', says: handOverWords.portLost(port) }
    return { state: 'stayed', says: failure instanceof Stays ? failure.message : handOverWords.notReady(version) }
  } finally {
    clearTimeout(timer)
    letWorkIn()
  }
}
