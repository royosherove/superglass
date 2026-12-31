import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { appIsUp, chordOf, drag, nodePosition, savedToTheWorkspace, shapeOnPage, viewAtRest } from './helpers.ts'
import { appServer, behindOneAddress } from './serverBehindPage.ts'
import type { AppServer, Behind, RunningServer } from './serverBehindPage.ts'

/*
 * A DRAWING IS MADE ANEW WHILE A PAGE SHOWS IT (`POST /api/diagrams` with "replace"). The page stays with its
 * diagram, shows the new drawing, keeps its steps of Undo, and a change of the person's that was not saved yet is
 * on the new drawing where it has a place there, else one Undo away.
 *
 * A server of the app over a workspace of its own stands behind the page (e2e/serverBehindPage.ts).
 */

test.use({ viewport: { width: 1280, height: 720 } })

const DIAGRAM = '/api/diagrams/bakery'

const box = (id: string, label: string, x: number) => ({ op: 'addShape', kind: 'box', id, label, position: { x, z: 0 } })
const BAKERY = [box('oven', 'Oven', -200), box('shelf', 'Shelf', 200), { op: 'connect', from: 'oven', to: 'shelf' }]
const ANEW = [box('oven', 'Stone oven', -200), box('till', 'Till', 200), box('door', 'Door', 500)]

interface Drawing {
  nodes: Record<string, { label: string; position: { x: number; z: number } }>
}
interface Running extends RunningServer {
  workspace: { create: (input: Record<string, unknown>) => Promise<unknown>; get: (id: string) => Promise<{ document: Drawing }> }
}

let app: AppServer<Running>
let running: Running
let behind: Behind
let address: string

test.beforeAll(async () => {
  app = await appServer()
})

test.afterAll(() => app.close())

test.beforeEach(async ({ page, baseURL }, info) => {
  running = await app.start(info.outputPath('workspace'))
  await running.workspace.create({ name: 'Bakery', ops: BAKERY })
  behind = await behindOneAddress(page, running, baseURL!)
  address = `${behind.address}/?doc=bakery&mode=2d`
})

test.afterEach(() => behind.close())

/** Makes the drawing anew, as a command or a program does. */
async function madeAnew(ops: unknown[]): Promise<void> {
  const answer = await fetch(`${running.url}/api/diagrams`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Bakery', ops, replace: true }) })
  expect(answer.status).toBe(200)
}

async function opened(page: Page): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await appIsUp(page)
  await viewAtRest(page)
  expect(await onStage(page)).toEqual(['Oven', 'Shelf'])
  return errors
}

const onStage = (page: Page): Promise<string[]> => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string }>).map((node) => node.label).sort())
const inFile = async (): Promise<Drawing> => (await running.workspace.get('bakery')).document
const labelsInFile = async (): Promise<string[]> => Object.values((await inFile()).nodes).map((node) => node.label).sort()

/** The person drags a shape, and where it then stands. */
async function dragged(page: Page, shape: string, by: number): Promise<{ x: number; z: number }> {
  const from = await shapeOnPage(page, shape)
  await drag(page, from, { x: from.x, y: from.y + by })
  return nodePosition(page, shape)
}
const undo = async (page: Page): Promise<void> => page.keyboard.press((await chordOf(page, 'edit.undo')).replace('Mod', 'ControlOrMeta'))

/** Holds every save of the page until the test lets it go: a change that was made and is in no file yet. */
async function savesHeld(page: Page): Promise<() => void> {
  let go = (): void => {}
  const until = new Promise<void>((resolve) => (go = resolve))
  await page.route(
    (url) => url.pathname === DIAGRAM,
    async (route) => {
      if (route.request().method() === 'PUT') await until
      await route.continue()
    },
  )
  return go
}

test('a page goes over to a drawing that is made anew and keeps its steps of Undo, the workspace follows each', async ({ page }, info) => {
  const errors = await opened(page)
  const moved = await dragged(page, 'oven', 90)
  await expect.poll(async () => (await inFile()).nodes.oven.position).toEqual(moved)
  await page.screenshot({ path: info.outputPath('before.png') })

  await madeAnew(ANEW)
  await expect.poll(() => onStage(page)).toEqual(['Door', 'Stone oven', 'Till'])
  await savedToTheWorkspace(page)
  await viewAtRest(page)
  await page.screenshot({ path: info.outputPath('after.png') })

  await undo(page)
  await expect.poll(() => onStage(page)).toEqual(['Oven', 'Shelf'])
  expect(await nodePosition(page, 'oven')).toEqual(moved)
  await expect.poll(labelsInFile).toEqual(['Oven', 'Shelf'])
  await undo(page)
  await expect.poll(() => nodePosition(page, 'oven')).toEqual({ x: -200, z: 0 })
  await expect.poll(async () => (await inFile()).nodes.oven.position).toEqual({ x: -200, z: 0 })
  expect(errors).toEqual([])
})

test('a change that was not saved yet is on the drawing that is made anew, and is saved with it', async ({ page }) => {
  const errors = await opened(page)
  const go = await savesHeld(page)
  const moved = await dragged(page, 'oven', 90)
  await madeAnew(ANEW)
  go()
  await expect.poll(() => onStage(page)).toEqual(['Door', 'Stone oven', 'Till'])
  await expect.poll(() => nodePosition(page, 'oven')).toEqual(moved)
  await expect.poll(async () => (await inFile()).nodes.oven).toMatchObject({ label: 'Stone oven', position: moved })
  await savedToTheWorkspace(page)
  expect(errors).toEqual([])
})

test('a change that was not saved yet to a shape that the drawing made anew has not is brought back by Undo', async ({ page }) => {
  const errors = await opened(page)
  const go = await savesHeld(page)
  const moved = await dragged(page, 'shelf', 90)
  await madeAnew(ANEW)
  go()
  await expect.poll(() => onStage(page)).toEqual(['Door', 'Stone oven', 'Till'])
  await undo(page)
  await expect.poll(() => onStage(page)).toEqual(['Oven', 'Shelf'])
  expect(await nodePosition(page, 'shelf')).toEqual(moved)
  await expect.poll(async () => (await inFile()).nodes.shelf?.position).toEqual(moved)
  expect(errors).toEqual([])
})
