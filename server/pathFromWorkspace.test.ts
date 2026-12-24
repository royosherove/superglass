import { chmod, copyFile, mkdir, mkdtemp, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { regionFlag } from '../src/model/testing/tagBlock'
import { itByTheClock } from '../src/testing/time'
import { type RunningServer, startServer } from './app'
import { HISTORY_FOLDER } from './history'
import { byLastName, failureFromWorkspaceOn, fromWorkspaceOn, SAID_MOST, wholeForLog } from './pathFromWorkspace'
import { Exporter } from './render'
import { logKept } from './testing/logKept'

/*
 * A message of the server about a file names it from the workspace folder on, never from the root of the disk.
 * The workspace of these rows lies under a folder of a name that no message has a reason to say: where an
 * answer holds that name, it said where the workspace is on the disk.
 */

const ODD = 'zq-folder-7f3a91c4e2b85d06-of-a-name-that-no-answer-says'
const NOTHING_HELD_BACK = process.platform === 'win32' || process.getuid?.() === 0

let root: string
let dir: string
let running: RunningServer

const call = async (method: string, route: string, body?: unknown): Promise<{ status: number; text: string }> => {
  const answer = await fetch(`${running.url}${route}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: answer.status, text: await answer.text() }
}

const fileOf = (id: string): string => path.join(dir, `${id}.superglass.json`)

/** A diagram file that the server has not looked at yet and that the system lets nobody read. */
const shutToReaders = async (id: string): Promise<void> => {
  expect((await call('POST', '/api/diagrams', { id: 'seed', name: 'Seed' })).status).toBe(201)
  await copyFile(fileOf('seed'), fileOf(id))
  await chmod(fileOf(id), 0)
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'path-said-'))
  dir = path.join(root, ODD, 'workspace')
  await mkdir(dir, { recursive: true })
  running = await startServer({ dir, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
})

afterEach(async () => {
  await running.close()
  await chmod(dir, 0o755).catch(() => undefined)
  await chmod(path.join(dir, 'files'), 0o755).catch(() => undefined)
  vi.unstubAllEnvs()
  await rm(root, { recursive: true, force: true })
})

describe('a path in a message, from the workspace folder on', () => {
  it('says a file of the workspace by its path inside the workspace', () => {
    expect(fromWorkspaceOn(`EACCES: permission denied, open '${path.join(dir, 'a.superglass.json')}'`, dir)).toBe("EACCES: permission denied, open 'a.superglass.json'")
    expect(fromWorkspaceOn(`ENOSPC: no space left on device, write '${path.join(dir, HISTORY_FOLDER, 'a', '3.json')}'`, dir)).toBe(`ENOSPC: no space left on device, write '${path.join(HISTORY_FOLDER, 'a', '3.json')}'`)
  })

  it('says the workspace folder itself as the workspace folder', () => {
    expect(fromWorkspaceOn(`EACCES: permission denied, mkdir '${dir}'`, dir)).toBe("EACCES: permission denied, mkdir 'the workspace folder'")
  })

  it('leaves a folder alone that only begins as the workspace folder does', () => {
    expect(fromWorkspaceOn(`open '${dir}-other${path.sep}a.json'`, dir)).toBe(`open '${dir}-other${path.sep}a.json'`)
  })

  it('says a file that the system names outside the workspace by its name alone', () => {
    const elsewhere = path.join(root, 'elsewhere', 'scratch.tmp')
    const failure = Object.assign(new Error(`EACCES: permission denied, rename '${elsewhere}' -> '${path.join(dir, 'a.superglass.json')}'`), { path: elsewhere, dest: path.join(dir, 'a.superglass.json') })
    expect(failureFromWorkspaceOn(failure, dir)).toBe("EACCES: permission denied, rename 'scratch.tmp' -> 'a.superglass.json'")
  })

  it.skipIf(path.sep !== '/')('says a path that a failure names in words of its own: inside the workspace from the folder on, outside it by its last name', () => {
    const failure = new Error(`Cannot find package 'p' imported from file://${path.join(dir, 'packs', 'a.mjs')}, looked in ${path.join(root, 'else where', 'lib')}`)
    expect(failureFromWorkspaceOn(failure, dir)).toBe(`Cannot find package 'p' imported from ${path.join('packs', 'a.mjs')}, looked in lib`)
  })

  it('leaves a message without the workspace folder as it is', () => {
    expect(fromWorkspaceOn('"name" must be a text.', dir)).toBe('"name" must be a text.')
  })
})

describe.skipIf(path.sep !== '/')('a path in the text of a program that is not the system\'s', () => {
  it('says each path from the root of the disk by its last name, folders with spaces too', () => {
    expect(byLastName("Cannot find package 'playwright-core' imported from /opt/the app/server/render.js")).toBe("Cannot find package 'playwright-core' imported from render.js")
    expect(byLastName("Executable doesn't exist at /opt/a person/Library/Caches/browsers/chrome")).toBe("Executable doesn't exist at chrome")
  })

  it('leaves an address of the web and a path that begins at no root as they are', () => {
    const said = 'Timeout at https://example.test/app/index.html?id=a, see docs/api.md'
    expect(byLastName(said)).toBe(said)
  })
})

