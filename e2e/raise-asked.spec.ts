import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { openApp, savedToTheWorkspace } from './helpers.ts'

/*
 * A program of the person raises a layer on their page to look under it, lets it down and puts all layers back:
 * the view action "raiseLayer".
 *
 * No server of the app runs. The workspace is stood in by the page's own routes, as e2e/speed-asked.spec.ts
 * stands one in: a list of actions is written into the next answer of the stream of its diagram, as the server
 * sends one, and what the page says of it is read from its report.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** What the page says of a list that found the person's own window standing as it arrived. */
const IN_A_DIALOG = "dropped: the hand was busy. The person's hand was busy (in a dialog): nothing was changed. Try again."
const SPREAD = 240

/** The workspace: one diagram, every save taken, and the lists of actions that a caller sends to its page. */
async function workspaceOf(page: Page, place: string, document: object) {
  const file = { doc: document, revision: 1 }
  let unsaid: string[] = []
  const did = new Map<number, string[]>()
  let requests = 0
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      if (path === '/api/health') return route.fulfill({ json: { name: TECH.healthName.written } })
      if (path === '/api/events') return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ api: 1 })}\n\n` })
      const [, written, rest] = /^\/api\/diagrams\/([^/]+)(\/.*)?$/.exec(path) ?? []
      if (written === undefined || decodeURIComponent(written) !== place || (rest !== undefined && rest !== '/ui' && rest !== '/events')) return route.fulfill({ status: 404, json: { error: 'Not here.' } })
      if (rest === '/ui') {
        const report = JSON.parse(request.postData() ?? '{}') as { request?: number; did?: string[] }
        if (typeof report.request === 'number' && Array.isArray(report.did)) did.set(report.request, report.did)
        return route.fulfill({ json: {} })
      }
      if (rest === '/events') {
        const lists = unsaid
        unsaid = []
        return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ id: place, revision: file.revision })}\n\n${lists.join('')}` })
      }
      if (request.method() === 'GET') return route.fulfill({ json: { document: file.doc, revision: file.revision } })
      file.doc = JSON.parse(request.postData() ?? '') as object
      file.revision += 1
      return route.fulfill({ json: { revision: file.revision, warnings: [], changed: true } })
    },
  )
  return {
    /** Sends the page one list of actions, and answers with what the page says of each. */
    async sends(...actions: object[]): Promise<string[]> {
      const request = ++requests
      unsaid.push(`event: ui\ndata: ${JSON.stringify({ id: place, actions, by: 'mcp', revision: file.revision, request })}\n\n`)
      await expect.poll(() => did.get(request), { timeout: 30_000 }).toBeDefined()
      return did.get(request)!
    },
  }
}

/** The app in the 3D view on a drawing of the workspace: a mill of three layers, bottom to top Cellar, Shop floor and Loft, with shapes on each. */
async function mill(page: Page) {
  await openApp(page, 'sample=tiny&mode=3d')
  const drawing = (await page.evaluate((spread) => {
    const doc = JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as { name: string; layers: Array<{ id: string; name: string }>; groundLayerId: string; nodes: Record<string, { layerId: string }>; settings: { layerSpacing: number } }
    const [first] = doc.layers
    const storeys = [['cellar', 'Cellar'], ['floor', 'Shop floor'], ['loft', 'Loft']]
    doc.name = 'Mill'
    doc.layers = storeys.map(([id, name]) => ({ ...first, id, name }))
    doc.groundLayerId = 'cellar'
    doc.settings.layerSpacing = spread
    Object.values(doc.nodes).forEach((shape, at) => void (shape.layerId = storeys[at % storeys.length][0]))
    return doc as never
  }, SPREAD)) as object
  const workspace = await workspaceOf(page, 'mill', drawing)
  const errors = await openApp(page, 'doc=mill&mode=3d&theme=dark')
  await expect(() => savedToTheWorkspace(page)).toPass({ timeout: 60_000 })
  return { workspace, errors }
}

const raised = (page: Page): Promise<Record<string, number>> => page.evaluate(() => ({ ...window.__app.useDoc.getState().layerGaps() }) as Record<string, number>)
/** What a way of looking leaves alone: the steps of Undo and whether the drawing has unsaved changes. */
const written = (page: Page): Promise<[number, boolean]> => page.evaluate(() => [window.__app.useDoc.getState().past.length, window.__app.useDoc.getState().dirty] as [number, boolean])

test('a raise asked twice of a page in the 3D view: the status bar says the layer raised with its number, the answer says the same, and putAllBack ends it', async ({ page }, info) => {
  // The app is loaded twice here: on an example, and on the workspace's diagram.
  test.slow()
  const { workspace, errors } = await mill(page)
  const before = await written(page)
  const said = page.locator('.chrome-status__raised')
  await expect(said).toHaveCount(0)
  expect(await workspace.sends({ type: 'raiseLayer', do: 'raise', layer: 'floor' })).toEqual([`done; Shop floor raised ${SPREAD}`])
  await expect(said).toHaveText(`Shop floor raised ${SPREAD}`)
  expect(await workspace.sends({ type: 'raiseLayer', do: 'raise', layer: 'floor' })).toEqual([`done; Shop floor raised ${2 * SPREAD}`])
  await expect(said).toHaveText(`Shop floor raised ${2 * SPREAD}`)
  expect(await raised(page)).toEqual({ floor: 2 * SPREAD })
  // The button that puts all layers back stands whole inside the stage.
  const button = page.locator('.layers-hidden').getByRole('button')
  await expect(button).toBeVisible()
  const [box, stage] = [await button.boundingBox(), await page.locator('canvas').first().boundingBox()]
  expect(box!.x >= stage!.x && box!.y >= stage!.y && box!.x + box!.width <= stage!.x + stage!.width && box!.y + box!.height <= stage!.y + stage!.height).toBe(true)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: info.outputPath('raised-twice.png') })
  // One step down, then all back: the word is gone, and nothing was written into the drawing.
  expect(await workspace.sends({ type: 'raiseLayer', do: 'letDown', layer: 'floor' })).toEqual([`done; Shop floor raised ${SPREAD}`])
  expect(await workspace.sends({ type: 'raiseLayer', do: 'putAllBack' })).toEqual(['done; 1 raised layer came down'])
  await expect(said).toHaveCount(0)
  await expect(button).toHaveCount(0)
  expect(await raised(page)).toEqual({})
  expect(await workspace.sends({ type: 'raiseLayer', do: 'putAllBack' })).toEqual(['nothing to do; No layer is raised or hidden here'])
  expect(await written(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('a raise asked while the person has Settings open is dropped, and no layer is raised after Settings is closed', async ({ page }) => {
  test.slow()
  const { workspace, errors } = await mill(page)
  await page.evaluate(() => window.__app.useUI.getState().openDialog('settings'))
  await expect(page.getByRole('dialog', { name: 'Settings', exact: true })).toBeVisible()
  expect(await workspace.sends({ type: 'raiseLayer', do: 'raise', layer: 'loft' })).toEqual([IN_A_DIALOG])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Settings', exact: true })).toBeHidden()
  // Longer than a list waits for the hand: nothing of the list is done after the window is closed.
  await page.waitForTimeout(4000)
  expect(await raised(page)).toEqual({})
  await expect(page.locator('.chrome-status__raised')).toHaveCount(0)
  expect(errors).toEqual([])
})
