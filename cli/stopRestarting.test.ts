import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TECH } from '../src/name.mjs'
import { EXIT } from './errors'
import { noteStarted } from './host/found'
import { arch3d } from './host/testing'
import { stopLine } from './host/words'

/**
 * What `stop` does while the app starts again: two processes, one port, and for a moment nobody who listens.
 * The processes of these rows are numbers, and the signals that `stop` sends them are written down.
 * That real processes end is e2e/update-handover.spec.ts.
 */

/** The process that hands the port over, the one that follows it, and one that has nothing to do with either. */
const [BEFORE, AFTER, OTHER] = [2_000_000_001, 2_000_000_002, 2_000_000_003]

let root: string
let dir: string
let url: string
let port: number
let app: Server
/** Who answers at the port, and the folder that it serves; nobody while the port is silent. */
let answers: { pid: number; workspace: string }
let living: Set<number>
/** The signals that were sent, in their order. */
let sent: Array<[number, string]>
/** How often a process was only looked for. */
let looks: number
/** Called at each signal and at each look. */
let then: (pid: number, signal: string | 0) => void

const listen = (pid: number, workspace = dir): void => {
  answers = { pid, workspace }
  if (!app.listening) app.listen(port, '127.0.0.1')
}
const silent = (): void => {
  app.close()
  app.closeAllConnections()
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'stop-restarting-'))
  dir = path.join(root, 'diagrams')
  await mkdir(dir)
  app = createServer((_request, response) => response.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' }).end(JSON.stringify({ ok: true, name: TECH.healthName.read[0], api: 1, diagrams: 0, app: true, ...answers })))
  // A port of this row's own, which nobody has once it is let go.
  await new Promise<void>((resolve) => app.listen(0, '127.0.0.1', resolve))
  port = (app.address() as AddressInfo).port
  url = `http://127.0.0.1:${port}`
  await new Promise((resolve) => app.close(resolve))
  ;[living, sent, looks, then] = [new Set([BEFORE]), [], 0, () => undefined]
  vi.spyOn(process, 'kill').mockImplementation((pid, signal) => {
    if (!living.has(pid)) throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' })
    if (signal === 0) looks += 1
    else sent.push([pid, String(signal)])
    then(pid, (signal as string | 0) ?? 'SIGTERM')
    return true
  })
})
afterEach(async () => {
  vi.restoreAllMocks()
  silent()
  await rm(root, { recursive: true, force: true })
})

const stop = (...more: string[]): ReturnType<typeof arch3d> => arch3d(root, ['stop', '--dir', dir, ...more])
/** A process that ends at a signal. */
const ends = (pid: number): void => {
  living.delete(pid)
  if (answers?.pid === pid) silent()
}

