import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { mkdir, readFile } from 'node:fs/promises'
import { createServer as createFront, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import type { ViteDevServer } from 'vite'
import { madeTtf } from '../src/files/testing/fontMade.ts'
import { appIsUp, pictureAtRest, servedByTheServer, viewAtRest } from './helpers.ts'

/**
 * The words of a drawing in the font of its brand, in 2D and in 3D and while a name is typed; the usual font where the
 * file is gone; and no question for a font where a brand has none.
 *
 * A server of the app over a workspace of its own, with no agents, on a free port of 127.0.0.1; the page and the
 * server stand behind one address, as in e2e/brand-by-hand.spec.ts.
 */

test.use({ viewport: { width: 1280, height: 800 } })

/** Where a run keeps its pictures, when it is asked for them, and the regular and the bold file of a font to take them in. */
const SHOTS = process.env.BRAND_FONT_SHOTS
const FILES = process.env.BRAND_FONT_FILES?.split(',')
const ROOT = fileURLToPath(new URL('..', import.meta.url))

const at = (x: number, z: number) => ({ position: { x, z } })
const BAKERY = [
  { op: 'setSettings', background: '#f7f1e5' },
  { op: 'addShape', id: 'oven', kind: 'box', label: 'Bread oven', ...at(-260, 0) },
  { op: 'addShape', id: 'till', kind: 'roundedBox', label: 'Till and tea counter', ...at(0, 0) },
  { op: 'addShape', id: 'flour', concept: 'database', label: 'Flour store', ...at(260, 0) },
  { op: 'addShape', id: 'note', kind: 'text', label: 'Open from six', ...at(-260, 190) },
  { op: 'addShape', id: 'cafe', kind: 'box', label: 'Café Żółw', style: { bold: false }, ...at(0, 190) },
  { op: 'addShape', id: 'code', kind: 'box', label: 'bake --now', style: { font: 'mono' }, ...at(260, 190) },
  { op: 'connect', id: 'loaves', from: 'oven', to: 'till', label: 'warm loaves' },
  { op: 'connect', id: 'orders', from: 'till', to: 'flour', label: 'asks for more' },
]
const CRUMB = { format: 'superglass-brand', version: 1, name: 'Crumb & Kettle', shapes: [{ where: {}, style: { fill: '#4a1d3f', textColor: 'white' } }], connectors: { color: '#4a1d3f' } }

interface Running {
  url: string
  workspace: { create: (input: Record<string, unknown>) => Promise<unknown> }
  close: () => Promise<void>
}

let vite: ViteDevServer
let startServer: (options: Record<string, unknown>) => Promise<Running>
let running: Running
let front: ReturnType<typeof createFront>
let home: string

test.beforeAll(async () => {
  vite = await createServer({ root: ROOT, configFile: path.join(ROOT, 'vite.config.ts'), cacheDir: test.info().outputPath('vite'), logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } })
  ;({ startServer } = (await vite.ssrLoadModule('/server/app.ts')) as { startServer: typeof startServer })
})
test.afterAll(() => vite.close())

test.beforeEach(async ({ page, baseURL }, info) => {
  await mkdir(info.outputPath('workspace'))
  running = await startServer({ dir: info.outputPath('workspace'), port: 0, host: '127.0.0.1', watch: false, agents: false })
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
  home = `http://127.0.0.1:${(front.address() as AddressInfo).port}`
  await servedByTheServer(page)
})
test.afterEach(async () => {
  front.closeAllConnections()
  await new Promise((resolve) => front.close(resolve))
  await running.close()
})

