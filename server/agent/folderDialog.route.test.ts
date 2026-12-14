import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { SLOW_RUNNER } from '../testing/slowRunner'
import type { Started } from './folderDialogStandIn'

/**
 * `POST /api/agent/folder-dialog`, end to end: a real server on a free port and a throwaway workspace, with a
 * stand-in in place of the system's program (./folderDialogStandIn.ts; the server takes itself for a Mac): no
 * case here runs a program of the system. What the dialog makes of a program's end is held in ./folderDialog.test.ts.
 */

const standIn = vi.hoisted(() => ({ starts: [] as Started[], lines: [] as string[] }))
vi.mock('./folderDialog', async (importOriginal) => {
  const real = await importOriginal<typeof import('./folderDialog')>()
  const { standInRunner } = await import('./folderDialogStandIn')
  return { ...real, createFolderDialog: () => real.createFolderDialog({ platform: 'darwin', env: {}, run: standInRunner(standIn.starts), log: (line) => standIn.lines.push(line) }) }
})

let root: string
let server: RunningServer
let base: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-folder-dialog-'))
  const appDir = path.join(root, 'app')
  const diagrams = path.join(root, 'diagrams')
  await mkdir(appDir, { recursive: true })
  await mkdir(diagrams, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  server = await startServer({ dir: diagrams, port: 0, appDir })
  base = server.url
})

afterEach(() => {
  for (const start of standIn.starts) start.finish()
  standIn.starts.length = 0
  standIn.lines.length = 0
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
})

interface Sent {
  /** Settles with the answer. */
  answered: Promise<{ status: number; body: { dialog?: string; folder?: string; error?: string; code?: string } }>
  /** The asker goes away before the answer. */
  leave: () => void
}

/** A request with exactly these headers, as a browser sends it. */
function send(method: string, headers: Record<string, string>): Sent {
  const { hostname, port } = new URL(base)
  let leave: () => void = () => undefined
  const answered = new Promise<Awaited<Sent['answered']>>((resolve, reject) => {
    const sent = request({ hostname, port, path: '/api/agent/folder-dialog', method, headers }, (response) => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => {
        text += chunk
      })
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: JSON.parse(text) }))
    })
    leave = () => sent.destroy()
    sent.on('error', reject)
    sent.end()
  })
  return { answered, leave }
}

/** What the app's own page sends: the page was served from the very address the request goes to. */
const ownPage = (): Record<string, string> => ({ Host: new URL(base).host, Origin: base, 'Sec-Fetch-Site': 'same-origin' })
const started = (count: number): Promise<void> => vi.waitFor(() => expect(standIn.starts).toHaveLength(count), SLOW_RUNNER)

describe('POST /api/agent/folder-dialog from the app\'s own page', () => {
  it('runs the system\'s program with its fixed arguments and answers the folder that was chosen', async () => {
    const { answered } = send('POST', ownPage())
    await started(1)
    expect([standIn.starts[0].program, ...standIn.starts[0].args]).toEqual(['/usr/bin/osascript', '-e', 'POSIX path of (choose folder with prompt "Choose the folder the agent works in")'])
    standIn.starts[0].finish({ output: '/Users/you/code/shop/\n' })
    expect(await answered).toEqual({ status: 200, body: { dialog: 'chosen', folder: '/Users/you/code/shop' } })
    expect(standIn.lines).toEqual(['Folder dialog: ran osascript (2 fixed arguments): exit code 0, a folder was chosen.'])
  })

  it('answers "closed" where the person closed the dialog', async () => {
    const { answered } = send('POST', ownPage())
    await started(1)
    standIn.starts[0].finish({ code: 1, errors: 'execution error: User canceled. (-128)\n' })
    expect(await answered).toEqual({ status: 200, body: { dialog: 'closed' } })
  })

  it('opens one dialog at a time: a second request is told so and starts nothing', async () => {
    const first = send('POST', ownPage())
    await started(1)
    const second = await send('POST', ownPage()).answered
    expect(second.status).toBe(409)
    expect(second.body).toEqual({ error: 'A folder dialog is open on this computer already. Choose a folder there, or close it, then ask again.', code: 'folder-dialog-open' })
    expect(standIn.starts).toHaveLength(1)
    standIn.starts[0].finish()
    expect((await first.answered).body).toEqual({ dialog: 'closed' })
  })

  it('ends the program when the asker goes away before the answer', async () => {
    const { answered, leave } = send('POST', ownPage())
    answered.catch(() => undefined)
    await started(1)
    leave()
    await vi.waitFor(() => expect(standIn.starts[0].endedByServer).toBe(true), SLOW_RUNNER)
  })
})

describe('POST /api/agent/folder-dialog opens no dialog', () => {
  const nothingRan = (): void => expect(standIn.starts).toEqual([])

  it('for a request that names no page: a program is not the app', async () => {
    const { status, body } = await send('POST', { Host: new URL(base).host }).answered
    expect(status).toBe(403)
    expect(body.code).toBe('folder-dialog-needs-the-app')
    nothingRan()
  })

  it.each([['http://localhost:9999'], ['http://127.0.0.1:1']])('for another page served on this computer (%s)', async (origin) => {
    const { status, body } = await send('POST', { Host: new URL(base).host, Origin: origin }).answered
    expect(status).toBe(403)
    expect(body.error).toMatch(/not other web pages/)
    nothingRan()
  })

  it('for a page of another site', async () => {
    for (const origin of ['https://example.com', 'null']) expect((await send('POST', { Host: new URL(base).host, Origin: origin }).answered).status, origin).toBe(403)
    expect((await send('POST', { ...ownPage(), 'Sec-Fetch-Site': 'cross-site' }).answered).status).toBe(403)
    nothingRan()
  })

  it('for a request addressed to another name than this computer\'s own', async () => {
    expect((await send('POST', { Host: 'evil.example', Origin: 'http://evil.example' }).answered).status).toBe(403)
    nothingRan()
  })

  it('for anything but a POST', async () => {
    expect((await send('GET', ownPage()).answered).status).toBe(405)
    nothingRan()
  })
})
