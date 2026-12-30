import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createServer as createFront, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import type { ViteDevServer } from 'vite'
import { MAKE } from '../src/ui/brandMake/brandMakeWords.ts'
import { appIsUp, chordOf, pictureAtRest, servedByTheServer, viewAtRest } from './helpers.ts'

/**
 * A brand by hand: it is made of one drawing in a window that says what it takes, laid on a second drawing by the
 * row "Brand" of the settings, and taken back by one step of Undo.
 *
 * A server of the app over a workspace of its own, with no agents, on a free port of 127.0.0.1; the page and the
 * server stand behind one address, as in e2e/start-opens.spec.ts.
 */

test.use({ viewport: { width: 1280, height: 800 } })

/** Where a run keeps its pictures, when it is asked for them. */
const SHOTS = process.env.BRAND_BY_HAND_SHOTS
const ROOT = fileURLToPath(new URL('..', import.meta.url))

const PLUM = '#4a1d3f'
const RUST = '#b5482a'
const LOGO = `<svg viewBox="0 0 160 100"><rect x="0" y="0" width="160" height="100" rx="14" fill="${PLUM}"/><path d="M30 70 a50 40 0 0 1 100 0 z" fill="#f2c879"/><path d="M58 42 l10 22 M80 34 l6 28 M102 42 l-6 22" stroke="${RUST}" stroke-width="6" fill="none"/></svg>`
const at = (x: number, z: number) => ({ position: { x, z } })
const STYLED = [
  { op: 'setSettings', background: '#f7f1e5' },
  { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven', style: { fill: PLUM }, ...at(-240, 0) },
  { op: 'addShape', id: 'till', kind: 'box', label: 'Till', style: { fill: PLUM }, ...at(0, 0) },
  { op: 'addShape', id: 'flour', concept: 'database', label: 'Flour store', style: { fill: RUST }, ...at(240, 0) },
  { op: 'addShape', id: 'sign', label: 'Our sign', artSvg: LOGO, ...at(0, 260) },
  { op: 'connect', from: 'oven', to: 'till', style: { color: PLUM } },
  { op: 'connect', from: 'till', to: 'flour', style: { color: PLUM } },
]
const USUAL = [
  { op: 'addShape', id: 'van', kind: 'box', label: 'Van', ...at(-240, 0) },
  { op: 'addShape', id: 'rack', kind: 'box', label: 'Bread rack', ...at(0, 0) },
  { op: 'addShape', id: 'list', concept: 'database', label: 'Round list', ...at(240, 0) },
  { op: 'addShape', id: 'cafe', kind: 'box', label: 'Corner cafe', style: { fill: '#2e7d5b' }, ...at(0, 220) },
  { op: 'connect', from: 'van', to: 'rack' },
  { op: 'connect', from: 'rack', to: 'list' },
]
const SPOKE = { format: 'superglass-brand', version: 1, name: 'Spoke & Wheel', shapes: [{ where: { kind: 'box' }, style: { fill: '#1f6f78' } }] }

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
  vite = await createServer({ root: ROOT, configFile: path.join(ROOT, 'vite.config.ts'), cacheDir: test.info().outputPath('vite'), logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } })
  ;({ startServer } = (await vite.ssrLoadModule('/server/app.ts')) as { startServer: typeof startServer })
})
test.afterAll(() => vite.close())

test.beforeEach(async ({ page, baseURL }, info) => {
  running = await startServer({ dir: info.outputPath('workspace'), port: 0, host: '127.0.0.1', watch: false, agents: false })
  await running.workspace.create({ name: 'Orders', ops: STYLED })
  await running.workspace.create({ name: 'Deliveries', ops: USUAL })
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

async function opened(page: Page, diagram: string, theme = 'light', mode = '2d'): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${home}/?doc=${diagram}&mode=${mode}&theme=${theme}`)
  await appIsUp(page)
  await viewAtRest(page)
  return errors
}
const fills = (page: Page): Promise<Record<string, string>> => page.evaluate(() => Object.fromEntries(Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { id: string; style: { fill: string } }>).map(({ id, style }) => [id, style.fill])))
const steps = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().past.length as number)
const row = (page: Page) => page.getByRole('combobox', { name: /^Brand\b/ })
async function command(page: Page, id: string, words: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(words)
  await page.locator(`.palette__row[data-command="${id}"]`).click()
}
const keep = (id: string, brand: unknown): Promise<Response> => fetch(`${running.url}/api/brands/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(brand) })
async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return
  await pictureAtRest(page)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

test('a brand is made of one drawing, laid on another by the row “Brand”, and taken back by one step of Undo', async ({ page }) => {
  expect((await keep('spoke', SPOKE)).ok).toBe(true)
  const errors = await opened(page, 'orders')
  await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: ['sign'], edgeIds: [] }))
  await command(page, 'brand.make', 'make a brand')
  const window_ = page.getByRole('dialog')
  await window_.getByRole('textbox').fill('Crumb & Kettle')
  await window_.getByRole('checkbox').check()
  await expect(window_).toContainText(PLUM)
  await shot(page, 'make')
  await window_.getByRole('button', { name: MAKE }).click()
  await expect(window_).toBeHidden()

  errors.push(...(await opened(page, 'deliveries')))
  const [before, stood] = [await fills(page), await steps(page)]
  await shot(page, 'before')
  await page.getByRole('button', { name: 'More', exact: true }).first().click()
  await page.getByRole('menuitemcheckbox', { name: /^Properties/ }).or(page.getByRole('menuitem', { name: /^Properties/ })).click()
  await row(page).click()
  await expect(page.getByRole('option')).toHaveText(['None', 'Crumb & Kettle', 'Spoke & Wheel'])
  await shot(page, 'row-open')
  await page.getByRole('option', { name: 'Crumb & Kettle' }).click()
  await expect.poll(async () => (await fills(page)).van).toBe(PLUM)
  expect(await fills(page)).toEqual({ van: PLUM, rack: PLUM, list: RUST, cafe: '#2e7d5b' })
  expect(await steps(page)).toBe(stood + 1)
  await expect(page.getByText('1 shape keeps the look chosen for it.').first()).toBeVisible()
  await shot(page, 'after')

  await page.keyboard.press((await chordOf(page, 'edit.undo')).replace('Mod', 'ControlOrMeta'))
  await expect.poll(() => fills(page)).toEqual(before)
  expect(errors).toEqual([])
})

for (const theme of ['light', 'dark'])
  test(`the logo of the brand comes onto the drawing from the list of commands (${theme})`, async ({ page }) => {
    expect((await keep('crumb', { from: 'orders', name: 'Crumb & Kettle', logo: LOGO })).ok).toBe(true)
    const errors = await opened(page, 'deliveries', theme)
    await command(page, 'brand.lay.crumb', 'brand crumb')
    await expect.poll(async () => (await fills(page)).van).toBe(PLUM)
    await command(page, 'insert.brandLogo', 'brand logo')
    await expect.poll(async () => Object.keys(await fills(page)).length).toBe(5)
    await viewAtRest(page)
    await shot(page, `logo-flat-${theme}`)
    if (SHOTS) {
      await page.evaluate(() => window.__app.runCommand('view.3d'))
      await viewAtRest(page)
      await shot(page, `logo-3d-${theme}`)
    }
    expect(errors).toEqual([])
  })
