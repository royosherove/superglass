import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { openApp, savedToTheWorkspace } from './helpers.ts'

/*
 * A program of the person turns a switch of their page: dark or light, and the signs that a run draws for
 * waiting work. The view action "view" with "theme" or with "waits".
 *
 * No server of the app runs. The workspace is stood in by the page's own routes, as e2e/raise-asked.spec.ts
 * stands one in: a list of actions is written into the next answer of the stream of its diagram, as the server
 * sends one, and what the page says of it is read from its report.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const KEEPS = 'and the browser of the person keeps it as after their own press.'

/** The workspace: one diagram, every save counted, and the lists of actions that a caller sends to its page. */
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
    /** How often the drawing was written to the workspace. */
    saves: (): number => file.revision - 1,
  }
}

/** The app on a drawing of the workspace, a tide mill, in the dark theme and in AI factory. */
async function tideMill(page: Page) {
  await openApp(page, 'sample=tiny&mode=3d')
  const drawing = (await page.evaluate(() => {
    const doc = JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as { name: string }
    doc.name = 'Tide mill'
    return doc as never
  })) as object
  const workspace = await workspaceOf(page, 'tide-mill', drawing)
  const errors = await openApp(page, 'doc=tide-mill&mode=3d&theme=dark')
  await expect(() => savedToTheWorkspace(page)).toPass({ timeout: 60_000 })
  return { workspace, errors }
}

/** What the browser keeps, key by key. */
const kept = (page: Page): Promise<Record<string, string>> => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)) as Record<string, string>)
/** The keys of the browser whose value differs between two readings. */
const turnedKeys = (before: Record<string, string>, after: Record<string, string>): string[] => [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => before[key] !== after[key])
/** What a switch leaves alone: the steps of Undo and whether the drawing has unsaved changes. */
const written = (page: Page): Promise<[number, boolean]> => page.evaluate(() => [window.__app.useDoc.getState().past.length, window.__app.useDoc.getState().dirty] as [number, boolean])
const themeOfPage = (page: Page): Promise<string | undefined> => page.evaluate(() => document.documentElement.dataset.theme)
/** The clock of the page, in thousandths of a second. */
const clockOf = (page: Page): Promise<number> => page.evaluate(() => performance.now())
/** Waits by the clock of the page until two seconds after `since`: a program turns one switch once in two seconds at the most. */
const restsSince = (page: Page, since: number) => page.waitForFunction((from) => performance.now() - from >= 2000, since)

test('dark turned to light by an action: the page is light, one key of the browser keeps it, and nothing is written into the drawing', async ({ page }, info) => {
  // The app is loaded twice here: on an example, and on the workspace's diagram.
  test.slow()
  const { workspace, errors } = await tideMill(page)
  expect(await themeOfPage(page)).toBe('dark')
  const [before, wrote, saves] = [await kept(page), await written(page), workspace.saves()]
  expect(await workspace.sends({ type: 'view', theme: 'light' })).toEqual([`done; the page is light now, ${KEEPS}`])
  expect(await themeOfPage(page)).toBe('light')
  const turned = await clockOf(page)
  const keys = turnedKeys(before, await kept(page))
  expect(keys).toHaveLength(1)
  expect(keys[0]).toMatch(/theme$/)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: info.outputPath('light-after-an-action.png') })
  // Asked again there is nothing to do, and dark comes back the same way.
  expect(await workspace.sends({ type: 'view', theme: 'light' })).toEqual(['nothing to do; the page is light already.'])
  await restsSince(page, turned)
  expect(await workspace.sends({ type: 'view', theme: 'dark' })).toEqual([`done; the page is dark now, ${KEEPS}`])
  expect(await themeOfPage(page)).toBe('dark')
  expect([await written(page), workspace.saves()]).toEqual([wrote, saves])
  expect(errors).toEqual([])
})

test('the signs for waiting work hidden by an action and drawn again, with their one key of the browser', async ({ page }) => {
  test.slow()
  const { workspace, errors } = await tideMill(page)
  const waits = (): Promise<boolean> => page.evaluate(() => window.__app.useUI.getState().waits)
  expect(await waits()).toBe(true)
  const [before, wrote, saves] = [await kept(page), await written(page), workspace.saves()]
  expect(await workspace.sends({ type: 'view', waits: false })).toEqual([`done; the signs for waiting work are hidden now, ${KEEPS}`])
  expect(await waits()).toBe(false)
  const turned = await clockOf(page)
  const keys = turnedKeys(before, await kept(page))
  expect(keys).toHaveLength(1)
  expect(keys[0]).toMatch(/waits$/)
  await restsSince(page, turned)
  expect(await workspace.sends({ type: 'view', waits: true })).toEqual([`done; the signs for waiting work are drawn now, ${KEEPS}`])
  expect(await waits()).toBe(true)
  // Each turn writes the key of the switch, as a press of the person does; no other key turns.
  expect(turnedKeys(before, await kept(page))).toEqual(keys)
  // Beside another action the switch is refused whole, and nothing turns.
  const two = await workspace.sends({ type: 'view', waits: false }, { type: 'toast', message: 'High water' })
  expect(two).toEqual(Array.from({ length: 2 }, () => 'refused: a switch of the page of the person is turned at once or not at all: send it alone, as the one action of its list.'))
  expect(await waits()).toBe(true)
  expect([await written(page), workspace.saves()]).toEqual([wrote, saves])
  expect(errors).toEqual([])
})
