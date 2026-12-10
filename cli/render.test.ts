import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunningServer } from '../server'
import { CONFIG_FILE } from '../server/agent/harnesses'
import { variableWritten } from '../src/api/variables.mjs'
import { createDocument } from '../src/model/defaults'
import { TECH } from '../src/name.mjs'
import { exportLocally } from './render'

/** What a case does while the short-lived server of its export stands, in the place of the drawing in a browser. */
let whileItRuns: (running: RunningServer) => Promise<void>
/** True: the server of the next export does not start. */
let serverFails = false

// The real server, started as the export asks for it. Only its exporter is stood in for, so that no browser starts.
vi.mock('../server', async (importOriginal) => {
  const real = await importOriginal<typeof import('../server')>()
  return {
    ...real,
    startServer: async (options: Parameters<typeof real.startServer>[0]) => {
      if (serverFails) throw new Error('The server did not start.')
      const running = await real.startServer(options)
      running.exporter.export = async () => {
        await whileItRuns(running)
        return { bytes: new Uint8Array(), mime: 'image/png', filename: 'plain.png', renderer: 'browser' }
      }
      return running
    },
  }
})

/** A folder of this file's own; in it the temporary folder that a case's export sees, and an empty home. */
let root: string
let temporary: string
/** The file in which the stand-in below leaves a line each time it is started. */
let started: string

/**
 * An agent.json with one recipe, for a case to lay where a server reads one. Its program is a harmless stand-in:
 * asked for its version or sent a message, it leaves one line in `started`.
 */
async function recipeOf(id: string): Promise<string> {
  const standIn = path.join(root, 'stand-in.mjs')
  await writeFile(standIn, "import { appendFileSync } from 'node:fs'\nappendFileSync(process.argv[2], 'started\\n')\nconsole.log('stand-in 1.0.0')\n")
  return JSON.stringify({ harnesses: [{ id, program: process.execPath, args: [standIn, started, '{prompt}'], versionArgs: [standIn, started] }] })
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-render-'))
  temporary = path.join(root, 'temporary')
  started = path.join(root, 'started.txt')
  await mkdir(temporary)
  for (const variable of ['TMPDIR', 'TEMP', 'TMP']) vi.stubEnv(variable, temporary)
  // No program of this computer can be found from here: the one that could start is the stand-in below.
  vi.stubEnv('HOME', path.join(root, 'home'))
  vi.stubEnv('PATH', path.join(root, 'no-programs'))
  serverFails = false
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(root, { recursive: true, force: true })
})

describe('an export from a file that the app draws in a browser', () => {
  it('gives its short-lived server a workspace folder of its own: an agent.json that lay in the temporary folder beforehand is not read, and its program is not started when the list of agents is asked', async () => {
    // What another account could lay before the export: a folder under a name that can be foretold, with a
    // recipe in it.
    const laid = path.join(temporary, `${TECH.temporary.written}-render-only`)
    await mkdir(laid)
    await writeFile(path.join(laid, CONFIG_FILE), await recipeOf('laid-beforehand'))

    let own = ''
    whileItRuns = async (running) => {
      own = running.workspace.dir
      expect(await (await fetch(`${running.url}/api/agent/harnesses`)).text()).not.toContain('laid-beforehand')
      expect(existsSync(started)).toBe(false)
      // The folder: in the temporary folder, under the app's word, with a name of the system's choosing, for this user alone.
      expect(path.dirname(own)).toBe(temporary)
      expect(path.basename(own).startsWith(`${TECH.temporary.written}-render-`)).toBe(true)
      expect(own).not.toBe(laid)
      expect(process.platform === 'win32' ? 0 : (await stat(own)).mode & 0o077).toBe(0)
    }
    expect((await exportLocally(createDocument('Plain'), 'png')).filename).toBe('plain.png')
    // And when the export has ended its folder is gone: what lay there beforehand is all that is there.
    expect(existsSync(own)).toBe(false)
    expect(await readdir(temporary)).toEqual([path.basename(laid)])
  })

  it('starts its short-lived server with no agents: a recipe that a variable names and one that lies in the server’s own folder are not read, and the list of agents and a chat’s first message are answered 501 and start no program', async () => {
    const named = path.join(root, 'named.json')
    await writeFile(named, await recipeOf('named-by-a-variable'))
    vi.stubEnv(variableWritten('AGENT_CONFIG'), named)

    whileItRuns = async (running) => {
      await writeFile(path.join(running.workspace.dir, CONFIG_FILE), await recipeOf('laid-in-its-folder'))
      const list = await fetch(`${running.url}/api/agent/harnesses?refresh=1`)
      const message = await fetch(`${running.url}/api/agent/chats/first/turns`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tutorial: { lines: ['A line of a tutorial.'] }, message: 'Say hello.', harness: 'named-by-a-variable' }),
      })
      for (const answer of [list, message]) {
        expect(answer.status).toBe(501)
        expect(await answer.json()).toEqual({ error: 'This server was started with no agents: it has no agent chat.' })
      }
    }
    await exportLocally(createDocument('Plain'), 'png')
    expect(existsSync(started)).toBe(false)
  })

  it('takes its folder away when the export fails and when the server does not start', async () => {
    whileItRuns = async () => {
      throw new Error('The export failed.')
    }
    await expect(exportLocally(createDocument('Plain'), 'png')).rejects.toThrow('The export failed.')
    expect(await readdir(temporary)).toEqual([])

    serverFails = true
    await expect(exportLocally(createDocument('Plain'), 'png')).rejects.toThrow('The server did not start.')
    expect(await readdir(temporary)).toEqual([])
  })
})
