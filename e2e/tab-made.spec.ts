import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { drag, lastNodeIds, nodePosition, openApp, savedToTheWorkspace, shapeOnPage, stageCentre, viewAtRest } from './helpers.ts'

/*
 * A diagram that an agent makes in the workspace while the app is open gets a tab on the strip of open diagrams,
 * behind the one in front, and nothing else moves.
 *
 * No server of the app runs. The workspace is stood in by the page's own routes: its diagrams, their streams
 * and the stream of the workspace. A stream ends with each answer and the page asks again; a news is written
 * into one answer and taken off the list, so the page hears each once, as the server says it.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = '.doc-tabs [role="tab"]'

/** What the app says once of the three diagrams of seven that got no tab, as src/docTabs/words.ts words it. */
const THREE_MORE = '3 more new diagrams are in the workspace. New tabs open 4 at a time: visit or close a tab to make room.'

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

interface Drawing {
  id: string
  name: string
  nodes: Record<string, { id: string; position: { x: number; z: number } }>
}

/** The tabs as the strip names them, the one in front with a star. */
const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))

/** Notes every message that the app raises from here on, each once, in the order they came. */
const noteMessages = (page: Page) =>
  page.evaluate(() => {
    const store = window.__app.useUI
    const said: string[] = []
    const seen = new Set<number>((store.getState().toasts as Array<{ id: number }>).map((toast) => toast.id))
    store.subscribe((state: { toasts: Array<{ id: number; message: string }> }) => {
      for (const toast of state.toasts) {
        if (seen.has(toast.id)) continue
        seen.add(toast.id)
        said.push(toast.message)
      }
    })
    ;(window as unknown as { said: string[] }).said = said
  })
const said = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said)

/** What must stay as it was when a tab comes: the selection, the steps of Undo, the camera, the diagram the page is linked to and its shapes. */
const stands = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI, bridge } = window.__app
    return {
      selection: useUI.getState().selection as { nodeIds: string[] },
      undo: (useDoc.getState().past as unknown[]).length,
      camera: JSON.stringify(bridge.camera?.getPose()),
      linked: new URL(window.location.href).searchParams.get('doc'),
      shapes: Object.keys(useDoc.getState().doc.nodes).length,
    }
  })

