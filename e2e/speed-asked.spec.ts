import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { openApp, savedToTheWorkspace } from './helpers.ts'

/*
 * A program of the person sets how fast a scenario plays on their page: the verb "speed" of the view action
 * "playback".
 *
 * No server of the app runs. The workspace is stood in by the page's own routes, as e2e/window-asked.spec.ts
 * stands one in: a list of actions is written into the next answer of the stream of its diagram, as the server
 * sends one, and what the page says of it is read from its report.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** What the page says of a list that found the person's own window standing as it arrived. */
const IN_A_DIALOG = "dropped: the hand was busy. The person's hand was busy (in a dialog): nothing was changed. Try again."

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

const NIGHT = 'Night shift'

/** The app on a drawing of the workspace, in Simulate, with a scenario of its own in hand: the night shift, which sends four orders. */
async function nightShift(page: Page) {
  await openApp(page, 'sample=ai-software-factory&mode=2d')
  const drawing = (await page.evaluate((name) => {
    const doc = JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as { name: string; factory: { scenarios: Array<{ id: string; name: string; load?: string }> } }
    const [first] = doc.factory.scenarios
    doc.name = 'Depot'
    doc.factory.scenarios = [{ ...first, id: 's_night', name }]
    return doc as never
  }, NIGHT)) as object
  const workspace = await workspaceOf(page, 'depot', drawing)
  const errors = await openApp(page, 'doc=depot&mode=2d&app=factory')
  await expect(() => savedToTheWorkspace(page)).toPass({ timeout: 60_000 })
  expect((await workspace.sends({ type: 'factory', view: 'simulate', scenario: NIGHT }))[0]).toMatch(/^(done|waited then done|nothing to do)/)
  await page.waitForFunction(() => window.__app.factory.useRun.getState().status === 'ready', null, { timeout: 100_000 })
  return { workspace, errors }
}

const speed = (page: Page): Promise<number> => page.evaluate(() => window.__app.factory.useRun.getState().speed as number)

test('a speed of 4 asked of a page that plays a scenario: the playback bar says 4, and the answer says it', async ({ page }, info) => {
  // The app is loaded twice here: on an example, and on the workspace's diagram.
  test.slow()
  const { workspace, errors } = await nightShift(page)
  expect((await workspace.sends({ type: 'playback', do: 'play' }))[0]).toMatch(/^done/)
  expect(await speed(page)).toBe(1)
  expect(await workspace.sends({ type: 'playback', do: 'speed', speed: 4 })).toEqual(['done; the scenario plays at 4× now.'])
  expect(await speed(page)).toBe(4)
  await expect(page.locator('.factory-playback__speed')).toHaveText('4×')
  expect(await page.evaluate(() => window.__app.factory.useRun.getState().playing as boolean)).toBe(true)
  // The same speed again changes nothing, and a number that is no step never reaches the run.
  expect(await workspace.sends({ type: 'playback', do: 'speed', speed: 4 })).toEqual(['nothing to do; the scenario plays at 4× already.'])
  await page.screenshot({ path: info.outputPath('speed-4.png') })
  expect(errors).toEqual([])
})

test('a speed asked while the person has Settings open is dropped, and the speed is what it was after Settings is closed', async ({ page }) => {
  test.slow()
  const { workspace, errors } = await nightShift(page)
  await page.evaluate(() => window.__app.useUI.getState().openDialog('settings'))
  await expect(page.getByRole('dialog', { name: 'Settings', exact: true })).toBeVisible()
  expect(await workspace.sends({ type: 'playback', do: 'speed', speed: 8 })).toEqual([IN_A_DIALOG])
  expect(await workspace.sends({ type: 'factory', lens: 'cost' }, { type: 'playback', do: 'speed', speed: 'faster' })).toEqual([IN_A_DIALOG, IN_A_DIALOG])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Settings', exact: true })).toBeHidden()
  // Longer than a list waits for the hand: nothing of the two lists is done after the window is closed.
  await page.waitForTimeout(4000)
  expect(await speed(page)).toBe(1)
  await expect(page.locator('.factory-playback__speed')).toHaveText('1×')
  expect(errors).toEqual([])
})
