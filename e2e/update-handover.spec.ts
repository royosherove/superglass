import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { createServer as createFront, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { build } from 'vite'
import { variableWritten } from '../src/api/variables.mjs'
import { appIsUp, nodeCount, servedByTheServer, viewAtRest } from './helpers.ts'

/*
 * A SERVER IN THE BACKGROUND HANDS ITS PORT OVER TO A NEWER COPY OF THE APP, UNDER A PAGE THAT IS OPEN.
 *
 * Each case has a copy of the built command line in a folder of its own, with a version of its own in the
 * package.json beside it: another number there is another version of the app. `start` lays its server into the
 * background with a home, a workspace and stand-ins for every agent. Nothing that a person can press begins a
 * restart, so the copy hears one signal more than the app (server/testing/restartEntry.ts). The page and the
 * server stand behind one address, as in e2e/start-opens.spec.ts.
 */

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1280, height: 720 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FAKE = path.join(ROOT, 'server/agent/fake-harness.mjs')
const [EARLIER, LATER] = ['1.0.0', '2.0.0']
const UPDATED = 'The files of this app were updated. To use them, stop it and start it again.'
const run = promisify(execFile)

/** The copy that every case takes its own from. */
let built: string

test.beforeAll(async () => {
  test.setTimeout(180_000)
  built = test.info().outputPath('built')
  await build({
    root: ROOT,
    configFile: path.join(ROOT, 'server/vite.config.ts'),
    logLevel: 'error',
    build: { outDir: path.join(built, 'dist-server'), sourcemap: false, rollupOptions: { input: { cli: path.join(ROOT, 'server/testing/restartEntry.ts') } } },
  })
  await cp(path.join(ROOT, 'cli/bin.js'), path.join(built, 'cli/bin.js'))
})

interface Health {
  pid: number
  version: string
  filesVersion?: string
}

interface App {
  /** The address of the page, and the address of the server itself. */
  address: string
  url: string
  workspace: string
  health: () => Promise<Health>
  /** Lays the files of another version under the server that runs. */
  update: (version: string) => Promise<void>
  /** The file by which Node starts the app: a case writes another one there. */
  script: string
  restart: () => Promise<void>
  command: (...words: string[]) => Promise<string>
  log: () => Promise<string>
  close: () => Promise<void>
}

const ask = async (url: string, init?: RequestInit): Promise<any> => (await fetch(url, init)).json()

async function started(page: Page, pages: string, folder: string): Promise<App> {
  const [app, home, workspace, temporary] = ['app', 'home', 'workspace', 'temporary'].map((name) => path.join(folder, name))
  await Promise.all([home, workspace, temporary].map((made) => mkdir(made, { recursive: true })))
  await cp(built, app, { recursive: true })
  await mkdir(path.join(app, 'dist'))
  await writeFile(path.join(app, 'dist', 'index.html'), '<!doctype html><title>Superglass</title>')
  const update = (version: string): Promise<void> => writeFile(path.join(app, 'package.json'), JSON.stringify({ name: 'superglass', version, type: 'module' }))
  await update(EARLIER)
  const agents = path.join(folder, 'agents.json')
  const standIn = { program: process.execPath, args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'], stdin: 'prompt', output: 'claude-stream-json' }
  await writeFile(agents, JSON.stringify({ default: 'fake', harnesses: ['fake', 'claude', 'kiro', 'codex', 'gemini'].map((id) => ({ id, name: `Stand-in ${id}`, ...standIn })) }))
  // Nothing of this process's own environment but where its programs lie: no key, no agent and no registry.
  const env = { PATH: path.dirname(process.execPath), HOME: home, TMPDIR: temporary, [variableWritten('NO_UPDATE_CHECK')]: '1', [variableWritten('NO_BROWSER')]: '1', [variableWritten('PORT')]: '1' }
  const script = path.join(app, 'cli/bin.js')
  const command = async (...words: string[]): Promise<string> => (await run(process.execPath, [script, ...words], { cwd: folder, env, timeout: 60_000 }).catch((failed: { stdout: string }) => failed)).stdout
  const { url, log } = JSON.parse(await command('start', '--dir', workspace, '--port', '0', '--no-open', '--no-connect', '--agent-config', agents, '--json')) as { url: string; log: string }
  const { harnesses } = await ask(`${url}/api/agent/harnesses`)
  expect(harnesses.map((one: { name: string }) => one.name).filter((name: string) => !name.startsWith('Stand-in'))).toEqual([])

  const front = createFront((asks, answers) => {
    const to = new URL(asks.url ?? '/', asks.url?.startsWith('/api/') ? url : pages)
    const headers = { ...asks.headers, host: to.host, ...(asks.headers.origin === undefined ? {} : { origin: to.origin }) }
    const onward = request(to, { method: asks.method, headers, agent: false }, (heard) => {
      answers.writeHead(heard.statusCode ?? 502, heard.headers)
      heard.on('error', () => answers.destroy())
      heard.pipe(answers)
    })
    onward.on('error', () => answers.destroy())
    answers.on('close', () => onward.destroy())
    asks.pipe(onward)
  })
  await new Promise<void>((resolve) => front.listen(0, '127.0.0.1', resolve))
  await servedByTheServer(page)
  const health = (): Promise<Health> => ask(`${url}/api/health`)
  return {
    address: `http://127.0.0.1:${(front.address() as AddressInfo).port}/`,
    url,
    workspace,
    health,
    update,
    script,
    restart: async () => void process.kill((await health()).pid, 'SIGUSR2'),
    command,
    log: () => readFile(log, 'utf8'),
    close: async () => {
      await cp(path.join(ROOT, 'cli/bin.js'), script)
      await command('stop', '--server', url)
      front.closeAllConnections()
      await new Promise((resolve) => front.close(resolve))
    },
  }
}

/** The page on a drawing of two shapes of the workspace, followed by the server. */
async function drawing(app: App, page: Page): Promise<void> {
  await ask(`${app.url}/api/diagrams`, { method: 'POST', body: JSON.stringify({ id: 'checkout', name: 'Checkout', ops: [{ op: 'addShape', label: 'Orders' }, { op: 'addShape', label: 'Payments' }] }) })
  await page.goto(`${app.address}?doc=checkout`)
  await appIsUp(page)
  await expect.poll(() => nodeCount(page)).toBe(2)
  await viewAtRest(page)
  await expect.poll(() => followed(app)).toBe(1)
}

/** How many pages follow the drawing on the server that answers. */
const followed = async (app: App): Promise<number> => (await ask(`${app.url}/api/diagrams/checkout/ui`).catch(() => ({ tabs: 0 }))).tabs
const labels = (page: Page): Promise<string[]> => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string }>).map((node) => node.label).sort())
const inTheFile = async (app: App): Promise<string[]> => Object.values((await ask(`${app.url}/api/diagrams/checkout`)).document.nodes as Record<string, { label: string }>).map((node) => node.label).sort()

