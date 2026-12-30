import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { cp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { build } from 'vite'
import { variableWritten } from '../src/api/variables.mjs'
import { appIsUp, nodeCount, savedToTheWorkspace, viewAtRest } from './helpers.ts'

/*
 * UPDATE AND RESTART, PRESSED IN THE PAGE: the server installs the newer version, hands its port over to it, and
 * the page loads itself again.
 *
 * Each case has a copy of the built command line in a folder laid as npm lays a global one, and a second copy of a
 * later version that the stand-in npm lays in its place (server/testing/updateEntry.ts). The server runs in the
 * background as `start` lays it there, with a home, a workspace and a stand-in agent. The page and the server
 * stand behind one address, as in e2e/start-opens.spec.ts. No registry, no npm and no agent is asked.
 */

test.describe.configure({ mode: 'serial', timeout: 180_000 })
test.use({ viewport: { width: 1280, height: 720 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FAKE = path.join(ROOT, 'server/agent/fake-harness.mjs')
const PACKAGE = '@inceptionstack/superglass'
const [EARLIER, LATER] = ['1.0.0', '2.0.0']
const PRESS = 'Update and restart'
/** The mark of a page that the app's server hands out, laid by the front as `servedByTheServer` lays it: a page whose requests a test answers keeps no file, and each load of it fetches the whole app. */
const SERVED = '<head><meta name="superglass-server" content="1">'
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
    build: { outDir: path.join(built, 'dist-server'), sourcemap: false, rollupOptions: { input: { cli: path.join(ROOT, 'server/testing/updateEntry.ts') } } },
  })
  await cp(path.join(ROOT, 'cli/bin.js'), path.join(built, 'cli/bin.js'))
  await cp(path.join(ROOT, 'skills'), path.join(built, 'skills'), { recursive: true })
  await mkdir(path.join(built, 'dist'))
  await writeFile(path.join(built, 'dist', 'index.html'), '<!doctype html><title>Superglass</title>')
  await writeFile(path.join(built, 'dist-server', 'mcp.js'), '// The tools of an agent are no part of a case.\n')
})

interface App {
  /** The address of the page, and the address of the server itself. */
  address: string
  url: string
  health: () => Promise<{ pid: number; version: string; filesVersion?: string }>
  /** Whether the page finds no server. */
  away: (is: boolean) => void
  /** The later copy that the stand-in npm lays. */
  later: string
  /** Has npm wait, go on, or fail. */
  npm: (how: { waits?: boolean; fails?: boolean }) => Promise<void>
  close: () => Promise<void>
}

const ask = async (url: string, init?: RequestInit): Promise<any> => (await fetch(url, init)).json()
const listening = async (server: Server): Promise<string> => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