/** Every font that the page asked the server for, with what it was answered. */
function fontsAsked(page: Page): number[] {
  const asked: number[] = []
  page.on('response', (answer) => {
    if (new URL(answer.url()).pathname.startsWith('/api/fonts/')) asked.push(answer.status())
  })
  return asked
}
async function keep(): Promise<void> {
  const kept = await fetch(`${running.url}/api/brands/crumb`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(CRUMB) })
  expect(kept.ok, await kept.clone().text()).toBe(true)
}
/** The made font: a box for every letter, wide in the regular cut and wider in the bold one. */
const fontFile = async (cut: number): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(FILES ? await readFile(FILES[cut]) : madeTtf({ width: () => 560 + cut * 60, characters: Array.from({ length: 0x17e - 0x20 }, (_, n) => n + 0x20) }))
async function give(cut: number): Promise<void> {
  const given = await fetch(`${running.url}/api/brands/crumb/font?cut=${cut ? 'bold' : 'regular'}`, { method: 'PUT', body: await fontFile(cut) })
  expect(given.ok, await given.clone().text()).toBe(true)
}
async function opened(page: Page, diagram: string, theme = 'light', mode = '2d'): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${home}/?doc=${diagram}&mode=${mode}&theme=${theme}`)
  await appIsUp(page)
  await viewAtRest(page)
  return errors
}
async function shot(page: Page, name: string): Promise<void> {
  await pictureAtRest(page)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
}
/** The faces that the page was given for a brand, as the browser lists them. */
const faces = (page: Page): Promise<string[]> => page.evaluate(() => [...document.fonts].filter(({ family }) => family.includes('brand-')).map(({ status, weight }) => `${weight} ${status}`))

test('the words of a drawing are drawn in the font of its brand, in 2D, in 3D and while a name is typed', async ({ page }) => {
  await keep()
  await give(0)
  await give(1)
  await running.workspace.create({ name: 'Bakery', ops: [...BAKERY, { op: 'setSettings', brand: 'crumb' }] })
  const asked = fontsAsked(page)
  const errors = await opened(page, 'bakery')
  await expect.poll(() => faces(page)).toEqual(['1 599 loaded', '600 1000 loaded'])
  expect(asked).toEqual([200, 200])
  await shot(page, 'light-2d')

  await page.evaluate(() => window.__app.useUI.getState().setEditing({ type: 'node', id: 'oven' }))
  const field = page.locator('[data-testid="label-editor"] textarea')
  await expect(field).toBeFocused()
  expect(await field.evaluate((one) => getComputedStyle(one).fontFamily)).toMatch(/^"?brand-[0-9a-f]{64}-[0-9a-f]{64}"?, /)
  await page.keyboard.type('Bread and bun oven')
  await shot(page, 'light-typed')
  await page.keyboard.press('Escape')

  for (const [theme, mode] of [['light', '3d'], ['dark', '2d'], ['dark', '3d']]) {
    errors.push(...(await opened(page, 'bakery', theme, mode)))
    await expect.poll(() => faces(page)).toHaveLength(2)
    await shot(page, `${theme}-${mode}`)
  }
  expect(errors).toEqual([])
})

test('where the file is gone the usual font is drawn and the page says so once', async ({ page }) => {
  await keep()
  await give(0)
  await running.workspace.create({ name: 'Bakery', ops: [...BAKERY, { op: 'setSettings', brand: 'crumb' }] })
  expect((await fetch(`${running.url}/api/brands/crumb`, { method: 'DELETE' })).ok).toBe(true)
  const asked = fontsAsked(page)
  const errors = await opened(page, 'bakery')
  await expect(page.getByText('of this brand is not on this computer. Its words are drawn in the usual font.').first()).toBeVisible()
  await shot(page, 'gone-2d')
  expect(asked).toEqual([404])
  expect(await faces(page)).toEqual([])
  expect(errors).toEqual([])
})

test('a drawing that counts on a letter that the font lacks is drawn in the usual font, and no other address is asked', async ({ page }) => {
  await keep()
  await give(0)
  await running.workspace.create({ name: 'Bakery', ops: [...BAKERY, { op: 'updateShape', shape: 'oven', label: 'Oven → till' }, { op: 'setSettings', brand: 'crumb' }] })
  const { document } = (await (await fetch(`${running.url}/api/diagrams/bakery`)).json()) as { document: { settings: { brand: { font: { cuts: { regular: { widths: unknown[] } } } } } } }
  document.settings.brand.font.cuts.regular.widths.push([0x2190, [500, 500, 500, 500]])
  const put = await fetch(`${running.url}/api/diagrams/bakery`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ document }) })
  expect(put.ok, await put.clone().text()).toBe(true)
  const elsewhere: string[] = []
  page.on('request', (one) => {
    const { protocol, hostname } = new URL(one.url())
    if (protocol.startsWith('http') && hostname !== '127.0.0.1') elsewhere.push(hostname)
  })
  const errors = await opened(page, 'bakery', 'light', '3d')
  await expect(page.getByText('does not have the letters that the drawing says').first()).toBeVisible()
  await shot(page, 'claims-3d')
  expect([errors, elsewhere]).toEqual([[], []])
})

test('a drawing whose brand has no font asks for none', async ({ page }) => {
  await keep()
  await running.workspace.create({ name: 'Bakery', ops: [...BAKERY, { op: 'setSettings', brand: 'crumb' }] })
  const asked = fontsAsked(page)
  const errors = await opened(page, 'bakery')
  await shot(page, 'none-2d')
  await opened(page, 'bakery', 'light', '3d')
  await shot(page, 'none-3d')
  expect(asked).toEqual([])
  expect(await faces(page)).toEqual([])
  expect(errors).toEqual([])
})
