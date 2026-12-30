import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { drag, lastNodeIds, nodePosition, openApp, savedToTheWorkspace, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * An agent opens another diagram of the workspace on the stage of a person: the view action "openDrawing".
 *
 * No server of the app runs. The workspace is stood in by the page's own routes, as e2e/tab-made.spec.ts stands
 * one in: its diagrams and their streams. A stream ends with each answer and the page asks again; a list of
 * actions is written into the next answer of the stream of its diagram, as the server sends one, and what the
 * page says of it is read from its report.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TAB = '.doc-tabs [role="tab"]'

/** How many tabs can be open at once, and what "New tab" says then, as src/docTabs/words.ts words it. */
const MAX_TABS = 100
const EVERY_TAB_IS_OPEN = '100 tabs are open, the most there can be: close one first.'

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

interface Drawing {
  id: string
  name: string
  nodes: Record<string, { id: string; position: { x: number; z: number } }>
}

/** The tabs as the strip names them, the one in front with a star. */
const tabs = (page: Page) => page.locator(TAB).evaluateAll((all) => all.map((tab) => `${tab.textContent}${tab.getAttribute('aria-selected') === 'true' ? '*' : ''}`))

/** What a tab keeps of a person's work: the selection, the steps of Undo and how many shapes it has. */
const work = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__app
    return {
      selection: (useUI.getState().selection as { nodeIds: string[] }).nodeIds,
      undo: (useDoc.getState().past as unknown[]).length,
      shapes: Object.keys(useDoc.getState().doc.nodes).length,
    }
  })

