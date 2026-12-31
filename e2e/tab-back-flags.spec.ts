import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { openApp, savedToTheWorkspace, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * A workspace diagram goes behind another tab, somebody else changes its file meanwhile, and the person comes
 * back to it by a press on its tab: what changed is flagged and counted, as a change that arrives while the
 * diagram is in front is. While the tab is behind the page asks nothing of the diagram.
 *
 * No server of the app runs. The app's doors are stood in by the page's own routes; an address is stood in
 * only where it BEGINS with the doors' path, so that the page's own sources under /src/api load as they are.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const DOORS = '/api/diagrams/checkout'

/** Where a person reads a message: a pop-up in the classic UI, the right of the line at the top in the simple UI. */
const SAID = { full: '.chrome-toast', lean: '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words' }

interface Shape {
  id: string
  label: string
  position: { x: number; z: number }
  size: { depth: number }
}

interface Drawing {
  nodes: Record<string, Shape>
  edges: Record<string, { source: { nodeId: string }; target: { nodeId: string } }>
}

/** The count as the page says it where one of the changes, a shape that is gone, has no place on the stage. */
const counted = (changes: number): string => `${changes} changes, 1 not on the stage`

const tabs = (page: Page) => page.locator('.doc-tabs [role="tab"]')
const count = (page: Page) => page.locator('.flag-count__count')
const labels = (page: Page) => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string }>).map((node) => node.label))

/**
 * The workspace: it holds the diagram "checkout", takes every save of it, and counts how often the diagram is
 * read. What the page asks of it that it has no answer for is kept in `unknown`.
 */
