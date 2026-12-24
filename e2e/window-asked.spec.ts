import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PNG } from '../src/model/testing/pictures.ts'
import { TECH } from '../src/name.mjs'
import { openApp, savedToTheWorkspace, ui } from './helpers.ts'

/*
 * A program of the person opens a window of the app on their page: the view action "open".
 *
 * No server of the app runs. The workspace is stood in by the page's own routes, as
 * e2e/agent-opens-diagram.spec.ts stands one in: a list of actions is written into the next answer of the
 * stream of its diagram, as the server sends one, and what the page says of it is read from its report.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** What the page says of a window that it opened, by the title on the window. */
const opened = (title: string): string[] => [`done; the window “${title}” is open on the page of the person.`]

/** What the page says of a list that found a window standing, after its wait for the hand. */
const WINDOW_STANDS = "dropped: the hand was busy. The person's hand was busy (in a dialog): nothing was changed. Try again."

/** The windows that stand as a dialog of the page, each with the title that a person reads on it. */
const DIALOGS = [
  ['shortcuts', 'shortcuts', 'Keyboard shortcuts'],
  ['tutorials', 'tutorials', 'Tutorials'],
  ['settings', 'settings', 'Settings'],
  ['factoryFolders', 'factoryFolders', 'Open a factory folder'],
] as const