describe.skipIf(NOTHING_HELD_BACK)('an answer about a file that the system keeps shut', () => {
  it('names a diagram file without read rights from the workspace folder on, asked by its id', async () => {
    await shutToReaders('noread')
    const { status, text } = await call('GET', '/api/diagrams/noread')
    expect(status).toBe(422)
    expect(text).not.toContain(ODD)
    expect(JSON.parse(text).error).toBe("noread.superglass.json cannot be opened: EACCES: permission denied, open 'noread.superglass.json'")
  })

  it('names a diagram file without read rights from the workspace folder on in the list of diagrams', async () => {
    await shutToReaders('noread')
    const { status, text } = await call('GET', '/api/diagrams')
    expect(status).toBe(200)
    expect(text).not.toContain(ODD)
    expect(text).toContain("noread.superglass.json cannot be opened: EACCES: permission denied, open 'noread.superglass.json'")
  })

  it('names the file of a write that the system refuses from the workspace folder on', async () => {
    await chmod(dir, 0o555)
    const { status, text } = await call('POST', '/api/diagrams', { id: 'nowrite', name: 'No write' })
    expect(status).toBe(500)
    expect(text).not.toContain(ODD)
    expect(JSON.parse(text).error).toMatch(/^Something went wrong on the server: EACCES: permission denied, open '\.nowrite\.[0-9a-f]{12}\.tmp'$/)
  })

  it('names the file of a picture that the system does not let be kept from the workspace folder on', async () => {
    await mkdir(path.join(dir, 'files'), { mode: 0o555 })
    const answer = await fetch(`${running.url}/api/files?name=dot.bin`, { method: 'POST', body: new Uint8Array([1, 2, 3]) })
    expect(answer.status).toBe(500)
    expect(await answer.text()).not.toContain(ODD)
  })
})

describe.skipIf(path.sep !== '/')('a text that is longer than a message says', () => {
  /** Texts of 64,000 letters, each of a kind that a rule over paths walks at length. */
  const LONG = ['/ ', '/(', '/ (', 'a/b c/', '/x'].map((piece) => piece.repeat(64_000 / piece.length))

  it('is read and said up to its bound and cut there, whatever it is made of', () => {
    for (const long of LONG) {
      for (const said of [byLastName(long), failureFromWorkspaceOn(new Error(long), '/srv/ws'), failureFromWorkspaceOn(long, '/srv/ws')]) {
        expect(said.length, long.slice(0, 6)).toBeLessThanOrEqual(SAID_MOST + 1)
      }
    }
  })

  itByTheClock('is said within two seconds, whatever it is made of', () => {
    const began = performance.now()
    for (const long of LONG) void [byLastName(long), failureFromWorkspaceOn(new Error(long), '/srv/ws'), failureFromWorkspaceOn(long, '/srv/ws')]
    // Read whole, the first of these texts took seconds; the bound leaves some tens of milliseconds.
    expect(performance.now() - began).toBeLessThan(2_000)
  })

  it('leaves a text within the bound whole, and ends a cut one with the mark of the cut and no half of a pair', () => {
    const short = 'x'.repeat(SAID_MOST)
    expect(byLastName(short)).toBe(short)
    expect(byLastName(`${short}y`)).toBe(`${short}\u2026`)
    const pair = String.fromCodePoint(0x1f600)
    expect(byLastName(`${'x'.repeat(SAID_MOST - 1)}${pair}z`)).toBe(`${'x'.repeat(SAID_MOST - 1)}\u2026`)
  })

  it('leaves out whole a flag of England, Scotland or Wales that the cut would go through', () => {
    const before = 'x'.repeat(SAID_MOST - 4)
    const long = `${before}${regionFlag('gbsct')}tail`
    for (const said of [byLastName(long), failureFromWorkspaceOn(new Error(long), '/srv/ws'), failureFromWorkspaceOn(long, '/srv/ws')]) {
      expect(said).toBe(`${before}\u2026`)
    }
  })
})

