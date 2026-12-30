import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createServer as createFront, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import type { ViteDevServer } from 'vite'
import { appIsUp, chordOf, nodePosition, savedToTheWorkspace, servedByTheServer, shapeOnPage, viewAtRest } from './helpers.ts'
import { openUnder, shapeMenu } from './shape-menu.ts'

/*
 * A copy of a diagram that follows its original by itself, by hand: the tick in the window of the copy, the change that
 * comes once the original has stood still, a drag that goes on while it comes, and one Undo that takes it back.
 *
 * A server of the app over a workspace of its own, with no agents, on a free port of 127.0.0.1; the page and the
 * server stand behind one address, as in e2e/replaced-while-open.spec.ts.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const TICK = 'Keep it up to date by itself from now on'

const box = (id: string, label: string, x: number) => ({ op: 'addShape', kind: 'box', id, label, position: { x, z: 0 } })

interface Drawing {
  nodes: Record<string, { label: string; position: { x: number; z: number }; explodesTo?: string }>
  diagrams?: Record<string, { copyLive?: boolean; nodes: Drawing['nodes'] }>
}
interface Running {
  url: string
  workspace: { create: (input: Record<string, unknown>) => Promise<unknown>; get: (id: string) => Promise<{ document: Drawing }> }
  close: () => Promise<void>
}

let vite: ViteDevServer
let startServer: (options: Record<string, unknown>) => Promise<Running>
let running: Running
let front: ReturnType<typeof createFront>
let address: string

test.beforeAll(async () => {
  vite = await createServer({ root: ROOT, configFile: path.join(ROOT, 'vite.config.ts'), cacheDir: test.info().outputPath('vite'), logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } })
  ;({ startServer } = (await vite.ssrLoadModule('/server/app.ts')) as { startServer: typeof startServer })
})

test.afterAll(() => vite.close())

test.beforeEach(async ({ page, baseURL }, info) => {
  running = await startServer({ dir: info.outputPath('workspace'), port: 0, host: '127.0.0.1', watch: true, agents: false })
  await running.workspace.create({ name: 'Bakery', ops: [box('oven', 'Oven', -200), box('counter', 'Counter', 200)] })
  await running.workspace.create({ name: 'Town', ops: [box('bread', 'Bread', -200), box('milk', 'Milk', 200)] })
  await change('town', [{ op: 'insertDiagram', from: 'bakery', shape: 'bread' }])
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
  address = `http://127.0.0.1:${(front.address() as AddressInfo).port}/?doc=town&mode=2d`
  await servedByTheServer(page)
})

test.afterEach(async () => {
  front.closeAllConnections()
  await new Promise((resolve) => front.close(resolve))
  await running.close()
})

/** Changes a diagram of the workspace, as a command or a program does. */
async function change(id: string, ops: unknown[]): Promise<void> {
  const answer = await fetch(`${running.url}/api/diagrams/${id}/ops`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ops }) })
  expect(answer.status).toBe(200)
}

const insideOf = ({ nodes, diagrams }: Drawing) => diagrams?.[nodes.bread.explodesTo ?? '']
const labels = (doc: Drawing): string[] => Object.values(insideOf(doc)?.nodes ?? {}).map(({ label }) => label).sort()
const onStage = async (page: Page): Promise<string[]> => labels(await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as never))
const inFile = async (): Promise<Drawing> => (await running.workspace.get('town')).document

/** The window of the copy, by the menu of its shape. */
async function windowOfTheCopy(page: Page) {
  const at = await shapeOnPage(page, 'bread')
  await page.mouse.click(at.x, at.y, { button: 'right' })
  await expect(shapeMenu(page)).toBeVisible()
  await (await openUnder(page, 'More')).getByRole('menuitem', { name: 'Bring the copy up to date…' }).click()
  const look = page.getByRole('dialog')
  await expect(look.getByRole('checkbox', { name: TICK })).toBeVisible()
  return look
}

test('a ticked copy takes what its original gets, a drag in hand goes on meanwhile, one Undo takes each back, and the tick turns it off', async ({ page }, info) => {
  test.slow()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await appIsUp(page)
  await viewAtRest(page)

  const look = await windowOfTheCopy(page)
  const tick = look.getByRole('checkbox', { name: TICK })
  await expect(tick).not.toBeChecked()
  await expect(look.getByRole('button', { name: 'Follow the original' })).toHaveCount(0)
  await tick.check()
  await page.screenshot({ path: info.outputPath('window.png') })
  await look.getByRole('button', { name: 'Follow the original' }).click()
  await expect(look).toBeHidden()
  await expect(page.getByText('The copy follows “Bakery” from now on.')).toBeVisible()
  await expect.poll(async () => insideOf(await inFile())?.copyLive).toBe(true)
  await savedToTheWorkspace(page)

  // The person has a shape in hand when the original changes, and still has it when the copy follows.
  const stood = await nodePosition(page, 'milk')
  const at = await shapeOnPage(page, 'milk')
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(at.x, at.y + 40, { steps: 4 })
  await change('bakery', [box('till', 'Till', 500)])
  await expect.poll(async () => labels(await inFile()), { timeout: 30_000 }).toEqual(['Counter', 'Oven', 'Till'])
  await page.mouse.move(at.x, at.y + 90, { steps: 4 })
  expect(await page.evaluate(() => window.__app.useDoc.getState().inGesture())).toBe(true)
  await page.mouse.up()
  await expect.poll(() => onStage(page)).toEqual(['Counter', 'Oven', 'Till'])
  const moved = await nodePosition(page, 'milk')
  expect(moved.z).toBeGreaterThan(stood.z)
  await expect.poll(async () => (await inFile()).nodes.milk.position).toEqual(moved)
  await expect.poll(async () => labels(await inFile())).toEqual(['Counter', 'Oven', 'Till'])
  await savedToTheWorkspace(page)
  await viewAtRest(page)
  await page.screenshot({ path: info.outputPath('followed.png') })

  const undo = (await chordOf(page, 'edit.undo')).replace('Mod', 'ControlOrMeta')
  await page.keyboard.press(undo)
  await page.keyboard.press(undo)
  await expect.poll(() => onStage(page)).toEqual(['Counter', 'Oven'])
  expect(await nodePosition(page, 'milk')).toEqual(stood)
  await expect.poll(async () => labels(await inFile())).toEqual(['Counter', 'Oven'])
  await savedToTheWorkspace(page)
  await viewAtRest(page)

  const again = await windowOfTheCopy(page)
  await expect(again.getByRole('checkbox', { name: TICK })).toBeChecked()
  await again.getByRole('checkbox', { name: TICK }).uncheck()
  await again.getByRole('button', { name: 'Stop following' }).click()
  await expect(again).toBeHidden()
  await expect.poll(async () => insideOf(await inFile())?.copyLive).toBeUndefined()
  expect(await onStage(page)).toEqual(['Counter', 'Oven'])
  expect(errors).toEqual([])
})