async function workspaceOf(page: Page, holds: Drawing): Promise<{ file: () => Drawing; write: (next: Drawing) => void; reads: () => number; unknown: () => string[] }> {
  const file = { holds, revision: 1, reads: 0 }
  const unknown: string[] = []
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      if (path === '/api/health') return route.fulfill({ json: { name: TECH.healthName.written } })
      if (path === `${DOORS}/ui`) return route.fulfill({ json: {} })
      // How an agent connects is no part of this case: the plug's question is answered with nothing, quietly.
      if (path === '/api/connect') return route.fulfill({ status: 204, body: '' })
      // Whether a newer version is out is no part of this case: that question is answered with nothing, quietly.
      if (path === '/api/update') return route.fulfill({ status: 204, body: '' })
      // Nor is what the server can hear: the microphone's question is answered with nothing, quietly.
      if (path === '/api/voice') return route.fulfill({ status: 204, body: '' })
      // Nor which brands the workspace keeps: that question is answered with nothing, quietly.
      if (path === '/api/brands') return route.fulfill({ status: 204, body: '' })
      // The stream ends with each answer, and the tab asks again.
      if (path === `${DOORS}/events`) return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ revision: file.revision })}\n\n` })
      if (path !== DOORS) {
        unknown.push(`${request.method()} ${path}`)
        return route.fulfill({ status: 404, json: { error: 'Not here.' } })
      }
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
    unknown: () => unknown,
  }
}

/** The drawing as a stranger leaves it: two shapes have another name, one shape is new, and one is gone with its connectors. */
function changedByAStranger(was: Drawing): { now: Drawing; changed: string[]; gone: Shape } {
  const [first, second, gone] = Object.values(was.nodes)
  const added: Shape = { ...first, id: 'n_stranger', label: 'Added', position: { x: first.position.x, z: first.position.z + 2 * first.size.depth } }
  const { [gone.id]: _removed, ...left } = was.nodes
  const nodes = { ...left, [first.id]: { ...first, label: `${first.label} again` }, [second.id]: { ...second, label: `${second.label} again` }, [added.id]: added }
  const edges = Object.fromEntries(Object.entries(was.edges).filter(([, edge]) => edge.source.nodeId !== gone.id && edge.target.nodeId !== gone.id))
  return { now: { ...was, nodes, edges }, changed: [first.id, second.id, added.id], gone }
}

/** The shapes that wear a flag on the stage, read from the one object of the flags once the view rests and every flag has come. */
async function flaggedOnStage(page: Page): Promise<string[]> {
  await viewAtRest(page)
  return page.evaluate(async () => {
    const root = window.__app.bridge.root!
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    for (let tries = 0; tries < 240; tries++) {
      root.invalidate()
      await frame()
      await frame()
      const object = root.scene.getObjectByName('change-flags')
      if (!object) return []
      const stands = object.geometry.getAttribute('stands')
      const drawn = object.userData.flags as Array<{ shape: string }>
      if (drawn.every((_, at) => stands.getW(at) === 1)) return drawn.map((flag) => flag.shape)
    }
    throw new Error('a flag still beats')
  })
}

for (const [ui, shell] of [
  ['the classic UI', 'full'],
  ['the simple UI', 'lean'],
] as const) {
  test(`in ${ui} a workspace diagram that somebody else changed while its tab was behind comes back with the changes flagged and counted, and one that nobody changed comes back with no new flag`, async ({ page }) => {
    // The drawing that the workspace holds: an example as the app itself holds it.
    await openApp(page)
    const holds = (await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as never)) as Drawing
    const workspace = await workspaceOf(page, holds)
    const errors = await openApp(page, `doc=checkout&mode=2d&shell=${shell}`)
    await savedToTheWorkspace(page)
    const diagram = tabs(page).first()
    const other = tabs(page).nth(1)
    /** A press on a tab, and the tab is in front. */
    const goTo = async (tab: typeof diagram): Promise<void> => {
      await tab.click()
      await expect(tab).toHaveAttribute('aria-selected', 'true')
    }

    // A new tab takes the front: the page is linked to no diagram, and asks nothing of the one behind.
    await page.locator('.doc-tabs__new').click()
    await expect(tabs(page)).toHaveCount(2)
    await expect(other).toHaveAttribute('aria-selected', 'true')
    await expect.poll(() => new URL(page.url()).searchParams.get('doc')).toBeNull()
    const readBefore = workspace.reads()
    const stranger = changedByAStranger(workspace.file())
    workspace.write(stranger.now)
    await viewAtRest(page)
    expect(workspace.reads()).toBe(readBefore)
    await expect(count(page)).toHaveCount(0)

    // Back on its tab the diagram is as the workspace has it now, linked again, with what changed flagged and counted.
    await goTo(diagram)
    await savedToTheWorkspace(page)
    expect(workspace.reads()).toBe(readBefore + 1)
    expect((await labels(page)).toSorted()).toEqual(Object.values(stranger.now.nodes).map((node) => node.label).toSorted())
    await expect(count(page)).toHaveText(counted(4))
    expect((await flaggedOnStage(page)).toSorted()).toEqual(stranger.changed.toSorted())
    const removed = `Removed by somebody else: “${stranger.gone.label}”.`
    await expect(page.locator(SAID[shell]).filter({ hasText: removed })).toHaveCount(1, { timeout: 20_000 })

    // A click on a flagged shape takes its flag.
    const at = await shapeOnPage(page, stranger.changed[0])
    await page.mouse.click(at.x, at.y)
    await expect(count(page)).toHaveText(counted(3))
    expect((await flaggedOnStage(page)).toSorted()).toEqual(stranger.changed.slice(1).toSorted())

    // On the other tab the diagram's tab says how many flags stand; back with nothing changed between, the count says what it said.
    await goTo(other)
    await expect(diagram.locator('.doc-tabs__flags')).toHaveText('3')
    await goTo(diagram)
    await savedToTheWorkspace(page)
    await expect(count(page)).toHaveText(counted(3))

    // "Clear flags" takes them all, and the next return brings none.
    await page.locator('.flag-count__clear').click()
    await expect(count(page)).toHaveCount(0)
    await goTo(other)
    await goTo(diagram)
    await savedToTheWorkspace(page)
    expect((await flaggedOnStage(page)).length).toBe(0)
    await expect(count(page)).toHaveCount(0)
    expect(workspace.unknown()).toEqual([])
    expect(errors).toEqual([])
  })
}