async function started(pages: string, folder: string): Promise<App> {
  const [prefix, home, workspace, temporary, later] = ['prefix', 'home', 'workspace', 'temporary', 'later'].map((name) => path.join(folder, name))
  const app = path.join(prefix, 'lib', 'node_modules', ...PACKAGE.split('/'))
  await Promise.all([home, workspace, temporary].map((made) => mkdir(made, { recursive: true })))
  for (const [copy, version] of [[app, EARLIER], [later, LATER]]) {
    await cp(built, copy, { recursive: true })
    await writeFile(path.join(copy, 'package.json'), JSON.stringify({ name: PACKAGE, version, type: 'module', bin: { superglass: 'cli/bin.js' } }))
  }
  // By this link a copy is known as one that npm laid for every folder.
  await mkdir(path.join(prefix, 'bin'))
  await symlink(path.join(app, 'cli/bin.js'), path.join(prefix, 'bin', 'superglass'))
  const whatsNew = [{ version: LATER, lines: ['Update the app from the page, without a terminal.', 'Boats have sails.'] }]
  const registry = createServer((_, answer) => answer.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ name: PACKAGE, version: LATER, whatsNew })))
  const [says, waits] = [path.join(folder, 'npm.json'), path.join(folder, 'npm-waits')]
  const address = await listening(registry)
  const npm: App['npm'] = async ({ waits: held = false, fails = false }) => {
    await writeFile(says, JSON.stringify({ registry: address, lays: later, waits, fails }))
    await (held ? writeFile(waits, '') : rm(waits, { force: true }))
  }
  await npm({})
  const agents = path.join(folder, 'agents.json')
  const standIn = { program: process.execPath, args: [FAKE, '--system', '{systemPrompt}', '--session-id', '{session}'], stdin: 'prompt', output: 'claude-stream-json' }
  await writeFile(agents, JSON.stringify({ default: 'fake', harnesses: ['fake', 'claude', 'kiro', 'codex', 'gemini'].map((id) => ({ id, name: `Stand-in ${id}`, ...standIn })) }))
  // Nothing of this process's own environment but where its programs lie: no key, no agent and no registry.
  const env = { PATH: path.dirname(process.execPath), HOME: home, TMPDIR: temporary, UPDATE_ENTRY: says, [variableWritten('NO_BROWSER')]: '1', [variableWritten('PORT')]: '1' }
  const command = async (...words: string[]): Promise<string> => (await run(process.execPath, [path.join(app, 'cli/bin.js'), ...words], { cwd: folder, env, timeout: 60_000 }).catch((failed: { stdout: string }) => failed)).stdout
  const { url } = JSON.parse(await command('start', '--dir', workspace, '--port', '0', '--no-open', '--no-connect', '--agent-config', agents, '--json')) as { url: string }
  const { harnesses } = await ask(`${url}/api/agent/harnesses`)
  expect(harnesses.map((one: { name: string }) => one.name).filter((name: string) => !name.startsWith('Stand-in'))).toEqual([])

  let away = false
  const front = createServer((asks, answers) => {
    const api = asks.url?.startsWith('/api/') === true
    if (api && away) return void answers.writeHead(404).end()
    const to = new URL(asks.url ?? '/', api ? url : pages)
    if (to.pathname === '/') return void fetch(to).then((page) => page.text()).then((html) => answers.setHeader('Content-Type', 'text/html').end(html.replace('<head>', SERVED)))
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
  const at = `${await listening(front)}/`
  // The server has asked the stand-in registry before a page is opened.
  await expect.poll(async () => (await ask(`${url}/api/update`)).press?.state, { timeout: 20_000 }).toBe('ready')
  await ask(`${url}/api/diagrams`, { method: 'POST', body: JSON.stringify({ id: 'checkout', name: 'Checkout', ops: [{ op: 'addShape', label: 'Orders' }, { op: 'addShape', label: 'Payments' }] }) })
  return {
    address: at,
    away: (is) => void (away = is),
    url,
    health: () => ask(`${url}/api/health`),
    later,
    npm,
    close: async () => {
      await npm({})
      // The command of a copy whose later version does not start is the test's own again.
      await cp(path.join(built, 'cli/bin.js'), path.join(app, 'cli/bin.js'))
      await command('stop', '--server', url)
      for (const server of [front, registry]) {
        server.closeAllConnections()
        await new Promise((resolve) => server.close(resolve))
      }
    },
  }
}

/** A window of the browser on the drawing, with the card of the newer version. */
async function opened(app: App, context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  if (context.pages().length === 1) {
    // The card is for a browser that keeps a drawing: one is drawn in it first, on a page with no server.
    app.away(true)
    await page.goto(app.address)
    await appIsUp(page)
    await page.evaluate(() => {
      const store = window.__app.useDoc.getState()
      store.addNode({ kind: 'box', layerId: store.doc.layers[0].id, x: 0, z: 420, label: 'Notes' })
    })
    await expect.poll(() => page.evaluate(() => window.localStorage.getItem('superglass.autosave.v1') !== null)).toBe(true)
    app.away(false)
  }
  await page.goto(`${app.address}?doc=checkout`)
  await appIsUp(page)
  await expect.poll(() => nodeCount(page)).toBe(2)
  await viewAtRest(page)
  await expect(card(page)).toBeVisible({ timeout: 20_000 })
  await page.evaluate(() => void ((window as unknown as { sameLoad: boolean }).sameLoad = true))
  return page
}

const card = (page: Page) => page.locator('[data-update-card]')
const button = (page: Page, name: string) => card(page).getByRole('button', { name, exact: true })
const message = (page: Page, says: string) => page.getByText(says).first()
/** Whether the page is the one that was opened, and was not loaded again since. */
const sameLoad = (page: Page): Promise<boolean> => page.evaluate(() => (window as unknown as { sameLoad?: boolean }).sameLoad === true)
const rename = (page: Page, from: string, to: string): Promise<void> =>
  page.evaluate(([was, is]) => {
    const store = window.__app.useDoc.getState()
    store.updateNode(Object.values(store.doc.nodes as Record<string, { id: string; label: string }>).find((node) => node.label === was)!.id, { label: is })
  }, [from, to] as const)
const inTheFile = async (app: App): Promise<string[]> => Object.values((await ask(`${app.url}/api/diagrams/checkout`)).document.nodes as Record<string, { label: string }>).map((node) => node.label).sort()

test('a press installs the newer version and starts it at the same address; the page that was pressed loads itself again, and another window says that it shows the old version', async ({ context, baseURL }, info) => {
  const app = await started(baseURL!, info.outputPath('one'))
  try {
    await app.npm({ waits: true })
    const [page, other] = [await opened(app, context), await opened(app, context)]
    const before = await app.health()
    expect(before.version).toBe(EARLIER)
    await expect(card(page)).toContainText('Your drawings and chats are kept; what is playing stops.')
    await page.screenshot({ path: info.outputPath('before.png') })
    await rename(page, 'Orders', 'Typed before')
    await savedToTheWorkspace(page)

    await button(page, PRESS).click()
    await expect(card(page)).toContainText(`Updating to ${LATER}.`)
    await expect(card(page)).toContainText('You can keep drawing. This page reloads at the end.')
    await expect(card(page).getByRole('button')).toHaveCount(0)
    // The other window hears of it, and is told nothing of a load.
    await expect(card(other)).toContainText(`Updating to ${LATER}.`)
    await expect(card(other)).not.toContainText('reloads')
    await page.screenshot({ path: info.outputPath('during.png') })
    await rename(page, 'Payments', 'Typed meanwhile')
    await app.npm({})

    await expect(message(page, `Superglass ${LATER} runs now.`)).toBeVisible({ timeout: 90_000 })
    await page.screenshot({ path: info.outputPath('after.png') })
    expect(await sameLoad(page)).toBe(false)
    await expect(card(page)).toHaveCount(0)
    const after = await app.health()
    expect([after.version, after.pid === before.pid, 'filesVersion' in after]).toEqual([LATER, false, false])
    expect(await inTheFile(app)).toEqual(['Typed before', 'Typed meanwhile'])

    await expect(message(other, 'Superglass was updated. This page still shows the old version.')).toBeVisible({ timeout: 20_000 })
    await expect(card(other)).toHaveCount(0)
    expect(await sameLoad(other)).toBe(true)
    await other.screenshot({ path: info.outputPath('other-window.png') })
    await other.getByRole('button', { name: 'Reload this page' }).click()
    await expect.poll(() => sameLoad(other).catch(() => true)).toBe(false)

    // It is said once.
    await page.reload()
    await appIsUp(page)
    await viewAtRest(page)
    await page.waitForTimeout(1500)
    await expect(page.getByText('runs now')).toHaveCount(0)
  } finally {
    await app.close()
  }
})

test('a page where somebody types in a field of a shape is not loaded again: it says why, and what was typed is kept', async ({ context, baseURL }, info) => {
  // The full interface has the fields of a shape beside the stage.
  await context.addInitScript(() => window.localStorage.setItem('superglass.shell', 'full'))
  const app = await started(baseURL!, info.outputPath('typing'))
  try {
    await app.npm({ waits: true })
    const page = await opened(app, context)
    await button(page, PRESS).click()
    await expect(card(page)).toContainText(`Updating to ${LATER}.`)
    await page.evaluate(() => {
      const store = window.__app.useDoc.getState()
      window.__app.useUI.getState().setAppMode('basic')
      window.__app.useUI.getState().select({ nodeIds: [Object.values(store.doc.nodes as Record<string, { id: string; label: string }>).find((node) => node.label === 'Orders')!.id] })
    })
    const field = page.getByPlaceholder('Text shown on the shape', { exact: true })
    await field.click({ timeout: 10_000 })
    await field.pressSequentially('Takes an order.')
    const typed = await field.inputValue()
    expect(typed).toContain('Takes an order.')
    await app.npm({})

    await expect(card(page)).toContainText('You are still working on this page.', { timeout: 90_000 })
    await page.screenshot({ path: info.outputPath('typing.png') })
    expect((await app.health()).version).toBe(LATER)
    expect(await sameLoad(page)).toBe(true)
    expect(await field.inputValue()).toBe(typed)
    await button(page, 'Reload this page').click()
    await expect.poll(() => sameLoad(page).catch(() => true)).toBe(false)
    expect(JSON.stringify((await ask(`${app.url}/api/diagrams/checkout`)).document.nodes)).toContain('Takes an order.')
  } finally {
    await app.close()
  }
})

test('a press while an agent works or a video is made begins nothing and says why; no other page and no program can press', async ({ context, baseURL }, info) => {
  const app = await started(baseURL!, info.outputPath('two'))
  try {
    const page = await opened(app, context)
    const before = await app.health()
    await fetch(`${app.url}/api/diagrams`, { headers: { 'X-Superglass-Client': 'mcp' } })
    await button(page, PRESS).click()
    await expect(card(page)).toContainText('agent')
    await expect(button(page, PRESS)).toBeEnabled()
    await page.screenshot({ path: info.outputPath('refused.png') })

    await page.evaluate(() => window.__app.useUI.getState().setExporting(true))
    await button(page, PRESS).click()
    await expect(card(page)).toContainText('A picture or a video is being saved.')
    await page.evaluate(() => window.__app.useUI.getState().setExporting(false))

    for (const headers of [{}, { Origin: 'http://127.0.0.1:1' }, { Origin: 'https://example.com' }] as Array<Record<string, string>>) {
      expect((await fetch(`${app.url}/api/update`, { method: 'POST', headers, body: JSON.stringify({ version: LATER }) })).status).toBe(403)
    }
    expect((await fetch(`${app.url}/api/update`, { method: 'POST', headers: { Origin: app.url }, body: JSON.stringify({ version: '3.0.0' }) })).status).toBe(409)
    expect(await app.health()).toEqual(before)
    expect(await sameLoad(page)).toBe(true)
  } finally {
    await app.close()
  }
})

test('an update that fails leaves the app as it was and says so, also to a page that is opened later; a second press goes through', async ({ context, baseURL }, info) => {
  const app = await started(baseURL!, info.outputPath('three'))
  try {
    await app.npm({ fails: true })
    const page = await opened(app, context)
    await button(page, PRESS).click()
    await expect(card(page)).toContainText(`Nothing was changed: Superglass ${EARLIER} is as it was.`)
    await page.screenshot({ path: info.outputPath('failed.png') })
    expect([await sameLoad(page), (await app.health()).version]).toEqual([true, EARLIER])
    const later = await opened(app, context)
    await expect(card(later)).toContainText('Nothing was changed')
    await later.close()
    await rename(page, 'Orders', 'Still here')
    await savedToTheWorkspace(page)
    await app.npm({})
    await button(page, 'Try again').click()
    await expect(message(page, `Superglass ${LATER} runs now.`)).toBeVisible({ timeout: 90_000 })
    expect(await inTheFile(app)).toEqual(['Payments', 'Still here'])
  } finally {
    await app.close()
  }
})

test('a later version that does not start leaves the page with the server that it had: the card says what is installed and what runs', async ({ context, baseURL }, info) => {
  const app = await started(baseURL!, info.outputPath('four'))
  try {
    // It answers its version, as the proof of the installer asks, and does not serve.
    const script = await readFile(path.join(app.later, 'cli/bin.js'), 'utf8')
    await writeFile(path.join(app.later, 'cli/bin.js'), `if (process.argv[2] !== 'version') throw new Error('This copy is not whole.')\n${script.replace(/^#!.*\n/, '')}`.replace(/^/, '#!/usr/bin/env node\n'))
    const page = await opened(app, context)
    const before = await app.health()
    await button(page, PRESS).click()
    await expect(card(page)).toContainText(`Superglass ${LATER} is installed, but ${EARLIER} still runs.`, { timeout: 40_000 })
    await page.screenshot({ path: info.outputPath('not-started.png') })
    expect(await app.health()).toMatchObject({ pid: before.pid, version: EARLIER, filesVersion: LATER })
    expect(await sameLoad(page)).toBe(true)
    await rename(page, 'Orders', 'Still here')
    await expect.poll(() => inTheFile(app)).toEqual(['Payments', 'Still here'])
  } finally {
    await app.close()
  }
})