/** The workspace: one diagram, every save taken, and the lists of actions that a caller sends to its page. */
async function workspaceOf(page: Page, place: string, document: object) {
  const file = { doc: document, revision: 1 }
  let unsaid: string[] = []
  const did = new Map<number, string[]>()
  let requests = 0
  let drawn = 0
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      if (path === '/api/health') return route.fulfill({ json: { name: TECH.healthName.written } })
      if (path === '/api/events') return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ api: 1 })}\n\n` })
      // The factory folders of the workspace: one folder, listed a moment after the window asked for them, and counted where it is asked to be drawn.
      if (path === '/api/open-factory') return void setTimeout(() => void route.fulfill({ json: { path: '/srv/factories', folders: [{ name: 'bread-line', files: 3 }], said: [] } }).catch(() => undefined), 300)
      if (path.startsWith('/api/open-factory/')) drawn += 1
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
    /** Sends the page a list that opens the window `what`, at a place where `at` names one, and answers with what the page says of it. */
    async opens(what: string, at?: string): Promise<string[]> {
      const request = ++requests
      const action = at === undefined ? { type: 'open', what } : { type: 'open', what, at }
      unsaid.push(`event: ui\ndata: ${JSON.stringify({ id: place, actions: [action], by: 'mcp', revision: file.revision, request })}\n\n`)
      await expect.poll(() => did.get(request), { timeout: 30_000 }).toBeDefined()
      return did.get(request)!
    },
    /** How often the page asked the server to draw a factory folder. */
    foldersDrawn: (): number => drawn,
  }
}

/** The app on a drawing of the workspace, in the AI factory interface: two phases, and one selected shape that is explained with a picture. */
async function bakery(page: Page) {
  await openApp(page)
  const example = (await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as never)) as object
  const workspace = await workspaceOf(page, 'bakery', { ...example, name: 'Bakery', phases: [{ id: 'p_dawn', name: 'Dawn shift' }, { id: 'p_noon', name: 'Noon shift' }] })
  const errors = await openApp(page, 'doc=bakery&mode=2d&app=factory')
  await expect(() => savedToTheWorkspace(page)).toPass({ timeout: 60_000 })
  await page.evaluate((picture) => {
    const { useDoc, useUI } = window.__app
    const [oven] = Object.keys(useDoc.getState().doc.nodes)
    useDoc.getState().explain([oven], [], { id: 'x_oven', blocks: [{ block: 'picture', src: picture, alt: 'The oven door' }] })
    useUI.getState().select({ nodeIds: [oven], edgeIds: [] })
  }, PNG)
  await savedToTheWorkspace(page)
  return { workspace, errors }
}

const dialog = (page: Page) => ui<string | null>(page, 'dialog')

test('each word of the list opens its window on the page, and the page says which window is open', async ({ page }) => {
  // The app is loaded twice here: on an example, and on the workspace's diagram.
  test.slow()
  const { workspace, errors } = await bakery(page)
  for (const [what, stands, title] of DIALOGS) {
    expect(await workspace.opens(what), what).toEqual(opened(title))
    expect(await dialog(page), what).toBe(stands)
    await expect(page.getByRole('dialog', { name: title, exact: true }), what).toBeVisible()
    await page.keyboard.press('Escape')
    await expect.poll(() => dialog(page), { message: what }).toBeNull()
  }
  expect(await workspace.opens('explanationPicture')).toEqual(opened('Picture of the explanation'))
  await expect(page.getByRole('img', { name: 'The oven door' }).last()).toBeVisible()
  await page.keyboard.press('Escape')
  expect(await workspace.opens('roadmap')).toEqual(opened('Roadmap'))
  expect(errors).toEqual([])
})

test('Settings opens at the tab of the packs when the place says so', async ({ page }) => {
  test.slow()
  const { workspace, errors } = await bakery(page)
  expect(await workspace.opens('settings', 'packs')).toEqual(opened('Settings'))
  await expect(page.getByRole('dialog', { name: 'Settings', exact: true }).getByRole('tab', { name: 'Packs', selected: true })).toBeVisible()
  expect(errors).toEqual([])
})

test('the list of tutorials opens at the row that was asked, and no tutorial runs', async ({ page }) => {
  test.slow()
  const { workspace, errors } = await bakery(page)
  const address = page.url()
  expect(await workspace.opens('tutorials', 'layers')).toEqual(opened('Tutorials'))
  // The list stands at the row: the row is in sight, the keyboard is on the window, and the first Tab of the person goes to the row.
  await expect(page.locator('[data-tutorial="layers"]')).toBeInViewport()
  await expect.poll(() => keyboardOn(page)).toBe('DIV dialog')
  await page.keyboard.press('Tab')
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[data-tutorial]')?.getAttribute('data-tutorial') ?? null)).toBe('layers')
  expect([await dialog(page), page.url()]).toEqual(['tutorials', address])
  expect(await workspace.opens('tutorials', 'kneadingDough')).toEqual([WINDOW_STANDS])
  expect(errors).toEqual([])
})

test('a window that is asked a second time is not closed, and another window is not opened over it', async ({ page }) => {
  test.slow()
  const { workspace, errors } = await bakery(page)
  expect(await workspace.opens('shortcuts')).toEqual(opened('Keyboard shortcuts'))
  expect(await workspace.opens('shortcuts')).toEqual([WINDOW_STANDS])
  expect(await workspace.opens('settings')).toEqual([WINDOW_STANDS])
  expect(await dialog(page)).toBe('shortcuts')
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts', exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test('while the person presents, a window is held back', async ({ page }) => {
  test.slow()
  const { workspace, errors } = await bakery(page)
  await page.evaluate(() => window.__app.runCommand('factory.present'))
  await expect.poll(() => ui<boolean>(page, 'presenting')).toBe(true)
  expect(await workspace.opens('shortcuts')).toEqual(['held back: The person is presenting: their view was left alone. Use show_scenario to drive the talk.'])
  expect(await dialog(page)).toBeNull()
  expect(errors).toEqual([])
})

/** Every window of the list, and Settings at each of its places, as a program asks for them. */
const ASKED: ReadonlyArray<readonly [what: string, at?: string]> = [
  ['shortcuts'],
  ['tutorials'],
  ['tutorials', 'layers'],
  ['roadmap'],
  ['factoryFolders'],
  ['explanationPicture'],
  ['settings'],
  ...['general', 'look', 'agent', 'packs', 'zoneWalls', 'cardStay', 'connections', 'textSize', 'hearing', 'voice'].map((at) => ['settings', at] as const),
]

/** What holds the keyboard: the element by its tag and its role. */
const keyboardOn = (page: Page): Promise<string> => page.evaluate(() => `${document.activeElement?.tagName} ${document.activeElement?.getAttribute('role') ?? ''}`.trim())

/** What an Enter could change: what the app keeps of its windows and settings, what the browser keeps, the drawing, the address and the count of windows on the page. */
const stateOf = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    const { toasts: _toasts, ...kept } = useUI.getState()
    return JSON.stringify([kept, { ...localStorage }, useDoc.getState().doc, location.href, document.querySelectorAll('[role="dialog"]').length])
  })

test('a window that a program opens takes the keyboard on itself, and an Enter that follows changes nothing', async ({ page, context }) => {
  test.slow()
  const { workspace, errors } = await bakery(page)
  for (const [what, at] of ASKED) {
    const asked = [what, at].filter(Boolean).join(' at ')
    expect((await workspace.opens(what, at))[0], asked).toContain('done; the window')
    const window = page.getByRole('dialog')
    await expect(window, asked).toBeVisible()
    // The factory folders give the keyboard to their first row when the list of the server arrives: the window keeps it all the same.
    if (what === 'factoryFolders') await expect(window.getByRole('option')).toHaveCount(1)
    await expect.soft.poll(() => keyboardOn(page), { message: `the keyboard after ${asked}`, timeout: 3000 }).toBe('DIV dialog')
    const before = await stateOf(page)
    await page.keyboard.press('Enter')
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    expect.soft(await stateOf(page), `Enter after ${asked}`).toBe(before)
    await page.keyboard.press('Escape')
    await expect(window, asked).toHaveCount(0)
  }
  expect(workspace.foldersDrawn(), 'no factory folder was drawn').toBe(0)
  expect(context.pages()).toHaveLength(1)
  expect(errors).toEqual([])
})

test('a window that the person opens by their own command lands the keyboard where it did: the filter of the shortcuts, a choice of Settings', async ({ page }) => {
  test.slow()
  const { errors } = await bakery(page)
  await page.evaluate(() => window.__app.runCommand('help.shortcuts'))
  await expect.poll(() => keyboardOn(page)).toBe('INPUT')
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.__app.runCommand('file.settings'))
  await expect.poll(() => keyboardOn(page)).toBe('BUTTON radio')
  expect(errors).toEqual([])
})
