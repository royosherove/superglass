import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { drag, lastNodeIds, openApp, savedToTheWorkspace, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * A person moves a shape in a workspace diagram, looks at another tab and comes back by a press on the diagram's
 * tab: Undo still takes the move back. Where somebody else changed the file meanwhile, the diagram comes back as
 * the workspace has it, Undo starts again, and the page says so once.
 *
 * No server of the app runs. The app's doors are stood in by the page's own routes; an address is stood in
 * only where it BEGINS with the doors' path, so that the page's own sources under /src/api load as they are.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const DOORS = '/api/diagrams/plan'

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

interface Drawing {
  name: string
  nodes: Record<string, { label: string; position: { x: number; z: number } }>
}

const tabs = (page: Page) => page.locator('.doc-tabs [role="tab"]')
/** How many steps Undo has. */
const steps = (page: Page) => page.evaluate(() => (window.__app.useDoc.getState().past as unknown[]).length)
const placeOf = (page: Page, shape: string) => page.evaluate((id) => (window.__app.useDoc.getState().doc as Drawing).nodes[id].position, shape)

/** The workspace: it holds the diagram "plan", takes every save of it, and counts how often the diagram is read. */
async function workspaceOf(page: Page, holds: Drawing): Promise<{ file: () => Drawing; write: (next: Drawing) => void; reads: () => number }> {
  const file = { holds, revision: 1, reads: 0 }
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      if (path === '/api/health') return route.fulfill({ json: { name: TECH.healthName.written } })
      if (path === `${DOORS}/ui`) return route.fulfill({ json: {} })
      // How an agent connects and whether a newer version is out are no part of this case: answered with nothing, quietly.
      if (path === '/api/connect' || path === '/api/update') return route.fulfill({ status: 204, body: '' })
      // The stream ends with each answer, and the tab asks again.
      if (path === `${DOORS}/events`) return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ revision: file.revision })}\n\n` })
      if (path !== DOORS) return route.fulfill({ status: 404, json: { error: 'Not here.' } })
      if (request.method() === 'GET') {
        file.reads += 1
        return route.fulfill({ json: { document: file.holds, revision: file.revision } })
      }
      file.holds = JSON.parse(request.postData() ?? '') as Drawing
      file.revision += 1
      return route.fulfill({ json: { revision: file.revision, warnings: [], changed: true } })
    },
  )
  return {
    file: () => file.holds,
    // As a stranger writes the file: the diagram is another, and its revision goes up.
    write: (next) => {
      file.holds = next
      file.revision += 1
    },
    reads: () => file.reads,
  }
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a workspace diagram whose tab comes back keeps its steps of Undo, and where somebody else changed its file meanwhile Undo starts again and the page says so once`, async ({ page }, testInfo) => {
    // The drawing that the workspace holds: an example as the app itself holds it.
    await openApp(page)
    const example = (await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as never)) as Drawing
    const workspace = await workspaceOf(page, { ...example, name: 'Plan' })
    const errors = await openApp(page, `doc=plan&mode=2d&shell=${shell}`)
    await savedToTheWorkspace(page)
    const diagram = tabs(page).first()
    const other = tabs(page).nth(1)
    /** A press on a tab, and the tab is in front. */
    const goTo = async (tab: typeof diagram): Promise<void> => {
      await tab.click()
      await expect(tab).toHaveAttribute('aria-selected', 'true')
    }
    // The page's sentence where the steps are gone, by its last words; its letter is held by the words' own rows.
    const said = page.locator(SAID[shell]).filter({ hasText: 'Undo starts again.' })

    // The person moves a shape: one step of Undo, and the move is in the file.
    const [shape] = await lastNodeIds(page, 1)
    const first = await placeOf(page, shape)
    const from = await shapeOnPage(page, shape)
    await drag(page, from, { x: from.x + 90, y: from.y + 50 })
    await savedToTheWorkspace(page)
    const moved = await placeOf(page, shape)
    expect(moved).not.toEqual(first)
    expect(await steps(page)).toBe(1)

    // They look at another tab and come back: the diagram is read once, its step is there, and nothing is said of Undo.
    await page.evaluate(() => window.__app.runCommand('tabs.new'))
    await expect(tabs(page)).toHaveCount(2)
    await expect(other).toHaveAttribute('aria-selected', 'true')
    await viewAtRest(page)
    const readBefore = workspace.reads()
    await goTo(diagram)
    await savedToTheWorkspace(page)
    expect(workspace.reads()).toBe(readBefore + 1)
    expect(await steps(page)).toBe(1)
    await expect(said).toHaveCount(0)

    // The key of Undo takes the move back, on the stage and in the file; the key of Redo makes it again.
    await page.keyboard.press('ControlOrMeta+z')
    await expect.poll(() => placeOf(page, shape)).toEqual(first)
    await savedToTheWorkspace(page)
    expect(workspace.file().nodes[shape].position).toEqual(first)
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await expect.poll(() => placeOf(page, shape)).toEqual(moved)
    await savedToTheWorkspace(page)
    expect(await steps(page)).toBe(1)

    // While they look at the other tab somebody else gives a shape another name in the file.
    await goTo(other)
    await viewAtRest(page)
    const file = workspace.file()
    workspace.write({ ...file, nodes: { ...file.nodes, [shape]: { ...file.nodes[shape], label: 'Renamed by somebody else' } } })
    await goTo(diagram)
    await savedToTheWorkspace(page)
    expect(await steps(page)).toBe(0)
    await expect(said).toHaveCount(1, { timeout: 20_000 })
    await page.screenshot({ path: testInfo.outputPath(`undo-starts-again-${shell}.png`) })

    // Back once more with nothing changed between: nothing more is said.
    await goTo(other)
    await goTo(diagram)
    await savedToTheWorkspace(page)
    expect(await steps(page)).toBe(0)
    expect(await said.count()).toBeLessThanOrEqual(1)
    expect(errors).toEqual([])
  })
}