/** Gives a shape of the drawing another name, as the person's own edit. */
const rename = (page: Page, from: string, to: string): Promise<void> =>
  page.evaluate(([was, is]) => {
    const store = window.__app.useDoc.getState()
    store.updateNode(Object.values(store.doc.nodes as Record<string, { id: string; label: string }>).find((node) => node.label === was)!.id, { label: is })
  }, [from, to] as const)

/** Sends the stand-in agent a message about the drawing, and answers what it said once its turn is over. */
async function chat(app: App, id: string, message: string): Promise<string> {
  await ask(`${app.url}/api/agent/chats/${id}/turns`, { method: 'POST', body: JSON.stringify({ diagram: 'checkout', message, harness: 'fake' }) })
  let told: any
  await expect.poll(async () => (told = await ask(`${app.url}/api/agent/chats/${id}`)).running).toBeNull()
  return told.turns.at(-1).text
}

test('a page whose drawing was changed a moment ago finds it, its chat and its workspace on the later version, at the same address', async ({ page, baseURL }, info) => {
  const app = await started(page, baseURL!, info.outputPath('one'))
  try {
    await drawing(app, page)
    expect(await chat(app, 'talk', 'fake:hello')).toBe('Hello from the fake agent.')
    const before = await app.health()
    expect(before.version).toBe(EARLIER)
    await app.update(LATER)
    await page.screenshot({ path: info.outputPath('before.png') })

    await rename(page, 'Orders', 'Typed last')
    await app.restart()
    await expect.poll(() => followed(app), { intervals: [20] }).toBe(0)
    await page.screenshot({ path: info.outputPath('during.png') })
    await rename(page, 'Payments', 'Typed meanwhile')

    await expect.poll(async () => (await app.health().catch(() => before)).version, { timeout: 20_000 }).toBe(LATER)
    const after = await app.health()
    expect(after.pid).not.toBe(before.pid)
    expect(after).not.toHaveProperty('filesVersion')
    await expect.poll(() => inTheFile(app), { timeout: 20_000 }).toEqual(['Typed last', 'Typed meanwhile'])
    await expect.poll(() => followed(app)).toBe(1)
    expect(await labels(page)).toEqual(['Typed last', 'Typed meanwhile'])
    await page.screenshot({ path: info.outputPath('after.png') })
    expect((await ask(`${app.url}/api/agent/chats`)).chats.map((one: { chatId: string }) => one.chatId)).toEqual(['talk'])

    // The old process is gone, the log goes on in the same file, and the note of the start leads to the new process.
    await expect.poll(() => lives(before.pid)).toBe(false)
    expect(await app.log()).toMatch(new RegExp(`${LATER.replaceAll('.', '\\.')} answers at ${app.url} now: this process \\(${before.pid}\\) ends`))
    expect((await app.log()).split(`running at ${app.url}`)).toHaveLength(3)
    expect(JSON.parse(await app.command('status', '--dir', app.workspace, '--json'))).toMatchObject({ pid: after.pid, version: LATER })

    // The word that made it a successor is in no program that it starts, and a later update finds it laid into the background too.
    const names = await chat(app, 'names', 'fake:names')
    expect(names).toContain('PATH')
    expect(names).not.toContain('START_WORD')
    await app.update('3.0.0')
    await app.restart()
    await expect.poll(async () => (await app.health().catch(() => after)).version, { timeout: 20_000 }).toBe('3.0.0')
  } finally {
    await app.close()
  }
})

