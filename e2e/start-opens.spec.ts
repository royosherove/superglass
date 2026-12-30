import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { utimes } from 'node:fs/promises'
import { createServer as createFront, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import type { ViteDevServer } from 'vite'
import { TECH } from '../src/name.mjs'
import { appIsUp, nodeCount, servedByTheServer, viewAtRest } from './helpers.ts'

/*
 * WHAT A PAGE OPENS BEHIND THE APP'S OWN SERVER, AT THE ADDRESS THAT `start` OPENS. A browser that has never
 * opened the app opens the diagram of the workspace that was changed last, and the empty diagram where the
 * workspace holds none. A browser that keeps something of the app opens what it opens with no workspace.
 *
 * Each case has a server of its own (server/app.ts, loaded through Vite as the repository's scripts load the
 * app's modules) on a free port of 127.0.0.1, with a workspace of its own and no agents. The page and the
 * server stand behind one address, as they do where the server hands the page out: what is asked under /api
 * goes to the server, everything else to the page under test, which carries the server's mark.
 *
 * No page here is opened with `openApp`: that helper lays keys of the app before a page loads.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const written = (key: string): string => `${TECH.browserPrefix.written}${key}`
const SHELL = written('shell')
const DRAWING = written('autosave.v1')
const HINT = '[data-testid="first-run-hints"]'
const NAME = '.lean-name__button'
const NEW_NAME = 'Untitled diagram'

/** What this file uses of a running server. */
interface Running {
  url: string
  workspace: { dir: string; create: (input: { id: string; name: string; ops: unknown[] }) => Promise<unknown>; list: () => Promise<Array<{ id: string; file: string }>> }
  close: () => Promise<void>
}

let vite: ViteDevServer
let startServer: (options: Record<string, unknown>) => Promise<Running>
/** A drawing as a browser keeps one of its own. */
let myWork: string

test.beforeAll(async () => {
  vite = await createServer({ root: ROOT, configFile: path.join(ROOT, 'vite.config.ts'), cacheDir: test.info().outputPath('vite'), logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } })
  ;({ startServer } = (await vite.ssrLoadModule('/server/app.ts')) as { startServer: typeof startServer })
  const [{ createDocument }, { serializeDocument }] = await Promise.all(['/src/model/defaults.ts', '/src/model/validate.ts'].map((file) => vite.ssrLoadModule(file)))
  myWork = serializeDocument(createDocument('My work'), { compact: true })
})

test.afterAll(() => vite.close())

/** A server with its page behind one address, and every request under /api that the page made, by its method and path. */
interface Behind {
  address: string
  asked: string[]
  close: () => Promise<void>
}

/**
 * A server over a workspace that holds `diagrams`, each a name with the day of December 2026 its file changed,
 * and one address for it and for the page under test (`pages`), which a request is handed on from as it came.
 */
async function behindServer(page: Page, pages: string, folder: string, diagrams: Record<string, number>): Promise<Behind> {
  const running = await startServer({ dir: folder, port: 0, host: '127.0.0.1', watch: false, agents: false })
  for (const id of Object.keys(diagrams)) await running.workspace.create({ id, name: `Diagram ${id}`, ops: [{ op: 'addShape', label: `Shape of ${id}` }] })
  for (const { id, file } of await running.workspace.list()) {
    const changed = new Date(Date.UTC(2026, 11, diagrams[id], 10))
    await utimes(path.join(folder, file), changed, changed)
  }
  const asked: string[] = []
  const front = createFront((asks, answers) => {
    const api = asks.url?.startsWith('/api/') === true
    if (api) asked.push(`${asks.method} ${asks.url?.split('?')[0]}`)
    const to = new URL(asks.url ?? '/', api ? running.url : pages)
    // Each of the two hears its own name, as from a page of its own.
    const headers = { ...asks.headers, host: to.host, ...(asks.headers.origin === undefined ? {} : { origin: to.origin }) }
    const onward = request(to, { method: asks.method, headers }, (heard) => {
      answers.writeHead(heard.statusCode ?? 502, heard.headers)
      heard.pipe(answers)
    })
    onward.on('error', () => answers.destroy())
    asks.pipe(onward)
  })
  await new Promise<void>((resolve) => front.listen(0, '127.0.0.1', resolve))
  await servedByTheServer(page)
  return {
    address: `http://127.0.0.1:${(front.address() as AddressInfo).port}/`,
    asked,
    close: async () => {
      front.closeAllConnections()
      await new Promise((resolve) => front.close(resolve))
      await running.close()
    },
  }
}