/** The workspace: the diagrams it `holds` by their ids, every save taken, and the lists of actions that a caller sends to the page of one of them. */
async function workspaceOf(page: Page, holds: Record<string, Drawing>) {
  const files = new Map(Object.entries(holds).map(([place, doc]) => [place, { doc, revision: 1 }]))
  /** The lists that the stream of each diagram has not said yet. */
  const unsaid = new Map<string, string[]>()
  /** What the page said of each numbered list. */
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
      const place = written === undefined ? '' : decodeURIComponent(written)
      const file = files.get(place)
      if (!file || (rest !== undefined && rest !== '/ui' && rest !== '/events')) return route.fulfill({ status: 404, json: { error: 'Not here.' } })
      if (rest === '/ui') {
        const report = JSON.parse(request.postData() ?? '{}') as { request?: number; did?: string[] }
        if (typeof report.request === 'number' && Array.isArray(report.did)) did.set(report.request, report.did)
        return route.fulfill({ json: {} })
      }
      if (rest === '/events') {
        const lists = unsaid.get(place) ?? []
        unsaid.delete(place)
        return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ id: place, revision: file.revision })}\n\n${lists.join('')}` })
      }
      if (request.method() === 'GET') return route.fulfill({ json: { document: file.doc, revision: file.revision } })
      file.doc = JSON.parse(request.postData() ?? '') as Drawing
      file.revision += 1
      return route.fulfill({ json: { revision: file.revision, warnings: [], changed: true } })
    },
  )
  return {
    /** Sends the page that has `place` on its stage a list of actions, and answers with what the page says of it. */
    async sends(place: string, actions: object[]): Promise<string[]> {
      const request = ++requests
      unsaid.set(place, [...(unsaid.get(place) ?? []), `event: ui\ndata: ${JSON.stringify({ id: place, actions, by: 'mcp', revision: files.get(place)!.revision, request })}\n\n`])
      await expect.poll(() => did.get(request), { timeout: 30_000 }).toBeDefined()
      return did.get(request)!
    },
    /** Sends the page that has `place` on its stage a list that opens `drawing`, and answers with what the page says of it. */
    opens(place: string, drawing: string): Promise<string[]> {
      return this.sends(place, [{ type: 'openDrawing', drawing }])
    },
  }
}

test('an action that opens the diagram inside a shape with "tab" goes inside and lays the tab of that diagram right of the tab of its drawing, lit; a second asking says that the tab is there already', async ({ page }) => {
  // The app is loaded twice here: on an example, and on the workspace's diagram.
  test.slow()
  await openApp(page)
  const example = (await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as never)) as Drawing
  const workspace = await workspaceOf(page, { ledger: { ...example, name: 'Ledger' } })
  const errors = await openApp(page, 'doc=ledger&mode=2d')
  await expect(() => savedToTheWorkspace(page)).toPass({ timeout: 60_000 })

  // A shape with a diagram inside that holds one shape. The stage stays at the top of the drawing.
  const shape = await page.evaluate(() => {
    const store = () => window.__app.useDoc.getState()
    const id = store().addNode({ layerId: store().doc.layers[0].id as string, label: 'Invoices', x: -600, z: -400 }) as string
    store().createSubDiagram(id)
    store().enterDiagram(id)
    store().addNode({ layerId: store().doc.layers[0].id as string, label: 'Sends', x: 0, z: 0 })
    store().exitDiagram()
    return id
  })
  await savedToTheWorkspace(page)
  await viewAtRest(page)
  expect(await tabs(page)).toEqual(['Ledger*'])

  expect(await workspace.sends('ledger', [{ type: 'openDiagram', shape, tab: true }])).toEqual(['done; the diagram inside has a tab of its own now.'])
  await expect.poll(() => tabs(page), { timeout: 20_000 }).toEqual(['Ledger', 'Inside Invoices*'])
  await viewAtRest(page)
  expect(await page.evaluate(() => !!window.__app.useDoc.getState().doc.openDiagramId)).toBe(true)

  // The person goes back out: the tab stays, and a second asking goes inside again and lays no second tab.
  await page.keyboard.press('Escape')
  await expect.poll(() => tabs(page), { timeout: 20_000 }).toEqual(['Ledger*', 'Inside Invoices'])
  await viewAtRest(page)
  expect(await workspace.sends('ledger', [{ type: 'openDiagram', shape, tab: true }])).toEqual(['done; the tab of the diagram inside is there already.'])
  await expect.poll(() => tabs(page), { timeout: 20_000 }).toEqual(['Ledger', 'Inside Invoices*'])
  expect(errors).toEqual([])
})

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} an action that names another diagram of the workspace brings its tab to the front or opens it in a new tab beside the one in front; the diagram that was in front keeps its tab and its changes; with every tab taken nothing opens and the page says why`, async ({ page }) => {
    // The app is loaded twice here: on an example, and on the workspace's diagram.
    test.slow()
    await openApp(page)
    const example = (await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as never)) as Drawing
    const workspace = await workspaceOf(page, { plan: { ...example, name: 'Plan' }, checkout: { ...example, id: 'made_checkout', name: 'Checkout' }, billing: { ...example, id: 'made_billing', name: 'Billing' } })
    const errors = await openApp(page, `doc=plan&mode=2d&shell=${shell}`)
    // The link to the workspace comes a moment after the page: on a busy machine later than one look waits.
    await expect(() => savedToTheWorkspace(page)).toPass({ timeout: 60_000 })

    // The person moves a shape, which is one step of Undo and leaves the shape selected.
    const [shape] = await lastNodeIds(page, 1)
    const from = await shapeOnPage(page, shape)
    await drag(page, from, { x: from.x + 90, y: from.y + 50 })
    const moved = await nodePosition(page, shape)
    await savedToTheWorkspace(page)
    await viewAtRest(page)
    const before = await work(page)
    expect(before).toMatchObject({ selection: [shape], undo: 1 })

    // A diagram that has no tab: it opens in a new tab beside the one in front, in front.
    expect(await workspace.opens('plan', 'checkout')).toEqual(['done; the diagram opened in a tab of its own, in front.'])
    await expect.poll(() => tabs(page), { timeout: 20_000 }).toEqual(['Plan', 'Checkout*'])
    await viewAtRest(page)
    await expect(page.locator(SAID[shell])).toHaveCount(0)

    // The diagram that was in front kept its tab, which a press shows: the shape is where it was moved to, selected.
    await page.locator(TAB).first().click()
    await expect.poll(() => tabs(page), { timeout: 20_000 }).toEqual(['Plan*', 'Checkout'])
    await viewAtRest(page)
    expect(await nodePosition(page, shape)).toEqual(moved)
    const byPress = await work(page)
    expect(byPress).toMatchObject({ selection: before.selection, shapes: before.shapes })

    // A diagram that has a tab behind: that tab comes to the front, as by a press, and no second tab of it is laid.
    expect(await workspace.opens('plan', 'checkout')).toEqual(['done; the tab of that diagram came to the front.'])
    await expect.poll(() => tabs(page), { timeout: 20_000 }).toEqual(['Plan', 'Checkout*'])
    await viewAtRest(page)
    expect(await workspace.opens('checkout', 'plan')).toEqual(['done; the tab of that diagram came to the front.'])
    await expect.poll(() => tabs(page), { timeout: 20_000 }).toEqual(['Plan*', 'Checkout'])
    await viewAtRest(page)
    expect(await nodePosition(page, shape)).toEqual(moved)
    expect(await work(page)).toEqual(byPress)
    await expect(page.locator(SAID[shell])).toHaveCount(0)

    // The diagram on the stage: nothing moves.
    expect(await workspace.opens('plan', 'plan')).toEqual(['nothing to do; that diagram is on the stage already.'])
    expect(await tabs(page)).toEqual(['Plan*', 'Checkout'])
    await expect(page.locator(SAID[shell])).toHaveCount(0)

    // Every tab taken: nothing opens, the tab in front stays, and the page says what "New tab" says then.
    for (let n = 3; n <= MAX_TABS; n += 1) await page.evaluate(() => window.__app.runCommand('tabs.new'))
    await expect(page.locator(TAB)).toHaveCount(MAX_TABS)
    await page.locator(TAB).first().click()
    await expect.poll(async () => (await tabs(page))[0], { timeout: 20_000 }).toBe('Plan*')
    await viewAtRest(page)
    const full = await tabs(page)
    expect(await workspace.opens('plan', 'billing')).toEqual([`refused: ${EVERY_TAB_IS_OPEN}`])
    expect(await tabs(page)).toEqual(full)
    expect(await work(page)).toEqual(byPress)
    await expect(page.locator(SAID[shell])).toHaveCount(0)
    expect(errors).toEqual([])
  })
}
