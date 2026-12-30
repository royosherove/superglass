import { expect, test } from '@playwright/test'
import type { Download, Page } from '@playwright/test'
import JSZip from 'jszip'
import { readFileSync } from 'node:fs'
import { createServer as createFront, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import type { ViteDevServer } from 'vite'
import { appIsUp, servedByTheServer } from './helpers.ts'

/*
 * THE DIAGRAMS OF A WORKSPACE ARE EXPORTED TOGETHER BY HAND: File, Export as, Several diagrams. One page with all of
 * them live, a picture of each, and one picture of all, each read as the file that the browser saves.
 *
 * A server of the app over a workspace of its own, with no agents, on a free port of 127.0.0.1; the page and the
 * server stand behind one address, as in e2e/start-opens.spec.ts. The server draws with the page under test, so no
 * built app is needed.
 */

test.use({ viewport: { width: 1280, height: 720 } })
test.setTimeout(240_000)

const ROOT = fileURLToPath(new URL('..', import.meta.url))

const box = (id: string, label: string, x: number) => ({ op: 'addShape', kind: 'box', id, label, position: { x, z: 0 } })
const TOWN = [
  { id: 'bakery', name: 'Bakery', ops: [box('oven', 'Oven', -200), box('shelf', 'Shelf', 200), { op: 'connect', from: 'oven', to: 'shelf' }, { op: 'createSubDiagram', shape: 'oven', id: 'g1', name: 'Inside the oven' }, { ...box('fire', 'Fire', 0), diagram: 'g1' }] },
  { id: 'bike-shop', name: 'Bike shop', ops: [box('stand', 'Stand', 0)] },
  { id: 'mill', name: 'Mill', ops: [box('wheel', 'Wheel', -150), box('stone', 'Stone', 150)] },
]

interface Running {
  url: string
  workspace: { create: (input: Record<string, unknown>) => Promise<unknown> }
  exporter: object
  close: () => Promise<void>
}

let vite: ViteDevServer
let startServer: (options: Record<string, unknown>) => Promise<Running>
let running: Running
let front: ReturnType<typeof createFront>

test.beforeAll(async () => {
  vite = await createServer({ root: ROOT, configFile: path.join(ROOT, 'vite.config.ts'), cacheDir: test.info().outputPath('vite'), logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } })
  ;({ startServer } = (await vite.ssrLoadModule('/server/app.ts')) as { startServer: typeof startServer })
})

test.afterAll(() => vite.close())

test.beforeEach(async ({ page, baseURL }, info) => {
  running = await startServer({ dir: info.outputPath('workspace'), port: 0, host: '127.0.0.1', watch: false, agents: false })
  Object.assign(running.exporter, { appUrl: () => baseURL })
  for (const drawing of TOWN) await running.workspace.create(drawing)
  front = createFront((asks, answers) => {
    const to = new URL(asks.url ?? '/', asks.url?.startsWith('/api/') ? running.url : baseURL)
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
  await page.goto(`http://127.0.0.1:${(front.address() as AddressInfo).port}/?doc=mill&mode=2d`)
  await appIsUp(page)
})

test.afterEach(async () => {
  front.closeAllConnections()
  await new Promise((resolve) => front.close(resolve))
  await running.close()
})

const windowOf = (page: Page) => page.getByRole('dialog', { name: 'Export several diagrams' })

/** By the rows of the menus, as a person who looks for it opens it. */
async function openWindow(page: Page): Promise<void> {
  await page.locator('.lean-top__menu button').click()
  for (const name of ['File', 'Export as', 'Several diagrams…']) await page.getByRole('menuitem', { name, exact: true }).click()
  await expect(windowOf(page).getByRole('option')).toHaveCount(TOWN.length)
}

/** Presses Export, waits for the one file, and sees the window close with its line. */
async function exported(page: Page): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }) as Promise<Download>, windowOf(page).getByRole('button', { name: 'Export' }).click()])
  await expect(windowOf(page)).toBeHidden()
  return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) }
}

/** The size that a PNG says of itself. */
const sizeOf = (png: Uint8Array): number[] => {
  const bytes = Buffer.from(png)
  expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG')
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
}

test('three diagrams of the workspace are exported as one page, as a picture of each, and as one picture of all', async ({ page }) => {
  await openWindow(page)
  const live = await exported(page)
  const html = live.bytes.toString('utf8')
  expect([live.name, html.match(/(?<=<h2>)[^<]+/g), html.match(/<script /g)?.length]).toEqual(['diagrams.html', ['Bakery', 'Bike shop', 'Mill'], 1])
  await expect(page.getByText('Saved diagrams.html with 3 diagrams.')).toBeVisible()

  await openWindow(page)
  await windowOf(page).getByRole('radio', { name: 'A picture of each' }).click()
  await windowOf(page).getByText('Also 1 diagram inside their shapes').click()
  await expect(windowOf(page)).toContainText('Makes 4 pictures.')
  const each = await exported(page)
  const zip = await JSZip.loadAsync(each.bytes)
  expect([each.name, Object.keys(zip.files)]).toEqual(['pictures.zip', ['bakery.png', 'bakery--g1-inside-the-oven.png', 'bike-shop.png', 'mill.png']])
  for (const file of Object.values(zip.files)) expect(sizeOf(await file.async('uint8array'))).toEqual([1600, 1000])

  await openWindow(page)
  await windowOf(page).getByRole('radio', { name: 'One picture of all' }).click()
  const all = await exported(page)
  expect([all.name, sizeOf(all.bytes)[0]]).toEqual(['sheet.png', 2400])
})

test('Stop keeps what is made, and the window says so', async ({ page }) => {
  // The third picture waits until the stop: the two before it are made by then.
  let third: () => void = () => {}
  const asked = new Promise<void>((resolve) => (third = resolve))
  await page.route('**/api/diagrams/mill/export', () => third())
  await openWindow(page)
  await windowOf(page).getByRole('radio', { name: 'A picture of each' }).click()
  const arrives = page.waitForEvent('download', { timeout: 180_000 })
  // Pressed twice: the second press stops nothing.
  await windowOf(page).getByRole('button', { name: 'Export' }).dblclick()
  await asked
  await expect(windowOf(page)).toContainText('3 of 3: Mill', { timeout: 60_000 })
  await expect.poll(() => windowOf(page).getByRole('progressbar').getAttribute('aria-valuenow'), { timeout: 60_000 }).not.toBe('0')
  await page.keyboard.press('Escape')
  const kept = await arrives
  await expect(windowOf(page).getByRole('status').last()).toContainText(/Stopped\. Saved (pictures\.zip|bakery\.png|bike-shop\.png) with [12] of 3 diagrams\./)
  expect(kept.suggestedFilename()).toMatch(/\.(zip|png)$/)
})