test('a later version that does not start leaves the page with the server that it had, and its log says so', async ({ page, baseURL }, info) => {
  const app = await started(page, baseURL!, info.outputPath('two'))
  try {
    await drawing(app, page)
    const before = await app.health()
    await app.update(LATER)
    await writeFile(app.script, `throw new Error('This copy is not whole.')\n`)
    await app.restart()
    await expect.poll(() => app.log()).toContain(`Superglass ${LATER} did not start, so this server goes on. Its log says why.`)
    expect(await app.log()).toContain('This copy is not whole.')
    expect(await app.health()).toMatchObject({ pid: before.pid, version: EARLIER, filesVersion: LATER })
    expect(await followed(app)).toBe(1)
    await rename(page, 'Orders', 'Still here')
    await expect.poll(() => inTheFile(app)).toEqual(['Payments', 'Still here'])
  } finally {
    await app.close()
  }
})

/** Whether a process lives. */
const lives = (pid: number): boolean => {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

/*
 * `stop` at each step of a restart. The later copy is held at that step for some seconds: a module that its script
 * loads before the app does so in the process of the successor alone, the only one that has a channel, and writes
 * down that process once it is held.
 */
const HELD_MS = 3_000
const HELD: Array<[string, string]> = [
  ['the later version still loads', `held()\nawait new Promise((go) => setTimeout(go, ${HELD_MS}))`],
  ['nobody listens', `const { listen } = Server.prototype\nServer.prototype.listen = function (...how) { held(); setTimeout(() => listen.apply(this, how), ${HELD_MS}); return this }`],
  ['nobody listens, and the later version ends before it does', `Server.prototype.listen = function () { held(); setTimeout(() => process.exit(1), ${HELD_MS}); return this }`],
  ['the later version listens and has not said so', `const { send } = process\nprocess.send = (said, ...more) => said.says === 'listening' ? (held(), setTimeout(() => send.call(process, said, ...more), ${HELD_MS})) : send.call(process, said, ...more)`],
]
for (const [step, held] of HELD) {
  test(`stop ends the app while it starts again: ${step}`, async ({ page, baseURL }, info) => {
    const app = await started(page, baseURL!, info.outputPath('stopped'))
    const marker = info.outputPath('held.txt')
    try {
      const { pid: before } = await app.health()
      await app.update(LATER)
      const script = (await readFile(app.script, 'utf8')).replace(/^#!.*\n/, '')
      await writeFile(path.join(path.dirname(app.script), 'held.mjs'), `import { writeFileSync } from 'node:fs'\nimport { Server } from 'node:net'\nconst held = () => writeFileSync(${JSON.stringify(marker)}, String(process.pid))\nif (process.send) {\n${held}\n}\n`)
      await writeFile(app.script, `import './held.mjs'\n${script}`)
      await app.restart()
      await expect.poll(() => readFile(marker, 'utf8').catch(() => ''), { intervals: [20] }).not.toBe('')
      const after = Number(await readFile(marker, 'utf8'))

      expect(await app.command('stop', '--dir', app.workspace)).toMatch(new RegExp(`^Stopped the Superglass server at ${app.url} \\(process (${before}|${after})\\)`))
      await expect.poll(() => [before, after].filter(lives)).toEqual([])
      await expect(app.health()).rejects.toThrow()
      // The note of the start says the address again, and no process.
      const notes = (await readdir(app.workspace)).filter((name) => name.endsWith('-started.json'))
      expect(await Promise.all(notes.map(async (name) => JSON.parse(await readFile(path.join(app.workspace, name), 'utf8'))))).toEqual(notes.map(() => ({ url: app.url })))
    } finally {
      await app.close()
    }
  })
}

test('a person who updated the files in another window reads one sentence when they come back to the page', async ({ page, baseURL }, info) => {
  const app = await started(page, baseURL!, info.outputPath('three'))
  try {
    await page.clock.install()
    await drawing(app, page)
    await app.update(LATER)
    await page.clock.fastForward(31_000)
    await expect(page.getByText(UPDATED)).toHaveCount(0)
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(page.getByText(UPDATED).first()).toBeVisible()
    await page.screenshot({ path: info.outputPath('updated.png') })
  } finally {
    await app.close()
  }
})
