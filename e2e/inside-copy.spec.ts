import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { openApp, savedToTheWorkspace, shapeOnPage, viewAtRest } from './helpers.ts'
import { openUnder, shapeMenu } from './shape-menu.ts'

/*
 * A copy of a diagram of the workspace inside a shape, by hand: put in, brought up to date after its original has
 * changed, and each taken back by one Undo. No server of the app runs: the page's own routes stand one in.
 */

test.use({ viewport: { width: 1280, height: 720 } })

interface Shape {
  id: string
  label: string
  position: { x: number; z: number }
}
interface Drawing {
  id: string
  name: string
  nodes: Record<string, Shape>
}

/** The workspace: its diagrams by their ids. What is saved is kept, and the case changes a drawing by laying another. */
async function workspaceOf(page: Page, files: Map<string, Drawing>): Promise<void> {
  const revisions = new Map([...files.keys()].map((id) => [id, 1]))
  // A route's answer ends at once, and a stream that ends reads as a server that went away: this one says hello and stays.
  await page.addInitScript(() => {
    window.EventSource = class extends EventTarget {
      static readonly CLOSED = 2
      readyState = 1
      constructor(address: string) {
        super()
        const hello = (text: string) => this.dispatchEvent(new MessageEvent('hello', { data: /data: (.*)/.exec(text)?.[1] ?? '{}' }))
        void fetch(address).then(async (answer) => hello(await answer.text()))
      }
      close(): void {
        this.readyState = 2
      }
    } as unknown as typeof EventSource
  })
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      if (path === '/api/health') return route.fulfill({ json: { name: TECH.healthName.written } })
      if (path === '/api/events') return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ api: 1 })}\n\n` })
      if (path === '/api/diagrams') return route.fulfill({ json: { diagrams: [...files].map(([id, { name, nodes }]) => ({ id, name, shapes: Object.keys(nodes).length, subDiagrams: 0 })) } })
      const [, written, rest] = /^\/api\/diagrams\/([^/]+)(\/.*)?$/.exec(path) ?? []
      const id = written === undefined ? '' : decodeURIComponent(written)
      const document = files.get(id)
      if (!document) return route.fulfill({ status: 404, json: { error: 'Not here.' } })
      if (rest === '/ui') return route.fulfill({ json: {} })
      if (rest === '/events') return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ id, revision: revisions.get(id) })}\n\n` })
      if (rest !== undefined) return route.fulfill({ status: 404, json: { error: 'Not here.' } })
      if (request.method() === 'GET') return route.fulfill({ json: { document, revision: revisions.get(id) } })
      files.set(id, JSON.parse(request.postData() ?? '') as Drawing)
      revisions.set(id, revisions.get(id)! + 1)
      return route.fulfill({ json: { revision: revisions.get(id), warnings: [], changed: true } })
    },
  )
}

/** A drawing with these shapes in a row, in the settings of an example. */
function drawingOf(example: Drawing, name: string, labels: readonly string[]): Drawing {
  const [shape] = Object.values(example.nodes)
  const nodes = labels.map((label, at): [string, Shape] => [label.toLowerCase(), { ...shape, id: label.toLowerCase(), label, position: { x: at * 320, z: 0 } }])
  return { ...example, id: `made_${name.toLowerCase()}`, name, nodes: Object.fromEntries(nodes), ...{ edges: {} } }
}

/** The names of the shapes inside a shape of the open diagram; null where nothing is inside. */
const inside = (page: Page, shape: string) =>
  page.evaluate((id) => {
    const { doc } = window.__app.useDoc.getState()
    const diagram = doc.diagrams?.[doc.nodes[id].explodesTo as string]
    return diagram ? Object.values(diagram.nodes as Record<string, { label: string }>).map(({ label }) => label).sort() : null
  }, shape)

async function rightClick(page: Page, shape: string): Promise<void> {
  const at = await shapeOnPage(page, shape)
  await page.mouse.click(at.x, at.y, { button: 'right' })
  await expect(shapeMenu(page)).toBeVisible()
}

test('a copy of a diagram of the workspace goes inside a shape, is brought up to date after the original has changed, and one Undo takes each of the two back', async ({ page }) => {
  // The app is loaded twice here: on an example, and on the workspace's diagram.
  test.slow()
  await openApp(page)
  const example = (await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as never)) as Drawing
  const files = new Map([
    ['town', drawingOf(example, 'Town', ['Bread', 'Milk'])],
    ['bakery', drawingOf(example, 'Bakery', ['Oven', 'Counter'])],
    ['harbour', drawingOf(example, 'Harbour', ['Pier'])],
  ])
  await workspaceOf(page, files)
  const errors = await openApp(page, 'doc=town&mode=2d')
  await expect(() => savedToTheWorkspace(page)).toPass({ timeout: 60_000 })
  await viewAtRest(page)

  await rightClick(page, 'bread')
  await shapeMenu(page).getByRole('menuitem', { name: 'Put a copy of a diagram here…' }).click()
  const list = page.getByRole('dialog')
  await expect(list.getByRole('option')).toHaveCount(2)
  await page.keyboard.type('bak')
  await expect(list.getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(list).toBeHidden()
  await expect.poll(() => inside(page, 'bread')).toEqual(['Counter', 'Oven'])
  await expect(page.getByText('Put a copy of “Bakery” inside “Bread”: 2 shapes.')).toBeVisible()

  // The original changes in the workspace: a shape comes and another one is called otherwise.
  const changed = drawingOf(example, 'Bakery', ['Oven', 'Counter', 'Till'])
  changed.nodes.oven.label = 'Stone oven'
  files.set('bakery', changed)

  await rightClick(page, 'bread')
  await (await openUnder(page, 'More')).getByRole('menuitem', { name: 'Bring the copy up to date…' }).click()
  const look = page.getByRole('dialog')
  await expect(look).toContainText('1 shape')
  await expect(look).toContainText('Till')
  await expect(look).toContainText('Stone oven')
  expect(await inside(page, 'bread')).toEqual(['Counter', 'Oven'])
  await look.getByRole('button', { name: 'Bring up to date' }).click()
  await expect(look).toBeHidden()
  await expect.poll(() => inside(page, 'bread')).toEqual(['Counter', 'Stone oven', 'Till'])

  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => inside(page, 'bread')).toEqual(['Counter', 'Oven'])
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => inside(page, 'bread')).toBeNull()
  expect(errors).toEqual([])
})