/** The workspace: the diagrams it `holds` by their ids, every save taken. */
async function workspaceOf(page: Page, holds: Record<string, Drawing>) {
  const files = new Map(Object.entries(holds).map(([place, doc]) => [place, { doc, revision: 1 }]))
  /** The news that no stream has said yet. */
  let unsaid: string[] = []
  /** The diagrams that the page asked for, in order. */
  const asked: string[] = []
  const stream = (hello: unknown): string => {
    const news = unsaid
    unsaid = []
    return `retry: 300\n\nevent: hello\ndata: ${JSON.stringify(hello)}\n\n${news.join('')}`
  }
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      if (path === '/api/health') return route.fulfill({ json: { name: TECH.healthName.written } })
      if (path === '/api/events') return route.fulfill({ contentType: 'text/event-stream', body: stream({ api: 1 }) })
      const [, place, rest] = /^\/api\/diagrams\/([^/]+)(\/.*)?$/.exec(path) ?? []
      const file = place === undefined ? undefined : files.get(decodeURIComponent(place))
      if (!file || (rest !== undefined && rest !== '/ui' && rest !== '/events')) return route.fulfill({ status: 404, json: { error: 'Not here.' } })
      if (rest === '/ui') return route.fulfill({ json: {} })
      if (rest === '/events') return route.fulfill({ contentType: 'text/event-stream', body: stream({ id: place, revision: file.revision }) })
      if (request.method() === 'GET') {
        asked.push(decodeURIComponent(place))
        return route.fulfill({ json: { document: file.doc, revision: file.revision } })
      }
      file.doc = JSON.parse(request.postData() ?? '') as Drawing
      file.revision += 1
      return route.fulfill({ json: { revision: file.revision, warnings: [], changed: true } })
    },
  )
  return {
    asked,
    file: (place: string): Drawing => files.get(place)!.doc,
    /** An agent makes a diagram, and the next answer of a stream says so, once. */
    makes(place: string, doc: Drawing, by = 'mcp'): void {
      files.set(place, { doc, revision: 1 })
      unsaid.push(`event: made\ndata: ${JSON.stringify({ id: place, by })}\n\n`)
    },
    /** An agent draws on in a diagram that no page follows: its file moves on, and no stream of the page says so. */
    draws(place: string, doc: Drawing): void {
      files.set(place, { doc, revision: files.get(place)!.revision + 1 })
    },
  }
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a diagram that an agent makes while the app is open gets a tab behind the one in front: the stage, the selection and Undo stay as they were, a press on the tab shows the diagram, and a reload brings the tabs back`, async ({ page }) => {
    // The app is loaded three times here: on an example, on the workspace's diagram, and anew at the end.
    test.slow()
    // The drawings of the workspace: an example as the app itself holds it, under other names.
    await openApp(page)
    const example = (await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as never)) as Drawing
    const made = (n: number): Drawing => ({ ...example, id: `made_${n}`, name: `Made ${n}` })
    const workspace = await workspaceOf(page, { plan: { ...example, name: 'Plan' } })
    const errors = await openApp(page, `doc=plan&mode=2d&shell=${shell}`)
    // The link to the workspace comes a moment after the page: on a busy machine later than one look waits.
    await expect(() => savedToTheWorkspace(page)).toPass({ timeout: 60_000 })

    // The person moves a shape, which is one step of Undo and leaves the shape selected, and turns the wheel over the stage.
    const [shape] = await lastNodeIds(page, 1)
    const from = await shapeOnPage(page, shape)
    await drag(page, from, { x: from.x + 90, y: from.y + 50 })
    const moved = await nodePosition(page, shape)
    await expect.poll(() => workspace.file('plan').nodes[shape].position, { timeout: 20_000 }).toEqual(moved)
    await savedToTheWorkspace(page)
    const centre = await stageCentre(page)
    await page.mouse.move(centre.x, centre.y)
    await page.mouse.wheel(0, -240)
    await viewAtRest(page)
    const before = await stands(page)
    expect(before).toMatchObject({ selection: { nodeIds: [shape] }, undo: 1, linked: 'plan' })
    await noteMessages(page)
    workspace.asked.length = 0

    // An agent makes a diagram: one tab behind, and nothing else moves or is said.
    workspace.makes('made-1', made(1))
    await expect.poll(() => tabs(page), { timeout: 20_000 }).toEqual(['Plan*', 'Made 1'])
    await viewAtRest(page)
    expect(await stands(page)).toEqual(before)
    expect(await said(page)).toEqual([])
    expect(workspace.asked).toEqual(['made-1'])

    // Six more at once: four tabs of new diagrams in all, and one message for the three that got none.
    for (let n = 2; n <= 7; n += 1) workspace.makes(`made-${n}`, made(n))
    await expect.poll(() => tabs(page), { timeout: 20_000 }).toEqual(['Plan*', 'Made 1', 'Made 2', 'Made 3', 'Made 4'])
    await expect(page.locator(SAID[shell])).toHaveText(THREE_MORE, { timeout: 20_000 })
    expect(await said(page)).toEqual([THREE_MORE])
    expect(workspace.asked).toEqual(['made-1', 'made-2', 'made-3', 'made-4'])
    expect(await stands(page)).toEqual(before)

    // The agent has drawn on in the first one since: a press on its tab shows it as the workspace has it now, linked, with no change flag.
    const [any] = Object.values(made(1).nodes)
    const since = { ...any, id: 'n_drawn_since', position: { ...any.position, x: any.position.x + 400, z: any.position.z + 300 } }
    workspace.draws('made-1', { ...made(1), nodes: { ...made(1).nodes, [since.id]: since } })
    await page.locator(TAB).nth(1).click()
    await expect.poll(() => tabs(page), { timeout: 20_000 }).toEqual(['Plan', 'Made 1*', 'Made 2', 'Made 3', 'Made 4'])
    await expect.poll(async () => (await stands(page)).linked, { timeout: 20_000 }).toBe('made-1')
    expect((await stands(page)).shapes).toBe(before.shapes + 1)
    await expect(page.locator('.flag-count__count')).toHaveCount(0)
    await expect(page.locator('.doc-tabs__flags')).toHaveCount(0)

    // Back on the first tab the shape is where it was moved to.
    await page.locator(TAB).first().click()
    await expect.poll(() => tabs(page), { timeout: 20_000 }).toEqual(['Plan*', 'Made 1', 'Made 2', 'Made 3', 'Made 4'])
    expect(await nodePosition(page, shape)).toEqual(moved)

    // The page loaded anew begins with the same tabs, in their order.
    await page.reload()
    await expect.poll(() => tabs(page), { timeout: 30_000 }).toEqual(['Plan*', 'Made 1', 'Made 2', 'Made 3', 'Made 4'])
    expect(errors).toEqual([])
  })
}