describe('stop, while the app starts again', () => {
  it('waits where nobody listens and the note names a process that lives, says that it waits, and stops the one that answers at last', async () => {
    noteStarted(dir, url, BEFORE)
    then = (pid, signal) => {
      if (signal !== 0) return ends(pid)
      // Longer than it looks where no note tells of a restart.
      if (looks !== 30) return
      // From here on no note tells of a restart: the address that it named is the one that is looked at.
      noteStarted(dir, url)
      living = new Set([AFTER])
      setTimeout(() => listen(AFTER), 300)
    }
    const ran = await stop()
    expect(ran.out).toContain(`Stopped the Superglass server at ${url} (process ${AFTER}).`)
    expect(ran.err.split(`The Superglass server at ${url} is starting again: it is stopped as soon as it answers.`)).toHaveLength(2)
    expect(sent).toEqual([[AFTER, 'SIGTERM']])
  })

  it.each([['named', (): string[] => ['--server', url]], ['named by another name of this computer', (): string[] => ['--server', `http://localhost:${port}`]]])('waits as well where the address is %s', async (_how, more) => {
    noteStarted(dir, url, BEFORE)
    then = (pid, signal) => {
      if (signal !== 0) return ends(pid)
      if (looks === 30) listen(BEFORE)
    }
    expect((await stop(...more())).code).toBe(EXIT.ok)
    expect(sent).toEqual([[BEFORE, 'SIGTERM']])
    // The app has ended: its folder holds no note of it any more.
    expect(await readdir(dir)).toEqual([])
  })

  it('says that there is nothing to stop where the noted process ends and nobody answers, and never sends a signal to a number of the note', async () => {
    noteStarted(dir, url, BEFORE)
    then = () => void (looks === 30 && living.clear())
    const ran = await stop('--server', url)
    expect([ran.code, ran.out]).toEqual([EXIT.unavailable, `No Superglass server is answering at ${url}: there is nothing to stop.`])
    expect(sent).toEqual([])
  })

  it('ends its wait where a restart takes longer than one may, and gives the line to type again, as it is typed where the person stands', async () => {
    noteStarted(dir, url, BEFORE)
    const real = performance.now.bind(performance)
    // Each look at the noted process is ten seconds later than the one before.
    vi.spyOn(performance, 'now').mockImplementation(() => real() + looks * 10_000)
    const ran = await stop('--server', url)
    expect(ran.code).toBe(EXIT.failed)
    expect(ran.err).toContain(`The Superglass server at ${url} is still starting again and does not answer yet. In a moment, stop it with: ${stopLine(url, { SUPERGLASS_PORT: '1' })}`)
    expect(looks).toBeLessThan(10)
    expect(sent).toEqual([])
  })

  it('does not wait for a process that is noted for another address', async () => {
    noteStarted(dir, 'http://127.0.0.1:1', BEFORE)
    const ran = await stop('--server', url)
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.err).toBe('')
  })

  it('looks again for a moment where no note tells of a restart: a workspace that cannot be written has none', async () => {
    living = new Set([AFTER])
    then = ends
    const stopping = stop('--server', url)
    setTimeout(() => listen(AFTER), 400)
    expect((await stopping).out).toContain(`(process ${AFTER})`)
    expect(sent).toEqual([[AFTER, 'SIGTERM']])
  })

  it('stops both where the other process answers once the first was stopped', async () => {
    living = new Set([BEFORE, AFTER])
    listen(AFTER)
    then = (pid) => (pid === AFTER ? (living.delete(AFTER), void (answers.pid = BEFORE)) : ends(pid))
    expect((await stop('--server', url)).out).toContain(`(process ${BEFORE})`)
    expect(sent).toEqual([[AFTER, 'SIGTERM'], [BEFORE, 'SIGTERM']])
  })

  it('says that it stopped the app only once the noted process has ended too', async () => {
    noteStarted(dir, url, BEFORE)
    living = new Set([BEFORE, AFTER])
    listen(AFTER)
    then = (pid, signal) => {
      if (signal !== 0) ends(pid)
      else if (looks === 3) listen(BEFORE)
    }
    expect((await stop('--server', url)).code).toBe(EXIT.ok)
    expect(sent).toEqual([[AFTER, 'SIGTERM'], [BEFORE, 'SIGTERM']])
  })

  it('goes on where the process that answered has just ended by itself, and stops the one that answers next', async () => {
    living = new Set([BEFORE])
    listen(AFTER)
    then = ends
    const stopping = stop('--server', url)
    setTimeout(() => void (answers.pid = BEFORE), 300)
    expect((await stopping).out).toContain(`(process ${BEFORE})`)
    expect(sent).toEqual([[BEFORE, 'SIGTERM']])
  })

  it('leaves an app of another folder alone that takes the port meanwhile', async () => {
    living = new Set([AFTER, OTHER])
    listen(AFTER)
    then = () => void (answers = { pid: OTHER, workspace: root })
    const ran = await stop('--server', url)
    expect(ran.out).toContain(`(process ${AFTER})`)
    expect(sent).toEqual([[AFTER, 'SIGTERM']])
  })
})