/** A key that the browser holds before its first page loads. */
async function keeps(page: Page, key: string, value: string): Promise<void> {
  await page.addInitScript(([name, text]) => {
    if (window === window.top && window.localStorage.getItem(name) === null) window.localStorage.setItem(name, text)
  }, [key, value] as const)
}

/** Notes, from before the page's first frame, whether the hint of an empty diagram was ever drawn. */
async function watchForHint(page: Page): Promise<() => Promise<boolean>> {
  await page.addInitScript((hint) => {
    if (window !== window.top) return
    const seen = (): void => {
      if (document.querySelector(hint)) document.documentElement.dataset.emptyWasDrawn = 'yes'
    }
    new MutationObserver(seen).observe(document, { childList: true, subtree: true })
  }, HINT)
  return () => page.evaluate(() => document.documentElement.dataset.emptyWasDrawn === 'yes')
}

/** The page at the bare address, as `start` opens it, once the scene can be driven. */
async function up(page: Page, address: string): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await appIsUp(page)
  await viewAtRest(page)
  return errors
}

const stageName = (page: Page): Promise<string> => page.evaluate(() => window.__app.useDoc.getState().doc.name as string)
const named = (page: Page): string | null => new URL(page.url()).searchParams.get('doc')
const list = (asked: readonly string[]): string[] => asked.filter((request) => request === 'GET /api/diagrams')
/** What was asked on the way to a drawing: other parts of the page ask for things of their own in between. */
const towardsDrawing = (asked: readonly string[]): string[] => asked.filter((request) => request === 'GET /api/health' || request.startsWith('GET /api/diagrams'))

test('a new browser opens the diagram of the workspace that was changed last, never the empty diagram first; its address names it, and a reload comes back to it', async ({ page, baseURL }, info) => {
  // By its name the newest stands in the middle of the server's list.
  const server = await behindServer(page, baseURL!, info.outputPath('workspace'), { alpha: 2, beta: 9, gamma: 5 })
  try {
    const emptyWasDrawn = await watchForHint(page)
    const errors = await up(page, server.address)
    expect(await stageName(page)).toBe('Diagram beta')
    expect(await nodeCount(page)).toBe(1)
    await expect(page.locator(NAME)).toHaveText('Diagram beta')
    await expect(page.locator(HINT)).toHaveCount(0)
    expect(await emptyWasDrawn()).toBe(false)
    expect(named(page)).toBe('beta')
    expect(towardsDrawing(server.asked).slice(0, 3)).toEqual(['GET /api/health', 'GET /api/diagrams', 'GET /api/diagrams/beta'])
    expect(await page.evaluate((key) => window.localStorage.getItem(key), DRAWING), 'the workspace’s diagram is not kept as the browser’s own').toBeNull()

    await page.reload()
    await appIsUp(page)
    await expect.poll(() => stageName(page)).toBe('Diagram beta')
    expect(named(page)).toBe('beta')
    expect(errors).toEqual([])
  } finally {
    await server.close()
  }
})

test('a new browser over a workspace that holds no diagram opens on the empty diagram, with its hint', async ({ page, baseURL }, info) => {
  const server = await behindServer(page, baseURL!, info.outputPath('workspace'), {})
  try {
    const errors = await up(page, server.address)
    expect(await stageName(page)).toBe(NEW_NAME)
    expect(await nodeCount(page)).toBe(0)
    await expect(page.locator(`${HINT} .so-hints__title`)).toHaveText('This diagram is empty')
    expect(named(page)).toBeNull()
    expect(list(server.asked)).toHaveLength(1)
    expect(errors).toEqual([])
  } finally {
    await server.close()
  }
})