describe('an export whose browser cannot be started', () => {
  it('does not say where on the disk the browser was looked for', async () => {
    vi.stubEnv('PLAYWRIGHT_BROWSERS_PATH', path.join(root, ODD, 'no-browsers'))
    const exporter = new Exporter({ appUrl: () => running.url, files: dir })
    const refused: unknown = await exporter.export(createDocument('Drawn'), 'png').catch((error: unknown) => error)
    await exporter.close()
    expect(refused).toBeInstanceOf(Error)
    expect((refused as Error).message).toMatch(/^This export needs headless Chromium, which could not be started \(browserType\.launch: Executable doesn't exist at [\w.-]+\)\. "superglass doctor" gives the line that adds it\. SVG, PowerPoint and JSON exports work without it\.$/)
    expect((refused as Error).message).not.toContain(ODD)
  })
})

describe('the log of the server, on its own terminal', () => {
  /** Text made from code points: a row never holds a mark that is not seen. */
  const mark = (...points: number[]): string => String.fromCodePoint(...points)
  const FILE_HEAD = 'Diagram file: cannot be opened: '

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe.skipIf(NOTHING_HELD_BACK)('about a diagram file that the system keeps shut', () => {
    it('says in one line the failure as the system gave it, with the whole path of the file', async () => {
      await shutToReaders('noread')
      const lines = logKept()
      expect((await call('GET', '/api/diagrams/noread')).status).toBe(422)
      expect(lines).toEqual([`${FILE_HEAD}${JSON.stringify(`EACCES: permission denied, open '${fileOf('noread')}'`)}`])
    })

    it('says the whole path of a file that cannot be looked at, as a link that points at itself', async () => {
      await symlink('loop.superglass.json', fileOf('loop'))
      const lines = logKept()
      expect((await call('GET', '/api/diagrams/loop')).status).toBe(422)
      expect(lines).toHaveLength(1)
      expect(lines[0].startsWith(`${FILE_HEAD}"ELOOP: `)).toBe(true)
      expect(lines[0]).toContain(fileOf('loop'))
    })

    it('is returned by no route: what the log said leaves in no answer', async () => {
      await shutToReaders('noread')
      const lines = logKept()
      const answers = [await call('GET', '/api/diagrams/noread'), await call('GET', '/api/diagrams'), await call('GET', '/api/diagrams/noread/history'), await call('POST', '/api/diagrams/noread/ops', { ops: [] })]
      expect(lines.length).toBeGreaterThan(0)
      for (const { text } of answers) {
        expect(text).not.toContain(FILE_HEAD)
        expect(text).not.toContain(ODD)
      }
    })

    it('writes no line for a file that is refused for what it is: its answer never held a path from the root', async () => {
      await mkdir(fileOf('folder'))
      const lines = logKept()
      expect((await call('GET', '/api/diagrams/folder')).status).toBe(422)
      expect(lines).toEqual([])
    })
  })

  describe('a text for a line of it', () => {
    it('stands on one line between quotes, with a line break, a control and a mark that turns the direction written out', () => {
      expect(wholeForLog(`a${mark(0x0a)}b${mark(0x1b)}[2J${mark(0x202e)}c`)).toBe('"a\\nb\\u001b[2J\\u202ec"')
    })

    it('keeps a path from the root of the disk whole', () => {
      expect(wholeForLog("open '/srv/ws/a.superglass.json'")).toBe('"open \'/srv/ws/a.superglass.json\'"')
    })

    it('is cut at the bound of a failure\'s text, with the mark of the cut', () => {
      expect(wholeForLog(`${'x'.repeat(SAID_MOST)}y`)).toBe(`"${'x'.repeat(SAID_MOST)}${mark(0x2026)}"`)
    })

    it('leaves out whole a flag of England, Scotland or Wales that the cut would go through', () => {
      const before = 'x'.repeat(SAID_MOST - 4)
      expect(wholeForLog(`${before}${regionFlag('gbsct')}tail`)).toBe(`"${before}${mark(0x2026)}"`)
    })
  })

  describe('about an export whose browser cannot be started', () => {
    it('says in one line the whole failure, with where the browser was looked for', async () => {
      vi.stubEnv('PLAYWRIGHT_BROWSERS_PATH', path.join(root, ODD, 'no-browsers'))
      const lines = logKept()
      const exporter = new Exporter({ appUrl: () => running.url, files: dir })
      const refused: unknown = await exporter.export(createDocument('Drawn'), 'png').catch((error: unknown) => error)
      await exporter.close()
      const head = 'Export: the browser could not be started: '
      expect(lines).toHaveLength(1)
      expect(lines[0].startsWith(head)).toBe(true)
      expect(lines[0]).not.toMatch(/[\n\r]/)
      const failure = JSON.parse(lines[0].slice(head.length)) as string
      expect(failure.split('\n').length).toBeGreaterThan(1)
      // Playwright reads where its browsers lie once in a process: the folder may be the one of an earlier row of this file.
      expect(failure.split('\n')[0]).toContain("Executable doesn't exist at ")
      expect(failure.split('\n')[0]).toContain(path.join(ODD, 'no-browsers', 'chromium'))
      expect((refused as Error).message).not.toContain(ODD)
    })
  })
})

describe.skipIf(NOTHING_HELD_BACK)('the log of the server, asked for the same shut file again and again', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  // By the clock of the process: the asks follow one another within the span. The rows of ./logSpan.test.ts hold the span by a count.
  itByTheClock('writes one line, whatever the number of asks, and answers each of them as the first', async () => {
    await shutToReaders('noread')
    const lines = logKept()
    const answers: number[] = []
    for (let ask = 0; ask < 5; ask++) answers.push((await call('GET', '/api/diagrams/noread')).status)
    expect(answers).toEqual([422, 422, 422, 422, 422])
    expect(lines).toEqual([`Diagram file: cannot be opened: ${JSON.stringify(`EACCES: permission denied, open '${fileOf('noread')}'`)}`])
  })
})