test('a browser that keeps a drawing of its own opens that drawing and does not ask for the workspace’s list', async ({ page, baseURL }, info) => {
  const server = await behindServer(page, baseURL!, info.outputPath('workspace'), { alpha: 2, beta: 9 })
  try {
    await keeps(page, SHELL, 'lean')
    await keeps(page, DRAWING, myWork)
    const errors = await up(page, server.address)
    expect(await stageName(page)).toBe('My work')
    expect(named(page)).toBeNull()
    expect(server.asked).toContain('GET /api/health')
    expect(list(server.asked)).toEqual([])
    expect(await page.evaluate((key) => window.localStorage.getItem(key), DRAWING)).toBe(myWork)
    expect(errors).toEqual([])
  } finally {
    await server.close()
  }
})

test('a browser that keeps the simple UI and no drawing opens on the empty diagram, as it does with no workspace, and does not ask for the list', async ({ page, baseURL }, info) => {
  const server = await behindServer(page, baseURL!, info.outputPath('workspace'), { alpha: 2, beta: 9 })
  try {
    await keeps(page, SHELL, 'lean')
    const errors = await up(page, server.address)
    expect(await stageName(page)).toBe(NEW_NAME)
    expect(await nodeCount(page)).toBe(0)
    await expect(page.locator(HINT)).toBeVisible()
    expect(named(page)).toBeNull()
    expect(server.asked).toContain('GET /api/health')
    expect(list(server.asked)).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await server.close()
  }
})

/**
 * Holds back what the workspace hands out for the diagram `id` until the test lets it come, as a server that
 * is slow with one diagram does, and says whether the page ended that ask itself.
 */
async function heldBack(page: Page, id: string): Promise<{ comes: () => void; ended: () => boolean }> {
  let comes = (): void => undefined
  const until = new Promise<void>((resolve) => {
    comes = resolve
  })
  let ended = false
  page.on('requestfailed', (asked) => {
    if (new URL(asked.url()).pathname === `/api/diagrams/${id}`) ended = true
  })
  await page.route(`**/api/diagrams/${id}`, async (route) => {
    await until
    // An ask that the page ended meanwhile has nothing to go on with.
    await route.continue().catch(() => undefined)
  })
  return { comes, ended: () => ended }
}

const link = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { documentId, state } = window.__app.remote.useRemote.getState()
    return `${documentId} ${state}`
  })

test('a new browser that was drawn before its workspace handed the newest diagram out opens that diagram when it comes, while nothing was done to the empty page', async ({ page, baseURL }, info) => {
  const server = await behindServer(page, baseURL!, info.outputPath('workspace'), { alpha: 2, beta: 9 })
  try {
    const late = await heldBack(page, 'beta')
    const errors = await up(page, server.address)
    expect([await stageName(page), named(page), await link(page)]).toEqual([NEW_NAME, null, 'beta loading'])
    late.comes()
    await expect(page.locator(NAME)).toHaveText('Diagram beta')
    expect([await stageName(page), await nodeCount(page), named(page), await link(page)]).toEqual(['Diagram beta', 1, 'beta', 'beta saved'])
    expect(errors).toEqual([])
  } finally {
    await server.close()
  }
})

test('a new browser leaves its empty page to a shape that was drawn on it before its workspace handed the newest diagram out: that ask is ended, and nothing is opened when the workspace answers', async ({ page, baseURL }, info) => {
  const server = await behindServer(page, baseURL!, info.outputPath('workspace'), { alpha: 2, beta: 9 })
  try {
    const late = await heldBack(page, 'beta')
    const errors = await up(page, server.address)
    expect([await stageName(page), await link(page)]).toEqual([NEW_NAME, 'beta loading'])
    await page.evaluate(() => {
      const { doc, addNode } = window.__app.useDoc.getState()
      addNode({ layerId: doc.layers[0].id, label: 'Drawn meanwhile', x: 40, z: 40 })
    })
    await expect.poll(late.ended).toBe(true)
    expect([await link(page), named(page)]).toEqual(['null idle', null])
    late.comes()
    await viewAtRest(page)
    expect([await stageName(page), await nodeCount(page), named(page), await link(page)]).toEqual([NEW_NAME, 1, null, 'null idle'])
    expect(errors).toEqual([])
  } finally {
    await server.close()
  }
})
